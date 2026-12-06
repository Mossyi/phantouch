import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = process.cwd();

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
  const source = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
};

const makeLocalStorage = (opts = {}) => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (opts.failWhen && opts.failWhen(k, v)) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(String(k), String(v));
    },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => { map.clear(); },
  };
};

test('Round10 #1: batchReplaceWorldbookEntries blocks ReDoS nested quantifier regex', async () => {
  const { batchReplaceWorldbookEntries } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');
  const book = {
    id: 'wb_redos',
    name: 'Test Book',
    description: '',
    enabled: true,
    boundCardIds: [],
    scanDepth: 6,
    tokenBudget: 1200,
    recursiveScan: false,
    entries: [{
      id: 'e1',
      name: 'Entry 1',
      keywords: ['abc'],
      secondaryKeywords: [],
      content: 'a'.repeat(40) + '!',
      enabled: true,
      constant: false,
      priority: 100,
      caseSensitive: false,
    }],
    createdAt: 1,
    updatedAt: 1,
  };
  const started = Date.now();
  const res = batchReplaceWorldbookEntries(book, {
    find: '(a+)+$',
    replace: 'x',
    useRegex: true,
    scope: 'all',
  });
  assert.ok(Date.now() - started < 500, 'ReDoS guard should reject immediately');
  assert.ok(res.error && res.error.includes('回溯'), 'expected ReDoS rejection error');
  assert.equal(res.replacementCount, 0);
});

test('Round10 #2: /inject & /flushinject preserve Chinese IDs without colliding on default', async () => {
  const {
    setTavernPromptInjection,
    getTavernPromptInjections,
    flushTavernPromptInjections,
  } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');
  const sk = 'r10_cn_inject_sess';
  flushTavernPromptInjections(sk);
  const a = setTavernPromptInjection(sk, { id: '战况', text: '敌军逼近', position: 'in_chat', depth: 0, role: 'system', ephemeral: false, scan: false });
  const b = setTavernPromptInjection(sk, { id: '规则', text: '禁止剧透', position: 'before', depth: 0, role: 'system', ephemeral: false, scan: false });
  assert.equal(a.id, '战况');
  assert.equal(b.id, '规则');
  assert.equal(getTavernPromptInjections(sk).length, 2);
  assert.equal(flushTavernPromptInjections(sk, '战况'), 1);
  assert.deepEqual(getTavernPromptInjections(sk).map((x) => x.id), ['规则']);
  flushTavernPromptInjections(sk);
});

test('Round10 #3: built-in get_variable resolves MVU stat_data nested paths and set_variable rejects forbidden/overflow keys', async () => {
  const { executeTavernBuiltInTool } = await loadBundledModule('../src/core/tavern/tavernToolCalling.ts');
  let vars = {
    stat_data: JSON.stringify({ 好感度: [65, '倾心'], 装备: { 武器: '银剑' } }),
  };
  const ctx = {
    cardId: 'c1',
    charName: 'Alice',
    getVariables: () => vars,
    updateVariables: (patch) => { vars = { ...vars, ...patch }; },
  };
  const g1 = await executeTavernBuiltInTool('get_variable', { key: '好感度' }, ctx);
  assert.equal(g1.success, true);
  assert.match(g1.summary, /65/);
  const g2 = await executeTavernBuiltInTool('get_variable', { key: 'stat_data.装备.武器' }, ctx);
  assert.equal(g2.success, true);
  assert.match(g2.summary, /银剑/);

  const bad = await executeTavernBuiltInTool('set_variable', { key: '__proto__', value: 'polluted' }, ctx);
  assert.equal(bad.success, false);
  assert.equal(Object.prototype.hasOwnProperty.call(vars, '__proto__'), false);

  const fullVars = {};
  for (let i = 0; i < 128; i += 1) fullVars[`k_${i}`] = '1';
  let updateCalled = false;
  const fullCtx = {
    cardId: 'c1',
    charName: 'Alice',
    getVariables: () => fullVars,
    updateVariables: () => { updateCalled = true; },
  };
  const overflow = await executeTavernBuiltInTool('set_variable', { key: 'k_overflow', value: '99' }, fullCtx);
  assert.equal(overflow.success, false);
  assert.equal(updateCalled, false);
});

