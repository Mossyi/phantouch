import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const moduleCache = new Map();
const loadTsModule = async (relPath) => {
  const absPath = path.resolve(repoRoot, relPath);
  if (moduleCache.has(absPath)) return moduleCache.get(absPath);
  const src = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: absPath,
  }).outputText;

  const mod = { exports: {} };
  moduleCache.set(absPath, mod.exports);

  const req = (spec) => {
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(absPath), spec);
      const candidates = [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.ts'),
      ];
      const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
      if (found) {
        const rel = path.relative(repoRoot, found);
        return loadTsModuleSync(rel);
      }
    }
    if (spec === '@capacitor/core') return { Capacitor: { isNativePlatform: () => false }, CapacitorHttp: {}, registerPlugin: () => ({}) };
    return {};
  };

  const fn = new Function('require', 'module', 'exports', transpiled);
  fn(req, mod, mod.exports);
  moduleCache.set(absPath, mod.exports);
  return mod.exports;
};

const loadTsModuleSync = (relPath) => {
  const absPath = path.resolve(repoRoot, relPath);
  if (moduleCache.has(absPath)) return moduleCache.get(absPath);
  const src = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: absPath,
  }).outputText;

  const mod = { exports: {} };
  moduleCache.set(absPath, mod.exports);

  const req = (spec) => {
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(absPath), spec);
      const candidates = [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.ts'),
      ];
      const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
      if (found) {
        return loadTsModuleSync(path.relative(repoRoot, found));
      }
    }
    if (spec === '@capacitor/core') return { Capacitor: { isNativePlatform: () => false }, CapacitorHttp: {}, registerPlugin: () => ({}) };
    return {};
  };

  const fn = new Function('require', 'module', 'exports', transpiled);
  fn(req, mod, mod.exports);
  moduleCache.set(absPath, mod.exports);
  return mod.exports;
};

test('Wave 61 #1: llmClient & nativeProviderAdapters reasoningEffort xhigh/max, YAML/dotted customBody, OpenRouter reasoning, Kobold override', async () => {
  const llm = await loadTsModule('src/core/ai/llmClient.ts');
  const adapters = await loadTsModule('src/core/ai/nativeProviderAdapters.ts');

  const normXhigh = llm.normalizeLlmGenerationOptions({ reasoningEffort: 'xhigh', thinkingBudget: 4096 });
  assert.equal(normXhigh.reasoningEffort, 'xhigh');
  const normMax = llm.normalizeLlmGenerationOptions({ reasoningEffort: 'max' });
  assert.equal(normMax.reasoningEffort, 'max');

  // ST 1.20 YAML + dotted-path deep merge
  const yamlParsed = adapters.parseFlexibleJsonOrYamlObject(`
# comment
generationConfig.thinkingConfig.thinkingLevel: high
provider:
  order:
    - Anthropic
    - OpenAI
  allow_fallbacks: false
`);
  assert.equal(yamlParsed['generationConfig.thinkingConfig.thinkingLevel'], 'high');
  assert.deepEqual(yamlParsed.provider, { order: ['Anthropic', 'OpenAI'], allow_fallbacks: false });

  const excludeParsed = adapters.parseFlexibleExcludeList(`
- frequency_penalty
- presence_penalty
# comment
provider.quantizations
`);
  assert.deepEqual(excludeParsed, ['frequency_penalty', 'presence_penalty', 'provider.quantizations']);

  const merged = adapters.mergeCustomBodyOverrides(
    { generationConfig: { temperature: 0.8, maxOutputTokens: 2048 }, model: 'gemini-3-pro' },
    { 'generationConfig.thinkingConfig.thinkingLevel': 'high', model: 'HACKED', '__proto__.polluted': true },
  );
  assert.equal(merged.model, 'gemini-3-pro');
  assert.equal(merged.generationConfig.temperature, 0.8);
  assert.equal(merged.generationConfig.thinkingConfig.thinkingLevel, 'high');
  assert.equal(({}).polluted, undefined);

  // Wave 74: OpenRouter reasoning.effort 与 reasoning.max_tokens 互斥，避免触发 HTTP 400
  const orEffortBody = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'xhigh' }),
    'https://openrouter.ai/api/v1/chat/completions',
  );
  assert.deepEqual(orEffortBody.reasoning, { effort: 'xhigh' });
  const orBudgetBody = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ reasoningEffort: 'xhigh', thinkingBudget: 4096 }),
    'https://openrouter.ai/api/v1/chat/completions',
  );
  assert.deepEqual(orBudgetBody.reasoning, { max_tokens: 4096 });

  // OpenAI official prompt_cache_retention: 24h
  const oaiBody = llm.buildAdvancedOpenAiSamplerBody(
    llm.normalizeLlmGenerationOptions({ enablePromptCache: true, promptCacheTtl: '1h' }),
    'https://api.openai.com/v1/chat/completions',
  );
  assert.equal(oaiBody.prompt_cache_retention, '24h');

  // Kobold customBody overrides standard sampler fields
  const koboldBody = adapters.buildKoboldTextCompletionPayload({
    baseUrl: 'http://localhost:5001',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.7,
    maxTokens: 512,
    customBody: { temperature: 1.25, prompt: 'IGNORED' },
  });
  assert.equal(koboldBody.temperature, 1.25);
  assert.notEqual(koboldBody.prompt, 'IGNORED');

  // Anthropic interleaved-thinking beta header check
  const adaptersSrc = fs.readFileSync(path.resolve(repoRoot, 'src/core/ai/nativeProviderAdapters.ts'), 'utf8');
  assert.match(adaptersSrc, /interleaved-thinking-2025-05-14/);
});

