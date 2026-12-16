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
  const stdin = Object.entries(entries)
    .map(([name, rel]) => `export * as ${name} from ${JSON.stringify(path.resolve(__dirname, rel))};`)
    .join('\n');
  const res = await build({
    stdin: { contents: stdin, resolveDir: rootDir, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'silent',
    external: ['@capacitor/*'],
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
};

const createMockStorage = ({ quotaLimitChars = Infinity } = {}) => {
  const map = new Map();
  let usedChars = 0;
  const recompute = () => {
    usedChars = 0;
    for (const [k, v] of map.entries()) usedChars += k.length + v.length;
  };
  return {
    _map: map,
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      const str = String(v);
      const prevLen = map.has(k) ? k.length + map.get(k).length : 0;
      const nextUsed = usedChars - prevLen + k.length + str.length;
      if (nextUsed > quotaLimitChars) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(k, str);
      recompute();
    },
    removeItem: (k) => {
      map.delete(k);
      recompute();
    },
    clear: () => {
      map.clear();
      usedChars = 0;
    },
  };
};

const readSrc = (relPath) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

// ============================================================================
// #1: tavernLargeStorage stale-mirror reversion, <40KB quota offload, backups
// ============================================================================
test('Wave 56 #1: >40KB write after <40KB mirror never reverts on immediate read & <40KB quota falls through to IDB', async () => {
  const storage = createMockStorage();
  globalThis.localStorage = storage;
  globalThis.indexedDB = new IDBFactory();
  globalThis.window = { dispatchEvent: () => true };
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  };

  const { largeStorage, backups } = await loadBundledModules({
    largeStorage: '../src/core/tavern/tavernLargeStorage.ts',
    backups: '../src/core/tavern/tavernChatBackups.ts',
  });

  // Scenario A: existing <40KB localStorage mirror written externally, then >40KB value written via writeLargeTavernValue
  const key = 'ycy_tavern_wave56_mirror_test';
  const smallOld = JSON.stringify({ v: 1, text: 'old-small-mirror' });
  storage.setItem(key, smallOld);
  assert.equal(storage.getItem(key), smallOld);

  const bigNew = JSON.stringify({ v: 2, text: 'X'.repeat(45_000) });
  const writeRes = largeStorage.writeLargeTavernValue(key, bigNew);
  assert.equal(writeRes.offloadedToIdb, true, '>40KB write should offload to IDB');
  // Immediate synchronous read BEFORE IDB transaction finishes must NOT revert to stale <40KB mirror!
  const immediateRead = largeStorage.readLargeTavernValue(key);
  assert.equal(immediateRead, bigNew, 'immediate readLargeTavernValue must return new >40KB payload, not stale <40KB mirror');

  // Wait for IDB completion
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(largeStorage.readLargeTavernValue(key), bigNew);

  // Scenario B: saveTavernAutoBackup accepts >40KB backup offloaded to IDB
  const bigMessages = [
    { id: 'm1', role: 'user', content: 'A'.repeat(25_000), timestamp: Date.now() },
    { id: 'm2', role: 'assistant', content: 'B'.repeat(25_000), timestamp: Date.now() },
  ];
  const backupEntry = backups.saveTavernAutoBackup('card_wave56', '测试角色', bigMessages, '手动测试大备份');
  assert.ok(backupEntry && backupEntry.id, 'saveTavernAutoBackup must succeed when >40KB backup offloads to IDB');
  const loadedBackups = backups.loadTavernAutoBackups('card_wave56');
  assert.equal(loadedBackups.length, 1);
  assert.equal(loadedBackups[0].cardId, 'card_wave56');

  // Scenario C: <40KB write when localStorage quota is completely full offloads to IDB cleanly
  await new Promise((r) => setTimeout(r, 40));
  const tinyStorage = createMockStorage({ quotaLimitChars: 120 });
  globalThis.localStorage = tinyStorage;
  globalThis.indexedDB = new IDBFactory();
  const freshMod = await loadBundledModules({
    largeStorage: '../src/core/tavern/tavernLargeStorage.ts',
  });
  tinyStorage.setItem('ycy_tavern_tiny_key', '{"old":1}');
  const mediumPayload = JSON.stringify({ data: 'M'.repeat(200) });
  const resTiny = freshMod.largeStorage.writeLargeTavernValue('ycy_tavern_tiny_key', mediumPayload);
  assert.equal(resTiny.offloadedToIdb, true, '<40KB write hitting quota must fall through to IDB offload');
  assert.equal(freshMod.largeStorage.readLargeTavernValue('ycy_tavern_tiny_key'), mediumPayload);
});

