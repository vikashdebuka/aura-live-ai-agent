'use strict';

const DEFAULT_REPO = 'vikashdebuka/aura-live-ai-agent';

function parseSemver(version) {
  const clean = String(version || '').trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null;
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isNewerVersion(latest, current) {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

async function checkForUpdates({ currentVersion, repo = DEFAULT_REPO, fetchImpl = globalThis.fetch } = {}) {
  try {
    const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Aura-Live-AI-Agent' }
    });
    if (res.status === 404) {
      return { ok: true, updateAvailable: false, currentVersion, latestVersion: currentVersion, note: 'No releases published yet.' };
    }
    if (!res.ok) {
      return { ok: false, updateAvailable: false, currentVersion, error: `GitHub returned HTTP ${res.status}.` };
    }
    const data = await res.json();
    const latestVersion = String(data.tag_name || '').replace(/^v/i, '');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const exeAsset = assets.find((a) => /setup.*\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name));
    return {
      ok: true,
      updateAvailable: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      releaseName: data.name || data.tag_name || '',
      releaseUrl: data.html_url || `https://github.com/${repo}/releases`,
      downloadUrl: (exeAsset && exeAsset.browser_download_url) || data.html_url || ''
    };
  } catch (err) {
    return { ok: false, updateAvailable: false, currentVersion, error: err.message || 'Update check failed.' };
  }
}

module.exports = { DEFAULT_REPO, parseSemver, isNewerVersion, checkForUpdates };
