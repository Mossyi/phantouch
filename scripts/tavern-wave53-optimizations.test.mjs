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
      "export * as vecMod from './src/core/tavern/tavernVectorMemory';",
      "export * as ttsMod from './src/core/tavern/tavernCustomTts';",
      "export * as cardMod from './src/core/tavern/tavernCardParser';",
      "export * as pngMod from './src/core/tavern/zipAndPngUtils';",
      "export * as jsonlMod from './src/core/tavern/tavernJsonl';",
      "export * as regexMod from './src/core/tavern/tavernRegexScripts';",
      "export * as macroMod from './src/core/tavern/tavernMacros';",
      "export * as keyPoolMod from './src/core/tavern/tavernKeyPool';",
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

test('Wave 53 #1: Rollup chunk inversion fixed and immersiveTemplateGeneration lazy-loaded', () => {
  const viteSrc = readSrc('vite.config.ts');
  assert.match(viteSrc, /return 'tavern-text-core';/);
  assert.match(viteSrc, /return 'voice-core';/);
  assert.match(viteSrc, /return 'hardware-core';/);
  assert.match(viteSrc, /return 'ai-client';/);
  assert.match(viteSrc, /return 'app-store';/);
  assert.doesNotMatch(viteSrc, /immersiveTemplateGeneration\.ts[\s\S]{0,120}'tavern-jailbreak'/);

  const chatSrc = ((readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts') + '\n' + readSrc('src/components/tavern/tavernChatTransferRuntime.ts'));
  assert.doesNotMatch(chatSrc, /^import\s+.*immersiveTemplateGeneration/m);
  assert.match(chatSrc, /await import\('\.\.\/\.\.\/core\/tavern\/immersiveTemplateGeneration'\)/);
});

test('Wave 53 #2 & #3: Fullscreen sandbox bridge wired, viewport/memo storms eliminated, JSONL lazy-loaded', () => {
  const sandboxSrc = readSrc('src/components/tavern/TavernSandboxFrame.tsx');
  assert.match(sandboxSrc, /if \(data\.type !== 'resize' && !allowWrites\) return/);
  assert.doesNotMatch(sandboxSrc, /import\s+\{[^}]*createPortal[^}]*\}\s+from\s+['"]react-dom['"]/);
  assert.match(sandboxSrc, /ref=\{iframeRef\}[\s\S]{0,400}onLoad=\{bridge\.onLoad\}/);
  assert.match(sandboxSrc, /fullscreenOpen\s*\?/);
  assert.match(sandboxSrc, /const isActiveFrame = \(inViewportWindow && !collapsed\) \|\| fullscreenOpen;/);
  assert.match(sandboxSrc, /if \(!allowWrites \|\| !isActiveFrame\) return '';/);
  assert.match(sandboxSrc, /context\.messages\.slice\(-40\)/);

  const msgItemSrc = readSrc('src/components/tavern/TavernMessageItem.tsx');
  assert.match(msgItemSrc, /sandboxCharName/);
  assert.match(msgItemSrc, /sandboxUserName/);
  assert.match(msgItemSrc, /sandboxVariables/);

  const chatSrc = ((readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts') + '\n' + readSrc('src/components/tavern/tavernChatTransferRuntime.ts'));
  assert.doesNotMatch(chatSrc, /^import\s+.*from\s+['"]\.\.\/\.\.\/core\/tavern\/tavernJsonl['"]/m);
  assert.match(chatSrc, /await import\('\.\.\/\.\.\/core\/tavern\/tavernJsonl'\)/);
  assert.match(chatSrc, /const customTavernCss = useMemo\(/);
  assert.match(chatSrc, /hasDepthBoundedStRegex/);
  assert.match(chatSrc, /isLoading \? \(\r?\n\s*<TavernStreamingBubble/);
});

test('Wave 53 #4: Vector RAG uses Float32Array cache, retries transient 429, fast-fails 401, caps uncached batches, prunes orphans, batches IDB', async () => {
  const { vecMod } = mods;

  // Float32Array cosineSimilarity
  const sim = vecMod.cosineSimilarity(new Float32Array([1, 0, 0]), new Float32Array([0.6, 0.8, 0]));
  assert.ok(Math.abs(sim - 0.6) < 1e-5);

  const origFetch = globalThis.fetch;
  try {
    // 1. Transient 429 retries once and succeeds
    let calls429 = 0;
    globalThis.fetch = async () => {
      calls429 += 1;
      if (calls429 === 1) {
        return new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } });
      }
      return new Response(JSON.stringify({ data: [{ index: 0, embedding: [0.5, 0.5] }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const cfg = {
      ...vecMod.DEFAULT_TAVERN_VECTOR_CONFIG,
      enabled: true,
      baseUrl: 'https://vec-retry.example.com/v1',
      apiKey: 'sk-test-vec',
      model: 'text-embedding-3-small',
    };
    const vecs = await vecMod.fetchOpenAIEmbeddings(['hello world'], cfg);
    assert.equal(calls429, 2);
    assert.equal(vecs.length, 1);

    // 2. Permanent 401 fails fast without retry
    let calls401 = 0;
    globalThis.fetch = async () => {
      calls401 += 1;
      return new Response('unauthorized', { status: 401 });
    };
    await assert.rejects(() => vecMod.fetchOpenAIEmbeddings(['secret'], cfg), /401/);
    assert.equal(calls401, 1);

    // 3. embedTextsWithCache respects maxUncachedBatches cap
    let batchFetchCount = 0;
    globalThis.fetch = async (_url, init) => {
      batchFetchCount += 1;
      const body = JSON.parse(String(init?.body || '{}'));
      const inputs = Array.isArray(body.input) ? body.input : [];
      return new Response(JSON.stringify({
        data: inputs.map((_, index) => ({ index, embedding: [1, 0, index] })),
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const manyItems = Array.from({ length: 30 }, (_, i) => ({
      id: `doc_${i}`,
      text: `Unique paragraph number ${i} with enough content to embed cleanly.`,
    }));
    const embeddedList = await vecMod.embedTextsWithCache('ns_cap_test', manyItems, cfg, undefined, {
      maxUncachedBatches: 1,
    });
    assert.equal(batchFetchCount, 1);
    assert.equal(embeddedList.filter(Boolean).length, 24);

    // 4. pruneNamespaceVectorsAsync removes orphans while keeping active IDs
    const pruned = await vecMod.pruneNamespaceVectorsAsync('ns_cap_test', ['doc_0', 'doc_1']);
    assert.ok(pruned >= 22);
  } finally {
    globalThis.fetch = origFetch;
  }

  const vecSrc = readSrc('src/core/tavern/tavernVectorMemory.ts');
  assert.match(vecSrc, /new Float32Array\(/);
  assert.match(vecSrc, /getCachedVectorsBatch/);
  assert.match(vecSrc, /putCachedVectorsBatch/);
  assert.match(vecSrc, /maxUncachedBatches:\s*2/);

  const dbSrc = readSrc('src/core/tavern/tavernDataBank.ts');
  assert.match(dbSrc, /maxUncachedBatches:\s*2/);
  assert.match(dbSrc, /pruneOrphanDataBankVectors/);
});

test('Wave 53 #5: StreamingSpeechSentenceBuffer avoids cursor drift when <think>/<status> closes mid-stream; ambient buffer cache & TTS prefetch wired', () => {
  const { ttsMod } = mods;
  const buf = new ttsMod.StreamingSpeechSentenceBuffer();

  // Mid-stream: open <think> block hasn't closed yet, then closes and yields clean dialogue
  const step1 = buf.push('<think>内心盘算着接下来的台词');
  assert.deepEqual(step1, []);

  const step2 = buf.push('<think>内心盘算着接下来的台词，准备开口。</think>你好呀，欢迎来到今夜的酒馆！');
  assert.equal(step2.length, 1);
  assert.match(step2[0], /欢迎来到今夜的酒馆/);
  assert.doesNotMatch(step2[0], /内心盘算/);

  // Next sentence arrives with status block appended — must NOT duplicate sentence 1
  const fullText = '<think>内心盘算着接下来的台词，准备开口。</think>你好呀，欢迎来到今夜的酒馆！<status>HP:100</status>今晚想喝点什么呢？还有点心';
  const step3 = buf.push(fullText);
  assert.equal(step3.length, 1);
  assert.match(step3[0], /今晚想喝点什么呢/);
  assert.doesNotMatch(step3[0], /HP:100/);

  const tail = buf.flush(fullText);
  assert.equal(tail.length, 1);
  assert.match(tail[0], /还有点心/);
  assert.deepEqual(buf.flush(fullText), []);

  const audioSrc = readSrc('src/core/tavern/sceneAudio.ts');
  assert.match(audioSrc, /bufferCache/);

  const chatSrc = ((readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts') + '\n' + readSrc('src/components/tavern/tavernChatTransferRuntime.ts'));
  assert.match(chatSrc, /prefetchCustomTts/);
});

test('Wave 53 #6 & #7: PNG export strips data-URI avatar bloat, single-pass JSONL, rAF virtual list, accurate cutoff, cache-first regex, fast-path macros', async () => {
  const { cardMod, pngMod, jsonlMod, regexMod, macroMod } = mods;

  // Export PNG with data:image/ avatar must write avatar: 'none' into embedded metadata
  const fakeAvatar = 'data:image/png;base64,' + 'A'.repeat(2048);
  const minimalPng = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10,
    0, 0, 0, 13, 73, 72, 68, 82,
    0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0,
    31, 21, 196, 137,
    0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1,
    13, 10, 45, 180,
    0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);
  const exportedBlob = await cardMod.TavernCardParser.exportCardToPng(
    {
      id: 'card_w53',
      name: '莲',
      tag: '原创',
      avatar: fakeAvatar,
      description: 'desc',
      personality: 'calm',
      scenario: 'tavern',
      firstMessage: 'hello',
    },
    minimalPng,
  );
  const exportedBuf = await exportedBlob.arrayBuffer();
  const chunks = await pngMod.extractPngCardTextChunks(exportedBuf);
  const rawPayload = chunks.ccv3 || chunks.chara;
  assert.ok(rawPayload);
  const extractedJson = Buffer.from(rawPayload, 'base64').toString('utf8');
  const decoded = JSON.parse(extractedJson);
  assert.equal(decoded.avatar, 'none');
  assert.equal(decoded.data.avatar, 'none');

  // parsePngCardFromBuffer reuses preExtractedJson cleanly
  const parsedFromBuf = await cardMod.TavernCardParser.parsePngCardFromBuffer(
    exportedBuf,
    'lian.png',
    extractedJson,
  );
  assert.equal(parsedFromBuf.name, '莲');

  // Single-pass parseSillyTavernJsonl
  const sampleJsonl = [
    JSON.stringify({ user_name: '旅人', character_name: '莲', chat_metadata: { note_prompt: '夜雨' } }),
    JSON.stringify({ name: '莲', is_user: false, mes: '欢迎回来。', extra: { ycy_v1: { id: 'msg_1' } } }),
    JSON.stringify({ name: '旅人', is_user: true, mes: '我回来了。', extra: { ycy_v1: { id: 'msg_2' } } }),
  ].join('\n');
  const jsonlResult = jsonlMod.parseSillyTavernJsonl(sampleJsonl);
  assert.equal(jsonlResult.messages.length, 2);
  assert.equal(jsonlResult.messages[0].id, 'msg_1');
  assert.equal(jsonlResult.headerMeta?.charName, '莲');

  // Cache-first regex & ReDoS guard
  const regexOut = regexMod.applyStRegexScripts('hello [bad] world', [
    {
      id: 'safe_1',
      scriptName: 'replace',
      findRegex: '/\\[bad\\]/g',
      replaceString: 'good',
      placement: [2],
      disabled: false,
      markdownOnly: false,
      promptOnly: false,
    },
    {
      id: 'evil_1',
      scriptName: 'redos',
      findRegex: '/(a+)+$/g',
      replaceString: 'x',
      placement: [2],
      disabled: false,
      markdownOnly: false,
      promptOnly: false,
    },
  ], { placement: 2 });
  assert.equal(regexOut, 'hello good world');

  // O(1) plain-text macro fast-path & normal macro expansion
  const plain = '这是一段完全不包含宏变量的普通小说正文。';
  assert.equal(macroMod.expandTavernMacros(plain, { char: '莲', user: '旅人' }), plain);
  assert.equal(
    macroMod.expandTavernMacros('{{char}} 对 <user> 微笑。', { char: '莲', user: '旅人' }),
    '莲 对 旅人 微笑。',
  );

  // Virtual list rAF batching + cutoff reserve tokens
  const vlistSrc = readSrc('src/components/tavern/TavernVirtualizedMessageList.tsx');
  assert.match(vlistSrc, /requestAnimationFrame/);
  assert.match(vlistSrc, /useLayoutEffect/);
  assert.match(vlistSrc, /Math\.min\(count - 1, lo\)/);

  const chatSrc = ((readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts') + '\n' + readSrc('src/components/tavern/tavernChatTransferRuntime.ts'));
  assert.match(chatSrc, /estimateTavernJailbreakReserveTokens\(jailbreakConfig/);
});

test('Wave 53 #8 & #9: Worldbook dirty guard + batch actions + memo diagnostics; Jailbreak debounced autosave + undo/redo + edge move', () => {
  const wbSrc = (readSrc('src/components/tavern/TavernWorldbookManager.tsx') + '\n' + readSrc('src/components/tavern/TavernWorldbookEntryEditor.tsx')) + '\n' + readSrc('src/components/tavern/TavernWorldbookToolsPanels.tsx') + '\n' + readSrc('src/components/tavern/TavernWorldbookBatchPanel.tsx');
  assert.match(wbSrc, /entryDraftBaselineRef/);
  assert.match(wbSrc, /closeEntryDraftSafely/);
  assert.match(wbSrc, /selectBookSafely/);
  assert.match(wbSrc, /data-testid="wb-entry-dirty-badge"/);
  assert.match(wbSrc, /data-testid="wb-batch-enable-btn"/);
  assert.match(wbSrc, /data-testid="wb-batch-disable-btn"/);
  assert.match(wbSrc, /data-testid="wb-batch-delete-btn"/);
  assert.match(wbSrc, /memoDedupePairs/);
  assert.match(wbSrc, /memoHealthAudit/);
  assert.match(wbSrc, /memoRelationGraph/);
  assert.match(wbSrc, /flex-col[\s\S]{0,20}sm:flex-row/);

  const jbSrc = readSrc('src/components/tavern/TavernJailbreakEditor.tsx');
  assert.match(jbSrc, /data-testid="jailbreak-undo-btn"/);
  assert.match(jbSrc, /data-testid="jailbreak-redo-btn"/);
  assert.match(jbSrc, /data-testid="jailbreak-sticky-footer"/);
  assert.match(jbSrc, /moveEntryToEdge/);
  assert.match(jbSrc, /setEntryFilterMode\('all'\)/);
  assert.match(jbSrc, /env\(safe-area-inset-bottom/);
});

test('Wave 53 #10: API Key Pool inspection/masking/reset + Vector ping/confirms + searchable Voice Map + origin guards preserved', () => {
  const { keyPoolMod } = mods;
  keyPoolMod.resetApiKeyPoolState();

  assert.equal(keyPoolMod.maskApiKeyPreview('sk-1234567890abcdef'), 'sk-12…cdef');
  keyPoolMod.markApiKeyPoolFailure('primary:https://pool.example.com:gpt-4o', 'sk-pool-key-1', 429, 30_000);
  const statuses = keyPoolMod.inspectApiKeyPoolStatus(
    'primary:https://pool.example.com:gpt-4o',
    'sk-pool-key-1\nsk-pool-key-2',
  );
  assert.equal(statuses.length, 2);
  assert.equal(statuses[0].coolingDown, true);
  assert.equal(statuses[1].coolingDown, false);
  keyPoolMod.resetApiKeyPoolState();

  const apiSrc = ((readSrc('src/components/tavern/TavernApiTab.tsx') + '\n' + readSrc('src/components/tavern/TavernApiAdvancedModelSection.tsx')) + '\n' + readSrc('src/components/tavern/TavernApiGenerationSection.tsx'));
  assert.match(apiSrc, /data-testid="api-key-mask-toggle"/);
  assert.match(apiSrc, /data-testid="api-key-pool-status"/);
  assert.match(apiSrc, /data-testid="api-key-pool-reset-btn"/);
  assert.match(apiSrc, /getTavernCredentialScope/);

  const vecExtSrc = readSrc('src/components/tavern/TavernExtensionsVectorSection.tsx');
  assert.match(vecExtSrc, /data-testid="vector-ping-btn"/);
  assert.match(vecExtSrc, /getVectorCredentialScope/);
  assert.ok((vecExtSrc.match(/window\.confirm/g) || []).length >= 2);

  const mediaExtSrc = readSrc('src/components/tavern/TavernExtensionsMediaSection.tsx');
  assert.match(mediaExtSrc, /data-testid="voice-map-search-input"/);
  assert.match(mediaExtSrc, /data-testid="voice-map-show-all-btn"/);
  assert.doesNotMatch(mediaExtSrc, /cards\.slice\(0,\s*24\)/);
});

test('Wave 53 #11 & #12: Cards Studio, Quick Menu search/pins, Action Menus, Archive Escape cancel, Phone Call captions/retry, Hardware Lorebook & safe-area modals', () => {
  const cardsSrc = (readSrc('src/components/tavern/TavernCardsTab.tsx') + '\n' + readSrc('src/components/tavern/TavernCardStudioModal.tsx') + '\n' + readSrc('src/components/tavern/TavernCardStudioAdvancedSteps.tsx'));
  assert.match(cardsSrc, /const studioTokenBreakdown = useMemo\(/);
  assert.match(cardsSrc, /sticky top-0 z-10/);
  assert.match(cardsSrc, /data-testid="studio-wb-search-input"/);
  assert.match(cardsSrc, /确定删除备用开场白/);
  assert.match(cardsSrc, /确定删除卡内世界书条目/);

  const qmSrc = readSrc('src/components/tavern/TavernChatQuickMenuSheet.tsx');
  assert.match(qmSrc, /data-testid="quick-menu-search-input"/);
  assert.match(qmSrc, /data-testid="quick-menu-pinned-bar"/);
  assert.match(qmSrc, /ycy_tavern_quick_menu_pins_v1/);
  assert.match(qmSrc, /env\(safe-area-inset-bottom/);

  const menuSrc = readSrc('src/components/tavern/TavernChatActionMenus.tsx');
  assert.match(menuSrc, /const savedProfiles = useMemo\(/);
  assert.match(menuSrc, /会话与剧情/);
  assert.match(menuSrc, /界面与视听/);
  assert.match(menuSrc, /导演与模型/);
  assert.match(menuSrc, /data-testid="ctx-copy-message-btn"/);
  assert.match(menuSrc, /onSaveCheckpoint\(msg\);\s*onClose\(\);/);
  assert.match(menuSrc, /onForkBranch\(msg\);\s*onClose\(\);/);

  const archiveSrc = readSrc('src/components/tavern/TavernChatArchiveModals.tsx');
  assert.match(archiveSrc, /event\.key === 'Escape'/);
  assert.match(archiveSrc, /onCancelRename\?\.\(\)/);
  assert.match(archiveSrc, /env\(safe-area-inset-bottom/);

  const phoneSrc = readSrc('src/components/tavern/PhoneCallOverlay.tsx');
  assert.match(phoneSrc, /data-testid="phone-call-captions"/);
  assert.match(phoneSrc, /max-h-36/);
  assert.match(phoneSrc, /data-testid="phone-call-retry-btn"/);

  const loreSrc = readSrc('src/components/tavern/TavernLorebookTab.tsx');
  assert.match(loreSrc, /closeEditorSafely/);
  assert.match(loreSrc, /data-testid="hardware-lorebook-validation-hint"/);
  assert.match(loreSrc, /env\(safe-area-inset-bottom/);

  const toolsSrc = readSrc('src/components/tavern/TavernChatToolsModals.tsx');
  assert.match(toolsSrc, /env\(safe-area-inset-bottom/);

  const workshopSrc = (readSrc('src/components/tavern/TavernWorkshopModals.tsx') + '\n' + readSrc('src/components/tavern/TavernWorkshopWorldModals.tsx') + '\n' + readSrc('src/components/tavern/TavernWorkshopPlotModals.tsx') + '\n' + readSrc('src/components/tavern/TavernWorkshopStyleModals.tsx'));
  assert.match(workshopSrc, /env\(safe-area-inset-bottom/);
  assert.match(workshopSrc, /supports-\[height:100dvh\]:max-h-\[88dvh\]/);
});
