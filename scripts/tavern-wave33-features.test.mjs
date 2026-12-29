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

function withMockLocalStorage(fn) {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(String(k)); },
    clear: () => { store.clear(); },
  };
  try {
    return fn(store);
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
}

test('Wave 33 #1 & #3 & #5: Official ST presets, streamFadeIn normalization & Logprobs reroll wiring', async () => {
  const presets = await loadBundledModule('src/core/tavern/tavernOfficialPresets.ts');
  assert.ok(presets.ST_OFFICIAL_SYSPROMPT_PRESETS.length >= 5);
  assert.ok(presets.ST_OFFICIAL_SAMPLER_PRESETS.length >= 4);
  assert.ok(presets.ST_OFFICIAL_SAMPLER_PRESETS.some((p) => p.id === 'universal_creative'));
  assert.ok(presets.ST_OFFICIAL_SYSPROMPT_PRESETS.some((p) => p.id === 'roleplay_immersive'));

  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  assert.equal(gen.normalizeTavernGenerationConfig({}).streamFadeIn, undefined);
  assert.equal(gen.normalizeTavernGenerationConfig({ streamFadeIn: true }).streamFadeIn, true);

  const modalsSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatToolsModals.tsx'), 'utf8');
  assert.ok(modalsSrc.includes('onRerollFromToken'), 'TavernLogprobsModal must support interactive reroll from token');
  assert.ok(modalsSrc.includes('data-st-sampler-presets="true"'), 'TavernQuickSamplerDrawer must expose ST official sampler presets');
});

test('Wave 33 #2 & #4 & #6: Background tasks store, User Lifetime Stats & HapticEngine', async () => {
  const tasks = await loadBundledModule('src/core/tavern/tavernBackgroundTasks.ts');
  let stopped = false;
  tasks.startTavernBackgroundTask({
    id: 't1',
    label: '批量翻译',
    preview: 'hello',
    onStop: () => { stopped = true; },
  });
  tasks.updateTavernBackgroundTask('t1', { preview: 'world' });
  assert.equal(tasks.getTavernBackgroundTasks()[0].preview, 'world');
  assert.equal(tasks.stopTavernBackgroundTask('t1'), true);
  assert.equal(stopped, true);
  tasks.dismissTavernBackgroundTask('t1');
  assert.equal(tasks.getTavernBackgroundTasks().length, 0);

  const statsMod = await loadBundledModule('src/core/tavern/tavernLifetimeStats.ts');
  const now = Date.now();
  const report = statsMod.computeTavernLifetimeStats(
    [
      { id: 'c1', name: '莲', avatar: '✨', lastChattedAt: now },
      { id: 'c2', name: '小空', avatar: '🌙', lastChattedAt: now - 86_400_000 * 3 },
      { id: 'c3', name: '未聊', avatar: '⭐' },
    ],
    (id) => (id === 'c1'
      ? [
          { role: 'user', content: '你好', timestamp: now - 1000 },
          { role: 'assistant', content: '欢迎回来', timestamp: now, candidateReplies: ['欢迎回来', '晚安'], thinkingDurationMs: 2500 },
        ]
      : id === 'c2'
        ? [{ role: 'user', content: '测试', timestamp: now - 86_400_000 * 3 }]
        : []),
  );
  assert.equal(report.totalCards, 3);
  assert.equal(report.chattedCards, 2);
  assert.equal(report.totalSwipes, 1);
  assert.equal(report.totalThinkingMs, 2500);
  assert.equal(report.topCharacters[0].cardId, 'c1');
  assert.ok(report.activeDaysSpan >= 3);

  const haptics = await loadBundledModule('src/core/platform/hapticEngine.ts');
  const maid = await loadBundledModule('src/core/tavern/tavernDataMaid.ts');
  withMockLocalStorage(() => {
    assert.equal(haptics.isTavernHapticsEnabled(), true);
    haptics.setTavernHapticsEnabled(false);
    assert.equal(haptics.isTavernHapticsEnabled(), false);
    assert.equal(haptics.HapticEngine.light(), false);
    const maidReport = maid.scanTavernStorageDataMaid([]);
    assert.ok(!maidReport.items.some((i) => i.storageKey === haptics.TAVERN_HAPTICS_KEY));
  });
});

test('Wave 33 #7, #8, #9: Lazy modal split, single-row thinking chip, chip bar fade, hardware quick presets & invariants', () => {
  assert.ok(fs.existsSync(path.resolve(ROOT, 'src/components/tavern/TavernStoryToolsModals.tsx')));
  assert.ok(fs.existsSync(path.resolve(ROOT, 'src/components/tavern/TavernWorkshopModals.tsx')));
  assert.ok(fs.existsSync(path.resolve(ROOT, 'src/components/tavern/TavernLifetimeStatsModal.tsx')));
  assert.ok(fs.existsSync(path.resolve(ROOT, 'src/components/tavern/TavernStreamingDisplayBar.tsx')));

  const chatSrc = ((fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  assert.equal(chatSrc.includes('好感'), false, 'TavernChatTab.tsx must NEVER contain 好感');
  assert.ok(chatSrc.includes("import('./TavernStoryToolsModals')"));
  assert.ok(chatSrc.includes("import('./TavernWorkshopModals')") || chatSrc.includes("import('./TavernChatAnalysisModals')"));
  assert.ok(chatSrc.includes('<TavernStreamingDisplayBar />'));
  assert.ok(chatSrc.includes('data-chip-bar-fade="true"'));
  assert.ok(chatSrc.includes('handleRerollFromLogprobPrefix'));

  const msgSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  assert.ok(msgSrc.includes('data-thinking-meta-chip="true"'));

  const diagSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernHardwareDiagCard.tsx'), 'utf8');
  assert.ok(diagSrc.includes('data-shock-quick-presets="true"'));
  assert.ok(diagSrc.includes('handleQuickPreset'));

  const cardsSrc = ((fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsAuxModals.tsx'), 'utf8'));
  assert.ok(cardsSrc.includes('data-open-lifetime-stats="true"'));
  assert.ok(cardsSrc.includes('TavernLifetimeStatsModal'));

  const apiSrc = ((fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenPolicyAndPresetsPanel.tsx'), 'utf8'));
  assert.ok(apiSrc.includes('data-st-official-presets-panel="true"'));
  assert.ok(apiSrc.includes('generationConfig.streamFadeIn'));
});
