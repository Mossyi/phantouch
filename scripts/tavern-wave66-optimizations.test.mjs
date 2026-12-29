import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const requireHere = createRequire(import.meta.url);
const { buildSync } = requireHere('esbuild');
const ROOT = process.cwd();

const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createStorageMock() {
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
  cardPrompt: 'src/core/tavern/tavernCardPrompt.ts',
  authorNote: 'src/core/tavern/tavernAuthorNote.ts',
  worldbooks: 'src/core/tavern/tavernWorldbooks.ts',
  macros: 'src/core/tavern/tavernMacros.ts',
  regex: 'src/core/tavern/tavernRegexScripts.ts',
  jsonl: 'src/core/tavern/tavernJsonl.ts',
  context: 'src/core/tavern/tavernContext.ts',
  webScraper: 'src/core/tavern/tavernWebScraper.ts',
  mcp: 'src/core/tavern/tavernMcpClient.ts',
  llm: 'src/core/ai/llmClient.ts',
});

test('Wave 66 #1 (P0): StExtensionRuntimeHost stays mounted in TavernChatTab & TavernChatModalsHost gate includes swipe modals without bare workshopRuntime', () => {
  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  const hostSrc = readSrc('src/components/tavern/TavernChatModalsHost.tsx');

  assert.ok(!hostSrc.includes('<StExtensionRuntimeHost'), 'StExtensionRuntimeHost must NOT be trapped inside TavernChatModalsHost');
  assert.ok(chatSrc.includes('<StExtensionRuntimeHost'), 'StExtensionRuntimeHost must be rendered directly in TavernChatTab');
  assert.match(chatSrc, /hasEnabledStExtensions[\s\S]*?<StExtensionRuntimeHost/, 'StExtensionRuntimeHost must be gated by hasEnabledStExtensions');
  assert.match(chatSrc, /ycy:tavern-st-extensions-changed/, 'TavernChatTab must subscribe to ST extension change events');
  assert.match(chatSrc, /swipeGridMessageId\s*\|\|\s*swipeCompareMessageId/, 'TavernChatModalsHost gate must include swipeGridMessageId and swipeCompareMessageId');
  assert.match(chatSrc, /\(workshopRuntime\s*&&\s*anyWorkshopModalOpen\)/, 'TavernChatModalsHost gate must not stay mounted on bare workshopRuntime');
});

test('Wave 66 #2 (P0): Empty Author Note does not duplicate card depthPrompt & suppressPrimaryCardDepthPrompt prevents double injection', () => {
  const card = {
    id: 'card_dp_1',
    name: '莲',
    description: 'desc',
    personality: 'pers',
    scenario: 'scen',
    firstMessage: 'hi',
    hardwareEnchanted: false,
    depthPrompt: { prompt: '角色专属深度提示词', depth: 2, role: 'system' },
  };
  const msgs = [{ role: 'user', content: '你好' }];

  // 1. Empty user author note => replaceCardDepthPrompt must be false
  const emptyComposed = mods.authorNote.composeAuthorNoteWithCardDepthPrompt({ enabled: true, note: '', insertionDepth: 4, frequency: 1 }, card.depthPrompt.prompt);
  assert.equal(emptyComposed.replaceCardDepthPrompt, false);

  // 2. Non-empty user author note => replaceCardDepthPrompt is true, and suppressPrimaryCardDepthPrompt suppresses duplicate in resolveCombinedWorldbookInjection
  const mergedComposed = mods.authorNote.composeAuthorNoteWithCardDepthPrompt({ enabled: true, note: '导演笔记', insertionDepth: 4, frequency: 1, characterNotePosition: 'after' }, card.depthPrompt.prompt);
  assert.equal(mergedComposed.replaceCardDepthPrompt, true);
  assert.ok(mergedComposed.mergedNote.includes('角色专属深度提示词') && mergedComposed.mergedNote.includes('导演笔记'));

  const wbDefault = mods.cardPrompt.resolveCombinedWorldbookInjection(card, [], msgs, { user: '旅人' });
  assert.equal(wbDefault.depthEntries.filter((d) => d.id === 'card_depth_prompt_card_dp_1').length, 1);

  const wbSuppressed = mods.cardPrompt.resolveCombinedWorldbookInjection(card, [], msgs, { user: '旅人' }, { suppressPrimaryCardDepthPrompt: true });
  assert.equal(wbSuppressed.depthEntries.filter((d) => d.id === 'card_depth_prompt_card_dp_1').length, 0);

  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  assert.match(chatSrc, /suppressPrimaryCardDepthPrompt/, 'TavernChatTab must pass suppressPrimaryCardDepthPrompt to resolveCombinedWorldbookInjection');
});

