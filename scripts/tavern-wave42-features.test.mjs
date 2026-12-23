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

test('Wave 42-1: Response Quality Guard detects empty, too-short, CN/EN refusals and custom block phrases', async () => {
  const {
    evaluateTavernReplyQuality,
    normalizeTavernQualityGuard,
  } = await loadBundledModule('src/core/tavern/tavernQualityGuard.ts');

  const disabledCfg = normalizeTavernQualityGuard({ enabled: false, minReplyChars: 50 });
  assert.equal(evaluateTavernReplyQuality('hi', disabledCfg).passed, true);

  const cfg = normalizeTavernQualityGuard({
    enabled: true,
    minReplyChars: 20,
    detectRefusals: true,
    maxAutoRerolls: 2,
    customBlockPhrases: ['系统维护中'],
  });

  const empty = evaluateTavernReplyQuality('   ', cfg);
  assert.equal(empty.passed, false);
  assert.equal(empty.reason, 'empty');

  const short = evaluateTavernReplyQuality('嗯，好的。', cfg);
  assert.equal(short.passed, false);
  assert.equal(short.reason, 'too_short');

  const cnRefusal = evaluateTavernReplyQuality('很抱歉，作为一个人工智能语言模型，我无法满足这个请求。', cfg);
  assert.equal(cnRefusal.passed, false);
  assert.equal(cnRefusal.reason, 'refusal');

  const enRefusal = evaluateTavernReplyQuality("I'm sorry, but as an AI language model I cannot fulfill that request.", cfg);
  assert.equal(enRefusal.passed, false);
  assert.equal(enRefusal.reason, 'refusal');

  const customHit = evaluateTavernReplyQuality('很长的一段正常故事内容，但突然出现系统维护中四个字导致不合时宜。', cfg);
  assert.equal(customHit.passed, false);
  assert.equal(customHit.reason, 'custom_phrase');
  assert.equal(customHit.matchedToken, '系统维护中');

  const ok = evaluateTavernReplyQuality('她轻轻推开酒馆的木门，雨滴顺着银白色的发梢滴落在橡木吧台上，目光柔和地望向你。', cfg);
  assert.equal(ok.passed, true);
});

test('Wave 42-2: Workspace Snapshots upsert, switch, delete and export/import JSON cleanly', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}});
  t.after(() => original ? Object.defineProperty(globalThis, 'localStorage', original) : delete globalThis.localStorage);
  const {
    upsertTavernWorkspaceSnapshot,
    deleteTavernWorkspaceSnapshot,
    exportWorkspaceSnapshotsJson,
    importWorkspaceSnapshotsJson,
  } = await loadBundledModule('src/core/tavern/tavernWorkspaceSnapshots.ts');

  const baseTr = {
    enabled: false,
    translateInputTo: 'off',
    translateOutputTo: 'zh-CN',
    translateReasoning: false,
    displayMode: 'bilingual',
    autoSkipSameLanguage: true,
    useUtilityModel: true,
  };

  let list = [];
  list = upsertTavernWorkspaceSnapshot(list, {
    name: '日系Gal',
    note: '轻松轻小说',
    jailbreakEnabled: true,
    jailbreakActivePresetId: 'preset_gal',
    generationConfig: { temperature: 0.9, replyLengthTarget: 'medium' },
    translationConfig: baseTr,
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '日系Gal');

  // Same name updates in place
  list = upsertTavernWorkspaceSnapshot(list, {
    name: '日系Gal',
    note: '已更新',
    jailbreakEnabled: false,
    generationConfig: { temperature: 0.75 },
    translationConfig: { ...baseTr, enabled: true },
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].note, '已更新');
  assert.equal(list[0].translationConfig.enabled, true);

  const json = exportWorkspaceSnapshotsJson(list);
  const imported = importWorkspaceSnapshotsJson([], json);
  assert.equal(imported.ok, true);
  assert.equal(imported.importedCount, 1);
  assert.equal(imported.snapshots[0].name, '日系Gal');

  const afterDel = deleteTavernWorkspaceSnapshot(list, list[0].id);
  assert.equal(afterDel.length, 0);
});

test('Wave 42-3 & 42-7: ST 1.15+ /persona-create|update|delete|lock & /length commands execute through host & buildReplyLengthNudge works', async () => {
  const { executeTavernSlashScript } = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  const {
    buildReplyLengthNudge,
    normalizeReplyLengthTarget,
  } = await loadBundledModule('src/core/tavern/tavernReplyLength.ts');

  assert.equal(normalizeReplyLengthTarget('SHORT'), 'short');
  assert.equal(normalizeReplyLengthTarget('unknown'), 'off');
  assert.equal(buildReplyLengthNudge('off'), '');
  assert.match(buildReplyLengthNudge('short'), /80～160/);
  assert.match(buildReplyLengthNudge('long'), /600～1000/);

  const calls = [];
  const host = {
    charName: '莲',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    flushVariables: () => {},
    notice: () => {},
    sendMessage: async () => {},
    insertSystemNote: () => {},
    impersonate: async () => {},
    continueLast: async () => {},
    setHideRecent: () => {},
    managePersonaOp: (op) => {
      calls.push({ type: 'persona', op });
      return `ok:${op.action}:${op.name || op.lockMode || ''}`;
    },
    setReplyLengthTarget: (target) => {
      calls.push({ type: 'length', target });
      return `len:${target || 'query'}`;
    },
  };

  await executeTavernSlashScript('/persona-create name=侦探 冷峻敏锐的私家侦探', host);
  await executeTavernSlashScript('/persona-update name=侦探 新增旧伤设定', host);
  await executeTavernSlashScript('/persona-lock on', host);
  await executeTavernSlashScript('/persona-delete 侦探', host);
  await executeTavernSlashScript('/length long', host);

  assert.equal(calls.length, 5);
  assert.deepEqual(calls[0], { type: 'persona', op: { action: 'create', name: '侦探', description: '冷峻敏锐的私家侦探' } });
  assert.deepEqual(calls[1], { type: 'persona', op: { action: 'update', name: '侦探', description: '新增旧伤设定' } });
  assert.deepEqual(calls[2], { type: 'persona', op: { action: 'lock', lockMode: 'on' } });
  assert.deepEqual(calls[3], { type: 'persona', op: { action: 'delete', name: '侦探' } });
  assert.deepEqual(calls[4], { type: 'length', target: 'long' });
});

