import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildSync } = require('esbuild');
const REPO_ROOT = process.cwd();

const readRepo = (relPath) => fs.readFileSync(path.resolve(REPO_ROOT, relPath), 'utf8');

const loadTsModuleSync = (relPath) => {
  const abs = path.resolve(REPO_ROOT, relPath);
  const { outputFiles } = buildSync({
    entryPoints: [abs],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'silent',
    external: ['@capacitor/*'],
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
};

const installMemoryLocalStorage = () => {
  const store = new Map();
  globalThis.localStorage = {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(String(k)); },
    clear: () => { store.clear(); },
  };
  return store;
};

// ============================================================================
// P0 #1: Signed reasoning blocks (anthropicThinkingBlocks & reasoningDetails)
//        survive normalizeTavernMessages AND swipe switching
// ============================================================================
test('Wave 65 P0 #1: anthropicThinkingBlocks and reasoningDetails persist through normalizeTavernMessages & activateTavernSwipe', () => {
  const data = loadTsModuleSync('src/core/tavern/tavernData.ts');
  const swipe = loadTsModuleSync('src/core/tavern/tavernSwipeGallery.ts');

  const rawMsgs = [
    {
      id: 'ai_1',
      role: 'assistant',
      content: 'Reply A',
      timestamp: 1000,
      thinking: 'Thought A',
      anthropicThinkingBlocks: [
        { type: 'thinking', thinking: 'Thought A', signature: 'sig_aaa_123' },
        { type: 'redacted_thinking', data: 'enc_blob_1' },
      ],
      reasoningDetails: [{ type: 'reasoning.text', text: 'RD A', id: 'rd-1' }],
      candidateReplies: ['Reply A', 'Reply B'],
      activeCandidateIndex: 0,
      swipeInfo: [
        {
          thinking: 'Thought A',
          anthropicThinkingBlocks: [{ type: 'thinking', thinking: 'Thought A', signature: 'sig_aaa_123' }],
          reasoningDetails: [{ type: 'reasoning.text', text: 'RD A', id: 'rd-1' }],
        },
        {
          thinking: 'Thought B',
          anthropicThinkingBlocks: [{ type: 'thinking', thinking: 'Thought B', signature: 'sig_bbb_456' }],
          reasoningDetails: [{ type: 'reasoning.text', text: 'RD B', id: 'rd-2' }],
        },
      ],
    },
  ];

  const normalized = data.normalizeTavernMessages(rawMsgs);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].anthropicThinkingBlocks?.length, 2);
  assert.equal(normalized[0].anthropicThinkingBlocks[0].signature, 'sig_aaa_123');
  assert.equal(normalized[0].reasoningDetails?.[0]?.id, 'rd-1');
  assert.equal(normalized[0].swipeInfo?.[1]?.anthropicThinkingBlocks?.[0]?.signature, 'sig_bbb_456');
  assert.equal(normalized[0].swipeInfo?.[1]?.reasoningDetails?.[0]?.id, 'rd-2');

  // Switch to swipe #1 and back to swipe #0 — signatures must round-trip cleanly
  const switchedToB = swipe.activateTavernSwipe(normalized[0], 1);
  assert.equal(switchedToB.content, 'Reply B');
  assert.equal(switchedToB.anthropicThinkingBlocks?.[0]?.signature, 'sig_bbb_456');
  assert.equal(switchedToB.reasoningDetails?.[0]?.id, 'rd-2');

  const switchedBackA = swipe.activateTavernSwipe(switchedToB, 0);
  assert.equal(switchedBackA.content, 'Reply A');
  assert.equal(switchedBackA.anthropicThinkingBlocks?.[0]?.signature, 'sig_aaa_123');
  assert.equal(switchedBackA.reasoningDetails?.[0]?.id, 'rd-1');
});

