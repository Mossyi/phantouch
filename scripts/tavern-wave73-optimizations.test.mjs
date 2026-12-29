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

const { adapters, llm, macros, slash, mem, costumes } = bundleModules({
  adapters: 'src/core/ai/nativeProviderAdapters.ts',
  llm: 'src/core/ai/llmClient.ts',
  macros: 'src/core/tavern/tavernMacros.ts',
  slash: 'src/core/tavern/tavernSlashCommands.ts',
  mem: 'src/core/tavern/tavernMemory.ts',
  costumes: 'src/core/tavern/tavernCostumes.ts',
});

test('Wave 73 #1, #2, #3, #7: Claude Opus 4.7/4.6/5, 16-stop cap, Responses reasoning.summary retry, Gemini 3 & Moonshot', () => {
  // #1: Claude Opus 4.7 sampling lock, display:'summarized', native xhigh, and non-thinking prefill conversion
  assert.equal(adapters.isClaude5SamplingLockedModel('claude-opus-4-7'), true);
  const opus47Thinking = adapters.buildAnthropicMessagesPayload({
    apiKey: 'sk-ant-test',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-opus-4-7',
    temperature: 0.9,
    topK: 40,
    maxTokens: 2048,
    reasoningEffort: 'xhigh',
    messages: [{ role: 'user', content: 'Hi' }],
  }, false);
  assert.deepEqual(opus47Thinking.thinking, { type: 'adaptive', display: 'summarized' });
  assert.equal(opus47Thinking.output_config?.effort, 'xhigh');
  assert.equal(opus47Thinking.temperature, undefined);
  assert.equal(opus47Thinking.top_k, undefined);

  const claude46NoThinkPrefill = adapters.buildAnthropicMessagesPayload({
    apiKey: 'sk-ant-test',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-6',
    temperature: 0.8,
    maxTokens: 1024,
    reasoningEffort: 'none',
    messages: [
      { role: 'user', content: '开始吧' },
      { role: 'assistant', content: '好的，我' },
    ],
  }, false);
  assert.equal(
    claude46NoThinkPrefill.messages[claude46NoThinkPrefill.messages.length - 1].role,
    'user',
    'Claude 4.6+ must convert trailing assistant prefill even when thinking is off',
  );

  // #2: normalizeStopStrings preserves up to 16 stops instead of hard-truncating at 4
  const tenStops = Array.from({ length: 10 }, (_, i) => `STOP_${i}`);
  assert.equal(llm.normalizeStopStrings(tenStops).length, 10);
  const geminiFiveStops = adapters.buildGeminiGeneratePayload({
    apiKey: 'AIza-test',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3-flash',
    temperature: 0.7,
    maxTokens: 1024,
    reasoningEffort: 'none',
    stop: tenStops,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Look at this' },
          { type: 'image_url', image_url: { url: 'https://example.com/pic.webp' } },
        ],
      },
    ],
  });
  assert.equal(geminiFiveStops.generationConfig.stopSequences.length, 5);
  assert.deepEqual(geminiFiveStops.generationConfig.thinkingConfig, { thinkingLevel: 'minimal' });
  assert.deepEqual(
    geminiFiveStops.contents[0].parts[1],
    { fileData: { mimeType: 'image/webp', fileUri: 'https://example.com/pic.webp' } },
  );

  // #7: Gemini 3.1 Pro allows medium effort; Moonshot Kimi strips reasoning_effort, sets thinking & temperature lock
  const gemini31Pro = adapters.buildGeminiGeneratePayload({
    apiKey: 'AIza-test',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3.1-pro',
    temperature: 0.7,
    maxTokens: 1024,
    reasoningEffort: 'medium',
    messages: [{ role: 'user', content: 'Hi' }],
  });
  assert.equal(gemini31Pro.generationConfig.thinkingConfig.thinkingLevel, 'medium');

  assert.equal(
    llm.resolveOpenAiReasoningEffortForModel('https://api.moonshot.cn/v1', 'kimi-k2.5', 'high', false),
    undefined,
  );
  const moonshotExtra = llm.buildAdvancedOpenAiSamplerBody(
    { reasoningEffort: 'high' },
    'https://api.moonshot.cn/v1',
    undefined,
    'kimi-k2.5',
  );
  assert.deepEqual(moonshotExtra.thinking, { type: 'enabled' });
  assert.equal(llm.normalizeLlmRequestTemperature('kimi-k2.5', 0.3, 'high'), 1.0);
  assert.equal(llm.normalizeLlmRequestTemperature('kimi-k2.5', 0.3, 'none'), 0.6);

  // #3: Responses API reasoning.summary 400 retry fallback exists in both non-stream & stream paths
  const llmSrc = readRepo('src/core/ai/llmClient.ts');
  assert.ok(llmSrc.includes('includeReasoningSummary') && llmSrc.includes('includeStreamReasoningSummary'));
  assert.ok(llmSrc.includes('organization must be verified'));
});

