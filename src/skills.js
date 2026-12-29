'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const MAX_READ_BYTES = 128 * 1024;
const MAX_SEARCH_RESULTS = 25;
const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', 'Library', 'AppData', 'dist', 'build', '.venv', 'venv', 'out', 'target']);

const APP_TARGETS = {
  calculator: {
    win32: { cmd: 'calc.exe', args: [] },
    darwin: { cmd: 'open', args: ['-a', 'Calculator'] },
    linux: { cmd: 'gnome-calculator', args: [] }
  },
  notepad: {
    win32: { cmd: 'notepad.exe', args: [] },
    darwin: { cmd: 'open', args: ['-a', 'TextEdit'] },
    linux: { cmd: 'gedit', args: [] }
  },
  editor: {
    win32: { cmd: 'code', args: [] },
    darwin: { cmd: 'open', args: ['-a', 'Visual Studio Code'] },
    linux: { cmd: 'code', args: [] }
  },
  vscode: {
    win32: { cmd: 'code', args: [] },
    darwin: { cmd: 'open', args: ['-a', 'Visual Studio Code'] },
    linux: { cmd: 'code', args: [] }
  },
  terminal: {
    win32: { cmd: 'wt.exe', args: [] },
    darwin: { cmd: 'open', args: ['-a', 'Terminal'] },
    linux: { cmd: 'x-terminal-emulator', args: [] }
  },
  files: {
    win32: { cmd: 'explorer.exe', args: [] },
    darwin: { cmd: 'open', args: [os.homedir()] },
    linux: { cmd: 'xdg-open', args: [os.homedir()] }
  },
  browser: { url: 'https://www.google.com' },
  youtube: { url: 'https://www.youtube.com' },
  google: { url: 'https://www.google.com' },
  github: { url: 'https://github.com' },
  gmail: { url: 'https://mail.google.com' },
  spotify: { url: 'https://open.spotify.com' }
};

