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

const bundle = await build({
  stdin: {
    contents: [
      "export * as diceMod from './src/core/tavern/tavernDice';",
      "export * as slashMod from './src/core/tavern/tavernSlashCommands';",
      "export * as fsBridge from './src/core/tavern/tavernFullscreenBridge';",
      "export * as auditMod from './src/core/tavern/tavernHardwareAuditLog';",
      "export * as vecMod from './src/core/tavern/tavernVectorMemory';",
      "export * as storageMod from './src/core/tavern/tavernLargeStorage';",
      "export * as ttsMod from './src/core/tavern/tavernCustomTts';",
      "export * as wbMod from './src/core/tavern/tavernWorldbooks';",
      "export * as parserMod from './src/core/tavern/tavernCardParser';",
      "export * as dbMod from './src/core/tavern/tavernDataBank';",
      "export * as genMod from './src/core/tavern/tavernGeneration';",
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

test('Item #4: tavernDice & tavernFullscreenBridge isolate cleanly and keep compat re-exports', () => {
  const { diceMod, slashMod, fsBridge, auditMod } = mods;

  const roll = diceMod.evaluateTavernDiceRoll('2d6+3', () => 0.5);
  assert.ok(roll);
  assert.equal(roll.total, 11);
  assert.equal(slashMod.evaluateTavernDiceRoll, diceMod.evaluateTavernDiceRoll);
  assert.equal(auditMod.setTavernFullscreenActive, fsBridge.setTavernFullscreenActive);
  assert.equal(auditMod.isTavernFullscreenActive, fsBridge.isTavernFullscreenActive);

  fsBridge.setTavernFullscreenActive(true);
  assert.equal(fsBridge.isTavernFullscreenActive(), true);
  fsBridge.setTavernFullscreenActive(false);
  assert.equal(fsBridge.isTavernFullscreenActive(), false);

  const appSrc = readSrc('src/App.tsx');
  assert.match(appSrc, /tavernFullscreenBridge/);
  assert.match(appSrc, /lazy\(\(\)\s*=>\s*import\(['"]\.\/components\/tavern\/ShockActionToast['"]\)/);
  assert.match(appSrc, /import\(['"]\.\/core\/tavern\/tavernRemoteSync['"]\)/);
});

test('Item #5: Vector RAG batched IDB recalls beyond 120 messages and scales excerpt with chunkSize', async () => {
  const { vecMod } = mods;
  const longText = '神秘星门遗址坐标记录在古老青铜卷轴中。' + '星门守卫者留下的符文密码记载着通往深海图书馆的隐藏通道。'.repeat(12);
  const messages = [
    { id: 'm0', role: 'assistant', content: longText },
    ...Array.from({ length: 240 }, (_, i) => ({
      id: `m${i + 1}`,
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `普通日常闲聊对话第 ${i + 1} 轮，今天天气不错。`,
    })),
  ];

  const cfg = {
    ...vecMod.DEFAULT_TAVERN_VECTOR_CONFIG,
    enabled: true,
    baseUrl: 'http://127.0.0.1:11434/v1',
    topK: 3,
    minScore: 0.5,
    protectRecent: 4,
    chunkSize: 600,
    chunkOverlap: 60,
  };

  // Turn 10 caches m0 in batched IDB; then Turn 241 recalls m0 across 241-message history (way past old 120 cliff!)
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    const inputs = Array.isArray(body.input) ? body.input : [String(body.input || '')];
    return new Response(JSON.stringify({
      data: inputs.map((t, index) => ({ index, embedding: String(t).includes('星门') ? [1, 0] : [0, 1] })),
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  let recallRes = { hits: [], context: '' };
  try {
    await vecMod.recallSemanticTavernHistory('card_wave51', messages.slice(0, 10), '星门遗址', { config: cfg });
    recallRes = await vecMod.recallSemanticTavernHistory(
      'card_wave51',
      messages,
      '星门遗址的青铜卷轴密码是什么',
      { config: cfg },
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  const vecSrc = readSrc('src/core/tavern/tavernVectorMemory.ts');
  assert.match(vecSrc, /getCachedVectorsBatch/);
  assert.match(vecSrc, /putCachedVectorsBatch/);
  assert.match(vecSrc, /\.slice\(-1_000\)/);
  assert.ok(recallRes.hits.length >= 1, 'Expected m0 (240 messages back) to be recalled via cached batched IDB window');
  assert.equal(recallRes.hits[0].messageId, 'm0');
  assert.ok(recallRes.hits[0].excerpt.length > 240, `Expected excerpt > 240 chars when chunkSize=600, got ${recallRes.hits[0].excerpt.length}`);
});

test('Item #6-core: readParsedLargeTavernValue caches parsed objects, isolates clones & invalidates on write', async () => {
  const { storageMod } = mods;
  storageMod.resetLargeTavernStorageCache();
  const key = 'ycy_test_wave51_parsed_cache';
  await storageMod.writeLargeTavernValueAsync(key, JSON.stringify([{ id: 'a', val: 1 }]));

  let parseCalls = 0;
  const parser = (raw) => {
    parseCalls += 1;
    return raw ? JSON.parse(raw) : [];
  };

  const first = storageMod.readParsedLargeTavernValue(key, parser);
  const second = storageMod.readParsedLargeTavernValue(key, parser);
  assert.equal(parseCalls, 1, 'Expected second read to hit parsed snapshot cache');
  assert.deepEqual(first, [{ id: 'a', val: 1 }]);

  // Mutating caller's returned value must NOT corrupt the cache
  first[0].val = 999;
  const third = storageMod.readParsedLargeTavernValue(key, parser);
  assert.equal(parseCalls, 1);
  assert.equal(third[0].val, 1, 'Caller mutation must not pollute cached snapshot');

  // Writing a new value invalidates cache
  await storageMod.writeLargeTavernValueAsync(key, JSON.stringify([{ id: 'b', val: 2 }]));
  const fourth = storageMod.readParsedLargeTavernValue(key, parser);
  assert.equal(parseCalls, 2);
  assert.deepEqual(fourth, [{ id: 'b', val: 2 }]);

  storageMod.removeLargeTavernValue(key);
  storageMod.resetLargeTavernStorageCache();
});

test('Item #8: Custom TTS LRU cache hits, deduplicates concurrent fetches, and useTavernTts prefetches next segment', async () => {
  const { ttsMod } = mods;
  ttsMod.clearCustomTtsCache();

  let fetchCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    await new Promise((r) => setTimeout(r, 10));
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  };

  try {
    const cfg = {
      ...ttsMod.DEFAULT_TAVERN_CUSTOM_TTS_CONFIG,
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-test-key',
      model: 'tts-1',
      voiceId: 'alloy',
    };

    const [b1, b2] = await Promise.all([
      ttsMod.synthesizeCustomTtsBlob('欢迎来到酒馆', cfg),
      ttsMod.synthesizeCustomTtsBlob('欢迎来到酒馆', cfg),
    ]);
    assert.ok(b1 instanceof Blob && b1.size === 4);
    assert.ok(b2 instanceof Blob && b2.size === 4);
    assert.equal(fetchCalls, 1, 'Concurrent identical TTS requests should share in-flight promise');

    const b3 = await ttsMod.synthesizeCustomTtsBlob('欢迎来到酒馆', cfg);
    assert.ok(b3 instanceof Blob && b3.size === 4);
    assert.equal(fetchCalls, 1, 'Cached TTS clip should serve with 0 network calls');
    assert.equal(ttsMod.getCustomTtsCacheStats().count, 1);

    await ttsMod.prefetchCustomTts('第二段台词', cfg);
    assert.equal(fetchCalls, 2);
    assert.equal(ttsMod.getCustomTtsCacheStats().count, 2);
  } finally {
    globalThis.fetch = origFetch;
    ttsMod.clearCustomTtsCache();
  }

  const hookSrc = readSrc('src/components/tavern/hooks/useTavernTts.ts');
  assert.match(hookSrc, /prefetchCustomTts/);
  assert.match(hookSrc, /prefetchAbortRef/);
});

test('Item #2: Multi-member group worldbooks & Data Bank matching + single-scan safe-scene pipeline', () => {
  const { parserMod, dbMod } = mods;

  const speaker = {
    id: 'card_alice',
    name: '爱丽丝',
    avatar: '🧝',
    tag: '奇幻',
    description: '精灵游侠',
    personality: '沉稳',
    scenario: '边境酒馆',
    firstMessage: '你好',
    hardwareEnchanted: false,
  };
  const companion = {
    id: 'card_bob',
    name: '鲍勃',
    avatar: '🧙',
    tag: '法师',
    description: '火系法师',
    personality: '直爽',
    scenario: '边境酒馆',
    firstMessage: '嗨',
    hardwareEnchanted: false,
    worldBookEntries: [
      {
        id: 'bob_embedded_1',
        name: '烈焰塔秘辛',
        keywords: ['烈焰塔'],
        content: '烈焰塔隐藏着红龙之心。',
        enabled: true,
        position: 'after_char',
      },
    ],
  };
  const sharedBooks = [
    {
      id: 'wb_bob_bound',
      name: '鲍勃专属法典',
      description: '',
      enabled: true,
      boundCardIds: ['card_bob'],
      scanDepth: 6,
      tokenBudget: 800,
      entries: [
        {
          id: 'e1',
          name: '赤炎咒语',
          keywords: ['赤炎'],
          secondaryKeywords: [],
          content: '赤炎咒语可融化黑曜石。',
          enabled: true,
          constant: false,
          priority: 100,
          caseSensitive: false,
          position: 'after_char',
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    },
  ];

  const combined = parserMod.TavernCardParser.resolveCombinedWorldbookInjection(
    speaker,
    sharedBooks,
    [{ role: 'user', content: '我们聊聊烈焰塔和赤炎咒语吧' }],
    { user: '旅人' },
    { participantCards: [speaker, companion] },
  );
  assert.ok(combined.afterCharContext.includes('红龙之心'), 'Companion embedded worldbook should trigger in group chat');
  assert.ok(combined.afterCharContext.includes('黑曜石'), 'Companion bound shared worldbook should trigger in group chat');

  const doc = {
    id: 'doc_bob',
    title: '鲍勃法术笔记',
    scope: 'character',
    boundCardIds: ['card_bob'],
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    sourceName: 'bob.txt',
    charCount: 30,
    chunks: [{ id: 'c1', index: 0, text: '赤炎法术需要三颗火晶石作为媒介。', tokens: ['赤炎', '法术', '火晶石', '媒介'] }],
  };
  const dbHits = dbMod.queryTavernDataBank('赤炎法术需要什么火晶石媒介', 'card_alice', {
    extraCardIds: ['card_bob'],
    docsOverride: [doc],
  });
  assert.equal(dbHits.length, 1);
  assert.equal(dbHits[0].docId, 'doc_bob');

  const chatSrc = ((readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  assert.match(chatSrc, /precomputedWb\?: ReturnType<typeof TavernCardParser\.resolveCombinedWorldbookInjection>/);
  assert.match(chatSrc, /combinedWb: eco\.combinedWb/);
  assert.match(chatSrc, /richMacroCtx: eco\.richMacroCtx/);
  assert.match(chatSrc, /participantCards: activeParticipants/);
});

test('Item #1: Typography CSS propagates across all display modes & live reading tuner is wired', () => {
  const { genMod } = mods;
  const css = genMod.buildTavernVisualCustomCss({
    chatFontSize: 17,
    chatLineHeight: 1.9,
    chatFontFamily: 'serif',
    chatDisplayMode: 'single',
    dialogueColor: '#be185d',
    italicsColor: '#6366f1',
  });
  assert.match(css, /--tavern-prose-size:\s*17px/);
  assert.match(css, /--tavern-prose-lh:\s*1\.9/);
  assert.match(css, /--tavern-prose-font:/);
  assert.match(css, /\.tavern-document-ai/);
  assert.match(css, /\.liquid-bubble-sese/);
  assert.match(css, /\.story-template-message/);
  assert.match(css, /\[data-tavern-original-prose\]/);
  assert.match(css, /\[data-tavern-translation\]/);
  assert.doesNotMatch(css, /line-height:\s*1\.85\s*!important/);

  const itemSrc = readSrc('src/components/tavern/TavernMessageItem.tsx');
  assert.match(itemSrc, /--tavern-prose-size/);
  assert.match(itemSrc, /--tavern-prose-lh/);
  assert.match(itemSrc, /--tavern-prose-font/);
  assert.doesNotMatch(itemSrc, /lineHeight:\s*1\.6\b/);

  const toolsSrc = readSrc('src/components/tavern/TavernChatToolsModals.tsx');
  assert.match(toolsSrc, /data-testid="tavern-live-reading-tuner"/);
  assert.match(toolsSrc, /data-testid="tavern-chat-worldbook-switcher"/);
});

test('Items #3, #6-chat, #7: In-chat worldbooks, sandbox UX, composer fixes, scoped sandboxContext & floor-jump pill', () => {
  const chatSrc = ((readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  const sandboxSrc = readSrc('src/components/tavern/TavernSandboxFrame.tsx');

  assert.match(chatSrc, /saveChatWorldbookIds\(activeCard\.id,\s*ids\)/);
  assert.doesNotMatch(chatSrc, /setChatLockedPersonaId\(`\$\{activeCard\.id\}::\$\{sessKey\}`/);
  assert.match(chatSrc, /setChatLockedPersonaId\(sessKey,\s*preset\.id\)/);
  assert.match(chatSrc, /activeQuickReplies\.length > 0 && !showQrBar/);
  assert.match(chatSrc, /const toggleComposerDrawer =/);
  assert.match(chatSrc, /sandboxContext=\{!isUser && \((?:detectRichHtmlCardMarkup\(msg\.content\)|\/<\[a-z!\/\]\/i\.test\(msg\.content\))/);
  assert.match(chatSrc, /data-testid="tavern-floating-scroll-nav"/);
  assert.match(chatSrc, /AI 生成中 · 回底/);

  assert.match(sandboxSrc, /data-testid="tavern-sandbox-readonly-banner"/);
  assert.match(sandboxSrc, /data-testid="tavern-sandbox-fullscreen-modal"/);
  assert.match(sandboxSrc, /setBlockedWriteAttempt\(true\)/);
  assert.match(sandboxSrc, /onRequestAllowWrites/);
});

test('Items #6-panels & #9: Cards, Worldbooks, Jailbreak, ApiTab & TavernView ergonomic upgrades', () => {
  const viewSrc = readSrc('src/views/TavernView.tsx');
  assert.match(viewSrc, /max-w-md md:max-w-2xl lg:max-w-4xl/);

  const cardsSrc = (readSrc('src/components/tavern/TavernCardsTab.tsx') + '\n' + readSrc('src/components/tavern/TavernCardStudioModal.tsx'));
  assert.match(cardsSrc, /const boundBooksByCardId = useMemo\(/);
  assert.match(cardsSrc, /const memoizedCardFolders = useMemo\(/);
  assert.match(cardsSrc, /data-testid="tavern-unified-recent-strip"/);
  assert.match(cardsSrc, /data-testid="tavern-card-density-toggle"/);
  assert.match(cardsSrc, /loading="lazy" decoding="async"/);
  assert.match(cardsSrc, /const isStudioDirty =/);
  assert.match(cardsSrc, /sticky bottom-0/);

  const wbSrc = (readSrc('src/components/tavern/TavernWorldbookManager.tsx') + '\n' + readSrc('src/components/tavern/TavernWorldbookEntryEditor.tsx')) + '\n' + readSrc('src/components/tavern/TavernWorldbookToolsPanels.tsx');
  assert.match(wbSrc, /const dryRunResult = useMemo\(/);
  assert.match(wbSrc, /const globalWbHits = useMemo\(/);
  assert.match(wbSrc, /const selectedHealthScore = useMemo\(/);
  assert.match(wbSrc, /data-testid="wb-unified-dryrun-drawer"/);
  assert.match(wbSrc, /wbToolbarGroup/);
  assert.match(wbSrc, /filteredSelectedEntries\.slice\(0,\s*visibleEntryLimit\)/);
  assert.match(wbSrc, /transferEntryId === entry\.id/);

  const jbSrc = readSrc('src/components/tavern/TavernJailbreakEditor.tsx') + '\n' + readSrc('src/components/tavern/TavernJailbreakAuxPanels.tsx');
  assert.doesNotMatch(jbSrc, /const \[showPresetDiff/);
  assert.match(jbSrc, /computeJailbreakPresetDiff\(resolvedBase,\s*activePreset\)/);

  const apiSrc = ((readSrc('src/components/tavern/TavernApiTab.tsx') + '\n' + readSrc('src/components/tavern/TavernApiAdvancedModelSection.tsx')) + '\n' + readSrc('src/components/tavern/TavernApiGenerationSection.tsx'));
  assert.match(apiSrc, /data-testid="tavern-api-sticky-dirty-bar"/);
  assert.match(apiSrc, /const isModelDirty = useMemo\(/);
  assert.match(apiSrc, /const isGenDirty = useMemo\(/);
});
