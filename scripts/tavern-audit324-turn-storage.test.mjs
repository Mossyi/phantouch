
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/package.json');
const ts = require('typescript');
const { buildSync } = require('esbuild');
const { outputFiles: [compiled] } = buildSync({
  stdin: {
    contents: ['tavernData', 'tavernBranchMemory', 'tavernMemory']
      .map((file) => 'export * from "./src/core/tavern/' + file + '.ts";').join('\n'),
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  platform: 'node', format: 'cjs', bundle: true, write: false, logLevel: 'error',
});
const mod = { exports: {} };
new Function('require', 'module', 'exports', compiled.text)(require, mod, mod.exports);
const { TavernStore, migrateLegacyBranchMemory, isTavernModelHistoryMessage, getLatestTavernContinuableAssistant } = mod.exports;
const ast = ts.createSourceFile('TavernChatTab.tsx', (fs.readFileSync('src/components/tavern/TavernChatTab.tsx', 'utf8') + '\n' + fs.readFileSync('src/components/tavern/tavernSlashExecutor.ts', 'utf8')), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function bind(name, scope) {
  let expr;
  function visit(node) {
    if ((ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node)) && node.name.getText(ast) === name) {
      const init = node.initializer;
      if (init && !(ts.isArrowFunction(init) && ts.isBlock(init.body) && init.body.statements.length === 0)) expr = init;
    }
    if (!expr) node.forEachChild(visit);
  }
  visit(ast);
  assert(expr, name);
  const code = ts.transpileModule('const fn=' + expr.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(...Object.keys(scope), code + ';return fn;')(...Object.values(scope));
}

const timestamp = 1700000000000;
const row = (id, role, content) => ({ id, role, content, timestamp });
const user = row('u1', 'user', 'Original user message');
const story = row('a1', 'assistant', 'Usable reply');
const retry = row('u2', 'user', 'Please try again');
const issue = row('msg_err_1', 'assistant', '（酒馆连接异常：offline fixture）');
const activeCard = { id: 'fixture', name: 'Offline fixture' };
const noop = () => {};

function mockStorage(t, id) {
  const map = new Map();
  let failKey = '';
  t.mock.method(Date, 'now', () => timestamp + 100);
  const storage = globalThis.localStorage, idb = globalThis.indexedDB;
  globalThis.localStorage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      if (key === failKey) throw new DOMException('quota fixture', 'QuotaExceededError');
      map.set(key, String(value));
    },
    removeItem: (key) => { map.delete(key); },
  };
  delete globalThis.indexedDB;
  t.after(() => {
    if (storage !== undefined) globalThis.localStorage = storage;
    else delete globalThis.localStorage;
    if (idb !== undefined) globalThis.indexedDB = idb;
  });
  const body = 'ycy_tavern_chat_' + id, tsKey = 'ycy_tavern_session_updated_' + id, marker = 'ycy_tavern_session_idb_' + id;
  map.set(body, JSON.stringify([user]));
  map.set(tsKey, String(timestamp));
  map.set(marker, '1');
  return { map, body, tsKey, marker, failAt: (key) => { failKey = key; } };
}

test('a rejected timestamp write does not overwrite the durable transcript', async (t) => {
  const id = 'no_timestamp', disk = mockStorage(t, id);
  disk.failAt(disk.tsKey);
  const store = TavernStore.getInstance();
  assert.equal(await store.saveSessionAsync(id, [retry]), false);
  assert.equal(disk.map.get(disk.body), JSON.stringify([user]));
  assert.equal(disk.map.get(disk.tsKey), String(timestamp));
  assert.equal(disk.map.get(disk.marker), '1');
  assert.equal(JSON.stringify(await store.getSessionAsync(id)), JSON.stringify([user]));
});

