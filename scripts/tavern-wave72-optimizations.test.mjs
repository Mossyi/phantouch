import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const requireHere = createRequire(import.meta.url);
const { buildSync } = requireHere('esbuild');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const bundleModules = (entries) => {
  const contents = Object.entries(entries)
    .map(([k, rel]) => `export * as ${k} from ${JSON.stringify(path.join(ROOT, rel))};`)
    .join('\n');
  const out = buildSync({
    stdin: { contents, resolveDir: ROOT, loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'error',
    external: ['@capacitor/core', '@capacitor/filesystem', '@capacitor/share', '@capacitor/app'],
  }).outputFiles[0].text;
  const mod = { exports: {} };
  const fakeCapacitor = {
    Capacitor: { isNativePlatform: () => false },
    WebPlugin: class WebPlugin {},
    registerPlugin: () => ({}),
  };
  const customRequire = (id) => {
    if (id === '@capacitor/core') return fakeCapacitor;
    if (id.startsWith('@capacitor/')) return {};
    return requireHere(id);
  };
  new Function('module', 'exports', 'require', out)(mod, mod.exports, customRequire);
  return mod.exports;
};

function buildTestWebpWithExifUserComment(payloadText) {
  const enc = new TextEncoder();
  const textBytes = enc.encode(payloadText);
  const commentBytes = new Uint8Array(8 + textBytes.length);
  commentBytes.set(enc.encode('ASCII\0\0\0'), 0);
  commentBytes.set(textBytes, 8);
  const valueOffset = 8 + 2 + 12 + 4;
  const tiff = new Uint8Array(valueOffset + commentBytes.length);
  const dv = new DataView(tiff.buffer);
  tiff[0] = 0x49; tiff[1] = 0x49;
  dv.setUint16(2, 42, true);
  dv.setUint32(4, 8, true);
  dv.setUint16(8, 1, true);
  dv.setUint16(10, 0x9286, true);
  dv.setUint16(12, 7, true);
  dv.setUint32(14, commentBytes.length, true);
  dv.setUint32(18, valueOffset, true);
  dv.setUint32(22, 0, true);
  tiff.set(commentBytes, valueOffset);

  const exifPayload = new Uint8Array(6 + tiff.length);
  exifPayload.set(enc.encode('Exif\0\0'), 0);
  exifPayload.set(tiff, 6);
  const pad = exifPayload.length % 2;
  const totalLen = 4 + 8 + exifPayload.length + pad;
  const webp = new Uint8Array(8 + totalLen);
  const wdv = new DataView(webp.buffer);
  webp.set(enc.encode('RIFF'), 0);
  wdv.setUint32(4, totalLen, true);
  webp.set(enc.encode('WEBP'), 8);
  webp.set(enc.encode('EXIF'), 12);
  wdv.setUint32(16, exifPayload.length, true);
  webp.set(exifPayload, 20);
  return webp;
}

const { jb, mem, wb, cost, parser, zipUtils } = bundleModules({
  jb: 'src/core/tavern/tavernJailbreak.ts',
  mem: 'src/core/tavern/tavernMemory.ts',
  wb: 'src/core/tavern/tavernWorldbooks.ts',
  cost: 'src/core/tavern/tavernCostEstimator.ts',
  parser: 'src/core/tavern/tavernCardParser.ts',
  zipUtils: 'src/core/tavern/zipAndPngUtils.ts',
});

test('Wave 72 #1: Prompt Manager preserves worldbook_extra, expands granular macros, and folds multi-speaker names', () => {
  const customPreset = {
    id: 'w72_interleaved',
    name: 'W72 Granular',
    description: '',
    postProcessing: 'strict',
    entries: [
      { id: 'wib', name: 'WI Before', role: 'system', position: 'prefix', marker: 'worldbook_before', content: '', enabled: true },
      { id: 'desc', name: 'Char Desc', role: 'system', position: 'prefix', marker: 'char_description', content: '', enabled: true },
      { id: 'pers', name: 'Char Pers', role: 'system', position: 'prefix', marker: 'char_personality', content: '', enabled: true },
      { id: 'scen', name: 'Scenario', role: 'system', position: 'prefix', marker: 'scenario', content: '', enabled: true },
      { id: 'ex', name: 'Examples', role: 'system', position: 'prefix', marker: 'dialogue_examples', content: '', enabled: true },
      { id: 'wia', name: 'WI After', role: 'system', position: 'prefix', marker: 'worldbook_after', content: '', enabled: true },
      { id: 'hist', name: 'Chat History', role: 'system', position: 'prefix', marker: 'chat_history', content: '', enabled: true },
    ],
  };

  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: '基础系统说明',
    messages: [
      { role: 'user', content: '大家都在吗？' },
      { role: 'assistant', name: '爱丽丝', content: '我在！' },
      { role: 'assistant', name: '芙蕾雅', content: '我也在。' },
      { role: 'assistant', content: '   ' },
    ],
    config: { enabled: true, activePresetId: customPreset.id, presets: [customPreset] },
    macroContext: { char: '小雪', user: '阿明' },
    markerSlots: {
      worldbook_before: '前置设定',
      worldbook_after: '后置设定',
      worldbook_extra: '【作者注释后世界书】秘密暗号X',
      char_description: '{{char}}是{{user}}的青梅竹马。',
      char_personality: '{{char}}冷静而温柔。',
      scenario: '{{user}}与{{char}}在雨夜重逢。',
      dialogue_examples: '{{user}}: 嗨\n{{char}}: 好久不见，{{user}}。',
    },
  });

  const combinedText = [compiled.systemPrompt, ...compiled.messages.map((m) => m.content)].join('\n');
  assert.ok(combinedText.includes('秘密暗号X'), 'worldbook_extra must never be dropped when worldbook_before/after are active');
  assert.ok(combinedText.includes('小雪是阿明的青梅竹马'), 'char_description must expand {{char}}/{{user}} macros');
  assert.ok(combinedText.includes('小雪冷静而温柔'), 'char_personality must expand macros');
  assert.ok(combinedText.includes('阿明与小雪在雨夜重逢'), 'scenario must expand macros');
  assert.ok(combinedText.includes('好久不见，阿明'), 'dialogue_examples must expand macros');
  assert.ok(!combinedText.includes('{{char}}') && !combinedText.includes('{{user}}'), 'no raw macros should leak');

  const assistantTurns = compiled.messages.filter((m) => m.role === 'assistant');
  assert.equal(assistantTurns.length, 1, 'strict mode must merge consecutive multi-speaker assistant turns');
  assert.ok(assistantTurns[0].content.includes('爱丽丝: 我在！') && assistantTurns[0].content.includes('芙蕾雅: 我也在。'));
});

