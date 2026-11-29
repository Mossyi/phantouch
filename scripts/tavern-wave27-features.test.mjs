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
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
}

test('Wave 27 #0: Slim mobile composer row keeps ONLY textarea + Grid2X2 + Send/Stop (and zero 好感)', () => {
  const src = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.equal(src.includes('好感'), false, 'TavernChatTab.tsx must never contain 好感');

  const slimMarker = 'data-composer-row="slim"';
  const startIdx = src.indexOf(slimMarker);
  assert.ok(startIdx > 0, 'Slim composer row marker must exist');
  const endIdx = src.indexOf('{(showQuickMenu || showActionMenu || showMessageFinder)', startIdx);
  assert.ok(endIdx > startIdx, 'Composer row end marker must exist');

  const bottomRow = src.slice(startIdx, endIdx);
  assert.ok(bottomRow.includes('<textarea'), 'Bottom row keeps textarea');
  assert.ok(bottomRow.includes('<Grid2X2'), 'Bottom row keeps收纳格 Grid2X2 button');
  assert.ok(bottomRow.includes('<Send'), 'Bottom row keeps Send button');
  assert.ok(bottomRow.includes('<Square'), 'Bottom row keeps Stop button');
  assert.equal(bottomRow.includes('<Braces'), false, 'Bottom row must NOT contain Braces button');
  assert.equal(bottomRow.includes('<Pencil'), false, 'Bottom row must NOT contain Pencil button');
  assert.equal(bottomRow.includes('quickImpersonate'), false, 'Bottom row must NOT contain quickImpersonate button');
  assert.equal(bottomRow.includes('quickContinue'), false, 'Bottom row must NOT contain quickContinue button');
  assert.equal(bottomRow.includes('runUpgradePlayerDraft'), false, 'Bottom row must NOT contain upgradeDraft button');
});

test('Wave 27 #1: Multi-mode Imagine prompt composer, style presets, /imagine parser & AI generate_scene_image tool', async () => {
  globalThis.localStorage = createMemoryStorage();
  const {
    TAVERN_IMAGINE_MODES,
    BUILTIN_TAVERN_IMAGE_STYLE_PRESETS,
    composeImaginePrompt,
    parseImagineSlashArg,
    saveTavernImageStyleSettings,
    listAllTavernImageStylePresets,
  } = await loadBundledModule('src/core/tavern/tavernImageModes.ts');
  const {
    getEffectiveTavernTools,
    executeTavernBuiltInTool,
  } = await loadBundledModule('src/core/tavern/tavernToolCalling.ts');
  const {
    executeTavernSlashScript,
    isTavernSlashScript,
  } = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  assert.equal(TAVERN_IMAGINE_MODES.length, 6);
  assert.ok(BUILTIN_TAVERN_IMAGE_STYLE_PRESETS.length >= 6);

  assert.deepEqual(parseImagineSlashArg('face 微笑特写'), { mode: 'face', freeSubject: '微笑特写' });
  assert.deepEqual(parseImagineSlashArg('bg 星空古堡'), { mode: 'background', freeSubject: '星空古堡' });
  assert.deepEqual(parseImagineSlashArg('雨夜樱花树下'), { mode: 'free_extend', freeSubject: '雨夜樱花树下' });
  assert.deepEqual(parseImagineSlashArg(''), { mode: 'last', freeSubject: '' });

  const composedBg = composeImaginePrompt({
    mode: 'background',
    charName: '艾莉丝',
    scenario: '月光下的哥特教堂花园',
    stylePreset: BUILTIN_TAVERN_IMAGE_STYLE_PRESETS[3],
  });
  assert.ok(composedBg.prompt.includes('no people'));
  assert.ok(composedBg.prompt.includes('dark gothic'));
  assert.ok(composedBg.negativePrompt.includes('lowres'));

  saveTavernImageStyleSettings({
    activeStyleId: 'my_style',
    interactiveMode: true,
    customStyles: [{ id: 'my_style', name: '霓虹插画', badge: '自定义', prefix: 'neon synthwave', negative: 'blurry' }],
  });
  assert.ok(listAllTavernImageStylePresets().some((s) => s.id === 'my_style'));

  // Tool registration gated by enableImageTool
  const toolsOff = getEffectiveTavernTools(undefined, { enableImageTool: false });
  assert.equal(toolsOff.some((t) => t.function.name === 'generate_scene_image'), false);
  const toolsOn = getEffectiveTavernTools(undefined, { enableImageTool: true });
  assert.equal(toolsOn.some((t) => t.function.name === 'generate_scene_image'), true);

  let capturedPrompt = '';
  const toolExecRes = await executeTavernBuiltInTool(
    'generate_scene_image',
    { prompt: 'moonlit cathedral balcony', mode: 'last' },
    {
      cardId: 'card_1',
      charName: '艾莉丝',
      getVariables: () => ({}),
      updateVariables: () => {},
      worldbooks: [],
      generateSceneImage: async (prompt) => {
        capturedPrompt = prompt;
        return { ok: true, summary: 'ok' };
      },
    },
  );
  assert.equal(toolExecRes.success, true);
  assert.equal(capturedPrompt, 'moonlit cathedral balcony');

  // /imagine slash command execution
  assert.equal(isTavernSlashScript('/imagine face'), true);
  let slashArg = '';
  await executeTavernSlashScript('/imagine face 温柔微笑', {
    sessionKey: 's1',
    charName: '艾莉丝',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    flushVariables: () => {},
    notice: () => {},
    imagineScene: async (arg) => { slashArg = arg; },
  });
  assert.equal(slashArg, 'face 温柔微笑');
});

