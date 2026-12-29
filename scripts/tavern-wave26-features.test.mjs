import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

test('Wave 26 #1 & #2: Hardware slash parser, STscript integration, and Shock badge formatter', async () => {
  const {
    parseShockSlashInvocation,
    formatShockBadgeLabel,
    isShockHardwareToolName,
  } = await loadBundledModule('src/core/tavern/tavernShockTagBridge.ts');
  const {
    executeTavernSlashScript,
    isTavernSlashScript,
  } = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  assert.equal(isTavernSlashScript('/ems AB 25 6'), true);
  assert.equal(isTavernSlashScript('/wave tide 8'), true);
  assert.equal(isTavernSlashScript('/toy pattern=edging_tease duration=25'), true);
  assert.equal(isTavernSlashScript('/enema drain 12'), true);
  assert.equal(isTavernSlashScript('/shock-stop'), true);
  assert.equal(isTavernSlashScript('/shock-status'), true);

  // Positional & named parsing + safety bounds
  assert.equal(parseShockSlashInvocation('ems', 'AB 999 999'), null);
  assert.deepEqual(parseShockSlashInvocation('wave', 'channel=A name=electric_sting duration=8'), {
    tool: 'send_ems_wave',
    args: { channel: 'A', wave_name: 'electric_sting', duration_sec: 8 },
  });
  assert.equal(parseShockSlashInvocation('toy', 'turbo=99'), null);
  assert.deepEqual(parseShockSlashInvocation('toy', 'turbo=8'), {
    tool: 'toy_turbo', args: { duration_sec: 8 },
  });
  assert.deepEqual(parseShockSlashInvocation('enema', 'drain 15'), {
    tool: 'enema_drain',
    args: { duration_sec: 15 },
  });

  // Badge formatter
  assert.equal(isShockHardwareToolName('set_ems_strength'), true);
  assert.equal(isShockHardwareToolName('roll_dice'), false);
  assert.match(formatShockBadgeLabel('set_ems_strength', { channel: 'AB', strength: 25, duration_sec: 6 }), /电击 AB.*25.*6s/);
  assert.match(formatShockBadgeLabel('emergency_stop', {}), /安全急停/);

  // STscript pipeline invokes executeHardwareCommand & pipes result
  const received = [];
  const notices = [];
  const res = await executeTavernSlashScript('/ems AB 18 5 | /echo 已执行:{{pipe}}', {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (m) => notices.push(m),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    executeHardwareCommand: async (tool, args) => {
      received.push({ tool, args });
      return { ok: true, summary: 'EMS OK' };
    },
  });
  assert.equal(res.handled, true);
  assert.equal(received.length, 1);
  assert.equal(received[0].tool, 'set_ems_strength');
  assert.deepEqual(received[0].args, { channel: 'AB', strength: 18, duration_sec: 5 });
  assert.ok(notices.some((n) => n.includes('已执行:EMS OK')));
});

test('Wave 26 #3 & #7: Generation shockTagPromptDepth & per-card CFG/negativePrompt overrides normalize safely', async () => {
  const { normalizeTavernGenerationConfig } = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const { normalizeTavernCardOverride } = await loadBundledModule('src/core/tavern/tavernCardOverrides.ts');

  const g1 = normalizeTavernGenerationConfig({ shockTagPromptDepth: 99 });
  assert.equal(g1.shockTagPromptDepth, 6);
  const g0 = normalizeTavernGenerationConfig({ shockTagPromptDepth: 0 });
  assert.equal(g0.shockTagPromptDepth, 0);

  const ov = normalizeTavernCardOverride({
    cfgScale: 9.5,
    negativePrompt: '  不要出戏  ',
  });
  assert.ok(ov);
  assert.equal(ov.cfgScale, 5);
  assert.equal(ov.negativePrompt, '不要出戏');
  assert.equal(normalizeTavernCardOverride({ cfgScale: 0, negativePrompt: '   ' }), null);
});

test('Wave 26 #5: Per-card & per-branch input draft persistence isolates branches and clears on empty', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
  const {
    loadTavernInputDraft,
    saveTavernInputDraft,
    clearTavernInputDraft,
  } = await loadBundledModule('src/core/tavern/tavernInputDrafts.ts');

  saveTavernInputDraft('card_a', 'main', '主线未写完的台词');
  saveTavernInputDraft('card_a', 'branch_2', '平行分支草稿');
  saveTavernInputDraft('card_b', 'main', '角色 B 草稿');

  assert.equal(loadTavernInputDraft('card_a', 'main'), '主线未写完的台词');
  assert.equal(loadTavernInputDraft('card_a', 'branch_2'), '平行分支草稿');
  assert.equal(loadTavernInputDraft('card_b', 'main'), '角色 B 草稿');

  clearTavernInputDraft('card_a', 'main');
  assert.equal(loadTavernInputDraft('card_a', 'main'), '');
  assert.equal(loadTavernInputDraft('card_a', 'branch_2'), '平行分支草稿');
});

test('Wave 26 #6: Vector memory index stats & clear helpers work safely even without IndexedDB', async () => {
  const {
    getTavernVectorIndexStats,
    clearTavernVectorIndex,
  } = await loadBundledModule('src/core/tavern/tavernVectorMemory.ts');

  const stats = await getTavernVectorIndexStats('card_demo');
  assert.equal(typeof stats.totalEntries, 'number');
  assert.equal(typeof stats.cardEntries, 'number');
  assert.equal(typeof stats.approxBytes, 'number');

  const removed = await clearTavernVectorIndex('card_demo');
  assert.equal(typeof removed, 'number');
});

test('Wave 26 #4, #8, #9, #10 UI & build contract checks + strict zero forbidden string invariant', () => {
  const chatTab = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const msgItem = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const apiTab = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8'));
  const extPanel = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernExtensionsPanel.tsx'), 'utf8');
  const cardsTab = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardStudioAdvancedSteps.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardManagementBars.tsx'), 'utf8'));
  const viteCfg = fs.readFileSync(path.resolve(ROOT, 'vite.config.ts'), 'utf8');
  const audioPlayer = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernAudioPlayer.tsx'), 'utf8');

  assert.equal(chatTab.includes('好感'), false, 'TavernChatTab.tsx must never contain forbidden string');
  assert.match(chatTab, /runTavernHardwareSlashCommand/);
  assert.match(chatTab, /shockActionToast/);
  assert.match(chatTab, /shock_tag_bridge_protocol/);
  assert.match(chatTab, /loadTavernInputDraft/);
  assert.match(chatTab, /getTavernCardOverride/);
  assert.match(msgItem, /formatShockBadgeLabel/);
  assert.match(msgItem, /TavernAudioPlayer/);
  assert.match(audioPlayer, /ycy:tavern-audio-exclusive-play/);
  assert.match(apiTab, /highlightMatchingSettingsInDom/);
  assert.match(apiTab, /shockTagPromptDepth/);
  assert.match(extPanel, /vectorizeChatMessagesBatch/);
  assert.match(extPanel, /clearTavernVectorIndex/);
  assert.match(cardsTab, /cfgScale/);
  assert.match(cardsTab, /批量开硬件/);
  assert.match(viteCfg, /tavern-utilities/);
});