test('Wave 72 #2: ST Preset import/export round-trip preserves empty canonical main/jailbreak overrides and prefill fields', () => {
  const stJson = {
    name: 'ST 1.20 Roundtrip',
    assistant_prefill: '好的，',
    assistant_impersonation: '以 {{user}} 口吻写一句话',
    prompts: [
      { identifier: 'main', name: 'Main', role: 'system', content: '', enabled: true, forbid_overrides: false },
      { identifier: 'worldInfoBefore', name: 'WI Before', marker: true },
      { identifier: 'chatHistory', name: 'Chat History', marker: true },
      { identifier: 'jailbreak', name: 'Jailbreak', role: 'system', content: '保持沉浸', enabled: true },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'worldInfoBefore', enabled: true },
          { identifier: 'chatHistory', enabled: true },
          { identifier: 'jailbreak', enabled: true },
        ],
      },
    ],
  };

  const baseConfig = { enabled: true, activePresetId: '', presets: [] };
  const importedRes = jb.importTavernJailbreakJson(baseConfig, JSON.stringify(stJson), 'fallback');
  assert.equal(importedRes.importedCount, 1, 'should parse valid ST preset');
  const imported = importedRes.config.presets.find((p) => p.id === importedRes.config.activePresetId);
  assert.ok(imported, 'imported preset should exist in config');
  assert.equal(imported.impersonationPrompt, '以 {{user}} 口吻写一句话');
  const prefillEntry = imported.entries.find((e) => e.id.startsWith('st_assistant_prefill_') && e.content === '好的，');
  assert.ok(prefillEntry, 'top-level assistant_prefill must be imported as an assistant prefill entry');
  const mainEntry = imported.entries.find((e) => e.id === 'st_main');
  assert.ok(mainEntry, 'empty canonical main override must be preserved');

  const exportedJson = jb.exportPresetAsSillyTavernJson(imported);
  const exported = JSON.parse(exportedJson);
  assert.equal(exported.impersonation_prompt, '以 {{user}} 口吻写一句话');
  const exportedIds = exported.prompts.map((p) => p.identifier);
  assert.ok(exportedIds.includes('main'), 'st_main must export back to canonical main');
  assert.ok(exportedIds.includes('jailbreak'), 'st_jailbreak must export back to canonical jailbreak');
  assert.ok(!exportedIds.some((id) => id.startsWith('st_st_')), 'must not double-prefix st_');
});

