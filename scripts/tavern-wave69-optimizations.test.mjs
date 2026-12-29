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

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => { map.clear(); },
  };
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
  overrides: 'src/core/tavern/tavernCardOverrides.ts',
  reasoning: 'src/core/tavern/tavernReasoningTemplates.ts',
  slash: 'src/core/tavern/tavernSlashCommands.ts',
  slashLite: 'src/core/tavern/tavernSlashRuntimeLite.ts',
  catalog: 'src/core/tavern/tavernSlashCatalog.ts',
  macros: 'src/core/tavern/tavernMacros.ts',
  diag: 'src/core/tavern/tavernMacroDiagnostics.ts',
});

// ============================================================================
// Wave 69 #1 & #2: OpenAI service_tier + Gemini url_context & mediaResolution
// ============================================================================
test('Wave 69 #1-#2: OpenAI service_tier normalization/wiring & Gemini url_context + mediaResolution', () => {
  const norm = mods.llm.normalizeLlmGenerationOptions({
    openAiServiceTier: 'flex',
    enableGeminiUrlContext: true,
    geminiMediaResolution: 'low',
  });
  assert.equal(norm.openAiServiceTier, 'flex');
  assert.equal(norm.enableGeminiUrlContext, true);
  assert.equal(norm.geminiMediaResolution, 'low');

  // Invalid service_tier / mediaResolution rejected cleanly
  const bad = mods.llm.normalizeLlmGenerationOptions({
    openAiServiceTier: 'ultra',
    geminiMediaResolution: '4k',
  });
  assert.equal(bad.openAiServiceTier, undefined);
  assert.equal(bad.geminiMediaResolution, undefined);

  // Gemini payload includes url_context & MEDIA_RESOLUTION_LOW when no functionDeclarations
  const gemPayload = mods.native.buildGeminiGeneratePayload({
    model: 'gemini-3-flash',
    messages: [{ role: 'user', content: 'read https://example.com' }],
    temperature: 0.7,
    maxTokens: 1024,
    enableGeminiUrlContext: true,
    geminiMediaResolution: 'low',
  });
  assert.equal(gemPayload.generationConfig?.mediaResolution, 'MEDIA_RESOLUTION_LOW');
  assert.ok(Array.isArray(gemPayload.tools) && gemPayload.tools.some((t) => t.url_context), 'Expected url_context tool');

  // When functionDeclarations exist, url_context is safely suppressed to avoid Gemini 400
  const gemWithTools = mods.native.buildGeminiGeneratePayload({
    model: 'gemini-3-flash',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.7,
    maxTokens: 1024,
    enableGeminiUrlContext: true,
    tools: [{ type: 'function', function: { name: 'roll_dice', description: 'roll', parameters: { type: 'object', properties: {} } } }],
  });
  assert.equal(gemWithTools.tools.some((t) => t.url_context), false, 'url_context must be suppressed alongside functionDeclarations');

  // Source contracts for OpenAI service_tier on Chat Completions + Responses API & UI
  const llmSrc = readRepo('src/core/ai/llmClient.ts');
  const tierHits = llmSrc.match(/service_tier:\s*this\.generation\.openAiServiceTier/g) || [];
  assert.ok(tierHits.length >= 4, `Expected >=4 service_tier wiring sites, got ${tierHits.length}`);
  const advApiSrc = readRepo('src/components/tavern/TavernApiAdvancedModelSection.tsx');
  assert.ok(advApiSrc.includes('openAiServiceTier'));
  assert.ok(advApiSrc.includes('enableGeminiUrlContext'));
  assert.ok(advApiSrc.includes('geminiMediaResolution'));
});

