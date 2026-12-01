import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import 'fake-indexeddb/auto';

const origSetInterval = globalThis.setInterval;
globalThis.setInterval = ((fn, ms, ...args) => {
  const handle = origSetInterval(fn, ms, ...args);
  handle?.unref?.();
  return handle;
});

const createQuotaAwareMemoryStorage = () => {
  const store = new Map();
  let quotaThrowKeys = new Set();
  return {
    get length() { return store.size; },
    key: (index) => ([...store.keys()][index] ?? null),
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      if (quotaThrowKeys.has(key)) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(key, String(value));
    },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
    setQuotaThrowKeys: (keys) => { quotaThrowKeys = new Set(keys); },
  };
};

globalThis.localStorage = createQuotaAwareMemoryStorage();

const uiStubPlugin = {
  name: 'stub-ui-deps',
  setup(b) {
    b.onResolve({ filter: /^(react|react\/jsx-runtime|lucide-react|@capacitor\/.*)$/ }, (args) => ({
      path: args.path,
      namespace: 'ui-stub',
    }));
    b.onLoad({ filter: /.*/, namespace: 'ui-stub' }, () => ({
      contents: `
        const noop = () => null;
        export default { memo: (x) => x, useMemo: (fn) => fn(), useState: (x) => [x, noop], useEffect: noop, useRef: (x) => ({ current: x }) };
        export const useMemo = (fn) => fn();
        export const useState = (x) => [x, noop];
        export const useEffect = noop;
        export const useLayoutEffect = noop;
        export const useCallback = (fn) => fn;
        export const useRef = (x) => ({ current: x });
        export const jsx = noop;
        export const jsxs = noop;
        export const Fragment = 'Fragment';
        export const Capacitor = { isNativePlatform: () => false, getPlatform: () => 'web' };
        export const CapacitorHttp = { request: async () => ({ status: 200, data: {} }) };
        export const registerPlugin = () => ({});
        export class WebPlugin {}
      `,
      loader: 'js',
    }));
  },
};

const loadBundledModule = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    plugins: [uiStubPlugin],
    write: false,
    logLevel: 'silent',
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};

test('Wave 4.1: IndexedDB Large Storage offloads on localStorage quota overflow & hydrates losslessly', async () => {
  globalThis.localStorage.clear();
  const largeStorage = await loadBundledModule('../src/core/tavern/tavernLargeStorage.ts');
  const repo = await loadBundledModule('../src/core/tavern/tavernChatRepository.ts');
  const { SignInCodeEngine } = await loadBundledModule('../src/core/tavern/signInCodeEngine.ts');

  largeStorage.resetLargeTavernStorageCache();

  // Simulate localStorage throwing QuotaExceededError on ycy_tavern_st_extensions_v1
  globalThis.localStorage.setQuotaThrowKeys(['ycy_tavern_st_extensions_v1']);
  const heavyPluginList = [
    {
      id: 'heavy_ui_ext',
      name: 'Heavy UI Plugin',
      displayName: '重度状态栏扩展',
      version: '2.1.0',
      author: 'ST Community',
      description: 'Large plugin bundle offloaded to IndexedDB',
      enabled: true,
      entryJs: `console.log("${'A'.repeat(60_000)}");`,
      styleCss: '.panel { color: pink; }',
      settings: { theme: 'neon' },
      installedAt: 1700000000000,
    },
  ];
  const serialized = JSON.stringify(heavyPluginList);
  const pending = largeStorage.writeLargeTavernValue('ycy_tavern_st_extensions_v1', serialized);
  assert.equal(pending.persisted, false);
  const writeRes = await pending.completion;
  assert.equal(writeRes.persisted, true);
  assert.equal(writeRes.offloadedToIdb, true);
  assert.equal(globalThis.localStorage.getItem('ycy_tavern_st_extensions_v1'), null);

  // Clear in-memory cache to simulate cold app restart, then hydrate from IndexedDB
  largeStorage.resetLargeTavernStorageCache();
  assert.equal(largeStorage.readLargeTavernValue('ycy_tavern_st_extensions_v1'), null);

  const hydrated = await largeStorage.hydrateLargeTavernStorage();
  assert.ok(hydrated.hydratedKeys.includes('ycy_tavern_st_extensions_v1'));
  const recovered = JSON.parse(largeStorage.readLargeTavernValue('ycy_tavern_st_extensions_v1'));
  assert.equal(recovered[0].id, 'heavy_ui_ext');
  assert.equal(recovered[0].entryJs.length, heavyPluginList[0].entryJs.length);

  // Storage stats & Complete Backup include IndexedDB kvBlobs while redacting custom TTS apiKey
  globalThis.localStorage.setQuotaThrowKeys([]);
  globalThis.localStorage.setItem('ycy_tavern_custom_tts_v1', JSON.stringify({
    provider: 'elevenlabs',
    baseUrl: 'https://api.elevenlabs.io/v1',
    apiKey: 'xi-secret-tts-key-999',
    rememberApiKey: true,
    model: 'eleven_multilingual_v2',
    voiceId: 'voice123',
    speed: 1.1,
    streamingSpeech: true,
  }));

  const stats = await repo.getTavernStorageStats();
  assert.ok(stats.blobCount >= 1);
  assert.ok(stats.indexedDbBytes >= 60_000);

  const completeBackupJson = await SignInCodeEngine.generateCompleteBackup('all', true);
  assert.ok(!completeBackupJson.includes('xi-secret-tts-key-999'), 'Custom TTS API Key must be redacted in backup');
  const backupObj = JSON.parse(completeBackupJson);
  assert.equal(backupObj.snapshot.ycy_tavern_st_extensions_v1.value[0].id, 'heavy_ui_ext');
  assert.equal(backupObj.snapshot.ycy_tavern_custom_tts_v1.value.provider, 'elevenlabs');
  assert.equal(backupObj.snapshot.ycy_tavern_custom_tts_v1.value.apiKey, '');
});

