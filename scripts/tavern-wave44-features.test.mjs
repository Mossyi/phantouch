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

test('Wave 44-1: UI performance & typography CSS generates No Blur, Chat Width & Font Family rules safely', async () => {
  const {
    normalizeTavernGenerationConfig,
    buildTavernVisualCustomCss,
  } = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  const cfg = normalizeTavernGenerationConfig({
    reduceBlurEffects: true,
    chatWidthPercent: 80,
    chatFontFamily: 'serif',
    memorySummaryStyle: 'relations',
  });
  assert.equal(cfg.reduceBlurEffects, true);
  assert.equal(cfg.chatWidthPercent, 80);
  assert.equal(cfg.chatFontFamily, 'serif');
  assert.equal(cfg.memorySummaryStyle, 'relations');

  const css = buildTavernVisualCustomCss(cfg);
  assert.match(css, /backdrop-filter:\s*none/);
  assert.match(css, /width:\s*80%/);
  assert.match(css, /Songti SC|serif/);
});

test('Wave 44-2: STscript /member-disable|enable|trigger, /note-depth|pos & /getchatname|renamechat execute cleanly', async () => {
  const { executeTavernSlashScript } = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const calls = [];
  const host = {
    charName: '莲',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    flushVariables: () => {},
    notice: () => {},
    sendMessage: async () => {},
    insertSystemNote: () => {},
    impersonate: async () => {},
    continueLast: async () => {},
    setHideRecent: () => {},
    manageGroupMemberOp: (op) => {
      calls.push({ type: 'member', op });
      return `member:${op.action}:${op.memberQuery}`;
    },
    setAuthorNotePlacement: (patch) => {
      calls.push({ type: 'note', patch });
      return `note:${patch.depth ?? ''}:${patch.position ?? ''}`;
    },
    manageChatNameOp: (op) => {
      calls.push({ type: 'chat', op });
      return op.action === 'get' ? '雨夜车站' : `renamed:${op.title}`;
    },
  };

  await executeTavernSlashScript('/member-disable 林汐', host);
  await executeTavernSlashScript('/member-enable 林汐', host);
  await executeTavernSlashScript('/member-trigger 莲', host);
  await executeTavernSlashScript('/note-depth 6', host);
  await executeTavernSlashScript('/note-pos before_scenario', host);
  const nameRes = await executeTavernSlashScript('/getchatname', host);
  await executeTavernSlashScript('/renamechat 终章：黎明', host);

  assert.equal(nameRes.pipe, '雨夜车站');
  assert.equal(calls.length, 7);
  assert.deepEqual(calls[0], { type: 'member', op: { action: 'disable', memberQuery: '林汐' } });
  assert.deepEqual(calls[1], { type: 'member', op: { action: 'enable', memberQuery: '林汐' } });
  assert.deepEqual(calls[2], { type: 'member', op: { action: 'trigger', memberQuery: '莲' } });
  assert.deepEqual(calls[3], { type: 'note', patch: { depth: 6 } });
  assert.deepEqual(calls[4], { type: 'note', patch: { position: 'before_scenario' } });
  assert.deepEqual(calls[5], { type: 'chat', op: { action: 'get' } });
  assert.deepEqual(calls[6], { type: 'chat', op: { action: 'rename', title: '终章：黎明' } });
});

test('Wave 44-3: Memory summary styles provide 4 curated styles & custom fallback', async () => {
  const {
    TAVERN_MEMORY_SUMMARY_STYLES,
    resolveMemorySummaryStyleInstruction,
  } = await loadBundledModule('src/core/tavern/tavernMemorySummaryStyles.ts');

  assert.equal(TAVERN_MEMORY_SUMMARY_STYLES.length, 4);
  assert.match(resolveMemorySummaryStyleInstruction('facts'), /清单/);
  assert.match(resolveMemorySummaryStyleInstruction('compact'), /180/);
  assert.equal(resolveMemorySummaryStyleInstruction('custom', '仅保留时间地点人物'), '仅保留时间地点人物');
});

