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
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

test('Worldbook Vector #1: config normalization & candidate collection (embedded + shared + includeAllEntries)', async () => {
  const vec = await loadBundledModule('src/core/tavern/tavernVectorMemory.ts');

  const defaults = vec.normalizeTavernVectorConfig({});
  assert.equal(defaults.worldInfoEnabled, false);
  assert.equal(defaults.worldInfoForAll, false);
  assert.equal(defaults.worldInfoMaxEntries, 5);
  assert.equal(defaults.worldInfoMinScore, 0.3);

  const clamped = vec.normalizeTavernVectorConfig({
    worldInfoEnabled: true,
    worldInfoForAll: true,
    worldInfoMaxEntries: 99,
    worldInfoMinScore: 0.01,
  });
  assert.equal(clamped.worldInfoEnabled, true);
  assert.equal(clamped.worldInfoForAll, true);
  assert.equal(clamped.worldInfoMaxEntries, 15);
  assert.equal(clamped.worldInfoMinScore, 0.05);

  const card = {
    id: 'card_alpha',
    name: '阿尔法',
    worldBookEntries: [
      { id: 'emb_vec', name: '手腕旧伤', keywords: ['银环拷问'], content: '手腕内侧留有银环造成的淡色疤痕。', enabled: true, vectorized: true },
      { id: 'emb_kw', name: '学院禁忌', keywords: ['钟楼'], content: '午夜钟楼严禁学生靠近。', enabled: true },
      { id: 'emb_const', name: '常驻规则', keywords: [], content: '始终保持礼貌。', enabled: true, constant: true },
    ],
  };

  const sharedBooks = [
    {
      id: 'wb_global',
      name: '全局设定集',
      description: '',
      enabled: true,
      boundCardIds: [],
      scanDepth: 6,
      tokenBudget: 800,
      entries: [
        { id: 'g_vec', name: '血月誓言', keywords: ['血月'], content: '每逢红月降临，契约者必须回报行踪。', enabled: true, vectorized: true },
        { id: 'g_kw', name: '地下酒馆', keywords: ['黑猫酒馆'], content: '城南下水道深处藏着情报黑市。', enabled: true },
      ],
    },
    {
      id: 'wb_other_card',
      name: '他卡专属',
      description: '',
      enabled: true,
      boundCardIds: ['card_beta'],
      scanDepth: 6,
      tokenBudget: 800,
      entries: [
        { id: 'b_vec', name: '贝塔秘密', keywords: ['秘钥'], content: '仅属于贝塔的设定。', enabled: true, vectorized: true },
      ],
    },
  ];

  // includeAllEntries = false: ONLY vectorized non-constant active entries
  const onlyVec = vec.collectWorldbookVectorCandidates(card, sharedBooks, { includeAllEntries: false });
  assert.deepEqual(onlyVec.map((c) => c.key), ['cardbook_card_alpha::emb_vec', 'wb_global::g_vec']);

  // includeAllEntries = true: all enabled non-constant active entries
  const allEntries = vec.collectWorldbookVectorCandidates(card, sharedBooks, { includeAllEntries: true });
  assert.deepEqual(
    allEntries.map((c) => c.key),
    ['cardbook_card_alpha::emb_vec', 'cardbook_card_alpha::emb_kw', 'wb_global::g_vec', 'wb_global::g_kw'],
  );

  // When card has synced linkedWorldbookId in sharedBooks, embedded entries are NOT duplicated
  const linkedCard = { ...card, linkedWorldbookId: 'wb_global' };
  const deduped = vec.collectWorldbookVectorCandidates(linkedCard, sharedBooks, { includeAllEntries: true });
  assert.equal(deduped.some((c) => c.bookId.startsWith('cardbook_')), false);
});

