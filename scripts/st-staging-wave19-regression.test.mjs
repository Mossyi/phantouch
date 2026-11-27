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

test('Wave 19 #1: ST-Calc API cost estimator & prompt cache discount calculation', async () => {
  const { estimateChatApiCost, formatChatCostSummary } = await loadBundledModule('../src/core/tavern/tavernCostEstimator.ts');

  const msgs = [
    { role: 'assistant', usage: { model: 'claude-3-7-sonnet', promptTokens: 100_000, cachedTokens: 80_000, completionTokens: 10_000 } },
    { role: 'assistant', usage: { model: 'deepseek-chat', promptTokens: 50_000, cachedTokens: 0, completionTokens: 5_000 } },
  ];
  const report = estimateChatApiCost(msgs, 7.25);
  assert.equal(report.measuredTurns, 2);
  assert.equal(report.byModel.length, 2);
  // Claude Sonnet: uncached 20k * $3/M = $0.06, cached 80k * $0.3/M = $0.024, out 10k * $15/M = $0.15 => $0.234
  // Saved by cache: 80k * $2.7/M = $0.216
  assert.ok(Math.abs(report.savedUsdByCache - 0.216) < 0.001);
  assert.ok(report.totalUsd > 0.24 && report.totalUsd < 0.27);
  assert.ok(formatChatCostSummary(report).includes('缓存省下'));
});

test('Wave 19 #2 & #3: Worldbook Markdown/CSV bulk importer & Worldbook health linter', async () => {
  const { parseMarkdownOrCsvToWorldbook, auditWorldbookHealth } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');

  const md = [
    '## [地点] 星穹钟楼',
    '关键词：星穹钟楼, 钟楼, 密室',
    '旧城区最高建筑，每逢雨夜钟声会回响三次。',
    '',
    '## [常驻] 世界法则',
    '所有契约必须以银色信物见证。',
  ].join('\n');
  const mdRes = parseMarkdownOrCsvToWorldbook(md, '星穹设定');
  assert.equal(mdRes.format, 'markdown');
  assert.equal(mdRes.entryCount, 2);
  assert.equal(mdRes.book.entries[0].group, '地点');
  assert.deepEqual(mdRes.book.entries[0].keywords, ['星穹钟楼', '钟楼', '密室']);
  assert.equal(mdRes.book.entries[1].constant, true);

  const csv = [
    'name,keywords,content,group,constant',
    '"守钟人林克","林克|守钟人","每晚十点巡逻钟楼的老人","人物","false"',
    '"空关键词测试","","这段设定缺少关键词","测试","false"',
  ].join('\n');
  const csvRes = parseMarkdownOrCsvToWorldbook(csv, '表格导入');
  assert.equal(csvRes.format, 'csv');
  assert.equal(csvRes.entryCount, 2);
  assert.deepEqual(csvRes.book.entries[0].keywords, ['林克', '守钟人']);

  // 人为制造缺关键词和空正文测试体检器
  csvRes.book.entries[1].keywords = [];
  const health = auditWorldbookHealth(csvRes.book);
  assert.ok(health.score < 100);
  assert.ok(health.issues.some((i) => i.level === 'error' && i.message.includes('缺少关键词')));
});

test('Wave 19 #4 & #5: Group Relations Matrix, RP Phrase Snippets & /cost /relations /snippet commands', async () => {
  const {
    saveTavernGroupRelations,
    loadTavernGroupRelations,
    buildGroupRelationsDepthEntry,
  } = await loadBundledModule('../src/core/tavern/tavernGroupRelations.ts');
  const {
    saveCustomPhraseSnippet,
    findPhraseSnippetByQuery,
    deleteCustomPhraseSnippet,
  } = await loadBundledModule('../src/core/tavern/tavernPhraseSnippets.ts');
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  globalThis.localStorage.clear();
  const savedRel = saveTavernGroupRelations('card_1', {
    enabled: true,
    links: [
      { id: 'r1', fromName: '莲', toName: '林克', attitude: 'secret', label: '秘密盟友', note: '暗中交换密室情报' },
    ],
  });
  assert.equal(loadTavernGroupRelations('card_1').links.length, 1);
  const depth = buildGroupRelationsDepthEntry(savedRel);
  assert.ok(depth && depth.content.includes('莲 → 林克（秘密盟友）'));

  const customList = saveCustomPhraseSnippet('冷笑反问', '*轻笑一声，偏过头看向对方：* “你真以为我没发现吗？”');
  assert.equal(customList.length, 1);
  assert.ok(findPhraseSnippetByQuery('冷笑')?.text.includes('轻笑一声'));
  deleteCustomPhraseSnippet(customList[0].id);

  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    getChatCostEstimate: () => '💰 本对话估算花费：约 $0.120',
    openGroupRelations: () => 'opened-relations',
    applyPhraseSnippet: (q) => `snippet:${q || 'open'}`,
  };

  assert.ok((await executeTavernSlashScript('/cost', host)).pipe.includes('$0.120'));
  assert.equal((await executeTavernSlashScript('/relations', host)).pipe, 'opened-relations');
  assert.equal((await executeTavernSlashScript('/snippet 放慢节奏', host)).pipe, 'snippet:放慢节奏');
});
