'use strict';

/**
 * Encrypts API keys at rest using Electron safeStorage (Windows DPAPI,
 * macOS Keychain, Linux secret store) and falls back cleanly with an honest
 * status label when OS keyring encryption is unavailable.
 */
function maskApiKey(key) {
  const clean = String(key || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

function encodeSecret(plain, safeStorageImpl) {
  const clean = String(plain || '').trim();
  if (!clean) return { stored: '', backend: 'none' };
  try {
    if (safeStorageImpl && typeof safeStorageImpl.isEncryptionAvailable === 'function' && safeStorageImpl.isEncryptionAvailable()) {
      const selected = typeof safeStorageImpl.getSelectedStorageBackend === 'function'
        ? safeStorageImpl.getSelectedStorageBackend()
        : 'os';
      const encrypted = safeStorageImpl.encryptString(clean).toString('base64');
      return {
        stored: `enc:${encrypted}`,
        backend: selected === 'basic_text' ? 'basic_text' : 'os-encrypted'
      };
    }
  } catch {
    // Fall back cleanly below
  }
  return { stored: `raw:${clean}`, backend: 'plaintext-fallback' };
}

function decodeSecret(stored, safeStorageImpl) {
  const raw = String(stored || '');
  if (!raw) return { value: '', backend: 'none', needsResave: false };
  if (raw.startsWith('enc:')) {
    try {
      if (safeStorageImpl && typeof safeStorageImpl.decryptString === 'function') {
        const buf = Buffer.from(raw.slice(4), 'base64');
        const selected = typeof safeStorageImpl.getSelectedStorageBackend === 'function'
          ? safeStorageImpl.getSelectedStorageBackend()
          : 'os';
        return {
          value: safeStorageImpl.decryptString(buf),
          backend: selected === 'basic_text' ? 'basic_text' : 'os-encrypted',
          needsResave: false
        };
      }
    } catch {
      return { value: '', backend: 'decrypt-failed', needsResave: false };
    }
  }
  if (raw.startsWith('raw:')) {
    return { value: raw.slice(4), backend: 'plaintext-fallback', needsResave: true };
  }
  // Legacy plaintext key migration from pre-v4 config.json
  return { value: raw.trim(), backend: 'legacy-plaintext', needsResave: true };
}

module.exports = { maskApiKey, encodeSecret, decodeSecret };
