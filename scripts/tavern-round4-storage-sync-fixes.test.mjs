import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';

const names = {
  migration: 'signInCodeEngine', data: 'tavernData', repo: 'tavernChatRepository',
  branch: 'tavernBranchMemory', large: 'tavernLargeStorage', backups: 'tavernChatBackups',
  maid: 'tavernDataMaid', sync: 'tavernRemoteSync', events: 'tavernSyncEvents',
  crypto: 'tavernSyncCrypto', native: 'tavernWebScraper', url: 'tavernCardUrlImport',
  jsonl: 'tavernJsonl', card: 'tavernCardParser', zip: 'zipAndPngUtils',
  draft: 'tavernInputDrafts', memory: 'tavernMemoryBooks', novel: 'tavernNovelExport',
};
const bundle = build({
  stdin: {
    contents: Object.entries(names).map(([name, file]) => "export * as " + name + " from './src/core/tavern/" + file + ".ts';").join('\n'),
    resolveDir: process.cwd(),
  },
  target: 'node20', platform: 'node', bundle: true, format: 'esm', write: false,
});
let instance = 0;

function memoryStorage() {
  const values = new Map();
  const storage = {
    fail: () => false,
    get length() { return values.size; },
    key: (idx) => [...values.keys()][idx] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem(key, val) {
      if (storage.fail(key, String(val))) throw new DOMException('fixture quota', 'QuotaExceededError');
      values.set(key, String(val));
    },
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
  };
  return storage;
}

