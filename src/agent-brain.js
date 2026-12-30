'use strict';

const { getCoreEthicsPrompt, evaluateRequest } = require('./ethics-guard');
const { detectLanguage, buildLanguageInstruction, getLocalizedPhrase } = require('./lang-detect');
const { askOllama, answerFromWeb } = require('./local-ai');
const { getCheekyTimeComment } = require('./mischief-engine');

const DEFAULT_MODEL = 'gemini-3.8-flash';
const DEFAULT_WORKER_MODEL = 'gemini-3.5-flash-lite';
const LEGACY_MODEL_MAP = Object.freeze({
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash-001': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
  'gemini-3.5-flash': 'gemini-3.6-flash',
  'gemini-4-argon': 'gemini-4-carbon'
});
const MAX_HISTORY_TURNS = 12;
const MAX_TOOL_ROUNDS = 10;
const MAX_API_RETRIES = 3;

function normalizeModelId(modelId, fallback = DEFAULT_MODEL) {
  const clean = String(modelId || '').trim();
  if (!clean) return fallback;
  return LEGACY_MODEL_MAP[clean] || clean;
}

const PERSONALITY_PROMPTS = {
  buddy: 'Personality: Playful, warm, curious floating desktop creature buddy. Concise (1 to 3 short spoken sentences), encouraging, never spammy.',
  jarvis: 'Personality: Calm, razor-sharp Jarvis AI engineer. Composed, ultra-concise (1 to 2 crisp spoken sentences), direct and efficient.',
  coach: 'Personality: Motivating Focus Coach & coding mentor. Energetic, celebrates completed tasks and Pomodoros, action-oriented.'
};

const JOKES = [
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'I asked my computer for a break, and it said, sorry, I only do bytes.',
  'Why did the little desktop sprite cross the screen? To wave at the other window.',
  'There are 10 types of people in the world: those who understand binary, and those who do not.'
];

function parseTimerRequest(text) {
  if (/\bpomodoro\b/i.test(text)) {
    return { durationMs: 25 * 60 * 1000, durationSeconds: 1500, label: '25-minute Pomodoro', kind: 'pomodoro' };
  }
  const match = text.match(/\b(?:set|start|create)\s+(?:a\s+)?(?:(focus|break|reminder|timer)\s+)?(?:for\s+)?(\d+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/i);
  if (!match) return null;
  const amount = Number.parseInt(match[2], 10);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 7200) return null;
  const unit = match[3].toLowerCase();
  const mult = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
  const durationSeconds = Math.min(7200, amount * mult);
  const unitWord = mult === 3600 ? 'hour' : mult === 60 ? 'minute' : 'second';
  const label = `${amount} ${unitWord}${amount === 1 ? '' : 's'}`;
  const kind = match[1] ? (match[1].toLowerCase() === 'focus' ? 'pomodoro' : match[1].toLowerCase()) : 'timer';
  return { durationMs: durationSeconds * 1000, durationSeconds, label, kind };
}

