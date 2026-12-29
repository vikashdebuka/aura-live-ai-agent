'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('auraAPI', {
  askAgent: (text) => ipcRenderer.invoke('agent:ask', text),
  resetAgent: () => ipcRenderer.invoke('agent:reset'),
  approveAction: (payload) => ipcRenderer.invoke('agent:approve-action', payload),
  approveCommand: (command) => ipcRenderer.invoke('agent:approve-command', command),
  pickWorkspace: () => ipcRenderer.invoke('workspace:pick'),
  completePomodoro: () => ipcRenderer.invoke('agent:complete-pomodoro'),
  getMemory: () => ipcRenderer.invoke('memory:get'),
  clearMemory: () => ipcRenderer.invoke('memory:clear'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (partial) => ipcRenderer.invoke('config:save', partial),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('window:set-ignore-mouse', Boolean(ignore)),
  moveWindowBy: (dx, dy) => ipcRenderer.send('window:move-by', { dx, dy }),
  hideWindow: () => ipcRenderer.send('window:hide'),
  quitApp: () => ipcRenderer.send('app:quit'),
  onStep: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('aura:step', listener);
    return () => ipcRenderer.removeListener('aura:step', listener);
  },
  onCommand: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('aura:command', listener);
    return () => ipcRenderer.removeListener('aura:command', listener);
  }
});
