// Exposes a tiny, safe bridge so the game's "Check for updates" button can ask the
// main process to look for (and download) a new version.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('chUpdater', {
  check: () => ipcRenderer.invoke('check-update'),
});
