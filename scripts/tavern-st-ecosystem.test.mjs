import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { build } from 'esbuild';

const origSetInterval = globalThis.setInterval;
globalThis.setInterval = ((fn, ms, ...args) => {
  const handle = origSetInterval(fn, ms, ...args);
  handle?.unref?.();
  return handle;
});

const createMemoryStorage = () => {
  const store = new Map();
  return {
    get length() { return store.size; },
    key: (index) => ([...store.keys()][index] ?? null),
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMemoryStorage();
}

const uiStubPlugin = {
  name: 'stub-ui-deps',
  setup(b) {
    b.onResolve({ filter: /^(react|react-dom|react\/jsx-runtime|lucide-react|@capacitor\/.*)$/ }, (args) => ({
      path: args.path,
      namespace: 'ui-stub',
    }));
    b.onLoad({ filter: /.*/, namespace: 'ui-stub' }, () => ({
      contents: `
        const noop = () => null;
        export default { memo: (x) => x, useMemo: (fn) => fn(), useState: (x) => [x, noop], useEffect: noop, useRef: (x) => ({ current: x }), createPortal: (node) => node };
        export const createPortal = (node) => node;
        export const useMemo = (fn) => fn();
        export const useState = (x) => [x, noop];
        export const useEffect = noop;
        export const useLayoutEffect = noop;
        export const useCallback = (fn) => fn;
        export const useRef = (x) => ({ current: x });
        export const jsx = noop;
        export const jsxs = noop;
        export const Fragment = 'Fragment';
        export const GitBranch = noop;
        export const GitCommitHorizontal = noop;
        export const RotateCcw = noop;
        export const Search = noop;
        export const X = noop;
        export const Capacitor = { isNativePlatform: () => false };
        export const Directory = {};
        export const Encoding = {};
        export const Filesystem = {};
        export const Share = {};
      `,
      loader: 'js',
    }));
  },
};

const loadBundledModule = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    plugins: [uiStubPlugin],
    write: false,
    logLevel: 'silent',
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};

// Minimal IEEE CRC32 for crafting real valid PNG & ZIP fixtures
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// Synthetic minimal 1x1 PNG generator with optional custom chunks before IEND
const buildPngWithChunks = (extraChunks = []) => {
  const sig = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const makeChunk = (type, data) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length, false);
    out.set(Buffer.from(type, 'latin1'), 4);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
    return out;
  };
  const ihdrData = Uint8Array.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const idatData = deflateSync(Uint8Array.from([0, 255, 0, 128]));
  const parts = [
    sig,
    makeChunk('IHDR', ihdrData),
    makeChunk('IDAT', idatData),
    ...extraChunks.map((c) => makeChunk(c.type, c.data)),
    makeChunk('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const res = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { res.set(p, pos); pos += p.length; }
  return res;
};

// Synthetic ZIP builder (supports method 0 Stored and method 8 Deflate)
const buildSyntheticZip = (files) => {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = Buffer.from(file.name, 'utf-8');
    const rawBytes = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data);
    const compress = file.deflate === true;
    const payload = compress ? deflateRawSync(rawBytes) : rawBytes;
    const method = compress ? 8 : 0;
    const sum = crc32(rawBytes);

    const localHeader = Buffer.alloc(30 + nameBytes.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt32LE(sum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawBytes.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBytes.copy(localHeader, 30);

    const centralHeader = Buffer.alloc(46 + nameBytes.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt32LE(sum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawBytes.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt32LE(offset, 42);
    nameBytes.copy(centralHeader, 46);

    localParts.push(localHeader, payload);
    centralParts.push(centralHeader);
    offset += localHeader.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  const full = Buffer.concat([...localParts, centralBuf, eocd]);
  return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
};

// =========================================================================
// Milestone 1: Native Claude/Gemini Adapters, Connection Profiles, Thinking & Hidden Messages
// =========================================================================

test('Milestone 1: Connection Profiles CRUD 与密钥持久隔离正常', async () => {
  globalThis.localStorage.clear();
  const cp = await loadBundledModule('../src/core/tavern/tavernConnectionProfiles.ts');

  const profile = cp.createConnectionProfileFromConfig({
    provider: 'custom',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-3-7-sonnet-20250219',
    apiKey: 'sk-ant-secret-123',
    userName: '旅人',
    rememberApiKey: false,
    enablePromptCache: true,
    thinkingBudget: 4096,
  }, 'Claude 直连');
  assert.ok(profile);

  const { profiles, saved } = cp.upsertTavernConnectionProfile(profile);
  assert.equal(saved, true);
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].protocol, 'anthropic');
  assert.equal(profiles[0].enablePromptCache, true);
  assert.equal(profiles[0].thinkingBudget, 4096);

  // rememberApiKey = false 时，localStorage 落盘不含明文 key
  const persistedRaw = globalThis.localStorage.getItem(cp.TAVERN_CONNECTION_PROFILES_KEY) || '';
  assert.equal(persistedRaw.includes('sk-ant-secret-123'), false);

  // 同会话内存态仍能读取 transient key
  const loaded = cp.loadTavernConnectionProfiles();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].apiKey, 'sk-ant-secret-123');

  const remaining = cp.deleteTavernConnectionProfile(profile.id);
  assert.equal(remaining.length, 0);
});

