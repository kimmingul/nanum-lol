const { createServer } = require('node:http');
const { join } = require('node:path');
const { timingSafeEqual } = require('node:crypto');
const { createProfileLookup } = require('../src/player-profile.cjs');
const { openMeta, roles, intervalMs } = require('./meta.cjs');

const key = process.env.RIOT_API_KEY?.trim();
if (!key) throw new Error('RIOT_API_KEY is required');
const token = process.env.NANUM_TUNNEL_TOKEN;
if (!/^[a-f0-9]{64}$/.test(token ?? '')) throw new Error('NANUM_TUNNEL_TOKEN is required');
const expectedAuthorization = Buffer.from(`Bearer ${token}`);
const lookup = createProfileLookup('kr', key);
const meta = openMeta(join(process.env.STATE_DIRECTORY ?? '.', 'meta.sqlite'), key);
let collection = { status: 'waiting' };

async function collect() {
  collection = { status: 'running', startedAt: new Date().toISOString() };
  try {
    const details = await meta.collect();
    collection = { ...collection, ...details, status: 'ok', endedAt: new Date().toISOString() };
  } catch (error) {
    collection = { ...collection, status: 'error', error: error.status ? `Riot HTTP ${error.status}` : 'Collection failed', endedAt: new Date().toISOString() };
    if (!error.status) console.error(error.name, error.message);
  }
  console.info('Meta collection:', JSON.stringify(collection));
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function positiveId(value) {
  return /^\d{1,5}$/.test(value ?? '') && Number(value) > 0;
}
const server = createServer(async (req, res) => {
  try {
    const authorization = Buffer.from(req.headers.authorization ?? '');
    if (authorization.length !== expectedAuthorization.length || !timingSafeEqual(authorization, expectedAuthorization)) {
      return json(res, 401, { error: 'Unauthorized' });
    }
    if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
    const { pathname, searchParams: query } = new URL(req.url, 'http://127.0.0.1');
    if (pathname === '/health') return json(res, 200, { status: 'ok', region: 'KR', collection });
    if (pathname === '/v1/profile') {
      const id = query.get('id');
      const championKey = query.get('champion');
      const name = query.get('name') ?? `#${championKey}`;
      if (!id || !/^[^#\p{Cc}]{1,40}#[^#\s\p{Cc}]{1,12}$/u.test(id) ||
          (championKey !== null && (!positiveId(championKey) || name.length > 40))) {
        return json(res, 400, { error: 'Expected Riot ID and optionally a champion ID' });
      }
      const profile = await lookup(id, championKey === null ? undefined : { key: Number(championKey), name }, query.get('lang'));
      return json(res, 200, typeof profile === 'string' ? { summary: profile } : profile);
    }
    if (pathname === '/v1/meta') {
      const role = query.get('role');
      const champion = query.get('champion');
      const patch = query.get('patch');
      if (!roles.includes(role) || (champion !== null && !positiveId(champion)) ||
          (patch !== null && !/^\d{1,3}\.\d{1,3}$/.test(patch))) {
        return json(res, 400, { error: 'Expected a valid team position, optional champion ID and patch' });
      }
      return json(res, 200, meta.stats(role, champion === null ? undefined : Number(champion), patch ?? undefined));
    }
    return json(res, 404, { error: 'Not found' });
  } catch (error) {
    console.error('Request failed:', error.name, error.code ?? '');
    if (!res.headersSent) json(res, 500, { error: 'Request failed' });
    else res.destroy();
  }
});
server.listen(8787, '127.0.0.1', () => {
  console.info('Champion Card API listening on 127.0.0.1:8787');
  void (async () => {
    while (server.listening) {
      await collect();
      await require('node:timers/promises').setTimeout(intervalMs, undefined, { ref: false });
    }
  })();
});
