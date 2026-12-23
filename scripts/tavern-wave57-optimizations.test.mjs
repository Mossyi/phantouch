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
          contents: 'export const Capacitor = { isNativePlatform: () => false }; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const Share = {};',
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
// #1: Async IDB-offload sync echo suppression on >40KB Worldbooks/QR/Regex/Jailbreak
// ============================================================================
test('Wave 57 #1: >40KB IDB-offload saves inside runWithoutSyncEcho never emit async sync echo mutations', async () => {
  const storage = createMockStorage();
  globalThis.localStorage = storage;
  globalThis.indexedDB = new IDBFactory();
  const dispatchedEvents = [];
  globalThis.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: (ev) => {
      dispatchedEvents.push(ev);
      return true;
    },
  };
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  };

  const { syncEvents, qr, regex, wb } = await loadBundledModules({
    syncEvents: '../src/core/tavern/tavernSyncEvents.ts',
    qr: '../src/core/tavern/tavernQuickReplies.ts',
    regex: '../src/core/tavern/tavernRegexScripts.ts',
    wb: '../src/core/tavern/tavernWorldbooks.ts',
  });

  const bigBody = 'A'.repeat(48_000);
  const wbSyncEchoObserved = [];
  globalThis.window.dispatchEvent = (ev) => {
    dispatchedEvents.push(ev);
    if (ev.type === wb.TAVERN_WORLDBOOKS_CHANGED_EVENT) {
      // Simulate TavernRemoteSync's worldbooks listener checking isSuppressingSyncEcho()
      wbSyncEchoObserved.push(syncEvents.isSuppressingSyncEcho());
    }
    return true;
  };

  syncEvents.runWithoutSyncEcho(() => {
    qr.saveTavernQuickReplySets([{
      id: 'qr_big',
      name: 'Big QR Set',
      enabled: true,
      items: [{ id: 'i1', label: 'Big', message: bigBody }],
      updatedAt: Date.now(),
    }]);
    regex.saveGlobalStRegexScripts([{
      id: 'rx_big',
      scriptName: 'Big Regex',
      findRegex: 'foo',
      replaceString: bigBody,
      trimStrings: [],
      placement: [2],
      disabled: false,
      markdownOnly: true,
      promptOnly: false,
    }]);
    wb.saveTavernWorldbooks([{
      id: 'wb_big',
      name: 'Big Worldbook',
      description: '',
      enabled: true,
      recursiveScan: false,
      scanDepth: 4,
      tokenBudget: 2048,
      entries: Array.from({ length: 6 }, (_, idx) => ({
        id: `e${idx + 1}`,
        name: `Big Entry ${idx + 1}`,
        keywords: [`big${idx + 1}`],
        content: String.fromCharCode(65 + idx).repeat(10_000),
        enabled: true,
      })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }]);
  });

  // Wait for all async IDB offload completions to fire
  await new Promise((r) => setTimeout(r, 80));

  const syncMutations = dispatchedEvents.filter((e) => e.type === syncEvents.TAVERN_SYNC_MUTATION_EVENT);
  assert.equal(syncMutations.length, 0, 'Remote >40KB restore inside runWithoutSyncEcho must emit 0 sync mutations after IDB completion');
  assert.ok(wbSyncEchoObserved.length >= 2, 'Worldbooks change event should fire for UI sync');
  assert.ok(wbSyncEchoObserved.every((suppressed) => suppressed === true), 'Every async worldbooks change event from remote restore must run with sync echo suppressed');
});

