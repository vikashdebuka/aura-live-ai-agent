'use strict';

const fs = require('fs');
const path = require('path');

const MAX_CHECKPOINTS = 30;

class CheckpointStore {
  constructor() {
    this.entries = [];
  }

  recordBeforeWrite(resolvedPath, author = 'Aura', summary = '') {
    const abs = path.resolve(resolvedPath);
    const existed = fs.existsSync(abs);
    let previousContent = null;
    if (existed) {
      try {
        const stat = fs.statSync(abs);
        if (stat.isFile() && stat.size <= 512 * 1024) {
          previousContent = fs.readFileSync(abs, 'utf8');
        }
      } catch {
        previousContent = null;
      }
    }

    const entry = {
      id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      filePath: abs,
      fileName: path.basename(abs),
      existed,
      previousContent,
      author,
      summary: summary || (existed ? `Modified ${path.basename(abs)}` : `Created ${path.basename(abs)}`),
      createdAt: new Date().toISOString()
    };

    this.entries.push(entry);
    if (this.entries.length > MAX_CHECKPOINTS) {
      this.entries.shift();
    }
    return entry;
  }

  undoLast() {
    const entry = this.entries.pop();
    if (!entry) {
      return { ok: false, error: 'Nothing to undo yet.' };
    }
    try {
      if (!entry.existed) {
        if (fs.existsSync(entry.filePath)) {
          fs.unlinkSync(entry.filePath);
        }
        return { ok: true, restored: entry.fileName, action: 'deleted_created_file', filePath: entry.filePath };
      }
      if (typeof entry.previousContent === 'string') {
        fs.mkdirSync(path.dirname(entry.filePath), { recursive: true });
        fs.writeFileSync(entry.filePath, entry.previousContent, 'utf8');
        return { ok: true, restored: entry.fileName, action: 'restored_previous', filePath: entry.filePath };
      }
      return { ok: false, error: `Could not restore ${entry.fileName} (snapshot unavailable).` };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  list() {
    return this.entries.slice(-10).reverse().map((e) => ({
      id: e.id,
      fileName: e.fileName,
      author: e.author,
      summary: e.summary,
      existed: e.existed,
      createdAt: e.createdAt
    }));
  }

  get count() {
    return this.entries.length;
  }
}

module.exports = { CheckpointStore, MAX_CHECKPOINTS };
