import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { IDBFactory } from 'fake-indexeddb';

const root = path.resolve(process.cwd());
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const createMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMemoryStorage();
}
if (typeof globalThis.indexedDB === 'undefined') {
  globalThis.indexedDB = new IDBFactory();
}
if (typeof globalThis.window === 'undefined') {
  const listeners = new Map();
  globalThis.window = {
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev).add(fn);
    },
    removeEventListener(ev, fn) {
      listeners.get(ev)?.delete(fn);
    },
    dispatchEvent(ev) {
      const list = listeners.get(ev?.type);
      if (list) for (const fn of list) fn(ev);
      return true;
    },
  };
}
if (typeof globalThis.CustomEvent === 'undefined') {
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
}

const bundle = await build({
  stdin: {
    contents: [
      "export * as keyPoolMod from './src/core/tavern/tavernKeyPool';",
      "export * as imgMod from './src/core/tavern/tavernImageGenerator';",
      "export * as wbMod from './src/core/tavern/tavernWorldbooks';",
      "export * as memMod from './src/core/tavern/tavernMemory';",
      "export * as syncMod from './src/core/tavern/tavernRemoteSync';",
      "export * as repoMod from './src/core/tavern/tavernChatRepository';",
      "export * as maidMod from './src/core/tavern/tavernDataMaid';",
      "export * as mcpMod from './src/core/tavern/tavernMcpClient';",
      "export * as extMod from './src/core/tavern/stExtensionHost';",
      "export * as diaryMod from './src/core/tavern/diaryCapsuleEngine';",
      "export * as dataMod from './src/core/tavern/tavernData';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});
const mods = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

test('Wave 52 #4: Key pool normalizes cooldown scope across channels & retries single-key transient 429/5xx honoring Retry-After', async () => {
  const { keyPoolMod } = mods;
  keyPoolMod.resetApiKeyPoolState();

  // Shared cooldown across primary & summary channels via pickNextApiKeyFromPool
  keyPoolMod.markApiKeyPoolFailure('primary:https://api.example.com:gpt-4o', 'sk-key-a', 429, 10_000);
  const pickedFromSummary = keyPoolMod.pickNextApiKeyFromPool(
    'summary:https://api.example.com:gpt-4o',
    'sk-key-a\nsk-key-b',
  );
  assert.equal(pickedFromSummary.apiKey, 'sk-key-b');
  keyPoolMod.resetApiKeyPoolState();

  // parseRetryAfterMs
  assert.equal(keyPoolMod.parseRetryAfterMs('2'), 2000);
  assert.equal(keyPoolMod.parseRetryAfterMs('999'), 10_000);
  assert.equal(keyPoolMod.parseRetryAfterMs(null), undefined);

  // Single-key transient 429 retry succeeds on 2nd attempt
  let attempts = 0;
  const result = await keyPoolMod.executeWithKeyPoolAndFallback({
    primaryConfig: {
      provider: 'custom',
      baseUrl: 'https://retry-test.example.com/v1',
      apiKey: 'sk-single-retry-key',
      model: 'test-model',
      userName: '旅人',
    },
    singleKeyMaxRetries: 2,
    baseDelayMs: 5,
    run: async () => {
      attempts += 1;
      if (attempts === 1) {
        const err = new Error('HTTP 429 Too Many Requests');
        err.status = 429;
        err.retryAfterMs = 5;
        throw err;
      }
      return 'recovered-ok';
    },
  });
  assert.equal(attempts, 2);
  assert.equal(result, 'recovered-ok');

  // Single-key 401 auth error must NOT retry
  let authAttempts = 0;
  await assert.rejects(
    () => keyPoolMod.executeWithKeyPoolAndFallback({
      primaryConfig: {
        provider: 'custom',
        baseUrl: 'https://auth-fail.example.com/v1',
        apiKey: 'sk-bad-auth',
        model: 'test-model',
        userName: '旅人',
      },
      singleKeyMaxRetries: 2,
      baseDelayMs: 5,
      run: async () => {
        authAttempts += 1;
        const err = new Error('HTTP 401 Unauthorized');
        err.status = 401;
        throw err;
      },
    }),
    /401/,
  );
  assert.equal(authAttempts, 1);
  keyPoolMod.resetApiKeyPoolState();
});

test('Wave 52 #5: ImageGen sanitizes multi-key pool cleanly, honors custom size & retries gpt-image/400 without response_format; utility model routing wired', async () => {
  const { imgMod } = mods;
  const imgSrc = readSrc('src/core/tavern/tavernImageGenerator.ts');
  assert.match(imgSrc, /sanitizeApiKeyForHeader\(.*1000\)/);
  assert.match(imgSrc, /response_format/);

  // Verify resolveTavernImageApiKey picks first valid key from newline-separated pool without concatenating
  const resolved = imgMod.resolveTavernImageApiKey(
    'custom',
    'sk-first-key\nsk-second-key',
    'https://api.example.com/v1',
    '',
  );
  assert.equal(resolved, 'sk-first-key');

  // Verify chat utility routing includes memory_summary, 'summary', and translation useUtilityModel check
  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  assert.match(chatSrc, /resolveTavernUtilityModelForTask\('memory_summary'\)/);
  assert.match(chatSrc, /purpose === 'summary'/);
  assert.match(chatSrc, /loadTavernTranslationConfig\(\)\.useUtilityModel !== false/);
});

test('Wave 52 #6: Worldbook hot-path precomputed lowercase + query TF cosine + token estimate LRU cache', () => {
  const { wbMod, memMod } = mods;
  memMod.clearTavernTokenEstimateCache();
  const sample = '酒馆世界书与记忆估算测试字符串 Hello World 12345';
  const t1 = memMod.estimateTavernTokenCount(sample);
  const t2 = memMod.estimateTavernTokenCount(sample);
  assert.equal(t1, t2);
  assert.ok(t1 > 0);
  assert.equal(memMod.estimateTavernTokenCount(''), 0);

  const wbSrc = readSrc('src/core/tavern/tavernWorldbooks.ts');
  assert.match(wbSrc, /depthScanTextCache/);
  assert.match(wbSrc, /passScanCache/);
  assert.match(wbSrc, /computeWorldbookLexicalCosineWithQuery/);

  // End-to-end worldbook trigger sanity
  const books = [{
    id: 'wb_perf_test',
    name: 'PerfBook',
    enabled: true,
    entries: [
      {
        id: 'e1',
        name: 'Moon',
        enabled: true,
        constant: false,
        keywords: ['银月', 'silver moon'],
        secondaryKeywords: ['祭坛'],
        selectiveLogic: 'and_any',
        content: '银月祭坛的古老传说',
        position: 'after_char',
        order: 100,
        priority: 100,
        depth: 4,
      },
    ],
  }];
  const hits = wbMod.matchTavernWorldbooks(
    books,
    [{ role: 'user', content: '我们来到银月下的祭坛' }],
    { cardId: 'c_perf', budgetTokens: 1000 },
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].entry.name, 'Moon');
});

test('Wave 52 #1, #2, #3: Live reasoning deltas, Group/Regen/Continue streaming & Error Recovery card without Swipe pollution', () => {
  const llmSrc = readSrc('src/core/ai/llmClient.ts');
  const nativeSrc = readSrc('src/core/ai/nativeProviderAdapters.ts');
  const msgItemSrc = readSrc('src/components/tavern/TavernMessageItem.tsx');
  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');

  assert.match(llmSrc, /onReasoningDelta\?:/);
  assert.match(nativeSrc, /onReasoningDelta\?:/);
  assert.match(msgItemSrc, /export const isTavernErrorMessage/);
  assert.match(msgItemSrc, /data-testid="tavern-error-recovery-bar"/);
  assert.match(msgItemSrc, /data-testid="tavern-streaming-thinking-box"/);
  assert.match(msgItemSrc, /data-testid="tavern-streaming-waiting-pill"/);
  assert.match(chatSrc, /emitStreamingThinking/);
  assert.match(chatSrc, /onDismissErrorMessage/);
  assert.match(chatSrc, /isTavernErrorMessage\(candidate\)/);
});

test('Wave 52 #7: Conflict-safe remote sync prefix guard, IDB byteSize metadata, IDB-aware Data Maid & complete card deletion cleanup', async () => {
  const { syncMod, repoMod, maidMod, dataMod } = mods;

  // 1. Prefix detection helper
  const localA = [
    { id: 'm1', role: 'assistant', content: '你好' },
    { id: 'm2', role: 'user', content: '本地分支剧情A' },
  ];
  const remotePrefix = [
    { id: 'm1', role: 'assistant', content: '你好' },
    { id: 'm2', role: 'user', content: '本地分支剧情A' },
    { id: 'm3', role: 'assistant', content: '远端续写' },
  ];
  const remoteDiverged = [
    { id: 'm1', role: 'assistant', content: '你好' },
    { id: 'm2_other', role: 'user', content: '另一台设备的不同剧情B' },
    { id: 'm3', role: 'assistant', content: '远端回复' },
  ];
  assert.equal(syncMod.areTavernMessagesPrefixOf(localA, remotePrefix), true);
  assert.equal(syncMod.areTavernMessagesPrefixOf(localA, remoteDiverged), false);

  // 2. IndexedDB byteSize persistence + IDB-aware Data Maid orphan scan & clean
  const orphanCardId = 'deleted_card_wave52_orphan';
  const liveCardId = 'live_card_wave52_ok';
  await repoMod.saveTavernSessionRecord(orphanCardId, [{ id: 'o1', role: 'user', content: '孤立历史内容' }]);
  await repoMod.saveTavernSessionRecord(liveCardId, [{ id: 'l1', role: 'user', content: '存活历史内容' }]);
  const meta = await repoMod.listTavernRepositoryCardMeta();
  const orphanMeta = meta.sessions.find((s) => s.cardId === orphanCardId);
  assert.ok(orphanMeta && orphanMeta.bytes > 0);

  const report = await maidMod.scanTavernStorageDataMaidAsync([liveCardId]);
  const idbOrphanItem = report.items.find((it) => it.storageKey === `idb:sessions:${orphanCardId}`);
  assert.ok(idbOrphanItem && idbOrphanItem.storageBackend === 'indexedDB' && idbOrphanItem.safeToDelete);

  const cleaned = await maidMod.cleanTavernStorageItemsAsync([idbOrphanItem.storageKey], [liveCardId]);
  assert.equal(cleaned.removedCount, 1);
  assert.ok(cleaned.freedBytes > 0);
  const afterReport = await maidMod.scanTavernStorageDataMaidAsync([liveCardId]);
  assert.equal(afterReport.items.some((it) => it.storageKey === `idb:sessions:${orphanCardId}`), false);
  await repoMod.deleteTavernSessionRecord(liveCardId);

  // 3. Card deletion workshop key cleanup check
  const dataSrc = readSrc('src/core/tavern/tavernData.ts');
  assert.match(dataSrc, /WORKSHOP_PER_CARD_MAP_KEYS/);
  assert.match(dataSrc, /clearTavernVectorIndex\(safeCardId\)/);
  assert.ok(typeof dataMod.TavernStore === 'function');
});

test('Wave 52 #8 & #9: Modals polish (Inspector/Memory/Branch) + VN Stage, Novel Reader, CodeBlockCard, Media Preview & Mobile Gestures', () => {
  const inspectorSrc = readSrc('src/components/tavern/TavernPromptInspectorModal.tsx');
  assert.match(inspectorSrc, /data-testid="prompt-inspector-tabs"/);
  assert.match(inspectorSrc, /overflow-x-auto/);

  const memModalSrc = readSrc('src/components/tavern/TavernMemoryModal.tsx');
  assert.match(memModalSrc, /isMemoryDirty/);
  assert.match(memModalSrc, /未保存/);

  const branchModalSrc = readSrc('src/components/tavern/TavernBranchTreeModal.tsx');
  assert.match(branchModalSrc, /diffShowAll/);
  assert.match(branchModalSrc, /定位当前线/);

  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  assert.match(chatSrc, /const promptInspectorDiagnostics = useMemo/);
  assert.match(chatSrc, /data-testid="composer-audio-preview-btn"/);
  assert.match(chatSrc, /assistantLongPressOriginRef/);

  const vnSrc = readSrc('src/components/tavern/TavernVnStage.tsx');
  assert.match(vnSrc, /data-testid="vn-stage-abort-btn"/);
  assert.match(vnSrc, /data-testid="vn-stage-regen-btn"/);
  assert.match(vnSrc, /data-testid="vn-stage-tts-btn"/);

  const storyModalSrc = readSrc('src/components/tavern/TavernStoryToolsModals.tsx');
  assert.match(storyModalSrc, /resolveSpeakerName\?:/);
  assert.match(storyModalSrc, /pt-safe-header/);

  const msgContentSrc = readSrc('src/components/tavern/TavernMessageContent.tsx');
  assert.match(msgContentSrc, /const CodeBlockCard/);
  assert.match(msgContentSrc, /data-testid="tavern-code-copy-btn"/);
  assert.match(msgContentSrc, /onPreviewImage\?:/);

  const msgItemSrc = readSrc('src/components/tavern/TavernMessageItem.tsx');
  assert.match(msgItemSrc, /data-testid="tavern-swipe-hint-pill"/);
  assert.match(msgItemSrc, /from-\[var\(--surface-strong,#ffffff\)\]\/90/);
});

test('Wave 52 #10: MCP initialize/Mcp-Session-Id/pagination & ST Extension Host parsed cache, error registry & generation events', async () => {
  const { mcpMod, extMod } = mods;
  mcpMod.clearTavernMcpSessionCache();

  // Mock fetch to verify initialize -> notifications/initialized -> paginated tools/list with Mcp-Session-Id
  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, method: body.method, sessionHeader: init.headers['Mcp-Session-Id'], params: body.params });
    const makeJsonResp = (obj, extraHeaders = {}) => new Response(JSON.stringify(obj), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...extraHeaders },
    });
    if (body.method === 'initialize') {
      return makeJsonResp({
        jsonrpc: '2.0',
        id: body.id,
        result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } },
      }, { 'Mcp-Session-Id': 'sess-wave52-abc' });
    }
    if (body.method === 'notifications/initialized') {
      return new Response('', { status: 202 });
    }
    if (body.method === 'tools/list') {
      if (!body.params?.cursor) {
        return makeJsonResp({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            tools: [{ name: 'tool_page_1', description: 'Page 1 tool', inputSchema: { type: 'object' } }],
            nextCursor: 'cursor_p2',
          },
        });
      }
      return makeJsonResp({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          tools: [{ name: 'tool_page_2', description: 'Page 2 tool', inputSchema: { type: 'object' } }],
        },
      });
    }
    return makeJsonResp({ jsonrpc: '2.0', id: body.id, result: {} });
  };

  try {
    const tools = await mcpMod.discoverTavernMcpTools({
      id: 'srv_wave52',
      name: 'Wave52MCP',
      slug: 'wave52',
      url: 'https://mcp.example.com/rpc',
      enabled: true,
      discoveredTools: [],
    });
    assert.equal(tools.length, 2);
    assert.deepEqual(tools.map((t) => t.name), ['tool_page_1', 'tool_page_2']);
    assert.equal(calls[0].method, 'initialize');
    assert.equal(calls[1].method, 'notifications/initialized');
    assert.equal(calls[1].sessionHeader, 'sess-wave52-abc');
    assert.equal(calls[2].method, 'tools/list');
    assert.equal(calls[2].sessionHeader, 'sess-wave52-abc');
    assert.equal(calls[3].method, 'tools/list');
    assert.equal(calls[3].params.cursor, 'cursor_p2');
  } finally {
    globalThis.fetch = origFetch;
    mcpMod.clearTavernMcpSessionCache();
  }

  // ST Extension Host error registry & template shim
  extMod.clearStExtensionRuntimeErrors();
  extMod.recordStExtensionRuntimeError('ext_demo', 'Demo Plugin', 'ReferenceError: foo is not defined');
  const errs = extMod.getStExtensionRuntimeErrors('ext_demo');
  assert.equal(errs.length, 1);
  assert.match(errs[0].message, /ReferenceError/);
  extMod.clearStExtensionRuntimeErrors('ext_demo');
  assert.equal(extMod.getStExtensionRuntimeErrors('ext_demo').length, 0);

  const docHtml = extMod.buildStExtensionSandboxDoc({
    id: 'ext_tpl',
    name: 'Tpl',
    displayName: 'Tpl',
    version: '1.0.0',
    author: '',
    description: '',
    enabled: true,
    entryJs: 'console.log("ok")',
    styleCss: '',
    templateFiles: { 'settings.html': '<div>Hello {{user}}</div>' },
    settings: {},
    installedAt: 1,
  }, {
    charName: '莲',
    userName: '旅人',
    characterId: 'c1',
    messages: [],
    variables: {},
  });
  assert.match(docHtml, /renderExtensionTemplateAsync/);
  assert.match(docHtml, /before_prompt/);

  const hostSrc = readSrc('src/components/tavern/StExtensionRuntimeHost.tsx');
  assert.match(hostSrc, /generation_started/);
  assert.match(hostSrc, /recordStExtensionRuntimeError/);
});

