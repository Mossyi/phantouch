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

test('Wave 8 #1: Cross-Character Global Chat Search scans sessions and archives with multi-term AND matching', async () => {
  const { searchAcrossAllTavernChats } = await loadBundledModule('../src/core/tavern/tavernGlobalSearch.ts');
  const cards = [
    { id: 'c1', name: '雪乃', avatar: '❄️' },
    { id: 'c2', name: '夜岚', avatar: '🌙' },
  ];
  const sessions = {
    c1: [
      { id: 'm1', role: 'assistant', content: '窗外雨夜降临，她递给你一把银色钥匙。', timestamp: 1000 },
      { id: 'm2', role: 'user', content: '我们去咖啡馆谈契约吧。', timestamp: 2000 },
    ],
    c2: [
      { id: 'm3', role: 'assistant', content: '契约已经在旧书店签好了，但还没去咖啡馆。', timestamp: 3000 },
    ],
  };
  const archives = {
    c1: [
      {
        id: 'arch-1',
        title: '古堡分支',
        messages: [
          { id: 'm4', role: 'assistant', content: '在咖啡馆地下室发现了隐藏的契约羊皮纸。', timestamp: 1500 },
        ],
      },
    ],
    c2: [],
  };

  const hits = await searchAcrossAllTavernChats('咖啡馆 契约', {
    cards,
    includeArchives: true,
    loadSession: async (cid) => sessions[cid] || [],
    loadArchives: async (cid) => archives[cid] || [],
  });

  assert.equal(hits.length, 3);
  assert.equal(hits[0].source, 'current');
  assert.equal(hits[0].cardId, 'c2');
  assert.equal(hits[1].cardId, 'c1');
  assert.equal(hits[2].source, 'archive');
  assert.equal(hits[2].archiveTitle, '古堡分支');

  const currentOnly = await searchAcrossAllTavernChats('咖啡馆 契约', {
    cards,
    includeArchives: false,
    loadSession: async (cid) => sessions[cid] || [],
    loadArchives: async (cid) => archives[cid] || [],
  });
  assert.equal(currentOnly.length, 2);
});

test('Wave 8 #2: Objective AI Task Tree Breakdown prompt, parser, and step appending', async () => {
  const {
    appendObjectiveChainSteps,
    buildObjectiveBreakdownPrompt,
    DEFAULT_TAVERN_OBJECTIVES_STATE,
    parseObjectiveBreakdownResult,
  } = await loadBundledModule('../src/core/tavern/tavernObjectives.ts');

  const prompt = buildObjectiveBreakdownPrompt('潜入学院禁书库查明真相', '莲', '魔法学院暗流涌动');
  assert.match(prompt.systemPrompt, /JSON/);
  assert.match(prompt.userPrompt, /潜入学院禁书库查明真相/);

  const rawReply = '<think>拆成三步</think>```json\n{"steps":[{"title":"取得守夜人钥匙","detail":"套话或借用"},{"title":"躲过巡逻潜入二层"},{"title":"翻阅封印档案并全身而退"}]}\n```';
  const steps = parseObjectiveBreakdownResult(rawReply);
  assert.equal(steps.length, 3);
  assert.equal(steps[0].title, '取得守夜人钥匙');
  assert.equal(steps[0].detail, '套话或借用');

  const updated = appendObjectiveChainSteps(DEFAULT_TAVERN_OBJECTIVES_STATE, steps);
  assert.equal(updated.items.length, 3);
  assert.equal(updated.items[0].title, '[第1步] 取得守夜人钥匙');
  assert.equal(updated.items[2].title, '[第3步] 翻阅封印档案并全身而退');
});

test('Wave 8 #3: Dynamic Scene Audio inference & persistence toggle', async () => {
  const {
    inferSceneSoundFromText,
    isDynamicSceneAudioEnabled,
    setDynamicSceneAudioEnabled,
  } = await loadBundledModule('../src/core/tavern/sceneAudio.ts');

  globalThis.localStorage.clear();
  assert.equal(isDynamicSceneAudioEnabled(), false);
  assert.equal(setDynamicSceneAudioEnabled(true), true);
  assert.equal(isDynamicSceneAudioEnabled(), true);
  assert.equal(setDynamicSceneAudioEnabled(false), false);

  assert.equal(inferSceneSoundFromText('窗外暴雨倾盆，雷声隆隆敲打着玻璃。'), 'rain');
  assert.equal(inferSceneSoundFromText('壁炉里的柴火噼啪作响，暖意扑面而来。'), 'fireplace');
  assert.equal(inferSceneSoundFromText('海浪一阵阵拍打着礁石，海风带着咸味。'), 'sea');
  assert.equal(inferSceneSoundFromText('她微微一笑，把热茶推到你面前。'), null);
});

