import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { IDBFactory } from 'fake-indexeddb';

const root = path.resolve(process.cwd());
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const createMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMemoryStorage();
}
if (typeof globalThis.indexedDB === 'undefined') {
  globalThis.indexedDB = new IDBFactory();
}
if (typeof globalThis.window === 'undefined') {
  const listeners = new Map();
  globalThis.window = {
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev).add(fn);
    },
    removeEventListener(ev, fn) {
      listeners.get(ev)?.delete(fn);
    },
    dispatchEvent(ev) {
      const list = listeners.get(ev?.type);
      if (list) for (const fn of list) fn(ev);
      return true;
    },
  };
}
if (typeof globalThis.CustomEvent === 'undefined') {
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
}

const bundle = await build({
  stdin: {
    contents: [
      "export * as largeMod from './src/core/tavern/tavernLargeStorage';",
      "export * as dataMod from './src/core/tavern/tavernData';",
      "export * as keyPoolMod from './src/core/tavern/tavernKeyPool';",
      "export * as cardPromptMod from './src/core/tavern/tavernCardPrompt';",
      "export * as cardParserMod from './src/core/tavern/tavernCardParser';",
      "export * as slashLiteMod from './src/core/tavern/tavernSlashRuntimeLite';",
      "export * as sanitizerMod from './src/core/tavern/tavernTextSanitizer';",
      "export * as wbMod from './src/core/tavern/tavernWorldbooks';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});
const mods = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

test('Wave 54 #1 & #2: TavernView keeps TavernChatTab mounted across sub-tabs; continue_prefill injects trailing assistant message & abort saves partial reply', () => {
  const viewSrc = readSrc('src/views/TavernView.tsx');
  assert.match(viewSrc, /data-testid="tavern-chat-keepalive"/);
  assert.match(viewSrc, /isActiveTab=\{activeSubTab === 'chat'\}/);
  assert.match(viewSrc, /aria-hidden=\{activeSubTab !== 'chat'\}/);

  const chatSrc = (readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  assert.match(chatSrc, /useOverlayBack as useRootOverlayBack/);
  assert.match(chatSrc, /const useOverlayBack = \(close: \(\) => void, enabled = true\) => useRootOverlayBack\(close, isActiveTab && enabled\);/);
  assert.match(chatSrc, /if \(!isActiveTab\) return;/);
  assert.match(chatSrc, /id: 'jb_pf_continue'/);
  assert.match(chatSrc, /!m\.id\.startsWith\('jb_pf_'\)/);
  assert.match(chatSrc, /\(ownsRequest\(\) \|\| requestControllerRef\.current === null\) && sameHistory\(\)/);
});

test('Wave 54 #3: Large storage skips multi-MB sync localStorage thrash when IDB exists; touchCardLastChatted uses lightweight recents sidecar; single-stringify session save', async () => {
  const { largeMod, dataMod } = mods;

  // Large write bypasses sync localStorage.setItem when IDB is available and completes asynchronously
  let setItemCallsForBig = 0;
  const origSetItem = globalThis.localStorage.setItem.bind(globalThis.localStorage);
  globalThis.localStorage.setItem = (k, v) => {
    if (k === 'ycy_w54_big_test' && String(v).length > 40_000) setItemCallsForBig += 1;
    return origSetItem(k, v);
  };
  try {
    const bigPayload = JSON.stringify({ data: 'X'.repeat(55_000) });
    const pending = largeMod.writeLargeTavernValue('ycy_w54_big_test', bigPayload);
    assert.equal(setItemCallsForBig, 0);
    assert.equal(pending.persisted, false);
    const done = await pending.completion;
    assert.equal(done.persisted, true);
    assert.equal(done.offloadedToIdb, true);
  } finally {
    globalThis.localStorage.setItem = origSetItem;
  }

  // touchCardLastChatted updates lightweight sidecar key without rewriting ycy_tavern_cards
  const store = dataMod.TavernStore.getInstance();
  const active = store.getActiveCard();
  let cardsRewritten = false;
  const origSetItem2 = globalThis.localStorage.setItem.bind(globalThis.localStorage);
  globalThis.localStorage.setItem = (k, v) => {
    if (k === 'ycy_tavern_cards') cardsRewritten = true;
    return origSetItem2(k, v);
  };
  try {
    store.touchCardLastChatted(active.id);
    assert.equal(cardsRewritten, false);
    const recentsRaw = globalThis.localStorage.getItem(dataMod.TAVERN_CARD_RECENTS_KEY);
    assert.ok(recentsRaw);
    const recents = JSON.parse(recentsRaw);
    assert.ok(Number(recents[active.id]) > 0);
  } finally {
    globalThis.localStorage.setItem = origSetItem2;
  }

  const syncSrc = readSrc('src/core/tavern/tavernRemoteSync.ts');
  assert.match(syncSrc, /if \(kind === 'card'[\s\S]{0,120}lastChattedAt/);
  const repoSrc = readSrc('src/core/tavern/tavernChatRepository.ts');
  assert.match(repoSrc, /precomputedByteSize\?: number/);
  const wbSrc = readSrc('src/core/tavern/tavernWorldbooks.ts');
  assert.match(wbSrc, /res\.completion\.then\(/);
  const jbSrc = readSrc('src/core/tavern/tavernJailbreak.ts');
  assert.match(jbSrc, /res\.completion\.then\(/);
});

test('Wave 54 #5, #6 & #7: Scene reply uses key pool + fallback + parity; hardware telemetry moved to @D1; native adapters attach .status & retryAfterMs', () => {
  const { keyPoolMod } = mods;

  assert.equal(keyPoolMod.isRetryableKeyOrChannelError(new Error('Claude 原生流式请求失败: Internal server error')), true);
  assert.equal(keyPoolMod.isTransientSingleKeyRetryError(new Error('Claude 原生流式请求失败: Internal server error')), true);
  assert.equal(keyPoolMod.isTransientSingleKeyRetryError(new Error('Service temporarily unavailable')), true);

  const llmSrc = readSrc('src/core/ai/llmClient.ts');
  assert.match(llmSrc, /const liveHardwareStateBlock = this\.hardwareToolsEnabled/);
  assert.match(llmSrc, /if \(liveHardwareStateBlock && index === lastUserIndex\)/);
  assert.match(llmSrc, /(?:火山方舟 Responses|\$\{responsesErrLabel\}) 请求失败[\s\S]{0,260}retryAfterMs/);

  const adapterSrc = readSrc('src/core/ai/nativeProviderAdapters.ts');
  assert.match(adapterSrc, /Claude 原生请求失败[\s\S]{0,220}retryAfterMs/);
  assert.match(adapterSrc, /Claude 原生流式请求失败[\s\S]{0,220}retryAfterMs/);
  assert.match(adapterSrc, /Gemini 原生流式请求失败[\s\S]{0,220}retryAfterMs/);

  const chatSrc = (readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  assert.match(chatSrc, /const runSceneClient = async/);
  assert.match(chatSrc, /sceneFallbackChannel/);
  assert.match(chatSrc, /openRouterQuantizations:\s*channelCfg\.openRouterQuantizations/);
  assert.match(chatSrc, /resolveEffectiveAdvancedSamplers\(currentGenerationConfig, channelCustom \? channelCfg : null\)/);
  assert.match(chatSrc, /storyStringTemplateId:\s*currentGen\.storyStringTemplateId/);
  assert.match(chatSrc, /storyStringTemplateId:\s*currentGenerationConfig\.storyStringTemplateId/);
  assert.match(chatSrc, /if \(typeof resetStreamingReply === 'function'\) resetStreamingReply\(\);/);
});

test('Wave 54 #8, #9 & #10: rAF streaming/thinking coalescing, macro gating without double expansion, CJK IME guard & useLayoutEffect composer height', () => {
  const chatSrc = (readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  assert.match(chatSrc, /const thinkingRafRef = useRef<number \| null>\(null\)/);
  assert.match(chatSrc, /let pendingRawStream: string \| null = null;/);
  assert.match(chatSrc, /const shouldExpandUserDisplayMacros = !isOOC && preGenCfg\.expandUserInputMacros === 'display_and_prompt';/);
  assert.match(chatSrc, /const userDisplayContent = finalContent;/);
  assert.match(chatSrc, /event\.nativeEvent\.isComposing \|\| event\.keyCode === 229/);
  assert.match(chatSrc, /useLayoutEffect\(\(\) => \{\r?\n\s*const el = inputRef\.current;/);

  for (const rel of [
    'src/components/tavern/MessageFinderPanel.tsx',
    'src/components/tavern/TavernStoryToolsModals.tsx',
    'src/components/tavern/TavernVariablesModal.tsx',
    'src/components/tavern/TavernDataBankPanel.tsx',
  ]) {
    assert.match(readSrc(rel), /isComposing/);
  }
});

test('Wave 54 #4 & #11: WorldbookRecommender allows __new__ & keeps checkboxes; MemoryModal unblock UI & rollback-safe clear; unified Persona Switcher & Back-stack', () => {
  const auxSrc = readSrc('src/components/tavern/TavernChatAuxModals.tsx')
    + '\n' + readSrc('src/components/tavern/TavernChatDiscoveryModals.tsx');
  assert.match(auxSrc, /targetBookId !== '__new__'/);

  const memSrc = readSrc('src/components/tavern/TavernMemoryModal.tsx');
  assert.match(memSrc, /useOverlayBack\(handleCloseWithGuard, open\)/);
  assert.match(memSrc, /data-testid="memory-blocked-recall-list"/);
  assert.match(memSrc, /data-testid="memory-unblock-all-btn"/);
  assert.match(memSrc, /确定清空当前分支剧情摘要吗/);
  assert.match(memSrc, /确定删除章节分卷/);
  assert.match(memSrc, /previousSummary:\s*memoryDraft\.summary\.trim\(\)/);

  const chatSrc = (readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  assert.doesNotMatch(chatSrc, /const \[showPersonaSwitcher, setShowPersonaSwitcher\]/);
  assert.doesNotMatch(chatSrc, /useOverlayBack\(\(\) => setShowMemoryModal\(false\), showMemoryModal\)/);
  assert.match(chatSrc, /useOverlayBack\(\(\) => setShowModelArenaModal\(false\), showModelArenaModal\)/);
  assert.match(auxSrc, /useOverlayBack\(closeTransfer, open\)/);
  assert.match(chatSrc, /useOverlayBack\(\(\) => setShowV3AssetsModal\(false\), showV3AssetsModal\)/);
});

test('Wave 54 #12, #14 & #15: SwipeGallery portal + confirms; DataMaid/DataBank/MCP delete guards; VnStage mobile HUD; BranchTree diff priority', () => {
  const swipeSrc = readSrc('src/components/tavern/TavernSwipeGalleryModal.tsx');
  assert.match(swipeSrc, /createPortal\(modalContent, document\.body\)/);
  assert.match(swipeSrc, /z-\[105\]/);
  assert.match(swipeSrc, /确定清理 \$\{prunableCount\} 条未置顶/);
  assert.match(swipeSrc, /确定删除第 #\$\{item\.index \+ 1\} 条候选/);

  const auxSrc = readSrc('src/components/tavern/TavernChatAuxModals.tsx')
    + '\n' + readSrc('src/components/tavern/TavernChatDiscoveryModals.tsx');
  assert.match(auxSrc, /data-testid="data-maid-risky-badge"/);
  assert.match(auxSrc, /活跃会话\/重要数据/);

  const dbSrc = readSrc('src/components/tavern/TavernDataBankPanel.tsx');
  assert.match(dbSrc, /确定删除知识库文档/);
  assert.match(dbSrc, /aria-label=\{`删除知识库文档/);

  const extSrc = readSrc('src/components/tavern/TavernExtensionsPanel.tsx');
  assert.match(extSrc, /确定移除 MCP 服务器/);

  const vnSrc = readSrc('src/components/tavern/TavernVnStage.tsx');
  assert.match(vnSrc, /overflow-x-auto scrollbar-none/);
  assert.match(vnSrc, /hidden shrink-0 sm:inline">VN 舞台/);

  const treeSrc = readSrc('src/components/tavern/TavernBranchTreeModal.tsx');
  assert.match(treeSrc, /data-testid="branch-tree-reset-filter-btn"/);
  const diffIdx = treeSrc.indexOf("viewMode === 'diff'");
  const emptyRootsIdx = treeSrc.indexOf('roots.length === 0');
  assert.ok(diffIdx > 0 && emptyRootsIdx > diffIdx, 'viewMode === diff must be checked before roots.length === 0');
});

test('Wave 54 #13: TavernCardPrompt, TavernSlashRuntimeLite, inline stripRpgTags & lazy slash/parser decoupling work with full compatibility', () => {
  const { cardPromptMod, cardParserMod, slashLiteMod, sanitizerMod } = mods;

  // TavernCardPrompt & TavernCardParser stay 100% compatible
  const sampleCard = {
    id: 'c_w54',
    name: '莲',
    tag: '原创',
    avatar: '🌸',
    description: '{{char}} 看着 {{user}}。',
    personality: '温柔',
    scenario: '雨夜酒馆',
    firstMessage: '欢迎回来。',
  };
  const p1 = cardPromptMod.buildEnchantedSystemPrompt(sampleCard, { user: '旅人' });
  const p2 = cardParserMod.TavernCardParser.buildEnchantedSystemPrompt(sampleCard, { user: '旅人' });
  assert.equal(p1, p2);
  assert.match(p1, /莲 看着 旅人/);

  // TavernSlashRuntimeLite prompt injections & script detection
  assert.equal(slashLiteMod.isTavernSlashScript('/roll 1d20'), true);
  assert.equal(slashLiteMod.isTavernSlashScript('普通对话'), false);
  slashLiteMod.setTavernPromptInjection('w54_sess', {
    id: 'note1',
    text: '临时注入内容',
    position: 'in_chat',
    depth: 1,
    role: 'system',
    ephemeral: true,
    scan: false,
  });
  assert.equal(slashLiteMod.getTavernPromptInjections('w54_sess').length, 1);
  assert.equal(slashLiteMod.consumeEphemeralTavernPromptInjections('w54_sess'), 1);
  assert.equal(slashLiteMod.getTavernPromptInjections('w54_sess').length, 0);

  // Inlined stripRpgTags in tavernTextSanitizer still strips RPG comments without importing tavernRpg
  const sanSrc = readSrc('src/core/tavern/tavernTextSanitizer.ts');
  assert.doesNotMatch(sanSrc, /from '\.\/tavernRpg'/);
  assert.equal(sanitizerMod.sanitizeTavernVisibleContent('你好<!-- RPG {"hp":1} -->世界', false), '你好世界');

  // TavernChatTab no longer statically imports tavernCardParser, tavernCardWriter, or tavernSlashCommands values
  const chatSrc = (readSrc('src/components/tavern/TavernChatTab.tsx') + '\n' + readSrc('src/components/tavern/tavernSlashExecutor.ts'));
  assert.doesNotMatch(chatSrc, /^import\s+\{[^}]*TavernCardParser[^}]*\}\s+from\s+['"]\.\.\/\.\.\/core\/tavern\/tavernCardParser['"]/m);
  assert.doesNotMatch(chatSrc, /^import\s+\{[^}]*buildNpcCardExtractionPrompt[^}]*\}\s+from\s+['"]\.\.\/\.\.\/core\/tavern\/tavernCardWriter['"]/m);
  assert.match(chatSrc, /from '\.\.\/\.\.\/core\/tavern\/tavernCardPrompt'/);
  assert.match(chatSrc, /from '\.\.\/\.\.\/core\/tavern\/tavernSlashRuntimeLite'/);
  assert.match(chatSrc, /import\('\.\.\/\.\.\/core\/tavern\/tavernSlashCommands'\)/);
  assert.match(chatSrc, /import\('\.\.\/\.\.\/core\/tavern\/tavernCardWriter'\)/);

  const viteSrc = readSrc('vite.config.ts');
  assert.match(viteSrc, /return 'tavern-slash-engine';/);
});
