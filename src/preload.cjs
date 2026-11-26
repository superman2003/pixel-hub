const { contextBridge, ipcRenderer } = require('electron');
const prefix = '--pixel-hub-token=';
const token = process.argv.find(value => value.startsWith(prefix))?.slice(prefix.length) ?? null;
contextBridge.exposeInMainWorld('pixelHub', Object.freeze({
  token,
  version: '0.1.0',
  chooseWorkspace: () => ipcRenderer.invoke('pixel-hub:choose-workspace')
}));
