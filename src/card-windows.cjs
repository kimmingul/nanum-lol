const { app, BrowserWindow, ipcMain, screen } = require('electron');
const { join } = require('node:path');
const { isPrimaryButtonDown, raiseOverlay } = require('./foreground.cjs');
const { loadCardLayout, saveCardLayout, isValidTextSize, isValidOpggSection, isValidMainSection, areValidHealthThresholds, isValidTeamWidth, isValidEventLayout, isValidEventTypes } = require('./card-layout.cjs');
const { nearestFreeBounds } = require('./card-placement.cjs');
const { leagueRegion } = require('./companion-data.cjs');
const { createTeamProfiles } = require('./team-profiles.cjs');
const { beginnerGoal } = require('./beginner-goals.cjs');
const { t, locale } = require('./locale.cjs');

const width = 330;
const headerHeight = 40; // Title bar plus card border and margin.
const settingsHeight = 324;
const inset = 12;
const gap = 12;
const definitions = [
  { id: 'champion', title: 'Nanum LoL', height: 188, maxWidth: 450 },
  { id: 'team', title: t('팀 현황', 'Team status'), height: 470, maxWidth: 900 },
];

function defaultPlacement(card, game) {
  const edge = game.width < 900 ? inset : 24;
  return { x: card.id === 'team' ? game.width - edge - fittedWidth(card, game) : edge, y: 2 * edge };
}

function fittedWidth(card, game) {
  const laneLimit = Math.floor((game.width - 48 - 3 * gap) / (card.id === 'team' ? 1.55 : 4));
  return Math.min(card.preferredWidth ?? card.contentWidth ?? width, card.maxWidth, Math.max(180, laneLimit), game.width - 2 * inset);
}

function fittedHeight(card) {
  return card.expanded ? card.contentHeight ?? card.height : headerHeight;
}