test('Milestone 1: Claude 原生适配器正确构造 Prompt Caching 与 Extended Thinking 载荷', async () => {
  const adapters = await loadBundledModule('../src/core/ai/nativeProviderAdapters.ts');

  assert.equal(adapters.buildAnthropicEndpointUrl('https://api.anthropic.com'), 'https://api.anthropic.com/v1/messages');
  assert.equal(adapters.buildAnthropicEndpointUrl('https://proxy.example.com/v1'), 'https://proxy.example.com/v1/messages');

  const payload = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-ant-test',
    model: 'claude-3-7-sonnet-20250219',
    messages: [
      { role: 'system', content: '你是魅魔酒馆角色。' },
      { role: 'user', content: '第一句' },
      { role: 'assistant', content: '第一条回复' },
      { role: 'user', content: '第二句' },
    ],
    maxTokens: 2048,
    temperature: 0.9,
    enablePromptCache: true,
    thinkingBudget: 2048,
  }, true);

  assert.ok(Array.isArray(payload.system));
  assert.deepEqual(payload.system[0].cache_control, { type: 'ephemeral' });
  assert.deepEqual(payload.thinking, { type: 'enabled', budget_tokens: 2048 });
  // Extended Thinking 启用时自动移除 temperature，且 max_tokens > budget_tokens
  assert.equal(payload.temperature, undefined);
  assert.ok(Number(payload.max_tokens) > 2048);
  // 对齐 SillyTavern 1.19 双滚动缓存断点：depth=0（最新 user）与 depth=2（前两轮 user）均挂载 cache_control
  const latestTurn = payload.messages[payload.messages.length - 1];
  const rollingTurn = payload.messages[payload.messages.length - 3];
  assert.ok(Array.isArray(latestTurn.content));
  assert.ok(Array.isArray(rollingTurn.content));
  assert.deepEqual(latestTurn.content[latestTurn.content.length - 1].cache_control, { type: 'ephemeral' });
  assert.deepEqual(rollingTurn.content[rollingTurn.content.length - 1].cache_control, { type: 'ephemeral' });
});

test('Milestone 1: Gemini 原生适配器正确构造 systemInstruction、thinkingConfig 与多模态 inlineData', async () => {
  const adapters = await loadBundledModule('../src/core/ai/nativeProviderAdapters.ts');

  assert.equal(
    adapters.buildGeminiEndpointUrl('https://generativelanguage.googleapis.com/v1beta', 'gemini-2.5-pro', true),
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse',
  );

  const payload = adapters.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'AIza-test',
    model: 'gemini-2.5-pro',
    messages: [
      { role: 'system', content: '保持角色沉浸。' },
      {
        role: 'user',
        content: [
          { type: 'text', text: '看看这张图' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
        ],
      },
      { role: 'assistant', content: '收到' },
    ],
    maxTokens: 1024,
    temperature: 0.8,
    topK: 40,
    thinkingBudget: 1024,
  });

  assert.equal(payload.systemInstruction.parts[0].text, '保持角色沉浸。');
  assert.equal(payload.contents[0].role, 'user');
  assert.equal(payload.contents[0].parts[1].inlineData.mimeType, 'image/png');
  assert.equal(payload.contents[1].role, 'model');
  assert.deepEqual(payload.generationConfig.thinkingConfig, { thinkingBudget: 1024, includeThoughts: true });
  assert.equal(payload.generationConfig.topK, 40);
});

test('Milestone 1: extractThinkingArtifacts 与消息 hiddenFromAi / usage 规范化', async () => {
  const sanitizer = await loadBundledModule('../src/core/tavern/tavernTextSanitizer.ts');
  const dataMod = await loadBundledModule('../src/core/tavern/tavernData.ts');

  const thinking = sanitizer.extractThinkingArtifacts('<thinking>内心推演：先安抚旅人</thinking>\n正文回复内容');
  assert.equal(thinking, '内心推演：先安抚旅人');

  const normalized = dataMod.normalizeTavernMessages([
    {
      id: 'm1',
      role: 'assistant',
      content: '正文',
      hiddenFromAi: true,
      thinking: '推演内容',
      usage: { promptTokens: 1200, completionTokens: 300, cachedTokens: 900, latencyMs: 1450, tokensPerSec: 42.3 },
    },
  ]);

  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].hiddenFromAi, true);
  assert.equal(normalized[0].thinking, '推演内容');
  assert.equal(normalized[0].usage?.cachedTokens, 900);
  assert.equal(normalized[0].usage?.tokensPerSec, 42.3);
});

// =========================================================================
// Milestone 2: Worldbook v2 (@D Depth, Recursion, Card Binding, Timing, SelectiveLogic)
// =========================================================================

