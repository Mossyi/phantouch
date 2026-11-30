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

test('Audit Wave 6: tavernApiBalance handles null OpenRouter unlimited quota and blocks cleartext HTTP balance queries', async () => {
  const { detectTavernBalanceProvider, parseTavernBalancePayload, queryTavernApiBalance } =
    await loadBundledModule('src/core/tavern/tavernApiBalance.ts');

  // Cleartext HTTP must be rejected to avoid leaking Bearer tokens
  assert.equal(detectTavernBalanceProvider('http://api.deepseek.com/v1'), null);
  assert.equal(detectTavernBalanceProvider('http://api.siliconflow.cn/v1'), null);
  assert.equal(detectTavernBalanceProvider('https://api.deepseek.com/v1')?.provider, 'deepseek');

  // OpenRouter unlimited key returns { limit: null, limit_remaining: null, usage: 2.34 }
  const unlimited = parseTavernBalancePayload('openrouter', 'OpenRouter', {
    data: { limit: null, limit_remaining: null, usage: 2.34, is_free_tier: false },
  });
  assert.equal(unlimited.ok, true);
  assert.match(unlimited.summary, /无限额模式/);
  assert.match(unlimited.summary, /\$2\.34/);
  assert.doesNotMatch(unlimited.summary, /剩余额度 \$0/);

  // SiliconFlow null chargeBalance must not render as ¥0
  const sf = parseTavernBalancePayload('siliconflow', '硅基流动', {
    data: { totalBalance: '12.5', chargeBalance: null },
  });
  assert.equal(sf.ok, true);
  assert.doesNotMatch(sf.summary, /充值余额/);

  // Verify fetch receives credentials: 'omit' and redirect: 'error'
  let capturedInit = null;
  const res = await queryTavernApiBalance('https://api.deepseek.com/v1', 'sk-test-123456', {
    fetchImpl: async (_url, init) => {
      capturedInit = init;
      return new Response(JSON.stringify({ is_available: true, balance_infos: [{ currency: 'CNY', total_balance: '8.80' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  assert.equal(res.ok, true);
  assert.equal(capturedInit?.credentials, 'omit');
  assert.equal(capturedInit?.redirect, 'error');
});

test('Audit Wave 6: DGLabSocketClient rejects invalid WebSocket URLs before opening socket', async () => {
  const { DGLabSocketClient } = await loadBundledModule('src/core/bridge/dglabSocketClient.ts');
  const client = new DGLabSocketClient();
  await assert.rejects(() => client.connect('http://evil.example.com:5678'), /WSS/);
  await assert.rejects(() => client.connect('ws://public.example.com:5678'), /WSS/);
  await assert.rejects(() => client.connect('ws://127.0.0.1:5678?foo=bar'), /WSS/);
  await assert.rejects(() => client.connect('wss://user:pass@relay.example.com:5678'), /WSS/);
});

test('Audit Wave 6: STTManager rejects invalid/SSRF OpenAI STT base URLs', async () => {
  const { STTManager } = await loadBundledModule('src/core/voice/sttManager.ts');
  const stt = STTManager.getInstance();
  const wav = new Blob([new Uint8Array(44)], { type: 'audio/wav' });
  const controller = new AbortController();
  await assert.rejects(
    () => stt.transcribeAudio(wav, {
      engine: 'openai',
      openaiBaseUrl: 'file:///etc/passwd',
      openaiModel: 'whisper-1',
      openaiApiKey: 'sk-test',
    }, controller.signal),
    /地址无效/,
  );
  await assert.rejects(
    () => stt.transcribeAudio(wav, {
      engine: 'openai',
      openaiBaseUrl: 'https://user:pass@api.example.com/v1',
      openaiModel: 'whisper-1',
      openaiApiKey: 'sk-test',
    }, controller.signal),
    /地址无效/,
  );
});

test('Audit Wave 6: hasMatchModel supports keyless LAN endpoints', async () => {
  const { hasMatchModel } = await loadBundledModule('src/core/match/matchRooms.ts');
  assert.equal(hasMatchModel({ baseUrl: 'http://192.168.1.50:11434/v1', apiKey: '', model: 'qwen2.5' }), true);
  assert.equal(hasMatchModel({ baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o' }), false);
});

test('Audit Wave 6: HeartRateEngine triggers immediate edge_climax brake on rapid re-entry within 7s window', async () => {
  const prevStorage = globalThis.localStorage;
  const storageMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
    clear: () => storageMap.clear(),
  };
  let dm;
  let hr;
  try {
    const [{ DeviceManager }, { HeartRateEngine }] = await Promise.all([
      loadBundledModule('src/core/deviceManager.ts'),
      loadBundledModule('src/core/biometrics/heartRateEngine.ts'),
    ]);
    dm = DeviceManager.getInstance();
    dm.updateSafetyConfig({ emergencyLock: false, maxEmsStrengthA: 100, maxEmsStrengthB: 100 });
    await dm.switchMode('simulator');

    hr = HeartRateEngine.getInstance();
    hr.startSimulator();
    hr.toggleAutoAdaptiveLoop(true);

    // 1st spike into edge_climax (135 bpm)
    await dm.setEmsStrength('A', 30);
    hr.setManualSimulatedBpm(135);
    assert.equal(dm.getState().ems.strengthA, 0, '1st edge_climax spike must emergency-stop immediately');

    await dm.emergencyStopDetailed();

    // Dip briefly into excited (105 bpm) within 7s window, then restart EMS and spike back to edge_climax (140 bpm)
    hr.setManualSimulatedBpm(105);
    await dm.setEmsStrength('A', 35);
    assert.equal(dm.getState().ems.strengthA, 35);
    hr.setManualSimulatedBpm(140);
    assert.equal(dm.getState().ems.strengthA, 0, 'Rapid re-entry into edge_climax within 7s MUST trigger immediate brake');

    await hr.disconnect();
  } finally {
    await hr?.disconnect?.();
    dm?.simulator?.destroy?.();
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('Audit Wave 6: Source contracts for LLM motor/enema auto-stop, Match SSRF, Plan ASR gunzip cap, updater dedup & training suites', () => {
  const read = (rel) => fs.readFileSync(path.resolve(ROOT, rel), 'utf8');

  const llmSrc = read('src/core/ai/llmClient.ts');
  assert.match(llmSrc, /case 'set_toy_motor':[\s\S]*?setTimedToyMotor\([^;]*holdSec\)/);
  assert.match(llmSrc, /case 'enema_pattern':[\s\S]*?playEnemaPattern\(pName, dur\)/);

  const matchSrc = read('src/core/match/matchRooms.ts');
  assert.match(matchSrc, /isPrivateNetworkHost\(url\.hostname\)/);

  const asrSrc = read('src/core/voice/volcenginePlanSpeech.ts');
  assert.match(asrSrc, /MAX_PLAN_ASR_GUNZIP_BYTES/);
  assert.match(asrSrc, /sanitizeApiKeyForHeader\(input\.apiKey\)/);

  const updateStoreSrc = read('src/core/updater/updateStore.ts');
  assert.match(updateStoreSrc, /activeApkCheckPromise/);
  assert.match(updateStoreSrc, /activeOtaCheckPromise/);

  const updateModalSrc = read('src/components/UpdateModal.tsx');
  assert.match(updateModalSrc, /copiedTimerRef/);
  assert.match(updateModalSrc, /mountedRef\.current/);

  const barbieSrc = read('src/components/femboy/BarbieFeatureSuite.tsx');
  assert.match(barbieSrc, /setEmsStrength\('AB', randomStrength, safeDurationSec\)/);
  assert.match(barbieSrc, /scheduleOutputStop\('toy', safeDurationSec\)/);

  const pavlovSrc = read('src/components/femboy/PavlovLabTab.tsx');
  assert.match(pavlovSrc, /setEmsStrength\('AB', safeStrength, feedbackSec\)/);
  assert.match(pavlovSrc, /dev\.scheduleOutputStop\('toy', feedbackSec\)/);

  const edgingSrc = read('src/core/discipline/edgingEngine.ts');
  assert.match(edgingSrc, /cooldownGen !== this\.sessionGeneration/);

  const contractSrc = read('src/core/discipline/contractEngine.ts');
  assert.match(contractSrc, /waveGen !== this\.contractGeneration/);
});
