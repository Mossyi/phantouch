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

test('Wave 49.1: 8 dynamic worldbook, reasoning & hide STscript commands', async () => {
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  const vars = {};
  const calls = [];
  const host = {
    cardId: 'c1',
    charName: '莲',
    userName: '旅人',
    getVariables: () => ({ ...vars }),
    updateVariables: (patch) => Object.assign(vars, patch),
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    listWorldbookEntries: (book, fmt) => {
      calls.push(['list', book, fmt]);
      return fmt === 'json' ? JSON.stringify([{ name: '王都', enabled: true }]) : '《设定》(1条)：🟢王都';
    },
    queryWorldbookEntry: (q, book) => {
      calls.push(['get', q, book]);
      return { found: true, bookName: '设定', entryName: q, content: '古老王都的秘密' };
    },
    mutateWorldbookEntry: (params) => {
      calls.push(['set', params]);
      return `updated:${params.query}`;
    },
    createWorldbookEntry: (params) => {
      calls.push(['create', params]);
      return `created:${params.name}`;
    },
    setAllReasoningCollapsed: (collapsed) => {
      calls.push(['reasoning', collapsed]);
      return collapsed ? 'collapsed' : 'expanded';
    },
    setHideAllMessages: (hide) => {
      calls.push(['hideAll', hide]);
      return hide ? 'all-hidden' : 'all-visible';
    },
  };

  const listRes = await slash.executeTavernSlashScript('/wi-list-entries book=设定 format=json', host);
  assert.deepEqual(JSON.parse(listRes.pipe), [{ name: '王都', enabled: true }]);

  const getRes = await slash.executeTavernSlashScript('/wi-get-entry book=设定 王都', host);
  assert.equal(getRes.pipe, '古老王都的秘密');

  const setRes = await slash.executeTavernSlashScript('/wi-set-entry field=constant key=王都 true', host);
  assert.equal(setRes.pipe, 'updated:王都');
  assert.equal(calls.find((c) => c[0] === 'set')?.[1]?.constant, true);

  const setOrderRes = await slash.executeTavernSlashScript('/wi-set-entry field=order key=王都 250', host);
  assert.equal(setOrderRes.pipe, 'updated:王都');
  assert.equal(calls.filter((c) => c[0] === 'set')[1]?.[1]?.order, 250);

  const createRes = await slash.executeTavernSlashScript('/wi-create-entry key=星辰,夜空 name=星穹神殿 藏于云端之上', host);
  assert.equal(createRes.pipe, 'created:星穹神殿');

  const collapseRes = await slash.executeTavernSlashScript('/reasoning-collapse', host);
  assert.equal(collapseRes.pipe, 'collapsed');
  const expandRes = await slash.executeTavernSlashScript('/reasoning-expand', host);
  assert.equal(expandRes.pipe, 'expanded');

  const hideAllRes = await slash.executeTavernSlashScript('/hide-all', host);
  assert.equal(hideAllRes.pipe, 'all-hidden');
  const unhideAllRes = await slash.executeTavernSlashScript('/unhide-all', host);
  assert.equal(unhideAllRes.pipe, 'all-visible');
});

test('Wave 49.2: worldbookIncludeNames normalization & batch character worldbook relink', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const wb = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');

  assert.equal(gen.normalizeTavernGenerationConfig({}).worldbookIncludeNames, undefined);
  assert.equal(gen.normalizeTavernGenerationConfig({ worldbookIncludeNames: false }).worldbookIncludeNames, false);
  assert.equal(gen.normalizeTavernGenerationConfig({ worldbookIncludeNames: true }).worldbookIncludeNames, undefined);

  const books = [
    { id: 'wb_old', name: '旧设定书', description: '', enabled: true, scanDepth: 4, tokenBudget: 2048, entries: [], boundCardIds: ['c1', 'c2'], updatedAt: 1 },
    { id: 'wb_new', name: '新设定书', description: '', enabled: true, scanDepth: 4, tokenBudget: 2048, entries: [], boundCardIds: ['c3'], updatedAt: 1 },
  ];
  const cards = [
    { id: 'c1', linkedWorldbookId: 'wb_old' },
    { id: 'c4', linkedWorldbookId: 'wb_old' },
  ];
  const res = wb.migrateWorldbookCardBindings(books, 'wb_old', 'wb_new', cards);
  assert.equal(res.reason, undefined);
  assert.deepEqual(res.relinkedCardIds, ['c1', 'c4']);
  assert.deepEqual(res.migratedBoundIds.sort(), ['c1', 'c2', 'c4']);
  const updatedNew = res.books.find((b) => b.id === 'wb_new');
  const updatedOld = res.books.find((b) => b.id === 'wb_old');
  assert.deepEqual(updatedNew.boundCardIds.sort(), ['c1', 'c2', 'c3', 'c4']);
  assert.equal(updatedOld.boundCardIds, undefined);
});

