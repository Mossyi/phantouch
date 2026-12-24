import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const requireHere = createRequire(import.meta.url);
const { buildSync } = requireHere('esbuild');

function readRepo(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

const bundleModules = (entries) => {
  const contents = Object.entries(entries)
    .map(([k, rel]) => `export * as ${k} from ${JSON.stringify(path.join(rootDir, rel))};`)
    .join('\n');
  const out = buildSync({
    stdin: { contents, resolveDir: rootDir, loader: 'ts' },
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
    CapacitorHttp: {
      get: async () => ({ status: 200, headers: {}, data: '' }),
      post: async () => ({ status: 200, headers: {}, data: '' }),
      request: async () => ({ status: 200, headers: {}, data: '' }),
    },
  };
  const customReq = (spec) => {
    if (spec === '@capacitor/core') return fakeCapacitor;
    if (spec.startsWith('@capacitor/')) return {};
    return requireHere(spec);
  };
  new Function('require', 'module', 'exports', out)(customReq, mod, mod.exports);
  return mod.exports;
};

const mods = bundleModules({
  native: 'src/core/ai/nativeProviderAdapters.ts',
  llm: 'src/core/ai/llmClient.ts',
  cost: 'src/core/tavern/tavernCostEstimator.ts',
  ext: 'src/core/tavern/stExtensionHost.ts',
  slash: 'src/core/tavern/tavernSlashCommands.ts',
  catalog: 'src/core/tavern/tavernSlashCatalog.ts',
});

const {
  isClaude5SamplingLockedModel,
  parseRetryAfterHeaderMs,
  buildAnthropicMessagesPayload,
  buildGeminiGeneratePayload,
} = mods.native;
const {
  isOpenAiMaxCompletionModelForRequest,
  resolveOpenAiReasoningEffortForModel,
  isOpenAiReasoningSamplingLockedForRequest,
  buildAdvancedOpenAiSamplerBody,
} = mods.llm;
const { resolveModelPricing } = mods.cost;
const {
  saveInstalledStExtensions,
  loadInstalledStExtensions,
  setStExtensionInjectedPrompt,
  getActiveStExtensionPrompts,
  recordStExtensionRuntimeError,
  getStExtensionRuntimeErrors,
  rewriteStExtensionImports,
} = mods.ext;
const { executeTavernSlashScript } = mods.slash;
const { getTavernInputAutocompleteSuggestions } = mods.catalog;

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
  };
}

// ============================================================================
// Wave 67 #1: Claude 5 / Fable sampling lock + Haiku 5 adaptive thinking
// ============================================================================
test('Wave 67 #1: Claude 5 / Fable sampling lock across native Anthropic and OpenAI-compatible proxies', () => {
  assert.equal(isClaude5SamplingLockedModel('claude-fable'), true);
  assert.equal(isClaude5SamplingLockedModel('claude-opus-5-20260701'), true);
  assert.equal(isClaude5SamplingLockedModel('claude-sonnet-5'), true);
  assert.equal(isClaude5SamplingLockedModel('claude-haiku-5'), true);
  assert.equal(isClaude5SamplingLockedModel('anthropic/claude-fable'), true);
  assert.equal(isClaude5SamplingLockedModel('claude-opus-4-6'), false);
  assert.equal(isClaude5SamplingLockedModel('claude-sonnet-4-5'), false);
  assert.equal(isClaude5SamplingLockedModel('gpt-5'), false);

  // Native Anthropic: Claude 5 / Fable omits temperature/top_p/top_k even when thinking is off
  const fablePayload = buildAnthropicMessagesPayload({
    model: 'claude-fable',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.9,
    topP: 0.92,
    topK: 40,
    maxTokens: 1024,
  }, false);
  assert.equal('temperature' in fablePayload, false, 'claude-fable must omit temperature');
  assert.equal('top_p' in fablePayload, false, 'claude-fable must omit top_p');
  assert.equal('top_k' in fablePayload, false, 'claude-fable must omit top_k');

  // Native Anthropic: Claude 4.5 still preserves temperature when thinking is off
  const c45Payload = buildAnthropicMessagesPayload({
    model: 'claude-sonnet-4-5',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.85,
    maxTokens: 1024,
  }, false);
  assert.equal(c45Payload.temperature, 0.85);

  // Native Anthropic: Haiku 5 supports adaptive thinking
  const haiku5Payload = buildAnthropicMessagesPayload({
    model: 'claude-haiku-5',
    messages: [{ role: 'user', content: 'hi' }],
    reasoningEffort: 'high',
    maxTokens: 1024,
  }, false);
  assert.deepEqual(haiku5Payload.thinking, { type: 'adaptive' });
  assert.deepEqual(haiku5Payload.output_config, { effort: 'high' });
  assert.match(readRepo('src/core/ai/nativeProviderAdapters.ts'), /haiku-5/);

  // OpenAI-compatible proxy (including OpenRouter): Claude 5 / Fable locks sampling unconditionally
  assert.equal(isOpenAiReasoningSamplingLockedForRequest('https://openrouter.ai/api/v1', 'anthropic/claude-fable', 'none'), true);
  assert.equal(isOpenAiReasoningSamplingLockedForRequest('https://proxy.example.com/v1', 'claude-sonnet-5', undefined), true);

  // Advanced OpenAI sampler body drops top_k / min_p / repetition_penalty on Claude 5 / Fable
  const advFable = buildAdvancedOpenAiSamplerBody(
    'https://openrouter.ai/api/v1',
    { topK: 40, minP: 0.05, repetitionPenalty: 1.1 },
    false,
    'anthropic/claude-fable',
  );
  assert.equal('top_k' in advFable, false);
  assert.equal('min_p' in advFable, false);
  assert.equal('repetition_penalty' in advFable, false);
});

