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

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMemoryStorage();
}

test('Wave 36 #1: Guided Generations one-shot queue, macro expansion & depth injection', async () => {
  const {
    TAVERN_GUIDED_PRESETS,
    buildGuidedGenPromptBlock,
    clearOneShotGuidedPrompt,
    consumeOneShotGuidedPrompt,
    injectGuidedPromptIntoMessages,
    peekOneShotGuidedPrompt,
    setOneShotGuidedPrompt,
  } = await loadBundledModule('src/core/tavern/tavernGuidedGen.ts');

  assert.ok(TAVERN_GUIDED_PRESETS.length >= 6);
  const key = 'card_wave36::main';
  clearOneShotGuidedPrompt(key);
  const saved = setOneShotGuidedPrompt(key, {
    text: '让 {{char}} 对 {{user}} 露出害羞表情',
    mode: 'swipe',
    depth: 1,
  });
  assert.equal(saved?.mode, 'swipe');
  assert.equal(peekOneShotGuidedPrompt(key)?.text, '让 {{char}} 对 {{user}} 露出害羞表情');

  // Mode mismatch should not consume
  assert.equal(consumeOneShotGuidedPrompt(key, 'continue'), null);
  assert.ok(peekOneShotGuidedPrompt(key));

  // Matching mode consumes and auto-clears
  const consumed = consumeOneShotGuidedPrompt(key, 'swipe');
  assert.ok(consumed);
  assert.equal(peekOneShotGuidedPrompt(key), null);

  const block = buildGuidedGenPromptBlock(consumed, { charName: '小莲', userName: '林风' });
  assert.ok(block.includes('小莲'));
  assert.ok(block.includes('林风'));

  const original = [
    { role: 'user', content: '你好' },
    { role: 'assistant', content: '嗨' },
  ];
  const injected = injectGuidedPromptIntoMessages(original, consumed, { charName: '小莲', userName: '林风' });
  assert.equal(original.length, 2);
  assert.equal(injected.length, 3);
  assert.equal(injected[1].role, 'system');
  assert.ok(String(injected[1].content).includes('小莲'));
});

test('Wave 36 #2: Input History persistence, deduplication, filtering & Alt+Up/Down cursor', async () => {
  const {
    clearTavernInputHistory,
    deleteTavernInputHistoryItem,
    loadTavernInputHistory,
    recordTavernInputHistory,
    stepInputHistoryCursor,
  } = await loadBundledModule('src/core/tavern/tavernInputDrafts.ts');

  globalThis.localStorage.clear();
  recordTavernInputHistory('第一句剧情', 'card_a');
  recordTavernInputHistory('/delay 200 | /beep', 'card_a');
  recordTavernInputHistory('另一张卡的台词', 'card_b');
  recordTavernInputHistory('第一句剧情', 'card_a');

  const allA = loadTavernInputHistory({ cardId: 'card_a', filter: 'all', limit: 10 });
  assert.equal(allA[0].text, '第一句剧情');
  const cmds = loadTavernInputHistory({ cardId: 'card_a', filter: 'commands', limit: 10 });
  assert.equal(cmds.length, 1);
  assert.equal(cmds[0].text, '/delay 200 | /beep');

  const s1 = stepInputHistoryCursor(allA, -1, 'prev', '', '正在写一半的草稿');
  assert.equal(s1.nextIndex, 0);
  assert.equal(s1.nextText, '第一句剧情');
  assert.equal(s1.nextSavedDraft, '正在写一半的草稿');

  const s2 = stepInputHistoryCursor(allA, s1.nextIndex, 'prev', s1.nextSavedDraft, s1.nextText);
  assert.equal(s2.nextIndex, 1);

  const back1 = stepInputHistoryCursor(allA, s2.nextIndex, 'next', s2.nextSavedDraft, s2.nextText);
  assert.equal(back1.nextIndex, 0);
  const back0 = stepInputHistoryCursor(allA, back1.nextIndex, 'next', back1.nextSavedDraft, back1.nextText);
  assert.equal(back0.nextIndex, -1);
  assert.equal(back0.nextText, '正在写一半的草稿');

  deleteTavernInputHistoryItem('/delay 200 | /beep');
  assert.equal(loadTavernInputHistory({ filter: 'commands' }).length, 0);
  clearTavernInputHistory('card_a');
  assert.ok(loadTavernInputHistory().every((e) => e.cardId !== 'card_a'));
});