test('a rejected transcript write leaves the previous timestamp and IDB marker intact', (t) => {
  const id = 'no_body', disk = mockStorage(t, id);
  disk.failAt(disk.body);
  assert.equal(TavernStore.getInstance().saveSession(id, [retry]), false);
  assert.deepEqual([disk.map.get(disk.body), disk.map.get(disk.tsKey), disk.map.get(disk.marker)],
    [JSON.stringify([user]), String(timestamp), '1']);
});

test('an oversized replacement cannot claim a complete atomic conversation commit', async (t) => {
  const id = 'lossy_commit', disk = mockStorage(t, id);
  const branchKey = 'ycy_tavern_branch_library_' + id;
  const original = migrateLegacyBranchMemory({}, [user]);
  const replacement = migrateLegacyBranchMemory({}, [retry]);
  disk.map.set(branchKey, JSON.stringify(original));
  const huge = { ...retry, content: 'A'.repeat(200_001) };
  assert.equal(await TavernStore.getInstance().commitConversationSnapshot(id, [huge], replacement, () => true), false);
  assert.equal(disk.map.get(branchKey), JSON.stringify(original));
  assert.equal(disk.map.get(disk.body), JSON.stringify([user]));
});

test('explicit continue rejects a diagnostic row before reserving a model request', async () => {
  const busy = { current: null };
  let reserved = 0;
  await bind('continueAssistantMessage', {
    activeCard, branchLibraryRef: { current: null }, messagesRef: { current: [retry, issue] },
    isLoading: false, isLoadingRef: { current: false }, requestControllerRef: busy,
    regeneratingMessageId: null, continuingMessageId: null, isTavernModelHistoryMessage,
    setContinuingMessageId: () => { reserved++; }, showFeatureNotice: noop,
    getMessageSpeaker: () => { throw Error('model setup was reached for an error notice'); },
  })(issue);
  assert.equal(reserved, 0);
  assert.equal(busy.current, null);
});

test('implicit /continue ignores error and hidden rows but never crosses an unanswered user turn', async () => {
  let requests = [], notices = [];
  const messagesRef = { current: [user, story, retry, issue] };
  const run = bind('continueLast', {
    messagesRef, getLatestTavernContinuableAssistant,
    continueAssistantMessage: (message) => requests.push(message.id), showFeatureNotice: (notice) => notices.push(notice),
  });
  await run();
  assert.deepEqual(requests, []);
  assert.equal(notices.length, 1);
  messagesRef.current = [user, story, { ...story, id: 'hidden_reply', hiddenFromAi: true }, issue];
  await run();
  assert.deepEqual(requests, [story.id]);
});

function scene(history, existing) {
  const requestControllerRef = { current: existing };
  const calls = [];
  return {
    requestControllerRef, calls,
    run: bind('appendSafeSceneReplies', {
      activeCard, activeCardIdRef: { current: activeCard.id }, branchLibraryRef: { current: null },
      messagesRef: { current: history }, requestControllerRef, isLoadingRef: { current: Boolean(existing) },
      setIsLoading: noop, resetStreamingReply: noop, resetStreamingText: noop, setStreamingReply: noop,
      groupParticipants: [activeCard], immersiveStory: false, showFeatureNotice: noop,
      prepareSceneEcosystemContext: (_member, rows) => { calls.push(rows); throw new DOMException('stop test before outbound request', 'AbortError'); },
    }),
  };
}

test('an overlapping group trigger does not abort the active request', async () => {
  const existing = new AbortController(), rows = [user];
  const h = scene(rows, existing);
  await h.run(rows, [activeCard]);
  assert.equal(existing.signal.aborted, false);
  assert.equal(h.requestControllerRef.current, existing);
  assert.deepEqual(h.calls, []);
});

test('a group trigger holding an old transcript does not reach model preparation', async () => {
  const h = scene([user, story], null);
  await h.run([user], [activeCard]);
  assert.deepEqual(h.calls, []);
  assert.equal(h.requestControllerRef.current, null);
});
