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

test('Wave 48.1: UI Theme Presets & JSON import/export preserve non-visual sampler settings', async () => {
  const themes = await loadBundledModule('src/core/tavern/tavernUiThemes.ts');
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  assert.equal(themes.TAVERN_BUILT_IN_UI_THEMES.length, 4);
  const base = gen.normalizeTavernGenerationConfig({
    temperature: 1.35,
    topP: 0.88,
    maxTokens: 2048,
    chatDisplayMode: 'bubbles',
  });
  const parchment = themes.TAVERN_BUILT_IN_UI_THEMES.find((t) => t.id === 'parchment_novel');
  assert.ok(parchment);

  const applied = themes.applyTavernUiThemeToGeneration(base, parchment.theme);
  assert.equal(applied.temperature, 1.35);
  assert.equal(applied.topP, 0.88);
  assert.equal(applied.maxTokens, 2048);
  assert.equal(applied.chatDisplayMode, 'document');
  assert.equal(applied.chatFontFamily, 'serif');

  const json = themes.serializeTavernUiThemeJson(applied, '我的宣纸主题');
  const parsed = themes.parseTavernUiThemeJson(json);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.theme.name, '我的宣纸主题');
  assert.equal(parsed.theme.chatDisplayMode, 'document');
  assert.equal(parsed.theme.chatFontFamily, 'serif');

  // Supports ST alias fields (quote_text_color / italics_text_color / custom_css) and strips unsafe CSS
  const stParsed = themes.parseTavernUiThemeJson(JSON.stringify({
    name: 'ST 导入',
    quote_text_color: '#ff0088',
    italics_text_color: '#334455',
    custom_css: '.mes { color: red; } @import url("https://evil.test/x.css");',
  }));
  assert.equal(stParsed.error, undefined);
  assert.equal(stParsed.theme.dialogueColor, '#ff0088');
  assert.equal(stParsed.theme.italicsColor, '#334455');
  assert.ok(!stParsed.theme.customCss?.includes('@import'));
});

test('Wave 48.2: 7 STscript list/asset query commands & /hotkeys execute cleanly', async () => {
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  let hotkeysOpened = false;
  const vars = {};
  const host = {
    cardId: 'c1',
    charName: '莲',
    userName: '旅人',
    getVariables: () => ({ ...vars }),
    setVariables: (next) => Object.assign(vars, next),
    notice: () => {},
    listPresets: (fmt) => (fmt === 'json' ? JSON.stringify(['默认破甲', '文学长文']) : '默认破甲\n文学长文'),
    listWorldbooks: (fmt) => (fmt === 'json' ? JSON.stringify(['世界观设定 (12条)', '角色记忆 (4条)']) : '世界观设定 (12条)'),
    listConnectionProfiles: (fmt) => (fmt === 'json' ? JSON.stringify(['主力 Claude', '备用 Gemini']) : '主力 Claude'),
    openHotkeysModal: () => { hotkeysOpened = true; },
  };

  const sortRes = await slash.executeTavernSlashScript('/sort numeric=true ["10","2","30"]', host);
  assert.deepEqual(JSON.parse(sortRes.pipe), ['2', '10', '30']);

  const sortDesc = await slash.executeTavernSlashScript('/sort order=desc ["a","c","b"]', host);
  assert.deepEqual(JSON.parse(sortDesc.pipe), ['c', 'b', 'a']);

  const uniqRes = await slash.executeTavernSlashScript('/unique ["a","b","a","c","b"]', host);
  assert.deepEqual(JSON.parse(uniqRes.pipe), ['a', 'b', 'c']);

  const sliceRes = await slash.executeTavernSlashScript('/slice start=1 end=3 ["x","y","z","w"]', host);
  assert.deepEqual(JSON.parse(sliceRes.pipe), ['y', 'z']);

  const revRes = await slash.executeTavernSlashScript('/reverse ["1","2","3"]', host);
  assert.deepEqual(JSON.parse(revRes.pipe), ['3', '2', '1']);

  const presetsRes = await slash.executeTavernSlashScript('/preset-list format=json', host);
  assert.deepEqual(JSON.parse(presetsRes.pipe), ['默认破甲', '文学长文']);

  const worldsRes = await slash.executeTavernSlashScript('/world-list format=json', host);
  assert.deepEqual(JSON.parse(worldsRes.pipe), ['世界观设定 (12条)', '角色记忆 (4条)']);

  const profilesRes = await slash.executeTavernSlashScript('/profile-list format=json', host);
  assert.deepEqual(JSON.parse(profilesRes.pipe), ['主力 Claude', '备用 Gemini']);

  await slash.executeTavernSlashScript('/hotkeys', host);
  assert.equal(hotkeysOpened, true);
});

