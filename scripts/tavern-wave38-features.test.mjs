import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
            contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const BleClient = {}; export const registerPlugin = () => ({}); export const numbersToDataView = () => new DataView(new ArrayBuffer(0)); export const dataViewToNumbers = () => []; export default {};',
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

const createMemoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; },
  };
};

test('Wave 38-1: Auto-hide summarized floors keeps recent floors & pinned messages and restores cleanly', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernMemory.ts');
  const msgs = Array.from({ length: 10 }, (_, idx) => ({
    id: `m_${idx + 1}`,
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `第 ${idx + 1} 楼剧情内容，这是一段足够长的剧情描写用于估算可节省的 Token 数量。`,
    pinnedToContext: idx === 1 ? true : undefined,
    hiddenFromAi: idx === 0 ? true : undefined,
  }));

  // Summarized through m_7, keep tail 4 (indices 6..9 -> m_7..m_10 protected)
  // Indices 0..5 eligible: m_1 already hidden, m_2 pinned -> m_3, m_4, m_5, m_6 hideable (4 msgs)
  const plan = mod.computeSummarizedHidePlan(msgs, 'm_7', 4);
  assert.deepEqual(plan.eligibleIds, ['m_3', 'm_4', 'm_5', 'm_6']);
  assert.ok(plan.estimatedSavedTokens > 0);

  const applied = mod.applyHideSummarizedMessages(msgs, plan.eligibleIds);
  assert.equal(applied.hiddenCount, 4);
  assert.equal(applied.nextMessages[1].hiddenFromAi, undefined); // pinned stays visible to AI
  assert.equal(applied.nextMessages[2].hiddenFromAi, true);
  assert.equal(applied.nextMessages[6].hiddenFromAi, undefined); // recent tail kept

  const restored = mod.restoreHiddenSummarizedMessages(applied.nextMessages);
  assert.equal(restored.restoredCount, 5); // m_1 + m_3..m_6
  assert.equal(restored.nextMessages.filter((m) => m.hiddenFromAi).length, 0);
});

test('Wave 38-2: Message split by paragraphs and merge with previous same-role message', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernMessageSplitMerge.ts');
  const msgs = [
    { id: 'u1', role: 'user', content: '你好呀' },
    { id: 'a1', role: 'assistant', content: '第一段对话内容。\n\n第二段动作描写。\n\n第三段心理活动。', emotion: 'smile' },
    { id: 'a2', role: 'assistant', content: '补充一句尾声。', emotion: 'blush' },
  ];

  assert.equal(mod.canSplitMessage(msgs[0]), false);
  assert.equal(mod.canSplitMessage(msgs[1]), true);
  assert.equal(mod.canMergeWithPrevious(msgs, 'a1'), false);
  assert.equal(mod.canMergeWithPrevious(msgs, 'a2'), true);

  const splitRes = mod.splitMessageByParagraphs(msgs, 'a1');
  assert.ok(splitRes);
  assert.equal(splitRes.createdCount, 3);
  assert.equal(splitRes.nextMessages.length, 5);
  assert.equal(splitRes.nextMessages[1].content, '第一段对话内容。');
  assert.equal(splitRes.nextMessages[2].content, '第二段动作描写。');
  assert.equal(splitRes.nextMessages[3].content, '第三段心理活动。');
  assert.equal(splitRes.nextMessages[2].role, 'assistant');

  const mergeRes = mod.mergeMessageWithPrevious(splitRes.nextMessages, splitRes.nextMessages[2].id);
  assert.ok(mergeRes);
  assert.equal(mergeRes.mergedIntoId, 'a1');
  assert.equal(mergeRes.nextMessages.length, 4);
  assert.equal(mergeRes.nextMessages[1].content, '第一段对话内容。\n\n第二段动作描写。');
});

