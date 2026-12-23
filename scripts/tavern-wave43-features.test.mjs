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

test('Wave 43-1: Macro Autocomplete engine detects {{ triggers, ranks dynamic vars/outlets & inserts cleanly', async () => {
  const {
    detectMacroAutocompleteTrigger,
    queryMacroAutocompleteSuggestions,
    applyMacroAutocompleteInsertion,
  } = await loadBundledModule('src/core/tavern/tavernMacroAutocomplete.ts');

  const noTrigger = detectMacroAutocompleteTrigger('普通文本 {{char}} 结束', 15);
  assert.equal(noTrigger, null);

  const forced = detectMacroAutocompleteTrigger('普通文本 ', 5, true);
  assert.ok(forced);
  assert.equal(forced.query, '');

  const tr = detectMacroAutocompleteTrigger('你好 {{get', 8);
  assert.ok(tr);
  assert.equal(tr.startIndex, 3);
  assert.equal(tr.endIndex, 8);
  assert.equal(tr.query, 'get');

  const items = queryMacroAutocompleteSuggestions('hp', {
    chatVariableNames: ['hp', 'gold'],
    globalVariableNames: ['world_hp'],
    outletNames: ['status_bar'],
  });
  assert.ok(items.some((x) => x.token === '{{getvar::hp}}'));
  assert.ok(items.some((x) => x.token === '{{getglobalvar::world_hp}}'));

  const inserted = applyMacroAutocompleteInsertion('当前血量 {{hp}}!', { startIndex: 5, endIndex: 9, query: 'hp' }, {
    token: '{{getvar::hp}}',
    insertText: '{{getvar::hp}}',
    category: 'var',
    description: 'hp',
  });
  assert.equal(inserted.nextText, '当前血量 {{getvar::hp}}!');
});

test('Wave 43-2: STscript /if else={: :}, /while up to 50 iterations, /qr-list|update|delete & /example-override', async () => {
  const { executeTavernSlashScript } = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const vars = { n: '0' };
  const calls = [];
  const host = {
    charName: '莲',
    userName: '旅人',
    getVariables: () => ({ ...vars }),
    updateVariables: (patch) => { Object.assign(vars, patch); },
    flushVariables: () => {},
    notice: (m) => { calls.push({ type: 'notice', m }); },
    sendMessage: async () => {},
    insertSystemNote: () => {},
    impersonate: async () => {},
    continueLast: async () => {},
    setHideRecent: () => {},
    manageQuickReplyOp: (op) => {
      calls.push({ type: 'qr', op });
      return `qr:${op.action}:${op.label || op.setName || ''}`;
    },
    setChatExampleOverride: (mode, text) => {
      calls.push({ type: 'example', mode, text });
      return `ex:${mode}`;
    },
  };

  // ST 1.19 named else={: ... :} BEFORE main block
  const ifRes = await executeTavernSlashScript('/if left=1 right=2 rule=eq else={: /pass NO :} {: /pass YES :}', host);
  assert.equal(ifRes.handled, true);
  assert.equal(ifRes.pipe, 'NO');

  // /while loop with counter
  await executeTavernSlashScript('/while {{getvar::n}} < 5 {: /incvar n :}', host);
  assert.equal(vars.n, '5');

  // /qr-list, /qr-update, /qr-delete, /example-override
  await executeTavernSlashScript('/qr-list set=战斗', host);
  await executeTavernSlashScript('/qr-update set=战斗 label=防御 /echo 防御姿态', host);
  await executeTavernSlashScript('/qr-delete set=战斗 防御', host);
  await executeTavernSlashScript('/example-override mode=replace <START>\n{{char}}: 冷笑一声。', host);

  const qrCalls = calls.filter((c) => c.type === 'qr');
  assert.equal(qrCalls.length, 3);
  assert.deepEqual(qrCalls[0].op, { action: 'list', setName: '战斗' });
  assert.deepEqual(qrCalls[1].op, { action: 'update', setName: '战斗', label: '防御', message: '/echo 防御姿态' });
  assert.deepEqual(qrCalls[2].op, { action: 'delete', setName: '战斗', label: '防御' });

  const exCall = calls.find((c) => c.type === 'example');
  assert.ok(exCall);
  assert.equal(exCall.mode, 'replace');
  assert.match(exCall.text, /冷笑一声/);
});

test('Wave 43-3 & 43-7: Per-Chat Example Dialogue Override & Per-Card Auto-Pinning', async () => {
  const {
    applyChatExampleOverride,
  } = await loadBundledModule('src/core/tavern/tavernCardOverrides.ts');

  const base = '{{char}}: 欢迎光临。';
  assert.equal(applyChatExampleOverride(base, null), base);
  assert.equal(applyChatExampleOverride(base, { mode: 'disable', text: '', updatedAt: 1 }), '');
  assert.equal(applyChatExampleOverride(base, { mode: 'replace', text: '{{char}}: 滚开。', updatedAt: 1 }), '{{char}}: 滚开。');
  assert.match(applyChatExampleOverride(base, { mode: 'append', text: '{{char}}: 补充台词。', updatedAt: 1 }), /欢迎光临[\s\S]*补充台词/);
});

