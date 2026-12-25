const byId = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const main = params.get('card') === 'champion';
const toggle = byId('toggle');
const fold = byId('fold');
const title = params.get('title');
toggle.hidden = !main;
toggle.addEventListener('click', () => window.championCard.action('overlay'));
fold.addEventListener('click', () => window.championCard.action('fold'));
if (main) {
  const reset = byId('reset-positions');
  reset.hidden = false;
  reset.addEventListener('click', () => window.championCard.action('reset-positions'));
} else {
  const close = byId('close-card');
  close.hidden = false;
  close.addEventListener('click', () => window.championCard.action('close'));
}
byId('card-header').addEventListener('pointerdown', event => {
  if (event.button === 0 && !event.target.closest('button')) window.championCard.action('drag');
});

const details = byId('details');
const detailsContent = byId('details-content');
const header = byId('card-header');
const appearance = byId('appearance');
const visibility = byId('card-visibility');
const team = params.get('card') === 'team';
const teamModes = byId('team-modes');
let compact = false;
if (team) {
  fold.hidden = true;
  teamModes.hidden = false;
  for (const button of teamModes.children) {
    button.addEventListener('click', () => window.championCard.action(button.dataset.mode));
  }
}
const tooltip = byId('card-tooltip');
let cardCursor;
let supportsProfiles;
const profiles = new Map();
let clickedBonus;
let hoveredProfile;
let tooltipText;

