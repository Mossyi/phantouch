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
// P0 #1: SignInCodeEngine export redaction — preserve logitBias token & global vars,
//        redact sensitive customHeaders & aux rememberApiKey/apiKey
// ============================================================================
test('Wave 64 P0 #1: SignInCodeEngine preserves logitBias token & global vars while redacting customHeaders & aux secrets', () => {
  const prevStorage = globalThis.localStorage;
  try {
    installMemoryLocalStorage();
    const { SignInCodeEngine } = loadTsModuleSync('src/core/tavern/signInCodeEngine.ts');

    globalThis.localStorage.setItem('ycy_tavern_generation_config', JSON.stringify({
      temperature: 0.9,
      logitBiasEntries: [
        { token: 'certainly', weight: -5 },
        { token: '12345', weight: 2.5 },
      ],
      customHeaders: {
        Authorization: 'Bearer sk-secret-header',
        'X-Api-Key': 'secret-x-api-key',
        'X-Custom-App': 'YCY-Tavern',
      },
    }));
    globalThis.localStorage.setItem('ycy_tavern_global_vars_v1', JSON.stringify({
      gold_token: '500',
      secret_door: 'open',
    }));
    globalThis.localStorage.setItem('ycy_tavern_custom_tts_v1', JSON.stringify({
      provider: 'openai',
      apiKey: 'sk-tts-secret',
      rememberApiKey: true,
    }));
    globalThis.localStorage.setItem('ycy_tavern_translation_config_v1', JSON.stringify({
      enabled: true,
      apiKey: 'sk-trans-secret',
      rememberApiKey: true,
    }));
    globalThis.localStorage.setItem('ycy_tavern_stt_config_v1', JSON.stringify({
      apiKey: 'sk-stt-secret',
      rememberApiKey: true,
    }));
    globalThis.localStorage.setItem('ycy_tavern_caption_config_v1', JSON.stringify({
      apiKey: 'sk-cap-secret',
      rememberApiKey: true,
    }));

    const { jsonStr } = SignInCodeEngine.generateSignInCode();
    const parsed = JSON.parse(jsonStr);
    assert.ok(parsed && parsed.snapshot, 'generateSignInCode must return JSON backup payload');
    const data = parsed.snapshot;
    const unpack = (v) => (v && typeof v === 'object' && v.__ycyStorageFormat === 'json' ? v.value : (typeof v === 'string' ? JSON.parse(v) : v));

    const gen = unpack(data.ycy_tavern_generation_config);
    assert.deepEqual(gen.logitBiasEntries, [
      { token: 'certainly', weight: -5 },
      { token: '12345', weight: 2.5 },
    ], 'Custom Logit Bias token entries must NOT be redacted');
    assert.equal(gen.customHeaders.Authorization, '', 'Authorization customHeader must be redacted');
    assert.equal(gen.customHeaders['X-Api-Key'], '', 'X-Api-Key customHeader must be redacted');
    assert.equal(gen.customHeaders['X-Custom-App'], 'YCY-Tavern', 'Benign customHeaders must be kept');

    const gvars = unpack(data.ycy_tavern_global_vars_v1);
    assert.equal(gvars.gold_token, '500', 'Global variables with token/secret names must be preserved');
    assert.equal(gvars.secret_door, 'open');

    for (const k of [
      'ycy_tavern_custom_tts_v1',
      'ycy_tavern_translation_config_v1',
      'ycy_tavern_stt_config_v1',
      'ycy_tavern_caption_config_v1',
    ]) {
      const cfg = unpack(data[k]);
      assert.equal(cfg.apiKey, '', `${k} apiKey must be cleared`);
      assert.equal(cfg.rememberApiKey, false, `${k} rememberApiKey must be reset to false`);
    }
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// P0 #2: forbid_external_media blocks HTML entities, <url>, ref-style MD, <feimage>/<input>/<track>
// ============================================================================
test('Wave 64 P0 #2: tavernExternalMedia blocks HTML entity URLs, CommonMark <url>, reference MD images & feImage/input/track', () => {
  const media = loadTsModuleSync('src/core/tavern/tavernExternalMedia.ts');

  assert.equal(media.isRemoteExternalMediaUrl('&#x68;ttps://evil.example/a.png'), true);
  assert.equal(media.isRemoteExternalMediaUrl('https&colon;//evil.example/b.png'), true);
  assert.equal(media.isRemoteExternalMediaUrl('<https://evil.example/c.png>'), true);

  const angleMd = media.blockExternalMediaInMarkup('Look ![pic](<https://evil.example/x.png> "t") now', true);
  assert.equal(angleMd.blockedCount, 1);
  assert.ok(!angleMd.content.includes('evil.example'));

  const refMd = media.blockExternalMediaInMarkup('![badge][tracker]\n\n[tracker]: https://evil.example/pixel.gif', true);
  assert.ok(refMd.blockedCount >= 1);
  assert.ok(!refMd.content.includes('evil.example'));

  const html = media.blockExternalMediaInMarkup(
    '<svg><feImage href="https://evil.example/f.png"/></svg>'
    + '<input type="image" src="https://evil.example/btn.png" />'
    + '<track src="https://evil.example/sub.vtt" />'
    + '<img src="&#x68;ttps://evil.example/ent.jpg" />',
    true,
  );
  assert.ok(html.blockedCount >= 4, `Expected >=4 blocked HTML payloads, got ${html.blockedCount}`);
  assert.ok(!html.content.includes('evil.example'));
});

// ============================================================================
// P0 #3: TavernJailbreakEditor unmount must not force-save confirmed discard
// ============================================================================
test('Wave 64 P0 #3: TavernJailbreakEditor honors discardOnUnmountRef on confirmed discard', () => {
  const jbSrc = readRepo('src/components/tavern/TavernJailbreakEditor.tsx');
  assert.ok(jbSrc.includes('discardOnUnmountRef'), 'TavernJailbreakEditor must wire discardOnUnmountRef');
  assert.ok(jbSrc.includes('discardOnUnmountRef.current = true'), 'Confirmed discard must set discardOnUnmountRef');
  assert.ok(jbSrc.includes('if (dirtyRef.current && !discardOnUnmountRef?.current)'), 'Unmount cleanup must skip flush when discard confirmed');
});

// ============================================================================
// P1 #4: syncCardEmbeddedWorldbook preserves tri-state null, useProbability:false & personaFilter
// ============================================================================
test('Wave 64 P1 #4: syncCardEmbeddedWorldbook preserves ST tri-state null, useProbability:false and personaFilter', () => {
  const prevStorage = globalThis.localStorage;
  try {
    installMemoryLocalStorage();
    const wb = loadTsModuleSync('src/core/tavern/tavernWorldbooks.ts');
    const card = {
      id: 'card_wb_tri',
      name: 'TriState Card',
      worldBookName: 'Embedded Tri',
      worldBookEntries: [
        {
          id: 'e1',
          name: 'Inherited',
          keywords: ['sword'],
          content: 'Blade lore',
          enabled: true,
          caseSensitive: null,
          matchWholeWords: null,
          useGroupScoring: null,
          useProbability: false,
          probability: 50,
          personaFilter: { names: ['Knight'], isExclude: false },
        },
      ],
    };
    const res = wb.syncCardEmbeddedWorldbook(card);
    assert.ok(res.book, 'syncCardEmbeddedWorldbook must create a worldbook');
    const entry = res.book.entries[0];
    assert.equal(entry.caseSensitive == null, true, 'tri-state inherit caseSensitive must be preserved');
    assert.equal(entry.matchWholeWords == null, true, 'tri-state inherit matchWholeWords must be preserved');
    assert.equal(entry.useGroupScoring == null, true, 'tri-state inherit useGroupScoring must be preserved');
    assert.equal(entry.useProbability, false, 'useProbability:false must be preserved');
    assert.deepEqual(entry.personaFilter?.names, ['Knight'], 'personaFilter must be preserved');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// P1 #5: Vector rerank preserves strict rerank winner ordering & 3000-char summary hash alignment
// ============================================================================
test('Wave 64 P1 #5: tavernVectorMemory rerank strict ordering and 3000-char summary hash alignment', () => {
  const vecSrc = readRepo('src/core/tavern/tavernVectorMemory.ts');
  assert.match(vecSrc, /scored = reranked[\s\S]{0,160}const item = topPool\[r\.index\]/,
    'matchWorldbookEntriesByVectorAsync must map strictly from reranked results');
  const hashMatches = vecSrc.match(/slice\(0,\s*3_000\)/g) || [];
  assert.ok(hashMatches.length >= 2, 'Both recall and batch vectorization must slice raw summary text to 3_000 before hashing');
});

// ============================================================================
// P1 #6: STscript interpolateStepText persists variable mutations, honors allowDeviceTime,
//        and isolates standalone {: /return :} closures
// ============================================================================
test('Wave 64 P1 #6: STscript macro side-effects persist, allowDeviceTime gates device time, and standalone closure /return is isolated', async () => {
  const prevStorage = globalThis.localStorage;
  try {
    installMemoryLocalStorage();
    const slash = loadTsModuleSync('src/core/tavern/tavernSlashCommands.ts');
    let vars = { hp: '10' };
    const notices = [];
    const host = {
      getVariables: () => ({ ...vars }),
      updateVariables: (next) => { vars = { ...next }; },
      notice: (msg) => { notices.push(String(msg)); },
      allowDeviceTime: false,
    };

    // 1. Macro setvar inside command argument persists via onVariableChange
    const r1 = await slash.executeTavernSlashScript('/echo {{setvar::hp::42}}{{getvar::hp}}', host);
    assert.equal(r1.handled, true);
    assert.equal(vars.hp, '42', 'Variable mutation inside interpolated command argument must persist');

    // 2. Standalone closure {: /return ... :} isolates local scope & does not abort outer script
    notices.length = 0;
    const r2 = await slash.executeTavernSlashScript('/pass init | {: /let tmp=inner | /return early :} | /echo outer-still-runs', host);
    assert.equal(r2.handled, true);
    assert.ok(
      notices.some((m) => m.includes('outer-still-runs')) || String(r2.output || '').includes('outer-still-runs'),
      'Outer pipeline must continue after standalone closure /return',
    );
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

// ============================================================================
// P1 #7: RisuAI .risum official RPack decode table, `/` regex flag guard & deep clone card
// ============================================================================
test('Wave 64 P1 #7: parseRisumModule decodes official RPack table, slash regex checks flags, and card clones are deep', () => {
  const parserSrc = readRepo('src/core/tavern/tavernCardParser.ts');
  assert.ok(parserSrc.includes('RISU_RPACK_DECODE'), 'tavernCardParser must embed official RisuAI RPack decode table');
  assert.ok(parserSrc.includes('/^\\/[\\s\\S]+\\/[gimsuy]*$/'), 'Regex slash delimiter check must enforce valid JS regex flags');

  const parser = loadTsModuleSync('src/core/tavern/tavernCardParser.ts');
  const writer = loadTsModuleSync('src/core/tavern/tavernCardWriter.ts');
  const orig = {
    id: 'card_orig',
    name: 'Orig',
    tags: ['a'],
    alternateGreetings: ['Hi 1'],
    groupOnlyGreetings: ['Grp 1'],
    galleryImages: ['data:image/png;base64,AA'],
    expressions: { happy: 'data:image/png;base64,BB' },
    v3Assets: { main: 'data:image/png;base64,CC' },
    worldBookEntries: [{ id: 'e1', name: 'E1', keywords: ['k1'], content: 'c1', enabled: true }],
    regexScripts: [{ id: 'r1', scriptName: 'S1', findRegex: '/foo/g', replaceString: 'bar', placement: [2] }],
  };
  const cloned = parser.cloneTavernCharacterCard(orig);
  cloned.v3Assets.main = 'mutated';
  cloned.worldBookEntries[0].keywords.push('k2');
  cloned.regexScripts[0].placement.push(1);

  assert.equal(orig.v3Assets.main, 'data:image/png;base64,CC', 'cloneTavernCharacterCard must deep-clone v3Assets');
  assert.deepEqual(orig.worldBookEntries[0].keywords, ['k1'], 'cloneTavernCharacterCard must deep-clone worldBookEntries');
  assert.deepEqual(orig.regexScripts[0].placement, [2], 'cloneTavernCharacterCard must deep-clone regexScripts');

  const forked = writer.forkTavernCardVariant(orig, 'Alt');
  forked.worldBookEntries[0].keywords.push('k3');
  forked.v3Assets.main = 'forked-asset';
  assert.deepEqual(orig.worldBookEntries[0].keywords, ['k1'], 'forkTavernCardVariant must deep-clone worldBookEntries');
  assert.equal(orig.v3Assets.main, 'data:image/png;base64,CC', 'forkTavernCardVariant must deep-clone v3Assets');
});

// ============================================================================
// P1 #8: Disabled-jailbreak depth injection uses resolveDepthTargetIndex
// ============================================================================
test('Wave 64 P1 #8: disabled-jailbreak compileTavernJailbreakPayload uses resolveDepthTargetIndex for depth & order placement', () => {
  const jb = loadTsModuleSync('src/core/tavern/tavernJailbreak.ts');
  const disabledConfig = { ...jb.DEFAULT_TAVERN_JAILBREAK_CONFIG, enabled: false };
  const msgs = [
    { role: 'system', content: 'SYS' },
    { role: 'user', content: 'U1' },
    { role: 'assistant', content: 'A1' },
    { role: 'user', content: 'U2' },
  ];
  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: 'SYS',
    messages: msgs,
    config: disabledConfig,
    depthEntries: [
      { id: 'an_entry', role: 'system', content: 'AUTHOR_NOTE', depth: 1, order: 10 },
      { id: 'before_an_entry', role: 'system', content: 'BEFORE_AN', depth: 1, order: 5 },
    ],
  });
  const anIdx = compiled.messages.findIndex((m) => m.content === 'AUTHOR_NOTE');
  const beforeAnIdx = compiled.messages.findIndex((m) => m.content === 'BEFORE_AN');
  assert.ok(anIdx > 0 && beforeAnIdx > 0, 'Both depth entries must be injected even when jailbreak is disabled');
  assert.ok(beforeAnIdx < anIdx, 'Lower-order entry at same depth must sort before higher-order entry');
});

// ============================================================================
// P1 #9: Macros nested getvar::a.b::0 & post-outlet global variable flush
// ============================================================================
test('Wave 64 P1 #9: tavernMacros supports nested getvar::a.b::0 and flushes global writes during post-outlet pass', () => {
  const macros = loadTsModuleSync('src/core/tavern/tavernMacros.ts');
  const locals = { player: JSON.stringify({ inv: ['sword', 'shield'] }) };
  const globals = { world: JSON.stringify({ items: ['gem', 'ring'] }) };

  const out = macros.expandTavernMacros(
    '{{getvar::player.inv::0}}|{{getvar::player.inv::1}}|{{getglobalvar::world.items::1}}',
    { variables: locals, globalVariables: globals },
  );
  assert.equal(out, 'sword|shield|ring');

  const writtenGlobals = {};
  const out2 = macros.expandTavernMacros('{{outlet::late}}', {
    variables: {},
    globalVariables: { flag: '0' },
    outlets: { late: '{{setglobalvar::flag::1}}done' },
    onGlobalVariableChange: (k, v) => { writtenGlobals[k] = v; },
  });
  assert.equal(out2, 'done');
  assert.equal(writtenGlobals.flag, '1', 'Global variable write inside expanded outlet must trigger onGlobalVariableChange');
});

// ============================================================================
// P1 #10: LLM client & nativeProviderAdapters hardening
// ============================================================================
test('Wave 64 P1 #10: nativeProviderAdapters blocks dotted protectedKeys & case-insensitive anthropic-beta; llmClient Responses & OpenRouter streaming fixes', async () => {
  const adapters = loadTsModuleSync('src/core/ai/nativeProviderAdapters.ts');

  const merged = adapters.mergeCustomBodyOverrides(
    { model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }] },
    { 'messages.0.role': 'system', 'model.override': 'evil', temperature: 0.5 },
  );
  assert.equal(merged.messages[0].role, 'user', 'Dotted path into protected key messages must be blocked');
  assert.equal(merged.model, 'gpt-4o', 'Dotted path into protected key model must be blocked');
  assert.equal(merged.temperature, 0.5);

  const clientSrc = readRepo('src/core/ai/llmClient.ts');
  assert.ok(clientSrc.includes("type: 'input_file'"), 'Responses API converter must map file parts to input_file');
  assert.ok(clientSrc.includes("type: 'input_audio'"), 'Responses API converter must map audio parts to input_audio');
  assert.ok(clientSrc.includes('delta.reasoning_details'), 'Streaming chat loop must process OpenRouter delta.reasoning_details');
  assert.ok(clientSrc.includes('preservedReply'), 'OpenAI tool loop maxIterations must gracefully preserve partial reply');
  assert.ok(clientSrc.includes('isArkPlanResponses'), 'Responses API must keep omitting temperature/top_p on Ark Plan while forwarding on standard endpoints');

  const adapterSrc = readRepo('src/core/ai/nativeProviderAdapters.ts');
  assert.match(adapterSrc, /toLowerCase\(\)\s*===\s*'anthropic-beta'/, 'Anthropic beta header lookup must be case-insensitive');
});

// ============================================================================
// P1 #11: Sync echo async suppression & per-item mergeByUpdatedAt
// ============================================================================
test('Wave 64 P1 #11: runWithoutSyncEchoAsync and remote sync per-item updatedAt merge', async () => {
  const events = loadTsModuleSync('src/core/tavern/tavernSyncEvents.ts');
  assert.equal(typeof events.runWithoutSyncEchoAsync, 'function');
  let insideFlag = false;
  const val = await events.runWithoutSyncEchoAsync(async () => {
    await Promise.resolve();
    insideFlag = events.isSuppressingSyncEcho();
    return 123;
  });
  assert.equal(val, 123);
  assert.equal(insideFlag, true);
  assert.equal(events.isSuppressingSyncEcho(), false);

  const syncSrc = readRepo('src/core/tavern/tavernRemoteSync.ts');
  assert.ok(syncSrc.includes('mergeItemsByUpdatedAt'), 'tavernRemoteSync must merge presets/QR/regex/scenes/databank by updatedAt');
  assert.ok(syncSrc.includes('runWithoutSyncEchoAsync'), 'tavernRemoteSync restore must suppress echo asynchronously');
});

// ============================================================================
// P1 #12-#16: Dark theme neon overrides, DelimitedListInput no-op blur, ApiTab/CardStudio/ChatTab fixes
// ============================================================================
test('Wave 64 P1 #12-#16: Midnight Neon CSS contrast, DelimitedListInput dirtyRef, ApiTab drafts/toggles, CardStudio & ChatTab runtime fixes', () => {
  const css = readRepo('src/styles/themes.css');
  assert.ok(css.includes('html[data-theme="neon"] .bg-violet-50'), 'themes.css must provide neon dark contrast for pastel surfaces');
  assert.ok(css.includes('html[data-theme="neon"] [class*="text-indigo-7"]'), 'themes.css must provide neon dark contrast for dark text accents');

  const delimSrc = readRepo('src/components/tavern/DelimitedListInput.tsx');
  assert.ok(delimSrc.includes('dirtyRef') && delimSrc.includes('arraysEqual'), 'DelimitedListInput must guard against no-op blur commits');

  const apiGenSrc = readRepo('src/components/tavern/TavernApiGenerationSection.tsx') + '\n' + readRepo('src/components/tavern/TavernApiGenWorldInfoAndGuardPanel.tsx');
  const apiAppSrc = readRepo('src/components/tavern/TavernApiAppearanceSection.tsx');
  const apiImgSrc = readRepo('src/components/tavern/TavernApiImageSection.tsx');
  assert.ok(apiGenSrc.includes('reasoningSeparator'), 'TavernApiGenerationSection must expose reasoningSeparator editor');
  assert.ok(apiGenSrc.includes('restoreUserInput'), 'TavernApiGenerationSection must expose restoreUserInput opt-in toggle');
  assert.ok(apiAppSrc.includes('ttsSkipBrackets'), 'TTS bracket toggle must unify legacy ttsSkipBrackets');
  assert.ok(apiImgSrc.includes('volcengine_plan'), 'Image section must hide SiliconFlow quick-pick chips for volcengine_plan');

  const studioSrc = readRepo('src/components/tavern/TavernCardStudioModal.tsx');
  assert.equal(/^import\s+.*(DZMMApiClient|LLMClient|TTSManager)/m.test(studioSrc), false,
    'TavernCardStudioModal must dynamically import LLM/DZMM/TTS clients');
  assert.ok(studioSrc.includes('onForkStudioCard'), 'TavernCardStudioModal must wire onForkStudioCard baseline reset');

  const chatSrc = (readRepo('src/components/tavern/TavernChatTab.tsx') + '\n' + readRepo('src/components/tavern/TavernChatModalsHost.tsx'));
  const slashExecSrc = readRepo('src/components/tavern/tavernSlashExecutor.ts');
  const qrBarSrc = readRepo('src/components/tavern/TavernQuickReplyBar.tsx');
  const msgSrc = readRepo('src/components/tavern/TavernMessageItem.tsx');
  assert.ok(chatSrc.includes('restoreUserInput === true'), 'TavernChatTab must honor opt-in restoreUserInput on error/abort');
  assert.ok(slashExecSrc.includes('setExternalConfigVersion'), '/regex-toggle must trigger external config refresh');
  assert.ok(slashExecSrc.includes('trackAuxController'), '/tracker auto must register AbortController with trackAuxController');
  assert.ok(qrBarSrc.includes('openParent.preventAutoExecute'), 'TavernQuickReplyBar child menus must inherit parent preventAutoExecute');
  assert.ok(msgSrc.includes('prev.messageSpeaker.expressions !== next.messageSpeaker.expressions'), 'TavernMessageItem memo must compare messageSpeaker.expressions');
});

// ============================================================================
// P2 #17: Five-way bundle slimming architecture & chunk boundaries
// ============================================================================
test('Wave 64 P2 #17: Five-way lazy bundle split files and Vite 4-domain tools chunks', () => {
  for (const rel of [
    'src/core/tavern/tavernSlashCatalog.ts',
    'src/components/tavern/TavernChatAnalysisModals.tsx',
    'src/components/tavern/TavernVisualToolsModals.tsx',
    'src/components/tavern/TavernReferenceModals.tsx',
    'src/components/tavern/TavernWorldbookToolsPanels.tsx',
  ]) {
    assert.ok(fs.existsSync(path.resolve(REPO_ROOT, rel)), `Expected split module to exist: ${rel}`);
  }

  const viteSrc = readRepo('vite.config.ts');
  for (const chunkName of [
    'tavern-slash-catalog',
    'tavern-tools-settings',
    'tavern-tools-worldbook',
    'tavern-tools-cards',
    'tavern-tools-chat',
  ]) {
    assert.ok(viteSrc.includes(`'${chunkName}'`), `vite.config.ts must define chunk ${chunkName}`);
  }

  const chatSrc = (readRepo('src/components/tavern/TavernChatTab.tsx') + '\n' + readRepo('src/components/tavern/TavernChatModalsHost.tsx'));
  assert.ok(chatSrc.includes("import('../../core/tavern/tavernSlashCatalog')"), 'TavernChatTab autocomplete must import lightweight tavernSlashCatalog');
  assert.ok(chatSrc.includes("import('./TavernChatAnalysisModals')"), 'TavernChatTab must lazy-import TavernChatAnalysisModals');
  assert.ok(chatSrc.includes("import('./TavernVisualToolsModals')"), 'TavernChatTab must lazy-import TavernVisualToolsModals');
  assert.ok(chatSrc.includes("import('./TavernReferenceModals')"), 'TavernChatTab must lazy-import TavernReferenceModals');

  const wbMgrSrc = (readRepo('src/components/tavern/TavernWorldbookManager.tsx') + '\n' + readRepo('src/components/tavern/TavernWorldbookEntryEditor.tsx'));
  assert.ok(wbMgrSrc.includes("import('./TavernWorldbookToolsPanels')"), 'TavernWorldbookManager must lazy-import TavernWorldbookToolsPanels');
});
