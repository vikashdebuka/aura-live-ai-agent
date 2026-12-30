(() => {
  'use strict';

  const GREETINGS = {
    buddy: [
      'Hi! I am Aura. What would you like me to do?',
      'Ready to float around and help! What are we doing today?'
    ],
    jarvis: [
      'Aura online. All desktop skills ready. How may I assist?',
      'Standing by. What is your next directive?'
    ],
    coach: [
      'Hey champ! Ready to focus and crush a goal? Say "start a Pomodoro" anytime!',
      'Focus Coach online! What are we knocking out first?'
    ]
  };

  const IDLE_NAP_MS = 45000;

  const dom = {
    body: document.body,
    speechBubble: document.getElementById('speech-bubble'),
    stateLabel: document.getElementById('state-label'),
    skillPill: document.getElementById('skill-pill'),
    modePill: document.getElementById('mode-pill'),
    bubbleText: document.getElementById('bubble-text'),
    transcriptLine: document.getElementById('transcript-line'),
    promptForm: document.getElementById('prompt-form'),
    promptInput: document.getElementById('prompt-input'),
    orbHitbox: document.getElementById('orb-hitbox'),
    orbCanvas: document.getElementById('orb-canvas'),
    micBtn: document.getElementById('mic-btn'),
    hireBtn: document.getElementById('hire-btn'),
    undoBtn: document.getElementById('undo-btn'),
    screenBtn: document.getElementById('screen-btn'),
    typeBtn: document.getElementById('type-btn'),
    muteBtn: document.getElementById('mute-btn'),
    muteIconOn: document.getElementById('mute-icon-on'),
    muteIconOff: document.getElementById('mute-icon-off'),
    settingsBtn: document.getElementById('settings-btn'),
    hideBtn: document.getElementById('hide-btn'),
    settingsPanel: document.getElementById('settings-panel'),
    settingsClose: document.getElementById('settings-close'),
    personalitySelect: document.getElementById('personality-select'),
    lookRoleSelect: document.getElementById('look-role-select'),
    lookPresetRow: document.getElementById('look-preset-row'),
    lookPreview: document.getElementById('look-preview'),
    lookPickBtn: document.getElementById('look-pick-btn'),
    lookModeBtn: document.getElementById('look-mode-btn'),
    lookMatchBtn: document.getElementById('look-match-btn'),
    lookResetBtn: document.getElementById('look-reset-btn'),
    lookStatus: document.getElementById('look-status'),
    brandNameInput: document.getElementById('brand-name-input'),
    brandTaglineInput: document.getElementById('brand-tagline-input'),
    studioCampaignBtn: document.getElementById('studio-campaign-btn'),
    studioReelBtn: document.getElementById('studio-reel-btn'),
    studioLaunchBtn: document.getElementById('studio-launch-btn'),
    licenseBadge: document.getElementById('license-badge'),
    licenseKeyInput: document.getElementById('license-key-input'),
    licenseActivateBtn: document.getElementById('license-activate-btn'),
    mischiefLevelSelect: document.getElementById('mischief-level-select'),
    testBonkBtn: document.getElementById('test-bonk-btn'),
    openGuideBtn: document.getElementById('open-guide-btn'),
    guideChipBtn: document.getElementById('guide-chip-btn'),
    setupGuide: document.getElementById('setup-guide'),
    guideCloseBtn: document.getElementById('guide-close-btn'),
    guideOpenStudioBtn: document.getElementById('guide-open-studio-btn'),
    guideKeyInput: document.getElementById('guide-key-input'),
    guideVerifyBtn: document.getElementById('guide-verify-btn'),
    guideStatus: document.getElementById('guide-status'),
    guideOllamaStatus: document.getElementById('guide-ollama-status'),
    voiceWave: document.getElementById('voice-wave'),
    pickWorkspaceBtn: document.getElementById('pick-workspace-btn'),
    workspacePath: document.getElementById('workspace-path'),
    autoEditToggle: document.getElementById('auto-edit-toggle'),
    apiKeyInput: document.getElementById('api-key-input'),
    keyStatusTag: document.getElementById('key-status-tag'),
    modelSelect: document.getElementById('model-select'),
    workerModelSelect: document.getElementById('worker-model-select'),
    voiceSelect: document.getElementById('voice-select'),
    rateSlider: document.getElementById('rate-slider'),
    rateReadout: document.getElementById('rate-readout'),
    sttLangSelect: document.getElementById('stt-lang-select'),
    defaultCityInput: document.getElementById('default-city-input'),
    wakeWordToggle: document.getElementById('wake-word-toggle'),
    followUpToggle: document.getElementById('follow-up-toggle'),
    autoGreetToggle: document.getElementById('auto-greet-toggle'),
    clickThroughToggle: document.getElementById('click-through-toggle'),
    memoryStats: document.getElementById('memory-stats'),
    assistantChips: document.getElementById('assistant-chips'),
    autoLearnToggle: document.getElementById('auto-learn-toggle'),
    brainTopicsInput: document.getElementById('brain-topics-input'),
    learnNowBtn: document.getElementById('learn-now-btn'),
    brainStats: document.getElementById('brain-stats'),
    resetBrainBtn: document.getElementById('reset-brain-btn'),
    autoUpdateToggle: document.getElementById('auto-update-toggle'),
    screenShareToggle: document.getElementById('screen-share-toggle'),
    auditStats: document.getElementById('audit-stats'),
    openAuditBtn: document.getElementById('open-audit-btn'),
    stopBtn: document.getElementById('stop-btn'),
    usageStats: document.getElementById('usage-stats'),
    checkUpdateBtn: document.getElementById('check-update-btn'),
    clearNotesBtn: document.getElementById('clear-notes-btn'),
    clearMemoryBtn: document.getElementById('clear-memory-btn'),
    saveSettingsBtn: document.getElementById('save-settings-btn'),
    teamPill: document.getElementById('team-pill'),
    stepLog: document.getElementById('step-log'),
    feedbackRow: document.getElementById('feedback-row'),
    fbUp: document.getElementById('fb-up'),
    fbDown: document.getElementById('fb-down'),
    timerChip: document.getElementById('timer-chip'),
    timerKind: document.getElementById('timer-kind'),
    timerLabel: document.getElementById('timer-label'),
    timerCancel: document.getElementById('timer-cancel'),
    approvalCard: document.getElementById('approval-card'),
    approvalReason: document.getElementById('approval-reason'),
    approvalCmd: document.getElementById('approval-cmd'),
    approvalAllow: document.getElementById('approval-allow'),
    approvalDeny: document.getElementById('approval-deny')
  };

  const api = window.auraAPI;
  const orb = new window.HolographicOrb(dom.orbCanvas, { role: 'boss' });
  orb.start();

  let appState = 'idle';
  let currentConfig = { personality: 'buddy' };
  let isBusy = false;
  let ignoreMouseActive = null;
  let timerInterval = null;
  let timerEndAt = 0;
  let timerKind = 'timer';
  let pendingApproval = null;
  let idleNapTimeout = null;
  let lastUserPrompt = '';
  let handsFreePaused = false;
  let continuousListenTimer = null;

  function canContinuousChat() {
    return Boolean(currentConfig.followUpMode && !currentConfig.voiceMuted && voice.sttSupported && !handsFreePaused);
  }

  function scheduleContinuousListen(delayMs = 320) {
    clearTimeout(continuousListenTimer);
    if (!canContinuousChat()) return;
    continuousListenTimer = setTimeout(() => {
      if (canContinuousChat() && !isBusy && !voice.isSpeaking && !voice.isListening) {
        voice.startListening();
      }
    }, delayMs);
  }

  function scheduleIdleNap() {
    clearTimeout(idleNapTimeout);
    if (currentConfig.personality !== 'buddy' || isBusy) return;
    idleNapTimeout = setTimeout(() => {
      if (appState === 'idle' && !isBusy && !voice.isListening && !voice.isSpeaking) {
        setVisualState('sleep', 'Napping');
      }
    }, IDLE_NAP_MS);
  }

  function wakeFromNap() {
    if (appState === 'sleep') {
      setVisualState('idle');
      orb.spawnPulse(0.6);
    }
    scheduleIdleNap();
  }

  function setVisualState(state, customLabel) {
    appState = state;
    dom.body.dataset.state = state;
    orb.setState(state);
    dom.micBtn.classList.toggle('active', state === 'listening');

    const labels = {
      idle: 'Ready',
      listening: 'Listening',
      thinking: 'Thinking',
      speaking: 'Speaking',
      error: 'Notice',
      sleep: 'Napping'
    };
    dom.stateLabel.textContent = customLabel || labels[state] || 'Ready';
    if (dom.voiceWave) {
      dom.voiceWave.classList.toggle('hidden', state !== 'listening' && state !== 'speaking');
    }
    if (state === 'idle') scheduleIdleNap();
  }

  function showBubble(text, transcript = '', skillName = '') {
    dom.speechBubble.classList.remove('collapsed');
    dom.bubbleText.textContent = text;
    if (transcript) {
      dom.transcriptLine.textContent = transcript;
      dom.transcriptLine.classList.remove('hidden');
    } else {
      dom.transcriptLine.classList.add('hidden');
      dom.transcriptLine.textContent = '';
    }
    if (skillName) {
      dom.skillPill.textContent = skillName;
      dom.skillPill.classList.remove('hidden');
    } else {
      dom.skillPill.classList.add('hidden');
      dom.skillPill.textContent = '';
    }
  }

  function clearSteps() {
    dom.stepLog.innerHTML = '';
    dom.stepLog.classList.add('hidden');
  }

  function appendStep(stepText) {
    if (!stepText) return;
    const row = document.createElement('div');
    row.className = 'step-log-item';
    row.textContent = stepText;
    dom.stepLog.appendChild(row);
    dom.stepLog.classList.remove('hidden');
    dom.stepLog.scrollTop = dom.stepLog.scrollHeight;
  }

  function showApprovalCard(action) {
    pendingApproval = action;
    const isFile = action.kind === 'file_write';
    dom.approvalAllow.textContent = isFile ? 'Apply Edit' : 'Run Command';
    dom.approvalReason.textContent = action.reason || (isFile ? 'Approve writing this workspace file.' : 'Confirm before Aura runs this command.');
    dom.approvalCmd.textContent = action.command || action.displayPath || '';
    dom.approvalCard.classList.remove('hidden');
  }

  function hideApprovalCard() {
    pendingApproval = null;
    dom.approvalCard.classList.add('hidden');
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function cancelTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    dom.timerChip.classList.add('hidden');
  }

  function startTimer(durationMs, label, kind = 'timer') {
    cancelTimer();
    timerEndAt = Date.now() + durationMs;
    timerKind = kind;
    dom.timerKind.textContent = kind === 'pomodoro' ? 'Focus' : kind === 'break' ? 'Break' : kind === 'reminder' ? 'Reminder' : 'Timer';
    dom.timerLabel.textContent = formatDuration(durationMs);
    dom.timerChip.classList.remove('hidden');

    timerInterval = setInterval(async () => {
      const remaining = timerEndAt - Date.now();
      if (remaining <= 0) {
        cancelTimer();
        let doneMsg = `Your ${label} is done!`;
        if (timerKind === 'pomodoro') {
          const res = await api.completePomodoro();
          const count = res && res.pomodoroCount ? res.pomodoroCount : 1;
          currentConfig.pomodoroCount = count;
          updateMemoryStats();
          doneMsg = `Pomodoro complete! That is ${count} focus session${count === 1 ? '' : 's'} finished. Take a quick breather!`;
        }
        wakeFromNap();
        showBubble(doneMsg, '', timerKind === 'pomodoro' ? 'Focus Coach' : 'Timer');
        orb.spawnPulse(1.0);
        setVisualState('speaking');
        voice.speak(doneMsg);
      } else {
        dom.timerLabel.textContent = formatDuration(remaining);
      }
    }, 250);
  }

  function updateMemoryStats() {
    const notes = Number(currentConfig.memoryCount) || 0;
    const poms = Number(currentConfig.pomodoroCount) || 0;
    const todos = Number(currentConfig.todoCount) || 0;
    const alarms = Number(currentConfig.alarmsCount) || 0;
    dom.memoryStats.textContent = `Memory: ${notes} notes • ${todos} to-do • ${alarms} alarm${alarms === 1 ? '' : 's'} • ${poms} Pom`;
  }

  function populateVoices(voices) {
    const previous = currentConfig.voiceName || '';
    dom.voiceSelect.innerHTML = '<option value="">System Default</option>';
    const sorted = [...voices].sort((a, b) => a.name.localeCompare(b.name));
    for (const v of sorted) {
      const opt = document.createElement('option');
      opt.value = v.name;
      opt.textContent = `${v.name} (${v.lang})`;
      dom.voiceSelect.appendChild(opt);
    }
    dom.voiceSelect.value = previous;
  }

  const voice = new window.VoiceEngine({
    onInterim: (text) => {
      dom.transcriptLine.textContent = text;
      dom.transcriptLine.classList.remove('hidden');
    },
    onFinal: (spokenText) => {
      handleUserPrompt(spokenText);
    },
    onStateChange: (next) => {
      if (!isBusy) {
        setVisualState(next);
      }
    },
    onAudioLevel: (lvl) => {
      orb.setAudioLevel(lvl);
      if (dom.voiceWave && !dom.voiceWave.classList.contains('hidden')) {
        const bars = dom.voiceWave.children;
        const weights = [0.6, 0.9, 1.25, 0.85, 0.55];
        for (let i = 0; i < bars.length; i++) {
          const h = Math.round(4 + Math.min(1, lvl * weights[i % weights.length]) * 14);
          bars[i].style.height = `${h}px`;
        }
      }
    },
    onSilence: () => {
      if (canContinuousChat() && !isBusy && !voice.isSpeaking) {
        scheduleContinuousListen(450);
      } else if (!isBusy) {
        setVisualState('idle');
      }
    },
    onError: (message) => {
      handsFreePaused = true;
      clearTimeout(continuousListenTimer);
      setVisualState('error');
      showBubble(message);
      dom.promptForm.classList.remove('hidden');
      setTimeout(() => {
        if (appState === 'error' && !isBusy) setVisualState('idle');
      }, 3600);
    },
    onVoicesLoaded: populateVoices
  });

  function applyConfigToUi(cfg) {
    currentConfig = { ...currentConfig, ...(cfg || {}) };
    voice.configure({
      muted: Boolean(currentConfig.voiceMuted),
      rate: Number(currentConfig.voiceRate) || 1.0,
      voiceName: currentConfig.voiceName || '',
      lang: currentConfig.sttLang || 'auto',
      continuousChat: Boolean(currentConfig.followUpMode && !handsFreePaused),
      useGeminiAudio: Boolean(currentConfig.hasApiKey)
    });

    dom.muteBtn.classList.toggle('muted', Boolean(currentConfig.voiceMuted));
    dom.muteIconOn.classList.toggle('hidden', Boolean(currentConfig.voiceMuted));
    dom.muteIconOff.classList.toggle('hidden', !currentConfig.voiceMuted);

    const live = Boolean(currentConfig.hasApiKey);
    dom.modePill.textContent = live ? 'Gemini Live' : 'Local';
    dom.modePill.classList.toggle('live', live);
    if (dom.guideChipBtn) {
      dom.guideChipBtn.classList.toggle('hidden', live);
    }
    dom.keyStatusTag.textContent = currentConfig.usingEnvKey
      ? 'ENV Key'
      : live
        ? (currentConfig.keyStorage === 'os-encrypted' ? 'Encrypted (OS)' : 'Connected')
        : 'Local Mode';
    dom.keyStatusTag.classList.toggle('live', live);

    dom.personalitySelect.value = currentConfig.personality || 'buddy';
    if (dom.mischiefLevelSelect) {
      dom.mischiefLevelSelect.value = currentConfig.mischiefLevel || 'playful';
    }
    dom.workspacePath.textContent = currentConfig.workspaceDir || 'No folder selected';
    dom.workspacePath.title = currentConfig.workspaceDir || '';
    dom.autoEditToggle.checked = Boolean(currentConfig.autoEditWorkspace);
    dom.apiKeyInput.value = '';
    dom.apiKeyInput.placeholder = currentConfig.keyPreview
      ? `Saved (${currentConfig.keyPreview}) — enter new key to replace`
      : 'Paste Gemini key (stored encrypted by OS)';
    dom.modelSelect.value = currentConfig.model || 'gemini-3.8-flash';
    dom.workerModelSelect.value = currentConfig.workerModel || 'gemini-3.5-flash-lite';
    dom.voiceSelect.value = currentConfig.voiceName || '';
    dom.rateSlider.value = String(currentConfig.voiceRate || 1.0);
    dom.rateReadout.textContent = `${(Number(currentConfig.voiceRate) || 1.0).toFixed(2).replace(/\.00$/, '.0')}x`;
    dom.sttLangSelect.value = currentConfig.sttLang || 'auto';
    dom.defaultCityInput.value = currentConfig.defaultCity || '';
    if (currentConfig.brandKit) {
      if (dom.brandNameInput && document.activeElement !== dom.brandNameInput) {
        dom.brandNameInput.value = currentConfig.brandKit.productName || '';
      }
      if (dom.brandTaglineInput && document.activeElement !== dom.brandTaglineInput) {
        dom.brandTaglineInput.value = currentConfig.brandKit.tagline || '';
      }
    }
    if (currentConfig.license && dom.licenseBadge) {
      dom.licenseBadge.textContent = currentConfig.license.tier === 'pro' ? 'Pro Active' : 'Preview Pro';
      dom.licenseBadge.title = currentConfig.license.label || '';
    }
    dom.screenShareToggle.checked = Boolean(currentConfig.hideFromScreenShare);
    dom.wakeWordToggle.checked = Boolean(currentConfig.wakeWordEnabled);
    dom.followUpToggle.checked = Boolean(currentConfig.followUpMode);
    dom.autoLearnToggle.checked = currentConfig.autoLearnWeb !== false;
    dom.autoUpdateToggle.checked = currentConfig.autoCheckUpdates !== false;
    dom.autoGreetToggle.checked = currentConfig.autoGreet !== false;
    dom.clickThroughToggle.checked = currentConfig.clickThrough !== false;

    if (typeof currentConfig.auditCount === 'number') {
      dom.auditStats.textContent = `Audit: ${currentConfig.auditCount} event${currentConfig.auditCount === 1 ? '' : 's'}`;
    }

    if (currentConfig.brainStats) {
      renderBrainStats(currentConfig.brainStats);
    }

    if (currentConfig.usage) {
      dom.usageStats.textContent = `Tokens: ${currentConfig.usage.totalTokens || 0} (${currentConfig.usage.calls || 0} calls)`;
    }

    if (currentConfig.wakeWordEnabled) {
      voice.startWakeWord(() => {
        wakeFromNap();
        orb.spawnPulse(0.9);
        voice.startListening();
      });
    } else {
      voice.stopWakeWord(false);
    }

    updateMemoryStats();
    scheduleIdleNap();
  }

  async function refreshMemoryStats() {
    try {
      const mem = await api.getMemory();
      currentConfig.memoryCount = mem.totalNotes || 0;
      currentConfig.pomodoroCount = mem.pomodoroCount || 0;
      currentConfig.todoCount = mem.todoCount || 0;
      currentConfig.shoppingCount = mem.shoppingCount || 0;
      currentConfig.alarmsCount = mem.alarmsCount || 0;
      updateMemoryStats();
    } catch {
      // ignore
    }
  }

  function renderBrainStats(st) {
    if (!st) return;
    dom.brainStats.textContent = `Brain: ${st.lessonCount || 0} lessons • ${st.knowledgeCount || 0} web • ${st.ethicsBlocks || 0} blocked`;
    if (Array.isArray(st.topicsToTrack) && document.activeElement !== dom.brainTopicsInput) {
      dom.brainTopicsInput.value = st.topicsToTrack.join(', ');
    }
  }

  async function handleUserPrompt(text) {
    const cleaned = String(text || '').trim();
    if (!cleaned || isBusy) return;

    const lower = cleaned.toLowerCase();

    // Quick voice pause for Continuous Hands-Free Chat (English + Hindi/Hinglish!)
    if (/^(?:stop listening|go to sleep|pause chat|pause listening|stop chatting|bye aura|goodbye aura|quiet now|ruko|chup ho jao|alvida|bas karo|so jao|रुक जाओ|चुप हो जाओ|अलविदा)[.!?]*$/i.test(cleaned)) {
      handsFreePaused = true;
      clearTimeout(continuousListenTimer);
      voice.configure({ continuousChat: false });
      voice.stopListening();
      setVisualState('sleep', 'Paused');
      const isHi = /ruko|chup|alvida|bas karo|so jao|रुक|चुप|अलविदा/i.test(cleaned);
      const bye = isHi
        ? 'Theek hai! Jab baat karni ho, "Hey Aura" boliye ya mujh par click kariye.'
        : 'Okay! Say "Hey Aura" or click me whenever you want to keep chatting.';
      showBubble(bye, `You: "${cleaned}"`, 'Hands-Free');
      await voice.speak(bye, isHi ? 'hi-IN' : 'en-IN');
      return;
    }

    // Quick voice character-look switch (Spirit / Human / Animal / Robot / Dragon)
    const lookMatch = lower.match(/\b(?:switch|change|set|use|become|be|look like)\b.*\b(spirit|human|person|anime|animal|fox|cat|pet|robot|bot|dragon)\b/);
    if (lookMatch && api.setCharacterPreset && !/\bfile\b|\bcode\b|\bapp\b/.test(lower)) {
      const raw = lookMatch[1];
      const preset = (raw === 'cat' || raw === 'fox' || raw === 'pet') ? 'animal'
        : raw === 'bot' ? 'robot'
          : (raw === 'person' || raw === 'anime') ? 'human'
            : raw;
      const saved = await api.setCharacterPreset({ role: 'boss', preset });
      if (saved && saved.ok && saved.appearance) {
        appearancesMap.boss = saved.appearance;
        renderLookStudio();
        orb.spawnPulse(0.9);
        const label = preset.charAt(0).toUpperCase() + preset.slice(1);
        const msg = `Ta-da! Switched my look to ${label}!`;
        showBubble(msg, `You: "${cleaned}"`, 'Appearance');
        setVisualState('speaking');
        await voice.speak(msg);
        if (canContinuousChat()) scheduleContinuousListen(260);
        else setVisualState('idle');
        return;
      }
    }

    lastUserPrompt = cleaned;
    wakeFromNap();
    isBusy = true;
    clearSteps();
    dom.feedbackRow.classList.add('hidden');
    dom.stopBtn.classList.remove('hidden');
    voice.stopListening();
    voice.stopSpeaking();
    setVisualState('thinking');
    showBubble('Working...', `You: "${cleaned}"`);

    try {
      const reply = await api.askAgent(cleaned);
      dom.stopBtn.classList.add('hidden');
      const actionList = Array.isArray(reply && reply.actions)
        ? reply.actions
        : reply && reply.action
          ? [reply.action]
          : [];

      if (Array.isArray(reply && reply.steps) && dom.stepLog.children.length === 0) {
        reply.steps.forEach((s) => appendStep(s));
      }

      for (const act of actionList) {
        if (act.type === 'timer') {
          startTimer(act.durationMs, act.label, act.kind || 'timer');
        } else if (act.type === 'approval_required') {
          showApprovalCard(act);
        } else if (act.type === 'personality' && act.mode) {
          currentConfig.personality = act.mode;
          dom.personalitySelect.value = act.mode;
        } else if (act.type === 'mischief' && act.kind) {
          orb.spawnPulse(0.9);
          if (api.runMischief && act.kind !== 'mute_tantrum') {
            api.runMischief(act.kind).catch(() => {});
          }
        }
      }

      isBusy = false;
      const responseText = (reply && reply.text) || 'Ready for your next command!';
      const detectedCode = reply && reply.detectedLang && reply.detectedLang.code ? reply.detectedLang.code : '';
      if (detectedCode) voice.setActiveLang(detectedCode);
      setVisualState(reply && (reply.source === 'error' || reply.source === 'ethics') ? 'error' : 'speaking');
      showBubble(responseText, `You: "${cleaned}"`, (reply && reply.skill) || '');
      if (reply && reply.source !== 'ethics' && reply.source !== 'error') {
        dom.feedbackRow.classList.remove('hidden');
      }
      refreshMemoryStats();
      if (api.getBrainStats) api.getBrainStats().then(renderBrainStats).catch(() => {});
      await voice.speak(responseText, detectedCode);
      if (canContinuousChat() && reply && reply.source !== 'stopped' && reply.source !== 'error') {
        scheduleContinuousListen(260);
      } else if (!voice.isListening && !isBusy) {
        setVisualState('idle');
      }
    } catch {
      dom.stopBtn.classList.add('hidden');
      isBusy = false;
      setVisualState('error');
      showBubble('Something went wrong talking to my brain. Please try again.');
    }
  }

  function toggleListening() {
    wakeFromNap();
    if (voice.isSpeaking) {
      voice.stopSpeaking();
      handsFreePaused = false;
      voice.configure({ continuousChat: Boolean(currentConfig.followUpMode) });
      scheduleContinuousListen(180);
      return;
    }
    if (voice.isListening) {
      handsFreePaused = true;
      clearTimeout(continuousListenTimer);
      voice.configure({ continuousChat: false });
      voice.stopListening();
      setVisualState('idle', 'Paused');
      return;
    }
    handsFreePaused = false;
    voice.configure({ continuousChat: Boolean(currentConfig.followUpMode) });
    const started = voice.startListening();
    if (!started) {
      dom.promptInput.focus();
    }
  }

  function toggleSettings(forceOpen) {
    wakeFromNap();
    const willOpen = typeof forceOpen === 'boolean'
      ? forceOpen
      : dom.settingsPanel.classList.contains('hidden');
    dom.settingsPanel.classList.toggle('hidden', !willOpen);
    dom.body.dataset.settings = willOpen ? 'open' : 'closed';
    if (willOpen) refreshMemoryStats();
  }

  function updatePointerPassThrough(target) {
    const isInteractive = Boolean(target && target.closest && target.closest('.interactive'));
    const shouldIgnore = !isInteractive;
    if (shouldIgnore !== ignoreMouseActive) {
      ignoreMouseActive = shouldIgnore;
      api.setIgnoreMouseEvents(shouldIgnore);
    }
  }

  document.addEventListener('pointermove', (event) => {
    updatePointerPassThrough(event.target);
    if (event.target && event.target.closest && event.target.closest('.interactive')) {
      wakeFromNap();
    }
  });

  document.addEventListener('pointerleave', () => {
    ignoreMouseActive = true;
    api.setIgnoreMouseEvents(true);
  });

  // Creature drag vs click handling
  let dragState = null;
  dom.orbHitbox.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    wakeFromNap();
    dragState = {
      startScreenX: event.screenX,
      startScreenY: event.screenY,
      lastScreenX: event.screenX,
      lastScreenY: event.screenY,
      moved: false
    };
    dom.orbHitbox.setPointerCapture(event.pointerId);
  });

  dom.orbHitbox.addEventListener('pointermove', (event) => {
    if (!dragState) return;
    const dx = event.screenX - dragState.lastScreenX;
    const dy = event.screenY - dragState.lastScreenY;
    const total = Math.hypot(event.screenX - dragState.startScreenX, event.screenY - dragState.startScreenY);
    if (total > 5) dragState.moved = true;
    if (dragState.moved && (dx !== 0 || dy !== 0)) {
      api.moveWindowBy(dx, dy);
      dragState.lastScreenX = event.screenX;
      dragState.lastScreenY = event.screenY;
    }
  });

  dom.orbHitbox.addEventListener('pointerup', (event) => {
    if (!dragState) return;
    const wasClick = !dragState.moved;
    dragState = null;
    if (dom.orbHitbox.hasPointerCapture(event.pointerId)) {
      dom.orbHitbox.releasePointerCapture(event.pointerId);
    }
    if (wasClick) {
      toggleListening();
    }
  });

  dom.orbHitbox.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleListening();
    }
  });

  // Unified approval card buttons (shell commands + workspace file writes)
  dom.approvalAllow.addEventListener('click', async () => {
    const action = pendingApproval;
    hideApprovalCard();
    if (!action) return;
    const isFile = action.kind === 'file_write';
    setVisualState('thinking');
    showBubble(isFile ? `Saving ${action.displayPath}...` : `Running "${action.command}"...`, '', isFile ? 'Write File' : 'Terminal');
    const res = await api.approveAction(action);
    appendStep(isFile ? `Applied ${action.displayPath}` : `Ran ${action.command}`);
    setVisualState(res.ok ? 'speaking' : 'error');
    const msg = res.ok ? `Done! ${res.output}` : `Failed: ${res.output}`;
    showBubble(msg, '', isFile ? 'Workspace' : 'Terminal');
    await voice.speak(res.ok ? (isFile ? 'File saved.' : 'Command finished.') : 'That action failed.');
    setVisualState('idle');
  });

  dom.approvalDeny.addEventListener('click', () => {
    hideApprovalCard();
    showBubble('Cancelled safely — no changes were made.', '', 'Safety');
  });

  dom.pickWorkspaceBtn.addEventListener('click', async () => {
    const saved = await api.pickWorkspace();
    applyConfigToUi(saved);
  });

  // Control buttons
  dom.micBtn.addEventListener('click', toggleListening);
  dom.hireBtn.addEventListener('click', () => handleUserPrompt('Hire a researcher and coder to help me'));
  dom.undoBtn.addEventListener('click', async () => {
    const res = await api.undoLastEdit();
    setVisualState(res.ok ? 'speaking' : 'error');
    const msg = res.ok ? `Undid my last change to ${res.restored}!` : (res.error || 'Nothing to undo.');
    showBubble(msg, '', 'Undo');
    await voice.speak(res.ok ? `Restored ${res.restored}.` : 'Nothing to undo.');
    setVisualState('idle');
  });
  dom.screenBtn.addEventListener('click', () => handleUserPrompt('Look at my screen and tell me what you see'));
  dom.typeBtn.addEventListener('click', () => {
    const opening = dom.promptForm.classList.contains('hidden');
    dom.promptForm.classList.toggle('hidden', !opening);
    if (opening) dom.promptInput.focus();
  });

  dom.checkUpdateBtn.addEventListener('click', async () => {
    dom.checkUpdateBtn.textContent = 'Checking...';
    const status = await api.checkForUpdates();
    dom.checkUpdateBtn.textContent = 'Check Updates';
    if (status && status.updateAvailable) {
      showBubble(`Aura v${status.latestVersion} is available! Click the update link to download the new EXE.`, '', 'Updater');
      if (status.releaseUrl) api.openUpdateUrl(status.releaseUrl);
    } else if (status && status.ok) {
      showBubble(`You are on the latest version (v${status.currentVersion})!`, '', 'Updater');
    } else {
      showBubble((status && status.error) || 'Could not reach GitHub Releases right now.', '', 'Updater');
    }
  });

  dom.muteBtn.addEventListener('click', async () => {
    const nextMuted = !currentConfig.voiceMuted;
    const saved = await api.saveConfig({ voiceMuted: nextMuted });
    applyConfigToUi(saved);
  });

  dom.settingsBtn.addEventListener('click', () => toggleSettings());
  dom.settingsClose.addEventListener('click', () => toggleSettings(false));
  dom.hideBtn.addEventListener('click', () => api.hideWindow());
  dom.timerCancel.addEventListener('click', cancelTimer);

  dom.rateSlider.addEventListener('input', () => {
    const val = Number(dom.rateSlider.value);
    dom.rateReadout.textContent = `${val.toFixed(2).replace(/\.00$/, '.0')}x`;
  });

  dom.fbUp.addEventListener('click', async () => {
    dom.feedbackRow.classList.add('hidden');
    const res = await api.sendFeedback({ prompt: lastUserPrompt, rating: 'up' });
    showBubble(res.message || 'Reinforced in my brain!', '', 'Self-Learning');
    orb.spawnPulse(0.7);
  });

  dom.fbDown.addEventListener('click', async () => {
    dom.feedbackRow.classList.add('hidden');
    dom.promptForm.classList.remove('hidden');
    dom.promptInput.placeholder = 'Tell me how to improve next time (starts with "Actually...")';
    dom.promptInput.focus();
    await api.sendFeedback({ prompt: lastUserPrompt, rating: 'down' });
  });

  dom.learnNowBtn.addEventListener('click', async () => {
    dom.learnNowBtn.textContent = 'Learning...';
    await api.setBrainTopics(dom.brainTopicsInput.value);
    const res = await api.learnFromWebNow();
    dom.learnNowBtn.textContent = 'Learn Now';
    if (res && res.stats) renderBrainStats(res.stats);
    const count = res && Array.isArray(res.updatedTopics) ? res.updatedTopics.length : 0;
    showBubble(
      count > 0
        ? `Updated my brain from the web on: ${res.updatedTopics.join(', ')}!`
        : 'Checked the web — no new summaries right now.',
      '',
      'Web Learning'
    );
    orb.spawnPulse(0.75);
  });

  dom.resetBrainBtn.addEventListener('click', async () => {
    const saved = await api.resetBrain();
    applyConfigToUi(saved);
    showBubble('Living brain reset (Core Ethics remain locked ON).', '', 'Brain');
  });

  async function triggerEmergencyStop() {
    handsFreePaused = true;
    clearTimeout(continuousListenTimer);
    voice.configure({ continuousChat: false });
    dom.stopBtn.classList.add('hidden');
    voice.stopListening();
    voice.stopSpeaking();
    if (api.stopAgent) await api.stopAgent();
    isBusy = false;
    setVisualState('idle');
    showBubble('Stopped Aura and paused hands-free chat.', '', 'Stopped');
  }

  dom.stopBtn.addEventListener('click', triggerEmergencyStop);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (isBusy || voice.isListening || voice.isSpeaking)) {
      triggerEmergencyStop();
    }
  });
  dom.openAuditBtn.addEventListener('click', () => {
    if (api.openAuditLog) api.openAuditLog();
  });

  dom.saveSettingsBtn.addEventListener('click', async () => {
    if (api.setBrainTopics) await api.setBrainTopics(dom.brainTopicsInput.value);
    const enteredKey = dom.apiKeyInput.value.trim();
    const payload = {
      personality: dom.personalitySelect.value,
      mischiefLevel: dom.mischiefLevelSelect ? dom.mischiefLevelSelect.value : 'playful',
      autoEditWorkspace: dom.autoEditToggle.checked,
      wakeWordEnabled: dom.wakeWordToggle.checked,
      followUpMode: dom.followUpToggle.checked,
      sttLang: dom.sttLangSelect.value,
      defaultCity: dom.defaultCityInput.value.trim(),
      autoLearnWeb: dom.autoLearnToggle.checked,
      autoCheckUpdates: dom.autoUpdateToggle.checked,
      hideFromScreenShare: dom.screenShareToggle.checked,
      model: dom.modelSelect.value,
      workerModel: dom.workerModelSelect.value,
      voiceName: dom.voiceSelect.value,
      voiceRate: Number(dom.rateSlider.value) || 1.0,
      autoGreet: dom.autoGreetToggle.checked,
      clickThrough: dom.clickThroughToggle.checked
    };
    if (enteredKey) payload.apiKey = enteredKey;
    if (api.saveBrandKit && (dom.brandNameInput.value.trim() || dom.brandTaglineInput.value.trim())) {
      await api.saveBrandKit({
        productName: dom.brandNameInput.value.trim() || 'Aura',
        tagline: dom.brandTaglineInput.value.trim()
      });
    }
    const saved = await api.saveConfig(payload);
    applyConfigToUi(saved);
    toggleSettings(false);
    showBubble(
      saved.hasApiKey
        ? `Saved v${saved.version || '6.0'}! Gemini Audio + Mischief (${saved.mischiefLevel}) active.`
        : `Saved v${saved.version || '6.0'}! Free Local AI + Mischief (${saved.mischiefLevel}) active.`
    );
  });

  if (dom.studioCampaignBtn) {
    dom.studioCampaignBtn.addEventListener('click', async () => {
      const productName = dom.brandNameInput.value.trim() || 'Aura';
      const tagline = dom.brandTaglineInput.value.trim();
      if (api.saveBrandKit) await api.saveBrandKit({ productName, tagline });
      const res = await api.createCampaign({ productName, goal: `Launch ${productName}` });
      toggleSettings(false);
      showBubble(res && res.ok ? `Nova built your "${productName}" campaign kit & opened the folder!` : (res.error || 'Campaign failed.'), '', 'Marketing');
      orb.spawnPulse(0.85);
    });
  }

  const runVideoStudio = async (aspect) => {
    const productName = dom.brandNameInput.value.trim() || 'Aura';
    const tagline = dom.brandTaglineInput.value.trim();
    if (api.saveBrandKit) await api.saveBrandKit({ productName, tagline });
    const res = await api.generatePromoVideo({ title: productName, goal: tagline || `Launch ${productName}`, aspect });
    toggleSettings(false);
    showBubble(
      res && res.ok
        ? `Opened ${aspect} Promo Video Studio (${res.durationSec.toFixed(0)}s)! Click "Record & Download Video" to save your clip free.`
        : (res.error || 'Video studio failed.'),
      '',
      'Video Studio'
    );
    orb.spawnPulse(0.9);
  };
  if (dom.studioReelBtn) dom.studioReelBtn.addEventListener('click', () => runVideoStudio('9:16'));
  if (dom.studioLaunchBtn) dom.studioLaunchBtn.addEventListener('click', () => runVideoStudio('16:9'));

  if (dom.licenseActivateBtn) {
    dom.licenseActivateBtn.addEventListener('click', async () => {
      const key = dom.licenseKeyInput.value.trim();
      const res = await api.activateLicense(key);
      if (res && res.license && dom.licenseBadge) {
        dom.licenseBadge.textContent = res.valid ? 'Pro Active' : 'Preview Pro';
        dom.licenseBadge.title = res.license.label || '';
      }
      showBubble(res && res.valid ? `Pro License activated! Thank you for supporting Aura.` : (res.reason || 'Could not verify license key.'), '', 'License');
    });
  }

  // --- v6.0 15-Second Guided API Connection Wizard + Smart Clipboard Auto-Connect ---
  let guidePollTimer = null;
  let lastAutoTriedKey = '';

  function stopGuideClipboardPoll() {
    if (guidePollTimer) {
      clearInterval(guidePollTimer);
      guidePollTimer = null;
    }
  }

  async function tryConnectApiKey(rawKey, source = 'manual') {
    const clean = String(rawKey || '').trim();
    if (!clean || !api.verifyAndSaveKey) return false;
    dom.guideStatus.className = 'guide-status warn';
    dom.guideStatus.textContent = source === 'clipboard' ? 'Detected copied key! Verifying with Google…' : 'Verifying key with Google…';
    const res = await api.verifyAndSaveKey(clean);
    if (res && res.ok && res.config) {
      stopGuideClipboardPoll();
      applyConfigToUi(res.config);
      dom.guideStatus.className = 'guide-status';
      dom.guideStatus.textContent = 'Connected! Encrypted safely by your OS.';
      orb.spawnPulse(1.0);
      setTimeout(() => closeSetupGuide(true), 900);
      showBubble('Connected to Gemini! Voice + auto-language + live tools are now fully supercharged.', '', 'Connected');
      return true;
    }
    dom.guideStatus.className = 'guide-status err';
    dom.guideStatus.textContent = (res && res.error) || 'Google rejected that key — check and try again.';
    return false;
  }

  async function openSetupGuide() {
    if (!dom.setupGuide) return;
    toggleSettings(false);
    dom.setupGuide.classList.remove('hidden');
    dom.guideStatus.className = 'guide-status';
    dom.guideStatus.textContent = currentConfig.hasApiKey
      ? 'Already connected! Paste a new key anytime to replace it.'
      : 'Waiting for copied key… (Free local mode already works!)';
    if (api.checkOllama && dom.guideOllamaStatus) {
      try {
        const ol = await api.checkOllama();
        dom.guideOllamaStatus.textContent = ol && ol.available
          ? `Local Ollama detected: ${ol.models[0]} (free offline AI active!)`
          : 'Local Ollama: not running (Wikipedia/Weather/News/Windows Speech still work free).';
      } catch {
        dom.guideOllamaStatus.textContent = 'Free local Q&A + Windows Speech ready.';
      }
    }
    stopGuideClipboardPoll();
    if (api.checkClipboardKey) {
      guidePollTimer = setInterval(async () => {
        if (dom.setupGuide.classList.contains('hidden')) {
          stopGuideClipboardPoll();
          return;
        }
        try {
          const clip = await api.checkClipboardKey();
          if (clip && clip.found && clip.apiKey && clip.apiKey !== lastAutoTriedKey) {
            lastAutoTriedKey = clip.apiKey;
            await tryConnectApiKey(clip.apiKey, 'clipboard');
          }
        } catch {
          // ignore
        }
      }, 1000);
    }
  }

  function closeSetupGuide(markSeen = true) {
    stopGuideClipboardPoll();
    if (dom.setupGuide) dom.setupGuide.classList.add('hidden');
    if (markSeen && !currentConfig.setupGuideSeen && api.saveConfig) {
      api.saveConfig({ setupGuideSeen: true }).then((s) => { currentConfig = { ...currentConfig, ...s }; }).catch(() => {});
    }
  }

  if (dom.openGuideBtn) dom.openGuideBtn.addEventListener('click', openSetupGuide);
  if (dom.guideChipBtn) dom.guideChipBtn.addEventListener('click', openSetupGuide);
  if (dom.guideCloseBtn) dom.guideCloseBtn.addEventListener('click', () => closeSetupGuide(true));
  if (dom.guideOpenStudioBtn) {
    dom.guideOpenStudioBtn.addEventListener('click', () => {
      if (api.openAiStudio) api.openAiStudio();
      dom.guideStatus.className = 'guide-status warn';
      dom.guideStatus.textContent = 'Browser opened — click "Create API key" → "Copy", then come back!';
    });
  }
  if (dom.guideVerifyBtn) {
    dom.guideVerifyBtn.addEventListener('click', () => tryConnectApiKey(dom.guideKeyInput.value, 'manual'));
  }

  // Test Clock Bonk button inside Settings -> Desktop Mischief
  if (dom.testBonkBtn) {
    dom.testBonkBtn.addEventListener('click', async () => {
      const level = dom.mischiefLevelSelect ? dom.mischiefLevelSelect.value : 'playful';
      if (api.saveConfig) {
        const saved = await api.saveConfig({ mischiefLevel: level });
        applyConfigToUi(saved);
      }
      toggleSettings(false);
      handleUserPrompt('What time is it?');
    });
  }

  if (dom.assistantChips) {
    dom.assistantChips.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-prompt]');
      if (!btn) return;
      const promptText = btn.getAttribute('data-prompt');
      if (promptText) handleUserPrompt(promptText);
    });
  }

  if (api.onAlarmRinging) {
    api.onAlarmRinging(async (alarm) => {
      wakeFromNap();
      orb.spawnPulse(1.0);
      voice.playAlarmChime();
      const msg = `Alarm! ${alarm && alarm.label ? alarm.label : 'Time is up!'}`;
      showBubble(msg, '', 'Alarm');
      setVisualState('speaking');
      refreshMemoryStats();
      await voice.speak(msg);
      if (!voice.isListening && !isBusy) setVisualState('idle');
    });
  }

  if (api.onBrainUpdated) {
    api.onBrainUpdated(renderBrainStats);
  }

  dom.clearMemoryBtn.addEventListener('click', async () => {
    await api.resetAgent();
    clearSteps();
    toggleSettings(false);
    showBubble('Fresh chat! What would you like me to do?');
  });

  dom.clearNotesBtn.addEventListener('click', async () => {
    const saved = await api.clearMemory();
    applyConfigToUi(saved);
    showBubble('Memory notebook cleared.', '', 'Memory');
  });

  dom.promptForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = dom.promptInput.value.trim();
    if (!value) return;
    dom.promptInput.value = '';
    handleUserPrompt(value);
  });

  if (api.onStep) {
    api.onStep((payload) => {
      if (payload && payload.step) appendStep(payload.step);
    });
  }
  if (api.onTeamUpdated) {
    api.onTeamUpdated((snap) => {
      const count = snap && Array.isArray(snap.workers) ? snap.workers.length : 0;
      dom.teamPill.textContent = `Team: ${count}`;
      dom.teamPill.classList.toggle('hidden', count === 0);
      if (snap && snap.usage) {
        dom.usageStats.textContent = `Tokens: ${snap.usage.totalTokens || 0} (${snap.usage.calls || 0} calls)`;
      }
      if (snap && typeof snap.auditCount === 'number') {
        dom.auditStats.textContent = `Audit: ${snap.auditCount} event${snap.auditCount === 1 ? '' : 's'}`;
      }
    });
  }
  if (api.onApprovalQueued) {
    api.onApprovalQueued((item) => {
      if (item && !pendingApproval) {
        showApprovalCard(item);
        showBubble(`${item.requestedBy || 'Helper'} needs your approval to continue.`, '', 'Boss Gate');
      }
    });
  }
  if (api.onUsageUpdated) {
    api.onUsageUpdated((usage) => {
      dom.usageStats.textContent = `Tokens: ${usage.totalTokens || 0} (${usage.calls || 0} calls)`;
    });
  }
  if (api.onUpdateStatus) {
    api.onUpdateStatus((status) => {
      if (status && status.updateAvailable) {
        showBubble(`Update ready! Aura v${status.latestVersion} is available on GitHub Releases.`, '', 'Updater');
      }
    });
  }

  let appearancesMap = {};

  function renderLookStudio() {
    const role = dom.lookRoleSelect.value || 'boss';
    const appData = appearancesMap[role] || null;
    const activePreset = (appData && appData.stylePreset) || 'spirit';
    if (dom.lookPresetRow) {
      dom.lookPresetRow.querySelectorAll('.preset-btn').forEach((btn) => {
        const isCurrent = btn.getAttribute('data-preset') === activePreset && !(appData && appData.mode === 'avatar' && appData.dataUrl);
        btn.classList.toggle('active', isCurrent);
      });
    }
    if (appData && appData.dataUrl && appData.mode === 'avatar') {
      dom.lookPreview.src = appData.dataUrl;
      dom.lookPreview.classList.remove('hidden');
      dom.lookModeBtn.textContent = 'Mode: Avatar';
      dom.lookStatus.textContent = `Image: ${appData.originalName || 'custom reference'}`;
    } else if (appData && appData.dataUrl) {
      dom.lookPreview.src = appData.dataUrl;
      dom.lookPreview.classList.remove('hidden');
      dom.lookModeBtn.textContent = 'Mode: Style Match';
      dom.lookStatus.textContent = appData.styleNote
        ? `Style: ${appData.styleNote}`
        : `Preset: ${activePreset} (colors matched)`;
    } else {
      dom.lookPreview.classList.add('hidden');
      dom.lookPreview.removeAttribute('src');
      dom.lookModeBtn.textContent = 'Mode: Avatar';
      dom.lookStatus.textContent = `Look: ${activePreset.charAt(0).toUpperCase() + activePreset.slice(1)}`;
    }
    orb.setCustomAppearance(appearancesMap.boss || null);
  }

  dom.lookRoleSelect.addEventListener('change', renderLookStudio);

  if (dom.lookPresetRow) {
    dom.lookPresetRow.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-preset]');
      if (!btn || !api.setCharacterPreset) return;
      const role = dom.lookRoleSelect.value || 'boss';
      const preset = btn.getAttribute('data-preset');
      const res = await api.setCharacterPreset({ role, preset });
      if (res && res.ok && res.appearance) {
        appearancesMap[role] = res.appearance;
        renderLookStudio();
        const label = preset.charAt(0).toUpperCase() + preset.slice(1);
        showBubble(`Switched ${role} to ${label} look!`, '', 'Appearance');
        orb.spawnPulse(0.8);
      } else if (res && res.error) {
        dom.lookStatus.textContent = res.error;
      }
    });
  }

  dom.lookPickBtn.addEventListener('click', async () => {
    const role = dom.lookRoleSelect.value || 'boss';
    const res = await api.pickCharacterImage({ role, mode: 'avatar' });
    if (res && res.ok && res.appearance) {
      appearancesMap[role] = res.appearance;
      renderLookStudio();
      showBubble(`Updated ${role}'s look from your reference image!`, '', 'Appearance');
      orb.spawnPulse(0.75);
    } else if (res && res.error) {
      dom.lookStatus.textContent = res.error;
    }
  });

  dom.lookModeBtn.addEventListener('click', async () => {
    const role = dom.lookRoleSelect.value || 'boss';
    const cur = appearancesMap[role];
    if (!cur) {
      dom.lookStatus.textContent = 'Upload an image first!';
      return;
    }
    const nextMode = cur.mode === 'style' ? 'avatar' : 'style';
    const res = await api.setCharacterMode({ role, mode: nextMode });
    if (res && res.ok && res.appearance) {
      appearancesMap[role] = res.appearance;
      renderLookStudio();
    }
  });

  dom.lookMatchBtn.addEventListener('click', async () => {
    const role = dom.lookRoleSelect.value || 'boss';
    dom.lookMatchBtn.textContent = 'Matching...';
    const res = await api.matchCharacterStyle({ role });
    dom.lookMatchBtn.textContent = 'Match Colors';
    if (res && res.ok && res.appearance) {
      appearancesMap[role] = res.appearance;
      renderLookStudio();
      showBubble(`Matched ${role}'s colors from your reference image!`, '', 'Appearance');
      orb.spawnPulse(0.8);
    } else if (res && res.error) {
      dom.lookStatus.textContent = res.error;
    }
  });

  dom.lookResetBtn.addEventListener('click', async () => {
    const role = dom.lookRoleSelect.value || 'boss';
    const res = await api.resetCharacterLook(role);
    if (res && res.ok) {
      delete appearancesMap[role];
      renderLookStudio();
      showBubble(`Reset ${role} back to its default spirit look.`, '', 'Appearance');
    }
  });

  if (api.onAppearanceUpdated) {
    api.onAppearanceUpdated((payload) => {
      if (payload && payload.appearances) {
        appearancesMap = payload.appearances;
        renderLookStudio();
      }
    });
  }

  api.onCommand((cmd) => {
    if (!cmd || !cmd.type) return;
    wakeFromNap();
    if (cmd.type === 'stopped') {
      handsFreePaused = true;
      clearTimeout(continuousListenTimer);
      voice.configure({ continuousChat: false });
      dom.stopBtn.classList.add('hidden');
      isBusy = false;
      setVisualState('idle');
      showBubble('Stopped Aura and paused hands-free chat.', '', 'Stopped');
    } else if (cmd.type === 'listen') {
      handsFreePaused = false;
      voice.configure({ continuousChat: Boolean(currentConfig.followUpMode) });
      orb.spawnPulse(0.8);
      if (!voice.isListening) voice.startListening();
    } else if (cmd.type === 'toggle-listen') {
      toggleListening();
    } else if (cmd.type === 'wake') {
      orb.spawnPulse(0.75);
      showBubble('I am right here! What would you like me to do?');
    } else if (cmd.type === 'open-settings') {
      toggleSettings(true);
    } else if (cmd.type === 'config-updated' && cmd.config) {
      applyConfigToUi(cmd.config);
    }
  });

  async function boot() {
    const cfg = await api.getConfig();
    applyConfigToUi(cfg);
    if (api.getAppearances) {
      try {
        appearancesMap = (await api.getAppearances()) || {};
        renderLookStudio();
      } catch {
        // ignore
      }
    }

    const pool = GREETINGS[cfg.personality] || GREETINGS.buddy;
    const greeting = pool[Math.floor(Math.random() * pool.length)];
    showBubble(greeting);
    orb.spawnPulse(0.85);

    if (!voice.sttSupported) {
      dom.promptForm.classList.remove('hidden');
    }

    if (!cfg.hasApiKey && !cfg.setupGuideSeen) {
      setTimeout(() => { openSetupGuide(); }, 1100);
    }

    if (cfg.autoGreet !== false) {
      setTimeout(async () => {
        await voice.speak(greeting);
        if (canContinuousChat()) scheduleContinuousListen(350);
      }, 650);
    } else if (canContinuousChat()) {
      scheduleContinuousListen(900);
    }
  }

  boot();
})();
