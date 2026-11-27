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

test('Wave 24 #1: In-World Messages Inbox parses quick SMS, toggles read state, and builds @D2 prompt', async () => {
  setupMockLocalStorage();
  const iwMod = await loadBundledModule('src/core/tavern/tavernInWorldMessages.ts');

  const parsed = iwMod.parseQuickSmsCommand('匿名线人：今晚十点码头仓库见，切勿单枪匹马');
  assert.deepEqual(parsed, { sender: '匿名线人', body: '今晚十点码头仓库见，切勿单枪匹马' });

  let state = iwMod.deliverInWorldMessage(iwMod.createDefaultInWorldMessagesState(), parsed.sender, parsed.body, 'sms');
  assert.equal(state.enabled, true);
  assert.equal(state.messages.length, 1);
  assert.equal(state.messages[0].unread, true);

  const prompt = iwMod.buildInWorldMessagesPromptBlock(state);
  assert.ok(prompt.includes('[In-Universe Inbox'));
  assert.ok(prompt.includes('匿名线人'));
  assert.ok(prompt.includes('1 条未读'));

  state = iwMod.toggleInWorldMessageRead(state, state.messages[0].id);
  assert.equal(state.messages[0].unread, false);
  iwMod.saveTavernInWorldMessages('card_iw_1', state);
  assert.equal(iwMod.loadTavernInWorldMessages('card_iw_1').messages.length, 1);
});

test('Wave 24 #2 & #3: Contracts/Oaths Ledger & Psychological Operating Profile build structured prompt blocks', async () => {
  setupMockLocalStorage();
  const oathMod = await loadBundledModule('src/core/tavern/tavernContractsLedger.ts');
  const psychMod = await loadBundledModule('src/core/tavern/tavernPsychProfile.ts');

  let ledger = oathMod.createDefaultContractsLedgerState();
  ledger = oathMod.addOathEntry(ledger, '天亮前绝不向外界透露密道入口', '林雪 × 玩家', 'blood_oath', '彻底决裂');
  ledger = oathMod.addOathEntry(ledger, '替她找回失落的银怀表', '林雪 × 玩家', 'promise');
  ledger = oathMod.setOathStatus(ledger, ledger.oaths[0].id, 'broken');

  const oathPrompt = oathMod.buildContractsLedgerPromptBlock(ledger);
  assert.ok(oathPrompt.includes('[Active Oaths, Deals & Binding Promises]'));
  assert.ok(oathPrompt.includes('天亮前绝不向外界透露密道入口'));
  assert.ok(oathPrompt.includes('已被打破的旧誓'));

  let psych = psychMod.applyPsychArchetype(psychMod.createDefaultPsychProfileState(), 'guarded_fortress');
  const psychPrompt = psychMod.buildPsychProfilePromptBlock(psych, '林雪');
  assert.ok(psychPrompt.includes('[Character Psychological Operating Profile — 林雪]'));
  assert.ok(psychPrompt.includes('情绪雷区'));
  assert.ok(psychPrompt.includes('隐秘软肋'));
});

test('Wave 24 #4 & #5: Story Milestones Album, Output Blueprints, Backup Keys & Slash Commands', async () => {
  setupMockLocalStorage();
  const msMod = await loadBundledModule('src/core/tavern/tavernMilestones.ts');
  const bpMod = await loadBundledModule('src/core/tavern/tavernOutputBlueprint.ts');
  const backupMod = await loadBundledModule('src/core/tavern/signInCodeEngine.ts');
  const slashMod = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  let ms = msMod.addStoryMilestone(
    msMod.createDefaultMilestonesState(),
    '雨夜钟楼共披风衣',
    '暴雨突至时他将自己的风衣披在玩家肩上',
    { quoteExcerpt: '别着凉了，笨蛋。', floorRef: 24 },
  );
  const msPrompt = msMod.buildMilestonesPromptBlock(ms);
  assert.ok(msPrompt.includes('[Core Shared Memories & Milestones'));
  assert.ok(msPrompt.includes('雨夜钟楼共披风衣'));
  assert.ok(msPrompt.includes('#24楼'));

  const bp = { ...bpMod.createDefaultOutputBlueprintState(), enabled: true, presetId: 'inner_thought_footer' };
  const bpPrompt = bpMod.buildOutputBlueprintPromptBlock(bp);
  assert.ok(bpPrompt.includes('[Response Structure Blueprint]'));
  assert.ok(bpPrompt.includes('心声'));

  for (const key of [
    'ycy_tavern_inworld_msgs_v1',
    'ycy_tavern_contracts_ledger_v1',
    'ycy_tavern_psych_profile_v1',
    'ycy_tavern_milestones_v1',
    'ycy_tavern_output_blueprint_v1',
  ]) {
    assert.equal(backupMod.SignInCodeEngine.isBackupKey(key), true, `backup key missing: ${key}`);
  }

  const calls = [];
  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    manageInWorldMessages: (a) => { calls.push(['sms', a]); return 'ok'; },
    manageContractsLedger: (a) => { calls.push(['oaths', a]); return 'ok'; },
    openPsychProfile: () => { calls.push(['psyche']); return 'ok'; },
    manageMilestones: (a) => { calls.push(['milestone', a]); return 'ok'; },
    openOutputBlueprint: () => { calls.push(['blueprint']); return 'ok'; },
  };
  for (const cmd of ['/sms 神秘人: 小心身后', '/oaths', '/vow 绝不背叛', '/psyche', '/milestone 初次坦白', '/blueprint']) {
    const res = await slashMod.executeTavernSlashScript(cmd, host);
    assert.equal(res.handled, true, `should handle ${cmd}`);
  }
  assert.equal(calls.length, 6);
  assert.ok(slashMod.getTavernInputAutocompleteSuggestions('/sms')?.items?.some((i) => i.token === '/sms'));
  assert.ok(slashMod.getTavernInputAutocompleteSuggestions('/blueprint')?.items?.some((i) => i.token === '/blueprint'));
});
