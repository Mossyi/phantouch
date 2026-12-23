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

const createMockStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
};

const createMockIndexedDb = ({ failWrite = false } = {}) => {
  const stores = new Map();
  const makeReq = (value) => {
    const req = { result: value, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => req.onsuccess?.({ target: req }));
    return req;
  };
  const makeFailReq = (msg) => {
    const req = { result: undefined, error: new Error(msg), onsuccess: null, onerror: null };
    queueMicrotask(() => req.onerror?.({ target: req }));
    return req;
  };
  return {
    open: () => {
      const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      const db = {
        objectStoreNames: { contains: (name) => stores.has(name) },
        createObjectStore: (name) => { stores.set(name, new Map()); return {}; },
        transaction: (storeNames) => {
          const list = Array.isArray(storeNames) ? storeNames : [storeNames];
          for (const n of list) if (!stores.has(n)) stores.set(n, new Map());
          const tx = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore: (name) => {
              const bucket = stores.get(name);
              return {
                get: (k) => makeReq(bucket.get(k)),
                getAll: () => makeReq([...bucket.values()]),
                put: (v, k) => {
                  if (failWrite) {
                    queueMicrotask(() => tx.onerror?.({ target: { error: new Error('IDB write failed') } }));
                    return makeFailReq('IDB write failed');
                  }
                  const key = k ?? v?.key ?? v?.id ?? String(bucket.size);
                  bucket.set(key, v);
                  queueMicrotask(() => tx.oncomplete?.());
                  return makeReq(key);
                },
                delete: (k) => {
                  bucket.delete(k);
                  queueMicrotask(() => tx.oncomplete?.());
                  return makeReq(undefined);
                },
              };
            },
          };
          return tx;
        },
      };
      req.result = db;
      queueMicrotask(() => {
        req.onupgradeneeded?.({ target: req });
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };
};

test('Wave 55 #1: >40KB IDB offload stages monotonic reads, accepts Worldbooks/Jailbreak/Regex/QR saves, and rolls back if IDB fails', async () => {
  const prevLS = globalThis.localStorage;
  const prevIDB = globalThis.indexedDB;
  globalThis.localStorage = createMockStorage();
  globalThis.indexedDB = new IDBFactory();
  try {
    const { large, wb, rx } = await loadBundledModules({
      large: '../src/core/tavern/tavernLargeStorage.ts',
      wb: '../src/core/tavern/tavernWorldbooks.ts',
      rx: '../src/core/tavern/tavernRegexScripts.ts',
    });
    large.resetLargeTavernStorageCache();

    // >40KB worldbook save must succeed synchronously via IDB offload AND immediately be readable without lost-update race
    const bigBook = [{
      id: 'wb_big_1',
      name: '超大设定集',
      enabled: true,
      entries: Array.from({ length: 6 }, (_, idx) => ({
        id: `e_${idx}`,
        name: `设定正文_${idx}`,
        keywords: [`魔法_${idx}`],
        content: '魔'.repeat(10_000),
        enabled: true,
      })),
    }];
    assert.equal(wb.saveTavernWorldbooks(bigBook), true);
    const immediateRead = wb.loadTavernWorldbooksReadonly();
    assert.equal(immediateRead.length, 1);
    assert.equal(immediateRead[0].id, 'wb_big_1');
    // Readonly cache hit returns the exact same reference (zero structuredClone)
    assert.equal(wb.loadTavernWorldbooksReadonly(), immediateRead);

    const pendingWb = await large.waitForLargeTavernWriteAsync(wb.TAVERN_WORLDBOOK_STORAGE_KEY);
    assert.equal(pendingWb?.persisted, true);
    assert.equal(pendingWb?.offloadedToIdb, true);

    // >40KB global regex save succeeds & persists to IDB
    const bigRx = [{
      id: 'rx_big_1',
      scriptName: '大型状态栏',
      findRegex: 'foo',
      replaceString: 'X'.repeat(45_000),
      trimStrings: [],
      placement: [2],
      disabled: false,
      markdownOnly: true,
      promptOnly: false,
      runOnEdit: false,
      substituteRegex: 0,
      minDepth: null,
      maxDepth: null,
    }];
    assert.equal(rx.saveGlobalStRegexScripts(bigRx), true);
    const pendingRx = await large.waitForLargeTavernWriteAsync(rx.TAVERN_ST_REGEX_STORAGE_KEY);
    assert.equal(pendingRx?.persisted, true);

    // Rollback verification: if IDB write fails on an offloaded >40KB write, hydratedCache rolls back to previous value
    large.resetLargeTavernStorageCache();
    globalThis.localStorage.setItem('ycy_w55_rollback_key', '{"v":1}');
    assert.equal(large.readLargeTavernValue('ycy_w55_rollback_key'), '{"v":1}');
    globalThis.indexedDB = createMockIndexedDb({ failWrite: true });
    const failing = large.writeLargeTavernValue('ycy_w55_rollback_key', 'Y'.repeat(50_000));
    assert.equal(failing.persisted, false);
    assert.equal(failing.offloadedToIdb, true);
    const settled = await failing.completion;
    assert.equal(settled.persisted, false);
    assert.equal(large.readLargeTavernValue('ycy_w55_rollback_key'), '{"v":1}');
  } finally {
    globalThis.localStorage = prevLS;
    globalThis.indexedDB = prevIDB;
  }
});

test('Wave 55 #5: canMergeWithPreviousAt provides O(1) parity with canMergeWithPrevious & isNonComposingEnter blocks IME composition', async () => {
  const { splitMerge, ime } = await loadBundledModules({
    splitMerge: '../src/core/tavern/tavernMessageSplitMerge.ts',
    ime: '../src/utils/ime.ts',
  });

  const msgs = [
    { id: 'm0', role: 'user', content: 'hi' },
    { id: 'm1', role: 'assistant', content: 'a', speakerCardId: 'c1' },
    { id: 'm2', role: 'assistant', content: 'b', speakerCardId: 'c1' },
    { id: 'm3', role: 'assistant', content: 'c', speakerCardId: 'c2' },
    { id: 'm4', role: 'assistant', content: 'd', speakerCardId: 'c2', hiddenFromAi: true },
  ];
  for (let i = 0; i < msgs.length; i += 1) {
    assert.equal(
      splitMerge.canMergeWithPreviousAt(msgs, i),
      splitMerge.canMergeWithPrevious(msgs, msgs[i].id),
    );
  }
  assert.equal(splitMerge.canMergeWithPreviousAt(msgs, 2), true);
  assert.equal(splitMerge.canMergeWithPreviousAt(msgs, 3), false);
  assert.equal(splitMerge.canMergeWithPreviousAt(msgs, 4), false);

  assert.equal(ime.isNonComposingEnter({ key: 'Enter', keyCode: 13, nativeEvent: { isComposing: false } }), true);
  assert.equal(ime.isNonComposingEnter({ key: 'Enter', keyCode: 13, nativeEvent: { isComposing: true } }), false);
  assert.equal(ime.isNonComposingEnter({ key: 'Enter', keyCode: 229, nativeEvent: { isComposing: false } }), false);
  assert.equal(ime.isNonComposingEnter({ key: 'Escape', keyCode: 27, nativeEvent: { isComposing: false } }), false);
});

test('Wave 55 #8: Native Anthropic & Gemini payload builders emit tools, tool_use/tool_result & functionDeclarations/functionCall/functionResponse', async () => {
  const { native } = await loadBundledModules({
    native: '../src/core/ai/nativeProviderAdapters.ts',
  });
  const tools = [
    {
      type: 'function',
      function: {
        name: 'roll_dice',
        description: 'Roll RPG dice',
        parameters: {
          type: 'object',
          properties: { expr: { type: 'string', description: 'e.g. 1d20' } },
          required: ['expr'],
          additionalProperties: false,
        },
      },
    },
  ];
  const messages = [
    { role: 'system', content: 'You are GM.' },
    { role: 'user', content: 'Roll 1d20' },
    {
      role: 'assistant',
      content: 'Rolling...',
      tool_calls: [{ id: 'tc_1', type: 'function', function: { name: 'roll_dice', arguments: '{"expr":"1d20"}' } }],
    },
    { role: 'tool', tool_call_id: 'tc_1', name: 'roll_dice', content: '{"success":true,"result":"18"}' },
  ];

  const anthropicBody = native.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-ant',
    model: 'claude-sonnet-4-5',
    messages,
    temperature: 0.7,
    maxTokens: 1024,
    tools,
  }, false);
  assert.ok(Array.isArray(anthropicBody.tools));
  assert.equal(anthropicBody.tools[0].name, 'roll_dice');
  assert.equal(anthropicBody.tools[0].input_schema.type, 'object');
  const assistantTurn = anthropicBody.messages.find((m) => m.role === 'assistant');
  assert.ok(assistantTurn.content.some((b) => b.type === 'tool_use' && b.id === 'tc_1' && b.input.expr === '1d20'));
  const toolResultTurn = anthropicBody.messages[anthropicBody.messages.length - 1];
  assert.equal(toolResultTurn.role, 'user');
  assert.ok(toolResultTurn.content.some((b) => b.type === 'tool_result' && b.tool_use_id === 'tc_1'));

  const geminiBody = native.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: 'AIza-test',
    model: 'gemini-2.5-flash',
    messages,
    temperature: 0.7,
    maxTokens: 1024,
    tools,
  });
  assert.ok(Array.isArray(geminiBody.tools));
  assert.equal(geminiBody.tools[0].functionDeclarations[0].name, 'roll_dice');
  assert.equal(geminiBody.tools[0].functionDeclarations[0].parameters.additionalProperties, undefined);
  const modelTurn = geminiBody.contents.find((c) => c.role === 'model');
  assert.ok(modelTurn.parts.some((p) => p.functionCall?.name === 'roll_dice' && p.functionCall?.args?.expr === '1d20'));
  const respTurn = geminiBody.contents[geminiBody.contents.length - 1];
  assert.equal(respTurn.role, 'user');
  assert.ok(respTurn.parts.some((p) => p.functionResponse?.name === 'roll_dice' && p.functionResponse?.response?.result === '18'));
});