const SKILL_DECLARATIONS = [
  // --- Boss Creature Team Orchestration ---
  {
    name: 'hire_agent',
    description: 'Hire a specialized helper creature that spawns onto the user\'s desktop beside Aura and works in parallel on a subtask. Roles: coder, researcher, tester, vision, scribe.',
    parameters: {
      type: 'OBJECT',
      properties: {
        role: { type: 'STRING', description: 'One of: coder, researcher, tester, vision, scribe' },
        task: { type: 'STRING', description: 'Clear subtask assignment for the hired creature.' },
        name: { type: 'STRING', description: 'Optional cute custom name for this helper creature.' },
        pin: { type: 'BOOLEAN', description: 'Keep the helper creature on screen after finishing.' }
      },
      required: ['role', 'task']
    }
  },
  {
    name: 'collect_team_results',
    description: 'Wait for currently working helper creatures to finish and collect their reports and shared team board messages.',
    parameters: {
      type: 'OBJECT',
      properties: {
        wait: { type: 'BOOLEAN', description: 'Wait for active workers to finish (default true).' }
      }
    }
  },
  {
    name: 'list_team',
    description: 'List all active or pinned helper creatures currently on the desktop and their status.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'dismiss_agent',
    description: 'Dismiss a helper creature back into Aura once its work is finished.',
    parameters: {
      type: 'OBJECT',
      properties: {
        agentId: { type: 'STRING', description: 'ID of the worker to dismiss, or "all" to dismiss all unpinned helpers.' }
      },
      required: ['agentId']
    }
  },
  {
    name: 'undo_last_edit',
    description: 'Restore the last file edited or created by Aura or a helper creature from its automatic checkpoint.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  // --- Autonomous Coding & Workspace Agent Tools ---
  {
    name: 'list_directory',
    description: 'List files and folders inside the active workspace directory (or a relative subfolder inside it) to inspect project structure.',
    parameters: {
      type: 'OBJECT',
      properties: {
        subPath: { type: 'STRING', description: 'Optional relative path inside the workspace. Omit for workspace root.' },
        maxDepth: { type: 'NUMBER', description: 'Maximum recursion depth (1 to 3).' }
      }
    }
  },
  {
    name: 'search_code',
    description: 'Search text or regex patterns across source files in the active workspace and return matching file paths, line numbers, and snippets.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Search text or regex pattern.' },
        isRegex: { type: 'BOOLEAN', description: 'Treat query as regular expression when true.' },
        fileExtension: { type: 'STRING', description: 'Optional extension filter like ".js" or ".py".' }
      },
      required: ['query']
    }
  },
  {
    name: 'read_file',
    description: 'Read a file with line numbers from the active workspace (or user home directory). Supports optional line ranges.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Relative path inside workspace, or absolute path inside home directory.' },
        startLine: { type: 'NUMBER', description: 'Optional 1-indexed start line.' },
        endLine: { type: 'NUMBER', description: 'Optional 1-indexed end line.' }
      },
      required: ['filePath']
    }
  },
  {
    name: 'write_file',
    description: 'Create a new file or overwrite an existing file inside the active workspace. Depending on user settings, may ask the user for approval first.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Relative path inside the active workspace.' },
        content: { type: 'STRING', description: 'Complete file content to write.' },
        reason: { type: 'STRING', description: 'Short explanation of why this file is being created or updated.' }
      },
      required: ['filePath', 'content']
    }
  },
  {
    name: 'edit_file',
    description: 'Make a targeted find-and-replace edit inside an existing workspace file.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Relative path inside the active workspace.' },
        targetContent: { type: 'STRING', description: 'Exact existing text to replace.' },
        replacementContent: { type: 'STRING', description: 'New replacement text.' },
        reason: { type: 'STRING', description: 'Short explanation of the edit.' }
      },
      required: ['filePath', 'targetContent', 'replacementContent']
    }
  },
  {
    name: 'run_terminal_command',
    description: 'Propose executing a terminal command inside the active workspace (tests, builds, git status, npm, python, etc.). Always requires explicit user approval.',
    parameters: {
      type: 'OBJECT',
      properties: {
        command: { type: 'STRING', description: 'Shell command to execute.' },
        reason: { type: 'STRING', description: 'Short explanation of what the command verifies or does.' }
      },
      required: ['command', 'reason']
    }
  },
  {
    name: 'web_fetch_url',
    description: 'Fetch a public http(s) webpage or documentation URL and extract clean readable text.',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: { type: 'STRING', description: 'Full URL starting with https:// or http://' }
      },
      required: ['url']
    }
  },
  // --- Desktop Creature Companion Skills ---
  {
    name: 'open_app_or_url',
    description: 'Open a safe website URL or launch a common desktop application (calculator, notepad, vscode, terminal, files, browser, youtube, google, github, gmail, spotify).',
    parameters: {
      type: 'OBJECT',
      properties: {
        target: { type: 'STRING', description: 'App alias or URL to open.' }
      },
      required: ['target']
    }
  },
  {
    name: 'control_media_volume',
    description: 'Adjust system speaker volume or toggle media playback.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'One of: volume_up, volume_down, mute, unmute, play_pause' }
      },
      required: ['action']
    }
  },
  {
    name: 'look_at_screen',
    description: 'Capture a screenshot of the user\'s primary display so you can see and explain what is currently on screen.',
    parameters: {
      type: 'OBJECT',
      properties: {
        question: { type: 'STRING', description: 'What to examine on the screen.' }
      }
    }
  },
  {
    name: 'search_local_files',
    description: 'Search Desktop, Documents, Downloads, or the active workspace for files by filename.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Filename substring to search for.' }
      },
      required: ['query']
    }
  },
  {
    name: 'web_search',
    description: 'Quick live web lookup for facts, definitions, and general knowledge.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Search query.' }
      },
      required: ['query']
    }
  },
  {
    name: 'set_timer_or_reminder',
    description: 'Start an on-screen countdown timer, reminder, or Pomodoro focus session.',
    parameters: {
      type: 'OBJECT',
      properties: {
        durationSeconds: { type: 'NUMBER', description: 'Countdown seconds (1 to 7200).' },
        label: { type: 'STRING', description: 'Short label for timer or reminder.' },
        kind: { type: 'STRING', description: 'One of: timer, reminder, pomodoro, break' }
      },
      required: ['durationSeconds', 'label']
    }
  },
  {
    name: 'read_clipboard',
    description: 'Read text currently copied to the user\'s clipboard.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'write_clipboard',
    description: 'Copy text to the user\'s clipboard.',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING', description: 'Text to place on clipboard.' }
      },
      required: ['text']
    }
  },
  {
    name: 'remember_fact',
    description: 'Save a user note, preference, name, or fact to long-term memory across restarts.',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING', description: 'Fact or note to save.' },
        category: { type: 'STRING', description: 'Optional category: name, preference, or note.' }
      },
      required: ['text']
    }
  },
  {
    name: 'recall_memory',
    description: 'Recall saved notes, user name, preferences, or Pomodoro streak.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Optional keyword.' }
      }
    }
  },
  {
    name: 'forget_fact',
    description: 'Remove saved memory notes matching a keyword.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Keyword to forget.' }
      },
      required: ['query']
    }
  },
  {
    name: 'switch_personality',
    description: 'Switch Aura personality between buddy (playful), jarvis (calm and sharp), and coach (focus coach).',
    parameters: {
      type: 'OBJECT',
      properties: {
        mode: { type: 'STRING', description: 'One of: buddy, jarvis, coach' }
      },
      required: ['mode']
    }
  }
];

function normalizeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const candidate = /^https?:\/\//i.test(s)
    ? s
    : (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s) ? `https://${s}` : null);
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

function isInsideDir(baseDir, targetPath) {
  const base = path.resolve(baseDir);
  const resolved = path.resolve(targetPath);
  return resolved === base || resolved.startsWith(base + path.sep);
}

function resolveWorkspacePath(workspaceDir, inputPath) {
  if (!workspaceDir) return null;
  const raw = String(inputPath || '').trim();
  if (!raw) return path.resolve(workspaceDir);
  const resolved = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(workspaceDir, raw);
  return isInsideDir(workspaceDir, resolved) ? resolved : null;
}

function stripHtmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/?(p|div|br|li|h[1-6]|tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function listDirectoryTree(rootDir, maxDepth = 2, maxEntries = 100) {
  const entries = [];
  function walk(dir, depth) {
    if (depth > maxDepth || entries.length >= maxEntries) return;
    let items;
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    items.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1));
    for (const item of items) {
      if (entries.length >= maxEntries) break;
      if (item.name.startsWith('.') && item.name !== '.env.example' && item.name !== '.github') continue;
      if (SKIP_DIRS.has(item.name)) continue;
      const full = path.join(dir, item.name);
      const rel = path.relative(rootDir, full);
      entries.push(item.isDirectory() ? `${rel}/` : rel);
      if (item.isDirectory()) walk(full, depth + 1);
    }
  }
  walk(rootDir, 1);
  return entries;
}

function searchCodeInWorkspace(rootDir, query, options = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  const isRegex = Boolean(options.isRegex);
  const extFilter = options.fileExtension ? String(options.fileExtension).toLowerCase() : '';
  const maxResults = options.maxResults || MAX_SEARCH_RESULTS;
  let matcher;
  try {
    matcher = isRegex ? new RegExp(q, 'i') : null;
  } catch {
    return { error: 'Invalid regular expression.' };
  }

  const hits = [];
  function walk(dir, depth) {
    if (depth > 5 || hits.length >= maxResults) return;
    let items;
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (hits.length >= maxResults) break;
      if (SKIP_DIRS.has(item.name) || item.name.startsWith('.')) continue;
      const full = path.join(dir, item.name);
      if (item.isDirectory()) {
        walk(full, depth + 1);
        continue;
      }
      if (extFilter && !item.name.toLowerCase().endsWith(extFilter)) continue;
      let stat;
      try {
        stat = fs.statSync(full);
      } catch {
        continue;
      }
      if (stat.size > 256 * 1024) continue;
      let content;
      try {
        content = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      const lines = content.split(/\r?\n/);
      const rel = path.relative(rootDir, full);
      const qLower = q.toLowerCase();
      for (let i = 0; i < lines.length; i++) {
        if (hits.length >= maxResults) break;
        const line = lines[i];
        const matched = matcher ? matcher.test(line) : line.toLowerCase().includes(qLower);
        if (matched) {
          hits.push({ file: rel, line: i + 1, snippet: line.trim().slice(0, 140) });
        }
      }
    }
  }
  walk(rootDir, 0);
  return hits;
}

function searchFilesSync(roots, query, maxResults = 12, maxDepth = 3) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const results = [];
  function walk(dir, depth) {
    if (depth > maxDepth || results.length >= maxResults) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= maxResults) break;
      if (entry.name.startsWith('.') && entry.name.toLowerCase() !== q) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.name.toLowerCase().includes(q)) {
        results.push({ name: entry.name, path: fullPath, isDirectory: entry.isDirectory() });
      }
      if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) {
        walk(fullPath, depth + 1);
      }
    }
  }
  for (const root of roots) {
    if (results.length >= maxResults) break;
    if (root && fs.existsSync(root)) walk(root, 0);
  }
  return results;
}

function runProcessDetached(cmd, args = []) {
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
      child.on('error', (err) => resolve({ ok: false, error: err.message }));
      child.unref();
      setTimeout(() => resolve({ ok: true }), 120);
    } catch (err) {
      resolve({ ok: false, error: err.message });
    }
  });
}