test('Wave 44-4: Character library cleanup detects orphan tag folders & duplicate cards', async () => {
  const {
    findOrphanTagFolders,
    findDuplicateCharacterCards,
  } = await loadBundledModule('src/core/tavern/tavernCardCleanup.ts');

  const cards = [
    { id: 'c1', name: '莲', tags: ['剑士', '古风'], firstMessage: '雨夜推开酒馆木门，银发微湿，目光落在你身上。', description: '银发剑士，冷静克制，背负旧日契约与使命。' },
    { id: 'c2', name: '莲', tags: ['剑士'], firstMessage: '另一版开场白文本内容。', description: '银发剑士，冷静克制。' },
    { id: 'c3', name: '无名客', tags: ['奇幻'], firstMessage: '雨夜推开酒馆木门，银发微湿，目光落在你身上。', description: '完全不同的设定。' },
  ];

  const orphans = findOrphanTagFolders(cards, ['剑士', '废弃夹', '古风', '空标签']);
  assert.deepEqual(orphans, ['废弃夹', '空标签']);

  const dups = findDuplicateCharacterCards(cards);
  assert.equal(dups.length, 2);
  assert.equal(dups[0].reason, 'same_name');
  assert.equal(dups[1].reason, 'same_greeting');
});

test('Wave 44-6: Offline HTML ebook exporter escapes XSS, renders TOC, chapters & collapsible thinking', async () => {
  const { exportTavernChatAsHtml } = await loadBundledModule('src/core/tavern/tavernHtmlExporter.ts');

  const html = exportTavernChatAsHtml({
    title: '雨夜物语 <script>alert(1)</script>',
    charName: '莲',
    userName: '旅人',
    chapters: { m1: '序章：初遇' },
    messages: [
      { id: 'm1', role: 'assistant', content: '你好，<b>旅人</b>。', thinking: '观察来客神情', timestamp: 1700000000000 },
      { id: 'm2', role: 'user', content: '今晚雨真大。', timestamp: 1700000060000 },
    ],
  });

  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(!html.includes('<script>alert(1)</script>'), 'XSS script tag must be HTML-escaped');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('序章：初遇'));
  assert.ok(html.includes('思维链（点击展开）'));
  assert.ok(html.includes('切换昼夜'));
});

test('Wave 44-5, 44-7 & 44-8: Group talkativeness bar, Jailbreak entry status filter, lazy ActionMenus slimming & strict invariants', () => {
  const chatTabSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  const actionMenusSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatActionMenus.tsx'), 'utf8');
  const groupModalSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernGroupChatModal.tsx'), 'utf8');
  const jbSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernJailbreakEditor.tsx'), 'utf8');

  // Strict invariants
  assert.equal(chatTabSrc.includes('\u597d\u611f'), false, 'Forbidden substring must never appear in TavernChatTab.tsx');
  assert.ok(chatTabSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatTabSrc.includes('data-composer-row="slim"'));
  assert.match(chatTabSrc, /isLoading\s*\?\s*\(\s*<TavernStreamingBubble/);

  // Lazy action menus extracted
  assert.ok(chatTabSrc.includes("import('./TavernChatActionMenus')"));
  assert.ok(actionMenusSrc.includes('export const TavernHeaderMoreMenuItems'));
  assert.ok(actionMenusSrc.includes('export const TavernCallMenuOverlay'));
  assert.ok(actionMenusSrc.includes('export const TavernAssistantContextMenu'));

  // Group talkativeness quick presets + weight bar
  assert.ok(groupModalSrc.includes('getEffectiveTalkativeness'));
  assert.ok(groupModalSrc.includes('话痨度'));

  // Jailbreak status filter
  assert.ok(jbSrc.includes('entryFilterMode'));
  assert.ok(jbSrc.includes('@D 深度'));
});
