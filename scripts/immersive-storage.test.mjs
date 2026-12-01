import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { IDBFactory } from 'fake-indexeddb';

const bundle = await build({ stdin: { contents: `export * from './src/core/tavern/tavernBranchMemory'; export * from './src/core/tavern/tavernChatRepository'; export * from './src/core/tavern/immersiveTemplates'; export * from './src/core/tavern/immersiveTemplateLibrary'; export { SignInCodeEngine } from './src/core/tavern/signInCodeEngine';`, resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
let instance = 0;
const fresh = () => import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}#${++instance}`);
const cardId = 'quota_story';
const key = `ycy_tavern_branch_library_${cardId}`;
const history = [{ id: 'hello', role: 'assistant', content: '旧书店的灯还亮着。' }];

function setup() {
  globalThis.indexedDB = new IDBFactory();
  const values = new Map([['ycy_tavern_chat_quota_story', JSON.stringify(history)], ['unrelated-data', 'keep me']]);
  const storage = {
    get length() { return values.size; }, key(index) { return [...values.keys()][index] ?? null; },
    getItem(name) { return values.get(name) ?? null; }, setItem(name, value) { values.set(name, String(value)); }, removeItem(name) { values.delete(name); },
  };
  globalThis.localStorage = storage;
  return { values, storage, fill: () => { storage.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; } };
}
const enabled = (api, library) => api.activeBranchSession(library).immersiveStory === true;
async function seed(api) {
  const library = api.migrateLegacyBranchMemory({ pinnedMemory: '记得书店的约定。' }, history);
  assert.equal(api.saveBranchLibrary(cardId, library), true);
  await api.loadBranchLibraryAsync(cardId, {}, history);
  return library;
}

test('兼容旧版的记忆缓存写满不再使成功的沉浸开关保存报错', async () => {
  const { storage } = setup(); const api = await fresh(); const library = await seed(api);
  const set = storage.setItem;
  storage.setItem = (name, value) => { if (name.startsWith('ycy_tavern_memory_')) throw new DOMException('full', 'QuotaExceededError'); set(name, value); };
  assert.equal(api.saveBranchLibrary(cardId, api.setActiveSessionImmersive(library, true)), true);
  assert.equal(enabled(api, api.loadBranchLibrary(cardId, {}, history)), true);
});

test('所有 localStorage 写入都失败时仍能开启、重载、关闭，聊天与记忆原样保留', async () => {
  const { values, fill } = setup(); const api = await fresh(); const library = await seed(api);
  const before = new Map(values); fill();
  const configured = api.setActiveImmersiveTemplate(api.setActiveSessionImmersive(library, true), 'cultivation');
  assert.equal(await api.saveBranchLibraryAsync(cardId, configured), true);
  assert.deepEqual(values, before);
  const reloaded = await fresh();
  const on = await reloaded.loadBranchLibraryAsync(cardId, {}, history);
  assert.equal(enabled(reloaded, on), true);
  assert.equal(reloaded.activeBranchSession(on).immersiveTemplateId, 'cultivation');
  assert.equal(on.pinnedMemory, library.pinnedMemory);
  assert.equal(await reloaded.saveBranchLibraryAsync(cardId, reloaded.setActiveSessionImmersive(on, false)), true);
  const again = await fresh();
  assert.equal(enabled(again, await again.loadBranchLibraryAsync(cardId, {}, history)), false);
  assert.deepEqual(values, before);
});

test('缓存恢复后以较新的写入为准，延迟的旧数据库写入不能回滚开关', async () => {
  const { storage, fill } = setup(); const api = await fresh(); const library = await seed(api);
  const set = storage.setItem; fill();
  assert.equal(await api.saveBranchLibraryAsync(cardId, api.setActiveSessionImmersive(library, true)), true);
  const old = await api.loadTavernBranchRecord(cardId);
  storage.setItem = set;
  assert.equal(api.saveBranchLibrary(cardId, api.setActiveSessionImmersive(library, false)), true);
  assert.equal(await api.saveTavernBranchRecord(old), false);
  const again = await fresh();
  assert.equal(enabled(again, await again.loadBranchLibraryAsync(cardId, {}, history)), false);
});

test('编辑内置与自制模板在缓存写满时仍可持久化，恢复默认保留自制模板', async () => {
  const { fill } = setup(); const api = await fresh();
  const customId = api.createCustomImmersiveTemplateId();
  const defaultDefinition = api.IMMERSIVE_TEMPLATES.cultivation;
  const override = { ...defaultDefinition, group: ['自定义传音', ''] };
  const custom = { ...defaultDefinition, title: '个人模板' };
  fill();
  assert.equal(await api.saveImmersiveTemplateLibrary({ cultivation: override, [customId]: custom }), true);
  const reloaded = await fresh();
  const saved = await reloaded.loadImmersiveTemplateLibraryAsync();
  assert.deepEqual(reloaded.getImmersiveTemplate('cultivation', saved), override);
  assert.deepEqual(reloaded.getImmersiveTemplate(customId, saved), custom);
  delete saved.cultivation;
  assert.equal(await reloaded.saveImmersiveTemplateLibrary(saved), true);
  const again = await fresh();
  const afterReset = await again.loadImmersiveTemplateLibraryAsync();
  assert.deepEqual(again.getImmersiveTemplate('cultivation', afterReset), defaultDefinition);
  assert.deepEqual(again.getImmersiveTemplate(customId, afterReset), custom);
});

test('数据库不可用时可以使用本地存储；两者均不可写时返回失败且不改变原设置', async () => {
  const { fill, values } = setup(); globalThis.indexedDB = undefined;
  const api = await fresh(); const library = await seed(api);
  assert.equal(await api.saveBranchLibraryAsync(cardId, api.setActiveSessionImmersive(library, true)), true);
  const before = new Map(values); fill();
  assert.equal(await api.saveBranchLibraryAsync(cardId, api.setActiveSessionImmersive(library, false)), false);
  assert.deepEqual(values, before);
  assert.equal(enabled(api, await api.loadBranchLibraryAsync(cardId, {}, history)), true);
});

test('数据库回退中的设置被完整备份，手动恢复的旧档优先于回退缓存', async () => {
  const { storage, fill } = setup(); const api = await fresh(); const library = await seed(api);
  const set = storage.setItem; fill();
  assert.equal(await api.saveBranchLibraryAsync(cardId, api.setActiveSessionImmersive(library, true)), true);
  const backup = JSON.parse(await api.SignInCodeEngine.generateCompleteBackup('tavern', true));
  assert.equal(enabled(api, backup.snapshot[key].value), true);
  storage.setItem = set;
  const plan = api.SignInCodeEngine.restoreFromCode(JSON.stringify({ snapshot: { [key]: library } }), { extended: true });
  const restored = await api.SignInCodeEngine.flushRestoredAsync(plan);
  assert.equal(restored.success, true, restored.message);
  const again = await fresh();
  assert.equal(enabled(again, await again.loadBranchLibraryAsync(cardId, {}, history)), false);
});

test('清除某张角色卡的分支时会等待正在写入的回退数据，不会重载复活', async () => {
  const { values, fill } = setup(); const api = await fresh(); const library = await seed(api); fill();
  const saving = api.saveBranchLibraryAsync(cardId, api.setActiveSessionImmersive(library, true));
  api.clearBranchLibrary(cardId);
  await saving;
  const again = await fresh();
  assert.equal(enabled(again, await again.loadBranchLibraryAsync(cardId, {}, history)), false);
  assert.equal(values.get('unrelated-data'), 'keep me');
  assert.deepEqual(JSON.parse(values.get('ycy_tavern_chat_quota_story')), history);
});

test('原有第二版聊天数据库升级后聊天和存档均保留', async () => {
  setup();
  const old = await new Promise((resolve, reject) => {
    const request = indexedDB.open('ycy_tavern_chat_repository', 2);
    request.onupgradeneeded = () => { request.result.createObjectStore('sessions', { keyPath: 'cardId' }); request.result.createObjectStore('archives', { keyPath: 'cardId' }); };
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  await new Promise(resolve => {
    const tx = old.transaction(['sessions', 'archives'], 'readwrite');
    tx.objectStore('sessions').put({ cardId, messages: history, updatedAt: 1, version: 1 });
    tx.objectStore('archives').put({ cardId, archives: [{ id: 'original' }], updatedAt: 1, version: 1 });
    tx.oncomplete = resolve;
  });
  old.close(); const api = await fresh(); await seed(api);
  const exported = await api.exportTavernRepository();
  assert.deepEqual(exported.sessions[0].messages, history);
  assert.equal(exported.archives[0].archives[0].id, 'original');
  assert.equal(exported.branchLibraries.length, 1);
});