test('Wave 4.2: STscript Pipeline Interpreter executes pipes, /if branches, /roll, /let, math, /gen, and step limits', async () => {
  globalThis.localStorage.clear();
  const {
    executeTavernSlashScript,
    splitStScriptPipeline,
    MAX_STSCRIPT_STEPS,
  } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  // 1. splitStScriptPipeline respects quotes, macros, and {: ... :} blocks
  const segments = splitStScriptPipeline('/roll 1d20 | /if {{pipe}} >= 12 {: /incvar favor 2 | /send "成功|大吉" :} else {: /send 失败 :}');
  assert.equal(segments.length, 2);

  let vars = { favor: '10', hp: '100' };
  const sentMessages = [];
  const notices = [];
  const sysNotes = [];

  const host = {
    charName: '艾莉娅',
    userName: '旅人',
    getVariables: () => ({ ...vars }),
    updateVariables: (patch) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined) delete vars[k];
        else vars[k] = String(v);
      }
    },
    notice: (msg) => notices.push(msg),
    sendMessage: (msg) => { sentMessages.push(msg); },
    insertSystemNote: (msg) => { sysNotes.push(msg); },
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    generateQuiet: async (prompt) => `[AI生成:${prompt}]`,
    rng: () => 0.85, // 1d20 -> 18
  };

  // 2. Multi-step pipeline with /roll -> /if -> /incvar -> /let -> /gen -> /send
  const res = await executeTavernSlashScript(
    '/roll 1d20 | /if {{pipe}} >= 15 {: /let roll_val={{pipe}} | /incvar favor 5 | /gen 玩家在检定中掷出{{var::roll_val}}点 | /send 检定通过({{var::roll_val}})：{{pipe}}（当前好感={{getvar::favor}}） :} else {: /decvar favor 3 | /send 检定失败 :}',
    host,
  );
  assert.equal(res.handled, true);
  assert.equal(vars.favor, '15');
  assert.equal(sentMessages.length, 1);
  assert.match(sentMessages[0], /检定通过\(18\)：\[AI生成:玩家在检定中掷出18点\]（当前好感=15）/);

  // 3. ST named-argument /if + math commands + global variables
  const res2 = await executeTavernSlashScript(
    '/setglobalvar world_stage=第三章 | /add 12 8 | /mul {{pipe}} 2 | /if left={{pipe}} rule=eq right=40 {: /sys 进入{{getglobalvar::world_stage}}，能量={{pipe}} :}',
    host,
  );
  assert.equal(res2.handled, true);
  assert.equal(res2.pipe, '进入第三章，能量=40');
  assert.equal(sysNotes[0], '进入第三章，能量=40');

  // 4. Step limit guard prevents infinite/runaway script abuse
  const longScript = Array.from({ length: 90 }, (_, i) => `/pass ${i}`).join(' | ');
  const res3 = await executeTavernSlashScript(longScript, host);
  assert.equal(res3.stepsExecuted, MAX_STSCRIPT_STEPS);
  assert.ok(res3.abortedReason);
});

