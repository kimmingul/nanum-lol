const { t } = require('./locale.cjs');

// Equipment, level, combat record, CS, kill participation and vision.
const lane = [35, 25, 20, 15, 5, 0];
const weights = [lane, [30, 25, 20, 10, 15, 0], lane, lane, [15, 15, 20, 0, 30, 20]];

function metrics(player, teamKills, items) {
  const { kills, deaths, assists, creepScore, wardScore } = player.scores ?? {};
  let equipment = 0;
  if (!player.items) equipment = NaN;
  for (const item of player.items ?? []) {
    if (!item.itemID) continue;
    const detail = items[item.itemID];
    if (detail?.consumed || detail?.tags?.includes('Trinket')) continue;
    equipment += detail?.gold?.total * (item.count || 1);
  }
  return [equipment, player.level, kills + assists * .5 - deaths, creepScore,
    teamKills > 0 ? (kills + assists) / teamKills : undefined, wardScore];
}

function compare(a, b, role, minutes) {
  const scales = [Math.max(1200, minutes * 90), 2, Math.max(4, minutes / 3),
    Math.max(20, minutes * 2), .5, Math.max(8, minutes)];
  let score = 0, available = 0;
  for (const [i, weight] of weights[role].entries()) {
    const diff = a[i] - b[i];
    if (!Number.isFinite(diff)) continue;
    available += weight;
    score += weight * Math.max(-1, Math.min(1, diff / scales[i]));
  }
  return available >= 60 ? score * 100 / available : undefined;
}

function stable(state, key, value, seconds) {
  let entry = state.get(key);
  if (!entry || seconds < entry.last) {
    entry = {};
    state.set(key, entry);
  }
  entry.last = seconds;
  if (entry.pending !== value) {
    entry.pending = value;
    entry.since = seconds;
  }
  if (seconds - entry.since >= 10) entry.value = value;
  return entry.value;
}

function explanation(player, other, a, b, role) {
  const lines = [t(`${other.championName} 대비 성장 지표`, `Growth vs ${other.championName}`)];
  for (const [i, label] of [[1, t('레벨', 'Level')], [0, t('장비 가치(G)', 'Equipment (G)')], [3, 'CS'], [5, t('시야', 'Vision')]]) {
    const delta = a[i] - b[i];
    if (weights[role][i] && Number.isFinite(delta)) lines.push(`${label} ${delta > 0 ? '+' : ''}${Math.round(delta)}`);
  }
  if (Number.isFinite(a[4])) lines.push(`${t('킬 관여율', 'Kill participation')} ${Math.round(a[4] * 100)}%`);
  const { kills, deaths, assists } = player.scores ?? {};
  if (Number.isFinite(a[2])) lines.push(`K/D/A ${kills}/${deaths}/${assists}`);
  return lines.join('\n');
}

function teamGrowth(state, roster, team, positionOf, items, seconds) {
  const results = new Map();
  if (!(seconds >= 180)) {
    state.clear();
    return results;
  }
  const sides = [[], []];
  for (const member of roster) if (member.team) sides[member.team === team ? 0 : 1].push(member);
  const totals = sides.map(rows => rows.reduce((sum, p) => sum + p.scores?.kills, 0));
  const candidates = [[], []];
  for (let role = 0; role < weights.length; role++) {
    const pairs = sides.map(rows => rows.filter(p => positionOf(p) === role));
    if (pairs.some(rows => rows.length !== 1)) { state.delete(role); continue; }
    const players = pairs.map(rows => rows[0]);
    const identity = players.map(p => p.riotId || p.summonerName || p.championName).join('|');
    if (state.get(role)?.identity !== identity) state.delete(role);
    const values = players.map((p, i) => metrics(p, totals[i], items));
    const score = compare(values[0], values[1], role, seconds / 60);
    if (score === undefined) { state.delete(role); continue; }
    const margin = Math.abs(score);
    const level = margin >= 45 ? 2 : margin >= 20 ? 1 : 0;
    const lead = stable(state, role, Math.sign(score) * level, seconds);
    state.get(role).identity = identity;
    if (margin >= 35) candidates[score < 0 ? 1 : 0].push({ role, margin });
    if (lead === undefined) continue;
    const side = lead < 0 ? 1 : 0;
    const result = { lead: Math.abs(lead), detail: explanation(players[side], players[1-side], values[side], values[1-side], role) };
    results.set(players[side], result);
  }
  for (const [side, rows] of candidates.entries()) {
    const best = rows.sort((a, b) => b.margin - a.margin).slice(0, 2);
    const selected = stable(state, `team${side}`, best.reduce((mask, row) => mask | (1 << row.role), 0), seconds);
    for (const [player, result] of results) {
      if (result.lead && (player.team === team ? 0 : 1) === side && (selected & (1 << positionOf(player)))) result.featured = true;
    }
  }
  return results;
}

module.exports = { teamGrowth };