test('Milestone 2: 世界书角色绑定、3跳递归、@D 深度注入、selectiveLogic 与时序状态', async () => {
  const wb = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');
  const jb = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');

  wb.resetWorldbookTimingState('test_sess_1');

  const books = [
    {
      id: 'wb_1',
      name: '奇幻世界观',
      enabled: true,
      scanDepth: 4,
      maxMatchedEntries: 10,
      maxInjectedChars: 8000,
      boundCardIds: ['card_A'],
      recursiveScan: true,
      entries: [
        {
          id: 'e_hop1',
          name: '圣剑线索',
          keywords: ['圣剑'],
          content: '圣剑藏于星陨神殿。',
          enabled: true,
          constant: false,
          order: 10,
          position: 'before_char',
        },
        {
          id: 'e_hop2',
          name: '星陨神殿',
          keywords: ['星陨神殿'],
          content: '神殿由苍蓝守卫看守。',
          enabled: true,
          constant: false,
          order: 20,
          position: 'in_chat',
          depth: 1,
          role: 'system',
        },
        {
          id: 'e_not_any',
          name: '和平状态',
          keywords: ['圣剑'],
          secondaryKeywords: ['叛徒'],
          selectiveLogic: 'not_any',
          content: '此时神殿处于和平期。',
          enabled: true,
          constant: false,
          order: 30,
          sticky: 2,
          cooldown: 1,
        },
      ],
      updatedAt: Date.now(),
    },
  ];

  // 未绑定的角色卡 B 不应命中
  const miss = wb.buildTavernWorldbookInjection(
    books,
    [{ role: 'user', content: '我想寻找圣剑' }],
    { char: '莉莉丝', user: '旅人' },
    { cardId: 'card_B', sessionKey: 'test_sess_1' },
  );
  assert.equal(miss.matches.length, 0);

  // 绑定的角色卡 A 命中圣剑 -> 递归触发星陨神殿（@D1） -> 命中和平状态（sticky=2）
  const hit = wb.buildTavernWorldbookInjection(
    books,
    [{ role: 'user', content: '我想寻找圣剑' }],
    { char: '莉莉丝', user: '旅人' },
    { cardId: 'card_A', sessionKey: 'test_sess_1', commitTimingState: true },
  );
  assert.ok(hit.matches.some((m) => m.entry.id === 'e_hop1'));
  assert.ok(hit.matches.some((m) => m.entry.id === 'e_hop2'));
  assert.ok(hit.matches.some((m) => m.entry.id === 'e_not_any'));
  assert.equal(hit.depthEntries.length, 1);
  assert.equal(hit.depthEntries[0].depth, 1);

  // 验证 @D 注入进入 compileTavernJailbreakPayload 后精确落在距尾部 depth=1 位置
  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: '系统提示',
    messages: [
      { id: 'u1', role: 'user', content: '第一句' },
      { id: 'a1', role: 'assistant', content: '第一回' },
      { id: 'u2', role: 'user', content: '最后一句' },
    ],
    config: jb.normalizeTavernJailbreakConfig(null),
    depthEntries: hit.depthEntries,
  });
  const injectedIdx = compiled.messages.findIndex((m) => m.content.includes('苍蓝守卫'));
  assert.equal(injectedIdx, compiled.messages.length - 2);

  // 下一回合不提关键词，sticky=2 仍保持和平状态生效
  const stickyHit = wb.buildTavernWorldbookInjection(
    books,
    [{ role: 'user', content: '今天天气不错' }],
    { char: '莉莉丝', user: '旅人' },
    { cardId: 'card_A', sessionKey: 'test_sess_1', commitTimingState: true },
  );
  assert.ok(stickyHit.matches.some((m) => m.entry.id === 'e_not_any'));

  // ST JSON 导出再导入完整保留递归、@D 深度与 selectiveLogic
  const stJson = wb.exportTavernWorldbook(books[0]);
  assert.ok(stJson);
  const reimported = wb.importTavernWorldbooks(stJson);
  assert.equal(reimported.length, 1);
  assert.equal(reimported[0].recursiveScan, true);
  const reHop2 = reimported[0].entries.find((e) => e.name === '星陨神殿');
  assert.equal(reHop2?.position, 'in_chat');
  assert.equal(reHop2?.depth, 1);
});

// =========================================================================
// Milestone 3: MVU Variables, Branch Persistence, ST regex_scripts, Sandbox Frame & Quick Replies
// =========================================================================

test('Milestone 3: MVU 变量解析更新与分支记忆持久化', async () => {
  const vars = await loadBundledModule('../src/core/tavern/tavernVariables.ts');
  const branch = await loadBundledModule('../src/core/tavern/tavernBranchMemory.ts');

  const outcome = vars.applyMvuVariableUpdates(
    `角色微笑着递给你钥匙。\n<UpdateVariable>\n_.set('location', '钟楼顶层')\n_.add('affection', 15)\nhp -= 5\n</UpdateVariable>\n{{setvar::mood::开心}}`,
    { affection: '50', hp: '100' },
  );
  assert.equal(outcome.nextVariables.location, '钟楼顶层');
  assert.equal(outcome.nextVariables.affection, '65');
  assert.equal(outcome.nextVariables.hp, '95');
  assert.equal(outcome.nextVariables.mood, '开心');
  assert.equal(outcome.cleanedReply, '角色微笑着递给你钥匙。');

  // 变量在分支切换、分叉与归档恢复中完整保留
  const lib0 = branch.migrateLegacyBranchMemory(null, []);
  const lib1 = branch.setActiveSessionVariables(lib0, outcome.nextVariables);
  const snap = branch.archiveBranchSnapshot(lib1);
  assert.equal(snap.variables?.affection, '65');

  const libForked = branch.forkBranchSession(lib1, [{ id: 'm1', role: 'user', content: 'hi' }]);
  assert.equal(branch.activeBranchSession(libForked).variables?.location, '钟楼顶层');

  const libRestored = branch.restoreBranchSnapshot(branch.migrateLegacyBranchMemory(null, []), snap, [{ id: 'm1', role: 'user', content: 'hi' }]);
  assert.equal(branch.activeBranchSession(libRestored).variables?.mood, '开心');
});