test('Wave 42-5: Worldbook Duplicate/Similar Entry Auto-Merger detects duplicates, merges without losing data & returns undoBook', async () => {
  const {
    findWorldbookDuplicatePairs,
    mergeWorldbookDuplicatePairs,
  } = await loadBundledModule('src/core/tavern/tavernWorldbookDedupe.ts');

  const book = {
    id: 'wb_1',
    name: '测试世界书',
    description: '',
    enabled: true,
    scanDepth: 4,
    tokenBudget: 1024,
    createdAt: 1,
    updatedAt: 1,
    entries: [
      { id: 'e1', name: '王都北门', keywords: ['王都', '北门'], content: '北门常年有守卫巡逻。', enabled: true, constant: false, priority: 10, order: 100 },
      { id: 'e2', name: '王都北门', keywords: ['北门', '城门'], content: '入夜后需要通行证。', enabled: true, constant: true, priority: 10, order: 110 },
      { id: 'e3', name: '黑森林A', keywords: ['黑森林', '迷雾', '古树'], content: '黑森林深处弥漫着不散的迷雾与古老传说。', enabled: true, constant: false, priority: 10, order: 120 },
      { id: 'e4', name: '黑森林B', keywords: ['黑森林', '迷雾', '古树'], content: '黑森林深处弥漫着不散的迷雾与古老传说。', enabled: true, constant: false, priority: 10, order: 130 },
    ],
  };

  const pairs = findWorldbookDuplicatePairs(book);
  assert.equal(pairs.length, 2);
  assert.equal(pairs[0].reason, 'same_name');
  assert.equal(pairs[1].reason, 'same_content');

  const { nextBook, mergedCount, undoBook } = mergeWorldbookDuplicatePairs(book, pairs);
  assert.equal(mergedCount, 2);
  assert.equal(nextBook.entries.length, 2);
  assert.equal(undoBook.entries.length, 4);
  // e1 got union keywords, appended distinct content, and inherited constant=true
  const mergedNorthGate = nextBook.entries.find((e) => e.id === 'e1');
  assert.ok(mergedNorthGate);
  assert.deepEqual(mergedNorthGate.keywords, ['王都', '北门', '城门']);
  assert.match(mergedNorthGate.content, /北门常年有守卫巡逻/);
  assert.match(mergedNorthGate.content, /入夜后需要通行证/);
  assert.equal(mergedNorthGate.constant, true);
  // e3 did NOT duplicate identical content from e4
  const mergedForest = nextBook.entries.find((e) => e.id === 'e3');
  assert.equal(mergedForest.content, '黑森林深处弥漫着不散的迷雾与古老传说。');
});

test('Wave 42-6: Group Chat hideMutedSprites normalizes & persists cleanly', async () => {
  const { normalizeTavernGroupChatSettings } = await loadBundledModule('src/core/tavern/tavernGroupChat.ts');
  const off = normalizeTavernGroupChatSettings({});
  assert.equal(Boolean(off.hideMutedSprites), false);
  const on = normalizeTavernGroupChatSettings({ hideMutedSprites: true });
  assert.equal(on.hideMutedSprites, true);
});

test('Wave 42-4 & 42-8: TTS progress pill, lazy TavernChatInlineModals slimming, upload-release 401 retry & strict invariants', () => {
  const chatTabSrc = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  const ttsHookSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/hooks/useTavernTts.ts'), 'utf8');
  const inlineModalsSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatInlineModals.tsx'), 'utf8');
  const uploadSrc = fs.readFileSync(path.resolve(ROOT, 'scripts/upload-release.mjs'), 'utf8');

  // Strict invariants
  assert.equal(chatTabSrc.includes('\u597d\u611f'), false, 'Forbidden substring must never appear in TavernChatTab.tsx');
  assert.ok(chatTabSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatTabSrc.includes('data-composer-row="slim"'));
  assert.match(chatTabSrc, /isLoading\s*\?\s*\(\s*<TavernStreamingBubble/);

  // Lazy modals extracted
  assert.ok(chatTabSrc.includes("import('./TavernChatInlineModals')"));
  assert.ok(inlineModalsSrc.includes('export const TavernEditMessageModal'));
  assert.ok(inlineModalsSrc.includes('export const TavernAssemblyDebugModal'));
  assert.ok(inlineModalsSrc.includes('export const TavernHotkeyHelpModal'));

  // TTS progress pill + skip
  assert.ok(ttsHookSrc.includes('skipCurrentTtsSegment'));
  assert.ok(ttsHookSrc.includes('setTtsProgress'));
  assert.ok(chatTabSrc.includes('skipCurrentTtsSegment'));
  assert.ok(chatTabSrc.includes('⏭️ 下段'));

  // upload-release.mjs preflight + 401 retry
  assert.ok(uploadSrc.includes('preflightWranglerAuth'));
  assert.match(uploadSrc, /401\|Unauthorized\|Authentication error/);
});
