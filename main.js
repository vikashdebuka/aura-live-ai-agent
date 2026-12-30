'use strict';

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  safeStorage,
  screen,
  session,
  shell
} = require('electron');

const pkg = require('./package.json');
const { AgentBrain, DEFAULT_MODEL, DEFAULT_WORKER_MODEL, normalizeModelId } = require('./src/agent-brain');
const { AuditLog } = require('./src/audit-log');
const { CharacterRefsStore } = require('./src/character-refs');
const { CheckpointStore } = require('./src/checkpoints');
const { evaluateCommand } = require('./src/ethics-guard');
const { getLicenseSummary, verifyLicenseKey } = require('./src/license-guard');
const { LivingBrain } = require('./src/living-brain');
const { detectOllama, looksLikeGeminiApiKey, verifyGeminiKey } = require('./src/local-ai');
const { MarketingStudio } = require('./src/marketing-studio');
const { MemoryStore } = require('./src/memory-store');
const {
  normalizeMischiefLevel,
  computeClockBonkTarget,
  computeAppEscortTarget,
  computeEdgePeekTarget,
  interpolatePath,
  shouldRunMischief
} = require('./src/mischief-engine');
const { decodeSecret, encodeSecret, maskApiKey } = require('./src/secret-store');
const { createSkillExecutor } = require('./src/skills');
const { TeamManager } = require('./src/team-manager');
const { createTrayIconBuffer } = require('./src/tray-icon');
const { checkForUpdates } = require('./src/updater');
const { transcribeWithGemini, listenWithWindowsSpeech } = require('./src/voice-backend');

const OVERLAY_WIDTH = 415;
const OVERLAY_HEIGHT = 580;
const HELPER_WIDTH = 212;
const HELPER_HEIGHT = 232;
const DEFAULT_HOTKEY = 'CommandOrControl+Shift+A';
const CLICK_THROUGH_HOTKEY = 'CommandOrControl+Shift+X';
const WEB_LEARN_INTERVAL_MS = 6 * 60 * 60 * 1000;

const DEFAULT_CONFIG = {
  apiKey: '',
  licenseKey: '',
  model: DEFAULT_MODEL,
  workerModel: DEFAULT_WORKER_MODEL,
  personality: 'buddy',
  mischiefLevel: 'playful',
  setupGuideSeen: false,
  workspaceDir: '',
  autoEditWorkspace: false,
  wakeWordEnabled: false,
  followUpMode: true,
  sttLang: 'auto',
  defaultCity: '',
  autoLearnWeb: true,
  autoCheckUpdates: true,
  hideFromScreenShare: false,
  autoGreet: true,
  voiceMuted: false,
  voiceRate: 1.0,
  voiceName: '',
  alwaysOnTop: true,
  clickThrough: true,
  windowX: null,
  windowY: null
};

let mainWindow = null;
let tray = null;
let config = { ...DEFAULT_CONFIG };
let secretBackend = 'none';
let isQuitting = false;
let lastToggleAt = 0;
let memory = null;
let livingBrain = null;
let marketingStudio = null;
let characterRefs = null;
let checkpoints = null;
let auditLog = null;
let teamManager = null;
let skills = null;
let brain = null;
let webLearnTimer = null;
let alarmTimer = null;
const helperWindows = new Map();

function getConfigPath() { return path.join(app.getPath('userData'), 'config.json'); }
function getMemoryPath() { return path.join(app.getPath('userData'), 'memory.json'); }
function getBrainPath() { return path.join(app.getPath('userData'), 'brain.json'); }
function getStudioDir() { return path.join(app.getPath('userData'), 'studio'); }
function getAuditPath() { return path.join(app.getPath('userData'), 'audit.jsonl'); }
function getCharacterRefsDir() { return path.join(app.getPath('userData'), 'character-refs'); }

function sendToRenderer(channel, payload = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function sendCommand(type, payload = {}) {
  sendToRenderer('aura:command', { type, ...payload });
}

function applyContentProtection() {
  const protect = Boolean(config.hideFromScreenShare);
  if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.setContentProtection === 'function') {
    mainWindow.setContentProtection(protect);
  }
  for (const win of helperWindows.values()) {
    if (win && !win.isDestroyed() && typeof win.setContentProtection === 'function') {
      win.setContentProtection(protect);
    }
  }
}

function getHelperSlotPosition(index) {
  const [bossX, bossY] = mainWindow && !mainWindow.isDestroyed()
    ? mainWindow.getPosition()
    : [getDefaultPosition().x, getDefaultPosition().y];
  const offsets = [[-216, 210], [-216, -24], [-432, 210], [-432, -24], [12, -236]];
  const [ox, oy] = offsets[index % offsets.length];
  const display = screen.getDisplayNearestPoint({ x: bossX, y: bossY });
  const area = display.workArea;
  return {
    x: Math.max(area.x, Math.min(Math.round(bossX + ox), area.x + area.width - HELPER_WIDTH)),
    y: Math.max(area.y, Math.min(Math.round(bossY + oy), area.y + area.height - HELPER_HEIGHT))
  };
}

function repositionAllHelpers() {
  Array.from(helperWindows.keys()).forEach((id, idx) => {
    const win = helperWindows.get(id);
    if (win && !win.isDestroyed()) {
      const pos = getHelperSlotPosition(idx);
      win.setPosition(pos.x, pos.y);
    }
  });
}