test('Wave 38-3: Chapter dividers persistence, TOC builder and /chapter slash command', async () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    const ch = await loadBundledModule('src/core/tavern/tavernChapters.ts');
    ch.setChatChapterMark('card_a', 'main', 'm2', '第一章 · 雨夜重逢');
    ch.setChatChapterMark('card_a', 'main', 'm5', '第二章 · 秘密契约');
    const marks = ch.loadChatChapterMarks('card_a', 'main');
    assert.equal(marks.length, 2);

    const msgs = ['m1', 'm2', 'm3', 'm4', 'm5'].map((id) => ({
      id,
      role: 'assistant',
      content: `内容 ${id}`,
    }));
    const toc = ch.buildChapterToc(msgs, marks);
    assert.equal(toc.length, 2);
    assert.equal(toc[0].floorNumber, 2);
    assert.equal(toc[0].title, '第一章 · 雨夜重逢');
    assert.equal(toc[1].floorNumber, 5);

    ch.removeChatChapterMark('card_a', 'main', 'm2');
    assert.equal(ch.loadChatChapterMarks('card_a', 'main').length, 1);

    const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
    assert.ok(slash.TAVERN_SLASH_COMMAND_CATALOG.some((c) => c.name === 'chapter'));
    let markedTitle = '';
    const host = {
      cardId: 'card_a',
      charName: '测试角色',
      userName: '旅人',
      getVariables: () => ({}),
      setVariables: () => {},
      notice: () => {},
      markChapter: (title) => { markedTitle = title || '(toc)'; return `ok:${markedTitle}`; },
    };
    await slash.executeTavernSlashScript('/chapter 终章 · 黎明', host);
    assert.equal(markedTitle, '终章 · 黎明');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Wave 38-4: AI 8-expression pack missing detector & prompt builder', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernExpressionPackGen.ts');
  assert.equal(mod.TAVERN_EXPRESSION_PACK_SPECS.length, 8);
  const missing = mod.getMissingExpressionEmotions({
    expressions: { neutral: 'data:image/webp;base64,AAA', smile: 'data:image/webp;base64,BBB' },
  });
  assert.equal(missing.length, 6);
  assert.ok(!missing.includes('neutral'));
  assert.ok(!missing.includes('smile'));
  assert.ok(missing.includes('blush'));

  const prompt = mod.buildExpressionSpritePrompt(
    { name: '莉娅', nickname: '莉娅', description: '银发蓝瞳少女', personality: '温柔' },
    'blush',
    'silver hair, blue eyes, gothic dress',
  );
  assert.ok(prompt.includes('silver hair, blue eyes, gothic dress'));
  assert.ok(prompt.includes('blushing'));
});

test('Wave 38-5: ST Master Preset Bundle build, parse & selective merge', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernMasterBundle.ts');
  const bundle = mod.buildTavernMasterBundle({
    generation: { temperature: 0.95, topP: 0.9 },
    jailbreak: { enabled: true, activePresetId: 'p1', presets: [{ id: 'p1', name: 'P1', enabled: true, entries: [] }] },
    reasoning: { presetId: 'deepseek_r1', prefix: '<think>', suffix: '</think>' },
    regex: [{ id: 'rx1', scriptName: '去星号', findRegex: '/\\*/g', replaceString: '' }],
    quickReplies: [{ id: 'qr1', name: '默认组', enabled: true, items: [] }],
  }, '我的调教包');

  const json = mod.serializeTavernMasterBundle(bundle);
  const parsed = mod.parseTavernMasterBundle(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.availableSections.length, 5);
  assert.equal(parsed.summary.regexCount, 1);
  assert.equal(parsed.summary.quickReplySetCount, 1);

  const mergedRx = mod.mergeMasterBundleRegexScripts(
    [{ id: 'rx0', scriptName: '旧脚本', findRegex: '/a/g', replaceString: 'b' }],
    bundle.regex,
  );
  assert.equal(mergedRx.length, 2);
  assert.equal(mergedRx[1].id, 'rx1');

  const invalid = mod.parseTavernMasterBundle('{not json');
  assert.equal(invalid.ok, false);
});

test('Wave 38-6: Source invariants, DataMaid whitelist & UI wiring checks', () => {
  const chatSrc = ((readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8')) + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const cardsSrc = ((readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8')) + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsAuxModals.tsx'), 'utf8'));
  const apiSrc = (((readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8')) + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8')) + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenAdvancedPanels.tsx'), 'utf8'));
  const msgSrc = readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const promptSrc = readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernPromptInspectorModal.tsx'), 'utf8');
  const maidSrc = readFileSync(path.resolve(ROOT, 'src/core/tavern/tavernDataMaid.ts'), 'utf8');

  assert.equal(chatSrc.includes('\u597d\u611f'), false, 'TavernChatTab must not contain forbidden substring');
  assert.ok(chatSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatSrc.includes('data-composer-row="slim"'));
  assert.ok(chatSrc.includes('TavernV3AssetsModal'));
  assert.ok(chatSrc.includes('handleHideSummarizedFloors'));
  assert.ok(chatSrc.includes('showQrBar'));
  assert.ok(chatSrc.includes('showChapterTocBar'));
  assert.ok(cardsSrc.includes('handleBatchGenerateMissingExpressions'));
  assert.ok(cardsSrc.includes('TavernV3AssetsModal'));
  assert.ok(apiSrc.includes('buildTavernMasterBundle'));
  assert.ok(apiSrc.includes('parseTavernMasterBundle'));
  assert.ok(msgSrc.includes('chapterTitle'));
  assert.ok(msgSrc.includes('onSplitMessage'));
  assert.ok(msgSrc.includes('onMergeWithPrevious'));
  assert.ok(promptSrc.includes('wireRoleBreakdown'));
  assert.ok(promptSrc.includes('onHideSummarizedFloors'));
  assert.ok(maidSrc.includes('ycy_tavern_chapters_v1'));
});
