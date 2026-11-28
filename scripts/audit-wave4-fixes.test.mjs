import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const ROOT = process.cwd();

async function loadBundledModule(relPath) {
  const abs = path.resolve(ROOT, relPath);
  const res = await esbuild.build({
    entryPoints: [abs],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

test('Audit Wave 4: edgingEngine bounds EMS wave durations & useAppStore avoids redundant emergencyStop', () => {
  const edgingSrc = fs.readFileSync(path.resolve(ROOT, 'src/core/discipline/edgingEngine.ts'), 'utf8');
  assert.match(edgingSrc, /sendEmsWave\('AB',\s*'pinch_crescendo',\s*120\)/);
  assert.match(edgingSrc, /sendEmsWave\('AB',\s*'orgasm_drain',\s*25\)/);

  const storeSrc = fs.readFileSync(path.resolve(ROOT, 'src/store/useAppStore.ts'), 'utf8');
  assert.match(storeSrc, /edgingEngine\.stopSession\(false\)/);
});

test('Audit Wave 4: DGLabSocketClient rethrows emergencyStop send failures and rejects connect on disconnect', async () => {
  const prevWs = globalThis.WebSocket;
  let lastWs = null;
  class FakeWebSocket {
    static OPEN = 1;
    readyState = 0;
    onopen = null;
    onmessage = null;
    onerror = null;
    onclose = null;
    shouldThrowSend = false;
    constructor(url) {
      this.url = url;
      lastWs = this;
    }
    send() {
      if (this.shouldThrowSend) throw new Error('socket write failed');
    }
    close() {
      // Simulate silent close where onclose is never dispatched
      this.readyState = 3;
    }
  }
  globalThis.WebSocket = FakeWebSocket;
  try {
    const { DGLabSocketClient } = await loadBundledModule('src/core/bridge/dglabSocketClient.ts');
    const client = new DGLabSocketClient();

    // 1. disconnect() mid-handshake must reject pending connect() Promise
    const connectPromise = client.connect('ws://127.0.0.1:5678');
    client.disconnect();
    await assert.rejects(connectPromise, /已取消/);

    // 2. emergencyStop() must rethrow send failure rather than swallowing
    const connectPromise2 = client.connect('ws://127.0.0.1:5678');
    lastWs.readyState = FakeWebSocket.OPEN;
    lastWs.onopen?.();
    lastWs.onmessage?.({ data: JSON.stringify({ type: 'bind', clientId: 'srv_id', targetId: '', message: 'targetId' }) });
    await connectPromise2;
    lastWs.onmessage?.({ data: JSON.stringify({ type: 'bind', clientId: 'app_peer', targetId: 'srv_id', message: '200' }) });

    lastWs.shouldThrowSend = true;
    await assert.rejects(() => client.emergencyStop(), /socket write failed/);
    client.disconnect();
  } finally {
    globalThis.WebSocket = prevWs;
  }
});

test('Audit Wave 4: YCYIMBridgeClient URL canonicalization, control-char rejection, and cancel cleanup', async () => {
  const prevWs = globalThis.WebSocket;
  class HangingWebSocket {
    static OPEN = 1;
    readyState = 0;
    onopen = null;
    onmessage = null;
    onerror = null;
    onclose = null;
    close() { this.readyState = 3; }
  }
  globalThis.WebSocket = HangingWebSocket;
  try {
    const { parseBridgeBaseUrl, parseBridgeWsUrl, YCYIMBridgeClient } = await loadBundledModule('src/core/bridge/ycyImClient.ts');

    assert.equal(parseBridgeBaseUrl('http://localhost:3001/api///'), 'http://localhost:3001/api');
    assert.equal(parseBridgeBaseUrl('http://localhost:3001/\r\nX-Inject:1'), null);
    assert.equal(parseBridgeBaseUrl('http://localhost:3001\\evil'), null);
    assert.equal(parseBridgeBaseUrl('http://localhost:3001?foo=1'), null);
    assert.equal(parseBridgeWsUrl('ws://192.168.1.5:8080/ws/'), 'ws://192.168.1.5:8080/ws');
    assert.equal(parseBridgeWsUrl('ws://192.168.1.5:8080/ws\\bad'), null);

    const client = new YCYIMBridgeClient('http://localhost:3001');
    const p = client.connectWebSocket('ws://127.0.0.1:3001');
    client.disconnect();
    await assert.rejects(p, /已取消/);
  } finally {
    globalThis.WebSocket = prevWs;
  }
});

test('Audit Wave 4: AmbientAudioEngine stops and disconnects binaural oscillators cleanly', async () => {
  const prevWin = globalThis.window;
  let stoppedCount = 0;
  let disconnectedCount = 0;
  let closedCount = 0;

  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 44100;
    destination = {};
    createGain() {
      return {
        gain: { setValueAtTime() {} },
        connect() {},
        disconnect() { disconnectedCount += 1; },
      };
    }
    createOscillator() {
      return {
        frequency: { setValueAtTime() {} },
        connect() {},
        start() {},
        stop() { stoppedCount += 1; },
        disconnect() { disconnectedCount += 1; },
      };
    }
    createChannelMerger() {
      return { connect() {} };
    }
    close() {
      closedCount += 1;
      this.state = 'closed';
      return Promise.resolve();
    }
  }
  globalThis.window = { AudioContext: FakeAudioContext };
  try {
    const { AmbientAudioEngine } = await loadBundledModule('src/core/asmr/ambientAudioEngine.ts');
    const engine = AmbientAudioEngine.getInstance();
    engine.play('sea_binaural', 0.3);
    engine.stop();
    assert.equal(stoppedCount, 2, 'both binaural oscillators must be stopped');
    assert.ok(disconnectedCount >= 3, 'oscillators and gainNode must be disconnected');
    assert.equal(closedCount, 1);
  } finally {
    globalThis.window = prevWin;
  }
});

test('Audit Wave 4: CoyoteV3Protocol.buildBFPacket guards NaN with safe defaults', async () => {
  const { CoyoteV3Protocol } = await loadBundledModule('src/core/protocol/coyoteProtocol.ts');
  const pkt = CoyoteV3Protocol.buildBFPacket(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN, -5, 999, Number.NaN);
  assert.deepEqual([...pkt], [0xbf, 200, 200, 128, 0, 255, 128]);
});

test('Audit Wave 4: parsePlanAsrFrame rejects malformed headerSize and truncated SERVER_ERROR without RangeError', async () => {
  const { parsePlanAsrFrame } = await loadBundledModule('src/core/voice/volcenginePlanSpeech.ts');
  // headerSize = 0 (byte 0 low nibble = 0)
  await assert.rejects(() => parsePlanAsrFrame(new Uint8Array([0x10, 0x90, 0x10, 0x00])), /损坏的帧头/);
  // headerSize = 15 * 4 = 60 > frame.length
  await assert.rejects(() => parsePlanAsrFrame(new Uint8Array([0x1f, 0x90, 0x10, 0x00])), /损坏的帧头/);
  // SERVER_ERROR (0x0f << 4 = 0xf0) with only 2 bytes of payload (< 4)
  await assert.rejects(() => parsePlanAsrFrame(new Uint8Array([0x11, 0xf0, 0x10, 0x00, 0x01, 0x02])), /不完整的错误帧/);
});

test('Audit Wave 4: switchMatchMessageSwipe wraps large negative deltas cleanly', async () => {
  const { switchMatchMessageSwipe } = await loadBundledModule('src/core/match/matchRooms.ts');
  const room = {
    profileId: 'p1',
    createdAt: 1,
    updatedAt: 1,
    messages: [
      { id: 'm1', role: 'assistant', content: 'v0', timestamp: 1, swipes: ['v0', 'v1'], swipeIndex: 0 },
    ],
  };
  const next = switchMatchMessageSwipe(room, 'm1', -5);
  assert.equal(next.messages[0].swipeIndex, 1);
  assert.equal(next.messages[0].content, 'v1');
});

test('Audit Wave 4: tavernCustomTts sanitizes multi-line API key pools in headers', async () => {
  const { buildCustomTtsRequest } = await loadBundledModule('src/core/tavern/tavernCustomTts.ts');
  const reqOpenAi = buildCustomTtsRequest({
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-first-key\nsk-second-key',
    rememberApiKey: false,
    model: 'tts-1',
    voiceId: 'alloy',
    speed: 1,
    streamingSpeech: false,
  }, '你好');
  assert.equal(reqOpenAi.headers.Authorization, 'Bearer sk-first-key');

  const reqEleven = buildCustomTtsRequest({
    provider: 'elevenlabs',
    baseUrl: 'https://api.elevenlabs.io/v1',
    apiKey: 'el-key-1\r\nel-key-2',
    rememberApiKey: false,
    model: 'eleven_multilingual_v2',
    voiceId: 'voice1',
    speed: 1,
    streamingSpeech: false,
  }, '你好');
  assert.equal(reqEleven.headers['xi-api-key'], 'el-key-1');
});

test('Audit Wave 4: tavernVectorMemory sanitizes API keys and fails fast on HTTP 401 without wasted retries', async () => {
  const prevFetch = globalThis.fetch;
  let fetchCalls = 0;
  let capturedAuth = '';
  globalThis.fetch = async (_url, init) => {
    fetchCalls += 1;
    capturedAuth = init?.headers?.Authorization || '';
    return new Response('Unauthorized', { status: 401 });
  };
  try {
    const { embedTextsWithCache } = await loadBundledModule('src/core/tavern/tavernVectorMemory.ts');
    // 30 items = 2 batches of 24 + 6; HTTP 401 must break after batch 1 (fetchCalls === 1)
    const items = Array.from({ length: 30 }, (_, i) => ({ id: `m_${i}`, text: `hello world ${i}` }));
    await assert.rejects(
      () => embedTextsWithCache('card_1', items, {
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'sk-pool-a\nsk-pool-b',
        model: 'text-embedding-3-small',
      }),
      /401/,
    );
    assert.equal(capturedAuth, 'Bearer sk-pool-a');
    assert.equal(fetchCalls, 1, 'HTTP 401 must fail fast on the first batch');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Audit Wave 4: stExtensionHost handles corrupted manifest JSON and escapes HTML comments in sandbox doc', async () => {
  const { buildStExtensionSandboxDoc } = await loadBundledModule('src/core/tavern/stExtensionHost.ts');
  const doc = buildStExtensionSandboxDoc(
    {
      id: 'ext_1',
      name: 'Ext',
      displayName: 'Ext',
      version: '1.0.0',
      author: '',
      description: '',
      enabled: true,
      entryJs: 'const x = "<!-- </script>";',
      styleCss: '',
      settings: {},
      installedAt: 1,
    },
    {
      charName: 'Alice <!--',
      userName: 'Bob',
      characterId: 'c1',
      variables: {},
      messages: [],
    },
  );
  assert.ok(!doc.includes('const x = "<!--'), 'raw <!-- in extension JS must be escaped');
  assert.ok(!doc.includes('"Alice <!--"'), 'raw <!-- in serialized init must be escaped');
  assert.ok(doc.includes('<\\!--'), 'escaped comment token must be present');

  const hostSrc = fs.readFileSync(path.resolve(ROOT, 'src/core/tavern/stExtensionHost.ts'), 'utf8');
  assert.match(hostSrc, /插件 manifest\.json 格式损坏/);
});

test('Audit Wave 4: dataBackup catches corrupted manifest JSON with friendly error', async () => {
  const { readBackupPackage, restoreBackupPackage } = await loadBundledModule('src/core/ui/dataBackup.ts');
  const badJson = new TextEncoder().encode('{not-valid-json');
  const prefix = new Uint8Array(12);
  prefix.set(new TextEncoder().encode('YCYBK001'));
  new DataView(prefix.buffer).setUint32(8, badJson.length, true);
  const blob = new Blob([prefix, badJson]);
  await assert.rejects(() => readBackupPackage(blob), /备份目录损坏/);

  await assert.rejects(
    () => restoreBackupPackage({ data: '{broken', categories: [], tracks: [], timestamp: 0, module: 'all' }, 'merge'),
    /备份数据格式损坏/,
  );
});

test('Audit Wave 4: all API callers sanitize keys and heartRateEngine defers device field assignment', () => {
  const filesNeedingSanitizer = [
    'src/core/ai/modelCapabilities.ts',
    'src/core/dungeon/dungeonAIEngine.ts',
    'src/core/tavern/tavernImageGenerator.ts',
    'src/core/tavern/tavernApiBalance.ts',
    'src/core/voice/sttManager.ts',
    'src/core/voice/ttsManager.ts',
    'src/components/femboy/BarbieFeatureSuite.tsx',
    'src/components/femboy/WardrobeDiaryTab.tsx',
  ];
  for (const rel of filesNeedingSanitizer) {
    const src = fs.readFileSync(path.resolve(ROOT, rel), 'utf8');
    assert.match(src, /sanitizeApiKeyForHeader/, `${rel} must use sanitizeApiKeyForHeader`);
  }

  const hrSrc = fs.readFileSync(path.resolve(ROOT, 'src/core/biometrics/heartRateEngine.ts'), 'utf8');
  assert.ok(
    hrSrc.indexOf('await BleClient.startNotifications(') < hrSrc.indexOf('this.nativeDeviceId = device.deviceId;'),
    'nativeDeviceId must be assigned only after startNotifications succeeds',
  );
  assert.ok(
    hrSrc.indexOf('await characteristic.startNotifications();') < hrSrc.indexOf('this.bluetoothDevice = device;'),
    'bluetoothDevice must be assigned only after startNotifications succeeds',
  );
});
