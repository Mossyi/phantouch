import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = process.cwd();

const makeMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = makeMemoryStorage();
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    localStorage: globalThis.localStorage,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/core/tavern/tavernTagManager';",
      "export * from './src/core/tavern/tavernQuickReplies';",
      "export { buildArchiveBranchTree, computeBranchGraphLayout } from './src/components/tavern/TavernBranchTreeModal';",
      "export * from './src/core/tavern/signInCodeEngine';",
    ].join('\n'),
    resolveDir: ROOT,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});

const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const {
  saveTavernTagStyle,
  loadTavernTagStyles,
  filterCardsByTagRules,
  batchApplyTagToCards,
  normalizeQuickReplyItem,
  getAutoQuickRepliesForTrigger,
  buildArchiveBranchTree,
  computeBranchGraphLayout,
  SignInCodeEngine,
} = api;

test('Wave 4 #1: Tag Manager persists custom tag colors, filters by AND+NOT rules, and batch adds/removes tags', () => {
  globalThis.localStorage.clear();
  saveTavernTagStyle('奇幻', { color: 'violet', icon: '✨' });
  const styles = loadTavernTagStyles();
  assert.equal(styles['奇幻'].color, 'violet');
  assert.equal(styles['奇幻'].icon, '✨');

  const backup = JSON.parse(SignInCodeEngine.generateSignInCode().jsonStr).snapshot;
  assert.ok(backup['ycy_tavern_tag_styles_v1']);

  const cards = [
    { id: 'c1', name: '莲', tag: '奇幻/古风', tags: ['奇幻', '古风'] },
    { id: 'c2', name: '伊莉丝', tag: '科幻/奇幻', tags: ['科幻', '奇幻'] },
    { id: 'c3', name: '雪', tag: '日常', tags: ['日常'] },
  ];
  const filtered = filterCardsByTagRules(cards, ['奇幻'], ['科幻']);
  assert.deepEqual(filtered.map((c) => c.id), ['c1']);

  const added = batchApplyTagToCards(cards, new Set(['c1', 'c3']), '精品', 'add');
  assert.equal(added.length, 2);
  assert.ok(added[0].tags.includes('精品'));

  const removed = batchApplyTagToCards(cards, new Set(['c1', 'c2']), '奇幻', 'remove');
  assert.equal(removed.length, 2);
  assert.ok(!removed[0].tags.includes('奇幻'));
});

test('Wave 4 #2: SVG Branch Timeline layout computes non-overlapping coordinates and parent-child edges', () => {
  const archives = [
    { id: 'a_root', cardId: 'c1', title: '主线开局', kind: 'save', createdAt: 100, updatedAt: 100, messages: [{ id: 'm1', role: 'assistant', content: 'hi', timestamp: 1 }] },
    { id: 'a_b1', cardId: 'c1', title: '分支A：追查真相', kind: 'branch', parentArchiveId: 'a_root', createdAt: 200, updatedAt: 200, messages: [{ id: 'm1', role: 'assistant', content: 'hi', timestamp: 1 }, { id: 'm2', role: 'user', content: '追查', timestamp: 2 }] },
    { id: 'a_cp', cardId: 'c1', title: '检查点：地牢前', kind: 'checkpoint', parentArchiveId: 'a_b1', createdAt: 300, updatedAt: 300, messages: [{ id: 'm1', role: 'assistant', content: 'hi', timestamp: 1 }] },
  ];
  const roots = buildArchiveBranchTree(archives);
  const layout = computeBranchGraphLayout(roots);
  assert.equal(layout.nodes.length, 3);
  assert.equal(layout.nodes[0].depth, 0);
  assert.equal(layout.nodes[1].depth, 1);
  assert.equal(layout.nodes[2].depth, 2);
  assert.ok(layout.nodes[1].parentX === layout.nodes[0].x);
  assert.ok(layout.width > 300 && layout.height > 150);
});

test('Wave 4 #3: Quick Replies supports executeBeforeGeneration lifecycle trigger and custom button colors', () => {
  const item = normalizeQuickReplyItem({
    id: 'qr_pre',
    label: '战前检定',
    message: '/roll 1d20',
    executeBeforeGeneration: true,
    color: 'emerald',
  });
  assert.ok(item);
  assert.equal(item.executeBeforeGeneration, true);
  assert.equal(item.color, 'emerald');

  const sets = [{
    id: 'set1',
    name: 'RPG 组',
    enabled: true,
    items: [item],
    updatedAt: 1,
  }];
  const hits = getAutoQuickRepliesForTrigger(sets, 'c1', 'before_gen');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'qr_pre');
});

test('Wave 4 #4 & #5: Quick Sampler Drawer & Group Chat per-member Card Overrides are wired in TavernChatTab', () => {
  const modalsSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatToolsModals.tsx'), 'utf8');
  assert.match(modalsSrc, /export const TavernQuickSamplerDrawer/);

  const chatSrc = (fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  assert.match(chatSrc, /<TavernQuickSamplerDrawer/);
  assert.match(chatSrc, /runAutoQuickReplies\('before_gen'\)/);
  assert.match(chatSrc, /resolveCardEffectiveModelConfig\(speaker,/);
  assert.match(chatSrc, /resolveCardEffectiveJailbreakConfig\(speaker,/);
});
