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

test('Wave 22 #1: Structured Inventory supports starter kits, currency, equip toggle, slash args, and @D2 prompt block', async () => {
  setupMockLocalStorage();
  const invMod = await loadBundledModule('src/core/tavern/tavernInventory.ts');

  let state = invMod.applyInventoryStarterKit(invMod.createDefaultInventoryState(), 'fantasy_adventurer');
  assert.equal(state.enabled, true);
  assert.equal(state.currencyAmount, 50);
  assert.equal(state.items.length, 3);

  const addCmd = invMod.applyInventoryCommandArg(state, 'add 银质怀表 1');
  assert.ok(addCmd);
  state = addCmd.next;
  assert.ok(state.items.some((i) => i.name === '银质怀表' && i.quantity === 1));

  const goldCmd = invMod.applyInventoryCommandArg(state, 'gold +120');
  assert.ok(goldCmd);
  state = goldCmd.next;
  assert.equal(state.currencyAmount, 170);

  const useCmd = invMod.applyInventoryCommandArg(state, 'use 治疗药水 2');
  assert.ok(useCmd);
  state = useCmd.next;
  assert.equal(state.items.some((i) => i.name === '治疗药水'), false);

  const prompt = invMod.buildInventoryPromptBlock(state);
  assert.ok(prompt.includes('[Character Inventory & Equipment]'));
  assert.ok(prompt.includes('170 金币'));
  assert.ok(prompt.includes('精钢短剑'));

  invMod.saveTavernInventory('card_inv_1', state);
  const reloaded = invMod.loadTavernInventory('card_inv_1');
  assert.equal(reloaded.currencyAmount, 170);
  assert.equal(reloaded.items.length, state.items.length);
});

test('Wave 22 #2: Mystery Clue Board tracks epistemic secrets vs unresolved clues and builds anti-metagaming prompt', async () => {
  setupMockLocalStorage();
  const clueMod = await loadBundledModule('src/core/tavern/tavernClueBoard.ts');

  let state = clueMod.createDefaultClueBoardState();
  state = clueMod.addClueBoardItem(state, '玩家的真实卧底代号', '除非亲眼看见暗号否则角色绝不知情', 'secret_hidden_from_char', '主角', 5);
  state = clueMod.addClueBoardItem(state, '书柜暗格里的褪色信笺', '需在午夜后调查', 'unresolved', '管家', 9);

  const prompt = clueMod.buildClueBoardPromptBlock(state, '林雪');
  assert.ok(prompt.includes('[Active Foreshadowing & Epistemic Boundaries]'));
  assert.ok(prompt.includes('林雪目前尚不知情'));
  assert.ok(prompt.includes('玩家的真实卧底代号'));
  assert.ok(prompt.includes('书柜暗格里的褪色信笺'));

  const firstId = state.clues[0].id;
  state = clueMod.updateClueStatus(state, firstId, 'resolved', '已在第14楼揭晓');
  const promptAfter = clueMod.buildClueBoardPromptBlock(state, '林雪');
  assert.equal(promptAfter.includes('书柜暗格里的褪色信笺'), false);
});

test('Wave 22 #3: Dynamic Word-Ban Guardrail builds provider-agnostic prompt & audits AI reply hits', async () => {
  setupMockLocalStorage();
  const banMod = await loadBundledModule('src/core/tavern/tavernWordBan.ts');

  let state = banMod.createDefaultWordBanState();
  state.enabled = true;
  state = banMod.addCustomWordBan(state, '淡淡一笑', '改用具体的微表情或动作');

  const prompt = banMod.buildWordBanPromptBlock(state);
  assert.ok(prompt.includes('[Lexical Guardrail'));
  assert.ok(prompt.includes('勾起一抹'));
  assert.ok(prompt.includes('淡淡一笑'));
  assert.ok(prompt.includes('改用具体的微表情或动作'));

  const hits = banMod.auditTextAgainstWordBan('他唇角勾起一抹冷笑，随后淡淡一笑，空气仿佛凝固。', state);
  assert.ok(hits.some((h) => h.phrase === '勾起一抹' && h.count === 1));
  assert.ok(hits.some((h) => h.phrase === '淡淡一笑' && h.count === 1));
  assert.ok(hits.some((h) => h.phrase === '空气仿佛凝固' && h.count === 1));

  state = banMod.removeCustomWordBan(state, '淡淡一笑');
  assert.equal(state.customEntries.length, 0);
});

test('Wave 22 #4 & #5: Narrative POV Style Lock, Story Arc Beat Sheet, Backup Keys & Slash Commands', async () => {
  setupMockLocalStorage();
  const styleMod = await loadBundledModule('src/core/tavern/tavernNarrativeStyle.ts');
  const arcMod = await loadBundledModule('src/core/tavern/tavernArcBeats.ts');
  const backupMod = await loadBundledModule('src/core/tavern/signInCodeEngine.ts');
  const slashMod = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  let style = styleMod.createDefaultNarrativeStyleState();
  const povRes = styleMod.applyPovCommandArg(style, '2');
  assert.ok(povRes);
  style = { ...povRes.next, lengthMode: 'standard', tonePreset: 'cinematic_noir', useCornerQuotes: true };
  const stylePrompt = styleMod.buildNarrativeStylePromptBlock(style);
  assert.ok(stylePrompt.includes('[Narrative POV & Prose Contract]'));
  assert.ok(stylePrompt.includes('第二人称'));
  assert.ok(stylePrompt.includes('严禁越俎代庖'));
  assert.ok(stylePrompt.includes('直角引号「」'));

  let arc = arcMod.applyArcTemplate(arcMod.createDefaultArcBeatsState(), 'three_act');
  assert.equal(arc.beats.length, 6);
  const arcPrompt1 = arcMod.buildArcBeatsPromptBlock(arc);
  assert.ok(arcPrompt1.includes('1/6'));
  assert.ok(arcPrompt1.includes('日常建立'));
  assert.ok(arcPrompt1.includes('激励事件'));

  arc = arcMod.advanceToNextArcBeat(arc);
  assert.equal(arc.currentBeatIndex, 1);
  assert.equal(arc.beats[0].completed, true);

  for (const key of [
    'ycy_tavern_inventory_v1',
    'ycy_tavern_clue_board_v1',
    'ycy_tavern_word_ban_v1',
    'ycy_tavern_narrative_style_v1',
    'ycy_tavern_arc_beats_v1',
  ]) {
    assert.equal(backupMod.SignInCodeEngine.isBackupKey(key), true, `backup key missing: ${key}`);
  }

  const calls = [];
  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    manageInventory: (a) => { calls.push(['inv', a]); return 'ok'; },
    manageClueBoard: (a) => { calls.push(['clues', a]); return 'ok'; },
    manageWordBan: (a) => { calls.push(['banword', a]); return 'ok'; },
    manageNarrativeStyle: (a) => { calls.push(['pov', a]); return 'ok'; },
    manageArcBeats: (a) => { calls.push(['arc', a]); return 'ok'; },
  };
  for (const cmd of ['/inv gold +50', '/bag', '/clues add 神秘怀表', '/banword add 微微一怔', '/pov 3', '/arc next']) {
    const res = await slashMod.executeTavernSlashScript(cmd, host);
    assert.equal(res.handled, true, `should handle ${cmd}`);
  }
  assert.equal(calls.length, 6);
  assert.ok(slashMod.getTavernInputAutocompleteSuggestions('/inv')?.items?.some((i) => i.token === '/inv'));
  assert.ok(slashMod.getTavernInputAutocompleteSuggestions('/arc')?.items?.some((i) => i.token === '/arc'));
});