test('Wave 4.3: Custom TTS builders (OpenAI / GPT-SoVITS / Fish Audio / ElevenLabs) & StreamingSpeechSentenceBuffer', async () => {
  globalThis.localStorage.clear();
  const {
    StreamingSpeechSentenceBuffer,
    buildCustomTtsRequest,
    normalizeTavernCustomTtsConfig,
    saveTavernCustomTtsConfig,
  } = await loadBundledModule('../src/core/tavern/tavernCustomTts.ts');

  // 1. OpenAI compatible TTS request
  const openaiReq = buildCustomTtsRequest(normalizeTavernCustomTtsConfig({
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-tts-1',
    rememberApiKey: true,
    model: 'tts-1-hd',
    voiceId: 'nova',
    speed: 1.2,
  }), '早上好，旅人。');
  assert.equal(openaiReq.url, 'https://api.openai.com/v1/audio/speech');
  assert.equal(openaiReq.headers.Authorization, 'Bearer sk-tts-1');
  assert.equal(JSON.parse(openaiReq.body).voice, 'nova');

  // 2. GPT-SoVITS local/LAN request
  const sovitsReq = buildCustomTtsRequest(normalizeTavernCustomTtsConfig({
    provider: 'gpt_sovits',
    baseUrl: 'http://192.168.1.50:9880',
    refAudioPath: 'ref/aliya.wav',
    promptText: '欢迎来到星辉酒馆。',
    textLang: 'zh',
    speed: 1.0,
  }), '今天想喝点什么？');
  assert.equal(sovitsReq.url, 'http://192.168.1.50:9880/tts');
  const sovitsBody = JSON.parse(sovitsReq.body);
  assert.equal(sovitsBody.ref_audio_path, 'ref/aliya.wav');
  assert.equal(sovitsBody.prompt_text, '欢迎来到星辉酒馆。');

  // 3. Fish Audio & ElevenLabs requests
  const fishReq = buildCustomTtsRequest(normalizeTavernCustomTtsConfig({
    provider: 'fish_audio',
    baseUrl: 'https://api.fish.audio/v1',
    apiKey: 'fish-key',
    rememberApiKey: true,
    voiceId: 'ref_model_32chars',
  }), '你好！');
  assert.equal(fishReq.url, 'https://api.fish.audio/v1/tts');
  assert.equal(JSON.parse(fishReq.body).reference_id, 'ref_model_32chars');

  const elevenReq = buildCustomTtsRequest(normalizeTavernCustomTtsConfig({
    provider: 'elevenlabs',
    baseUrl: 'https://api.elevenlabs.io/v1',
    apiKey: 'xi-key-123',
    rememberApiKey: true,
    voiceId: 'voiceABC',
  }), 'Hello traveler!');
  assert.equal(elevenReq.url, 'https://api.elevenlabs.io/v1/text-to-speech/voiceABC');
  assert.equal(elevenReq.headers['xi-api-key'], 'xi-key-123');

  // 4. Credential scope isolation wipes API key when host changes without explicit new key
  saveTavernCustomTtsConfig({
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-origin-a',
    rememberApiKey: true,
  });
  const switched = saveTavernCustomTtsConfig({
    provider: 'openai',
    baseUrl: 'https://other-host.example.com/v1',
  });
  assert.equal(switched.apiKey, '');

  // 5. StreamingSpeechSentenceBuffer strips <think>, <status>, <UpdateVariable>, code blocks, and HTML on the fly
  const buf = new StreamingSpeechSentenceBuffer(6);
  assert.deepEqual(buf.push('<think>正在构思角色的动作与神态……这里不能读出来！'), []);
  assert.deepEqual(buf.push('<think>思考完毕</think>她轻轻推开木门，眼神里带着一丝惊喜。'), [
    '她轻轻推开木门，眼神里带着一丝惊喜。',
  ]);
  assert.deepEqual(
    buf.push('<think>思考完毕</think>她轻轻推开木门，眼神里带着一丝惊喜。<status>HP: 100/100</status>“你终于回来啦，我等了你一整晚！”<UpdateVariable>_.add("favor", 2)</UpdateVariable>尾巴开心地摇了摇'),
    ['“你终于回来啦，我等了你一整晚！”'],
  );
  assert.deepEqual(
    buf.flush('<think>思考完毕</think>她轻轻推开木门，眼神里带着一丝惊喜。<status>HP: 100/100</status>“你终于回来啦，我等了你一整晚！”<UpdateVariable>_.add("favor", 2)</UpdateVariable>尾巴开心地摇了摇'),
    ['尾巴开心地摇了摇'],
  );
});

test('Wave 4.4: Instruct templates (ChatML / Llama3 / Alpaca / Mistral), seed/logitBias, & calibrated BPE token estimator', async () => {
  const {
    buildTextCompletionsUrl,
    compileInstructPrompt,
  } = await loadBundledModule('../src/core/ai/instructTemplates.ts');
  const { estimateTavernTokenCount } = await loadBundledModule('../src/core/tavern/tavernMemory.ts');
  const { importTavernJailbreakJson, DEFAULT_TAVERN_JAILBREAK_CONFIG } = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');

  assert.equal(buildTextCompletionsUrl('http://127.0.0.1:5001/v1'), 'http://127.0.0.1:5001/v1/completions');
  assert.equal(buildTextCompletionsUrl('http://127.0.0.1:5001/v1/chat/completions'), 'http://127.0.0.1:5001/v1/completions');

  const sampleMsgs = [
    { role: 'system', content: '你是星辉酒馆的看板娘。' },
    { role: 'user', content: '来一杯热红酒。' },
  ];

  const chatml = compileInstructPrompt('chatml', sampleMsgs, '好的，');
  assert.match(chatml.prompt, /<\|im_start\|>system\n你是星辉酒馆的看板娘。<\|im_end\|>/);
  assert.ok(chatml.prompt.endsWith('<|im_start|>assistant\n好的，'));
  assert.ok(chatml.stop.includes('<|im_end|>'));

  const llama3 = compileInstructPrompt('llama3', sampleMsgs);
  assert.ok(llama3.prompt.startsWith('<|begin_of_text|><|start_header_id|>system<|end_header_id|>'));
  assert.ok(llama3.stop.includes('<|eot_id|>'));

  const mistral = compileInstructPrompt('mistral', sampleMsgs, '没问题');
  assert.match(mistral.prompt, /\[INST\] 你是星辉酒馆的看板娘。\n\n来一杯热红酒。 \[\/INST\] 没问题$/);

  // ST Preset JSON imports advanced samplers (top_k, min_p, repetition_penalty, seed)
  const imported = importTavernJailbreakJson(DEFAULT_TAVERN_JAILBREAK_CONFIG, JSON.stringify({
    name: 'Heavy Local Preset',
    temperature: 0.85,
    top_p: 0.92,
    top_k: 40,
    min_p: 0.06,
    repetition_penalty: 1.12,
    seed: 424242,
    prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'Stay in character.' }],
  }));
  const preset = imported.config.presets.find((p) => p.name === 'Heavy Local Preset');
  assert.equal(preset.importedSamplers.topK, 40);
  assert.equal(preset.importedSamplers.minP, 0.06);
  assert.equal(preset.importedSamplers.repetitionPenalty, 1.12);
  assert.equal(preset.importedSamplers.seed, 424242);

  // Calibrated BPE token estimator checks
  assert.equal(estimateTavernTokenCount(''), 0);
  const cjkTokens = estimateTavernTokenCount('星辉酒馆的看板娘轻轻眨了眨眼睛。');
  assert.ok(cjkTokens >= 15 && cjkTokens <= 20);
  const codeTokens = estimateTavernTokenCount('<div class="status-card">HP: 100000 / MP: 250</div>');
  assert.ok(codeTokens >= 12 && codeTokens <= 26);
});

