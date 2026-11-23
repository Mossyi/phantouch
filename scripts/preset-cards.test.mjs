import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

let moduleLoad = 0;
const loadBundledModule = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({ entryPoints: [entryPoint], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}#${++moduleLoad}`);
};

function installStorage(entries = []) {
  const data = new Map(entries);
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
  return data;
}

test('首次启动只有 Ren，且角色卡字段完整', async () => {
  installStorage();
  const { TavernStore } = await loadBundledModule('../src/core/tavern/tavernData.ts');
  const store = TavernStore.getInstance();
  const card = store.getActiveCard();
  assert.deepEqual(store.getCards().map((entry) => entry.id), ['tavern_ren_cyber_idol']);
  assert.equal(card.id, 'tavern_ren_cyber_idol');
  assert.equal(card.source, 'preset');
  for (const field of ['id', 'name', 'avatar', 'tag', 'description', 'personality', 'scenario', 'firstMessage']) {
    assert.ok(typeof card[field] === 'string' && card[field].trim(), `${card.id} 缺少 ${field}`);
  }
});

test('旧版隐藏其余内置角色，将活动角色切到 Ren 并保留自建卡、导入卡与历史数据', async () => {
  const { HIDDEN_TAVERN_PRESET_CARD_IDS, PRESET_TAVERN_CARDS } = await loadBundledModule('../src/core/tavern/presetCards.ts');
  const template = PRESET_TAVERN_CARDS[0];
  const hidden = [...HIDDEN_TAVERN_PRESET_CARD_IDS].map((id) => ({ ...template, id, name: `原卡-${id}`, description: '用户修改的简介' }));
  assert.equal(hidden.length, 10);
  const custom = { ...template, id: 'my_original', name: '我的角色', source: 'ai_generated' };
  const imported = { ...template, id: 'my_import', name: '导入角色', source: 'imported_json' };
  const chatKey = `ycy_tavern_chat_${hidden[0].id}`;
  const rpgKey = `ycy_tavern_rpg_${hidden[0].id}`;
  const oldChat = JSON.stringify([{ id: 'm1', role: 'assistant', content: '旧对谈' }]);
  const oldRpg = JSON.stringify({ day: 3 });
  const data = installStorage([
    ['ycy_tavern_cards', JSON.stringify([custom, ...hidden, imported])],
    ['ycy_tavern_active_id', hidden[0].id],
    ['ycy_tavern_rpg_enabled', 'true'],
    [chatKey, oldChat],
    [rpgKey, oldRpg],
  ]);
  const { TavernStore } = await loadBundledModule('../src/core/tavern/tavernData.ts');
  const store = TavernStore.getInstance();
  assert.deepEqual(store.getCards().map((entry) => entry.id), [template.id, custom.id, imported.id]);
  assert.equal(store.getCards().find((entry) => entry.id === custom.id)?.source, 'ai_generated');
  assert.equal(store.getActiveCard().id, template.id);
  store.setActiveCard(imported.id);
  assert.equal(data.get(chatKey), oldChat);
  assert.equal(data.get(rpgKey), oldRpg);
  assert.equal(data.get('ycy_tavern_rpg_enabled'), 'true');
  const persisted = JSON.parse(data.get('ycy_tavern_cards'));
  assert.equal(persisted.find((card) => card.id === hidden[0].id)?.description, '用户修改的简介');
  const { TavernStore: ReloadedStore } = await loadBundledModule('../src/core/tavern/tavernData.ts');
  assert.equal(ReloadedStore.getInstance().getActiveCard().id, imported.id);
  assert.deepEqual(ReloadedStore.getInstance().getCards().map((entry) => entry.id), [template.id, custom.id, imported.id]);
});