function divisionOf(rank) {
  return !['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(rank.tier) && ['I', 'II', 'III', 'IV'].includes(rank.division)
    ? rank.division : '';
}

function rankText(rank) {
  if (rank.tier === 'UNRANKED') return t('솔로 랭크 미배치', 'Ranked Solo unranked');
  const lp = Number.isInteger(rank.leaguePoints) ? ` · ${rank.leaguePoints} LP` : '';
  const title = [t('솔로 랭크', 'Ranked Solo'), rank.tier, divisionOf(rank)].filter(Boolean).join(' ');
  return [title + lp, winRate(rank)].filter(Boolean).join('\n');
}

function winRate({ wins, losses }) {
  if (!wins && !losses) return '';
  const rate = (100 * wins / (wins + losses)).toFixed(1);
  return t(`승률 ${rate}% (${wins}승 ${losses}패)`, `Win rate ${rate}% (${wins}W ${losses}L)`);
}

function renderRank(slot) {
  const profile = profiles.get(slot.dataset.profileHover);
  const rank = profile?.soloRank;
  if (!rank) {
    slot.textContent = supportsProfiles && !profile ? '···' : '?';
    return;
  }
  slot.replaceChildren();
  const file = rank.tier === 'UNRANKED' ? 'unranked.svg' : `${rank.tier.toLowerCase()}.png`;
  const icon = image({ src: `ranks/${file}` }, rank.tier);
  icon.className = 'rank-icon';
  slot.append(icon);
  const division = divisionOf(rank);
  if (compact && division) slot.append(text('span', division));
}

function profileTooltip(id) {
  if (!supportsProfiles) return t('LoL 서버 지역을 확인할 수 없습니다', 'Could not identify the League region');
  const profile = profiles.get(id);
  if (!profile) return t('OP.GG 전적 조회 중…', 'Loading OP.GG profile…');
  if (profile.unavailable) return t('OP.GG 전적을 확인할 수 없습니다', 'OP.GG profile unavailable');
  const { level, soloRank, champion } = profile;
  const lines = [level ? `OP.GG · ${t('계정 레벨', 'Account level')} ${level}` : 'OP.GG'];
  lines.push(soloRank ? rankText(soloRank) : t('솔로 랭크 확인 불가', 'Solo rank unavailable'));
  if (champion) {
    const { name, record } = champion;
    lines.push(t(`이번 시즌 솔로 랭크 · ${name}`, `Season Ranked Solo · ${name}`));
    if (record) {
      lines.push(winRate(record));
      if (record.kda) lines.push(t(`평균 K/D/A ${record.kda}`, `Avg K/D/A ${record.kda}`));
    } else {
      lines.push(t('주요 챔피언 목록에 없음', 'Not among most-played champions'));
    }
  }
  return lines.join('\n');
}
window.championCard.onCardCursor(cursor => {
  cardCursor = cursor;
  updateTooltip();
});
window.addEventListener('resize', updateTooltip);
if (team) {
  window.championCard.onTeamProfile((id, result) => {
    if (id === null) {
      profiles.clear();
      for (const slot of details.querySelectorAll('.rank-badge')) slot.replaceChildren();
      hoveredProfile = undefined;
      tooltip.hidden = true;
      return;
    }
    profiles.set(id, result);
    for (const slot of details.querySelectorAll('.rank-badge')) {
      if (slot.dataset.profileHover === id) renderRank(slot);
    }
    if (hoveredProfile === id) updateTooltip();
  });
  details.addEventListener('click', event => {
    const button = event.target.closest('[data-bonus-id]');
    if (!button) return;
    clickedBonus = clickedBonus === button.dataset.bonusId ? undefined : button.dataset.bonusId;
    cardCursor = { x: event.clientX, y: event.clientY };
    updateTooltip();
  });
}

function updateTooltip() {
  const underCursor = cardCursor && document.elementFromPoint(cardCursor.x, cardCursor.y);
  const bonus = underCursor?.closest('[data-bonus-id]');
  if (bonus?.dataset.bonusId !== clickedBonus) clickedBonus = undefined;
  const target = clickedBonus ? bonus : underCursor?.closest('[data-hover-name], [data-profile-hover]');
  hoveredProfile = target?.dataset.profileHover;
  if (!target) {
    tooltip.hidden = true;
    return;
  }
  if (target.dataset.lastSeen) {
    const seconds = Math.floor((Date.now() - Number(target.dataset.lastSeen)) / 1000);
    const value = target.dataset.percent;
    target.dataset.hoverName = t(`마지막 확인: ${seconds}초 전 · 체력 ${value}%`, `Last seen ${seconds}s ago · Health ${value}%`);
  }
  const name = hoveredProfile ? `${hoveredProfile}\n${profileTooltip(hoveredProfile)}` :
    clickedBonus ? target.dataset.bonusDetail : target.dataset.hoverName;
  if (tooltipText !== name) {
    tooltipText = name;
    tooltip.textContent = name;
  }
  tooltip.hidden = false;
  const rect = target.getBoundingClientRect();
  const width = tooltip.offsetWidth, height = tooltip.offsetHeight;
  const left = Math.max(4, Math.min(window.innerWidth - width - 6, rect.left));
  const preferredTop = rect.top >= height + 7 ? rect.top - height - 5 : rect.bottom + 3;
  const top = Math.max(4, Math.min(window.innerHeight - height - 6, preferredTop));
  tooltip.style.left = `${left - 2}px`;
  tooltip.style.top = `${top - 2}px`;
}
const tabs = main ? byId('main-tabs') : null;
const opggTabs = byId('opgg-tabs');
const opponentTabs = byId('opponent-tabs');
const buildDirections = byId('build-direction');
let buildDirection = 'auto';
let buildData;
buildDirections.addEventListener('click', event => {
  const button = event.target.closest('[data-direction]');
  if (!button || !buildData) return;
  buildDirection = button.dataset.direction;
  renderNextBuild(buildData);
  queueMicrotask(reportSize);
});
let matchupData;
let selectedOpponent = '';
opponentTabs.addEventListener('click', event => {
  const button = event.target.closest('button[data-opponent]');
  if (!button) return;
  selectedOpponent = button.dataset.opponent;
  for (const tab of opponentTabs.children) tab.setAttribute('aria-pressed', String(tab === button));
  renderMatchupRows();
  queueMicrotask(reportSize);
});
for (const group of [tabs, opggTabs]) group?.addEventListener('click', event => {
  const button = event.target.closest('button[data-section]');
  if (button) window.championCard.selectSection(button.dataset.section);
});
const visibilityButtons = new Map();
const visibilityIcons = {
  team: ['#8fd5ff', 'M4 5h16v14H4zM8 5v14m8-14v14M4 12h16'],
};

function createVisibilityIcon(id) {
  const [color, path] = visibilityIcons[id];
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.style.color = color;
  const outline = document.createElementNS(ns, 'path');
  outline.setAttribute('d', path);
  icon.append(outline);
  return icon;
}
if (main) {
  window.championCard.onVisibility(cards => {
    for (const { id, title, hidden } of cards) {
      let button = visibilityButtons.get(id);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'icon-button';
        button.append(createVisibilityIcon(id));
        button.setAttribute('aria-label', t(`${title} 표시`, `Show ${title}`));
        button.addEventListener('click', () => window.championCard.toggleVisibility(id));
        visibilityButtons.set(id, button);
        visibility.append(button);
      }
      button.setAttribute('aria-pressed', String(!hidden));
      button.title = `${title} · ${hidden ? t('숨김', 'Hidden') : t('표시 중', 'Shown')}`;
    }
  });
}
const opacity = byId('opacity');
const opacityValue = byId('opacity-value');
const textSize = byId('text-size');
const textSizeValue = byId('text-size-value');
const warningSlider = byId('health-warning');
const criticalSlider = byId('health-critical');
const pulseCheckbox = byId('health-pulse');
const growthControls = document.querySelectorAll('[data-growth]');
if (main) for (const input of growthControls) {
  input.addEventListener('change', () => window.championCard.setAppearance(input.dataset.growth, input.checked));
}
const widthSlider = byId('team-width');
const eventColumnSlider = byId('event-columns');
const eventRowSlider = byId('event-rows');
let eventColumns, eventRows;
const eventTypeControls = [...document.querySelectorAll('.event-types input')];
let eventTypes = [];
let warningPercent, criticalPercent;
const palette = [
  ['#0e141d', t('기본 남색', 'Default navy')], ['#101010', t('검정', 'Black')], ['#293345', t('청회색', 'Blue-gray')],
  ['#2e2144', t('보라', 'Purple')], ['#19392f', t('초록', 'Green')], ['#492424', t('적갈색', 'Maroon')],
];
const swatches = new Map();
if (main) {
  byId('overlay').classList.add('has-appearance');
  opacity.addEventListener('input', () => {
    opacityValue.value = `${opacity.value}%`;
    window.championCard.setAppearance('opacity', opacity.valueAsNumber);
  });
  textSize.addEventListener('input', () => {
    textSizeValue.value = `${textSize.value}%`;
    window.championCard.setAppearance('textSize', textSize.valueAsNumber);
  });
  for (const [slider, key, unit] of [[warningSlider, 'healthWarning', '%'], [criticalSlider, 'healthCritical', '%'],
    [eventColumnSlider, 'eventColumns', t('단', ' col')], [eventRowSlider, 'eventRows', t('줄', ' rows')]]) {
    slider.addEventListener('input', () => {
      byId(`${slider.id}-value`).value = `${slider.value}${unit}`;
      window.championCard.setAppearance(key, slider.valueAsNumber);
    });
  }
  pulseCheckbox.addEventListener('change', () => window.championCard.setAppearance('healthPulse', pulseCheckbox.checked));
  byId('beginner-mode').addEventListener('change', event => window.championCard.setAppearance('beginnerMode', event.target.checked));
  for (const control of eventTypeControls) control.addEventListener('change', () => {
    window.championCard.setAppearance('eventTypes', eventTypeControls.filter(input => input.checked).map(input => input.value));
  });
  widthSlider.addEventListener('input', () => {
    byId('team-width-value').value = `${widthSlider.value}px`;
    window.championCard.setAppearance('teamWidth', widthSlider.valueAsNumber);
  });
  for (const [color, name] of palette) {
    const button = document.createElement('button');
    button.type = 'button';
    button.style.backgroundColor = color;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => window.championCard.setAppearance('background', color));
    swatches.set(color, button);
    byId('background-colors').append(button);
  }
}