function runProcessCapture(cmd, args = [], timeoutMs = 8000) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let child;
    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      if (child) {
        try { child.kill(); } catch { /* ignore */ }
      }
      done({ ok: false, stdout, stderr: 'Command timed out.' });
    }, timeoutMs);
    try {
      child = spawn(cmd, args, { shell: false });
      child.stdout.on('data', (c) => { if (stdout.length < 4000) stdout += c.toString(); });
      child.stderr.on('data', (c) => { if (stderr.length < 2000) stderr += c.toString(); });
      child.on('error', (err) => done({ ok: false, stdout, stderr: err.message }));
      child.on('close', (code) => done({ ok: code === 0, code, stdout: stdout.trim(), stderr: stderr.trim() }));
    } catch (err) {
      done({ ok: false, stdout: '', stderr: err.message });
    }
  });
}

function createSkillExecutor(adapters = {}) {
  const memory = adapters.memory;
  const checkpoints = adapters.checkpoints || null;
  const teamManager = adapters.teamManager || null;
  const ownerId = adapters.ownerId || 'boss';
  const ownerName = adapters.ownerName || 'Aura';
  const allowedTools = Array.isArray(adapters.allowedTools) ? new Set(adapters.allowedTools) : null;
  const openExternal = adapters.openExternal || (async () => false);
  const readClipboard = adapters.readClipboard || (() => '');
  const writeClipboard = adapters.writeClipboard || (() => {});
  const captureScreen = adapters.captureScreen || (async () => null);
  const fetchImpl = adapters.fetchImpl || globalThis.fetch;
  const getWorkspaceDir = adapters.getWorkspaceDir || (() => process.cwd());
  const getAutoEdit = adapters.getAutoEdit || (() => false);
  const searchRoots = adapters.searchRoots || [
    path.join(os.homedir(), 'Desktop'),
    path.join(os.homedir(), 'Documents'),
    path.join(os.homedir(), 'Downloads')
  ];
  const onPersonalityChange = adapters.onPersonalityChange || (() => {});

  const scopedDeclarations = allowedTools
    ? SKILL_DECLARATIONS.filter((d) => allowedTools.has(d.name))
    : SKILL_DECLARATIONS;

  function applyFileWrite(resolvedPath, content, author = ownerName, reason = '') {
    if (checkpoints) {
      checkpoints.recordBeforeWrite(resolvedPath, author, reason);
    }
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    fs.writeFileSync(resolvedPath, content, 'utf8');
    return { ok: true, bytes: Buffer.byteLength(content, 'utf8') };
  }

  async function execute(name, args = {}) {
    if (allowedTools && !allowedTools.has(name)) {
      return {
        result: { ok: false, error: `${ownerName} does not have permission to use "${name}".` },
        skill: 'Permissions',
        action: null
      };
    }

    const workspaceDir = getWorkspaceDir();

    switch (name) {
      case 'hire_agent': {
        if (!teamManager) {
          return { result: { ok: false, error: 'Team manager unavailable.' }, skill: 'Team', action: null };
        }
        const hired = teamManager.hireAgent({
          role: args.role || 'coder',
          task: args.task || 'Help Aura with the current task',
          name: args.name,
          pin: Boolean(args.pin),
          isDemo: Boolean(adapters.isDemoMode && adapters.isDemoMode())
        });
        if (!hired.ok) return { result: hired, skill: 'Team', action: null };
        return {
          result: { ok: true, worker: hired.worker },
          skill: 'Team',
          step: `Hired ${hired.worker.name} (${hired.worker.roleLabel})`,
          action: { type: 'worker_spawned', worker: hired.worker }
        };
      }

      case 'collect_team_results': {
        if (!teamManager) {
          return { result: { ok: false, error: 'Team manager unavailable.' }, skill: 'Team', action: null };
        }
        const collected = await teamManager.collectResults({ wait: args.wait !== false });
        return {
          result: { ok: true, ...collected },
          skill: 'Team',
          step: `Collected reports from ${collected.workers.length} helper(s)`,
          action: null
        };
      }

      case 'list_team': {
        if (!teamManager) return { result: { ok: true, workers: [] }, skill: 'Team', action: null };
        const workers = teamManager.listWorkers();
        return { result: { ok: true, count: workers.length, workers }, skill: 'Team', step: `Checked team (${workers.length} active)`, action: null };
      }

      case 'dismiss_agent': {
        if (!teamManager) return { result: { ok: false, error: 'Team manager unavailable.' }, skill: 'Team', action: null };
        if (String(args.agentId || '').toLowerCase() === 'all') {
          const removed = teamManager.dismissAll(true);
          return { result: { ok: true, dismissed: removed }, skill: 'Team', step: `Dismissed ${removed.length} helper(s)`, action: null };
        }
        const res = teamManager.dismissWorker(args.agentId);
        return { result: res, skill: 'Team', step: res.ok ? `Dismissed ${res.name}` : 'Agent not found', action: null };
      }

      case 'undo_last_edit': {
        if (!checkpoints) return { result: { ok: false, error: 'Undo checkpoints unavailable.' }, skill: 'Undo', action: null };
        const undone = checkpoints.undoLast();
        return {
          result: undone,
          skill: 'Undo',
          step: undone.ok ? `Undid ${undone.restored}` : undone.error,
          action: undone.ok ? { type: 'undone', fileName: undone.restored } : null
        };
      }
      case 'list_directory': {
        if (!workspaceDir) {
          return { result: { ok: false, error: 'No workspace folder selected yet. Pick one in Settings.' }, skill: 'Workspace', action: null };
        }
        const resolved = resolveWorkspacePath(workspaceDir, args.subPath || '');
        if (!resolved || !fs.existsSync(resolved)) {
          return { result: { ok: false, error: 'Directory is invalid or outside the active workspace.' }, skill: 'Workspace', action: null };
        }
        const depth = Math.max(1, Math.min(3, Number(args.maxDepth) || 2));
        const entries = listDirectoryTree(resolved, depth);
        return {
          result: { ok: true, root: workspaceDir, count: entries.length, entries },
          skill: 'Workspace',
          step: `Listed ${entries.length} items in ${path.basename(resolved)}`,
          action: null
        };
      }

      case 'search_code': {
        if (!workspaceDir) {
          return { result: { ok: false, error: 'No workspace folder selected yet.' }, skill: 'Code Search', action: null };
        }
        const hits = searchCodeInWorkspace(workspaceDir, args.query, {
          isRegex: args.isRegex,
          fileExtension: args.fileExtension
        });
        if (hits && hits.error) {
          return { result: { ok: false, error: hits.error }, skill: 'Code Search', action: null };
        }
        return {
          result: { ok: true, count: hits.length, matches: hits },
          skill: 'Code Search',
          step: `Searched code for "${args.query}" (${hits.length} matches)`,
          action: null
        };
      }

      case 'read_file': {
        const rawPath = String(args.filePath || '').trim();
        let resolved = workspaceDir ? resolveWorkspacePath(workspaceDir, rawPath) : null;
        if (!resolved && path.isAbsolute(rawPath) && isInsideDir(os.homedir(), rawPath)) {
          resolved = path.resolve(rawPath);
        }
        if (!resolved) {
          return { result: { ok: false, error: 'For safety, Aura can only read files inside the workspace or your home folder.' }, skill: 'Read File', action: null };
        }
        try {
          const stat = fs.statSync(resolved);
          if (!stat.isFile()) return { result: { ok: false, error: 'Path is not a file.' }, skill: 'Read File', action: null };
          const fd = fs.openSync(resolved, 'r');
          const buf = Buffer.alloc(Math.min(stat.size, MAX_READ_BYTES));
          const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
          fs.closeSync(fd);
          const allLines = buf.subarray(0, bytesRead).toString('utf8').split(/\r?\n/);
          const start = Math.max(1, Number(args.startLine) || 1);
          const end = Math.min(allLines.length, Number(args.endLine) || Math.min(allLines.length, start + 399));
          const numbered = allLines.slice(start - 1, end).map((line, i) => `${start + i}: ${line}`).join('\n');
          return {
            result: { ok: true, filePath: resolved, startLine: start, endLine: end, totalLines: allLines.length, content: numbered },
            skill: 'Read File',
            step: `Read ${path.basename(resolved)} (lines ${start}-${end})`,
            action: null
          };
        } catch (err) {
          return { result: { ok: false, error: err.message }, skill: 'Read File', action: null };
        }
      }

      case 'write_file': {
        if (!workspaceDir) {
          return { result: { ok: false, error: 'Please select a workspace folder in Settings before writing files.' }, skill: 'Write File', action: null };
        }
        const resolved = resolveWorkspacePath(workspaceDir, args.filePath);
        if (!resolved) {
          return { result: { ok: false, error: 'Refused: target path is outside the active workspace.' }, skill: 'Write File', action: null };
        }
        const content = String(args.content ?? '');
        const rel = path.relative(workspaceDir, resolved);
        const reason = String(args.reason || `Write ${rel}`).trim();
        if (getAutoEdit()) {
          if (teamManager) {
            const lock = teamManager.acquireFileLock(resolved, ownerId);
            if (!lock.ok) {
              return { result: { ok: false, error: `${rel} is currently locked by another helper creature.` }, skill: 'Write File', action: null };
            }
          }
          applyFileWrite(resolved, content, ownerName, reason);
          return {
            result: { ok: true, filePath: rel, bytes: Buffer.byteLength(content, 'utf8'), applied: true },
            skill: 'Write File',
            step: `Wrote ${rel}`,
            action: { type: 'file_written', filePath: rel }
          };
        }
        return {
          result: { ok: true, status: 'awaiting_user_approval', filePath: rel },
          skill: 'Write File',
          step: `Requested approval to write ${rel}`,
          action: {
            type: 'approval_required',
            kind: 'file_write',
            filePath: resolved,
            displayPath: rel,
            content,
            command: `WRITE ${rel} (${Buffer.byteLength(content, 'utf8')} bytes)`,
            reason
          }
        };
      }

      case 'edit_file': {
        if (!workspaceDir) {
          return { result: { ok: false, error: 'Please select a workspace folder in Settings before editing files.' }, skill: 'Edit File', action: null };
        }
        const resolved = resolveWorkspacePath(workspaceDir, args.filePath);
        if (!resolved || !fs.existsSync(resolved)) {
          return { result: { ok: false, error: 'File does not exist or is outside the active workspace.' }, skill: 'Edit File', action: null };
        }
        const existing = fs.readFileSync(resolved, 'utf8');
        const target = String(args.targetContent || '');
        const replacement = String(args.replacementContent ?? '');
        if (!target || !existing.includes(target)) {
          return { result: { ok: false, error: 'targetContent was not found verbatim in that file.' }, skill: 'Edit File', action: null };
        }
        const updated = existing.replace(target, replacement);
        const rel = path.relative(workspaceDir, resolved);
        const reason = String(args.reason || `Edit ${rel}`).trim();
        if (getAutoEdit()) {
          if (teamManager) {
            const lock = teamManager.acquireFileLock(resolved, ownerId);
            if (!lock.ok) {
              return { result: { ok: false, error: `${rel} is currently locked by another helper creature.` }, skill: 'Edit File', action: null };
            }
          }
          applyFileWrite(resolved, updated, ownerName, reason);
          return {
            result: { ok: true, filePath: rel, applied: true },
            skill: 'Edit File',
            step: `Edited ${rel}`,
            action: { type: 'file_written', filePath: rel }
          };
        }
        return {
          result: { ok: true, status: 'awaiting_user_approval', filePath: rel },
          skill: 'Edit File',
          step: `Requested approval to edit ${rel}`,
          action: {
            type: 'approval_required',
            kind: 'file_write',
            filePath: resolved,
            displayPath: rel,
            content: updated,
            command: `EDIT ${rel}: replace ${target.split('\n').length} line(s) → ${replacement.split('\n').length} line(s)`,
            reason
          }
        };
      }

      case 'run_terminal_command':
      case 'request_system_command': {
        const command = String(args.command || '').trim();
        const reason = String(args.reason || 'Run requested command').trim();
        if (!command) return { result: { ok: false, error: 'No command provided.' }, skill: 'Terminal', action: null };
        const cmdEthics = evaluateCommand(command);
        if (!cmdEthics.allowed) {
          if (livingBrain) livingBrain.recordEthicsBlock();
          return {
            result: { ok: false, blocked: true, error: cmdEthics.reason },
            skill: 'Core Ethics',
            step: `Blocked unsafe command (${cmdEthics.category})`,
            action: null
          };
        }
        return {
          result: { ok: true, status: 'awaiting_user_approval', command, reason, cwd: workspaceDir || os.homedir() },
          skill: 'Terminal',
          step: `Waiting for approval: ${command}`,
          action: {
            type: 'approval_required',
            kind: 'shell',
            command,
            reason,
            cwd: workspaceDir || os.homedir()
          }
        };
      }

      case 'web_fetch_url': {
        const safeUrl = normalizeUrl(args.url);
        if (!safeUrl) return { result: { ok: false, error: 'Only valid http(s) URLs can be fetched.' }, skill: 'Web Fetch', action: null };
        try {
          const response = await fetchImpl(safeUrl);
          const raw = await response.text();
          const text = stripHtmlToText(raw).slice(0, 8000);
          return {
            result: { ok: response.ok, url: safeUrl, text },
            skill: 'Web Fetch',
            step: `Fetched ${safeUrl}`,
            action: null
          };
        } catch (err) {
          return { result: { ok: false, error: err.message || 'Fetch failed.' }, skill: 'Web Fetch', action: null };
        }
      }

      case 'open_app_or_url': {
        const raw = String(args.target || '').trim();
        const key = raw.toLowerCase().replace(/^the\s+/, '');
        const mapped = APP_TARGETS[key];
        if (mapped && mapped.url) {
          await openExternal(mapped.url);
          return { result: { ok: true, opened: mapped.url }, skill: 'App Launcher', step: `Opened ${mapped.url}`, action: { type: 'opened', target: mapped.url } };
        }
        if (mapped && mapped[process.platform]) {
          const entry = mapped[process.platform];
          const launch = await runProcessDetached(entry.cmd, entry.args);
          return {
            result: launch.ok ? { ok: true, launched: key } : { ok: false, error: `Could not launch ${key}: ${launch.error}` },
            skill: 'App Launcher',
            step: launch.ok ? `Launched ${key}` : `Failed to launch ${key}`,
            action: launch.ok ? { type: 'opened', target: key } : null
          };
        }
        const safeUrl = normalizeUrl(raw);
        if (safeUrl) {
          await openExternal(safeUrl);
          return { result: { ok: true, opened: safeUrl }, skill: 'App Launcher', step: `Opened ${safeUrl}`, action: { type: 'opened', target: safeUrl } };
        }
        return {
          result: { ok: false, error: 'I can open URLs or known apps like calculator, notepad, vscode, terminal, files, browser, youtube, github, gmail, and spotify.' },
          skill: 'App Launcher',
          action: null
        };
      }

      case 'control_media_volume': {
        const action = String(args.action || '').toLowerCase();
        const plat = process.platform;
        let cmd = null;
        let cmdArgs = [];
        if (plat === 'darwin') {
          const map = {
            volume_up: 'set volume output volume ((output volume of (get volume settings)) + 15)',
            volume_down: 'set volume output volume ((output volume of (get volume settings)) - 15)',
            mute: 'set volume with output muted',
            unmute: 'set volume without output muted'
          };
          if (map[action]) { cmd = 'osascript'; cmdArgs = ['-e', map[action]]; }
        } else if (plat === 'win32') {
          const vk = { volume_up: 175, volume_down: 174, mute: 173, unmute: 173, play_pause: 179 }[action];
          if (vk) { cmd = 'powershell.exe'; cmdArgs = ['-NoProfile', '-Command', `(New-Object -ComObject WScript.Shell).SendKeys([char]${vk})`]; }
        } else {
          if (action === 'volume_up') { cmd = 'pactl'; cmdArgs = ['set-sink-volume', '@DEFAULT_SINK@', '+10%']; }
          else if (action === 'volume_down') { cmd = 'pactl'; cmdArgs = ['set-sink-volume', '@DEFAULT_SINK@', '-10%']; }
          else if (action === 'mute') { cmd = 'pactl'; cmdArgs = ['set-sink-mute', '@DEFAULT_SINK@', '1']; }
          else if (action === 'unmute') { cmd = 'pactl'; cmdArgs = ['set-sink-mute', '@DEFAULT_SINK@', '0']; }
          else if (action === 'play_pause') { cmd = 'playerctl'; cmdArgs = ['play-pause']; }
        }
        if (!cmd) return { result: { ok: false, error: `Media action "${action}" is not supported on ${plat}.` }, skill: 'Media Control', action: null };
        const res = await runProcessCapture(cmd, cmdArgs, 4000);
        return {
          result: res.ok ? { ok: true, action } : { ok: false, error: res.stderr || `Could not run ${action}.` },
          skill: 'Media Control',
          step: res.ok ? `Media: ${action}` : `Media failed`,
          action: res.ok ? { type: 'media', action } : null
        };
      }

      case 'look_at_screen': {
        const shot = await captureScreen();
        if (!shot || !shot.dataBase64) return { result: { ok: false, error: 'Screen capture is unavailable.' }, skill: 'Screen Vision', action: null };
        return {
          result: { ok: true, width: shot.width, height: shot.height },
          skill: 'Screen Vision',
          step: `Captured screen (${shot.width}×${shot.height})`,
          imageBase64: shot.dataBase64,
          mimeType: shot.mimeType || 'image/png',
          action: { type: 'screenshot', width: shot.width, height: shot.height }
        };
      }

      case 'search_local_files': {
        const roots = workspaceDir ? [workspaceDir, ...searchRoots] : searchRoots;
        const matches = searchFilesSync(roots, args.query || '');
        return { result: { ok: true, count: matches.length, matches }, skill: 'Local Files', step: `Found ${matches.length} files for "${args.query}"`, action: null };
      }

      case 'web_search': {
        const query = String(args.query || '').trim();
        if (!query) return { result: { ok: false, error: 'Empty search query.' }, skill: 'Web Search', action: null };
        try {
          const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
          const response = await fetchImpl(url);
          const data = await response.json();
          const summary = data.AbstractText || data.Answer || '';
          const related = Array.isArray(data.RelatedTopics) ? data.RelatedTopics.filter((t) => t && t.Text).slice(0, 3).map((t) => t.Text) : [];
          return {
            result: { ok: true, query, summary: summary || related[0] || 'No instant summary found.', sourceUrl: data.AbstractURL || '', related },
            skill: 'Web Search',
            step: `Searched web for "${query}"`,
            action: null
          };
        } catch (err) {
          return { result: { ok: false, error: err.message || 'Web lookup failed.' }, skill: 'Web Search', action: null };
        }
      }

      case 'set_timer_or_reminder': {
        const sec = Math.max(1, Math.min(7200, Math.round(Number(args.durationSeconds) || 60)));
        const kind = ['timer', 'reminder', 'pomodoro', 'break'].includes(args.kind) ? args.kind : 'timer';
        const label = String(args.label || `${sec}s ${kind}`).trim();
        const fireAt = new Date(Date.now() + sec * 1000).toISOString();
        if (memory && kind === 'reminder') memory.addReminder(label, fireAt);
        return {
          result: { ok: true, durationSeconds: sec, label, kind, fireAt },
          skill: kind === 'pomodoro' || kind === 'break' ? 'Focus Coach' : 'Timer',
          step: `Started ${label}`,
          action: { type: 'timer', durationMs: sec * 1000, label, kind }
        };
      }

      case 'read_clipboard': {
        const text = String(readClipboard() || '');
        return { result: { ok: true, text: text.slice(0, 6000), empty: !text.trim() }, skill: 'Clipboard', step: 'Read clipboard', action: null };
      }

      case 'write_clipboard': {
        writeClipboard(String(args.text || ''));
        return { result: { ok: true }, skill: 'Clipboard', step: 'Copied reply to clipboard', action: { type: 'clipboard_written' } };
      }

      case 'remember_fact': {
        if (!memory) return { result: { ok: false, error: 'Memory store unavailable.' }, skill: 'Memory', action: null };
        const entry = memory.remember(args.text, args.category || 'note');
        return { result: entry ? { ok: true, saved: entry.text, userName: memory.data.userName } : { ok: false }, skill: 'Memory', step: 'Saved to memory', action: null };
      }

      case 'recall_memory': {
        if (!memory) return { result: { ok: false, error: 'Memory store unavailable.' }, skill: 'Memory', action: null };
        return { result: { ok: true, ...memory.recall(args.query || '') }, skill: 'Memory', step: 'Recalled memory', action: null };
      }

      case 'forget_fact': {
        if (!memory) return { result: { ok: false, error: 'Memory store unavailable.' }, skill: 'Memory', action: null };
        return { result: { ok: true, removed: memory.forget(args.query || '') }, skill: 'Memory', step: 'Updated memory', action: null };
      }

      case 'switch_personality': {
        const mode = ['buddy', 'jarvis', 'coach'].includes(String(args.mode || '').toLowerCase()) ? String(args.mode).toLowerCase() : 'buddy';
        onPersonalityChange(mode);
        return { result: { ok: true, mode }, skill: 'Personality', step: `Switched to ${mode}`, action: { type: 'personality', mode } };
      }

      default:
        return { result: { ok: false, error: `Unknown skill: ${name}` }, skill: 'System', action: null };
    }
  }

  return {
    declarations: scopedDeclarations,
    execute,
    applyFileWrite,
    resolveWorkspacePath,
    listDirectoryTree,
    searchCodeInWorkspace,
    searchFilesSync,
    normalizeUrl
  };
}

module.exports = {
  SKILL_DECLARATIONS,
  APP_TARGETS,
  createSkillExecutor,
  normalizeUrl,
  searchFilesSync,
  listDirectoryTree,
  searchCodeInWorkspace,
  stripHtmlToText
};