test('Wave 72 #3: Hidden floor restore ignores /comment private notes & empty-chat greeting persists cleanly', () => {
  const sampleMsgs = [
    { id: 'm1', role: 'user', content: '一楼', hiddenFromAi: true },
    { id: 'comment_123', role: 'system', content: '私人导演备注', hiddenFromAi: true },
    { id: 'm2', role: 'assistant', content: '二楼', hiddenFromAi: false },
  ];
  const restored = mem.restoreHiddenSummarizedMessages(sampleMsgs);
  assert.equal(restored.restoredCount, 1, 'only real hidden conversation message should be restored');
  assert.equal(restored.nextMessages[0].hiddenFromAi, false);
  assert.equal(restored.nextMessages[1].hiddenFromAi, true, '/comment system note must stay hidden from prompt');

  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes('data-hidden-floors-banner') && chatSrc.includes('handleRestoreHiddenFloors()'));
  assert.ok(chatSrc.includes("!(m.role === 'system' && m.id.startsWith('comment_'))"));
  assert.ok(chatSrc.includes('captureHistoryWrite') && chatSrc.includes('ycy_tavern_explicit_reset_'));
});

test('Wave 72 #4: Worldbook drag-sort updates both order & priority, swipe maps to regenerate, and export emits match* fields', () => {
  const entries = [
    { id: 'a', name: 'A', keywords: ['a'], secondaryKeywords: [], content: 'A', enabled: true, priority: 100, order: 100, position: 'after_char' },
    { id: 'b', name: 'B', keywords: ['b'], secondaryKeywords: [], content: 'B', enabled: true, priority: 200, order: 200, position: 'after_char' },
  ];
  const reordered = wb.applyWorldbookDisplayOrderToEntries(entries, ['b', 'a'], { direction: 'desc' });
  const entryA = reordered.entries.find((e) => e.id === 'a');
  const entryB = reordered.entries.find((e) => e.id === 'b');
  assert.ok(entryA && entryB);
  assert.equal(entryB.order, entryB.priority, 'order and priority must stay synchronized');
  assert.equal(entryA.order, entryA.priority, 'order and priority must stay synchronized');
  assert.ok(entryB.priority > entryA.priority, 'first displayed item must get higher priority in desc mode');

  const swipeMatched = wb.matchTavernWorldbooks(
    [{
      id: 'wb_swipe',
      name: 'Swipe Book',
      description: '',
      enabled: true,
      scanDepth: 4,
      tokenBudget: 1024,
      entries: [{
        id: 'e1',
        name: 'T',
        keywords: ['hi'],
        secondaryKeywords: [],
        content: 'Swipe Triggered Body',
        enabled: true,
        priority: 10,
        position: 'after_char',
        triggers: ['regenerate'],
      }],
    }],
    [{ role: 'user', content: 'hi there' }],
    { scanData: { trigger: 'swipe' } },
  );
  assert.equal(swipeMatched.length, 1, 'swipe trigger must normalize to regenerate and match entry');

  const exported = wb.exportTavernWorldbook({
    id: 'wb1',
    name: 'Test Book',
    description: '',
    enabled: true,
    scanDepth: 4,
    tokenBudget: 1024,
    entries: [{
      id: 'e1',
      name: 'Entry',
      keywords: ['k'],
      secondaryKeywords: [],
      content: 'body',
      enabled: true,
      priority: 50,
      position: 'after_char',
      matchPersonaDescription: true,
      matchCharacterDescription: true,
      matchScenario: true,
    }],
  });
  const firstEntry = exported.entries['0'];
  assert.equal(firstEntry.matchPersonaDescription, true);
  assert.equal(firstEntry.matchCharacterDescription, true);
  assert.equal(firstEntry.matchScenario, true);
});

test('Wave 72 #5 & #6: Vector namespace serialization/epoch invalidation & IDB monotonic updatedAt stale-write guard', () => {
  const vecSrc = readRepo('src/core/tavern/tavernVectorMemory.ts');
  assert.ok(vecSrc.includes('withVectorNamespaceLock'), 'vector memory must serialize namespace mutations');
  assert.ok(vecSrc.includes('bumpVectorNamespaceEpoch'), 'vector clear/prune must bump namespace epoch');
  assert.ok(vecSrc.includes('getVectorNamespaceEpoch(cardId) === startEpoch'), 'stale in-flight chat vectorization must skip write');
  assert.ok(vecSrc.includes("getVectorNamespaceEpoch('worldbook_vec') === startEpoch"), 'stale in-flight WI vectorization must skip write');

  const repoSrc = readRepo('src/core/tavern/tavernChatRepository.ts');
  assert.ok(repoSrc.includes('Number(existing.updatedAt) > record.updatedAt'), 'IDB session/archive writes must reject stale timestamps');
  const dataSrc = readRepo('src/core/tavern/tavernData.ts');
  assert.ok(dataSrc.includes('saveRequestedAt'), 'saveSessionAsync must stamp call-time monotonic timestamp');
});

