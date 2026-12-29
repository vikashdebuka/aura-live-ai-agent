'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_MEMORY = {
  userName: '',
  notes: [],
  preferences: {},
  reminders: [],
  pomodoroCount: 0,
  updatedAt: null
};

class MemoryStore {
  constructor(filePath) {
    this.filePath = filePath || null;
    this.data = { ...DEFAULT_MEMORY, notes: [], preferences: {}, reminders: [] };
    if (this.filePath) {
      this.load();
    }
  }

  load() {
    if (!this.filePath) return;
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      this.data = {
        userName: typeof parsed.userName === 'string' ? parsed.userName : '',
        notes: Array.isArray(parsed.notes) ? parsed.notes.slice(-100) : [],
        preferences: parsed.preferences && typeof parsed.preferences === 'object' ? { ...parsed.preferences } : {},
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders.slice(-50) : [],
        pomodoroCount: Number.isFinite(parsed.pomodoroCount) ? parsed.pomodoroCount : 0,
        updatedAt: parsed.updatedAt || null
      };
    } catch {
      this.data = { ...DEFAULT_MEMORY, notes: [], preferences: {}, reminders: [] };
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

  incrementPomodoro() {
    this.data.pomodoroCount = (this.data.pomodoroCount || 0) + 1;
    this.save();
    return this.data.pomodoroCount;
  }

  buildSummaryPrompt() {
    const lines = [];
    if (this.data.userName) lines.push(`User name: ${this.data.userName}`);
    if (this.data.pomodoroCount > 0) lines.push(`Completed Pomodoros: ${this.data.pomodoroCount}`);
    const recent = this.data.notes.slice(-8);
    if (recent.length) {
      lines.push(`Saved notes: ${recent.map((n) => n.text).join(' | ')}`);
    }
    return lines.join('. ');
  }

  clear() {
    this.data = { ...DEFAULT_MEMORY, notes: [], preferences: {}, reminders: [] };
    this.save();
  }
}

module.exports = { MemoryStore };
