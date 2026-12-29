import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const createMemoryStorage = () => {
  const store = new Map();
  return {
    get length() { return store.size; },
    key: (index) => ([...store.keys()][index] ?? null),
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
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

test('Wave 5 #1: ST Regex live Test Mode validates syntax, extracts capture groups, and bypasses Master Pause', async () => {
  const { testStRegexScriptLive, applyStRegexScripts } = await loadBundledModule('../src/core/tavern/tavernRegexScripts.ts');
  const { saveTavernExtensionMasterState } = await loadBundledModule('../src/core/tavern/tavernExtensionMaster.ts');

  saveTavernExtensionMasterState({ paused: true, pauseRegex: true });
  try {
    const script = {
      id: 'rx_status',
      scriptName: '美化状态栏',
      findRegex: '/<status>([^<]+)<\\/status>/gi',
      replaceString: '【状态：$1】',
      trimStrings: [],
      placement: [2],
      disabled: false,
      markdownOnly: true,
      promptOnly: false,
    };
    const sample = '<status>好感: 80</status>\n你好！';
    // Runtime execution is paused when Master Toggle is active
    assert.equal(applyStRegexScripts(sample, [script], { placement: 'ai_output', mode: 'display' }), sample);
    // Live Test Mode ignores Master Pause so users can still debug scripts
    const live = testStRegexScriptLive(script, sample);
    assert.equal(live.ok, true);
    assert.equal(live.matchCount, 1);
    assert.equal(live.changed, true);
    assert.equal(live.captures[0]?.groups[0], '好感: 80');
    assert.equal(live.output, '【状态：好感: 80】\n你好！');

    const bad = testStRegexScriptLive({ ...script, findRegex: '/(a+)+$/' }, 'aaaa');
    assert.equal(bad.ok, false);
    assert.ok(bad.error && bad.error.includes('无效'));
  } finally {
    saveTavernExtensionMasterState({ paused: false });
  }
});

test('Wave 5 #2: Logit Bias visual editor presets, toggleable rows, notes persistence, and clamping', async () => {
  const {
    applyLogitBiasPreset,
    buildLogitBiasEntries,
    compileLogitBiasEntries,
    loadLogitBiasMetaMap,
    saveLogitBiasMetaMap,
  } = await loadBundledModule('../src/core/tavern/tavernLogitBias.ts');

  localStorage.clear();
  let entries = buildLogitBiasEntries({ '999': -150 }, {});
  assert.equal(entries[0].weight, -100);

  entries = applyLogitBiasPreset(entries, 'anti_slop_cl100k');
  assert.ok(entries.some((e) => e.token === '55068' && e.note.includes('shivers')));
  assert.ok(entries.some((e) => e.token === '999'));

  // Disable one entry; activeMap omits it while metaMap remembers its weight & note
  entries = entries.map((e) => (e.token === '55068' ? { ...e, enabled: false } : e));
  const compiled = compileLogitBiasEntries(entries);
  assert.equal(compiled.activeMap?.['55068'], undefined);
  assert.equal(compiled.activeMap?.['46652'], -25);
  saveLogitBiasMetaMap(compiled.metaMap);

  const restored = buildLogitBiasEntries(compiled.activeMap, loadLogitBiasMetaMap());
  const disabledRow = restored.find((e) => e.token === '55068');
  assert.ok(disabledRow);
  assert.equal(disabledRow.enabled, false);
  assert.equal(disabledRow.weight, -20);
});

test('Wave 5 #3: API Balance Checker detects providers, parses schemas, and redacts API keys on error', async () => {
  const {
    detectTavernBalanceProvider,
    parseTavernBalancePayload,
    queryTavernApiBalance,
  } = await loadBundledModule('../src/core/tavern/tavernApiBalance.ts');

  assert.equal(detectTavernBalanceProvider('https://openrouter.ai/api/v1')?.provider, 'openrouter');
  assert.equal(detectTavernBalanceProvider('https://api.deepseek.com/v1')?.provider, 'deepseek');
  assert.equal(detectTavernBalanceProvider('https://api.siliconflow.cn/v1')?.provider, 'siliconflow');
  assert.equal(detectTavernBalanceProvider('https://api.moonshot.cn/v1')?.provider, 'moonshot');
  assert.equal(detectTavernBalanceProvider('https://example.invalid/v1'), null);

  const orRes = parseTavernBalancePayload('openrouter', 'OpenRouter', {
    data: { total_credits: 25, total_usage: 5.25 },
  });
  assert.equal(orRes.ok, true);
  assert.equal(orRes.remainingText, '$19.75');

  const dsRes = parseTavernBalancePayload('deepseek', 'DeepSeek', {
    is_available: true,
    balance_infos: [{ currency: 'CNY', total_balance: '42.50' }],
  });
  assert.equal(dsRes.ok, true);
  assert.equal(dsRes.remainingText, '¥42.5');

  const sfRes = parseTavernBalancePayload('siliconflow', '硅基流动', {
    data: { totalBalance: '18.2', chargeBalance: '10' },
  });
  assert.equal(sfRes.ok, true);
  assert.equal(sfRes.remainingText, '¥18.2');

  const moonRes = parseTavernBalancePayload('moonshot', 'Moonshot', {
    data: { available_balance: 9.5 },
  });
  assert.equal(moonRes.ok, true);
  assert.equal(moonRes.remainingText, '¥9.5');

  // Redact secret key if thrown by fetch
  const secretKey = 'sk-super-secret-balance-token-9999';
  const errRes = await queryTavernApiBalance('https://api.deepseek.com/v1', secretKey, {
    fetchImpl: async () => { throw new Error(`Failed with ${secretKey}`); },
  });
  assert.equal(errRes.ok, false);
  assert.ok(!errRes.summary.includes(secretKey));
});

test('Wave 5 #4: Extensions Master Toggle pauses subsystems without losing individual flags & Archive Pinning sorts pinned first', async () => {
  const { saveTavernExtensionMasterState } = await loadBundledModule('../src/core/tavern/tavernExtensionMaster.ts');
  const { getAutoQuickRepliesForTrigger } = await loadBundledModule('../src/core/tavern/tavernQuickReplies.ts');
  const { buildTavernMcpOpenAiTools } = await loadBundledModule('../src/core/tavern/tavernMcpClient.ts');
  const { setStExtensionInjectedPrompt, getActiveStExtensionPrompts, clearStExtensionPromptsFor } = await loadBundledModule('../src/core/tavern/stExtensionHost.ts');
  const { TavernStore } = await loadBundledModule('../src/core/tavern/tavernData.ts');

  const qrSets = [{
    id: 'set1',
    name: '自动集',
    enabled: true,
    items: [{ id: 'i1', label: '启动', message: '/echo hi', executeOnStartup: true }],
  }];
  const mcpServers = [{
    id: 'm1',
    name: 'RPG',
    slug: 'rpg',
    url: 'https://mcp.example.com',
    enabled: true,
    discoveredTools: [{ name: 'roll', description: 'roll', inputSchema: { type: 'object', properties: {} } }],
  }];
  setStExtensionInjectedPrompt({
    extensionId: 'ext_test',
    key: 'k1',
    content: 'injected',
    position: 'in_prompt',
    depth: 0,
    role: 'system',
  });

  saveTavernExtensionMasterState({ paused: true, pauseQuickReplies: true, pauseMcp: true, pausePlugins: true });
  try {
    assert.equal(getAutoQuickRepliesForTrigger(qrSets, undefined, 'startup').length, 0);
    assert.equal(buildTavernMcpOpenAiTools(mcpServers).length, 0);
    assert.equal(getActiveStExtensionPrompts().length, 0);
  } finally {
    saveTavernExtensionMasterState({ paused: false });
  }

  assert.equal(getAutoQuickRepliesForTrigger(qrSets, undefined, 'startup').length, 1);
  assert.equal(buildTavernMcpOpenAiTools(mcpServers).length, 1);
  assert.equal(getActiveStExtensionPrompts().length, 1);
  clearStExtensionPromptsFor('ext_test');

  // Archive Pinning
  const store = TavernStore.getInstance();
  const cardId = 'wave5_pin_test_card';
  const a1 = await store.saveChatArchiveAsync(cardId, [{ id: 'm1', role: 'user', content: 'first' }], 'save', '较早存档');
  const a2 = await store.saveChatArchiveAsync(cardId, [{ id: 'm2', role: 'user', content: 'second' }], 'save', '较新存档');
  assert.ok(a1 && a2);
  let list = await store.getChatArchivesAsync(cardId);
  assert.equal(list[0].id, a2.id);

  const pinned = await store.toggleChatArchivePinnedAsync(cardId, a1.id, true);
  assert.equal(pinned?.pinned, true);
  list = await store.getChatArchivesAsync(cardId);
  assert.equal(list[0].id, a1.id);
  assert.equal(list[0].pinned, true);
});

test('Wave 5 #5: STscript /while, /break, /message-role, /message-name & autocomplete', async () => {
  const {
    executeTavernSlashScript,
    getTavernInputAutocompleteSuggestions,
  } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const vars = { hp: '3', loops: '0' };
  const calls = [];
  const host = {
    charName: '清寒',
    userName: '旅人',
    getVariables: () => ({ ...vars }),
    updateVariables: (patch) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete vars[k];
        else vars[k] = String(v);
      }
    },
    notice: (m) => calls.push(['notice', m]),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    setMessageRole: (idx, role) => {
      calls.push(['role', idx, role]);
      return `role:${idx}:${role}`;
    },
    setMessageName: (idx, name) => {
      calls.push(['name', idx, name]);
      return `name:${idx}:${name}`;
    },
  };

  // 1. /while decrements hp down to 0
  const r1 = await executeTavernSlashScript('/while {{getvar::hp}} > 0 {: /decvar hp 1 | /incvar loops 1 :}', host);
  assert.equal(r1.handled, true);
  assert.equal(vars.hp, '0');
  assert.equal(vars.loops, '3');

  // 2. /while + /break exits early and pipes custom break value
  vars.hp = '10';
  const r2 = await executeTavernSlashScript('/while {{getvar::hp}} > 0 {: /decvar hp 1 | /if {{getvar::hp}} == 8 {: /break early_stop :} :}', host);
  assert.equal(r2.handled, true);
  assert.equal(vars.hp, '8');
  assert.equal(r2.pipe, 'early_stop');

  // 3. Infinite /while is bounded by safety cap (<= 20 iterations)
  vars.loops = '0';
  await executeTavernSlashScript('/while 1 == 1 {: /incvar loops 1 :}', host);
  assert.ok(Number(vars.loops) <= 20 && Number(vars.loops) > 0);

  // 4. /message-role & /message-name
  const r3 = await executeTavernSlashScript('/message-role id=-1 system | /message-name id=0 命运旁白', host);
  assert.equal(r3.handled, true);
  assert.deepEqual(calls.find((c) => c[0] === 'role'), ['role', -1, 'system']);
  assert.deepEqual(calls.find((c) => c[0] === 'name'), ['name', 0, '命运旁白']);
  assert.equal(r3.pipe, 'name:0:命运旁白');

  // 5. Autocomplete includes new Wave 5 commands
  const acWhile = getTavernInputAutocompleteSuggestions('/whi')?.items || [];
  assert.ok(acWhile.some((s) => s.token === '/while'));
  const acMsg = getTavernInputAutocompleteSuggestions('/message-')?.items || [];
  assert.ok(acMsg.some((s) => s.token === '/message-role'));
  assert.ok(acMsg.some((s) => s.token === '/message-name'));

  // 6. UI wiring sanity check
  const chatSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.ok(chatSrc.includes('groupTagFilter') && chatSrc.includes('toggleArchivePin'));
  const apiSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernApiTab.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8');
  assert.ok(apiSrc.includes('queryTavernApiBalance') && apiSrc.includes('TAVERN_LOGIT_BIAS_PRESETS'));
});
