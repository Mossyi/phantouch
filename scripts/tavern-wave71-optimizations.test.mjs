import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const requireHere = createRequire(import.meta.url);
const { buildSync } = requireHere('esbuild');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const bundleModules = (entries) => {
  const contents = Object.entries(entries)
    .map(([k, rel]) => `export * as ${k} from ${JSON.stringify(path.join(ROOT, rel))};`)
    .join('\n');
  const out = buildSync({
    stdin: { contents, resolveDir: ROOT, loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'error',
    external: ['@capacitor/core', '@capacitor/filesystem', '@capacitor/share', '@capacitor/app'],
  }).outputFiles[0].text;
  const mod = { exports: {} };
  const fakeCapacitor = {
    Capacitor: { isNativePlatform: () => false },
    WebPlugin: class WebPlugin {},
    registerPlugin: () => ({}),
  };
  const customRequire = (id) => {
    if (id === '@capacitor/core') return fakeCapacitor;
    if (id.startsWith('@capacitor/')) return {};
    return requireHere(id);
  };
  new Function('module', 'exports', 'require', out)(mod, mod.exports, customRequire);
  return mod.exports;
};

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (idx) => [...map.keys()][idx] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
}

/**
 * Helper: build a minimal valid RIFF WEBP binary with an EXIF TIFF UserComment chunk.
 */
function buildTestWebpWithExifUserComment(payloadText, encoding = 'ASCII') {
  const enc = new TextEncoder();
  let commentBytes;
  if (encoding === 'UNICODE_LE') {
    const u16 = new Uint8Array(payloadText.length * 2);
    for (let i = 0; i < payloadText.length; i += 1) {
      const code = payloadText.charCodeAt(i);
      u16[i * 2] = code & 0xff;
      u16[i * 2 + 1] = (code >> 8) & 0xff;
    }
    commentBytes = new Uint8Array(8 + u16.length);
    commentBytes.set(enc.encode('UNICODE\0'), 0);
    commentBytes.set(u16, 8);
  } else {
    const ascii = enc.encode(payloadText);
    commentBytes = new Uint8Array(8 + ascii.length);
    commentBytes.set(enc.encode('ASCII\0\0\0'), 0);
    commentBytes.set(ascii, 8);
  }

  // TIFF header (8) + IFD0 (2 + 12 + 4 = 18) + ExifIFD (2 + 12 + 4 = 18) + UserComment data
  const ifd0Offset = 8;
  const exifIfdOffset = ifd0Offset + 18;
  const dataOffset = exifIfdOffset + 18;
  const tiffLen = dataOffset + commentBytes.length;
  const exifChunkData = new Uint8Array(6 + tiffLen);
  exifChunkData.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 0); // Exif\0\0
  const tv = new DataView(exifChunkData.buffer, 6, tiffLen);
  // 'II' little-endian, magic 42, IFD0 offset
  exifChunkData[6] = 0x49;
  exifChunkData[7] = 0x49;
  tv.setUint16(2, 42, true);
  tv.setUint32(4, ifd0Offset, true);
  // IFD0: 1 entry -> tag 0x8769 (ExifIFDPointer), type 4 (LONG), count 1, value exifIfdOffset
  tv.setUint16(ifd0Offset, 1, true);
  tv.setUint16(ifd0Offset + 2, 0x8769, true);
  tv.setUint16(ifd0Offset + 4, 4, true);
  tv.setUint32(ifd0Offset + 6, 1, true);
  tv.setUint32(ifd0Offset + 10, exifIfdOffset, true);
  tv.setUint32(ifd0Offset + 14, 0, true);
  // ExifIFD: 1 entry -> tag 0x9286 (UserComment), type 7 (UNDEFINED), count commentBytes.length, offset dataOffset
  tv.setUint16(exifIfdOffset, 1, true);
  tv.setUint16(exifIfdOffset + 2, 0x9286, true);
  tv.setUint16(exifIfdOffset + 4, 7, true);
  tv.setUint32(exifIfdOffset + 6, commentBytes.length, true);
  tv.setUint32(exifIfdOffset + 10, dataOffset, true);
  tv.setUint32(exifIfdOffset + 14, 0, true);
  exifChunkData.set(commentBytes, 6 + dataOffset);

  const paddedSize = exifChunkData.length + (exifChunkData.length % 2);
  const riffSize = 4 + 8 + paddedSize;
  const out = new Uint8Array(8 + riffSize);
  const rv = new DataView(out.buffer);
  out.set(enc.encode('RIFF'), 0);
  rv.setUint32(4, riffSize, true);
  out.set(enc.encode('WEBP'), 8);
  out.set(enc.encode('EXIF'), 12);
  rv.setUint32(16, exifChunkData.length, true);
  out.set(exifChunkData, 20);
  return out;
}

