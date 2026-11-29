const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  request: (action, value) => ipcRenderer.invoke('companion-request', action, value),
});
