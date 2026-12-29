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

const {
  signIn,
  llm,
  adapters,
  worldbooks,
  cardPrompt,
  jailbreak,
  regexMod,
  zipPng,
  connProfiles,
  reasoningTpl,
  generation,
} = bundleModules({
  signIn: 'src/core/tavern/signInCodeEngine.ts',
  llm: 'src/core/ai/llmClient.ts',
  adapters: 'src/core/ai/nativeProviderAdapters.ts',
  worldbooks: 'src/core/tavern/tavernWorldbooks.ts',
  cardPrompt: 'src/core/tavern/tavernCardPrompt.ts',
  jailbreak: 'src/core/tavern/tavernJailbreak.ts',
  regexMod: 'src/core/tavern/tavernRegexScripts.ts',
  zipPng: 'src/core/tavern/zipAndPngUtils.ts',
  connProfiles: 'src/core/tavern/tavernConnectionProfiles.ts',
  reasoningTpl: 'src/core/tavern/tavernReasoningTemplates.ts',
  generation: 'src/core/tavern/tavernGeneration.ts',
});

test('Wave 74 #1 & #4 & #6: forbid_overrides anti-double-injection, scene parity, and ST extension prompt ordering', () => {
  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(
    chatSrc.includes('const embedCardOverridesInCharCard = preferCharPromptNow && !currentJailbreakConfig.enabled;'),
    'Main send path must suppress card overrides in char_card when jailbreak preset is active',
  );
  assert.ok(
    chatSrc.includes('const embedSceneCardOverridesInBase = currentGen.preferCharacterPrompt !== false && sceneExtras?.jailbreakEnabled !== true;'),
    'Scene/group send path must suppress card overrides in char_card when jailbreak preset is active',
  );
  assert.ok(
    chatSrc.includes('extra?: { generationTrigger?: string; wiBefore?: string; wiAfter?: string; targetCard?: TavernCharacterCard }'),
    'buildRichMacroContext must accept targetCard for group chat speakers',
  );
  assert.ok(
    chatSrc.includes('...ecoStExtScanTexts'),
    'prepareSceneEcosystemContext must feed scan:true ST extension prompts into WI extraScanTexts',
  );
  assert.ok(
    chatSrc.includes('...stExtScanTexts'),
    'Main send path must feed scan:true ST extension prompts into WI extraScanTexts before scanning',
  );
  assert.ok(
    chatSrc.includes('stExtBeforePromptText,') && chatSrc.includes('stExtBeforePrompt,'),
    'ST extension before_prompt must be macro-expanded and placed ahead of systemPrompt across main & scene paths',
  );
  assert.ok(
    chatSrc.includes('ecoPersonaBeforeAnDepth') && chatSrc.includes('ecoPersonaAfterAnDepth'),
    'prepareSceneEcosystemContext must inject persona beforeAn/afterAn depth entries',
  );
  assert.ok(
    chatSrc.includes('!hasActiveAn && combinedWb.beforeAnContext'),
    'Scene/group builder must not double-inject beforeAnContext when Author Note is active',
  );
});

test('Wave 74 #2: SignInCodeEngine.redactSecrets preserves openAiTokenLimitParameter, branch RPG variables, and v3Assets', () => {
  const sanitizedGen = signIn.SignInCodeEngine.sanitizeValue('ycy_tavern_generation_config', {
    openAiTokenLimitParameter: 'max_completion_tokens',
    apiKey: 'sk-secret-1234',
  });
  assert.equal(sanitizedGen.openAiTokenLimitParameter, 'max_completion_tokens');
  assert.equal(sanitizedGen.apiKey, '');

  const sanitizedBranch = signIn.SignInCodeEngine.sanitizeValue('ycy_tavern_branch_library_card_1', {
    activeSessionId: 'main',
    sessions: [
      {
        id: 'main',
        variables: {
          secret_ending: 'unlocked',
          love_token: '3',
          door_password: 'rose',
        },
      },
    ],
  });
  assert.deepEqual({ ...sanitizedBranch.sessions[0].variables }, {
    secret_ending: 'unlocked',
    love_token: '3',
    door_password: 'rose',
  });

  const sanitizedCards = signIn.SignInCodeEngine.sanitizeValue('ycy_tavern_cards', [
    {
      id: 'c1',
      name: 'Alice',
      v3Assets: { secret_cg: 'data:image/png;base64,abc', love_token_icon: 'https://example.com/a.png' },
      v3AssetTypes: { secret_cg: 'image/png' },
    },
  ]);
  assert.equal(sanitizedCards[0].v3Assets.secret_cg, 'data:image/png;base64,abc');
  assert.equal(sanitizedCards[0].v3Assets.love_token_icon, 'https://example.com/a.png');
  assert.equal(sanitizedCards[0].v3AssetTypes.secret_cg, 'image/png');
});