test('Wave 27 #2 & #3: Regex Presets capture/apply and Full Connection Profile Snapshot sync', async () => {
  globalThis.localStorage = createMemoryStorage();
  const {
    saveGlobalStRegexScripts,
    captureTavernRegexPreset,
    saveTavernRegexPresets,
    applyTavernRegexPresetById,
    loadGlobalStRegexScripts,
  } = await loadBundledModule('src/core/tavern/tavernRegexScripts.ts');
  const {
    normalizeConnectionProfile,
    applyConnectionProfileFullSnapshot,
  } = await loadBundledModule('src/core/tavern/tavernConnectionProfiles.ts');

  const scripts = [
    { id: 'rx_1', scriptName: '净化HTML', findRegex: '/a/g', replaceString: 'b', placement: [2], disabled: false, markdownOnly: true, promptOnly: false, trimStrings: [], substituteRegex: 0, minDepth: null, maxDepth: null },
    { id: 'rx_2', scriptName: '古风标点', findRegex: '/c/g', replaceString: 'd', placement: [2], disabled: true, markdownOnly: true, promptOnly: false, trimStrings: [], substituteRegex: 0, minDepth: null, maxDepth: null },
  ];
  saveGlobalStRegexScripts(scripts);

  const presetA = captureTavernRegexPreset('方案A', scripts);
  assert.deepEqual(presetA.enabledScriptIds, ['rx_1']);
  saveTavernRegexPresets([presetA]);

  // Flip scripts then re-apply presetA
  saveGlobalStRegexScripts([
    { ...scripts[0], disabled: true },
    { ...scripts[1], disabled: false },
  ]);
  const applied = applyTavernRegexPresetById(presetA.id);
  assert.ok(applied);
  assert.equal(applied.enabledCount, 1);
  const reloaded = loadGlobalStRegexScripts();
  assert.equal(reloaded.find((s) => s.id === 'rx_1')?.disabled, false);
  assert.equal(reloaded.find((s) => s.id === 'rx_2')?.disabled, true);

  // Full profile snapshot
  const profile = normalizeConnectionProfile({
    id: 'prof_full',
    name: 'Claude 全栈方案',
    provider: 'custom',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-3-7-sonnet',
    boundRegexPresetId: presetA.id,
    boundReasoningTemplateId: 'thought_xml',
    boundStoppingStrings: ['\nUser:', '###'],
    boundStartReplyWith: '（轻笑一声）',
  });
  assert.ok(profile);
  assert.equal(profile.boundRegexPresetId, presetA.id);
  assert.equal(profile.boundReasoningTemplateId, 'thought_xml');
  assert.deepEqual(profile.boundStoppingStrings, ['\nUser:', '###']);
  assert.equal(profile.boundStartReplyWith, '（轻笑一声）');

  let capturedGenPatch = null;
  const snapRes = applyConnectionProfileFullSnapshot(profile, {
    applyRegexPreset: (rxId) => applyTavernRegexPresetById(rxId),
    updateGenerationConfig: (patch) => { capturedGenPatch = patch; },
  });
  assert.equal(snapRes.regexPresetName, '方案A');
  assert.deepEqual(snapRes.updatedGenerationFields, ['思维链模板', '停止词', '开头引导']);
  assert.equal(capturedGenPatch.reasoningTemplateId, 'thought_xml');
  assert.deepEqual(capturedGenPatch.customStoppingStrings, ['\nUser:', '###']);
  assert.equal(capturedGenPatch.userPromptBias, '（轻笑一声）');
});

