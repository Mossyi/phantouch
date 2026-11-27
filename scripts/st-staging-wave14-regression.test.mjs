import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const createMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (index) => ([...map.keys()][index] ?? null),
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMemoryStorage();
}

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
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};

test('Wave 14 #1: ST WorldInfo Recommender prompt, JSON extraction & commit deduplication', async () => {
  const {
    buildWorldbookRecommendPrompt,
    parseWorldbookRecommendedEntries,
    commitRecommendedWorldbookEntries,
    createTavernWorldbook,
  } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');

  const prompt = buildWorldbookRecommendPrompt(
    [
      { role: 'user', content: '我们约好在星穹钟楼地下密室交换红宝石钥匙。' },
      { role: 'assistant', content: '莲压低声音：记住，守钟人林克每晚十点巡逻。' },
    ],
    '莲',
    '旅人',
    ['旧世界规则'],
  );
  assert.ok(prompt.userPrompt.includes('星穹钟楼'));
  assert.ok(prompt.userPrompt.includes('旧世界规则'));

  const aiReply = '```json\n[{"name":"守钟人林克","keywords":["林克","守钟人"],"content":"每晚十点巡逻星穹钟楼地下密室的神秘老人。"},{"name":"红宝石钥匙","keywords":["红宝石","钥匙"],"content":"开启密室暗门的关键信物。"}]\n```';
  const parsed = parseWorldbookRecommendedEntries(aiReply);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, '守钟人林克');

  const baseBook = createTavernWorldbook('主设定集');
  const first = commitRecommendedWorldbookEntries([baseBook], baseBook.id, parsed, '新建书', 'card_1');
  assert.equal(first.addedCount, 2);
  assert.equal(first.books[0].entries.length, 2);

  // 同名词条不重复写入
  const second = commitRecommendedWorldbookEntries(first.books, baseBook.id, parsed, '新建书', 'card_1');
  assert.equal(second.addedCount, 0);
});

test('Wave 14 #2: ST Persona Management Extended temporary overlay persistence & prompt build', async () => {
  const {
    saveTavernPersonaOverlay,
    loadTavernPersonaOverlay,
    buildPersonaOverlayPromptSection,
    BUILT_IN_PERSONA_OVERLAY_CHIPS,
  } = await loadBundledModule('../src/core/tavern/tavernPersonaOverlay.ts');

  globalThis.localStorage.clear();
  assert.ok(BUILT_IN_PERSONA_OVERLAY_CHIPS.length >= 5);

  const saved = saveTavernPersonaOverlay('card_lian', {
    enabled: true,
    tempAlias: '夜间药剂师',
    note: '左手缠着绷带，正在暗中调查钟楼失窃案。',
  });
  assert.equal(loadTavernPersonaOverlay('card_lian').tempAlias, '夜间药剂师');

  const section = buildPersonaOverlayPromptSection(saved);
  assert.ok(section.includes('夜间药剂师'));
  assert.ok(section.includes('左手缠着绷带'));

  const disabled = saveTavernPersonaOverlay('card_lian', { enabled: false });
  assert.equal(buildPersonaOverlayPromptSection(disabled), '');
});

test('Wave 14 #3: ST Regex Starter Packs idempotent installation & execution', async () => {
  const {
    BUILT_IN_ST_REGEX_PACKS,
    installBuiltInStRegexPack,
    applyStRegexScripts,
  } = await loadBundledModule('../src/core/tavern/tavernRegexScripts.ts');

  assert.ok(BUILT_IN_ST_REGEX_PACKS.length >= 3);
  const res1 = installBuiltInStRegexPack([], 'st_regex_pack_chinese_prose');
  assert.ok(res1.addedCount >= 2);

  // 幂等重复安装
  const res2 = installBuiltInStRegexPack(res1.scripts, 'st_regex_pack_chinese_prose');
  assert.equal(res2.addedCount, 0);

  const formatted = applyStRegexScripts('她顿了顿...\n\n\n\n然后轻声笑了。', res1.scripts, {
    placement: 'ai_output',
    mode: 'display',
  });
  assert.equal(formatted, '她顿了顿……\n\n然后轻声笑了。');
});

test('Wave 14 #4: Per-message privateNote round-trips in JSONL and is excluded from AI context payload', async () => {
  const { exportSillyTavernJsonl, parseSillyTavernJsonl } = await loadBundledModule('../src/core/tavern/tavernJsonl.ts');
  const { buildTavernContextWindow } = await loadBundledModule('../src/core/tavern/tavernContext.ts');

  const msgs = [
    { id: 'm1', role: 'user', content: '开门。', timestamp: 1700000001000 },
    { id: 'm2', role: 'assistant', content: '她将钥匙递给你。', timestamp: 1700000002000, privateNote: '伏笔：钥匙背面刻着07' },
  ];

  const jsonl = exportSillyTavernJsonl({ name: '莲' }, '旅人', msgs);
  assert.ok(jsonl.includes('伏笔：钥匙背面刻着07'));
  const parsed = parseSillyTavernJsonl(jsonl);
  assert.equal(parsed.messages[1].privateNote, '伏笔：钥匙背面刻着07');

  // privateNote 绝不混入 AI 发送的 content
  const ctx = buildTavernContextWindow({
    messages: parsed.messages,
    systemPrompt: '你是莲',
    generation: { contextWindowTokens: 32_768, maxTokens: 1024, historyMessages: 50 },
  });
  assert.ok(!ctx.messages.some((m) => m.content.includes('伏笔：钥匙背面刻着07')));
});

test('Wave 14 #5: ST Auto-Title parser & Wave 14 slash commands (/wi-recommend /persona-overlay /annotate /autotitle)', async () => {
  const { buildAutoChatTitlePrompt, parseAutoChatTitleReply } = await loadBundledModule('../src/core/tavern/tavernChatBackups.ts');
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const prompt = buildAutoChatTitlePrompt([{ role: 'assistant', content: '暴雨倾盆，钟楼的齿轮缓缓停转。' }], '莲');
  assert.ok(prompt.userPrompt.includes('钟楼'));
  assert.equal(parseAutoChatTitleReply('<think>思考中</think>\n标题：《雨夜钟楼的契约》！'), '雨夜钟楼的契约');

  const notices = [];
  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (msg) => notices.push(msg),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    openWorldbookRecommender: () => 'opened-wi-rec',
    managePersonaOverlay: (txt) => `overlay:${txt || 'open'}`,
    annotateMessage: (idx, note) => `annotated:${idx}:${note}`,
    autoGenerateBranchTitle: async () => '雨夜钟楼的契约',
  };

  assert.equal((await executeTavernSlashScript('/wi-recommend', host)).pipe, 'opened-wi-rec');
  assert.equal((await executeTavernSlashScript('/persona-overlay 伪装成药剂师', host)).pipe, 'overlay:伪装成药剂师');
  assert.equal((await executeTavernSlashScript('/annotate id=-1 记得回收红宝石伏笔', host)).pipe, 'annotated:-1:记得回收红宝石伏笔');
  assert.equal((await executeTavernSlashScript('/autotitle', host)).pipe, '雨夜钟楼的契约');
  assert.ok(notices.includes('雨夜钟楼的契约'));
});
