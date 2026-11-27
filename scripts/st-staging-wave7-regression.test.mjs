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

test('Wave 7 #1: Keyboard Hotkeys router handles Alt+R/C/I/B/K, Ctrl+F, Esc, Arrow keys safely', async () => {
  const { matchTavernHotkeyAction, TAVERN_HOTKEY_BINDINGS } = await loadBundledModule('../src/core/tavern/tavernHotkeys.ts');

  assert.ok(TAVERN_HOTKEY_BINDINGS.length >= 10);
  assert.equal(matchTavernHotkeyAction({ key: 'r', altKey: true }, { isTypingInput: false, inputEmpty: true, isLoading: false }), 'regenerate_last');
  assert.equal(matchTavernHotkeyAction({ key: 'c', altKey: true }, { isTypingInput: true, inputEmpty: false, isLoading: false }), 'continue_last');
  assert.equal(matchTavernHotkeyAction({ key: 'i', altKey: true }, { isTypingInput: false, inputEmpty: true, isLoading: false }), 'impersonate');
  assert.equal(matchTavernHotkeyAction({ key: 'b', altKey: true }, { isTypingInput: false, inputEmpty: true, isLoading: false }), 'quick_checkpoint');
  assert.equal(matchTavernHotkeyAction({ key: 'k', altKey: true }, { isTypingInput: false, inputEmpty: true, isLoading: false }), 'toggle_hotkey_help');
  assert.equal(matchTavernHotkeyAction({ key: 'f', ctrlKey: true }, { isTypingInput: false, inputEmpty: true, isLoading: false }), 'open_search');
  assert.equal(matchTavernHotkeyAction({ key: 'f', ctrlKey: true }, { isTypingInput: true, inputEmpty: false, isLoading: false }), null);
  assert.equal(matchTavernHotkeyAction({ key: 'Escape' }, { isTypingInput: true, inputEmpty: false, isLoading: true }), 'abort_or_close');
  assert.equal(matchTavernHotkeyAction({ key: 'ArrowLeft' }, { isTypingInput: false, inputEmpty: true, isLoading: false }), 'swipe_prev');
  assert.equal(matchTavernHotkeyAction({ key: 'ArrowLeft' }, { isTypingInput: true, inputEmpty: false, isLoading: false }), null);
});

test('Wave 7 #2: Thinking Duration Timer persists thinkingDurationMs and renders in message item', async () => {
  const { TavernStore } = await loadBundledModule('../src/core/tavern/tavernData.ts');
  const store = TavernStore.getInstance();
  const cardId = 'wave7_thinking_timer_card';
  await store.saveSessionAsync(cardId, [{
    id: 'm_think_1',
    role: 'assistant',
    content: '正文回复',
    thinking: '让我仔细思考一下剧情走向',
    thinkingDurationMs: 4250,
    timestamp: Date.now(),
  }]);
  const restored = await store.getSessionAsync(cardId);
  assert.ok(restored && restored.length === 1);
  assert.equal(restored[0].thinkingDurationMs, 4250);

  const msgSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  assert.ok(msgSrc.includes('thinkingDurationMs'));
});

test('Wave 7 #3: STscript /show-gallery & /translate commands + live input token badge wiring', async () => {
  const { executeTavernSlashScript, getTavernInputAutocompleteSuggestions } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  let galleryOpened = false;
  const host = {
    charName: '清寒',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    openCharacterGallery: () => { galleryOpened = true; return 'gallery_ok'; },
    translateText: async (txt) => `[ZH]${txt}`,
  };

  const r1 = await executeTavernSlashScript('/show-gallery', host);
  assert.equal(r1.handled, true);
  assert.equal(galleryOpened, true);
  assert.equal(r1.pipe, 'gallery_ok');

  const r2 = await executeTavernSlashScript('/translate Good evening', host);
  assert.equal(r2.handled, true);
  assert.equal(r2.pipe, '[ZH]Good evening');

  const ac1 = getTavernInputAutocompleteSuggestions('/show-g')?.items || [];
  assert.ok(ac1.some((i) => i.token === '/show-gallery'));
  const ac2 = getTavernInputAutocompleteSuggestions('/transl')?.items || [];
  assert.ok(ac2.some((i) => i.token === '/translate'));

  const chatSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.ok(chatSrc.includes('estimateTavernTokenCount(input)'));
});

