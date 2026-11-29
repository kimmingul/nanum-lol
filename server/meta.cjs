const { DatabaseSync } = require('node:sqlite');
const { riotGet } = require('../src/riot-api.cjs');

const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
const tiers = ['GOLD', 'PLATINUM', 'EMERALD'];
const divisions = ['I', 'II', 'III', 'IV'];
const minSample = 20;
const minBuildSample = 5;
const queue = 'RANKED_SOLO_5x5';
const intervalMs = 15 * 60_000;

function openMeta(path, key) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY, patch TEXT, ended INTEGER NOT NULL, fetched INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS picks (
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      patch TEXT NOT NULL, role TEXT NOT NULL, champion INTEGER NOT NULL, opponent INTEGER,
      won INTEGER NOT NULL, items TEXT NOT NULL, runes TEXT NOT NULL, spells TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS matches_recent ON matches(ended DESC) WHERE patch IS NOT NULL;
    CREATE INDEX IF NOT EXISTS matches_expiry ON matches(fetched);
    CREATE INDEX IF NOT EXISTS picks_match ON picks(match_id);
    CREATE INDEX IF NOT EXISTS picks_stats ON picks(patch, role, champion);`);
  const known = db.prepare('SELECT 1 FROM matches WHERE id = ?');
  const remember = db.prepare('INSERT INTO matches VALUES (?, ?, ?, ?)');
  const pick = db.prepare('INSERT INTO picks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const purge = db.prepare('DELETE FROM matches WHERE fetched < ?');
  const latest = db.prepare('SELECT patch FROM matches WHERE patch IS NOT NULL ORDER BY ended DESC LIMIT 1');
  const total = db.prepare('SELECT COUNT(*) AS games, SUM(won) AS wins FROM picks WHERE patch = ? AND role = ? AND champion = ?');
  const rank = db.prepare(`SELECT champion, COUNT(*) AS games, SUM(won) AS wins FROM picks WHERE patch = ? AND role = ?
    GROUP BY champion ORDER BY (COUNT(*) >= ${minSample}) DESC, AVG(won) DESC, games DESC, champion ASC`);
  const matchup = db.prepare(`SELECT opponent AS champion, COUNT(*) AS games, SUM(won) AS wins FROM picks
    WHERE patch = ? AND role = ? AND champion = ? AND opponent IS NOT NULL GROUP BY opponent
    ORDER BY (COUNT(*) >= ${minSample}) DESC, games DESC, champion ASC`);
  const buildQueries = Object.fromEntries(['items', 'runes', 'spells'].map(column => [column, db.prepare(`
    SELECT ${column} AS choices, COUNT(*) AS games, SUM(won) AS wins FROM picks
    WHERE patch = ? AND role = ? AND champion = ? AND ${column} <> '[]'
    GROUP BY ${column} HAVING COUNT(*) >= ${minBuildSample} ORDER BY games DESC, choices ASC LIMIT 5`)]));

  function record(id, info, now) {
    const version = /^\d+\.\d+/.exec(info?.gameVersion ?? '')?.[0];
    const players = info?.participants;
    const patch = version && info.queueId === 420 && info.mapId === 11 && info.gameDuration >= 300 &&
      Array.isArray(players) && players.length === 10 && !players.some(player => player.gameEndedInEarlySurrender) ? version : null;
    db.exec('BEGIN');
    try {
      remember.run(id, patch, info?.gameEndTimestamp ?? info?.gameStartTimestamp ?? 0, now);
      if (patch) for (const player of players) {
        const { teamPosition: role, teamId, championId, win } = player;
        if (!roles.includes(role) || !Number.isSafeInteger(championId) || typeof win !== 'boolean') continue;
        const opponents = players.filter(p => p.teamId !== teamId && p.teamPosition === role);
        const opponent = opponents.length === 1 ? opponents[0].championId : null;
        const items = [player.item0, player.item1, player.item2, player.item3, player.item4, player.item5].filter(x => x > 0).sort((a, b) => a - b);
        const runes = player.perks?.styles?.map(style => [style.style, ...style.selections.map(x => x.perk)]) ?? [];
        const spells = [player.summoner1Id, player.summoner2Id].filter(x => x > 0).sort((a, b) => a - b);
        pick.run(id, patch, role, championId, opponent ?? null, Number(win), JSON.stringify(items), JSON.stringify(runes), JSON.stringify(spells));
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return Boolean(patch);
  }

  async function collect(now = Date.now()) {
    const slot = Math.floor(now / intervalMs);
    const tier = tiers[slot % tiers.length];
    const division = divisions[Math.floor(slot / tiers.length) % divisions.length];
    const page = 1 + Math.floor(slot / (tiers.length * divisions.length)) % 2;
    const seeds = await riotGet('kr', `/lol/league/v4/entries/${queue}/${tier}/${division}?page=${page}`, key);
    const ids = new Set();
    const eligible = seeds.filter(entry => typeof entry.puuid === 'string');
    const startTime = Math.floor((now - 14 * 86400_000) / 1000);
    for (let i = 0; i < Math.min(4, eligible.length); i++) {
      const { puuid } = eligible[(slot * 7 + i) % eligible.length];
      const recent = await riotGet('asia', `/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?queue=420&startTime=${startTime}&count=8`, key);
      for (const id of recent) if (/^KR_\d+$/.test(id) && !known.get(id)) ids.add(id);
    }
    let added = 0;
    for (const id of ids) {
      const match = await riotGet('asia', `/lol/match/v5/matches/${id}`, key);
      if (record(id, match.info, now)) added++;
    }
    purge.run(now - 90 * 86400_000);
    return { added, checked: ids.size, seedTier: `${tier} ${division}`, seedPage: page };
  }

  const scored = (row, threshold = minSample) => ({ ...row,
    wins: row.wins ?? 0, winRate: row.games >= threshold ? row.wins / row.games : null,
    sufficient: row.games >= threshold });
  function stats(role, champion, patch = latest.get()?.patch ?? null) {
    const scope = { patch, role, region: 'KR', queue, seedTiers: tiers, source: 'Riot Match-V5 sample' };
    if (champion === undefined) return { scope, minSample, champions: rank.all(patch, role).map(row => scored(row)) };
    return { scope, champion, minSample, minBuildSample, ...scored(total.get(patch, role, champion)),
      finalItems: buildQueries.items.all(patch, role, champion).map(buildRow),
      runes: buildQueries.runes.all(patch, role, champion).map(buildRow),
      spells: buildQueries.spells.all(patch, role, champion).map(buildRow),
      matchups: matchup.all(patch, role, champion).map(row => scored(row)) };
  }
  function buildRow({ choices, ...row }) {
    return { choices: JSON.parse(choices), ...scored(row, minBuildSample) };
  }
  return { collect, stats, close: () => db.close() };
}

module.exports = { openMeta, roles, intervalMs };