test('Wave 74 #3: OpenRouter reasoning mutual exclusion + none disable, SiliconFlow & Ark Chat thinking params', () => {
  const orNone = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'none', thinkingBudget: 4096 }),
    'https://openrouter.ai/api/v1/chat/completions',
  );
  assert.deepEqual(orNone.reasoning, { enabled: false });

  const orBoth = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'high', thinkingBudget: 8192 }),
    'https://openrouter.ai/api/v1/chat/completions',
  );
  assert.deepEqual(orBoth.reasoning, { max_tokens: 8192 });
  assert.equal(orBoth.reasoning.effort, undefined);

  const orEffort = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'medium' }),
    'https://openrouter.ai/api/v1/chat/completions',
  );
  assert.deepEqual(orEffort.reasoning, { effort: 'medium' });

  const sfBody = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'high', thinkingBudget: 2048 }),
    'https://api.siliconflow.cn/v1/chat/completions',
    undefined,
    'Qwen/Qwen3-32B',
  );
  assert.equal(sfBody.enable_thinking, true);
  assert.equal(sfBody.thinking_budget, 2048);
  assert.equal(sfBody.reasoning_effort, undefined);

  const arkChatBody = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'none' }),
    'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
    undefined,
    'doubao-seed-1-6',
  );
  assert.deepEqual(arkChatBody.thinking, { type: 'disabled' });
  assert.equal(arkChatBody.reasoning_effort, undefined);
});

test('Wave 74 #5: World Info global contextPercent cap across multiple books + Dry-Run parity', () => {
  const makeBook = (id, name, content) => ({
    id,
    name,
    description: '',
    enabled: true,
    boundCardIds: [],
    scanDepth: 4,
    tokenBudget: 2000,
    recursiveScan: false,
    entries: [
      {
        id: `${id}_e1`,
        name: `${name}_entry`,
        keywords: ['trigger'],
        secondaryKeywords: [],
        content,
        enabled: true,
        constant: false,
        priority: 100,
        position: 'after_char',
      },
    ],
  });
  const longText = '测试剧情词条内容填充字符'.repeat(160); // ~600+ tokens each
  const books = [
    makeBook('b1', 'Book1', longText),
    makeBook('b2', 'Book2', longText),
    makeBook('b3', 'Book3', longText),
  ];
  // contextWindowTokens = 2000, contextPercent = 25 => global cap = 500 tokens across ALL 3 books combined
  const res = worldbooks.buildTavernWorldbookInjection(
    books,
    [{ role: 'user', content: 'trigger' }],
    undefined,
    { cardId: 'card_x', contextWindowTokens: 2000, contextPercent: 25 },
  );
  assert.ok(res.matches.length < 3, `Expected global 25% cap to drop later books, got ${res.matches.length} matches`);
  assert.ok(res.droppedMatches.length >= 1, 'Expected droppedMatches to record overflow across books');

  const dryRunSrc = readRepo('src/components/tavern/hooks/useTavernDryRun.ts');
  for (const field of ['contextPercent', 'minActivations', 'minActivationsDepthMax', 'insertionStrategy', 'maxRecursionSteps']) {
    assert.ok(dryRunSrc.includes(field), `useTavernDryRun must pass ${field}`);
  }
});

test('Wave 74 #7: Structured Outputs json_schema across Anthropic, Gemini, KoboldCPP, OpenAI Chat & Responses', () => {
  const schema = {
    type: 'object',
    properties: { mood: { type: 'string' }, score: { type: 'integer' } },
    required: ['mood'],
  };
  const anthropicBody = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com/v1',
    apiKey: 'sk-ant',
    model: 'claude-sonnet-4-6',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.7,
    maxTokens: 1024,
    jsonSchema: { name: 'mood_eval', schema, strict: true },
  }, false);
  assert.deepEqual(anthropicBody.output_config?.format, { type: 'json_schema', schema });

  const geminiBody = adapters.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'gk',
    model: 'gemini-2.5-pro',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.7,
    maxTokens: 1024,
    jsonSchema: { name: 'mood_eval', schema },
  });
  assert.equal(geminiBody.generationConfig.responseMimeType, 'application/json');
  assert.ok(geminiBody.generationConfig.responseSchema, 'Gemini payload must include sanitized responseSchema');

  const koboldBody = adapters.buildKoboldTextCompletionPayload({
    baseUrl: 'http://localhost:5001',
    apiKey: '',
    model: 'local',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.7,
    maxTokens: 256,
    jsonSchema: { name: 'mood_eval', schema },
  });
  assert.deepEqual(koboldBody.json_schema, schema);

  const normalized = llm.normalizeLlmGenerationOptions({ jsonSchema: { name: 'mood_eval', schema, strict: true } });
  assert.deepEqual(normalized.jsonSchema?.schema, schema);
});

