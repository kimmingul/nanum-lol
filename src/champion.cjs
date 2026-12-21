const axios = require('axios');
const { teamGrowth } = require('./team-growth.cjs');
const { readFileSync } = require('node:fs');
const { Agent } = require('node:https');
const { join } = require('node:path');
const { readMeta, teamRoles } = require('./private-backend.cjs');
const { gameIcon, buildStatsCards, itemEffect, runeEffect } = require('./visuals.cjs');
const { maxRecentEvents, eventNames, defaultEventTypes } = require('./card-layout.cjs');
const { recommendItems } = require('./next-items.cjs');
const { t, locale, riotLocale } = require('./locale.cjs');

const game = axios.create({
  baseURL: 'https://127.0.0.1:2999/liveclientdata/',
  httpsAgent: new Agent({ ca: readFileSync(join(__dirname, 'riotgames.pem')) }),
  proxy: false,
  timeout: 2500,
  maxRedirects: 0,
});
const cdn = 'https://ddragon.leagueoflegends.com';
const upgradedSpellArt = {
  S12_SummonerTeleportUpgrade: ['SummonerTeleport', 'unleashed_teleport_new',
    () => t('짧은 정신 집중 후 아군 대상에게 이동합니다. 기본 순간이동보다 이동 속도가 크게 증가합니다.',
      'After a brief channel, teleport to an allied target. Grants much more movement speed than base Teleport.'),
    () => t('강력 순간이동', 'Unleashed Teleport')],
  S5_SummonerSmitePlayerGanker: ['SummonerSmite', 'avatarsmite_firstupgrade',
    () => t('몬스터 또는 미니언에게 고정 피해를 입힙니다. 적 챔피언에게도 사용할 수 있으며, 피해를 주고 둔화시킵니다.',
      'Deals true damage to a monster or minion. Can also be used on enemy champions, damaging and slowing them.'),
    () => t('강력 강타', 'Unleashed Smite')],
  SummonerSmiteAvatarOffensive: ['SummonerSmite', '1101_smite'],
  SummonerSmiteAvatarUtility: ['SummonerSmite', '1102_smite'],
  SummonerSmiteAvatarDefensive: ['SummonerSmite', '1103_smite'],
};
const dragon = axios.create({ baseURL: cdn, timeout: 5000, maxRedirects: 0 });
let catalog;
const cards = new Map();
// Fetch localized Data Dragon JSON; fall back to en_US when the locale is unavailable.
async function dragonData(version, path, signal, lang = riotLocale()) {
  try {
    return (await dragon.get(`/cdn/${version}/data/${lang}/${path}`, { signal })).data;
  } catch (error) {
    if (signal?.aborted || lang === 'en_US') throw error;
    return dragonData(version, path, signal, 'en_US');
  }
}

function riotId(player) {
  return player?.riotId || (player?.riotIdGameName && player?.riotIdTagLine &&
    `${player.riotIdGameName}#${player.riotIdTagLine}`);
}

function ownChampion(active, roster) {
  if (!Array.isArray(roster)) return null;
  const id = riotId(active);
  if (id) {
    const byId = roster.filter(player => riotId(player) === id);
    if (byId.length) return byId.length === 1 ? byId[0] : null;
  }
  if (!active?.summonerName) return null;
  const byName = roster.filter(player => (!id || !riotId(player)) &&
    player.summonerName === active.summonerName);
  return byName.length === 1 ? byName[0] : null;
}

function championEntry(player, data) {
  const raw = /^game_character_displayname_(\w+)$/.exec(player.rawChampionName ?? '')?.[1];
  const key = raw?.toLowerCase();
  return Object.values(data).find(entry => entry.id.toLowerCase() === key) ??
    Object.values(data).find(entry => entry.name === player.championName);
}

function plainText(text) {
  return text.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]+>/g, '').trim();
}

const shardNames = () => ({
  5001: t('성장 체력', 'Scaling Health'), 5002: t('방어력', 'Armor'), 5003: t('마법 저항력', 'Magic Resist'), 5005: t('공격 속도', 'Attack Speed'),
  5007: t('스킬 가속', 'Ability Haste'), 5008: t('적응형 능력치', 'Adaptive Force'), 5010: t('이동 속도', 'Move Speed'), 5011: t('체력', 'Health'), 5013: t('강인함 및 둔화 저항', 'Tenacity and Slow Resist'),
});

