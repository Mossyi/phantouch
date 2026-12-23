import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
            contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const BleClient = {}; export const registerPlugin = () => ({}); export const numbersToDataView = () => new DataView(new ArrayBuffer(0)); export const dataViewToNumbers = () => []; export default {};',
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

const createMemoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMemoryStorage();
}

test('Wave 37 #1: AlternateDescriptions stage snapshot save, diff, fuzzy find & delete', async () => {
  const {
    SUGGESTED_DESCRIPTION_STAGES,
    buildCardPatchFromDescriptionVariant,
    deleteCardDescriptionVariant,
    diffCardAgainstVariant,
    findDescriptionVariantByQuery,
    loadCardDescriptionVariants,
    saveCardDescriptionVariant,
    snapshotCardAsDescriptionVariant,
  } = await loadBundledModule('src/core/tavern/tavernAlternateDescriptions.ts');

  globalThis.localStorage.clear();
  assert.ok(SUGGESTED_DESCRIPTION_STAGES.length >= 6);

  const cardV1 = {
    description: '冷淡疏离的初遇阶段设定',
    personality: '高冷傲娇',
    scenario: '雨夜图书馆',
    systemPromptAddon: '保持距离感',
  };
  const snap1 = snapshotCardAsDescriptionVariant(cardV1, '初遇阶段', '初遇阶段');
  saveCardDescriptionVariant('card_lian', snap1);

  const snap2 = snapshotCardAsDescriptionVariant({
    description: '完全敞开心扉的热恋阶段',
    personality: '温柔黏人',
    scenario: '暖灯卧室',
    systemPromptAddon: '',
  }, '热恋亲密', '热恋');
  saveCardDescriptionVariant('card_lian', snap2);

  const list = loadCardDescriptionVariants('card_lian');
  assert.equal(list.length, 2);

  const foundByName = findDescriptionVariantByQuery('card_lian', '热恋');
  assert.equal(foundByName?.name, '热恋亲密');
  const foundByIndex = findDescriptionVariantByQuery('card_lian', '2');
  assert.equal(foundByIndex?.name, '初遇阶段');

  const diffs = diffCardAgainstVariant(cardV1, foundByName);
  assert.ok(diffs.filter((d) => d.changed).length >= 3);

  const patch = buildCardPatchFromDescriptionVariant(foundByName);
  assert.equal(patch.personality, '温柔黏人');

  const afterDel = deleteCardDescriptionVariant('card_lian', foundByName.id);
  assert.equal(afterDel.length, 1);
});

test('Wave 37 #3: Logprobs heatmap probability tiers, perplexity & risk token indices', async () => {
  const { analyzeLogprobsHeatmap } = await loadBundledModule('src/core/tavern/tavernLogprobsHeatmap.ts');

  const empty = analyzeLogprobsHeatmap([]);
  assert.equal(empty.tokenCount, 0);

  const analysis = analyzeLogprobsHeatmap([
    { token: '她', logprob: -0.05, topLogprobs: [{ token: '她', logprob: -0.05 }, { token: '他', logprob: -3.2 }] },
    { token: '轻轻', logprob: -0.6 },
    { token: '叹了', logprob: -1.5 },
    { token: '外星人', logprob: -3.0 },
  ]);

  assert.equal(analysis.tokenCount, 4);
  assert.equal(analysis.tokens[0].tier, 'high');
  assert.equal(analysis.tokens[1].tier, 'medium');
  assert.equal(analysis.tokens[2].tier, 'low');
  assert.equal(analysis.tokens[3].tier, 'risk');
  assert.equal(analysis.lowConfidenceCount, 2);
  assert.deepEqual(analysis.riskTokenIndices, [3]);
  assert.ok(analysis.perplexity > 1);
  assert.ok(analysis.avgConfidencePct > 0 && analysis.avgConfidencePct < 100);
});