test('Wave 27 #4: MediaWiki / Wiki batch scraper SSRF guard, endpoint normalization, and payload parser', async () => {
  const {
    resolveMediaWikiApiEndpoint,
    parseWikiBatchTitles,
    buildMediaWikiQueryUrl,
    parseMediaWikiQueryPayload,
  } = await loadBundledModule('src/core/tavern/tavernWikiScraper.ts');

  assert.equal(resolveMediaWikiApiEndpoint('zh_wiki'), 'https://zh.wikipedia.org/w/api.php');
  assert.equal(resolveMediaWikiApiEndpoint('moegirl'), 'https://zh.moegirl.org.cn/api.php');
  assert.equal(
    resolveMediaWikiApiEndpoint('custom', 'https://genshin-impact.fandom.com'),
    'https://genshin-impact.fandom.com/api.php',
  );
  // SSRF blocked
  assert.throws(() => resolveMediaWikiApiEndpoint('custom', 'http://127.0.0.1/api.php'));
  assert.throws(() => resolveMediaWikiApiEndpoint('custom', 'https://192.168.1.10/api.php'));
  assert.throws(() => resolveMediaWikiApiEndpoint('custom', 'https://localhost/api.php'));

  const titles = parseWikiBatchTitles('亚瑟王, 圣杯\n圆桌骑士；亚瑟王');
  assert.deepEqual(titles, ['亚瑟王', '圣杯', '圆桌骑士']);

  const qUrl = buildMediaWikiQueryUrl('https://zh.wikipedia.org/w/api.php', titles);
  assert.ok(qUrl.includes('action=query'));
  assert.ok(qUrl.includes('prop=extracts'));
  assert.ok(qUrl.includes('origin=*'));

  const parsed = parseMediaWikiQueryPayload({
    query: {
      pages: [
        { pageid: 1, title: '亚瑟王 (传说)', extract: '亚瑟王是英格兰传说中的国王，圆桌骑士团的领袖，持有王者之剑。' },
        { pageid: 2, title: '不存在词条', missing: true },
      ],
    },
  }, 'https://zh.wikipedia.org/w/api.php');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, '亚瑟王 (传说)');
  assert.ok(parsed[0].keywords.includes('亚瑟王'));
  assert.ok(parsed[0].sourceUrl.startsWith('https://zh.wikipedia.org/wiki/'));
});

test('Wave 27 #5: Custom expression tags and multi-sprite deterministic rotation', async () => {
  globalThis.localStorage = createMemoryStorage();
  const {
    addCardCustomExpressionSprite,
    removeCardCustomExpressionSprite,
    loadCardCustomExpressions,
    listCardAvailableExpressionTags,
    deduceTavernEmotion,
    resolveCardSpriteWithVariants,
  } = await loadBundledModule('src/core/tavern/tavernEmotions.ts');

  const card = { id: 'card_expr', name: '莲', avatar: '🌸', expressions: { happy: 'data:image/png;base64,BASE_HAPPY' } };
  addCardCustomExpressionSprite(card.id, 'shy', 'data:image/png;base64,SHY_1');
  addCardCustomExpressionSprite(card.id, 'shy', 'data:image/png;base64,SHY_2');
  addCardCustomExpressionSprite(card.id, 'happy', 'data:image/png;base64,HAPPY_ALT');

  const tags = listCardAvailableExpressionTags(card.id);
  assert.ok(tags.includes('shy'));
  assert.equal(loadCardCustomExpressions(card.id).shy.length, 2);

  // Deduce custom expression tag from reply
  const deduced = deduceTavernEmotion({ text: '[EMOTION:shy] 她低头红了耳尖。', cardId: card.id });
  assert.equal(deduced.source, 'tag');
  assert.equal(deduced.customExpressionTag, 'shy');
  assert.equal(deduced.cleanedReply, '她低头红了耳尖。');

  // Deterministic rotation across custom variants & canonical variants
  const s0 = resolveCardSpriteWithVariants(card, 'neutral', { customTag: 'shy', seed: 0 });
  const s1 = resolveCardSpriteWithVariants(card, 'neutral', { customTag: 'shy', seed: 1 });
  assert.equal(s0, 'data:image/png;base64,SHY_1');
  assert.equal(s1, 'data:image/png;base64,SHY_2');

  const h0 = resolveCardSpriteWithVariants(card, 'happy', { seed: 0 });
  const h1 = resolveCardSpriteWithVariants(card, 'happy', { seed: 1 });
  assert.notEqual(h0, h1);

  removeCardCustomExpressionSprite(card.id, 'shy', 0);
  assert.equal(loadCardCustomExpressions(card.id).shy.length, 1);
});