test('Wave 73 #4 & #9: Monotonic timestamps, pinned archive protection, NAS sync fields & global memory summary styles', () => {
  const dataSrc = readRepo('src/core/tavern/tavernData.ts');
  assert.ok(dataSrc.includes('nextMonotonicSessionAt') && dataSrc.includes('nextMonotonicArchiveAt'));
  assert.ok(dataSrc.includes('for (const allowPinned of [false, true] as const)'));

  const syncSrc = readRepo('src/core/tavern/tavernRemoteSync.ts');
  assert.ok(syncSrc.includes('chatFieldOverrides?: Record<string, unknown>'));
  assert.ok(syncSrc.includes('tagStyles?: Record<string, unknown>'));
  assert.ok(syncSrc.includes("'ycy_tavern_chat_field_overrides_v1'"));
  assert.ok(syncSrc.includes("'ycy_tavern_tag_styles_v1'"));

  // Global memory summary style fallback works when per-branch customSummaryPrompt is absent
  const req = mem.buildTavernMemorySummaryRequest(
    '琳娜',
    [{ id: 'm1', role: 'user', content: '我们在古堡找到了钥匙。' }],
    { enabled: true },
    { memorySummaryStyle: 'facts' },
  );
  assert.ok(req.prompt.includes('核心事实'), 'global facts style instruction must be applied');
  const reqCustom = mem.buildTavernMemorySummaryRequest(
    '琳娜',
    [{ id: 'm1', role: 'user', content: '你好' }],
    { enabled: true },
    { memorySummaryStyle: 'custom', customMemorySummaryPrompt: '只输出三行关键词总结' },
  );
  assert.ok(reqCustom.prompt.includes('只输出三行关键词总结'));
});

test('Wave 73 #8: Macros 2.0 sentinel safety on {{lastMessage}}, new filters/math macros & STscript additions', async () => {
  const maliciousLast = 'hello {{setvar::hacked::1}} world';
  const vars = { hacked: '0' };
  const expandedUpper = macros.expandTavernMacros('{{upper::{{lastMessage}}}}', {
    char: '小雪',
    user: '旅人',
    lastMessage: maliciousLast,
    variables: vars,
  });
  assert.equal(expandedUpper, 'HELLO {{SETVAR::HACKED::1}} WORLD');
  assert.equal(vars.hacked, '0', 'untrusted {{ inside lastMessage must never execute');

  const expandedRev = macros.expandTavernMacros('{{reverse::{{lastMessage}}}}', {
    char: '小雪',
    user: '旅人',
    lastMessage: 'a{{b}}c',
  });
  assert.equal(expandedRev, 'c}}b{{a', 'reverse must not corrupt PUA sentinels');
  assert.ok(!/[\uE008\uE009]/.test(expandedRev), 'no PUA sentinel bytes should leak');

  assert.equal(macros.expandTavernMacros('{{len::你好世界}}', { char: 'A', user: 'B' }), '4');
  assert.equal(macros.expandTavernMacros('{{slice::abcdef::1::4}}', { char: 'A', user: 'B' }), 'bcd');
  assert.equal(macros.expandTavernMacros('{{split::甲,乙,丙::,}}', { char: 'A', user: 'B' }), '["甲","乙","丙"]');
  assert.equal(macros.expandTavernMacros('{{join::["甲","乙"]::·}}', { char: 'A', user: 'B' }), '甲·乙');
  assert.equal(macros.expandTavernMacros('{{calc::(10 + 5) * 2}}', { char: 'A', user: 'B' }), '30');
  assert.equal(macros.expandTavernMacros('{{add::3::4::5}} / {{sub::20::7}} / {{mul::3::6}} / {{div::9::2}}', { char: 'A', user: 'B' }), '12 / 13 / 18 / 4.5');
  assert.equal(macros.expandTavernMacros('{{min::9::2::5}} / {{max::9::2::5}} / {{round::3.6}} / {{floor::3.9}} / {{ceil::3.1}}', { char: 'A', user: 'B' }), '2 / 9 / 4 / 3 / 4');

  // STscript /subvar /mulvar /divvar /delglobalvar /max-tokens /rename & global index=
  const localVars = { hp: '100' };
  let renamedTo = '';
  let maxTokUpdated = 0;
  const host = {
    charName: 'A',
    userName: 'B',
    getVariables: () => ({ ...localVars }),
    updateVariables: (patch) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete localVars[k];
        else localVars[k] = String(v);
      }
    },
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    updateGenerationParam: (param, val) => {
      if (param === 'maxTokens') maxTokUpdated = Number(val);
      return `ok:${param}=${val}`;
    },
    manageChatNameOp: async ({ title }) => {
      renamedTo = title || '';
      return renamedTo;
    },
  };
  await slash.executeTavernSlashScript('/subvar hp 20 | /mulvar hp 2 | /divvar hp 4', host);
  assert.equal(localVars.hp, '40');
  await slash.executeTavernSlashScript('/max-tokens 4096 | /rename 新章节标题', host);
  assert.equal(maxTokUpdated, 4096);
  assert.equal(renamedTo, '新章节标题');
});

