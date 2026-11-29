const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { configureLocale, locale, riotLocale } = require('../src/locale.cjs');
const { openMatchHistory } = require('../src/match-review.cjs');
const { eventNames } = require('../src/card-layout.cjs');

function resetLocale(test) {
  test.after(() => configureLocale());
}

test('only a Korean Windows language uses Korean game data and labels', test => {
  resetLocale(test);
  for (const language of ['ko-KR', 'ko', 'KO_kr']) {
    configureLocale(language);
    assert.equal(locale(), 'ko');
    assert.equal(riotLocale(), 'ko_KR');
    assert.equal(eventNames.ChampionKill, '챔피언 처치');
  }
  for (const language of ['en-US', 'ja-JP', 'zh-TW', undefined]) {
    configureLocale(language);
    assert.equal(locale(), 'en');
    assert.equal(riotLocale(), 'en_US');
    assert.doesNotMatch(eventNames.ChampionKill, /\p{Script=Hangul}/u);
  }
});

test('existing and new match reviews follow the current language without losing the CS baseline', test => {
  resetLocale(test);
  const dir = mkdtempSync(join(tmpdir(), 'nanum-review-test-'));
  test.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'history.json');
  const first = { account: 'Player#KR1', champion: 'Ahri', mode: 'CLASSIC', last: { seconds: 850, creepScore: 82 },
    checkpoints: { 10: { seconds: 600, creepScore: 51 } }, coaching: '10분 무렵 CS 51개 · 이전 비교 경기(49개)보다 2개 더 많아요.' };
  writeFileSync(path, JSON.stringify([first]));
  const history = openMatchHistory(path);
  configureLocale('en-US');
  assert.match(history.list()[0].coaching, /2 more than the earlier game \(49\)/);
  const { coaching, ...base } = first;
  assert.equal(history.append({ ...base, practicePosition: 2, checkpoints: { 10: { seconds: 604, creepScore: 58 } } }, 'Win'), true);
  assert.match(history.list()[0].coaching, /7 more than the earlier game \(51\)/);
  configureLocale('ko-KR');
  const [recent, legacy] = openMatchHistory(path).list();
  assert.match(recent.coaching, /이전 비교 경기\(51개\)보다 7개 더 많아요/);
  assert.equal(legacy.coaching, coaching);
});