test('Wave 43-4: Worldbook global defaultRecursiveScan activates chained entries across books without per-book flag', async () => {
  const { matchTavernWorldbooks } = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');

  const book = {
    id: 'wb_rec',
    name: '递归测试',
    description: '',
    enabled: true,
    recursiveScan: false,
    scanDepth: 4,
    tokenBudget: 2048,
    createdAt: 1,
    updatedAt: 1,
    entries: [
      { id: 'a', name: '入口', keywords: ['银剑'], content: '这把剑铸造于「古龙熔炉」。', enabled: true, constant: false, priority: 10, order: 100, caseSensitive: false },
      { id: 'b', name: '隐藏设定', keywords: ['古龙熔炉'], content: '古龙熔炉位于极北雪原。', enabled: true, constant: false, priority: 10, order: 110, caseSensitive: false },
    ],
  };

  const withoutGlobal = matchTavernWorldbooks([book], [{ role: 'user', content: '我拔出了银剑' }], {
    defaultRecursiveScan: false,
    commitTimingState: false,
  });
  assert.equal(withoutGlobal.length, 1);

  const withGlobal = matchTavernWorldbooks([book], [{ role: 'user', content: '我拔出了银剑' }], {
    defaultRecursiveScan: true,
    commitTimingState: false,
  });
  assert.equal(withGlobal.length, 2);
  assert.ok(withGlobal.some((m) => m.entry.id === 'b'));
});

test('Wave 43-6: Inline [QR: ...] & <qr-btn> parser safely extracts & strips interactive action chips', async () => {
  const {
    extractInlineQrButtons,
    stripInlineQrButtonTokens,
  } = await loadBundledModule('src/core/tavern/tavernQrInlineButtons.ts');

  const raw = '门后传来脚步声。\n[QR: 推门查看]\n[QR: 悄悄躲起来 | 潜行检定]\n<qr-btn target="拔剑迎敌">⚔️ 拔剑</qr-btn>';
  const btns = extractInlineQrButtons(raw);
  assert.equal(btns.length, 3);
  assert.deepEqual(btns[0], { label: '推门查看', target: '推门查看' });
  assert.deepEqual(btns[1], { label: '悄悄躲起来', target: '潜行检定' });
  assert.deepEqual(btns[2], { label: '⚔️ 拔剑', target: '拔剑迎敌' });

  const stripped = stripInlineQrButtonTokens(raw);
  assert.equal(stripped, '门后传来脚步声。');
});

test('Wave 43-5 & 43-8: Generation config normalizes power-user toggles, lazy ArchiveModals extracted & strict invariants preserved', async () => {
  const { normalizeTavernGenerationConfig } = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  const gen = normalizeTavernGenerationConfig({
    collapseCodeBlocks: true,
    expandMessageActions: true,
    worldbookDefaultRecursiveScan: true,
  });
  assert.equal(gen.collapseCodeBlocks, true);
  assert.equal(gen.expandMessageActions, true);
  assert.equal(gen.worldbookDefaultRecursiveScan, true);

  const chatTabSrc = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  const msgItemSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const archiveModalsSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatArchiveModals.tsx'), 'utf8');

  // Strict repository invariants
  assert.equal(chatTabSrc.includes('\u597d\u611f'), false, 'Forbidden substring must never appear in TavernChatTab.tsx');
  assert.ok(chatTabSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatTabSrc.includes('data-composer-row="slim"'));
  assert.match(chatTabSrc, /isLoading\s*\?\s*\(\s*<TavernStreamingBubble/);
  assert.ok(msgItemSrc.includes('&& wrapOldProse('));

  // Lazy archive modals extracted
  assert.ok(chatTabSrc.includes("import('./TavernChatArchiveModals')"));
  assert.ok(archiveModalsSrc.includes('export const TavernArchivesModal'));
  assert.ok(archiveModalsSrc.includes('export const TavernCardExtractionModal'));
  assert.ok(archiveModalsSrc.includes('export const TavernSlashDialogModal'));

  // Power-user & bookmarks filter wired
  assert.ok(chatTabSrc.includes('showBookmarksOnly'));
  assert.ok(chatTabSrc.includes('onTriggerInlineQr'));
  assert.ok(msgItemSrc.includes('prev.collapseCodeBlocks !== next.collapseCodeBlocks'));
  assert.ok(msgItemSrc.includes('prev.expandMessageActions !== next.expandMessageActions'));
});
