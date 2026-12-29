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

test('Wave 50.1: Device Time Privacy Guard defaults OFF and blocks all device clock macros when disabled', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const macros = await loadBundledModule('src/core/tavern/tavernMacros.ts');

  // Default must be OFF (omitted / falsy)
  assert.equal(gen.normalizeTavernGenerationConfig({}).allowAiReadDeviceTime, undefined);
  assert.equal(gen.normalizeTavernGenerationConfig({ allowAiReadDeviceTime: false }).allowAiReadDeviceTime, undefined);
  assert.equal(gen.normalizeTavernGenerationConfig({ allowAiReadDeviceTime: true }).allowAiReadDeviceTime, true);

  // Prompt block formats real device time clearly when explicitly enabled
  const fixedNow = new Date('2026-08-15T14:35:00+08:00');
  const promptBlock = gen.buildDeviceTimePromptBlock(fixedNow);
  assert.ok(promptBlock.includes('[现实设备时间]'));
  assert.ok(promptBlock.includes('2026'));

  const template = 'T={{time}}|D={{date}}|IT={{isotime}}|ID={{isodate}}|WD={{weekday}}|TZ={{time::UTC+8}}|U={{time_UTC}}|UO={{time_UTC::+8}}|DF={{datetimeformat::YYYY-MM-DD}}|IDLE={{idle_duration}}|CHAR={{char}}';

  // When allowDeviceTime === false, EVERY device clock macro must expand to empty string while non-time macros keep working
  const blocked = macros.expandTavernMacros(template, {
    char: '莲',
    user: '旅人',
    date: fixedNow,
    lastMessageTimestamp: fixedNow.getTime() - 120_000,
    allowDeviceTime: false,
  });
  assert.equal(blocked, 'T=|D=|IT=|ID=|WD=|TZ=|U=|UO=|DF=|IDLE=|CHAR=莲');

  // When allowDeviceTime === true, device time macros expand normally
  const allowed = macros.expandTavernMacros(template, {
    char: '莲',
    user: '旅人',
    date: fixedNow,
    lastMessageTimestamp: fixedNow.getTime() - 120_000,
    allowDeviceTime: true,
  });
  assert.ok(allowed.includes('DF=2026-08-15'));
  assert.ok(allowed.includes('CHAR=莲'));
  assert.ok(!allowed.includes('T=|'));
  assert.ok(!allowed.includes('IDLE=|'));
});

test('Wave 50.2: Per-Card preferredProfileId & preferredPresetId auto-bind resolution', async () => {
  const conn = await loadBundledModule('src/core/tavern/tavernConnectionProfiles.ts');
  const profiles = [
    { id: 'prof_claude', name: '主力 Claude', baseUrl: 'https://api.example.com/v1', model: 'claude-3-7', apiKey: 'k1', protocol: 'openai_chat' },
  ];
  const jbConfig = {
    enabled: true,
    activePresetId: 'preset_default',
    presets: [
      { id: 'preset_default', name: '默认', entries: [] },
      { id: 'preset_novel', name: '长篇文学', entries: [] },
    ],
  };

  // Switch both when card locks profile & preset and current differs
  const plan = conn.resolveCardAutoBindPlan(
    { id: 'c1', name: '莲', preferredProfileId: 'prof_claude', preferredPresetId: 'preset_novel' },
    profiles,
    jbConfig,
    { activeProfileId: 'prof_other' },
  );
  assert.equal(plan.profileToApply?.id, 'prof_claude');
  assert.equal(plan.presetToApply?.id, 'preset_novel');
  assert.equal(plan.presetToApply?.name, '长篇文学');

  // Idempotent when already matching
  const noop = conn.resolveCardAutoBindPlan(
    { id: 'c1', name: '莲', preferredProfileId: 'prof_claude', preferredPresetId: 'preset_default' },
    profiles,
    jbConfig,
    { activeProfileId: 'prof_claude' },
  );
  assert.equal(noop.profileToApply, null);
  assert.equal(noop.presetToApply, null);
});