let beginnerMode = false;

window.championCard.onAppearance(({ opacity: alpha, background, textSize: textPercent, healthWarning, healthCritical, healthPulse, teamWidth,
  beginnerMode: beginner, eventColumns: columns, eventRows: rows, eventTypes: types, ...growth }) => {
  beginnerMode = beginner === true;
  eventTypes = types;
  eventColumns = columns;
  eventRows = rows;
  warningPercent = healthWarning;
  criticalPercent = healthCritical;
  const card = byId('overlay');
  card.classList.toggle('health-motion-off', !healthPulse);
  for (const input of growthControls) {
    input.checked = growth[input.dataset.growth] !== false;
    card.classList.toggle(`hide-${input.dataset.growth}`, !input.checked);
  }
  card.style.setProperty('--card-background', background);
  card.style.setProperty('--card-opacity', `${alpha}%`);
  card.style.setProperty('--text-scale', textPercent / 100);
  queueMicrotask(reportSize);
  if (!main) return;
  for (const control of eventTypeControls) control.checked = eventTypes.includes(control.value);
  pulseCheckbox.checked = healthPulse;
  byId('beginner-mode').checked = beginnerMode;
  if (!widthSlider.matches(':active')) widthSlider.value = teamWidth;
  byId('team-width-value').value = `${widthSlider.value}px`;
  for (const [slider, value, unit] of [[eventColumnSlider, columns, t('단', ' col')], [eventRowSlider, rows, t('줄', ' rows')]]) {
    if (!slider.matches(':active')) slider.value = value;
    byId(`${slider.id}-value`).value = `${slider.value}${unit}`;
  }
  if (!opacity.matches(':active')) opacity.value = alpha;
  opacityValue.value = `${opacity.value}%`;
  if (!textSize.matches(':active')) textSize.value = textPercent;
  textSizeValue.value = `${textSize.value}%`;
  warningSlider.min = healthCritical + 1;
  criticalSlider.max = healthWarning - 1;
  if (!warningSlider.matches(':active')) warningSlider.value = healthWarning;
  if (!criticalSlider.matches(':active')) criticalSlider.value = healthCritical;
  byId('health-warning-value').value = `${warningSlider.value}%`;
  byId('health-critical-value').value = `${criticalSlider.value}%`;
  for (const [color, button] of swatches) button.setAttribute('aria-pressed', String(color === background));
});

const cardElement = byId('overlay');
let lastSize;
let lastBonusRegions;

function fitTeamKda(grid) {
  let inset = 50;
  grid.classList.add('measuring-kda');
  for (const stat of grid.querySelectorAll(':scope > .info-row > .stat')) {
    const row = stat.parentElement;
    const label = stat.previousElementSibling;
    const portrait = label.previousElementSibling;
    const { paddingLeft, paddingRight, columnGap } = getComputedStyle(row);
    const available = row.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
      - stat.offsetWidth - (portrait?.offsetWidth ?? 0) - (portrait ? 2 : 1) * parseFloat(columnGap);
    // Keep one inset across both teams, with 14px between the label content and K/D/A.
    inset = Math.min(inset, available - label.offsetWidth + parseFloat(columnGap) - 14);
    if (inset <= 0) break;
  }
  grid.classList.remove('measuring-kda');
  grid.style.setProperty('--kda-inset', `${Math.max(0, Math.floor(inset))}px`);
}