test('Wave 73 #5, #6, #10, #11, #12: Costumes cache, neon dark theme, UI upgrades, dead-import cleanup & zero-circular splits', () => {
  const costumeSrc = readRepo('src/core/tavern/tavernCostumes.ts');
  assert.ok(costumeSrc.includes('cachedCostumeMap') && costumeSrc.includes('TAVERN_LARGE_STORAGE_HYDRATED_EVENT'));

  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes('const costumeStoreMap = useMemo('));
  assert.ok(!chatSrc.includes("from '@capacitor/core'"), 'TavernChatTab must drop unused @capacitor/core static import');
  assert.ok(!chatSrc.includes("from '../../core/tavern/tavernReplySuggestions'"), 'tavernReplySuggestions must be dynamic-imported');
  assert.ok(chatSrc.includes('createLocalSceneCardRuntime'), 'local canvas scene card must run via tavernChatTransferRuntime');

  const themeSrc = readRepo('src/styles/themes.css');
  assert.ok(themeSrc.includes('[class*="from-indigo-50"]') && themeSrc.includes('[class*="from-purple-50"]') && themeSrc.includes('html[data-theme="neon"] .text-slate-950'));

  const policySrc = readRepo('src/components/tavern/TavernApiGenPolicyAndPresetsPanel.tsx');
  assert.ok(policySrc.includes('data-testid="custom-reasoning-delimiters"') && policySrc.includes('reasoningPrefix') && policySrc.includes('reasoningSuffix'));
  assert.ok(policySrc.includes('TAVERN_MEMORY_SUMMARY_STYLES') && policySrc.includes('memorySummaryStyle'));

  const msgSrc = readRepo('src/components/tavern/TavernMessageItem.tsx');
  assert.ok(msgSrc.includes('data-stream-telemetry="true"') && msgSrc.includes('tok/s'));

  const grpSrc = readRepo('src/components/tavern/TavernGroupChatModal.tsx');
  const auxSrc = readRepo('src/components/tavern/TavernChatAuxModals.tsx');
  assert.ok(grpSrc.includes('favOnly') && grpSrc.includes('max={60}'));
  assert.ok(auxSrc.includes('favOnly') && auxSrc.includes('scenarioOverride'));

  const wbEdSrc = readRepo('src/components/tavern/TavernWorldbookEntryEditor.tsx');
  assert.ok(wbEdSrc.includes("'swipe'") && wbEdSrc.includes('data-wb-ccv3-decorators="true"') && wbEdSrc.includes('data-wb-editor-tokens="true"'));

  const rxSrc = readRepo('src/components/tavern/TavernExtensionsRegexSection.tsx');
  assert.ok(rxSrc.includes('data-scoped-regex-overview="true"'));

  const studioSrc = readRepo('src/components/tavern/TavernCardStudioModal.tsx');
  assert.equal((studioSrc.match(/studioStep === 'lorebook'/g) || []).length, 1, 'duplicate lorebook block must be removed');
  assert.ok(studioSrc.includes('<TavernCardStudioAdvancedSteps activeKey="voice"'));

  const cardsSrc = readRepo('src/components/tavern/TavernCardsTab.tsx');
  assert.ok(cardsSrc.includes("import('./tavernCardsImportRuntime')"));
  assert.ok(!cardsSrc.includes("from '../../core/tavern/tavernQuickReplies'"));
  const importRtSrc = readRepo('src/components/tavern/tavernCardsImportRuntime.ts');
  assert.ok(!/from\s+['"][^'"]*TavernCardsTab/.test(importRtSrc), 'tavernCardsImportRuntime must have zero circular import');
});