test('Wave 61 #2: Prompt Manager cacheControl preserved on leading system/markers/standard, before_an lands BEFORE author_note, ST export names', async () => {
  const jb = await loadTsModule('src/core/tavern/tavernJailbreak.ts');

  // 1) Marker mode with cacheBreakpoint on char_card + semi_strict + squashSystemMessages
  const preset = {
    id: 'p_cache',
    name: 'Cache Preset',
    enabled: true,
    modelMatch: '',
    modelHint: '',
    postProcessing: 'semi_strict',
    squashSystemMessages: true,
    prependPrefillToReply: false,
    stripTags: [],
    stopStrings: [],
    entries: [
      { id: 'e_sys', name: 'Main', role: 'system', position: 'before_system', content: 'STATIC_MAIN', depth: 0, order: 1, enabled: true },
      { id: 'e_card', name: 'Card', role: 'system', position: 'before_system', content: '', depth: 0, order: 2, enabled: true, marker: 'char_card', cacheBreakpoint: true },
      { id: 'e_dyn', name: 'Dyn', role: 'system', position: 'after_system', content: 'DYNAMIC_TAIL', depth: 0, order: 3, enabled: true },
      { id: 'e_hist', name: 'Hist', role: 'system', position: 'in_chat', content: '', depth: 0, order: 4, enabled: true, marker: 'chat_history' },
    ],
  };
  const cfg = { enabled: true, activePresetId: 'p_cache', presets: [preset] };

  // 2) Messages containing author_note at depth=1 (between m0 and m1)
  const baseMsgs = [
    { id: 'm0', role: 'user', content: 'Turn 0', timestamp: 1 },
    { id: 'author_note_2_1', role: 'system', content: 'AUTHOR_NOTE', timestamp: 2 },
    { id: 'm1', role: 'assistant', content: 'Turn 1', timestamp: 3 },
  ];
  const compiled = jb.compileTavernJailbreakPayload({
    config: cfg,
    baseSystemPrompt: 'CHAR_BODY',
    messages: baseMsgs,
    markerSlots: { char_card: 'CHAR_BODY' },
    depthEntries: [
      { id: 'wb_before_an', role: 'system', content: 'WB_BEFORE_AN', depth: 1, order: 50 },
      { id: 'wb_after_an', role: 'system', content: 'WB_AFTER_AN', depth: 1, order: 200 },
      { id: 'wb_d2', role: 'system', content: 'WB_AT_D2', depth: 2, order: 100 },
    ],
  });

  // Leading system messages must preserve cacheControl breakpoint & NOT merge DYNAMIC_TAIL into cached block
  const cachedSysIdx = compiled.messages.findIndex((m) => m.role === 'system' && m.cacheControl === true);
  assert.ok(cachedSysIdx >= 0, 'Expected leading system message with cacheControl: true');
  assert.ok(compiled.messages[cachedSysIdx].content.includes('CHAR_BODY'));
  assert.ok(!compiled.messages[cachedSysIdx].content.includes('DYNAMIC_TAIL'), 'Dynamic system block must stay AFTER cache breakpoint');

  // Verify before_an < AUTHOR_NOTE < after_an in output text order (note: semi_strict merges adjacent user-converted systems cleanly)
  const fullOrderText = compiled.messages.map((m) => m.content).join('\n---\n');
  const idxD2 = fullOrderText.indexOf('WB_AT_D2');
  const idxT0 = fullOrderText.indexOf('Turn 0');
  const idxBeforeAn = fullOrderText.indexOf('WB_BEFORE_AN');
  const idxAn = fullOrderText.indexOf('AUTHOR_NOTE');
  const idxAfterAn = fullOrderText.indexOf('WB_AFTER_AN');
  const idxT1 = fullOrderText.indexOf('Turn 1');
  assert.ok(idxD2 < idxT0, '@D2 should land before Turn 0 without 1-turn drift from author_note');
  assert.ok(idxBeforeAn < idxAn, 'wb_before_an must appear BEFORE author_note');
  assert.ok(idxAn < idxAfterAn, 'wb_after_an must appear AFTER author_note');
  assert.ok(idxAfterAn < idxT1, 'wb_after_an must appear before Turn 1');

  // Export post_processing uses ST standard names
  const exportedSemi = JSON.parse(jb.exportPresetAsSillyTavernJson(preset));
  assert.equal(exportedSemi.prompt_post_processing, 'semi');
  const exportedSingle = JSON.parse(jb.exportPresetAsSillyTavernJson({ ...preset, postProcessing: 'single_user' }));
  assert.equal(exportedSingle.prompt_post_processing, 'single');
});

