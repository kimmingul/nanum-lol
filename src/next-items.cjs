const { gameIcon, itemEffect } = require('./visuals.cjs');

const directions = ['damage', 'durable', 'utility'];
const directionLabels = { damage: '딜·관통', durable: '생존', utility: '기동·유틸' };
const isCore = item => item?.maps?.['11'] && item.gold?.purchasable && item.inStore !== false && !item.requiredChampion &&
  !item.requiredAlly && !item.consumed && !item.tags?.some(tag => ['Boots', 'Jungle', 'GoldPer', 'Trinket', 'Consumable'].includes(tag)) &&
  item.from?.length > 0 && item.gold.total >= 2000;

function remainingCost(id, catalog, inventory) {
  const available = new Map(inventory);
  function consume(key) {
    const count = available.get(key) ?? 0;
    if (count) {
      available.set(key, count - 1);
      return catalog[key]?.gold?.total ?? 0;
    }
    return (catalog[key]?.from ?? []).reduce((sum, child) => sum + consume(String(child)), 0);
  }
  return Math.max(catalog[id].gold.base, catalog[id].gold.total - consume(id));
}

function traits(item) {
  const has = tag => item.tags?.includes(tag);
  const stats = item.stats ?? {};
  return {
    ap: (stats.FlatMagicDamageMod ?? 0) / 65 + (has('MagicPenetration') ? .9 : 0),
    ad: (stats.FlatPhysicalDamageMod ?? 0) / 45 + (has('ArmorPenetration') ? .9 : 0) +
      (has('CriticalStrike') || has('AttackSpeed') ? .5 : 0),
    durable: (stats.FlatArmorMod ?? 0) / 60 + (stats.FlatSpellBlockMod ?? 0) / 55 + (stats.FlatHPPoolMod ?? 0) / 450,
    utility: (has('Slow') ? .7 : 0) + (has('Movement') || has('NonbootsMovement') ? .7 : 0) +
      (has('AbilityHaste') || has('CooldownReduction') ? .5 : 0) + (has('HealAndShieldPower') ? 1.1 : 0) +
      (stats.PercentMovementSpeedMod ?? 0) * 7,
  };
}

function beginnerBenefit(item, direction) {
  const stats = item.stats ?? {};
  const has = tag => item.tags?.includes(tag);
  const benefits = direction === 'damage' ? [
    [has('MagicPenetration'), '적의 마법 방어를 일부 무시해 마법 피해를 더 줄 수 있어요.'],
    [has('ArmorPenetration'), '적의 물리 방어를 일부 무시해 물리 피해를 더 줄 수 있어요.'],
    [stats.FlatMagicDamageMod > 0, '주문력이 올라 주문력에 비례하는 스킬이 강해져요.'],
    [stats.FlatPhysicalDamageMod > 0, '공격력이 올라 기본 공격과 공격력에 비례하는 스킬이 강해져요.'],
    [has('AttackSpeed'), '기본 공격을 더 자주 할 수 있어요.'],
    [has('CriticalStrike'), '기본 공격이 더 큰 피해를 줄 확률이 높아져요.'],
  ] : direction === 'durable' ? [
    [stats.FlatArmorMod > 0 && stats.FlatSpellBlockMod > 0, '물리 피해와 마법 피해를 모두 덜 받아요.'],
    [stats.FlatSpellBlockMod > 0, '적에게 받는 마법 피해를 줄여줘요.'],
    [stats.FlatArmorMod > 0, '적에게 받는 물리 피해를 줄여줘요.'],
    [stats.FlatHPPoolMod > 0, '최대 체력이 늘어 적의 공격을 더 오래 버틸 수 있어요.'],
  ] : [
    [has('HealAndShieldPower'), '내가 주는 회복과 보호막이 더 강해져요.'],
    [has('Slow'), '적의 이동을 늦추는 데 도움이 돼요.'],
    [has('Movement') || has('NonbootsMovement') || stats.PercentMovementSpeedMod > 0, '이동 속도 효과로 거리 조절에 도움이 돼요.'],
    [has('AbilityHaste') || has('CooldownReduction'), '스킬을 다시 쓸 때까지 기다리는 시간이 줄어들어요.'],
  ];
  return benefits.find(([matches]) => matches)?.[1];
}