test('Wave 4.5: End-to-End Community Heavy Card Stress Test (V3 character_book + regex_scripts + MVU + Preset + HTML status bar)', async () => {
  globalThis.localStorage.clear();
  const { TavernCardParser } = await loadBundledModule('../src/core/tavern/tavernCardParser.ts');
  const { compileTavernJailbreakPayload, DEFAULT_TAVERN_JAILBREAK_CONFIG } = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');
  const { applyStRegexScripts } = await loadBundledModule('../src/core/tavern/tavernRegexScripts.ts');
  const { applyMvuVariableUpdates, saveGlobalTavernVariables } = await loadBundledModule('../src/core/tavern/tavernVariables.ts');
  const { buildTavernSandboxSrcDoc } = await loadBundledModule('../src/components/tavern/TavernSandboxFrame.tsx');

  saveGlobalTavernVariables({ world_era: '永夜纪元' });

  // 1. Parse a realistic heavy V3 community card JSON
  const rawCommunityCardJson = JSON.stringify({
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: '塞拉菲娜',
      description: '永夜圣殿的守秘人，手腕上刻着银色符文。',
      personality: '冷静、敏锐，对契约者暗怀温柔。',
      scenario: '时代：{{getglobalvar::world_era}}。{{user}}踏入圣殿深处。',
      first_mes: '欢迎来到圣殿，{{user}}。',
      alternate_greetings: ['你比预计来得更早，{{user}}。'],
      character_book: {
        recursive_scanning: true,
        entries: [
          {
            uid: 1,
            comment: '银色符文设定',
            keys: ['银色符文', '符文'],
            secondary_keys: ['圣殿', '共鸣'],
            selective: true,
            selectiveLogic: 3, // and_all
            content: '当银色符文在圣殿产生共鸣时，会激活「深渊锁链」词条。',
            enabled: true,
            position: 1, // after_char
            order: 120,
            sticky: 2,
          },
          {
            uid: 2,
            comment: '递归触发：深渊锁链 (@D1)',
            keys: ['深渊锁链'],
            content: '【深度规则】当前心率同步率={{getvar::sync_rate}}%，请附上 <div class="hud">状态面板</div>。',
            enabled: true,
            position: 4, // in_chat @D
            depth: 1,
            role: 0, // system
            order: 90,
          },
        ],
      },
      extensions: {
        regex_scripts: [
          {
            id: 'rx_strip_hud_from_prompt',
            scriptName: '对AI隐藏历史HUD面板',
            findRegex: '/<div class="hud">[\\s\\S]*?<\\/div>/gi',
            replaceString: '',
            placement: [2], // ai_output
            disabled: false,
            markdownOnly: false,
            promptOnly: true,
            runOnEdit: false,
          },
          {
            id: 'rx_render_badge',
            scriptName: '渲染同步率徽章',
            findRegex: '/\\[SYNC:(\\d+)%\\]/g',
            replaceString: '<div class="hud"><h5>同步率 $1%</h5><script>window.TavernHelper.getVariables();</script></div>',
            placement: [2], // ai_output
            disabled: false,
            markdownOnly: true,
            promptOnly: false,
            runOnEdit: true,
          },
        ],
      },
    },
  });

  const card = TavernCardParser.parseJsonCard(rawCommunityCardJson);
  assert.equal(card.name, '塞拉菲娜');
  assert.equal(card.worldBookRecursiveScan, true);
  assert.equal(card.worldBookEntries.length, 2);
  assert.equal(card.regexScripts.length, 2);

  // 2. Simulate turn history where previous AI reply had a HUD block that must be stripped by promptOnly regex
  const macroCtx = {
    char: card.name,
    user: '观测者',
    variables: { sync_rate: '78', hp: '100' },
    globalVariables: { world_era: '永夜纪元' },
  };
  const rawHistory = [
    { id: 'm1', role: 'assistant', content: '契约已建立。<div class="hud">旧面板数据</div>' },
    { id: 'm2', role: 'user', content: '我触碰你在圣殿里发光的银色符文，感受它的共鸣。' },
  ];
  const promptCleanedHistory = rawHistory.map((m) => ({
    ...m,
    content: m.role === 'assistant'
      ? applyStRegexScripts(m.content, card.regexScripts, { placement: 'ai_output', mode: 'prompt', macroContext: macroCtx })
      : m.content,
  }));
  assert.equal(promptCleanedHistory[0].content, '契约已建立。');

  // 3. Evaluate card worldbook v2 (primary + and_all secondary -> triggers entry 1 -> recursively triggers entry 2 @D1!)
  const wbResult = TavernCardParser.buildWorldBookInjection(card, promptCleanedHistory, macroCtx, {
    sessionKey: 'stress_session_1',
    commitTimingState: true,
  });
  assert.equal(wbResult.matches.length, 2);
  assert.match(wbResult.afterCharContext, /深渊锁链/);
  assert.equal(wbResult.depthEntries.length, 1);
  assert.equal(wbResult.depthEntries[0].depth, 1);
  assert.match(wbResult.depthEntries[0].content, /当前心率同步率=78%/);

  // 4. Compile full payload with ST Preset + @D1 depth entry
  const compiled = compileTavernJailbreakPayload({
    systemPrompt: TavernCardParser.buildEnchantedSystemPrompt(card, { user: '观测者' }),
    messages: promptCleanedHistory,
    config: DEFAULT_TAVERN_JAILBREAK_CONFIG,
    macroContext: macroCtx,
    depthEntries: wbResult.depthEntries,
    initialVariables: macroCtx.variables,
  });
  assert.ok(compiled.messages.some((m) => m.content.includes('当前心率同步率=78%')));

  // 5. Simulate AI response with MVU variable updates + display regex + sandboxed HTML status card
  const rawAiReply = [
    '银色符文顺着指尖亮起微光。“共鸣加深了，观测者。”',
    '[SYNC:92%]',
    '<UpdateVariable>_.set("sync_rate", 92); _.add("hp", -5);</UpdateVariable>',
  ].join('\n');

  const mvuResult = applyMvuVariableUpdates(rawAiReply, macroCtx.variables);
  assert.equal(mvuResult.nextVariables.sync_rate, '92');
  assert.equal(mvuResult.nextVariables.hp, '95');

  const displayHtml = applyStRegexScripts(mvuResult.cleanedReply, card.regexScripts, {
    placement: 'ai_output',
    mode: 'display',
    macroContext: { ...macroCtx, variables: mvuResult.nextVariables },
  });
  assert.match(displayHtml, /<h5>同步率 92%<\/h5>/);
  const srcDoc = buildTavernSandboxSrcDoc(displayHtml, {
    charName: card.name,
    userName: '观测者',
    messageId: 'm3',
    messageIndex: 2,
    messages: promptCleanedHistory,
    variables: mvuResult.nextVariables,
  });
  assert.match(srcDoc, /window\.TavernHelper/);
  assert.match(srcDoc, /"sync_rate":"92"/);
});