test('Wave 52 #11: 4 Overlooked Sub-Tabs polish + Cold-Boot decoupling from tavernJailbreak/tavernGeneration/tavernCustomTts', () => {
  const diarySrc = readSrc('src/components/tavern/TavernDiaryCapsuleTab.tsx');
  assert.ok(!diarySrc.includes('alert('), 'TavernDiaryCapsuleTab must not call native alert()');
  assert.match(diarySrc, /grid-cols-1 gap-2 sm:grid-cols-\[1fr_92px_92px\]/);
  assert.match(diarySrc, /data-testid="diary-share-toggle"/);
  assert.ok(!diarySrc.includes('cap.isOpened || isReady ? cap.pledgeText'), 'Sealed capsule must not spoiler pledge before opening');

  const presetsSrc = readSrc('src/components/tavern/TavernPlayerPresetsTab.tsx');
  assert.match(presetsSrc, /data-testid="player-identity-dirty-badge"/);
  assert.match(presetsSrc, /cardBindingSearch/);
  assert.match(presetsSrc, /wbBindingSearch/);

  const questsSrc = readSrc('src/components/tavern/TavernQuestsTab.tsx');
  assert.match(questsSrc, /data-testid="quests-claim-all-btn"/);
  assert.ok(!questsSrc.includes('animate-bounce'), 'TavernQuestsTab should not use perpetual animate-bounce');

  const rulesSrc = readSrc('src/components/tavern/TavernTextRulesTab.tsx');
  assert.match(rulesSrc, /role="switch"/);
  assert.match(rulesSrc, /ruleTargetFilter/);

  const storeSrc = readSrc('src/store/useAppStore.ts');
  assert.ok(!storeSrc.includes("from '../core/tavern/tavernJailbreak'"), 'useAppStore must not statically import tavernJailbreak');
  assert.ok(!storeSrc.includes("from '../core/tavern/tavernGeneration'"), 'useAppStore must not statically import tavernGeneration');
  assert.ok(!storeSrc.includes("from '../core/tavern/tavernCustomTts'"), 'useAppStore must not statically import tavernCustomTts');
  assert.match(storeSrc, /await import\('\.\.\/core\/tavern\/tavernJailbreak'\)/);

  const viewSrc = readSrc('src/views/TavernView.tsx');
  assert.match(viewSrc, /from '\.\.\/core\/tavern\/tavernFullscreenBridge'/);
  assert.ok(!viewSrc.includes("from '../core/tavern/tavernHardwareAuditLog'"));
});