function selectedRunes(fullRunes, catalog, version) {
  const sections = { keystone: t('핵심 룬', 'Keystone'), primary: t('주 룬', 'Primary runes'), secondary: t('보조 룬', 'Secondary runes'),
    shards: t('능력치 파편', 'Stat shards'), other: t('기타 룬', 'Other runes') };
  const general = fullRunes?.generalRunes ?? [];
  const primaryTree = fullRunes?.primaryRuneTree?.id ??
    catalog.get(general.find(rune => catalog.get(rune.id)?.keystone)?.id)?.tree;
  const groups = new Map();
  for (const rune of general) {
    const detail = catalog.get(rune.id);
    const group = detail?.keystone ? sections.keystone : !detail ? sections.other :
      primaryTree == null || detail.tree === primaryTree ? sections.primary : sections.secondary;
    const row = {
      name: detail?.name ?? rune.displayName ?? `#${rune.id}`,
      description: plainText(detail?.shortDesc ?? ''),
      effect: runeEffect(detail),
      icon: detail && gameIcon(version, 'perk', `${rune.id}.png`, `cdn/img/${detail.icon}`),
    };
    if (groups.has(group)) groups.get(group).push(row);
    else groups.set(group, [row]);
  }
  const shards = (fullRunes?.statRunes ?? []).map(({ id }) => ({
    name: shardNames()[id] ?? `#${id}`,
  }));
  if (shards.length) groups.set(sections.shards, shards);
  return [sections.keystone, sections.primary, sections.secondary, sections.shards, sections.other].flatMap(section =>
    (groups.get(section) ?? []).map((row, index) => index === 0 ? { ...row, section } : row));
}
async function loadChampion(signal, includeStats, growthState) {
  const [{ data: active }, { data: roster }, { data: gameMode } = {}] = await Promise.all([
    game.get('activeplayer', { signal }),
    game.get('playerlist', { signal }),
    includeStats ? game.get('gamestats', { signal }) : undefined,
  ]);
  const sampledAt = Date.now();
  const player = ownChampion(active, roster);
  if (!player) return null;
  const roleNames = [t('탑', 'Top'), t('정글', 'Jungle'), t('미드', 'Mid'), t('원딜', 'ADC'), t('서폿', 'Support')];
  const roles = { TOP: 0, JUNGLE: 1, MIDDLE: 2, MID: 2, BOTTOM: 3, ADC: 3, UTILITY: 4, SUPPORT: 4 };
  const positionOf = member => roles[member.position?.toUpperCase()];
  let inferredSelf;
  if (player.team && positionOf(player) === undefined) {
    const teammates = roster.filter(member => member !== player && member.team === player.team);
    const occupied = new Set(teammates.map(positionOf));
    if (teammates.length === 4 && occupied.size === 4 && !occupied.has(undefined)) {
      inferredSelf = roleNames.findIndex((_, order) => !occupied.has(order));
    }
  }


  const lang = riotLocale();
  if (!catalog || catalog.lang !== lang || Date.now() >= catalog.until) {
    const { data: realm } = await dragon.get('/realms/kr.json', { signal });
    const version = realm?.n?.champion;
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
      throw new Error('Unexpected Data Dragon champion version');
    }
    const [index, items, runes, spells] = await Promise.all(
      ['champion', 'item', 'runesReforged', 'summoner'].map(name => dragonData(version, `${name}.json`, signal, lang)),
    );
    if (version !== catalog?.version || lang !== catalog?.lang) cards.clear();
    catalog = {
      version, lang, data: index.data, items: items.data, spells: spells.data,
      runes: new Map(runes.flatMap(path => path.slots.flatMap((slot, index) =>
        slot.runes.map(rune => [rune.id, { ...rune, tree: path.id, keystone: index === 0 }])))),
      until: Date.now() + 60 * 60 * 1000,
    };
  }
  const { version, data } = catalog;
  const entry = championEntry(player, data);
  if (!entry || !/^\w+$/.test(entry.id)) return null;
  const cardKey = `${catalog.lang}:${entry.id}`;
  if (!cards.has(cardKey)) {
    const details = await dragonData(version, `champion/${entry.id}.json`, signal, catalog.lang);
    const champion = details.data[entry.id];
    cards.set(cardKey, {
      name: champion.name,
      title: champion.title,
      version,
      icon: gameIcon(version, 'champion', `${entry.id}.png`),
      skills: [champion.passive, ...champion.spells].map((spell, index) => {
        const description = plainText(spell.description ?? '');
        return {
          key: ['P', 'Q', 'W', 'E', 'R'][index],
          name: spell.name,
          icon: spell.image?.full ? gameIcon(version, index === 0 ? 'passive' : 'spell', spell.image.full) : undefined,
          description,
          effect: description,
        };
      }),
    });
  }
  let statsCards;
  if (includeStats) {
    const position = teamRoles[positionOf(player) ?? inferredSelf];
    const stats = await readMeta(position, Number(entry.key), version.split('.').slice(0, 2).join('.'), signal);
    statsCards = buildStatsCards(stats, catalog, position);
    if (gameMode?.mapNumber === 11 && gameMode.gameMode === 'CLASSIC') {
      statsCards.nextItems = recommendItems({ catalog: catalog.items, version,
        items: player.items, champion: entry, position, runes: active.fullRunes, runeCatalog: catalog.runes,
        finalItems: stats?.finalItems, gold: active.currentGold, resource: active.championStats?.resourceType });
    }
    statsCards.matchups.opponents = player.team ? roster.filter(other => other.team && other.team !== player.team)
      .flatMap(other => {
        const opponent = championEntry(other, data);
        return opponent ? [{ id: opponent.id, name: opponent.name, icon: gameIcon(version, 'champion', `${opponent.id}.png`) }] : [];
      }) : [];
  }
  function spellRows(member) {
    return ['summonerSpellOne', 'summonerSpellTwo'].flatMap((slot, index) => {
      const spell = member.summonerSpells?.[slot];
      if (!spell) return [];
      const id = /^GeneratedTip_SummonerSpell_(\w+)_DisplayName$/.exec(spell.rawDisplayName ?? '')?.[1];
      const upgraded = id && upgradedSpellArt[id];
      const detail = catalog.spells[upgraded?.[0] ?? id];
      const icon = upgraded ? {
        src: `https://raw.communitydragon.org/latest/game/data/spells/icons2d/${upgraded[1]}.png`,
        fallback: `${cdn}/cdn/${version}/img/spell/${detail?.image.full ?? `${upgraded[0]}.png`}`,
      } : detail && gameIcon(version, 'spell', detail.image.full);
      const description = upgraded?.[2]?.() ?? plainText(detail?.description ?? '');
      return [{
        key: `#${index + 1}`, name: upgraded?.[3]?.() ?? detail?.name ?? spell.displayName ?? id ?? t('주문 미확인', 'Unknown spell'),
        description, effect: description,
        icon,
      }];
    });
  }
  function itemRows(member) {
    return (member.items ?? []).filter(item => item.itemID > 0).map(item => {
      const detail = catalog.items[item.itemID];
      return {
        slot: item.slot,
        name: detail?.name ?? item.displayName ?? `#${item.itemID}`,
        key: item.count > 1 ? `×${item.count}` : '',
        icon: gameIcon(version, 'item', `${item.itemID}.png`),
        effect: itemEffect(detail),
      };
    });
  }
  function itemBonuses(member) {
    const fields = [
      ['FlatPhysicalDamageMod', t('공격', 'AD'), ''], ['FlatMagicDamageMod', t('주문', 'AP'), ''],
      ['FlatArmorMod', t('방어', 'Armor'), ''], ['FlatSpellBlockMod', t('마저', 'MR'), ''],
      ['FlatMovementSpeedMod', t('이속', 'MS'), ''], ['PercentMovementSpeedMod', t('이속', 'MS'), '%'],
      ['PercentAttackSpeedMod', t('공속', 'AS'), '%'],
    ];
    const totals = new Map(fields.map(([, name]) => [name, []]));
    const details = [];
    const inventory = (member.items ?? []).map(item => catalog.items[item.itemID]).filter(Boolean);
    for (const [key, name, unit] of fields) {
      const contributors = inventory.filter(item => Number.isFinite(item.stats?.[key]) && item.stats[key] > 0);
      if (!contributors.length) continue;
      const format = value => `+${Number((value * (unit ? 100 : 1)).toFixed(2))}${unit}`;
      const total = contributors.reduce((sum, item) => sum + item.stats[key], 0);
      totals.get(name).push(format(total));
      details.push(`${name}: ${contributors.map(item => `${item.name} ${format(item.stats[key])}`).join(', ')}`);
    }
    return { summary: Array.from(totals, ([name, values]) => [name, values.join(' / ') || '0']), details };
  }
  const team = { allies: [], opponents: [] };
  const growth = teamGrowth(growthState, roster, player.team, positionOf, catalog.items, gameMode?.gameTime);
  const number = value => Number.isFinite(value) && value >= 0 ? Math.floor(value).toLocaleString(locale() === 'ko' ? 'ko-KR' : 'en-US') : '—';
  const statLabels = [
    ['attackDamage', t('공격', 'AD')], ['abilityPower', t('주문', 'AP')],
    ['armor', t('방어', 'Armor')], ['magicResist', t('마저', 'MR')],
    ['moveSpeed', t('이속', 'MS')], ['attackSpeed', t('공속', 'AS'), 2],
  ];
  const ownBonuses = new Map(itemBonuses(player).summary);
  const combatStats = statLabels.flatMap(([key, label, digits = 0]) => {
    const value = active.championStats?.[key];
    return Number.isFinite(value) ? [[label, Number(value.toFixed(digits)), ownBonuses.get(label) ?? '0']] : [];
  });
  const extraStats = [
    ['attackRange', t('사거리', 'Range'), ''], ['abilityHaste', t('스킬 가속', 'Ability haste'), ''],
    ['critChance', t('치명타 확률', 'Crit chance'), '%'], ['lifeSteal', t('생명력 흡수', 'Life steal'), '%'],
  ].flatMap(([key, label, unit]) => {
    const value = active.championStats?.[key];
    return Number.isFinite(value) ? [`${label} ${Number((value * (unit ? 100 : 1)).toFixed(2))}${unit}`] : [];
  });
  const { resourceType, resourceValue, resourceMax } = active.championStats ?? {};
  const resourceNames = { MANA: t('마나', 'Mana'), ENERGY: t('기력', 'Energy'), HEAT: t('열', 'Heat'), RAGE: t('분노', 'Rage'), FURY: t('분노', 'Fury'), GRIT: t('투지', 'Grit'), FEROCITY: t('포악함', 'Ferocity') };
  const resource = Number.isFinite(resourceValue) && resourceValue >= 0 && Number.isFinite(resourceMax) && resourceMax > 0
    ? { name: resourceNames[resourceType] ?? t('자원', 'Resource'), value: resourceValue, max: resourceMax } : undefined;
  for (const member of roster) {
    if (!member.team || !player.team) continue;
    const champion = championEntry(member, data);
    const dead = member.isDead === true;
    const respawnAt = dead && Number.isFinite(member.respawnTimer) && member.respawnTimer >= 0
      ? sampledAt + member.respawnTimer * 1000 : undefined;
    const self = member === player;
    const notes = [dead ? t('사망', 'Dead') : member.isDead === false ? t('생존', 'Alive') : t('상태 미확인', 'Status unknown')];
    if (self) {
      notes.push(t(`골드 ${number(active.currentGold)}`, `Gold ${number(active.currentGold)}`));
    }
    const order = positionOf(member) ?? (self ? inferredSelf : undefined) ?? roleNames.length;
    const role = roleNames[order];
    team[member.team === player.team ? 'allies' : 'opponents'].push({
      name: champion?.name ?? member.championName ?? t('챔피언 미확인', 'Unknown champion'),
      observedName: member.championName ?? champion?.name,
      bot: member.isBot === true,
      growth: growth.get(member),
      playerId: member.isBot === true ? undefined : riotId(member),
      championId: champion?.id,
      championKey: Number(champion?.key),
      respawnAt,
      self,
      combatStats: self && combatStats.length ? combatStats : undefined,
      resource: self ? resource : undefined,
      extraStats: self ? extraStats : undefined,
      itemBonuses: self ? undefined : itemBonuses(member),
      icon: champion && gameIcon(version, 'champion', `${champion.id}.png`),
      order,
      level: number(member.level),
      key: `${role ? `${role} · ` : ''}Lv. ${number(member.level)}`,
      description: notes.join(' · '),
      value: ['kills', 'deaths', 'assists'].map(key => number(member.scores?.[key])).join('/'),
      note: 'K/D/A',
      scores: { cs: member.scores?.creepScore, vision: member.scores?.wardScore },
      picks: spellRows(member),
      inventory: itemRows(member),
      tone: dead ? 'dead' : member.isDead === false ? 'alive' : undefined,
    });
  }
  for (const rows of Object.values(team)) rows.sort((a, b) => a.order - b.order);
  return {
    maxHealth: Math.round(active.championStats?.maxHealth),
    ...cards.get(cardKey),
    position: positionOf(player) ?? inferredSelf,
    ...statsCards,
    team,
    runes: selectedRunes(active.fullRunes, catalog.runes, version),
    spells: spellRows(player),
  };
}

