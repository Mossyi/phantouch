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
    plugins: [
      {
        name: 'stub-capacitor',
        setup(build) {
          build.onResolve({ filter: /^@capacitor/ }, (args) => ({ path: args.path, namespace: 'cap-stub' }));
          build.onLoad({ filter: /.*/, namespace: 'cap-stub' }, () => ({
            contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const BleClient = {}; export const registerPlugin = () => ({}); export default {};',
            loader: 'js',
          }));
        },
      },
    ],
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

test('Wave 40-1: Tool-safe prompt post-processing (merge_tools / semi_tools / strict_tools) & ST JSON round-trip', async () => {
  const {
    compileTavernJailbreakPayload,
    DEFAULT_TAVERN_JAILBREAK_CONFIG,
    exportPresetAsSillyTavernJson,
    importTavernJailbreakJson,
    TAVERN_JAILBREAK_POST_PROCESSING_META,
  } = await loadBundledModule('src/core/tavern/tavernJailbreak.ts');

  assert.ok(TAVERN_JAILBREAK_POST_PROCESSING_META.merge_tools);
  assert.ok(TAVERN_JAILBREAK_POST_PROCESSING_META.semi_tools);
  assert.ok(TAVERN_JAILBREAK_POST_PROCESSING_META.strict_tools);

  const importedRes = importTavernJailbreakJson(DEFAULT_TAVERN_JAILBREAK_CONFIG, JSON.stringify({
    name: 'Claude Tools Preset',
    prompt_post_processing: 'semi_tools',
    prompts: [
      { identifier: 'main', name: 'Main', role: 'system', content: 'You are a vivid narrator.' },
    ],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
  }));
  const imported = importedRes.config.presets.find((p) => p.id === importedRes.config.activePresetId);
  assert.ok(imported);
  assert.equal(imported.postProcessing, 'semi_tools');
  const exported = JSON.parse(exportPresetAsSillyTavernJson(imported));
  assert.equal(exported.prompt_post_processing, 'semi_tools');

  const messages = [
    { id: 'u1', role: 'user', content: '第一句', timestamp: 1 },
    { id: 'u2', role: 'user', content: '第二句', timestamp: 2 },
    { id: 'a1', role: 'assistant', content: '调用工具中', toolCalls: [{ id: 'tc1', name: 'roll' }], timestamp: 3 },
    { id: 'a2', role: 'assistant', content: '工具后的回复', timestamp: 4 },
    { id: 's1', role: 'system', content: '中段系统提示', timestamp: 5 },
    { id: 'u3', role: 'user', content: '继续', timestamp: 6 },
  ];
  const cfg = {
    enabled: true,
    autoMatchByModel: false,
    applyToCompanion: false,
    activePresetId: 'p_tools',
    presets: [{
      ...imported,
      id: 'p_tools',
      postProcessing: 'semi_tools',
      entries: [],
    }],
  };
  const compiled = compileTavernJailbreakPayload({
    systemPrompt: 'Base sys',
    messages,
    config: cfg,
  });
  assert.equal(compiled.messages.length, 4);
  assert.equal(compiled.messages[0].role, 'user');
  assert.match(compiled.messages[0].content, /第一句[\s\S]*第二句/);
  assert.equal(compiled.messages[1].id, 'a1');
  assert.equal(compiled.messages[2].id, 'a2');
  assert.equal(compiled.messages[3].role, 'user');
  assert.match(compiled.messages[3].content, /中段系统提示[\s\S]*继续/);

  const strictCompiled = compileTavernJailbreakPayload({
    systemPrompt: 'Base sys',
    messages: [{ id: 'a0', role: 'assistant', content: '欢迎光临', timestamp: 1 }],
    config: { ...cfg, presets: [{ ...imported, id: 'p_tools', postProcessing: 'strict_tools', entries: [] }] },
  });
  assert.equal(strictCompiled.messages[0].role, 'user');
  assert.equal(strictCompiled.messages[1].role, 'assistant');
});

