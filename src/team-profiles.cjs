const { readPlayerProfile } = require('./private-backend.cjs');

// The backend shares 85 Riot calls per 120s with its collector. A summary costs
// up to 3 calls; a full lookup adds a match list and up to 20 match details.
const windowMs = 120_000;
const summaryCost = 3;
const historyCost = summaryCost + 1 + 20;

function createTeamProfiles(signal, publish, lookup = readPlayerProfile) {
  const players = new Map();
  const pending = [];
  const budget = [];
  let timer, busy = false;
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });

  async function loadHistory() {
    if (busy || timer || signal.aborted || !pending.length) return;
    const now = Date.now();
    while (budget.length && budget[0].until <= now) budget.shift();
    if (budget.reduce((sum, entry) => sum + entry.cost, historyCost) > 85) {
      timer = setTimeout(() => {
        timer = undefined;
        void loadHistory();
      }, budget[0].until - now);
      return;
    }
    busy = true;
    const player = pending.shift();
    const result = await lookup(player.id, player.champion, signal);
    if (signal.aborted) return;
    budget.push({ cost: historyCost, until: Date.now() + windowMs });
    publish(player.id, typeof result === 'string' ? { summary: `${player.summary}\n${result}` } : result);
    busy = false;
    void loadHistory();
  }

  function queueHistory(player) {
    if (!player.summary || !player.champion || player.queued) return;
    player.queued = true;
    publish(player.id, { summary: player.summary, pending: true });
    pending.push(player);
    void loadHistory();
  }

  async function loadSummary(player) {
    const result = await lookup(player.id, undefined, signal);
    if (signal.aborted) return;
    player.summary = result.summary;
    if (player.summary && player.champion) queueHistory(player);
    else publish(player.id, result);
  }

  return function prefetch(team) {
    if (signal.aborted) return;
    for (const rows of [team.allies, team.opponents]) {
      for (const { playerId: id, bot, championKey, name } of rows) {
        if (bot || typeof id !== 'string' || !/^[^#\p{Cc}]{1,40}#[^#\s\p{Cc}]{1,12}$/u.test(id)) continue;
        let player = players.get(id);
        if (!player) {
          player = { id };
          players.set(id, player);
          budget.push({ cost: summaryCost, until: Date.now() + windowMs });
          void loadSummary(player);
        }
        if (!player.champion && Number.isInteger(championKey) && championKey > 0) {
          player.champion = { key: championKey, name };
          queueHistory(player);
        }
      }
    }
  };
}

module.exports = { createTeamProfiles };
