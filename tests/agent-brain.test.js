'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { AgentBrain, MAX_TOOL_ROUNDS, parseTimerRequest, trySafeArithmetic } = require('../src/agent-brain');
const { MemoryStore } = require('../src/memory-store');
const { createSkillExecutor, normalizeUrl } = require('../src/skills');
const { createTrayIconBuffer } = require('../src/tray-icon');

async function runTests() {
  assert.ok(MAX_TOOL_ROUNDS >= 8, 'Expected multi-step autonomous tool loop >= 8 rounds');

  // 1. Timer & Pomodoro parsing
  assert.strictEqual(parseTimerRequest('set a timer for 10 seconds').durationMs, 10000);
  const pom = parseTimerRequest('start a pomodoro');
  assert.strictEqual(pom.kind, 'pomodoro');
  assert.strictEqual(pom.durationMs, 1500000);
  assert.strictEqual(parseTimerRequest('what time is it'), null);

  // 2. Safe arithmetic & URL normalization
  assert.strictEqual(trySafeArithmetic('what is 12 * 8?'), '12 * 8 equals 96.');
  assert.strictEqual(trySafeArithmetic('process.exit(1)'), null);
  assert.strictEqual(normalizeUrl('github.com'), 'https://github.com/');
  assert.strictEqual(normalizeUrl('javascript:alert(1)'), null);

  // 3. Long-term memory persistence
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-agent-test-'));
  const wsDir = path.join(tmpDir, 'workspace');
  fs.mkdirSync(path.join(wsDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(wsDir, 'src', 'hello.js'), 'function greet() {\n  return "old";\n}\n', 'utf8');

  const memPath = path.join(tmpDir, 'memory.json');
  const memory = new MemoryStore(memPath);
  memory.remember('my name is Alex');
  memory.remember('prefer dark mode');
  memory.incrementPomodoro();

  const reloaded = new MemoryStore(memPath);
  assert.strictEqual(reloaded.data.userName, 'Alex');
  assert.strictEqual(reloaded.data.pomodoroCount, 1);
  assert.strictEqual(reloaded.forget('dark'), 1);

  // 4. Skills executor (coding agent tools + desktop skills)
  let openedUrl = null;
  let clip = 'hello clipboard';
  let autoEdit = false;
  let switchedPersonality = null;

  const skills = createSkillExecutor({
    memory: reloaded,
    getWorkspaceDir: () => wsDir,
    getAutoEdit: () => autoEdit,
    openExternal: async (url) => { openedUrl = url; return true; },
    readClipboard: () => clip,
    writeClipboard: (txt) => { clip = txt; },
    captureScreen: async () => ({ dataBase64: 'ZmFrZQ==', mimeType: 'image/png', width: 1280, height: 720 }),
    fetchImpl: async (url) => ({
      ok: true,
      json: async () => ({ AbstractText: 'Quantum computing uses qubits.', AbstractURL: 'https://example.com' }),
      text: async () => `<html><body><h1>Docs</h1><p>Fetched from ${url}</p><script>bad()</script></body></html>`
    }),
    searchRoots: [wsDir],
    onPersonalityChange: (mode) => { switchedPersonality = mode; }
  });

  // Coding tools: list_directory, search_code, read_file
  const lsRes = await skills.execute('list_directory', { maxDepth: 2 });
  assert.strictEqual(lsRes.result.ok, true);
  assert.ok(lsRes.result.entries.some((e) => e.includes('hello.js')));

  const grepRes = await skills.execute('search_code', { query: 'greet' });
  assert.strictEqual(grepRes.result.ok, true);
  assert.strictEqual(grepRes.result.count, 1);
  assert.strictEqual(grepRes.result.matches[0].line, 1);

  const readRes = await skills.execute('read_file', { filePath: 'src/hello.js', startLine: 1, endLine: 3 });
  assert.strictEqual(readRes.result.ok, true);
  assert.match(readRes.result.content, /2:   return "old";/);

  // Boundary enforcement: cannot escape workspace via ../
  const escapeWrite = await skills.execute('write_file', { filePath: '../escape.txt', content: 'nope' });
  assert.strictEqual(escapeWrite.result.ok, false);

  // Ask-first approval mode for edits
  const askEdit = await skills.execute('edit_file', {
    filePath: 'src/hello.js',
    targetContent: '"old"',
    replacementContent: '"new"',
    reason: 'Update greeting'
  });
  assert.strictEqual(askEdit.action.type, 'approval_required');
  assert.strictEqual(askEdit.action.kind, 'file_write');
  assert.match(fs.readFileSync(path.join(wsDir, 'src', 'hello.js'), 'utf8'), /"old"/);

  // Auto-edit mode applies file writes & edits inside workspace immediately
  autoEdit = true;
  const autoEditRes = await skills.execute('edit_file', {
    filePath: 'src/hello.js',
    targetContent: '"old"',
    replacementContent: '"new"',
    reason: 'Update greeting'
  });
  assert.strictEqual(autoEditRes.result.applied, true);
  assert.match(fs.readFileSync(path.join(wsDir, 'src', 'hello.js'), 'utf8'), /"new"/);

  const autoWriteRes = await skills.execute('write_file', { filePath: 'src/note.txt', content: 'hello aura' });
  assert.strictEqual(autoWriteRes.result.applied, true);
  assert.strictEqual(fs.readFileSync(path.join(wsDir, 'src', 'note.txt'), 'utf8'), 'hello aura');

  // Web fetch strips <script> tags cleanly
  const fetchRes = await skills.execute('web_fetch_url', { url: 'https://example.com/docs' });
  assert.strictEqual(fetchRes.result.ok, true);
  assert.match(fetchRes.result.text, /Fetched from https:\/\/example\.com\/docs/);
  assert.ok(!fetchRes.result.text.includes('bad()'));

  // Desktop companion skills
  await skills.execute('open_app_or_url', { target: 'youtube' });
  assert.strictEqual(openedUrl, 'https://www.youtube.com');
  assert.strictEqual((await skills.execute('read_clipboard', {})).result.text, 'hello clipboard');
  await skills.execute('write_clipboard', { text: 'updated' });
  assert.strictEqual(clip, 'updated');
  assert.match((await skills.execute('web_search', { query: 'quantum' })).result.summary, /qubits/i);
  assert.strictEqual((await skills.execute('run_terminal_command', { command: 'npm test', reason: 'Verify' })).action.kind, 'shell');
  await skills.execute('switch_personality', { mode: 'jarvis' });
  assert.strictEqual(switchedPersonality, 'jarvis');

  // 5. Demo mode coding commands
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const demoBrain = new AgentBrain({ skills, memory: reloaded, getWorkspaceDir: () => wsDir });
  assert.strictEqual((await demoBrain.respond('list workspace')).skill, 'Workspace');
  assert.match((await demoBrain.respond('search code for greet')).text, /hello\.js:1/);
  assert.strictEqual((await demoBrain.respond('read file src/hello.js')).skill, 'Read File');
  assert.strictEqual((await demoBrain.respond('run command echo hi')).action.type, 'approval_required');

  // 6. Autonomous Gemini multi-step tool loop + Vision + live step callbacks
  const observedSteps = [];
  let round = 0;
  let sawImagePart = false;
  const liveBrain = new AgentBrain({
    apiKey: 'test-key',
    skills,
    memory: reloaded,
    getWorkspaceDir: () => wsDir,
    onStep: (s) => observedSteps.push(s),
    fetchImpl: async (_url, init) => {
      round += 1;
      const body = JSON.parse(init.body);
      if (round === 1) {
        return {
          ok: true,
          json: async () => ({
            candidates: [{
              content: {
                parts: [
                  { functionCall: { name: 'list_directory', args: { maxDepth: 2 } } },
                  { functionCall: { name: 'look_at_screen', args: { question: 'Check UI' } } }
                ]
              }
            }]
          })
        };
      }
      const lastParts = body.contents[body.contents.length - 1].parts;
      sawImagePart = lastParts.some((p) => p.inlineData && p.inlineData.data === 'ZmFrZQ==');
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{ text: 'I inspected your workspace and desktop screen successfully!' }]
            }
          }]
        })
      };
    }
  });

  const multiReply = await liveBrain.respond('Inspect my project and screen');
  assert.strictEqual(multiReply.source, 'gemini');
  assert.strictEqual(sawImagePart, true);
  assert.ok(observedSteps.length >= 2);
  assert.match(multiReply.text, /successfully/i);

  // 7. Verify generated PNG & Windows ICO assets
  const png = createTrayIconBuffer(32);
  assert.deepStrictEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);

  const icoPath = path.join(__dirname, '..', 'assets', 'icon.ico');
  const icoBuf = fs.readFileSync(icoPath);
  assert.strictEqual(icoBuf.readUInt16LE(0), 0); // reserved
  assert.strictEqual(icoBuf.readUInt16LE(2), 1); // icon type
  assert.ok(icoBuf.readUInt16LE(4) >= 3, 'Expected multi-size ICO entries');

  if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log('All Aura coding agent, desktop skills, vision, memory, and EXE asset tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