test('Milestone 3: ST regex_scripts、沙盒前端卡与 Quick Replies 兼容', async () => {
  const rx = await loadBundledModule('../src/core/tavern/tavernRegexScripts.ts');
  const qr = await loadBundledModule('../src/core/tavern/tavernQuickReplies.ts');
  const sandbox = await loadBundledModule('../src/components/tavern/TavernSandboxFrame.tsx');

  const scripts = rx.importStRegexScripts({
    regex_scripts: [
      {
        id: 'card_hud',
        scriptName: '状态栏美化',
        findRegex: '/\\[HP:(\\d+)\\]/g',
        replaceString: '<div style="color:red">生命值：$1</div>',
        placement: [2],
        markdownOnly: true,
        promptOnly: false,
      },
    ],
  });
  assert.equal(scripts.length, 1);

  // prompt 模式不执行 markdownOnly 脚本
  assert.equal(rx.applyStRegexScripts('[HP:88]', scripts, { placement: 'ai_output', mode: 'prompt' }), '[HP:88]');
  // display 模式执行并触发富 HTML 沙盒检测
  const rendered = rx.applyStRegexScripts('[HP:88]', scripts, { placement: 'ai_output', mode: 'display' });
  assert.equal(rendered, '<div style="color:red">生命值：88</div>');
  assert.equal(rx.detectRichHtmlCardMarkup(rendered), true);

  const srcDoc = sandbox.buildTavernSandboxSrcDoc(rendered, {
    charName: '蕾拉',
    userName: '旅人',
    messageId: 'm1',
    messageIndex: 0,
    messages: [],
    variables: { hp: '88' },
  });
  assert.ok(srcDoc.includes('window.TavernHelper'));
  assert.ok(srcDoc.includes('window.SillyTavern'));
  assert.ok(srcDoc.includes('生命值：88'));

  const importedQr = qr.importSillyTavernQuickReplyJson({
    name: '战斗指令',
    qrList: [
      { label: '观察四周', message: '我仔细观察周围环境。' },
      { label: '设为夜幕', message: '/setvar time=夜晚', preventAutoExecute: true },
    ],
  });
  assert.equal(importedQr.length, 1);
  assert.equal(qr.getActiveQuickRepliesForCard(importedQr).length, 2);
});

// =========================================================================
// Milestone 4: Sandboxed SillyTavern Extension Host
// =========================================================================

test('Milestone 4: ST 插件导入重写、ZIP 解析与隔离沙盒宿主', async () => {
  const host = await loadBundledModule('../src/core/tavern/stExtensionHost.ts');

  const rewritten = host.rewriteStExtensionImports(
    `import { eventSource, event_types as et } from '../../../../script.js';\nimport { extension_settings } from '../../../extensions.js';`,
  );
  assert.ok(rewritten.includes('const { eventSource, event_types: et } = window.__YCY_ST_SHIM__;'));
  assert.ok(rewritten.includes('const { extension_settings } = window.__YCY_ST_SHIM__;'));

  const zipBuf = buildSyntheticZip([
    {
      name: 'my-ext/manifest.json',
      data: JSON.stringify({
        display_name: '剧情追踪插件',
        version: '1.2.0',
        author: 'ST Community',
        js: 'index.js',
        css: 'style.css',
      }),
      deflate: true,
    },
    {
      name: 'my-ext/index.js',
      data: `import { setExtensionPrompt } from '../../../../script.js';\nsetExtensionPrompt('tracker', '保持悬疑氛围', 1, 0);`,
      deflate: true,
    },
    {
      name: 'my-ext/style.css',
      data: `.tracker { color: hotpink; }`,
    },
  ]);

  const ext = await host.parseStExtensionZip(zipBuf);
  assert.equal(ext.displayName, '剧情追踪插件');
  assert.equal(ext.version, '1.2.0');
  assert.ok(ext.styleCss.includes('hotpink'));

  const doc = host.buildStExtensionSandboxDoc(ext, {
    charName: '蕾拉',
    userName: '旅人',
    characterId: 'c1',
    messages: [],
    variables: {},
  });
  assert.ok(doc.includes('window.SillyTavern = { getContext'));
  assert.ok(doc.includes('window.$ = window.jQuery = jQuery'));
  assert.ok(doc.includes('const { setExtensionPrompt } = window.__YCY_ST_SHIM__;'));

  host.setStExtensionInjectedPrompt({
    extensionId: ext.id,
    key: 'tracker',
    content: '保持悬疑氛围',
    position: 'in_chat',
    depth: 1,
    role: 'system',
  });
  assert.equal(host.getActiveStExtensionPrompts(new Set([ext.id])).length, 1);
  host.clearStExtensionPromptsFor(ext.id);
  assert.equal(host.getActiveStExtensionPrompts(new Set([ext.id])).length, 0);
});

// =========================================================================
// Milestone 5: Semantic Vector Memory (RAG) & Visual Branch Tree
// =========================================================================