test('Wave 40-2: Translation quick modes, Korean support, and smart same-language skip', async () => {
  const {
    applyTranslationQuickMode,
    DEFAULT_TAVERN_TRANSLATION_CONFIG,
    getTranslationQuickMode,
    normalizeTavernTranslationConfig,
    shouldSkipTranslationForTargetLang,
  } = await loadBundledModule('src/core/tavern/tavernTranslator.ts');

  const cfg = normalizeTavernTranslationConfig({ enabled: true, translateInputTo: 'ko', autoSkipSameLanguage: true, useUtilityModel: true });
  assert.equal(cfg.translateInputTo, 'ko');
  assert.equal(getTranslationQuickMode(cfg), 'both');

  const incomingOnly = applyTranslationQuickMode(DEFAULT_TAVERN_TRANSLATION_CONFIG, 'incoming');
  assert.equal(incomingOnly.enabled, true);
  assert.equal(incomingOnly.translateInputTo, 'off');
  assert.equal(incomingOnly.translateOutputTo, 'zh-CN');
  assert.equal(getTranslationQuickMode(incomingOnly), 'incoming');

  const outgoingOnly = applyTranslationQuickMode(DEFAULT_TAVERN_TRANSLATION_CONFIG, 'outgoing', 'ja');
  assert.equal(outgoingOnly.translateInputTo, 'ja');
  assert.equal(outgoingOnly.translateOutputTo, 'off');
  assert.equal(getTranslationQuickMode(outgoingOnly), 'outgoing');

  assert.equal(shouldSkipTranslationForTargetLang('今天晚上的雨下得真大。', 'zh-CN'), true);
  assert.equal(shouldSkipTranslationForTargetLang('The rain fell heavily tonight.', 'zh-CN'), false);
  assert.equal(shouldSkipTranslationForTargetLang('The rain fell heavily tonight.', 'en'), true);
  assert.equal(shouldSkipTranslationForTargetLang('今天晚上的雨下得真大。', 'en'), false);
  assert.equal(shouldSkipTranslationForTargetLang('今夜の雨はとても激しいですね。', 'ja'), true);
  assert.equal(shouldSkipTranslationForTargetLang('오늘 밤 비가 정말 많이 내리네요.', 'ko'), true);
  assert.equal(shouldSkipTranslationForTargetLang('/roll 1d20', 'en'), true);
  assert.equal(shouldSkipTranslationForTargetLang('```js\nconst x = 1;\n```', 'zh-CN'), true);
});

test('Wave 40-3: TTS dual-voice narration/dialogue segmentation & group speaker voice map', async () => {
  const {
    getTavernTtsVoiceOptions,
    resolveTavernSpeakerVoiceConfig,
    splitTavernSpeechDualVoiceSegments,
  } = await loadBundledModule('src/core/tavern/tavernVoice.ts');
  const { normalizeTavernGenerationConfig } = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  const sfVoices = getTavernTtsVoiceOptions('siliconflow');
  assert.ok(sfVoices.length >= 2, 'Should have built-in SiliconFlow voices');
  const narratorId = sfVoices[0].id;
  const speakerId = sfVoices[1].id;

  const sample = '她推开湿冷的木门，「你终于来了。」说完微微偏过头，“外面的雨还没停吗？”随后坐回炉火旁。';
  const segs = splitTavernSpeechDualVoiceSegments(sample);
  assert.equal(segs.length, 5);
  assert.deepEqual(segs.map((s) => s.kind), ['narration', 'dialogue', 'narration', 'dialogue', 'narration']);
  assert.equal(segs[1].text, '你终于来了。');
  assert.equal(segs[3].text, '外面的雨还没停吗？');

  const gen = normalizeTavernGenerationConfig({
    ttsDualVoiceEnabled: true,
    ttsNarratorVoiceId: narratorId,
    ttsSpeakerVoiceMap: { '莲': speakerId },
  });
  assert.equal(gen.ttsDualVoiceEnabled, true);
  assert.equal(gen.ttsNarratorVoiceId, narratorId);
  assert.equal(gen.ttsSpeakerVoiceMap?.['莲'], speakerId);

  const mapped = resolveTavernSpeakerVoiceConfig({
    speakerName: '莲',
    speakerVoiceMap: gen.ttsSpeakerVoiceMap,
    currentEngine: 'siliconflow',
  });
  assert.equal(mapped?.siliconflowVoice, speakerId);
});