test('Wave 48.3: Vector RAG hybrid BM25 weight, @D insert position & cache stats/purge', async () => {
  const vec = await loadBundledModule('src/core/tavern/tavernVectorMemory.ts');

  const cfg = vec.normalizeTavernVectorConfig({
    enabled: true,
    hybridBm25Weight: 0.65,
    insertPosition: 'in_chat',
    insertDepth: 5,
  });
  assert.equal(cfg.hybridBm25Weight, 0.65);
  assert.equal(cfg.insertPosition, 'in_chat');
  assert.equal(cfg.insertDepth, 5);

  const clamped = vec.normalizeTavernVectorConfig({
    hybridBm25Weight: 9,
    insertPosition: 'invalid',
    insertDepth: -3,
  });
  assert.equal(clamped.hybridBm25Weight, 0.8);
  assert.equal(clamped.insertPosition, 'system_top');
  assert.equal(clamped.insertDepth, 0);

  // Pure semantic (weight=0) vs max BM25 (weight=0.8) vs balanced
  assert.equal(vec.computeHybridVectorScore(0.8, 0.2, 0), 0.8);
  assert.ok(Math.abs(vec.computeHybridVectorScore(0.8, 0.2, 0.8) - 0.32) < 1e-6);
  assert.ok(Math.abs(vec.computeHybridVectorScore(0.8, 0.4, 0.5) - 0.6) < 1e-6);

  const stats = await vec.getTavernVectorCacheStatsAsync();
  assert.equal(typeof stats.memoryEntries, 'number');
  assert.equal(typeof stats.indexedDbEntries, 'number');
  const cleared = await vec.clearAllTavernVectorCacheAsync();
  assert.equal(cleared, true);
});

test('Wave 48.4: Quick Reply item reorder & QR set deep-clone duplicate', async () => {
  const qr = await loadBundledModule('src/core/tavern/tavernQuickReplies.ts');
  const sets = [
    {
      id: 'set_1',
      name: '常用指令',
      enabled: true,
      boundCardIds: ['c1'],
      items: [
        { id: 'i1', label: 'A', message: '/echo A', children: [{ id: 'ch1', label: 'Sub', message: '/echo sub' }] },
        { id: 'i2', label: 'B', message: '/echo B' },
        { id: 'i3', label: 'C', message: '/echo C' },
      ],
      updatedAt: 1,
    },
  ];

  // Move up from index 0 is no-op
  const noopUp = qr.moveQuickReplyItem(sets, 'set_1', 'i1', 'up');
  assert.equal(noopUp.moved, false);

  // Move down moves i1 -> index 1
  const down = qr.moveQuickReplyItem(sets, 'set_1', 'i1', 'down');
  assert.equal(down.moved, true);
  assert.deepEqual(down.sets[0].items.map((x) => x.id), ['i2', 'i1', 'i3']);

  // Duplicate QR set allocates fresh IDs and deep copies items/children
  const dup = qr.duplicateQuickReplySet(down.sets, 'set_1');
  assert.ok(dup.duplicated);
  assert.equal(dup.sets.length, 2);
  assert.equal(dup.duplicated.name, '常用指令 (副本)');
  assert.notEqual(dup.duplicated.id, 'set_1');
  assert.notEqual(dup.duplicated.items[1].id, 'i1');
  assert.equal(dup.duplicated.items[1].children?.[0].label, 'Sub');
  assert.notStrictEqual(dup.duplicated.boundCardIds, down.sets[0].boundCardIds);
});