test('Wave 49.3: ST regex reorder, deep-clone duplicate & single-script ST JSON export', async () => {
  const rx = await loadBundledModule('src/core/tavern/tavernRegexScripts.ts');
  const scripts = [
    { id: 'r1', scriptName: '脚本一', findRegex: '/foo/g', replaceString: 'bar', trimStrings: ['x'], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: false, substituteRegex: 0, minDepth: null, maxDepth: null },
    { id: 'r2', scriptName: '脚本二', findRegex: '/baz/g', replaceString: 'qux', trimStrings: [], placement: [2], disabled: false, markdownOnly: false, promptOnly: true, runOnEdit: false, substituteRegex: 0, minDepth: null, maxDepth: null },
  ];

  assert.equal(rx.moveStRegexScript(scripts, 'r1', 'up').moved, false);
  const moved = rx.moveStRegexScript(scripts, 'r1', 'down');
  assert.equal(moved.moved, true);
  assert.deepEqual(moved.scripts.map((s) => s.id), ['r2', 'r1']);

  const dup = rx.duplicateStRegexScript(moved.scripts, 'r1');
  assert.ok(dup.duplicated);
  assert.equal(dup.scripts.length, 3);
  assert.equal(dup.duplicated.scriptName, '脚本一 (副本)');
  assert.notEqual(dup.duplicated.id, 'r1');
  assert.notStrictEqual(dup.duplicated.trimStrings, scripts[0].trimStrings);

  const singleJson = rx.exportSingleStRegexScriptJson(scripts[0]);
  const parsed = JSON.parse(singleJson);
  assert.equal(parsed.scriptName, '脚本一');
  assert.equal(parsed.findRegex, '/foo/g');
  assert.deepEqual(parsed.trimStrings, ['x']);
});

test('Wave 49.4 & 49.5: pasteLongTextAsFile config & 4 new ST 1.17-1.19 macros', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const macros = await loadBundledModule('src/core/tavern/tavernMacros.ts');
  const ac = await loadBundledModule('src/core/tavern/tavernMacroAutocomplete.ts');

  const g1 = gen.normalizeTavernGenerationConfig({ pasteLongTextAsFile: true, pasteLongTextThreshold: 5000 });
  assert.equal(g1.pasteLongTextAsFile, true);
  assert.equal(g1.pasteLongTextThreshold, 5000);
  assert.equal(gen.normalizeTavernGenerationConfig({ pasteLongTextThreshold: 100 }).pasteLongTextThreshold, 1000);
  assert.equal(gen.normalizeTavernGenerationConfig({ pasteLongTextThreshold: 99999 }).pasteLongTextThreshold, 20000);

  const fixedDate = new Date('2026-05-01T06:30:00Z');
  const out = macros.expandTavernMacros(
    'len={{chatLength}} cnt={{messageCount}} utc={{time_UTC}} bj={{time_UTC::+8}} wb={{activeWorldbooks}}',
    {
      date: fixedDate,
      chatLength: 18,
      activeWorldbooks: ['主线世界书', '角色档案'],
    },
  );
  assert.equal(out, 'len=18 cnt=18 utc=06:30 bj=14:30 wb=主线世界书, 角色档案');

  const tokens = ac.BUILTIN_MACRO_SUGGESTIONS.map((s) => s.token);
  assert.ok(tokens.includes('{{chatLength}}'));
  assert.ok(tokens.includes('{{messageCount}}'));
  assert.ok(tokens.includes('{{time_UTC}}'));
  assert.ok(tokens.includes('{{activeWorldbooks}}'));
});