function buildTestWebpWithXmp(payloadText) {
  const enc = new TextEncoder();
  const xmpXml = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description><dc:description>${payloadText}</dc:description></rdf:Description></rdf:RDF></x:xmpmeta>`;
  const xmpBytes = enc.encode(xmpXml);
  const paddedSize = xmpBytes.length + (xmpBytes.length % 2);
  const riffSize = 4 + 8 + paddedSize;
  const out = new Uint8Array(8 + riffSize);
  const rv = new DataView(out.buffer);
  out.set(enc.encode('RIFF'), 0);
  rv.setUint32(4, riffSize, true);
  out.set(enc.encode('WEBP'), 8);
  out.set(enc.encode('XMP '), 12);
  rv.setUint32(16, xmpBytes.length, true);
  out.set(xmpBytes, 20);
  return out;
}

test('Wave 71 #1 & #4 & #7: Anthropic Opus 4.7/4.5, stop_sequences >4, Responses output_text, provider quirks, OpenRouter routing, prompt_cache_key & Early Stop', async () => {
  const { adapters, llm } = bundleModules({
    adapters: 'src/core/ai/nativeProviderAdapters.ts',
    llm: 'src/core/ai/llmClient.ts',
  });

  // Anthropic Opus 4.7 forces adaptive thinking even when saved thinkingBudget >= 1024
  const opus47Body = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com/v1',
    apiKey: 'sk-ant-test',
    model: 'claude-opus-4-7',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.8,
    maxTokens: 2048,
    thinkingBudget: 4096,
    stop: ['s1', 's2', 's3', 's4', 's5', 's6'],
  }, false);
  assert.deepEqual(opus47Body.thinking, { type: 'adaptive', display: 'summarized' });
  assert.deepEqual(opus47Body.output_config, { effort: 'high' });
  assert.equal((opus47Body.stop_sequences).length, 6, 'Anthropic stop_sequences must support >4 entries');

  // Anthropic Opus 4.5 includes output_config.effort
  const opus45Body = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com/v1',
    apiKey: 'sk-ant-test',
    model: 'claude-opus-4-5',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.7,
    maxTokens: 2048,
    reasoningEffort: 'medium',
  }, false);
  assert.deepEqual(opus45Body.output_config, { effort: 'medium' });

  // OpenAI Responses API assistant multimodal text part uses output_text
  const responsesInput = llm.convertChatMessagesToResponsesInput([
    { role: 'assistant', content: [{ type: 'text', text: 'hello' }, { type: 'image_url', image_url: { url: 'https://example.com/a.png' } }] },
  ]);
  assert.equal(responsesInput[0].content[0].type, 'output_text');

  // OpenRouter full routing (sort, data_collection, only, models fallback) + OpenAI prompt_cache_key
  const normGen = llm.normalizeLlmGenerationOptions({
    openRouterSort: 'throughput',
    openRouterDataCollection: 'deny',
    openRouterOnlyProviders: ['Anthropic', 'Google'],
    openRouterFallbackModels: ['google/gemini-2.5-pro'],
    openAiPromptCacheKey: 'rp-cache-slot-1',
    enablePromptCache: true,
  });
  const orBody = llm.buildAdvancedOpenAiSamplerBody(normGen, 'https://openrouter.ai/api/v1', undefined, 'anthropic/claude-sonnet-4');
  assert.equal(orBody.provider.sort, 'throughput');
  assert.equal(orBody.provider.data_collection, 'deny');
  assert.deepEqual(orBody.provider.only, ['Anthropic', 'Google']);
  assert.deepEqual(orBody.models, ['anthropic/claude-sonnet-4', 'google/gemini-2.5-pro']);

  const oaBody = llm.buildAdvancedOpenAiSamplerBody(normGen, 'https://api.openai.com/v1', undefined, 'gpt-5');
  assert.equal(oaBody.prompt_cache_key, 'rp-cache-slot-1');

  // Provider quirks: xAI grok-4 strips reasoning_effort, Mistral maps random_seed & omits logit_bias, DeepSeek/BigModel thinking, DashScope Qwen3 enable_thinking
  assert.equal(llm.resolveOpenAiReasoningEffortForModel('https://api.x.ai/v1', 'grok-4', 'high', false), undefined);
  assert.equal(llm.resolveOpenAiReasoningEffortForModel('https://api.x.ai/v1', 'grok-3-mini', 'high', false), 'high');

  const mistralBody = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ seed: 42, logitBias: { '123': -5 } }),
    'https://api.mistral.ai/v1',
    undefined,
    'mistral-large-latest',
  );
  assert.equal(mistralBody.random_seed, 42);
  assert.equal(mistralBody.seed, undefined);
  assert.equal(mistralBody.logit_bias, undefined);

  const deepSeekBody = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'high' }),
    'https://api.deepseek.com/v1',
    undefined,
    'deepseek-chat',
  );
  assert.deepEqual(deepSeekBody.thinking, { type: 'enabled' });
  assert.equal(deepSeekBody.reasoning_effort, undefined);

  const qwenBody = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'high', thinkingBudget: 2048 }),
    'https://dashscope.aliyuncs.com/compatible-mode/v1',
    undefined,
    'qwen3-235b-a22b',
  );
  assert.equal(qwenBody.enable_thinking, true);
  assert.equal(qwenBody.thinking_budget, 2048);

  // ST 1.20.2 (#6526) Early Stop Warning explanation
  assert.match(adapters.describeEarlyStopWarning({ finishReason: 'length', rawFinishReason: 'MAX_TOKENS' }, { maxTokens: 4096 }) || '', /4096/);
  assert.equal(adapters.describeEarlyStopWarning({ finishReason: 'length' }, { maxTokens: 4096, autoContinueEnabled: true }), null);
  assert.match(adapters.describeEarlyStopWarning({ blockedPromptReason: 'SAFETY' }) || '', /SAFETY/);
  assert.match(adapters.describeEarlyStopWarning({ finishReason: 'content_filter', rawFinishReason: 'RECITATION' }) || '', /RECITATION/);
  assert.match(adapters.describeEarlyStopWarning({ rawFinishReason: 'OTHER' }) || '', /OTHER/);
});

test('Wave 71 #2 & #3 & #6 & #9: think_xml_compact persistence, RPG backup/DataMaid, WebP card import & NAS sync completeness', async () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    const { conn, maid, zipPng, parserMod, urlMod } = bundleModules({
      conn: 'src/core/tavern/tavernConnectionProfiles.ts',
      maid: 'src/core/tavern/tavernDataMaid.ts',
      zipPng: 'src/core/tavern/zipAndPngUtils.ts',
      parserMod: 'src/core/tavern/tavernCardParser.ts',
      urlMod: 'src/core/tavern/tavernCardUrlImport.ts',
    });

    // #2: think_xml_compact persists in connection profile
    const prof = conn.normalizeConnectionProfile({
      id: 'p_compact',
      name: 'Compact',
      provider: 'custom',
      protocol: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-5',
      boundReasoningTemplateId: 'think_xml_compact',
      openRouterSort: 'latency',
      openRouterDataCollection: 'deny',
      openAiPromptCacheKey: 'slot-a',
    });
    assert.equal(prof?.boundReasoningTemplateId, 'think_xml_compact');
    assert.equal(prof?.openRouterSort, 'latency');
    assert.equal(prof?.openRouterDataCollection, 'deny');
    assert.equal(prof?.openAiPromptCacheKey, 'slot-a');

    // #3: DataMaid scans orphan ycy_tavern_rpg_ while protecting global RPG toggles
    globalThis.localStorage.setItem('ycy_tavern_rpg_enabled', 'true');
    globalThis.localStorage.setItem('ycy_tavern_rpg_art', 'true');
    globalThis.localStorage.setItem('ycy_tavern_rpg_art_auto', 'false');
    globalThis.localStorage.setItem('ycy_tavern_rpg_deleted_card_99', JSON.stringify({ level: 5 }));
    globalThis.localStorage.setItem('ycy_rpg_unlocked_endings_deleted_card_99', JSON.stringify(['end_1']));
    const report = maid.scanTavernStorageDataMaid(['live_card_1']);
    const orphanKeys = report.items.map((it) => it.storageKey);
    assert.ok(orphanKeys.includes('ycy_tavern_rpg_deleted_card_99'));
    assert.ok(orphanKeys.includes('ycy_rpg_unlocked_endings_deleted_card_99'));
    assert.equal(orphanKeys.includes('ycy_tavern_rpg_enabled'), false);
    assert.equal(orphanKeys.includes('ycy_tavern_rpg_art'), false);
    assert.equal(orphanKeys.includes('ycy_tavern_rpg_art_auto'), false);

    // #6: Native WebP Character Card Import (EXIF ASCII, EXIF UNICODE UTF-16LE, XMP)
    const sampleCardJson = JSON.stringify({
      spec: 'chara_card_v2',
      spec_version: '2.0',
      data: { name: 'WebP小樱', description: '从 WebP 导入的角色卡', personality: '元气', scenario: '樱花林', first_mes: '你好！' },
    });
    const sampleB64 = Buffer.from(sampleCardJson, 'utf8').toString('base64');

    const webpAscii = buildTestWebpWithExifUserComment(sampleB64, 'ASCII');
    assert.equal(urlMod.detectCardFormatFromBytes(webpAscii), 'webp');
    assert.equal(zipPng.extractWebpCardPayload(webpAscii), sampleB64);
    const parsedAscii = await parserMod.TavernCardParser.parseWebpCardFromBuffer(webpAscii.buffer, 'sakura.webp');
    assert.equal(parsedAscii?.name, 'WebP小樱');

    const webpUnicode = buildTestWebpWithExifUserComment(sampleCardJson, 'UNICODE_LE');
    const parsedUnicode = await parserMod.TavernCardParser.parseWebpCardFromBuffer(webpUnicode.buffer, 'sakura_u16.webp');
    assert.equal(parsedUnicode?.name, 'WebP小樱');

    const webpXmp = buildTestWebpWithXmp(sampleB64);
    const parsedXmp = await parserMod.TavernCardParser.parseWebpCardFromBuffer(webpXmp.buffer, 'sakura_xmp.webp');
    assert.equal(parsedXmp?.name, 'WebP小樱');

    // #3 & #9: Backup & NAS sync source invariants
    const backupSrc = readRepo('src/core/tavern/signInCodeEngine.ts');
    assert.ok(backupSrc.includes('ycy_tavern_rpg_'));
    assert.ok(backupSrc.includes('ycy_tavern_rpg_slots_'));
    assert.ok(backupSrc.includes('ycy_tavern_scene_audio_'));
    assert.ok(backupSrc.includes('ycy_rpg_unlocked_endings_'));
    assert.ok(backupSrc.includes('ycy_tavern_chat_field_overrides_v1'));

    const syncSrc = readRepo('src/core/tavern/tavernRemoteSync.ts');
    for (const key of [
      'ycy_tavern_reasoning_template_v1',
      'ycy_tavern_regex_presets_v1',
      'ycy_tavern_phrase_snippets_v1',
      'ycy_tavern_chat_persona_lock_v1',
      'ycy_tavern_chat_sysprompt_v1',
      'ycy_tavern_chat_example_overrides_v1',
      'ycy_tavern_card_themes_v1',
      'ycy_tavern_custom_logit_bias_presets_v1',
    ]) {
      assert.ok(syncSrc.includes(key), `tavernRemoteSync must sync ${key}`);
    }
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Wave 71 #5 & #8: ST 1.20.2 overrides, /setentryfield mutual exclusion, STscript (/messages /test /match /uniq /sysname) & 10 Macros 2.0', async () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    const { overrides, macros, diag, slash } = bundleModules({
      overrides: 'src/core/tavern/tavernCardOverrides.ts',
      macros: 'src/core/tavern/tavernMacros.ts',
      diag: 'src/core/tavern/tavernMacroDiagnostics.ts',
      slash: 'src/core/tavern/tavernSlashCommands.ts',
    });

    // Chat field overrides persistence
    overrides.saveChatFieldOverride('card_1', 'main', 'personality', '外冷内热');
    overrides.saveChatFieldOverride('card_1', 'main', 'scenario', '午夜咖啡馆');
    overrides.saveChatFieldOverride('card_1', 'main', 'sysName', '旁白君');
    const loaded = overrides.loadChatFieldOverrides('card_1', 'main');
    assert.equal(loaded?.personality, '外冷内热');
    assert.equal(loaded?.scenario, '午夜咖啡馆');
    assert.equal(loaded?.sysName, '旁白君');
    overrides.saveChatFieldOverride('card_1', 'main', 'personality', null);
    assert.equal(overrides.loadChatFieldOverrides('card_1', 'main')?.personality, undefined);

    // 10 new Macros 2.0 + allowDeviceTime gate + MacroDiagnostics whitelist
    const fixedNow = new Date('2026-12-29T10:30:00Z');
    const chatStart = new Date('2026-12-28T08:15:00Z').getTime();
    const lastTs = new Date('2026-12-29T09:45:00Z').getTime();
    const expanded = macros.expandTavernMacros(
      '{{lastUserMessageId}}|{{lastCharMessageId}}|{{loreBefore}}|{{loreAfter}}|{{personaDescription}}|{{epoch}}|{{chatStartDate}}|{{chatStartTime}}|{{lastMessageDate}}|{{lastMessageTime}}',
      {
        char: '莲',
        user: '旅人',
        date: fixedNow,
        allowDeviceTime: true,
        lastUserMessageId: 4,
        lastCharMessageId: 5,
        wiBefore: '前置设定',
        wiAfter: '后置设定',
        persona: '旅行者人设',
        chatStartTimestamp: chatStart,
        lastMessageTimestamp: lastTs,
      },
    );
    const parts = expanded.split('|');
    assert.equal(parts[0], '4');
    assert.equal(parts[1], '5');
    assert.equal(parts[2], '前置设定');
    assert.equal(parts[3], '后置设定');
    assert.equal(parts[4], '旅行者人设');
    assert.equal(parts[5], String(Math.floor(fixedNow.getTime() / 1000)));
    assert.match(parts[6], /^\d{4}-\d{2}-\d{2}$/);
    assert.match(parts[7], /^\d{2}:\d{2}$/);
    assert.match(parts[8], /^\d{4}-\d{2}-\d{2}$/);
    assert.match(parts[9], /^\d{2}:\d{2}$/);

    // Device time privacy gate blocks epoch & date/time macros
    const blockedTime = macros.expandTavernMacros('{{epoch}}|{{chatStartDate}}|{{lastMessageTime}}', {
      date: fixedNow,
      allowDeviceTime: false,
      chatStartTimestamp: chatStart,
      lastMessageTimestamp: lastTs,
    });
    assert.equal(blockedTime, '||');

    // MacroDiagnostics must not flag any of the 10 new macros
    const diagReport = diag.diagnoseTavernMacros({
      sources: [{
        label: 'test',
        text: '{{lastUserMessageId}} {{lastCharMessageId}} {{loreBefore}} {{loreAfter}} {{personaDescription}} {{epoch}} {{chatStartDate}} {{chatStartTime}} {{lastMessageDate}} {{lastMessageTime}}',
      }],
    });
    assert.equal(diagReport.items.filter((i) => i.code === 'unknown_macro').length, 0);

    // STscript commands: /test, /match, /uniq, /messages, /personality-override, /setentryfield
    const mutations = [];
    const fieldStore = { personality: '', scenario: '', sysName: '' };
    const baseHost = {
      notice: () => {},
      sendMessage: async () => {},
      insertSystemNote: async () => {},
      impersonate: async () => {},
      continueLast: async () => {},
      setHideRecent: () => {},
      deleteTail: () => {},
      deleteFromIndex: () => {},
      setVariables: () => {},
      getVariables: () => ({}),
      getMessagesRange: (opts) => `range=${opts.range || 'all'};names=${opts.names};role=${opts.role || 'any'}`,
      manageChatFieldOverride: (field, action, value) => {
        if (action === 'get') return fieldStore[field];
        if (action === 'clear') { fieldStore[field] = ''; return 'cleared'; }
        fieldStore[field] = value || '';
        return 'saved';
      },
      mutateWorldbookEntry: (p) => { mutations.push(p); return 'ok'; },
    };

    const rTest = await slash.executeTavernSlashScript('/test left=10 rule=gte right=5', baseHost);
    assert.equal(rTest.pipe, 'true');
    const rTest2 = await slash.executeTavernSlashScript('/test left="hello world" rule=contains right=world', baseHost);
    assert.equal(rTest2.pipe, 'true');

    const rMatch = await slash.executeTavernSlashScript('/match find=/HP:(\\d+)/ group=1 "当前 HP:85 点"', baseHost);
    assert.equal(rMatch.pipe, '85');

    const rUniq = await slash.executeTavernSlashScript('/uniq "a, b, a, c, b"', baseHost);
    assert.deepEqual(JSON.parse(rUniq.pipe), ['a', 'b', 'c']);

    const rMsgs = await slash.executeTavernSlashScript('/messages names=off role=assistant -3--1', baseHost);
    assert.equal(rMsgs.pipe, 'range=-3--1;names=false;role=assistant');

    const rPersSet = await slash.executeTavernSlashScript('/personality-override 温柔冷静', baseHost);
    assert.equal(rPersSet.pipe, '温柔冷静');
    const rPersGet = await slash.executeTavernSlashScript('/personality-override', baseHost);
    assert.equal(rPersGet.pipe, '温柔冷静');
    const rPersClear = await slash.executeTavernSlashScript('/personality-override clear=true', baseHost);
    assert.equal(rPersClear.pipe, '');
    assert.equal(fieldStore.personality, '');

    await slash.executeTavernSlashScript('/setentryfield key=设定1 field=vectorized true', baseHost);
    assert.equal(mutations[0].vectorized, true);
    assert.equal(mutations[0].constant, false);
    assert.equal(mutations[0].enabled, undefined, 'ST d22efcb8: switching mode must not flip disabled state');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Wave 71 #10-#12: Chat UX pills/autocomplete/hide strip, Prompt Inspector upgrades & zero-circular lazy slimming', async () => {
  const { catalog } = bundleModules({
    catalog: 'src/core/tavern/tavernSlashCatalog.ts',
  });

  // Group @ mention autocomplete
  const mentionRes = catalog.getTavernInputAutocompleteSuggestions('你好 @小', {
    cursorPos: 5,
    groupMembers: [
      { name: '小红', nickname: '小樱', muted: false },
      { name: '路人甲', muted: true },
    ],
  });
  assert.ok(mentionRes && mentionRes.items.length === 1);
  assert.equal(mentionRes.items[0].kind, 'mention');
  assert.equal(mentionRes.items[0].insertText, '@小樱 ');

  // UI & lazy-slimming source invariants
  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  const msgSrc = readRepo('src/components/tavern/TavernMessageItem.tsx');
  const qrSrc = readRepo('src/components/tavern/TavernQuickReplyBar.tsx');
  const inspectorSrc = readRepo('src/components/tavern/TavernPromptInspectorModal.tsx');
  const cardsSrc = readRepo('src/components/tavern/TavernCardsTab.tsx');
  const apiTabSrc = readRepo('src/components/tavern/TavernApiTab.tsx');
  const jbSrc = readRepo('src/components/tavern/TavernJailbreakEditor.tsx');
  const apiGenSrc = readRepo('src/components/tavern/TavernApiGenerationSection.tsx');

  assert.ok(chatSrc.includes('data-context-budget-pill="true"'));
  assert.ok(chatSrc.includes('data-hidden-floors-banner="true"'));
  assert.ok(chatSrc.includes('describeEarlyStopWarning'));
  assert.ok(msgSrc.includes('data-msg-hide-toggle="true"'));
  assert.ok(msgSrc.includes('data-msg-unhide-badge="true"'));
  assert.ok(msgSrc.includes('(showMessageTokenCount && isUser)'));
  assert.ok(qrSrc.includes('data-qr-hotkey-hint={hotkeyNum}'));
  assert.ok(inspectorSrc.includes('data-copy-dryrun-json="true"'));
  assert.ok(inspectorSrc.includes('data-wire-toggle-all="true"'));
  assert.ok(inspectorSrc.includes('data-wire-role-filter="true"'));

  // Zero-circular lazy slimming invariants
  assert.ok(cardsSrc.includes("import('./TavernCardManagementBars')"));
  assert.equal(/^import\s+.*(?:generateTavernAiImage|BountyQuestEngine|deleteRpgDataForCard)/m.test(cardsSrc), false);
  assert.equal(/^import\s+.*(?:DZMMApiClient|fetchLocalSdResourceCatalog)/m.test(apiTabSrc), false);
  assert.equal(/^import\s+.*DZMMApiClient/m.test(jbSrc), false);
  assert.ok(apiGenSrc.includes("import('./TavernApiGenPolicyAndPresetsPanel')"));
});
