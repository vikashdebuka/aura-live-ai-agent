'use strict';

const OLLAMA_BASE = 'http://127.0.0.1:11434';

/**
 * Checks if a free local Ollama server is running on the user's PC (zero API key needed!).
 */
async function detectOllama({ fetchImpl = globalThis.fetch, timeoutMs = 1400 } = {}) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(`${OLLAMA_BASE}/api/tags`, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return { available: false, models: [] };
    const data = await res.json().catch(() => ({}));
    const models = Array.isArray(data.models) ? data.models.map((m) => m.name).filter(Boolean) : [];
    return { available: models.length > 0, models };
  } catch {
    return { available: false, models: [] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function askOllama({ prompt, systemPrompt = '', model = '', fetchImpl = globalThis.fetch } = {}) {
  try {
    let targetModel = model;
    if (!targetModel) {
      const info = await detectOllama({ fetchImpl });
      if (!info.available) return { ok: false, error: 'Ollama not running.' };
      targetModel = info.models[0];
    }
    const res = await fetchImpl(`${OLLAMA_BASE}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        system: systemPrompt,
        prompt: String(prompt || '').trim(),
        stream: false
      })
    });
    if (!res.ok) return { ok: false, error: `Ollama HTTP ${res.status}` };
    const data = await res.json().catch(() => ({}));
    const text = String(data.response || '').trim();
    if (!text) return { ok: false, error: 'Empty response from Ollama.' };
    return { ok: true, text, model: targetModel, source: 'ollama' };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Ollama request failed.' };
  }
}

/**
 * Rich zero-API-key factual lookup using Wikipedia REST API (+ Hindi Wikipedia for Hindi!)
 * with DuckDuckGo Instant Answer fallback so Aura answers real questions right away!
 */
async function answerFromWeb({ query, langCode = 'en-IN', fetchImpl = globalThis.fetch } = {}) {
  const clean = String(query || '')
    .replace(/^(?:who is|who was|who are|what is|what was|what are|define|explain|tell me about|batao|kaun hai|kya hai)\s+/i, '')
    .replace(/[?.!]+$/g, '')
    .trim();
  if (!clean) return { ok: false, error: 'Empty question.' };

  const wikiLang = /^hi/i.test(String(langCode || '')) ? 'hi' : 'en';
  try {
    // 1. Wikipedia summary (fast, clean, factual, multilingual!)
    const wikiUrl = `https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean)}`;
    const wikiRes = await fetchImpl(wikiUrl, { headers: { 'User-Agent': 'Aura-Desktop-Assistant/6.0' } });
    if (wikiRes.ok) {
      const data = await wikiRes.json().catch(() => ({}));
      if (data && data.extract) {
        const short = String(data.extract).split(/(?<=[.!?।])\s+/).slice(0, 2).join(' ').trim();
        return {
          ok: true,
          summary: short || data.extract.slice(0, 280),
          title: data.title || clean,
          sourceUrl: (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) || '',
          provider: `${wikiLang}.wikipedia`
        };
      }
    }
  } catch {
    // continue to fallback
  }

  try {
    // 2. DuckDuckGo Instant Answer fallback
    const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(clean)}&format=json&no_html=1&skip_disambig=1`;
    const ddgRes = await fetchImpl(ddgUrl);
    if (ddgRes.ok) {
      const data = await ddgRes.json().catch(() => ({}));
      const txt = data.AbstractText || data.Answer || (Array.isArray(data.RelatedTopics) && data.RelatedTopics[0] && data.RelatedTopics[0].Text) || '';
      if (txt) {
        return {
          ok: true,
          summary: String(txt).slice(0, 300),
          title: data.Heading || clean,
          sourceUrl: data.AbstractURL || '',
          provider: 'duckduckgo'
        };
      }
    }
  } catch {
    // ignore
  }

  return { ok: false, error: `No instant answer found for "${clean}".` };
}

/**
 * Checks whether a string looks like a Gemini API key (classic AIza... or newer AQ... auth keys).
 */
function looksLikeGeminiApiKey(raw) {
  const s = String(raw || '').trim();
  if (/\s/.test(s)) return false;
  if (/^AIza[0-9A-Za-z_-]{32,48}$/.test(s)) return true;
  if (/^AQ\.[0-9A-Za-z._-]{28,}$/.test(s)) return true;
  return false;
}

/**
 * Live-verifies a Gemini API key before saving it during the guided Smart Clipboard Auto-Connect.
 */
async function verifyGeminiKey({ apiKey, fetchImpl = globalThis.fetch } = {}) {
  const clean = String(apiKey || '').trim();
  if (!clean) return { ok: false, error: 'Paste or copy a Gemini API key first.' };
  try {
    const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(clean)}`);
    if (res.ok) return { ok: true, provider: 'gemini' };
    const data = await res.json().catch(() => ({}));
    return { ok: false, error: (data.error && data.error.message) || `Google rejected key (HTTP ${res.status}).` };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Could not reach Google to verify key.' };
  }
}

module.exports = {
  detectOllama,
  askOllama,
  answerFromWeb,
  looksLikeGeminiApiKey,
  verifyGeminiKey
};