test('Wave 36 #3: DRY/XTC/Adaptive-P samplers, OpenRouter provider ignore & tool recursion cap', async () => {
  const {
    normalizeTavernGenerationConfig,
    resolveEffectiveAdvancedSamplers,
  } = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const {
    buildAdvancedOpenAiSamplerBody,
    normalizeLlmGenerationOptions,
  } = await loadBundledModule('src/core/ai/llmClient.ts');

  const gen = normalizeTavernGenerationConfig({
    topK: 64,
    minP: 0.05,
    repetitionPenalty: 1.08,
    dryMultiplier: 0.8,
    dryBase: 1.75,
    dryAllowedLength: 2,
    dryPenaltyLastN: 1024,
    xtcProbability: 0.5,
    xtcThreshold: 0.12,
    adaptiveTarget: 0.65,
    adaptiveDecay: 0.9,
    openRouterProviders: ['Anthropic', 'DeepInfra'],
    openRouterIgnoreProviders: ['Azure', 'Novita'],
    openRouterAllowFallbacks: false,
    toolCallingMaxRounds: 99,
    impersonateLastUserPrefix: true,
  });

  assert.equal(gen.toolCallingMaxRounds, 10);
  assert.equal(gen.impersonateLastUserPrefix, true);
  assert.equal(gen.dryPenaltyLastN, 1024);
  assert.equal(gen.adaptiveTarget, 0.65);

  const merged = resolveEffectiveAdvancedSamplers(gen, { topK: 40 });
  assert.equal(merged.topK, 40);
  assert.equal(merged.dryMultiplier, 0.8);
  assert.deepEqual(merged.openRouterIgnoreProviders, ['Azure', 'Novita']);

  const normalizedLlm = normalizeLlmGenerationOptions(merged);
  const orBody = buildAdvancedOpenAiSamplerBody(normalizedLlm, 'https://openrouter.ai/api/v1');
  assert.equal(orBody.dry_multiplier, 0.8);
  assert.equal(orBody.dry_penalty_last_n, 1024);
  assert.equal(orBody.xtc_probability, 0.5);
  assert.equal(orBody.adaptive_target, 0.65);
  assert.equal(orBody.adaptive_decay, 0.9);
  assert.deepEqual(orBody.provider, {
    order: ['Anthropic', 'DeepInfra'],
    ignore: ['Azure', 'Novita'],
    allow_fallbacks: false,
  });

  const nonOrBody = buildAdvancedOpenAiSamplerBody(normalizedLlm, 'https://api.openai.com/v1');
  assert.equal(nonOrBody.provider, undefined);
});

test('Wave 36 #4 & #5: Per-chat system prompt override isolation & mode application', async () => {
  const {
    applyChatSystemPromptOverride,
    clearCardChatSystemPromptOverrides,
    loadChatSystemPromptOverride,
    saveChatSystemPromptOverride,
  } = await loadBundledModule('src/core/tavern/tavernCardOverrides.ts');

  globalThis.localStorage.clear();
  saveChatSystemPromptOverride('card_1', 'ses_main', { text: '保持冷淡语气对待 {{user}}', mode: 'append' });
  saveChatSystemPromptOverride('card_1', 'ses_branch2', { text: '完全改写为 {{char}} 温柔校园线', mode: 'replace' });

  const mainOv = loadChatSystemPromptOverride('card_1', 'ses_main');
  const br2Ov = loadChatSystemPromptOverride('card_1', 'ses_branch2');
  assert.equal(mainOv?.mode, 'append');
  assert.equal(br2Ov?.mode, 'replace');

  const appended = applyChatSystemPromptOverride('基础系统提示', mainOv, { charName: '莲', userName: '小羽' });
  assert.ok(appended.includes('基础系统提示'));
  assert.ok(appended.includes('保持冷淡语气对待 小羽'));

  const replaced = applyChatSystemPromptOverride('基础系统提示', br2Ov, { charName: '莲', userName: '小羽' });
  assert.equal(replaced, '完全改写为 莲 温柔校园线');

  clearCardChatSystemPromptOverrides('card_1');
  assert.equal(loadChatSystemPromptOverride('card_1', 'ses_main'), null);
});

test('Wave 36 #6: Wallpaper virtual folders listing, rename & random folder rotation', async () => {
  const {
    listWallpaperFolders,
    pickRandomBackgroundInFolder,
    renameWallpaperFolder,
    setSceneBackgroundFolder,
  } = await loadBundledModule('src/core/tavern/tavernWallpaperFilters.ts');

  globalThis.localStorage.clear();
  const bgs = [
    { id: 'bg1', name: '夜雨窗台', imageUrl: 'https://img/1.jpg', category: '室内' },
    { id: 'bg2', name: '暖灯卧室', imageUrl: 'https://img/2.jpg', category: '室内' },
    { id: 'bg3', name: '天台星空', imageUrl: 'https://img/3.jpg', category: '户外' },
  ];
  setSceneBackgroundFolder('bg1', '卧室');
  const cfg = setSceneBackgroundFolder('bg2', '卧室');
  const folders = listWallpaperFolders(cfg.bgFolders, bgs);
  assert.equal(folders.length, 1);
  assert.equal(folders[0].name, '卧室');
  assert.equal(folders[0].count, 2);

  const picked = pickRandomBackgroundInFolder('卧室', bgs, cfg.bgFolders, 'https://img/1.jpg', () => 0.1);
  assert.equal(picked?.id, 'bg2');

  const renamed = renameWallpaperFolder('卧室', '深夜卧室');
  assert.equal(renamed.bgFolders.bg1, '深夜卧室');
  assert.equal(renamed.bgFolders.bg2, '深夜卧室');
});

