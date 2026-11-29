const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildStatsCards } = require('../src/visuals.cjs');
const { configureLocale } = require('../src/locale.cjs');

configureLocale('ko-KR');

const catalog = {
  version: '16.23.1', items: { 3118: { name: '악의', description: '<stats>주문력 70</stats>' } },
  spells: { SummonerFlash: { key: '4', name: '점멸', image: { full: 'SummonerFlash.png' }, description: '짧은 거리를 이동합니다.' } },
  runes: new Map([[8112, { name: '감전', icon: 'perks/test.png', longDesc: '<b>추가 피해</b>' }]]),
  data: { Annie: { key: '1', id: 'Annie', name: '애니' }, DrMundo: { key: '36', id: 'DrMundo', name: '문도 박사' } },
};
const sample = {
  scope: { patch: '16.23', role: 'MIDDLE' }, games: 123, winRate: 0.508,
  finalItems: [{ choices: [3118, 9999], games: 12, winRate: 0.5 }],
  runes: [{ choices: [[8100, 8112]], games: 10, winRate: 0.6 }],
  spells: [{ choices: [4], games: 20, winRate: 0.55 }],
  matchups: [{ champion: 1, games: 26, winRate: 0.46, sufficient: true }, { champion: 36, games: 3, winRate: null, sufficient: false }],
};

test('Riot build choices use catalog IDs and retain effects without suggesting a purchase sequence', () => {
  const { builds } = buildStatsCards(sample, catalog, 'MIDDLE');
  assert.match(builds.source, /KR 솔로 랭크.*16\.23.*미드/);
  assert.equal(builds.rows[0].name, '최종 아이템 조합 1');
  assert.deepEqual(builds.rows[0].picks.map(pick => pick.name), ['악의', '#9999']);
  assert.match(builds.rows[0].picks[0].icon.src, /^https:\/\/ddragon\.leagueoflegends\.com\/.*\/item\/3118\.png$/);
  assert.equal(builds.rows[0].picks[1].icon, undefined);
  assert.equal(builds.rows[0].picks[0].effect, '주문력 70');
  assert.deepEqual(builds.rows[1].picks.map(pick => pick.effect), ['추가 피해']);
  assert.equal(builds.rows[2].picks[0].effect, '짧은 거리를 이동합니다.');
});

test('overall and matchup samples are distinct and insufficient records do not imply strength', () => {
  const { rates, matchups } = buildStatsCards(sample, catalog, 'MIDDLE');
  assert.deepEqual(rates.metrics, [['승률', '50.8%']]);
  assert.deepEqual(matchups.rows.map(({ name, value, tone, note }) => [name, value, tone, note]), [
    ['애니', '46.0%', 'weak', '26경기'], ['문도 박사', '표본 부족', 'unranked', '3경기'],
  ]);
  assert.match(buildStatsCards(undefined, catalog, 'MIDDLE').builds.empty, /연결하지 못했습니다/);
  assert.match(buildStatsCards(undefined, catalog).builds.empty, /포지션/);
});

test('an English client receives English meta labels without changing the sample', () => {
  configureLocale('en-US');
  const { rates, matchups } = buildStatsCards(sample, catalog, 'MIDDLE');
  assert.match(rates.source, /KR Ranked Solo.*Patch 16\.23.*Mid/);
  assert.deepEqual(rates.metrics, [['Win rate', '50.8%']]);
  assert.equal(matchups.rows[1].value, 'Insufficient sample');
  assert.equal(matchups.rows[1].tone, 'unranked');
});