function reportSize() {
  if (cardElement.hidden) return;
  cardElement.classList.add('measure-width');
  const width = Math.ceil(cardElement.getBoundingClientRect().width + 2);
  cardElement.classList.remove('measure-width');
  if (team && !compact && !details.hidden) {
    const grid = byId('rows');
    // Only enlarge detail text if the original layout can accommodate it.
    grid.classList.remove('readable');
    grid.style.removeProperty('--kda-inset');
    const heightLimit = grid.offsetHeight;
    grid.classList.add('readable');
    if (grid.offsetHeight > heightLimit) grid.classList.remove('readable');
    fitTeamKda(grid);
  }
  const chromeHeight = header.offsetHeight + appearance.offsetHeight + visibility.offsetHeight +
    (tabs?.offsetHeight ?? 0) + opggTabs.offsetHeight + buildDirections.offsetHeight + opponentTabs.offsetHeight + 4;
  const bodyHeight = detailsContent.offsetHeight;
  const height = chromeHeight + bodyHeight;
  const scale = bodyHeight ? Math.min(1, Math.max(0, window.innerHeight - chromeHeight) / bodyHeight) : 1;
  details.style.transform = scale < 1 ? `scale(${scale})` : '';
  if (team) {
    const regions = Array.from(details.querySelectorAll('[data-bonus-id]'), button => {
      const { left, top, right, bottom } = button.getBoundingClientRect();
      return [left, top, right, bottom].map(Math.round);
    }).filter(([left, top, right, bottom]) => left < right && top < bottom);
    const key = JSON.stringify(regions);
    if (key !== lastBonusRegions) {
      lastBonusRegions = key;
      window.championCard.reportTeamClickRegions(regions);
    }
  }
  if (lastSize?.width === width && lastSize?.height === height) return;
  lastSize = { width, height };
  window.championCard.reportContentSize(width, height);
}
const sizeObserver = new ResizeObserver(reportSize);
sizeObserver.observe(header);
sizeObserver.observe(detailsContent);
window.addEventListener('resize', reportSize);

function text(tag, value, className) {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  return element;
}

function setIcon(img, icon) {
  img.onerror = icon.fallback ? () => { img.onerror = null; img.src = icon.fallback; } : null;
  img.src = icon.src;
}

function image(icon, name) {
  const img = document.createElement('img');
  img.alt = name;
  img.className = 'game-icon';
  setIcon(img, icon);
  return img;
}

window.championCard.onCard(({ data, enabled, folded, teamMode, section, opggSection }) => {
  if (team) {
    compact = teamMode === 'compact';
    cardElement.classList.toggle('compact', compact);
    for (const button of teamModes.children) button.setAttribute('aria-pressed', String(button.dataset.mode === teamMode));
    if (compact || folded) {
      clickedBonus = undefined;
      byId('rows').classList.remove('readable');
    }
  }
  byId('overlay').hidden = !data;
  if (!data) {
    selectedOpponent = '';
    return;
  }
  queueMicrotask(reportSize);
  toggle.title = enabled ? t('오버레이 끄기', 'Turn overlay off') : t('오버레이 켜기', 'Turn overlay on');
  toggle.setAttribute('aria-label', toggle.title);
  toggle.setAttribute('aria-pressed', String(enabled));
  fold.title = folded ? t('펼치기', 'Expand') : t('접기', 'Collapse');
  fold.setAttribute('aria-label', fold.title);
  fold.setAttribute('aria-expanded', String(!folded));
  const settings = main && section === 'settings';
  details.hidden = folded || settings;
  if (tabs) {
    tabs.hidden = folded;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.section === section));
  }
  appearance.hidden = !settings || folded;
  visibility.hidden = !settings || folded;
  const showOpgg = main && section === 'opgg';
  opggTabs.hidden = !showOpgg || folded;
  for (const tab of opggTabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.section === opggSection));
  opponentTabs.hidden = !showOpgg || folded || opggSection !== 'matchups' || !data.matchups?.opponents?.length;
  buildDirections.hidden = !showOpgg || folded || opggSection !== 'builds' || !data.nextItems;

  byId('name').textContent = main ? data.name : title;
  if (main) {
    const icon = byId('icon');
    if (icon.dataset.asset !== data.icon.src) {
      icon.dataset.asset = data.icon.src;
      setIcon(icon, data.icon);
    }
    icon.hidden = false;
    byId('title').textContent = data.title;
    if (showOpgg) renderOpgg(data, opggSection);
    else if (!settings) {
      const entries = data[section === 'champion' ? 'skills' : section] ?? [];
      renderDetails(section === 'champion' && beginnerMode ? [
        { section: t('이번 판 연습 목표', 'Practice goal this game'), name: `${data.name} · ${data.practiceGoal}` },
        ...entries,
      ] : entries);
    }
    return;
  }
  if (team) {
    if (folded) {
      tooltip.hidden = true;
      return;
    }
    renderTeam(data);
    return;
  }
  renderDetails(data);
});

function renderOpgg(data, section) {
  if (section === 'builds' && data.nextItems) {
    buildData = data;
    renderNextBuild(data);
    return;
  }
  buildData = undefined;
    if (section === 'matchups' && data.matchups) {
      matchupData = data.matchups;
      const opponents = matchupData.opponents ?? [];
      if (!opponents.some(opponent => opponent.id === selectedOpponent)) selectedOpponent = '';
      opponentTabs.replaceChildren(...[{ id: '', name: t('전체', 'All') }, ...opponents].map(({ id, name, icon }) => {
        const button = text('button', icon ? '' : name);
        button.type = 'button';
        button.title = name;
        button.dataset.opponent = id;
        button.setAttribute('aria-label', name);
        button.setAttribute('aria-pressed', String(id === selectedOpponent));
        if (icon) button.append(image(icon, name));
        return button;
      }));
      renderMatchupRows();
      return;
    }
    renderDetails(data[section] ?? { source: t('Riot 경기 표본', 'Riot match sample'), empty: t('메타 통계를 불러오는 중…', 'Loading meta stats…') });
}