function createCardWindows(onToggleOverlay) {
  const layoutPath = join(app.getPath('userData'), 'card-positions.json');
  const savedLayout = loadCardLayout(layoutPath);
  const { positions, folded, hiddenCards } = savedLayout;
  const cards = definitions.map((definition, index) => {
    const controlsHeight = headerHeight + (index === 0 ? settingsHeight + 30 : 0);
    const win = new BrowserWindow({
      title: definition.title,
      width, height: headerHeight, frame: false, transparent: true, show: false,
      focusable: false, skipTaskbar: true, resizable: false,
      webPreferences: { preload: join(__dirname, 'preload.cjs') },
    });
    win.setIgnoreMouseEvents(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.on('page-title-updated', event => event.preventDefault());
    return {
      ...definition, controlsHeight, win, hwnd: win.getNativeWindowHandle().readBigUInt64LE(),
      folded: folded.has(definition.id), offset: positions.get(definition.id),
      hidden: index !== 0 && hiddenCards.has(definition.id),
    };
  });
  const [main] = cards;
  const cardsById = new Map(cards.map(card => [card.id, card]));
  const bySender = new Map(cards.map(card => [card.win.webContents, card]));
  const teamCard = cardsById.get('team');
  teamCard.preferredWidth = savedLayout.appearance.teamWidth;
  let clickRegions = [];
  let profileRegion;
  let matchSignal, prefetch;
  let teamMode = 'compact';
  teamCard.folded = false;
  folded.delete('team');
  const stack = [...cards]; // Back to front, updated whenever a window is raised.
  let game;
  let data;
  let enabled = savedLayout.overlayEnabled;
  let drag;
  let appearanceSaveTimer;
  let interactive;
  let mainSection = savedLayout.mainSection;
  let visibleHealth = new Map();
  const lastEnemyHealth = new Map();
  let healthTiers = new Map();
  let matchActivity;

  function updateEvents(seconds, events, teamSummary) {
    matchActivity = { seconds, events, teamSummary };
    if (data?.team) publish(teamCard);
  }
  const nameKey = name => typeof name === 'string' ? name.normalize('NFKC').replace(/\s/g, '').toLowerCase() : '';

  function teamWithHealth() {
    if (!data?.team) return undefined;
    const teams = Object.fromEntries(Object.entries(data.team).map(([side, rows]) => {
      const prefix = side === 'opponents' ? 'enemy:' : 'ally:';
      const names = rows.map(row => nameKey(row.observedName));
      return [side, rows.map((row, index) => {
        const name = names[index];
        const plateKey = name && names.indexOf(name) === names.lastIndexOf(name) ? prefix + name : '';
        const hudKey = row.self ? 'self' : side === 'allies' && plateKey ? `hud:${name}` : '';
        const key = Number.isInteger(visibleHealth.get(hudKey)) ? hudKey : plateKey;
        const percent = visibleHealth.get(key);
        const last = side === 'opponents' && !visibleHealth.has(key) && lastEnemyHealth.get(key);
        return row.tone === 'dead' ? row : {
          ...row, health: Number.isInteger(percent) ? percent : null,
          lastHealth: last || undefined,
          pulseTier: healthTiers.get(key)?.confirmed ?? 0,
          picks: row.self ? row.picks.map(pick => visibleHealth.has(`spell:${pick.key}`) ? { ...pick, coolingDown: true } : pick) : row.picks,
        };
      })];
    }));
    return { ...teams, ...matchActivity, supportsProfiles: Boolean(profileRegion) };
  }

  function updateHealth(observations) {
    const next = new Map();
    for (const { name, enemy, self, hud, percent, cooldownSlot } of observations) {
      if (cooldownSlot === 1 || cooldownSlot === 2) {
        next.set(`spell:#${cooldownSlot}`, true);
        continue;
      }
      const normalized = nameKey(name);
      if ((!self && !normalized) || !Number.isInteger(percent) || percent < 0 || percent > 100) continue;
      const key = self ? 'self' : `${hud ? 'hud:' : enemy ? 'enemy:' : 'ally:'}${normalized}`;
      if (!next.has(key)) next.set(key, percent);
      else if (next.get(key) !== percent) next.set(key, null);
    }
    const now = Date.now();
    let expired = false;
    for (const [key, last] of lastEnemyHealth) {
      if (now - last.at >= 30_000) {
        lastEnemyHealth.delete(key);
        expired = true;
      }
    }
    for (const row of data?.team?.opponents ?? []) {
      const key = `enemy:${nameKey(row.observedName)}`;
      const percent = next.get(key);
      if (row.tone === 'dead' || percent === null) {
        next.delete(key);
        if (lastEnemyHealth.delete(key)) expired = true;
      } else if (Number.isInteger(percent)) {
        const last = lastEnemyHealth.get(key);
        if (last?.percent === percent) last.at = now;
        else lastEnemyHealth.set(key, { percent, at: now });
      }
    }
    const { healthWarning, healthCritical } = savedLayout.appearance;
    const nextTiers = new Map();
    let pulseChanged = false;
    for (const [key, percent] of next) {
      if (!Number.isInteger(percent)) continue;
      const candidate = percent <= healthCritical ? 2 : percent <= healthWarning ? 1 : 0;
      const previous = healthTiers.get(key);
      const confirmed = previous?.candidate === candidate ? candidate : previous?.confirmed ?? 0;
      if (confirmed !== (previous?.confirmed ?? 0)) pulseChanged = true;
      nextTiers.set(key, { candidate, confirmed });
    }
    healthTiers = nextTiers;
    if (!expired && !pulseChanged && next.size === visibleHealth.size && [...next].every(([key, percent]) => visibleHealth.get(key) === percent)) return;
    visibleHealth = next;
    publish(cardsById.get('team'));
  }

  function publish(card) {
    if (!card.ready) return;
    card.win.webContents.send('card', {
      data: card === main ? data && { name: data.name, title: data.title, icon: data.icon, skills: data.skills, runes: data.runes,
        practiceGoal: beginnerGoal(data.position).text,
        spells: data.spells, builds: data.builds, rates: data.rates, matchups: data.matchups, nextItems: data.nextItems } :
        teamWithHealth(),
      enabled, folded: card.folded,
      teamMode: card === teamCard ? teamMode : undefined,
      section: card === main ? mainSection : undefined,
      opggSection: card === main ? savedLayout.opggSection : undefined,
    });
  }

  function layout(card) {
    card.expanded = !card.folded;
    if (!game || !data || !card.ready || card.hidden || (!enabled && card !== main) || game.height < headerHeight || game.width < 220) {
      if (drag?.card === card) {
        card.offset = positions.get(card.id);
        drag = undefined;
      }
      if (interactive === card) setInteractive(undefined);
      if (card.ready && card.win.isVisible()) card.win.hide();
      return;
    }
    const placement = defaultPlacement(card, game);
    const w = fittedWidth(card, game);
    const h = Math.min(fittedHeight(card), game.height);
    const offset = card.offset ?? placement;
    const keepPosition = card.bounds && card.placedOffset === card.offset && drag?.card !== card;
    const desired = {
      x: keepPosition && (card.id !== 'team' || card.offset) ? card.bounds.x + game.x - card.gameX : game.x + offset.x,
      y: keepPosition ? card.bounds.y + game.y - card.gameY : game.y + offset.y,
      width: w, height: h,
    };
    const occupied = cards.filter(other => other !== card && other.win.isVisible()).map(other => other.bounds);
    const bounds = nearestFreeBounds(desired, game, occupied, gap) ?? nearestFreeBounds(desired, game, occupied, 0);
    if (!bounds) {
      if (interactive === card) setInteractive(undefined);
      card.win.hide();
      return;
    }
    card.placedOffset = card.offset;
    card.gameX = game.x;
    card.gameY = game.y;
    if (bounds.x !== card.bounds?.x || bounds.y !== card.bounds?.y || w !== card.bounds?.width || h !== card.bounds?.height) {
      card.bounds = bounds;
      card.win.setBounds(bounds);
    }
    if (!card.win.isVisible()) {
      card.win.showInactive();
      raise(card);
    }
  }

  function raise(card) {
    if (raiseOverlay(card.hwnd)) {
      stack.splice(stack.indexOf(card), 1);
      stack.push(card);
    } else {
      console.error(`Could not raise card: ${card.id}`);
    }
  }

  function setInteractive(card) {
    if (card === interactive) return;
    if (interactive) interactive.win.setIgnoreMouseEvents(true);
    interactive = card;
    if (card) card.win.setIgnoreMouseEvents(false);
  }

  function publishCardCursor(card, cursor) {
    let x, y;
    if (cursor && !drag && card.ready && card.win.isVisible() && !card.folded) {
      const bounds = card.bounds;
      if (cursor.x >= bounds.x && cursor.x < bounds.x + bounds.width &&
          cursor.y >= bounds.y + headerHeight && cursor.y < bounds.y + bounds.height) {
        x = cursor.x - bounds.x;
        y = cursor.y - bounds.y;
      }
    }
    if (x === card.cursorX && y === card.cursorY) return;
    card.cursorX = x;
    card.cursorY = y;
    card.win.webContents.send('card-cursor', x === undefined ? null : { x, y });
  }

  function onClickRegions(event, regions) {
    if (event.sender !== teamCard.win.webContents || !Array.isArray(regions) || regions.length > 24) return;
    clickRegions = regions.filter(region => Array.isArray(region) && region.length === 4 &&
      region.every(value => Number.isFinite(value) && value >= 0 && value <= 4096));
  }

  function updateInput() {
    const cursor = game ? screen.getCursorScreenPoint() : undefined;
    for (const card of cards) publishCardCursor(card, cursor);
    if (!cursor) return;
    if (drag) {
      if (isPrimaryButtonDown()) {
        const { card, dx, dy } = drag;
        card.offset = { x: cursor.x - game.x - dx, y: cursor.y - game.y - dy };
        layout(card);
        return;
      }
      const { card, startX, startY } = drag;
      drag = undefined;
      const { x, y } = card.bounds;
      if (x !== startX || y !== startY) {
        card.offset = { x: x - game.x, y: y - game.y };
        positions.set(card.id, card.offset);
        card.placedOffset = card.offset;
        saveCardLayout(layoutPath, savedLayout);
      } else {
        card.offset = positions.get(card.id);
        card.placedOffset = card.offset;
      }
    }
    if (interactive === main && isPrimaryButtonDown()) return;
    for (let i = stack.length - 1; i >= 0; i--) {
      const card = stack[i];
      if (!card.ready || !card.win.isVisible()) continue;
      const { x, y, width: w, height: h } = card.bounds;
      if (cursor.x >= x && cursor.x < x + w && cursor.y >= y && cursor.y < y + h) {
        const inputHeight = card.folded ? headerHeight : card === main && mainSection !== 'settings' ? headerHeight + 30 : card.controlsHeight;
        const opggControls = !card.folded && card === main && mainSection === 'opgg' ?
          30 + (savedLayout.opggSection === 'matchups' && data?.matchups?.opponents?.length ||
            savedLayout.opggSection === 'builds' && data?.nextItems ? 30 : 0) : 0;
        const bodyHit = card === teamCard && !card.folded && clickRegions.some(([left, top, right, bottom]) =>
          cursor.x >= x + left && cursor.x < x + right && cursor.y >= y + top && cursor.y < y + bottom);
        setInteractive(cursor.y < y + inputHeight + opggControls || bodyHit ? card : undefined);
        return;
      }
    }
    setInteractive(undefined);
  }

  function onAction(event, action) {
    const card = bySender.get(event.sender);
    if (!card?.win.isVisible()) return;
    if (action === 'overlay' && card === main) {
      onToggleOverlay();
    } else if (action === 'reset-positions' && card === main) {
      resetPositions();
    } else if (action === 'close' && card !== main) {
      setCardHidden(card, true);
    } else if (card === teamCard && ['collapsed', 'compact', 'detailed'].includes(action)) {
      if (teamMode === action) return;
      teamMode = action;
      card.folded = action === 'collapsed';
      clickRegions = [];
      publish(card);
      for (const affected of cards) layout(affected);
    } else if (card === main && action === 'fold') {
      card.folded = !card.folded;
      if (card.folded) folded.add(card.id);
      else folded.delete(card.id);
      saveCardLayout(layoutPath, savedLayout);
      publish(card);
      for (const affected of cards) layout(affected);
    } else if (action === 'drag' && !drag && interactive === card && isPrimaryButtonDown()) {
      const cursor = screen.getCursorScreenPoint();
      const { x, y } = card.bounds;
      drag = { card, dx: cursor.x - x, dy: cursor.y - y, startX: x, startY: y };
      raise(card);
    }
  }

  function update(match, nextData, nextEnabled, signal) {
    if (match) {
      const { left, top, right, bottom } = match.rect;
      const a = screen.screenToDipPoint({ x: left, y: top });
      const b = screen.screenToDipPoint({ x: right - 1, y: bottom - 1 });
      game = { x: a.x, y: a.y, width: b.x - a.x + 1, height: b.y - a.y + 1 };
    } else {
      game = undefined;
    }
    const newMatch = teamCard.ready && matchSignal !== signal;
    const changed = newMatch || data !== nextData || enabled !== nextEnabled;
    data = nextData;
    enabled = nextEnabled;
    if (newMatch) {
      matchSignal = signal;
      visibleHealth.clear();
      lastEnemyHealth.clear();
      healthTiers.clear();
      teamMode = 'compact';
      teamCard.folded = false;
      clickRegions = [];
      teamCard.win.webContents.send('team-profile', null);
      profileRegion = signal && leagueRegion();
      prefetch = profileRegion ? createTeamProfiles(signal, (id, result) => {
        teamCard.win.webContents.send('team-profile', id, result);
      }, profileRegion) : undefined;
    }
    if (changed && data?.team) {
      for (const row of data.team.opponents) {
        if (row.tone !== 'dead') continue;
        const key = `enemy:${nameKey(row.observedName)}`;
        lastEnemyHealth.delete(key);
        visibleHealth.delete(key);
        healthTiers.delete(key);
      }
      prefetch?.(data.team);
    }
    for (const card of cards) {
      if (changed) publish(card);
      layout(card);
    }
  }

  function onContentSize(event, measuredWidth, height) {
    const card = bySender.get(event.sender);
    if (!card || !Number.isSafeInteger(measuredWidth) || measuredWidth < 1 || measuredWidth > 4096 ||
      !Number.isSafeInteger(height) || height < headerHeight || height > 4096 ||
      (card.contentWidth === measuredWidth && card.contentHeight === height)) return;
    card.contentWidth = measuredWidth;
    card.contentHeight = height;
    for (const affected of cards) layout(affected);
  }

  function publishAppearance(card) {
    if (card.ready) card.win.webContents.send('card-appearance', savedLayout.appearance);
  }

  function flushAppearance() {
    if (!appearanceSaveTimer) return;
    clearTimeout(appearanceSaveTimer);
    appearanceSaveTimer = undefined;
    saveCardLayout(layoutPath, savedLayout);
  }

  function onAppearance(event, key, value) {
    if (event.sender !== main.win.webContents) return;
    if (key === 'textSize') {
      if (!isValidTextSize(value)) return;
    } else if (key === 'teamWidth') {
      if (!isValidTeamWidth(value)) return;
    } else if (key === 'eventColumns' || key === 'eventRows') {
      if (!isValidEventLayout(key, value)) return;
    } else if (key === 'eventTypes') {
      if (!isValidEventTypes(value)) return;
    } else if (['healthPulse', 'beginnerMode', 'showLead', 'allyStar', 'enemyStar'].includes(key)) {
      if (typeof value !== 'boolean') return;
    } else if (key === 'healthWarning' || key === 'healthCritical') {
      const { healthWarning, healthCritical } = savedLayout.appearance;
      if (!areValidHealthThresholds(key === 'healthWarning' ? value : healthWarning,
        key === 'healthCritical' ? value : healthCritical)) return;
    } else if (key === 'opacity' ? !Number.isInteger(value) || value < 0 || value > 100 :
      key !== 'background' || typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) return;
    if (savedLayout.appearance[key] === value) return;
    savedLayout.appearance[key] = value;
    if (key === 'teamWidth') {
      teamCard.preferredWidth = value;
      layout(teamCard);
    }
    for (const card of cards) publishAppearance(card);
    if (key === 'healthWarning' || key === 'healthCritical') healthTiers.clear();
    if (data?.team && ['healthWarning', 'healthCritical', 'eventColumns', 'eventRows', 'eventTypes'].includes(key)) publish(teamCard);
    clearTimeout(appearanceSaveTimer);
    appearanceSaveTimer = setTimeout(flushAppearance, 250);
  }

  function publishVisibility() {
    main.win.webContents.send('card-visibility', cards.slice(1).map(({ id, label, title, hidden }) => ({ id, label, title, hidden })));
  }

  function onVisibility(event, id) {
    if (event.sender !== main.win.webContents) return;
    const card = cardsById.get(id);
    if (card && card !== main) setCardHidden(card, !card.hidden);
  }

  function setCardHidden(card, hidden) {
    if (card.hidden === hidden) return;
    card.hidden = hidden;
    if (card.hidden) hiddenCards.add(card.id);
    else hiddenCards.delete(card.id);
    saveCardLayout(layoutPath, savedLayout);
    publishVisibility();
    for (const affected of cards) layout(affected);
  }

  function resetPositions() {
    drag = undefined;
    positions.clear();
    setInteractive(undefined);
    // Do not let a card's old position block another card's default slot.
    for (const card of cards) {
      card.offset = undefined;
      card.placedOffset = null;
      if (card.win.isVisible()) card.win.hide();
    }
    for (const card of cards) layout(card);
    saveCardLayout(layoutPath, savedLayout);
  }

  function onSection(event, section) {
    const card = bySender.get(event.sender);
    if (card !== main) return;
    if (mainSection === 'opgg' && isValidOpggSection(section)) {
      if (section === savedLayout.opggSection) return;
      savedLayout.opggSection = section;
    } else {
      if (section === mainSection || (section !== 'settings' && !isValidMainSection(section))) return;
      mainSection = section;
      if (section !== 'settings') savedLayout.mainSection = section;
    }
    if (section !== 'settings') saveCardLayout(layoutPath, savedLayout);
    publish(card);
  }

  ipcMain.on('card-action', onAction);
  ipcMain.on('card-content-size', onContentSize);
  ipcMain.on('card-appearance-change', onAppearance);
  ipcMain.on('card-visibility-toggle', onVisibility);
  ipcMain.on('card-section', onSection);
  ipcMain.on('team-click-regions', onClickRegions);
  const inputTimer = setInterval(updateInput, 16);
  return {
    main: main.win,
    initialOverlayEnabled: savedLayout.overlayEnabled,
    saveOverlayEnabled(value) {
      savedLayout.overlayEnabled = value;
      saveCardLayout(layoutPath, savedLayout);
    },
    resetPositions,
    update,
    updateHealth,
    updateEvents,
    get eventTypes() { return savedLayout.appearance.eventTypes; },
    get beginnerMode() { return savedLayout.appearance.beginnerMode; },
    get healthVisible() {
      const team = cardsById.get('team');
      return !team.folded && team.win.isVisible();
    },
    async load() {
      await Promise.all(cards.map(async card => {
        await card.win.loadFile(join(__dirname, 'index.html'), { query: { card: card.id, title: card.title, lang: locale() } });
        card.ready = true;
        if (card === main) publishVisibility();
        publishAppearance(card);
        publish(card);
        layout(card);
      }));
    },
    dispose() {
      flushAppearance();
      ipcMain.off('card-section', onSection);
      ipcMain.off('card-visibility-toggle', onVisibility);
      ipcMain.off('card-appearance-change', onAppearance);
      ipcMain.off('team-click-regions', onClickRegions);
      ipcMain.off('card-content-size', onContentSize);
      clearInterval(inputTimer);
      ipcMain.off('card-action', onAction);
    },
  };
}

module.exports = { createCardWindows };
