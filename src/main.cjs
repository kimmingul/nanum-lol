const { app, dialog, Menu, Tray, nativeImage } = require('electron');
if (app.isPackaged) require('./native-integrity.cjs').verifyPackagedNative(process.resourcesPath);
const { join } = require('node:path');
const { author, developmentDate } = require('../package.json');
const { createCardWindows } = require('./card-windows.cjs');
const { foregroundGame } = require('./foreground.cjs');
const { loadChampion, readMatchSample } = require('./champion.cjs');
const { registerOverlayHotkey } = require('./hotkey.cjs');
const { captureMatch, openMatchHistory } = require('./match-review.cjs');
const { createCompanionWindow } = require('./companion-window.cjs');
const { visibleHealthWorker } = require('./visible-health.cjs');
const { configureBackend, closeBackend } = require('./private-backend.cjs');

async function start() {
  // Keep this installation's saved settings, local history, and backend configuration.
  app.setPath('userData', join(app.getPath('appData'), 'Champion Card'));
  configureBackend(join(app.getPath('userData'), 'backend.json'));
  const icon = nativeImage.createFromPath(join(__dirname, 'nanum-lol.ico'));
  const history = openMatchHistory(join(app.getPath('userData'), 'match-history.json'));
  const companion = createCompanionWindow(history);
  const windows = createCardWindows(toggleOverlay, (id, champion) => {
    void companion.showProfile(id, champion).catch(error => console.error('Profile window:', error.message));
  });
  const tray = new Tray(icon);
  const open = view => void companion.show(view).catch(error => console.error('Companion window:', error.message));
  app.on('window-all-closed', () => {});

  let enabled = windows.initialOverlayEnabled;
  let hotkeyPresses = 0;
  let current;
  let card = null;
  let health;
  let healthReadAt = 0;
  let healthSession;
  let status = '리그 오브 레전드의 경기 창을 기다리는 중';

  function toggleOverlay() {
    enabled = !enabled;
    windows.saveOverlayEnabled(enabled);
    if (enabled && current) current.next = 0;
    updateTray();
    update();
  }
  const shortcutRegistered = registerOverlayHotkey(windows.main, () => {
    hotkeyPresses++;
    toggleOverlay();
  });

  function updateTray() {
    tray.setToolTip(enabled ? `Nanum LoL — ${status}` : 'Nanum LoL — 오버레이 꺼짐');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: enabled ? '오버레이 끄기' : '오버레이 켜기', click: toggleOverlay },
      { label: shortcutRegistered ? `Ctrl+Shift+F10 · 키 수신 ${hotkeyPresses}회` : 'Ctrl+Shift+F10 · 등록 실패', enabled: false },
      { label: '카드 위치 기본값으로', click: () => windows.resetPositions() },
      { type: 'separator' },
      { label: '내 경기 복기', click: () => open('review') },
      { label: '픽 도우미', click: () => open('prep') },
      { label: '패치 · 포지션별 승률', click: () => open('patch') },
      { type: 'separator' },
      { label: 'Nanum LoL 정보', click: () => {
        void dialog.showMessageBox({
          title: 'Nanum LoL',
          message: '리그 오브 레전드 · 테두리 없는 창 모드',
          detail: [
            `개발자: ${author.name}\n이메일: ${author.email}\n회사: ${author.organization}\n개발일: ${developmentDate}`,
            'Nanum LoL is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.',
          ].join('\n\n'),
        });
      } },
      { label: '종료', role: 'quit' },
    ]));
  }
  updateTray();

  async function identify(session) {
    session.busy = true;
    try {
      const result = await loadChampion(session.controller.signal, enabled);
      if (current !== session) return;
      if (JSON.stringify(card) !== JSON.stringify(result)) card = result;
      status = result ? `내 챔피언: ${result.name}` : '내 챔피언을 아직 확인하지 못했습니다.';
    } catch (error) {
      if (current !== session || session.ended) return;
      status = error.code === 'ECONNREFUSED' ? '게임 데이터 API가 열리기를 기다리는 중' :
        `챔피언 정보를 가져오지 못했습니다 (${error.code ?? '데이터 오류'}).`;
    } finally {
      if (current === session) {
        session.busy = false;
        session.next = Date.now() + 6000;
        if (enabled) updateTray();
        update();
      }
    }
  }

  async function recordMatch(session) {
    session.checkingEnd = true;
    try {
      const sample = await readMatchSample(session.controller.signal, windows.eventTypes);
      if (current !== session) return;
      captureMatch(session.review, sample);
      if (windows.beginnerMode && card) session.review.practicePosition = card.position ?? null;
      windows.updateEvents(sample.seconds, sample.events, sample.teamSummary);
      if (sample.ended) {
        session.ended = true;
        session.controller.abort();
        let coaching;
        try { coaching = history.append(session.review, sample.result); }
        catch (error) { console.error('Could not save match history:', error.message); }
        status = '경기가 종료되었습니다';
        updateTray();
        update();
        if (coaching) open('review');
      }
    } catch (error) {
      if (current === session && error.code === 'ECONNREFUSED') {
        try { process.kill(session.pid, 0); } catch (failure) {
          if (failure.code === 'ESRCH') {
            session.controller.abort();
            current = undefined;
            card = null;
            status = '리그 오브 레전드의 경기 창을 기다리는 중';
            updateTray();
          }
        }
      }
      if (!session.controller.signal.aborted && !['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT'].includes(error.code)) {
        console.warn('Could not sample match:', error.code ?? 'data error');
      }
    } finally {
      session.checkingEnd = false;
      session.nextEndCheck = Date.now() + 1800;
    }
  }

  function update() {
    const match = foregroundGame();
    if (match && match.pid !== current?.pid) {
      current?.controller.abort();
      current = { pid: match.pid, controller: new AbortController(), review: { checkpoints: {} }, busy: false, next: 0 };
      card = null;
      windows.updateEvents(undefined, []);
      status = '내 챔피언을 확인하는 중';
      if (enabled) updateTray();
    }
    if (current?.ended) {
      windows.update(null, null, enabled);
      return;
    }
    if (current && !current.checkingEnd && Date.now() >= (current.nextEndCheck ?? 0)) void recordMatch(current);
    if (match && current && (!card || enabled) && !current.busy && Date.now() >= current.next) {
      void identify(current);
    }
    windows.update(match, card, enabled);
  }

  const timer = setInterval(update, 250);
  const healthTimer = setInterval(() => {
    const game = foregroundGame();
    const session = game && game.pid === current?.pid && !current.ended && windows.healthVisible ? current : undefined;
    if (!session || healthSession !== session || Date.now() - healthReadAt > 1000) windows.updateHealth([]);
    healthSession = session;
    if (!session) return;
    health ??= visibleHealthWorker();
    health.sample(game.rect, card, observations => {
      if (current !== session || session.ended || foregroundGame()?.pid !== session.pid || !windows.healthVisible) return;
      healthReadAt = Date.now();
      windows.updateHealth(observations);
    });
  }, 400);
  app.once('will-quit', () => {
    clearInterval(timer);
    clearInterval(healthTimer);
    health?.dispose();
    windows.dispose();
    companion.dispose();
    closeBackend();
    current?.controller.abort();
    current = null;
    tray.destroy();
  });
  await windows.load();
}

if (app.requestSingleInstanceLock()) {
  app.whenReady().then(start).catch(error => { console.error(error); app.exit(1); });
} else {
  app.quit();
}
