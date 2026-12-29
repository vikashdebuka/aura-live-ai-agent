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

const { AgentBrain, DEFAULT_MODEL } = require('./src/agent-brain');
const { MemoryStore } = require('./src/memory-store');
const { createSkillExecutor } = require('./src/skills');
const { createTrayIconBuffer } = require('./src/tray-icon');

const OVERLAY_WIDTH = 410;
const OVERLAY_HEIGHT = 560;
const DEFAULT_HOTKEY = 'CommandOrControl+Shift+A';

const DEFAULT_CONFIG = {
  apiKey: '',
  model: DEFAULT_MODEL,
  personality: 'buddy',
  workspaceDir: '',
  autoEditWorkspace: false,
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
let skills = null;
let brain = null;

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

function initAgentServices() {
  memory = new MemoryStore(getMemoryPath());
  skills = createSkillExecutor({
    memory,
    openExternal: (url) => shell.openExternal(url),
    readClipboard: () => clipboard.readText(),
    writeClipboard: (text) => clipboard.writeText(String(text || '')),
    getWorkspaceDir: () => config.workspaceDir || '',
    getAutoEdit: () => Boolean(config.autoEditWorkspace),
    captureScreen: async () => {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1280, height: 720 }
      });
      const primary = sources && sources[0];
      if (!primary) return null;
      const size = primary.thumbnail.getSize();
      const png = primary.thumbnail.toPNG();
      return {
        dataBase64: png.toString('base64'),
        mimeType: 'image/png',
        width: size.width,
        height: size.height
      };
    },
    onPersonalityChange: (mode) => {
      saveConfig({ personality: mode });
      sendCommand('config-updated', { config: getPublicConfig() });
    }
  });
  brain = new AgentBrain({
    apiKey: config.apiKey,
    model: config.model,
    personality: config.personality,
    skills,
    memory,
    getWorkspaceDir: () => config.workspaceDir || '',
    onStep: (step) => sendToRenderer('aura:step', { step })
  });
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    config = { ...DEFAULT_CONFIG, ...parsed };
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
  if (brain) {
    brain.configure({
      apiKey: config.apiKey,
      model: config.model,
      personality: config.personality
    });
  }
}

function saveConfig(partial = {}) {
  const allowedKeys = Object.keys(DEFAULT_CONFIG);
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(partial, key)) {
      config[key] = partial[key];
    }
  }
  if (brain) {
    brain.configure({
      apiKey: config.apiKey,
      model: config.model,
      personality: config.personality
    });
  }

  try {
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist config:', err);
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(Boolean(config.alwaysOnTop), 'screen-saver');
    if (!config.clickThrough) {
      mainWindow.setIgnoreMouseEvents(false);
    }
  }
  updateTrayMenu();
  return getPublicConfig();
}

