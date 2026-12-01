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

const loadCombinedModule = async (contents) => {
  const resolveDir = fileURLToPath(new URL('.', import.meta.url));
  const result = await build({
    stdin: { contents, resolveDir, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  const source = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
};

const readSource = (relativePath) =>
  readFile(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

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

test('Round 8 #4/#16: fetchTextStreamWithTimeout resets idle timeout per chunk and aborts on stall', async () => {
  const { fetchTextStreamWithTimeout } = await loadBundledModule('../src/core/httpClient.ts');
  const origFetch = globalThis.fetch;
  const encoder = new TextEncoder();

  try {
    // Active stream emitting chunks every 60ms across 180ms total must succeed with 120ms idle timeout
    globalThis.fetch = async () => new Response(new ReadableStream({
      async start(controller) {
        for (const chunk of ['part1-', 'part2-', 'part3']) {
          await new Promise((r) => setTimeout(r, 60));
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      },
    }), { status: 200 });

    const received = [];
    const res = await fetchTextStreamWithTimeout(
      'https://example.test/stream',
      undefined,
      (text) => received.push(text),
      { timeoutMs: 120 },
    );
    assert.equal(res.text, 'part1-part2-part3');
    assert.equal(received.join(''), 'part1-part2-part3');

    // Stalled stream with no chunk for >100ms must reject with timeout error
    globalThis.fetch = async (_url, init) => new Response(new ReadableStream({
      start(controller) {
        init?.signal?.addEventListener('abort', () => {
          controller.error(new DOMException('Aborted', 'AbortError'));
        });
      },
    }), { status: 200 });

    await assert.rejects(
      () => fetchTextStreamWithTimeout(
        'https://example.test/stall',
        undefined,
        () => {},
        { timeoutMs: 100, timeoutMessage: '流式空闲超时' },
      ),
      /流式空闲超时/,
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  const dzmmSrc = await readSource('../src/core/tavern/dzmmApiClient.ts');
  assert.match(dzmmSrc, /resetIdleTimeout/);
  assert.match(dzmmSrc, /reader\.releaseLock\(\)/);
});

test('Round 8 #2: SignInCodeEngine supports deferRepositoryFlush and backup/panel pass it', async () => {
  const origStorage = globalThis.localStorage;
  const origWindow = globalThis.window;
  const storage = createMemoryStorage();
  globalThis.localStorage = storage;
  globalThis.window = { localStorage: storage };

  try {
    const { SignInCodeEngine } = await loadBundledModule('../src/core/tavern/signInCodeEngine.ts');
    storage.setItem('ycy_tavern_player_profile', JSON.stringify({ name: 'Tester' }));
    const code = SignInCodeEngine.generateSignInCode().base64Code;
    storage.setItem('ycy_tavern_player_profile', JSON.stringify({ name: 'Modified' }));
    storage.setItem('ycy_tavern_player_profile__idb_ts', '999999');

    const result = SignInCodeEngine.restoreFromCode(code, { deferRepositoryFlush: true });
    assert.equal(result.success, true);
    assert.equal(JSON.parse(storage.getItem('ycy_tavern_player_profile')).name, 'Tester');
  } finally {
    globalThis.localStorage = origStorage;
    globalThis.window = origWindow;
  }

  const backupSrc = await readSource('../src/core/ui/dataBackup.ts');
  const panelSrc = await readSource('../src/components/DataManagementPanel.tsx');
  const signInSrc = await readSource('../src/core/tavern/signInCodeEngine.ts');
  assert.match(backupSrc, /deferRepositoryFlush:\s*true/);
  assert.match(panelSrc, /deferRepositoryFlush:\s*true/);
  assert.match(backupSrc, /__idb_ts/);
  assert.match(signInSrc, /ycy_tavern_session_idb_/);
  assert.match(signInSrc, /__idb_ts/);
});

test('Round 8 #8: Data Bank and Vector Memory allow LAN Ollama endpoints via parseLocalNetworkApiBaseUrl and reject public spoof URLs', async () => {
  const { queryTavernDataBankHybridAsync } = await loadBundledModule('../src/core/tavern/tavernDataBank.ts');
  const origFetch = globalThis.fetch;
  let fetchCalledWith = null;

  try {
    globalThis.fetch = async (url) => {
      fetchCalledWith = String(url);
      return new Response(JSON.stringify({
        data: [
          { index: 0, embedding: [1, 0] },
          { index: 1, embedding: [1, 0] },
        ],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const docs = [{
      id: 'd1',
      title: 'LAN Doc',
      enabled: true,
      boundCardIds: [],
      chunkSize: 400,
      overlap: 40,
      chunks: [{ id: 'c1', index: 0, text: 'secret arcane lore about silver bells', tokens: ['secret', 'arcane', 'lore', 'silver', 'bells'] }],
      updatedAt: 1,
    }];

    // Spoofed public URL with "localhost" in path + empty API key must NOT call embedding endpoint
    const spoofHits = await queryTavernDataBankHybridAsync('silver bells', undefined, {
      docsOverride: docs,
      vectorConfig: {
        enabled: true,
        baseUrl: 'https://evil.example.com/localhost/v1',
        apiKey: '',
        rememberApiKey: false,
        model: 'nomic-embed-text',
        topK: 3,
        minScore: 0.2,
        chunkSize: 400,
        chunkOverlap: 10,
        protectRecent: 0,
        queryMessages: 2,
        includeWorldInfo: false,
      },
    });
    assert.equal(fetchCalledWith, null, 'spoofed public URL with empty API key must not trigger remote embedding fetch');
    assert.equal(spoofHits[0]?.matchType, 'keyword');

    // Genuine LAN IP with empty API key MUST be allowed to embed
    const lanHits = await queryTavernDataBankHybridAsync('silver bells', undefined, {
      docsOverride: docs,
      vectorConfig: {
        enabled: true,
        baseUrl: 'http://192.168.1.50:11434/v1',
        apiKey: '',
        rememberApiKey: false,
        model: 'nomic-embed-text',
        topK: 3,
        minScore: 0.2,
        chunkSize: 400,
        chunkOverlap: 10,
        protectRecent: 0,
        queryMessages: 2,
        includeWorldInfo: false,
      },
    });
    assert.equal(fetchCalledWith, 'http://192.168.1.50:11434/v1/embeddings');
    assert.equal(lanHits[0]?.matchType, 'hybrid');
  } finally {
    globalThis.fetch = origFetch;
  }

  const vecSrc = await readSource('../src/core/tavern/tavernVectorMemory.ts');
  assert.match(vecSrc, /parseLocalNetworkApiBaseUrl\(config\.baseUrl\)/);
  assert.doesNotMatch(vecSrc, /\/localhost\|127\\\.0\\\.0\\\.1\/i/);
});

test('Round 8 #10: AchievementEngine only unlocks hw_turbo_overclock for toy motor/turbo, not EMS strength 20', async () => {
  const origStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    const { AchievementEngine } = await loadBundledModule('../src/core/achievements/achievementEngine.ts');
    const engine = AchievementEngine.getInstance();
    const isUnlocked = (id) => Boolean(engine.getAchievements().find((a) => a.id === id)?.unlockedAt);
    engine.checkHardwareAction('ems_strength', 'A', 20);
    assert.equal(isUnlocked('hw_first_shock'), true);
    assert.equal(isUnlocked('hw_turbo_overclock'), false);

    engine.checkHardwareAction('toy_motor', undefined, 20);
    assert.equal(isUnlocked('hw_turbo_overclock'), true);
    if (engine.clearUnlockTimer) clearTimeout(engine.clearUnlockTimer);
  } finally {
    globalThis.localStorage = origStorage;
  }
});

test('Round 8 #14: DGLabSocketClient enforces connect timeout and handles late server-assigned clientId', async () => {
  const { DGLabSocketClient } = await loadBundledModule('../src/core/bridge/dglabSocketClient.ts');
  const origWebSocket = globalThis.WebSocket;
  const origConnectTimeout = DGLabSocketClient.CONNECT_TIMEOUT_MS;
  const origAssignWait = DGLabSocketClient.ID_ASSIGN_WAIT_MS;

  try {
    let lastSocket = null;
    class FakeWebSocket {
      static OPEN = 1;
      readyState = 0;
      sent = [];
      constructor(url) {
        this.url = url;
        lastSocket = this;
      }
      send(msg) { this.sent.push(msg); }
      close() {
        this.readyState = 3;
        this.onclose?.();
      }
    }
    globalThis.WebSocket = FakeWebSocket;
    DGLabSocketClient.CONNECT_TIMEOUT_MS = 60;
    DGLabSocketClient.ID_ASSIGN_WAIT_MS = 30;

    // 1. Hanging connect times out cleanly
    const c1 = new DGLabSocketClient();
    await assert.rejects(() => c1.connect('ws://127.0.0.1:5678'), /连接超时/);
    assert.equal(c1.getStatus(), 'error');

    // 2. Late server-assigned clientId updates clientId and fires onQrUrlUpdate
    let updatedQr = '';
    const c2 = new DGLabSocketClient({ onQrUrlUpdate: (qr) => { updatedQr = qr; } });
    const p = c2.connect('ws://127.0.0.1:5678');
    lastSocket.readyState = 1;
    lastSocket.onopen();
    const initialQr = await p;
    assert.ok(initialQr.includes('127.0.0.1:5678'));
    lastSocket.onmessage({ data: JSON.stringify({ type: 'bind', clientId: 'server-uuid-999', targetId: '', message: 'targetId' }) });
    assert.equal(c2.getClientId(), 'server-uuid-999');
    assert.ok(updatedQr.includes('server-uuid-999'));
    c2.disconnect();
  } finally {
    DGLabSocketClient.CONNECT_TIMEOUT_MS = origConnectTimeout;
    DGLabSocketClient.ID_ASSIGN_WAIT_MS = origAssignWait;
    globalThis.WebSocket = origWebSocket;
  }
});

test('Round 8 #15: YCYIMBridgeClient validates WS URLs and resets isReady on reconnect', async () => {
  const { parseBridgeWsUrl, YCYIMBridgeClient } = await loadBundledModule('../src/core/bridge/ycyImClient.ts');
  assert.equal(parseBridgeWsUrl('ws://evil.com:3001'), null);
  assert.equal(parseBridgeWsUrl('ws://user:pass@localhost:3001'), null);
  assert.equal(parseBridgeWsUrl('ws://localhost:3001?token=1'), null);
  assert.equal(parseBridgeWsUrl('wss://bridge.example.com/ws'), 'wss://bridge.example.com/ws');
  assert.equal(parseBridgeWsUrl('ws://192.168.1.20:3001'), 'ws://192.168.1.20:3001');

  const origWebSocket = globalThis.WebSocket;
  try {
    const sockets = [];
    class FakeWebSocket {
      static OPEN = 1;
      readyState = 0;
      constructor(url) {
        this.url = url;
        sockets.push(this);
      }
      close() {
        this.readyState = 3;
        this.onclose?.();
      }
    }
    globalThis.WebSocket = FakeWebSocket;

    const client = new YCYIMBridgeClient('http://localhost:3001');
    await assert.rejects(() => client.connectWebSocket('ws://public.example.com:3001'), /WSS/);

    const p1 = client.connectWebSocket('ws://localhost:3001');
    sockets[0].readyState = 1;
    sockets[0].onopen();
    await p1;
    assert.equal(client.isReady(), true);

    const p2 = client.connectWebSocket('ws://192.168.1.20:3001');
    // Immediately false while second socket is still handshaking
    assert.equal(client.isReady(), false);
    sockets[1].readyState = 1;
    sockets[1].onopen();
    await p2;
    assert.equal(client.isReady(), true);
    client.disconnect();
  } finally {
    globalThis.WebSocket = origWebSocket;
  }
});

test('Round 8 #17: embedCardMetadataIntoPng strips legacy zTXt chara/ccv3 chunks', async () => {
  const { embedCardMetadataIntoPng } = await loadBundledModule('../src/core/tavern/zipAndPngUtils.ts');
  const buildChunk = (type, data) => {
    const buf = new Uint8Array(12 + data.length);
    const dv = new DataView(buf.buffer);
    dv.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) buf[4 + i] = type.charCodeAt(i);
    buf.set(data, 8);
    // CRC not checked by embedCardMetadataIntoPng
    return buf;
  };
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = buildChunk('IHDR', new Uint8Array(13));
  const ztxtData = new TextEncoder().encode('chara\0\0compressed-legacy-payload');
  const ztxt = buildChunk('zTXt', ztxtData);
  const iend = buildChunk('IEND', new Uint8Array(0));

  const srcPng = new Uint8Array(sig.length + ihdr.length + ztxt.length + iend.length);
  let pos = 0;
  for (const part of [sig, ihdr, ztxt, iend]) {
    srcPng.set(part, pos);
    pos += part.length;
  }

  const out = embedCardMetadataIntoPng(srcPng, { name: 'NewV2' }, { spec: 'chara_card_v3', data: { name: 'NewV3' } });
  const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
  const latin1 = new TextDecoder('latin1');
  const chunks = [];
  let offset = 8;
  while (offset + 12 <= out.byteLength) {
    const len = dv.getUint32(offset, false);
    const type = latin1.decode(out.subarray(offset + 4, offset + 8));
    chunks.push(type);
    offset += 12 + len;
  }
  assert.equal(chunks.includes('zTXt'), false, 'legacy zTXt chara chunk must be stripped');
  assert.equal(chunks.filter((t) => t === 'tEXt').length, 2);
});

test('Round 8 #18a: FemboyTrainingEngine pauseTask/resumeTask are guarded against duplicate calls', async () => {
  const origStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  let dm = null;
  try {
    const { FemboyTrainingEngine, FEMBOY_TRAINING_TASKS, DeviceManager } = await loadCombinedModule(`
      export { FemboyTrainingEngine } from '../src/core/discipline/femboyTrainingEngine.ts';
      export { FEMBOY_TRAINING_TASKS } from '../src/core/discipline/femboyTasksData.ts';
      export { DeviceManager } from '../src/core/deviceManager.ts';
    `);
    dm = DeviceManager.getInstance();
    const engine = FemboyTrainingEngine.getInstance();
    const task = FEMBOY_TRAINING_TASKS.find((t) => t.stage === 1);
    assert.ok(task);
    engine.startTask(task.id, false);
    const beforeResume = engine.getState().activeSession.startedAt;
    // resumeTask while already running must be a no-op
    engine.resumeTask();
    assert.equal(engine.getState().activeSession.startedAt, beforeResume);

    engine.pauseTask();
    assert.equal(engine.getState().activeSession.isPaused, true);
    const remainingAfterPause = engine.getState().activeSession.remainingSeconds;
    // Second pauseTask while already paused must be a no-op
    engine.pauseTask();
    assert.equal(engine.getState().activeSession.remainingSeconds, remainingAfterPause);

    engine.abortTask(false);
  } finally {
    dm?.simulator?.destroy?.();
    globalThis.localStorage = origStorage;
  }
});

test('Round 8 source contracts: Android plugins, Voice, Biometrics, Overlays, Extensions, Match & UI fixes', async () => {
  const asrJava = await readSource('../android/app/src/main/java/com/yiciyuan/aicontroller/PlanAsrNativeClient.java');
  assert.match(asrJava, /synchronized\s*\(session\)\s*\{[\s\S]*?session\.socket\s*=\s*created;/);
  assert.match(asrJava, /session\.socket\s*=\s*webSocket;/);

  const updaterJava = await readSource('../android/app/src/main/java/com/yiciyuan/aicontroller/AppUpdaterPlugin.java');
  assert.match(updaterJava, /activeConnection\s*=\s*connection;/);
  assert.match(updaterJava, /protected void handleOnDestroy\(\)/);

  const drillSrc = await readSource('../src/components/tavern/ObedienceDrillOverlay.tsx');
  assert.match(drillSrc, /DeviceManager\.getInstance\(\)\.subscribeEmergencyStop/);
  assert.match(drillSrc, /graceTimer\s*=\s*window\.setTimeout/);
  assert.match(drillSrc, /\.catch\(\(err\)\s*=>/);

  const extHostSrc = await readSource('../src/components/tavern/StExtensionRuntimeHost.tsx');
  assert.match(extHostSrc, /clearStExtensionPromptsFor/);
  assert.match(extHostSrc, /useTavernDocumentBridge/);
  assert.match(extHostSrc, /JSON\.stringify\(cleanSettings\)\.length > 256_000/);

  const diarySrc = await readSource('../src/components/tavern/TavernDiaryCapsuleTab.tsx');
  assert.match(diarySrc, /createPortal\(/);
  assert.match(diarySrc, /catch\s*\(err\)/);

  const drawerSrc = await readSource('../src/components/match/MatchProfileDrawer.tsx');
  const matchSrc = await readSource('../src/views/MatchView.tsx');
  const modalSrc = await readSource('../src/components/match/MatchModal.tsx');
  assert.match(drawerSrc, /<MatchModal\b/);
  assert.equal((matchSrc.match(/<MatchModal\b/g) ?? []).length, 3);
  assert.doesNotMatch(drawerSrc + matchSrc, /\.showModal\(/);
  assert.match(modalSrc, /useBackLayer\(true, onClose\)/);
  assert.match(modalSrc, /createPortal\([\s\S]*?document.body/);

  const hrSrc = await readSource('../src/core/biometrics/heartRateEngine.ts');
  assert.match(hrSrc, /let attemptDeviceId: string \| null = null/);
  assert.match(hrSrc, /let attemptDevice: any = null/);

  const ttsSrc = await readSource('../src/core/voice/ttsManager.ts');
  assert.match(ttsSrc, /scheduleSafetyTimer/);
  assert.match(ttsSrc, /urlConsumedByPlayer/);
  assert.match(ttsSrc, /config\?\.absoluteTuning \? basePitch/);

  const pitchSrc = await readSource('../src/core/voice/pitchTracker.ts');
  assert.match(pitchSrc, /if \(this\.isRunning\)\s*\{\s*this\.animationFrameId = requestAnimationFrame/);

  const barbieSrc = await readSource('../src/components/femboy/BarbieFeatureSuite.tsx');
  assert.doesNotMatch(barbieSrc, /text-slate-300 bg-black\/40/);
});
