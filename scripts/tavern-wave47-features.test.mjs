import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const rootDir = process.cwd();

async function loadBundledModule(relPath) {
  const abs = path.resolve(rootDir, relPath);
  const res = await esbuild.build({
    entryPoints: [abs],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
    plugins: [
      {
        name: 'stub-capacitor',
        setup(build) {
          build.onResolve({ filter: /^@capacitor/ }, (args) => ({ path: args.path, namespace: 'cap-stub' }));
          build.onLoad({ filter: /.*/, namespace: 'cap-stub' }, () => ({
            contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const BleClient = {}; export const registerPlugin = () => ({}); export default {};',
            loader: 'js',
          }));
        },
      },
    ],
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

test('Wave 47.1: Worldbook Apply Current Display Sorting & Batch Cross-Book Copy/Move', async () => {
  const wb = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');

  const entries = [
    { id: 'e1', name: '甲条目', keywords: ['a'], secondaryKeywords: [], content: '内容1', enabled: true, constant: false, order: 500 },
    { id: 'e2', name: '乙条目', keywords: ['b'], secondaryKeywords: [], content: '内容2', enabled: true, constant: false, order: 10 },
    { id: 'e3', name: '丙条目', keywords: ['c'], secondaryKeywords: [], content: '内容3', enabled: true, constant: false, order: 300 },
  ];

  // Apply custom display sort order (e3, e1) -> e2 automatically preserved at tail
  const ascRes = wb.applyWorldbookDisplayOrderToEntries(entries, ['e3', 'e1'], { start: 100, step: 20, direction: 'asc' });
  assert.deepEqual(ascRes.entries.map((e) => [e.id, e.order]), [['e3', 100], ['e1', 120], ['e2', 140]]);
  assert.equal(ascRes.preview.length, 3);
  assert.equal(ascRes.preview[0].oldOrder, 300);
  assert.equal(ascRes.preview[0].newOrder, 100);

  // Descending order
  const descRes = wb.applyWorldbookDisplayOrderToEntries(entries, ['e3', 'e1', 'e2'], { start: 100, step: 10, direction: 'desc' });
  assert.deepEqual(descRes.entries.map((e) => [e.id, e.order]), [['e3', 120], ['e1', 110], ['e2', 100]]);

  // Batch transfer copy & move
  const books = [
    { id: 'book_src', name: '源书', description: '', enabled: true, scanDepth: 6, tokenBudget: 2000, entries, updatedAt: 1 },
    { id: 'book_dst', name: '目标书', description: '', enabled: true, scanDepth: 6, tokenBudget: 2000, entries: [], updatedAt: 1 },
  ];
  const copied = wb.batchTransferWorldbookEntriesAcrossBooks(books, 'book_src', ['e1', 'e3'], 'book_dst', 'copy');
  assert.equal(copied.transferredCount, 2);
  assert.equal(copied.targetBookName, '目标书');
  assert.equal(copied.books[0].entries.length, 3);
  assert.equal(copied.books[1].entries.length, 2);
  assert.notEqual(copied.books[1].entries[0].id, 'e1');

  const moved = wb.batchTransferWorldbookEntriesAcrossBooks(books, 'book_src', ['e1', 'e3'], 'book_dst', 'move');
  assert.equal(moved.transferredCount, 2);
  assert.deepEqual(moved.books[0].entries.map((e) => e.id), ['e2']);
  assert.equal(moved.books[1].entries.length, 2);
});

test('Wave 47.2: reasoningPrefill normalization & STscript /mes-edit-reasoning', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const cfg = gen.normalizeTavernGenerationConfig({ reasoningPrefill: '<think>\n' });
  assert.equal(cfg.reasoningPrefill, '<think>\n');

  const emptyCfg = gen.normalizeTavernGenerationConfig({ reasoningPrefill: '   ' });
  assert.equal(emptyCfg.reasoningPrefill, undefined);

  assert.equal(slash.isTavernSlashScript('/mes-edit-reasoning id=-1 重新推理这段动机'), true);
  let captured = null;
  const res = await slash.executeTavernSlashScript('/mes-edit-reasoning id=2 她其实在隐瞒真相', {
    charName: '莲',
    userName: '旅人',
    messages: [],
    variables: {},
    getVariables: () => ({}),
    getGlobalVariables: () => ({}),
    setVariables: () => {},
    notice: () => {},
    editMessageReasoning: (idx, text) => {
      captured = [idx, text];
      return `已更新第 #${idx} 楼思维链`;
    },
  });
  assert.equal(res.handled, true);
  assert.deepEqual(captured, [2, '她其实在隐瞒真相']);

  const clearRes = await slash.executeTavernSlashScript('/mes-edit-reasoning clear', {
    charName: '莲',
    userName: '旅人',
    messages: [],
    variables: {},
    getVariables: () => ({}),
    getGlobalVariables: () => ({}),
    setVariables: () => {},
    notice: () => {},
    editMessageReasoning: (idx, text) => {
      captured = [idx, text];
      return `已清空第 #${idx} 楼思维链`;
    },
  });
  assert.equal(clearRes.handled, true);
  assert.deepEqual(captured, [-1, '']);
});

test('Wave 47.3: Group scenarioOverride replaces solo scenario & prevents duplicate append + /group-scenario', async () => {
  const grp = await loadBundledModule('src/core/tavern/tavernGroupChat.ts');
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const normalized = grp.normalizeTavernGroupChatSettings({
    groupScenario: '暴风雪山庄的壁炉厅',
    scenarioOverride: true,
  });
  assert.equal(normalized.scenarioOverride, true);
  assert.equal(normalized.groupScenario, '暴风雪山庄的壁炉厅');

  const speaker = { id: 'c1', name: '莲', scenario: '原本的独自咖啡馆场景', description: '剑士', personality: '冷静' };
  const soloSpeaker = grp.applyGroupScenarioOverride(speaker, normalized, 1);
  assert.equal(soloSpeaker.scenario, '原本的独自咖啡馆场景');

  const groupSpeaker = grp.applyGroupScenarioOverride(speaker, normalized, 3);
  assert.equal(groupSpeaker.scenario, '暴风雪山庄的壁炉厅');

  // When scenarioOverride=true, buildGroupAppendContext should not duplicate the groupScenario block
  const blockWithOverride = grp.buildGroupAppendContext({
    speaker: groupSpeaker,
    participants: [groupSpeaker, { id: 'c2', name: '雪乃', description: '法师', personality: '温和' }],
    generationMode: 'append',
    groupScenario: '暴风雪山庄的壁炉厅',
    scenarioOverride: true,
  });
  assert.equal(blockWithOverride.includes('【群聊公共场景与背景】'), false);

  assert.equal(slash.isTavernSlashScript('/group-scenario 暴风雪山庄'), true);
  let capturedScenario = '';
  const r = await slash.executeTavernSlashScript('/group-scenario 暴风雪山庄', {
    charName: '莲',
    userName: '旅人',
    messages: [],
    variables: {},
    getVariables: () => ({}),
    getGlobalVariables: () => ({}),
    setVariables: () => {},
    notice: () => {},
    setGroupScenarioOverride: (s) => {
      capturedScenario = s;
      return `已启用群聊全局场景覆写`;
    },
  });
  assert.equal(r.handled, true);
  assert.equal(capturedScenario, '暴风雪山庄');
});

test('Wave 47.4: Persona boundTags automatic matching & priority over global presets', async () => {
  const pp = await loadBundledModule('src/core/tavern/tavernPlayerPresets.ts');

  const profile = pp.normalizeTavernPlayerProfile({
    identity: '通用旅人',
    presets: [
      { id: 'p_global', name: '全局人设', prompt: '默认设定', enabled: true },
      { id: 'p_tag', name: '校园学生', prompt: '高二同班同学', enabled: true, boundTags: ['校园', '日常'] },
      { id: 'p_card', name: '专属青梅', prompt: '莲的青梅竹马', enabled: true, boundCardIds: ['card_lian'] },
    ],
  });

  // Card with tag '校园' (not card_lian) matches p_tag + p_global, with p_tag ranked BEFORE p_global
  const campusCtx = pp.buildTavernPlayerPromptContext(profile, 'card_other', undefined, ['校园', '治愈']);
  assert.ok(campusCtx.includes('校园学生'));
  assert.ok(campusCtx.includes('全局人设'));
  assert.equal(campusCtx.includes('专属青梅'), false);
  assert.ok(campusCtx.indexOf('校园学生') < campusCtx.indexOf('全局人设'));

  // Card without matching tag only gets global
  const scifiCtx = pp.buildTavernPlayerPromptContext(profile, 'card_scifi', undefined, ['科幻']);
  assert.equal(scifiCtx.includes('校园学生'), false);
  assert.ok(scifiCtx.includes('全局人设'));

  // Card-specific binding ranks highest (score 2 > 1 > 0)
  const lianScoreCard = pp.getPersonaPresetMatchScore(profile.presets[2], 'card_lian', ['校园']);
  const lianScoreTag = pp.getPersonaPresetMatchScore(profile.presets[1], 'card_lian', ['校园']);
  const lianScoreGlobal = pp.getPersonaPresetMatchScore(profile.presets[0], 'card_lian', ['校园']);
  assert.ok(lianScoreCard > lianScoreTag && lianScoreTag > lianScoreGlobal);
});

test('Wave 47.5: Jailbreak Preset Diff engine compares entries, samplers & metadata accurately', async () => {
  const jb = await loadBundledModule('src/core/tavern/tavernJailbreak.ts');

  const base = jb.createEmptyTavernJailbreakPreset('方案A', 'jb_a');
  base.importedSamplers = { temperature: 0.8, topP: 0.9 };
  base.entries = [
    { id: 'e1', name: '系统指令', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '保持沉浸' },
    { id: 'e2', name: '旧约束', enabled: true, role: 'system', position: 'after_system', depth: 0, content: '旧规则' },
  ];

  const target = jb.createEmptyTavernJailbreakPreset('方案B', 'jb_b');
  target.postProcessing = 'semi_strict';
  target.importedSamplers = { temperature: 1.0, topP: 0.9 };
  target.entries = [
    { id: 'e1', name: '系统指令', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '保持沉浸，且加强文笔描写' },
    { id: 'e3', name: '新破限', enabled: true, role: 'user', position: 'in_chat', depth: 1, content: '新指令' },
  ];

  const diff = jb.computeJailbreakPresetDiff(base, target);
  assert.equal(diff.baseName, '方案A');
  assert.equal(diff.targetName, '方案B');
  assert.ok(diff.entryDiffs.some((d) => d.name === '系统指令' && d.kind === 'modified'));
  assert.ok(diff.entryDiffs.some((d) => d.name === '新破限' && d.kind === 'added'));
  assert.ok(diff.entryDiffs.some((d) => d.name === '旧约束' && d.kind === 'removed'));
  assert.ok(diff.samplerDiffs.some((s) => s.field === 'Temperature' && s.baseVal === '0.8' && s.targetVal === '1'));
  assert.ok(diff.metaDiffs.some((m) => m.field === '后处理策略'));
  assert.ok(diff.totalChanges >= 5);
});

test('Wave 47.6: TTS fine-grained skipTags & passAsterisks filtering', async () => {
  const voice = await loadBundledModule('src/core/tavern/tavernVoice.ts');
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  const raw = '<ooc>系统测试</ooc><small>HP: 100</small>*轻声叹息* “今晚的月色真美。”';
  const defaultClean = voice.prepareTavernSpeechText(raw, {
    skipTags: ['ooc', 'small'],
    passAsterisks: false,
  });
  assert.equal(defaultClean.includes('系统测试'), false);
  assert.equal(defaultClean.includes('HP: 100'), false);
  assert.equal(defaultClean.includes('*'), false);
  assert.ok(defaultClean.includes('轻声叹息'));
  assert.ok(defaultClean.includes('今晚的月色真美'));

  const withAsterisks = voice.prepareTavernSpeechText(raw, {
    skipTags: ['ooc', 'small'],
    passAsterisks: true,
  });
  assert.ok(withAsterisks.includes('*轻声叹息*'));

  const normGen = gen.normalizeTavernGenerationConfig({
    ttsSkipTags: ['<OOC>', 'Status', 'ooc', 'bad tag!'],
    ttsPassAsterisks: true,
    ttsSkipBrackets: true,
  });
  assert.deepEqual(normGen.ttsSkipTags, ['ooc', 'status', 'badtag']);
  assert.equal(normGen.ttsPassAsterisks, true);
  assert.equal(normGen.ttsSkipBrackets, true);
});

test('Wave 47.7: UI wiring, CardsTab AND/OR + Untagged, 6th lazy-split & invariants', () => {
  const chatSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const apiSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8'));
  const cardsSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8'));
  const wbMgrSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookToolsPanels.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookBatchPanel.tsx'), 'utf8');
  const msgSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const groupSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernGroupChatModal.tsx'), 'utf8');
  const personaSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernPlayerPresetsTab.tsx'), 'utf8');
  const jbSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernJailbreakEditor.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernJailbreakAuxPanels.tsx'), 'utf8');

  // Strict forbidden substring invariant
  assert.equal(chatSrc.includes('\u597d\u611f'), false, 'TavernChatTab must never contain forbidden substring');

  // Wave 47 UI wiring
  assert.ok(wbMgrSrc.includes('applyWorldbookDisplayOrderToEntries('));
  assert.ok(wbMgrSrc.includes('batchTransferWorldbookEntriesAcrossBooks('));
  assert.ok(msgSrc.includes('补写思维链'));
  assert.ok(apiSrc.includes('reasoningPrefill'));
  assert.ok(apiSrc.includes('ttsSkipTags'));
  assert.ok(apiSrc.includes('ttsPassAsterisks'));
  assert.ok(groupSrc.includes('scenarioOverride'));
  assert.ok(groupSrc.includes('静音其余'));
  assert.ok(personaSrc.includes('boundTags'));
  assert.ok(cardsSrc.includes('filterUntaggedOnly'));
  assert.ok(cardsSrc.includes('tagMatchMode'));
  assert.ok(cardsSrc.includes('无标签'));
  assert.ok(jbSrc.includes('computeJailbreakPresetDiff('));
  assert.ok(jbSrc.includes('data-jb-preset-diff="true"'));

  // 6th lazy-split slimming contracts
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/tavern/TavernApiImageSection.tsx')));
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/tavern/TavernCardImportPanels.tsx')));
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/tavern/TavernCardTagManagerPanel.tsx')));
  assert.ok(apiSrc.includes("import('./TavernApiImageSection')"));
  assert.ok(cardsSrc.includes("import('./TavernCardImportPanels')"));
  assert.ok(cardsSrc.includes("import('./TavernCardTagManagerPanel')"));
});