// ============================================================================
// P0 #2: CCv3 v3Assets https:// remote URL round-trip across store, JSON export & .charx
// ============================================================================
test('Wave 65 P0 #2: CCv3 v3Assets preserves safe https:// URLs across normalizeTavernCard, exportJsonCard and parseCharx', async () => {
  const prevStorage = globalThis.localStorage;
  try {
    installMemoryLocalStorage();
    const { TavernStore } = loadTsModuleSync('src/core/tavern/tavernData.ts');
    const { TavernCardParser } = loadTsModuleSync('src/core/tavern/tavernCardParser.ts');

    const card = {
      id: 'card_v3_https',
      name: 'V3 Remote Card',
      description: 'desc',
      firstMessage: 'hello',
      v3Assets: {
        hero_bg: 'https://cdn.example.com/bg/castle.png',
        evil_lan: 'https://127.0.0.1/secret.png',
        inline_icon: 'data:image/png;base64,iVBORw0KGgo=',
      },
      v3AssetTypes: {
        hero_bg: 'background',
        evil_lan: 'background',
        orphan_key: 'icon',
      },
    };
    const store = new TavernStore();
    await store.addCardAsync(card);
    const reloaded = store.getCards().find((c) => c.id === 'card_v3_https');
    assert.ok(reloaded);
    assert.equal(reloaded.v3Assets?.hero_bg, 'https://cdn.example.com/bg/castle.png', 'Safe https:// v3Asset must survive storage');
    assert.equal(reloaded.v3Assets?.evil_lan, undefined, 'Private/loopback https:// v3Asset must be rejected');
    assert.equal(reloaded.v3Assets?.inline_icon, 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(reloaded.v3AssetTypes?.hero_bg, 'background');
    assert.equal(reloaded.v3AssetTypes?.orphan_key, undefined, 'Orphaned v3AssetTypes keys must be pruned');

    // JSON export emits data.assets for both https:// and data: v3Assets
    const exportedJson = JSON.parse(TavernCardParser.exportJsonCard(reloaded, []));
    assert.ok(Array.isArray(exportedJson.data.assets), 'exportJsonCard must emit data.assets');
    assert.ok(exportedJson.data.assets.some((a) => a.name === 'hero_bg' && a.uri === 'https://cdn.example.com/bg/castle.png'));

    // .charx export preserves remote https:// v3Assets in manifest & re-import keeps them
    const charxBytes = await TavernCardParser.exportCharxCard(reloaded, []);
    const reimported = await TavernCardParser.parseCharxCard(charxBytes.buffer.slice(charxBytes.byteOffset, charxBytes.byteOffset + charxBytes.byteLength));
    assert.ok(reimported);
    assert.equal(reimported.v3Assets?.hero_bg, 'https://cdn.example.com/bg/castle.png', '.charx round-trip must preserve remote https:// v3Assets');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// P0 #3, #4, #5 & P1 #6, #18: Slash executor stale input, scope guards, /stats auto, /bg, /regex, /addswipe, startNewConversation & ST #6455 depth
// ============================================================================
test('Wave 65 P0 #3-#5 & P1 #6/#18: Slash executor hardening, startNewConversation epoch ordering & ST #6455 hidden depth', () => {
  const slashSrc = readRepo('src/components/tavern/tavernSlashExecutor.ts');
  assert.ok(slashSrc.includes('let liveInputDraft = clearInput ? \'\' : input;'), '/snippet & /arena must track liveInputDraft instead of stale input closure');
  assert.ok(slashSrc.includes('setArenaSeedPrompt(seed || liveInputDraft.trim())'));
  assert.ok(slashSrc.includes('isCardScopedRegexMuted(activeCard.id)'), '/regex must honor scopedRegexMuted');
  assert.ok(slashSrc.includes('resolveActiveTavernJailbreakPreset(loadTavernJailbreakConfig(), jailbreakModelId)'), '/regex must resolve model-linked preset');
  assert.ok(slashSrc.includes('patchCardInPlaceAsync(activeCard.id'), '/bg must use patchCardInPlaceAsync instead of full addCardAsync overwrite');
  assert.ok(slashSrc.includes('const untrackStats = typeof trackAuxController'), '/stats auto must register AbortController with trackAuxController');
  assert.ok(slashSrc.includes('anthropicThinkingBlocks: undefined'), '/addswipe must clear previous swipe metadata on appended swipe');

  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.match(chatSrc, /const startNewConversation[\s\S]{0,350}memoryEpochRef\.current \+= 1;[\s\S]{0,120}requestControllerRef\.current\?\.abort\(\)/,
    'startNewConversation must bump memoryEpochRef BEFORE aborting requestControllerRef');
  assert.ok(chatSrc.includes('draftUpgradeControllerRef.current?.abort()'));
  assert.ok(chatSrc.includes('chapterCollapseControllerRef.current?.abort()'));
  assert.ok(chatSrc.includes('const visibleAfterDepths = useMemo('), 'ST #6455: messageDepth must exclude hiddenFromAi messages');
  assert.ok(chatSrc.includes('isActiveTab && showHeaderMoreMenu'), 'Header more menu portal must be gated by isActiveTab');
  assert.ok(chatSrc.includes('isActiveTab && showMessageFinder'), 'Message finder portal must be gated by isActiveTab');
});

// ============================================================================
// P1 #7: ST #6509 TTS multiline codeblocks before HTML strip & multiline actions/brackets
// ============================================================================
test('Wave 65 P1 #7 (ST #6509): prepareTavernSpeechText strips multiline codeblocks before HTML extraction and strips multiline actions/brackets', () => {
  const voice = loadTsModuleSync('src/core/tavern/tavernVoice.ts');
  const text = '你好。\n```html\n<div>secret code</div>\n```\n*她缓缓抬头\n轻声说道*\n（内心独白\n跨行思考）\n世界。';
  const prepared = voice.prepareTavernSpeechText(text, {
    skipCodeblocks: true,
    ignoreBrackets: true,
    narrateMode: 'dialogues_only',
  });
  assert.ok(!prepared.includes('secret code'), 'Multiline HTML codeblock must be stripped before HTML tag stripping');
  assert.ok(!prepared.includes('缓缓抬头'), 'Multiline asterisk action must be stripped in dialogues_only');
  assert.ok(!prepared.includes('内心独白'), 'Multiline bracketed narration must be stripped when ignoreBrackets is enabled');
  assert.ok(prepared.includes('你好') && prepared.includes('世界'));
});

// ============================================================================
// P1 #8: ST #6481 modelCapabilities max_completion_tokens & Responses API retries + web_search_preview + url_citation
// ============================================================================
test('Wave 65 P1 #8 (ST #6481): modelCapabilities max_completion_tokens & Responses API citations/retries', () => {
  const capSrc = readRepo('src/core/ai/modelCapabilities.ts');
  assert.ok(capSrc.includes('max_completion_tokens: 1024'), 'modelCapabilities must send max_completion_tokens for newer official OpenAI models');

  const llm = loadTsModuleSync('src/core/ai/llmClient.ts');
  const normalized = llm.normalizeOpenAIResponsesMessage({
    output: [
      {
        type: 'message',
        role: 'assistant',
        content: [
          {
            type: 'output_text',
            text: 'Result from search.',
            annotations: [
              { type: 'url_citation', url: 'https://example.org/docs', title: 'Example Docs' },
            ],
          },
        ],
      },
      { type: 'image_generation_call', result: 'iVBORw0KGgo=' },
    ],
  });
  assert.equal(normalized.content, 'Result from search.');
  assert.equal(normalized.citations?.[0]?.url, 'https://example.org/docs');
  assert.equal(normalized.inlineImages?.[0], 'data:image/png;base64,iVBORw0KGgo=');

  const llmSrc = readRepo('src/core/ai/llmClient.ts');
  assert.ok(llmSrc.includes("type: 'web_search_preview'"), 'Responses API must forward web_search_preview when enableWebSearch is enabled');
  assert.ok(llmSrc.includes('isOpenAiReasoningSamplingLocked'), 'OpenAI gpt-5/gpt-6 with active reasoningEffort must suppress temperature/top_p');
});

// ============================================================================
// P1 #9: strict/semi_strict merges mid-chat system->user injections & Chinese names_behavior=1 fallback
// ============================================================================
test('Wave 65 P1 #9: strict post-processing keeps role alternation with names_behavior=1 and Chinese names do not collapse to speaker', () => {
  const jb = loadTsModuleSync('src/core/tavern/tavernJailbreak.ts');

  // 1. Chinese names under names_behavior=1 fall back to content prefix instead of collapsing to name: 'speaker'
  const named = jb.applyNamesBehaviorToMessages(
    [
      { id: 'u1', role: 'user', content: '你好', timestamp: 1 },
      { id: 'a1', role: 'assistant', content: '欢迎', timestamp: 2 },
    ],
    1,
    { char: '林梦瑶', user: '旅人' },
  );
  assert.equal(named[0].name, undefined, 'Pure CJK user name must not become "speaker"');
  assert.equal(named[0].content, '旅人: 你好');
  assert.equal(named[1].name, undefined, 'Pure CJK char name must not become "speaker"');
  assert.equal(named[1].content, '林梦瑶: 欢迎');

  // 2. strict post-processing merges converted mid-chat system injection with adjacent named user message
  const preset = {
    ...jb.createEmptyTavernJailbreakPreset('StrictTest'),
    postProcessing: 'strict',
    namesBehavior: 1,
    entries: [
      { id: 'main', name: 'Main', role: 'system', content: 'SYS', enabled: true, position: 'relative' },
      { id: 'chat_history', name: 'History', role: 'system', content: '', enabled: true, marker: 'chat_history', position: 'relative' },
    ],
  };
  const cfg = { enabled: true, activePresetId: preset.id, presets: [preset] };
  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: 'SYS',
    config: cfg,
    macroContext: { char: 'Alice', user: 'Bob' },
    messages: [
      { id: 'u1', role: 'user', content: 'Hello', timestamp: 1 },
      { id: 'a1', role: 'assistant', content: 'Hi', timestamp: 2 },
      { id: 'u2', role: 'user', content: 'Second', timestamp: 3 },
    ],
    depthEntries: [
      { id: 'author_note_1', role: 'system', content: 'AN_TEXT', depth: 1, order: 10 },
    ],
  });
  for (let i = 1; i < compiled.messages.length; i += 1) {
    assert.notEqual(
      compiled.messages[i].role,
      compiled.messages[i - 1].role,
      `Strict mode must not emit consecutive ${compiled.messages[i].role} messages`,
    );
  }
});

// ============================================================================
// P1 #10: STscript /times does NOT pre-evaluate mutating macros before loop
// ============================================================================
test('Wave 65 P1 #10: STscript /times evaluates loop body exactly N times and 0 times when count is 0', async () => {
  const prevStorage = globalThis.localStorage;
  try {
    installMemoryLocalStorage();
    const slash = loadTsModuleSync('src/core/tavern/tavernSlashCommands.ts');
    let vars = { gold: '0', untouched: 'no' };
    const host = {
      getVariables: () => ({ ...vars }),
      updateVariables: (patch, replace) => { vars = replace ? { ...patch } : { ...vars, ...patch }; },
      notice: () => {},
    };

    await slash.executeTavernSlashScript('/times 3 {: /pass {{addvar::gold::10}} :}', host);
    assert.equal(vars.gold, '30', '/times 3 must execute {{addvar::gold::10}} exactly 3 times (30, not 40)');

    await slash.executeTavernSlashScript('/times 0 {: /pass {{setvar::untouched::yes}} :}', host);
    assert.equal(vars.untouched, 'no', '/times 0 must never evaluate body macros');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// P1 #11: Macros 2.0 {{if}} preserves inline whitespace, compound string+logic & {{if::cond}}
// ============================================================================
test('Wave 65 P1 #11: tavernMacros {{if}} preserves inline spaces, handles compound string+logic &&/|| and {{if::cond}}', () => {
  const macros = loadTsModuleSync('src/core/tavern/tavernMacros.ts');
  const vars = { formal: '1', role: 'mage', hp: '80' };

  assert.equal(
    macros.expandTavernMacros('Hello{{if .formal}} Mr.{{/if}} Alice', { variables: vars }),
    'Hello Mr. Alice',
    'Inline {{if}} must preserve intentional leading/trailing spaces',
  );
  assert.equal(
    macros.expandTavernMacros('{{if .role == "mage" && .hp > 50}}CAST{{else}}WAIT{{/if}}', { variables: vars }),
    'CAST',
    'Compound string equality + numeric comparison with && must evaluate accurately',
  );
  assert.equal(
    macros.expandTavernMacros('{{if::.role == "warrior" || .hp >= 80}}OK{{else}}NO{{/if}}', { variables: vars }),
    'OK',
    '{{if::cond}} colon syntax and || compound condition must work',
  );
});

// ============================================================================
// P1 #12: World Info dropped by @@ignore_on_max_context does not commit macro side-effects
// ============================================================================
test('Wave 65 P1 #12: buildTavernWorldbookInjection isolates macro side-effects when entry is dropped by budget', () => {
  const wb = loadTsModuleSync('src/core/tavern/tavernWorldbooks.ts');
  const book = {
    id: 'wb_budget_iso',
    name: 'IsoBook',
    enabled: true,
    tokenBudget: 10,
    entries: [
      {
        id: 'e_drop',
        name: 'HugeDrop',
        keywords: ['trigger'],
        content: '{{setvar::leaked::YES}}' + '很长很长的背景设定描述正文内容'.repeat(20),
        enabled: true,
        constant: false,
        priority: 100,
        decorators: ['@@ignore_on_max_context'],
      },
    ],
  };
  const vars = { leaked: 'NO' };
  const writes = [];
  const res = wb.buildTavernWorldbookInjection([book], 'trigger', {
    tokenBudget: 10,
    macroContext: {
      variables: vars,
      onVariableChange: (k, v) => { writes.push([k, v]); vars[k] = v; },
    },
  });
  assert.equal((res.droppedMatches?.length || 0) >= 1, true);
  assert.equal(writes.length, 0, 'Dropped entry must NOT trigger onVariableChange');
  assert.equal(vars.leaked, 'NO', 'Dropped entry must NOT mutate variables');
});

// ============================================================================
// P1 #13: isPrivateNetworkHost rejects public IPv6; forbid_external_media blocks 3 more bypasses
// ============================================================================
test('Wave 65 P1 #13: isPrivateNetworkHost rejects public IPv6 & tavernExternalMedia blocks single-quote/paren titles, shortcut refs & SVG <use>', () => {
  const apiUrl = loadTsModuleSync('src/core/apiBaseUrl.ts');
  assert.equal(apiUrl.isPrivateNetworkHost('2606:4700:4700::1111'), false, 'Cloudflare public IPv6 must NOT be private LAN');
  assert.equal(apiUrl.isPrivateNetworkHost('[2001:4860:4860::8888]'), false, 'Google public IPv6 must NOT be private LAN');
  assert.equal(apiUrl.isPrivateNetworkHost('::ffff:8.8.8.8'), false, 'IPv4-mapped public IPv6 must NOT be private LAN');
  assert.equal(apiUrl.isPrivateNetworkHost('::1'), true);
  assert.equal(apiUrl.isPrivateNetworkHost('fd12:3456:789a::1'), true);
  assert.equal(apiUrl.isPrivateNetworkHost('fe80::1'), true);
  assert.equal(apiUrl.isPrivateNetworkHost('::ffff:192.168.1.10'), true);
  assert.equal(apiUrl.isPrivateNetworkHost('ollama'), true, 'Single-label LAN hostname still allowed');

  const media = loadTsModuleSync('src/core/tavern/tavernExternalMedia.ts');
  const sq = media.blockExternalMediaInMarkup("![x](https://evil.example/a.gif 'title')", true);
  assert.equal(sq.blockedCount, 1);
  const paren = media.blockExternalMediaInMarkup('![x](https://evil.example/b.gif (title))', true);
  assert.equal(paren.blockedCount, 1);
  const collapsed = media.blockExternalMediaInMarkup('![trk][]\n\n[trk]: https://evil.example/c.gif', true);
  assert.equal(collapsed.blockedCount, 1);
  const shortcut = media.blockExternalMediaInMarkup('![trk2]\n\n[trk2]: https://evil.example/d.gif', true);
  assert.equal(shortcut.blockedCount, 1);
  const svgUse = media.blockExternalMediaInMarkup('<svg><use href="https://evil.example/sprite.svg#a" /></svg>', true);
  assert.equal(svgUse.blockedCount, 1);
});

// ============================================================================
// P1 #14-#19 & P2 #20: Vector 3000-char alignment, DZMM error parity, Dark theme, Sticky bar, CardStudio dirty, UI confirms & 5-way slimming
// ============================================================================
test('Wave 65 P1 #14-#19 & P2 #20: Vector/DZMM parity, neon dark theme, sticky dirty bar, CardStudio flush, UI guards & 5-way bundle splits', () => {
  const vecSrc = readRepo('src/core/tavern/tavernVectorMemory.ts');
  assert.ok(vecSrc.includes("msg.role === 'assistant' ? immersiveHistoryText(msg.content || '') : String(msg.content || '')"));

  const dzmmSrc = readRepo('src/core/tavern/dzmmApiClient.ts');
  assert.ok(dzmmSrc.includes('LlmStreamInterrupted') && dzmmSrc.includes('(err as any).status = response.status'));

  const apiSrc = readRepo('src/components/tavern/TavernApiTab.tsx');
  assert.ok(apiSrc.includes('bottom-[calc(4.5rem+clamp(0.35rem,env(safe-area-inset-bottom,0px),1.75rem))] z-[35]'));

  const css = readRepo('src/styles/themes.css');
  assert.ok(css.includes('html[data-theme="neon"] .bg-fuchsia-50'));
  assert.ok(css.includes('html[data-theme="neon"] [class*="text-fuchsia-7"]'));
  assert.ok(css.includes('html[data-theme="neon"] .bg-rose-200'));
  assert.ok(css.includes('html[data-theme="neon"] .bg-amber-200'));

  const studioSrc = readRepo('src/components/tavern/TavernCardStudioModal.tsx');
  const cardsSrc = readRepo('src/components/tavern/TavernCardsTab.tsx');
  assert.ok(studioSrc.includes('flushOverrideDraftsRef') && studioSrc.includes('onOverrideDirtyChange'));
  assert.ok(cardsSrc.includes('studioOverrideDirty') && cardsSrc.includes('flushStudioOverrideDraftsRef.current?.()'));

  const visSrc = readRepo('src/components/tavern/TavernVisualToolsModals.tsx');
  assert.ok(visSrc.includes("if (e.key === 'Escape')"));
  assert.ok(visSrc.includes('确定永久删除已选中的'));
  assert.ok(visSrc.includes('确定删除自定义画风预设'));

  const qmSrc = readRepo('src/components/tavern/TavernChatQuickMenuSheet.tsx');
  assert.ok(qmSrc.includes('disabled: props.isLoading || props.impersonating'));
  assert.ok(qmSrc.includes('disabled: props.translateDisabled'));

  // P2 #20 five-way slimming files & vite chunks
  for (const rel of [
    'src/components/tavern/TavernWorkshopWorldModals.tsx',
    'src/components/tavern/TavernWorkshopPlotModals.tsx',
    'src/components/tavern/TavernWorkshopStyleModals.tsx',
    'src/components/tavern/TavernApiAdvancedModelSection.tsx',
    'src/components/tavern/TavernWorldbookEntryEditor.tsx',
    'src/components/tavern/TavernChatModalsHost.tsx',
  ]) {
    assert.ok(fs.existsSync(path.resolve(REPO_ROOT, rel)), `Expected split module: ${rel}`);
  }
  const viteSrc = readRepo('vite.config.ts');
  for (const chunk of ['tavern-generation-config', 'tavern-visual-voice', 'tavern-hardware-bridge', 'tavern-regex-engine']) {
    assert.ok(viteSrc.includes(`'${chunk}'`), `vite.config.ts must define chunk ${chunk}`);
  }
});