// ============================================================================
// #2: Multi-tab cross-tab IDB cache invalidation & rehydration on __idb_ts
// ============================================================================
test('Wave 57 #2: handleCrossTabLargeStorageEvent rehydrates stale >40KB hydratedCache when another tab updates IDB', async () => {
  const storage = createMockStorage();
  const idb = new IDBFactory();
  globalThis.localStorage = storage;
  globalThis.indexedDB = idb;
  const hydratedEvents = [];
  globalThis.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: (ev) => {
      hydratedEvents.push(ev);
      return true;
    },
  };
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  };

  // Load two independent instances simulating Tab A and Tab B sharing the same localStorage & IndexedDB
  const tabA = await loadBundledModules({ ls: '../src/core/tavern/tavernLargeStorage.ts' });
  const tabB = await loadBundledModules({ ls: '../src/core/tavern/tavernLargeStorage.ts' });

  const key = 'ycy_tavern_wave57_crosstab_wb';
  const v1 = JSON.stringify({ version: 1, body: '1'.repeat(45_000) });
  const v2 = JSON.stringify({ version: 2, body: '2'.repeat(45_000) });

  // Both tabs start with v1 cached
  await tabA.ls.writeLargeTavernValueAsync(key, v1);
  await tabB.ls.hydrateLargeTavernStorage();
  assert.equal(tabB.ls.readLargeTavernValue(key), v1);

  // Tab A writes >40KB v2 (updates IDB + `${key}__idb_ts`)
  await tabA.ls.writeLargeTavernValueAsync(key, v2);
  const newTs = storage.getItem(`${key}__idb_ts`);
  assert.ok(newTs, 'Tab A write must bump __idb_ts');

  // Deliver browser storage event to Tab B
  const refreshed = await tabB.ls.handleCrossTabLargeStorageEvent({
    key: `${key}__idb_ts`,
    newValue: newTs,
  });
  assert.equal(refreshed, true, 'Tab B must detect newer __idb_ts and rehydrate from IDB');
  assert.equal(tabB.ls.readLargeTavernValue(key), v2, 'Tab B must now read v2 instead of stale v1');
  assert.ok(hydratedEvents.some((e) => e.type === tabB.ls.TAVERN_LARGE_STORAGE_HYDRATED_EVENT), 'Tab B must broadcast TAVERN_LARGE_STORAGE_HYDRATED_EVENT');
});

// ============================================================================
// #5: Streaming TTS shared in-flight abort isolation & cache key / stop alignment
// ============================================================================
test('Wave 57 #5: Cancelling overlapping prefetch does not abort a live joined TTS playback caller', async () => {
  globalThis.localStorage = createMockStorage();
  const { tts } = await loadBundledModules({
    tts: '../src/core/tavern/tavernCustomTts.ts',
  });

  let fetchCalls = 0;
  let resolveFirstFetch;
  globalThis.fetch = (_url, init) => {
    fetchCalls += 1;
    const callIdx = fetchCalls;
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
      init?.signal?.addEventListener('abort', onAbort, { once: true });
      if (callIdx === 1) {
        resolveFirstFetch = () => {
          init?.signal?.removeEventListener('abort', onAbort);
          resolve(new Response(new Uint8Array([1, 2, 3, 4]), {
            status: 200,
            headers: { 'content-type': 'audio/mpeg' },
          }));
        };
      } else {
        resolve(new Response(new Uint8Array([5, 6, 7, 8]), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        }));
      }
    });
  };

  const cfg = {
    ...tts.DEFAULT_TAVERN_CUSTOM_TTS_CONFIG,
    provider: 'openai',
    baseUrl: 'https://tts.example/v1',
    apiKey: 'sk-test',
    model: 'tts-1',
    voiceId: 'alloy',
  };

  const prefetchCtrl = new AbortController();
  const playbackCtrl = new AbortController();

  const pPrefetch = tts.synthesizeCustomTtsBlob('测试同一句语音', cfg, prefetchCtrl.signal);
  const pPlayback = tts.synthesizeCustomTtsBlob('测试同一句语音', cfg, playbackCtrl.signal);

  // Abort prefetch while playback is still waiting on the shared in-flight job!
  prefetchCtrl.abort();
  assert.equal(fetchCalls, 1, 'Shared in-flight job should deduplicate fetch calls');

  // Now complete the underlying fetch — playback must still succeed because activeWaiters > 0 kept controller alive!
  resolveFirstFetch();
  const [prefetchRes, playbackRes] = await Promise.all([pPrefetch, pPlayback]);
  assert.equal(prefetchRes, null, 'Aborted prefetch returns null');
  assert.ok(playbackRes instanceof Blob && playbackRes.size === 4, 'Live playback caller must receive synthesized Blob despite prefetch abort');

  // Structural check for TavernChatTab streaming TTS cache key alignment & abort mute
  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes('resolveCardEffectiveCustomTtsConfig(\n          activeCard.id,\n          resolveCustomTtsConfigForSpeaker(turnCustomTts, activeCard.id, activeCard.name),'));
  assert.ok(chatSrc.includes('if (streamingSpeechEnabledInTurn && typeof stopAllTavernTts === \'function\')'));
});