test('Wave 72 #7: Cost estimator bills Gemini reasoningTokens + 2026 pricing + 1h cache, and .byaf/.zip-webp parser fixes', async () => {
  assert.equal(cost.resolveModelPricing('claude-opus-4-6').inputPerMillionUsd, 5);
  assert.equal(cost.resolveModelPricing('claude-opus-4-6').outputPerMillionUsd, 25);
  assert.equal(cost.resolveModelPricing('claude-haiku-4-5').inputPerMillionUsd, 1);
  assert.equal(cost.resolveModelPricing('gpt-5-nano').inputPerMillionUsd, 0.05);
  assert.equal(cost.resolveModelPricing('grok-4-fast').inputPerMillionUsd, 0.3);
  assert.equal(cost.resolveModelPricing('kimi-k2-0905').inputPerMillionUsd, 0.6);
  assert.equal(cost.resolveModelPricing('doubao-seed-1.6').inputPerMillionUsd, 0.3);

  const geminiReport = cost.estimateChatApiCost([
    { role: 'assistant', usage: { model: 'gemini-2.5-pro', promptTokens: 0, completionTokens: 1_000_000, reasoningTokens: 1_000_000 } },
  ]);
  assert.equal(geminiReport.totalUsd, 20, 'Gemini reasoningTokens must be billed in addition to completionTokens');

  const deepseekReport = cost.estimateChatApiCost([
    { role: 'assistant', usage: { model: 'deepseek-reasoner', promptTokens: 0, completionTokens: 1_000_000, reasoningTokens: 500_000 } },
  ]);
  assert.ok(Math.abs(deepseekReport.totalUsd - 2.19) < 0.001, 'DeepSeek reasoningTokens must not be double-billed');

  const cache5m = cost.estimateChatApiCost(
    [{ role: 'assistant', usage: { model: 'claude-sonnet-4-5', promptTokens: 1_000_000, cacheCreationTokens: 1_000_000, completionTokens: 0 } }],
    7.25,
    { promptCacheTtl: '5m' },
  );
  const cache1h = cost.estimateChatApiCost(
    [{ role: 'assistant', usage: { model: 'claude-sonnet-4-5', promptTokens: 1_000_000, cacheCreationTokens: 1_000_000, completionTokens: 0 } }],
    7.25,
    { promptCacheTtl: '1h' },
  );
  assert.ok(Math.abs(cache5m.totalUsd - 3.75) < 0.001);
  assert.ok(Math.abs(cache1h.totalUsd - 6.0) < 0.001);

  // .byaf empty charJson.loreItems: [] fallback to scenarioJson.loreItems + alternate_greetings
  const enc = new TextEncoder();
  const byafBytes = zipUtils.buildZipBytes([
    { path: 'manifest.json', data: enc.encode(JSON.stringify({ author: { name: 'Tester' }, description: 'BYAF Note', characters: ['characters/hero.json'], scenarios: ['scenarios/main.json'] })) },
    { path: 'characters/hero.json', data: enc.encode(JSON.stringify({ displayName: '林月', persona: '剑客', loreItems: [] })) },
    {
      path: 'scenarios/main.json',
      data: enc.encode(JSON.stringify({
        narrative: '竹林小筑',
        firstMessages: [{ text: '首条开场白' }, { text: '第二条备选开场白' }],
        loreItems: [{ key: '古剑', value: '千年寒铁所铸' }],
      })),
    },
  ]);
  const byafCard = await parser.TavernCardParser.parseByafCard(byafBytes.buffer);
  assert.ok(byafCard, 'should parse .byaf archive');
  assert.equal(byafCard.firstMessage, '首条开场白');
  assert.deepEqual(byafCard.alternateGreetings, ['第二条备选开场白']);
  assert.equal(byafCard.worldBookEntries?.length, 1);
  assert.ok(byafCard.worldBookEntries[0].content.includes('千年寒铁'));

  // .zip with embedded .webp character card
  const webpCardJson = JSON.stringify({
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: { name: 'WebP小魅', description: '动图卡测试', first_mes: '你好！' },
  });
  const webpBytes = buildTestWebpWithExifUserComment(webpCardJson);
  const zipWithWebp = zipUtils.buildZipBytes([
    { path: 'cards/sample.webp', data: webpBytes },
  ]);
  const zipResult = await parser.TavernCardParser.parseZipCardBundle(zipWithWebp.buffer);
  assert.equal(zipResult.cards.length, 1, 'parseZipCardBundle must extract embedded .webp cards');
  assert.equal(zipResult.cards[0].name, 'WebP小魅');
});