test('Wave 50.3: Jailbreak prompt entry cloning & Whole Worldbook cloning', async () => {
  const jb = await loadBundledModule('src/core/tavern/tavernJailbreak.ts');
  const wb = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');

  const entries = [
    { id: 'e_marker', name: '对话历史', role: 'system', content: '', enabled: true, marker: 'chat_history' },
    { id: 'e_rule', name: '文风守则', role: 'system', content: '多写感官细节', enabled: true, injectionPosition: 'relative' },
  ];
  // Reject marker cloning
  const markerRes = jb.duplicateJailbreakPromptEntry(entries, 'e_marker');
  assert.equal(markerRes.duplicated, null);

  // Clone regular entry + deduplicate copy name
  const firstClone = jb.duplicateJailbreakPromptEntry(entries, 'e_rule');
  assert.ok(firstClone.duplicated);
  assert.equal(firstClone.entries.length, 3);
  assert.equal(firstClone.duplicated.name, '文风守则 (副本)');
  assert.notEqual(firstClone.duplicated.id, 'e_rule');

  const secondClone = jb.duplicateJailbreakPromptEntry(firstClone.entries, 'e_rule');
  assert.ok(secondClone.duplicated);
  assert.equal(secondClone.duplicated.name, '文风守则 (副本 2)');

  // Whole Worldbook clone
  const books = [
    {
      id: 'wb_1',
      name: '深海城邦设定',
      description: '海洋世界观',
      enabled: true,
      boundCardIds: ['c1'],
      entries: [
        { id: 'wbe_1', name: '潮汐议会', keywords: ['议会'], secondaryKeywords: [], content: '掌控海底能源', enabled: true, order: 100 },
      ],
      createdAt: 1000,
      updatedAt: 2000,
    },
  ];
  const wbClone = wb.duplicateWorldbook(books, 'wb_1');
  assert.ok(wbClone.duplicated);
  assert.equal(wbClone.books.length, 2);
  assert.equal(wbClone.duplicated.name, '深海城邦设定 (副本)');
  assert.notEqual(wbClone.duplicated.id, 'wb_1');
  assert.notEqual(wbClone.duplicated.entries[0].id, 'wbe_1');
  assert.deepEqual(wbClone.duplicated.boundCardIds, ['c1']);
  assert.notStrictEqual(wbClone.duplicated.boundCardIds, books[0].boundCardIds);
});

test('Wave 50.4: 7 STscript commands (/wi-delete-entry, /persona-list, /char-find, /bg-list, /bg-lock, /bg-unlock, /sd)', async () => {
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
    deleteWorldbookEntry: (query, bookName) => {
      calls.push(['wi-del', query, bookName]);
      return `deleted:${query}`;
    },
    listPersonas: (format) => (format === 'json' ? JSON.stringify([{ name: '银发旅人' }]) : '银发旅人'),
    findCharacters: (query, format) => (format === 'json' ? JSON.stringify([{ id: 'c_lian', name: '莲', matched: query }]) : `找到角色：莲 (${query})`),
    listBackgrounds: (format) => (format === 'json' ? JSON.stringify(['雨夜窗台', '月光庭院']) : '雨夜窗台, 月光庭院'),
    setBackgroundLock: (locked) => {
      calls.push(['bg-lock', locked]);
      return locked ? 'locked' : 'unlocked';
    },
    imagineScene: (prompt) => {
      calls.push(['sd', prompt]);
    },
  };

  const delRes = await slash.executeTavernSlashScript('/wi-delete-entry book="帝国卷" 废弃条目', host);
  assert.equal(delRes.pipe, 'deleted:废弃条目');
  assert.deepEqual(calls[0], ['wi-del', '废弃条目', '帝国卷']);

  const pRes = await slash.executeTavernSlashScript('/persona-list format=json', host);
  assert.deepEqual(JSON.parse(pRes.pipe), [{ name: '银发旅人' }]);

  const cRes = await slash.executeTavernSlashScript('/char-find format=json 莲', host);
  assert.equal(JSON.parse(cRes.pipe)[0].name, '莲');

  const bgRes = await slash.executeTavernSlashScript('/bg-list format=json', host);
  assert.deepEqual(JSON.parse(bgRes.pipe), ['雨夜窗台', '月光庭院']);

  const lockRes = await slash.executeTavernSlashScript('/bg-lock', host);
  assert.equal(lockRes.pipe, 'locked');
  const unlockRes = await slash.executeTavernSlashScript('/bg-unlock', host);
  assert.equal(unlockRes.pipe, 'unlocked');

  const sdRes = await slash.executeTavernSlashScript('/sd scene 月光下的海边栈桥', host);
  assert.equal(sdRes.handled, true);
  assert.ok(calls.some((c) => c[0] === 'sd' && String(c[1]).includes('月光下的海边栈桥')));
});

