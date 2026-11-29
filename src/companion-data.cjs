const axios = require('axios');
const { readFileSync } = require('node:fs');
const { Agent } = require('node:https');
const { join, normalize } = require('node:path');
const { readMeta, shortRoles, metaSource, percent } = require('./private-backend.cjs');
const { buildStatsCards } = require('./visuals.cjs');
const { t, locale, riotLocale } = require('./locale.cjs');

const roleNames = () => ({ top: t('탑', 'Top'), jungle: t('정글', 'Jungle'), mid: t('미드', 'Mid'), adc: t('원딜', 'ADC'), support: t('서포터', 'Support') });
const dragon = axios.create({ baseURL: 'https://ddragon.leagueoflegends.com', timeout: 6000, maxRedirects: 0 });
const site = axios.create({ timeout: 6500, maxRedirects: 0, maxContentLength: 4 * 1024 * 1024 });
const riotAgent = new Agent({ ca: readFileSync(join(__dirname, 'riotgames.pem')) });
const siteLocale = () => locale() === 'ko' ? 'ko-kr' : 'en-us';
const patchesUrl = () => `https://www.leagueoflegends.com/${siteLocale()}/news/tags/patch-notes/`;
const statNames = {
  hp: ['체력', 'Health'], hpperlevel: ['성장 체력', 'Health per level'], hpregen: ['체력 재생', 'Health regen'],
  hpregenperlevel: ['성장 체력 재생', 'Health regen per level'], mp: ['마나/자원', 'Mana/resource'],
  mpperlevel: ['성장 마나/자원', 'Mana/resource per level'], mpregen: ['마나/자원 재생', 'Mana/resource regen'],
  mpregenperlevel: ['성장 마나/자원 재생', 'Mana/resource regen per level'], movespeed: ['이동 속도', 'Move speed'],
  armor: ['방어력', 'Armor'], armorperlevel: ['성장 방어력', 'Armor per level'], spellblock: ['마법 저항력', 'Magic resist'],
  spellblockperlevel: ['성장 마법 저항력', 'Magic resist per level'], attackrange: ['공격 사거리', 'Attack range'],
  attackdamage: ['공격력', 'Attack damage'], attackdamageperlevel: ['성장 공격력', 'Attack damage per level'],
  attackspeed: ['공격 속도', 'Attack speed'], attackspeedperlevel: ['성장 공격 속도', 'Attack speed per level'],
};
let patches;
let prepCatalog;

async function champions(version, language) {
  const { data } = await dragon.get(`/cdn/${version}/data/${language}/champion.json`);
  return Object.values(data.data);
}

function publicText(html) {
  return html.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g,
    (_, key) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' })[key]).trim();
}

function championNotes(html) {
  const result = new Map();
  const sections = [...html.matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/gi)];
  for (let i = 0; i < sections.length; i++) {
    const heading = sections[i];
    if (!/\/[a-z]{2}-[a-z]{2}\/champions\/[a-z0-9-]+/i.test(heading[1])) continue;
    const name = publicText(heading[1]);
    const body = html.slice(heading.index + heading[0].length, sections[i + 1]?.index ?? heading.index + 8000);
    const lines = Array.from(body.matchAll(/<(blockquote|h4|li)\b[^>]*>([\s\S]*?)<\/\1>/gi), match => publicText(match[2])).filter(Boolean);
    if (name && lines.length) result.set(name, lines);
  }
  return result;
}

async function patchData() {
  const language = riotLocale();
  if (patches?.language === language && patches.expires > Date.now()) return patches;
  const listUrl = patchesUrl();
  const { data: versions } = await dragon.get('/api/versions.json');
  const version = versions.find(key => /^\d+\.\d+\.\d+$/.test(key));
  const patch = key => key.split('.').slice(0, 2).join('.');
  const previous = versions.find(key => /^\d+\.\d+\.\d+$/.test(key) && patch(key) !== patch(version));
  const [current, older, notes] = await Promise.all([
    champions(version, language), champions(previous, language), site.get(listUrl).then(response => response.data).catch(() => ''),
  ]);
  const old = new Map(older.map(entry => [entry.id, entry]));
  const latestNotes = /href="((?:https:\/\/www\.leagueoflegends\.com)?\/[a-z]{2}-[a-z]{2}\/news\/game-updates\/league-of-legends-patch-[\d-]+-notes\/?)(?:["?])/.exec(notes)?.[1];
  const notesLink = latestNotes ? new URL(`${latestNotes.replace(/\/$/, '')}/`, listUrl).href : listUrl;
  const changesByName = latestNotes ? await site.get(notesLink).then(response => championNotes(response.data)).catch(() => new Map()) : new Map();
  patches = {
    language, version, previous, notes: notesLink, notesParsed: changesByName.size > 0,
    champions: current.map(({ id, key, name, stats: next }) => {
      const previousStats = old.get(id)?.stats;
      const changes = previousStats ? Object.entries(statNames).flatMap(([field, names]) =>
        Number.isFinite(previousStats[field]) && Number.isFinite(next[field]) && previousStats[field] !== next[field]
          ? [{ label: t(...names), before: previousStats[field], after: next[field] }] : []) : [];
      return { id, key: Number(key), name, changes, added: !previousStats, notes: changesByName.get(name) ?? [] };
    }).sort((a, b) => a.name.localeCompare(b.name, locale())),
    expires: Date.now() + 60 * 60_000,
  };
  return patches;
}