test('Wave 4.6: Bug fixes (restart card persistence, quota-proof group cast save, unbreakable immersive mode, AI group cast generator)', async () => {
  globalThis.localStorage.clear();
  const largeStorage = await loadBundledModule('../src/core/tavern/tavernLargeStorage.ts');
  const { TavernStore } = await loadBundledModule('../src/core/tavern/tavernData.ts');
  const groupMod = await loadBundledModule('../src/core/tavern/immersiveGroupSettings.ts');
  const storyMod = await loadBundledModule('../src/core/tavern/immersiveStory.ts');
  const envelopeMod = await loadBundledModule('../src/core/tavern/immersiveEnvelope.ts');

  largeStorage.resetLargeTavernStorageCache();

  // Bug 1: Importing a card when localStorage throws QuotaExceededError survives cold restart AND pre-hydration meta writes
  globalThis.localStorage.setQuotaThrowKeys(['ycy_tavern_cards']);
  const store1 = TavernStore.getInstance();
  await store1.hydrateLargeData();
  const importedCard = {
    id: 'imported_restart_proof_1',
    name: '重启不丢的测试角色',
    avatar: '🌙',
    tag: '测试/持久化',
    description: '用于验证重启 App 后角色卡不会丢失。',
    personality: '沉稳可靠',
    scenario: '深夜酒馆',
    firstMessage: '欢迎回来，我一直在这里。',
    hardwareEnchanted: false,
    source: 'imported_json',
  };
  const added = await store1.addCardAsync(importedCard);
  assert.equal(added, true);
  assert.equal(globalThis.localStorage.getItem('ycy_tavern_cards'), null, 'Oversized/quota-rejected cards must offload cleanly to IndexedDB');

  // Simulate cold app restart (fresh module instance + cleared in-memory large cache)
  largeStorage.resetLargeTavernStorageCache();
  const { TavernStore: FreshTavernStore } = await loadBundledModule('../src/core/tavern/tavernData.ts');
  const store2 = FreshTavernStore.getInstance();
  // Calling setTavernModelConfig / setActiveCard BEFORE hydration finishes must NOT overwrite IndexedDB cards!
  store2.setTavernModelConfig({ userName: '重开旅人' });
  await store2.hydrateLargeData();
  assert.ok(
    store2.getCards().some((c) => c.id === 'imported_restart_proof_1'),
    'Imported card must survive restart even when localStorage threw QuotaExceededError and meta config was saved before hydration',
  );

  // Bug 2: Saving immersive group cast settings succeeds via IndexedDB even when localStorage throws QuotaExceededError
  globalThis.localStorage.setQuotaThrowKeys(['ycy_tavern_immersive_group_card_q1']);
  const castToSave = {
    name: '深夜旧书店群聊',
    enabled: true,
    maxLines: 10,
    members: [
      { id: 'protagonist', name: '阿宁', identity: '店主', relation: '主角', personality: '温柔', speakingStyle: '轻声细语', enabled: true },
      { id: 'm_new', name: '林夏', identity: '常客', relation: '老朋友', personality: '毒舌热心', speakingStyle: '爱吐槽', enabled: true },
    ],
  };
  const savedGroup = await groupMod.saveImmersiveGroupSettingsAsync('card_q1', '阿宁', castToSave);
  assert.ok(savedGroup);
  assert.equal(savedGroup.members.length, 2);
  largeStorage.resetLargeTavernStorageCache();
  const reloadedGroup = await groupMod.loadImmersiveGroupSettingsAsync('card_q1', '阿宁');
  assert.ok(reloadedGroup);
  assert.equal(reloadedGroup.members[1].name, '林夏');
  globalThis.localStorage.setQuotaThrowKeys([]);

  // Feature 1: AI group member prompt + parser handles fenced JSON & deduplicates colliding names
  const aiPrompt = groupMod.buildImmersiveGroupMemberAiPrompt({
    protagonistName: '阿宁',
    protagonistContext: '雨夜旧书店',
    groupName: '深夜旧书店群聊',
    existingNames: ['阿宁', '林夏'],
    brief: '一个神秘的二手唱片店老板',
  });
  assert.match(aiPrompt.userPrompt, /林夏/);
  const parsedMember = groupMod.parseAiGeneratedGroupMember(
    '```json\n{"name":"林夏","identity":"唱片店老板","relation":"隔壁邻居","personality":"慵懒神秘","speakingStyle":"语速缓慢爱引用歌词"}\n```',
    ['阿宁', '林夏'],
  );
  assert.ok(parsedMember);
  assert.equal(parsedMember.name, '林夏2');
  assert.equal(parsedMember.identity, '唱片店老板');

  // Bug 3: Unbreakable immersive mode (plain reply after freeform user input + truncated JSON rescue)
  const castCtx = {
    protagonist: '阿宁',
    playerName: '旅人',
    cardText: '阿宁经营着一家旧书店。',
    groupSettings: savedGroup,
  };
  const previousTurn = envelopeMod.composeImmersiveEnvelope('窗外下着细雨。', {
    date: '11月20日',
    time: '深夜',
    place: '旧书店二楼',
    outfit: '深蓝针织衫',
    affection: 62.5,
    desire: 18,
    groupTitle: '深夜旧书店群聊',
  });

  // Case 3A: Model forgot <<<YCY_IMMERSIVE>>> completely when player typed freeform message
  const plainReply = '她抬起头看了你一眼，轻轻合上手中的旧诗集。“你刚才说的话，我记住了。”';
  const ensuredPlain = storyMod.ensureImmersiveReplyEnvelope(plainReply, castCtx, previousTurn);
  const parsedPlain = storyMod.parseImmersiveStory(ensuredPlain, { ...castCtx, stored: true });
  assert.equal(parsedPlain.structured, true);
  assert.equal(parsedPlain.body, plainReply);
  assert.equal(parsedPlain.status.place, '旧书店二楼');
  assert.equal(parsedPlain.status.affection, 62.5);
  assert.deepEqual(parsedPlain.group, []);
  assert.deepEqual(parsedPlain.moves, []);

  // Case 3B: Model hit maxTokens halfway through <<<YCY_IMMERSIVE>>> JSON
  const truncatedReply = '她递来一杯温热的红茶。\n<<<YCY_IMMERSIVE>>>\n{"time":"雨后深夜","place":"吧台边","mood":"安心","affection":66.5,"inner":"幸好他今晚留下来了';
  const ensuredTruncated = storyMod.ensureImmersiveReplyEnvelope(truncatedReply, castCtx, previousTurn);
  const parsedTruncated = storyMod.parseImmersiveStory(ensuredTruncated, { ...castCtx, stored: true });
  assert.equal(parsedTruncated.structured, true);
  assert.equal(parsedTruncated.body, '她递来一杯温热的红茶。');
  assert.equal(parsedTruncated.status.place, '吧台边');
  assert.equal(parsedTruncated.status.mood, '安心');
  assert.equal(parsedTruncated.status.affection, 66.5);
});

