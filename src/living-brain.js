'use strict';

const fs = require('fs');
const path = require('path');
const { evaluateLearningEntry } = require('./ethics-guard');

const MAX_LESSONS = 150;
const MAX_KNOWLEDGE = 120;
const MAX_PLAYBOOKS = 60;

const DEFAULT_TOPICS = ['AI developer tools', 'JavaScript Node.js', 'Electron desktop apps'];

function normalizeKey(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function extractKeywords(text) {
  const stop = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'what', 'when', 'where', 'how', 'you', 'your', 'are', 'was', 'were', 'can', 'will', 'into', 'about', 'just', 'like', 'some', 'make', 'more', 'very', 'please', 'help', 'aura']);
  return [...new Set(
    normalizeKey(text)
      .split(' ')
      .filter((w) => w.length >= 3 && !stop.has(w))
  )];
}

function relevanceScore(queryKeywords, targetText) {
  if (!queryKeywords.length) return 0;
  const hay = normalizeKey(targetText);
  let score = 0;
  for (const kw of queryKeywords) {
    if (hay.includes(kw)) score += 1;
  }
  return score;
}

class LivingBrain {
  constructor(filePath) {
    this.filePath = filePath || null;
    this.data = this.createEmptyState();
    if (this.filePath) this.load();
  }

  createEmptyState() {
    return {
      version: 1,
      lessons: [],
      knowledge: [],
      playbooks: [],
      topicsToTrack: [...DEFAULT_TOPICS],
      stats: {
        totalInteractions: 0,
        lessonsLearned: 0,
        webUpdates: 0,
        ethicsBlocks: 0,
        positiveFeedback: 0,
        negativeFeedback: 0,
        lastWebSyncAt: null
      },
      updatedAt: null
    };
  }

