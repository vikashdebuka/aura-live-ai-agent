'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('helperAPI', {
  setIgnoreMouse: (ignore) => ipcRenderer.send('helper:set-ignore-mouse', Boolean(ignore)),
  pinWorker: (workerId, pinned) => ipcRenderer.send('helper:pin', { workerId, pinned }),
  dismissWorker: (workerId) => ipcRenderer.send('helper:dismiss', workerId),
  onUpdate: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('helper:update', listener);
    return () => ipcRenderer.removeListener('helper:update', listener);
  },
  onAppearance: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('helper:appearance', listener);
    return () => ipcRenderer.removeListener('helper:appearance', listener);
  }
});