test('Wave 37 #4: Chat Transfer slices floor range, rewrites char name & preserves memory/variables', async () => {
  const { buildTransferredChatPayload } = await loadBundledModule('src/core/tavern/tavernChatTransfer.ts');

  const sourceCard = { id: 'card_a', name: '白莲', nickname: '小莲' };
  const targetCard = { id: 'card_b', name: '月影', nickname: '小影' };
  const msgs = [
    { id: 'm1', role: 'assistant', content: '小莲向你挥手微笑。', timestamp: 1, speakerCardId: 'card_a', speakerName: '小莲' },
    { id: 'm2', role: 'user', content: '你好，小莲！', timestamp: 2 },
    { id: 'm3', role: 'assistant', content: '白莲轻轻点头。', candidateReplies: ['白莲轻轻点头。', '小莲转身离开。'], timestamp: 3, speakerCardId: 'card_a', speakerName: '小莲' },
  ];

  const transferred = buildTransferredChatPayload({
    sourceCard,
    targetCard,
    messages: msgs,
    memorySummary: '主角与小莲约定在咖啡馆见面',
    variables: { trust: '90' },
    options: { startFloor: 2, endFloor: 3, rewriteCharName: true, preserveMemory: true, preserveVariables: true },
  });

  assert.equal(transferred.stats.messageCount, 2);
  assert.equal(transferred.stats.rewrittenMessages, 2);
  assert.equal(transferred.messages[0].content, '你好，小影！');
  assert.equal(transferred.messages[1].content, '小影轻轻点头。');
  assert.deepEqual(transferred.messages[1].candidateReplies, ['小影轻轻点头。', '小影转身离开。']);
  assert.equal(transferred.messages[1].speakerCardId, 'card_b');
  assert.equal(transferred.messages[1].speakerName, '小影');
  assert.equal(transferred.memorySummary, '主角与小影约定在咖啡馆见面');
  assert.deepEqual(transferred.variables, { trust: '90' });
});

test('Wave 37 #5: 8-scene audio inference, custom keyword rules & /bgm resolver', async () => {
  const {
    SCENE_SOUNDS,
    inferSceneSoundFromText,
    loadSceneAudioKeywordRules,
    resolveSceneSoundByName,
    saveSceneAudioKeywordRules,
  } = await loadBundledModule('src/core/tavern/sceneAudio.ts');

  globalThis.localStorage.clear();
  assert.ok(Object.keys(SCENE_SOUNDS).length >= 9); // 8 builtin + music
  assert.equal(inferSceneSoundFromText('电闪雷鸣，一场雷暴骤然降临'), 'thunder');
  assert.equal(inferSceneSoundFromText('她贴近耳畔，胸口起伏，心跳加速'), 'heartbeat');
  assert.equal(inferSceneSoundFromText('街角午后的咖啡馆里杯碟轻碰'), 'cafe');
  assert.equal(inferSceneSoundFromText('夏夜竹林里萤火虫与虫鸣交织'), 'night_forest');
  assert.equal(inferSceneSoundFromText('冰冷潮湿的地牢石室传来铁链回声'), 'dungeon');

  saveSceneAudioKeywordRules([{ id: 'r1', keyword: '暗夜祭坛', sound: 'dungeon', enabled: true }]);
  assert.equal(loadSceneAudioKeywordRules().length, 1);
  assert.equal(inferSceneSoundFromText('两人步入暗夜祭坛中央'), 'dungeon');

  assert.equal(resolveSceneSoundByName('雷暴'), 'thunder');
  assert.equal(resolveSceneSoundByName('heartbeat'), 'heartbeat');
  assert.equal(resolveSceneSoundByName('off'), 'off');
  assert.equal(resolveSceneSoundByName('静音'), 'off');
});