function renderNextBuild(data) {
  for (const button of buildDirections.children) button.setAttribute('aria-pressed', String(button.dataset.direction === buildDirection));
  const { rowsByDirection, focus } = data.nextItems;
  const section = buildDirection === 'auto' ? t(`다음 아이템 · 자동: ${focus}`, `Next item · Auto: ${focus}`) : t('다음 아이템', 'Next item');
  const next = rowsByDirection[buildDirection] ?? [];
  const rows = next.length ? [{ ...next[0], section }, ...next.slice(1)] : [{ section, name: t('이 방향의 구매 후보가 없습니다.', 'No purchase candidates for this direction.') }];
  const original = data.builds?.rows ?? [];
  if (original.length) rows.push({ ...original[0], section: t('Riot 경기 표본 · 빌드 조합', 'Riot match sample · Build combinations') }, ...original.slice(1));
  else if (data.builds?.empty) rows.push({ section: t('Riot 경기 표본', 'Riot match sample'), name: data.builds.empty });
  renderDetails({ ...data.builds, rows });
}

function renderMatchupRows() {
  const { rows } = matchupData;
  const opponentIds = new Set((matchupData.opponents ?? []).map(opponent => opponent.id));
  const visible = selectedOpponent ? rows.filter(row => row.id === selectedOpponent) :
    ['weak', 'strong', 'unranked'].flatMap(tone => rows.filter(row => row.tone === tone)
      .filter((row, index) => index < 3 || opponentIds.has(row.id)));
  renderDetails({
    ...matchupData,
    rows: visible.map(row => opponentIds.has(row.id) ? { ...row, currentOpponent: true } : row),
    empty: selectedOpponent ? t('이 상대의 같은 포지션 표본이 없습니다.', 'No same-position samples against this opponent.') : matchupData.empty,
  });
}

const objectives = [
  ['DragonKill', t('용', 'Dragon'), 'M2 3l4 2 2-3 2 3 4-2-2 6-4 4-4-4z'],
  ['HeraldKill', t('전령', 'Herald'), 'M1 8q7-10 14 0Q8 18 1 8z M8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'],
  ['BaronKill', t('바론', 'Baron'), 'M2 4l3 3 3-5 3 5 3-3-2 9H4z'],
  ['TurretKilled', t('포탑', 'Turret'), 'M3 2h2v2h2V2h2v2h2V2h2v5l-2 2v5H5V9L3 7z'],
];
const dragons = { Air: t('바람', 'Cloud'), Earth: t('대지', 'Mountain'), Fire: t('화염', 'Infernal'), Water: t('바다', 'Ocean'), Hextech: t('마법공학', 'Hextech'), Chemtech: t('화학공학', 'Chemtech'), Elder: t('장로', 'Elder') };

const objectiveGlossary = {
  DragonKill: t('용: 처치하면 팀에 강화 효과를 줍니다.', 'Dragon: slaying it grants your team a buff.'),
  HeraldKill: t('전령: 소환해 상대 포탑을 공격하는 데 활용할 수 있습니다.', 'Herald: can be summoned to attack enemy turrets.'),
  BaronKill: t('바론: 처치하면 미니언을 강화해 라인을 밀 수 있습니다.', 'Baron: slaying it empowers minions so you can push lanes.'),
  TurretKilled: t('포탑: 파괴하면 상대 기지로 가는 길이 열립니다.', 'Turret: destroying it opens the path to the enemy base.'),
};

function teamHeader(side, totals) {
  const header = text('div', side === 'ally' ? t('아군', 'Ally') : t('적군', 'Enemy'), `section ${side}-team team-summary`);
  if (!totals) return header;
  header.append(text('strong', `${totals.kills}K/${totals.deaths}D`));
  if (compact) return header;
  const descriptions = [];
  for (const [type, label, shape] of objectives) {
    const events = totals.objectives.filter(event => event.type === type);
    const badge = text('span', '', `objective${events.length ? '' : ' objective-zero'}${type === 'TurretKilled' ? ' objective-tower' : ''}`);
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', shape);
    path.setAttribute('fill-rule', 'evenodd');
    icon.append(path);
    badge.append(icon, String(events.length));
    const details = events.map(({ seconds, dragon }) => {
      const time = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
      return dragon ? t(`${time} · ${dragons[dragon] ?? dragon} 용`, `${time} · ${dragons[dragon] ?? dragon} Dragon`) : time;
    });
    const regular = type === 'DragonKill' ? events.filter(event => event.dragon !== 'Elder').length : 0;
    const count = type === 'DragonKill' ? t(`일반 용 ${regular} · 장로 용 ${events.length - regular}`, `Regular dragons ${regular} · Elder dragons ${events.length - regular}`) : `${label} ${events.length}`;
    descriptions.push(count);
    badge.dataset.hoverName = [count, ...(beginnerMode ? [objectiveGlossary[type]] : []), ...details].join('\n');
    badge.setAttribute('aria-label', count);
    header.append(badge);
  }
  header.dataset.hoverName = descriptions.join(' · ');
  return header;
}

