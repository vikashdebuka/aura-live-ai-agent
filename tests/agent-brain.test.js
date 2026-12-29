'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { AgentBrain, MAX_TOOL_ROUNDS, parseTimerRequest, trySafeArithmetic } = require('../src/agent-brain');
const { CheckpointStore } = require('../src/checkpoints');
const { MemoryStore } = require('../src/memory-store');
const { createSkillExecutor, normalizeUrl } = require('../src/skills');
const { TeamManager, ROLE_DEFS } = require('../src/team-manager');
const { createTrayIconBuffer } = require('../src/tray-icon');
const { checkForUpdates, isNewerVersion } = require('../src/updater');

async function runTests() {
  assert.ok(MAX_TOOL_ROUNDS >= 8);

  // 1. Semver updater check
  assert.strictEqual(isNewerVersion('2.0.0', '1.0.0'), true);
  assert.strictEqual(isNewerVersion('1.2.0', '1.2.0'), false);
  assert.strictEqual(isNewerVersion('1.0.9', '1.1.0'), false);
  const upd = await checkForUpdates({
    currentVersion: '1.0.0',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        tag_name: 'v2.0.0',
        name: 'Aura v2.0',
        html_url: 'https://github.com/vikashdebuka/aura-live-ai-agent/releases/tag/v2.0.0',
        assets: [{ name: 'Aura-Setup-2.0.0.exe', browser_download_url: 'https://example.com/Aura-Setup-2.0.0.exe' }]
      })
    })
  });
  assert.strictEqual(upd.updateAvailable, true);
  assert.strictEqual(upd.latestVersion, '2.0.0');
  assert.match(upd.downloadUrl, /Aura-Setup-2\.0\.0\.exe/);

  // 2. Timer, math, URL helpers
  assert.strictEqual(parseTimerRequest('start a pomodoro').kind, 'pomodoro');
  assert.strictEqual(trySafeArithmetic('what is 12 * 8?'), '12 * 8 equals 96.');
  assert.strictEqual(normalizeUrl('javascript:alert(1)'), null);

  // 3. Setup temp workspace + memory + checkpoints
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-v2-test-'));
  const wsDir = path.join(tmpDir, 'workspace');
  fs.mkdirSync(path.join(wsDir, 'src'), { recursive: true });
  const helloPath = path.join(wsDir, 'src', 'hello.js');
  fs.writeFileSync(helloPath, 'export const msg = "v1";\n', 'utf8');

  const memory = new MemoryStore(path.join(tmpDir, 'memory.json'));
  memory.remember('my name is Alex');
  assert.strictEqual(memory.data.userName, 'Alex');

  const checkpoints = new CheckpointStore();
  const team = new TeamManager({ getWorkerModel: () => 'gemini-2.0-flash' });

  // 4. File lock safety + checkpoint undo
  assert.strictEqual(team.acquireFileLock(helloPath, 'coder-1').ok, true);
  assert.strictEqual(team.acquireFileLock(helloPath, 'coder-2').ok, false);
  team.releaseWorkerLocks('coder-1');
  assert.strictEqual(team.acquireFileLock(helloPath, 'coder-2').ok, true);
  team.releaseWorkerLocks('coder-2');

  let autoEdit = true;
  const bossSkills = createSkillExecutor({
    memory,
    checkpoints,
    teamManager: team,
    ownerId: 'boss',
    ownerName: 'Aura',
    getWorkspaceDir: () => wsDir,
    getAutoEdit: () => autoEdit,
    isDemoMode: () => true
  });

  await bossSkills.execute('edit_file', {
    filePath: 'src/hello.js',
    targetContent: '"v1"',
    replacementContent: '"v2"',
    reason: 'Bump greeting'
  });
  assert.match(fs.readFileSync(helloPath, 'utf8'), /"v2"/);

  const undoRes = await bossSkills.execute('undo_last_edit', {});
  assert.strictEqual(undoRes.result.ok, true);
  assert.match(fs.readFileSync(helloPath, 'utf8'), /"v1"/);

  // Undo of a newly created file deletes it cleanly
  await bossSkills.execute('write_file', { filePath: 'src/temp.txt', content: 'bye' });
  assert.strictEqual(fs.existsSync(path.join(wsDir, 'src', 'temp.txt')), true);
  checkpoints.undoLast();
  assert.strictEqual(fs.existsSync(path.join(wsDir, 'src', 'temp.txt')), false);

  // 5. Role-scoped permissions (Researcher cannot write files!)
  const researcherSkills = createSkillExecutor({
    memory,
    checkpoints,
    teamManager: team,
    ownerId: 'res-1',
    ownerName: 'Leaf',
    allowedTools: ROLE_DEFS.researcher.allowedTools,
    getWorkspaceDir: () => wsDir,
    getAutoEdit: () => true
  });
  const deniedWrite = await researcherSkills.execute('write_file', { filePath: 'src/hack.txt', content: 'no' });
  assert.strictEqual(deniedWrite.result.ok, false);
  assert.match(deniedWrite.result.error, /permission/i);

  // 6. Hire Team creatures + collect results + dismiss + usage metering
  const spawned = [];
  team.on('worker-spawned', (w) => spawned.push(w));
  const hireRes = team.hireAgent({ role: 'researcher', task: 'Inspect repo', isDemo: true });
  assert.strictEqual(hireRes.ok, true);
  assert.strictEqual(hireRes.worker.accessory, 'leaf');
  const hireCoder = team.hireAgent({ role: 'coder', task: 'Build UI', pin: true, isDemo: true });
  assert.strictEqual(hireCoder.ok, true);
  assert.strictEqual(spawned.length, 2);

  const collected = await team.collectResults({ wait: true });
  assert.strictEqual(collected.workers.length, 2);
  assert.ok(collected.workers.every((w) => w.status === 'done'));

  const dismissed = team.dismissAll(true); // keep pinned coder
  assert.strictEqual(dismissed.length, 1);
  assert.strictEqual(team.listWorkers().length, 1);

  team.enqueueApproval({ kind: 'shell', command: 'npm test', reason: 'Verify' }, 'Bolt', 'tester');
  assert.strictEqual(team.shiftApproval().requestedBy, 'Bolt');

  // 7. Token usage tracking via Gemini usageMetadata
  const liveBrain = new AgentBrain({
    apiKey: 'test-key',
    skills: bossSkills,
    memory,
    onUsage: (u, author) => team.recordUsage(u, author),
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'All clear!' }] } }],
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40, totalTokenCount: 160 }
      })
    })
  });
  await liveBrain.respond('Ping');
  assert.strictEqual(team.usage.totalTokens, 160);
  assert.strictEqual(team.usage.calls, 1);

  // 8. Demo Mode team hiring command
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const demoBrain = new AgentBrain({ skills: bossSkills, memory, getWorkspaceDir: () => wsDir });
  const teamReply = await demoBrain.respond('hire a tester and designer');
  assert.strictEqual(teamReply.skill, 'Team');
  assert.ok(teamReply.actions.some((a) => a.type === 'worker_spawned'));
  await team.collectResults({ wait: true });

  // 9. Icons validity
  const png = createTrayIconBuffer(32);
  assert.deepStrictEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const ico = fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon.ico'));
  assert.strictEqual(ico.readUInt16LE(0), 0);
  assert.strictEqual(ico.readUInt16LE(2), 1);

  if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('All Aura v2.0 Creature Team, Undo, Lock, Routing, Updater & EXE tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
