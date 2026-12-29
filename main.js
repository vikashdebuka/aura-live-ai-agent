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
  screen,
  session,
  shell
} = require('electron');

const pkg = require('./package.json');
const { AgentBrain, DEFAULT_MODEL } = require('./src/agent-brain');
const { CharacterRefsStore } = require('./src/character-refs');
const { CheckpointStore } = require('./src/checkpoints');
const { evaluateCommand } = require('./src/ethics-guard');
const { LivingBrain } = require('./src/living-brain');
const { MemoryStore } = require('./src/memory-store');
const { createSkillExecutor } = require('./src/skills');
const { TeamManager } = require('./src/team-manager');
const { createTrayIconBuffer } = require('./src/tray-icon');
const { checkForUpdates } = require('./src/updater');

const OVERLAY_WIDTH = 415;
const OVERLAY_HEIGHT = 575;
const HELPER_WIDTH = 212;
const HELPER_HEIGHT = 232;
const DEFAULT_HOTKEY = 'CommandOrControl+Shift+A';
const WEB_LEARN_INTERVAL_MS = 6 * 60 * 60 * 1000;

const DEFAULT_CONFIG = {
  apiKey: '',
  model: DEFAULT_MODEL,
  workerModel: 'gemini-2.0-flash',
  personality: 'buddy',
  workspaceDir: '',
  autoEditWorkspace: false,
  wakeWordEnabled: false,
  autoLearnWeb: true,
  autoCheckUpdates: true,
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
let isQuitting = false;
let memory = null;
let livingBrain = null;
let characterRefs = null;
let checkpoints = null;
let teamManager = null;
let skills = null;
let brain = null;
let webLearnTimer = null;
const helperWindows = new Map();

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function getMemoryPath() {
  return path.join(app.getPath('userData'), 'memory.json');
}

function sendToRenderer(channel, payload = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function sendCommand(type, payload = {}) {
  sendToRenderer('aura:command', { type, ...payload });
}

function getHelperSlotPosition(index) {
  const [bossX, bossY] = mainWindow && !mainWindow.isDestroyed()
    ? mainWindow.getPosition()
    : [getDefaultPosition().x, getDefaultPosition().y];

  // Fan helpers neatly to the left & slightly above Aura so they never block each other.
  const offsets = [
    [-216, 210],
    [-216, -24],
    [-432, 210],
    [-432, -24],
    [12, -236]
  ];
  const [ox, oy] = offsets[index % offsets.length];
  const targetX = Math.round(bossX + ox);
  const targetY = Math.round(bossY + oy);
  const display = screen.getDisplayNearestPoint({ x: bossX, y: bossY });
  const area = display.workArea;
  return {
    x: Math.max(area.x, Math.min(targetX, area.x + area.width - HELPER_WIDTH)),
    y: Math.max(area.y, Math.min(targetY, area.y + area.height - HELPER_HEIGHT))
  };
}

function repositionAllHelpers() {
  const ids = Array.from(helperWindows.keys());
  ids.forEach((id, idx) => {
    const win = helperWindows.get(id);
    if (win && !win.isDestroyed()) {
      const pos = getHelperSlotPosition(idx);
      win.setPosition(pos.x, pos.y);
    }
  });
}

function spawnHelperWindow(worker) {
  if (helperWindows.has(worker.id)) return;
  const slotIndex = helperWindows.size;
  const pos = getHelperSlotPosition(slotIndex);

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
  if (config.clickThrough) {
    win.setIgnoreMouseEvents(true, { forward: true });
  }

  const query = {
    id: worker.id,
    role: worker.role,
    name: worker.name,
    label: worker.roleLabel,
    accent: worker.accent
  };
  win.loadFile(path.join(__dirname, 'renderer', 'helper.html'), { query });
  win.auraRole = worker.role;
  win.webContents.once('did-finish-load', () => {
    if (characterRefs) {
      const appData = characterRefs.getPublicForRole(worker.role);
      if (appData && !win.isDestroyed()) {
        win.webContents.send('helper:appearance', appData);
      }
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
      return {
        dataBase64: primary.thumbnail.toPNG().toString('base64'),
        mimeType: 'image/png',
        width: size.width,
        height: size.height
      };
    });
}

function getBrainPath() {
  return path.join(app.getPath('userData'), 'brain.json');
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

function createScopedSkills({ ownerId, ownerName, allowedTools }) {
  return createSkillExecutor({
    memory,
    livingBrain,
    checkpoints,
    teamManager,
    ownerId,
    ownerName,
    allowedTools,
    openExternal: (url) => shell.openExternal(url),
    readClipboard: () => clipboard.readText(),
    writeClipboard: (text) => clipboard.writeText(String(text || '')),
    getWorkspaceDir: () => config.workspaceDir || '',
    getAutoEdit: () => Boolean(config.autoEditWorkspace),
    isDemoMode: () => !brain || !brain.getActiveApiKey(),
    captureScreen: capturePrimaryDisplay,
    onPersonalityChange: (mode) => {
      saveConfig({ personality: mode });
      sendCommand('config-updated', { config: getPublicConfig() });
    }
  });
}

function getCharacterRefsDir() {
  return path.join(app.getPath('userData'), 'character-refs');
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

function initAgentServices() {
  memory = new MemoryStore(getMemoryPath());
  livingBrain = new LivingBrain(getBrainPath());
  characterRefs = new CharacterRefsStore(getCharacterRefsDir());
  checkpoints = new CheckpointStore();
  teamManager = new TeamManager({
    getWorkerModel: () => config.workerModel || 'gemini-2.0-flash',
    createWorkerBrain: ({ worker, roleDef, onStep }) => {
      const workerSkills = createScopedSkills({
        ownerId: worker.id,
        ownerName: worker.name,
        allowedTools: roleDef.allowedTools
      });
      return new AgentBrain({
        apiKey: config.apiKey,
        model: config.workerModel || 'gemini-2.0-flash',
        skills: workerSkills,
        memory,
        livingBrain,
        agentName: worker.name,
        isWorker: true,
        getWorkspaceDir: () => config.workspaceDir || '',
        onStep,
        onUsage: (u, author) => teamManager.recordUsage(u, author)
      });
    }
  });

  teamManager.on('worker-spawned', (w) => {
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
  teamManager.on('worker-dismissed', ({ id }) => {
    closeHelperWindow(id);
    sendToRenderer('aura:team-updated', getTeamSnapshot());
  });
  teamManager.on('approval-queued', (item) => {
    sendToRenderer('aura:approval-queued', item);
  });
  teamManager.on('usage-updated', (usage) => {
    sendToRenderer('aura:usage-updated', usage);
  });

  skills = createScopedSkills({ ownerId: 'boss', ownerName: 'Aura', allowedTools: null });
  brain = new AgentBrain({
    apiKey: config.apiKey,
    model: config.model,
    personality: config.personality,
    skills,
    memory,
    livingBrain,
    agentName: 'Aura',
    isWorker: false,
    getWorkspaceDir: () => config.workspaceDir || '',
    onStep: (step) => sendToRenderer('aura:step', { step }),
    onUsage: (u, author) => teamManager.recordUsage(u, author)
  });
  scheduleWebLearning();
}

function getTeamSnapshot() {
  return {
    workers: teamManager ? teamManager.listWorkers() : [],
    board: teamManager ? teamManager.board.slice(-12) : [],
    usage: teamManager ? { ...teamManager.usage } : { promptTokens: 0, outputTokens: 0, totalTokens: 0, calls: 0 },
    checkpointsCount: checkpoints ? checkpoints.count : 0
  };
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    config = { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
  if (brain) {
    brain.configure({ apiKey: config.apiKey, model: config.model, personality: config.personality });
  }
}

function saveConfig(partial = {}) {
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    if (Object.prototype.hasOwnProperty.call(partial, key)) config[key] = partial[key];
  }
  if (brain) {
    brain.configure({ apiKey: config.apiKey, model: config.model, personality: config.personality });
  }
  try {
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist config:', err);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(Boolean(config.alwaysOnTop), 'screen-saver');
    if (!config.clickThrough) mainWindow.setIgnoreMouseEvents(false);
  }
  scheduleWebLearning();
  updateTrayMenu();
  return getPublicConfig();
}

function getPublicConfig() {
  const hasEnvKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  return {
    version: pkg.version,
    apiKey: config.apiKey,
    hasApiKey: Boolean((config.apiKey && config.apiKey.trim()) || hasEnvKey),
    usingEnvKey: !config.apiKey && hasEnvKey,
    model: config.model,
    workerModel: config.workerModel || 'gemini-2.0-flash',
    personality: config.personality || 'buddy',
    workspaceDir: config.workspaceDir || '',
    autoEditWorkspace: Boolean(config.autoEditWorkspace),
    wakeWordEnabled: Boolean(config.wakeWordEnabled),
    autoLearnWeb: config.autoLearnWeb !== false,
    autoCheckUpdates: config.autoCheckUpdates !== false,
    autoGreet: config.autoGreet,
    voiceMuted: config.voiceMuted,
    voiceRate: config.voiceRate,
    voiceName: config.voiceName,
    alwaysOnTop: config.alwaysOnTop,
    clickThrough: config.clickThrough,
    pomodoroCount: memory ? memory.data.pomodoroCount : 0,
    memoryCount: memory ? memory.data.notes.length : 0,
    checkpointsCount: checkpoints ? checkpoints.count : 0,
    brainStats: livingBrain ? livingBrain.getStats() : null,
    usage: teamManager ? { ...teamManager.usage } : { promptTokens: 0, outputTokens: 0, totalTokens: 0, calls: 0 }
  };
}

function getDefaultPosition() {
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;
  return {
    x: Math.round(x + width - OVERLAY_WIDTH - 24),
    y: Math.round(y + height - OVERLAY_HEIGHT - 16)
  };
}

function clampToWorkArea(x, y) {
  const display = screen.getDisplayNearestPoint({ x, y });
  const area = display.workArea;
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

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (process.argv.includes('--dev')) mainWindow.webContents.openDevTools({ mode: 'detach' });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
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
  const contextMenu = Menu.buildFromTemplate([
    { label: isVisible ? 'Wake & Listen' : 'Show Aura', accelerator: DEFAULT_HOTKEY, click: () => showAndWake(true) },
    { label: wsLabel, click: () => pickWorkspaceFolder() },
    { label: 'Hire Coder Helper', click: () => { if (teamManager) teamManager.hireAgent({ role: 'coder', task: 'Assist Aura in the workspace', isDemo: !brain.getActiveApiKey() }); } },
    { label: 'Dismiss All Helpers', click: () => { if (teamManager) teamManager.dismissAll(false); } },
    {
      label: 'Personality',
      submenu: ['buddy', 'jarvis', 'coach'].map((mode) => ({
        label: mode === 'buddy' ? 'Playful Buddy' : mode === 'jarvis' ? 'Calm Jarvis' : 'Focus Coach',
        type: 'radio',
        checked: config.personality === mode,
        click: () => {
          saveConfig({ personality: mode });
          sendCommand('config-updated', { config: getPublicConfig() });
        }
      }))
    },
    { type: 'separator' },
    { label: 'Mute Voice Output', type: 'checkbox', checked: Boolean(config.voiceMuted), click: (i) => { saveConfig({ voiceMuted: i.checked }); sendCommand('config-updated', { config: getPublicConfig() }); } },
    { label: 'Smart Click-Through', type: 'checkbox', checked: Boolean(config.clickThrough), click: (i) => { saveConfig({ clickThrough: i.checked }); sendCommand('config-updated', { config: getPublicConfig() }); } },
    { label: 'Check for Updates…', click: async () => { const u = await checkForUpdates({ currentVersion: pkg.version }); showAndWake(false); sendToRenderer('aura:update-status', u); } },
    { type: 'separator' },
    { label: 'Settings…', click: () => { showAndWake(false); sendCommand('open-settings'); } },
    { label: 'Reset Position', click: () => resetOverlayPosition() },
    { label: isVisible ? 'Hide Aura' : 'Show Overlay', click: () => { if (!mainWindow) createOverlayWindow(); else if (mainWindow.isVisible()) mainWindow.hide(); else showAndWake(false); updateTrayMenu(); } },
    { type: 'separator' },
    { label: 'Quit Aura', click: () => { isQuitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(contextMenu);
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
      return resolve({ ok: false, output: ethics.reason });
    }
    const workDir = cwd && fs.existsSync(cwd) ? cwd : (config.workspaceDir && fs.existsSync(config.workspaceDir) ? config.workspaceDir : process.cwd());
    exec(cmd, { cwd: workDir, timeout: 25000, maxBuffer: 256 * 1024 }, (err, stdout, stderr) => {
      const output = (stdout || stderr || (err ? err.message : 'Done.')).trim().slice(0, 1200);
      resolve({ ok: !err, output: output || 'Command finished with no output.' });
    });
  });
}

function setupIpc() {
  ipcMain.handle('agent:ask', async (_e, text) => brain.respond(text));
  ipcMain.handle('agent:reset', () => { brain.reset(); return { ok: true }; });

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
    if (res.canceled || !res.filePaths || !res.filePaths[0]) {
      return { ok: false, canceled: true };
    }
    const saved = characterRefs.setImageFromPath(role, res.filePaths[0], mode);
    if (saved.ok) broadcastAppearance(role);
    return saved;
  });
  ipcMain.handle('appearance:set-mode', (_e, { role, mode }) => {
    const saved = characterRefs.setMode(role, mode);
    if (saved.ok) broadcastAppearance(role);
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
    sendToRenderer('aura:team-updated', getTeamSnapshot());
    return res;
  });

  ipcMain.handle('team:get', () => getTeamSnapshot());
  ipcMain.handle('team:hire', (_e, { role, task, name, pin }) => teamManager.hireAgent({
    role: role || 'coder',
    task: task || 'Help Aura with the current task',
    name,
    pin: Boolean(pin),
    isDemo: !brain.getActiveApiKey()
  }));
  ipcMain.handle('team:dismiss', (_e, workerId) => {
    if (workerId === 'all') return { ok: true, dismissed: teamManager.dismissAll(false) };
    return teamManager.dismissWorker(workerId);
  });

  ipcMain.handle('updater:check', () => checkForUpdates({ currentVersion: pkg.version }));
  ipcMain.handle('updater:open', (_e, url) => shell.openExternal(url));

  ipcMain.handle('workspace:pick', () => pickWorkspaceFolder());
  ipcMain.handle('agent:complete-pomodoro', () => ({ ok: true, pomodoroCount: memory ? memory.incrementPomodoro() : 0 }));
  ipcMain.handle('memory:get', () => memory ? memory.recall('') : { userName: '', notes: [], pomodoroCount: 0, totalNotes: 0 });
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
    repositionAllHelpers(); // Follow-the-leader duckling movement!

    clearTimeout(savePosTimer);
    savePosTimer = setTimeout(() => {
      config.windowX = nextX;
      config.windowY = nextY;
      saveConfig({});
    }, 300);
  });

  ipcMain.on('window:hide', () => { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.hide(); updateTrayMenu(); } });
  ipcMain.on('app:quit', () => { isQuitting = true; app.quit(); });

  // Helper mini-window IPC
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

    // Gentle non-blocking update check shortly after launch
    setTimeout(async () => {
      if (config.autoCheckUpdates === false) return;
      const status = await checkForUpdates({ currentVersion: pkg.version });
      if (status && status.updateAvailable) sendToRenderer('aura:update-status', status);
    }, 6000);

    app.on('activate', () => {
      if (!mainWindow) createOverlayWindow();
      else showAndWake(false);
    });
  });
}

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('before-quit', () => {
  isQuitting = true;
  for (const win of helperWindows.values()) {
    if (win && !win.isDestroyed()) win.close();
  }
  helperWindows.clear();
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) app.quit();
});
