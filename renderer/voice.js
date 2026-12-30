(() => {
  'use strict';

  const PREFERRED_VOICE_PATTERNS = [
    /Google US English/i,
    /Samantha/i,
    /Aria/i,
    /Jenny/i,
    /Natural/i,
    /Enhanced/i,
    /Microsoft Zira/i
  ];

  class VoiceEngine {
    constructor(callbacks = {}) {
      this.onInterim = callbacks.onInterim || (() => {});
      this.onFinal = callbacks.onFinal || (() => {});
      this.onStateChange = callbacks.onStateChange || (() => {});
      this.onAudioLevel = callbacks.onAudioLevel || (() => {});
      this.onSilence = callbacks.onSilence || (() => {});
      this.onError = callbacks.onError || (() => {});
      this.onVoicesLoaded = callbacks.onVoicesLoaded || (() => {});

      this.recognition = null;
      this.isListening = false;
      this.isSpeaking = false;
      this.muted = false;
      this.continuousChat = false;
      this.useGeminiAudio = false;
      this.rate = 1.0;
      this.voiceName = '';
      this.lang = 'auto';
      this.activeLang = 'en-IN';
      this.autoAdaptLang = true;

      this.mediaStream = null;
      this.mediaRecorder = null;
      this.audioContext = null;
      this.analyser = null;
      this.levelRaf = null;
      this.voices = [];

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      this.sttSupported = Boolean(SpeechRec || (window.auraAPI && (window.auraAPI.listenWindowsSpeech || window.auraAPI.transcribeAudio)) || typeof window.MediaRecorder !== 'undefined');
      this.ttsSupported = Boolean(window.speechSynthesis);

      if (this.ttsSupported) {
        this.loadVoices();
        window.speechSynthesis.addEventListener('voiceschanged', () => this.loadVoices());
      }
    }

    loadVoices() {
      if (!this.ttsSupported) return [];
      this.voices = window.speechSynthesis.getVoices() || [];
      this.onVoicesLoaded(this.voices);
      return this.voices;
    }

    configure({ muted, rate, voiceName, lang, continuousChat, useGeminiAudio }) {
      if (typeof muted === 'boolean') this.muted = muted;
      if (typeof rate === 'number' && Number.isFinite(rate)) {
        this.rate = Math.max(0.7, Math.min(1.5, rate));
      }
      if (typeof voiceName === 'string') this.voiceName = voiceName;
      if (typeof lang === 'string' && lang.trim()) {
        this.lang = lang.trim();
        this.autoAdaptLang = this.lang === 'auto';
        if (!this.autoAdaptLang) this.activeLang = this.lang;
      }
      if (typeof continuousChat === 'boolean') this.continuousChat = continuousChat;
      if (typeof useGeminiAudio === 'boolean') this.useGeminiAudio = useGeminiAudio;
      if (this.muted) {
        this.stopSpeaking();
      }
    }

    setActiveLang(bcp47) {
      if (typeof bcp47 === 'string' && bcp47.trim() && bcp47 !== 'auto') {
        this.activeLang = bcp47.trim();
      }
    }

    getRecognitionLang() {
      return this.lang === 'auto' ? (this.activeLang || 'en-IN') : this.lang;
    }

    pickVoice(targetLang = '') {
      if (!this.voices.length) this.loadVoices();
      const wanted = String(targetLang || (this.autoAdaptLang ? this.activeLang : this.lang) || 'en-IN').toLowerCase();
      const wantedPrefix = wanted.split('-')[0];

      // Auto-pick native voice matching detected language when auto-adapting (unless English uses user's explicit voice)
      if (this.autoAdaptLang && wantedPrefix && wantedPrefix !== 'en') {
        const exact = this.voices.find((v) => String(v.lang || '').toLowerCase() === wanted);
        if (exact) return exact;
        const prefixMatch = this.voices.find((v) => String(v.lang || '').toLowerCase().startsWith(wantedPrefix));
        if (prefixMatch) return prefixMatch;
      }

      if (this.voiceName) {
        const chosen = this.voices.find((v) => v.name === this.voiceName);
        if (chosen) return chosen;
      }
      const exactLocale = this.voices.find((v) => String(v.lang || '').toLowerCase() === wanted);
      if (exactLocale) return exactLocale;
      for (const pattern of PREFERRED_VOICE_PATTERNS) {
        const match = this.voices.find((v) => pattern.test(v.name) && /^en/i.test(v.lang));
        if (match) return match;
      }
      return this.voices.find((v) => /^en/i.test(v.lang)) || this.voices[0] || null;
    }

    speak(text, targetLang = '') {
      const content = String(text || '').trim();
      if (!content || this.muted || !this.ttsSupported) {
        return Promise.resolve();
      }

      this.stopSpeaking();
      this.stopListening();

      return new Promise((resolve) => {
        const utterance = new SpeechSynthesisUtterance(content);
        const langToUse = targetLang || (this.autoAdaptLang ? this.activeLang : this.lang) || 'en-IN';
        const voice = this.pickVoice(langToUse);
        if (voice) utterance.voice = voice;
        utterance.lang = (voice && voice.lang) || langToUse;
        utterance.rate = this.rate;
        utterance.pitch = 1.03;

        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          this.isSpeaking = false;
          this.onStateChange('idle');
          resolve();
        };

        utterance.onstart = () => {
          this.isSpeaking = true;
          this.onStateChange('speaking');
        };
        utterance.onend = finish;
        utterance.onerror = finish;

        try {
          window.speechSynthesis.speak(utterance);
          // Safety guard in case Chromium skips onend on long utterances.
          setTimeout(finish, Math.min(35000, Math.max(5000, content.length * 110)));
        } catch {
          finish();
        }
      });
    }

    stopSpeaking() {
      if (this.ttsSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
      if (this.isSpeaking) {
        this.isSpeaking = false;
        this.onStateChange('idle');
      }
    }

    async startMicMeter() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      try {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.audioContext = new AudioCtx();
        const source = this.audioContext.createMediaStreamSource(this.mediaStream);
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 256;
        source.connect(this.analyser);

        const data = new Uint8Array(this.analyser.frequencyBinCount);
        const pump = () => {
          if (!this.analyser || !this.isListening) return;
          this.analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length / 110;
          this.onAudioLevel(Math.min(1, avg));
          this.levelRaf = requestAnimationFrame(pump);
        };
        pump();
      } catch {
        // Mic visualizer is optional; recognition error handler notifies user if mic is denied.
      }
    }

    stopMicMeter() {
      if (this.levelRaf) {
        cancelAnimationFrame(this.levelRaf);
        this.levelRaf = null;
      }
      if (this.mediaStream) {
        this.mediaStream.getTracks().forEach((t) => t.stop());
        this.mediaStream = null;
      }
      if (this.audioContext) {
        this.audioContext.close().catch(() => {});
        this.audioContext = null;
      }
      this.analyser = null;
      this.onAudioLevel(0);
    }

    async startListening() {
      this.stopSpeaking();
      if (this.isListening) return true;

      const api = window.auraAPI;
      const useGeminiAudio = Boolean(
        api && api.transcribeAudio && this.useGeminiAudio &&
        navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
        typeof window.MediaRecorder !== 'undefined'
      );

      // Path 1: Real mic capture + live VAD -> Gemini Audio (Hindi, Hinglish & all languages!)
      if (useGeminiAudio) {
        return this.startVadRecording();
      }

      // Path 2: Zero-key offline Windows built-in Speech Recognition (System.Speech)!
      if (api && api.listenWindowsSpeech) {
        this.isListening = true;
        this.onStateChange('listening');
        this.onInterim(this.continuousChat ? 'Listening (Windows offline ear)...' : 'Listening...');
        this.startMicMeter();
        try {
          const res = await api.listenWindowsSpeech({ timeoutSec: 8 });
          this.isListening = false;
          this.stopMicMeter();
          if (res && res.ok && res.text && res.text.trim()) {
            this.playDoneChime();
            this.onFinal(res.text.trim());
          } else if (res && res.ok && this.continuousChat) {
            this.onSilence();
          } else if (res && res.unsupported) {
            this.onError('Offline mic uses Windows Speech (or connect a free Gemini key in Setup Guide for voice in any language).');
          } else if (this.continuousChat) {
            this.onSilence();
          } else {
            this.onStateChange('idle');
          }
          return true;
        } catch {
          this.isListening = false;
          this.stopMicMeter();
          this.onStateChange('idle');
          return false;
        }
      }

      this.onError('Click "Connect API" for multilingual voice, or type below!');
      return false;
    }

    async startVadRecording() {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        this.isListening = false;
        this.onError('Microphone blocked — allow mic access in Windows Settings or type below.');
        return false;
      }

      this.mediaStream = stream;
      const chunks = [];
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
      const mimeType = preferredTypes.find((t) => window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      this.mediaRecorder = recorder;
      this.isListening = true;
      this.onStateChange('listening');
      this.onInterim(this.continuousChat ? 'Listening hands-free...' : 'Listening...');

      let heardSpeech = false;
      let lastSpeechAt = Date.now();
      const startedAt = Date.now();
      let stoppedManually = false;
      this._cancelCurrentVad = () => { stoppedManually = true; };

      // Live audio level + Voice Activity Detection
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          this.audioContext = new AudioCtx();
          const source = this.audioContext.createMediaStreamSource(stream);
          this.analyser = this.audioContext.createAnalyser();
          this.analyser.fftSize = 256;
          source.connect(this.analyser);
          const data = new Uint8Array(this.analyser.frequencyBinCount);
          const pump = () => {
            if (!this.analyser || !this.isListening) return;
            this.analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            const lvl = Math.min(1, sum / data.length / 85);
            this.onAudioLevel(lvl);
            const now = Date.now();
            if (lvl > 0.14) {
              heardSpeech = true;
              lastSpeechAt = now;
            }
            // Auto-stop ~1.25s after user finishes talking, or max 10s
            if (heardSpeech && now - lastSpeechAt > 1250 && now - startedAt > 900) {
              this.stopListening(true);
              return;
            }
            if (!heardSpeech && now - startedAt > 6500) {
              this.stopListening(true);
              return;
            }
            if (now - startedAt > 11000) {
              this.stopListening(true);
              return;
            }
            this.levelRaf = requestAnimationFrame(pump);
          };
          pump();
        } catch {
          // ignore meter error
        }
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        this.isListening = false;
        this.mediaRecorder = null;
        this.stopMicMeter();
        if (stoppedManually) {
          this.onStateChange('idle');
          return;
        }
        if (!heardSpeech || !chunks.length) {
          if (this.continuousChat) this.onSilence();
          else this.onStateChange('idle');
          return;
        }
        this.playDoneChime();
        this.onStateChange('thinking');
        this.onInterim('Transcribing...');
        try {
          const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
          const buf = await blob.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
          const base64 = btoa(binary);
          const tr = await window.auraAPI.transcribeAudio({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            langHint: this.lang || 'auto'
          });
          if (tr && tr.ok && tr.text && tr.text.trim()) {
            this.onFinal(tr.text.trim());
          } else if (this.continuousChat) {
            this.onSilence();
          } else {
            this.onStateChange('idle');
          }
        } catch {
          if (this.continuousChat) this.onSilence();
          else this.onError('Could not transcribe audio.');
        }
      };

      try {
        recorder.start(200);
        return true;
      } catch {
        this.isListening = false;
        this.stopMicMeter();
        this.onError('Could not start recording.');
        return false;
      }
    }

    stopListening(keepResult = false) {
      if (!keepResult && this._cancelCurrentVad) {
        this._cancelCurrentVad();
      }
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        try { this.mediaRecorder.stop(); } catch { /* ignore */ }
      }
      if (this.recognition && this.isListening) {
        try { this.recognition.stop(); } catch { /* ignore */ }
      }
      this.isListening = false;
      this.stopMicMeter();
    }

    playDoneChime() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(780, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.19);
        setTimeout(() => ctx.close().catch(() => {}), 260);
      } catch {
        // optional
      }
    }

    playWakeChime() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.14);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.26);
        setTimeout(() => ctx.close().catch(() => {}), 350);
      } catch {
        // chime optional
      }
    }

    playAlarmChime() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        [0, 0.28, 0.56].forEach((delay, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(idx === 2 ? 1046.5 : 880, ctx.currentTime + delay);
          gain.gain.setValueAtTime(0.11, ctx.currentTime + delay);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.24);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + delay);
          osc.stop(ctx.currentTime + delay + 0.25);
        });
        setTimeout(() => ctx.close().catch(() => {}), 1100);
      } catch {
        // alarm chime optional
      }
    }

    startWakeWord(onWake) {
      this.wakeWordEnabled = true;
      this.onWake = onWake || (() => {});
      if (!this.sttSupported || this.wakeRec || this.isListening || this.isSpeaking) return false;

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = new SpeechRec();
      rec.lang = this.getRecognitionLang();
      rec.interimResults = true;
      rec.continuous = true;

      rec.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const phrase = String(event.results[i][0].transcript || '').toLowerCase();
          if (/\b(?:hey aura|ok aura|okay aura|wake up aura|hi aura)\b/.test(phrase)) {
            this.stopWakeWord(true);
            this.playWakeChime();
            this.onWake();
            return;
          }
        }
      };

      rec.onerror = (event) => {
        if (event && (event.error === 'not-allowed' || event.error === 'service-not-allowed')) {
          this.wakeWordEnabled = false;
        }
      };

      rec.onend = () => {
        this.wakeRec = null;
        if (this.wakeWordEnabled && !this.isListening && !this.isSpeaking) {
          setTimeout(() => {
            if (this.wakeWordEnabled && !this.wakeRec && !this.isListening && !this.isSpeaking) {
              this.startWakeWord(this.onWake);
            }
          }, 900);
        }
      };

      this.wakeRec = rec;
      try {
        rec.start();
        return true;
      } catch {
        this.wakeRec = null;
        return false;
      }
    }

    stopWakeWord(temporary = false) {
      if (!temporary) this.wakeWordEnabled = false;
      if (this.wakeRec) {
        try {
          this.wakeRec.stop();
        } catch {
          // ignore
        }
        this.wakeRec = null;
      }
    }
  }

  window.VoiceEngine = VoiceEngine;
})();
