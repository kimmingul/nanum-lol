const { riotGet } = require('./riot-api.cjs');

const routes = {
  kr: ['kr', 'asia'], jp: ['jp1', 'asia'], na: ['na1', 'americas'], br: ['br1', 'americas'],
  lan: ['la1', 'americas'], las: ['la2', 'americas'], euw: ['euw1', 'europe'], eune: ['eun1', 'europe'],
  tr: ['tr1', 'europe'], ru: ['ru', 'europe'], me: ['me1', 'europe'], oce: ['oc1', 'sea'],
  sg: ['sg2', 'sea'], tw: ['tw2', 'sea'], vn: ['vn2', 'sea'], ph: ['ph2', 'sea'], th: ['th2', 'sea'],
};

const statusMessages = {
  401: 'Riot API 인증 실패 · .env의 키가 유효한지 확인하세요',
  403: 'Riot API 접근 거부 · 키의 유효기간과 권한을 확인하세요',
  404: 'Riot API에서 이 계정의 전적을 찾지 못했습니다',
  429: 'Riot API 조회 한도 초과 · 잠시 후 다시 확인하세요',
};

const recentCount = 20;

function createProfileLookup(region, key) {
  const route = Object.hasOwn(routes, region) ? routes[region] : undefined;
  const cache = new Map();
  const get = (host, path) => riotGet(host, path, key);
  async function summarizeHistory(routing, puuid) {
    const ids = await get(routing, `/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?queue=420&start=0&count=${recentCount}`);
    const results = new Map();
    // Keep one history lookup below Riot's development-key burst limit.
    const matches = [];
    for (let offset = 0; offset < ids.length; offset += 8) {
      if (offset) await new Promise(resolve => setTimeout(resolve, 1000));
      matches.push(...await Promise.all(ids.slice(offset, offset + 8)
        .map(id => get(routing, `/lol/match/v5/matches/${encodeURIComponent(id)}`))));
    }
    for (const { info } of matches) {
      if (info.queueId !== 420 || info.gameDuration < 300) continue;
      const participant = info.participants.find(p => p.puuid === puuid);
      if (!participant || participant.gameEndedInEarlySurrender || typeof participant.win !== 'boolean') continue;
      const champion = participant.championId;
      if (!results.has(champion)) results.set(champion, []);
      results.get(champion).push({
        win: participant.win,
        kills: participant.kills,
        deaths: participant.deaths,
        assists: participant.assists,
        timestamp: info.gameStartTimestamp ?? info.gameCreation,
      });
    }
    return { results, scanned: ids.length };
  }

  return async (id, champion) => {
    if (!key) return '전적 조회 미설정 · Riot API 키 필요';
    if (!route) return '지원되는 LoL 서버 지역을 확인하지 못했습니다';
    const now = Date.now();
    for (const [entry, value] of cache) if (value.expires <= now) cache.delete(entry);
    const [platform, routing] = route;
    let entry = cache.get(id);
    if (!entry) {
      const [name, tag] = id.split('#').map(encodeURIComponent);
      entry = { expires: now + 300_000 };
      entry.result = (async () => {
        const { puuid } = await get(routing, `/riot/account/v1/accounts/by-riot-id/${name}/${tag}`);
        const player = encodeURIComponent(puuid);
        const [summoner, leagues] = await Promise.all([
          get(platform, `/lol/summoner/v4/summoners/by-puuid/${player}`),
          get(platform, `/lol/league/v4/entries/by-puuid/${player}`),
        ]);
        const rank = leagues.find(row => row.queueType === 'RANKED_SOLO_5x5');
        const total = rank ? rank.wins + rank.losses : 0;
        const ranked = rank ? `솔로 랭크 ${rank.tier} ${rank.rank}` : '솔로 랭크 미배치';
        const rate = total > 0 ? ` · 승률 ${(100 * rank.wins / total).toFixed(1)}% (${rank.wins}승 ${rank.losses}패)` : '';
        return { puuid, summary: `계정 레벨 ${summoner.summonerLevel}\n${ranked}${rate}` };
      })().catch(error => {
        entry.expires = Date.now() + 30_000;
        return { summary: statusMessages[error.status] ?? 'Riot API 전적을 조회할 수 없습니다' };
      });
      cache.set(id, entry);
    }
    const { puuid, summary } = await entry.result;
    if (!puuid || !Number.isInteger(champion?.key)) return summary;
    entry.history ??= summarizeHistory(routing, puuid).catch(() => undefined);
    const history = await entry.history;
    if (!history) return `${summary}\n${champion.name} 최근 전적 조회 실패`;
    const games = history.results.get(champion.key) ?? [];
    const wins = games.filter(game => game.win).length;
    const losses = games.length - wins;
    const days = new Map();
    for (const { win, kills, deaths, assists, timestamp } of [...games].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))) {
      const date = new Date(timestamp);
      const day = Number.isFinite(date.getTime()) ? `${date.getMonth() + 1}/${date.getDate()}` : '날짜 미확인';
      if (!days.has(day)) days.set(day, []);
      days.get(day).push({ win, kills, deaths, assists });
    }
    const sample = `최근 솔로 랭크 ${history.scanned}경기 중 · ${champion.name}`;
    const total = wins + losses;
    return {
      summary: `${summary}\n${sample} ${total ? `${total}경기 · ${wins}승 ${losses}패 (${(100 * wins / total).toFixed(1)}%)` : '전적 없음'}`,
      days: [...days],
    };
  };
}

module.exports = { createProfileLookup };
