'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('auraAPI', {
  askAgent: (text) => ipcRenderer.invoke('agent:ask', text),
  stopAgent: () => ipcRenderer.invoke('agent:stop'),
  resetAgent: () => ipcRenderer.invoke('agent:reset'),
  approveAction: (payload) => ipcRenderer.invoke('agent:approve-action', payload),
  undoLastEdit: () => ipcRenderer.invoke('agent:undo'),
  getAuditLog: () => ipcRenderer.invoke('audit:get'),
  openAuditLog: () => ipcRenderer.invoke('audit:open'),
  getTeam: () => ipcRenderer.invoke('team:get'),
  hireAgent: (opts) => ipcRenderer.invoke('team:hire', opts),
  dismissAgent: (workerId) => ipcRenderer.invoke('team:dismiss', workerId),
  getBrainStats: () => ipcRenderer.invoke('brain:stats'),
  sendFeedback: (payload) => ipcRenderer.invoke('brain:feedback', payload),
  setBrainTopics: (topics) => ipcRenderer.invoke('brain:set-topics', topics),
  learnFromWebNow: () => ipcRenderer.invoke('brain:learn-now'),
  resetBrain: () => ipcRenderer.invoke('brain:reset'),
  getAppearances: () => ipcRenderer.invoke('appearance:get-all'),
  pickCharacterImage: (opts) => ipcRenderer.invoke('appearance:pick-image', opts),
  setCharacterMode: (opts) => ipcRenderer.invoke('appearance:set-mode', opts),
  setCharacterPreset: (opts) => ipcRenderer.invoke('appearance:set-preset', opts),
  matchCharacterStyle: (opts) => ipcRenderer.invoke('appearance:match-style', opts),
  resetCharacterLook: (role) => ipcRenderer.invoke('appearance:reset', role),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  openUpdateUrl: (url) => ipcRenderer.invoke('updater:open', url),
  pickWorkspace: () => ipcRenderer.invoke('workspace:pick'),
  completePomodoro: () => ipcRenderer.invoke('agent:complete-pomodoro'),
  getMemory: () => ipcRenderer.invoke('memory:get'),
  dismissAlarm: (id) => ipcRenderer.invoke('assistant:dismiss-alarm', id),
  getBrandKit: () => ipcRenderer.invoke('studio:get-brand'),
  saveBrandKit: (partial) => ipcRenderer.invoke('studio:save-brand', partial),
  createCampaign: (opts) => ipcRenderer.invoke('studio:create-campaign', opts),
  generatePromoVideo: (opts) => ipcRenderer.invoke('studio:generate-video', opts),
  activateLicense: (key) => ipcRenderer.invoke('license:activate', key),
  transcribeAudio: (opts) => ipcRenderer.invoke('voice:transcribe', opts),
  listenWindowsSpeech: (opts) => ipcRenderer.invoke('voice:listen-windows', opts),
  runMischief: (kind) => ipcRenderer.invoke('mischief:run', { kind }),
  openAiStudio: () => ipcRenderer.invoke('api:open-ai-studio'),
  checkClipboardKey: () => ipcRenderer.invoke('api:check-clipboard-key'),
  verifyAndSaveKey: (apiKey) => ipcRenderer.invoke('api:verify-and-save-key', { apiKey }),
  checkOllama: () => ipcRenderer.invoke('ai:check-ollama'),
  clearMemory: () => ipcRenderer.invoke('memory:clear'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (partial) => ipcRenderer.invoke('config:save', partial),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('window:set-ignore-mouse', Boolean(ignore)),
  moveWindowBy: (dx, dy) => ipcRenderer.send('window:move-by', { dx, dy }),
  hideWindow: () => ipcRenderer.send('window:hide'),
  quitApp: () => ipcRenderer.send('app:quit'),
  onAlarmRinging: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:alarm-ringing', listener);
    return () => ipcRenderer.removeListener('aura:alarm-ringing', listener);
  },
  onAppearanceUpdated: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:appearance-updated', listener);
    return () => ipcRenderer.removeListener('aura:appearance-updated', listener);
  },
  onStep: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:step', listener);
    return () => ipcRenderer.removeListener('aura:step', listener);
  },
  onTeamUpdated: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:team-updated', listener);
    return () => ipcRenderer.removeListener('aura:team-updated', listener);
  },
  onBrainUpdated: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:brain-updated', listener);
    return () => ipcRenderer.removeListener('aura:brain-updated', listener);
  },
  onApprovalQueued: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:approval-queued', listener);
    return () => ipcRenderer.removeListener('aura:approval-queued', listener);
  },
  onUsageUpdated: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:usage-updated', listener);
    return () => ipcRenderer.removeListener('aura:usage-updated', listener);
  },
  onUpdateStatus: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:update-status', listener);
    return () => ipcRenderer.removeListener('aura:update-status', listener);
  },
  onCommand: (handler) => {
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on('aura:command', listener);
    return () => ipcRenderer.removeListener('aura:command', listener);
  }
});