// ============================================================================
// #6: TavernBranchLibrary >40KB IDB offload avoids bloating 5MB localStorage
// ============================================================================
test('Wave 57 #6: saveBranchLibraryAsync offloads >40KB library to IDB without writing full blob to localStorage', async () => {
  const storage = createMockStorage();
  globalThis.localStorage = storage;
  globalThis.indexedDB = new IDBFactory();

  const { branch } = await loadBundledModules({
    branch: '../src/core/tavern/tavernBranchMemory.ts',
  });

  const cardId = 'card_wave57_branch';
  const bigLib = {
    version: 1,
    activeSessionId: 'main',
    pinnedMemory: '核心记忆',
    unplacedSummary: '',
    sessions: Array.from({ length: 10 }, (_, idx) => ({
      sessionId: idx === 0 ? 'main' : `branch_${idx}`,
      summary: `分支${idx}_` + 'S'.repeat(5_000),
      previousSummary: '',
      summaryValid: true,
      staleSummary: '',
      recallEnabled: true,
      blockedMessageIds: [],
      enabled: true,
      autoSummarize: true,
      autoEveryMessages: 16,
    })),
  };

  const ok = await branch.saveBranchLibraryAsync(cardId, bigLib);
  assert.equal(ok, true, 'Oversized branch library should persist cleanly to IDB');
  assert.equal(storage.getItem(`ycy_tavern_branch_library_${cardId}`), null, '>40KB branch library must not bloat localStorage');
  assert.ok(storage.getItem(`ycy_tavern_memory_${cardId}`), 'Tiny projected memory key should still be mirrored');

  const syncLoaded = branch.loadBranchLibrary(cardId, null, []);
  assert.equal(syncLoaded.sessions.length, 10, 'Synchronous loadBranchLibrary must read back latest memory cache');
  const asyncLoaded = await branch.loadBranchLibraryAsync(cardId, null, []);
  assert.equal(asyncLoaded.sessions.length, 10, 'Async loadBranchLibraryAsync must read back full IDB record');
});

// ============================================================================
// #7 & #14: Hot-path Set/WeakSet perf + nested {{comment::... {{char}} ...}} macro stripping
// ============================================================================
test('Wave 57 #7 & #14: Nested {{comment::...}} macros strip cleanly without garbage leak & WeakSet/Set optimizations exist', async () => {
  const { macros } = await loadBundledModules({
    macros: '../src/core/tavern/tavernMacros.ts',
  });

  const out1 = macros.expandTavernMacros(
    '开头{{comment::外层注释 {{char}} 与 {{user}} 均应彻底剥离}}结尾',
    { char: '莲', user: '旅人' },
  );
  assert.equal(out1, '开头结尾', 'Nested {{comment::... {{char}} ...}} must be stripped cleanly with balanced braces');

  const out2 = macros.expandTavernMacros(
    'A{{comment:单冒号嵌套 {{random::1::2}} 尾巴}}B',
    { char: '莲', user: '旅人' },
  );
  assert.equal(out2, 'AB', 'Single-colon nested {{comment:...}} must also strip cleanly');

  const wbSrc = readSrc('src/core/tavern/tavernWorldbooks.ts');
  assert.ok(wbSrc.includes('const seenEntryIds = new Set<string>();'));
  assert.ok(wbSrc.includes('const normalizedWorldbooksSet = new WeakSet'));
  assert.ok(wbSrc.includes('const bookById = new Map(books.map'));

  const jbSrc = readSrc('src/core/tavern/tavernJailbreak.ts');
  assert.ok(jbSrc.includes('const normalizedJailbreakConfigSet = new WeakSet'));
  assert.ok(jbSrc.includes('ensureNormalizedJailbreakConfig'));
});