// ============================================================================
// Wave 67 #2: OpenAI GPT-5/6/7+ & Gemini 3+ future-proofing + Cost Estimator
// ============================================================================
test('Wave 67 #2: GPT-5/6/7+ max_completion_tokens, reasoning effort, Gemini 3/4 thinkingLevel & cost labels', () => {
  // Future-proof max_completion_tokens detection (ST openai.js:2703 parity)
  const oaiUrl = 'https://api.openai.com/v1';
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'gpt-5'), true);
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'gpt-6'), true);
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'gpt-6-astra'), true);
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'gpt-6.1-sol'), true);
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'gpt-7-turbo'), true);
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'openai/gpt-6-luna'), true);
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'o3-mini'), true);
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'gpt-4o'), false);
  assert.equal(isOpenAiMaxCompletionModelForRequest(oaiUrl, 'gpt-4.1'), false);

  // Reasoning effort mapping (ST openai.js:2641-2651 parity)
  assert.equal(resolveOpenAiReasoningEffortForModel(oaiUrl, 'gpt-6-astra', 'max', false), 'max');
  assert.equal(resolveOpenAiReasoningEffortForModel(oaiUrl, 'gpt-6.1-sol', 'max', false), 'max');
  assert.equal(resolveOpenAiReasoningEffortForModel(oaiUrl, 'gpt-5.6', 'max', false), 'xhigh');
  assert.equal(resolveOpenAiReasoningEffortForModel(oaiUrl, 'gpt-5', 'max', false), 'high');
  assert.equal(resolveOpenAiReasoningEffortForModel(oaiUrl, 'gpt-5', 'max', true), 'max');

  // GPT-6 Astra / 6.1 Sol unconditionally lock sampling on OpenAI
  assert.equal(isOpenAiReasoningSamplingLockedForRequest(oaiUrl, 'gpt-6-astra', 'none'), true);
  assert.equal(isOpenAiReasoningSamplingLockedForRequest(oaiUrl, 'gpt-6.1-sol', 'none'), true);
  // Wave 66 parity preserved: gpt-5 with effort 'none' stays unlocked
  assert.equal(isOpenAiReasoningSamplingLockedForRequest(oaiUrl, 'gpt-5', 'none'), false);

  // Gemini 3.8 / 4+ uses thinkingLevel instead of legacy thinkingBudget
  const gem38 = buildGeminiGeneratePayload({
    model: 'gemini-3.8-flash',
    messages: [{ role: 'user', content: 'hello' }],
    reasoningEffort: 'medium',
  });
  assert.equal(gem38.generationConfig?.thinkingConfig?.thinkingLevel, 'medium');
  assert.equal('thinkingBudget' in (gem38.generationConfig?.thinkingConfig || {}), false);

  const gem4 = buildGeminiGeneratePayload({
    model: 'gemini-4-pro',
    messages: [{ role: 'user', content: 'hello' }],
    reasoningEffort: 'high',
  });
  assert.equal(gem4.generationConfig?.thinkingConfig?.thinkingLevel, 'high');

  // Cost estimator updated labels
  const costGpt6 = resolveModelPricing('gpt-6.1-sol');
  assert.ok(costGpt6 && /GPT-6/.test(costGpt6.label), `Expected GPT-6 label, got ${costGpt6?.label}`);
  const costGem38 = resolveModelPricing('gemini-3.8-flash');
  assert.ok(costGem38 && /3\.8/.test(costGem38.label), `Expected Gemini 3 / 3.8 Flash label, got ${costGem38?.label}`);
});

