'use strict';

const EventEmitter = require('events');

const MAX_ACTIVE_WORKERS = 5;

const ROLE_DEFS = {
  boss: {
    label: 'Boss',
    defaultName: 'Aura',
    accessory: 'crown',
    accent: '#38e8ff',
    description: 'Plans tasks, hires helper creatures, reviews reports, handles approvals, and answers the user.',
    allowedTools: null // All tools
  },
  coder: {
    label: 'Coder',
    defaultName: 'Byte',
    accessory: 'glasses',
    accent: '#5b9dff',
    description: 'Writes, refactors, and patches files inside the active workspace.',
    allowedTools: ['list_directory', 'search_code', 'read_file', 'write_file', 'edit_file', 'run_terminal_command']
  },
  researcher: {
    label: 'Researcher',
    defaultName: 'Leaf',
    accessory: 'leaf',
    accent: '#2ee6a6',
    description: 'Read-only specialist for codebase exploration, web search, doc fetching, and memory recall.',
    allowedTools: ['list_directory', 'search_code', 'read_file', 'web_search', 'web_fetch_url', 'recall_memory']
  },
  tester: {
    label: 'Tester',
    defaultName: 'Bolt',
    accessory: 'shield',
    accent: '#ffc857',
    description: 'Runs tests, diagnoses errors, and verifies fixes safely.',
    allowedTools: ['list_directory', 'search_code', 'read_file', 'run_terminal_command']
  },
  vision: {
    label: 'Designer',
    defaultName: 'Iris',
    accessory: 'sparkle',
    accent: '#ff7eb6',
    description: 'Captures screenshots, reviews visual layout, UI polish, and accessibility.',
    allowedTools: ['look_at_screen', 'read_file', 'list_directory']
  },
  scribe: {
    label: 'Scribe',
    defaultName: 'Quill',
    accessory: 'quill',
    accent: '#c2dfff',
    description: 'Drafts docs, READMEs, summaries, and clipboard rewrites.',
    allowedTools: ['read_file', 'write_file', 'read_clipboard', 'write_clipboard', 'remember_fact']
  },
  marketer: {
    label: 'Growth',
    defaultName: 'Nova',
    accessory: 'megaphone',
    accent: '#ff7b54',
    description: 'Marketing & Growth Lead — creates Brand Kits, viral hooks, social posts, scripts, SEO copy, and promo videos.',
    allowedTools: ['web_search', 'web_fetch_url', 'read_file', 'remember_fact', 'save_brand_kit', 'create_marketing_campaign', 'generate_promo_video']
  }
};

function normalizeRole(rawRole) {
  const r = String(rawRole || '').trim().toLowerCase();
  if (ROLE_DEFS[r] && r !== 'boss') return r;
  if (/market|growth|promo|social|seo|ad\b|brand|video|reel|nova/.test(r)) return 'marketer';
  if (/design|ui|css|visual|screen/.test(r)) return 'vision';
  if (/test|qa|debug|verify|bug/.test(r)) return 'tester';
  if (/research|search|read|doc.*find|scout/.test(r)) return 'researcher';
  if (/write|doc|readme|summary|scribe|copy/.test(r)) return 'scribe';
  return 'coder';
}

class TeamManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.createWorkerBrain = options.createWorkerBrain || null;
    this.getWorkerModel = options.getWorkerModel || (() => 'gemini-3.5-flash-lite');
    this.auditLog = options.auditLog || null;
    this.workers = new Map();
    this.activeBrains = new Map();
    this.board = [];
    this.fileLocks = new Map();
    this.approvalQueue = [];
    this.usage = {
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      calls: 0
    };
  }

  abortAll() {
    let stopped = 0;
    for (const [id, b] of this.activeBrains.entries()) {
      if (b && typeof b.abort === 'function') {
        b.abort();
        stopped += 1;
      }
      const w = this.workers.get(id);
      if (w && w.status === 'working') {
        w.status = 'stopped';
        w.state = 'idle';
        w.step = 'Stopped by user';
        this.emit('worker-updated', this.getPublicWorker(w));
      }
      this.releaseWorkerLocks(id);
    }
    this.activeBrains.clear();
    return stopped;
  }

  recordUsage({ promptTokens = 0, outputTokens = 0, totalTokens = 0 } = {}, author = 'Aura') {
    const p = Number(promptTokens) || 0;
    const o = Number(outputTokens) || 0;
    const t = Number(totalTokens) || (p + o);
    if (p === 0 && o === 0 && t === 0) return this.usage;
    this.usage.promptTokens += p;
    this.usage.outputTokens += o;
    this.usage.totalTokens += t;
    this.usage.calls += 1;
    this.emit('usage-updated', { ...this.usage, lastAuthor: author });
    return this.usage;
  }

  resetUsage() {
    this.usage = { promptTokens: 0, outputTokens: 0, totalTokens: 0, calls: 0 };
    this.emit('usage-updated', { ...this.usage });
  }

  acquireFileLock(filePath, workerId) {
    const key = String(filePath || '').toLowerCase();
    const owner = this.fileLocks.get(key);
    if (owner && owner !== workerId) {
      return { ok: false, owner };
    }
    this.fileLocks.set(key, workerId);
    return { ok: true };
  }

  releaseWorkerLocks(workerId) {
    for (const [key, owner] of this.fileLocks.entries()) {
      if (owner === workerId) this.fileLocks.delete(key);
    }
  }

  postToBoard({ from, role, type = 'update', message }) {
    const entry = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      from,
      role,
      type,
      message: String(message || '').trim(),
      timestamp: new Date().toISOString()
    };
    this.board.push(entry);
    if (this.board.length > 40) this.board.shift();
    this.emit('board-updated', entry);
    return entry;
  }

  getBoardSummary(limit = 6) {
    return this.board
      .slice(-limit)
      .map((m) => `[${m.from}/${m.role}] ${m.message}`)
      .join('\n');
  }

  enqueueApproval(action, fromName = 'Aura', fromRole = 'boss') {
    const item = {
      ...action,
      id: action.id || `apr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      requestedBy: fromName,
      requestedRole: fromRole
    };
    this.approvalQueue.push(item);
    this.emit('approval-queued', item);
    return item;
  }

  shiftApproval() {
    return this.approvalQueue.shift() || null;
  }

  peekApproval() {
    return this.approvalQueue[0] || null;
  }

  getPublicWorker(w) {
    return {
      id: w.id,
      name: w.name,
      role: w.role,
      roleLabel: w.roleLabel,
      accessory: w.accessory,
      accent: w.accent,
      task: w.task,
      status: w.status,
      state: w.state,
      step: w.step,
      result: w.result,
      pinned: w.pinned,
      model: w.model,
      startedAt: w.startedAt,
      finishedAt: w.finishedAt
    };
  }

  listWorkers() {
    return Array.from(this.workers.values()).map((w) => this.getPublicWorker(w));
  }

  pinWorker(workerId, pinned) {
    const w = this.workers.get(workerId);
    if (!w) return null;
    w.pinned = Boolean(pinned);
    this.emit('worker-updated', this.getPublicWorker(w));
    return this.getPublicWorker(w);
  }

  dismissWorker(workerId) {
    const w = this.workers.get(workerId);
    if (!w) return { ok: false, error: `Agent "${workerId}" not found.` };
    this.releaseWorkerLocks(workerId);
    this.workers.delete(workerId);
    this.postToBoard({ from: w.name, role: w.role, type: 'dismissed', message: 'Signed off and flew back to Aura.' });
    this.emit('worker-dismissed', { id: w.id, name: w.name, role: w.role });
    return { ok: true, id: w.id, name: w.name };
  }

  dismissAll(keepPinned = false) {
    const removed = [];
    for (const w of Array.from(this.workers.values())) {
      if (keepPinned && w.pinned) continue;
      this.dismissWorker(w.id);
      removed.push(w.name);
    }
    return removed;
  }

  uniqueName(roleDef, requestedName) {
    const base = String(requestedName || roleDef.defaultName).trim().slice(0, 18) || roleDef.defaultName;
    const existingNames = new Set(Array.from(this.workers.values()).map((w) => w.name.toLowerCase()));
    if (!existingNames.has(base.toLowerCase())) return base;
    for (let i = 2; i < 20; i++) {
      const candidate = `${base}-${i}`;
      if (!existingNames.has(candidate.toLowerCase())) return candidate;
    }
    return `${base}-${Date.now().toString().slice(-3)}`;
  }

  hireAgent({ role, task, name, pin = false, autoRun = true, isDemo = false }) {
    if (this.workers.size >= MAX_ACTIVE_WORKERS) {
      return { ok: false, error: `Team limit reached (${MAX_ACTIVE_WORKERS} helper creatures active). Dismiss one first.` };
    }
    const normRole = normalizeRole(role);
    const def = ROLE_DEFS[normRole];
    const workerName = this.uniqueName(def, name);
    const id = `${normRole}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const model = this.getWorkerModel(normRole);

    const worker = {
      id,
      name: workerName,
      role: normRole,
      roleLabel: def.label,
      accessory: def.accessory,
      accent: def.accent,
      task: String(task || 'Assist Aura').trim(),
      status: 'working',
      state: 'thinking',
      step: 'Reporting to Aura...',
      result: '',
      pinned: Boolean(pin),
      model,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      promise: null
    };

    this.workers.set(id, worker);
    this.postToBoard({ from: 'Aura', role: 'boss', type: 'hire', message: `Hired ${workerName} (${def.label}) for: ${worker.task}` });
    this.emit('worker-spawned', this.getPublicWorker(worker));

    if (autoRun) {
      worker.promise = this.runWorker(worker, { isDemo });
    }

    return { ok: true, worker: this.getPublicWorker(worker) };
  }

  async runWorker(worker, { isDemo = false } = {}) {
    const update = (patch) => {
      Object.assign(worker, patch);
      this.emit('worker-updated', this.getPublicWorker(worker));
    };

    try {
      if (isDemo || !this.createWorkerBrain) {
        const demoSteps = {
          coder: ['Inspecting files...', 'Drafting clean patch...', 'Ready for Aura review'],
          researcher: ['Scanning project...', 'Checking docs & patterns...', 'Report compiled'],
          tester: ['Loading test suite...', 'Running checks...', 'All assertions verified'],
          vision: ['Capturing layout...', 'Checking contrast & spacing...', 'Visual notes ready'],
          scribe: ['Reading context...', 'Polishing summary...', 'Draft complete']
        }[worker.role] || ['Working...', 'Almost done...'];

        for (const s of demoSteps) {
          update({ state: 'thinking', step: s });
          await new Promise((r) => setTimeout(r, 650));
        }

        const summary = `${worker.name} (${worker.roleLabel}) finished demo task: "${worker.task}".`;
        update({ status: 'done', state: 'speaking', step: 'Done! Reporting to Aura', result: summary, finishedAt: new Date().toISOString() });
        this.postToBoard({ from: worker.name, role: worker.role, type: 'report', message: summary });
        this.emit('worker-completed', this.getPublicWorker(worker));
        return summary;
      }

      const def = ROLE_DEFS[worker.role] || ROLE_DEFS.coder;
      const brain = this.createWorkerBrain({
        worker,
        roleDef: def,
        onStep: (step) => update({ state: 'thinking', step })
      });
      this.activeBrains.set(worker.id, brain);
      const boardContext = this.getBoardSummary(5);
      const workerPrompt = [
        `You are ${worker.name}, a specialized ${def.label} helper creature reporting directly to Aura (the Boss).`,
        `Role focus: ${def.description}`,
        boardContext ? `Shared Team Board:\n${boardContext}` : '',
        `Assigned task from Aura: ${worker.task}`,
        'Be concise (2 to 4 crisp sentences), accurate, and report concrete findings or proposed changes back to Aura.'
      ].filter(Boolean).join('\n\n');

      const reply = await brain.respond(workerPrompt);
      const actionList = Array.isArray(reply.actions) ? reply.actions : (reply.action ? [reply.action] : []);
      for (const act of actionList) {
        if (act.type === 'approval_required') {
          this.enqueueApproval(act, worker.name, worker.role);
        }
      }

      const finalMsg = reply.text || `${worker.name} completed the task.`;
      update({
        status: reply.source === 'error' ? 'error' : (reply.source === 'stopped' ? 'stopped' : 'done'),
        state: reply.source === 'error' ? 'error' : (reply.source === 'stopped' ? 'idle' : 'speaking'),
        step: reply.source === 'error' ? 'Hit an issue' : (reply.source === 'stopped' ? 'Stopped by user' : 'Reported back to Aura'),
        result: finalMsg,
        finishedAt: new Date().toISOString()
      });
      this.postToBoard({ from: worker.name, role: worker.role, type: 'report', message: finalMsg });
      this.emit('worker-completed', this.getPublicWorker(worker));
      return finalMsg;
    } catch (err) {
      const msg = err && err.message ? err.message : 'Worker encountered an error.';
      update({ status: 'error', state: 'error', step: msg, result: msg, finishedAt: new Date().toISOString() });
      this.emit('worker-completed', this.getPublicWorker(worker));
      return msg;
    } finally {
      this.activeBrains.delete(worker.id);
      this.releaseWorkerLocks(worker.id);
    }
  }

  async collectResults({ wait = true, timeoutMs = 45000 } = {}) {
    if (wait) {
      const pending = Array.from(this.workers.values())
        .filter((w) => w.promise && w.status === 'working')
        .map((w) => Promise.race([
          w.promise,
          new Promise((resolve) => setTimeout(() => resolve('Still working...'), timeoutMs))
        ]));
      if (pending.length) await Promise.all(pending);
    }
    return {
      workers: this.listWorkers(),
      board: this.board.slice(-10),
      pendingApprovals: this.approvalQueue.length
    };
  }
}

module.exports = {
  TeamManager,
  ROLE_DEFS,
  MAX_ACTIVE_WORKERS,
  normalizeRole
};