test('Wave 61 #3: World Info constant recursion, keep/dont_activate_after_match, ascending slot order, dense vector respect & Data Bank rerank origin isolation', async () => {
  const wb = await loadTsModule('src/core/tavern/tavernWorldbooks.ts');
  const vec = await loadTsModule('src/core/tavern/tavernVectorMemory.ts');

  // 1) Triggered entry feeds macro-expanded text into recursion + ascending order emission (while keeping constant anti-avalanche guard)
  const book = {
    id: 'wb_rec',
    name: 'TestBook',
    enabled: true,
    scanDepth: 4,
    tokenBudget: 2048,
    recursiveScan: true,
    entries: [
      { id: 'c1', name: 'TriggerSeed', keywords: ['starship'], content: 'Seed mentions {{char}} Relic', enabled: true, constant: false, priority: 200, position: 'after_char' },
      { id: 'r1', name: 'RecChild', keywords: ['Alice Relic'], content: 'Child lore unlocked', enabled: true, constant: false, priority: 50, position: 'after_char' },
      { id: 'v1', name: 'VecOnly', keywords: [], content: 'Quantum starship hyperdrive reactor', enabled: true, constant: false, vectorized: true, priority: 80, position: 'after_char' },
    ],
  };
  const inj = wb.buildTavernWorldbookInjection(
    [book],
    [{ role: 'user', content: 'quantum starship hyperdrive reactor' }],
    { char: 'Alice', user: 'Bob' },
    {
      // Dense vector ran and returned empty set -> v1 must NOT be resurrected by 2-gram fallback
      vectorMatchedEntryKeys: new Set(),
      defaultRecursiveScan: true,
    },
  );
  assert.ok(inj.afterCharContext.includes('Child lore unlocked'), 'Triggered entry should feed macro-expanded text into recursion');
  assert.ok(!inj.afterCharContext.includes('Quantum starship'), 'Dense vector rejection must not be overridden by offline 2-gram fallback');
  // Ascending order: priority 50 (RecChild) emitted BEFORE priority 200 (ConstSeed)
  assert.ok(
    inj.afterCharContext.indexOf('Child lore unlocked') < inj.afterCharContext.indexOf('Seed mentions Alice Relic'),
    'Non-@D worldbook slots should emit in ascending order (ST parity)',
  );

  // 2) @@dont_activate_after_match persists even without sticky/cooldown
  const sessKey = `w61_deco_${Date.now()}`;
  const onceBook = {
    id: 'wb_once',
    name: 'OnceBook',
    enabled: true,
    scanDepth: 4,
    tokenBudget: 1024,
    recursiveScan: false,
    entries: [
      { id: 'once1', name: 'OnceEntry', keywords: ['portal'], content: '@@dont_activate_after_match\nThe portal opens once.', enabled: true, constant: false, priority: 100, position: 'after_char' },
    ],
  };
  const turn1 = wb.buildTavernWorldbookInjection([onceBook], [{ role: 'user', content: 'open portal' }], undefined, { sessionKey: sessKey, commitTimingState: true });
  assert.ok(turn1.afterCharContext.includes('The portal opens once.'));
  const turn2 = wb.buildTavernWorldbookInjection(
    [onceBook],
    [{ role: 'user', content: 'open portal' }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'open portal again' }],
    undefined,
    { sessionKey: sessKey, commitTimingState: true },
  );
  assert.equal(turn2.afterCharContext, '', '@@dont_activate_after_match must persist activation even without sticky/cooldown');

  // 3) Group participantCardIds in collectWorldbookVectorCandidates
  const cands = vec.collectWorldbookVectorCandidates(
    { id: 'card_a', name: 'A' },
    [{ id: 'b_companion', name: 'CompBook', enabled: true, boundCardIds: ['card_b'], scanDepth: 4, tokenBudget: 512, recursiveScan: false, entries: [{ id: 'e1', name: 'E1', keywords: [], content: 'Companion secret', enabled: true, constant: false, vectorized: true, priority: 100 }], createdAt: 1, updatedAt: 1 }],
    { participantCardIds: ['card_a', 'card_b'] },
  );
  assert.equal(cands.length, 1);

  // 4) Data Bank cross-origin rerank key isolation check
  const dbSrc = fs.readFileSync(path.resolve(repoRoot, 'src/core/tavern/tavernDataBank.ts'), 'utf8');
  assert.match(dbSrc, /sameOriginAsEmbed/);
});

