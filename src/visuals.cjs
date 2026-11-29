const { metaSource, percent } = require('./private-backend.cjs');

const riotImages = 'https://ddragon.leagueoflegends.com';

function gameIcon(version, folder, filename, riotPath = `cdn/${version}/img/${folder}/${filename}`) {
  return { src: `${riotImages}/${riotPath}` };
}

function effectText(markup) {
  if (!markup) return undefined;
  const effect = markup.replace(/<br\s*\/?>|<\/stats>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, key) =>
      ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' })[key])
    .split('\n').map(line => line.trim()).filter(Boolean).join('\n');
  return effect || undefined;
}

function itemEffect(item) {
  return effectText(item?.description || item?.plaintext);
}

function runeEffect(rune) {
  return effectText(rune?.longDesc || rune?.shortDesc);
}

function buildStatsCards(stats, catalog, role) {
  if (!stats) {
    const unavailable = { source: metaSource(), rows: [], empty: role ? 'Oracle 통계 서버에 연결하지 못했습니다.' : '포지션을 확인하지 못해 통계를 표시하지 않습니다.' };
    return { builds: unavailable, rates: unavailable, matchups: unavailable };
  }
  const { version, items, runes, spells, data: champions } = catalog;
  const source = metaSource(stats.scope);
  const sample = `챔피언 표본 ${(stats.games ?? 0).toLocaleString('ko-KR')}경기`;
  const note = games => `${games.toLocaleString('ko-KR')}경기`;
  const names = ['최종 아이템 조합', '룬 조합', '소환사 주문 조합'];
  const spellById = new Map(Object.values(spells).map(spell => [Number(spell.key), spell]));
  const championById = new Map(Object.values(champions).map(champion => [Number(champion.key), champion]));
  const item = id => items[id] ? { name: items[id].name, icon: gameIcon(version, 'item', `${id}.png`), effect: itemEffect(items[id]) } : { name: `#${id}` };
  const spell = id => {
    const detail = spellById.get(id);
    return detail ? { name: detail.name, icon: gameIcon(version, 'spell', detail.image.full), effect: effectText(detail.description) } : { name: `#${id}` };
  };
  const rune = id => {
    const detail = runes.get(id);
    return detail ? { name: detail.name, icon: gameIcon(version, 'perk', `${id}.png`, `cdn/img/${detail.icon}`), effect: runeEffect(detail) } : { name: `#${id}` };
  };
  const builds = [stats.finalItems, stats.runes, stats.spells].flatMap((rows, group) =>
    rows.map(({ choices, games, winRate }, index) => ({
      name: `${names[group]} ${index + 1}`,
      picks: group === 0 ? choices.map(item) : group === 1 ? choices.flatMap(path => path.slice(1).map(rune)) : choices.map(spell),
      value: percent(winRate), note: note(games), games,
    })));
  const matchups = stats.matchups.map(row => {
    const champion = championById.get(row.champion);
    const tone = !row.sufficient ? 'unranked' : row.winRate < 0.5 ? 'weak' : 'strong';
    return { id: champion?.id, name: champion?.name ?? `#${row.champion}`, tone,
      icon: champion && gameIcon(version, 'champion', `${champion.id}.png`),
      value: percent(row.winRate), note: note(row.games) };
  });
  for (const [tone, label] of [['weak', '상대 승률 50% 미만'], ['strong', '상대 승률 50% 이상'], ['unranked', '표본 부족']]) {
    const first = matchups.find(row => row.tone === tone);
    if (first) first.section = label;
  }
  return {
    rates: { source, sample, rows: [], metrics: [['승률', percent(stats.winRate)]] },
    builds: { source, sample, rows: builds, empty: '표시할 빌드 표본이 부족합니다.' },
    matchups: { source, sample, rows: matchups, empty: '이 포지션에서 집계된 상대 전적이 없습니다.' },
  };
}

module.exports = { gameIcon, buildStatsCards, itemEffect, runeEffect };
