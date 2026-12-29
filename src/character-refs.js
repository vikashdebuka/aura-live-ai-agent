'use strict';

const fs = require('fs');
const path = require('path');

const VALID_ROLES = Object.freeze(['boss', 'coder', 'researcher', 'tester', 'vision', 'scribe', 'marketer']);
const VALID_STYLE_PRESETS = Object.freeze(['spirit', 'human', 'animal', 'robot', 'dragon']);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

function sanitizeRole(role) {
  const r = String(role || 'boss').trim().toLowerCase();
  return VALID_ROLES.includes(r) ? r : null;
}

function sanitizeStylePreset(preset) {
  const p = String(preset || 'spirit').trim().toLowerCase();
  if (p === 'cat' || p === 'fox' || p === 'pet') return 'animal';
  if (p === 'bot' || p === 'mech' || p === 'droid') return 'robot';
  if (p === 'person' || p === 'anime' || p === 'boy' || p === 'girl') return 'human';
  return VALID_STYLE_PRESETS.includes(p) ? p : null;
}

function clampByte(n, fallback = 180) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(255, Math.round(v)));
}

function normalizeRgb(arr, fallback) {
  if (!Array.isArray(arr) || arr.length !== 3) return [...fallback];
  return [clampByte(arr[0], fallback[0]), clampByte(arr[1], fallback[1]), clampByte(arr[2], fallback[2])];
}

function sanitizePalette(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    bodyTop: normalizeRgb(raw.bodyTop, [242, 252, 255]),
    bodyMid: normalizeRgb(raw.bodyMid, [152, 226, 250]),
    bodyBot: normalizeRgb(raw.bodyBot, [52, 148, 212]),
    accent: normalizeRgb(raw.accent, [56, 232, 255]),
    earInner: normalizeRgb(raw.earInner, [110, 236, 255]),
    cheek: normalizeRgb(raw.cheek, [255, 146, 178]),
    glow: normalizeRgb(raw.glow, [56, 214, 255])
  };
}

class CharacterRefsStore {
  constructor(baseDir) {
    this.baseDir = baseDir || null;
    this.manifestPath = baseDir ? path.join(baseDir, 'refs.json') : null;
    this.entries = {};
    if (this.manifestPath) this.load();
  }

