'use strict';

const { spawn } = require('child_process');
const { normalizeModelId, DEFAULT_WORKER_MODEL } = require('./agent-brain');

/**
 * Transcribes a recorded mic audio clip (base64 WebM/OGG/WAV/MP4) using Gemini directly.
 * Works reliably inside Electron .exe where Chromium's built-in webkitSpeechRecognition fails!
 * Automatically detects Hindi, Hinglish, Tamil, English, and 20+ world languages.
 */
async function transcribeWithGemini({
  audioBase64,
  mimeType = 'audio/webm',
  apiKey,
  model = DEFAULT_WORKER_MODEL,
  langHint = 'auto',
  fetchImpl = globalThis.fetch
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) return { ok: false, error: 'No Gemini key connected.' };
  if (!audioBase64) return { ok: false, error: 'Empty audio recording.' };

  const activeModel = normalizeModelId(model, DEFAULT_WORKER_MODEL);
  const langRule = langHint && langHint !== 'auto'
    ? `Expected language locale: ${langHint}.`
    : 'Auto-detect whatever language the speaker uses (Hindi, Hinglish, English, Tamil, Bengali, Spanish, etc.).';

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            {
              text: `Transcribe the spoken audio verbatim into plain text only (no quotes, no commentary, no markdown). ${langRule} If the audio is silent or unintelligible, return an empty string.`
            },
            {
              inlineData: {
                mimeType: String(mimeType || 'audio/webm').split(';')[0],
                data: audioBase64
              }
            }
          ]
        }],
        generationConfig: { temperature: 0.0, maxOutputTokens: 200 }
      })
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: (payload.error && payload.error.message) || `Gemini Audio HTTP ${res.status}` };
    }
    const text = (payload.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || '')
      .join('')
      .trim()
      .replace(/^["'`]+|["'`]+$/g, '');
    return { ok: true, text, provider: 'gemini-audio' };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Audio transcription failed.' };
  }
}

/**
 * Free, zero-API-key Windows built-in speech recognition fallback using PowerShell System.Speech.
 * Works natively on Windows 10/11 desktops inside packaged Electron .exe builds!
 */
function listenWithWindowsSpeech({ timeoutSec = 8 } = {}) {
  if (process.platform !== 'win32') {
    return Promise.resolve({
      ok: false,
      unsupported: true,
      error: 'Built-in offline speech uses Windows System.Speech (available on Windows 10/11).'
    });
  }
  const sec = Math.max(3, Math.min(15, Number(timeoutSec) || 8));
  const psScript = [
    'Add-Type -AssemblyName System.Speech',
    '$rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine',
    '$rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))',
    '$rec.SetInputToDefaultAudioDevice()',
    `$rec.InitialSilenceTimeout = [TimeSpan]::FromSeconds(${sec})`,
    '$rec.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(1200)',
    '$res = $rec.Recognize()',
    'if ($res -ne $null) { Write-Output $res.Text }',
    '$rec.Dispose()'
  ].join('; ');

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (out) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(out);
    };
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { windowsHide: true });
    const timer = setTimeout(() => {
      try { proc.kill(); } catch { /* ignore */ }
      finish({ ok: false, error: 'Listening timed out.' });
    }, (sec + 5) * 1000);
    proc.stdout.on('data', (c) => { stdout += c.toString(); });
    proc.stderr.on('data', (c) => { stderr += c.toString(); });
    proc.on('error', (err) => finish({ ok: false, error: err.message }));
    proc.on('close', (code) => {
      const text = stdout.trim();
      if (code === 0) finish({ ok: true, text, provider: 'windows-speech' });
      else finish({ ok: false, error: stderr.trim() || 'Windows Speech Recognition could not hear a mic.' });
    });
  });
}

module.exports = {
  transcribeWithGemini,
  listenWithWindowsSpeech
};