test('Wave 72 #8, #9, #10: 5-tab chat overrides drawer, worldbook vectorized/tok/cycle UX, edit MD hotkeys, mobile pill & card search', () => {
  const drawerSrc = readRepo('src/components/tavern/TavernComposerDrawerBars.tsx');
  assert.ok(drawerSrc.includes('data-chat-overrides-drawer="true"'));
  assert.ok(drawerSrc.includes("'sysPrompt'") && drawerSrc.includes("'personality'") && drawerSrc.includes("'scenario'") && drawerSrc.includes("'example'") && drawerSrc.includes("'sysName'"));

  const menuSrc = readRepo('src/components/tavern/TavernChatActionMenus.tsx');
  assert.ok(menuSrc.includes('chatOverrideCount') && menuSrc.includes('已覆写 ${chatOverrideCount} 项'));

  const wbSrc = readRepo('src/components/tavern/TavernWorldbookManager.tsx');
  assert.ok(wbSrc.includes("'vectorized'") && wbSrc.includes('🟣 向量'));
  assert.ok(wbSrc.includes('data-wb-activation-cycle="true"'));
  assert.ok(wbSrc.includes('data-wb-entry-tokens="true"') && wbSrc.includes('estimateTavernTokenCount'));

  const modalSrc = readRepo('src/components/tavern/TavernChatInlineModals.tsx');
  assert.ok(modalSrc.includes('toggleMarkdownSelection') && modalSrc.includes("event.code === 'KeyB'") && modalSrc.includes("event.code === 'KeyI'"));

  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes('data-context-budget-pill="true"') && chatSrc.includes('<span className="hidden sm:inline">{fmtK(used)}/{fmtK(cap)}·</span>'));

  const cardsSrc = readRepo('src/components/tavern/TavernCardsTab.tsx');
  assert.ok(cardsSrc.includes("(card.scenario || '').toLowerCase().includes(q)"));
  assert.ok(cardsSrc.includes("(card.personality || '').toLowerCase().includes(q)"));
  assert.ok(cardsSrc.includes("(card.creatorNotes || '').toLowerCase().includes(q)"));
});

test('Wave 72 #11: 3-way zero-circular bundle slimming invariants', () => {
  const apiSrc = readRepo('src/components/tavern/TavernApiTab.tsx');
  assert.ok(apiSrc.includes("import('./TavernApiBackupSection')"), 'TavernApiTab must lazy-load TavernApiBackupSection');
  assert.ok(!apiSrc.includes('tavernImageCaption'), 'TavernApiTab must not statically import tavernImageCaption');
  assert.ok(!apiSrc.includes('TAVERN_LOGIT_BIAS_PRESETS'), 'TavernApiTab must drop unused tavernLogitBias imports');

  const imgSecSrc = readRepo('src/components/tavern/TavernApiImageSection.tsx');
  assert.ok(imgSecSrc.includes('tavernImageCaption') && imgSecSrc.includes('ST Caption'));

  const backupSecSrc = readRepo('src/components/tavern/TavernApiBackupSection.tsx');
  assert.ok(!/from\s+['"][^'"]*TavernApiTab/.test(backupSecSrc), 'TavernApiBackupSection must have zero circular import to TavernApiTab');

  const cardsSrc = readRepo('src/components/tavern/TavernCardsTab.tsx');
  assert.ok(cardsSrc.includes("import('./tavernCardsAiWriterRuntime')"), 'TavernCardsTab must dynamic-import tavernCardsAiWriterRuntime');
  assert.ok(!cardsSrc.includes("from '../../core/ai/llmClient'"), 'TavernCardsTab must not statically import LLMClient');
  assert.ok(!cardsSrc.includes('clearTavernCardTrash'), 'TavernCardsTab must drop unused tavernCardTrash imports');

  const aiRtSrc = readRepo('src/components/tavern/tavernCardsAiWriterRuntime.ts');
  assert.ok(!/from\s+['"][^'"]*TavernCardsTab/.test(aiRtSrc), 'tavernCardsAiWriterRuntime must not import TavernCardsTab');

  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes("import('./tavernChatTransferRuntime')"), 'TavernChatTab must dynamic-import tavernChatTransferRuntime');
  const transferRtSrc = readRepo('src/components/tavern/tavernChatTransferRuntime.ts');
  assert.ok(!/from\s+['"][^'"]*TavernChatTab/.test(transferRtSrc), 'tavernChatTransferRuntime must not import TavernChatTab');
});