test('Wave 4.6: Oversized session/archive IDB offload & deleteCard orphan cleanup', async () => {
  globalThis.localStorage.clear();
  globalThis.localStorage.setQuotaThrowKeys([]);

  const bundle = await loadBundledModule('../src/core/tavern/tavernData.ts');
  const { TavernStore } = bundle;
  const repoMod = await loadBundledModule('../src/core/tavern/tavernChatRepository.ts');
  const largeStorage = await loadBundledModule('../src/core/tavern/tavernLargeStorage.ts');
  const groupMod = await loadBundledModule('../src/core/tavern/immersiveGroupSettings.ts');
  largeStorage.resetLargeTavernStorageCache();
  TavernStore.instance = undefined;

  const store = TavernStore.getInstance();
  await store.hydrateLargeData();

  const tempCard = {
    id: 'card_wave46_big',
    name: '长篇测试角色',
    avatar: '🌙',
    tag: '测试',
    description: '用于验证超长会话自动分流与删卡清理',
    personality: '温柔',
    scenario: '夜晚',
    firstMessage: '你好。',
    hardwareEnchanted: false,
    source: 'custom',
  };
  assert.equal(await store.addCardAsync(tempCard), true);

  // 1. Oversized session (> 150K chars) saves to IndexedDB and evicts localStorage mirror
  const hugeMessages = Array.from({ length: 45 }, (_, idx) => ({
    id: `m_${idx}`,
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `第${idx}轮超长剧情：${'星夜微风拂过书页。'.repeat(500)}`,
  }));
  const sessionSaved = await store.saveSessionAsync(tempCard.id, hugeMessages);
  assert.equal(sessionSaved, true);
  assert.equal(
    globalThis.localStorage.getItem(`ycy_tavern_chat_${tempCard.id}`),
    null,
    'Oversized session should be evicted from localStorage once safely written to IndexedDB',
  );
  const restoredSession = await store.getSessionAsync(tempCard.id);
  assert.ok(restoredSession && restoredSession.length === hugeMessages.length);
  assert.equal(restoredSession[44].id, 'm_44');

  // 2. Oversized archive list saves to IndexedDB and evicts localStorage mirror
  const savedArchive = await store.saveChatArchiveAsync(tempCard.id, hugeMessages, 'save', '超长章节存档');
  assert.ok(savedArchive);
  assert.equal(
    globalThis.localStorage.getItem(`ycy_tavern_archives_${tempCard.id}`),
    null,
    'Oversized archives should not bloat localStorage when IndexedDB is available',
  );
  const restoredArchives = await store.getChatArchivesAsync(tempCard.id);
  assert.equal(restoredArchives.length, 1);
  assert.equal(restoredArchives[0].title, '超长章节存档');

  // 3. deleteCard cleans up immersive group settings (both localStorage & IDB kvBlobs) and group scene keys
  await groupMod.saveImmersiveGroupSettingsAsync(tempCard.id, tempCard.name, {
    name: '测试群聊',
    enabled: true,
    maxLines: 8,
    members: [
      { id: 'protagonist', name: tempCard.name, identity: '主角', relation: '主角', personality: '温柔', speakingStyle: '轻声', enabled: true },
    ],
  });
  globalThis.localStorage.setItem(`ycy_tavern_group_${tempCard.id}`, '{"participantIds":[]}');
  globalThis.localStorage.setItem(`ycy_tavern_group_opts_${tempCard.id}`, '{"strategy":"round_robin"}');

  assert.equal(store.deleteCard(tempCard.id), true);
  assert.equal(globalThis.localStorage.getItem(`ycy_tavern_group_${tempCard.id}`), null);
  assert.equal(globalThis.localStorage.getItem(`ycy_tavern_group_opts_${tempCard.id}`), null);
  assert.equal(globalThis.localStorage.getItem(`ycy_tavern_immersive_group_${tempCard.id}`), null);
  // Wait a microtask tick for async kvBlob deletion
  await new Promise((resolve) => setTimeout(resolve, 20));
  const leftoverBlob = await repoMod.loadTavernKvBlob(`ycy_tavern_immersive_group_${tempCard.id}`);
  assert.equal(leftoverBlob, null, 'deleteCard must clean up immersive group kvBlob from IndexedDB');
});

