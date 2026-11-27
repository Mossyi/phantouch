import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import esbuild from 'esbuild';

const ROOT = process.cwd();

async function loadBundledModule(relPath) {
  const abs = path.resolve(ROOT, relPath);
  const res = await esbuild.build({
    entryPoints: [abs],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

function setupMockLocalStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(String(k)); },
    clear: () => { store.clear(); },
    key: (i) => Array.from(store.keys())[i] ?? null,
    get length() { return store.size; },
  };
  return store;
}

test('Wave 23 #1: Spatial Location Map supports preset loading, fast-travel query, custom node links, and @D2 prompt', async () => {
  setupMockLocalStorage();
  const mapMod = await loadBundledModule('src/core/tavern/tavernLocationMap.ts');

  let state = mapMod.applyLocationMapPreset(mapMod.createDefaultLocationMapState(), 'twilight_manor');
  assert.equal(state.enabled, true);
  assert.equal(state.currentLocationId, 'foyer');
  assert.equal(state.locations.length, 5);

  const move = mapMod.travelToLocationByQuery(state, '藏书室');
  assert.ok(move);
  state = move.next;
  assert.equal(state.currentLocationId, 'library');
  assert.equal(state.travelLog.length, 1);

  state = mapMod.addMapLocationNode(state, '钟楼阳台', '三层', '寒风凛冽可俯瞰全庄园', true);
  const prompt = mapMod.buildLocationMapPromptBlock(state);
  assert.ok(prompt.includes('[Spatial Location & Nearby Map'));
  assert.ok(prompt.includes('藏书室'));
  assert.ok(prompt.includes('钟楼阳台'));

  mapMod.saveTavernLocationMap('card_map_1', state);
  const loaded = mapMod.loadTavernLocationMap('card_map_1');
  assert.equal(loaded.currentLocationId, 'library');
  assert.equal(loaded.locations.length, 6);
});

test('Wave 23 #2 & #3: Wardrobe Outfit Switcher & Character Speech Fingerprint prompt generation and persistence', async () => {
  setupMockLocalStorage();
  const wardMod = await loadBundledModule('src/core/tavern/tavernWardrobe.ts');
  const speechMod = await loadBundledModule('src/core/tavern/tavernSpeechStyle.ts');

  let ward = wardMod.seedWardrobeStarters(wardMod.createDefaultWardrobeState());
  assert.equal(ward.outfits.length, 4);
  const sw = wardMod.applyOutfitCommandArg(ward, '雨夜行动');
  assert.ok(sw);
  ward = sw.next;
  const st = wardMod.applyOutfitCommandArg(ward, 'state 被暴雨淋透');
  assert.ok(st);
  ward = st.next;

  const wardPrompt = wardMod.buildWardrobePromptBlock(ward, '雾岛凛');
  assert.ok(wardPrompt.includes('[Active Outfit & Appearance — 雾岛凛]'));
  assert.ok(wardPrompt.includes('雨夜行动'));
  assert.ok(wardPrompt.includes('被暴雨淋透'));

  let speech = speechMod.applySpeechStyleStarter(speechMod.createDefaultSpeechStyleState(), 'cool_tsundere');
  const speechPrompt = speechMod.buildSpeechStylePromptBlock(speech, '雾岛凛');
  assert.ok(speechPrompt.includes('[Character Voice & Speech Fingerprint — 雾岛凛]'));
  assert.ok(speechPrompt.includes('哼，少自作多情了'));
  assert.ok(speechPrompt.includes('语气禁区'));
});

test('Wave 23 #4: Faction Reputation derives standing tiers, adjusts clamped values, and builds @D3 prompt', async () => {
  setupMockLocalStorage();
  const facMod = await loadBundledModule('src/core/tavern/tavernFactions.ts');

  let state = facMod.applyFactionStarterPack(facMod.createDefaultFactionsState(), 'fantasy_realm');
  assert.equal(state.factions.length, 3);
  const adj = facMod.adjustFactionReputation(state, '骑士团', 60);
  assert.ok(adj.matched);
  assert.equal(adj.matched.reputation, 80);
  assert.ok(facMod.deriveFactionStandingTier(80).label.includes('崇拜'));
  assert.ok(facMod.deriveFactionStandingTier(-85).label.includes('死敌'));

  const prompt = facMod.buildFactionsPromptBlock(adj.next);
  assert.ok(prompt.includes('[World Factions & Macro Standing]'));
  assert.ok(prompt.includes('银翼骑士团'));
  assert.ok(prompt.includes('+80'));
});

test('Wave 23 #5: Timed Status Effects auto-decrement per turn, auto-expire at 0, register backup keys, and dispatch slash commands', async () => {
  setupMockLocalStorage();
  const effMod = await loadBundledModule('src/core/tavern/tavernStatusEffects.ts');
  const backupMod = await loadBundledModule('src/core/tavern/signInCodeEngine.ts');
  const slashMod = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  let state = effMod.createDefaultStatusEffectsState();
  state = effMod.addStatusEffectItem(state, { name: '🍷 微醺上头', target: 'char', category: 'physical', effectNote: '语调变软', remainingTurns: 2 });
  state = effMod.addStatusEffectItem(state, { name: '⛓️ 束缚受限', target: 'char', category: 'special', effectNote: '难以脱身', remainingTurns: null });

  const prompt = effMod.buildStatusEffectsPromptBlock(state, '苏晴', '旅人');
  assert.ok(prompt.includes('[Active Status Effects & Temporary Conditions]'));
  assert.ok(prompt.includes('微醺上头'));
  assert.ok(prompt.includes('剩余2轮'));

  const tick1 = effMod.tickStatusEffectsTurn(state);
  assert.equal(tick1.expiredNames.length, 0);
  assert.equal(tick1.next.effects.find((e) => e.name.includes('微醺')).remainingTurns, 1);

  const tick2 = effMod.tickStatusEffectsTurn(tick1.next);
  assert.deepEqual(tick2.expiredNames, ['🍷 微醺上头']);
  assert.equal(tick2.next.effects.length, 1);
  assert.equal(tick2.next.effects[0].name, '⛓️ 束缚受限');

  for (const key of [
    'ycy_tavern_location_map_v1',
    'ycy_tavern_wardrobe_v1',
    'ycy_tavern_speech_style_v1',
    'ycy_tavern_factions_v1',
    'ycy_tavern_status_effects_v1',
  ]) {
    assert.equal(backupMod.SignInCodeEngine.isBackupKey(key), true, `backup key missing: ${key}`);
  }

  const calls = [];
  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    manageLocationMap: (a) => { calls.push(['map', a]); return 'ok'; },
    manageWardrobe: (a) => { calls.push(['outfit', a]); return 'ok'; },
    openSpeechStyle: () => { calls.push(['voice-style']); return 'ok'; },
    manageFactions: (a) => { calls.push(['factions', a]); return 'ok'; },
    manageStatusEffects: (a) => { calls.push(['effects', a]); return 'ok'; },
  };
  for (const cmd of ['/map', '/travel 藏书室', '/outfit 雨夜行动', '/voice-style', '/factions +15 骑士团', '/buff 轻伤']) {
    const res = await slashMod.executeTavernSlashScript(cmd, host);
    assert.equal(res.handled, true, `should handle ${cmd}`);
  }
  assert.equal(calls.length, 6);
  assert.ok(slashMod.getTavernInputAutocompleteSuggestions('/map')?.items?.some((i) => i.token === '/map'));
  assert.ok(slashMod.getTavernInputAutocompleteSuggestions('/effects')?.items?.some((i) => i.token === '/effects'));
});
