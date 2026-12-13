const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nativeBridge', {
  isDesktop: true,
  platform: process.platform,
  fetchUrl: (url) => ipcRenderer.invoke('native:fetch-url', url),
  notify: (title, body) => ipcRenderer.invoke('native:notify', { title, body }),
  setAssistantName: (name) => ipcRenderer.invoke('native:set-name', name),
  windowControl: (action) => ipcRenderer.invoke('native:window-control', action),
  onGlobalSummon: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('vyom:summon', handler);
    return () => ipcRenderer.removeListener('vyom:summon', handler);
  },
});
