import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const loadBundledModule = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  const source = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
};

const createMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(index) { return Array.from(map.keys())[index] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
};

test('Round 7: replaceTextInTavernMessages and findMessageIds preserve <<<YCY_IMMERSIVE>>> JSON envelopes', async () => {
  const { findMessageIds, replaceTextInTavernMessages } = await loadBundledModule('../src/core/tavern/messageFinder.ts');
  const envelopeContent = '林夏轻声说你好。\n\n<<<YCY_IMMERSIVE>>>\n{"mood":"林夏开心","place":"林夏公寓"}\n<<<END_YCY_IMMERSIVE>>>';
  const messages = [
    { id: 'm1', role: 'assistant', content: envelopeContent, candidateReplies: [envelopeContent], activeCandidateIndex: 0 },
  ];

  // Searching JSON-only field should NOT match prose
  assert.deepEqual(findMessageIds(messages, '公寓'), []);
  assert.deepEqual(findMessageIds(messages, '轻声说'), ['m1']);

  // Batch replacing "林夏" must replace prose only and leave JSON intact
  const { nextMessages, matchedMessages, totalReplacements } = replaceTextInTavernMessages(messages, '林夏', '苏晚');
  assert.equal(matchedMessages, 1);
  assert.equal(totalReplacements, 1);
  assert.match(nextMessages[0].content, /^苏晚轻声说你好。/);
  assert.match(nextMessages[0].content, /"mood":"林夏开心"/);
  assert.match(nextMessages[0].content, /"place":"林夏公寓"/);
  assert.equal(nextMessages[0].candidateReplies[0], nextMessages[0].content);
});

test('Round 7: buildArchiveBranchTree safely breaks multi-node parent cycles', async () => {
  const { buildArchiveBranchTree } = await loadBundledModule('../src/components/tavern/TavernBranchTreeModal.tsx');
  const archives = [
    { id: 'a', title: 'A', kind: 'branch', createdAt: 100, updatedAt: 100, parentArchiveId: 'b', messages: [] },
    { id: 'b', title: 'B', kind: 'branch', createdAt: 200, updatedAt: 200, parentArchiveId: 'a', messages: [] },
    { id: 'c', title: 'C', kind: 'checkpoint', createdAt: 300, updatedAt: 300, parentArchiveId: 'b', messages: [] },
  ];
  const roots = buildArchiveBranchTree(archives);
  assert.ok(roots.length >= 1, 'cyclic archive graph must yield at least one root');
  const visited = new Set();
  const walk = (nodes) => {
    for (const node of nodes) {
      assert.equal(visited.has(node.archive.id), false, `cycle detected on node ${node.archive.id}`);
      visited.add(node.archive.id);
      walk(node.children);
    }
  };
  walk(roots);
  assert.deepEqual(Array.from(visited).sort(), ['a', 'b', 'c']);
});

test('Round 7: buildTavernSandboxSrcDoc preserves absolute message_id indices past 24 messages', async () => {
  const { buildTavernSandboxSrcDoc } = await loadBundledModule('../src/components/tavern/TavernSandboxFrame.tsx');
  const doc = buildTavernSandboxSrcDoc('<div>hello</div>', {
    charName: 'Alice',
    userName: 'Bob',
    messageId: 'm_105',
    messageIndex: 105,
    messages: [
      { id: 'm_104', message_id: 104, role: 'user', content: 'hi' },
      { id: 'm_105', message_id: 105, role: 'assistant', content: 'hello' },
    ],
    variables: {},
  });
  assert.match(doc, /"message_id":104/);
  assert.match(doc, /"message_id":105/);
  assert.match(doc, /"messageIndex":105/);
});

test('Round 7: extractPlainTextFromHtml strips style/script/HTML while preserving math expressions', async () => {
  const { extractPlainTextFromHtml, prepareTavernSpeechText } = await loadBundledModule('../src/core/tavern/tavernVoice.ts');
  const html = '<!DOCTYPE html><html><head><style>body{color:red}</style><script>alert(1)</script></head><body><div class="card"><p>第一句&nbsp;你好</p><p>第二句</p></div></body></html>';
  const plain = extractPlainTextFromHtml(html);
  assert.doesNotMatch(plain, /color:red|alert|<!DOCTYPE|<div/i);
  assert.match(plain, /第一句 你好/);
  assert.match(plain, /第二句/);
  assert.equal(prepareTavernSpeechText('当 a < b 且 c > d 时成立'), '当 a < b 且 c > d 时成立');
});

test('Round 7: buildGeminiGeneratePayload prepends user turn when history starts with assistant', async () => {
  const { buildGeminiGeneratePayload } = await loadBundledModule('../src/core/ai/nativeProviderAdapters.ts');
  const payload = buildGeminiGeneratePayload({
    model: 'gemini-2.5-flash',
    temperature: 0.7,
    maxTokens: 1024,
    messages: [
      { role: 'system', content: 'You are helpful.' },
      { role: 'assistant', content: '你好，欢迎来到酒馆！' },
    ],
  });
  assert.equal(payload.contents[0].role, 'user');
  assert.equal(payload.contents[1].role, 'model');
});