test('Wave 61 #4: Macros 2.0 backslash off-by-2 fix, charFirstMessage::N, nested timeDiff, Regex trimStrings macro, QR contextSets, /genraw args & JSONL reasoning_duration', async () => {
  const macros = await loadTsModule('src/core/tavern/tavernMacros.ts');
  const regex = await loadTsModule('src/core/tavern/tavernRegexScripts.ts');
  const qr = await loadTsModule('src/core/tavern/tavernQuickReplies.ts');
  const slash = await loadTsModule('src/core/tavern/tavernSlashCommands.ts');
  const jsonl = await loadTsModule('src/core/tavern/tavernJsonl.ts');

  // 1) Backslash escaping short macros (\{{a}}, \{{.x}}, \{{if}})
  const escOut = macros.expandTavernMacros('\\{{a}} \\{{.x}} \\{{char}} {{char}}', { char: 'Lian', user: 'Hero', variables: { x: '99' } });
  assert.equal(escOut, '{{a}} {{.x}} {{char}} Lian');

  // 2) Indexed greetings, source, personaName, wiBefore, wiAfter, nested timeDiff, multiline if dedent
  const macroOut = macros.expandTavernMacros(
    '{{charFirstMessage::0}}|{{greeting::1}}|{{source}}|{{personaName}}|{{wiBefore}}|{{wiAfter}}|{{setvar::t1::10:00}}{{setvar::t2::10:15}}{{timeDiff::{{getvar::t1}}::{{getvar::t2}}}}',
    {
      char: 'Lian',
      user: 'Hero',
      charFirstMessage: 'First',
      alternateGreetings: ['AltOne', 'AltTwo'],
      source: 'anthropic',
      personaName: 'ShadowKnight',
      wiBefore: 'WIB',
      wiAfter: 'WIA',
      variables: {},
    },
  );
  assert.ok(macroOut.startsWith('First|AltOne|anthropic|ShadowKnight|WIB|WIA|'));
  assert.ok(macroOut.includes('15'), `Expected nested timeDiff 15 minutes, got: ${macroOut}`);

  const dedentOut = macros.expandTavernMacros('{{if 1 == 1}}\n    line1\n      line2\n{{/if}}', { char: 'A', user: 'B' });
  assert.equal(dedentOut, 'line1\n  line2');

  // 3) Regex trimStrings macro expansion & mode: 'all'
  const regexOut = regex.applyStRegexScripts(
    'Hello [Lian: Secret]',
    [{
      id: 'r1',
      scriptName: 'CleanChar',
      findRegex: '/\\[([^\\]]+)\\]/g',
      replaceString: '($1)',
      trimStrings: ['{{char}}: '],
      placement: [3],
      disabled: false,
      markdownOnly: true,
      promptOnly: false,
      substituteRegex: 0,
    }],
    { placement: 'slash_command', mode: 'all', macroContext: { char: 'Lian', user: 'Hero' } },
  );
  assert.equal(regexOut, 'Hello (Secret)');

  // 4) QR native ST contextList [{ set, isChained }]
  const normQr = qr.normalizeQuickReplyItem({
    label: 'Submenu',
    message: '',
    contextList: [{ set: 'CombatSet', isChained: true }],
  });
  assert.ok(normQr);
  assert.deepEqual(normQr.contextSets, [{ set: 'CombatSet', isChained: true }]);
  const exportedQr = JSON.parse(qr.exportSillyTavernQuickReplyJson({
    id: 's1',
    name: 'MainSet',
    enabled: true,
    items: [normQr],
    updatedAt: 1,
  }));
  assert.deepEqual(exportedQr.qrList[0].contextList, [{ set: 'CombatSet', isChained: true }]);

  // 5) /genraw parses named args and passes raw: true
  let capturedGen = null;
  await slash.executeTavernSlashScript('/genraw system="Be brief" prefill="Answer:" length=128 stop="END" Summarize this', {
    charName: 'Lian',
    userName: 'Hero',
    getVariables: () => ({}),
    updateVariables: () => {},
    flushVariables: () => {},
    notice: () => {},
    sendMessage: async () => {},
    insertSystemNote: () => {},
    impersonate: async () => {},
    continueLast: async () => {},
    setHideRecent: () => {},
    generateQuiet: async (prompt, opts) => {
      capturedGen = { prompt, opts };
      return 'OK';
    },
  });
  assert.equal(capturedGen.prompt, 'Summarize this');
  assert.equal(capturedGen.opts.raw, true);
  assert.equal(capturedGen.opts.system, 'Be brief');
  assert.equal(capturedGen.opts.prefill, 'Answer:');
  assert.equal(capturedGen.opts.length, 128);
  assert.deepEqual(capturedGen.opts.stop, ['END']);

  // 6) JSONL round-trip extra.reasoning_duration
  const serialized = jsonl.exportSillyTavernJsonl(
    { name: 'Lian' },
    'Hero',
    [{
      id: 'm1',
      role: 'assistant',
      content: 'Hi',
      thinking: 'Hmm',
      thinkingDurationMs: 4200,
      candidateReplies: ['Hi', 'Hey'],
      activeCandidateIndex: 0,
      swipeInfo: [{ thinking: 'Hmm', thinkingDurationMs: 4200 }, { thinking: 'Hmm2', thinkingDurationMs: 1800 }],
      timestamp: 1700000000000,
    }],
  );
  assert.ok(serialized.includes('"reasoning_duration":4200'));
  assert.ok(serialized.includes('"reasoning_duration":1800'));
  const reimported = jsonl.parseSillyTavernJsonl(serialized);
  assert.equal(reimported.messages[0].thinkingDurationMs, 4200);
  assert.equal(reimported.messages[0].swipeInfo[1].thinkingDurationMs, 1800);
});

