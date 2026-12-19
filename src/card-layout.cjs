const { readFileSync, renameSync, writeFileSync } = require('node:fs');
const { t } = require('./locale.cjs');

const eventNames = {
  get ChampionKill() { return t('챔피언 처치', 'Champion kill'); },
  get DragonKill() { return t('드래곤 처치', 'Dragon slain'); },
  get BaronKill() { return t('내셔 남작 처치', 'Baron Nashor slain'); },
  get HeraldKill() { return t('협곡의 전령 처치', 'Rift Herald slain'); },
  get TurretKilled() { return t('포탑 파괴', 'Turret destroyed'); },
  get InhibKilled() { return t('억제기 파괴', 'Inhibitor destroyed'); },
};
const defaultEventTypes = Object.keys(eventNames);
const defaultAppearance = { opacity: 30, background: '#0e141d', textSize: 100, healthWarning: 25, healthCritical: 10, healthPulse: true, showLead: true, allyStar: true, enemyStar: true, beginnerMode: false, teamWidth: 680, eventColumns: 2, eventRows: 6, eventTypes: defaultEventTypes };
const eventLayoutLimits = { eventColumns: 4, eventRows: 6 };
const maxRecentEvents = eventLayoutLimits.eventColumns * eventLayoutLimits.eventRows;
const legacyOpggCards = ['builds', 'rates', 'matchups'];
const retiredCards = [...legacyOpggCards, 'opgg', 'skills', 'runes', 'spells', 'items'];

function migrateLayout(layout, cornerLayout) {
  const { positions, folded, hiddenCards } = layout;
  if (!cornerLayout) {
    positions.delete('champion');
    positions.delete('team');
  }
  for (const id of retiredCards) {
    positions.delete(id);
    folded.delete(id);
    hiddenCards.delete(id);
    layout.sizes.delete(id);
  }
  return layout;
}

function isValidTextSize(value) {
  return Number.isInteger(value) && value >= 80 && value <= 125;
}

function areValidHealthThresholds(warning, critical) {
  return Number.isInteger(warning) && Number.isInteger(critical) && critical >= 1 && critical < warning && warning <= 100;
}

function isValidTeamWidth(value) {
  return Number.isInteger(value) && value >= 400 && value <= 900;
}

function isValidEventLayout(key, value) {
  return Number.isInteger(value) && value >= 1 && value <= eventLayoutLimits[key];
}

function isValidEventTypes(value) {
  return Array.isArray(value) && value.length <= defaultEventTypes.length &&
    value.every(type => typeof type === 'string' && Object.hasOwn(eventNames, type)) && new Set(value).size === value.length;
}

function isValidOpggSection(value) {
  return legacyOpggCards.includes(value);
}

function isValidMainSection(value) {
  return ['champion', 'runes', 'spells', 'opgg'].includes(value);
}

function loadCardLayout(path) {
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    const { healthWarning, healthCritical } = data?.appearance ?? {};
    const validThresholds = areValidHealthThresholds(healthWarning, healthCritical);
    const legacyEventDefaults = !data?.eventGridVersion && data?.appearance?.eventColumns === 3 && data?.appearance?.eventRows === 4;
    return migrateLayout({
      positions: new Map(Object.entries(data?.positions ?? {}).filter(([, point]) =>
        Number.isSafeInteger(point?.x) && Number.isSafeInteger(point?.y) && point.x >= 0 && point.y >= 0)),
      folded: new Set(Array.isArray(data?.folded) ? data.folded.filter(id => typeof id === 'string') : []),
      overlayEnabled: data?.overlayEnabled === true,
      opggSection: isValidOpggSection(data?.opggSection) ? data.opggSection : 'builds',
      mainSection: isValidMainSection(data?.mainSection) ? data.mainSection : 'champion',
      hiddenCards: new Set(Array.isArray(data?.hiddenCards) ? data.hiddenCards.filter(id => typeof id === 'string') : []),
      appearance: {
        opacity: Number.isInteger(data?.appearance?.opacity) && data.appearance.opacity >= 0 && data.appearance.opacity <= 100
          ? data.appearance.opacity : defaultAppearance.opacity,
        background: typeof data?.appearance?.background === 'string' && /^#[\da-f]{6}$/i.test(data.appearance.background)
          ? data.appearance.background : defaultAppearance.background,
        textSize: isValidTextSize(data?.appearance?.textSize) ? data.appearance.textSize : defaultAppearance.textSize,
        healthWarning: validThresholds ? healthWarning : defaultAppearance.healthWarning,
        healthCritical: validThresholds ? healthCritical : defaultAppearance.healthCritical,
        healthPulse: data?.appearance?.healthPulse !== false,
        showLead: data?.appearance?.showLead !== false,
        allyStar: data?.appearance?.allyStar !== false,
        enemyStar: data?.appearance?.enemyStar !== false,
        beginnerMode: data?.appearance?.beginnerMode === true,
        teamWidth: isValidTeamWidth(data?.appearance?.teamWidth) ? data.appearance.teamWidth : defaultAppearance.teamWidth,
        eventColumns: !legacyEventDefaults && isValidEventLayout('eventColumns', data?.appearance?.eventColumns)
          ? data.appearance.eventColumns : defaultAppearance.eventColumns,
        eventRows: !legacyEventDefaults && isValidEventLayout('eventRows', data?.appearance?.eventRows)
          ? data.appearance.eventRows : defaultAppearance.eventRows,
        eventTypes: isValidEventTypes(data?.appearance?.eventTypes) ? data.appearance.eventTypes : defaultEventTypes,
      },
      sizes: new Map(Object.entries(data?.sizes ?? {}).filter(([, size]) =>
        Number.isSafeInteger(size?.width) && Number.isSafeInteger(size?.height) && size.width > 0 && size.height > 0)),
    }, data?.cornerLayout === true);
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not load card layout:', error.message);
    return { positions: new Map(), folded: new Set(), hiddenCards: new Set(), sizes: new Map(), overlayEnabled: false, opggSection: 'builds', mainSection: 'champion', appearance: { ...defaultAppearance } };
  }
}

function saveCardLayout(path, { positions, folded, hiddenCards, sizes, overlayEnabled, opggSection, mainSection, appearance }) {
  try {
    const temporary = `${path}.tmp`;
    writeFileSync(temporary, JSON.stringify({
      cornerLayout: true,
      eventGridVersion: 1,
      positions: Object.fromEntries(positions), folded: [...folded],
      hiddenCards: [...hiddenCards],
      sizes: Object.fromEntries(sizes), overlayEnabled, opggSection, mainSection, appearance,
    }), 'utf8');
    renameSync(temporary, path);
  } catch (error) {
    console.error('Could not save card layout:', error.message);
  }
}

module.exports = { loadCardLayout, saveCardLayout, isValidTextSize, isValidOpggSection, isValidMainSection, areValidHealthThresholds, isValidTeamWidth, isValidEventLayout, isValidEventTypes, maxRecentEvents, eventNames, defaultEventTypes };