test('Wave 49.6 & 49.7: Selected-cards ZIP includes linked worldbooks & extractCleanStoryCopy strips dirty tags', async () => {
  const merge = await loadBundledModule('src/core/tavern/tavernCardMerge.ts');
  const san = await loadBundledModule('src/core/tavern/tavernTextSanitizer.ts');

  const card = {
    id: 'c_zip',
    name: '星野',
    avatar: '✨',
    tag: '科幻',
    description: 'desc',
    personality: 'pers',
    scenario: 'scen',
    firstMessage: 'hello',
    hardwareEnchanted: false,
    source: 'custom',
    linkedWorldbookId: 'wb_linked',
  };
  const books = [
    {
      id: 'wb_linked',
      name: '星野专属世界书',
      description: '',
      enabled: true,
      scanDepth: 4,
      tokenBudget: 2048,
      updatedAt: 1,
      entries: [
        { id: 'e1', name: '空间站', keywords: ['轨道'], secondaryKeywords: [], content: '轨道空间站设定', enabled: true, constant: false, order: 100, priority: 100 },
      ],
    },
  ];
  const zipBytes = merge.buildTavernCardsZipBundle([card], books);
  const zipText = Buffer.from(zipBytes).toString('utf8');
  assert.ok(zipText.includes('轨道空间站设定'), 'ZIP bundle should hydrate linked worldbook entries');
  assert.ok(zipText.includes('"includesLinkedWorldbooks": true'));

  const dirty = '<think>内部推理草稿</think>\n\n“今晚的月色真温柔。”她轻声说。\n<StatusBlock>HP: 100</StatusBlock>\n<UpdateVariable>_.set("hp", 99)</UpdateVariable>\n<details><summary>状态</summary>隐藏面板</details>\n[IMG: moonlight]\n<p>微风拂过窗台。</p>';
  const clean = san.extractCleanStoryCopy(dirty);
  assert.ok(!clean.includes('内部推理草稿'));
  assert.ok(!clean.includes('StatusBlock'));
  assert.ok(!clean.includes('UpdateVariable'));
  assert.ok(!clean.includes('隐藏面板'));
  assert.ok(!clean.includes('[IMG:'));
  assert.ok(clean.includes('“今晚的月色真温柔。”她轻声说。'));
  assert.ok(clean.includes('微风拂过窗台。'));
});

test('Wave 49.8: 8th lazy-split slimming (TavernApiAppearanceSection) & UI wiring invariants', () => {
  const apiSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiGenWorldInfoAndGuardPanel.tsx'), 'utf8'));
  const appSecSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiAppearanceSection.tsx'), 'utf8');
  const chatSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const msgSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const wbSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8');
  const extSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsPanel.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsRegexSection.tsx'), 'utf8');
  const cardsSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8'));

  assert.match(apiSrc, /lazy\(\(\) =>\s*import\('\.\/TavernApiAppearanceSection'\)/);
  assert.ok(apiSrc.includes('worldbookIncludeNames'));
  assert.ok(apiSrc.includes('pasteLongTextAsFile'));
  assert.ok(appSecSrc.includes('export const TavernApiAppearanceSection'));
  assert.ok(appSecSrc.includes('TAVERN_BUILT_IN_UI_THEMES'));
  assert.ok(chatSrc.includes('listWorldbookEntries'));
  assert.ok(chatSrc.includes('setAllReasoningCollapsed'));
  assert.ok(chatSrc.includes('pasteLongTextAsFile'));
  assert.ok(!chatSrc.includes('\u597d\u611f'), 'TavernChatTab must never contain forbidden 2-char string');
  assert.ok(msgSrc.includes('ycy:tavern-reasoning-fold'));
  assert.ok(msgSrc.includes('extractCleanStoryCopy'));
  assert.ok(wbSrc.includes('migrateWorldbookCardBindings'));
  assert.ok(extSrc.includes('moveStRegexScript'));
  assert.ok(extSrc.includes('exportSingleStRegexScriptJson'));
  assert.ok(cardsSrc.includes('buildTavernCardsZipBundle(chosen, loadTavernWorldbooks())'));
});