test('Wave 61 #5: Static wiring & performance invariants across TavernMessageItem, TavernWorldbookManager, TavernChatTab, TavernJailbreakEditor', () => {
  const msgItemSrc = fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  assert.ok(!msgItemSrc.includes('loadTavernReasoningTemplateConfig'), 'TavernMessageItem must not read localStorage in render');
  assert.ok(msgItemSrc.includes('showHiddenReasoning'), 'TavernMessageItem must accept memoized showHiddenReasoning prop');

  const wbMgrSrc = (fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernWorldbookEntryEditor.tsx'), 'utf8'));
  assert.ok(!wbMgrSrc.includes('defaultChecked={genCfg.worldbookWiFormatWrapAll'), 'Wave 60 worldbook flags must be controlled');
  assert.ok(wbMgrSrc.includes('entryDraft.characterFilter?.requiredNames'), 'characterFilter requiredNames UI must exist');
  assert.ok(wbMgrSrc.includes('entryDraft.personaFilter?.requiredNames'), 'personaFilter requiredNames UI must exist');

  const jbEdSrc = fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernJailbreakEditor.tsx'), 'utf8');
  assert.ok(jbEdSrc.includes('verbosity, customBody, promptCacheTtl'), 'handleSyncImportedSamplers must sync Wave 59/60 sampler fields');

  const chatSrc = (fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  assert.ok(chatSrc.includes("generationTrigger: 'regenerate'"), 'Regenerate must forward generationTrigger');
  assert.ok(chatSrc.includes('resolveSceneVectorizedWorldbookKeys'), 'Group/Regen/Continue must wire Vectorized World Info');
  assert.ok(chatSrc.includes('skippedNonEditAiRuleKeys'), 'Edit must preserve runOnEdit=false skip keys');
  assert.ok(chatSrc.includes('showHiddenReasoning={showHiddenReasoning}'), 'ChatTab must pass memoized showHiddenReasoning prop');
});