function spawnHelperWindow(worker) {
  if (helperWindows.has(worker.id)) return;
  const pos = getHelperSlotPosition(helperWindows.size);
  const win = new BrowserWindow({
    width: HELPER_WIDTH,
    height: HELPER_HEIGHT,
    x: pos.x,
    y: pos.y,
    transparent: true,
    frame: false,
    hasShadow: false,
    alwaysOnTop: Boolean(config.alwaysOnTop),
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    backgroundColor: '#00000000',
    title: `${worker.name} (${worker.roleLabel})`,
    webPreferences: {
      preload: path.join(__dirname, 'helper-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.setAlwaysOnTop(Boolean(config.alwaysOnTop), 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (config.clickThrough) win.setIgnoreMouseEvents(true, { forward: true });
  if (config.hideFromScreenShare && typeof win.setContentProtection === 'function') {
    win.setContentProtection(true);
  }
  win.loadFile(path.join(__dirname, 'renderer', 'helper.html'), {
    query: { id: worker.id, role: worker.role, name: worker.name, label: worker.roleLabel, accent: worker.accent }
  });
  win.auraRole = worker.role;
  win.webContents.once('did-finish-load', () => {
    if (characterRefs) {
      const appData = characterRefs.getPublicForRole(worker.role);
      if (appData && !win.isDestroyed()) win.webContents.send('helper:appearance', appData);
    }
  });
  win.on('closed', () => helperWindows.delete(worker.id));
  helperWindows.set(worker.id, win);
}

function closeHelperWindow(workerId) {
  const win = helperWindows.get(workerId);
  if (win && !win.isDestroyed()) win.close();
  helperWindows.delete(workerId);
  repositionAllHelpers();
}

function capturePrimaryDisplay() {
  return desktopCapturer
    .getSources({ types: ['screen'], thumbnailSize: { width: 1280, height: 720 } })
    .then((sources) => {
      const primary = sources && sources[0];
      if (!primary) return null;
      const size = primary.thumbnail.getSize();
      return { dataBase64: primary.thumbnail.toPNG().toString('base64'), mimeType: 'image/png', width: size.width, height: size.height };
    });
}

function broadcastAppearance(role) {
  const map = characterRefs ? characterRefs.getPublicMap() : {};
  sendToRenderer('aura:appearance-updated', { role, appearances: map });
  for (const win of helperWindows.values()) {
    if (win && !win.isDestroyed() && (!role || win.auraRole === role)) {
      win.webContents.send('helper:appearance', characterRefs ? characterRefs.getPublicForRole(win.auraRole) : null);
    }
  }
}

function scheduleWebLearning() {
  clearInterval(webLearnTimer);
  if (!config.autoLearnWeb || !livingBrain) return;
  webLearnTimer = setInterval(async () => {
    const sync = await livingBrain.syncTrackedTopics();
    if (sync && sync.updatedTopics && sync.updatedTopics.length) {
      sendToRenderer('aura:brain-updated', livingBrain.getStats());
    }
  }, WEB_LEARN_INTERVAL_MS);
}

function scheduleAlarms() {
  clearInterval(alarmTimer);
  alarmTimer = setInterval(() => {
    if (!memory) return;
    const now = Date.now();
    const due = memory.listAlarms().filter((a) => {
      const ts = Date.parse(a.fireAt);
      return Number.isFinite(ts) && ts <= now;
    });
    for (const alarm of due) {
      memory.dismissAlarmById(alarm.id);
      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
        mainWindow.show();
      }
      sendToRenderer('aura:alarm-ringing', alarm);
    }
  }, 10000);
}

function createScopedSkills({ ownerId, ownerName, allowedTools }) {
  return createSkillExecutor({
    memory,
    livingBrain,
    marketingStudio,
    checkpoints,
    teamManager,
    ownerId,
    ownerName,
    allowedTools,
    openExternal: (url) => shell.openExternal(url),
    readClipboard: () => clipboard.readText(),
    writeClipboard: (text) => clipboard.writeText(String(text || '')),
    getWorkspaceDir: () => config.workspaceDir || '',
    getDefaultCity: () => config.defaultCity || (memory && memory.data && memory.data.city) || '',
    getAutoEdit: () => Boolean(config.autoEditWorkspace),
    isDemoMode: () => !brain || !brain.getActiveApiKey(),
    captureScreen: capturePrimaryDisplay,
    onPersonalityChange: (mode) => {
      saveConfig({ personality: mode });
      sendCommand('config-updated', { config: getPublicConfig() });
    }
  });
}

function initAgentServices() {
  memory = new MemoryStore(getMemoryPath());
  livingBrain = new LivingBrain(getBrainPath());
  marketingStudio = new MarketingStudio(getStudioDir());
  characterRefs = new CharacterRefsStore(getCharacterRefsDir());
  checkpoints = new CheckpointStore();
  auditLog = new AuditLog(getAuditPath());
  teamManager = new TeamManager({
    auditLog,
    getWorkerModel: () => normalizeModelId(config.workerModel, DEFAULT_WORKER_MODEL),
    createWorkerBrain: ({ worker, roleDef, onStep }) => {
      const workerSkills = createScopedSkills({
        ownerId: worker.id,
        ownerName: worker.name,
        allowedTools: roleDef.allowedTools
      });
      return new AgentBrain({
        apiKey: config.apiKey,
        model: normalizeModelId(config.workerModel, DEFAULT_WORKER_MODEL),
        skills: workerSkills,
        memory,
        livingBrain,
        auditLog,
        agentName: worker.name,
        isWorker: true,
        getWorkspaceDir: () => config.workspaceDir || '',
        onStep,
        onUsage: (u, author) => teamManager.recordUsage(u, author)
      });
    }
  });

  teamManager.on('worker-spawned', (w) => {
    auditLog.record({ actor: 'Aura', event: 'hire_agent', detail: `${w.name} (${w.roleLabel})` });
    spawnHelperWindow(w);
    sendToRenderer('aura:team-updated', getTeamSnapshot());
  });
  teamManager.on('worker-updated', (w) => {
    const win = helperWindows.get(w.id);
    if (win && !win.isDestroyed()) win.webContents.send('helper:update', w);
    sendToRenderer('aura:team-updated', getTeamSnapshot());
  });
  teamManager.on('worker-completed', (w) => {
    const win = helperWindows.get(w.id);
    if (win && !win.isDestroyed()) win.webContents.send('helper:update', w);
    sendToRenderer('aura:team-updated', getTeamSnapshot());
  });
  teamManager.on('worker-dismissed', ({ id, name }) => {
    auditLog.record({ actor: 'Aura', event: 'dismiss_agent', detail: name || id });
    closeHelperWindow(id);
    sendToRenderer('aura:team-updated', getTeamSnapshot());
  });
  teamManager.on('approval-queued', (item) => sendToRenderer('aura:approval-queued', item));
  teamManager.on('usage-updated', (usage) => sendToRenderer('aura:usage-updated', usage));

  skills = createScopedSkills({ ownerId: 'boss', ownerName: 'Aura', allowedTools: null });
  brain = new AgentBrain({
    apiKey: config.apiKey,
    model: normalizeModelId(config.model, DEFAULT_MODEL),
    personality: config.personality,
    skills,
    memory,
    livingBrain,
    auditLog,
    agentName: 'Aura',
    isWorker: false,
    getWorkspaceDir: () => config.workspaceDir || '',
    onStep: (step) => sendToRenderer('aura:step', { step }),
    onUsage: (u, author) => teamManager.recordUsage(u, author)
  });
  scheduleWebLearning();
  scheduleAlarms();
}

function getTeamSnapshot() {
  return {
    workers: teamManager ? teamManager.listWorkers() : [],
    board: teamManager ? teamManager.board.slice(-12) : [],
    usage: teamManager ? { ...teamManager.usage } : { promptTokens: 0, outputTokens: 0, totalTokens: 0, calls: 0 },
    checkpointsCount: checkpoints ? checkpoints.count : 0,
    auditCount: auditLog ? auditLog.count : 0
  };
}

function loadConfig() {
  let needsResave = false;
  try {
    const parsed = JSON.parse(fs.readFileSync(getConfigPath(), 'utf8'));
    config = { ...DEFAULT_CONFIG, ...parsed };
    const decoded = decodeSecret(parsed.apiKey || '', safeStorage);
    config.apiKey = decoded.value;
    secretBackend = decoded.backend;
    needsResave = decoded.needsResave;

    // Auto-migrate retired Gemini 2.0 / 2.5 model IDs to current 2026 replacements!
    const nextBoss = normalizeModelId(config.model, DEFAULT_MODEL);
    const nextWorker = normalizeModelId(config.workerModel, DEFAULT_WORKER_MODEL);
    if (nextBoss !== config.model || nextWorker !== config.workerModel) {
      config.model = nextBoss;
      config.workerModel = nextWorker;
      needsResave = true;
    }
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
  if (brain) {
    brain.configure({ apiKey: config.apiKey, model: config.model, personality: config.personality });
  }
  if (needsResave) persistConfigToDisk();
}

function persistConfigToDisk() {
  try {
    const toWrite = { ...config };
    const encoded = encodeSecret(config.apiKey, safeStorage);
    toWrite.apiKey = encoded.stored;
    secretBackend = encoded.backend;
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(toWrite, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist config:', err);
  }
}

function saveConfig(partial = {}) {
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    if (!Object.prototype.hasOwnProperty.call(partial, key)) continue;
    // Empty password field preserves existing encrypted API key unless explicitly cleared.
    if (key === 'apiKey' && partial.apiKey === undefined) continue;
    if (key === 'model') config.model = normalizeModelId(partial.model, DEFAULT_MODEL);
    else if (key === 'workerModel') config.workerModel = normalizeModelId(partial.workerModel, DEFAULT_WORKER_MODEL);
    else config[key] = partial[key];
  }
  if (brain) {
    brain.configure({ apiKey: config.apiKey, model: config.model, personality: config.personality });
  }
  persistConfigToDisk();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(Boolean(config.alwaysOnTop), 'screen-saver');
    if (!config.clickThrough) mainWindow.setIgnoreMouseEvents(false);
  }
  applyContentProtection();
  scheduleWebLearning();
  updateTrayMenu();
  return getPublicConfig();
}

function getPublicConfig() {
  const hasEnvKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  const hasLocalKey = Boolean(config.apiKey && config.apiKey.trim());
  return {
    version: pkg.version,
    apiKey: '', // Never expose raw API key back to renderer!
    keyPreview: hasLocalKey ? maskApiKey(config.apiKey) : '',
    keyStorage: hasLocalKey ? secretBackend : (hasEnvKey ? 'env' : 'none'),
    hasApiKey: hasLocalKey || hasEnvKey,
    usingEnvKey: !hasLocalKey && hasEnvKey,
    model: config.model,
    workerModel: config.workerModel || DEFAULT_WORKER_MODEL,
    personality: config.personality || 'buddy',
    mischiefLevel: normalizeMischiefLevel(config.mischiefLevel),
    setupGuideSeen: Boolean(config.setupGuideSeen),
    workspaceDir: config.workspaceDir || '',
    autoEditWorkspace: Boolean(config.autoEditWorkspace),
    wakeWordEnabled: Boolean(config.wakeWordEnabled),
    followUpMode: Boolean(config.followUpMode),
    sttLang: config.sttLang || 'auto',
    defaultCity: config.defaultCity || '',
    license: getLicenseSummary(config.licenseKey || ''),
    brandKit: marketingStudio ? marketingStudio.getBrandKit() : null,
    autoLearnWeb: config.autoLearnWeb !== false,
    autoCheckUpdates: config.autoCheckUpdates !== false,
    hideFromScreenShare: Boolean(config.hideFromScreenShare),
    autoGreet: config.autoGreet,
    voiceMuted: config.voiceMuted,
    voiceRate: config.voiceRate,
    voiceName: config.voiceName,
    alwaysOnTop: config.alwaysOnTop,
    clickThrough: config.clickThrough,
    pomodoroCount: memory ? memory.data.pomodoroCount : 0,
    memoryCount: memory ? memory.data.notes.length : 0,
    todoCount: memory ? memory.getList('todo').items.length : 0,
    shoppingCount: memory ? memory.getList('shopping').items.length : 0,
    alarmsCount: memory ? memory.listAlarms().length : 0,
    checkpointsCount: checkpoints ? checkpoints.count : 0,
    auditCount: auditLog ? auditLog.count : 0,
    brainStats: livingBrain ? livingBrain.getStats() : null,
    usage: teamManager ? { ...teamManager.usage } : { promptTokens: 0, outputTokens: 0, totalTokens: 0, calls: 0 }
  };
}

function getDefaultPosition() {
  const area = screen.getPrimaryDisplay().workArea;
  return { x: Math.round(area.x + area.width - OVERLAY_WIDTH - 24), y: Math.round(area.y + area.height - OVERLAY_HEIGHT - 16) };
}

function clampToWorkArea(x, y) {
  const area = screen.getDisplayNearestPoint({ x, y }).workArea;
  return {
    x: Math.round(Math.max(area.x - 100, Math.min(x, area.x + area.width - 100))),
    y: Math.round(Math.max(area.y - 60, Math.min(y, area.y + area.height - 100)))
  };
}

function showAndWake(triggerListen = false) {
  if (!mainWindow || mainWindow.isDestroyed()) createOverlayWindow();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.setAlwaysOnTop(Boolean(config.alwaysOnTop), 'screen-saver');
  mainWindow.focus();
  sendCommand(triggerListen ? 'listen' : 'wake');
}

function resetOverlayPosition() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const pos = getDefaultPosition();
  mainWindow.setPosition(pos.x, pos.y);
  repositionAllHelpers();
  saveConfig({ windowX: pos.x, windowY: pos.y });
}

function getAppIconPath() {
  const iconPng = path.join(__dirname, 'assets', 'icon.png');
  return fs.existsSync(iconPng) ? iconPng : undefined;
}

function createOverlayWindow() {
  const initialPos =
    typeof config.windowX === 'number' && typeof config.windowY === 'number'
      ? clampToWorkArea(config.windowX, config.windowY)
      : getDefaultPosition();

  mainWindow = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    x: initialPos.x,
    y: initialPos.y,
    icon: getAppIconPath(),
    transparent: true,
    frame: false,
    hasShadow: false,
    alwaysOnTop: Boolean(config.alwaysOnTop),
    skipTaskbar: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: '#00000000',
    title: 'Aura — Boss AI Creature',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setAlwaysOnTop(Boolean(config.alwaysOnTop), 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (config.clickThrough) mainWindow.setIgnoreMouseEvents(true, { forward: true });
  if (config.hideFromScreenShare && typeof mainWindow.setContentProtection === 'function') {
    mainWindow.setContentProtection(true);
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (process.argv.includes('--dev')) mainWindow.webContents.openDevTools({ mode: 'detach' });
  mainWindow.on('close', (event) => { if (!isQuitting) { event.preventDefault(); mainWindow.hide(); } });
  mainWindow.on('closed', () => { mainWindow = null; });
}

async function pickWorkspaceFolder() {
  const res = await dialog.showOpenDialog(mainWindow || undefined, {
    title: 'Choose Workspace Folder for Aura & Team',
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths || !res.filePaths[0]) return getPublicConfig();
  const saved = saveConfig({ workspaceDir: res.filePaths[0] });
  sendCommand('config-updated', { config: saved });
  return saved;
}

function updateTrayMenu() {
  if (!tray) return;
  const isVisible = Boolean(mainWindow && mainWindow.isVisible());
  const wsLabel = config.workspaceDir ? `Workspace: ${path.basename(config.workspaceDir)}` : 'Choose Workspace Folder…';
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: isVisible ? 'Wake & Listen' : 'Show Aura', accelerator: DEFAULT_HOTKEY, click: () => showAndWake(true) },
    { label: 'Stop All Agents', click: () => { if (brain) brain.abort(); if (teamManager) teamManager.abortAll(); sendCommand('stopped'); } },
    { label: wsLabel, click: () => pickWorkspaceFolder() },
    { label: 'Hire Coder Helper', click: () => { if (teamManager) teamManager.hireAgent({ role: 'coder', task: 'Assist Aura in the workspace', isDemo: !brain.getActiveApiKey() }); } },
    { label: 'Dismiss All Helpers', click: () => { if (teamManager) teamManager.dismissAll(false); } },
    {
      label: 'Personality',
      submenu: ['buddy', 'jarvis', 'coach'].map((mode) => ({
        label: mode === 'buddy' ? 'Playful Buddy' : mode === 'jarvis' ? 'Calm Jarvis' : 'Focus Coach',
        type: 'radio',
        checked: config.personality === mode,
        click: () => { saveConfig({ personality: mode }); sendCommand('config-updated', { config: getPublicConfig() }); }
      }))
    },
    { type: 'separator' },
    { label: 'Hide from Screen Share', type: 'checkbox', checked: Boolean(config.hideFromScreenShare), click: (i) => { saveConfig({ hideFromScreenShare: i.checked }); sendCommand('config-updated', { config: getPublicConfig() }); } },
    { label: 'Smart Click-Through', type: 'checkbox', checked: Boolean(config.clickThrough), click: (i) => { saveConfig({ clickThrough: i.checked }); sendCommand('config-updated', { config: getPublicConfig() }); } },
    { label: 'Mute Voice Output', type: 'checkbox', checked: Boolean(config.voiceMuted), click: (i) => { saveConfig({ voiceMuted: i.checked }); sendCommand('config-updated', { config: getPublicConfig() }); } },
    { label: 'Check for Updates…', click: async () => { const u = await checkForUpdates({ currentVersion: pkg.version }); showAndWake(false); sendToRenderer('aura:update-status', u); } },
    { type: 'separator' },
    { label: 'Settings…', click: () => { showAndWake(false); sendCommand('open-settings'); } },
    { label: 'Reset Position', click: () => resetOverlayPosition() },
    { label: isVisible ? 'Hide Aura' : 'Show Overlay', click: () => { if (!mainWindow) createOverlayWindow(); else if (mainWindow.isVisible()) mainWindow.hide(); else showAndWake(false); updateTrayMenu(); } },
    { type: 'separator' },
    { label: 'Quit Aura', click: () => { isQuitting = true; app.quit(); } }
  ]));
}

function createTray() {
  const iconPng = getAppIconPath();
  const trayIcon = iconPng
    ? nativeImage.createFromPath(iconPng).resize({ width: 20, height: 20 })
    : nativeImage.createFromBuffer(createTrayIconBuffer(32)).resize({ width: 20, height: 20 });
  tray = new Tray(trayIcon);
  tray.setToolTip(`Aura v${pkg.version} — Boss AI Creature`);
  tray.on('click', () => {
    if (!mainWindow || !mainWindow.isVisible()) showAndWake(false);
    else sendCommand('toggle-listen');
  });
  updateTrayMenu();
}

function setupPermissions() {
  session.defaultSession.setPermissionRequestHandler((_w, permission, callback) => {
    callback(permission === 'media' || permission === 'audioCapture');
  });
  session.defaultSession.setPermissionCheckHandler((_w, permission) => {
    return permission === 'media' || permission === 'audioCapture';
  });
}

function runApprovedShellCommand(command, cwd) {
  return new Promise((resolve) => {
    const cmd = String(command || '').trim();
    if (!cmd) return resolve({ ok: false, output: 'No command provided.' });
    const ethics = evaluateCommand(cmd);
    if (!ethics.allowed) {
      if (livingBrain) livingBrain.recordEthicsBlock();
      if (auditLog) auditLog.record({ actor: 'User', event: 'ethics_block', status: 'blocked', detail: ethics.category });
      return resolve({ ok: false, output: ethics.reason });
    }
    const workDir = cwd && fs.existsSync(cwd) ? cwd : (config.workspaceDir && fs.existsSync(config.workspaceDir) ? config.workspaceDir : process.cwd());
    if (auditLog) auditLog.record({ actor: 'Aura', event: 'shell_exec', detail: cmd });
    exec(cmd, { cwd: workDir, timeout: 25000, maxBuffer: 256 * 1024 }, (err, stdout, stderr) => {
      const output = (stdout || stderr || (err ? err.message : 'Done.')).trim().slice(0, 1200);
      resolve({ ok: !err, output: output || 'Command finished with no output.' });
    });
  });
}

function setupIpc() {
  ipcMain.handle('agent:ask', async (_e, text) => brain.respond(text));
  ipcMain.handle('agent:stop', () => {
    if (brain) brain.abort();
    const stoppedWorkers = teamManager ? teamManager.abortAll() : 0;
    return { ok: true, stoppedWorkers };
  });
  ipcMain.handle('agent:reset', () => { brain.reset(); return { ok: true }; });

  ipcMain.handle('audit:get', () => (auditLog ? auditLog.list(30) : []));
  ipcMain.handle('audit:open', () => {
    const p = getAuditPath();
    if (fs.existsSync(p)) shell.openPath(p);
    return { ok: fs.existsSync(p), path: p };
  });

  ipcMain.handle('brain:stats', () => (livingBrain ? livingBrain.getStats() : null));
  ipcMain.handle('brain:feedback', (_e, payload = {}) => {
    if (!livingBrain) return { ok: false, error: 'Living brain unavailable.' };
    const res = livingBrain.learnFromFeedback(payload);
    sendToRenderer('aura:brain-updated', livingBrain.getStats());
    return res;
  });
  ipcMain.handle('brain:set-topics', (_e, topics) => {
    if (!livingBrain) return [];
    const updated = livingBrain.setTopics(topics);
    sendToRenderer('aura:brain-updated', livingBrain.getStats());
    return updated;
  });
  ipcMain.handle('brain:learn-now', async () => {
    if (!livingBrain) return { ok: false, error: 'Living brain unavailable.' };
    const res = await livingBrain.syncTrackedTopics();
    sendToRenderer('aura:brain-updated', livingBrain.getStats());
    return res;
  });
  ipcMain.handle('brain:reset', () => {
    if (livingBrain) livingBrain.reset();
    sendToRenderer('aura:brain-updated', livingBrain ? livingBrain.getStats() : null);
    return getPublicConfig();
  });

  ipcMain.handle('appearance:get-all', () => (characterRefs ? characterRefs.getPublicMap() : {}));
  ipcMain.handle('appearance:pick-image', async (_e, { role = 'boss', mode = 'avatar' } = {}) => {
    const res = await dialog.showOpenDialog(mainWindow || undefined, {
      title: `Choose Reference Image for ${role}`,
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
    });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) return { ok: false, canceled: true };
    const saved = characterRefs.setImageFromPath(role, res.filePaths[0], mode);
    if (saved.ok) { auditLog.record({ actor: 'User', event: 'appearance_set', detail: `${role} (${mode})` }); broadcastAppearance(role); }
    return saved;
  });
  ipcMain.handle('appearance:set-mode', (_e, { role, mode }) => {
    const saved = characterRefs.setMode(role, mode);
    if (saved.ok) broadcastAppearance(role);
    return saved;
  });
  ipcMain.handle('appearance:set-preset', (_e, { role, preset }) => {
    const saved = characterRefs.setStylePreset(role, preset);
    if (saved.ok) {
      auditLog.record({ actor: 'User', event: 'appearance_preset', detail: `${role} -> ${preset}` });
      broadcastAppearance(role);
    }
    return saved;
  });
  ipcMain.handle('appearance:match-style', async (_e, { role }) => {
    const key = brain ? brain.getActiveApiKey() : config.apiKey;
    const saved = await characterRefs.extractStylePalette({ role, apiKey: key, model: config.model || DEFAULT_MODEL });
    if (saved.ok) broadcastAppearance(role);
    return saved;
  });
  ipcMain.handle('appearance:reset', (_e, role) => {
    const saved = characterRefs.clearRole(role);
    if (saved.ok) broadcastAppearance(role);
    return saved;
  });

  ipcMain.handle('agent:approve-action', async (_e, payload = {}) => {
    if (payload.kind === 'file_write') {
      const ws = config.workspaceDir || '';
      const resolved = skills && ws ? skills.resolveWorkspacePath(ws, payload.filePath) : null;
      if (!resolved) return { ok: false, output: 'Refused: target file is outside the active workspace.' };
      try {
        skills.applyFileWrite(resolved, String(payload.content ?? ''), payload.requestedBy || 'Aura', payload.reason || '');
        if (auditLog) auditLog.record({ actor: payload.requestedBy || 'Aura', event: 'file_write', detail: payload.displayPath || path.basename(resolved) });
        sendToRenderer('aura:team-updated', getTeamSnapshot());
        return { ok: true, output: `Saved ${payload.displayPath || path.basename(resolved)}.` };
      } catch (err) {
        return { ok: false, output: err.message };
      }
    }
    return runApprovedShellCommand(payload.command, payload.cwd);
  });

  ipcMain.handle('agent:undo', () => {
    const res = checkpoints ? checkpoints.undoLast() : { ok: false, error: 'Undo unavailable.' };
    if (res.ok && auditLog) auditLog.record({ actor: 'User', event: 'undo_edit', detail: res.restored });
    sendToRenderer('aura:team-updated', getTeamSnapshot());
    return res;
  });

  ipcMain.handle('team:get', () => getTeamSnapshot());
  ipcMain.handle('team:hire', (_e, { role, task, name, pin }) => teamManager.hireAgent({
    role: role || 'coder', task: task || 'Help Aura with the current task', name, pin: Boolean(pin), isDemo: !brain.getActiveApiKey()
  }));
  ipcMain.handle('team:dismiss', (_e, workerId) => workerId === 'all' ? { ok: true, dismissed: teamManager.dismissAll(false) } : teamManager.dismissWorker(workerId));

  ipcMain.handle('updater:check', () => checkForUpdates({ currentVersion: pkg.version }));
  ipcMain.handle('updater:open', (_e, url) => shell.openExternal(url));
  ipcMain.handle('workspace:pick', () => pickWorkspaceFolder());
  ipcMain.handle('agent:complete-pomodoro', () => ({ ok: true, pomodoroCount: memory ? memory.incrementPomodoro() : 0 }));
  ipcMain.handle('memory:get', () => memory ? {
    ...memory.recall(''),
    todoCount: memory.getList('todo').items.length,
    shoppingCount: memory.getList('shopping').items.length,
    alarmsCount: memory.listAlarms().length
  } : { userName: '', notes: [], pomodoroCount: 0, totalNotes: 0, todoCount: 0, shoppingCount: 0, alarmsCount: 0 });
  ipcMain.handle('assistant:dismiss-alarm', (_e, id) => ({ ok: memory ? memory.dismissAlarmById(id) : false }));
  ipcMain.handle('studio:get-brand', () => (marketingStudio ? marketingStudio.getBrandKit() : null));
  ipcMain.handle('studio:save-brand', (_e, partial) => {
    const saved = marketingStudio ? marketingStudio.saveBrandKit(partial || {}) : null;
    if (saved && auditLog) auditLog.record({ actor: 'User', event: 'brand_kit_saved', detail: saved.productName });
    return { ok: Boolean(saved), brand: saved };
  });
  ipcMain.handle('studio:create-campaign', (_e, opts) => {
    if (!marketingStudio) return { ok: false, error: 'Marketing Studio unavailable.' };
    const built = marketingStudio.buildCampaignKit(opts || {});
    if (built.savedPath) shell.showItemInFolder(built.savedPath);
    if (auditLog) auditLog.record({ actor: 'Nova', event: 'campaign_created', detail: built.campaign.productName });
    return built;
  });
  ipcMain.handle('studio:generate-video', async (_e, opts) => {
    if (!marketingStudio) return { ok: false, error: 'Video Studio unavailable.' };
    const vid = marketingStudio.generatePromoVideoStudio(opts || {});
    if (vid.studioPath) await shell.openExternal(`file://${vid.studioPath}`).catch(() => {});
    if (auditLog) auditLog.record({ actor: 'Nova', event: 'promo_video_built', detail: `${vid.product} (${vid.aspect})` });
    return vid;
  });
  ipcMain.handle('license:activate', (_e, key) => {
    const res = verifyLicenseKey(key || '');
    if (res.valid) {
      saveConfig({ licenseKey: String(key || '').trim() });
      if (auditLog) auditLog.record({ actor: 'User', event: 'license_activated', detail: res.tier });
    }
    return { ...res, license: getLicenseSummary(res.valid ? String(key || '').trim() : config.licenseKey) };
  });

  // --- v6.0 Real Working Voice Pipeline (Gemini Audio + Free Windows System.Speech) ---
  ipcMain.handle('voice:transcribe', async (_e, { audioBase64, mimeType, langHint } = {}) => {
    const key = brain ? brain.getActiveApiKey() : config.apiKey;
    return transcribeWithGemini({
      audioBase64,
      mimeType,
      apiKey: key,
      model: normalizeModelId(config.workerModel, DEFAULT_WORKER_MODEL),
      langHint: langHint || config.sttLang || 'auto'
    });
  });

  ipcMain.handle('voice:listen-windows', async (_e, { timeoutSec } = {}) => {
    return listenWithWindowsSpeech({ timeoutSec: timeoutSec || 8 });
  });

  // --- v6.0 Guided API Connection + Smart Clipboard Auto-Connect ---
  ipcMain.handle('api:open-ai-studio', () => shell.openExternal('https://aistudio.google.com/apikey'));
  ipcMain.handle('api:check-clipboard-key', () => {
    const raw = String(clipboard.readText() || '').trim();
    const found = looksLikeGeminiApiKey(raw);
    return { found, preview: found ? maskApiKey(raw) : '', apiKey: found ? raw : '' };
  });
  ipcMain.handle('api:verify-and-save-key', async (_e, { apiKey } = {}) => {
    const clean = String(apiKey || '').trim();
    const check = await verifyGeminiKey({ apiKey: clean });
    if (!check.ok) return check;
    const saved = saveConfig({ apiKey: clean, setupGuideSeen: true });
    if (auditLog) auditLog.record({ actor: 'User', event: 'api_connected', detail: 'Gemini verified & encrypted' });
    return { ok: true, config: saved };
  });
  ipcMain.handle('ai:check-ollama', () => detectOllama());

  // --- v6.0 Physical Desktop Mischief Engine (Clock Bonk, App Escort, Edge Peek) ---
  let mischiefBusy = false;
  function animateWindowTo(target, steps = 18, stepMs = 16) {
    return new Promise((resolve) => {
      if (!mainWindow || mainWindow.isDestroyed()) return resolve();
      const [sx, sy] = mainWindow.getPosition();
      const points = interpolatePath({ x: sx, y: sy }, target, steps);
      let idx = 0;
      const timer = setInterval(() => {
        if (!mainWindow || mainWindow.isDestroyed() || idx >= points.length) {
          clearInterval(timer);
          return resolve();
        }
        const pt = points[idx++];
        mainWindow.setPosition(pt.x, pt.y);
        repositionAllHelpers();
      }, stepMs);
    });
  }

  ipcMain.handle('mischief:run', async (_e, { kind = 'clock_bonk', force = false } = {}) => {
    if (!mainWindow || mainWindow.isDestroyed() || mischiefBusy) return { ok: false, skipped: true };
    if (!force && !shouldRunMischief(config.mischiefLevel, kind)) return { ok: false, skipped: true };

    mischiefBusy = true;
    const [homeX, homeY] = mainWindow.getPosition();
    const area = screen.getDisplayNearestPoint({ x: homeX, y: homeY }).workArea;

    try {
      if (kind === 'clock_bonk') {
        const target = computeClockBonkTarget(area, OVERLAY_WIDTH, OVERLAY_HEIGHT);
        await animateWindowTo(target, 20, 15);
        // Playful double-bonk bounce beside the Windows taskbar clock!
        await animateWindowTo({ x: target.x + 6, y: target.y - 16 }, 5, 22);
        await animateWindowTo(target, 5, 22);
        await new Promise((r) => setTimeout(r, 2800));
        await animateWindowTo({ x: homeX, y: homeY }, 18, 16);
      } else if (kind === 'app_escort') {
        const target = computeAppEscortTarget(area, OVERLAY_WIDTH, OVERLAY_HEIGHT);
        await animateWindowTo(target, 16, 15);
        await new Promise((r) => setTimeout(r, 1100));
        await animateWindowTo({ x: homeX, y: homeY }, 16, 15);
      } else if (kind === 'edge_peek') {
        const target = computeEdgePeekTarget(area, OVERLAY_WIDTH, OVERLAY_HEIGHT, 'right', homeY);
        await animateWindowTo(target, 14, 16);
        await new Promise((r) => setTimeout(r, 2200));
        await animateWindowTo({ x: homeX, y: homeY }, 14, 16);
      }
      return { ok: true, kind };
    } finally {
      mischiefBusy = false;
    }
  });
  ipcMain.handle('memory:clear', () => { if (memory) memory.clear(); return getPublicConfig(); });
  ipcMain.handle('config:get', () => getPublicConfig());
  ipcMain.handle('config:save', (_e, partial) => saveConfig(partial || {}));

  ipcMain.on('window:set-ignore-mouse', (_e, ignore) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setIgnoreMouseEvents(config.clickThrough ? Boolean(ignore) : false, { forward: true });
  });

  let savePosTimer = null;
  ipcMain.on('window:move-by', (_e, { dx, dy }) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const [curX, curY] = mainWindow.getPosition();
    const nextX = Math.round(curX + (Number(dx) || 0));
    const nextY = Math.round(curY + (Number(dy) || 0));
    mainWindow.setPosition(nextX, nextY);
    repositionAllHelpers();
    clearTimeout(savePosTimer);
    savePosTimer = setTimeout(() => { config.windowX = nextX; config.windowY = nextY; persistConfigToDisk(); }, 300);
  });

  ipcMain.on('window:hide', () => { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.hide(); updateTrayMenu(); } });
  ipcMain.on('app:quit', () => { isQuitting = true; app.quit(); });

  ipcMain.on('helper:set-ignore-mouse', (event, ignore) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(config.clickThrough ? Boolean(ignore) : false, { forward: true });
  });
  ipcMain.on('helper:pin', (_e, { workerId, pinned }) => { if (teamManager) teamManager.pinWorker(workerId, pinned); });
  ipcMain.on('helper:dismiss', (_e, workerId) => { if (teamManager) teamManager.dismissWorker(workerId); });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showAndWake(true));
  app.whenReady().then(() => {
    if (process.platform === 'linux') app.commandLine.appendSwitch('enable-transparent-visuals');
    loadConfig();
    initAgentServices();
    setupPermissions();
    setupIpc();
    createOverlayWindow();
    createTray();
    globalShortcut.register(DEFAULT_HOTKEY, () => showAndWake(true));
    globalShortcut.register(CLICK_THROUGH_HOTKEY, () => {
      const now = Date.now();
      if (now - lastToggleAt < 300) return; // debounce rapid presses
      lastToggleAt = now;
      const saved = saveConfig({ clickThrough: !config.clickThrough });
      sendCommand('config-updated', { config: saved });
    });

    setTimeout(async () => {
      if (config.autoCheckUpdates === false) return;
      const status = await checkForUpdates({ currentVersion: pkg.version });
      if (status && status.updateAvailable) sendToRenderer('aura:update-status', status);
    }, 6000);

    app.on('activate', () => { if (!mainWindow) createOverlayWindow(); else showAndWake(false); });
  });
}

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('before-quit', () => {
  isQuitting = true;
  clearInterval(webLearnTimer);
  clearInterval(alarmTimer);
  for (const win of helperWindows.values()) { if (win && !win.isDestroyed()) win.close(); }
  helperWindows.clear();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin' && isQuitting) app.quit(); });