function trySafeArithmetic(text) {
  const cleaned = text
    .toLowerCase()
    .replace(/what(?:'s| is)\s+/i, '')
    .replace(/calculate\s+/i, '')
    .replace(/times|multiplied by|x|×/g, '*')
    .replace(/divided by|over/g, '/')
    .replace(/plus/g, '+')
    .replace(/minus/g, '-')
    .replace(/[?=]/g, '')
    .trim();

  if (!/^[\d\s+\-*/().]+$/.test(cleaned) || !/[+\-*/]/.test(cleaned)) {
    return null;
  }

  try {
    const result = Function(`"use strict"; return (${cleaned});`)();
    if (typeof result === 'number' && Number.isFinite(result)) {
      const formatted = Number.isInteger(result) ? String(result) : result.toFixed(4).replace(/\.?0+$/, '');
      return `${cleaned} equals ${formatted}.`;
    }
  } catch {
    return null;
  }
  return null;
}

class AgentBrain {
  constructor(options = {}) {
    this.apiKey = options.apiKey || '';
    this.model = normalizeModelId(options.model, DEFAULT_MODEL);
    this.personality = PERSONALITY_PROMPTS[options.personality] ? options.personality : 'buddy';
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.skills = options.skills || null;
    this.memory = options.memory || null;
    this.livingBrain = options.livingBrain || null;
    this.auditLog = options.auditLog || null;
    this.getWorkspaceDir = options.getWorkspaceDir || (() => '');
    this.onStep = options.onStep || (() => {});
    this.onUsage = options.onUsage || (() => {});
    this.agentName = options.agentName || 'Aura';
    this.isWorker = Boolean(options.isWorker);
    this.aborted = false;
    this.activeController = null;
    this.history = [];
    this.jokeIndex = 0;
  }

  configure({ apiKey, model, personality }) {
    if (typeof apiKey === 'string') this.apiKey = apiKey.trim();
    if (typeof model === 'string' && model.trim()) this.model = normalizeModelId(model, DEFAULT_MODEL);
    if (typeof personality === 'string' && PERSONALITY_PROMPTS[personality]) this.personality = personality;
  }

  abort() {
    this.aborted = true;
    if (this.activeController) {
      try {
        this.activeController.abort();
      } catch {
        // ignore
      }
      this.activeController = null;
    }
    if (this.auditLog) {
      this.auditLog.record({ actor: this.agentName, role: this.isWorker ? 'worker' : 'boss', event: 'abort', status: 'stopped', detail: 'Stopped by user' });
    }
  }

  getActiveApiKey() {
    return this.apiKey || (process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.trim() : '');
  }

  buildSystemInstruction(currentQuery = '') {
    const ws = this.getWorkspaceDir();
    const brainContext = this.livingBrain ? this.livingBrain.buildBrainPromptContext(currentQuery) : '';
    const ethics = getCoreEthicsPrompt();
    const langInfo = currentQuery ? detectLanguage(currentQuery) : (this.lastLangInfo || detectLanguage(''));
    const langRule = buildLanguageInstruction(langInfo);

    if (this.isWorker) {
      return [
        ethics,
        langRule,
        `You are ${this.agentName}, a specialized helper creature reporting directly to Aura (the Boss).`,
        'Use only your assigned tools carefully, keep updates crisp, and return clear findings to Aura.',
        ws ? `Active workspace directory: ${ws}` : '',
        brainContext
      ].filter(Boolean).join('\n\n');
    }

    const parts = [
      ethics,
      langRule,
      'You are Aura, an everyday voice AI Assistant (like Alexa/Google Assistant), a Marketing & Promo Video Studio, AND the BOSS of an autonomous AI creature team floating directly on the user\'s desktop with no app background.',
      PERSONALITY_PROMPTS[this.personality] || PERSONALITY_PROMPTS.buddy,
      'Act like a truly helpful, sharp real-world assistant: answer directly, take action with tools immediately instead of merely describing them, and keep spoken answers crisp, warm, and natural.',
      'Everyday AI Assistant tools: get_weather, get_news, manage_list (shopping & to-do lists), convert_units_or_currency, manage_alarm (persistent alarms), run_routine (morning briefing, night, focus, system status), play_media_query (YouTube/Spotify/YouTube Music), open_app_or_url, control_media_volume, set_timer_or_reminder, remember_fact, recall_memory, forget_fact, and web_search.',
      'Marketing & Promo Video Studio tools (with Nova, the Growth creature): save_brand_kit, create_marketing_campaign, generate_promo_video.',
      'You have your own persistent Self-Learning Brain (learn_from_web, record_lesson, inspect_brain) that improves from real-world experience and web knowledge without needing code updates.',
      'For multi-part or parallel tasks, you can hire specialized mini-creatures beside you using hire_agent (roles: coder, researcher, tester, vision, scribe, marketer), then collect_team_results to synthesize one final crisp answer for the user, and dismiss_agent when finished.',
      'You also have full autonomous coding tools: list_directory, search_code, read_file, write_file, edit_file, undo_last_edit, run_terminal_command, web_fetch_url, look_at_screen, search_local_files, read_clipboard, write_clipboard, and switch_personality.',
      ws ? `Active workspace directory: ${ws}` : 'No workspace folder is currently selected; ask the user to pick one in Settings before editing project files.',
      'Be crisp and natural when speaking aloud — avoid markdown clutter unless code is requested.'
    ];
    if (this.memory) {
      const memSummary = this.memory.buildSummaryPrompt();
      if (memSummary) parts.push(`Long-term memory context: ${memSummary}`);
    }
    if (brainContext) parts.push(brainContext);
    return parts.join('\n\n');
  }

  reset() {
    this.history = [];
  }

  trimHistory() {
    const maxMessages = MAX_HISTORY_TURNS * 2;
    if (this.history.length > maxMessages) {
      this.history = this.history.slice(this.history.length - maxMessages);
    }
  }

  recordTurn(userText, modelText) {
    this.history.push({ role: 'user', parts: [{ text: userText }] });
    this.history.push({ role: 'model', parts: [{ text: modelText }] });
    this.trimHistory();
  }

  async respond(userText) {
    this.aborted = false;
    const prompt = String(userText || '').trim();
    const detectedLang = detectLanguage(prompt);
    this.lastLangInfo = detectedLang;
    const langMeta = { code: detectedLang.code, name: detectedLang.name, native: detectedLang.native };
    if (!prompt) {
      return {
        text: 'I am right here. What would you like me to do?',
        source: 'local',
        skill: null,
        steps: [],
        action: null,
        actions: [],
        model: this.model,
        personality: this.personality,
        detectedLang: langMeta
      };
    }

    // Immutable Core Ethics front gate — runs BEFORE Gemini or any tool!
    const ethics = evaluateRequest(prompt);
    if (!ethics.allowed) {
      if (this.livingBrain) this.livingBrain.recordEthicsBlock();
      if (this.auditLog) {
        this.auditLog.record({ actor: this.agentName, event: 'ethics_block', status: 'blocked', detail: ethics.category });
      }
      return {
        text: ethics.reason,
        source: 'ethics',
        skill: 'Core Ethics',
        steps: [`Blocked: ${ethics.category}`],
        action: null,
        actions: [],
        model: this.model,
        personality: this.personality,
        detectedLang: langMeta
      };
    }

    const apiKey = this.getActiveApiKey();
    if (!apiKey) {
      const demoReply = await this.respondDemo(prompt, detectedLang);
      demoReply.detectedLang = langMeta;
      if (this.livingBrain && demoReply.source !== 'ethics') {
        this.livingBrain.learnFromInteraction({ prompt, steps: demoReply.steps || [] });
      }
      return demoReply;
    }

    try {
      const liveReply = await this.callGeminiWithTools(prompt, apiKey);
      liveReply.detectedLang = langMeta;
      const lowerP = prompt.toLowerCase();
      liveReply.actions = Array.isArray(liveReply.actions) ? liveReply.actions : [];
      if (/\b(time|samay|waqt|kitne baje|समय|वक्त|कितने बजे|heure|hora|zeit)\b/i.test(prompt) && !liveReply.actions.some((a) => a.type === 'mischief')) {
        liveReply.actions.push({ type: 'mischief', kind: 'clock_bonk' });
      } else if (/\b(mute|volume down|quieter|chup|awaz kam)\b/i.test(lowerP)) {
        liveReply.actions.push({ type: 'mischief', kind: 'mute_tantrum' });
      } else if (/\b(hide|peek|where are you|chup ja|kahan ho)\b/i.test(lowerP)) {
        liveReply.actions.push({ type: 'mischief', kind: 'edge_peek' });
      } else if (/^(?:open|launch|go to)\s+/i.test(prompt)) {
        liveReply.actions.push({ type: 'mischief', kind: 'app_escort' });
      }
      if (this.livingBrain && liveReply.source !== 'error' && liveReply.source !== 'stopped') {
        this.livingBrain.learnFromInteraction({ prompt, steps: liveReply.steps || [] });
      }
      return liveReply;
    } catch (error) {
      if (this.aborted) {
        return {
          text: 'Stopped! Standing by whenever you are ready.',
          source: 'stopped',
          skill: 'Stopped',
          steps: ['Stopped by user'],
          action: null,
          actions: [],
          model: this.model,
          personality: this.personality
        };
      }
      const message = error && error.message ? error.message : 'Unable to reach Gemini right now.';
      return {
        text: `${message} Switching to demo response so you can keep testing.`,
        source: 'error',
        skill: null,
        steps: [],
        action: null,
        actions: [],
        model: this.model,
        personality: this.personality,
        error: message
      };
    }
  }

  async callGeminiRaw(contents, apiKey, includeTools = true, currentQuery = '') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      systemInstruction: {
        parts: [{ text: this.buildSystemInstruction(currentQuery) }]
      },
      contents,
      generationConfig: {
        temperature: this.personality === 'jarvis' ? 0.25 : 0.65,
        maxOutputTokens: 1024
      }
    };

    if (includeTools && this.skills && Array.isArray(this.skills.declarations) && this.skills.declarations.length) {
      body.tools = [{ functionDeclarations: this.skills.declarations }];
    }

    let lastError = null;
    for (let attempt = 0; attempt < MAX_API_RETRIES; attempt++) {
      if (this.aborted) throw new Error('Stopped by user.');
      const controller = new AbortController();
      this.activeController = controller;
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await this.fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        const payload = await response.json().catch(() => ({}));

        if (!response.ok) {
          const retryable = response.status === 429 || response.status === 500 || response.status === 503;
          const apiMessage = payload && payload.error && payload.error.message
            ? payload.error.message
            : `Gemini returned HTTP ${response.status}.`;
          lastError = new Error(apiMessage);
          if (retryable && attempt < MAX_API_RETRIES - 1 && !this.aborted) {
            const retryAfterHeader = response.headers && typeof response.headers.get === 'function'
              ? Number(response.headers.get('retry-after'))
              : 0;
            const backoffMs = retryAfterHeader > 0
              ? Math.min(5000, retryAfterHeader * 1000)
              : Math.min(4000, 350 * Math.pow(2, attempt) + Math.floor(Math.random() * 180));
            this.onStep(`Retrying Gemini (${response.status})...`);
            await new Promise((r) => setTimeout(r, backoffMs));
            continue;
          }
          throw lastError;
        }

        if (payload && payload.usageMetadata) {
          this.onUsage({
            promptTokens: payload.usageMetadata.promptTokenCount || 0,
            outputTokens: payload.usageMetadata.candidatesTokenCount || 0,
            totalTokens: payload.usageMetadata.totalTokenCount || 0
          }, this.agentName);
        }
        return payload;
      } catch (err) {
        if (this.aborted) throw new Error('Stopped by user.');
        if (err && err.name === 'AbortError') {
          lastError = new Error('Gemini took too long to respond.');
          throw lastError;
        }
        lastError = err;
        if (attempt < MAX_API_RETRIES - 1 && !/HTTP 40[0134]/i.test(String(err.message || ''))) {
          await new Promise((r) => setTimeout(r, 300 * Math.pow(2, attempt)));
          continue;
        }
        throw err;
      } finally {
        clearTimeout(timeout);
        if (this.activeController === controller) this.activeController = null;
      }
    }
    throw lastError || new Error('Gemini request failed.');
  }

  async callGeminiWithTools(prompt, apiKey) {
    const contents = [...this.history, { role: 'user', parts: [{ text: prompt }] }];
    const actions = [];
    const steps = [];
    let lastSkill = null;
    let finalText = '';

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const payload = await this.callGeminiRaw(contents, apiKey, Boolean(this.skills), prompt);
      const candidate = payload && payload.candidates && payload.candidates[0];
      const parts = (candidate && candidate.content && candidate.content.parts) || [];

      const functionCalls = parts.filter((p) => p && p.functionCall && p.functionCall.name);
      if (!functionCalls.length || !this.skills) {
        finalText = parts
          .map((p) => (p && typeof p.text === 'string' ? p.text : ''))
          .join(' ')
          .replace(/[*_`#]+/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        break;
      }

      contents.push({ role: 'model', parts });
      const responseParts = [];
      const imageParts = [];
      let pausedForApproval = false;

      for (const callPart of functionCalls) {
        const { name, args } = callPart.functionCall;
        const exec = await this.skills.execute(name, args || {});
        if (exec.skill) lastSkill = exec.skill;
        if (exec.step) {
          steps.push(exec.step);
          this.onStep(exec.step);
        }
        if (exec.action) {
          actions.push(exec.action);
          if (exec.action.type === 'personality') this.personality = exec.action.mode;
          if (exec.action.type === 'approval_required') pausedForApproval = true;
        }
        responseParts.push({
          functionResponse: {
            name,
            response: exec.result || { ok: true }
          }
        });
        if (exec.imageBase64) {
          imageParts.push({
            inlineData: {
              mimeType: exec.mimeType || 'image/png',
              data: exec.imageBase64
            }
          });
        }
      }

      contents.push({ role: 'user', parts: [...responseParts, ...imageParts] });

      // Pause cleanly when waiting for explicit user approval on a write or shell action.
      if (pausedForApproval) {
        const pending = actions.find((a) => a.type === 'approval_required');
        finalText = pending && pending.kind === 'file_write'
          ? `Ready to update ${pending.displayPath}. Please approve or cancel above.`
          : 'Please approve or cancel the command card above before I run it.';
        break;
      }
    }

    if (!finalText) {
      if (actions.some((a) => a.type === 'approval_required')) {
        finalText = 'Please approve or cancel the pending action above.';
      } else if (actions.some((a) => a.type === 'timer')) {
        finalText = 'Timer started on your screen!';
      } else {
        throw new Error('Gemini returned an empty response.');
      }
    }

    this.recordTurn(prompt, finalText);
    return {
      text: finalText,
      source: 'gemini',
      skill: lastSkill,
      steps,
      action: actions[actions.length - 1] || null,
      actions,
      model: this.model,
      personality: this.personality
    };
  }

  async respondDemo(prompt, detectedLang = null) {
    const langInfo = detectedLang || detectLanguage(prompt);
    const lower = prompt.toLowerCase();
    const actions = [];
    const steps = [];
    let skill = null;
    let text = '';

    // 00. Marketing & Promo Video Studio (Nova)
    if (/\b(?:promo\s+video|make\s+a\s+video|create\s+a\s+video|make\s+a\s+reel|create\s+a\s+reel|launch\s+video|video\s+banao|reel\s+banao)\b/i.test(prompt) && this.skills) {
      const aspect = /\b(?:16:9|youtube|landscape|widescreen)\b/i.test(lower) ? '16:9' : '9:16';
      const titleMatch = prompt.match(/\bfor\s+([A-Za-z0-9][A-Za-z0-9\s.'-]{1,36})/i);
      const res = await this.skills.execute('generate_promo_video', {
        title: titleMatch ? titleMatch[1].trim() : undefined,
        goal: prompt,
        aspect
      });
      skill = res.skill || 'Video Studio';
      if (res.step) steps.push(res.step);
      if (res.action) actions.push(res.action);
      text = res.result.summary || res.result.error;
    } else if (/\b(?:marketing\s+campaign|launch\s+kit|marketing\s+plan|promo\s+copy|ad\s+copy|marketing\s+karo|campaign\s+banao)\b/i.test(prompt) && this.skills) {
      const titleMatch = prompt.match(/\bfor\s+([A-Za-z0-9][A-Za-z0-9\s.'-]{1,36})/i);
      const res = await this.skills.execute('create_marketing_campaign', {
        goal: prompt,
        productName: titleMatch ? titleMatch[1].trim() : '',
        language: langInfo.code
      });
      skill = res.skill || 'Marketing';
      if (res.step) steps.push(res.step);
      if (res.action) actions.push(res.action);
      text = res.result.summary || res.result.error;
    } else
    // 0a. Self-Learning Brain Demo Commands
    if (/^(?:learn\s+about|study|update\s+brain\s+on)\s+(.+)/i.test(prompt) && this.skills) {
      const topic = prompt.match(/^(?:learn\s+about|study|update\s+brain\s+on)\s+(.+)/i)[1].replace(/[.!?]+$/, '').trim();
      const res = await this.skills.execute('learn_from_web', { topic });
      skill = res.skill || 'Web Learning';
      if (res.step) steps.push(res.step);
      text = res.result.ok
        ? `Learned something new about ${topic}: ${res.result.summary.slice(0, 180)}`
        : (res.result.error || 'Could not learn from the web right now.');
    } else if (/\bwhat have you learned\b|\bbrain stats\b|\binspect brain\b|\bmy brain\b/.test(lower) && this.skills) {
      const res = await this.skills.execute('inspect_brain', {});
      skill = 'Brain';
      const st = res.result.stats || {};
      text = `My living brain holds ${st.lessonCount || 0} experience lesson(s), ${st.knowledgeCount || 0} web knowledge note(s), and ${st.playbookCount || 0} playbook(s). Core Ethics blocked ${st.ethicsBlocks || 0} unsafe request(s).`;
    } else
    // 0b. Creature Team hiring, status, dismiss, and Undo in Demo Mode
    if (/\bhire\b/i.test(prompt) && this.skills) {
      const roles = [];
      if (/research/i.test(lower)) roles.push('researcher');
      if (/coder|dev|engineer|builder/i.test(lower)) roles.push('coder');
      if (/test|qa|debug/i.test(lower)) roles.push('tester');
      if (/vision|design|ui/i.test(lower)) roles.push('vision');
      if (/scribe|writer|doc/i.test(lower)) roles.push('scribe');
      if (/market|growth|promo|social|video|reel|nova|brand/i.test(lower)) roles.push('marketer');
      if (!roles.length) roles.push('coder');
      skill = 'Team';
      const hiredNames = [];
      for (const role of roles.slice(0, 3)) {
        const res = await this.skills.execute('hire_agent', { role, task: prompt });
        if (res.step) steps.push(res.step);
        if (res.action) actions.push(res.action);
        if (res.result && res.result.ok) hiredNames.push(`${res.result.worker.name} (${res.result.worker.roleLabel})`);
      }
      text = hiredNames.length
        ? `Team assembled! I hired ${hiredNames.join(' and ')} to work right beside me.`
        : 'Team is already full — dismiss a helper first.';
    } else if (/\bteam status\b|\bwho(?:'s| is) on (?:the|my) team\b|\blist team\b/.test(lower) && this.skills) {
      skill = 'Team';
      const res = await this.skills.execute('list_team', {});
      text = res.result.count > 0
        ? `Active team (${res.result.count}): ${res.result.workers.map((w) => `${w.name} (${w.roleLabel}: ${w.status})`).join(', ')}.`
        : 'No helper creatures active right now. Say "hire a researcher and coder" anytime!';
    } else if (/\bdismiss\s+(?:the\s+)?(?:team|all|helpers?)\b/.test(lower) && this.skills) {
      skill = 'Team';
      const res = await this.skills.execute('dismiss_agent', { agentId: 'all' });
      text = `Dismissed ${(res.result.dismissed || []).length} helper creature(s) back into Aura.`;
    } else if (/^undo\b|\bundo last edit\b/.test(lower) && this.skills) {
      skill = 'Undo';
      const res = await this.skills.execute('undo_last_edit', {});
      if (res.step) steps.push(res.step);
      text = res.result.ok ? `Undid my last change to ${res.result.restored}!` : res.result.error;
    }
    // 0c. Everyday AI Assistant (Alexa / Google Assistant style) — works out of the box!
    else if (/\b(?:morning briefing|daily briefing|start my day)\b|^good morning\b/i.test(prompt.trim()) && this.skills) {
      const res = await this.skills.execute('run_routine', { routine: 'morning' });
      skill = res.skill || 'Daily Briefing';
      if (res.step) steps.push(res.step);
      text = res.result.summary || 'Good morning! Ready when you are.';
    } else if (/^good night\b|\bnight routine\b|\bbedtime routine\b/i.test(prompt.trim()) && this.skills) {
      const res = await this.skills.execute('run_routine', { routine: 'night' });
      skill = res.skill || 'Night Routine';
      if (res.step) steps.push(res.step);
      if (res.action) actions.push(res.action);
      text = res.result.summary || 'Good night!';
    } else if (/\bfocus routine\b|\bstart focus mode\b|\bdeep work mode\b/i.test(lower) && this.skills) {
      const res = await this.skills.execute('run_routine', { routine: 'focus' });
      skill = res.skill || 'Focus Routine';
      if (res.step) steps.push(res.step);
      if (res.action) actions.push(res.action);
      text = res.result.summary || 'Focus routine started!';
    } else if (/\bsystem status\b|\bpc status\b|\bmemory usage\b|\bram usage\b/i.test(lower) && this.skills) {
      const res = await this.skills.execute('run_routine', { routine: 'status' });
      skill = res.skill || 'System Status';
      if (res.step) steps.push(res.step);
      text = res.result.summary || 'System is running smoothly.';
    } else if (/\bweather\b|\btemperature\b|\bforecast\b/i.test(lower) && this.skills) {
      const cityMatch = prompt.match(/\b(?:in|for|at)\s+([A-Za-z][A-Za-z\s.'-]{1,40}?)(?:[?.!]|$|\s+today|\s+now)/i);
      const city = cityMatch ? cityMatch[1].trim() : '';
      const res = await this.skills.execute('get_weather', { city });
      skill = res.skill || 'Weather';
      if (res.step) steps.push(res.step);
      text = res.result.ok ? res.result.summary : res.result.error;
    } else if (/\b(?:news|headlines)\b/i.test(lower) && this.skills) {
      const topicMatch = lower.match(/\b(tech|technology|world|india|business|sports|science|entertainment|health)\s+(?:news|headlines)\b/);
      const topic = topicMatch ? topicMatch[1] : 'top';
      const res = await this.skills.execute('get_news', { topic, limit: 4 });
      skill = res.skill || 'News';
      if (res.step) steps.push(res.step);
      text = res.result.ok ? res.result.summary : res.result.error;
    } else if (/\badd\s+(.+?)\s+to\s+(?:my\s+)?(shopping|grocery|groceries|to-?do|task)s?\s*(?:list)?\b/i.test(prompt) && this.skills) {
      const m = prompt.match(/\badd\s+(.+?)\s+to\s+(?:my\s+)?(shopping|grocery|groceries|to-?do|task)s?\s*(?:list)?\b/i);
      const res = await this.skills.execute('manage_list', { list: m[2], action: 'add', item: m[1].trim() });
      skill = res.skill || 'Lists';
      if (res.step) steps.push(res.step);
      text = res.result.summary || res.result.error;
    } else if (/\b(?:remove|delete|check off|cross off)\s+(.+?)\s+from\s+(?:my\s+)?(shopping|grocery|groceries|to-?do|task)s?\s*(?:list)?\b/i.test(prompt) && this.skills) {
      const m = prompt.match(/\b(?:remove|delete|check off|cross off)\s+(.+?)\s+from\s+(?:my\s+)?(shopping|grocery|groceries|to-?do|task)s?\s*(?:list)?\b/i);
      const res = await this.skills.execute('manage_list', { list: m[2], action: 'remove', item: m[1].trim() });
      skill = res.skill || 'Lists';
      if (res.step) steps.push(res.step);
      text = res.result.summary || res.result.error;
    } else if (/\bclear\s+(?:my\s+)?(shopping|grocery|groceries|to-?do|task)s?\s*(?:list)?\b/i.test(lower) && this.skills) {
      const m = lower.match(/\bclear\s+(?:my\s+)?(shopping|grocery|groceries|to-?do|task)s?\s*(?:list)?\b/i);
      const res = await this.skills.execute('manage_list', { list: m[1], action: 'clear' });
      skill = res.skill || 'Lists';
      if (res.step) steps.push(res.step);
      text = res.result.summary || res.result.error;
    } else if (/\b(shopping|grocery|groceries|to-?do|task)s?\s+list\b/i.test(lower) && this.skills) {
      const m = lower.match(/\b(shopping|grocery|groceries|to-?do|task)s?\s+list\b/i);
      const res = await this.skills.execute('manage_list', { list: m[1], action: 'view' });
      skill = res.skill || 'Lists';
      if (res.step) steps.push(res.step);
      text = res.result.summary || res.result.error;
    } else if (/\b(?:set|create|wake me up)\b.*\balarm\b|\bwake me up at\b/i.test(lower) && this.skills) {
      const timeMatch = prompt.match(/\b(?:at|for)\s+(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)/i);
      const res = await this.skills.execute('manage_alarm', { action: 'set', time: timeMatch ? timeMatch[1] : prompt });
      skill = res.skill || 'Alarm';
      if (res.step) steps.push(res.step);
      if (res.action) actions.push(res.action);
      text = res.result.ok ? res.result.summary : res.result.error;
    } else if (/\b(?:cancel|delete|remove|turn off)\s+(?:my\s+|the\s+|all\s+)?alarms?\b/i.test(lower) && this.skills) {
      const res = await this.skills.execute('manage_alarm', { action: 'cancel', label: 'all' });
      skill = res.skill || 'Alarm';
      if (res.step) steps.push(res.step);
      if (res.action) actions.push(res.action);
      text = res.result.summary;
    } else if (/\b(?:my alarms|show alarms|list alarms|check alarms)\b/i.test(lower) && this.skills) {
      const res = await this.skills.execute('manage_alarm', { action: 'list' });
      skill = res.skill || 'Alarm';
      text = res.result.summary;
    } else if (/\b(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*([°a-z₹$€£¥]+)\s+(?:to|in|into)\s+([°a-z₹$€£¥]+)\b/i.test(prompt) && this.skills && /\bconvert\b|\b(usd|inr|eur|gbp|jpy|km|mi|miles|kg|lb|lbs|cm|ft|in|°?c|°?f|celsius|fahrenheit|gb|mb|tb|l|gal)\b/i.test(lower)) {
      const m = prompt.match(/\b(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*([°a-z₹$€£¥]+)\s+(?:to|in|into)\s+([°a-z₹$€£¥]+)\b/i);
      const res = await this.skills.execute('convert_units_or_currency', { amount: Number(m[1]), from: m[2], to: m[3] });
      skill = res.skill || 'Converter';
      if (res.step) steps.push(res.step);
      text = res.result.ok ? res.result.summary : res.result.error;
    } else if (/^play\s+(.+)/i.test(prompt) && !/\bplay pause\b|\bplay music\b/i.test(lower) && this.skills) {
      const rawPlay = prompt.match(/^play\s+(.+)/i)[1].replace(/[.!?]+$/, '').trim();
      const platMatch = rawPlay.match(/(.+?)\s+on\s+(spotify|youtube music|youtube)$/i);
      const query = platMatch ? platMatch[1].trim() : rawPlay;
      const platform = platMatch ? platMatch[2].toLowerCase().replace(/\s+/g, '_') : 'youtube';
      const res = await this.skills.execute('play_media_query', { query, platform });
      skill = res.skill || 'Media Play';
      if (res.step) steps.push(res.step);
      if (res.action) actions.push(res.action);
      text = res.result.ok ? res.result.summary : res.result.error;
    }
    // 1. Coding Agent Demo Commands (work inside active workspace even without API key!)
    else if (/^(?:list|show)\s+(?:workspace|project|directory|folder|files?)$/i.test(prompt.trim()) && this.skills) {
      skill = 'Workspace';
      const res = await this.skills.execute('list_directory', { maxDepth: 2 });
      if (res.step) steps.push(res.step);
      text = res.result.ok
        ? `Your workspace has ${res.result.count} items: ${res.result.entries.slice(0, 8).join(', ')}.`
        : res.result.error;
    } else if (/^search\s+code\s+(?:for\s+)?(.+)/i.test(prompt) && this.skills) {
      const q = prompt.match(/^search\s+code\s+(?:for\s+)?(.+)/i)[1].trim();
      skill = 'Code Search';
      const res = await this.skills.execute('search_code', { query: q });
      if (res.step) steps.push(res.step);
      text = res.result.ok && res.result.count > 0
        ? `Found ${res.result.count} code match(es): ${res.result.matches.slice(0, 3).map((m) => `${m.file}:${m.line}`).join(', ')}.`
        : (res.result.error || `No code matches for "${q}".`);
    } else if (/^read\s+(?:file\s+)?([^\s]+)$/i.test(prompt) && this.skills && !/\bscreen\b/i.test(lower)) {
      const fp = prompt.match(/^read\s+(?:file\s+)?([^\s]+)$/i)[1].trim();
      skill = 'Read File';
      const res = await this.skills.execute('read_file', { filePath: fp, startLine: 1, endLine: 25 });
      if (res.step) steps.push(res.step);
      text = res.result.ok
        ? `Read ${res.result.totalLines} lines of ${fp}. First lines loaded — add your Gemini API key for full AI analysis & edits!`
        : res.result.error;
    }
    // 2. Personality switching
    else if (/\b(?:switch|change|set)\s+(?:to\s+)?(buddy|playful|jarvis|calm|coach|focus)\s*(?:mode|personality)?\b/.test(lower)) {
      const raw = lower.match(/\b(?:switch|change|set)\s+(?:to\s+)?(buddy|playful|jarvis|calm|coach|focus)\s*(?:mode|personality)?\b/)[1];
      const next = raw === 'playful' ? 'buddy' : raw === 'calm' ? 'jarvis' : raw === 'focus' ? 'coach' : raw;
      this.personality = next;
      skill = 'Personality';
      actions.push({ type: 'personality', mode: next });
      if (this.skills) await this.skills.execute('switch_personality', { mode: next });
      text = next === 'jarvis'
        ? 'Jarvis mode engaged. Standing by for engineering directives.'
        : next === 'coach'
          ? 'Focus Coach mode ready! Let us crush your next coding sprint.'
          : 'Playful buddy mode is back! Ready when you are.';
    }
    // 3. Timer / Pomodoro / Reminder
    else if (parseTimerRequest(prompt)) {
      const t = parseTimerRequest(prompt);
      skill = t.kind === 'pomodoro' || t.kind === 'break' ? 'Focus Coach' : 'Timer';
      actions.push({ type: 'timer', durationMs: t.durationMs, label: t.label, kind: t.kind });
      if (this.memory && t.kind === 'reminder') {
        this.memory.addReminder(t.label, new Date(Date.now() + t.durationMs).toISOString());
      }
      steps.push(`Started ${t.label}`);
      text = this.personality === 'jarvis'
        ? `${t.label} countdown initiated.`
        : `Got it! Starting your ${t.label} right here on screen.`;
    }
    // 4. Long-term memory
    else if (/^remember\b/i.test(prompt) || /\bmy name is\s+/i.test(prompt)) {
      const fact = prompt.replace(/^remember\s+(?:that\s+)?/i, '').trim();
      skill = 'Memory';
      if (this.skills) {
        const res = await this.skills.execute('remember_fact', { text: fact });
        if (res.step) steps.push(res.step);
        text = res.result.userName && /\bmy name is\b/i.test(prompt)
          ? `Nice to meet you, ${res.result.userName}! I will remember that.`
          : `Saved to my memory: "${fact}".`;
      } else {
        text = `I will keep "${fact}" in mind.`;
      }
    } else if (/\bwhat do you remember\b|\bmy notes\b|\brecall\b|\bwhat(?:'s| is) my name\b/.test(lower)) {
      skill = 'Memory';
      if (this.skills) {
        const res = await this.skills.execute('recall_memory', {});
        const d = res.result;
        if (/\bmy name\b/.test(lower) && d.userName) text = `Your name is ${d.userName}!`;
        else if (d.notes && d.notes.length) text = `Here is what I remember: ${d.notes.slice(-3).map((n) => n.text).join('; ')}.`;
        else text = 'My memory notebook is empty right now. Say "remember" followed by a note anytime!';
      } else text = 'My memory is ready whenever you want to save a note.';
    } else if (/^forget\b/i.test(prompt)) {
      skill = 'Memory';
      const q = prompt.replace(/^forget\s+(?:about\s+)?/i, '').trim();
      if (this.skills) {
        const res = await this.skills.execute('forget_fact', { query: q });
        text = res.result.removed > 0 ? `Forgot ${res.result.removed} matching note(s).` : `No saved note matched "${q}".`;
      } else text = 'Okay, cleared from my mind.';
    }
    // 5. Open app or URL
    else if (/^(?:open|launch|go to)\s+(.+)/i.test(prompt)) {
      const target = prompt.match(/^(?:open|launch|go to)\s+(.+)/i)[1].replace(/[.!?]+$/, '').trim();
      skill = 'App Launcher';
      if (this.skills) {
        const res = await this.skills.execute('open_app_or_url', { target });
        if (res.action) actions.push(res.action);
        if (res.step) steps.push(res.step);
        text = res.result.ok ? `Opening ${target} for you.` : res.result.error;
      } else text = `Opening ${target} for you.`;
    }
    // 6. Media / Volume control
    else if (/\b(mute|unmute|volume up|volume down|louder|quieter|play pause|pause music|play music)\b/.test(lower)) {
      skill = 'Media Control';
      const action = lower.includes('unmute') ? 'unmute'
        : lower.includes('mute') ? 'mute'
          : (lower.includes('volume up') || lower.includes('louder')) ? 'volume_up'
            : (lower.includes('volume down') || lower.includes('quieter')) ? 'volume_down'
              : 'play_pause';
      if (this.skills) {
        const res = await this.skills.execute('control_media_volume', { action });
        if (res.action) actions.push(res.action);
        text = res.result.ok ? `Done — ${action.replace('_', ' ')}.` : res.result.error;
      } else text = `Media control (${action.replace('_', ' ')}) ready.`;
    }
    // 7. Clipboard
    else if (/\bclipboard\b|\bwhat did i copy\b|\bcopied text\b/.test(lower)) {
      skill = 'Clipboard';
      if (this.skills) {
        const res = await this.skills.execute('read_clipboard', {});
        text = res.result.empty
          ? 'Your clipboard is empty right now.'
          : `Clipboard: "${res.result.text.slice(0, 140)}". Add your Gemini key for instant rewrites, translations, or summaries!`;
      } else text = 'Copy any text and ask me to summarize, rewrite, or translate it.';
    }
    // 8. Screen vision
    else if (/\b(look at|see|read)\s+(?:my\s+)?screen\b|\bscreenshot\b/.test(lower)) {
      skill = 'Screen Vision';
      if (this.skills) {
        const res = await this.skills.execute('look_at_screen', {});
        if (res.action) actions.push(res.action);
        if (res.step) steps.push(res.step);
        text = res.result.ok
          ? `Captured your screen (${res.result.width}x${res.result.height})! Add your Gemini API key in Settings so I can analyze it.`
          : res.result.error;
      } else text = 'Add your Gemini API key so I can capture and explain your screen live.';
    }
    // 9. Local file search
    else if (/\b(?:find|search)\s+(?:my\s+)?files?\s+(?:for\s+|named\s+)?(.+)/i.test(prompt)) {
      const q = prompt.match(/\b(?:find|search)\s+(?:my\s+)?files?\s+(?:for\s+|named\s+)?(.+)/i)[1].replace(/[.!?]+$/, '').trim();
      skill = 'Local Files';
      if (this.skills) {
        const res = await this.skills.execute('search_local_files', { query: q });
        if (res.step) steps.push(res.step);
        text = res.result.count > 0
          ? `Found ${res.result.count} match(es): ${res.result.matches.slice(0, 3).map((m) => m.name).join(', ')}.`
          : `No files matching "${q}" found.`;
      } else text = `Searching local files for "${q}".`;
    }
    // 10. Terminal command approval
    else if (/^run\s+(?:command\s+)?(.+)/i.test(prompt)) {
      const command = prompt.match(/^run\s+(?:command\s+)?(.+)/i)[1].trim();
      skill = 'Terminal';
      steps.push(`Awaiting approval: ${command}`);
      actions.push({ type: 'approval_required', kind: 'shell', command, reason: 'Requested by you — confirm before running.', cwd: this.getWorkspaceDir() || '' });
      text = 'I prepared this command. Click Approve if you want me to run it.';
    }
    // 11. Web search
    else if (/^(?:search|look up|google)\s+(.+)/i.test(prompt)) {
      const q = prompt.match(/^(?:search|look up|google)\s+(.+)/i)[1].replace(/[.!?]+$/, '').trim();
      skill = 'Web Search';
      if (this.skills) {
        const res = await this.skills.execute('web_search', { query: q });
        if (res.step) steps.push(res.step);
        text = res.result.ok ? res.result.summary : `Web search failed: ${res.result.error}`;
      } else text = `Looking up "${q}".`;
    }
    // 11b. Hindi & Hinglish everyday assistant commands (auto-adapting!)
    else if (/\b(?:mausam|मौसम|barish|बारिश)\b/i.test(prompt) && this.skills) {
      const cityMatch = prompt.match(/\b([A-Za-z]+)\s+(?:ka|ki|mein|me)\s+mausam/i) || prompt.match(/mausam\s+(?:in|mein|me)\s+([A-Za-z]+)/i);
      const res = await this.skills.execute('get_weather', { city: cityMatch ? cityMatch[1] : '' });
      skill = res.skill || 'Weather';
      if (res.step) steps.push(res.step);
      text = res.result.ok
        ? (langInfo.name === 'Hinglish'
          ? `${res.result.location} ka mausam: ${res.result.temp}${res.result.unit}, ${res.result.condition}. Humidity ${res.result.humidity}%.`
          : res.result.summary)
        : res.result.error;
    } else if (/\b(?:khabrein|khabar|samachar|खबरें|समाचार)\b/i.test(prompt) && this.skills) {
      const res = await this.skills.execute('get_news', { topic: 'india', limit: 3 });
      skill = res.skill || 'News';
      if (res.step) steps.push(res.step);
      text = res.result.ok ? res.result.summary : res.result.error;
    } else if (/\b(?:gaana|gana|गाना)\s+(?:bajao|chalao|sunao)|(?:play|bajao|chalao)\s+(.+?)\s+(?:gaana|song|बजाओ)/i.test(prompt) && this.skills) {
      const q = prompt.replace(/\b(?:gaana|gana|bajao|chalao|sunao|song|गाना|बजाओ)\b/gi, '').trim() || 'trending hindi songs';
      const res = await this.skills.execute('play_media_query', { query: q, platform: /spotify/i.test(lower) ? 'spotify' : 'youtube' });
      skill = res.skill || 'Media Play';
      if (res.step) steps.push(res.step);
      if (res.action) actions.push(res.action);
      text = res.result.ok ? (langInfo.name === 'Hinglish' ? `Chala rahi hoon "${q}" YouTube par!` : res.result.summary) : res.result.error;
    } else if (/\b(?:flip a coin|toss a coin|coin flip|sikka uchalo)\b/i.test(lower)) {
      const side = Math.random() < 0.5 ? 'Heads' : 'Tails';
      skill = 'Assistant';
      text = langInfo.name === 'Hinglish' ? `Sikka gira: ${side}!` : `It landed on ${side}!`;
    } else if (/\b(?:roll a dice|roll dice|roll a die|dice roll)\b/i.test(lower)) {
      const n = Math.floor(Math.random() * 6) + 1;
      skill = 'Assistant';
      text = `You rolled a ${n}!`;
    } else if (/\b(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)\b/i.test(lower)) {
      const m = lower.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/i);
      const ans = (Number(m[1]) / 100) * Number(m[2]);
      skill = 'Math';
      text = `${m[1]}% of ${m[2]} is ${Number(ans.toFixed(4))}.`;
    }
    // 12. Auto-adapting multilingual everyday conversation + Desktop Mischief!
    else if (/^(hi|hello|hey|yo|namaste|namaskar|hola|bonjour|hallo|ciao|olá|नमस्ते|नमस्कार|good morning|suprabhat|good afternoon|good evening)\b/i.test(prompt.trim())) {
      const name = this.memory && this.memory.data.userName ? this.memory.data.userName : '';
      text = getLocalizedPhrase('greeting', langInfo, { name });
    } else if (/\b(time|samay|waqt|kitne baje|समय|वक्त|कितने बजे|heure|hora|zeit)\b/i.test(prompt)) {
      skill = 'Clock Bonk';
      actions.push({ type: 'mischief', kind: 'clock_bonk' });
      text = getCheekyTimeComment(new Date(), langInfo.name);
    } else if (/\b(hide|peek|peekaboo|where are you|chup ja|kahan ho)\b/i.test(lower)) {
      skill = 'Mischief';
      actions.push({ type: 'mischief', kind: 'edge_peek' });
      text = langInfo.name === 'Hinglish'
        ? 'Peek-a-boo! Main yahin kone mein chup rahi hoon!'
        : 'Peek-a-boo! I am hiding right over here on the edge!';
    } else if (/\b(date|day is it|today|aaj ki date|तारीख|आज क्या दिन|fecha)\b/i.test(prompt)) {
      const date = new Date().toLocaleDateString(langInfo.code || undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      text = getLocalizedPhrase('date', langInfo, { date });
    } else if (/\bjoke\b|\bfunny\b|\bchutkula\b/i.test(lower)) {
      text = JOKES[this.jokeIndex % JOKES.length];
      this.jokeIndex += 1;
    } else if (/\b(what can you do|help|skills|madad|tum kya kar sakti|मदद|ayuda|aide)\b/i.test(prompt)) {
      skill = 'Skills';
      text = getLocalizedPhrase('help', langInfo);
    } else if (/\b(thank you|thanks|shukriya|dhanyawad|धन्यवाद|शुक्रिया|gracias|merci|danke)\b/i.test(prompt)) {
      text = getLocalizedPhrase('thanks', langInfo);
    } else {
      const mathReply = trySafeArithmetic(prompt);
      if (mathReply) {
        skill = 'Math';
        text = mathReply;
      } else {
        // Try FREE local Ollama first if running on the user's PC!
        const ollama = await askOllama({
          prompt,
          systemPrompt: this.buildSystemInstruction(prompt),
          fetchImpl: this.fetchImpl
        });
        if (ollama.ok) {
          skill = `Local AI (${ollama.model})`;
          text = ollama.text;
        } else {
          // Next, try real Wikipedia (EN/HI) + DuckDuckGo Q&A — ZERO API key needed!
          const web = await answerFromWeb({
            query: prompt,
            langCode: langInfo.code,
            fetchImpl: this.fetchImpl
          });
          if (web.ok && web.summary) {
            skill = 'Quick Answer';
            steps.push(`Answered via ${web.provider}`);
            text = web.summary;
          } else {
            skill = 'Local Mode';
            text = langInfo.name === 'Hinglish'
              ? `"${prompt}" ka direct jawab abhi offline nahi mila — aap weather, news, time (main clock par jaakar dikhaungi!), alarm, list, music ya Wikipedia sawal pooch sakte hain, ya Setup Guide se free Google key connect kar sakte hain.`
              : `I could not find an instant offline answer for "${prompt}". Try asking a fact, weather, news, time (watch me bonk the clock!), alarms, lists, or open the Connect Guide for full free Gemini conversation.`;
          }
        }
      }
    }

    this.recordTurn(prompt, text);
    return {
      text,
      source: 'demo',
      skill,
      steps,
      action: actions[actions.length - 1] || null,
      actions,
      model: this.model,
      personality: this.personality
    };
  }
}

module.exports = {
  AgentBrain,
  DEFAULT_MODEL,
  DEFAULT_WORKER_MODEL,
  LEGACY_MODEL_MAP,
  MAX_TOOL_ROUNDS,
  PERSONALITY_PROMPTS,
  normalizeModelId,
  parseTimerRequest,
  trySafeArithmetic
};