// ============================================================================
// Wave 69 #3: Per-Character Sampler Overrides (temperature / maxTokens / reasoningEffort)
// ============================================================================
test('Wave 69 #3: Per-character temperature, maxTokens & reasoningEffort overrides normalize, persist & wire to UI', () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    const saved = mods.overrides.saveTavernCardOverride('card_creative_1', {
      temperature: 1.15,
      maxTokens: 4096,
      reasoningEffort: 'high',
    });
    assert.equal(saved, true);
    const loaded = mods.overrides.getTavernCardOverride('card_creative_1');
    assert.equal(loaded?.temperature, 1.15);
    assert.equal(loaded?.maxTokens, 4096);
    assert.equal(loaded?.reasoningEffort, 'high');

    // Bounds clamping
    const clamped = mods.overrides.normalizeTavernCardOverride({
      temperature: 9.9,
      maxTokens: 999999,
      reasoningEffort: 'xhigh',
    });
    assert.equal(clamped?.temperature, 2);
    assert.equal(clamped?.maxTokens, 65536);
    assert.equal(clamped?.reasoningEffort, 'xhigh');
  } finally {
    globalThis.localStorage = prevStorage;
  }

  const studioSrc = readRepo('src/components/tavern/TavernCardStudioModal.tsx') + '\n' + readRepo('src/components/tavern/TavernCardStudioAdvancedSteps.tsx');
  assert.ok(studioSrc.includes('角色专属温度'));
  assert.ok(studioSrc.includes('角色最大输出 Token'));
  assert.ok(studioSrc.includes('角色思考强度覆写'));
});

// ============================================================================
// Wave 69 #4, #5, #8: Empty Chat Guidance, Whitespace Thinking Guard & Compact Think XML
// ============================================================================
test('Wave 69 #4/#5/#8: Empty chat guidance card, whitespace-only thinking guard & think_xml_compact preset', () => {
  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes('data-testid="tavern-empty-chat-guidance"'));

  const msgSrc = readRepo('src/components/tavern/TavernMessageItem.tsx');
  assert.ok(msgSrc.includes('Boolean(msg.thinking?.trim())'), 'TavernMessageItem must hide whitespace-only thinking blocks');

  const compactCfg = mods.reasoning.normalizeTavernReasoningTemplateConfig({
    enabled: true,
    presetId: 'think_xml_compact',
    includeInContextDepth: 1,
    separator: '\n',
  });
  assert.equal(compactCfg.presetId, 'think_xml_compact');
  const injected = mods.reasoning.applyReasoningBackInjectionToMessages(
    [{ role: 'assistant', content: '正式回复', thinking: '简短推理' }],
    compactCfg,
  );
  assert.equal(injected[0].content, '<think>简短推理</think>\n正式回复', 'think_xml_compact must omit interior newlines');
});