test('Milestone 5: 向量语义记忆余弦相似度、召回排序与本地缓存复用', async () => {
  const vec = await loadBundledModule('../src/core/tavern/tavernVectorMemory.ts');
  const tree = await loadBundledModule('../src/components/tavern/TavernBranchTreeModal.tsx');

  assert.ok(Math.abs(vec.cosineSimilarity([1, 0], [1, 0]) - 1) < 1e-6);
  assert.equal(vec.cosineSimilarity([1, 0], [0, 1]), 0);

  let fetchCalls = 0;
  let lastBatchLen = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    fetchCalls += 1;
    const body = JSON.parse(init.body);
    lastBatchLen = body.input.length;
    const data = body.input.map((text, index) => ({
      index,
      embedding: text.includes('海盗') || text.includes('宝藏') ? [1, 0, 0] : [0, 1, 0],
    }));
    return new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const msgs = [
      { id: 'old_1', role: 'assistant', content: '我们在孤岛深处发现了海盗留下的古老宝藏地图。' },
      { id: 'old_2', role: 'user', content: '今天早饭吃了烤面包和牛奶。' },
    ];
    const cfg = {
      enabled: true,
      baseUrl: 'https://api.siliconflow.cn/v1',
      apiKey: 'sk-test-vec',
      rememberApiKey: false,
      model: 'BAAI/bge-m3',
      topK: 2,
      minScore: 0.5,
    };

    const res1 = await vec.recallSemanticTavernHistory('card_vec_1', msgs, '那张海盗宝藏地图在哪里？', { config: cfg });
    assert.equal(fetchCalls, 1);
    assert.equal(lastBatchLen, 3); // 1 query + 2 uncached messages
    assert.equal(res1.hits.length, 1);
    assert.equal(res1.hits[0].messageId, 'old_1');
    assert.ok(res1.context.includes('本分支语义召回历史'));

    // 第二次查询应命中缓存，仅嵌入 1 条 query！
    const res2 = await vec.recallSemanticTavernHistory('card_vec_1', msgs, '宝藏的线索', { config: cfg });
    assert.equal(fetchCalls, 2);
    assert.equal(lastBatchLen, 1);
    assert.equal(res2.hits[0].messageId, 'old_1');
  } finally {
    globalThis.fetch = origFetch;
  }

  // 分支树父子层级构建
  const roots = tree.buildArchiveBranchTree([
    { id: 'a1', cardId: 'c1', title: '主线', kind: 'save', createdAt: 100, updatedAt: 100, messages: [] },
    { id: 'a2', cardId: 'c1', title: '支线A', kind: 'branch', parentArchiveId: 'a1', createdAt: 200, updatedAt: 200, messages: [] },
    { id: 'a3', cardId: 'c1', title: '支线A-检查点', kind: 'checkpoint', parentArchiveId: 'a2', createdAt: 300, updatedAt: 300, messages: [] },
  ]);
  assert.equal(roots.length, 1);
  assert.equal(roots[0].children[0].archive.id, 'a2');
  assert.equal(roots[0].children[0].children[0].archive.id, 'a3');
});

// =========================================================================
// Milestone 6: ZIP Security, PNG iTXt (compressed/uncompressed), PNG Export Roundtrip & .charx
// =========================================================================

test('Milestone 6: ZIP 路径穿越拦截、PNG iTXt 压缩块、标准 PNG 导出回环与 .charx 导入', async () => {
  const zp = await loadBundledModule('../src/core/tavern/zipAndPngUtils.ts');
  const parserMod = await loadBundledModule('../src/core/tavern/tavernCardParser.ts');
  const { TavernCardParser } = parserMod;

  // 1. ZIP 路径穿越防护
  const evilZip = buildSyntheticZip([
    { name: '../../etc/passwd', data: 'root:x:0:0' },
    { name: 'safe.txt', data: 'hello', deflate: true },
  ]);
  const parsedZip = await zp.parseZipEntries(evilZip);
  assert.equal(parsedZip.has('../../etc/passwd'), false);
  assert.equal(new TextDecoder().decode(parsedZip.get('safe.txt')), 'hello');

  // 2. PNG 压缩 iTXt 块读取
  const cardPayload = {
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: '星轨魔女',
      description: '掌握星象的神秘占卜师',
      personality: '冷静而温柔',
      scenario: '午夜天文台',
      first_mes: '欢迎来到星象塔。',
      tags: ['奇幻', '占卜'],
      extensions: {
        regex_scripts: [
          { id: 'rx_star', scriptName: '星辰特效', findRegex: '/★/g', replaceString: '✦', placement: [2], markdownOnly: true },
        ],
      },
    },
  };
  const base64Json = Buffer.from(JSON.stringify(cardPayload), 'utf-8').toString('base64');
  const compressedPayload = deflateSync(Buffer.from(base64Json, 'utf-8'));
  // iTXt: keyword + \0 + compFlag(1) + compMethod(0) + lang(\0) + transKey(\0) + compressedText
  const itxtData = Buffer.concat([
    Buffer.from('ccv3', 'latin1'),
    Buffer.from([0, 1, 0, 0, 0]),
    compressedPayload,
  ]);
  const itxtPng = buildPngWithChunks([{ type: 'iTXt', data: itxtData }]);
  const extractedJson = await TavernCardParser.readEmbeddedCharacterJsonAsync(
    itxtPng.buffer.slice(itxtPng.byteOffset, itxtPng.byteOffset + itxtPng.byteLength),
  );
  assert.ok(extractedJson);
  const parsedFromItxt = TavernCardParser.parseJsonCard(extractedJson);
  assert.equal(parsedFromItxt?.name, '星轨魔女');
  assert.deepEqual(parsedFromItxt?.tags, ['奇幻', '占卜']);
  assert.equal(parsedFromItxt?.regexScripts?.length, 1);

  // 3. 标准 PNG 导出 (V2 chara + V3 ccv3) -> 重新解析完整回环
  const basePng = buildPngWithChunks([]);
  const exportedBlob = await TavernCardParser.exportCardToPng(parsedFromItxt, basePng);
  const exportedBytes = new Uint8Array(await exportedBlob.arrayBuffer());
  const roundtripJson = TavernCardParser.readEmbeddedCharacterJson(exportedBytes);
  assert.ok(roundtripJson);
  const roundtripCard = TavernCardParser.parseJsonCard(roundtripJson);
  assert.equal(roundtripCard?.name, '星轨魔女');
  assert.equal(roundtripCard?.regexScripts?.length, 1);

  // 4. .charx V3 容器解析（含 card.json、主头像与情绪差分，且 happy 自动映射到 smile）
  const charxZip = buildSyntheticZip([
    { name: 'card.json', data: JSON.stringify(cardPayload), deflate: true },
    { name: 'assets/icon/main.png', data: basePng },
    { name: 'assets/emotion/happy.png', data: basePng },
  ]);
  const charxCard = await TavernCardParser.parseCharxCard(charxZip);
  assert.ok(charxCard);
  assert.equal(charxCard.name, '星轨魔女');
  assert.ok(charxCard.avatar.startsWith('data:image/png;base64,'));
  assert.ok(charxCard.expressions?.smile?.startsWith('data:image/png;base64,'));
  assert.equal(charxCard.regexScripts?.length, 1);
});