test('Worldbook Vector #2: dense semantic matching activates both vectorized and normal entries (ST enabled_for_all)', async () => {
  const vec = await loadBundledModule('src/core/tavern/tavernVectorMemory.ts');
  const parser = await loadBundledModule('src/core/tavern/tavernCardParser.ts');

  const card = {
    id: 'card_lian',
    name: '莲',
    description: '银月骑士团副官',
    personality: '冷峻克制',
    scenario: '雨夜书房',
    firstMessage: '进来吧。',
    worldBookEntries: [
      { id: 'scar', name: '银环旧伤', keywords: ['银环拷问'], content: '她右手腕内侧有一圈当年银环留下的旧伤疤，碰触时会下意识退缩。', enabled: true, vectorized: true },
      { id: 'market', name: '城南黑市', keywords: ['黑猫酒馆'], content: '城南下水道深处有一处贩卖禁忌情报的地下交易所。', enabled: true },
      { id: 'weather', name: '北方气候', keywords: ['暴风雪'], content: '北方冰原冬季漫长，气温常年低于零下三十度。', enabled: true },
    ],
  };

  const candidates = vec.collectWorldbookVectorCandidates(card, [], { includeAllEntries: true });
  assert.equal(candidates.length, 3);

  // Disabled config returns empty
  const disabledRes = await vec.matchWorldbookEntriesByVectorAsync('她轻轻抚摸手腕上那道淡疤', candidates, {
    config: vec.normalizeTavernVectorConfig({ worldInfoEnabled: false }),
    embedFn: async (texts) => texts.map(() => [1, 0, 0]),
  });
  assert.equal(disabledRes.matchedKeys.size, 0);

  // Enabled config with synthetic orthogonal semantic vectors:
  // query = "我想打听哪里能买到地下情报" -> close to "城南黑市" (non-vectorized keyword entry!) & slightly close to "银环旧伤"
  const activeCfg = vec.normalizeTavernVectorConfig({
    worldInfoEnabled: true,
    worldInfoForAll: true,
    worldInfoMaxEntries: 2,
    worldInfoMinScore: 0.4,
  });
  const matched = await vec.matchWorldbookEntriesByVectorAsync('我想打听哪里能买到违禁消息', candidates, {
    config: activeCfg,
    embedFn: async (texts) => texts.map((t) => {
      if (t.includes('违禁消息')) return [0.95, 0.31, 0];
      if (t.includes('地下交易所')) return [0.98, 0.2, 0]; // cosine ~ 0.99
      if (t.includes('旧伤疤')) return [0.55, 0.83, 0]; // cosine ~ 0.78
      return [0, 0, 1]; // cosine = 0
    }),
  });

  assert.equal(matched.hits.length, 2);
  assert.equal(matched.hits[0].entryId, 'market');
  assert.equal(matched.matchedKeys.has('cardbook_card_lian::market'), true);
  assert.equal(matched.matchedKeys.has('cardbook_card_lian::scar'), true);
  assert.equal(matched.matchedKeys.has('cardbook_card_lian::weather'), false);

  // Feed vectorMatchedEntryKeys into TavernCardParser.resolveCombinedWorldbookInjection
  // Note: user message contains ZERO literal keywords ('黑猫酒馆' / '银环拷问')!
  const injected = parser.TavernCardParser.resolveCombinedWorldbookInjection(
    card,
    [],
    [{ role: 'user', content: '我想打听哪里能买到违禁消息' }],
    { user: '旅人' },
    {
      vectorMatchedEntryKeys: matched.matchedKeys,
      vectorThreshold: activeCfg.worldInfoMinScore,
    },
  );

  const hitIds = injected.matches.map((m) => m.entry.id);
  assert.ok(hitIds.includes('market'), 'non-vectorized keyword entry must activate via vectorMatchedEntryKeys when enabled_for_all');
  assert.ok(hitIds.includes('scar'), 'vectorized entry must activate via vectorMatchedEntryKeys');
  assert.equal(hitIds.includes('weather'), false, 'unrelated entry must NOT activate');

  const marketMatch = injected.matches.find((m) => m.entry.id === 'market');
  const scarMatch = injected.matches.find((m) => m.entry.id === 'scar');
  assert.equal(marketMatch?.triggerSource, 'vector');
  assert.equal(scarMatch?.triggerSource, 'vector');
});

test('Worldbook Vector #3: zero circular imports & UI/runtime wiring contracts', () => {
  const wbSrc = fs.readFileSync(path.resolve(ROOT, 'src/core/tavern/tavernWorldbooks.ts'), 'utf8');
  assert.equal(
    /from\s+['"]\.\/tavernVectorMemory['"]/.test(wbSrc),
    false,
    'tavernWorldbooks.ts must NOT import tavernVectorMemory (prevent circular chunks)',
  );

  const extSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernExtensionsPanel.tsx'), 'utf8');
  assert.ok(extSrc.includes('worldInfoEnabled'), 'TavernExtensionsPanel must expose worldInfoEnabled toggle');
  assert.ok(extSrc.includes('worldInfoForAll'), 'TavernExtensionsPanel must expose worldInfoForAll toggle');
  assert.ok(extSrc.includes('vectorizeWorldbookEntriesBatch'), 'TavernExtensionsPanel must expose batch worldbook vector pre-indexing');

  const mgrSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8');
  assert.ok(mgrSrc.includes('wiVectorEnabled'), 'TavernWorldbookManager must expose quick worldbook vector trigger pill');

  const chatSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.equal(chatSrc.includes('好感'), false, 'TavernChatTab.tsx must never contain 好感');
  assert.ok(chatSrc.includes('matchWorldbookEntriesByVectorAsync'), 'TavernChatTab must call matchWorldbookEntriesByVectorAsync');
  assert.ok(chatSrc.includes('vectorMatchedEntryKeys: vectorMatchedWorldbookKeys'), 'TavernChatTab must pass vectorMatchedEntryKeys into resolveCombinedWorldbookInjection');
});
