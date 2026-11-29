const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const register = user32.func('int __stdcall RegisterHotKey(uintptr_t hwnd, int id, uint32_t modifiers, uint32_t key)');
const unregister = user32.func('int __stdcall UnregisterHotKey(uintptr_t hwnd, int id)');
const wmHotkey = 0x0312;
const hotkeyId = 1;
const controlShiftNoRepeat = 0x0002 | 0x0004 | 0x4000;
const f10 = 0x79;

function registerOverlayHotkey(window, onPress) {
  const hwnd = window.getNativeWindowHandle().readBigUInt64LE();
  if (!register(hwnd, hotkeyId, controlShiftNoRepeat, f10)) return false;
  window.hookWindowMessage(wmHotkey, wParam => {
    if (wParam.readUInt32LE() === hotkeyId) onPress();
  });
  window.once('close', () => unregister(hwnd, hotkeyId));
  return true;
}

module.exports = { registerOverlayHotkey };