test('Wave 50.5: Character Card Recycle Bin (soft delete, restore, max 15 cap, clear)', async () => {
  const storeMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
    clear: () => { storeMap.clear(); },
  };
  const trash = await loadBundledModule('src/core/tavern/tavernCardTrash.ts');
  trash.clearTavernCardTrash();

  for (let i = 1; i <= 17; i += 1) {
    trash.pushCardToTavernTrash({ id: `card_${i}`, name: `角色 ${i}`, firstMessage: 'hi' });
  }
  const loaded = trash.loadTavernCardTrash();
  assert.equal(loaded.length, trash.MAX_TAVERN_TRASH_CARDS);
  assert.equal(loaded[0].card.id, 'card_17');

  const afterRemove = trash.removeCardFromTavernTrash(loaded[0].trashId);
  assert.equal(afterRemove.length, trash.MAX_TAVERN_TRASH_CARDS - 1);

  trash.clearTavernCardTrash();
  assert.equal(trash.loadTavernCardTrash().length, 0);
});

test('Wave 50.6 & 50.7: Data Bank JSON backup/parse/merge & Chat Archive tags normalization', async () => {
  const db = await loadBundledModule('src/core/tavern/tavernDataBank.ts');
  const data = await loadBundledModule('src/core/tavern/tavernData.ts');

  const docA = db.createTavernDataBankDoc('星港法典', '第一条：所有飞船必须在泊位关闭曲率引擎。');
  const docB = db.createTavernDataBankDoc('黑市物价表', '一瓶星尘药剂售价三百信用点。');
  assert.ok(docA && docB);

  const backupJson = db.exportTavernDataBankBackupJson([docA, docB]);
  const parsed = db.parseTavernDataBankBackupJson(backupJson);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.docs.length, 2);

  const merged = db.mergeTavernDataBankDocs([docA], parsed.docs);
  assert.equal(merged.added, 1);
  assert.equal(merged.skipped, 1);
  assert.equal(merged.docs.length, 2);

  // Archive tags normalization (dedupe, strip leading #, max 8, max 16 chars)
  const cleanTags = data.normalizeTavernChatArchiveTags([
    ' #主线 ',
    '主线',
    '糖',
    '###高光时刻',
    '',
    '超长标签测试12345678901234567890',
  ]);
  assert.deepEqual(cleanTags.slice(0, 3), ['主线', '糖', '高光时刻']);
  assert.equal(cleanTags[3].length, 16);

  const normArchives = data.normalizeTavernChatArchives([
    {
      id: 'arc_1',
      title: '第一卷',
      kind: 'save',
      tags: ['#主线', '糖'],
      messages: [{ id: 'm1', role: 'assistant', content: '开场白', timestamp: 1000 }],
    },
  ], 'card_test');
  assert.deepEqual(normArchives[0].tags, ['主线', '糖']);
});

test('Wave 50.8: UI wiring, 9th lazy-split (TavernExtensionsVectorSection & MediaSection) & strict invariants', () => {
  const apiSrc = ((fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiGenWorldInfoAndGuardPanel.tsx'), 'utf8'));
  const chatSrc = ((fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const cardsSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardManagementBars.tsx'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsPanel.tsx'), 'utf8');
  const vecSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsVectorSection.tsx'), 'utf8');
  const mediaSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsMediaSection.tsx'), 'utf8');
  const dbPanelSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernDataBankPanel.tsx'), 'utf8');
  const archModalSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatArchiveModals.tsx'), 'utf8');

  assert.ok(apiSrc.includes('allowAiReadDeviceTime'));
  assert.ok(chatSrc.includes('buildDeviceTimePromptBlock'));
  assert.ok(chatSrc.includes('cmd_device_time'));
  assert.ok(chatSrc.includes('resolveCardEffectiveModelConfig(activeCard,'));
  assert.ok(chatSrc.includes('resolveCardEffectiveJailbreakConfig(activeCard,'));
  assert.ok(chatSrc.includes('deleteWorldbookEntry'));
  assert.ok(chatSrc.includes('onUpdateTags'));
  assert.ok(!chatSrc.includes('\u597d\u611f'), 'TavernChatTab must never contain forbidden 2-char string');

  assert.ok(cardsSrc.includes('preferredProfileId'));
  assert.ok(cardsSrc.includes('preferredPresetId'));
  assert.ok(cardsSrc.includes('data-card-trash-drawer'));
  assert.ok(dbPanelSrc.includes('data-databank-export-all'));
  assert.ok(dbPanelSrc.includes('data-databank-export-doc'));
  assert.ok(archModalSrc.includes('data-archive-tag-filter'));

  // 9th lazy-split slimming verification
  assert.match(extSrc, /lazy\(\(\) =>\s*import\('\.\/TavernExtensionsVectorSection'\)/);
  assert.match(extSrc, /lazy\(\(\) =>\s*import\('\.\/TavernExtensionsMediaSection'\)/);
  assert.ok(vecSrc.includes('export const TavernExtensionsVectorSection'));
  assert.ok(mediaSrc.includes('export const TavernExtensionsMediaSection'));
});
