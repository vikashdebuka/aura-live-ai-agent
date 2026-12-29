'use strict';

const crypto = require('crypto');

// Public key placeholder for Phase 1 offline Ed25519 Pro license verification.
// Replace with your real generated Ed25519 SPKI public key PEM before shipping paid keys!
const DEFAULT_PUBLIC_KEY_PEM = process.env.AURA_LICENSE_PUBKEY || '';

/**
 * Verifies a signed offline license key of format:
 *   AURA1.<base64url(payloadJson)>.<base64url(ed25519Signature)>
 * Zero server bills — runs 100% offline inside the desktop .exe!
 */
function verifyLicenseKey(keyString, publicKeyPem = DEFAULT_PUBLIC_KEY_PEM) {
  const clean = String(keyString || '').trim();
  if (!clean) return { valid: false, tier: 'free', reason: 'No license key entered.' };

  const parts = clean.split('.');
  if (parts.length !== 3 || parts[0] !== 'AURA1') {
    return { valid: false, tier: 'free', reason: 'Invalid license format (expected AURA1.<payload>.<sig>).' };
  }

  if (!publicKeyPem) {
    return { valid: false, tier: 'free', reason: 'License verification key is not configured in this preview build.' };
  }

  try {
    const payloadBuf = Buffer.from(parts[1], 'base64url');
    const sigBuf = Buffer.from(parts[2], 'base64url');
    const ok = crypto.verify(null, payloadBuf, publicKeyPem, sigBuf);
    if (!ok) return { valid: false, tier: 'free', reason: 'Invalid or tampered license signature.' };
    const payload = JSON.parse(payloadBuf.toString('utf8'));
    if (payload.exp && Date.now() > Number(payload.exp)) {
      return { valid: false, tier: 'free', reason: 'License key has expired.' };
    }
    return {
      valid: true,
      tier: payload.tier || 'pro',
      email: payload.email || '',
      issuedAt: payload.iat || null,
      expiresAt: payload.exp || null
    };
  } catch (err) {
    return { valid: false, tier: 'free', reason: err && err.message ? err.message : 'License verification failed.' };
  }
}

/**
 * Helper for signing license keys during checkout/fulfillment (runs only on seller machine/webhook).
 */
function signLicenseKey(payload, privateKeyPem) {
  const body = JSON.stringify({ tier: 'pro', iat: Date.now(), ...payload });
  const payloadB64 = Buffer.from(body, 'utf8').toString('base64url');
  const sigB64 = crypto.sign(null, Buffer.from(body, 'utf8'), privateKeyPem).toString('base64url');
  return `AURA1.${payloadB64}.${sigB64}`;
}

function getLicenseSummary(licenseKey, publicKeyPem = DEFAULT_PUBLIC_KEY_PEM) {
  if (!licenseKey) {
    return {
      tier: 'free-preview',
      proUnlocked: true, // Preview build keeps all studio tools unlocked while testing!
      label: 'Preview Build (All Features Unlocked)',
      email: ''
    };
  }
  const res = verifyLicenseKey(licenseKey, publicKeyPem);
  return {
    tier: res.valid ? res.tier : 'free',
    proUnlocked: res.valid,
    label: res.valid ? `Pro Licensed${res.email ? ` (${res.email})` : ''}` : `Free (${res.reason})`,
    email: res.email || ''
  };
}

module.exports = {
  verifyLicenseKey,
  signLicenseKey,
  getLicenseSummary
};