test('Wave 66 #3 (P0): NAS sync uses strict > on card merge, preserves branchMemory in conflict backups, and merges branch libraries in merge mode', () => {
  const syncSrc = readSrc('src/core/tavern/tavernRemoteSync.ts');
  assert.match(syncSrc, /Number\(remoteCard\.lastChattedAt \|\| 0\) > Number\(existing\.lastChattedAt \|\| 0\)/, 'Card merge must use strict > on lastChattedAt');
  assert.match(syncSrc, /archiveBranchSnapshot\(localBranch,\s*localMessages\)/, 'Conflict backup must archive local branchMemory snapshot');
  assert.match(syncSrc, /saveTavernAutoBackupAsync\(\s*item\.id,\s*'云同步冲突自动留存',\s*localMessages,\s*localBranch\.activeSessionId,\s*localBranchSnapshot/s, 'Conflict backup must pass sessionId and branchMemory');
  assert.match(syncSrc, /mergeImportedBranchLibrary\(normalizedRemoteBranch,\s*localBranch\)/, 'Merge mode must merge remote and local branch libraries');
});

test('Wave 66 #4 (P0): fetchSafePublicHttpsWeb enforces redirect:manual + hop validation across web/wiki/rpgArt/caption SSRF surfaces', async () => {
  const origFetch = globalThis.fetch;
  try {
    // Redirect to private loopback IP must be blocked before following
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), redirect: init?.redirect });
      return new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/secret' } });
    };
    await assert.rejects(
      () => mods.webScraper.fetchSafePublicHttpsWeb('https://example.com/start'),
      /禁止访问内网|本机|局域网/,
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].redirect, 'manual');

    // Opaque redirect must be rejected
    globalThis.fetch = async () => ({ type: 'opaqueredirect', status: 0, headers: new Headers(), url: '' });
    await assert.rejects(
      () => mods.webScraper.fetchSafePublicHttpsWeb('https://example.com/opaque'),
      /不可校验的重定向/,
    );

    // Safe public HTTPS redirect hop succeeds
    let hop = 0;
    globalThis.fetch = async (url) => {
      hop += 1;
      if (hop === 1) return new Response(null, { status: 301, headers: { location: 'https://example.org/final' } });
      return new Response('ok', { status: 200 });
    };
    const res = await mods.webScraper.fetchSafePublicHttpsWeb('https://example.com/hop1');
    assert.equal(res.finalUrl, 'https://example.org/final');
    assert.equal(await res.response.text(), 'ok');
  } finally {
    globalThis.fetch = origFetch;
  }

  const wikiSrc = readSrc('src/core/tavern/tavernWikiScraper.ts');
  const artSrc = readSrc('src/core/tavern/tavernRpgArt.ts');
  const capSrc = readSrc('src/core/tavern/tavernImageCaption.ts');
  assert.match(wikiSrc, /fetchSafePublicHttpsWeb\(/);
  assert.match(artSrc, /fetchSafePublicHttpsWeb\(/);
  assert.match(artSrc, /capacitorSafePublicHttpsGet\(/);
  assert.match(capSrc, /validateSafePublicHttpsUrl\(/);
  assert.ok(!capSrc.includes('const isPrivateOrLocalHostname'), 'tavernImageCaption must reuse validateSafePublicHttpsUrl');
});

test('Wave 66 #5 (P1): Worldbook pure macro-logic entries commit variables without empty block/drop, and budget-dropped entries never mutate variables', () => {
  const vars = { score: '10' };
  const book = {
    id: 'wb_logic',
    name: 'LogicBook',
    description: '',
    enabled: true,
    boundCardIds: [],
    scanDepth: 4,
    tokenBudget: 15, // Tight budget so long entry is dropped
    recursiveScan: false,
    entries: [
      {
        id: 'e_logic',
        name: 'Pure Logic',
        keywords: ['trigger'],
        secondaryKeywords: [],
        content: '{{addvar::score::5}}',
        enabled: true,
        constant: false,
        priority: 200,
        position: 'after_char',
        automationId: 'auto_logic_1',
      },
      {
        id: 'e_overflow',
        name: 'Overflow Entry',
        keywords: ['trigger'],
        secondaryKeywords: [],
        content: '{{setvar::leaked::YES}}' + '很长的内容测试预算溢出 '.repeat(60),
        enabled: true,
        constant: false,
        priority: 100,
        position: 'after_char',
        decorators: ['@@ignore_on_max_context'],
      },
    ],
    createdAt: 0,
    updatedAt: 0,
  };
  const res = mods.worldbooks.buildTavernWorldbookInjection(
    [book],
    [{ role: 'user', content: 'trigger now' }],
    { char: '莲', user: '旅人', variables: vars },
  );
  assert.equal(vars.score, '15', 'Pure macro-logic entry must commit variable mutation');
  assert.equal(vars.leaked, undefined, 'Budget-dropped entry must NOT mutate in-place variables even without callbacks');
  assert.ok(res.automationIds.includes('auto_logic_1'), 'Pure macro-logic entry must preserve automationId');
  assert.equal(res.droppedMatches.some((d) => d.entryId === 'e_logic'), false, 'Pure macro-logic entry must not be reported as dropped');
  assert.equal(res.droppedMatches.some((d) => d.entryId === 'e_overflow'), true);
});

test('Wave 66 #6 (P1): Macro variable getters PUA-shield untrusted {{...}} payloads from Pass 2-3 execution while keeping nested lookups working', () => {
  const vars = {
    k: 'target',
    target: 'SAFE_VAL',
    malicious: '{{setglobalvar::pwned::1}}{{setvar::hijacked::1}}',
  };
  const gvars = {};
  const out = mods.macros.expandTavernMacros(
    'nested={{getvar::{{getvar::k}}}} | raw={{getvar::malicious}} | short={{.malicious}}',
    { char: '莲', user: '旅人', variables: vars, globalVariables: gvars },
  );
  assert.equal(out, 'nested=SAFE_VAL | raw={{setglobalvar::pwned::1}}{{setvar::hijacked::1}} | short={{setglobalvar::pwned::1}}{{setvar::hijacked::1}}');
  assert.equal(gvars.pwned, undefined, 'Variable payload must NOT execute setglobalvar on Pass 2-3');
  assert.equal(vars.hijacked, undefined, 'Variable payload must NOT execute setvar on Pass 2-3');

  // Copying a variable containing {{...}} into another variable must store clean literal text without PUA markers
  const copyVars = { src: 'hello {{literal}}' };
  mods.macros.expandTavernMacros('{{setvar::dst::{{getvar::src}}}}', { char: '莲', user: '旅人', variables: copyVars });
  assert.equal(copyVars.dst, 'hello {{literal}}');
});

test('Wave 66 #7 (P1): MCP readMcpReply is outside fetch fallback catch, native path caps bytes/timeouts, and session cache isolates auth', () => {
  const mcpSrc = readSrc('src/core/tavern/tavernMcpClient.ts');
  assert.match(mcpSrc, /hashMcpAuthFingerprint/, 'MCP session cache key must include auth fingerprint');
  assert.match(mcpSrc, /connectTimeout:\s*MCP_NATIVE_TIMEOUT_MS/, 'Native CapacitorHttp.post must configure connectTimeout');
  assert.match(mcpSrc, /rawByteSize\s*>\s*MAX_MCP_RESPONSE_BYTES/, 'Native CapacitorHttp.post must enforce 512KB byte cap');
  const catchIdx = mcpSrc.indexOf('} catch (fetchErr) {');
  const readReplyIdx = mcpSrc.indexOf('const payload = await readMcpReply(resp, reqId);');
  assert.ok(catchIdx > 0 && readReplyIdx > catchIdx, 'readMcpReply must execute AFTER fetch fallback catch block');
  assert.match(mcpSrc, /changedOrRemovedIds/, 'saveTavernMcpServers must clear stale mcpSessionCache entries');
});

test('Wave 66 #8 (P1): ST regex macro-wrapping-match ({{lower::{{match}}}} / {{upper::$1}}) works without PUA leaks or live capture injection', () => {
  const rule1 = mods.regex.normalizeStRegexScript({
    findRegex: '/(HELLO)\\s+(WORLD)/g',
    replaceString: '{{lower::{{match}}}} => {{lower::$1}}',
    placement: [2],
  });
  const res1 = mods.regex.applyStRegexScripts('HELLO WORLD', [rule1], {
    placement: 'ai_output',
    mode: 'display',
    macroContext: { char: '莲', user: '旅人', variables: {} },
  });
  assert.equal(res1, 'hello world => hello');
  assert.ok(!/[\uE000-\uF8FF]/.test(res1), 'No PUA sentinel may leak');

  // Captured text containing {{setvar::...}} inside {{lower::{{match}}}} must NOT execute as a live macro
  const vars = {};
  const rule2 = mods.regex.normalizeStRegexScript({
    findRegex: '/\\[(.+?)\\]/g',
    replaceString: '{{lower::$1}}',
    placement: [2],
  });
  const res2 = mods.regex.applyStRegexScripts('[{{SETVAR::PWN::1}}]', [rule2], {
    placement: 'ai_output',
    mode: 'display',
    macroContext: { char: '莲', user: '旅人', variables: vars },
  });
  assert.equal(res2, '{{setvar::pwn::1}}');
  assert.equal(vars.PWN, undefined);
  assert.equal(vars.pwn, undefined);
});

test('Wave 66 #9 (P1): JSONL preserves group top-level obj.name as speakerName and round-trips header chat_metadata', () => {
  const raw = [
    JSON.stringify({
      user_name: '旅人',
      character_name: '莲',
      create_date: '2026-12-23T00:00:00.000Z',
      chat_metadata: {
        variables: { mood: 'happy', turn: 3 },
        note_prompt: '保持轻小说节奏',
        note_depth: 3,
        note_interval: 2,
      },
    }),
    JSON.stringify({ name: '莲', is_user: false, mes: '你好呀' }),
    JSON.stringify({ name: '樱', is_user: false, mes: '我也来啦！' }),
    JSON.stringify({ name: '莲', is_user: false, force_avatar: 'lian.png', mes: '群聊强制头像发言' }),
  ].join('\n');
  const parsed = mods.jsonl.parseSillyTavernJsonl(raw);
  assert.deepEqual(parsed.headerMeta?.chatMetadata, {
    variables: { mood: 'happy', turn: '3' },
    notePrompt: '保持轻小说节奏',
    noteDepth: 3,
    noteInterval: 2,
  });
  assert.equal(parsed.messages[0].speakerName, undefined, 'Solo primary char line stays clean without redundant speakerName');
  assert.equal(parsed.messages[1].speakerName, '樱', 'Different top-level name preserved as speakerName');
  assert.equal(parsed.messages[2].speakerName, '莲', 'force_avatar line preserves top-level speakerName');

  const exported = mods.jsonl.exportSillyTavernJsonl({ name: '莲' }, '旅人', parsed.messages, parsed.headerMeta?.chatMetadata);
  const reParsed = mods.jsonl.parseSillyTavernJsonl(exported);
  assert.deepEqual(reParsed.headerMeta?.chatMetadata, parsed.headerMeta?.chatMetadata);
});

test('Wave 66 #10 (P1): Non-system Author Note (role=user/assistant) does not consume historyMessages slot and survives tight budget', () => {
  const msgs = [
    { id: 'm1', role: 'user', content: '第1句' },
    { id: 'm2', role: 'assistant', content: '第2句' },
    { id: 'author_note_4_1', role: 'user', content: '【导演注释】聚焦细腻心理描写' },
    { id: 'm3', role: 'user', content: '第3句' },
    { id: 'm4', role: 'assistant', content: '第4句' },
  ];
  const win = mods.context.buildTavernContextWindow({
    messages: msgs,
    systemPrompt: 'sys',
    generation: { contextWindowTokens: 4096, maxTokens: 512, historyMessages: 4 },
  });
  const ids = win.messages.map((m) => m.id);
  assert.ok(ids.includes('m1'), 'Author Note must not steal a convCount slot from historyMessages=4');
  assert.ok(ids.includes('author_note_4_1'), 'Non-system Author Note must be included in prioritized pass');
});

test('Wave 66 #11 (P1): OpenAI GPT-5/6 reasoningEffort locks sampling on streaming Chat Completions too; Worldbook exports explicit useGroupScoring:false & @@fallback triggerSource', () => {
  assert.equal(mods.llm.isOpenAiReasoningSamplingLockedForRequest('https://api.openai.com/v1', 'gpt-5', 'medium'), true);
  assert.equal(mods.llm.isOpenAiReasoningSamplingLockedForRequest('https://api.openai.com/v1', 'gpt-5', 'none'), false);
  assert.equal(mods.llm.isOpenAiReasoningSamplingLockedForRequest('https://api.openai.com/v1', 'o3-mini', 'none'), true);
  assert.equal(mods.llm.isOpenAiReasoningSamplingLockedForRequest('https://openrouter.ai/api/v1', 'gpt-5', 'high'), false);

  const exportedBook = mods.worldbooks.exportTavernWorldbook({
    id: 'wb_exp',
    name: 'ExpBook',
    description: '',
    enabled: true,
    boundCardIds: [],
    scanDepth: 4,
    tokenBudget: 1000,
    recursiveScan: false,
    entries: [{
      id: 'e1',
      name: 'NoGroupScore',
      keywords: ['k'],
      secondaryKeywords: [],
      content: 'body',
      enabled: true,
      constant: false,
      priority: 100,
      useGroupScoring: false,
    }],
    createdAt: 0,
    updatedAt: 0,
  });
  const exportedEntry = Array.isArray(exportedBook.entries) ? exportedBook.entries[0] : Object.values(exportedBook.entries)[0];
  assert.equal(exportedEntry.useGroupScoring, false);
  assert.equal(exportedEntry.extensions.use_group_scoring, false);

  const fbBook = {
    id: 'wb_fb',
    name: 'FallbackBook',
    description: '',
    enabled: true,
    boundCardIds: [],
    scanDepth: 4,
    tokenBudget: 1000,
    recursiveScan: false,
    entries: [{
      id: 'e_fb',
      name: 'Fallback Entry',
      keywords: ['never_matches'],
      secondaryKeywords: [],
      content: '@@fallback\n兜底设定内容',
      enabled: true,
      constant: false,
      priority: 100,
    }],
    createdAt: 0,
    updatedAt: 0,
  };
  const fbRes = mods.worldbooks.buildTavernWorldbookInjection([fbBook], [{ role: 'user', content: '普通消息' }]);
  assert.equal(fbRes.matches.length, 1);
  assert.equal(fbRes.matches[0].triggerSource, 'fallback');
});

test('Wave 66 #12–#14 (P1): TTS skipSeq, Impersonate combinedImpPrefill, Costume memo sync, Dark theme & 7 secondary panel fixes', () => {
  const ttsSrc = readSrc('src/components/tavern/hooks/useTavernTts.ts');
  assert.match(ttsSrc, /skipSeqRef\.current \+= 1/);
  assert.match(ttsSrc, /skipSeqRef\.current !== skipSeq/);

  const chatSrc = readSrc('src/components/tavern/TavernChatTab.tsx');
  assert.match(chatSrc, /if \(combinedImpPrefill && cleaned && !cleaned\.startsWith\(combinedImpPrefill\)\)/);
  assert.match(chatSrc, /TAVERN_COSTUMES_CHANGED_EVENT/);
  assert.match(chatSrc, /activeCostumeKey=/);

  const msgSrc = readSrc('src/components/tavern/TavernMessageItem.tsx');
  assert.match(msgSrc, /prev\.activeCostumeKey !== next\.activeCostumeKey/);

  const treeSrc = readSrc('src/components/tavern/TavernBranchTreeModal.tsx');
  assert.match(treeSrc, /fill="var\(--ink, #0f172a\)"/);
  assert.match(treeSrc, /fill="var\(--ink-secondary, #64748b\)"/);

  const cssSrc = readSrc('src/styles/themes.css');
  assert.match(cssSrc, /html\[data-theme="neon"\] (?:\.text-indigo-600|\[class\*="text-indigo-600"\])/);
  assert.match(cssSrc, /html\[data-theme="neon"\] (?:\.bg-pink-200|\[class\*="bg-pink-200"\])/);

  const vecSrc = readSrc('src/components/tavern/TavernExtensionsVectorSection.tsx');
  assert.match(vecSrc, /disabled=\{vectorizing\}[\s\S]*?setVectorProgress\(null\)[\s\S]*?await refreshVectorStats\(\)/);

  const mediaSrc = readSrc('src/components/tavern/TavernExtensionsMediaSection.tsx');
  assert.match(mediaSrc, /if \(isMountedRef\.current\) flashNotice\('自定义 TTS 试听播放完成'\)/);

  const auxSrc = readSrc('src/components/tavern/TavernChatAuxModals.tsx')
    + '\n' + readSrc('src/components/tavern/TavernChatDiscoveryModals.tsx');
  assert.match(auxSrc, /useOverlayBack\(closeTransfer, open\)/);
  assert.match(auxSrc, /setEndFloor\(\(prev\) => Math\.max\(prev, nextStart\)\)/);

  const presetsSrc = readSrc('src/components/tavern/TavernPlayerPresetsTab.tsx');
  assert.match(presetsSrc, /if \(isDraftDirty\(\)\) \{ if \(!window\.confirm\('当前正在编辑的玩家预设尚未保存/);

  const storySrc = readSrc('src/components/tavern/TavernStoryToolsModals.tsx');
  assert.match(storySrc, /确定删除自定义短语/);
  assert.match(storySrc, /flex flex-col gap-1\.5 sm:flex-row/);

  const grpSrc = readSrc('src/components/tavern/TavernGroupChatModal.tsx');
  assert.match(grpSrc, /file\.size > 1_048_576/);
  assert.match(grpSrc, /exportTextFileWithResult\(/);

  const vnSrc = readSrc('src/components/tavern/TavernVnStage.tsx');
  assert.match(vnSrc, /scale-\[0\.85\]/);
  assert.match(vnSrc, /scale-\[0\.92\]/);
  assert.ok(!vnSrc.includes('scale-85') && !vnSrc.includes('scale-92'));
  assert.match(vnSrc, /else if \(showSpriteControls\) setShowSpriteControls\(false\)/);
  assert.match(vnSrc, /else if \(hideHud\) setHideHud\(false\)/);
});

test('Wave 66 #15–#16 (P2): Six-way zero-circular bundle slimming contracts', () => {
  const appSrc = readSrc('src/App.tsx');
  assert.match(appSrc, /const FloatingPipWindow = lazy\(/);
  assert.match(appSrc, /isFloatingPipOpen &&[\s\S]*?<FloatingPipWindow \/>/);

  const updSrc = readSrc('src/components/GlobalUpdateChecker.tsx');
  assert.match(updSrc, /const UpdateModal = lazy\(/);
  assert.match(updSrc, /modalKind \?[\s\S]*?<UpdateModal \/>/);

  const viteSrc = readSrc('vite.config.ts');
  assert.match(viteSrc, /return 'tavern-jsonl'/);
  assert.match(viteSrc, /return 'tavern-workshop-tools'/);
  assert.match(viteSrc, /hardwareLorebook\|tavernHardwareDispatch\|tavernShockTagBridge/);

  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/TavernApiGenAdvancedPanels.tsx')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/TavernCardsAuxModals.tsx')));
  const apiGenSrc = readSrc('src/components/tavern/TavernApiGenerationSection.tsx');
  assert.match(apiGenSrc, /import\('\.\/TavernApiGenAdvancedPanels'\)/);
  const cardsSrc = readSrc('src/components/tavern/TavernCardsTab.tsx');
  assert.match(cardsSrc, /import\('\.\/TavernCardsAuxModals'\)/);
});