// ============================================================================
// Wave 69 #6: /listvar scope/format + 6 new ST 1.20+ STscript commands
// ============================================================================
test('Wave 69 #6: /listvar scope/format=json & /preset-get, /world-state, /inject-get, /reasoning-clear, /chat-count, /swipe-count', async () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    let clearedReasoning = false;
    const host = {
      sessionKey: 'sess_w69',
      charName: 'Alice',
      userName: 'Bob',
      getVariables: () => ({ hp: '100', mood: 'happy' }),
      updateVariables: () => {},
      notice: () => {},
      getActivePresetName: () => '霓虹文风预设',
      getWorldbookState: (q) => (q.toLowerCase() === '魔法设定' ? true : false),
      setLastReasoning: (txt) => { if (txt === '') clearedReasoning = true; return true; },
      getChatMessageCount: () => 18,
      getSwipesList: () => ['A', 'B', 'C'],
    };

    // /listvar format=json scope=local
    const lvRes = await mods.slash.executeTavernSlashScript('/listvar scope=local format=json', host);
    assert.equal(lvRes.handled, true);
    const parsedLv = JSON.parse(lvRes.pipe);
    assert.equal(parsedLv.length, 2);
    assert.equal(parsedLv[0].scope, 'local');

    // /preset-get
    const prRes = await mods.slash.executeTavernSlashScript('/preset-get', host);
    assert.equal(prRes.pipe, '霓虹文风预设');

    // /world-state
    const wsOn = await mods.slash.executeTavernSlashScript('/world-state 魔法设定', host);
    assert.equal(wsOn.pipe, 'true');
    const wsOff = await mods.slash.executeTavernSlashScript('/world-state 不存在', host);
    assert.equal(wsOff.pipe, 'false');

    // /inject-get
    mods.slashLite.setTavernPromptInjection('sess_w69', {
      id: 'rule1',
      text: '保持古风措辞',
      position: 'in_chat',
      depth: 1,
      role: 'system',
      ephemeral: false,
      scan: false,
    });
    const injRes = await mods.slash.executeTavernSlashScript('/inject-get rule1', host);
    assert.equal(injRes.pipe, '保持古风措辞');

    // /reasoning-clear
    const rcRes = await mods.slash.executeTavernSlashScript('/reasoning-clear', host);
    assert.equal(rcRes.pipe, 'true');
    assert.equal(clearedReasoning, true);

    // /chat-count & /swipe-count
    const ccRes = await mods.slash.executeTavernSlashScript('/chat-count', host);
    assert.equal(ccRes.pipe, '18');
    const scRes = await mods.slash.executeTavernSlashScript('/swipe-count', host);
    assert.equal(scRes.pipe, '3');

    // Autocomplete includes all 6 commands
    for (const cmd of ['/preset-get', '/world-state', '/inject-get', '/reasoning-clear', '/chat-count', '/swipe-count']) {
      const sug = mods.catalog.getTavernInputAutocompleteSuggestions(cmd);
      assert.ok(sug && sug.items.some((it) => it.token === cmd), `Autocomplete missing ${cmd}`);
    }
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// Wave 69 #7, #9, #10: 4 ST 1.20+ Macros, Diagnostics Whitelist, WB Rename Relink & Lazy Samplers Panel
// ============================================================================
test('Wave 69 #7/#9/#10: {{isGroup}}, {{charTags}}, {{mesId}}, {{lastReasoning}}, macro diagnostics whitelist, WB relink & lazy samplers panel', () => {
  const expanded = mods.macros.expandTavernMacros(
    'grp={{isGroup}}|tags={{charTags}}|id={{mesId}}|think={{lastReasoning}}',
    {
      char: 'Alice',
      user: 'Bob',
      isGroup: true,
      charTags: ['奇幻', '长篇'],
      lastMessageId: 42,
      lastReasoning: '先分析角色心理',
    },
  );
  assert.equal(expanded, 'grp=true|tags=奇幻, 长篇|id=42|think=先分析角色心理');

  // Macro diagnostics must NOT report false-positive unknown_macro on new macros
  const diagReport = mods.diag.diagnoseTavernMacros({
    sources: [{
      label: 'test',
      text: '{{api}} {{isGroup}} {{charTags}} {{mesId}} {{lastReasoning}} {{isMobile}} {{chatLength}} {{defaultExpression}} {{hasExtension::foo}} {{charVersion}}',
    }],
  });
  const unknownItems = diagReport.items.filter((it) => it.code === 'unknown_macro');
  assert.equal(unknownItems.length, 0, `Unexpected unknown_macro warnings: ${JSON.stringify(unknownItems)}`);

  // Worldbook rename relinks primaryWorldName as well as worldBookName
  const wbSrc = readRepo('src/components/tavern/TavernWorldbookManager.tsx');
  assert.ok(wbSrc.includes('primaryWorldName: normalizedBook.name'));

  // Lazy-split TavernApiGenSamplersPanel contract
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/tavern/TavernApiGenSamplersPanel.tsx')));
  assert.ok(readRepo('src/components/tavern/TavernApiGenerationSection.tsx').includes("import('./TavernApiGenSamplersPanel')"));
});
