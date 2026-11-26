import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = process.cwd();

const makeMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = makeMemoryStorage();
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    localStorage: globalThis.localStorage,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/core/tavern/tavernUtilityModel';",
      "export * from './src/core/tavern/tavernCardOverrides';",
      "export * from './src/core/tavern/tavernNovelExport';",
      "export * from './src/core/tavern/tavernObjectives';",
      "export * from './src/core/tavern/tavernVectorMemory';",
      "export * from './src/core/tavern/tavernBackgrounds';",
      "export * from './src/core/tavern/tavernWorldbooks';",
      "export * from './src/core/tavern/tavernAudioAttachments';",
      "export * from './src/core/ai/nativeProviderAdapters';",
      "export * from './src/core/tavern/tavernCardParser';",
    ].join('\n'),
    resolveDir: ROOT,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});

const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const {
  saveTavernUtilityModelConfig,
  resolveTavernUtilityModelForTask,
  saveTavernCardOverride,
  resolveCardEffectiveModelConfig,
  resolveCardEffectiveJailbreakConfig,
  resolveCardEffectiveCustomTtsConfig,
  cleanMessageForNovelExport,
  exportTavernChatAsNovel,
  addTavernObjective,
  buildTavernObjectivesDepthEntry,
  buildObjectiveEvaluationPrompt,
  parseObjectiveEvaluationResult,
  DEFAULT_TAVERN_OBJECTIVES_STATE,
  computeBm25LexicalScores,
  normalizeTavernVectorConfig,
  fetchRerankScores,
  normalizeTavernBackgrounds,
  matchSceneBackgroundForText,
  searchAcrossAllWorldbooks,
  detectWorldbookConflicts,
  isSupportedTavernAudioFile,
  parseDataUrlAudio,
  createTavernAudioAttachmentFromDataUrl,
  buildGeminiGeneratePayload,
  TavernCardParser,
} = api;

