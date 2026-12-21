const axios = require('axios');
const { setTimeout: delay } = require('node:timers/promises');
const { parseProfile } = require('./opgg-profile.cjs');

const pages = axios.create({
  baseURL: 'https://op.gg/lol/summoners/', headers: { Accept: 'text/html', 'Accept-Language': 'en-US' },
  responseType: 'text', timeout: 8000, maxRedirects: 0, maxContentLength: 3 * 1024 * 1024,
});
const cache = new Map();
const ttl = 30 * 60_000;
let nextRequest = 0;

async function lookup(region, id, signal) {
  const key = `${region}/${id.toLowerCase()}`;
  const cached = cache.get(key);
  if (cached?.expires > Date.now()) return cached.profile;
  const wait = nextRequest - Date.now();
  if (wait > 0) await delay(wait, undefined, { signal });
  signal.throwIfAborted();
  nextRequest = Date.now() + 1500;
  const [name, tag] = id.split('#').map(encodeURIComponent);
  const { data } = await pages.get(`${region}/${name}-${tag}?queue_type=SOLORANKED`, { signal });
  const profile = parseProfile(data, id);
  if (profile) cache.set(key, { profile, expires: Date.now() + ttl });
  return profile;
}

function createTeamProfiles(signal, publish, region) {
  for (const [key, entry] of cache) if (entry.expires <= Date.now()) cache.delete(key);
  const players = new Map();
  let queue = Promise.resolve();
  let blocked = false;

  function show(player) {
    const { id, profile, championId, name } = player;
    if (!profile) return publish(id, { unavailable: true });
    const { level, soloRank, champions } = profile;
    const champion = championId && champions ? {
      name, record: champions.find(row => row.id.toLowerCase() === championId.toLowerCase()),
    } : undefined;
    publish(id, { level, soloRank, champion });
  }

  async function load(player, retry = true) {
    if (signal.aborted) return;
    try {
      if (!blocked) player.profile = await lookup(region, player.id, signal);
    } catch (error) {
      if (signal.aborted) return;
      const status = error.response?.status;
      if ([403, 429].includes(status)) blocked = true;
      const transient = [408, 500, 502, 503, 504].includes(status) ||
        ['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN'].includes(error.code);
      if (retry && transient && !blocked) {
        // Retry once after the rest of the roster, keeping the same request spacing.
        queue = queue.then(() => load(player, false));
        return;
      }
      if (!axios.isAxiosError(error)) console.warn('Could not parse OP.GG profile:', error.name);
    }
    if (signal.aborted) return;
    player.loaded = true;
    show(player);
  }

  return function prefetch(team) {
    if (signal.aborted) return;
    for (const rows of [team.allies, team.opponents]) {
      for (const { playerId: id, bot, championId, name } of rows) {
        if (bot || typeof id !== 'string' || !/^[^#\p{Cc}]{1,40}#[^#\s\p{Cc}]{1,12}$/u.test(id)) continue;
        let player = players.get(id);
        if (!player) {
          player = { id };
          players.set(id, player);
          queue = queue.then(() => load(player));
        }
        // The champion catalog can become available after the first roster snapshot.
        if (championId && championId !== player.championId) {
          player.championId = championId;
          player.name = name;
          if (player.loaded) show(player);
        }
      }
    }
  };
}

module.exports = { createTeamProfiles };
