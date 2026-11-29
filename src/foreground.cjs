const { basename } = require('node:path');
const koffi = require('koffi');

const user = koffi.load('user32.dll');
const kernel = koffi.load('kernel32.dll');
koffi.struct('RECT', { left: 'int32_t', top: 'int32_t', right: 'int32_t', bottom: 'int32_t' });
const getForegroundWindow = user.func('void * __stdcall GetForegroundWindow()');
const getWindowProcessId = user.func('uint32_t __stdcall GetWindowThreadProcessId(void *window, _Out_ uint32_t *pid)');
const getWindowRect = user.func('int __stdcall GetWindowRect(void *window, _Out_ RECT *rect)');
const setWindowPos = user.func('int __stdcall SetWindowPos(uintptr_t window, intptr_t after, int x, int y, int width, int height, uint32_t flags)');
const getAsyncKeyState = user.func('int16_t __stdcall GetAsyncKeyState(int key)');
const openProcess = kernel.func('void * __stdcall OpenProcess(uint32_t access, int inherit, uint32_t pid)');
const queryProcessImage = kernel.func('int __stdcall QueryFullProcessImageNameW(void *process, uint32_t flags, uint16_t *path, _Inout_ uint32_t *length)');
const closeHandle = kernel.func('int __stdcall CloseHandle(void *handle)');
const queryLimitedInformation = 0x1000;
const topmost = -1;
const keepBoundsWithoutActivating = 0x0001 | 0x0002 | 0x0010; // SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE

const pid = [0];
const pathBuffer = Buffer.alloc(32768 * 2);
const pathLength = [0];
const rect = {};
let lastPid = 0;
let isLeague = false;

function isLeagueProcess(processId) {
  const process = openProcess(queryLimitedInformation, 0, processId);
  if (!process) return false;
  try {
    pathLength[0] = pathBuffer.length / 2;
    return queryProcessImage(process, 0, pathBuffer, pathLength) !== 0 &&
      basename(pathBuffer.toString('utf16le', 0, pathLength[0] * 2)).toLowerCase() === 'league of legends.exe';
  } finally {
    closeHandle(process);
  }
}

function foregroundGame() {
  const window = getForegroundWindow();
  if (!window || !getWindowProcessId(window, pid)) {
    lastPid = 0;
    return null;
  }
  if (pid[0] !== lastPid) {
    lastPid = pid[0];
    isLeague = isLeagueProcess(lastPid);
  }
  if (!isLeague || !getWindowRect(window, rect)) return null;
  return { pid: lastPid, rect };
}

function raiseOverlay(hwnd) {
  return setWindowPos(hwnd, topmost, 0, 0, 0, 0, keepBoundsWithoutActivating) !== 0;
}

function isPrimaryButtonDown() {
  return getAsyncKeyState(0x01) < 0; // VK_LBUTTON
}

module.exports = { foregroundGame, raiseOverlay, isPrimaryButtonDown };
