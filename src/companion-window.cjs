const { BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { basename, join } = require('node:path');
const { patchData, tierList, currentPick, prepBuild } = require('./companion-data.cjs');
const { readPlayerProfile } = require('./private-backend.cjs');
const { t, locale } = require('./locale.cjs');

function createCompanionWindow(history) {
  let win;
  let manualLockfile;
  let profile;
  const channel = 'companion-request';
  ipcMain.handle(channel, async (event, action, value) => {
    if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame) return null;
    try {
      switch (action) {
        case 'history': return history.list();
        case 'profile': {
          if (!profile) return null;
          const { id, champion } = profile;
          const result = await readPlayerProfile(id, champion);
          return { id, champion: champion.name, result };
        }
        case 'patch': {
          const { expires, ...patch } = await patchData();
          return patch;
        }
        case 'tier': return await tierList(value);
        case 'pick': return await currentPick(manualLockfile);
        case 'build': return await prepBuild(value?.key, value?.role);
        case 'choose-lockfile': {
          const selection = await dialog.showOpenDialog(win, { title: t('LoL 설치 폴더의 lockfile 선택', 'Select the lockfile in your LoL install folder'), properties: ['openFile'] });
          if (selection.canceled) return false;
          if (basename(selection.filePaths[0]).toLowerCase() !== 'lockfile') return { error: t('LoL 폴더에서 lockfile을 선택하세요.', 'Select the lockfile in the LoL folder.') };
          manualLockfile = selection.filePaths[0];
          return true;
        }
        case 'open-notes': return await shell.openExternal((await patchData()).notes);
        default: return null;
      }
    } catch {
      if (action === 'pick') return { error: t('로비에 연결할 수 없습니다. LoL 클라이언트와 lockfile을 확인하세요.', 'Cannot connect to the lobby. Check the LoL client and the lockfile.') };
      return { error: t('정보를 불러오지 못했습니다. 잠시 후 다시 시도하세요.', 'Could not load the information. Try again shortly.') };
    }
  });
  async function show(view) {
    if (view !== 'profile') profile = undefined;
    if (!win) {
      win = new BrowserWindow({ width: 780, height: 650, minWidth: 480, minHeight: 400, show: false,
        title: t('Nanum LoL — 경기 도우미', 'Nanum LoL — Match Companion'), autoHideMenuBar: true,
        webPreferences: { preload: join(__dirname, 'companion-preload.cjs') } });
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.on('will-navigate', event => event.preventDefault());
      win.on('closed', () => { win = undefined; profile = undefined; });
    }
    const opened = win;
    await opened.loadFile(join(__dirname, 'companion.html'), { query: { view, lang: locale() } });
    if (!opened.isDestroyed()) opened.show();
  }
  return {
    show,
    showProfile(id, champion) {
      profile = { id, champion };
      return show('profile');
    },
    dispose() { ipcMain.removeHandler(channel); },
  };
}

module.exports = { createCompanionWindow };
