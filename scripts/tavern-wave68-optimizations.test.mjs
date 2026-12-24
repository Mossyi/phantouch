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
  maid: 'src/core/tavern/tavernDataMaid.ts',
  scraper: 'src/core/tavern/tavernWebScraper.ts',
  native: 'src/core/ai/nativeProviderAdapters.ts',
  llm: 'src/core/ai/llmClient.ts',
  macros: 'src/core/tavern/tavernMacros.ts',
  catalog: 'src/core/tavern/tavernSlashCatalog.ts',
});

// ============================================================================
// Wave 68 #1: Data Maid protects ycy_tavern_group_template_v1 + deleteCard cleans recents/pinned/muted
// ============================================================================
test('Wave 68 #1: Data Maid never flags ycy_tavern_group_template_v1 as orphan & deleteCard cleans ghost refs', () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    globalThis.localStorage.setItem('ycy_tavern_group_template_v1', JSON.stringify([{ id: 'tpl1', name: '四人剧场' }]));
    globalThis.localStorage.setItem('ycy_tavern_group_deleted_card_xyz', JSON.stringify(['c1', 'c2']));
    const report = mods.maid.scanTavernStorageDataMaid(['live_card_1']);
    const flaggedKeys = report.items.map((it) => it.storageKey);
    assert.equal(flaggedKeys.includes('ycy_tavern_group_template_v1'), false, 'ycy_tavern_group_template_v1 must NOT be flagged as orphan');
    assert.equal(flaggedKeys.includes('ycy_tavern_group_deleted_card_xyz'), true, 'Genuine deleted card group key should still be flagged');
  } finally {
    globalThis.localStorage = prevStorage;
  }

  const dataSrc = readRepo('src/core/tavern/tavernData.ts');
  assert.ok(dataSrc.includes("'ycy_tavern_card_recents_v1'"));
  assert.ok(dataSrc.includes("'ycy_tavern_pinned_chats_v1'"));
  assert.ok(dataSrc.includes("'ycy_tavern_scoped_regex_muted_cards_v1'"));
});

// ============================================================================
// Wave 68 #2: fetchSafePublicHttpsWeb enforces default timeout and respects AbortSignal
// ============================================================================
test('Wave 68 #2: fetchSafePublicHttpsWeb passes AbortSignal with timeout & rejects pre-aborted signal', async () => {
  const prevFetch = globalThis.fetch;
  let capturedSignal = null;
  globalThis.fetch = async (_url, init) => {
    capturedSignal = init?.signal || null;
    return new Response('ok', { status: 200 });
  };
  try {
    const res = await mods.scraper.fetchSafePublicHttpsWeb('https://example.com/page');
    assert.equal(res.response.status, 200);
    assert.ok(capturedSignal && typeof capturedSignal.aborted === 'boolean', 'fetchSafePublicHttpsWeb must attach an AbortSignal');

    // Pre-aborted external signal rejects immediately without hanging
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      () => mods.scraper.fetchSafePublicHttpsWeb('https://example.com/page', { signal: ac.signal }),
      (err) => err && err.name === 'AbortError',
    );
  } finally {
    globalThis.fetch = prevFetch;
  }
});

// ============================================================================
// Wave 68 #3: signInCodeEngine includes all 6 newly audited preference keys
// ============================================================================
test('Wave 68 #3: signInCodeEngine backup list covers group templates, quick-menu pins, sprite widget & RPG prefs', () => {
  const signInSrc = readRepo('src/core/tavern/signInCodeEngine.ts');
  for (const key of [
    'ycy_tavern_group_template_v1',
    'ycy_tavern_quick_menu_pins_v1',
    'ycy_tavern_show_sprite_widget',
    'ycy_tavern_rpg_enabled',
    'ycy_tavern_rpg_art',
    'ycy_tavern_rpg_art_auto',
  ]) {
    assert.ok(signInSrc.includes(`'${key}'`), `signInCodeEngine missing backup key ${key}`);
  }
});

