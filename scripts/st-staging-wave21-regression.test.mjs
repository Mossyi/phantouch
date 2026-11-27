import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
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

test('Wave 21 #1: World Clock supports Gregorian/Fantasy calendars, time skip, due-event alerts, and @D prompt block', async () => {
  setupMockLocalStorage();
  const clockMod = await loadBundledModule('src/core/tavern/tavernWorldClock.ts');

  let state = clockMod.createDefaultWorldClockState();
  state.enabled = true;
  state.baseYear = 2026;
  state.baseMonth = 10;
  state.baseDay = 1;
  state.totalMinutes = 18 * 60 + 30; // 18:30 黄昏

  const snap1 = clockMod.computeWorldClockSnapshot(state);
  assert.equal(snap1.timeLabel, '18:30');
  assert.equal(snap1.periodLabel, '黄昏');
  assert.ok(snap1.dateLabel.startsWith('2026-10-01'));

  // Add scheduled event 2h ahead, then advance 3h so it becomes DUE
  state = clockMod.addWorldClockScheduledEvent(state, '午夜舞会开始', 120, '神秘信使现身');
  const snapBefore = clockMod.computeWorldClockSnapshot(state);
  assert.equal(snapBefore.upcomingEvents.length, 1);
  assert.equal(snapBefore.dueEvents.length, 0);

  const cmdRes = clockMod.applyWorldClockCommandArg(state, '+3h');
  assert.ok(cmdRes, 'should parse +3h');
  state = cmdRes.next;
  const snapAfter = clockMod.computeWorldClockSnapshot(state);
  assert.equal(snapAfter.timeLabel, '21:30');
  assert.equal(snapAfter.periodLabel, '夜晚');
  assert.equal(snapAfter.dueEvents.length, 1);
  assert.equal(snapAfter.dueEvents[0].title, '午夜舞会开始');

  const promptBlock = clockMod.buildWorldClockPromptBlock(state);
  assert.ok(promptBlock.includes('[World Clock & Chronology]'));
  assert.ok(promptBlock.includes('午夜舞会开始'));
  assert.ok(promptBlock.includes('已到期定时事件'));

  // Fantasy calendar & persistence
  const fantasy = clockMod.jumpWorldClockToNextMorning({ ...state, calendarMode: 'fantasy', eraName: '星辉纪元', baseYear: 3, baseMonth: 12, baseDay: 30 }, 7);
  const fSnap = clockMod.computeWorldClockSnapshot(fantasy);
  assert.equal(fSnap.timeLabel, '07:00');
  assert.equal(fSnap.periodLabel, '清晨');
  assert.ok(fSnap.dateLabel.includes('星辉纪元'));

  clockMod.saveTavernWorldClock('card_clock_1', fantasy);
  const reloaded = clockMod.loadTavernWorldClock('card_clock_1');
  assert.equal(reloaded.calendarMode, 'fantasy');
  assert.equal(reloaded.totalMinutes, fantasy.totalMinutes);
});

test('Wave 21 #2: Swipe A/B Comparator computes LCS diff hunks, similarity, and dialogue/char metrics', async () => {
  const cmpMod = await loadBundledModule('src/core/tavern/tavernSwipeCompare.ts');

  const swipeA = '雨点敲打着窗棂。她轻轻叹了口气。\n「你真的决定今晚出发吗？」';
  const swipeB = '雨点敲打着窗棂。她握紧了手中的银钥匙。\n「你真的决定今晚出发吗？」\n「如果是这样，带上这个。」';

  const res = cmpMod.compareTavernSwipes(swipeA, swipeB, 0, 1);
  assert.equal(res.metricsA.dialogueQuoteCount, 1);
  assert.equal(res.metricsB.dialogueQuoteCount, 2);
  assert.equal(res.dialogueDelta, 1);
  assert.ok(res.charDelta > 0);
  assert.ok(res.similarityPercent > 30 && res.similarityPercent < 100);
  assert.ok(res.hunks.some((h) => h.type === 'equal' && h.text.includes('雨点敲打着窗棂')));
  assert.ok(res.hunks.some((h) => h.type === 'removed' && h.text.includes('轻轻叹了口气')));
  assert.ok(res.hunks.some((h) => h.type === 'added' && h.text.includes('银钥匙')));
});