test('Wave 37 #7: Hardware Trigger Rules default disabled, cooldown enforcement & soft intensity clamping', async () => {
  const {
    DEFAULT_HW_TRIGGER_RULES,
    evaluateHardwareTriggerRules,
    loadTavernHardwareTriggerRules,
    saveTavernHardwareTriggerRules,
  } = await loadBundledModule('src/core/tavern/tavernHardwareTriggerRules.ts');

  globalThis.localStorage.clear();
  assert.ok(DEFAULT_HW_TRIGGER_RULES.every((r) => r.enabled === false), 'all default hardware rules must be off by default');

  const saved = saveTavernHardwareTriggerRules([
    {
      id: 'rule_kw',
      name: '暗号测试',
      enabled: true,
      matchType: 'keyword',
      keywords: ['摸头'],
      action: 'ems_pulse',
      channel: 'A',
      intensity: 99, // must clamp to 40
      durationSec: 2,
      cooldownSec: 20,
    },
    {
      id: 'rule_emo',
      name: '脸红测试',
      enabled: true,
      matchType: 'emotion',
      keywords: [],
      emotion: 'blush',
      action: 'ems_wave',
      channel: 'both',
      intensity: 10,
      durationSec: 4,
      waveName: 'breath',
      cooldownSec: 25,
    },
  ]);

  assert.equal(saved[0].intensity, 40);
  const loaded = loadTavernHardwareTriggerRules();
  assert.equal(loaded.length, 2);

  const cdMap = new Map();
  const hit1 = evaluateHardwareTriggerRules({
    text: '她笑着伸手摸头奖励你',
    emotion: 'blush',
    rules: loaded,
    nowMs: 10_000,
    cooldownMap: cdMap,
  });
  assert.equal(hit1?.rule.id, 'rule_kw');
  assert.equal(hit1?.tool, 'set_ems_strength');
  assert.equal(hit1?.args.strength, 40);

  // Within cooldown, rule_kw is skipped and rule_emo matches emotion instead
  const hit2 = evaluateHardwareTriggerRules({
    text: '再次摸头',
    emotion: 'blush',
    rules: loaded,
    nowMs: 15_000,
    cooldownMap: cdMap,
  });
  assert.equal(hit2?.rule.id, 'rule_emo');
  assert.equal(hit2?.tool, 'send_ems_wave');

  // Both cooling down => null
  const hit3 = evaluateHardwareTriggerRules({
    text: '再次摸头',
    emotion: 'blush',
    rules: loaded,
    nowMs: 20_000,
    cooldownMap: cdMap,
  });
  assert.equal(hit3, null);
});