test('Wave 7 #4: Preset Diff detects added/removed/modified/reordered entries and Snapshot persists for rollback', async () => {
  const { diffJailbreakPresets, savePresetSnapshot, loadPresetSnapshots } = await loadBundledModule('../src/core/tavern/tavernPresetDiff.ts');

  localStorage.clear();
  const base = {
    id: 'p1',
    name: '原版破甲',
    modelHint: '',
    modelMatch: '',
    postProcessing: 'merge',
    prependPrefillToReply: true,
    stripTags: ['cot'],
    stopStrings: [],
    entries: [
      { id: 'e1', name: '主指令', role: 'system', position: 'before_system', depth: 0, enabled: true, content: 'A' },
      { id: 'e2', name: '风格约束', role: 'system', position: 'in_chat', depth: 1, enabled: true, content: 'B' },
      { id: 'e3', name: '旧条目', role: 'system', position: 'after_system', depth: 0, enabled: true, content: 'C' },
    ],
    updatedAt: 1,
  };
  const target = {
    ...base,
    name: '新版破甲',
    postProcessing: 'semi_strict',
    entries: [
      { id: 'e2', name: '风格约束', role: 'system', position: 'in_chat', depth: 1, enabled: true, content: 'B' },
      { id: 'e1', name: '主指令', role: 'system', position: 'before_system', depth: 0, enabled: true, content: 'A-modified' },
      { id: 'e4', name: '新强化', role: 'user', position: 'in_chat', depth: 0, enabled: true, content: 'D' },
    ],
  };

  const report = diffJailbreakPresets(base, target);
  assert.ok(report.fieldDiffs.some((f) => f.field === 'postProcessing'));
  assert.ok(report.promptDiffs.some((d) => d.id === 'e1' && d.status === 'modified'));
  assert.ok(report.promptDiffs.some((d) => d.id === 'e2' && d.status === 'reordered'));
  assert.ok(report.promptDiffs.some((d) => d.id === 'e3' && d.status === 'removed'));
  assert.ok(report.promptDiffs.some((d) => d.id === 'e4' && d.status === 'added'));

  savePresetSnapshot(base, '测试快照');
  const snaps = loadPresetSnapshots('p1');
  assert.equal(snaps.length, 1);
  assert.equal(snaps[0].preset.entries.length, 3);
});

test('Wave 7 #5: Random Greeting config normalization + Duplicate Card 3-mode Merge Wizard', async () => {
  const { normalizeTavernGenerationConfig } = await loadBundledModule('../src/core/tavern/tavernGeneration.ts');
  const { findDuplicateTavernCard, mergeDuplicateTavernCard } = await loadBundledModule('../src/core/tavern/tavernCardMerge.ts');

  assert.equal(normalizeTavernGenerationConfig({ randomGreeting: true }).randomGreeting, true);
  assert.equal(normalizeTavernGenerationConfig({}).randomGreeting, undefined);

  const existing = {
    id: 'card_orig_1',
    name: '清寒',
    description: '原版设定',
    pinned: true,
    expressions: { neutral: 'https://a/n.png' },
    alternateGreetings: ['开场A'],
    tags: ['古风'],
  };
  const incoming = {
    id: 'card_new_99',
    name: '清 寒',
    description: '新版设定',
    expressions: { blush: 'https://b/b.png' },
    alternateGreetings: ['开场B'],
    tags: ['仙侠'],
  };

  assert.equal(findDuplicateTavernCard([existing], incoming)?.id, 'card_orig_1');

  const keepChat = mergeDuplicateTavernCard(existing, incoming, 'overwrite_keep_chat');
  assert.equal(keepChat.id, 'card_orig_1');
  assert.equal(keepChat.description, '新版设定');
  assert.equal(keepChat.pinned, true);
  assert.equal(keepChat.expressions?.neutral, 'https://a/n.png');
  assert.equal(keepChat.expressions?.blush, 'https://b/b.png');

  const assetsOnly = mergeDuplicateTavernCard(existing, incoming, 'merge_assets_only');
  assert.equal(assetsOnly.id, 'card_orig_1');
  assert.equal(assetsOnly.description, '原版设定');
  assert.deepEqual(assetsOnly.alternateGreetings, ['开场A', '开场B']);
  assert.deepEqual(assetsOnly.tags, ['古风', '仙侠']);

  const asCopy = mergeDuplicateTavernCard(existing, incoming, 'save_as_copy');
  assert.notEqual(asCopy.id, 'card_orig_1');
  assert.ok(asCopy.name.includes('新导入'));
});