// ============================================================================
// Wave 67 #3: parseRetryAfterHeaderMs & numeric ms on all 4 native error paths
// ============================================================================
test('Wave 67 #3: parseRetryAfterHeaderMs handles numeric seconds, HTTP-date, clamping & native error paths', () => {
  const h = (val) => ({ get: (k) => (k.toLowerCase() === 'retry-after' ? val : null) });
  assert.equal(parseRetryAfterHeaderMs(h('3')), 3000);
  assert.equal(parseRetryAfterHeaderMs(h('1.5')), 1500);
  assert.equal(parseRetryAfterHeaderMs(h('999')), 10_000, 'Should cap at 10_000ms');
  assert.equal(parseRetryAfterHeaderMs(h('0')), 0);
  assert.equal(parseRetryAfterHeaderMs(h(null)), undefined);
  assert.equal(parseRetryAfterHeaderMs(h('invalid-date')), undefined);

  const futureDate = new Date(Date.now() + 4200).toUTCString();
  const parsedDateMs = parseRetryAfterHeaderMs(h(futureDate));
  assert.ok(typeof parsedDateMs === 'number' && parsedDateMs >= 1000 && parsedDateMs <= 10_000);

  const nativeSrc = readRepo('src/core/ai/nativeProviderAdapters.ts');
  const usages = nativeSrc.match(/parseRetryAfterHeaderMs\(response\.headers\)/g) || [];
  assert.ok(usages.length >= 4, `Expected >=4 parseRetryAfterHeaderMs usages, got ${usages.length}`);
  assert.doesNotMatch(nativeSrc, /retryAfterMs\s*=\s*response\.headers\.get\(/);
});

// ============================================================================
// Wave 67 #4: File-size caps on 5 previously unbounded import editors
// ============================================================================
test('Wave 67 #4: File-size caps enforced in 5 import editors', () => {
  const appearanceSrc = readRepo('src/components/tavern/TavernApiAppearanceSection.tsx');
  assert.match(appearanceSrc, /file\.size\s*>\s*(?:1_048_576|1\s*\*\s*1024\s*\*\s*1024)/);

  const genAdvSrc = readRepo('src/components/tavern/TavernApiGenAdvancedPanels.tsx');
  assert.match(genAdvSrc, /file\.size\s*>\s*(?:10_485_760|10\s*\*\s*1024\s*\*\s*1024)/);

  const jbSrc = readRepo('src/components/tavern/TavernJailbreakEditor.tsx');
  assert.match(jbSrc, /file\.size\s*>\s*(?:5_242_880|5\s*\*\s*1024\s*\*\s*1024)/);

  const studioSrc = readRepo('src/components/tavern/TavernCardStudioModal.tsx')
    + '\n' + readRepo('src/components/tavern/TavernCardStudioAdvancedSteps.tsx');
  assert.match(studioSrc, /file\.size\s*>\s*(?:40_000_000|41_943_040|40\s*\*\s*1024\s*\*\s*1024)/);

  const cardsSrc = readRepo('src/components/tavern/TavernCardsTab.tsx');
  assert.match(cardsSrc, /file\.size\s*>\s*(?:20_971_520|20\s*\*\s*1024\s*\*\s*1024)/);
});

// ============================================================================
// Wave 67 #5: ST Extensions prompt/error cleanup on delete/disable + expanded shims
// ============================================================================
test('Wave 67 #5: saveInstalledStExtensions cleans prompts/errors on disable & delete + expanded import shims', () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    const extA = {
      id: 'ext_wave67_a',
      name: 'Ext A',
      displayName: 'Ext A',
      version: '1.0.0',
      enabled: true,
      entryJs: 'console.log(1);',
      installedAt: Date.now(),
    };
    saveInstalledStExtensions([extA]);
    setStExtensionInjectedPrompt({
      extensionId: 'ext_wave67_a',
      key: 'slot1',
      content: 'Injected prompt A',
      position: 'in_chat',
      depth: 2,
      role: 'system',
      updatedAt: Date.now(),
    });
    recordStExtensionRuntimeError('ext_wave67_a', 'Ext A', 'Boom A');
    assert.equal(getActiveStExtensionPrompts().length, 1);
    assert.equal(getStExtensionRuntimeErrors('ext_wave67_a').length, 1);

    // Disabling clears prompts immediately
    saveInstalledStExtensions([{ ...extA, enabled: false }]);
    assert.equal(getActiveStExtensionPrompts().length, 0, 'Disabling extension must clear active prompts');

    // Re-enable, inject prompt & error, then delete -> both prompts & errors cleared
    saveInstalledStExtensions([extA]);
    setStExtensionInjectedPrompt({
      extensionId: 'ext_wave67_a',
      key: 'slot1',
      content: 'Injected prompt A2',
      position: 'in_chat',
      depth: 2,
      role: 'system',
      updatedAt: Date.now(),
    });
    recordStExtensionRuntimeError('ext_wave67_a', 'Ext A', 'Boom A2');
    saveInstalledStExtensions([]);
    assert.equal(loadInstalledStExtensions().length, 0);
    assert.equal(getActiveStExtensionPrompts().length, 0, 'Deleting extension must clear prompts');
    assert.equal(getStExtensionRuntimeErrors('ext_wave67_a').length, 0, 'Deleting extension must clear runtime errors');

    // Expanded core import shims
    const sample = [
      `import { getLocalVariable } from '../../../variables.js';`,
      `import { chat } from '../../../chats.js';`,
      `import { selected_group } from '../../../group-chats.js';`,
      `import { oai_settings } from '../../../openai.js';`,
      `import { getContext } from '../../../st-context.js';`,
      `import { substituteParams } from '../../../macros/index.js';`,
    ].join('\n');
    const rewritten = rewriteStExtensionImports(sample);
    assert.doesNotMatch(rewritten, /from\s+['"][^'"]*variables\.js['"]/);
    assert.doesNotMatch(rewritten, /from\s+['"][^'"]*chats\.js['"]/);
    assert.doesNotMatch(rewritten, /from\s+['"][^'"]*group-chats\.js['"]/);
    assert.doesNotMatch(rewritten, /from\s+['"][^'"]*openai\.js['"]/);
    assert.doesNotMatch(rewritten, /from\s+['"][^'"]*st-context\.js['"]/);
    assert.doesNotMatch(rewritten, /from\s+['"][^'"]*macros\/index\.js['"]/);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// Wave 67 #6: 5 STscript 1.20 Commands (/trimend, /genquiet, /note-freq, /note-role, /chat-jump)
// ============================================================================
test('Wave 67 #6: /trimend, /genquiet, /note-freq, /note-role, /chat-jump execution & autocomplete catalog', async () => {
  const notices = [];
  const anPatches = [];
  const jumps = [];
  const quietCalls = [];
  const host = {
    cardId: 'card_w67',
    charName: 'Alice',
    userName: 'Bob',
    getMessages: () => [],
    notice: (msg) => notices.push(msg),
    generateQuiet: async (prompt) => {
      quietCalls.push(prompt);
      return `QUIET:${prompt}`;
    },
    setAuthorNotePlacement: (patch) => {
      anPatches.push(patch);
      return `OK:${JSON.stringify(patch)}`;
    },
    jumpToFloor: (target) => {
      jumps.push(target);
      return `JUMPED:${target}`;
    },
  };

  // /trimend
  const trimRes = await executeTavernSlashScript('/trimend 你好！这是完整句。这是一半未完成', host);
  assert.equal(trimRes.handled, true);
  assert.equal(trimRes.pipe, '你好！这是完整句。');

  // /genquiet
  const quietRes = await executeTavernSlashScript('/genquiet 总结前情', host);
  assert.equal(quietRes.handled, true);
  assert.equal(quietRes.pipe, 'QUIET:总结前情');
  assert.deepEqual(quietCalls, ['总结前情']);

  // /note-freq & /note-role
  const freqRes = await executeTavernSlashScript('/note-freq 3', host);
  assert.equal(freqRes.handled, true);
  assert.deepEqual(anPatches[0], { frequency: 3 });

  const roleRes = await executeTavernSlashScript('/note-role user', host);
  assert.equal(roleRes.handled, true);
  assert.deepEqual(anPatches[1], { role: 'user' });

  // /chat-jump
  const jump1 = await executeTavernSlashScript('/chat-jump 5', host);
  assert.equal(jump1.pipe, 'JUMPED:5');
  const jumpNeg = await executeTavernSlashScript('/chat-jump -1', host);
  assert.equal(jumpNeg.pipe, 'JUMPED:-1');
  const jumpTop = await executeTavernSlashScript('/chat-jump top', host);
  assert.equal(jumpTop.pipe, 'JUMPED:top');
  assert.deepEqual(jumps, ['5', '-1', 'top']);

  // Autocomplete catalog contains all 5 commands
  for (const expected of ['/trimend', '/genquiet', '/note-freq', '/note-role', '/chat-jump']) {
    const sug = getTavernInputAutocompleteSuggestions(expected);
    assert.ok(sug && sug.items.some((it) => it.token === expected), `Autocomplete missing ${expected}`);
  }
});

// ============================================================================
// Wave 67 #7–#12: Backup keys, IME guard, zero alert(), 12 modal scroll fixes & 3-editor lazy slimming
// ============================================================================
test('Wave 67 #7-#12: Backup keys, IME guard, zero window.alert(), modal scroll & 3-editor lazy splits', () => {
  // #7: Backup keys
  const signInSrc = readRepo('src/core/tavern/signInCodeEngine.ts');
  assert.ok(signInSrc.includes("'ycy_tavern_card_recents_v1'"));
  assert.ok(signInSrc.includes("'ycy_tavern_haptics_enabled_v1'"));
  assert.ok(signInSrc.includes("'ycy_tavern_scene_music'"));

  // #8: IME guard in TavernCommandPaletteModal
  const storyToolsSrc = readRepo('src/components/tavern/TavernStoryToolsModals.tsx');
  assert.match(storyToolsSrc, /import \{ isNonComposingEnter \} from '\.\.\/\.\.\/utils\/ime'/);
  assert.match(storyToolsSrc, /isNonComposingEnter\(e\)/);

  // #9: Zero blocking window.alert() in ApiTab, ApiGenerationSection, CardsTab
  for (const file of [
    'src/components/tavern/TavernApiTab.tsx',
    'src/components/tavern/TavernApiGenerationSection.tsx',
    'src/components/tavern/TavernCardsTab.tsx',
  ]) {
    const src = readRepo(file);
    assert.doesNotMatch(src, /(?:^|[^.\w$])alert\s*\(/m, `${file} must not call blocking alert()`);
  }

  // #10: 12 portal modals carry data-allow-scroll="true"
  const scrollModalFiles = [
    'src/components/tavern/TavernAuthorNoteModal.tsx',
    'src/components/tavern/TavernCaptionRefineModal.tsx',
    'src/components/tavern/TavernCardRevisionsModal.tsx',
    'src/components/tavern/TavernCardStudioModal.tsx',
    'src/components/tavern/TavernChatArchiveModals.tsx',
    'src/components/tavern/TavernChatAuxModals.tsx',
    'src/components/tavern/TavernChatInlineModals.tsx',
    'src/components/tavern/TavernGroupChatModal.tsx',
    'src/components/tavern/TavernModelArenaModal.tsx',
    'src/components/tavern/TavernSwipeGalleryModal.tsx',
    'src/components/tavern/TavernVariablesModal.tsx',
    'src/components/tavern/TavernVisualToolsModals.tsx',
  ];
  for (const file of scrollModalFiles) {
    assert.ok(readRepo(file).includes('data-allow-scroll="true"'), `${file} missing data-allow-scroll="true"`);
  }
  assert.ok(readRepo('src/components/tavern/TavernCardStudioModal.tsx').includes('supports-[height:100dvh]:max-h-[92dvh]'));

  // #11 & #12: 4 lazy-extracted editor components exist & wired via lazy(() => import(...))
  const lazySplits = [
    ['src/components/tavern/TavernExtensionsPanel.tsx', 'TavernExtensionsRegexSection'],
    ['src/components/tavern/TavernExtensionsPanel.tsx', 'TavernExtensionsQrSection'],
    ['src/components/tavern/TavernCardStudioModal.tsx', 'TavernCardStudioAdvancedSteps'],
    ['src/components/tavern/TavernJailbreakEditor.tsx', 'TavernJailbreakAuxPanels'],
  ];
  for (const [parentRel, childName] of lazySplits) {
    const childPath = path.join(rootDir, 'src/components/tavern', `${childName}.tsx`);
    assert.ok(fs.existsSync(childPath), `Missing lazy split file: ${childName}.tsx`);
    const parentSrc = readRepo(parentRel);
    assert.ok(parentSrc.includes(`import('./${childName}')`), `${parentRel} must lazy-import ./${childName}`);
  }
});