test('Wave 27 #6 & #7: Galgame Text Blip config + MiniMax/Gemini/CosyVoice TTS & Speaker Voice Map', async () => {
  globalThis.localStorage = createMemoryStorage();
  const {
    DEFAULT_TAVERN_TEXT_BLIP_CONFIG,
    saveTavernTextBlipConfig,
    loadTavernTextBlipConfig,
    resolveCardBlipVoice,
  } = await loadBundledModule('src/core/tavern/tavernTextBlip.ts');
  const {
    TAVERN_CUSTOM_TTS_PROVIDER_META,
    buildCustomTtsRequest,
    resolveCustomTtsConfigForSpeaker,
    wrapPcm16ToWavBlob,
  } = await loadBundledModule('src/core/tavern/tavernCustomTts.ts');

  assert.equal(DEFAULT_TAVERN_TEXT_BLIP_CONFIG.enabled, false);
  saveTavernTextBlipConfig({ enabled: true, basePitchHz: 520, waveform: 'triangle' });
  const blip = loadTavernTextBlipConfig();
  assert.equal(blip.enabled, true);
  assert.equal(blip.basePitchHz, 520);
  const voiceA = resolveCardBlipVoice(blip, 'card_a');
  const voiceB = resolveCardBlipVoice(blip, 'card_b');
  assert.ok(voiceA.pitchHz >= 180 && voiceA.pitchHz <= 920);
  assert.equal(voiceA.waveform, 'triangle');
  assert.equal(voiceA.pitchHz, resolveCardBlipVoice(blip, 'card_a').pitchHz);
  assert.ok(typeof voiceB.pitchHz === 'number');

  // New TTS providers
  assert.ok(TAVERN_CUSTOM_TTS_PROVIDER_META.minimax);
  assert.ok(TAVERN_CUSTOM_TTS_PROVIDER_META.gemini_tts);
  assert.ok(TAVERN_CUSTOM_TTS_PROVIDER_META.cosyvoice);

  const mmReq = buildCustomTtsRequest({
    provider: 'minimax',
    baseUrl: 'https://api.minimax.chat/v1/t2a_v2',
    apiKey: 'sk-mm-test',
    model: 'speech-02-hd',
    voiceId: 'female-shaonv',
    speed: 1.1,
    groupId: '123456',
    rememberApiKey: false,
    streamingSpeech: false,
  }, '你好世界');
  assert.ok(mmReq.url.includes('GroupId=123456'));
  assert.equal(JSON.parse(mmReq.body).voice_setting.voice_id, 'female-shaonv');

  const gemReq = buildCustomTtsRequest({
    provider: 'gemini_tts',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'AIzaTestKey',
    model: 'gemini-2.5-flash-preview-tts',
    voiceId: 'Kore',
    speed: 1.0,
    rememberApiKey: false,
    streamingSpeech: false,
  }, 'Hello Gemini');
  assert.ok(gemReq.url.includes('gemini-2.5-flash-preview-tts:generateContent'));
  assert.equal(gemReq.headers['x-goog-api-key'], 'AIzaTestKey');
  assert.equal(JSON.parse(gemReq.body).generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');

  const cvReq = buildCustomTtsRequest({
    provider: 'cosyvoice',
    baseUrl: 'http://127.0.0.1:9880/tts',
    apiKey: '',
    model: 'cosyvoice',
    voiceId: '中文女',
    speed: 1.0,
    rememberApiKey: false,
    streamingSpeech: false,
  }, '测试音色');
  assert.ok(cvReq.url.includes('/tts'));
  assert.equal(JSON.parse(cvReq.body).input, '测试音色');

  // Voice Map speaker override
  const baseCfg = {
    provider: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1/audio/speech',
    apiKey: 'sk-1',
    model: 'tts-1',
    voiceId: 'alloy',
    speed: 1.0,
    rememberApiKey: false,
    streamingSpeech: false,
    voiceMap: { card_lian: 'nova', 艾莉丝: 'shimmer' },
  };
  assert.equal(resolveCustomTtsConfigForSpeaker(baseCfg, 'card_lian', '莲').voiceId, 'nova');
  assert.equal(resolveCustomTtsConfigForSpeaker(baseCfg, 'other_id', '艾莉丝').voiceId, 'shimmer');
  assert.equal(resolveCustomTtsConfigForSpeaker(baseCfg, 'unknown', '路人').voiceId, 'alloy');

  // WAV wrapper header check
  const wavBlob = wrapPcm16ToWavBlob(new Uint8Array(64), 24000);
  assert.equal(wavBlob.type, 'audio/wav');
  assert.equal(wavBlob.size, 44 + 64);
});