// Fit the actual localized text (including the self badge) without changing row height.
const compactFit = team && new ResizeObserver(entries => {
  const sizes = entries.map(({ target, contentRect }) => {
    const name = target.querySelector('.row-name');
    const meta = target.querySelector('.compact-meta');
    const width = contentRect.width;
    const size = parseFloat(getComputedStyle(name).fontSize);
    return { name, meta, width, size, natural: name.offsetWidth, stats: meta.offsetWidth };
  });
  for (const { name, meta, width, size, natural, stats } of sizes) {
    if (!width || !natural) continue;
    const font = Math.max(13, Math.min(17, Math.floor(size * width / natural)));
    name.style.fontSize = `${font}px`;
    meta.style.scale = `${Math.min(1, width / stats)} 1`;
  }
  for (const { name, width } of sizes) {
    if (width) name.style.scale = `${Math.min(1, (width - 1) / name.offsetWidth)} 1`;
  }
});

function renderTeam({ allies, opponents, seconds, events, teamSummary, supportsProfiles: supported }) {
  supportsProfiles = supported;
  const grid = byId('rows');
  grid.classList.add('team-grid');
  if (compact) {
    const longest = Math.max(5, ...allies.map(row => row.value.length), ...opponents.map(row => row.value.length));
    grid.style.setProperty('--score-digits', longest - 2);
  }
  const content = document.createDocumentFragment();
  content.append(teamHeader('ally', teamSummary?.ally), teamHeader('enemy', teamSummary?.enemy));
  for (let order = 0; order <= 5; order++) {
    const left = allies.filter(row => row.order === order);
    const right = opponents.filter(row => row.order === order);
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      content.append(left[i] ? infoRow(left[i], seconds, `ally:${order}:${i}`) : text('div', '—', 'team-slot'),
        right[i] ? infoRow(right[i], seconds, `enemy:${order}:${i}`) : text('div', '—', 'team-slot'));
    }
  }
  const visibleEvents = compact ? [] : events?.filter(event => eventTypes.includes(event.type)) ?? [];
  if (visibleEvents.length) {
    const feed = text('div', '', 'match-events');
    feed.append(text('strong', t('최근 주요 이벤트', 'Recent key events')));
    const columns = text('div', '', 'event-columns');
    columns.style.setProperty('--event-columns', eventColumns);
    for (let i = 0; i < eventColumns && i * eventRows < visibleEvents.length; i++) {
      const column = document.createElement('div');
      for (const event of visibleEvents.slice(i * eventRows, (i + 1) * eventRows)) {
        const time = `${Math.floor(event.seconds / 60)}:${String(Math.floor(event.seconds % 60)).padStart(2, '0')}`;
        const side = event.side === 'enemy' ? t('적군', 'Enemy') : event.side === 'ally' ? t('아군', 'Ally') : t('팀 미확인', 'Unknown team');
        column.append(text('div', `${time} · ${side} · ${event.label}`, `event-${event.side ?? 'unknown'}`));
      }
      columns.append(column);
    }
    feed.append(columns);
    content.append(feed);
  }
  compactFit.disconnect();
  grid.replaceChildren(content);
  grid.hidden = false;
  if (compact) {
    for (const label of grid.querySelectorAll('.label')) compactFit.observe(label);
  }
  updateRespawns();
  updateTooltip();
}

function renderDetails(data) {
  const entries = Array.isArray(data) ? data : data.rows ?? [];
  const metrics = data.metrics ?? [];
  byId('metrics').hidden = metrics.length === 0;
  byId('metrics').replaceChildren(...metrics.map(([label, value]) => {
    const cell = document.createElement('div');
    cell.append(text('span', label), text('strong', value));
    return cell;
  }));
  for (const id of ['source', 'sample']) {
    byId(id).hidden = !data[id];
    byId(id).textContent = data[id] ?? '';
  }
  byId('empty').textContent = data.empty ?? t('표시할 정보가 없습니다.', 'No information to display.');
  byId('empty').hidden = entries.length > 0 || metrics.length > 0;
  const rows = document.createDocumentFragment();
  for (const entry of entries) {
    if (entry.section) rows.append(text('div', entry.section, `section ${entry.tone}`));
    rows.append(infoRow(entry));
  }
  byId('rows').replaceChildren(rows);
  byId('rows').hidden = entries.length === 0;
  updateTooltip();
}

function appendItems(group, inventory, names, afterSpells) {
  if (!inventory) return;
  for (const [index, item] of inventory.entries()) {
    const slot = item.slot ?? index;
    if (compact && (slot < 0 || slot > 6)) continue;
    const name = item.key ? `${item.name} ${item.key}` : item.name;
    const icon = image(item.icon, name);
    icon.dataset.hoverName = item.effect ? `${name}\n${item.effect}` : name;
    if (compact) icon.style.gridColumn = String(slot + 1);
    if (!index && afterSpells) icon.classList.add('first-item');
    group.append(icon);
    names?.push(name);
  }
}