test('Round10 #4: applyMvuVariableUpdates JSON patch null deletes nested stat_data & display_data keys', async () => {
  const { applyMvuVariableUpdates } = await loadBundledModule('../src/core/tavern/tavernVariables.ts');
  const initial = {
    好感度: '80',
    stat_data: JSON.stringify({ 好感度: [80, ''], 状态: '正常' }),
    display_data: JSON.stringify({ 好感度: 80, 状态: '正常' }),
  };
  const outcome = applyMvuVariableUpdates(
    '她微微一笑。\n<UpdateVariable>{"好感度": null}</UpdateVariable>',
    initial,
  );
  assert.equal(outcome.cleanedReply, '她微微一笑。');
  assert.equal(Object.prototype.hasOwnProperty.call(outcome.nextVariables, '好感度'), false);
  const stat = JSON.parse(outcome.nextVariables.stat_data);
  const disp = JSON.parse(outcome.nextVariables.display_data);
  assert.equal(Object.prototype.hasOwnProperty.call(stat, '好感度'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(disp, '好感度'), false);
  assert.equal(stat.状态, '正常');
});

test('Round10 #5: saveTavernVectorConfig preserves omitted fields on partial update and clears transient apiKey on baseUrl change', async () => {
  const prevLs = globalThis.localStorage;
  globalThis.localStorage = makeLocalStorage();
  try {
    const { saveTavernVectorConfig, loadTavernVectorConfig } = await loadBundledModule('../src/core/tavern/tavernVectorMemory.ts');
    saveTavernVectorConfig({
      enabled: true,
      baseUrl: 'https://api.provider-a.example/v1',
      model: 'text-embedding-3-large',
      apiKey: 'sk-secret-provider-a',
      rememberApiKey: false,
      topK: 6,
    });
    const partial = saveTavernVectorConfig({ minScore: 0.42 });
    assert.equal(partial.baseUrl, 'https://api.provider-a.example/v1');
    assert.equal(partial.model, 'text-embedding-3-large');
    assert.equal(partial.topK, 6);
    assert.equal(partial.minScore, 0.42);
    assert.equal(partial.apiKey, 'sk-secret-provider-a');

    const switched = saveTavernVectorConfig({ baseUrl: 'https://api.provider-b.example/v1' });
    assert.equal(switched.apiKey, '');
    assert.equal(loadTavernVectorConfig().apiKey, '');
  } finally {
    globalThis.localStorage = prevLs;
  }
});

test('Round10 #6: writeLocalBranchLibrary still updates tiny ycy_tavern_memory_ projection when full library overflows localStorage', async () => {
  const prevLs = globalThis.localStorage;
  globalThis.localStorage = makeLocalStorage({
    failWhen: (key) => key.startsWith('ycy_tavern_branch_library_'),
  });
  try {
    const { saveBranchLibrary, loadBranchLibrary, replaceActiveBranchMemory } = await loadBundledModule('../src/core/tavern/tavernBranchMemory.ts');
    const base = loadBranchLibrary('card_quota', {}, []);
    const updated = replaceActiveBranchMemory(base, {
      enabled: true,
      pinnedMemory: '核心约束：永不忘记',
      contextWindowTokens: 262144,
      historyMessages: 600,
    });
    saveBranchLibrary('card_quota', updated);
    const projectedRaw = globalThis.localStorage.getItem('ycy_tavern_memory_card_quota');
    assert.ok(projectedRaw, 'tiny memory projection should be written even when full branch library hits quota');
    const projected = JSON.parse(projectedRaw);
    assert.equal(projected.contextWindowTokens, 262144);
    assert.equal(projected.historyMessages, 600);
    assert.equal(projected.pinnedMemory, '核心约束：永不忘记');
  } finally {
    globalThis.localStorage = prevLs;
  }
});

test('Round10 #7: macro setvarkey/setvarindex refuses to write corrupted truncated JSON over 8000 chars', async () => {
  const { expandTavernMacros } = await loadBundledModule('../src/core/tavern/tavernMacros.ts');
  const vars = { bag: JSON.stringify({ existing: 'safe' }) };
  const huge = 'x'.repeat(3900);
  expandTavernMacros(`{{setvarkey::bag::a::${huge}}}{{setvarkey::bag::b::${huge}}}{{setvarkey::bag::c::${huge}}}`, {
    variables: vars,
  });
  const parsed = JSON.parse(vars.bag);
  assert.equal(parsed.existing, 'safe');
  assert.equal(parsed.c, undefined);
});

test('Round10 #8: buildTavernPlayerPromptContext respects chat-locked sessionKey persona', async () => {
  const prevLs = globalThis.localStorage;
  globalThis.localStorage = makeLocalStorage();
  try {
    const {
      buildTavernPlayerPromptContext,
      setChatLockedPersonaId,
    } = await loadBundledModule('../src/core/tavern/tavernPlayerPresets.ts');
    const profile = {
      identity: '',
      presets: [
        { id: 'p_global', name: '全局人设', description: '', prompt: '我是全局人设', enabled: true, createdAt: 1, updatedAt: 1 },
        { id: 'p_locked', name: '锁定人设', description: '', prompt: '我是会话锁定人设', enabled: false, createdAt: 2, updatedAt: 2 },
      ],
    };
    setChatLockedPersonaId('cardA_main', 'p_locked');
    const ctx = buildTavernPlayerPromptContext(profile, 'cardA', 'cardA_main');
    assert.match(ctx, /我是会话锁定人设/);
    assert.doesNotMatch(ctx, /我是全局人设/);
  } finally {
    globalThis.localStorage = prevLs;
  }
});

test('Round10 #9: TavernChatTab, TavernCardsTab & TavernStore structural regressions', () => {
  const chatSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  const cardsSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8');
  const dataSrc = fs.readFileSync(path.join(ROOT, 'src/core/tavern/tavernData.ts'), 'utf8');

  assert.match(chatSrc, /personaInjection\.beforeCharContext[\s\S]{0,600}authorNoteBeforeScenario:[\s\S]{0,800}personaInjection\.afterCharContext/);
  assert.match(chatSrc, /extra_system:\s*\[\s*slashInjectBeforeText,/);
  assert.match(chatSrc, /useContinuePrefill\s*=\s*continueGenCfg\.continuePrefill\s*===\s*true\s*&&\s*!continueWithStory\s*&&\s*connection\.config\.provider\s*!==\s*'dzmm'/);
  assert.match(chatSrc, /const stitchedReply = extras\?\.assistantPrefillOverride\s*\?\s*result\.reply\s*:\s*stitchTavernJailbreakPrefill/);
  assert.match(chatSrc, /nextSettings\.listCursor !== groupChatSettings\.listCursor[\s\S]{0,200}listCursor: nextSettings\.listCursor/);
  assert.match(chatSrc, /alreadyMatchedKeys\.has\(`cardbook_\$\{activeCard\.id\}::\$\{e\.id\}`\)/);
  assert.doesNotMatch(chatSrc, /alreadyMatchedKeys\.has\(`card_\$\{activeCard\.id\}::\$\{e\.id\}`\)/);
  assert.doesNotMatch(chatSrc, /setVisibleHistoryCount\(50\)/);
  assert.match(chatSrc, /isCardScopedRegexMuted\(speaker\.id\)\s*\?\s*\[\]\s*:\s*\(speaker\.regexScripts \|\| \[\]\)/);
  assert.match(chatSrc, /branchHydrationRef\.current\.then\(\(\) => \{[\s\S]{0,160}runAutoQuickReplies\(trigger\)/);
  assert.match(chatSrc, /historyMessages:\s*Math\.max\(1,\s*compiledMessagesWithBias\.length\)/);
  assert.doesNotMatch(chatSrc, /if \(mvuOutcome\.changedKeys\.length > 0 && mvuOutcome\.cleanedReply\)/);
  const bulkTag = cardsSrc.slice(cardsSrc.indexOf('const handleBulkAddTag'), cardsSrc.indexOf('const handleBulkExportCards'));
  assert.match(bulkTag, /store\.patchCardInPlaceAsync\(card\.id, \(current\) =>/);
  assert.doesNotMatch(bulkTag, /store\.updateCardInPlaceAsync/);
  assert.match(dataSrc, /const prevCards = this\.cards;\s*const prevActiveId = this\.activeCardId;[\s\S]{0,260}if \(!saved\) \{\s*this\.cards = prevCards;\s*this\.activeCardId = prevActiveId;\s*return false;\s*\}/);
});
