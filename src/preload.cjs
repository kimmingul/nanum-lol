const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('championCard', {
  onCard(receive) {
    ipcRenderer.on('card', (_event, card) => receive(card));
  },
  onAppearance(receive) {
    ipcRenderer.on('card-appearance', (_event, appearance) => receive(appearance));
  },
  onVisibility(receive) {
    ipcRenderer.on('card-visibility', (_event, cards) => receive(cards));
  },
  onCardCursor(receive) {
    ipcRenderer.on('card-cursor', (_event, cursor) => receive(cursor));
  },
  reportTeamClickRegions(regions) {
    ipcRenderer.send('team-click-regions', regions);
  },
  openProfile(id) {
    ipcRenderer.send('team-open-profile', id);
  },
  readProfile(id) {
    return ipcRenderer.invoke('team-read-profile', id);
  },
  toggleVisibility(id) {
    ipcRenderer.send('card-visibility-toggle', id);
  },
  selectSection(section) {
    ipcRenderer.send('card-section', section);
  },
  setAppearance(key, value) {
    ipcRenderer.send('card-appearance-change', key, value);
  },
  action(action) {
    ipcRenderer.send('card-action', action);
  },
  reportContentSize(width, height) {
    ipcRenderer.send('card-content-size', width, height);
  },
});
