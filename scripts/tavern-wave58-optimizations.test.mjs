import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { IDBFactory } from 'fake-indexeddb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const loadBundledModules = async (entries) => {
  const stdin = [
    `// instance_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    ...Object.entries(entries).map(
      ([name, rel]) => `export * as ${name} from ${JSON.stringify(path.resolve(__dirname, rel))};`,
    ),
  ].join('\n');
  const res = await build({
    stdin: { contents: stdin, resolveDir: rootDir, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'silent',
    plugins: [{
      name: 'stub-capacitor',
      setup(b) {
        b.onResolve({ filter: /^@capacitor\// }, (args) => ({ path: args.path, namespace: 'cap-stub' }));
        b.onLoad({ filter: /.*/, namespace: 'cap-stub' }, () => ({
          contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const Share = {};',
          loader: 'js',
        }));
      },
    }],
  });
  const code = res.outputFiles[0].text + `\n// inst_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
};

const createMockStorage = () => {
  const map = new Map();
  return {
    _map: map,
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
};

const readSrc = (relPath) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

// ============================================================================
// #1 & #8: SignInCodeEngine backup/restore handles sysprompt/example overrides & missing backup keys
// ============================================================================
test('Wave 58 #1/#8: SignInCodeEngine validates & restores sysprompt/example overrides and exports custom expressions', async () => {
  const storage = createMockStorage();
  const prevStorage = globalThis.localStorage;
  const prevIdb = globalThis.indexedDB;
  globalThis.localStorage = storage;
  globalThis.indexedDB = new IDBFactory();

  try {
    const { signIn } = await loadBundledModules({
      signIn: '../src/core/tavern/signInCodeEngine.ts',
    });

    assert.equal(signIn.extractTavernChatSessionCardId('ycy_tavern_chat_sysprompt_v1'), null);
    assert.equal(signIn.extractTavernChatSessionCardId('ycy_tavern_chat_example_overrides_v1'), null);
    assert.equal(signIn.extractTavernChatSessionCardId('ycy_tavern_chat_card_abc'), 'card_abc');

    storage.setItem('ycy_tavern_chat_sysprompt_v1', JSON.stringify({
      'card_abc::main': { mode: 'append', content: 'Keep responses concise.' },
    }));
    storage.setItem('ycy_tavern_chat_example_overrides_v1', JSON.stringify({
      'card_abc::main': { mode: 'replace', content: '<START>\n{{user}}: hi\n{{char}}: hello' },
    }));
    storage.setItem('ycy_tavern_custom_expressions_v1', JSON.stringify({ card_abc: { happy: 'data:image/png;base64,AA==' } }));
    storage.setItem('ycy_tavern_chat_card_abc', JSON.stringify([
      { id: 'm1', role: 'assistant', content: 'Hello there' },
    ]));

    const backupJson = await signIn.SignInCodeEngine.generateCompleteBackup('all', true);
    const parsed = JSON.parse(backupJson);
    assert.ok(parsed.snapshot.ycy_tavern_chat_sysprompt_v1, 'should export ycy_tavern_chat_sysprompt_v1');
    assert.ok(parsed.snapshot.ycy_tavern_chat_example_overrides_v1, 'should export ycy_tavern_chat_example_overrides_v1');
    assert.ok(parsed.snapshot.ycy_tavern_custom_expressions_v1, 'should export ycy_tavern_custom_expressions_v1');

    const dry = signIn.SignInCodeEngine.restoreFromCode(backupJson, { extended: true, dryRun: true });
    assert.equal(dry.success, true, `dry-run should pass, got: ${dry.message}`);

    storage.clear();
    let restored = signIn.SignInCodeEngine.restoreFromCode(backupJson, { extended: true });
    if (restored.pending) restored = await signIn.SignInCodeEngine.flushRestoredAsync(restored);
    assert.equal(restored.success, true, `restore should succeed, got: ${restored.message}`);
    assert.deepEqual(
      JSON.parse(storage.getItem('ycy_tavern_chat_sysprompt_v1')),
      { 'card_abc::main': { mode: 'append', content: 'Keep responses concise.' } },
    );
    assert.deepEqual(
      JSON.parse(storage.getItem('ycy_tavern_chat_example_overrides_v1')),
      { 'card_abc::main': { mode: 'replace', content: '<START>\n{{user}}: hi\n{{char}}: hello' } },
    );
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.indexedDB = prevIdb;
  }
});

// ============================================================================
// #2: Data Maid preserves ycy_tavern_chat_example_overrides_v1 & detects overlapping-prefix orphans
// ============================================================================
test('Wave 58 #2: Data Maid protects example overrides and detects overlapping-prefix orphaned keys', async () => {
  const storage = createMockStorage();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = storage;

  try {
    const { maid } = await loadBundledModules({
      maid: '../src/core/tavern/tavernDataMaid.ts',
    });

    storage.setItem('ycy_tavern_chat_example_overrides_v1', JSON.stringify({ 'live_card::main': { mode: 'append', content: 'ex' } }));
    storage.setItem('ycy_tavern_chat_worldbooks_deleted_card', JSON.stringify(['wb_1']));
    storage.setItem('ycy_tavern_group_opts_deleted_card', JSON.stringify({ activationStrategy: 'natural' }));
    storage.setItem('ycy_tavern_auto_backups_v1_deleted_card', JSON.stringify([{ id: 'b1' }]));
    storage.setItem('ycy_tavern_chat_worldbooks_live_card', JSON.stringify(['wb_live']));

    const report = maid.scanTavernStorageDataMaid(['live_card']);
    const keys = new Map(report.items.map((it) => [it.storageKey, it]));

    assert.equal(keys.has('ycy_tavern_chat_example_overrides_v1'), false, 'must NOT flag live global example overrides');
    assert.equal(keys.has('ycy_tavern_chat_worldbooks_live_card'), false, 'must NOT flag live card worldbooks');
    assert.equal(keys.get('ycy_tavern_chat_worldbooks_deleted_card')?.safeToDelete, true, 'must detect orphaned worldbook binding');
    assert.equal(keys.get('ycy_tavern_chat_worldbooks_deleted_card')?.cardId, 'deleted_card');
    assert.equal(keys.get('ycy_tavern_group_opts_deleted_card')?.safeToDelete, true, 'must detect orphaned group opts');
    assert.equal(keys.get('ycy_tavern_auto_backups_v1_deleted_card')?.safeToDelete, true, 'must detect orphaned v1 auto backups');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// #5 & #6: Cross-tab TavernStore hydration sync + branch memory cache sync & reset
// ============================================================================
test('Wave 58 #5/#6: TavernStore syncs cards on large-storage hydration event & branch memory cache syncs/resets cleanly', async () => {
  const storage = createMockStorage();
  const prevStorage = globalThis.localStorage;
  const prevIdb = globalThis.indexedDB;
  const prevWindow = globalThis.window;
  const prevCustomEvent = globalThis.CustomEvent;

  const listeners = new Map();
  globalThis.localStorage = storage;
  globalThis.indexedDB = new IDBFactory();
  globalThis.CustomEvent = class MockCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
  globalThis.window = {
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
    dispatchEvent: (ev) => {
      for (const fn of listeners.get(ev.type) || []) fn(ev);
      return true;
    },
  };

  try {
    const { data, large, branch } = await loadBundledModules({
      data: '../src/core/tavern/tavernData.ts',
      large: '../src/core/tavern/tavernLargeStorage.ts',
      branch: '../src/core/tavern/tavernBranchMemory.ts',
    });

    const store = data.TavernStore.getInstance();
    await store.hydrateLargeData();

    let cardsChangedCount = 0;
    globalThis.window.addEventListener(data.TAVERN_CARDS_CHANGED_EVENT, () => { cardsChangedCount += 1; });

    const remoteCard = {
      id: 'cross_tab_card_58',
      name: '跨标签新卡',
      description: 'Synced from Tab A',
      personality: '',
      scenario: '',
      firstMessage: 'Hello',
      mesExample: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const writeRes = large.writeLargeTavernValue('ycy_tavern_cards', JSON.stringify([remoteCard]));
    await writeRes.completion;

    globalThis.window.dispatchEvent(new globalThis.CustomEvent(large.TAVERN_LARGE_STORAGE_HYDRATED_EVENT, {
      detail: { keys: ['ycy_tavern_cards'] },
    }));

    assert.ok(store.getCards().some((c) => c.id === 'cross_tab_card_58'), 'TavernStore should reload cards from cross-tab hydration event');
    assert.ok(cardsChangedCount >= 1, 'should emit TAVERN_CARDS_CHANGED_EVENT');

    // #6: syncBranchMemoryCache & resetBranchMemoryCache
    const stamped = branch.stampBranchLibrary('branch_card_58', {
      version: 1,
      activeSessionId: 'ses_new',
      pinnedMemory: 'Remember this fact',
      unplacedSummary: '',
      sessions: [{ sessionId: 'ses_new', summary: 'Branch summary', previousSummary: '', summaryValid: true, recallEnabled: true, blockedMessageIds: [], enabled: true, autoSummarize: false, autoEveryMessages: 12 }],
    });
    branch.syncBranchMemoryCache('branch_card_58', stamped);
    const loaded = branch.loadBranchLibrary('branch_card_58');
    assert.equal(loaded.activeSessionId, 'ses_new');
    assert.equal(loaded.pinnedMemory, 'Remember this fact');

    branch.resetBranchMemoryCache();
    const afterReset = branch.loadBranchLibrary('branch_card_58');
    assert.equal(afterReset.pinnedMemory, '', 'resetBranchMemoryCache should clear stale memory cache');
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.indexedDB = prevIdb;
    globalThis.window = prevWindow;
    globalThis.CustomEvent = prevCustomEvent;
  }
});

// ============================================================================
// #7: Gemini native tool calling echoes functionResponse.id when non-synthetic
// ============================================================================
test('Wave 58 #7: buildGeminiGeneratePayload includes functionResponse.id for real call IDs and omits synthetic gemini_fc_* IDs', async () => {
  const { adapters } = await loadBundledModules({
    adapters: '../src/core/ai/nativeProviderAdapters.ts',
  });

  const payload = adapters.buildGeminiGeneratePayload({
    model: 'gemini-2.5-pro',
    messages: [
      { role: 'user', content: 'Roll a die and check weather' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [
          { id: 'call_real_123', type: 'function', function: { name: 'roll_die', arguments: '{"sides":20}' } },
          { id: 'gemini_fc_synthetic_1', type: 'function', function: { name: 'get_weather', arguments: '{}' } },
        ],
      },
      { role: 'tool', tool_call_id: 'call_real_123', name: 'roll_die', content: '{"value":17}' },
      { role: 'tool', tool_call_id: 'gemini_fc_synthetic_1', name: 'get_weather', content: '{"temp":22}' },
    ],
  });

  const toolTurn = payload.contents.find((c) => c.role === 'user' && c.parts.some((p) => p.functionResponse));
  assert.ok(toolTurn, 'should have user turn with functionResponse parts');
  const [firstResp, secondResp] = toolTurn.parts.map((p) => p.functionResponse);
  assert.equal(firstResp.id, 'call_real_123', 'must carry real Gemini functionCall.id in functionResponse');
  assert.equal(firstResp.name, 'roll_die');
  assert.equal('id' in secondResp, false, 'must NOT send synthetic gemini_fc_* id to Gemini');
});

// ============================================================================
// #8 (overrides overwrite) & #15 (/times respects /return + TTSManager.prepare fallback)
// ============================================================================
test('Wave 58 #8/#15: replaceTavernCardOverridesMap clears stale entries & STscript /times honors /return', async () => {
  const storage = createMockStorage();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = storage;

  try {
    const { overrides, slash } = await loadBundledModules({
      overrides: '../src/core/tavern/tavernCardOverrides.ts',
      slash: '../src/core/tavern/tavernSlashCommands.ts',
    });

    overrides.saveTavernCardOverride('stale_card', { profileId: 'prof_old' });
    overrides.saveTavernCardOverride('kept_card', { profileId: 'prof_old' });
    overrides.replaceTavernCardOverridesMap({ kept_card: { profileId: 'prof_new' } });
    const afterMap = overrides.loadTavernCardOverridesMap();
    assert.equal(afterMap.stale_card, undefined, 'overwrite replace must remove stale local card overrides');
    assert.equal(afterMap.kept_card?.profileId, 'prof_new');

    let executions = 0;
    const notices = [];
    const res = await slash.executeTavernSlashScript('/times 5 {: /echo iter | /return early_exit_value :}', {
      charName: 'Char',
      userName: 'User',
      getVariables: () => ({}),
      updateVariables: () => {},
      sendMessage: async () => {},
      insertSystemNote: async () => {},
      impersonate: async () => {},
      continueLast: async () => {},
      setHideRecent: () => {},
      notice: (msg) => { executions += 1; notices.push(msg); },
    });
    assert.equal(res.handled, true);
    assert.equal(executions, 2, 'notice fires once for /echo iter and once for standalone /times result, never 5 iterations');
    assert.equal(notices[0], 'iter');
    assert.equal(res.pipe, 'early_exit_value', '/times must preserve /return pipe value instead of overwriting it');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// #3, #4, #9, #10, #11, #12, #13, #14, #15 (TTS), #16: Structural & contract guards
// ============================================================================
test('Wave 58 #3/#4/#9/#10/#11/#12/#13/#14/#15/#16: UI, sandbox, neon theme, and bundle decoupling guards', () => {
  const sandboxSrc = readSrc('src/components/tavern/TavernSandboxFrame.tsx');
  assert.match(sandboxSrc, /const isActiveFrame = \(inViewportWindow && !collapsed\) \|\| fullscreenOpen;/);
  assert.match(sandboxSrc, /\[inViewportWindow, collapsed, fullscreenOpen, html, context\.messageId, scope, allowWrites, forbidExternalMedia, isDarkTheme\]/);
  assert.match(sandboxSrc, /const snippetTextColor = options\?\.isDarkTheme \? '#e2e8f0' : '#1e293b';/);

  const themesCss = readSrc('src/styles/themes.css');
  assert.match(themesCss, /html\[data-theme="neon"\] \[class\*="via-white"\]/);
  assert.match(themesCss, /html\[data-theme="neon"\] \[class\*="from-\[#f"\]/);
  assert.match(themesCss, /html\[data-theme="neon"\] \.tavern-novel-reader-paper/);
  assert.match(themesCss, /html\[data-theme="neon"\] \.tavern-novel-reader-sepia/);

  const storyToolsSrc = readSrc('src/components/tavern/TavernStoryToolsModals.tsx');
  assert.match(storyToolsSrc, /tavern-novel-reader-surface tavern-novel-reader-\$\{theme\}/);
  assert.match(storyToolsSrc, /document\.documentElement\.dataset\.theme === 'neon' \? 'night' : 'sepia'/);

  const samplerSrc = readSrc('src/components/tavern/TavernChatToolsModals.tsx');
  assert.match(samplerSrc, /max=\{65536\}/);
  assert.match(samplerSrc, /max=\{2000\}/);
  assert.match(samplerSrc, /<span>携带历史条数<\/span>/);
  assert.match(samplerSrc, /if \(open && !wasOpenRef\.current\)/);

  const memorySrc = readSrc('src/components/tavern/TavernMemoryModal.tsx');
  assert.match(memorySrc, /const persistAndSyncBaseline =/);
  assert.match(memorySrc, /pendingAdoptRef\.current = true/);

  const extSrc = readSrc('src/components/tavern/TavernExtensionsPanel.tsx');
  assert.match(extSrc, /Boolean\(regexDraft\) && section === 'st_regex'/);
  assert.match(extSrc, /Boolean\(editingQrDraft\) && section === 'quick_replies'/);

  const wbSrc = readSrc('src/components/tavern/TavernWorldbookManager.tsx');
  assert.match(wbSrc, /Boolean\(entryDraft\) && subTab === 'worldbook'/);
  assert.match(wbSrc, /if \(updateSelected\(\{ entries \}, exists \? '条目已更新' : '条目已创建'\)\)/);

  const chatSrc = (readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  assert.match(chatSrc, /\|\| impersonating\)\s*\?/);
  assert.doesNotMatch(chatSrc, /^import \{ DZMMApiClient \} from/m);
  assert.doesNotMatch(chatSrc, /^import \{ DRILL_DIFFICULTIES/m);
  assert.doesNotMatch(chatSrc, /^import \{ TavernMacroAutocompletePopover \} from/m);

  const cardsSrc = (readSrc('src/components/tavern/TavernCardsTab.tsx') + '\n' + readSrc('src/components/tavern/TavernCardStudioModal.tsx') + '\n' + readSrc('src/components/tavern/TavernCardStudioAdvancedSteps.tsx'));
  assert.match(cardsSrc, /确定删除换装「\$\{cName\}」（共 \$\{cnt\} 张立绘）吗/);
  assert.match(cardsSrc, /const targetCardId = editingCard\.id;/);

  const ttsSrc = readSrc('src/core/voice/ttsManager.ts');
  assert.match(ttsSrc, /const fallbackEngine: TTSEngineType \| undefined = audioUrl \? 'browser_native' : undefined;/);

  const tavernDataSrc = readSrc('src/core/tavern/tavernData.ts');
  assert.match(tavernDataSrc, /'ycy_tavern_location_map_v1'/);
  assert.match(tavernDataSrc, /'ycy_tavern_inworld_msgs_v1'/);
  assert.match(tavernDataSrc, /storageKey === 'ycy_tavern_chat_sysprompt_v1'/);
  assert.match(tavernDataSrc, /storageKey === 'ycy_tavern_chat_example_overrides_v1'/);
});