  load() {
    if (!this.filePath) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      const base = this.createEmptyState();
      this.data = {
        ...base,
        ...parsed,
        lessons: Array.isArray(parsed.lessons) ? parsed.lessons.slice(-MAX_LESSONS) : [],
        knowledge: Array.isArray(parsed.knowledge) ? parsed.knowledge.slice(-MAX_KNOWLEDGE) : [],
        playbooks: Array.isArray(parsed.playbooks) ? parsed.playbooks.slice(-MAX_PLAYBOOKS) : [],
        topicsToTrack: Array.isArray(parsed.topicsToTrack) && parsed.topicsToTrack.length
          ? parsed.topicsToTrack.slice(0, 12)
          : [...DEFAULT_TOPICS],
        stats: { ...base.stats, ...(parsed.stats || {}) }
      };
    } catch {
      this.data = this.createEmptyState();
    }
  }

  save() {
    this.data.updatedAt = new Date().toISOString();
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error('Failed to persist living brain:', err);
    }
  }

  recordEthicsBlock() {
    this.data.stats.ethicsBlocks = (this.data.stats.ethicsBlocks || 0) + 1;
    this.save();
  }

  setTopics(topics) {
    const cleaned = (Array.isArray(topics) ? topics : String(topics || '').split(','))
      .map((t) => String(t || '').trim())
      .filter(Boolean)
      .slice(0, 12);
    this.data.topicsToTrack = cleaned.length ? cleaned : [...DEFAULT_TOPICS];
    this.save();
    return this.data.topicsToTrack;
  }

  addLesson({ topic = 'general', lesson, source = 'experience', confidence = 0.75 }) {
    const clean = String(lesson || '').trim();
    if (!clean || clean.length < 4) return { ok: false, error: 'Lesson text is too short.' };

    // Immutable ethics check protects Aura's brain from unsafe/poisoned learning!
    const ethics = evaluateLearningEntry(`${topic} ${clean}`);
    if (!ethics.allowed) {
      this.recordEthicsBlock();
      return { ok: false, blocked: true, error: ethics.reason };
    }

    const key = normalizeKey(clean);
    const existing = this.data.lessons.find((l) => normalizeKey(l.lesson) === key);
    if (existing) {
      existing.confidence = Math.min(1, Number((existing.confidence + 0.08).toFixed(2)));
      existing.hits = (existing.hits || 1) + 1;
      existing.updatedAt = new Date().toISOString();
      this.save();
      return { ok: true, updated: true, entry: existing };
    }

    const entry = {
      id: `lsn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      topic: String(topic || 'general').trim().slice(0, 48),
      lesson: clean.slice(0, 320),
      source,
      confidence: Math.max(0.1, Math.min(1, Number(confidence) || 0.75)),
      hits: 1,
      createdAt: new Date().toISOString()
    };

    this.data.lessons.push(entry);
    if (this.data.lessons.length > MAX_LESSONS) this.data.lessons.shift();
    this.data.stats.lessonsLearned = (this.data.stats.lessonsLearned || 0) + 1;
    this.save();
    return { ok: true, updated: false, entry };
  }

  addKnowledge({ topic, summary, sourceUrl = '' }) {
    const cleanTopic = String(topic || '').trim().slice(0, 80);
    const cleanSummary = String(summary || '').trim().slice(0, 500);
    if (!cleanTopic || !cleanSummary) return { ok: false, error: 'Topic and summary required.' };

    const ethics = evaluateLearningEntry(`${cleanTopic} ${cleanSummary}`);
    if (!ethics.allowed) {
      this.recordEthicsBlock();
      return { ok: false, blocked: true, error: ethics.reason };
    }

    const topicKey = normalizeKey(cleanTopic);
    const existing = this.data.knowledge.find((k) => normalizeKey(k.topic) === topicKey);
    if (existing) {
      existing.summary = cleanSummary;
      existing.sourceUrl = sourceUrl || existing.sourceUrl;
      existing.learnedAt = new Date().toISOString();
      this.save();
      return { ok: true, updated: true, entry: existing };
    }

    const entry = {
      id: `web_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      topic: cleanTopic,
      summary: cleanSummary,
      sourceUrl,
      learnedAt: new Date().toISOString()
    };
    this.data.knowledge.push(entry);
    if (this.data.knowledge.length > MAX_KNOWLEDGE) this.data.knowledge.shift();
    this.data.stats.webUpdates = (this.data.stats.webUpdates || 0) + 1;
    this.data.stats.lastWebSyncAt = entry.learnedAt;
    this.save();
    return { ok: true, updated: false, entry };
  }

  recordPlaybook({ trigger, steps = [] }) {
    const cleanTrigger = String(trigger || '').trim().slice(0, 120);
    const cleanSteps = (Array.isArray(steps) ? steps : []).map((s) => String(s || '').trim()).filter(Boolean).slice(0, 6);
    if (!cleanTrigger || !cleanSteps.length) return null;
    if (!evaluateLearningEntry(cleanTrigger).allowed) return null;

    const key = normalizeKey(cleanTrigger);
    const existing = this.data.playbooks.find((p) => normalizeKey(p.trigger) === key);
    if (existing) {
      existing.successCount = (existing.successCount || 1) + 1;
      existing.steps = cleanSteps;
      this.save();
      return existing;
    }
    const entry = {
      id: `pbk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      trigger: cleanTrigger,
      steps: cleanSteps,
      successCount: 1,
      createdAt: new Date().toISOString()
    };
    this.data.playbooks.push(entry);
    if (this.data.playbooks.length > MAX_PLAYBOOKS) this.data.playbooks.shift();
    this.save();
    return entry;
  }

  learnFromInteraction({ prompt, steps = [] }) {
    this.data.stats.totalInteractions = (this.data.stats.totalInteractions || 0) + 1;
    const raw = String(prompt || '').trim();

    // Auto-detect user corrections & style habits from real-world conversation
    const correctionMatch = raw.match(/\b(?:actually|no,?\s*next time|from now on|always|never forget to|please always|prefer)\s+(.{8,180})/i);
    if (correctionMatch) {
      this.addLesson({
        topic: 'user_preference',
        lesson: correctionMatch[0].trim(),
        source: 'correction',
        confidence: 0.86
      });
    } else if (Array.isArray(steps) && steps.length >= 2) {
      this.recordPlaybook({ trigger: raw, steps });
    } else {
      this.save();
    }
  }

  learnFromFeedback({ prompt = '', rating = 'up', correction = '' }) {
    if (rating === 'up') {
      this.data.stats.positiveFeedback = (this.data.stats.positiveFeedback || 0) + 1;
      if (prompt) {
        this.addLesson({
          topic: 'verified_approach',
          lesson: `User liked Aura's approach for: "${prompt.slice(0, 120)}"`,
          source: 'feedback',
          confidence: 0.9
        });
      }
      this.save();
      return { ok: true, message: 'Thanks! Reinforced that pattern in my brain.' };
    }

    this.data.stats.negativeFeedback = (this.data.stats.negativeFeedback || 0) + 1;
    if (correction && correction.trim()) {
      const saved = this.addLesson({
        topic: 'correction',
        lesson: `When asked "${prompt.slice(0, 80)}": ${correction.trim()}`,
        source: 'correction',
        confidence: 0.95
      });
      if (!saved.ok) return saved;
      return { ok: true, message: 'Got it! Learned your correction so I improve next time.' };
    }
    this.save();
    return { ok: true, message: 'Noted — I will try to do better next time.' };
  }

  async learnFromWeb({ topic, fetchImpl = globalThis.fetch } = {}) {
    const cleanTopic = String(topic || '').trim();
    if (!cleanTopic) return { ok: false, error: 'Provide a topic to learn about.' };

    const ethics = evaluateLearningEntry(cleanTopic);
    if (!ethics.allowed) {
      this.recordEthicsBlock();
      return { ok: false, blocked: true, error: ethics.reason };
    }

    try {
      const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanTopic)}&format=json&no_html=1&skip_disambig=1`;
      const res = await fetchImpl(url);
      if (!res || !res.ok) return { ok: false, error: 'Web source unreachable right now.' };
      const data = await res.json();
      const summary = String(data.AbstractText || data.Answer || '').trim()
        || (Array.isArray(data.RelatedTopics) && data.RelatedTopics.find((t) => t && t.Text)?.Text)
        || '';
      if (!summary) {
        return { ok: false, error: `No concise web summary found for "${cleanTopic}".` };
      }
      const saved = this.addKnowledge({
        topic: cleanTopic,
        summary,
        sourceUrl: data.AbstractURL || ''
      });
      if (!saved.ok) return saved;
      return { ok: true, entry: saved.entry, summary };
    } catch (err) {
      return { ok: false, error: err.message || 'Web learning failed.' };
    }
  }

  async syncTrackedTopics({ fetchImpl = globalThis.fetch } = {}) {
    const learned = [];
    for (const topic of this.data.topicsToTrack.slice(0, 4)) {
      const res = await this.learnFromWeb({ topic, fetchImpl });
      if (res.ok) learned.push(res.entry.topic);
    }
    return { ok: true, updatedTopics: learned, stats: this.getStats() };
  }

  search(query = '') {
    const kws = extractKeywords(query);
    const rank = (items, textFn) => {
      if (!kws.length) return items.slice(-5).reverse();
      return items
        .map((item) => ({ item, score: relevanceScore(kws, textFn(item)) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map((x) => x.item);
    };

    return {
      lessons: rank(this.data.lessons, (l) => `${l.topic} ${l.lesson}`),
      knowledge: rank(this.data.knowledge, (k) => `${k.topic} ${k.summary}`),
      playbooks: rank(this.data.playbooks, (p) => `${p.trigger} ${p.steps.join(' ')}`)
    };
  }

  buildBrainPromptContext(currentQuery = '') {
    const hits = this.search(currentQuery);
    const lines = [];
    if (hits.lessons.length) {
      lines.push(`Learned experience lessons: ${hits.lessons.map((l) => `[${l.topic}] ${l.lesson}`).join(' | ')}`);
    }
    if (hits.knowledge.length) {
      lines.push(`Real-world web knowledge: ${hits.knowledge.map((k) => `${k.topic}: ${k.summary.slice(0, 180)}`).join(' | ')}`);
    }
    if (hits.playbooks.length) {
      lines.push(`Effective past workflows: ${hits.playbooks.slice(0, 2).map((p) => `${p.trigger} -> ${p.steps.join(' -> ')}`).join(' | ')}`);
    }
    return lines.join('\n');
  }

  getStats() {
    return {
      ...this.data.stats,
      lessonCount: this.data.lessons.length,
      knowledgeCount: this.data.knowledge.length,
      playbookCount: this.data.playbooks.length,
      topicsToTrack: [...this.data.topicsToTrack]
    };
  }

  reset() {
    this.data = this.createEmptyState();
    this.save();
  }
}

module.exports = { LivingBrain, DEFAULT_TOPICS, extractKeywords };
