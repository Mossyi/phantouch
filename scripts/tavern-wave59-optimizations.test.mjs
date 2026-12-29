import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const loadBundledModules = async (entries) => {
  const stdin = [
    `// instance_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    ...Object.entries(entries).map(
      ([name, rel]) => `export * as ${name} from ${JSON.stringify(path.resolve(__dirname, rel))};`,
    ),
  ].join('\n');
  const res = await build({
    stdin: { contents: stdin, resolveDir: rootDir, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'silent',
    plugins: [{
      name: 'stub-capacitor',
      setup(b) {
        b.onResolve({ filter: /^@capacitor\// }, (args) => ({ path: args.path, namespace: 'cap-stub' }));
        b.onLoad({ filter: /.*/, namespace: 'cap-stub' }, () => ({
          contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const Share = {};',
          loader: 'js',
        }));
      },
    }],
  });
  const code = res.outputFiles[0].text + `\n// inst_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
};

const readSrc = (relPath) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

// ============================================================================
// #1, #2 & #9: World Info 1.20 persona/three-state filters, tri-state switches, lossless useProbability & wiFormatWrapAll
// ============================================================================
test('Wave 59 #1/#2/#9: World Info 1.20 personaFilter, three-state characterFilter, tri-state switches, useProbability & wiFormatWrapAll', async () => {
  const { wb } = await loadBundledModules({
    wb: '../src/core/tavern/tavernWorldbooks.ts',
  });

  const book = wb.normalizeTavernWorldbook({
    id: 'wb_st120',
    name: 'ST 1.20 规则书',
    enabled: true,
    entries: [
      {
        id: 'e_persona',
        name: '勇者限定',
        keywords: ['圣剑'],
        content: '只有勇者人设能拔出圣剑。',
        enabled: true,
        priority: 100,
        personaFilter: { one_of: ['勇者', '骑士'], excluded: ['魔王'] },
      },
      {
        id: 'e_char_tri',
        name: '三态角色过滤',
        keywords: ['公会'],
        content: '需要同时拥有 RPG 和 幻想 标签，且排除 反派。',
        enabled: true,
        priority: 95,
        characterFilter: {
          required: { tags: ['RPG', '幻想'] },
          excluded: { names: ['反派'] },
        },
      },
      {
        id: 'e_case_override',
        name: '显式关闭区分大小写与整词',
        keywords: ['alpha'],
        content: '即使全局开启，单条显式 false 也应放行。',
        enabled: true,
        priority: 90,
        caseSensitive: false,
        matchWholeWords: false,
      },
      {
        id: 'e_case_global',
        name: '跟随全局大小写',
        keywords: ['Alpha'],
        content: '未设置时跟随全局。',
        enabled: true,
        priority: 85,
      },
      {
        id: 'e_prob_off',
        name: '概率关闭保留百分比',
        keywords: ['宝箱'],
        content: '关闭概率开关后必触发，且原 25% 保留。',
        enabled: true,
        priority: 80,
        probability: 25,
        useProbability: false,
        position: 'in_chat',
        depth: 1,
      },
    ],
  });

  // Verify lossless useProbability preservation
  const probEntry = book.entries.find((e) => e.id === 'e_prob_off');
  assert.equal(probEntry.probability, 25);
  assert.equal(probEntry.useProbability, false);

  // Persona filter positive vs excluded
  const mPersonaHit = wb.matchTavernWorldbooks([book], [{ role: 'user', content: '拔出圣剑' }], {
    scanData: { personaName: '勇者', characterName: '莲', characterTags: [] },
  });
  assert.ok(mPersonaHit.some((m) => m.entry.id === 'e_persona'), 'personaFilter one_of should match 勇者');

  const mPersonaMiss = wb.matchTavernWorldbooks([book], [{ role: 'user', content: '拔出圣剑' }], {
    scanData: { personaName: '魔王', characterName: '莲', characterTags: [] },
  });
  assert.equal(mPersonaMiss.some((m) => m.entry.id === 'e_persona'), false, 'personaFilter excluded should block 魔王');

  // Three-state characterFilter (required AND tags + excluded name)
  const mCharPass = wb.matchTavernWorldbooks([book], [{ role: 'user', content: '去公会' }], {
    scanData: { characterName: '莲', characterTags: ['RPG', '幻想', '恋爱'] },
  });
  assert.ok(mCharPass.some((m) => m.entry.id === 'e_char_tri'), 'characterFilter requiredTags should pass when all tags present');

  const mCharPartial = wb.matchTavernWorldbooks([book], [{ role: 'user', content: '去公会' }], {
    scanData: { characterName: '莲', characterTags: ['RPG'] },
  });
  assert.equal(mCharPartial.some((m) => m.entry.id === 'e_char_tri'), false, 'characterFilter requiredTags must require ALL tags');

  const mCharExcluded = wb.matchTavernWorldbooks([book], [{ role: 'user', content: '去公会' }], {
    scanData: { characterName: '反派', characterTags: ['RPG', '幻想'] },
  });
  assert.equal(mCharExcluded.some((m) => m.entry.id === 'e_char_tri'), false, 'characterFilter excludedNames must block 反派');

  // Tri-state caseSensitive / matchWholeWords override global true -> false
  const mTri = wb.matchTavernWorldbooks([book], [{ role: 'user', content: 'myALPHAword' }], {
    defaultCaseSensitive: true,
    defaultMatchWholeWords: true,
  });
  assert.equal(mTri.some((m) => m.entry.id === 'e_case_override'), true, 'explicit false must override global true');
  assert.equal(mTri.some((m) => m.entry.id === 'e_case_global'), false, 'null must follow global defaultCaseSensitive=true');

  // useProbability: false bypasses RNG failure + wiFormatWrapAll wraps in_chat
  const inj = wb.buildTavernWorldbookInjection([book], [{ role: 'user', content: '打开宝箱' }], undefined, {
    rng: () => 0.99,
    wiFormat: '<wi>{0}</wi>',
    wiFormatWrapAll: true,
  });
  assert.equal(inj.depthEntries.length, 1, 'useProbability=false must trigger even when rng() > probability');
  assert.ok(inj.depthEntries[0].content.startsWith('<wi>') && inj.depthEntries[0].content.endsWith('</wi>'), 'wiFormatWrapAll should wrap depthEntries');

  // Export round-trip preserves personaFilter & useProbability: false
  const exported = wb.exportTavernWorldbook(book);
  const reimported = wb.importTavernWorldbooks(exported)[0];
  assert.deepEqual(reimported.entries.find((e) => e.name === '勇者限定')?.personaFilter?.names, ['勇者', '骑士']);
  assert.equal(reimported.entries.find((e) => e.name === '概率关闭保留百分比')?.useProbability, false);
  assert.equal(reimported.entries.find((e) => e.name === '概率关闭保留百分比')?.probability, 25);
});

// ============================================================================
// #3 & #8A: Macros 2.0 assignment, elseif, nested outlet/time, mesExamplesRaw, {{asset::...}} & /reroll-pick
// ============================================================================
test('Wave 59 #3/#8A: Macros 2.0 shorthand assign, elseif, nested outlet, mesExamplesRaw, {{asset}} & /reroll-pick', async () => {
  const { macros, slash } = await loadBundledModules({
    macros: '../src/core/tavern/tavernMacros.ts',
    slash: '../src/core/tavern/tavernSlashCommands.ts',
  });

  const vars = {};
  const globals = {};
  const out = macros.expandTavernMacros(
    '{{.hp = 10}}{{.hp += 5}}{{$tier = gold}}HP={{.hp}},T={{$tier}},'
    + '{{if .hp == 10}}LOW{{elseif .hp == 15}}MID{{else}}HIGH{{/if}},'
    + '{{.slot = lore_a}}OUT={{outlet::{{.slot}}}},'
    + 'RAW={{mesExamplesRaw}},FMT={{mesExamples}},'
    + 'AST={{asset::hero_cg}},EXT={{hasExtension::MemoryBook}}',
    {
      char: '莲',
      user: '旅人',
      variables: vars,
      globalVariables: globals,
      outlets: { lore_a: '秘境设定' },
      mesExamples: '旅人: 你好',
      mesExamplesRaw: '<START>\n旅人: 你好',
      v3Assets: { hero_cg: 'https://example.com/hero.png' },
      installedExtensions: ['MemoryBook'],
    },
  );
  assert.equal(vars.hp, '15');
  assert.equal(globals.tier, 'gold');
  assert.equal(
    out,
    'HP=15,T=gold,MID,OUT=秘境设定,RAW=<START>\n旅人: 你好,FMT=旅人: 你好,AST=![hero_cg](https://example.com/hero.png),EXT=true',
  );

  // STscript /reroll-pick
  let calledWith = null;
  const res = await slash.executeTavernSlashScript('/reroll-pick seed_wave59', {
    charName: '莲',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    sendMessage: async () => {},
    insertSystemNote: async () => {},
    impersonate: async () => {},
    continueLast: async () => {},
    setHideRecent: () => {},
    notice: () => {},
    rerollPickSeed: (seed) => { calledWith = seed; return seed || 'auto'; },
  });
  assert.equal(res.handled, true);
  assert.equal(calledWith, 'seed_wave59');
  assert.equal(res.pipe, 'seed_wave59');
});

// ============================================================================
// #4 & #8B: Reasoning unification + group-chat fix + autoParse/separator + Persona after_an
// ============================================================================
test('Wave 59 #4/#8B: Unified reasoning back-injection fixes group-chat depth=0 bug, honors autoParse/separator & Persona after_an', async () => {
  const { reasoning, persona } = await loadBundledModules({
    reasoning: '../src/core/tavern/tavernReasoningTemplates.ts',
    persona: '../src/core/tavern/tavernPlayerPresets.ts',
  });

  const unified = reasoning.resolveEffectiveReasoningBackInjectionConfig(
    { reasoningAddToPrompts: true, reasoningMaxAdditions: 2, reasoningSeparator: '\n' },
    { ...reasoning.DEFAULT_TAVERN_REASONING_TEMPLATE_CONFIG, includeInContextDepth: 0 },
  );
  assert.equal(unified.includeInContextDepth, 2, 'must merge generationConfig reasoningMaxAdditions when template depth is 0');
  assert.equal(unified.separator, '\n');

  const injected = reasoning.applyReasoningBackInjectionToMessages(
    [{ role: 'assistant', content: '正片开始', thinking: '先分析局势' }],
    unified,
    'deepseek-r1',
  );
  assert.equal(injected[0].content, '<think>\n先分析局势\n</think>\n正片开始');

  const noAutoParse = reasoning.extractCustomReasoningFromReply('<think>内部推演</think>正文', {
    ...reasoning.DEFAULT_TAVERN_REASONING_TEMPLATE_CONFIG,
    autoParse: false,
  });
  assert.equal(noAutoParse.thinking, '', 'autoParse: false must not strip reasoning tags');
  assert.equal(noAutoParse.cleanedReply, '<think>内部推演</think>正文');

  // Persona after_an
  const personaRes = persona.resolveTavernPlayerPromptInjections({
    identity: '',
    presets: [
      { id: 'p_after_an', name: '暗影行者', description: '', prompt: '擅长潜行', enabled: true, position: 'after_an', createdAt: 1, updatedAt: 1 },
    ],
  });
  assert.ok(personaRes.afterAnContext.includes('暗影行者'), 'after_an persona should route to afterAnContext');
  assert.equal(personaRes.beforeAnContext, '');
});

// ============================================================================
// #5, #6 & #7: Prompt Manager swipe trigger, explicit cache_control + cachingAtDepth, max/xhigh effort & verbosity
// ============================================================================
test('Wave 59 #5/#6/#7: Distinct swipe trigger, explicit cache_control + cachingAtDepth, max/xhigh effort & verbosity round-trip', async () => {
  const { jb, adapters } = await loadBundledModules({
    jb: '../src/core/tavern/tavernJailbreak.ts',
    adapters: '../src/core/ai/nativeProviderAdapters.ts',
  });

  // #5: Distinct swipe trigger vs regenerate + #6 cacheBreakpoint + #7 verbosity round-trip
  const importedRes = jb.importTavernJailbreakJson(
    jb.DEFAULT_TAVERN_JAILBREAK_CONFIG,
    JSON.stringify({
      name: 'ST 1.20 Test Preset',
      verbosity: 'low',
      prompts: [
        { identifier: 'main', name: 'Main', role: 'system', content: 'Base system rule', cache_breakpoint: true },
        { identifier: 'swipe_only', name: 'Swipe Only', role: 'system', content: 'Be more varied on swipe', injection_trigger: ['swipe'] },
        { identifier: 'chatHistory', name: 'Chat History', marker: true },
      ],
      prompt_order: [{
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'swipe_only', enabled: true },
          { identifier: 'chatHistory', enabled: true },
        ],
      }],
    }),
  );
  const imported = importedRes.config.presets.find((p) => p.name === 'ST 1.20 Test Preset');
  assert.ok(imported, 'should import ST 1.20 Test Preset');
  assert.equal(imported.importedSamplers?.verbosity, 'low');
  assert.equal(imported.entries.find((e) => e.id === 'st_main')?.cacheBreakpoint, true);
  assert.deepEqual(imported.entries.find((e) => e.id === 'st_swipe_only')?.triggers, ['swipe']);

  const cfg = { enabled: true, autoMatchByModel: false, applyToCompanion: false, activePresetId: imported.id, presets: [imported] };
  const compiledSwipe = jb.compileTavernJailbreakPayload({
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'hi', timestamp: 1 }],
    config: cfg,
    trigger: 'swipe',
  });
  const compiledRegen = jb.compileTavernJailbreakPayload({
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'hi', timestamp: 1 }],
    config: cfg,
    trigger: 'regenerate',
  });
  const swipeSystemText = [compiledSwipe.systemPrompt, ...compiledSwipe.messages.filter((m) => m.role === 'system').map((m) => m.content)].join('\n');
  const regenSystemText = [compiledRegen.systemPrompt, ...compiledRegen.messages.filter((m) => m.role === 'system').map((m) => m.content)].join('\n');
  assert.ok(swipeSystemText.includes('Be more varied on swipe'), 'swipe trigger must activate on swipe');
  assert.equal(regenSystemText.includes('Be more varied on swipe'), false, 'swipe-only entry must NOT activate on regenerate');

  // #6 & #7: Anthropic explicit cache_control + cachingAtDepth + max/xhigh effort with thinkingBudget
  const anthropicBody = adapters.buildAnthropicMessagesPayload({
    apiKey: 'sk-ant',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-opus-4-7',
    temperature: 0.7,
    maxTokens: 4096,
    enablePromptCache: true,
    promptCacheTtl: '1h',
    cachingAtDepth: 4,
    thinkingBudget: 2048,
    reasoningEffort: 'xhigh',
    messages: [
      { role: 'system', content: 'Stable lorebook prefix', cacheControl: true },
      { role: 'system', content: 'Dynamic tail instructions' },
      { role: 'user', content: 'Turn 1' },
      { role: 'assistant', content: 'Reply 1' },
      { role: 'user', content: 'Turn 2' },
      { role: 'assistant', content: 'Reply 2' },
      { role: 'user', content: 'Turn 3' },
    ],
  }, false);

  assert.equal(anthropicBody.output_config?.effort, 'xhigh', 'Wave 73: Claude Opus 4.7 natively supports output_config.effort = xhigh even with thinkingBudget');
  assert.equal(anthropicBody.thinking?.type, 'adaptive', 'Wave 71: Claude Opus 4.7 requires adaptive thinking rather than budget_tokens');
  assert.ok(Array.isArray(anthropicBody.system) && anthropicBody.system.length === 2, 'explicit system cacheControl should split system blocks');
  assert.deepEqual(anthropicBody.system[0].cache_control, { type: 'ephemeral', ttl: '1h' });

  // Count total cache_control blocks <= 4
  const countCc = (obj) => {
    let n = 0;
    if (Array.isArray(obj.system)) n += obj.system.filter((b) => b.cache_control).length;
    for (const t of obj.messages || []) {
      for (const b of t.content || []) if (b.cache_control) n += 1;
    }
    return n;
  };
  assert.ok(countCc(anthropicBody) <= 4, 'Anthropic cache_control breakpoints must never exceed 4');

  // Gemini 3 maps max/xhigh -> high
  const geminiBody = adapters.buildGeminiGeneratePayload({
    apiKey: 'AIza-test',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3-pro',
    temperature: 0.7,
    maxTokens: 4096,
    reasoningEffort: 'max',
    messages: [{ role: 'user', content: 'hello' }],
  });
  assert.equal(geminiBody.generationConfig?.thinkingConfig?.thinkingLevel, 'high');

  // Export round-trip preserves verbosity and cache_breakpoint
  const exportedJson = JSON.parse(jb.exportPresetAsSillyTavernJson(imported));
  assert.equal(exportedJson.verbosity, 'low');
  assert.equal(exportedJson.prompts.find((p) => p.identifier === 'main')?.cache_breakpoint, true);
});