async function setup(t, idb = new IDBFactory()) {
  const storage = memoryStorage();
  const previous = Object.fromEntries(['localStorage', 'window', 'indexedDB', 'fetch'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  globalThis.localStorage = storage;
  globalThis.indexedDB = idb === false ? undefined : idb;
  globalThis.window = new EventTarget();
  globalThis.window.localStorage = storage;
  t.after(() => {
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const built = (await bundle).outputFiles[0].text;
  const api = await import('data:text/javascript;base64,' + Buffer.from(built + '\n// fixture ' + ++instance).toString('base64'));
  return { ...api, storage };
}

const message = (id, content = id) => ({ id, role: 'user', content, timestamp: 1000 });
const snapshot = (data) => JSON.stringify({ snapshot: data });
const brokenIdb = { open() { throw new DOMException('fixture IDB unavailable', 'InvalidStateError'); } };
const now = 1_000_000_000;
const archive = (id) => ({ id, kind: 'save', title: id, createdAt: now, messages: [message('m_' + id)] });
const opts = { enabled: true, endpointUrl: 'https://backup.example.invalid', vaultId: 'fixture',
  passphrase: 'fixture-not-a-real-credential', realtimeAutoSync: false, allowRemoteDelete: true };
const response = (value) => ({ status: 200, text: JSON.stringify(value) });
const cardJson = JSON.stringify({ spec: 'chara_card_v3', data: { name: 'Fixture', description: '测试' } });
const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64'));

test('#1 malformed migration performs no writes, and failed cold flush keeps old mirrors', async (t) => {
  const { migration, storage } = await setup(t, brokenIdb);
  const engine = migration.SignInCodeEngine;
  const key = 'ycy_tavern_chat_card';
  const pref = 'ycy_tavern_player_profile';
  storage.setItem(key, JSON.stringify([message('old')]));
  storage.setItem(pref, '{"identity":"old"}');
  const invalid = engine.restoreFromCode(snapshot({ [pref]: { identity: 'new' }, [key]: { messages: [] } }));
  assert.equal(invalid.success, false);
  assert.match(invalid.message, /ycy_tavern_chat_card/);
  const plan = engine.restoreFromCode(snapshot({ [pref]: { identity: 'new' }, [key]: [message('large', 'x'.repeat(120_000))] }), { deferRepositoryFlush: true });
  assert.equal(plan.pending, true);
  assert.equal(JSON.parse(storage.getItem(key))[0].id, 'old');
  const failed = await engine.flushRestoredAsync(plan);
  assert.equal(failed.success, false);
  assert.match(failed.message, /ycy_tavern_chat_card/);
  assert.equal(JSON.parse(storage.getItem(key))[0].id, 'old');
  assert.equal(JSON.parse(storage.getItem(pref)).identity, 'old');
});

test('#1 atomic repository restore retains every previous item on transaction abort', async (t) => {
  const { migration, repo, storage } = await setup(t);
  const engine = migration.SignInCodeEngine;
  const id = 'card';
  await repo.saveTavernSessionRecord(id, [message('original')]);
  await repo.saveTavernArchiveRecord(id, [archive('before')]);
  const key = 'ycy_tavern_player_profile';
  storage.setItem(key, '{"identity":"before"}');
  const document = snapshot({ ycy_tavern_chat_card: [message('replacement')],
    ycy_tavern_archives_card: [archive('new')], [key]: { identity: 'replacement' } });
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value, ...rest) {
    if (this.name === 'archives') throw new DOMException('fixture quota', 'QuotaExceededError');
    return put.call(this, value, ...rest);
  };
  let result;
  try { result = await engine.flushRestoredAsync(engine.restoreFromCode(document)); }
  finally { IDBObjectStore.prototype.put = put; }
  assert.equal(result.success, false);
  assert.equal((await repo.loadTavernSessionRecord(id)).messages[0].id, 'original');
  assert.equal((await repo.loadTavernArchiveRecord(id)).archives[0].id, 'before');
  assert.equal(JSON.parse(storage.getItem(key)).identity, 'before');
  assert.equal((await engine.flushRestoredAsync(engine.restoreFromCode(document))).success, true);
  assert.equal((await repo.loadTavernSessionRecord(id)).messages[0].id, 'replacement');
  assert.equal((await repo.loadTavernArchiveRecord(id)).archives[0].id, 'new');
});

test('#2 Data Maid respects exact live suffixes and freshly revalidates ownership', async (t) => {
  const { maid, storage, repo } = await setup(t);
  const suffix = 'ycy_tavern_chat_journal__idb_ts';
  const overlap = 'ycy_tavern_chat_worldbooks_trip';
  const innocent = 'ycy_tavern_notepad_v1_fresh_card';
  const orphan = 'ycy_tavern_chat_deleted_card';
  const innocentMeta = 'ycy_tavern_archives_kept__idb_ts';
  for (const key of [suffix, overlap, innocent, orphan]) storage.setItem(key, JSON.stringify([message('keep')]));
  storage.setItem(innocentMeta, String(now));
  await repo.saveTavernArchiveRecord('kept', [archive('keep')]);
  const first = maid.scanTavernStorageDataMaid(['journal__idb_ts', 'worldbooks_trip', 'kept']);
  const selected = first.items.filter((item) => item.safeToDelete).map((item) => item.storageKey);
  assert.ok(selected.includes(innocent));
  assert.ok(!selected.includes(suffix) && !selected.includes(overlap) && !selected.includes(innocentMeta));
  assert.equal(maid.cleanTavernStorageKeys([...selected, innocentMeta], ['journal__idb_ts', 'worldbooks_trip', 'fresh_card', 'kept']).removedCount, 1);
  assert.equal(storage.getItem(orphan), null);
  assert.ok(storage.getItem(innocent));
  assert.ok(storage.getItem(suffix) && storage.getItem(overlap));
  assert.equal((await repo.loadTavernArchiveRecord('kept')).archives.length, 1);
});

test('#3 full NAS archive merge preserves all local items and reports full skips', async (t) => {
  const { sync, data, crypto } = await setup(t, false);
  const store = data.TavernStore.getInstance();
  const originals = Array.from({ length: 40 }, (_, i) => archive('local_' + i));
  assert.equal(await store.replaceChatArchivesFromSyncAsync('card', originals), true);
  sync.saveTavernNasSyncConfig(opts);
  const envelope = await crypto.encryptSyncPayload({ cardId: 'card', archives: [archive('remote')] }, opts.passphrase, opts.vaultId);
  sync.setTavernSyncHttpTransport(async ({ url }) => response(url.endsWith('/manifest')
    ? { ok: true, items: { 'archive:card': { kind: 'archive', id: 'card' } } }
    : { ok: true, envelope }));
  const result = await sync.pullTavernDataFromNas('merge');
  assert.equal(result.ok, true, result.errors.join(', '));
  assert.equal(result.archivesRestored, 0);
  assert.equal(result.archivesSkippedFull, 1);
  assert.deepEqual((await store.getChatArchivesAsync('card')).map(({ id }) => id), originals.map(({ id }) => id));
});

test('#4 presence of an IDB interface is not durability; failed backup keeps old state', async (t) => {
  const { large, backups, storage } = await setup(t, brokenIdb);
  const key = 'ycy_tavern_costumes_v1';
  storage.setItem(key, '{"original":true}');
  storage.fail = (k, val) => (k === key && val.length > 60_000) || k.startsWith('ycy_tavern_auto_backups_');
  const write = large.writeLargeTavernValue(key, 'x'.repeat(80_000));
  assert.equal(write.persisted, false);
  assert.equal((await write.completion).persisted, false);
  assert.equal(large.readLargeTavernValue(key), '{"original":true}');
  assert.equal(await backups.saveTavernAutoBackupAsync('card', 'delete', [message('old')]), null);
  assert.deepEqual(backups.loadTavernAutoBackups('card'), []);
});

test('#5 local fallback failure rolls back the branch when正文 cannot be written', async (t) => {
  const { data, branch, storage } = await setup(t, false);
  const store = data.TavernStore.getInstance();
  const before = [message('old')], after = [message('new')];
  const lib = branch.migrateLegacyBranchMemory({}, before);
  await store.saveSessionAsync('card', before);
  branch.saveBranchLibrary('card', lib);
  const next = branch.forkBranchSession(lib, after);
  storage.fail = (key, value) => key === 'ycy_tavern_chat_card' && value.includes('"new"');
  assert.equal(await store.commitConversationSnapshot('card', after, next, () => true), false);
  assert.equal((await store.getSessionAsync('card'))[0].id, 'old');
  assert.equal((await branch.loadBranchLibraryAsync('card', {}, before)).activeSessionId, lib.activeSessionId);
});

test('#5 branch and transcript are committed together using the existing IDB schema', async (t) => {
  const { data, branch, repo, storage } = await setup(t);
  const store = data.TavernStore.getInstance();
  const before = [message('old')], after = [message('new')];
  const lib = branch.migrateLegacyBranchMemory({}, before);
  await store.saveSessionAsync('card', before);
  await branch.saveBranchLibraryAsync('card', lib);
  const next = branch.forkBranchSession(lib, after);
  storage.fail = (key, value) => key === 'ycy_tavern_chat_card' && value.includes('"new"');
  let valid = true;
  const stale = store.commitConversationSnapshot('card', after, next, () => valid);
  valid = false;
  assert.equal(await stale, false);
  assert.equal((await store.getSessionAsync('card'))[0].id, 'old');
  assert.equal(await store.commitConversationSnapshot('card', after, next, () => true), true);
  assert.equal((await repo.loadTavernSessionRecord('card')).messages[0].id, 'new');
  assert.equal((await repo.loadTavernBranchRecord('card')).library.activeSessionId, next.activeSessionId);
});

test('#6 merge leaves pending deletion alone; overwrite is explicit', async (t) => {
  const { sync, data, crypto } = await setup(t, false);
  sync.saveTavernNasSyncConfig(opts);
  const card = { id: 'removed', name: 'Remote', source: 'imported_json' };
  const envelope = await crypto.encryptSyncPayload(card, opts.passphrase, opts.vaultId);
  sync.queueTavernSyncMutation({ kind: 'card', id: 'removed', action: 'delete' });
  sync.setTavernSyncHttpTransport(async ({ url }) => response(url.endsWith('/manifest')
    ? { ok: true, items: { 'card:removed': { kind: 'card', id: 'removed' } } }
    : { ok: true, envelope }));
  const store = data.TavernStore.getInstance();
  assert.equal((await sync.pullTavernDataFromNas('merge')).cardsRestored, 0);
  assert.ok(!store.getCards().some(({ id }) => id === 'removed'));
  assert.deepEqual(sync.loadTavernNasSyncState().pendingDeletes, ['card:removed']);
  assert.equal((await sync.pullTavernDataFromNas('overwrite')).cardsRestored, 1);
  assert.deepEqual(sync.loadTavernNasSyncState().pendingDeletes, []);
});

test('#7 Web verified redirects are manual and opaque ones are rejected', async (t) => {
  const { url } = await setup(t, false);
  const recorded = [];
  globalThis.fetch = async (address, options) => {
    recorded.push([address, options.redirect]);
    if (recorded.length === 1) return new Response(null, { status: 302, headers: { location: '/fixture.json' } });
    return new Response(cardJson, { headers: { 'content-type': 'application/json' } });
  };
  assert.equal((await url.fetchCharacterCardFromUrl('https://cards.example.invalid/start')).card.name, 'Fixture');
  assert.deepEqual(recorded, [['https://cards.example.invalid/start', 'manual'], ['https://cards.example.invalid/fixture.json', 'manual']]);
  globalThis.fetch = async () => ({ type: 'opaqueredirect' });
  await assert.rejects(url.fetchCharacterCardFromUrl('https://cards.example.invalid/opaque'), /无法验证重定向/);
});

test('#8 queue changes made during the statistics ping survive a push', async (t) => {
  const { sync } = await setup(t, false);
  sync.saveTavernNasSyncConfig(opts);
  let entered, release;
  const ping = new Promise((resolve) => { entered = resolve; });
  const gate = new Promise((resolve) => { release = resolve; });
  sync.setTavernSyncHttpTransport(async ({ url }) => {
    if (url.endsWith('/ping')) { entered(); await gate; }
    return response({ ok: true, items: {} });
  });
  const sending = sync.pushTavernDataToNas({ fullScan: true });
  await ping;
  sync.queueTavernSyncMutation({ kind: 'card', id: 'during_ping', action: 'delete' });
  release();
  assert.equal((await sending).ok, true);
  assert.deepEqual(sync.loadTavernNasSyncState().pendingDeletes, ['card:during_ping']);
});

test('#9 local mutations during remote downloads are captured without echoing restore writes', async (t) => {
  const { sync, events, crypto } = await setup(t, false);
  sync.saveTavernNasSyncConfig(opts);
  const stop = sync.startTavernRealtimeSync();

  const envelope = await crypto.encryptSyncPayload({ cardId: 'origin', messages: [message('from_remote')] }, opts.passphrase, opts.vaultId);
  let unblock, called;
  const gate = new Promise((resolve) => { unblock = resolve; });
  const wait = new Promise((resolve) => { called = resolve; });
  sync.setTavernSyncHttpTransport(async ({ url }) => {
    if (url.endsWith('/manifest')) return response({ ok: true, items: { 'session:origin': { kind: 'session', id: 'origin' } } });
    called();
    await gate;
    return response({ ok: true, envelope });
  });
  const task = sync.pullTavernDataFromNas('merge');
  await wait;
  events.emitTavernSyncMutation('card', 'local_edit', 'upsert');
  unblock();
  const result = await task;
  assert.equal(result.sessionsRestored, 1, result.errors.join(', '));
  assert.deepEqual(sync.loadTavernNasSyncState().pendingKeys, ['card:local_edit']);
  stop();
});

test('#10 serial cold-read backup writes and deletes use the latest list', async (t) => {
  const { backups, repo, storage } = await setup(t);
  const id = 'card', key = 'ycy_tavern_auto_backups_card';
  const previous = { id: 'seed', cardId: id, reason: 'old', createdAt: now, messages: [message('m1')] };
  await repo.saveTavernKvBlob(key, JSON.stringify([previous]), now);
  storage.setItem(key + '__idb_ts', String(now));
  const [first, second, remaining] = await Promise.all([
    backups.saveTavernAutoBackupAsync(id, 'first', [message('m2')]),
    backups.saveTavernAutoBackupAsync(id, 'second', [message('m3')]),
    backups.deleteTavernAutoBackup(id, 'seed'),
  ]);
  assert.ok(first && second);
  assert.deepEqual(remaining.map(({ reason }) => reason), ['second', 'first']);
  assert.deepEqual(JSON.parse((await repo.loadTavernKvBlob(key)).value).map(({ reason }) => reason), ['second', 'first']);
});

test('#11 deleting a card cancels its previous queued archive save', async (t) => {
  const { data, repo } = await setup(t);
  const store = data.TavernStore.getInstance();
  await store.hydrateLargeData();
  assert.ok(await store.addCardAsync({ id: 'card', name: 'Card', source: 'imported_json' }));
  const pending = store.saveChatArchiveAsync('card', [message('m1')]);
  assert.equal(store.deleteCard('card'), true);
  assert.equal(await pending, null);
  assert.equal(await repo.loadTavernArchiveRecord('card'), null);
  assert.deepEqual(await store.getChatArchivesAsync('card'), []);
});

test('#12 JSONL round trip keeps legal IDs, usage, speaker, images and candidate metadata', async (t) => {
  const { jsonl } = await setup(t, false);
  const images = ['https://cards.example.invalid/a.png', 'https://cards.example.invalid/b.png'];
  const usage = { promptTokens: 14, completionTokens: 7, cachedTokens: 0 };
  const msg = { ...message('stable_id', 'hi'), role: 'assistant', hiddenFromAi: true, speakerCardId: 'guest',
    thinking: 'thought', usage, images, candidateReplies: ['hi', 'there'], activeCandidateIndex: 0,
    swipeInfo: [{ speakerCardId: 'guest', usage: { promptTokens: 9, cachedTokens: 2 }, images }] };
  const txt = jsonl.exportSillyTavernJsonl({ name: 'Fixture' }, 'Player', [msg, msg]);
  const result = jsonl.parseSillyTavernJsonl(txt).messages;
  assert.equal(result[0].id, 'stable_id');
  assert.notEqual(result[1].id, 'stable_id');
  assert.equal(result[0].speakerCardId, 'guest');
  assert.equal(result[0].hiddenFromAi, true);
  assert.equal(result[0].thinking, 'thought');
  assert.deepEqual(result[0].usage, usage);
  assert.deepEqual(result[0].images, images);
  assert.deepEqual(result[0].swipeInfo[0].usage, { promptTokens: 9, cachedTokens: 2 });
  assert.equal(result[0].swipeInfo[0].speakerCardId, 'guest');
  assert.deepEqual(result[0].swipeInfo[0].images, images);
});

test('#13 and #14 PNG preflight and shared wallpaper validation round trip', async (t) => {
  const { data, card } = await setup(t, false);
  const parser = card.TavernCardParser;
  const valid = data.normalizeTavernCard({ id: 'card', name: 'Fixture', tag: '', source: 'imported_json',
    sceneWallpaperFit: 'contain', sceneWallpaperBlur: 12 });
  const loaded = parser.parseJsonCard(parser.exportJsonCard(valid));
  assert.equal(loaded.sceneWallpaperFit, 'contain');
  assert.equal(loaded.sceneWallpaperBlur, 12);
  const safe = await parser.exportCardToPng(valid, png);
  assert.match(await parser.readEmbeddedCharacterJsonAsync(await safe.arrayBuffer()), /sceneWallpaperBlur/);
  const heavy = { ...valid, sceneWallpaper: 'data:video/mp4;base64,' + 'A'.repeat(4_000_000) };
  await assert.rejects(parser.exportCardToPng(heavy, png), /10 MB.*JSON/);
});

test('#15 long composite draft IDs remain readable, and quota keeps the updated draft in RAM', async (t) => {
  const { draft, storage } = await setup(t, false);
  const id = 'a'.repeat(160), session = 'b'.repeat(80);
  assert.equal(draft.saveTavernInputDraft(id, session, 'original'), true);
  assert.equal(draft.loadTavernInputDraft(id, session), 'original');
  storage.fail = () => true;
  assert.equal(draft.saveTavernInputDraft(id, session, 'unsent'), false);
  assert.equal(draft.loadTavernInputDraft(id, session), 'unsent');
  assert.match(storage.getItem('ycy_tavern_input_drafts_v1'), /original/);
});

test('#16 shared worldbooks require express selection to receive private memories', async (t) => {
  const { memory } = await setup(t, false);
  const book = { id: 'shared', name: '共享记忆书', entries: [], boundCardIds: ['a', 'b'] };
  const proposal = { id: 'p1', action: 'add', name: 'fact', keywords: ['key'], content: 'story', category: 'event' };
  const result = memory.applyMemoryBookProposalsToWorldbooks({ id: 'a', name: 'A' }, [proposal], { booksOverride: [book], persist: false });
  assert.notEqual(result.bookId, book.id);
  assert.deepEqual(result.books.find((b) => b.id === result.bookId).boundCardIds, ['a']);
  assert.deepEqual(result.books.find((b) => b.id === book.id).entries, []);
});

test('#17 native HEAD applies before GET; Web stream aborts as soon as byte cap is crossed', async (t) => {
  const { native, url } = await setup(t, false);
  const endpoint = 'https://cards.example.invalid/fixture';
  const cfg = { url: endpoint, timeoutMs: 100, maxBytes: 10, responseType: 'arraybuffer', requireLengthPreflight: true };
  const requests = [];
  const http = {
    request: async (req) => { requests.push(req); return { url: req.url, status: 200, headers: { 'Content-Length': '11' } }; },
    get: async () => { throw new Error('GET should not be reached'); },
  };
  await assert.rejects(native.capacitorSafePublicHttpsGet(cfg, http), /安全上限/);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, 'HEAD');
  assert.equal(requests[0].disableRedirects, true);
  let signal;
  globalThis.fetch = async (_url, options) => {
    signal = options.signal;
    return new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(url.MAX_CARD_URL_IMPORT_BYTES + 1)); controller.close(); },
    }));
  };
  await assert.rejects(url.fetchCharacterCardFromUrl(endpoint), /安全上限/);
  assert.equal(signal.aborted, true);
});

test('#18 URL byte parser falls back to ZIP for a PNG-covered CHARX with no PNG metadata', async (t) => {
  const { zip, url } = await setup(t, false);
  const container = zip.buildZipBytes([{ path: 'card.json', data: new TextEncoder().encode(cardJson) }]);
  const bytes = Uint8Array.from(Buffer.concat([png, container]));
  assert.equal(url.detectCardFormatFromBytes(bytes), 'png');
  assert.equal((await url.parseCharacterCardFromBytes(bytes)).name, 'Fixture');
});

test('#19 heading and return count describe the same cleaned novel sections', async (t) => {
  const { novel } = await setup(t, false);
  const text = novel.exportTavernChatAsNovel({ id: 'card', name: 'A', scenario: '' }, [
    message('first', '正文'), message('panel', '<StatusBlock>状态</StatusBlock>'),
  ], { format: 'md' });
  assert.equal(text.exportedCount, 1);
  assert.match(text.content, /共 1 节/);
});
