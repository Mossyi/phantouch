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

test('Wave 16 #1: ST Dialogue Colorizer validates hex colors and emits scoped CSS rules', async () => {
  const {
    normalizeTavernGenerationConfig,
    buildTavernVisualCustomCss,
  } = await loadBundledModule('../src/core/tavern/tavernGeneration.ts');

  const valid = normalizeTavernGenerationConfig({
    dialogueColor: '#be185d',
    italicsColor: '#0369a1',
  });
  assert.equal(valid.dialogueColor, '#be185d');
  assert.equal(valid.italicsColor, '#0369a1');

  // 非法/注入色值应被安全拒绝
  const invalid = normalizeTavernGenerationConfig({
    dialogueColor: 'red; background:url(javascript:alert(1))',
    italicsColor: '#zzz',
  });
  assert.equal(invalid.dialogueColor, undefined);
  assert.equal(invalid.italicsColor, undefined);

  const css = buildTavernVisualCustomCss(valid);
  assert.ok(css.includes('.tavern-dialogue-quote { color: #be185d !important; }'));
  assert.ok(css.includes('.tavern-narrative-italic { color: #0369a1 !important; }'));
});

test('Wave 16 #2 & #3: ST Qvink Chapter Range Collapse & Chat Archive Splice Merge', async () => {
  const {
    buildChapterCollapsePrompt,
    applyChapterCollapseToMessages,
    spliceTavernChatMessages,
  } = await loadBundledModule('../src/core/tavern/tavernChatBackups.ts');

  const msgs = [
    { id: 'm1', role: 'assistant', content: '欢迎来到星穹钟楼。' },
    { id: 'm2', role: 'user', content: '我拿出了银色钥匙。' },
    { id: 'm3', role: 'assistant', content: '她点头示意你推开密室暗门。' },
    { id: 'm4', role: 'user', content: '里面有什么？' },
  ];

  const prompt = buildChapterCollapsePrompt(msgs, 1, 3, '莲', '旅人');
  assert.ok(prompt.userPrompt.includes('#1'));
  assert.ok(prompt.userPrompt.includes('银色钥匙'));

  const collapsed = applyChapterCollapseToMessages(msgs, 1, 3, '两人在星穹钟楼以银色钥匙打开密室暗门。', true);
  assert.equal(collapsed.hiddenCount, 3);
  assert.equal(collapsed.messages.length, 5);
  assert.equal(collapsed.messages[0].hiddenFromAi, true);
  assert.equal(collapsed.messages[3].role, 'system');
  assert.ok(collapsed.messages[3].content.includes('第 #1–#3 幕章回摘要'));
  assert.equal(collapsed.messages[4].id, 'm4');
  assert.equal(collapsed.messages[4].hiddenFromAi, undefined);

  // 合并存档：自动跳过重复开场白并安全重编冲突 ID
  const incoming = [
    { id: 'm1', role: 'assistant', content: '欢迎来到星穹钟楼。' },
    { id: 'm2', role: 'user', content: '我们走另一条走廊。' },
  ];
  const merged = spliceTavernChatMessages(msgs, incoming, 'append');
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.messages.length, 5);
  assert.notEqual(merged.messages[4].id, 'm2');
});

test('Wave 16 #4: Character Card Markdown Dossier exporter includes audit summary and lorebook', async () => {
  const { exportTavernCardAsMarkdownSheet } = await loadBundledModule('../src/core/tavern/tavernCardLinter.ts');

  const md = exportTavernCardAsMarkdownSheet({
    name: '莲',
    nickname: '钟楼守夜人',
    characterVersion: 'v2.0',
    tags: ['悬疑', '蒸汽朋克'],
    description: '{{char}} 是旧钟楼的守夜人。',
    personality: '冷静克制',
    scenario: '雨夜钟楼',
    firstMessage: '“你迟到了。”',
    worldBookEntries: [
      { id: 'wb1', name: '银色钥匙', keywords: ['钥匙'], content: '开启钟楼密室的信物', enabled: true, constant: false },
    ],
  });
  assert.ok(md.includes('# 莲（昵称：钟楼守夜人） · 角色卡设定说明书'));
  assert.ok(md.includes('## 内置世界书词条 (1 条)'));
  assert.ok(md.includes('银色钥匙'));
});

test('Wave 16 #5: Slash commands /wi-active, /collapse-range, /bio, /merge-archive execute cleanly', async () => {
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
    listActiveWorldbookTriggers: () => '📖 命中 2 条世界书：星穹钟楼、银色钥匙',
    openChapterCollapse: () => 'opened-collapse',
    openCharacterBio: () => 'opened-bio',
    mergeArchiveByName: (q) => `merged:${q || 'list'}`,
  };

  assert.ok((await executeTavernSlashScript('/wi-active', host)).pipe.includes('星穹钟楼'));
  assert.equal((await executeTavernSlashScript('/collapse-range', host)).pipe, 'opened-collapse');
  assert.equal((await executeTavernSlashScript('/bio', host)).pipe, 'opened-bio');
  assert.equal((await executeTavernSlashScript('/merge-archive 雨夜支线', host)).pipe, 'merged:雨夜支线');
  assert.ok(notices.length >= 4);
});