  load() {
    if (!this.manifestPath) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.manifestPath, 'utf8'));
      this.entries = parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      this.entries = {};
    }
  }

  save() {
    if (!this.manifestPath) return;
    try {
      fs.mkdirSync(this.baseDir, { recursive: true });
      const tmp = `${this.manifestPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.entries, null, 2), 'utf8');
      fs.renameSync(tmp, this.manifestPath);
    } catch (err) {
      console.error('Failed to persist character refs:', err);
    }
  }

  removeFileQuietly(fileName) {
    if (!this.baseDir || !fileName) return;
    try {
      const target = path.join(this.baseDir, path.basename(fileName));
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore
    }
  }

  setImageFromPath(role, sourcePath, mode = 'avatar') {
    const cleanRole = sanitizeRole(role);
    if (!cleanRole) return { ok: false, error: 'Invalid character role.' };

    const src = path.resolve(String(sourcePath || ''));
    const ext = path.extname(src).toLowerCase();
    const mimeType = MIME_BY_EXT[ext];
    if (!mimeType) {
      return { ok: false, error: 'Please pick a PNG, JPG, WEBP, or GIF image.' };
    }

    let stat;
    try {
      stat = fs.statSync(src);
    } catch {
      return { ok: false, error: 'Image file not found.' };
    }
    if (!stat.isFile() || stat.size === 0) {
      return { ok: false, error: 'Selected image file is empty or invalid.' };
    }
    if (stat.size > MAX_IMAGE_BYTES) {
      return { ok: false, error: 'Image is too large (max 8 MB).' };
    }

    fs.mkdirSync(this.baseDir, { recursive: true });
    const old = this.entries[cleanRole];
    if (old && old.imageFile) this.removeFileQuietly(old.imageFile);

    const destName = `${cleanRole}-${Date.now()}${ext}`;
    const destPath = path.join(this.baseDir, destName);
    fs.copyFileSync(src, destPath);

    const entry = {
      role: cleanRole,
      mode: mode === 'style' ? 'style' : 'avatar',
      imageFile: destName,
      originalName: path.basename(src),
      mimeType,
      palette: old && old.palette ? old.palette : null,
      styleNote: '',
      updatedAt: new Date().toISOString()
    };
    this.entries[cleanRole] = entry;
    this.save();
    return { ok: true, appearance: this.getPublicForRole(cleanRole) };
  }

  setMode(role, mode) {
    const cleanRole = sanitizeRole(role);
    if (!cleanRole || !this.entries[cleanRole]) {
      return { ok: false, error: 'No reference image saved for this character yet.' };
    }
    this.entries[cleanRole].mode = mode === 'style' ? 'style' : 'avatar';
    this.entries[cleanRole].updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, appearance: this.getPublicForRole(cleanRole) };
  }

  setStylePreset(role, preset) {
    const cleanRole = sanitizeRole(role);
    const cleanPreset = sanitizeStylePreset(preset);
    if (!cleanRole) return { ok: false, error: 'Invalid character role.' };
    if (!cleanPreset) return { ok: false, error: 'Choose spirit, human, animal, robot, or dragon.' };
    const existing = this.entries[cleanRole] || { role: cleanRole, imageFile: null, mimeType: null, originalName: '', palette: null, styleNote: '' };
    this.entries[cleanRole] = {
      ...existing,
      stylePreset: cleanPreset,
      mode: existing.imageFile && existing.mode === 'avatar' ? 'style' : (existing.mode || 'style'),
      updatedAt: new Date().toISOString()
    };
    this.save();
    return { ok: true, appearance: this.getPublicForRole(cleanRole) };
  }

  setPalette(role, rawPalette, styleNote = '') {
    const cleanRole = sanitizeRole(role);
    if (!cleanRole) return { ok: false, error: 'Invalid character role.' };
    const palette = sanitizePalette(rawPalette);
    if (!palette) return { ok: false, error: 'Invalid palette.' };
    const existing = this.entries[cleanRole] || { role: cleanRole, imageFile: null, mimeType: null, originalName: '' };
    this.entries[cleanRole] = {
      ...existing,
      mode: 'style',
      palette,
      styleNote: String(styleNote || '').slice(0, 120),
      updatedAt: new Date().toISOString()
    };
    this.save();
    return { ok: true, appearance: this.getPublicForRole(cleanRole) };
  }

  clearRole(role) {
    const cleanRole = sanitizeRole(role);
    if (!cleanRole) return { ok: false, error: 'Invalid character role.' };
    const existing = this.entries[cleanRole];
    if (existing && existing.imageFile) this.removeFileQuietly(existing.imageFile);
    delete this.entries[cleanRole];
    this.save();
    return { ok: true, role: cleanRole };
  }

  readImageBase64(role) {
    const cleanRole = sanitizeRole(role);
    const entry = cleanRole ? this.entries[cleanRole] : null;
    if (!entry || !entry.imageFile || !this.baseDir) return null;
    const full = path.join(this.baseDir, path.basename(entry.imageFile));
    try {
      return {
        dataBase64: fs.readFileSync(full).toString('base64'),
        mimeType: entry.mimeType || 'image/png'
      };
    } catch {
      return null;
    }
  }

  getPublicForRole(role) {
    const cleanRole = sanitizeRole(role);
    const entry = cleanRole ? this.entries[cleanRole] : null;
    if (!entry) return null;
    const img = this.readImageBase64(cleanRole);
    return {
      role: cleanRole,
      mode: entry.mode === 'style' ? 'style' : 'avatar',
      stylePreset: sanitizeStylePreset(entry.stylePreset) || 'spirit',
      originalName: entry.originalName || '',
      palette: entry.palette || null,
      styleNote: entry.styleNote || '',
      dataUrl: img ? `data:${img.mimeType};base64,${img.dataBase64}` : null,
      updatedAt: entry.updatedAt || null
    };
  }

  getPublicMap() {
    const map = {};
    for (const role of VALID_ROLES) {
      const item = this.getPublicForRole(role);
      if (item) map[role] = item;
    }
    return map;
  }

  async extractStylePalette({ role, apiKey, model = 'gemini-3.8-flash', fetchImpl = globalThis.fetch }) {
    const cleanRole = sanitizeRole(role);
    if (!cleanRole) return { ok: false, error: 'Invalid character role.' };
    if (!apiKey || !String(apiKey).trim()) {
      return { ok: false, error: 'Add a Gemini API key in Settings to AI-match creature colors from a reference image.' };
    }
    const img = this.readImageBase64(cleanRole);
    if (!img) return { ok: false, error: 'Upload a reference image first.' };

    const prompt = [
      'Analyze this character reference image and return ONLY valid JSON (no markdown fences) describing a harmonious color palette for a glowing floating sky-spirit creature inspired by it:',
      '{"bodyTop":[r,g,b],"bodyMid":[r,g,b],"bodyBot":[r,g,b],"accent":[r,g,b],"earInner":[r,g,b],"cheek":[r,g,b],"glow":[r,g,b],"styleNote":"short 5-8 word vibe description"}',
      'All RGB values must be integers 0-255.'
    ].join('\n');

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { text: prompt },
              { inlineData: { mimeType: img.mimeType, data: img.dataBase64 } }
            ]
          }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 220 }
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        return { ok: false, error: (payload.error && payload.error.message) || `Gemini HTTP ${response.status}` };
      }
      const rawText = (payload.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('')
        .replace(/```json|```/gi, '')
        .trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return { ok: false, error: 'Could not parse color palette from Gemini.' };
      const parsed = JSON.parse(jsonMatch[0]);
      return this.setPalette(cleanRole, parsed, parsed.styleNote || 'Matched from reference image');
    } catch (err) {
      return { ok: false, error: err.message || 'Style matching failed.' };
    }
  }
}

module.exports = {
  CharacterRefsStore,
  VALID_ROLES,
  VALID_STYLE_PRESETS,
  MAX_IMAGE_BYTES,
  sanitizeRole,
  sanitizeStylePreset,
  sanitizePalette
};