/** 创建无压缩（STORE method 0）的标准 ZIP 二进制包，用于单测 `.byaf` 解析 */
function buildStoredZip(files) {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[i] = c >>> 0;
  }
  const crc32 = (bytes) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const dataBytes = typeof content === 'string' ? encoder.encode(content) : content;
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  }
  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, Object.keys(files).length, true);
  ev.setUint16(10, Object.keys(files).length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

test('Feature #1: Auxiliary utility model routing switches only enabled tasks to bound lightweight profile', () => {
  globalThis.localStorage.clear();
  const profiles = [
    {
      id: 'prof_flash',
      name: 'Gemini Flash Fast',
      provider: 'custom',
      protocol: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
      apiKey: 'sk-flash',
      rememberApiKey: true,
      updatedAt: Date.now(),
    },
  ];
  saveTavernUtilityModelConfig({
    enabled: true,
    profileId: 'prof_flash',
    tasks: {
      memorySummary: true,
      translation: true,
      emotionClassify: true,
      replySuggestions: true,
      imagePrompt: true,
      imageCaption: false,
      objectiveCheck: true,
    },
  });

  const memRoute = resolveTavernUtilityModelForTask('memory_summary', { profilesOverride: profiles });
  assert.ok(memRoute);
  assert.equal(memRoute.config.model, 'gemini-2.5-flash');
  assert.equal(memRoute.profileName, 'Gemini Flash Fast');

  const objRoute = resolveTavernUtilityModelForTask('objective_check', { profilesOverride: profiles });
  assert.ok(objRoute);
  assert.equal(objRoute.config.model, 'gemini-2.5-flash');

  // imageCaption disabled -> returns null (caller stays on primary)
  const capRoute = resolveTavernUtilityModelForTask('image_caption', { profilesOverride: profiles });
  assert.equal(capRoute, null);

  // missing profile -> returns null safely
  const fallbackRoute = resolveTavernUtilityModelForTask('translation', { profilesOverride: [] });
  assert.equal(fallbackRoute, null);
});

test('Feature #2: Per-card solo overrides resolve model, jailbreak preset, and custom TTS without mutating global config', () => {
  globalThis.localStorage.clear();
  assert.equal(saveTavernCardOverride('card_lian', {
    profileId: 'prof_rp',
    presetId: 'preset_dark',
    customTtsVoiceId: 'fish_voice_lian',
    customTtsRefAudioPath: 'voices/lian.wav',
    customTtsPromptText: '主人的命令，莲一定会听从。',
  }), true);

  const globalModel = {
    provider: 'custom',
    protocol: 'openai',
    apiKey: 'sk-global',
    baseUrl: 'https://global.example/v1',
    model: 'gpt-4o',
    userName: '旅人',
  };
  const profiles = [{
    id: 'prof_rp',
    name: 'Claude RP',
    provider: 'custom',
    protocol: 'claude',
    baseUrl: 'https://rp.example/v1',
    model: 'claude-sonnet-4',
    apiKey: 'sk-rp',
    rememberApiKey: true,
    updatedAt: Date.now(),
  }];

  const resolvedModel = resolveCardEffectiveModelConfig('card_lian', globalModel, { profiles });
  assert.equal(resolvedModel.config.model, 'claude-sonnet-4');
  assert.equal(resolvedModel.overriddenProfileName, 'Claude RP');
  assert.equal(globalModel.model, 'gpt-4o');

  const globalJb = {
    enabled: false,
    activePresetId: 'preset_default',
    presets: [
      { id: 'preset_default', name: '默认预设', entries: [] },
      { id: 'preset_dark', name: '暗黑叙事', entries: [] },
    ],
  };
  const resolvedJb = resolveCardEffectiveJailbreakConfig('card_lian', globalJb);
  assert.equal(resolvedJb.config.enabled, true);
  assert.equal(resolvedJb.config.activePresetId, 'preset_dark');
  assert.equal(globalJb.activePresetId, 'preset_default');

  const globalTts = {
    provider: 'fish_audio',
    baseUrl: 'https://api.fish.audio',
    apiKey: 'fish-key',
    voiceId: 'global_voice',
    refAudioPath: 'voices/default.wav',
    promptText: '默认台词',
    speed: 1,
    streamingSpeech: true,
  };
  const resolvedTts = resolveCardEffectiveCustomTtsConfig('card_lian', globalTts);
  assert.equal(resolvedTts.voiceId, 'fish_voice_lian');
  assert.equal(resolvedTts.refAudioPath, 'voices/lian.wav');
  assert.equal(resolvedTts.promptText, '主人的命令，莲一定会听从。');
  assert.equal(globalTts.voiceId, 'global_voice');
});

test('Feature #3: Prompt Manager supports drag-and-drop reordering and live per-entry token badges', () => {
  const editorSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernJailbreakEditor.tsx'), 'utf8');
  assert.match(editorSrc, /reorderEntryByDrag/);
  assert.match(editorSrc, /GripVertical/);
  assert.match(editorSrc, /estimateTavernTokenCount/);
  assert.match(editorSrc, /draggable/);
});

test('Feature #4: Clean novel export strips status blocks, MVU patches, thinking tags, and filters selected messages', () => {
  const dirty = [
    '<think>内部推理过程不应出现</think>',
    '[emotion:happy] 雨水敲打着窗棂，她轻轻推开了木门。',
    '<StatusBlock>HP: 100 | 好感度: 88</StatusBlock>',
    '<UpdateVariable>{"affection": 88}</UpdateVariable>',
    '<options><option>上前迎接</option></options>',
  ].join('\n');

  const cleaned = cleanMessageForNovelExport(dirty);
  assert.equal(cleaned, '雨水敲打着窗棂，她轻轻推开了木门。');

  const exported = exportTavernChatAsNovel(
    { id: 'c1', name: '莲', scenario: '雨夜古宅' },
    [
      { id: 'm1', role: 'user', content: '我推开了门。', timestamp: 1700000000000 },
      { id: 'm2', role: 'assistant', content: dirty, timestamp: 1700000060000 },
      { id: 'm3', role: 'assistant', content: '这条被隐藏了', hiddenFromAi: true },
    ],
    { format: 'md', userName: '旅人', selectedMessageIds: new Set(['m2']) },
  );
  assert.equal(exported.exportedCount, 1);
  assert.match(exported.filename, /\.md$/);
  assert.match(exported.content, /# 《莲》剧情实录/);
  assert.match(exported.content, /### 莲/);
  assert.match(exported.content, /雨水敲打着窗棂/);
  assert.doesNotMatch(exported.content, /StatusBlock|UpdateVariable|内部推理|这条被隐藏了|我推开了门/);
});

test('Feature #5: Story Objectives injects @D1 context and parses completion evaluation IDs safely', () => {
  let state = addTavernObjective(DEFAULT_TAVERN_OBJECTIVES_STATE, '拿到地下室铜钥匙', '需要管家亲口交出或找到藏匿处');
  state = addTavernObjective(state, '查明失踪信件的下落');
  const depthEntry = buildTavernObjectivesDepthEntry(state);
  assert.ok(depthEntry);
  assert.equal(depthEntry.depth, 1);
  assert.match(depthEntry.content, /拿到地下室铜钥匙/);
  assert.match(depthEntry.content, /查明失踪信件的下落/);

  const evalPrompt = buildObjectiveEvaluationPrompt(
    state.items,
    [{ role: 'assistant', content: '管家叹了口气，从口袋里取出冰凉的地下室铜钥匙放进你的掌心。' }],
    '管家',
  );
  assert.ok(evalPrompt);
  const completed = parseObjectiveEvaluationResult(
    `\`\`\`json\n{"completedIds": ["${state.items[0].id}", "fake_id"]}\n\`\`\``,
    state.items,
  );
  assert.deepEqual(completed, [state.items[0].id]);
});

test('Feature #6: Hybrid BM25 scoring, cross-origin Rerank key clearing, and /v1/rerank precision ranking', async () => {
  const docs = [
    '今天天气很好，我们在公园散步喝茶',
    '地下室里的生锈银钥匙能打开塔楼密室的暗门',
    '晚饭吃了奶油蘑菇汤与烤面包',
  ];
  const bm25 = computeBm25LexicalScores('塔楼密室 银钥匙', docs);
  assert.equal(bm25.length, 3);
  assert.ok(bm25[1] > bm25[0] && bm25[1] > bm25[2], 'BM25 should rank exact lexical match highest');

  const normalizedCrossOrigin = normalizeTavernVectorConfig(
    { rerankEnabled: true, rerankBaseUrl: 'https://other-host.example/v1/rerank', rerankApiKey: 'sk-old' },
    { rerankBaseUrl: 'https://api.siliconflow.cn/v1/rerank', rerankApiKey: 'sk-old' },
  );
  assert.equal(normalizedCrossOrigin.rerankApiKey, '');

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    results: [
      { index: 1, relevance_score: 0.96 },
      { index: 0, relevance_score: 0.12 },
    ],
  }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  try {
    const scores = await fetchRerankScores(
      '银钥匙',
      ['无关段落', '银钥匙打开密室'],
      {
        baseUrl: 'https://api.siliconflow.cn/v1',
        model: 'BAAI/bge-reranker-v2-m3',
        apiKey: 'sk-test',
        topN: 2,
      },
    );
    assert.equal(scores.length, 2);
    assert.equal(scores[0].index, 1);
    assert.equal(scores[0].relevanceScore, 0.96);
    assert.equal(scores[1].index, 0);
    assert.equal(scores[1].relevanceScore, 0.12);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Feature #7: Dynamic Scene Background Library filters unsafe URLs and matches placeHint & card scope first', () => {
  const list = normalizeTavernBackgrounds([
    {
      id: 'bg_global_cafe',
      name: '通用咖啡馆',
      category: '室内',
      imageUrl: 'https://cdn.example/cafe-global.jpg',
      keywords: ['咖啡馆', '拿铁'],
    },
    {
      id: 'bg_card_cafe',
      name: '专属雨夜咖啡馆',
      category: '室内',
      imageUrl: 'https://cdn.example/cafe-lian.jpg',
      keywords: ['咖啡馆'],
      cardId: 'card_lian',
      overlay: 55,
    },
    {
      id: 'bg_xss',
      name: '恶意链接',
      category: '测试',
      imageUrl: 'javascript:alert(1)',
      keywords: ['测试'],
    },
  ]);
  assert.equal(list.length, 2, 'unsafe javascript: URL must be rejected');

  const matched = matchSceneBackgroundForText(list, '她坐在窗边搅拌着咖啡。', {
    placeHint: '雨夜咖啡馆',
    cardId: 'card_lian',
  });
  assert.ok(matched);
  assert.equal(matched.id, 'bg_card_cafe');
});

test('Feature #8: Worldbook cross-book global search and keyword/name conflict detector', () => {
  const books = [
    {
      id: 'wb1',
      name: '主世界设定',
      enabled: true,
      entries: [
        { id: 'e1', name: '赤月教会', keywords: ['赤月', '圣堂'], secondaryKeywords: [], content: '古老神秘的宗教组织', enabled: true },
        { id: 'e2', name: '禁忌古籍', keywords: ['古籍'], secondaryKeywords: [], content: '记录着失落魔法', enabled: true },
      ],
    },
    {
      id: 'wb2',
      name: '角色拓展书',
      enabled: true,
      entries: [
        { id: 'e3', name: '赤月教会', keywords: ['赤月', '骑士团'], secondaryKeywords: [], content: '另一个版本的赤月设定', enabled: true },
      ],
    },
  ];
  const hits = searchAcrossAllWorldbooks(books, '赤月');
  assert.equal(hits.length, 2);

  const conflicts = detectWorldbookConflicts(books);
  assert.ok(conflicts.some((c) => c.kind === 'duplicate_keyword' && c.token === '赤月'));
  assert.ok(conflicts.some((c) => c.kind === 'duplicate_name' && c.token === '赤月教会'));
});

test('Feature #9: Modular hooks (useTavernTts, useTavernBatchSelection) & TavernVirtualizedMessageList wired in TavernChatTab', () => {
  const chatSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/hooks/useTavernTts.ts')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/hooks/useTavernBatchSelection.ts')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/TavernVirtualizedMessageList.tsx')));
  assert.match(chatSrc, /useTavernTts\(/);
  assert.match(chatSrc, /useTavernBatchSelection\(/);
  assert.match(chatSrc, /<TavernVirtualizedMessageList/);
});

test('Feature #10: Multimodal audio attachments (Gemini/OpenAI adapters) & .byaf / .risum card/module parsers', async () => {
  assert.equal(isSupportedTavernAudioFile({ name: 'voice.mp3', type: 'audio/mpeg' }), true);
  assert.equal(isSupportedTavernAudioFile({ name: 'note.wav', type: '' }), true);
  assert.equal(isSupportedTavernAudioFile({ name: 'doc.pdf', type: 'application/pdf' }), false);

  const fakeBase64 = Buffer.from('ID3-fake-mp3-bytes').toString('base64');
  const dataUrl = `data:audio/mpeg;base64,${fakeBase64}`;
  const parsed = parseDataUrlAudio(dataUrl);
  assert.ok(parsed);
  assert.equal(parsed.format, 'mp3');
  assert.equal(parsed.mimeType, 'audio/mpeg');

  const att = createTavernAudioAttachmentFromDataUrl('whisper.mp3', dataUrl);
  assert.ok(att);
  assert.equal(att.format, 'mp3');

  // Gemini inlineData payload via buildGeminiGeneratePayload
  const geminiBody = buildGeminiGeneratePayload({
    model: 'gemini-2.5-flash',
    temperature: 0.7,
    maxTokens: 1024,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: '听听这段录音' },
          { type: 'input_audio', input_audio: { data: fakeBase64, format: 'mp3', _mimeType: 'audio/mpeg' } },
        ],
      },
    ],
  });
  const geminiParts = geminiBody.contents[0].parts;
  assert.equal(geminiParts.length, 2);
  assert.deepEqual(geminiParts[1], { inlineData: { mimeType: 'audio/mpeg', data: fakeBase64 } });

  const llmSrc = fs.readFileSync(path.join(ROOT, 'src/core/ai/llmClient.ts'), 'utf8');
  assert.match(llmSrc, /input_audio/);
  assert.match(llmSrc, /音频/);

  // .byaf ZIP parser (standard STORE ZIP)
  const byafBytes = buildStoredZip({
    'manifest.json': JSON.stringify({
      characters: ['characters/iris/character.json'],
      scenarios: ['scenarios/main.json'],
    }),
    'characters/iris/character.json': JSON.stringify({
      name: 'Iris',
      displayName: '伊莉丝',
      persona: '温柔而警觉的星港机械师',
      loreItems: [{ key: '星港, 引擎', value: '轨道站第三维修区' }],
    }),
    'scenarios/main.json': JSON.stringify({
      narrative: '星港停电后的深夜',
      firstMessages: [{ text: '……你终于来了，备用电源只剩十分钟。' }],
    }),
  });
  const byafCard = await TavernCardParser.parseByafCard(byafBytes);
  assert.ok(byafCard);
  assert.equal(byafCard.name, '伊莉丝');
  assert.match(byafCard.firstMessage, /备用电源/);
  assert.equal(byafCard.worldBookEntries?.length, 1);

  // .risum module parser
  const risumJson = JSON.stringify({
    name: '夜城增强包',
    lorebook: [{ key: '夜城, 霓虹', comment: '夜城概览', content: '永夜与全息广告交织的都市' }],
    regex: [{ comment: '清理标签', in: '<debug>.*?</debug>', out: '', type: 'editoutput' }],
  });
  const risum = await TavernCardParser.parseRisumModule(new TextEncoder().encode(risumJson));
  assert.ok(risum);
  assert.equal(risum.name, '夜城增强包');
  assert.equal(risum.worldbookEntries.length, 1);
  assert.equal(risum.regexScripts.length, 1);
});