test('Wave 37 #2/#6/#8: Slash commands (/desc-switch, /bgm, /arena, /transfer), lazy splits & invariants', async () => {
  const {
    TAVERN_SLASH_COMMAND_CATALOG,
    executeTavernSlashScript,
  } = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const names = new Set(TAVERN_SLASH_COMMAND_CATALOG.map((c) => c.name));
  for (const cmd of ['desc-switch', 'bgm', 'arena', 'transfer']) {
    assert.ok(names.has(cmd), `slash catalog should include /${cmd}`);
  }

  let switchedDesc = '';
  let switchedBgm = '';
  let arenaPrompt = '';
  let transferOpened = false;

  const host = {
    notice: () => {},
    getVariables: () => ({}),
    updateVariables: () => {},
    sendMessage: async () => {},
    setInput: () => {},
    switchCharacterDescriptionVariant: (q) => { switchedDesc = q; return '热恋亲密'; },
    switchSceneBgm: (q) => { switchedBgm = q; return '🎵 已切换场景氛围音景：雷暴'; },
    openModelArena: (seed) => { arenaPrompt = seed || ''; },
    openChatTransfer: () => { transferOpened = true; },
  };

  const rDesc = await executeTavernSlashScript('/desc-switch 热恋', host);
  assert.equal(switchedDesc, '热恋');
  assert.equal(rDesc.pipe, '热恋亲密');

  const rBgm = await executeTavernSlashScript('/bgm 雷暴', host);
  assert.equal(switchedBgm, '雷暴');
  assert.ok(rBgm.pipe.includes('雷暴'));

  await executeTavernSlashScript('/arena 测试两家模型文笔', host);
  assert.equal(arenaPrompt, '测试两家模型文笔');

  await executeTavernSlashScript('/transfer', host);
  assert.equal(transferOpened, true);

  // Source invariants
  const chatSrc = (readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  assert.ok(chatSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatSrc.includes('data-composer-row="slim"'));
  assert.ok(chatSrc.includes('TavernComposerDrawerBars'));
  assert.ok(chatSrc.includes('TavernModelArenaModal'));
  assert.ok(chatSrc.includes('TavernChatTransferModal'));
  assert.ok(!chatSrc.includes('\u597d\u611f'), 'TavernChatTab must never contain forbidden status text');

  const maidSrc = readFileSync(path.resolve(ROOT, 'src/core/tavern/tavernDataMaid.ts'), 'utf8');
  assert.ok(maidSrc.includes('ycy_tavern_alt_descriptions_v1'));
  assert.ok(maidSrc.includes('ycy_tavern_scene_audio_rules_v1'));
  assert.ok(maidSrc.includes('ycy_tavern_hw_trigger_rules_v1'));
});

test('Wave 37 Hotfix: Full archive auto-evicts oldest auto/branch instead of blocking edit, no AI-error input rollback & clear region-block probe hint', async () => {
  const { MAX_TAVERN_CHAT_ARCHIVES, TavernStore } = await loadBundledModule('src/core/tavern/tavernData.ts');
  const { probeModelCapability } = await loadBundledModule('src/core/ai/modelCapabilities.ts');

  // 1. Archive full (40/40) should evict oldest auto/branch archive and succeed
  globalThis.localStorage.clear();
  const store = new TavernStore();
  const cid = 'card_evict_test';
  for (let i = 0; i < MAX_TAVERN_CHAT_ARCHIVES; i += 1) {
    const kind = i === 0 ? 'auto' : 'save';
    const saved = await store.saveChatArchiveAsync(cid, [{ id: `m_${i}`, role: 'user', content: `msg ${i}`, timestamp: 1000 + i }], kind, `存档 ${i}`);
    assert.ok(saved, `archive #${i} should save`);
  }
  const extra = await store.saveChatArchiveAsync(cid, [{ id: 'm_extra', role: 'user', content: '新原线', timestamp: 9999 }], 'branch', '编辑前原线');
  assert.ok(extra, 'saving 41st archive must evict oldest auto archive instead of returning null');
  const after = await store.getChatArchivesAsync(cid);
  assert.equal(after.length, MAX_TAVERN_CHAT_ARCHIVES);
  assert.equal(after[0].id, extra.id);
  assert.ok(!after.some((a) => a.title === '存档 0'), 'oldest auto archive should be evicted first');

  // 2. AI error/abort no longer pushes sent user text back to composer; editing user msg with only msg_err doesn't require branch archive
  const chatSrc = (readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  assert.ok(!chatSrc.includes('restoreUserInput !== false'));
  assert.match(chatSrc, /const editRoute = resolveTavernUserMessageEdit\(source, messageIndex\);/);

  // 3. Stream HTTP 400 parses error.message and adds region-limit Chinese guidance (not HTTP block)
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({ error: { message: 'User location is not supported for the API use.' } }),
    { status: 400, headers: { 'Content-Type': 'application/json' } },
  );
  try {
    const probe = await probeModelCapability(
      { baseUrl: 'http://my-relay.example.com/v1', apiKey: 'sk-test', model: 'gemini-2.5-pro' },
      'stream',
    );
    assert.equal(probe.status, 'failed');
    assert.ok(probe.message.includes('User location is not supported'));
    assert.ok(probe.message.includes('非 HTTP 拦截'));
  } finally {
    globalThis.fetch = prevFetch;
  }
});