// ============================================================================
// Wave 68 #4 & #5: Anthropic 1M beta, xAI Grok 4/3-mini penalty+stop lock & Responses store:false
// ============================================================================
test('Wave 68 #4-#5: Anthropic 1M context beta, xAI Grok 4/3-mini guard & OpenAI Responses store:false', () => {
  const { shouldEnableAnthropic1mContextBeta } = mods.native;
  const shortMsgs = [{ role: 'user', content: 'hello' }];
  const hugeMsgs = [{ role: 'user', content: 'x'.repeat(460_000) }];
  assert.equal(shouldEnableAnthropic1mContextBeta('claude-sonnet-4-6', shortMsgs), false);
  assert.equal(shouldEnableAnthropic1mContextBeta('claude-sonnet-4-6', hugeMsgs), true);
  assert.equal(shouldEnableAnthropic1mContextBeta('claude-opus-5', hugeMsgs), true);
  assert.equal(shouldEnableAnthropic1mContextBeta('claude-3-5-sonnet-20241022', hugeMsgs), false);
  assert.match(readRepo('src/core/ai/nativeProviderAdapters.ts'), /context-1m-2025-08-07/);

  const { isXaiPenaltyAndStopLockedForRequest } = mods.llm;
  assert.equal(isXaiPenaltyAndStopLockedForRequest('https://api.x.ai/v1', 'grok-4'), true);
  assert.equal(isXaiPenaltyAndStopLockedForRequest('https://api.x.ai/v1', 'grok-4-0709'), true);
  assert.equal(isXaiPenaltyAndStopLockedForRequest('https://api.x.ai/v1', 'grok-3-mini'), true);
  assert.equal(isXaiPenaltyAndStopLockedForRequest('https://api.x.ai/v1', 'grok-3'), false);
  assert.equal(isXaiPenaltyAndStopLockedForRequest('https://api.openai.com/v1', 'grok-4'), false);

  const llmSrc = readRepo('src/core/ai/llmClient.ts');
  const storeMatches = llmSrc.match(/isOfficialOpenAi(?:Resp|StreamResp)\s*\?\s*\{\s*store:\s*false\s*\}/g) || [];
  assert.equal(storeMatches.length, 2, 'Both non-streaming and streaming OpenAI Responses API must default to store: false');
});

// ============================================================================
// Wave 68 #6: ST 1.20 built-in {{api}} macro
// ============================================================================
test('Wave 68 #6: {{api}} macro expands cleanly, falls back to source, and appears in autocomplete catalog', () => {
  const expanded = mods.macros.expandTavernMacros('协议={{api}} / 模型={{model}}', {
    char: 'A',
    user: 'B',
    api: 'Anthropic',
    model: 'claude-sonnet-4-6',
  });
  assert.equal(expanded, '协议=Anthropic / 模型=claude-sonnet-4-6');

  const fallback = mods.macros.expandTavernMacros('{{api}}', {
    char: 'A',
    user: 'B',
    source: 'OpenAI',
  });
  assert.equal(fallback, 'OpenAI');

  const sug = mods.catalog.getTavernInputAutocompleteSuggestions('{{api');
  assert.ok(sug && sug.items.some((it) => it.token === '{{api}}'), 'Autocomplete must suggest {{api}}');
});

// ============================================================================
// Wave 68 #7-#11: Zero window.prompt(), 100% portal scroll, image cap, DungeonView IME & 2 lazy splits
// ============================================================================
test('Wave 68 #7-#11: Zero window.prompt() in Tavern, 5 portal scroll fixes, image cap, DungeonView IME & 2 lazy splits', () => {
  // #7: Zero blocking window.prompt() across entire src/components/tavern/
  const tavernDir = path.join(rootDir, 'src/components/tavern');
  for (const name of fs.readdirSync(tavernDir)) {
    if (!name.endsWith('.tsx') && !name.endsWith('.ts')) continue;
    const src = fs.readFileSync(path.join(tavernDir, name), 'utf8');
    assert.doesNotMatch(src, /(?<![.\w$])(?:window\.)?prompt\s*\(/m, `${name} must not call blocking window.prompt()`);
  }

  // #8: Remaining 5 portal components now include data-allow-scroll="true"
  for (const rel of [
    'src/components/tavern/TavernLorebookTab.tsx',
    'src/components/tavern/TavernQuickReplyBar.tsx',
    'src/components/tavern/TavernDiaryCapsuleTab.tsx',
    'src/components/tavern/TavernChatActionMenus.tsx',
    'src/components/tavern/TavernCardsAuxModals.tsx',
  ]) {
    assert.ok(readRepo(rel).includes('data-allow-scroll="true"'), `${rel} missing data-allow-scroll="true"`);
  }

  // #9: TavernCardsTab readFileAsDataUrl 25 MB cap + DungeonView IME guard
  assert.match(readRepo('src/components/tavern/TavernCardsTab.tsx'), /MAX_RAW_IMAGE_READ_BYTES\s*=\s*25\s*\*\s*1024\s*\*\s*1024/);
  const dvSrc = readRepo('src/views/DungeonView.tsx');
  assert.match(dvSrc, /import \{ isNonComposingEnter \} from '\.\.\/utils\/ime'/);
  assert.match(dvSrc, /isNonComposingEnter\(e\)/);

  // #10 & #11: WorldbookBatchPanel & JailbreakAdvancedPanels lazy splits
  const splits = [
    ['src/components/tavern/TavernWorldbookManager.tsx', 'TavernWorldbookBatchPanel'],
    ['src/components/tavern/TavernJailbreakEditor.tsx', 'TavernJailbreakAdvancedPanels'],
  ];
  for (const [parentRel, childName] of splits) {
    assert.ok(fs.existsSync(path.join(rootDir, 'src/components/tavern', `${childName}.tsx`)), `Missing ${childName}.tsx`);
    assert.ok(readRepo(parentRel).includes(`import('./${childName}')`), `${parentRel} must lazy-import ./${childName}`);
  }
});
