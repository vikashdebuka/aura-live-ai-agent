'use strict';

const fs = require('fs');
const path = require('path');

const MAX_RECENT = 200;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

class AuditLog {
  constructor(filePath) {
    this.filePath = filePath || null;
    this.recent = [];
  }

  record({ actor = 'Aura', role = 'boss', event, detail = '', status = 'ok' }) {
    const entry = {
      ts: new Date().toISOString(),
      actor: String(actor || 'Aura').slice(0, 32),
      role: String(role || 'boss').slice(0, 20),
      event: String(event || 'action').slice(0, 60),
      status: String(status || 'ok').slice(0, 20),
      detail: String(detail || '').slice(0, 280)
    };
    this.recent.push(entry);
    if (this.recent.length > MAX_RECENT) this.recent.shift();

    if (this.filePath) {
      try {
        fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
        if (fs.existsSync(this.filePath)) {
          const stat = fs.statSync(this.filePath);
          if (stat.size > MAX_FILE_BYTES) {
            const trimmed = fs.readFileSync(this.filePath, 'utf8').split('\n').slice(-400).join('\n') + '\n';
            fs.writeFileSync(this.filePath, trimmed, 'utf8');
          }
        }
        fs.appendFileSync(this.filePath, JSON.stringify(entry) + '\n', 'utf8');
      } catch {
        // Non-fatal logging failure
      }
    }
    return entry;
  }

  list(limit = 20) {
    return this.recent.slice(-limit).reverse();
  }

  get count() {
    return this.recent.length;
  }
}

module.exports = { AuditLog };