// =========================================================================
// Polish Round: Native Model Catalog, Auxiliary Options, Full Backup & PromptOnly Scrubbing
// =========================================================================

test('Polish: 模型目录拉取支持 Claude 原生与 Gemini 原生鉴权和前缀剥离', async () => {
  const catalog = await loadBundledModule('../src/core/ai/openaiModelCatalog.ts');
  const cp = await loadBundledModule('../src/core/tavern/tavernConnectionProfiles.ts');

  assert.equal(catalog.resolveOpenAIModelsUrl('https://api.anthropic.com', 'anthropic').url, 'https://api.anthropic.com/v1/models');
  assert.equal(catalog.resolveOpenAIModelsUrl('https://generativelanguage.googleapis.com', 'gemini').url, 'https://generativelanguage.googleapis.com/v1beta/models');

  let capturedHeaders = {};
  const claudeRes = await catalog.fetchOpenAIModelCatalog({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-ant-key',
    protocol: 'anthropic',
    customHeaders: { 'X-Custom': 'yes' },
    fetchText: async (_url, init) => {
      capturedHeaders = init.headers;
      return {
        response: { ok: true, status: 200 },
        text: JSON.stringify({ data: [{ id: 'claude-3-7-sonnet-20250219' }] }),
      };
    },
  });
  assert.equal(claudeRes.ok, true);
  assert.equal(capturedHeaders['x-api-key'], 'sk-ant-key');
  assert.equal(capturedHeaders['anthropic-version'], '2023-06-01');
  assert.equal(capturedHeaders['X-Custom'], 'yes');
  assert.deepEqual(claudeRes.models, ['claude-3-7-sonnet-20250219']);

  const geminiRes = await catalog.fetchOpenAIModelCatalog({
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'AIza-key',
    protocol: 'gemini',
    fetchText: async (_url, init) => {
      capturedHeaders = init.headers;
      return {
        response: { ok: true, status: 200 },
        text: JSON.stringify({ models: [{ name: 'models/gemini-2.5-pro' }, { name: 'models/gemini-2.5-flash' }] }),
      };
    },
  });
  assert.equal(geminiRes.ok, true);
  assert.equal(capturedHeaders['x-goog-api-key'], 'AIza-key');
  assert.deepEqual(geminiRes.models, ['gemini-2.5-pro', 'gemini-2.5-flash']);

  const aux = cp.buildTavernAuxiliaryLlmGenerationOptions({
    provider: 'custom',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'k',
    model: 'claude',
    userName: 'u',
    rememberApiKey: false,
    customHeaders: { 'X-Title': 'YCY' },
  });
  assert.equal(aux.protocol, 'anthropic');
  assert.deepEqual(aux.customHeaders, { 'X-Title': 'YCY' });
});