function getPublicConfig() {
  const hasEnvKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  return {
    apiKey: config.apiKey,
    hasApiKey: Boolean((config.apiKey && config.apiKey.trim()) || hasEnvKey),
    usingEnvKey: !config.apiKey && hasEnvKey,
    model: config.model,
    personality: config.personality || 'buddy',
    workspaceDir: config.workspaceDir || '',
    autoEditWorkspace: Boolean(config.autoEditWorkspace),
    autoGreet: config.autoGreet,
    voiceMuted: config.voiceMuted,
    voiceRate: config.voiceRate,
    voiceName: config.voiceName,
    alwaysOnTop: config.alwaysOnTop,
    clickThrough: config.clickThrough,
    pomodoroCount: memory ? memory.data.pomodoroCount : 0,
    memoryCount: memory ? memory.data.notes.length : 0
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
  const clampedX = Math.max(area.x - 100, Math.min(x, area.x + area.width - 100));
  const clampedY = Math.max(area.y - 60, Math.min(y, area.y + area.height - 100));
  return { x: Math.round(clampedX), y: Math.round(clampedY) };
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
    title: 'Aura AI Agent',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setAlwaysOnTop(Boolean(config.alwaysOnTop), 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  if (config.clickThrough) {
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function pickWorkspaceFolder() {
  const res = await dialog.showOpenDialog(mainWindow || undefined, {
    title: 'Choose Workspace Folder for Aura',
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths || !res.filePaths[0]) {
    return getPublicConfig();
  }
  const saved = saveConfig({ workspaceDir: res.filePaths[0] });
  sendCommand('config-updated', { config: saved });
  return saved;
}

function updateTrayMenu() {
  if (!tray) return;
  const isVisible = Boolean(mainWindow && mainWindow.isVisible());
  const wsLabel = config.workspaceDir ? `Workspace: ${path.basename(config.workspaceDir)}` : 'Choose Workspace Folder…';
  const contextMenu = Menu.buildFromTemplate([
    {
      label: isVisible ? 'Wake & Listen' : 'Show Aura',
      accelerator: DEFAULT_HOTKEY,
      click: () => showAndWake(true)
    },
    {
      label: wsLabel,
      click: () => pickWorkspaceFolder()
    },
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
    {
      label: isVisible ? 'Hide Aura' : 'Show Overlay',
      click: () => {
        if (!mainWindow) createOverlayWindow();
        else if (mainWindow.isVisible()) mainWindow.hide();
        else showAndWake(false);
        updateTrayMenu();
      }
    },
    { type: 'separator' },
    {
      label: 'Mute Voice Output',
      type: 'checkbox',
      checked: Boolean(config.voiceMuted),
      click: (item) => {
        saveConfig({ voiceMuted: item.checked });
        sendCommand('config-updated', { config: getPublicConfig() });
      }
    },
    {
      label: 'Smart Click-Through',
      type: 'checkbox',
      checked: Boolean(config.clickThrough),
      click: (item) => {
        saveConfig({ clickThrough: item.checked });
        sendCommand('config-updated', { config: getPublicConfig() });
      }
    },
    {
      label: 'Always on Top',
      type: 'checkbox',
      checked: Boolean(config.alwaysOnTop),
      click: (item) => saveConfig({ alwaysOnTop: item.checked })
    },
    { type: 'separator' },
    {
      label: 'Settings…',
      click: () => {
        showAndWake(false);
        sendCommand('open-settings');
      }
    },
    {
      label: 'Reset Position',
      click: () => resetOverlayPosition()
    },
    { type: 'separator' },
    {
      label: 'Quit Aura',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
}

function createTray() {
  const iconPng = getAppIconPath();
  const trayIcon = iconPng
    ? nativeImage.createFromPath(iconPng).resize({ width: 20, height: 20 })
    : nativeImage.createFromBuffer(createTrayIconBuffer(32)).resize({ width: 20, height: 20 });
  tray = new Tray(trayIcon);
  tray.setToolTip('Aura — Autonomous AI Desktop Creature');
  tray.on('click', () => {
    if (!mainWindow || !mainWindow.isVisible()) showAndWake(false);
    else sendCommand('toggle-listen');
  });
  updateTrayMenu();
}

function setupPermissions() {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'media' || permission === 'audioCapture');
  });
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'media' || permission === 'audioCapture';
  });
}

function runApprovedShellCommand(command, cwd) {
  return new Promise((resolve) => {
    const cmd = String(command || '').trim();
    if (!cmd) {
      resolve({ ok: false, output: 'No command provided.' });
      return;
    }
    const workDir = cwd && fs.existsSync(cwd) ? cwd : (config.workspaceDir && fs.existsSync(config.workspaceDir) ? config.workspaceDir : process.cwd());
    exec(cmd, { cwd: workDir, timeout: 25000, maxBuffer: 256 * 1024 }, (err, stdout, stderr) => {
      const output = (stdout || stderr || (err ? err.message : 'Done.')).trim().slice(0, 1200);
      resolve({ ok: !err, output: output || 'Command finished with no output.' });
    });
  });
}

function setupIpc() {
  ipcMain.handle('agent:ask', async (_event, text) => brain.respond(text));
  ipcMain.handle('agent:reset', () => { brain.reset(); return { ok: true }; });

  ipcMain.handle('agent:approve-action', async (_event, payload = {}) => {
    if (payload.kind === 'file_write') {
      const ws = config.workspaceDir || '';
      const resolved = skills && ws ? skills.resolveWorkspacePath(ws, payload.filePath) : null;
      if (!resolved) {
        return { ok: false, output: 'Refused: target file is outside the active workspace.' };
      }
      try {
        skills.applyFileWrite(resolved, String(payload.content ?? ''));
        return { ok: true, output: `Saved ${payload.displayPath || path.basename(resolved)}.` };
      } catch (err) {
        return { ok: false, output: err.message };
      }
    }
    return runApprovedShellCommand(payload.command, payload.cwd);
  });

  ipcMain.handle('agent:approve-command', async (_event, command) => runApprovedShellCommand(command));
  ipcMain.handle('workspace:pick', () => pickWorkspaceFolder());

  ipcMain.handle('agent:complete-pomodoro', () => {
    const count = memory ? memory.incrementPomodoro() : 0;
    return { ok: true, pomodoroCount: count };
  });

  ipcMain.handle('memory:get', () => {
    return memory ? memory.recall('') : { userName: '', notes: [], pomodoroCount: 0, totalNotes: 0 };
  });

  ipcMain.handle('memory:clear', () => {
    if (memory) memory.clear();
    return getPublicConfig();
  });

  ipcMain.handle('config:get', () => getPublicConfig());
  ipcMain.handle('config:save', (_event, partial) => saveConfig(partial || {}));

  ipcMain.on('window:set-ignore-mouse', (_event, ignore) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!config.clickThrough) {
      mainWindow.setIgnoreMouseEvents(false);
      return;
    }
    mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  let savePosTimer = null;
  ipcMain.on('window:move-by', (_event, { dx, dy }) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const [curX, curY] = mainWindow.getPosition();
    const nextX = Math.round(curX + (Number(dx) || 0));
    const nextY = Math.round(curY + (Number(dy) || 0));
    mainWindow.setPosition(nextX, nextY);

    clearTimeout(savePosTimer);
    savePosTimer = setTimeout(() => {
      config.windowX = nextX;
      config.windowY = nextY;
      saveConfig({});
    }, 300);
  });

  ipcMain.on('window:hide', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
      updateTrayMenu();
    }
  });

  ipcMain.on('app:quit', () => {
    isQuitting = true;
    app.quit();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showAndWake(true));
  app.whenReady().then(() => {
    if (process.platform === 'linux') {
      app.commandLine.appendSwitch('enable-transparent-visuals');
    }
    loadConfig();
    initAgentServices();
    setupPermissions();
    setupIpc();
    createOverlayWindow();
    createTray();
    globalShortcut.register(DEFAULT_HOTKEY, () => showAndWake(true));
    app.on('activate', () => {
      if (!mainWindow) createOverlayWindow();
      else showAndWake(false);
    });
  });
}

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('before-quit', () => { isQuitting = true; });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) app.quit();
});
