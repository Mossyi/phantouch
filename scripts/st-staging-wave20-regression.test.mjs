import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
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
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};

test('Wave 20 #1: Smart Context Pinning preserves pinnedToContext floors past historyMessages cutoff and JSONL round-trips', async () => {
  const { buildTavernContextWindow } = await loadBundledModule('../src/core/tavern/tavernContext.ts');
  const { exportSillyTavernJsonl, parseSillyTavernJsonl } = await loadBundledModule('../src/core/tavern/tavernJsonl.ts');

  const msgs = Array.from({ length: 26 }, (_, i) => ({
    id: `m_${i + 1}`,
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: i === 1 ? '核心契约誓言：红宝石钥匙藏在旧钟楼顶层。' : `第 ${i + 1} 轮普通对话。`,
    timestamp: 1700000000000 + i * 1000,
    ...(i === 1 ? { pinnedToContext: true } : {}),
  }));

  // historyMessages=20 原本只会保留 m_7..m_26，但 m_2 被钉入上下文必须保底保留且排在最前面
  const win = buildTavernContextWindow({
    messages: msgs,
    systemPrompt: '你是莲',
    generation: { contextWindowTokens: 32_768, maxTokens: 1024, historyMessages: 20 },
  });
  assert.equal(win.messages[0].id, 'm_2');
  assert.ok(win.messages[0].content.includes('红宝石钥匙'));

  const jsonl = exportSillyTavernJsonl({ name: '莲' }, '旅人', msgs.slice(0, 3));
  const parsed = parseSillyTavernJsonl(jsonl);
  assert.equal(parsed.messages[1].pinnedToContext, true);
});

test('Wave 20 #2: Interactive Story Choices (CYOA) prompt & JSON extraction', async () => {
  const { buildStoryChoicesPrompt, parseStoryChoicesJson } = await loadBundledModule('../src/core/tavern/tavernStoryChoices.ts');

  const prompt = buildStoryChoicesPrompt([{ role: 'assistant', content: '密室暗门发出沉重声响。' }], '莲', '旅人');
  assert.ok(prompt.userPrompt.includes('密室暗门'));

  const raw = '```json\n[{"archetype":"bold","title":"推门而入","text":"我一把推开沉重的暗门，大步踏入其中。","hint":"可能直接遭遇守钟人"},{"archetype":"observe","title":"先听动静","text":"我屏住呼吸贴近门缝倾听内部脚步声。","hint":"更安全但会消耗时间"}]\n```';
  const parsed = parseStoryChoicesJson(raw);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].archetype, 'bold');
  assert.equal(parsed[1].archetype, 'observe');
});

test('Wave 20 #3: Chat-to-Card NPC Extractor builds prompt and parses playable TavernCharacterCard', async () => {
  const { buildNpcCardExtractionPrompt, parseNpcCardExtractionReply } = await loadBundledModule('../src/core/tavern/tavernCardWriter.ts');

  const prompt = buildNpcCardExtractionPrompt(
    [{ role: 'assistant', content: '守钟人林克提着煤油灯走下旋转楼梯，语气沙哑。' }],
    '林克',
    '莲',
    '旅人',
  );
  assert.ok(prompt.userPrompt.includes('林克'));

  const card = parseNpcCardExtractionReply(
    '{"name":"守钟人林克","tag":"神秘老人","description":"掌管旧钟楼地下密室四十年的老人。","personality":"孤僻寡言，但重诺。","scenario":"深夜钟楼底层","firstMessage":"“煤油快烧尽了，长话短说。”"}',
    '林克',
  );
  assert.ok(card);
  assert.equal(card.name, '守钟人林克');
  assert.equal(card.source, 'ai_generated');
});

test('Wave 20 #4 & #5: Worldbook Markdown/CSV bidirectional round-trip & /palette /pin-context /extract-npc /choices', async () => {
  const {
    createTavernWorldbook,
    createTavernWorldbookEntry,
    exportWorldbookAsMarkdown,
    exportWorldbookAsCsv,
    parseMarkdownOrCsvToWorldbook,
  } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const book = createTavernWorldbook('星穹设定集');
  book.entries.push(
    { ...createTavernWorldbookEntry(), name: '星穹钟楼', keywords: ['钟楼', '星穹'], content: '旧城区最高建筑。', group: '地点', constant: false },
    { ...createTavernWorldbookEntry(), name: '银色法则', keywords: ['法则'], content: '契约不可违背。', constant: true },
  );

  const md = exportWorldbookAsMarkdown(book);
  const reMd = parseMarkdownOrCsvToWorldbook(md, '回环MD');
  assert.equal(reMd.entryCount, 2);
  assert.equal(reMd.book.entries[0].group, '地点');
  assert.equal(reMd.book.entries[1].constant, true);

  const csv = exportWorldbookAsCsv(book);
  const reCsv = parseMarkdownOrCsvToWorldbook(csv, '回环CSV');
  assert.equal(reCsv.entryCount, 2);
  assert.equal(reCsv.book.entries[1].constant, true);

  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    openCommandPalette: () => 'opened-palette',
    toggleMessageContextPin: (idx) => `pinned:${idx}`,
    extractNpcToCard: async (name) => `npc:${name}`,
    openStoryChoices: () => 'opened-choices',
  };

  assert.equal((await executeTavernSlashScript('/palette', host)).pipe, 'opened-palette');
  assert.equal((await executeTavernSlashScript('/pin-context -1', host)).pipe, 'pinned:-1');
  assert.equal((await executeTavernSlashScript('/extract-npc 林克', host)).pipe, 'npc:林克');
  assert.equal((await executeTavernSlashScript('/choices', host)).pipe, 'opened-choices');
});