test('Wave 8 #4: Batch Cards .zip Bundle & Group Scene Template JSON round-trip', async () => {
  const { buildTavernCardsZipBundle } = await loadBundledModule('../src/core/tavern/tavernCardMerge.ts');
  const {
    DEFAULT_TAVERN_GROUP_CHAT_SETTINGS,
    exportGroupSceneTemplateJson,
    parseGroupSceneTemplateJson,
  } = await loadBundledModule('../src/core/tavern/tavernGroupChat.ts');

  const cards = [
    {
      id: 'card-a',
      name: 'Alice',
      nickname: '爱丽丝',
      avatar: '🌸',
      tag: '奇幻',
      description: 'desc a',
      personality: 'calm',
      scenario: 'tea room',
      firstMessage: 'hello',
      systemPrompt: '',
    },
    {
      id: 'card-b',
      name: 'Bob',
      avatar: '🗡️',
      tag: '冒险',
      description: 'desc b',
      personality: 'brave',
      scenario: 'tavern',
      firstMessage: 'hi',
      systemPrompt: '',
    },
  ];

  const zipBytes = buildTavernCardsZipBundle(cards);
  assert.ok(zipBytes instanceof Uint8Array);
  assert.ok(zipBytes.length > 100);
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);
  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(zipBytes);
  assert.match(decoded, /bundle_manifest\.json/);
  assert.match(decoded, /Alice/);
  assert.match(decoded, /Bob/);

  const templateJson = exportGroupSceneTemplateJson(cards[0], cards, {
    ...DEFAULT_TAVERN_GROUP_CHAT_SETTINGS,
    activationStrategy: 'pooled',
    groupScenario: '深夜茶会',
  });
  const imported = parseGroupSceneTemplateJson(templateJson, [...cards], cards[0].id);
  assert.ok(imported);
  assert.deepEqual(imported.participantIds, ['card-a', 'card-b']);
  assert.equal(imported.missingNames.length, 0);
  assert.equal(imported.settings.activationStrategy, 'pooled');
  assert.equal(imported.settings.groupScenario, '深夜茶会');
});

test('Wave 8 #5 + UI/IA Polish: TavernApiTab 5-tab IA, ChatTab 4-section Action Menu & Master Pause Banner, Branch Diff, CardsTab ZIP/Search', () => {
  const apiSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernApiTab.tsx'), 'utf8');
  assert.match(apiSrc, /type ActiveSection = 'model' \| 'generation' \| 'appearance' \| 'image' \| 'backup'/);
  assert.match(apiSrc, /label: '外观语音'/);
  assert.match(apiSrc, /activeSection === 'appearance'/);
  assert.match(apiSrc, /动态场景音效联动/);

  const chatSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.match(chatSrc, /⚡ 创作与互动/);
  assert.match(chatSrc, /📚 剧情与档案/);
  assert.match(chatSrc, /🎨 场景与视听/);
  assert.match(chatSrc, /🛠️ 调试与维护/);
  assert.match(chatSrc, /📤 一键导出当前对话/);
  assert.match(chatSrc, /扩展已全局安全暂停/);
  assert.match(chatSrc, /跨角色搜对话/);
  assert.match(chatSrc, /动态场景音/);
  assert.match(chatSrc, /快捷键 \(Alt\+K\)/);

  const branchSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernBranchTreeModal.tsx'), 'utf8');
  assert.match(branchSrc, /computeBranchDiff/);
  assert.match(branchSrc, /分支对比/);

  const cardsSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernCardsTab.tsx'), 'utf8');
  assert.match(cardsSrc, /搜全站对话/);
  assert.match(cardsSrc, /打包 \.zip/);
  assert.match(cardsSrc, /buildTavernCardsZipBundle/);
});
