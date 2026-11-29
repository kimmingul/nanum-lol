const { setTimeout: sleep } = require('node:timers/promises');

// Conservative app-wide budgets, shared by profile and collection requests.
const starts = [];
let blockedUntil = 0;

async function riotGet(host, path, key) {
  for (;;) {
    const now = Date.now();
    if (now < blockedUntil) throw Object.assign(new Error('Riot API is rate limited'), { status: 429 });
    while (starts.length && starts[0] <= now - 120_000) starts.shift();
    const minuteWait = starts.length >= 85 ? starts[0] + 120_000 - now : 0;
    const burstWait = starts.length >= 15 ? starts.at(-15) + 1000 - now : 0;
    const delay = Math.max(minuteWait, burstWait);
    if (delay > 1000) throw Object.assign(new Error('Riot API request budget exhausted'), { status: 429 });
    if (delay > 0) { await sleep(delay); continue; }
    starts.push(now);
    break;
  }
  const response = await fetch(`https://${host}.api.riotgames.com${path}`, {
    headers: { 'X-Riot-Token': key }, signal: AbortSignal.timeout(8000), redirect: 'error',
  });
  if (!response.ok) {
    if (response.status === 429) {
      const seconds = Number(response.headers.get('retry-after'));
      blockedUntil = Date.now() + (seconds > 0 ? seconds : 10) * 1000;
    }
    await response.body?.cancel();
    throw Object.assign(new Error(`Riot API HTTP ${response.status}`), { status: response.status });
  }
  return response.json();
}

module.exports = { riotGet };