function updateRespawns() {
  const now = Date.now();
  if (cardCursor && !tooltip.hidden && document.elementFromPoint(cardCursor.x, cardCursor.y)?.dataset.lastSeen) updateTooltip();
  for (const element of document.querySelectorAll('[data-respawn]')) {
    const seconds = Math.ceil((Number(element.dataset.respawn) - now) / 1000);
    const status = compact
      ? seconds > 0 ? t(`${seconds}초`, `${seconds}s`) : t('사망', 'Dead')
      : seconds > 0 ? t(` · 부활 ${seconds}초`, ` · Respawn ${seconds}s`) : t(' · 부활 확인 중', ' · Checking respawn');
    if (element.textContent !== status) element.textContent = status;
  }
}
if (team) setInterval(updateRespawns, 250);

function appendStats(target, values) {
  for (const [name, value, bonus] of values) {
    const metric = text('span', `${name} `, value === 0 || value === '0' ? 'zero-stat' : undefined);
    metric.append(text('strong', value));
    if (bonus !== undefined) {
      const itemBonus = text('span', ` (${bonus})`, bonus === '0' ? 'own-bonus zero-stat' : 'own-bonus');
      itemBonus.setAttribute('aria-label', t(`아이템 고정 보너스 ${bonus}`, `Item flat bonus ${bonus}`));
      metric.append(itemBonus);
    }
    target.append(metric);
  }
}