test('Wave 74 #8: Prompt Manager injection_position 0 vs 1 (@D0), Anthropic 128k beta gating, Regex $0, WebP XMP CDATA/entities & Android Accept', () => {
  const imported = jailbreak.importTavernJailbreakJson(
    jailbreak.DEFAULT_TAVERN_JAILBREAK_CONFIG,
    JSON.stringify({
      name: 'ST-InjPos',
      prompts: [
        { identifier: 'main', name: 'Main', role: 'system', content: 'MAIN', marker: false, injection_position: 0 },
        { identifier: 'chatHistory', name: 'Chat History', marker: true },
        { identifier: 'rel_post', name: 'Rel Post', role: 'system', content: 'REL_POST', marker: false, injection_position: 0, injection_order: 200 },
        { identifier: 'd0_low', name: 'D0 Low', role: 'system', content: 'D0_LOW', marker: false, injection_position: 1, injection_depth: 0, injection_order: 10 },
        { identifier: 'd0_high', name: 'D0 High', role: 'system', content: 'D0_HIGH', marker: false, injection_position: 1, injection_depth: 0, injection_order: 90 },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'main', enabled: true },
            { identifier: 'chatHistory', enabled: true },
            { identifier: 'rel_post', enabled: true },
            { identifier: 'd0_high', enabled: true },
            { identifier: 'd0_low', enabled: true },
          ],
        },
      ],
    }),
  );
  const importedPreset = imported.config.presets.find((p) => p.id === imported.config.activePresetId);
  assert.ok(importedPreset, 'Imported ST preset must be active');
  const relEntry = importedPreset.entries.find((e) => e.name === 'Rel Post');
  const d0Low = importedPreset.entries.find((e) => e.name === 'D0 Low');
  assert.equal(relEntry?.injectionPosition, 0);
  assert.equal(d0Low?.injectionPosition, 1);

  const compiled = jailbreak.compileTavernJailbreakPayload({
    systemPrompt: 'SYS',
    messages: [{ role: 'user', content: 'hello' }],
    config: {
      ...imported.config,
      enabled: true,
      autoMatchByModel: false,
    },
    macroContext: { char: 'A', user: 'B' },
    pure: true,
  });
  const joined = compiled.messages.map((m) => m.content).join(' | ');
  assert.ok(joined.indexOf('D0_LOW') < joined.indexOf('D0_HIGH'), 'Explicit @D0 entries must sort by injection_order ascending');

  // Regex $0 support
  const regexOut = regexMod.applyStRegexScripts('hello world', [
    regexMod.normalizeStRegexScript({
      id: 'rx_0',
      scriptName: 'wrap0',
      findRegex: '/world/',
      replaceString: '[$0]',
      placement: [2],
    }),
  ], { placement: 'ai_output', mode: 'display' });
  assert.equal(regexOut, 'hello [world]');

  // WebP XMP CDATA & numeric entities
  const cardJson = JSON.stringify({ spec: 'chara_card_v2', data: { name: 'Lumina', description: 'Line1\nLine2 "Quoted"' } });
  const xmpXml = `<x:xmpmeta><rdf:RDF><dc:description><![CDATA[${cardJson.replace(/"/g, '&#34;').replace(/\n/g, '&#x0A;')}]]></dc:description></rdf:RDF></x:xmpmeta>`;
  const xmpBytes = Buffer.from(xmpXml, 'utf8');
  const pad = xmpBytes.length % 2;
  const riffSize = 4 + 8 + xmpBytes.length + pad;
  const webpBuf = Buffer.alloc(12 + 8 + xmpBytes.length + pad);
  webpBuf.write('RIFF', 0, 'ascii');
  webpBuf.writeUInt32LE(riffSize, 4);
  webpBuf.write('WEBP', 8, 'ascii');
  webpBuf.write('XMP ', 12, 'ascii');
  webpBuf.writeUInt32LE(xmpBytes.length, 16);
  xmpBytes.copy(webpBuf, 20);
  const extracted = zipPng.extractWebpCardPayload(new Uint8Array(webpBuf));
  assert.ok(extracted && extracted.includes('Lumina'), 'WebP XMP extractor must unwrap CDATA and decode numeric entities');

  // Android Accept header includes image/webp & Anthropic 128k beta gated to claude-3-7
  assert.ok(readRepo('src/core/tavern/tavernCardUrlImport.ts').includes('image/webp'));
  assert.ok(readRepo('src/core/ai/nativeProviderAdapters.ts').includes("/claude-3-7/i.test(params.model || '')"));
});

