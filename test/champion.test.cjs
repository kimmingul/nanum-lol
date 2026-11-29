const assert = require('node:assert/strict');
const { test } = require('node:test');
const { championEntry, ownChampion } = require('../src/champion.cjs');

test('the local Riot ID selects the right champion even when game names collide', () => {
  const roster = [
    { riotId: 'Player#KR1', summonerName: 'Player', championName: 'Annie' },
    { riotId: 'Player#KR2', summonerName: 'Player', championName: 'Garen' },
    { summonerName: 'Player', championName: 'Ahri' },
  ];
  assert.equal(ownChampion({ riotId: 'Player#KR2', summonerName: 'Player' }, roster).championName, 'Garen');
  assert.equal(ownChampion({ riotId: 'Player#KR3', summonerName: 'Player' }, roster.slice(0, 2)), null);
});

test('legacy name matches must identify exactly one player', () => {
  const player = { summonerName: 'Player', championName: 'Annie' };
  assert.equal(ownChampion({ summonerName: 'Player' }, [player]), player);
  assert.equal(ownChampion({ summonerName: 'Player' }, [player, player]), null);
});

test('the raw game key resolves localized champion data', () => {
  const catalog = { Ahri: { id: 'Ahri', name: '아리' }, Wukong: { id: 'MonkeyKing', name: '오공' } };
  assert.equal(championEntry({ rawChampionName: 'game_character_displayname_MonkeyKing', championName: 'Wukong' }, catalog).name, '오공');
  assert.equal(championEntry({ championName: '아리' }, catalog).id, 'Ahri');
  assert.equal(championEntry({ championName: 'Unknown' }, catalog), undefined);
});