// ============================================================================
// #10, #11 & #12: UI / Provider Quick Endpoints / Auto Macro Popover / A11y CSS Guards
// ============================================================================
test('Wave 59 #10/#11/#12: UI controls, provider quick-fills, {{ macro trigger & reduced-motion/high-contrast CSS', () => {
  const apiSrc = ((readSrc('src/components/tavern/TavernApiTab.tsx') + '\n' + readSrc('src/components/tavern/TavernApiAdvancedModelSection.tsx')) + '\n' + readSrc('src/components/tavern/TavernApiGenerationSection.tsx'));
  assert.match(apiSrc, /data-testid="st-provider-quick-endpoints"/);
  assert.match(apiSrc, /api\.minimax\.chat\/v1/);
  assert.match(apiSrc, /api\.siliconflow\.com\/v1/);
  assert.match(apiSrc, /value="xhigh"/);
  assert.match(apiSrc, /value="max"/);
  assert.match(apiSrc, /cachingAtDepth/);
  assert.match(apiSrc, /auto_parse/);
  assert.match(apiSrc, /show_hidden/);

  const jbEdSrc = readSrc('src/components/tavern/TavernJailbreakEditor.tsx');
  assert.match(jbEdSrc, /'normal', 'continue', 'regenerate', 'swipe', 'group', 'impersonate', 'quiet'/);
  assert.match(jbEdSrc, /缓存断点/);

  const chatSrc = ((readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  assert.match(chatSrc, /composerMacroForceOpen \|\| input\.includes\('\{\{'\)/);

  const indexCss = readSrc('src/index.css');
  assert.match(indexCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(indexCss, /@media \(prefers-contrast: more\)/);
});