test('Wave 74 #9: Connection profile toolRecursionLimit + unified reasoning templates + QuickSampler custom presetId', () => {
  const profile = connProfiles.createConnectionProfileFromConfig(
    {
      provider: 'custom',
      protocol: 'openai',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      model: 'gpt-5',
      userName: 'Tester',
      rememberApiKey: false,
      enableToolCalling: true,
      toolRecursionLimit: 7,
    },
    'Tool Profile',
  );
  assert.equal(profile?.toolRecursionLimit, 7);
  const applied = connProfiles.applyConnectionProfileToConfig(profile);
  assert.equal(applied.toolRecursionLimit, 7);

  // Unified reasoning template IDs across reasoningTemplates, generation, and connectionProfiles
  for (const tid of ['thinking_xml', 'thinking_process', 'bracket_thought', 'zh_bracket']) {
    const normTpl = reasoningTpl.normalizeTavernReasoningTemplateConfig({ presetId: tid });
    assert.equal(normTpl.presetId, tid);
    const normGen = generation.normalizeTavernGenerationConfig({ reasoningTemplateId: tid });
    assert.equal(normGen.reasoningTemplateId, tid);
    const normProf = connProfiles.normalizeConnectionProfile({
      id: 'p1',
      name: 'P1',
      provider: 'custom',
      protocol: 'openai',
      baseUrl: 'https://api.example.com/v1',
      model: 'm1',
      boundReasoningTemplateId: tid,
    });
    assert.equal(normProf?.boundReasoningTemplateId, tid);
  }

  const samplerSrc = readRepo('src/components/tavern/TavernChatToolsModals.tsx');
  assert.ok(samplerSrc.includes("presetId: 'custom', temperature:"), 'QuickSampler temperature must set presetId: custom');
  assert.ok(samplerSrc.includes("presetId: 'custom', frequencyPenalty:"), 'QuickSampler must expose frequencyPenalty');
  assert.ok(samplerSrc.includes("presetId: 'custom', presencePenalty:"), 'QuickSampler must expose presencePenalty');
  assert.ok(samplerSrc.includes("presetId: 'custom', replyLengthTarget:"), 'QuickSampler must expose replyLengthTarget');

  const apiTabSrc = readRepo('src/components/tavern/TavernApiTab.tsx');
  assert.ok(apiTabSrc.includes('更新当前方案'), 'TavernApiTab must offer in-place 更新当前方案');
});

test('Wave 74 #10, #11 & #12: Memo gating, neon CSS, Jailbreak badges, Finder UX, Persona UX, and zero-circular splits', () => {
  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(
    chatSrc.includes('sandboxContext={!isUser && (detectRichHtmlCardMarkup(msg.content) || hasHtmlProducingStRegex)'),
    'TavernChatTab must gate sandboxContext with detectRichHtmlCardMarkup',
  );

  const cssSrc = readRepo('src/styles/themes.css');
  assert.ok(cssSrc.includes('html[data-theme="neon"] [class*="text-indigo-600"]'));
  assert.ok(cssSrc.includes('html[data-theme="neon"] [class*="bg-pink-200"]'));

  const jbEditorSrc = readRepo('src/components/tavern/TavernJailbreakEditor.tsx');
  assert.ok(jbEditorSrc.includes('📌缓存') && jbEditorSrc.includes('🔒禁覆写'));

  const finderSrc = readRepo('src/components/tavern/MessageFinderPanel.tsx');
  assert.ok(finderSrc.includes('按发言角色筛选') && finderSrc.includes('命中消息片段清单'));

  const personaSrc = readRepo('src/components/tavern/TavernPlayerPresetsTab.tsx');
  assert.ok(personaSrc.includes('TavernMacroAutocompletePopover') && personaSrc.includes('clonePreset') && personaSrc.includes('estimateTavernTokenCount'));

  // Zero-circular splits
  const msgItemSrc = readRepo('src/components/tavern/TavernMessageItem.tsx');
  assert.ok(msgItemSrc.includes("import('./TavernSandboxFrame')"));
  assert.ok(msgItemSrc.includes("import('./ImmersiveStoryCard')"));
  assert.ok(msgItemSrc.includes("import('./TavernAudioPlayer')"));

  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/TavernWallpaperModal.tsx')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/TavernChatDiscoveryModals.tsx')));
  const hostSrc = readRepo('src/components/tavern/TavernChatModalsHost.tsx');
  assert.ok(hostSrc.includes("import('./TavernWallpaperModal')"));
  assert.ok(hostSrc.includes("import('./TavernChatDiscoveryModals')"));
});