test('Polish: 全量备份纳入 5 个生态新键且自动剥离连接方案与向量配置密钥', async () => {
  globalThis.localStorage.clear();
  const backup = await loadBundledModule('../src/core/tavern/signInCodeEngine.ts');
  const { SignInCodeEngine } = backup;

  globalThis.localStorage.setItem('ycy_tavern_connection_profiles_v1', JSON.stringify([
    { id: 'p1', name: 'Claude', provider: 'custom', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'sk-secret-ant', rememberApiKey: true, model: 'claude-3-7', userName: 'u', updatedAt: 1 },
  ]));
  globalThis.localStorage.setItem('ycy_tavern_vector_config_v1', JSON.stringify({
    enabled: true, baseUrl: 'https://api.siliconflow.cn/v1', apiKey: 'sk-secret-vec', rememberApiKey: true, model: 'BAAI/bge-m3', topK: 3, minScore: 0.35,
  }));
  globalThis.localStorage.setItem('ycy_tavern_st_regex_scripts_v1', JSON.stringify([
    { id: 'r1', scriptName: '剥离状态栏', findRegex: '/<status>[\\s\\S]*?<\\/status>/g', replaceString: '', placement: [2], promptOnly: true, markdownOnly: false, disabled: false, trimStrings: [] },
  ]));
  globalThis.localStorage.setItem('ycy_tavern_quick_replies_v1', JSON.stringify([
    { id: 'q1', name: '常用', enabled: true, items: [{ id: 'i1', label: '继续', message: '继续' }], updatedAt: 1 },
  ]));
  globalThis.localStorage.setItem('ycy_tavern_st_extensions_v1', JSON.stringify([
    { id: 'ext1', name: 'demo', displayName: 'Demo', version: '1.0', author: '', description: '', enabled: true, entryJs: 'console.log(1)', styleCss: '', settings: {}, installedAt: 1 },
  ]));

  const exported = SignInCodeEngine.generateSignInCode({ extended: true });
  const parsed = JSON.parse(exported.jsonStr);
  assert.ok(parsed.snapshot.ycy_tavern_connection_profiles_v1);
  assert.ok(parsed.snapshot.ycy_tavern_vector_config_v1);
  assert.ok(parsed.snapshot.ycy_tavern_st_regex_scripts_v1);
  assert.ok(parsed.snapshot.ycy_tavern_quick_replies_v1);
  assert.ok(parsed.snapshot.ycy_tavern_st_extensions_v1);
  // 密钥必须彻底脱敏且 rememberApiKey 重置为 false
  assert.equal(exported.jsonStr.includes('sk-secret-ant'), false);
  assert.equal(exported.jsonStr.includes('sk-secret-vec'), false);
  assert.equal(parsed.snapshot.ycy_tavern_connection_profiles_v1.value[0].rememberApiKey, false);
  assert.equal(parsed.snapshot.ycy_tavern_vector_config_v1.value.rememberApiKey, false);
});

test('Polish: 历史 AI 消息 promptOnly 正则按 depth 精准剥离旧状态栏', async () => {
  const rx = await loadBundledModule('../src/core/tavern/tavernRegexScripts.ts');
  const scripts = rx.importStRegexScripts([
    {
      id: 'strip_old_hud',
      scriptName: '剥离旧楼层状态栏',
      findRegex: '/<status>[\\s\\S]*?<\\/status>/gi',
      replaceString: '',
      placement: [2],
      promptOnly: true,
      markdownOnly: false,
      minDepth: 2,
    },
  ]);

  const rawMsg = '正文剧情。<status>HP:100</status>';
  // 深度 0/1 保留，深度 2 及更早历史发送给 AI 时剥离状态栏省 Token
  assert.equal(rx.applyStRegexScripts(rawMsg, scripts, { placement: 'ai_output', mode: 'prompt', depth: 1 }), rawMsg);
  assert.equal(rx.applyStRegexScripts(rawMsg, scripts, { placement: 'ai_output', mode: 'prompt', depth: 2 }), '正文剧情。');
  // display 模式不受 promptOnly 脚本影响
  assert.equal(rx.applyStRegexScripts(rawMsg, scripts, { placement: 'ai_output', mode: 'display', depth: 5 }), rawMsg);
});

// =========================================================================
// Parity Wave: Card Worldbook v2, ST JSONL, Global Macros, Slash Commands, Persona Binding & Translator
// =========================================================================

test('Parity 1: 角色卡内置 character_book 支持递归扫描、@D 深度注入与完整导入导出', async () => {
  const parserMod = await loadBundledModule('../src/core/tavern/tavernCardParser.ts');
  const { TavernCardParser } = parserMod;

  const cardJson = JSON.stringify({
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: '深海歌姬',
      description: '沉没遗迹的守护者',
      personality: '温柔而忧郁',
      scenario: '潮汐神殿',
      first_mes: '海浪带来了你的脚步声。',
      character_book: {
        name: '潮汐设定集',
        recursive_scanning: true,
        entries: [
          {
            id: 1,
            comment: '人鱼传说',
            keys: ['珍珠'],
            content: '人鱼珍珠来自苍渊海沟。',
            enabled: true,
            position: 'before_char',
          },
          {
            id: 2,
            comment: '苍渊海沟',
            keys: ['苍渊海沟'],
            content: '海沟深处沉睡着远古鲸神。',
            enabled: true,
            position: 4,
            extensions: { position: 4, depth: 1, role: 0, probability: 100 },
          },
        ],
      },
    },
  });

  const card = TavernCardParser.parseJsonCard(cardJson);
  assert.ok(card);
  assert.equal(card.worldBookRecursiveScan, true);
  assert.equal(card.worldBookEntries?.length, 2);
  assert.equal(card.worldBookEntries?.[1].position, 'in_chat');
  assert.equal(card.worldBookEntries?.[1].depth, 1);

  const injected = TavernCardParser.buildWorldBookInjection(
    card,
    [{ role: 'user', content: '我拾起了一颗发光的珍珠' }],
    { user: '旅人' },
    { sessionKey: 'card_wb_test_1', commitTimingState: true },
  );
  assert.ok(injected.topContext.includes('苍渊海沟'));
  assert.equal(injected.depthEntries.length, 1);
  assert.equal(injected.depthEntries[0].depth, 1);
  assert.ok(injected.depthEntries[0].content.includes('远古鲸神'));

  // 导出再导入完整保留 recursive_scanning 与 @D 深度
  const reimported = TavernCardParser.parseJsonCard(TavernCardParser.exportJsonCard(card));
  assert.equal(reimported?.worldBookRecursiveScan, true);
  assert.equal(reimported?.worldBookEntries?.[1].position, 'in_chat');
  assert.equal(reimported?.worldBookEntries?.[1].depth, 1);
});