async function tierList(role) {
  if (!Object.hasOwn(shortRoles, role)) throw new Error(t('지원하지 않는 포지션입니다.', 'Unsupported position.'));
  const { champions: catalog, version } = await patchData();
  const data = await readMeta(shortRoles[role], undefined, version.split('.').slice(0, 2).join('.'));
  if (!data) return { error: t('Oracle 통계 서버에 연결하지 못했습니다.', 'Could not connect to the Oracle stats server.') };
  const names = new Map(catalog.map(champion => [champion.key, champion.name]));
  return {
    scope: metaSource(data.scope),
    rows: data.champions.map((row, index) => ({
      rank: row.sufficient ? index + 1 : '—', name: names.get(row.champion) ?? `#${row.champion}`,
      win: percent(row.winRate), games: row.games,
    })),
  };
}

function leagueInstallPaths() {
  const root = process.env.ProgramData;
  if (!root) return [];
  try {
    const paths = Object.keys(JSON.parse(readFileSync(join(root, 'Riot Games', 'RiotClientInstalls.json'), 'utf8')).associated_client ?? {});
    return paths.map(path => normalize(path)).filter(path => /(?:^|[\\/])League of Legends(?:[\\/]|$)/i.test(path));
  } catch {
    return [];
  }
}

async function currentPick(manualLockfile) {
  const paths = manualLockfile ? [manualLockfile] : leagueInstallPaths().map(path => join(path, 'lockfile'));
  for (const path of paths) {
    let lock;
    try { lock = readFileSync(path, 'utf8').trim().split(':'); } catch { continue; }
    const [name, pid, port, password, protocol] = lock;
    if (name !== 'LeagueClient' || !/^\d+$/.test(pid) || !/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535 || !password || protocol !== 'https') continue;
    const local = axios.create({ baseURL: `https://127.0.0.1:${port}`, timeout: 1800, maxRedirects: 0, proxy: false,
      httpsAgent: riotAgent, auth: { username: 'riot', password } });
    try {
      const { data } = await local.get('/lol-champ-select/v1/session');
      const cell = data.localPlayerCellId;
      const self = data.myTeam?.find(player => player.cellId === cell);
      const ownPick = data.actions?.flat().find(action => action.actorCellId === cell && action.type === 'pick' && action.championId > 0);
      return { key: self?.championId || ownPick?.championId || self?.championPickIntent || null, position: self?.assignedPosition };
    } catch (error) {
      if (error.response?.status === 404) return {};
      throw new Error(t('LoL 클라이언트 연결을 확인할 수 없습니다. 실행 상태와 lockfile을 확인하세요.', 'Cannot reach the LoL client. Check that it is running and check the lockfile.'));
    }
  }
  return null;
}

async function prepBuild(key, role) {
  if (!Object.hasOwn(shortRoles, role)) return null;
  const { champions: catalog, version } = await patchData();
  if (!catalog.some(champion => champion.key === key)) return null;
  const stats = await readMeta(shortRoles[role], key, version.split('.').slice(0, 2).join('.'));
  if (!stats) return { error: t('Oracle 통계 서버에 연결하지 못했습니다.', 'Could not connect to the Oracle stats server.') };
  if (prepCatalog?.version !== version || prepCatalog.language !== riotLocale()) {
    const [items, runes, spells] = await Promise.all(['item', 'runesReforged', 'summoner'].map(id =>
      dragon.get(`/cdn/${version}/data/${riotLocale()}/${id}.json`).then(response => response.data)));
    prepCatalog = { version, language: riotLocale(), data: {}, items: items.data, spells: spells.data,
      runes: new Map(runes.flatMap(path => path.slots.flatMap(slot => slot.runes.map(rune => [rune.id, rune])))) };
  }
  const { builds } = buildStatsCards(stats, prepCatalog, shortRoles[role]);
  return { source: builds.source, sample: builds.sample, rows: builds.rows.map(row => ({
    label: row.name, name: row.picks.map(pick => pick.name).join(' · '), rate: row.value, games: row.games,
  })) };
}

function leagueRegion() {
  const regions = { kr: 'kr', na: 'na', na1: 'na', euw: 'euw', euw1: 'euw', eune: 'eune', eun1: 'eune',
    jp: 'jp', jp1: 'jp', br: 'br', br1: 'br', lan: 'lan', la1: 'lan', las: 'las', la2: 'las',
    oce: 'oce', oc1: 'oce', tr: 'tr', tr1: 'tr', ru: 'ru', sg2: 'sg', tw2: 'tw', vn2: 'vn',
    ph2: 'ph', th2: 'th', me1: 'me' };
  for (const path of leagueInstallPaths()) {
    try {
      const settings = readFileSync(join(path, 'Config', 'LeagueClientSettings.yaml'), 'utf8');
      const region = /^\s*region:\s*["']?([a-z0-9]+)["']?\s*$/im.exec(settings)?.[1]?.toLowerCase();
      if (region && Object.hasOwn(regions, region)) return regions[region];
    } catch { /* Another registered installation may have a region. */ }
  }
  return undefined;
}

module.exports = { roleNames, patchData, tierList, currentPick, prepBuild, leagueRegion };
