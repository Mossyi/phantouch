import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const loadBundledModule = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};

test('Wave 17 #1: ST Extension-Dice tray supports advantage/disadvantage, modifiers & Nat 20/1 detection', async () => {
  const { rollTavernDiceTray, formatDiceRollForChat } = await loadBundledModule('../src/core/tavern/tavernDiceTray.ts');

  const seq = [0.2, 0.99]; // 5 and 20 on d20
  let i = 0;
  const adv = rollTavernDiceTray({
    sides: 20,
    mode: 'advantage',
    modifier: 3,
    label: '察觉检定',
    rng: () => seq[i++],
  });
  assert.deepEqual(adv.rolls, [5, 20]);
  assert.deepEqual(adv.keptRolls, [20]);
  assert.equal(adv.total, 23);
  assert.equal(adv.crit, 'nat_max');
  const txt = formatDiceRollForChat(adv);
  assert.ok(txt.includes('察觉检定'));
  assert.ok(txt.includes('大成功'));

  const seq2 = [0.0, 0.7]; // 1 and 15 on d20
  let j = 0;
  const dis = rollTavernDiceTray({
    sides: 20,
    mode: 'disadvantage',
    rng: () => seq2[j++],
  });
  assert.equal(dis.keptRolls[0], 1);
  assert.equal(dis.crit, 'nat_one');
});

test('Wave 17 #2: Built-in Chat Completion Preset Starter Packs install idempotently and auto-activate', async () => {
  const {
    DEFAULT_TAVERN_JAILBREAK_CONFIG,
    BUILT_IN_JAILBREAK_STARTER_PRESETS,
    installBuiltInJailbreakPreset,
  } = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');

  assert.ok(BUILT_IN_JAILBREAK_STARTER_PRESETS.length >= 4);
  const res1 = installBuiltInJailbreakPreset(DEFAULT_TAVERN_JAILBREAK_CONFIG, 'jb_starter_light_novel');
  assert.equal(res1.installed, true);
  assert.equal(res1.config.enabled, true);
  assert.equal(res1.config.presets.length, 2);

  // 重复点击自动激活已有预设，不重复创建
  const res2 = installBuiltInJailbreakPreset(res1.config, 'jb_starter_light_novel');
  assert.equal(res2.installed, false);
  assert.equal(res2.config.presets.length, 2);
});

test('Wave 17 #3: Quote Card poster generator extracts dialogue & builds valid themed SVG', async () => {
  const {
    extractBestQuoteSnippet,
    buildTavernQuoteCardSvg,
    buildTavernQuoteCardSvgDataUrl,
  } = await loadBundledModule('../src/core/tavern/tavernQuoteCard.ts');

  const snippet = extractBestQuoteSnippet('她推开雨夜的木窗，低声说：“契约一旦写下，哪怕钟楼倾塌我也不会食言。”');
  assert.equal(snippet, '“契约一旦写下，哪怕钟楼倾塌我也不会食言。”');

  const svg = buildTavernQuoteCardSvg({ charName: '莲', quote: snippet, floor: 18, theme: 'paper_journal' });
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('第 #18 幕'));
  assert.ok(svg.includes('莲'));
  assert.ok(buildTavernQuoteCardSvgDataUrl({ charName: '莲', quote: snippet }).startsWith('data:image/svg+xml'));
});

test('Wave 17 #4: Worldbook cross-book copy/move transfer & Character Card Variant Fork', async () => {
  const {
    createTavernWorldbook,
    createTavernWorldbookEntry,
    transferWorldbookEntryAcrossBooks,
  } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');
  const { forkTavernCardVariant } = await loadBundledModule('../src/core/tavern/tavernCardWriter.ts');

  const bookA = createTavernWorldbook('书A');
  const bookB = createTavernWorldbook('书B');
  const e1 = { ...createTavernWorldbookEntry(), name: '银色钥匙', keywords: ['钥匙'], content: '开启暗门' };
  bookA.entries.push(e1);

  const copied = transferWorldbookEntryAcrossBooks([bookA, bookB], bookA.id, e1.id, bookB.id, 'copy');
  assert.equal(copied.transferred, true);
  assert.equal(copied.books[0].entries.length, 1);
  assert.equal(copied.books[1].entries.length, 1);
  assert.notEqual(copied.books[1].entries[0].id, e1.id);

  const moved = transferWorldbookEntryAcrossBooks([bookA, bookB], bookA.id, e1.id, bookB.id, 'move');
  assert.equal(moved.transferred, true);
  assert.equal(moved.books[0].entries.length, 0);
  assert.equal(moved.books[1].entries.length, 1);

  const forked = forkTavernCardVariant({
    id: 'orig_1',
    name: '莲',
    avatar: '🌹',
    tag: '悬疑',
    description: '钟楼守夜人',
    personality: '冷静',
    scenario: '雨夜',
    firstMessage: '你好',
    hardwareEnchanted: false,
    source: 'imported_json',
    tags: ['悬疑'],
  }, '现代AU');
  assert.notEqual(forked.id, 'orig_1');
  assert.equal(forked.name, '莲 · 现代AU');
  assert.deepEqual(forked.tags, ['悬疑']);
});

test('Wave 17 #5: Slash commands /dicetray, /quote-card, /save-as-lore execute cleanly', async () => {
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const notices = [];
  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (msg) => notices.push(msg),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    openDiceTray: () => 'opened-dicetray',
    openQuoteCard: (floor) => `quote-card:${floor ?? 'latest'}`,
    saveMessageAsLore: (idx, name) => `saved-lore:${idx}:${name}`,
  };

  assert.equal((await executeTavernSlashScript('/dicetray', host)).pipe, 'opened-dicetray');
  assert.equal((await executeTavernSlashScript('/quote-card 12', host)).pipe, 'quote-card:12');
  assert.equal((await executeTavernSlashScript('/save-as-lore id=-1 星穹钟楼密室', host)).pipe, 'saved-lore:-1:星穹钟楼密室');
  assert.ok(notices.length >= 3);
});