function infoRow(entry, seconds, bonusId) {
  const row = document.createElement('div');
  row.className = `info-row ${entry.tone ?? ''}${entry.self ? ' self' : ''}`;
  if (entry.currentOpponent) row.classList.add('current-opponent');
  const warning = entry.tone !== 'dead' && Number.isInteger(entry.health)
    ? entry.health <= criticalPercent ? 'critical-health' : entry.health <= warningPercent ? 'low-health' : '' : '';
  if (warning) row.classList.add(warning);
  if (entry.tone !== 'dead' && entry.pulseTier && Number.isInteger(entry.health)) {
    const critical = entry.pulseTier === 2;
    const fraction = critical ? entry.health / criticalPercent : (entry.health - criticalPercent) / (warningPercent - criticalPercent);
    const period = (critical ? 800 : 1200) + (critical ? 400 : 600) * Math.max(0, Math.min(1, fraction));
    row.classList.add('health-pulse', critical ? 'pulse-critical' : 'pulse-low');
    row.style.setProperty('--pulse-period', `${period}ms`);
    row.style.setProperty('--pulse-delay', `${-(Date.now() % period)}ms`);
  }
  if (entry.icon) {
    const icon = image(entry.icon, entry.name);
    if (entry.effect) icon.dataset.hoverName = `${entry.name}\n${entry.effect}`;
    row.append(icon);
  }
  if (team && entry.growth) {
    const { lead, featured, detail } = entry.growth;
    const ally = bonusId.startsWith('ally:');
    row.classList.add(ally ? 'growth-ally' : 'growth-enemy');
    if (lead) row.classList.add('growth-lead');
    if (lead === 2) row.classList.add('growth-large');
    const arrow = text('span', lead ? ally ? '◀' : '▶' : '=', 'growth-arrow');
    const status = lead === 2 ? t('성장 크게 우세', 'Large growth lead') : lead ? t('성장 우세', 'Growth lead') : t('성장 대등', 'Even growth');
    arrow.dataset.hoverName = `${status}\n${detail}`;
    arrow.setAttribute('aria-label', status);
    row.prepend(arrow);
    if (featured) {
      const badge = text('span', ally ? '♛' : '!', 'growth-star');
      const title = ally ? t('아군 핵심', 'Ally standout') : t('적군 성장 주의', 'Enemy standout');
      badge.dataset.hoverName = `${title}\n${detail}`;
      badge.setAttribute('aria-label', title);
      row.prepend(badge);
    }
  }
  const label = document.createElement('div');
  label.className = 'label';
  const title = !compact && entry.key ? `${entry.key} · ${entry.name}` : entry.name;
  const heading = document.createElement('dt');
  const name = text('span', title, 'row-name');
  if (entry.effect) name.dataset.hoverName = `${entry.name}\n${entry.effect}`;
  if (entry.currentOpponent) name.append(text('span', t('이번 경기', 'This match'), 'current-opponent-badge'));
  if (entry.self) name.prepend(text('strong', t('나', 'Me'), 'self-badge'));
  heading.append(name);
  label.append(heading);
  if (compact) {
    const meta = document.createElement('dd');
    meta.className = 'compact-meta';
    const level = text('span', entry.level, 'compact-level');
    level.dataset.hoverName = t(`챔피언 레벨 ${entry.level}`, `Champion level ${entry.level}`);
    level.setAttribute('aria-label', level.dataset.hoverName);
    meta.append(level);
    if (entry.tone === 'dead') {
      const timer = text('span', t('사망', 'Dead'), 'row-status');
      if (Number.isFinite(entry.respawnAt)) timer.dataset.respawn = entry.respawnAt;
      meta.append(timer);
    }
    label.append(meta);
  }
  if (Number.isInteger(entry.health)) {
    const marker = warning === 'critical-health' ? t(' 위험', ' critical') : warning ? t(' 낮음', ' low') : '';
    const health = text('span', `${entry.health}%${compact ? '' : marker}`, 'row-health');
    health.setAttribute('aria-label', t(`화면 체력 약 ${entry.health}%${marker}`, `On-screen health about ${entry.health}%${marker}`));
    label.lastElementChild.append(health);
  } else if (entry.lastHealth) {
    const { percent, at } = entry.lastHealth;
    const health = text('span', `${percent}%(?)`, 'row-health last-health');
    health.dataset.lastSeen = at;
    health.dataset.percent = percent;
    health.dataset.hoverName = '';
    label.lastElementChild.append(health);
  }
  if (entry.bot && !compact) {
    label.append(text('dd', t('봇', 'Bot'), 'player-profile'));
  } else if (!entry.bot && typeof entry.playerId === 'string' && /^[^#\p{Cc}]{1,40}#[^#\s\p{Cc}]{1,12}$/u.test(entry.playerId)) {
    name.dataset.profileHover = entry.playerId;
    const portrait = row.querySelector(':scope > img');
    if (portrait) portrait.dataset.profileHover = entry.playerId;
    if (!compact) {
      const identity = text('dd', entry.playerId, 'player-profile');
      identity.dataset.profileHover = entry.playerId;
      label.append(identity);
    }
  }
  const descriptionText = (beginnerMode && entry.beginnerDescription) || entry.description;
  if (!compact && descriptionText) {
    const resource = entry.resource;
    const resourceText = resource && entry.tone !== 'dead'
      ? ` · ${resource.name} ${Math.round(resource.value)}/${Math.round(resource.max)}` : '';
    const description = text('dd', descriptionText + resourceText, 'row-status');
    if (Number.isFinite(entry.respawnAt)) {
      const countdown = document.createElement('span');
      countdown.dataset.respawn = entry.respawnAt;
      description.append(countdown);
    }
    label.append(description);
  }
  if (!compact && entry.combatStats) {
    const stats = document.createElement('dd');
    stats.className = 'combat-stats';
    if (entry.extraStats?.length) stats.dataset.hoverName = entry.extraStats.join('\n');
    appendStats(stats, entry.combatStats);
    label.append(stats);
  }
  if (!compact && entry.itemBonuses) {
    const bonuses = document.createElement('dd');
    const button = text('button', '', 'item-bonuses combat-stats');
    appendStats(button, entry.itemBonuses.summary);
    button.type = 'button';
    button.dataset.bonusId = bonusId;
    button.dataset.bonusDetail = [t('아이템 보너스 · 고정 능력치', 'Item bonus · Flat stats'),
      entry.itemBonuses.summary.map(([name, value]) => `${name} ${value}`).join(' · '),
      ...entry.itemBonuses.details].join('\n');
    bonuses.append(button);
    label.append(bonuses);
  }
  if (!compact && (entry.picks?.length || entry.inventory?.length)) {
    const group = document.createElement('dd');
    group.className = team ? 'picks loadout' : 'picks';
    const names = [];
    for (const pick of entry.picks ?? []) {
      const icon = pick.icon ? image(pick.icon, pick.name) : text('span', pick.name, 'chip');
      if (pick.coolingDown) icon.classList.add('cooling-down');
      const hoverName = pick.coolingDown ? `${pick.name} · ${t('재사용 대기 중', 'on cooldown')}` : pick.name;
      if (pick.effect || team) icon.dataset.hoverName = pick.effect ? `${hoverName}\n${pick.effect}` : hoverName;
      group.append(icon);
      names.push(pick.name);
    }
    appendItems(group, entry.inventory, names, entry.picks?.length);
    group.setAttribute('aria-label', names.join(', '));
    label.append(group);
  }
  row.append(label);
  const playerId = name.dataset.profileHover;
  if (playerId && (compact || entry.icon)) {
    const badge = text('span', '', 'rank-badge');
    badge.dataset.profileHover = playerId;
    renderRank(badge);
    if (compact) row.append(badge);
    else row.prepend(badge);
  }
  if (entry.value) {
    const stat = document.createElement('dd');
    stat.className = 'stat';
    stat.append(text('strong', entry.value));
    if (!compact) stat.append(text('span', entry.note));
    if (compact && entry.inventory?.length) {
      const items = document.createElement('div');
      items.className = 'compact-items';
      appendItems(items, entry.inventory);
      stat.append(items);
    }
    if (entry.scores) {
      const { cs, vision } = entry.scores;
      const fields = [];
      if (Number.isFinite(cs)) {
        if (beginnerMode) fields.push(t('CS: 처치한 미니언·몬스터 수. 라인에서는 막타 연습을 확인하는 지표입니다.', 'CS: minions and monsters killed. In lane it tracks last-hitting practice.'));
        fields.push(`CS ${cs}`);
        if (Number.isFinite(seconds) && seconds > 0) fields.push(`${t('CS/분', 'CS/min')} ${(cs * 60 / seconds).toFixed(1)}`);
      }
      if (Number.isFinite(vision)) fields.push(t(`시야 점수 ${Number(vision.toFixed(1))}`, `Vision score ${Number(vision.toFixed(1))}`));
      if (beginnerMode && entry.note === 'K/D/A') fields.push(t('K/D/A: 킬 / 데스 / 어시스트', 'K/D/A: Kills / Deaths / Assists'));
      if (fields.length) stat.dataset.hoverName = fields.join('\n');
    }
    row.append(stat);
  }
  return row;
}