async function readMatchSample(signal, eventTypes = defaultEventTypes) {
  const { data } = await game.get('allgamedata', { signal });
  const player = ownChampion(data.activePlayer, data.allPlayers);
  const end = data.events?.Events?.find(event => event.EventName === 'GameEnd');
  const actors = new Map();
  const championNames = new Map();
  for (const member of data.allPlayers ?? []) {
    if (!member.team) continue;
    const localizedName = catalog && championEntry(member, catalog.data)?.name || member.championName;
    for (const name of [riotId(member), member.summonerName, member.riotIdGameName]) {
      if (typeof name !== 'string' || !name) continue;
      if (!actors.has(name)) actors.set(name, member.team);
      else if (actors.get(name) !== member.team) actors.set(name, null);
      if (!championNames.has(name)) championNames.set(name, localizedName);
      else if (championNames.get(name) !== localizedName) championNames.set(name, null);
    }
  }
  const teamSummary = { ally: { kills: 0, deaths: 0, objectives: [] }, enemy: { kills: 0, deaths: 0, objectives: [] } };
  const sideOf = team => !team || !player?.team ? undefined : team === player.team ? 'ally' : 'enemy';
  for (const member of data.allPlayers ?? []) {
    const totals = teamSummary[sideOf(member.team)];
    if (!totals) continue;
    totals.kills += member.scores?.kills ?? 0;
    totals.deaths += member.scores?.deaths ?? 0;
  }
  const seen = new Set();
  for (const event of data.events?.Events ?? []) {
    const type = event.EventName;
    if (!['DragonKill', 'HeraldKill', 'BaronKill', 'TurretKilled'].includes(type) || !Number.isFinite(event.EventTime)) continue;
    if (event.EventID != null && seen.has(event.EventID)) continue;
    seen.add(event.EventID);
    const owner = /^Turret_T(Order|Chaos)_/.exec(event.TurretKilled ?? '')?.[1]?.toUpperCase();
    const side = sideOf(owner ? (owner === 'ORDER' ? 'CHAOS' : 'ORDER') : actors.get(event.KillerName));
    teamSummary[side]?.objectives.push({ type, seconds: event.EventTime, dragon: event.DragonType });
  }
  const events = (data.events?.Events ?? []).flatMap(event => {
    const label = eventNames[event.EventName];
    if (!label || !eventTypes.includes(event.EventName) || !Number.isFinite(event.EventTime)) return [];
    const actor = actors.get(event.KillerName);
    const owningSide = /^Turret_T(Order|Chaos)_/.exec(event.TurretKilled ?? '')?.[1]?.toUpperCase();
    const eventTeam = actor ?? (owningSide === 'ORDER' ? 'CHAOS' : owningSide === 'CHAOS' ? 'ORDER' : undefined);
    const side = eventTeam && player?.team ? eventTeam === player.team ? 'ally' : 'enemy' : 'unknown';
    const killer = event.EventName === 'ChampionKill' ? championNames.get(event.KillerName) : undefined;
    const victim = killer ? championNames.get(event.VictimName) : undefined;
    return [{ type: event.EventName, label: killer && victim ? `${label} · ${killer} → ${victim}` : label, seconds: event.EventTime, side }];
  }).slice(-maxRecentEvents).reverse();
  return {
    ended: Boolean(end), result: end?.Result,
    account: riotId(player) ?? player?.summonerName,
    champion: player?.rawChampionName ?? player?.championName,
    name: player && (catalog && championEntry(player, catalog.data)?.name || player.championName),
    mode: data.gameData?.gameMode,
    seconds: data.gameData?.gameTime,
    events,
    teamSummary: player?.team ? teamSummary : undefined,
    scores: player?.scores,
  };
}

module.exports = { loadChampion, ownChampion, championEntry, readMatchSample };
