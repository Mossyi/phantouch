import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

test('Wave 10 #1 & #2: Spoiler-Free Mode & Fast UI Mode config normalization and CSS generation', async () => {
  const {
    normalizeTavernGenerationConfig,
    buildTavernVisualCustomCss,
  } = await loadBundledModule('../src/core/tavern/tavernGeneration.ts');

  const cfg = normalizeTavernGenerationConfig({
    spoilerFreeMode: true,
    fastUiMode: true,
  });
  assert.equal(cfg.spoilerFreeMode, true);
  assert.equal(cfg.fastUiMode, true);

  const css = buildTavernVisualCustomCss(cfg);
  assert.match(css, /backdrop-filter:\s*none\s*!important/);
  assert.match(css, /box-shadow:\s*none\s*!important/);
});

test('Wave 10 #3: Chat Stats top keywords extraction filters stopwords and ranks frequent themes', async () => {
  const { extractChatTopKeywords, computeTavernChatStats } = await loadBundledModule('../src/core/tavern/tavernChatBackups.ts');
  const messages = [
    { id: '1', role: 'assistant', content: '星穹学院的古老契约就藏在星穹钟楼下。' },
    { id: '2', role: 'user', content: '我们带着银色钥匙去星穹寻找契约吧，crystal key ready!' },
    { id: '3', role: 'assistant', content: '星穹之夜，契约发出光芒，crystal 闪烁不已。' },
  ];
  const top = extractChatTopKeywords(messages, 10);
  const words = top.map((t) => t.word);
  assert.ok(words.includes('星穹'));
  assert.ok(words.includes('契约'));
  assert.ok(words.includes('crystal'));
  assert.ok(!words.includes('我们'));

  const stats = computeTavernChatStats(messages, [{ id: 'c1', name: '雪乃' }], '旅人');
  assert.ok(Array.isArray(stats.topKeywords) && stats.topKeywords.length >= 2);
});

test('Wave 10 #4: Bookmarks Highlights Markdown export includes floor numbers and full snapshots', async () => {
  const { exportBookmarksAsMarkdown } = await loadBundledModule('../src/core/tavern/messageFinder.ts');
  const md = exportBookmarksAsMarkdown(
    [
      { id: 'm2', role: 'assistant', content: '今夜星光很美。', savedAt: 1700000000000 },
      { id: 'old-1', role: 'user', content: '永远记住这一刻。', savedAt: 0 },
    ],
    [{ id: 'm0' }, { id: 'm1' }, { id: 'm2' }],
    '雪乃',
  );
  assert.match(md, /# ⭐ 雪乃 · 剧情高光收藏集/);
  assert.match(md, /#3/);
  assert.match(md, /今夜星光很美。/);
  assert.match(md, /历史快照/);
});

test('Wave 10 #5: /macros slash command & UI wiring across CardsTab, ApiTab, PromptInspector, MessageFinder, StatsModal', async () => {
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');
  const notices = [];
  const res = await executeTavernSlashScript('/macros roll', {
    notice: (msg) => notices.push(msg),
    getVariables: () => ({}),
    updateVariables: () => {},
  });
  assert.equal(res.handled, true);
  assert.match(res.pipe, /\{\{roll::\}\}/);

  const apiSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernApiTab.tsx'), 'utf8');
  assert.match(apiSrc, /极速流畅模式 \(Fast UI\)/);
  assert.match(apiSrc, /角色库防剧透 \(Spoiler-Free\)/);

  const cardsSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernCardsTab.tsx'), 'utf8');
  assert.match(cardsSrc, /防剧透模式已隐藏角色设定/);

  const inspectorSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernPromptInspectorModal.tsx'), 'utf8');
  assert.match(inspectorSrc, /🧪 宏实验室/);
  assert.match(inspectorSrc, /expandTavernMacros/);

  const finderSrc = fs.readFileSync(path.resolve('src/components/tavern/MessageFinderPanel.tsx'), 'utf8');
  assert.match(finderSrc, /导出高光 \(\.md\)/);

  const modalsSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernChatToolsModals.tsx'), 'utf8');
  assert.match(modalsSrc, /剧情高频热词/);
});