test('Wave 40-4: Swipe Gallery summaries, search/filter, prune unpinned & single-swipe delete', async () => {
  const {
    buildSwipeGalleryItems,
    deleteSingleSwipeAt,
    filterSwipeGalleryItems,
    pruneUnpinnedSwipes,
  } = await loadBundledModule('src/core/tavern/tavernSwipeGallery.ts');

  const msg = {
    id: 'm1',
    role: 'assistant',
    content: '第二条候选中选',
    timestamp: 100,
    candidateReplies: ['第一条初稿', '第二条候选中选', '第三条星标神稿', '第四条废稿'],
    activeCandidateIndex: 1,
    swipeInfo: [
      { emotion: 'neutral' },
      { emotion: 'smile', thinking: '分析氛围中' },
      { pinned: true, emotion: 'blush' },
      undefined,
    ],
  };

  const items = buildSwipeGalleryItems(msg);
  assert.equal(items.length, 4);
  assert.equal(items[1].isActive, true);
  assert.equal(items[1].hasThinking, true);
  assert.equal(items[2].isPinned, true);

  assert.equal(filterSwipeGalleryItems(items, '', true).length, 1);
  assert.equal(filterSwipeGalleryItems(items, '星标', false).length, 1);

  const pruned = pruneUnpinnedSwipes([msg], 'm1');
  assert.equal(pruned.removedCount, 2);
  assert.equal(pruned.keptCount, 2);
  assert.deepEqual(pruned.nextMessages[0].candidateReplies, ['第二条候选中选', '第三条星标神稿']);
  assert.equal(pruned.nextMessages[0].activeCandidateIndex, 0);
  assert.equal(pruned.nextMessages[0].swipeInfo?.[1]?.pinned, true);

  const delOne = deleteSingleSwipeAt(pruned.nextMessages, 'm1', 0);
  assert.equal(delOne.deleted, true);
  assert.equal(delOne.nextMessages[0].candidateReplies?.length, 1);
  assert.equal(delOne.nextMessages[0].content, '第三条星标神稿');

  const delLast = deleteSingleSwipeAt(delOne.nextMessages, 'm1', 0);
  assert.equal(delLast.deleted, false);
});

