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

test('Wave 18 #1: ST BetterSimTracker stats templates, adjustment, rollback, @D injection & AI delta JSON', async () => {
  const {
    DEFAULT_TAVERN_CHARACTER_STATS,
    applyCharacterStatsTemplate,
    adjustCharacterStatValue,
    rollbackCharacterStatLog,
    saveTavernCharacterStats,
    loadTavernCharacterStats,
    buildCharacterStatsDepthEntry,
    parseAndApplyCharacterStatsDeltaJson,
  } = await loadBundledModule('../src/core/tavern/tavernCharacterStats.ts');

  globalThis.localStorage.clear();
  const seeded = applyCharacterStatsTemplate(DEFAULT_TAVERN_CHARACTER_STATS, 'stats_tpl_romance');
  assert.equal(seeded.enabled, true);
  assert.equal(seeded.stats.length, 4);

  const adj = adjustCharacterStatValue(seeded, '信任度', 12, '雨夜相助');
  assert.equal(adj.changed, true);
  assert.equal(adj.state.stats[0].value, 52);
  assert.equal(adj.state.history.length, 1);

  const rolled = rollbackCharacterStatLog(adj.state, adj.state.history[0].id);
  assert.equal(rolled.stats[0].value, 40);
  assert.equal(rolled.history.length, 0);

  const aiApplied = parseAndApplyCharacterStatsDeltaJson(
    '```json\n[{"name":"信任度","delta":8,"reason":"坦诚相告"},{"name":"防备心","delta":-10,"reason":"放下戒备"}]\n```',
    rolled,
  );
  assert.equal(aiApplied.changes.length, 2);
  saveTavernCharacterStats('card_lian', aiApplied.state);
  assert.equal(loadTavernCharacterStats('card_lian').stats[0].value, 48);

  const depth = buildCharacterStatsDepthEntry(aiApplied.state, '莲');
  assert.ok(depth);
  assert.ok(depth.content.includes('信任度：48/100'));
});

test('Wave 18 #2 & #3: ST Lorebook Studio relation graph cycles/hubs & Lorebook Manager folder extraction', async () => {
  const {
    createTavernWorldbookEntry,
    analyzeWorldbookRelationGraph,
    extractWorldbookEntryFolders,
  } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');

  const e1 = { ...createTavernWorldbookEntry(), id: 'e1', name: '[地点] 星穹钟楼', keywords: ['星穹钟楼'], content: '地下藏有银色钥匙与守钟人林克的密室。', group: '地点' };
  const e2 = { ...createTavernWorldbookEntry(), id: 'e2', name: '[道具] 银色钥匙', keywords: ['银色钥匙'], content: '可开启星穹钟楼的暗门。', group: '道具' };
  const e3 = { ...createTavernWorldbookEntry(), id: 'e3', name: '[人物] 孤立路人', keywords: ['路人甲'], content: '偶尔经过广场。' };

  const graph = analyzeWorldbookRelationGraph({ entries: [e1, e2, e3] });
  assert.equal(graph.edges.length, 2);
  assert.equal(graph.cycles.length, 1);
  assert.deepEqual(graph.orphanNames, ['[人物] 孤立路人']);
  assert.ok(graph.hubEntries.length >= 1);

  const folders = extractWorldbookEntryFolders([e1, e2, e3]);
  assert.equal(folders.length, 3);
  assert.ok(folders.some((f) => f.name === '人物' && f.count === 1));
});

test('Wave 18 #4 & #5: ScenePulse per-model telemetry, floor-range branch extraction & slash commands', async () => {
  const {
    computeChatPerformanceTelemetry,
    formatPerformanceTelemetrySummary,
    extractFloorRangeMessages,
  } = await loadBundledModule('../src/core/tavern/tavernChatBackups.ts');
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const msgs = [
    { id: 'm1', role: 'user', content: 'A' },
    { id: 'm2', role: 'assistant', content: 'B', usage: { model: 'claude-sonnet', latencyMs: 1200, tokensPerSec: 45, promptTokens: 2000, completionTokens: 200, cachedTokens: 1500 } },
    { id: 'm3', role: 'user', content: 'C' },
    { id: 'm4', role: 'assistant', content: 'D', usage: { model: 'claude-sonnet', latencyMs: 2400, tokensPerSec: 35, promptTokens: 3000, completionTokens: 300, cachedTokens: 2000 } },
  ];

  const tel = computeChatPerformanceTelemetry(msgs);
  assert.equal(tel.measuredTurns, 2);
  assert.equal(tel.overallAvgLatencyMs, 1800);
  assert.equal(tel.overallAvgTps, 40);
  assert.equal(tel.overallCacheHitRatePct, 70);
  assert.equal(tel.slowestFloor?.floor, 4);
  assert.equal(tel.fastestFloor?.floor, 2);
  assert.ok(formatPerformanceTelemetrySummary(tel).includes('70%'));

  const ext = extractFloorRangeMessages(msgs, 2, 3);
  assert.equal(ext.messages.length, 2);
  assert.notEqual(ext.messages[0].id, 'm2');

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
    manageCharacterStats: async (spec) => `stats:${spec || 'open'}`,
    getPerformanceTelemetry: () => formatPerformanceTelemetrySummary(tel),
    extractBranchRange: async (s, e, title) => `extracted:${s}-${e}:${title || ''}`,
  };

  assert.equal((await executeTavernSlashScript('/stats +5 信任度', host)).pipe, 'stats:+5 信任度');
  assert.ok((await executeTavernSlashScript('/perf', host)).pipe.includes('70%'));
  assert.equal((await executeTavernSlashScript('/extract-branch 2-4 雨夜支线', host)).pipe, 'extracted:2-4:雨夜支线');
  assert.ok(notices.length >= 3);
});