test('Wave 21 #3 & #4: Director Stage Cue (@D0) & Mythic GME Fate Oracle (Chaos Factor + Doubles Random Event)', async () => {
  setupMockLocalStorage();
  const stageMod = await loadBundledModule('src/core/tavern/tavernDirectorStage.ts');
  const oracleMod = await loadBundledModule('src/core/tavern/tavernPlotOracle.ts');

  assert.equal(stageMod.BUILT_IN_DIRECTOR_STAGE_PRESETS.length, 8);
  const parsedSticky = stageMod.parseDirectorStageCommand('--sticky 强化压迫感与雨夜氛围');
  assert.deepEqual(parsedSticky, { action: 'set', instruction: '强化压迫感与雨夜氛围', sticky: true });
  const parsedClear = stageMod.parseDirectorStageCommand('clear');
  assert.deepEqual(parsedClear, { action: 'clear' });

  const stagePrompt = stageMod.buildDirectorStagePromptBlock({ instruction: '引入第三人敲门打断', sticky: false });
  assert.ok(stagePrompt.includes('[OOC Director Stage Direction'));
  assert.ok(stagePrompt.includes('引入第三人敲门打断'));

  // Mythic Fate Oracle deterministic roll: 0.32 -> floor(32)+1 = 33 (double 33 <= CF 6 => random event!)
  const fate = oracleMod.rollFateOracle('密道尽头的门是否上锁？', 'fifty_fifty', 6, 'mystery', () => 0.32);
  assert.equal(fate.roll, 33);
  assert.equal(fate.verdict, 'yes');
  assert.equal(fate.randomEventTriggered, true);
  assert.ok(fate.sparkAction && fate.sparkSubject);
  const cue = oracleMod.buildDirectorCueFromOracleEntry(fate);
  assert.ok(cue.includes('密道尽头的门是否上锁'));
  assert.ok(cue.includes(fate.sparkAction));

  // Persistence + Backup key verification
  oracleMod.saveTavernPlotOracle('card_ora_1', { chaosFactor: 7, genre: 'fantasy', history: [fate], updatedAt: Date.now() });
  const loaded = oracleMod.loadTavernPlotOracle('card_ora_1');
  assert.equal(loaded.chaosFactor, 7);
  assert.equal(loaded.history.length, 1);

  const backupMod = await loadBundledModule('src/core/tavern/signInCodeEngine.ts');
  assert.equal(backupMod.SignInCodeEngine.isBackupKey('ycy_tavern_world_clock_v1'), true);
  assert.equal(backupMod.SignInCodeEngine.isBackupKey('ycy_tavern_plot_oracle_v1'), true);
});

test('Wave 21 #5: Writing Analytics computes dialogue %, motifs, Markdown report & Wave 21 slash commands dispatch cleanly', async () => {
  const analyticsMod = await loadBundledModule('src/core/tavern/tavernWritingAnalytics.ts');
  const slashMod = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const now = Date.now();
  const sampleMsgs = [
    { id: 'm1', role: 'assistant', content: '钟楼在暴雨中发出低鸣。「你终于来到钟楼了。」她递出怀表。', timestamp: now - 86400000 * 2, pinnedToContext: true, candidates: ['v1', 'v2'] },
    { id: 'm2', role: 'user', content: '我接过怀表，抬头望向钟楼顶端。「今晚会有答案吗？」', timestamp: now - 3600000, privateNote: '关键伏笔' },
    { id: 'm3', role: 'assistant', content: '她凝视着怀表指针，轻声说道：「钟楼秘密会在午夜揭晓，怀表就是钥匙。」', timestamp: now },
  ];

  const report = analyticsMod.computeTavernWritingAnalytics(sampleMsgs);
  assert.equal(report.totalFloors, 3);
  assert.equal(report.userFloors, 1);
  assert.equal(report.assistantFloors, 2);
  assert.equal(report.dialogueQuoteCount, 3);
  assert.ok(report.dialoguePercent > 20 && report.dialoguePercent < 90);
  assert.equal(report.pinnedCount, 1);
  assert.equal(report.multiSwipeFloors, 1);
  assert.equal(report.privateNotesCount, 1);
  assert.ok(report.topMotifs.some((m) => m.word.includes('钟楼') || m.word.includes('怀表')));

  const md = analyticsMod.formatWritingAnalyticsMarkdown(report, '星见凛');
  assert.ok(md.includes('星见凛'));
  assert.ok(md.includes('对白占'));

  // Test all 6 new slash commands dispatch cleanly
  const notices = [];
  const calls = [];
  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (msg) => notices.push(msg),
    manageWorldClock: (arg) => { calls.push(['clock', arg]); return `clock:${arg}`; },
    openSwipeComparator: (idx) => { calls.push(['compare', idx]); return `cmp:${idx}`; },
    manageDirectorStage: (arg) => { calls.push(['stage', arg]); return `stage:${arg}`; },
    runPlotOracle: (mode, arg) => { calls.push([mode, arg]); return `${mode}:${arg ?? ''}`; },
    openWritingAnalytics: () => { calls.push(['analytics']); return 'analytics:ok'; },
  };

  for (const script of [
    '/clock +2h',
    '/compare-swipes 3',
    '/stage 放慢节奏',
    '/ooc clear',
    '/oracle 门开着吗',
    '/twist',
    '/analytics',
  ]) {
    const res = await slashMod.executeTavernSlashScript(script, host);
    assert.equal(res.handled, true, `should handle ${script}`);
  }
  assert.equal(calls.length, 7);
  assert.deepEqual(calls[0], ['clock', '+2h']);
  assert.deepEqual(calls[1], ['compare', 3]);
  assert.deepEqual(calls[2], ['stage', '放慢节奏']);
  assert.deepEqual(calls[3], ['stage', 'clear']);
  assert.deepEqual(calls[4], ['oracle', '门开着吗']);
  assert.deepEqual(calls[5], ['twist', undefined]);
  assert.deepEqual(calls[6], ['analytics']);

  // Verify autocomplete catalog includes Wave 21 commands
  const ac = slashMod.getTavernInputAutocompleteSuggestions('/clock');
  assert.ok(ac?.items?.some((item) => item.token === '/clock'));
  const ac2 = slashMod.getTavernInputAutocompleteSuggestions('/oracle');
  assert.ok(ac2?.items?.some((item) => item.token === '/oracle'));
});
