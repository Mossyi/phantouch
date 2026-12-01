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

test('Audit Wave 5: DeviceManager.setEmsStrength schedules channel-scoped auto-stop without clobbering other channel', async () => {
  const prevStorage = globalThis.localStorage;
  const storageMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
    clear: () => storageMap.clear(),
  };
  let dm;
  try {
    const { DeviceManager } = await loadBundledModule('src/core/deviceManager.ts');
    dm = DeviceManager.getInstance();
    dm.updateSafetyConfig({ emergencyLock: false, maxEmsStrengthA: 100, maxEmsStrengthB: 100 });
    await dm.switchMode('simulator');

    // Set channel B with a long hold (60s), then set channel A with a short hold (1s)
    await dm.setEmsStrength('B', 40, 60);
    await dm.setEmsStrength('A', 30, 1);

    assert.equal(dm.getState().ems.strengthA, 30);
    assert.equal(dm.getState().ems.strengthB, 40);

    // Wait > 1.15s for channel A's timer to expire; channel B MUST still be active at 40!
    await new Promise((resolve) => setTimeout(resolve, 1180));
    assert.equal(dm.getState().ems.strengthA, 0, 'Channel A should auto-stop after 1s');
    assert.equal(dm.getState().ems.strengthB, 40, 'Channel B must NOT be cancelled by Channel A duration timer');

    await dm.emergencyStop();
  } finally {
    dm?.simulator?.destroy?.();
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('Audit Wave 5: fetchImageAsDataUrl blocks SSRF private/non-HTTPS URLs and SVG XSS payloads', async () => {
  const prevFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async (url) => {
    fetchCalled = true;
    const str = String(url);
    if (str.includes('svg-evil')) {
      return new Response('<svg onload="alert(1)"></svg>', {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      });
    }
    return new Response(new Uint8Array([137, 80, 78, 71]), {
      status: 200,
      headers: { 'content-type': 'image/png' },
    });
  };
  try {
    const { fetchImageAsDataUrl } = await loadBundledModule('src/core/tavern/tavernRpgArt.ts');

    await assert.rejects(() => fetchImageAsDataUrl('http://127.0.0.1:8080/secret.png'), /HTTPS/);
    await assert.rejects(() => fetchImageAsDataUrl('https://169.254.169.254/latest/meta-data'), /HTTPS/);
    await assert.rejects(() => fetchImageAsDataUrl('file:///etc/passwd'), /HTTPS/);
    await assert.rejects(() => fetchImageAsDataUrl('data:image/svg+xml;base64,PHN2Zz4='), /不支持/);
    assert.equal(fetchCalled, false, 'Blocked URLs must never trigger fetch');

    // Public HTTPS URL returning SVG must NOT be converted into a data:image/svg+xml URL
    const svgFallback = await fetchImageAsDataUrl('https://cdn.example.com/svg-evil.png');
    assert.equal(svgFallback, 'https://cdn.example.com/svg-evil.png');
    assert.equal(fetchCalled, true);

    // Valid raster data URL passes through
    const validData = 'data:image/png;base64,iVBORw0KGgo=';
    assert.equal(await fetchImageAsDataUrl(validData), validData);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Audit Wave 5: tavernMcpClient catches truncated JSON gracefully and strips ASCII control chars in authHeader', async () => {
  const prevFetch = globalThis.fetch;
  let capturedAuth = '';
  globalThis.fetch = async (_url, init) => {
    capturedAuth = init?.headers?.Authorization || '';
    return new Response('{"jsonrpc":"2.0", truncated...', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const { normalizeTavernMcpServer, discoverTavernMcpTools } = await loadBundledModule('src/core/tavern/tavernMcpClient.ts');
    const normalized = normalizeTavernMcpServer({
      name: 'Test MCP',
      url: 'https://mcp.example.com/rpc',
      authHeader: 'Bearer tok\u0007en\r\n\u001b[31m',
      rememberAuth: true,
    });
    assert.ok(normalized);
    assert.equal(normalized.authHeader, 'Bearer token[31m');

    await assert.rejects(
      () => discoverTavernMcpTools({ ...normalized, authHeader: 'tok\u0001\u007fen' }),
      /MCP 返回内容不是有效 JSON-RPC/,
    );
    assert.equal(capturedAuth, 'Bearer token');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Audit Wave 5: DZMMApiClient strips ASCII control characters from API token headers', async () => {
  const prevFetch = globalThis.fetch;
  let capturedAuth = '';
  globalThis.fetch = async (_url, init) => {
    capturedAuth = init?.headers?.Authorization || '';
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const { DZMMApiClient } = await loadBundledModule('src/core/tavern/dzmmApiClient.ts');
    await DZMMApiClient.chatWithCard({
      apiToken: 'dzmm_\u0007secret\u001f_key\u007f',
      model: 'dzmm-test',
      userName: 'U',
      card: { id: 'c1', name: 'C', description: 'd', firstMessage: 'hi' },
      messages: [{ role: 'user', content: 'hello' }],
    });
    assert.equal(capturedAuth, 'Bearer dzmm_secret_key');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Audit Wave 5: Source contracts for ST extension host, views, safety, voice & Android Java plugins', () => {
  const read = (rel) => fs.readFileSync(path.resolve(ROOT, rel), 'utf8');

  // 1. ST iframe traffic is scoped to the original document and validates incoming payloads.
  const extHost = read('src/components/tavern/StExtensionRuntimeHost.tsx');
  assert.match(extHost, /useTavernDocumentBridge\(iframeRef, documentId/);
  const bridge = read('src/core/tavern/tavernDocumentBridge.ts');
  assert.match(bridge, /event\.source === frame && event\.origin === 'null'/);
  assert.match(extHost, /sanitizeExtensionObject/);

  // 2. TavernSandboxFrame: cleans up selfUpdateTimerRef on reschedule and unmount
  const sandboxFrame = read('src/components/tavern/TavernSandboxFrame.tsx');
  assert.match(sandboxFrame, /selfUpdateTimerRef/);

  // 3. SettingsView: imported backup cannot silently disarm active emergencyLock; checks !Array.isArray & mountedRef
  const settingsView = read('src/views/SettingsView.tsx');
  assert.match(settingsView, /emergencyLock:\s*_ignoredEmergencyLock/);
  assert.match(settingsView, /!Array\.isArray\(data\.safetyConfig\)/);

  // 4. ControlView / DungeonView / YoloVisionTab / FemboyTrainingEngine: hardware duration auto-stop & emergencyLock unmount guard
  const controlView = read('src/views/ControlView.tsx');
  assert.match(controlView, /const locked = deviceManager\.getSafetyConfig\(\)\.emergencyLock;/);
  assert.match(controlView, /if \(a !== null && \(!locked \|\| a === 0\)\)/);

  const dungeonView = read('src/views/DungeonView.tsx');
  assert.match(dungeonView, /await dev\.setEmsStrength\('AB', strength, seconds\);/);
  assert.match(dungeonView, /await dev\.playEnemaPattern\(target, durationSec\);/);
  assert.match(dungeonView, /DungeonSaveManager\.getInstance\(\)\.getSave\(script\.id\)\?\.customSteps\?\.\[stepId\]/);

  const yoloTab = read('src/components/femboy/YoloVisionTab.tsx');
  assert.match(yoloTab, /setEmsStrength\('AB', randomIntensity, durationSec\)/);
  assert.match(yoloTab, /目标时长\$\{safeTargetMinutes\}分钟/);

  const femboyEngine = read('src/core/discipline/femboyTrainingEngine.ts');
  assert.match(femboyEngine, /setEmsStrength\('A', cfg\.emsStrengthA, durationSeconds\)/);
  assert.match(femboyEngine, /setEmsStrength\('B', cfg\.emsStrengthB, durationSeconds\)/);
  assert.match(femboyEngine, /dev\.scheduleOutputStop\('toy', durationSeconds\)/);

  // 5. VoiceCallSession: nulls finalTimer after clearTimeout
  const voiceCall = read('src/core/voice/voiceCallSession.ts');
  assert.match(voiceCall, /if \(this\.finalTimer\) \{\s*clearTimeout\(this\.finalTimer\);\s*this\.finalTimer = null;\s*\}/);

  // 6. LAN model support in ChatView & useAppStore
  const chatView = read('src/views/ChatView.tsx');
  const appStore = read('src/store/useAppStore.ts');
  assert.match(chatView, /parseLocalNetworkApiBaseUrl\(llmConfig\.baseUrl\)/);
  assert.match(appStore, /parseLocalNetworkApiBaseUrl\(next\.baseUrl\)/);
  assert.match(appStore, /parseLocalNetworkApiBaseUrl\(state\.llmConfig\.baseUrl\)/);

  // 7. Android Java plugins: NativeTtsPlugin UI-thread UtteranceProgressListener + NaN guard, AppUpdaterPlugin canonical path & HTTPS & size cap, PlanAsrNativeClient pending cap
  const ttsJava = read('android/app/src/main/java/com/yiciyuan/aicontroller/NativeTtsPlugin.java');
  assert.match(ttsJava, /if \(!Float\.isFinite\(value\)\) return 1\.0f;/);
  assert.match(ttsJava, /onDone\(String utteranceId\) \{\s*runOnUiSafe\(/);
  assert.match(ttsJava, /onError\(String utteranceId\) \{\s*runOnUiSafe\(/);

  const updaterJava = read('android/app/src/main/java/com/yiciyuan/aicontroller/AppUpdaterPlugin.java');
  assert.match(updaterJava, /MAX_APK_BYTES/);
  assert.match(updaterJava, /getCanonicalFile\(\)/);
  assert.match(updaterJava, /"https"\.equalsIgnoreCase\(protocol\)/);
  assert.match(updaterJava, /downloadThread == Thread\.currentThread\(\)/);

  const asrJava = read('android/app/src/main/java/com/yiciyuan/aicontroller/PlanAsrNativeClient.java');
  assert.match(asrJava, /MAX_PENDING_FRAMES/);
  assert.match(asrJava, /MAX_PENDING_BYTES/);
});
