'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const DEFAULT_BRAND_KIT = {
  productName: 'Aura',
  tagline: 'Your AI Desktop Co-Founder & Creative Studio',
  audience: 'Solo founders, indie devs & creators',
  primaryColor: '#38e8ff',
  secondaryColor: '#7c3aed',
  website: 'https://github.com/vikashdebuka/aura-live-ai-agent',
  cta: 'Download Free Today',
  tone: 'bold',
  handles: { x: '', instagram: '', youtube: '', linkedin: '' },
  updatedAt: null
};

class MarketingStudio {
  constructor(baseDir) {
    this.baseDir = baseDir || null;
    this.brandPath = baseDir ? path.join(baseDir, 'brand-kit.json') : null;
    this.outputDir = baseDir ? path.join(baseDir, 'campaigns') : null;
    this.brand = { ...DEFAULT_BRAND_KIT, handles: { ...DEFAULT_BRAND_KIT.handles } };
    if (this.brandPath) this.load();
  }

  load() {
    if (!this.brandPath) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.brandPath, 'utf8'));
      this.brand = {
        ...DEFAULT_BRAND_KIT,
        ...parsed,
        handles: { ...DEFAULT_BRAND_KIT.handles, ...(parsed.handles || {}) }
      };
    } catch {
      this.brand = { ...DEFAULT_BRAND_KIT, handles: { ...DEFAULT_BRAND_KIT.handles } };
    }
  }

  saveBrandKit(partial = {}) {
    this.brand = {
      ...this.brand,
      ...partial,
      handles: { ...this.brand.handles, ...(partial.handles || {}) },
      updatedAt: new Date().toISOString()
    };
    if (this.brandPath) {
      fs.mkdirSync(path.dirname(this.brandPath), { recursive: true });
      const tmp = `${this.brandPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.brand, null, 2), 'utf8');
      fs.renameSync(tmp, this.brandPath);
    }
    return this.getBrandKit();
  }

  getBrandKit() {
    return { ...this.brand, handles: { ...this.brand.handles } };
  }

  buildCampaignKit({ goal = 'Product launch', productName = '', audience = '', platform = 'all', language = 'en' } = {}) {
    const b = this.getBrandKit();
    const name = String(productName || b.productName || 'Your Product').trim();
    const target = String(audience || b.audience || 'builders and creators').trim();
    const tagline = b.tagline || `Build and launch faster with ${name}`;
    const cta = b.cta || 'Try it now';
    const site = b.website || '';
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'campaign'}-${Date.now()}`;

    const isHindi = /^hi/i.test(String(language || ''));
    const hooks = isHindi
      ? [
          `Ab 6 alag AI tools ko bye bolo — ${name} aa gaya hai!`,
          `Dekho kaise ${name} ek hi desktop par coding, marketing aur video sab kar raha hai.`,
          `Solo founders ke liye game-changer: ${name} — ${tagline}.`
        ]
      : [
          `Stop juggling 6 AI subscriptions — meet ${name}.`,
          `Watch ${name} handle coding, marketing, and promo videos right on your desktop.`,
          `Built for ${target}: ${tagline}.`
        ];

    const videoScenes = [
      { durationSec: 3.5, heading: hooks[0], sub: tagline, badge: 'HOOK' },
      { durationSec: 4.5, heading: `Built for ${target}`, sub: goal, badge: 'PROBLEM → SOLUTION' },
      { durationSec: 4.5, heading: 'Voice + Team + Studio', sub: 'Hands-free AI • Specialist Crew • Auto Promos', badge: 'FEATURES' },
      { durationSec: 4.0, heading: cta, sub: site || `${name} — Ready to launch`, badge: 'CTA' }
    ];

    const campaign = {
      id: slug,
      createdAt: new Date().toISOString(),
      productName: name,
      goal,
      platform,
      audience: target,
      brand: b,
      hooks,
      reelScript: videoScenes.map((s, i) => `Scene ${i + 1} (${s.durationSec}s) [${s.badge}]: ${s.heading} — ${s.sub}`).join('\n'),
      videoScenes,
      xThread: [
        `1/ ${hooks[0]}\n\n${tagline}`,
        `2/ Most tools trap you in a browser tab. ${name} works right beside you for ${goal.toLowerCase()}.`,
        `3/ Designed for ${target} who want speed without bloated software.`,
        `4/ ${cta}${site ? ` → ${site}` : ''}`
      ],
      linkedinPost: `${hooks[0]}\n\nWe built ${name} for ${target} — focused on: ${goal}.\n\n✅ ${tagline}\n✅ Faster workflow, fewer subscriptions\n✅ Built to ship and grow\n\n${cta}${site ? `\n\nLink: ${site}` : ''}\n\n#AI #Productivity #Startups #BuildInPublic #Creators`,
      instagramCaption: `${hooks[0]}\n\n${tagline}\nPerfect for ${target}.\n\n👉 ${cta}${site ? ` — link in bio (${site})` : ''}\n\n#AI #Tech #Startup #Reels #CreatorTools #Innovation #BuildInPublic`,
      landingHero: {
        headline: tagline,
        subheadline: `${name} helps ${target} achieve ${goal.toLowerCase()} faster — from one streamlined workspace.`,
        primaryCta: cta
      },
      seo: {
        metaTitle: `${name} — ${tagline}`.slice(0, 62),
        metaDescription: `${name} for ${target}. ${goal}. ${cta}.`.slice(0, 155)
      }
    };

    let savedPath = null;
    if (this.outputDir) {
      fs.mkdirSync(this.outputDir, { recursive: true });
      savedPath = path.join(this.outputDir, `${slug}.json`);
      fs.writeFileSync(savedPath, JSON.stringify(campaign, null, 2), 'utf8');
      const mdPath = path.join(this.outputDir, `${slug}.md`);
      fs.writeFileSync(mdPath, this.formatCampaignMarkdown(campaign), 'utf8');
    }

    return { ok: true, campaign, savedPath };
  }

  formatCampaignMarkdown(c) {
    return [
      `# ${c.productName} — Marketing Campaign Kit`,
      `**Goal:** ${c.goal}  |  **Audience:** ${c.audience}`,
      '',
      '## Viral Hooks',
      ...c.hooks.map((h, i) => `${i + 1}. ${h}`),
      '',
      '## 16s Reel / YouTube Short Script',
      c.reelScript,
      '',
      '## X / Twitter Thread',
      ...c.xThread.map((t) => `${t}\n`),
      '## LinkedIn Post',
      c.linkedinPost,
      '',
      '## Instagram Caption',
      c.instagramCaption,
      '',
      '## Landing Page Hero',
      `- **Headline:** ${c.landingHero.headline}`,
      `- **Subheadline:** ${c.landingHero.subheadline}`,
      `- **CTA:** ${c.landingHero.primaryCta}`,
      '',
      '## SEO Meta',
      `- **Title:** ${c.seo.metaTitle}`,
      `- **Description:** ${c.seo.metaDescription}`
    ].join('\n');
  }

  /**
   * Generates a self-contained animated HTML5 Canvas promo video studio file
   * that renders crisp 9:16 Reels/Shorts (1080x1920) OR 16:9 Launch videos (1920x1080)
   * with kinetic text, Brand Kit gradients, progress bar, and one-click WebM video download!
   * Zero paid API required.
   */
  generatePromoVideoStudio({ title = '', goal = 'Product launch', aspect = '9:16', scenes = null } = {}) {
    const b = this.getBrandKit();
    const product = String(title || b.productName || 'Aura').trim();
    const isVertical = aspect !== '16:9';
    const vw = isVertical ? 540 : 960;
    const vh = isVertical ? 960 : 540;
    const sceneList = Array.isArray(scenes) && scenes.length
      ? scenes
      : this.buildCampaignKit({ goal, productName: product }).campaign.videoScenes;

    const totalSec = sceneList.reduce((acc, s) => acc + (Number(s.durationSec) || 4), 0);
    const esc = (s) => JSON.stringify(String(s || ''));
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${product} — Promo Video Studio</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #070d19; color: #eef8ff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 18px; min-height: 100vh; }
  .bar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; justify-content: center; }
  h1 { font-size: 16px; }
  button { background: linear-gradient(135deg, ${b.primaryColor}, ${b.secondaryColor}); border: none; color: #051320; font-weight: 700; padding: 9px 16px; border-radius: 999px; cursor: pointer; font-size: 13px; }
  button.sec { background: rgba(255,255,255,0.1); color: #eef8ff; }
  canvas { border-radius: 16px; border: 1px solid rgba(255,255,255,0.18); box-shadow: 0 24px 60px rgba(0,0,0,0.55); max-height: 76vh; max-width: 94vw; }
  #status { font-size: 12px; color: #9ec8e8; }
</style>
</head>
<body>
  <div class="bar">
    <h1>🎬 ${product} Promo Studio (${isVertical ? '9:16 Reel/Short' : '16:9 Launch'} • ${totalSec.toFixed(0)}s)</h1>
    <button id="replay" class="sec">▶ Replay</button>
    <button id="export">⬇ Record &amp; Download Video (.webm)</button>
  </div>
  <div id="status">Previewing locally — zero API cost! Add an optional AI B-roll clip API key anytime.</div>
  <canvas id="c" width="${vw}" height="${vh}"></canvas>
<script>
const SCENES = ${JSON.stringify(sceneList)};
const PRIMARY = ${esc(b.primaryColor)};
const SECONDARY = ${esc(b.secondaryColor)};
const PRODUCT = ${esc(product)};
const TOTAL = SCENES.reduce((a, s) => a + (Number(s.durationSec) || 4), 0);
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let startMs = performance.now();

function wrapText(text, maxW, font) {
  ctx.font = font;
  const words = String(text || '').split(/\\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function drawFrame(elapsedSec) {
  const t = elapsedSec % TOTAL;
  let acc = 0, scene = SCENES[0], localT = 0;
  for (const s of SCENES) {
    const d = Number(s.durationSec) || 4;
    if (t < acc + d) { scene = s; localT = (t - acc) / d; break; }
    acc += d;
  }
  const W = canvas.width, H = canvas.height;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#070f20');
  bg.addColorStop(0.55, '#0e1e3d');
  bg.addColorStop(1, '#1a1238');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  // Moving ambient brand orbs
  for (let i = 0; i < 3; i++) {
    const ox = W * (0.25 + 0.5 * Math.sin(elapsedSec * 0.5 + i * 2.1));
    const oy = H * (0.25 + 0.5 * Math.cos(elapsedSec * 0.4 + i * 1.7));
    const rad = Math.min(W, H) * (0.45 + 0.08 * Math.sin(elapsedSec + i));
    const g = ctx.createRadialGradient(ox, oy, 10, ox, oy, rad);
    g.addColorStop(0, i % 2 === 0 ? PRIMARY + '38' : SECONDARY + '38');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ox, oy, rad, 0, Math.PI * 2); ctx.fill();
  }

  // Smooth kinetic pop-in
  const ease = 1 - Math.pow(1 - Math.min(1, localT * 4.2), 3);
  const yShift = (1 - ease) * 32;
  ctx.save(); ctx.globalAlpha = ease;

  // Brand badge
  const pad = Math.round(W * 0.1);
  ctx.fillStyle = PRIMARY + '28';
  ctx.strokeStyle = PRIMARY;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(W / 2 - 110, H * 0.24 + yShift, 220, 38, 19); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PRIMARY; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(scene.badge || PRODUCT.toUpperCase(), W / 2, H * 0.24 + 24 + yShift);

  // Main kinetic headline
  const hLines = wrapText(scene.heading, W - pad * 1.5, '800 ' + Math.round(W * 0.072) + 'px system-ui');
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 ' + Math.round(W * 0.072) + 'px system-ui';
  let hy = H * 0.41 + yShift;
  for (const ln of hLines) { ctx.fillText(ln, W / 2, hy); hy += W * 0.088; }

  // Sub-caption
  const sLines = wrapText(scene.sub, W - pad * 1.8, '500 ' + Math.round(W * 0.036) + 'px system-ui');
  ctx.fillStyle = '#bfe7ff';
  ctx.font = '500 ' + Math.round(W * 0.036) + 'px system-ui';
  let sy = hy + 20;
  for (const ln of sLines) { ctx.fillText(ln, W / 2, sy); sy += W * 0.05; }

  // Product footer watermark
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '700 ' + Math.round(W * 0.032) + 'px system-ui';
  ctx.fillText('✦ ' + PRODUCT, W / 2, H * 0.86);
  ctx.restore();

  // Timeline progress bar
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(pad, H - 40, W - pad * 2, 6);
  ctx.fillStyle = PRIMARY; ctx.fillRect(pad, H - 40, (W - pad * 2) * (t / TOTAL), 6);
}

function loop(now) { drawFrame((now - startMs) / 1000); requestAnimationFrame(loop); }
requestAnimationFrame(loop);

document.getElementById('replay').onclick = () => { startMs = performance.now(); };
document.getElementById('export').onclick = () => {
  if (!canvas.captureStream || !window.MediaRecorder) {
    statusEl.textContent = 'MediaRecorder unavailable — use screen capture to save.';
    return;
  }
  const stream = canvas.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = () => {
    const blob = new Blob(chunks, { type: 'video/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = PRODUCT.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-promo.webm';
    a.click();
    statusEl.textContent = '✅ Downloaded! Upload straight to Reels, Shorts, YouTube, or X.';
  };
  startMs = performance.now();
  rec.start();
  statusEl.textContent = '🔴 Recording ' + TOTAL.toFixed(0) + 's promo video...';
  setTimeout(() => rec.stop(), TOTAL * 1000 + 250);
};
</script>
</body>
</html>`;

    const fileName = `${product.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'aura'}-${isVertical ? 'reel' : 'launch'}-${Date.now()}.html`;
    let studioPath = null;
    if (this.outputDir) {
      fs.mkdirSync(this.outputDir, { recursive: true });
      studioPath = path.join(this.outputDir, fileName);
      fs.writeFileSync(studioPath, html, 'utf8');
    }

    return {
      ok: true,
      product,
      aspect: isVertical ? '9:16' : '16:9',
      durationSec: totalSec,
      sceneCount: sceneList.length,
      studioPath,
      html
    };
  }

  async checkFfmpegInstalled() {
    return new Promise((resolve) => {
      try {
        const proc = spawn('ffmpeg', ['-version'], { stdio: 'ignore' });
        proc.on('error', () => resolve(false));
        proc.on('close', (code) => resolve(code === 0));
      } catch {
        resolve(false);
      }
    });
  }

  /**
   * Optional AI B-roll clip hook (uses the user's own Gemini/Veo API key when enabled).
   * Falls back clearly to local Promo Studio when no key or model access is configured.
   */
  async requestAiVideoClip({ prompt, apiKey, model = 'veo-3.0-generate-001', fetchImpl = globalThis.fetch } = {}) {
    if (!apiKey || !String(apiKey).trim()) {
      return {
        ok: false,
        needsKey: true,
        error: 'No Gemini/Veo API key set. Using the free local Promo Video Studio instead!'
      };
    }
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predictLongRunning?key=${encodeURIComponent(apiKey.trim())}`;
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instances: [{ prompt: String(prompt || '').trim() }], parameters: { aspectRatio: '9:16' } })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: (data.error && data.error.message) || `AI video API returned HTTP ${res.status}. Local Promo Studio is always free!` };
      }
      return { ok: true, operationName: data.name || '', status: 'queued' };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'AI video request failed.' };
    }
  }
}

module.exports = {
  DEFAULT_BRAND_KIT,
  MarketingStudio
};