// ============================================================================
// #3, #4, #8, #9, #10, #11, #12, #13, #15, #16: UI, Mobile, Exports & Bundle Contracts
// ============================================================================
test('Wave 57 #3/#4/#8/#9/#10/#11/#12/#13/#15/#16: Bundle decoupling, native exports, mobile UX, confirms & dirty guards', () => {
  // #8: deviceManager & edgingEngine no longer statically import bountyQuestEngine
  const devSrc = readSrc('src/core/deviceManager.ts');
  assert.equal(/^import\s+.*bountyQuestEngine/m.test(devSrc), false, 'deviceManager must not statically import bountyQuestEngine');
  const edgeSrc = readSrc('src/core/discipline/edgingEngine.ts');
  assert.equal(/^import\s+.*bountyQuestEngine/m.test(edgeSrc), false, 'edgingEngine must not statically import bountyQuestEngine');

  // #13: tavernCostumes no longer statically imports zipAndPngUtils; TavernChatTab decouples 6 cold utilities
  const costumeSrc = readSrc('src/core/tavern/tavernCostumes.ts');
  assert.equal(/^import\s+.*zipAndPngUtils/m.test(costumeSrc), false, 'tavernCostumes must dynamically import zipAndPngUtils');
  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  const staticImports = chatSrc.split(/\r?\n/).filter((l) => /^\s*import\s+(?!type\b)/.test(l));
  for (const modName of ['tavernCacheAudit', 'tavernDiagnostics', 'tavernMacroDiagnostics', 'tavernCardRevisions', 'tavernAlternateDescriptions', 'tavernRecentChats']) {
    assert.equal(staticImports.some((l) => l.includes(modName)), false, `TavernChatTab must not statically import ${modName}`);
  }

  // #3: Quick menu sheet fullscreen-aware height & single backdrop
  const qmSrc = readSrc('src/components/tavern/TavernChatQuickMenuSheet.tsx');
  assert.ok(qmSrc.includes('popupMaxHeightClass?: string;'));
  assert.ok(chatSrc.includes('popupMaxHeightClass={tavernFullscreen'));
  assert.equal(qmSrc.includes('fixed inset-0 z-[35] bg-black/10'), false, 'Duplicate backdrop in TavernChatQuickMenuSheet must be removed');

  // #4: Native exports via exportTextFileWithResult & exportImageDataUrlWithResult
  const exportSrc = readSrc('src/core/ui/exportFile.ts');
  assert.ok(exportSrc.includes('export async function exportImageDataUrlWithResult('));
  const wbMgrSrc = (readSrc('src/components/tavern/TavernWorldbookManager.tsx') + '\n' + readSrc('src/components/tavern/TavernWorldbookEntryEditor.tsx'));
  assert.ok(wbMgrSrc.includes("exportTextFileWithResult(fileName, md"));
  assert.ok(wbMgrSrc.includes("exportTextFileWithResult(fileName, csv"));
  const v3Src = readSrc('src/components/tavern/TavernV3AssetsModal.tsx');
  assert.ok(v3Src.includes('exportImageDataUrlWithResult(fileName, url)'));

  // #9: Regen/Continue auto-scroll & floating pill
  assert.ok(chatSrc.includes('const isStreamingActive = isLoading || Boolean(regeneratingMessageId) || Boolean(continuingMessageId);'));
  assert.ok(chatSrc.includes('isLoadingRef.current || Boolean(requestControllerRef.current)'));

  // #10: 4 destructive confirmation guards
  assert.ok(chatSrc.includes('确定永久删除该防误删恢复快照吗'));
  assert.ok(chatSrc.includes('条译文缓存吗'));
  assert.ok(chatSrc.includes('确定清空当前角色的全部输入历史记录吗'));
  assert.ok((chatSrc + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')).includes('确定清空本会话全部临时提示词注入'));

  // #11: Dirty guards & useOverlayBack on Notepad/Insert/CardTheme/ExtensionsPanel/PlayerPresets
  const toolsModalsSrc = readSrc('src/components/tavern/TavernChatToolsModals.tsx') + '\n' + readSrc('src/components/tavern/TavernVisualToolsModals.tsx') + '\n' + readSrc('src/components/tavern/TavernReferenceModals.tsx');
  assert.ok(toolsModalsSrc.includes('剧情便签本有未保存的修改'));
  assert.ok(toolsModalsSrc.includes('待插入的消息正文尚未提交'));
  assert.ok(toolsModalsSrc.includes('角色专属主题与 CSS 有未保存修改'));
  const extPanelSrc = readSrc('src/components/tavern/TavernExtensionsPanel.tsx');
  assert.ok(extPanelSrc.includes('openRegexDraftSafely'));
  assert.ok(extPanelSrc.includes('openQrDraftSafely'));
  assert.ok(extPanelSrc.includes("useOverlayBack(() => { openRegexDraftSafely(null); }, Boolean(regexDraft) && section === 'st_regex')"));
  const presetsSrc = readSrc('src/components/tavern/TavernPlayerPresetsTab.tsx');
  assert.ok(presetsSrc.includes('normArr(draft.boundCardIds) !== normArr(existing.boundCardIds)'));

  // #12: Safe area, modal overflow, keepalive toast gate
  assert.ok(chatSrc.includes('{isActiveTab && featureNotice && typeof document !== \'undefined\' && createPortal('));
  assert.ok((chatSrc + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')).includes('max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-md overflow-y-auto'));

  // #15: Jailbreak undo/redo draft sync, pure vector updater, imageConfig dirty bar
  const jbEdSrc = readSrc('src/components/tavern/TavernJailbreakEditor.tsx');
  assert.ok(jbEdSrc.includes('restoredPrevPreset.stopStrings'));
  assert.ok(jbEdSrc.includes('restoredNextPreset.stopStrings'));
  const vecSecSrc = readSrc('src/components/tavern/TavernExtensionsVectorSection.tsx');
  assert.ok(vecSecSrc.includes('const nextBaseUrl = e.target.value;'));
  const apiSrc = (readSrc('src/components/tavern/TavernApiTab.tsx') + '\n' + readSrc('src/components/tavern/TavernApiAdvancedModelSection.tsx'));
  assert.ok(apiSrc.includes("(activeSection === 'image' && isImageDirty)"));

  // #16: SlashDialog z-[135], floorJump click-outside + backStack, CommandPalette arrow keys
  const archModalsSrc = readSrc('src/components/tavern/TavernChatArchiveModals.tsx');
  assert.ok(archModalsSrc.includes('z-[135]'));
  assert.ok(chatSrc.includes('useOverlayBack(() => setShowFloorJumpPopover(false), showFloorJumpPopover)'));
  const storyModalsSrc = readSrc('src/components/tavern/TavernStoryToolsModals.tsx');
  assert.ok(storyModalsSrc.includes("e.key === 'ArrowDown'"));
  assert.ok(storyModalsSrc.includes("e.key === 'ArrowUp'"));
  assert.ok(storyModalsSrc.includes('aria-activedescendant={activeItemId}'));
});