test('Wave 36 #7: ST 1.17-1.19 slash commands (/guided, /swipe-go, /swipe-del, /reasoning-*, /char-set, /checkpoint-*, /bg-folder, /sysprompt-override)', async () => {
  const {
    TAVERN_SLASH_COMMAND_CATALOG,
    executeTavernSlashScript,
  } = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const names = new Set(TAVERN_SLASH_COMMAND_CATALOG.map((c) => c.name));
  for (const cmd of [
    'guided', 'swipe-go', 'swipe-del', 'reasoning-get', 'reasoning-set',
    'char-set', 'checkpoint-create', 'checkpoint-go', 'bg-folder', 'sysprompt-override',
  ]) {
    assert.ok(names.has(cmd), `slash catalog should include /${cmd}`);
  }

  let guidedCaptured = '';
  let reasoningStore = '初始推理过程';
  const charFields = { notes: '' };
  let lastSwipeTarget = null;
  let swipeDeleted = false;
  let createdCp = '';
  let jumpedCp = '';
  let switchedFolder = '';
  let sysPromptText = null;
  const notices = [];

  const host = {
    notice: (m) => notices.push(m),
    getVariables: () => ({}),
    updateVariables: () => {},
    sendMessage: async () => {},
    setInput: () => {},
    swipeLastMessage: (t) => { lastSwipeTarget = t; return `已切至第 ${t} 条`; },
    deleteCurrentSwipe: () => { swipeDeleted = true; return '已删除候选'; },
    getLastReasoning: () => reasoningStore,
    setLastReasoning: (txt) => { reasoningStore = txt; return true; },
    setCharacterField: (f, v) => { charFields[f] = v; return true; },
    createCheckpoint: (title) => { createdCp = title || 'auto'; return createdCp; },
    jumpCheckpoint: (q) => { jumpedCp = q; return `检查点:${q}`; },
    setGuidedPrompt: (txt, mode) => { guidedCaptured = `${mode}:${txt}`; },
    switchBackgroundFolder: (folder) => { switchedFolder = folder; return '夜雨窗台'; },
    setChatSystemPromptOverride: (txt, mode) => { sysPromptText = txt ? `${mode}:${txt}` : null; return 'ok'; },
  };

  await executeTavernSlashScript('/guided mode=swipe 让她更傲娇一点', host);
  assert.equal(guidedCaptured, 'swipe:让她更傲娇一点');

  await executeTavernSlashScript('/swipe-go 3', host);
  assert.equal(lastSwipeTarget, 3);

  await executeTavernSlashScript('/swipe-del', host);
  assert.equal(swipeDeleted, true);

  const r1 = await executeTavernSlashScript('/reasoning-get | /reasoning-set 改写后的思维链', host);
  assert.equal(r1.pipe, '改写后的思维链');
  assert.equal(reasoningStore, '改写后的思维链');

  await executeTavernSlashScript('/char-set notes 角色成长日志', host);
  assert.equal(charFields.notes, '角色成长日志');

  await executeTavernSlashScript('/checkpoint-create 第一章决战前', host);
  assert.equal(createdCp, '第一章决战前');

  const r2 = await executeTavernSlashScript('/checkpoint-go 第一章', host);
  assert.equal(jumpedCp, '第一章');
  assert.equal(r2.pipe, '检查点:第一章');

  const r3 = await executeTavernSlashScript('/bg-folder 深夜卧室', host);
  assert.equal(switchedFolder, '深夜卧室');
  assert.equal(r3.pipe, '夜雨窗台');

  await executeTavernSlashScript('/sysprompt-override mode=replace 纯文艺散文风格', host);
  assert.equal(sysPromptText, 'replace:纯文艺散文风格');
});

test('Wave 36 #8: Source invariants, DataMaid whitelist & vite zero-cycle chunk rules', () => {
  const chatSrc = (readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  assert.ok(chatSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatSrc.includes('data-composer-row="slim"'));
  assert.ok(!chatSrc.includes('\u597d\u611f'), 'TavernChatTab must never contain forbidden status text');

  const maidSrc = readFileSync(path.resolve(ROOT, 'src/core/tavern/tavernDataMaid.ts'), 'utf8');
  assert.ok(maidSrc.includes('ycy_tavern_input_history_v1'));
  assert.ok(maidSrc.includes('ycy_tavern_chat_sysprompt_v1'));

  const viteSrc = readFileSync(path.resolve(ROOT, 'vite.config.ts'), 'utf8');
  assert.ok(viteSrc.includes("return 'tavern-worldbooks'"));
  assert.ok(viteSrc.includes("return 'tavern-jailbreak'"));
  assert.ok(viteSrc.includes("return 'tavern-script-engine'"));
  assert.ok(viteSrc.includes("return 'tavern-foundation'"));

  const cardsSrc = (readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8'));
  assert.ok(cardsSrc.includes('设为主开场'));

  const branchTreeSrc = readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernBranchTreeModal.tsx'), 'utf8');
  assert.ok(branchTreeSrc.includes('存档点'));

  const msgItemSrc = readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  assert.ok(msgItemSrc.includes('checkpointLabel'));
});