test('Wave 55 #2/#3/#4/#7/#9/#10/#14: TavernChatTab, TavernSandboxFrame & TavernMessageItem invariants', () => {
  const chatSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  const sandboxSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernSandboxFrame.tsx'), 'utf8');
  const itemSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const cardsSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8');

  // #2 Keepalive scroll snapshot/restore + sandbox offsetParent guard & fullscreen storageSync + useOverlayBack
  assert.ok(chatSrc.includes('savedKeepaliveScrollTopRef'));
  assert.ok(sandboxSrc.includes('el.offsetParent === null'));
  assert.ok(sandboxSrc.includes('const isActiveFrame = (inViewportWindow && !collapsed) || fullscreenOpen;'));
  assert.ok(sandboxSrc.includes('allowWrites && isActiveFrame'));
  assert.ok(sandboxSrc.includes('useOverlayBack(() => setFullscreenOpen(false), fullscreenOpen)'));

  // #3 Cross-tab sync on reactivation + TAVERN_REGEX_PRESETS_EVENT + wallpaper override reset
  assert.ok(chatSrc.includes("window.addEventListener(TAVERN_REGEX_PRESETS_EVENT, bump)"));
  assert.ok(chatSrc.includes('setDynamicAudioEnabled(isDynamicSceneAudioEnabled())'));
  assert.ok(chatSrc.includes('setCardWallpaperOverride(null)'));

  // #4 Regex-produced HTML sandbox gating + Document mode liveUserName
  assert.ok(chatSrc.includes('hasHtmlProducingStRegex'));
  assert.ok(chatSrc.includes('displayUserName={liveUserName}'));
  assert.ok(itemSrc.includes("sandboxContext?.userName || displayUserName || '你'"));

  // #7 Volatile per-turn blocks pushed to @D1/@D2 instead of mutating #0 systemPrompt
  assert.ok(chatSrc.includes("id: 'volatile_history_recall_d2'"));
  assert.ok(chatSrc.includes("id: 'volatile_variables_d1'"));
  assert.ok(chatSrc.includes("id: 'volatile_databank_rag_d2'"));
  assert.ok(chatSrc.includes("id: 'volatile_hardware_lorebook_d1'"));
  assert.ok(chatSrc.includes("id: 'volatile_ai_action_d1'"));

  // #8 Hardware enchanted cards no longer forcibly disable MCP/Tavern tools
  assert.ok(!chatSrc.includes('&& channelCfg.enableToolCalling === true && !activeCard.hardwareEnchanted'));

  // #9 Shared rAF stream forwarder + fallback scene recompile
  assert.ok(chatSrc.includes('createRafStreamForwarder'));
  assert.ok(chatSrc.includes('compileSceneForChannel(channelCfg, true)'));

  // #10 Ctrl+K gated on isActiveTab & composer markdown shortcut stopPropagation
  assert.ok(chatSrc.includes('if (!isActiveTab) {\n      setShowCommandPalette(false);'));
  assert.ok(chatSrc.includes('event.stopPropagation();'));

  // #14 Global toast raised to z-[140]
  assert.ok(chatSrc.includes('fixed top-16 left-1/2 z-[140]'));
  assert.ok(cardsSrc.includes('z-[140]'));
});