function recommendItems({ catalog, version, items, champion, position, runes, runeCatalog, finalItems, gold, resource }) {
  const inventory = new Map();
  for (const item of items ?? []) {
    const id = String(item.itemID);
    inventory.set(id, (inventory.get(id) ?? 0) + Math.max(1, item.count ?? 1));
  }
  const completed = [...inventory.keys()].filter(id => isCore(catalog[id]));
  if (completed.length >= 6) return null;
  const occupiedGroups = new Set([...inventory.keys()].map(id => catalog[id]?.group).filter(Boolean));
  const ownedStats = { ap: 0, ad: 0, durable: 0, utility: 0 };
  for (const id of inventory.keys()) {
    if (!catalog[id] || catalog[id].tags?.includes('Boots')) continue;
    const values = traits(catalog[id]);
    for (const key of Object.keys(ownedStats)) ownedStats[key] += values[key];
  }
  const tags = champion.tags ?? [];
  const keystone = (runes?.generalRunes ?? []).map(rune => runeCatalog.get(rune.id)).find(rune => rune?.keystone);
  const support = /^(UTILITY|SUPPORT)$/i.test(position ?? '');
  const adc = /^(ADC|BOTTOM)$/i.test(position ?? '');
  const lean = {
    damage: Math.max(ownedStats.ap, ownedStats.ad) + (adc || tags.includes('Mage') || tags.includes('Assassin') ? .65 : 0)
      + ([8000, 8100].includes(keystone?.tree) ? .25 : 0),
    durable: ownedStats.durable + (tags.includes('Tank') ? .7 : 0) + (keystone?.tree === 8400 ? .4 : 0),
    utility: ownedStats.utility + (support ? 1 : 0) + (keystone?.tree === 8300 ? .3 : 0),
  };
  const automatic = directions.reduce((best, current) => lean[current] > lean[best] ? current : best);
  const spellFocus = ownedStats.ap + (tags.includes('Mage') ? .8 : 0) >= ownedStats.ad + (adc || tags.includes('Marksman') ? .8 : 0);
  const finishedTogether = new Map();
  for (const { choices, games } of finalItems ?? []) {
    const ids = new Set(choices.map(String).filter(id => isCore(catalog[id])));
    if (!completed.every(id => ids.has(id))) continue;
    for (const id of ids) finishedTogether.set(id, (finishedTogether.get(id) ?? 0) + games);
  }
  const candidates = [];
  for (const [id, item] of Object.entries(catalog)) {
    if (!isCore(item) || inventory.has(id) || (item.group && occupiedGroups.has(item.group))) continue;
    if (resource !== 'MANA' && (item.stats?.FlatMPPoolMod || item.tags?.some(tag => tag === 'Mana' || tag === 'ManaRegen'))) continue;
    const { ap, ad, durable, utility } = traits(item);
    const alignedDamage = spellFocus ? ap : ad;
    const wrongDamage = spellFocus ? ad : ap;
    const cost = remainingCost(id, catalog, inventory);
    const usesComponents = cost < item.gold.total;
    const scores = {
      damage: alignedDamage * 2.5 + durable * .25 + utility * .2 - wrongDamage * 2,
      durable: durable * 2.5 + alignedDamage * .45 + utility * .2 - wrongDamage * 1.5,
      utility: utility * 2.35 + alignedDamage * .55 + durable * .35 - wrongDamage * 1.5,
    };
    candidates.push({ id, item, cost, usesComponents, scores, cooccurrence: finishedTogether.get(id) ?? 0 });
  }
  function rank(direction, useStats) {
    return candidates.filter(candidate => candidate.scores[direction] >= 1)
      .map(candidate => [candidate, candidate.scores[direction] + (candidate.usesComponents ? .65 : 0) +
        (useStats ? Math.min(1.5, Math.log2(1 + candidate.cooccurrence) / 3) : 0)])
      .sort(([, a], [, b]) => b - a).map(([candidate]) => candidate);
  }
  function row(candidate, direction, useStats) {
    const { item, id, cost, usesComponents, cooccurrence } = candidate;
    const reasons = [`${directionLabels[direction]} · 보유 아이템·룬 기반 제안`];
    if (useStats && cooccurrence) reasons.push(`같은 포지션의 최종 장비 표본 ${cooccurrence}경기`);
    const stats = item.stats ?? {};
    const labels = direction === 'damage' ? [['FlatMagicDamageMod', '주문'], ['FlatPhysicalDamageMod', '공격']] :
      direction === 'durable' ? [['FlatArmorMod', '방어'], ['FlatSpellBlockMod', '마저'], ['FlatHPPoolMod', '체력']] :
        [['FlatMovementSpeedMod', '이속']];
    const benefits = labels.flatMap(([key, label]) => stats[key] > 0 ? [`${label} +${stats[key]}`] : []);
    if (direction === 'damage' && item.tags?.some(tag => tag === 'MagicPenetration' || tag === 'ArmorPenetration')) benefits.push('관통');
    if (direction === 'utility' && item.tags?.includes('Slow')) benefits.push('둔화');
    if (direction === 'utility' && item.tags?.includes('AbilityHaste')) benefits.push('스킬 가속');
    if (benefits.length) reasons.push(benefits.slice(0, 2).join(', '));
    if (usesComponents) reasons.push('보유 부품 반영');
    const beginnerDescription = [
      beginnerBenefit(item, direction),
      useStats && cooccurrence ? `같은 포지션에서 최종 장비로 사용한 표본이 ${cooccurrence}경기 있어요.` : undefined,
      usesComponents ? '이미 가진 부품을 쓸 수 있어 지금 필요한 골드가 줄어요.' : undefined,
    ].filter(Boolean).join(' ');
    return { id, name: item.name, icon: gameIcon(version, 'item', `${id}.png`), effect: itemEffect(item), description: reasons.join(' · '), beginnerDescription,
      value: `${cost.toLocaleString('ko-KR')} G`, note: !Number.isFinite(gold) ? undefined : gold >= cost ? '골드 충족' : `${Math.ceil(cost-gold).toLocaleString('ko-KR')} G 부족` };
  }
  const primary = rank(automatic, true);
  const automaticRows = primary.slice(0, 2).map(candidate => row(candidate, automatic, true));
  const alternative = directions.filter(direction => direction !== automatic).sort((a, b) => lean[b] - lean[a])
    .flatMap(direction => rank(direction, false).slice(0, 3).map(candidate => [direction, candidate]))
    .find(([, candidate]) => !automaticRows.some(entry => entry.id === candidate.id));
  if (alternative) automaticRows.push(row(alternative[1], alternative[0], false));
  return { focus: directionLabels[automatic], rowsByDirection: { auto: automaticRows,
    ...Object.fromEntries(directions.map(direction => [direction, rank(direction, false).slice(0, 3).map(candidate => row(candidate, direction, false))])) } };
}

module.exports = { recommendItems, remainingCost };