test('Wave 5: RisuAI CBS macros, .charx V3 export/import roundtrip, Data Bank RAG, HypaMemory v3, & DRY/XTC/CFG samplers', async () => {
  globalThis.localStorage.clear();
  const macrosMod = await loadBundledModule('../src/core/tavern/tavernMacros.ts');
  const parserMod = await loadBundledModule('../src/core/tavern/tavernCardParser.ts');
  const dataBankMod = await loadBundledModule('../src/core/tavern/tavernDataBank.ts');
  const memoryMod = await loadBundledModule('../src/core/tavern/tavernMemory.ts');
  const llmMod = await loadBundledModule('../src/core/ai/llmClient.ts');

  // 1. RisuAI CBS conditionals, safe math, setvar/addvar, and {{img::}}
  const vars = { favor: '10', mood: 'happy' };
  const cbsTpl = [
    '{{setvar::stage::2}}',
    '{{addvar::favor::5}}',
    '{{#if {{equal::{{getvar::mood}}::happy}}}}微笑({{? {{getvar::favor}} * 2 + 1}}){{:else}}冷漠{{/if}}',
    '{{img::tavern_bg}}',
  ].join('|');
  const expanded = macrosMod.expandTavernMacros(cbsTpl, {
    char: '莉莉丝',
    user: '旅人',
    variables: vars,
    v3Assets: { tavern_bg: 'data:image/png;base64,iVBORw0KGgo=' },
  });
  assert.equal(vars.stage, '2');
  assert.equal(vars.favor, '15');
  assert.equal(expanded, '||微笑(31)|![tavern_bg](data:image/png;base64,iVBORw0KGgo=)');

  // 1b. False branch {{setvar}} must NOT execute, and nested {{char}} inside {{setvar}} resolves first
  const branchVars = { flag: '0', score: 'init' };
  const branchRes = macrosMod.expandTavernMacros(
    '{{setvar::owner::{{char}}}}{{#if {{equal::{{getvar::flag}}::1}}}}{{setvar::score::999}}YES{{:else}}{{setvar::score::42}}NO{{/if}}',
    { char: '莉莉丝', user: '旅人', variables: branchVars },
  );
  assert.equal(branchRes, 'NO');
  assert.equal(branchVars.owner, '莉莉丝');
  assert.equal(branchVars.score, '42');

  // 1c. Empty {{#if }} condition (e.g. unset variable) falls through to else branch cleanly & unary + works
  const emptyCondRes = macrosMod.expandTavernMacros(
    '{{#if {{getvar::unset_flag}}}}HAS{{:else}}EMPTY{{/if}}|{{? +5 + 3}}',
    { char: '莉莉丝', user: '旅人', variables: {} },
  );
  assert.equal(emptyCondRes, 'EMPTY|8');

  // 2. .charx V3 export & import roundtrip preserves v3Assets & expressions
  const sampleCard = {
    id: 'card_v3_roundtrip',
    name: '赛博歌姬',
    avatar: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    tag: 'V3测试',
    description: '霓虹舞台上的虚拟歌姬',
    personality: '温柔却带有一点俏皮',
    scenario: '深夜全息livehouse',
    firstMessage: '欢迎来到今晚的秘密演出。',
    hardwareEnchanted: false,
    source: 'imported_json',
    expressions: {
      smile: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    },
    v3Assets: {
      bg_stage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      雨夜背景: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      晴天背景: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    },
  };
  const charxBytes = parserMod.TavernCardParser.exportCharxCard(sampleCard);
  const reimported = await parserMod.TavernCardParser.parseCharxCard(charxBytes.buffer.slice(charxBytes.byteOffset, charxBytes.byteOffset + charxBytes.byteLength));
  assert.ok(reimported);
  assert.equal(reimported.name, '赛博歌姬');
  assert.ok(reimported.expressions?.smile?.startsWith('data:image/png;base64,'));
  assert.ok(reimported.v3Assets?.bg_stage?.startsWith('data:image/png;base64,'));
  assert.ok(reimported.v3Assets?.['雨夜背景']?.startsWith('data:image/png;base64,'));
  assert.ok(reimported.v3Assets?.['晴天背景']?.startsWith('data:image/png;base64,'));
  assert.ok(reimported.sceneWallpaper?.startsWith('data:image/png;base64,'));

  // 3. ST Data Bank document chunking & retrieval
  const doc = dataBankMod.createTavernDataBankDoc(
    '星辉帝国编年史',
    '第一纪元：星辉帝国在北方冰原建立了银月要塞，由大魔法师艾琳镇守。\n\n第二纪元：南方的黑曜石矿脉爆发魔力潮汐，商队只能通过风息峡谷通行。',
    { boundCardIds: ['card_v3_roundtrip'], chunkSize: 180, overlap: 30 },
  );
  assert.ok(doc && doc.chunks.length >= 1);
  assert.equal(dataBankMod.saveTavernDataBankDocs([doc]), true);
  const dbRes = dataBankMod.buildTavernDataBankContext('艾琳在银月要塞守卫什么？', 'card_v3_roundtrip', 2);
  assert.ok(dbRes.hits.length >= 1);
  assert.match(dbRes.context, /银月要塞/);
  const otherCardRes = dataBankMod.buildTavernDataBankContext('银月要塞', 'other_card', 2);
  assert.equal(otherCardRes.hits.length, 0);

  // 4. HypaMemory v3 episodic chunking & dynamic recall
  const ep1 = memoryMod.createEpisodicChunk('两人在银月要塞屋顶约定明年春天一起去看极光。', '第1卷·初遇');
  const ep2 = memoryMod.createEpisodicChunk(
    `${'旅途中大家在森林里扎营生火并互相分享了各自的过往经历与旅途见闻。'.repeat(3)}最后在风息峡谷遭遇黑衣盗贼袭击并合力脱险。`,
    '第2卷·峡谷',
  );
  ep1.pinned = true;
  const memCtx = memoryMod.buildTavernMemoryContext({
    enabled: true,
    pinnedMemory: '主角喜欢热红酒',
    summary: '目前刚抵达王都旅店休息。',
    episodicChunks: [ep1, ep2],
  }, '风息峡谷的盗贼后来怎么样了');
  assert.match(memCtx, /第1卷·初遇 · 钉选/);
  assert.match(memCtx, /第2卷·峡谷/);

  // 5. DRY / XTC / Dynamic Temp / CFG sampler normalization
  const gen = llmMod.normalizeLlmGenerationOptions({
    dryMultiplier: 0.8,
    dryBase: 1.75,
    dryAllowedLength: 3,
    xtcProbability: 0.5,
    xtcThreshold: 0.12,
    dynamicTemperature: true,
    minTemp: 0.25,
    maxTemp: 1.45,
    cfgScale: 1.5,
    negativePrompt: '不要重复',
  });
  assert.equal(gen.dryMultiplier, 0.8);
  assert.equal(gen.dryBase, 1.75);
  assert.equal(gen.dryAllowedLength, 3);
  assert.equal(gen.xtcProbability, 0.5);
  assert.equal(gen.xtcThreshold, 0.12);
  assert.equal(gen.dynamicTemperature, true);
  assert.equal(gen.minTemp, 0.25);
  assert.equal(gen.maxTemp, 1.45);
  assert.equal(gen.cfgScale, 1.5);
  assert.equal(gen.negativePrompt, '不要重复');

  // 6. HypaMemory episodicChunks survive branch library persistence, fork, archive snapshot, and restore
  const branchMod = await loadBundledModule('../src/core/tavern/tavernBranchMemory.ts');
  const lib0 = branchMod.migrateLegacyBranchMemory({ enabled: true, pinnedMemory: '测试', summary: '初始摘要' }, []);
  const lib1 = branchMod.replaceActiveBranchMemory(lib0, {
    ...branchMod.projectBranchMemory(lib0),
    episodicChunks: [ep1, ep2],
  });
  const projected = branchMod.projectBranchMemory(lib1);
  assert.equal(projected.episodicChunks.length, 2);
  assert.equal(projected.episodicChunks[0].chapterTitle, '第1卷·初遇');
  assert.equal(projected.episodicChunks[0].pinned, true);
  const snapshot = branchMod.archiveBranchSnapshot(lib1, []);
  assert.equal(snapshot.episodicChunks.length, 2);
  const libRestored = branchMod.restoreBranchSnapshot(lib0, snapshot, []);
  assert.equal(branchMod.projectBranchMemory(libRestored).episodicChunks.length, 2);
});
