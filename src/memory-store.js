'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_MEMORY = {
  userName: '',
  city: '',
  notes: [],
  preferences: {},
  reminders: [],
  alarms: [],
  lists: { shopping: [], todo: [] },
  pomodoroCount: 0,
  updatedAt: null
};

class MemoryStore {
  constructor(filePath) {
    this.filePath = filePath || null;
    this.data = { ...DEFAULT_MEMORY, notes: [], preferences: {}, reminders: [], alarms: [], lists: { shopping: [], todo: [] } };
    if (this.filePath) {
      this.load();
    }
  }

  load() {
    if (!this.filePath) return;
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      const parsedLists = parsed.lists && typeof parsed.lists === 'object' ? parsed.lists : {};
      this.data = {
        userName: typeof parsed.userName === 'string' ? parsed.userName : '',
        city: typeof parsed.city === 'string' ? parsed.city : '',
        notes: Array.isArray(parsed.notes) ? parsed.notes.slice(-100) : [],
        preferences: parsed.preferences && typeof parsed.preferences === 'object' ? { ...parsed.preferences } : {},
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders.slice(-50) : [],
        alarms: Array.isArray(parsed.alarms) ? parsed.alarms.slice(-20) : [],
        lists: {
          shopping: Array.isArray(parsedLists.shopping) ? parsedLists.shopping.slice(-80) : [],
          todo: Array.isArray(parsedLists.todo) ? parsedLists.todo.slice(-80) : []
        },
        pomodoroCount: Number.isFinite(parsed.pomodoroCount) ? parsed.pomodoroCount : 0,
        updatedAt: parsed.updatedAt || null
      };
    } catch {
      this.data = { ...DEFAULT_MEMORY, notes: [], preferences: {}, reminders: [], alarms: [], lists: { shopping: [], todo: [] } };
    }
  }

  save() {
    this.data.updatedAt = new Date().toISOString();
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('Failed to save memory:', err);
    }
  }

  remember(text, category = 'note') {
    const clean = String(text || '').trim();
    if (!clean) return null;

    const nameMatch = clean.match(/\bmy name is\s+([A-Za-z][A-Za-z\s'-]{0,30})/i);
    if (nameMatch) {
      this.data.userName = nameMatch[1].trim();
    }

    const entry = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
      category,
      createdAt: new Date().toISOString()
    };
    this.data.notes.push(entry);
    if (this.data.notes.length > 100) {
      this.data.notes = this.data.notes.slice(-100);
    }
    this.save();
    return entry;
  }

  recall(query = '') {
    const q = String(query || '').trim().toLowerCase();
    const matches = q
      ? this.data.notes.filter((n) => n.text.toLowerCase().includes(q) || (n.category || '').toLowerCase().includes(q))
      : this.data.notes.slice(-10);
    return {
      userName: this.data.userName,
      pomodoroCount: this.data.pomodoroCount,
      notes: matches.slice(-10),
      totalNotes: this.data.notes.length
    };
  }

  forget(query = '') {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return 0;
    const before = this.data.notes.length;
    this.data.notes = this.data.notes.filter((n) => !n.text.toLowerCase().includes(q));
    const removed = before - this.data.notes.length;
    if (removed > 0) this.save();
    return removed;
  }

  addReminder(text, fireAtIso) {
    const entry = {
      id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: String(text || 'Reminder').trim(),
      fireAt: fireAtIso,
      createdAt: new Date().toISOString()
    };
    this.data.reminders.push(entry);
    if (this.data.reminders.length > 50) {
      this.data.reminders = this.data.reminders.slice(-50);
    }
    this.save();
    return entry;
  }

  ensureLists() {
    if (!this.data.lists || typeof this.data.lists !== 'object') {
      this.data.lists = { shopping: [], todo: [] };
    }
    if (!Array.isArray(this.data.lists.shopping)) this.data.lists.shopping = [];
    if (!Array.isArray(this.data.lists.todo)) this.data.lists.todo = [];
    if (!Array.isArray(this.data.alarms)) this.data.alarms = [];
  }

  normalizeListName(raw) {
    const clean = String(raw || 'todo').toLowerCase();
    return /shop|grocer|buy|market/.test(clean) ? 'shopping' : 'todo';
  }

  addListItem(listName, text) {
    this.ensureLists();
    const key = this.normalizeListName(listName);
    const clean = String(text || '').trim();
    if (!clean) return null;
    const item = {
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
      done: false,
      createdAt: new Date().toISOString()
    };
    this.data.lists[key].push(item);
    if (this.data.lists[key].length > 80) {
      this.data.lists[key] = this.data.lists[key].slice(-80);
    }
    this.save();
    return { list: key, item, items: this.data.lists[key] };
  }

  getList(listName) {
    this.ensureLists();
    const key = this.normalizeListName(listName);
    return { list: key, items: this.data.lists[key].slice() };
  }

  removeListItem(listName, query) {
    this.ensureLists();
    const key = this.normalizeListName(listName);
    const q = String(query || '').trim().toLowerCase();
    if (!q) return { list: key, removed: 0, items: this.data.lists[key] };
    const before = this.data.lists[key].length;
    this.data.lists[key] = this.data.lists[key].filter((it) => !it.text.toLowerCase().includes(q));
    const removed = before - this.data.lists[key].length;
    if (removed > 0) this.save();
    return { list: key, removed, items: this.data.lists[key] };
  }

  clearList(listName) {
    this.ensureLists();
    const key = this.normalizeListName(listName);
    const removed = this.data.lists[key].length;
    this.data.lists[key] = [];
    this.save();
    return { list: key, removed };
  }

  addAlarm(label, fireAtIso, hhmm = '') {
    this.ensureLists();
    const entry = {
      id: `alm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: String(label || 'Alarm').trim(),
      fireAt: fireAtIso,
      hhmm: String(hhmm || ''),
      active: true,
      createdAt: new Date().toISOString()
    };
    this.data.alarms.push(entry);
    if (this.data.alarms.length > 20) {
      this.data.alarms = this.data.alarms.slice(-20);
    }
    this.save();
    return entry;
  }

  listAlarms() {
    this.ensureLists();
    return this.data.alarms.filter((a) => a.active);
  }

  cancelAlarm(query = '') {
    this.ensureLists();
    const q = String(query || '').trim().toLowerCase();
    let removed = 0;
    if (!q || q === 'all') {
      removed = this.data.alarms.filter((a) => a.active).length;
      this.data.alarms = [];
    } else {
      const before = this.data.alarms.length;
      this.data.alarms = this.data.alarms.filter(
        (a) => a.id !== query && !a.label.toLowerCase().includes(q) && a.hhmm !== q
      );
      removed = before - this.data.alarms.length;
    }
    if (removed > 0) this.save();
    return removed;
  }

  dismissAlarmById(id) {
    this.ensureLists();
    const target = this.data.alarms.find((a) => a.id === id);
    if (target) {
      target.active = false;
      this.save();
    }
    return Boolean(target);
  }

  setDefaultCity(city) {
    this.data.city = String(city || '').trim();
    this.save();
    return this.data.city;
  }

  incrementPomodoro() {
    this.data.pomodoroCount = (this.data.pomodoroCount || 0) + 1;
    this.save();
    return this.data.pomodoroCount;
  }

  buildSummaryPrompt() {
    this.ensureLists();
    const lines = [];
    if (this.data.userName) lines.push(`User name: ${this.data.userName}`);
    if (this.data.city) lines.push(`Default city: ${this.data.city}`);
    if (this.data.pomodoroCount > 0) lines.push(`Completed Pomodoros: ${this.data.pomodoroCount}`);
    const todoCount = this.data.lists.todo.length;
    const shopCount = this.data.lists.shopping.length;
    if (todoCount > 0) lines.push(`To-do items (${todoCount}): ${this.data.lists.todo.slice(-5).map((i) => i.text).join(', ')}`);
    if (shopCount > 0) lines.push(`Shopping list (${shopCount}): ${this.data.lists.shopping.slice(-5).map((i) => i.text).join(', ')}`);
    const activeAlarms = this.listAlarms();
    if (activeAlarms.length > 0) lines.push(`Active alarms: ${activeAlarms.map((a) => a.label).join(', ')}`);
    const recent = this.data.notes.slice(-8);
    if (recent.length) {
      lines.push(`Saved notes: ${recent.map((n) => n.text).join(' | ')}`);
    }
    return lines.join('. ');
  }

  clear() {
    this.data = { ...DEFAULT_MEMORY, notes: [], preferences: {}, reminders: [], alarms: [], lists: { shopping: [], todo: [] } };
    this.save();
  }
}

module.exports = { MemoryStore };
