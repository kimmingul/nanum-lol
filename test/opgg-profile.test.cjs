const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseProfile } = require('../src/opgg-profile.cjs');

const id = '테스트 이름#KR1';
const solo = '<select><option value="SOLORANKED" selected="">Ranked Solo/Duo</option></select>';
const page = `<h1><span>테스트 이름</span><span>#<!-- -->KR1</span></h1>
  <img src="/profile_icons/profileIcon42.jpg"><div><span>123</span></div>
  <select id="gameTypeMobile"><option value="SOLORANKED" selected="">Ranked Solo/Duo</option></select>
  <aside><section><strong>Gold 4</strong><span>25<!-- --> LP</span><span>13<!-- -->W 9<!-- -->L</span>
  <strong>Challenger</strong><span>1,200 LP</span><span>Top tier</span></section></aside>
  <section><h3>S2026 most-played champions</h3>${solo}<ul>
  <li><strong>All</strong><div data-tooltip-content="13W / 9L"></div></li>
  <li><img src="/champion/Quinn.png?x=1"><span>5 / 4.2 / 6</span><div data-tooltip-content="7W / 3L"></div></li>
  </ul></section>`;

test('the current solo rank is not peak rank, and champion totals exclude the aggregate', () => {
  assert.deepEqual(parseProfile(page, id), {
    level: 123, soloRank: { tier: 'GOLD', division: 'IV', leaguePoints: 25, wins: 13, losses: 9 },
    champions: [{ id: 'Quinn', wins: 7, losses: 3, kda: '5 / 4.2 / 6' }],
  });
});

test('reject same name with a different tag, unexpected queue and challenge pages', () => {
  assert.equal(parseProfile(page, '테스트 이름#KR2'), undefined);
  assert.equal(parseProfile(page.replace('SOLORANKED', 'FLEXRANKED'), id), undefined);
  assert.equal(parseProfile('<h1>Access denied</h1>', id), undefined);
});

test('only explicit unranked results yield a gray badge, and mixed queue records are not solo records', () => {
  const mixed = page.replace(solo, solo.replace('SOLORANKED', 'RANKED'));
  const unranked = parseProfile(mixed.replace('Gold 4', 'Unranked'), id);
  assert.deepEqual(unranked.soloRank, { tier: 'UNRANKED' });
  assert.equal(unranked.champions, undefined);
  assert.equal(parseProfile(page.replace('Gold 4', 'Unknown'), id).soloRank, undefined);
  assert.equal(parseProfile(page.replace('7W / 3L', 'unknown'), id).champions, undefined);
});