test('Wave 48.5: Hotkeys desktop/external keyboard combos & Markdown cheat sheet bindings', async () => {
  const hk = await loadBundledModule('src/core/tavern/tavernHotkeys.ts');

  assert.ok(hk.TAVERN_MARKDOWN_HOTKEY_BINDINGS.length >= 5);
  assert.equal(
    hk.matchTavernHotkeyAction({ key: 'ArrowLeft', altKey: true }, { isTypingInput: true, inputEmpty: false, isLoading: false }),
    'swipe_prev',
  );
  assert.equal(
    hk.matchTavernHotkeyAction({ key: 'ArrowRight', altKey: true }, { isTypingInput: true, inputEmpty: false, isLoading: false }),
    'swipe_next',
  );
  assert.equal(
    hk.matchTavernHotkeyAction({ key: 'R', ctrlKey: true, shiftKey: true }, { isTypingInput: false, inputEmpty: true, isLoading: false }),
    'regenerate_last',
  );
  assert.equal(
    hk.matchTavernHotkeyAction({ key: 'C', ctrlKey: true, shiftKey: true }, { isTypingInput: false, inputEmpty: true, isLoading: false }),
    'continue_last',
  );
  assert.equal(
    hk.matchTavernHotkeyAction({ key: '?' }, { isTypingInput: false, inputEmpty: true, isLoading: false }),
    'toggle_hotkey_help',
  );
  // Typing '?' inside input should NOT hijack typing
  assert.equal(
    hk.matchTavernHotkeyAction({ key: '?' }, { isTypingInput: true, inputEmpty: false, isLoading: false }),
    null,
  );
});

test('Wave 48.6: VN sprite scale (75-135) & opacity (55-100) normalization', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  const normal = gen.normalizeTavernGenerationConfig({ vnSpriteScale: 120, vnSpriteOpacity: 85 });
  assert.equal(normal.vnSpriteScale, 120);
  assert.equal(normal.vnSpriteOpacity, 85);

  const clamped = gen.normalizeTavernGenerationConfig({ vnSpriteScale: 250, vnSpriteOpacity: 10 });
  assert.equal(clamped.vnSpriteScale, 135);
  assert.equal(clamped.vnSpriteOpacity, 55);

  const defaultsOmitted = gen.normalizeTavernGenerationConfig({ vnSpriteScale: 100, vnSpriteOpacity: 100 });
  assert.equal(defaultsOmitted.vnSpriteScale, undefined);
  assert.equal(defaultsOmitted.vnSpriteOpacity, undefined);
});

test('Wave 48.7-48.8: UI wiring, WI group/orphan filter, 7th lazy-split (TavernDataBankPanel) & invariants', () => {
  const apiSrc = ((fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsPanel.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsQrSection.tsx'), 'utf8');
  const chatSrc = ((fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const vnSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernVnStage.tsx'), 'utf8');
  const wbSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookEntryEditor.tsx'), 'utf8'));
  const dbSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernDataBankPanel.tsx'), 'utf8');
  const inlineSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatInlineModals.tsx'), 'utf8');

  // Item 1: UI theme presets in TavernApiTab
  assert.ok(apiSrc.includes('TAVERN_BUILT_IN_UI_THEMES'));
  assert.ok(apiSrc.includes('serializeTavernUiThemeJson'));
  assert.ok(apiSrc.includes('parseTavernUiThemeJson'));

  // Item 2 & 3 & 5 & 6: TavernChatTab wiring & strict forbidden-word invariant
  assert.ok(chatSrc.includes('listConnectionProfiles'));
  assert.ok(chatSrc.includes('vectorUseDepthInjection'));
  assert.ok(chatSrc.includes('cmd_hotkeys'));
  assert.ok(chatSrc.includes('onChangeSpriteStyle'));
  assert.ok(!chatSrc.includes('\u597d\u611f'), 'TavernChatTab must never contain forbidden 2-char string');

  // Item 3 & 4: TavernExtensionsPanel wiring
  assert.ok(extSrc.includes('clearAllTavernVectorCacheAsync'));
  assert.ok(extSrc.includes('hybridBm25Weight'));
  assert.ok(extSrc.includes('duplicateQuickReplySet'));
  assert.ok(extSrc.includes('moveQuickReplyItem'));

  // Item 5: TavernChatInlineModals Markdown shortcuts section
  assert.ok(inlineSrc.includes('TAVERN_MARKDOWN_HOTKEY_BINDINGS'));

  // Item 6: TavernVnStage sprite scale & opacity controls
  assert.ok(vnSrc.includes('localSpriteScale'));
  assert.ok(vnSrc.includes('localSpriteOpacity'));

  // Item 7 & 8: WI group + orphan filter & TavernDataBankPanel 7th lazy-split
  assert.ok(wbSrc.includes('entryGroupFilter'));
  assert.ok(wbSrc.includes('orphanEntryCount'));
  assert.match(wbSrc, /lazy\(\(\) =>\s*import\('\.\/TavernDataBankPanel'\)/);
  assert.ok(dbSrc.includes('export const TavernDataBankPanel'));
  assert.ok(dbSrc.includes('fetchWebPageForDataBank'));
  assert.ok(dbSrc.includes('forceChunkDelimiter'));
});
