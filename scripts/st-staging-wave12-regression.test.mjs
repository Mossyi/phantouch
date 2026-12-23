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

test('Wave 12 #1: ST Tracker state persistence, @D depth injection, and AI JSON extraction', async () => {
  const {
    DEFAULT_TAVERN_SCENE_TRACKER,
    saveTavernSceneTracker,
    loadTavernSceneTracker,
    buildTrackerDepthEntry,
    buildTrackerUpdatePrompt,
    parseTrackerUpdateJson,
  } = await loadBundledModule('../src/core/tavern/tavernSceneTracker.ts');

  globalThis.localStorage.clear();
  const saved = saveTavernSceneTracker('card_1', {
    enabled: true,
    injectDepth: 2,
    time: '深夜 23:30',
    location: '星穹钟楼',
    outfit: '米色风衣',
    mood: '冷静警觉',
  });
  assert.equal(loadTavernSceneTracker('card_1').location, '星穹钟楼');

  const depthEntry = buildTrackerDepthEntry(saved, '雪乃');
  assert.ok(depthEntry);
  assert.equal(depthEntry.depth, 2);
  assert.match(depthEntry.content, /星穹钟楼/);
  assert.match(depthEntry.content, /米色风衣/);

  const prompt = buildTrackerUpdatePrompt(saved, [{ role: 'assistant', content: '窗外下起小雨，她解开风衣扣子。' }], '雪乃', '旅人');
  assert.match(prompt.systemPrompt, /SillyTavern Tracker/);

  const parsed = parseTrackerUpdateJson(
    '<think>extract</think>```json\n{"weather":"小雨","mood":"微微放松","inventory":"银钥匙"}\n```',
    saved,
  );
  assert.ok(parsed);
  assert.equal(parsed.location, '星穹钟楼');
  assert.equal(parsed.weather, '小雨');
  assert.equal(parsed.inventory, '银钥匙');
  assert.equal(buildTrackerDepthEntry(DEFAULT_TAVERN_SCENE_TRACKER, '雪乃'), null);
});

test('Wave 12 #2: Custom Model Bookmarks (ST Model Injector) CRUD & deduplication', async () => {
  const {
    loadCustomModelBookmarks,
    upsertCustomModelBookmark,
    removeCustomModelBookmark,
  } = await loadBundledModule('../src/core/tavern/tavernCustomModels.ts');

  globalThis.localStorage.clear();
  upsertCustomModelBookmark('claude-opus-4-7');
  upsertCustomModelBookmark('deepseek-v4');
  const list = upsertCustomModelBookmark('claude-opus-4-7', 'Opus 4.7');
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'claude-opus-4-7');
  assert.equal(list[0].label, 'Opus 4.7');
  assert.equal(loadCustomModelBookmarks().length, 2);

  const afterRemove = removeCustomModelBookmark('deepseek-v4');
  assert.equal(afterRemove.length, 1);
});

test('Wave 12 #3, #4 & #5: /single focus mode, /timeline, /tracker commands & UI wiring', async () => {
  const { normalizeTavernGenerationConfig, buildTavernVisualCustomCss } = await loadBundledModule('../src/core/tavern/tavernGeneration.ts');
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const gen = normalizeTavernGenerationConfig({ chatDisplayMode: 'single' });
  assert.equal(gen.chatDisplayMode, 'single');
  assert.match(buildTavernVisualCustomCss(gen), /tavern-msg-avatar \{ display: none !important; \}/);

  const calls = [];
  const host = {
    notice: () => {},
    getVariables: () => ({}),
    updateVariables: () => {},
    setChatDisplayMode: (m) => { calls.push(`mode:${m}`); return `ok:${m}`; },
    openTimeline: () => { calls.push('timeline'); return 'timeline_opened'; },
    manageSceneTracker: (a) => { calls.push(`tracker:${a}`); return `tracker:${a}`; },
  };
  assert.equal((await executeTavernSlashScript('/single', host)).handled, true);
  assert.equal((await executeTavernSlashScript('/timeline', host)).handled, true);
  assert.equal((await executeTavernSlashScript('/tracker auto', host)).handled, true);
  assert.deepEqual(calls, ['mode:single', 'timeline', 'tracker:auto']);

  const modalsSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernChatToolsModals.tsx'), 'utf8');
  assert.match(modalsSrc, /export const TavernSceneTrackerModal/);
  assert.match(modalsSrc, /export const TavernTimelineModal/);

  const apiSrc = (fs.readFileSync(path.resolve('src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8'));
  assert.match(apiSrc, /收藏当前模型 ID/);
  assert.match(apiSrc, /纯享单页聚焦模式/);

  const chatSrc = (fs.readFileSync(path.resolve('src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  assert.match(chatSrc, /状态追踪/);
  assert.match(chatSrc, /剧情时间轴/);
});
