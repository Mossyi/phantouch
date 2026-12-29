import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const createMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (index) => ([...map.keys()][index] ?? null),
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMemoryStorage();
}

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

test('Wave 9 #1: Image Caption prompt macro expansion ({{char}}/{{user}}) & config persistence', async () => {
  const {
    renderTavernCaptionPrompt,
    saveTavernImageCaptionConfig,
    loadTavernImageCaptionConfig,
  } = await loadBundledModule('../src/core/tavern/tavernImageCaption.ts');

  const rendered = renderTavernCaptionPrompt('请从 {{char}} 的视角向 {{user}} 描述这张图片细节。', {
    char: '雪乃',
    user: '旅人',
  });
  assert.equal(rendered, '请从 雪乃 的视角向 旅人 描述这张图片细节。');

  globalThis.localStorage.clear();
  const saved = saveTavernImageCaptionConfig({
    preset: 'custom',
    prompt: '描述 {{char}} 看到的画面',
    template: '【{{user}}发图：{{caption}}】',
  });
  assert.equal(saved.preset, 'custom');
  assert.equal(loadTavernImageCaptionConfig().template, '【{{user}}发图：{{caption}}】');
});

test('Wave 9 #2: Accessibility (reducedMotion / highContrast) & chatMaxWidth CSS compilation', async () => {
  const {
    normalizeTavernGenerationConfig,
    buildTavernVisualCustomCss,
  } = await loadBundledModule('../src/core/tavern/tavernGeneration.ts');

  const cfg = normalizeTavernGenerationConfig({
    chatMaxWidth: 'wide',
    reducedMotion: true,
    highContrast: true,
  });
  assert.equal(cfg.chatMaxWidth, 'wide');
  assert.equal(cfg.reducedMotion, true);
  assert.equal(cfg.highContrast, true);

  const css = buildTavernVisualCustomCss(cfg);
  assert.match(css, /max-width:\s*44rem/);
  assert.match(css, /animation-duration:\s*0\.001ms/);
  assert.match(css, /border-width:\s*1\.5px/);
});

test('Wave 9 #3: ST 1.19 Slash Commands (/regex-state, /expression-fallback, /wordcount)', async () => {
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');
  const notices = [];
  const calls = [];
  const host = {
    notice: (msg) => notices.push(msg),
    getVariables: () => ({}),
    updateVariables: () => {},
    manageRegexState: (name, action) => {
      calls.push({ kind: 'regex', name, action });
      return `已切换 ${name} -> ${action || 'query'}`;
    },
    setExpressionFallback: (emotion) => {
      calls.push({ kind: 'fallback', emotion });
      return `回退情绪: ${emotion || 'neutral'}`;
    },
  };

  const r1 = await executeTavernSlashScript('/regex-state 状态栏美化 off', host);
  assert.equal(r1.handled, true);
  assert.deepEqual(calls[0], { kind: 'regex', name: '状态栏美化', action: 'off' });

  const r2 = await executeTavernSlashScript('/expression-fallback blush', host);
  assert.equal(r2.handled, true);
  assert.deepEqual(calls[1], { kind: 'fallback', emotion: 'blush' });

  const r3 = await executeTavernSlashScript('/wordcount 你好世界 hello world 123', host);
  assert.equal(r3.handled, true);
  assert.equal(r3.pipe, '7');
});

test('Wave 9 #4: Worldbook filtered subset ST JSON export', async () => {
  const { createTavernWorldbook, createTavernWorldbookEntry, exportFilteredWorldbookSubset } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');
  const book = createTavernWorldbook('学院设定集');
  const e1 = { ...createTavernWorldbookEntry(), name: '魔法塔', keywords: ['魔法塔'], content: '高耸入云' };
  const e2 = { ...createTavernWorldbookEntry(), name: '食堂', keywords: ['食堂'], content: '供应炖肉' };
  book.entries = [e1, e2];

  const subsetJson = exportFilteredWorldbookSubset(book, [e1.id]);
  const parsed = JSON.parse(subsetJson);
  const exportedEntries = Object.values(parsed.entries || {});
  assert.equal(exportedEntries.length, 1);
  assert.equal(exportedEntries[0].comment, '魔法塔');
});

test('Wave 9 #5: UI wiring check (Swipe Picker branch & diff, ApiTab Caption & A11y, Worldbook subset export, OTA-only upload)', () => {
  const modalsSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernChatToolsModals.tsx'), 'utf8');
  assert.match(modalsSrc, /onBranchFromSwipe/);
  assert.match(modalsSrc, /差异对比/);

  const apiSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernApiTab.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernApiImageSection.tsx'), 'utf8');
  assert.match(apiSrc, /图片识图描述模板（ST Caption）/);
  assert.match(apiSrc, /减弱动效 \(A11y\)/);
  assert.match(apiSrc, /高对比度阅读/);

  const wbSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernWorldbookManager.tsx'), 'utf8');
  assert.match(wbSrc, /exportFilteredWorldbookSubset/);
  assert.match(wbSrc, /导出筛选子集/);

  const uploadSrc = fs.readFileSync(path.resolve('scripts/upload-release.mjs'), 'utf8');
  assert.match(uploadSrc, /const otaOnly = Boolean\(args\['ota-only'\]\)/);
});