test('Wave 40-5: Batch floor range selection, hide/unhide, guarded delete & MD/TXT export', async () => {
  const {
    applyBatchDeleteFloors,
    applyBatchHideFloors,
    expandFloorSelectionRange,
    exportSelectedFloorsText,
  } = await loadBundledModule('src/core/tavern/tavernBatchFloors.ts');

  const msgs = [
    { id: 'm1', role: 'assistant', content: '开场白', timestamp: 1 },
    { id: 'm2', role: 'user', content: '你好', timestamp: 2 },
    { id: 'm3', role: 'assistant', content: '欢迎来到酒馆', timestamp: 3 },
    { id: 'm4', role: 'user', content: '继续剧情', timestamp: 4 },
  ];
  const expanded = expandFloorSelectionRange(msgs, ['m2', 'm4']);
  assert.deepEqual(expanded, ['m2', 'm3', 'm4']);

  const hidden = applyBatchHideFloors(msgs, ['m2', 'm3'], true);
  assert.equal(hidden.changedCount, 2);
  assert.equal(hidden.nextMessages[1].hiddenFromAi, true);
  assert.equal(hidden.nextMessages[2].hiddenFromAi, true);

  const unhidden = applyBatchHideFloors(hidden.nextMessages, ['m2'], false);
  assert.equal(unhidden.changedCount, 1);
  assert.equal(unhidden.nextMessages[1].hiddenFromAi, undefined);

  const blockedAll = applyBatchDeleteFloors(msgs, ['m1', 'm2', 'm3', 'm4'], true);
  assert.equal(blockedAll.blockedAll, true);
  assert.equal(blockedAll.nextMessages.length, 4);

  const delSubset = applyBatchDeleteFloors(msgs, ['m2', 'm3'], true);
  assert.equal(delSubset.deletedCount, 2);
  assert.deepEqual(delSubset.nextMessages.map((m) => m.id), ['m1', 'm4']);

  const md = exportSelectedFloorsText(msgs, ['m2', 'm3'], { charName: '莲', userName: '旅人', format: 'md' });
  assert.match(md, /# 莲 · 精选剧情摘录/);
  assert.match(md, /### #2 旅人/);
  assert.match(md, /欢迎来到酒馆/);
});

test('Wave 40-6: Cross-book Worldbook bulk find/replace with regex $1, ReDoS guard & undo snapshot', async () => {
  const {
    applyWorldbookBulkReplace,
    previewWorldbookBulkReplace,
  } = await loadBundledModule('src/core/tavern/tavernWorldbookBulkReplace.ts');

  const books = [
    {
      id: 'b1',
      name: '主世界',
      enabled: true,
      updatedAt: 1,
      entries: [
        { id: 'e1', name: '王城设定', keywords: ['旧主角', '王城'], content: '旧主角曾在王城停留。', enabled: true },
      ],
    },
    {
      id: 'b2',
      name: '外传',
      enabled: false,
      updatedAt: 1,
      entries: [
        { id: 'e2', name: '外传记事', keywords: ['旧主角'], content: '旧主角的传说。', enabled: true },
      ],
    },
  ];

  const badRegex = previewWorldbookBulkReplace(books, { find: '(a+)+', replace: 'x', useRegex: true });
  assert.equal(badRegex.ok, false);

  const prevEnabled = previewWorldbookBulkReplace(books, {
    find: '旧主角',
    replace: '新主角',
    enabledBooksOnly: true,
  });
  assert.equal(prevEnabled.ok, true);
  assert.equal(prevEnabled.matchedEntries, 1);
  assert.equal(prevEnabled.totalHits, 2);

  const applied = applyWorldbookBulkReplace(books, {
    find: '(旧)(主角)',
    replace: '新$2',
    useRegex: true,
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.changedEntries, 2);
  assert.equal(applied.nextBooks[0].entries[0].content, '新主角曾在王城停留。');
  assert.equal(applied.nextBooks[0].entries[0].keywords[0], '新主角');
  assert.equal(applied.nextBooks[1].entries[0].content, '新主角的传说。');
  assert.equal(applied.undoSnapshot[0].entries[0].content, '旧主角曾在王城停留。');
  assert.equal(applied.undoSnapshot[0].entries[0].keywords[0], '旧主角');
});

test('Wave 40-7: Single-bubble bounded edit history stack & undo restoration', async () => {
  const {
    MAX_MESSAGE_EDIT_HISTORY,
    recordMessageEditSnapshot,
    undoMessageEditSnapshot,
  } = await loadBundledModule('src/core/tavern/tavernMessageEditHistory.ts');

  let msg = {
    id: 'm1',
    role: 'assistant',
    content: 'v0',
    timestamp: 1,
    candidateReplies: ['v0', 'alt'],
    activeCandidateIndex: 0,
  };
  for (let i = 1; i <= MAX_MESSAGE_EDIT_HISTORY + 2; i += 1) {
    const nextContent = `v${i}`;
    const hist = recordMessageEditSnapshot(msg, nextContent, 100 + i);
    msg = { ...msg, content: nextContent, candidateReplies: [nextContent, 'alt'], editHistory: hist };
  }
  assert.equal(msg.editHistory?.length, MAX_MESSAGE_EDIT_HISTORY);
  assert.equal(msg.content, 'v7');

  const undone = undoMessageEditSnapshot(msg);
  assert.equal(undone.restored, true);
  assert.equal(undone.nextMsg.content, 'v6');
  assert.equal(undone.nextMsg.candidateReplies?.[0], 'v6');
  assert.equal(undone.remainingCount, MAX_MESSAGE_EDIT_HISTORY - 1);
});

test('Wave 40-8: Source invariants, lazy chunk boundaries & UI wiring checks', () => {
  const chatTab = (fs.readFileSync(path.resolve('src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  const composerBars = fs.readFileSync(path.resolve('src/components/tavern/TavernComposerDrawerBars.tsx'), 'utf8');
  const wbMgr = (fs.readFileSync(path.resolve('src/components/tavern/TavernWorldbookManager.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernWorldbookEntryEditor.tsx'), 'utf8'))
    + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernWorldbookToolsPanels.tsx'), 'utf8');

  assert.equal(chatTab.includes('\u597d\u611f'), false, 'TavernChatTab must never contain forbidden 2-char substring');
  assert.ok(chatTab.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatTab.includes('data-composer-row="slim"'));
  assert.match(chatTab, /isLoading\s*\?\s*\(\s*<TavernStreamingBubble/);

  assert.ok(chatTab.includes("const TavernSwipeGalleryModal = lazy(() => import('./TavernSwipeGalleryModal'))"));
  assert.ok(chatTab.includes("const TavernBatchFloorBar = lazy(() => import('./TavernBatchFloorBar'))"));
  assert.ok(chatTab.includes("runAutoQuickReplies('group_member_draft')"));
  assert.ok(chatTab.includes('autoQrRunningRef'));
  assert.ok(chatTab.includes('shouldSkipTranslationForTargetLang'));
  assert.ok(chatTab.includes('handleUndoMessageEdit'));
  assert.ok(composerBars.includes('openQrSubItems'), 'Composer QR bar should render contextList child sub-menus');
  assert.ok(wbMgr.includes('applyWorldbookBulkReplace'), 'Worldbook manager should wire cross-book bulk replace & undo');
});