// ============================================================================
// #2: Eliminate double injection of dataBank / lorebookInjected / aiActionRequest
// ============================================================================
test('Wave 56 #2: dataBankResult, lorebookInjected, and aiActionRequest are injected once at @D1/@D2, not duplicated in system slots', () => {
  const src = readSrc('src/components/tavern/TavernChatTab.tsx');
  // worldbookSlotText must not include dataBankResult.context
  const wbSlotMatch = src.match(/const worldbookSlotText = \[[\s\S]*?\]\.filter\(Boolean\)\.join/);
  assert.ok(wbSlotMatch, 'worldbookSlotText block must exist');
  assert.equal(wbSlotMatch[0].includes('dataBankResult.context'), false, 'worldbookSlotText must not duplicate dataBankResult.context');

  // markerSlots.extra_system must not include lorebookInjected or aiActionRequest?.instruction
  const extraSystemMatches = [...src.matchAll(/extra_system:\s*\[[\s\S]*?\]\.filter\(Boolean\)\.join\('\\n\\n'\)/g)];
  assert.ok(extraSystemMatches.length >= 2, 'Expected both DZMM and Jailbreak markerSlots.extra_system blocks');
  for (const m of extraSystemMatches) {
    assert.equal(m[0].includes('lorebookInjected'), false, 'extra_system must not duplicate lorebookInjected');
    assert.equal(m[0].includes('aiActionRequest?.instruction'), false, 'extra_system must not duplicate aiActionRequest');
  }

  // Depth entries for all 3 volatile blocks must remain intact
  assert.ok(src.includes("id: 'volatile_databank_rag_d2'"), 'volatile_databank_rag_d2 depth entry must exist');
  assert.ok(src.includes("id: 'volatile_hardware_lorebook_d1'"), 'volatile_hardware_lorebook_d1 depth entry must exist');
  assert.ok(src.includes("id: 'volatile_ai_action_d1'"), 'volatile_ai_action_d1 depth entry must exist');
});