test('Wave 55 #6/#11/#12/#13/#15: Bundle decoupling, Jailbreak debounce cancel, delete/draft confirms, NAS async verify & IME guards', () => {
  const viteSrc = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
  const chatSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  const jbSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernJailbreakEditor.tsx'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(rootDir, 'src/core/tavern/tavernRemoteSync.ts'), 'utf8');
  const wsSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorkshopModals.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorkshopWorldModals.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorkshopPlotModals.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorkshopStyleModals.tsx'), 'utf8'));

  // #6 Vite chunk separation & TavernChatTab static import decoupling
  assert.ok(viteSrc.includes("return 'tavern-backup-engine'"));
  assert.ok(viteSrc.includes("return 'tavern-remote-sync'"));
  assert.ok(viteSrc.includes("return 'tavern-tools-settings'") && viteSrc.includes("return 'tavern-tools-worldbook'") && viteSrc.includes("return 'tavern-tools-cards'") && viteSrc.includes("return 'tavern-tools-chat'"));
  assert.ok(viteSrc.includes("return 'tavern-image-gen'"));
  assert.ok(!chatSrc.includes("from '../../core/tavern/bountyQuestEngine'"));
  assert.ok(!chatSrc.includes("from '../../core/tavern/diaryCapsuleEngine'"));
  assert.ok(!chatSrc.includes("from '../../core/tavern/tavernHtmlExporter'"));
  assert.ok(!chatSrc.includes("from '../../core/tavern/tavernImageGenerator'"));

  // #11 Jailbreak preset delete confirm + cancelPendingSilentSave
  assert.ok(jbSrc.includes('cancelPendingSilentSave()'));
  assert.ok(jbSrc.includes('确定永久删除预设方案'));

  // #12 Confirm guards & dirty draft guards
  assert.ok(chatSrc.includes('closeAuthorNoteWithGuard'));
  assert.ok(chatSrc.includes('closeEditingMessageWithGuard'));
  assert.ok(chatSrc.includes('messagesRef.current = updated;'));

  // #13 NAS pull awaits large-storage IDB completion before advancing hashes
  assert.ok(syncSrc.includes('waitForLargeTavernWriteAsync(TAVERN_WORLDBOOK_STORAGE_KEY)'));
  assert.ok(syncSrc.includes('verifyLargeSave(qrOk, TAVERN_QUICK_REPLIES_STORAGE_KEY'));

  // #15 Workshop modals use isNonComposingEnter with zero bare `e.key === 'Enter'`
  assert.ok(wsSrc.includes('isNonComposingEnter'));
  assert.ok(!wsSrc.includes("e.key === 'Enter'"));
});
