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

const readSource = (relativePath) =>
  readFile(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

test('Round 9 #1/#13: Android NativeTtsPlugin serializes onInit/destroy on UI thread & NativePlanAsrPlugin guards close()', async () => {
  const ttsJava = await readSource('../android/app/src/main/java/com/yiciyuan/aicontroller/NativeTtsPlugin.java');
  const onInitBlock = ttsJava.slice(ttsJava.indexOf('public void onInit'), ttsJava.indexOf('public void speak'));
  assert.match(onInitBlock, /public void onInit\(int status\)\s*\{\s*runOnUiSafe\(\(\) -> \{/);
  assert.match(onInitBlock, /ready = status == TextToSpeech\.SUCCESS;/);
  assert.match(onInitBlock, /PluginCall call = pendingCall;/);

  const destroyBlock = ttsJava.slice(ttsJava.indexOf('protected void handleOnDestroy'));
  assert.match(destroyBlock, /PluginCall pending = pendingCall;/);
  assert.match(destroyBlock, /pending\.reject\(/);
  assert.match(destroyBlock, /finishActive\(false,/);

  const asrJava = await readSource('../android/app/src/main/java/com/yiciyuan/aicontroller/NativePlanAsrPlugin.java');
  const closeBlock = asrJava.slice(asrJava.indexOf('public void close'), asrJava.indexOf('protected void handleOnStop'));
  assert.match(closeBlock, /if \(client != null\)/);
});

test('Round 9 #2: speakWithCustomTts rejects oversized Content-Length and oversized Blob payloads', async () => {
  const { speakWithCustomTts } = await loadBundledModule('../src/core/tavern/tavernCustomTts.ts');
  const origFetch = globalThis.fetch;

  const cfg = {
    provider: 'openai',
    baseUrl: 'https://tts.example.test/v1',
    apiKey: 'test-key',
    rememberApiKey: false,
    model: 'tts-1',
    voiceId: 'alloy',
    speed: 1,
    refAudioPath: '',
    promptText: '',
    textLang: 'zh',
    streamingSpeech: false,
  };

  try {
    globalThis.fetch = async () => new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'content-length': String(25 * 1024 * 1024) },
    });
    await assert.rejects(
      () => speakWithCustomTts('测试文本', cfg),
      /20 MB/,
    );

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers(),
      blob: async () => ({ size: 21 * 1024 * 1024 }),
    });
    await assert.rejects(
      () => speakWithCustomTts('测试文本', cfg),
      /20 MB/,
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  const ttsSrc = await readSource('../src/core/tavern/tavernCustomTts.ts');
  assert.match(ttsSrc, /CUSTOM_TTS_PLAYBACK_TIMEOUT_MS/);
  assert.match(ttsSrc, /audio\.onended = null/);
  assert.match(ttsSrc, /audio\.onerror = null/);
});

test('Round 9 #3: tavernSyncCrypto round-trips compressed payloads and caps decompressed stream size', async () => {
  const { encryptSyncPayload, decryptSyncPayload } = await loadBundledModule('../src/core/tavern/tavernSyncCrypto.ts');
  const payload = { text: '幻触端到端同步测试 '.repeat(200), items: [1, 2, 3] };
  const envelope = await encryptSyncPayload(payload, 'strong-passphrase-123', 'vault-round9');
  const decrypted = await decryptSyncPayload(envelope, 'strong-passphrase-123', 'vault-round9');
  assert.deepEqual(decrypted, payload);

  const cryptoSrc = await readSource('../src/core/tavern/tavernSyncCrypto.ts');
  assert.match(cryptoSrc, /MAX_SYNC_GZIP_DECOMPRESSED_BYTES/);
  assert.match(cryptoSrc, /reader\.cancel\(\)/);
  assert.match(cryptoSrc, /writer\.abort\(/);
});

test('Round 9 #5: Cloudflare updater worker returns 400 instead of 500 on malformed percent-encoding', async () => {
  const workerMod = await loadBundledModule('../cloudflare/updater-worker/src/index.ts');
  const worker = workerMod.default;
  const fakeEnv = {
    BUCKET: {
      async get() { return null; },
      async put() {},
      async head() { return null; },
      async list() { return { objects: [], truncated: false }; },
      async delete() {},
    },
    PUBLISH_TOKEN: 'secret-token',
  };

  for (const badPath of ['/files/%ZZ', '/bundles/%E0%A4%A', '/app/%ZZ']) {
    const res = await worker.fetch(new Request(`https://updates.example.test${badPath}`), fakeEnv, {});
    assert.equal(res.status, 400, `${badPath} should return 400`);
    const body = await res.json();
    assert.equal(body.error, 'bad_request');
  }
});

test('Round 9 #6: matchRooms export throws when addCardAsync fails and fetchMatchGeneratedImage has timeout', async () => {
  const matchSrc = await readSource('../src/core/match/matchRooms.ts');
  assert.match(matchSrc, /const cardSaved = await store\.addCardAsync\(card\);\s*if \(!cardSaved\)/);
  assert.match(matchSrc, /下载生成图片超时/);
});

test('Round 9 #7/#12: tavernChatRepository uses allSettled + catches write queues & dataBackup resets cache on rollback', async () => {
  const repoSrc = await readSource('../src/core/tavern/tavernChatRepository.ts');
  assert.match(repoSrc, /await Promise\.allSettled\(\[\s*\.\.\.sessionWriteQueues\.values\(\)/);
  assert.match(repoSrc, /const enqueueSessionWrite[\s\S]*?\.then\(operation\)\.catch\(\(\) => false\)/);
  assert.match(repoSrc, /const enqueueArchiveWrite[\s\S]*?\.then\(operation\)\.catch\(\(\) => false\)/);

  const backupSrc = await readSource('../src/core/ui/dataBackup.ts');
  assert.match(backupSrc, /resetLargeTavernStorageCache/);
});

test('Round 9 #4/#8/#9/#15/#16: DungeonView, ControlView, BarbieFeatureSuite, and SettingsView guards', async () => {
  const dungeonSrc = await readSource('../src/views/DungeonView.tsx');
  assert.match(dungeonSrc, /const hardwareGenerationRef = useRef\(0\)/);
  assert.match(dungeonSrc, /const hwGeneration = \+\+hardwareGenerationRef\.current/);
  assert.match(dungeonSrc, /if \(isAiCreating\) \{\s*aiRequestRef\.current\?\.abort\(\)/);
  assert.match(dungeonSrc, /if \(controller\.signal\.aborted \|\| generation !== viewGenerationRef\.current\) return;/);

  const controlSrc = await readSource('../src/views/ControlView.tsx');
  assert.match(controlSrc, /if \(pendingStrengthA\.current !== null \|\| pendingStrengthB\.current !== null\) \{\s*strengthDebounceTimer\.current = setTimeout\(flushPendingStrength, 100\);/);

  const barbieSrc = await readSource('../src/components/femboy/BarbieFeatureSuite.tsx');
  assert.doesNotMatch(barbieSrc, /bg-black\/50 rounded-xl p-3 text-\[9px\] text-slate-400/);

  const settingsSrc = await readSource('../src/views/SettingsView.tsx');
  assert.match(settingsSrc, /if \(controller\.signal\.aborted \|\| !mountedRef\.current\) break;\s*setPlanModelTestResults\(\(current\) => \(\{ \.\.\.current, \[model\]: result \}\)\)/);
});

test('Round 9 #10/#11/#14: pullTavernDataFromNas respects overwrite mode, ST NONE disables prompt, DZMM caps SSE line buffer', async () => {
  const syncSrc = await readSource('../src/core/tavern/tavernRemoteSync.ts');
  assert.match(syncSrc, /let activePullMode: 'merge' \| 'overwrite' \| null = null;/);
  assert.match(syncSrc, /if \(\(mode === 'overwrite' && activePullMode !== 'overwrite'\) \|\| overrideConfig\)/);

  const { buildStExtensionSandboxDoc } = await loadBundledModule('../src/core/tavern/stExtensionHost.ts');
  const html = buildStExtensionSandboxDoc(
    {
      id: 'ext_none',
      name: 'ext_none',
      displayName: 'ext_none',
      version: '1.0.0',
      author: '',
      description: '',
      enabled: true,
      entryJs: 'console.log("ok");',
      styleCss: '',
      settings: {},
      installedAt: Date.now(),
    },
    { charName: '角色', userName: '玩家', characterId: 'c1', messages: [], variables: {} },
  );
  assert.match(html, /var isDisabled = position === -1 \|\| position === 'none' \|\| position === 'NONE';/);
  assert.match(html, /content: isDisabled \? '' : String\(value \|\| ''\)/);

  const { DZMMApiClient } = await loadBundledModule('../src/core/tavern/dzmmApiClient.ts');
  const origFetch = globalThis.fetch;
  try {
    const encoder = new TextEncoder();
    const giantLine = 'x'.repeat(600_000);
    globalThis.fetch = async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(giantLine));
        controller.close();
      },
    }), {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
    await assert.rejects(
      () => DZMMApiClient.chatWithCard({
        apiToken: 'tok_test',
        model: 'nalang-test',
        userName: '旅人',
        card: { id: 'c1', name: '测试' },
        messages: [{ role: 'user', content: 'hi' }],
      }),
      /单行超过安全长度限制/,
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