// ============================================================================
// #3: Native Anthropic & Gemini tool calling + thinking replay + loop invariants
// ============================================================================
test('Wave 56 #3: Anthropic thinking/redacted_thinking replay, Gemini thoughtSignature & google_search suppression, and llmClient loop guards', async () => {
  const { adapters } = await loadBundledModules({
    adapters: '../src/core/ai/nativeProviderAdapters.ts',
  });

  // 1) Anthropic non-streaming parse via callOrStreamAnthropicAPI preserves thinking+signature & redacted_thinking blocks
  globalThis.fetch = async () => new Response(JSON.stringify({
    content: [
      { type: 'thinking', thinking: 'internal reasoning', signature: 'sig_abc_123' },
      { type: 'redacted_thinking', data: 'opaque_blob_xyz' },
      { type: 'text', text: 'Let me check.' },
      { type: 'tool_use', id: 'toolu_1', name: 'roll_dice', input: { expression: '1d20' } },
    ],
    usage: { input_tokens: 100, output_tokens: 40 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });

  const parsedAnthropic = await adapters.callOrStreamAnthropicAPI({
    baseUrl: 'https://api.anthropic.com/v1',
    apiKey: 'sk-ant-test',
    model: 'claude-3-7-sonnet',
    systemPrompt: 'sys',
    messages: [{ role: 'user', content: 'Roll a die' }],
  });
  assert.equal(parsedAnthropic.anthropicThinkingBlocks?.length, 2);
  assert.equal(parsedAnthropic.anthropicThinkingBlocks[0].signature, 'sig_abc_123');
  assert.equal(parsedAnthropic.anthropicThinkingBlocks[1].type, 'redacted_thinking');
  assert.equal(parsedAnthropic.toolCalls.length, 1);

  // 2) Anthropic payload builder replays thinking blocks BEFORE tool_use
  const anthropicPayload = adapters.buildAnthropicMessagesPayload({
    model: 'claude-3-7-sonnet',
    systemPrompt: 'sys',
    messages: [
      { role: 'user', content: 'Roll a die' },
      {
        role: 'assistant',
        content: 'Let me check.',
        _anthropicThinkingBlocks: parsedAnthropic.anthropicThinkingBlocks,
        tool_calls: [{ id: 'toolu_1', type: 'function', function: { name: 'roll_dice', arguments: '{"expression":"1d20"}' } }],
      },
      { role: 'tool', tool_call_id: 'toolu_1', name: 'roll_dice', content: '18' },
    ],
    tools: [{ type: 'function', function: { name: 'roll_dice', description: 'roll', parameters: { type: 'object', properties: {} } } }],
  });
  const assistantTurn = anthropicPayload.messages.find((m) => m.role === 'assistant');
  assert.ok(Array.isArray(assistantTurn.content));
  assert.equal(assistantTurn.content[0].type, 'thinking');
  assert.equal(assistantTurn.content[0].signature, 'sig_abc_123');
  assert.equal(assistantTurn.content[1].type, 'redacted_thinking');
  assert.equal(assistantTurn.content[2].type, 'text');
  assert.equal(assistantTurn.content[3].type, 'tool_use');

  // 3) Gemini payload builder replays thoughtSignature on functionCall and suppresses google_search when tools exist
  const geminiPayload = adapters.buildGeminiGeneratePayload({
    model: 'gemini-2.5-pro',
    systemPrompt: 'sys',
    messages: [
      { role: 'user', content: 'Check status' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [{
          id: 'call_gem_1',
          type: 'function',
          thoughtSignature: 'tsig_gemini_999',
          function: { name: 'get_variable', arguments: '{"key":"hp"}' },
        }],
      },
      { role: 'tool', tool_call_id: 'call_gem_1', name: 'get_variable', content: '100' },
    ],
    tools: [{ type: 'function', function: { name: 'get_variable', description: 'get var', parameters: { type: 'object', properties: {} } } }],
    enableWebSearch: true,
  });
  assert.equal(geminiPayload.tools.some((t) => 'google_search' in t), false, 'google_search must be suppressed when functionDeclarations are present');
  assert.equal(geminiPayload.tools.some((t) => 'functionDeclarations' in t), true);
  const modelTurn = geminiPayload.contents.find((c) => c.role === 'model');
  assert.equal(modelTurn.parts[0].thoughtSignature, 'tsig_gemini_999', 'Gemini functionCall part must replay thoughtSignature');

  // 4) llmClient.ts native loop invariants
  const llmSrc = readSrc('src/core/ai/llmClient.ts');
  assert.ok(llmSrc.includes('const maxNativeLoops = nativeCombinedTools.length > 0'));
  assert.ok(llmSrc.includes('const normalizedNative = normalizeLlmToolCalls(rawNativeCalls, 5);'));
  assert.ok(llmSrc.includes("normalizedNative.calls.some((call) => call.name === 'emergency_stop'"));
  assert.ok(llmSrc.includes('const roundStripPrefill = loop === 0 ? nativeStripPrefill : undefined;'));
  assert.ok(llmSrc.includes('_anthropicThinkingBlocks: nativeResult.anthropicThinkingBlocks'));
});

// ============================================================================
// #4, #5, #7, #8, #11: Keepalive scroll, groupAutoMode, backStack, dirty guards, rAF
// ============================================================================
test('Wave 56 #4/#5/#7/#8/#11: Keepalive scroll/virtualizer, groupAutoMode, backStack hotkeys, dirty baselines & rAF flush', () => {
  const virtSrc = readSrc('src/components/tavern/TavernVirtualizedMessageList.tsx');
  assert.ok(virtSrc.includes('if (container.clientHeight === 0 || container.offsetParent === null) return;'));

  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  // #4 keepalive scroll guards
  assert.ok(chatSrc.includes('const lastDistanceFromBottomRef = useRef(0);'));
  assert.ok(chatSrc.includes('if (container.clientHeight === 0 || container.offsetParent === null) return;'));
  // #5 groupAutoMode gated by isActiveTab & !document.hidden, stopped on abort/error
  assert.ok(chatSrc.includes('if (!isActiveTab || !groupAutoMode || !isGroupScene || isLoading || regeneratingMessageId || continuingMessageId) return;'));
  assert.ok(chatSrc.includes("if (typeof document !== 'undefined' && document.hidden) return;"));
  assert.ok(chatSrc.includes('setGroupAutoMode(false);'));
  // #7 backStack overlay guard for global hotkeys
  assert.ok(chatSrc.includes("import { backStack } from '../../core/platform/overlayBack';"));
  assert.ok(chatSrc.includes("backStack.kinds().includes('overlay')"));
  // #8 normalized edit close guard
  assert.ok(chatSrc.includes("origMsg.role === 'user' ? unwrapTavernOocMessage(origMsg.content, origMsg.isOOC) : immersiveBodyText(origMsg.content)"));
  // #11 rAF flush isAlive guard + DZMM scene rAF
  assert.ok(chatSrc.includes('if (isAlive()) onFrame(finalPending);'));
  assert.ok(chatSrc.includes("const dzmmSceneForwarder = extras?.onTextDelta && typeof createRafStreamForwarder === 'function'"));

  // #8 TavernMemoryModal updates initialDraftSnapshotRef on save
  const memSrc = readSrc('src/components/tavern/TavernMemoryModal.tsx');
  assert.ok(memSrc.includes('initialDraftSnapshotRef.current = JSON.stringify(saved);'));
});

// ============================================================================
// #6, #9, #13, #14: Z-index, TavernApiTab dirty bar, Perf, Mobile Group & WB Flush
// ============================================================================
test('Wave 56 #6/#9/#13/#14: Modal z-index, TavernApiTab dirty bar/snapshots, Studio/NPC/QR perf, mobile group modal & WB meta flush', () => {
  const varsSrc = readSrc('src/components/tavern/TavernVariablesModal.tsx');
  assert.ok(varsSrc.includes('z-[125]'), 'TavernVariablesModal must use z-[125]');

  const v3Src = readSrc('src/components/tavern/TavernV3AssetsModal.tsx');
  assert.ok(v3Src.includes('z-[125]'), 'TavernV3AssetsModal must use z-[125]');
  assert.ok(v3Src.includes('useOverlayBack(onClose, open)'), 'TavernV3AssetsModal must register useOverlayBack');

  const apiSrc = readSrc('src/components/tavern/TavernApiTab.tsx');
  assert.ok(apiSrc.includes("((activeSection === 'generation' || activeSection === 'appearance') && isGenDirty)"), 'TavernApiTab dirty bar must cover appearance section');
  assert.ok(apiSrc.includes('setPersistedModelSnapshot(JSON.stringify(savedAfterProfile));'), 'Profile apply/save must sync persistedModelSnapshot');
  assert.ok(apiSrc.includes('customHeadersText.trim() !== baselineHeaders.trim()'), 'isModelDirty must include customHeadersText');

  const cardsSrc = readSrc('src/components/tavern/TavernCardsTab.tsx');
  assert.ok(cardsSrc.includes('const serializeCardForDirtyCheck = (card: TavernCharacterCard): string =>'), 'TavernCardsTab must use lightweight media-fingerprinted dirty check');
  assert.ok(cardsSrc.includes('const isStudioDirty = useMemo('), 'isStudioDirty must be memoized');

  const msgItemSrc = readSrc('src/components/tavern/TavernMessageItem.tsx');
  assert.ok(msgItemSrc.includes('prev.messageSpeaker.id !== next.messageSpeaker.id'), 'TavernMessageItem memo comparator must compare messageSpeaker by value');

  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes('const liveInput = inputRef.current?.value ?? input;'), 'handleQuickReplyClick must read latest inputRef');
  assert.ok(chatSrc.includes('msgHandlersRef.current.onTriggerInlineQr(target, label)'), 'onTriggerInlineQr must be routed via msgHandlersRef');

  const groupSrc = readSrc('src/components/tavern/TavernGroupChatModal.tsx');
  const settingsIdx = groupSrc.indexOf('Auto-Mode Delay');
  const overflowIdx = groupSrc.indexOf('overflow-y-auto');
  assert.ok(overflowIdx > 0 && settingsIdx > overflowIdx, 'Group settings must reside inside the scrollable body');

  const wbSrc = readSrc('src/components/tavern/TavernWorldbookManager.tsx');
  assert.ok(wbSrc.includes('flushBookMetaDraftRef'), 'TavernWorldbookManager must flush meta draft on switch & unmount');
});

// ============================================================================
// #10: Lazy-load tavern-sync-ext & tavern-workshop off TavernView
// ============================================================================
test('Wave 56 #10: TavernChatTab has zero static runtime imports of tavern-sync-ext or tavern-workshop modules', async () => {
  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  const staticImportLines = chatSrc
    .split(/\r?\n/)
    .filter((line) => /^\s*import\s+(?!type\b)/.test(line));

  const forbiddenSyncExt = /(stExtensionHost|tavernMcpClient|tavernVectorMemory|tavernDataBank|tavernToolCalling)/;
  const forbiddenWorkshop = /(tavernWorkshopRuntime|tavernWorldClock|tavernSwipeCompare|tavernDirectorStage|tavernPlotOracle|tavernWritingAnalytics|tavernInventory|tavernClueBoard|tavernWordBan|tavernNarrativeStyle|tavernArcBeats|tavernLocationMap|tavernWardrobe|tavernSpeechStyle|tavernFactions|tavernStatusEffects|tavernInWorldMessages|tavernContractsLedger|tavernPsychProfile|tavernMilestones|tavernOutputBlueprint|tavernCharacterStats|tavernGroupRelations|tavernPhraseSnippets|tavernStoryChoices|tavernDiceTray|tavernQuoteCard|tavernSlopInspector|tavernCostEstimator|tavernThemeGenerator)/;

  for (const line of staticImportLines) {
    assert.equal(forbiddenSyncExt.test(line), false, `Forbidden static sync-ext import in TavernChatTab: ${line}`);
    assert.equal(forbiddenWorkshop.test(line), false, `Forbidden static workshop import in TavernChatTab: ${line}`);
  }

  // Verify tavernWorkshopRuntime skips reading unset keys
  let getItemCount = 0;
  globalThis.localStorage = {
    getItem: () => { getItemCount += 1; return null; },
    setItem: () => {},
    removeItem: () => {},
  };
  const { ws } = await loadBundledModules({
    ws: '../src/core/tavern/tavernWorkshopRuntime.ts',
  });
  const res = ws.buildWorkshopDepthEntriesRuntime('card_empty', '莲', '旅人', {
    includeAutoTickPreview: true,
    includeStageCue: true,
    directorStageCue: { instruction: '加强氛围', sticky: false },
  });
  assert.equal(res.entries.length, 1, 'Only director stage cue should be produced when no storage keys exist');
  assert.equal(res.entries[0].id, 'tavern_director_stage_cue');
  assert.equal(res.shouldClearOneShotCue, true);
  assert.ok(getItemCount > 0, 'Presence check ran cleanly without JSON.parse');
});

// ============================================================================
// #12: Vector Memory IDB v2 index, Float32Array persistence & stats
// ============================================================================
test('Wave 56 #12: tavernVectorMemory v2 IDB uses by_cardId index, Float32Array persistence, accurate stats & scoped clear', async () => {
  globalThis.localStorage = createMockStorage();
  globalThis.indexedDB = new IDBFactory();

  const { vec } = await loadBundledModules({
    vec: '../src/core/tavern/tavernVectorMemory.ts',
  });

  // Mock fetch returning deterministic 4D embedding vectors as real Response
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const inputs = Array.isArray(body.input) ? body.input : [body.input];
    return new Response(JSON.stringify({
      data: inputs.map((text, idx) => ({
        index: idx,
        embedding: text.includes('海盗') ? [0.9, 0.1, 0.0, 0.0] : [0.0, 0.9, 0.1, 0.0],
      })),
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const cfg = {
    ...vec.DEFAULT_TAVERN_VECTOR_CONFIG,
    enabled: true,
    provider: 'openai_compatible',
    baseUrl: 'https://embed.example/v1',
    apiKey: 'sk-test',
    model: 'text-embedding-3-small',
    minScore: 0.1,
    protectRecent: 0,
  };

  const msgsA = [
    { id: 'a1', role: 'user', content: '海盗船长把古老藏宝图藏在灯塔地窖里。', timestamp: 1000 },
  ];
  const msgsB = [
    { id: 'b1', role: 'user', content: '银月城图书馆珍藏着星象仪图纸。', timestamp: 2000 },
  ];

  await vec.recallSemanticTavernHistory('card_A', msgsA, '海盗藏宝图在哪里？', { config: cfg });
  await vec.recallSemanticTavernHistory('card_B', msgsB, '图书馆星象仪', { config: cfg });

  const statsBeforeA = await vec.getTavernVectorIndexStats('card_A');
  assert.equal(statsBeforeA.totalEntries, 2, 'Both cards vectors must be stored');
  assert.equal(statsBeforeA.cardEntries, 1, 'card_A should have 1 vector');
  assert.ok(statsBeforeA.approxBytes >= 2 * (4 * 4 + 128), `approxBytes should reflect Float32Array byte length, got ${statsBeforeA.approxBytes}`);

  // Scoped clear via by_cardId index must remove ONLY card_A
  await vec.clearTavernVectorIndex('card_A');
  const statsAfterA = await vec.getTavernVectorIndexStats('card_A');
  const statsAfterB = await vec.getTavernVectorIndexStats('card_B');
  assert.equal(statsAfterA.totalEntries, 1, 'Only card_A should be cleared');
  assert.equal(statsAfterA.cardEntries, 0);
  assert.equal(statsAfterB.cardEntries, 1);

  // Verify v2 schema indexes exist on the IDB object store
  const db = await new Promise((resolve, reject) => {
    const req = globalThis.indexedDB.open('ycy_tavern_vector_memory_db', 2);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const tx = db.transaction('embeddings', 'readonly');
  const store = tx.objectStore('embeddings');
  assert.ok(store.indexNames.contains('by_cardId'), 'vectors store must have by_cardId index');
  assert.ok(store.indexNames.contains('by_updatedAt'), 'vectors store must have by_updatedAt index');
  const all = await new Promise((resolve) => {
    const r = store.getAll();
    r.onsuccess = () => resolve(r.result);
  });
  assert.ok(all[0].vector instanceof Float32Array, 'Stored vector must be compact Float32Array');
  db.close();
});