test('Parity 2: SillyTavern .jsonl 聊天记录双向导入导出保留 swipes / thinking / hidden', async () => {
  const jsonlMod = await loadBundledModule('../src/core/tavern/tavernJsonl.ts');

  const sourceMsgs = [
    {
      id: 'm1',
      role: 'user',
      content: '今晚月色真美。',
      timestamp: 1700000000000,
    },
    {
      id: 'm2',
      role: 'assistant',
      content: '是啊，风也很温柔。',
      timestamp: 1700000005000,
      thinking: '先顺着话题安抚玩家',
      hiddenFromAi: true,
      candidateReplies: ['确实很美。', '是啊，风也很温柔。'],
      activeCandidateIndex: 1,
    },
  ];

  const jsonlText = jsonlMod.exportSillyTavernJsonl({ name: '阿宁' }, '旅人', sourceMsgs);
  const lines = jsonlText.split('\n');
  assert.equal(lines.length, 3); // 1 header + 2 messages

  const parsed = jsonlMod.parseSillyTavernJsonl(jsonlText);
  assert.equal(parsed.headerMeta?.charName, '阿宁');
  assert.equal(parsed.headerMeta?.userName, '旅人');
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.messages[1].thinking, '先顺着话题安抚玩家');
  assert.equal(parsed.messages[1].hiddenFromAi, true);
  assert.deepEqual(parsed.messages[1].candidateReplies, ['确实很美。', '是啊，风也很温柔。']);
  assert.equal(parsed.messages[1].activeCandidateIndex, 1);
});

test('Parity 3 & 4: 全局高频宏与原生斜杠命令 / 骰子引擎', async () => {
  const macros = await loadBundledModule('../src/core/tavern/tavernMacros.ts');
  const slash = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const expanded = macros.expandTavernMacros(
    '{{// 内部注释}}角色={{char}} 玩家={{user}} 骰子={{roll:1d20}} 上句={{lastUserMessage}} 状态={{getvar::mood}} 场景={{scenario}}   {{trim}}  尾',
    {
      char: '莉莉丝',
      user: '旅人',
      lastUserMessage: '你好',
      scenario: '星象塔',
      variables: { mood: '愉悦' },
    },
  );
  assert.equal(expanded.includes('内部注释'), false);
  assert.ok(expanded.includes('角色=莉莉丝'));
  assert.ok(expanded.includes('上句=你好'));
  assert.ok(expanded.includes('状态=愉悦'));
  assert.ok(expanded.includes('场景=星象塔尾'));
  assert.match(expanded, /骰子=\d+/);

  const dice = slash.evaluateTavernDiceRoll('2d6+3', () => 0.5); // each die -> 4 => 4+4+3=11
  assert.equal(dice?.total, 11);
  assert.equal(slash.evaluateTavernDiceRoll('999d10000'), null);

  assert.deepEqual(slash.parseTavernSlashCommand('/roll 1d20+2'), { type: 'roll', expression: '1d20+2' });
  assert.deepEqual(slash.parseTavernSlashCommand('/setvar hp=80'), { type: 'setvar', key: 'hp', value: '80' });
  assert.deepEqual(slash.parseTavernSlashCommand('/impersonate 强硬一点'), { type: 'impersonate', guidance: '强硬一点' });
  assert.deepEqual(slash.parseTavernSlashCommand('/hide 3'), { type: 'hide', count: 3 });
  assert.deepEqual(slash.parseTavernSlashCommand('/sys 夜色渐深'), { type: 'sys', text: '夜色渐深' });
});

test('Parity 5 & 6: 玩家人设按角色卡绑定隔离 + 双语翻译配置与消息译文持久规范化', async () => {
  const pp = await loadBundledModule('../src/core/tavern/tavernPlayerPresets.ts');
  const tr = await loadBundledModule('../src/core/tavern/tavernTranslator.ts');
  const dataMod = await loadBundledModule('../src/core/tavern/tavernData.ts');

  const profile = pp.normalizeTavernPlayerProfile({
    identity: '基础身份',
    presets: [
      { id: 'p_global', name: '全局风格', description: '', prompt: '偏文艺细腻', enabled: true },
      { id: 'p_knight', name: '圣骑士', description: '', prompt: '我是王国骑士团长', enabled: true, boundCardIds: ['card_fantasy'] },
    ],
  });

  const ctxFantasy = pp.buildTavernPlayerPromptContext(profile, 'card_fantasy');
  const ctxCampus = pp.buildTavernPlayerPromptContext(profile, 'card_campus');
  assert.ok(ctxFantasy.includes('王国骑士团长'));
  assert.ok(ctxFantasy.includes('偏文艺细腻'));
  assert.equal(ctxCampus.includes('王国骑士团长'), false);
  assert.ok(ctxCampus.includes('偏文艺细腻'));

  const savedTr = tr.saveTavernTranslationConfig({ enabled: true, translateInputTo: 'en', translateOutputTo: 'zh-CN', displayMode: 'translated_only' });
  assert.equal(savedTr.enabled, true);
  assert.equal(savedTr.translateInputTo, 'en');
  assert.equal(tr.cleanTranslatedOutput('```text\n译文：晚安，旅人。\n```'), '晚安，旅人。');

  const msgs = dataMod.normalizeTavernMessages([
    { id: 'm1', role: 'assistant', content: 'Good night, traveler.', translatedContent: '晚安，旅人。' },
  ]);
  assert.equal(msgs[0].translatedContent, '晚安，旅人。');
});