test('Round 7: DeviceManager rest-frame preservePattern & re-entrant E-Stop coalescing', async () => {
  const originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  delete globalThis.__YCY_DEVICE_MANAGER__;
  const { DeviceManager } = await loadBundledModule('../src/core/deviceManager.ts');
  const dm = DeviceManager.getInstance();
  try {
    dm.updateSafetyConfig({ emergencyLock: false, maxToyMotorARate: 100, maxToyMotorBRate: 100, maxToyMotorCRate: 100 });
    await dm.switchMode('ble');
    dm.bleManagers.toy.isConnected = () => true;
    dm.bleManagers.toy.sendPacket = async () => {};
    dm.currentState.devices.toy.isConnected = true;
    dm.currentState.connectionStatus = 'connected';

    // Start a pattern with rest frames (edging_tease has [0, 0, 0, ...] rest frames)
    await dm.playToyPattern('edging_tease', 10);
    const activePatternName = dm.getState().toy.activePattern;
    assert.ok(typeof activePatternName === 'string' && activePatternName.length > 0, 'edging_tease should set activePattern');
    // Calling setToyMotor(0, 0, 0, { preservePattern: true }) must NOT kill activePattern
    await dm.setToyMotor(0, 0, 0, { preservePattern: true });
    assert.equal(dm.getState().toy.activePattern, activePatternName);
    // Calling setToyMotor(0, 0, 0) without preservePattern MUST clear activePattern
    await dm.setToyMotor(0, 0, 0);
    assert.equal(dm.getState().toy.activePattern, null);

    // Re-entrant emergencyStop from subscriber must be coalesced without crashing or re-notifying
    let listenerCalls = 0;
    const unsub = dm.subscribeEmergencyStop(() => {
      listenerCalls += 1;
      void dm.emergencyStop();
    });
    try {
      await dm.latchEmergencyStop();
      assert.equal(listenerCalls, 1);
      assert.equal(dm.getSafetyConfig().emergencyLock, true);
    } finally {
      unsub();
    }
  } finally {
    dm.updateSafetyConfig({ emergencyLock: false });
    await dm.emergencyStop().catch(() => undefined);
    dm.simulator?.destroy?.();
    delete globalThis.__YCY_DEVICE_MANAGER__;
    if (originalLocalStorage) globalThis.localStorage = originalLocalStorage;
    else delete globalThis.localStorage;
  }
});

test('Round 7: HardwareLorebookEngine executes toy_pattern in default persistent mode', async () => {
  // Note: importing hardwareLorebook pulls in useAppStore's background intervals; verify contract directly
  const src = await readFile(new URL('../src/core/tavern/hardwareLorebook.ts', import.meta.url), 'utf8');
  assert.match(
    src,
    /else if \(act\.type === 'toy_pattern' && act\.target\) \{\s*const patternSec = aiDurationSec !== null \? aiDurationSec : Math\.max\(1, Math\.min\(300, act\.durationSec \|\| 20\)\);\s*await dev\.playToyPattern\(act\.target, patternSec\);/,
  );
  assert.doesNotMatch(src, /else if \(act\.type === 'toy_pattern' && act\.target && aiDurationSec !== null\)/);
});

test('Round 7: SignInCodeEngine clears stale session_idb flag when restoring small session to localStorage', async () => {
  const originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    const { SignInCodeEngine } = await loadBundledModule('../src/core/tavern/signInCodeEngine.ts');
    globalThis.localStorage.setItem('ycy_tavern_session_idb_card_x', '1');
    const backup = JSON.stringify({
      version: '1.0',
      timestamp: Date.now(),
      snapshot: {
        ycy_tavern_chat_card_x: {
          __ycyStorageFormat: 'json',
          value: [{ id: 'm1', role: 'assistant', content: 'restored greeting' }],
        },
      },
    });
    const res = SignInCodeEngine.restoreFromCode(backup, { mode: 'overwrite' });
    assert.equal(res.success, true);
    assert.equal(globalThis.localStorage.getItem('ycy_tavern_session_idb_card_x'), null);
    assert.match(globalThis.localStorage.getItem('ycy_tavern_chat_card_x') || '', /restored greeting/);
  } finally {
    if (originalLocalStorage) globalThis.localStorage = originalLocalStorage;
    else delete globalThis.localStorage;
  }
});

test('Round 7: Android Java plugins & CSS/App invariants source checks', async () => {
  const [updaterJava, ttsJava, appTsx, themesCss, exportFileTs] = await Promise.all([
    readFile(new URL('../android/app/src/main/java/com/yiciyuan/aicontroller/AppUpdaterPlugin.java', import.meta.url), 'utf8'),
    readFile(new URL('../android/app/src/main/java/com/yiciyuan/aicontroller/NativeTtsPlugin.java', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/styles/themes.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/core/ui/exportFile.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(updaterJava, /activeConnection/);
  assert.match(updaterJava, /downloaded < total/);
  assert.match(ttsJava, /initFailed/);
  assert.match(ttsJava, /onStop\(String utteranceId, boolean interrupted\)/);
  assert.match(ttsJava, /runOnUiSafe/);
  assert.match(appTsx, /overflow-auto/);
  assert.match(appTsx, /nativeKeyboardShown/);
  assert.match(themesCss, /html\[data-theme="neon"\] select option/);
  assert.match(themesCss, /input\[type="url"\]/);
  assert.match(exportFileTs, /\/cancel\/i\.test\(shareErr\.message\)/);
});
