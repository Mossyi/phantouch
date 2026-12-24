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

test('Wave 63 #1 & #2 & #3b & #11b & #12d: Native adapters (Anthropic thinking cache guard, OpenRouter dedupe, PDF blocks), thinkingBudget:0, openRouterIgnoreProviders & 2026 costs', () => {
  const adapters = loadTsModuleSync('src/core/ai/nativeProviderAdapters.ts');

  // Anthropic caching must never attach cache_control onto thinking / redacted_thinking blocks
  const payload = adapters.buildAnthropicMessagesPayload({
    model: 'claude-opus-4-6',
    systemPrompt: 'System prompt',
    messages: [
      { role: 'user', content: 'Hello' },
      {
        role: 'assistant',
        content: 'Final answer',
        anthropicThinkingBlocks: [
          { type: 'thinking', thinking: 'internal thought', signature: 'sig123' },
        ],
      },
      { role: 'user', content: 'Follow up' },
    ],
    enablePromptCache: true,
    promptCacheTtl: '1h',
    cachingAtDepth: 1,
  });
  for (const m of payload.messages) {
    if (!Array.isArray(m.content)) continue;
    for (const blk of m.content) {
      if (blk.type === 'thinking' || blk.type === 'redacted_thinking') {
        assert.equal(blk.cache_control, undefined, 'thinking 块绝不能挂载 cache_control');
      }
    }
  }

  // PDF document blocks for Anthropic & Gemini via public payload builders (OpenAI `type: 'file'` part)
  const pdfDataUrl = 'data:application/pdf;base64,JVBERi0xLjQ=';
  const anthropicPdfPayload = adapters.buildAnthropicMessagesPayload({
    model: 'claude-sonnet-4-6',
    systemPrompt: 'sys',
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: '看文档' },
        { type: 'file', file: { file_data: pdfDataUrl } },
      ],
    }],
  });
  const anthropicBlocks = Array.isArray(anthropicPdfPayload.messages[0]?.content) ? anthropicPdfPayload.messages[0].content : [];
  assert.ok(
    anthropicBlocks.some((b) => b.type === 'document' && b.source?.media_type === 'application/pdf'),
    'Anthropic 适配器应将 application/pdf 转为原生 document 块',
  );
  const geminiPdfPayload = adapters.buildGeminiGeneratePayload({
    model: 'gemini-2.5-pro',
    systemPrompt: 'sys',
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: '看文档' },
        { type: 'file', file: { file_data: pdfDataUrl } },
      ],
    }],
  });
  const geminiParts = geminiPdfPayload.contents[0]?.parts || [];
  assert.ok(
    geminiParts.some((p) => p.inlineData?.mimeType === 'application/pdf'),
    'Gemini 适配器应将 application/pdf 转为 inlineData',
  );

  // OpenRouter Claude caching must not double-count already-marked breakpoints
  const orMsgs = [
    { role: 'system', content: [{ type: 'text', text: 'sys', cache_control: { type: 'ephemeral' } }] },
    { role: 'user', content: 'u1' },
    { role: 'assistant', content: 'a1' },
    { role: 'user', content: 'u2' },
    { role: 'assistant', content: 'a2' },
    { role: 'user', content: 'u3' },
  ];
  const cachedOrRes = adapters.applyOpenRouterClaudeCaching(
    orMsgs,
    'https://openrouter.ai/api/v1',
    'anthropic/claude-sonnet-4-6',
    '5m',
    2,
  );
  assert.equal(cachedOrRes.applied, true);
  let markedCount = 0;
  for (const m of cachedOrRes.messages) {
    if (Array.isArray(m.content) && m.content.some((p) => p && p.cache_control)) markedCount += 1;
  }
  assert.ok(markedCount >= 2 && markedCount <= 4, `OpenRouter Claude 缓存断点计数应合理 (actual=${markedCount})`);

  // thinkingBudget: 0 & openRouterIgnoreProviders preserved in profiles and tavernData
  const profiles = loadTsModuleSync('src/core/tavern/tavernConnectionProfiles.ts');
  const normProf = profiles.normalizeConnectionProfile({
    id: 'p_zero',
    name: 'Gemini No-Think',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    thinkingBudget: 0,
    openRouterIgnoreProviders: ['Azure', 'Novita'],
  });
  assert.equal(normProf.thinkingBudget, 0, 'normalizeConnectionProfile 必须保留 thinkingBudget: 0');
  assert.deepEqual(normProf.openRouterIgnoreProviders, ['Azure', 'Novita']);
  const applied = profiles.applyConnectionProfileToConfig(normProf);
  assert.equal(applied.thinkingBudget, 0, 'applyConnectionProfileToConfig 必须保留 thinkingBudget: 0');
  assert.deepEqual(applied.openRouterIgnoreProviders, ['Azure', 'Novita']);

  // 2026 cost estimator covers ST 1.20 new models
  const cost = loadTsModuleSync('src/core/tavern/tavernCostEstimator.ts');
  for (const modelId of ['gpt-6', 'gemini-4-pro', 'claude-opus-5', 'deepseek-v4', 'minimax-m4']) {
    const spec = cost.resolveModelPricing(modelId);
    assert.ok(spec && spec.id !== 'default_fallback' && spec.inputPerMillionUsd > 0, `2026 模型 ${modelId} 应命中定价表 (got ${spec?.id})`);
  }

  // llmClient source checks: Responses API activation, max_completion_tokens, reasoningTokens accumulation, multimodal degrade
  const llmSrc = readRepo('src/core/ai/llmClient.ts');
  assert.match(llmSrc, /\/\\\/responses\$\/i\.test\(/);
  assert.match(llmSrc, /max_completion_tokens/);
  assert.match(llmSrc, /reasoningTokens:\s*sumOpt\(/);
  assert.match(llmSrc, /degradeApiMessagesToText/);
});

test('Wave 63 #4 & #9 & #11c & #12a/b/c: World Info, Prompt Manager, CCv3 assets, LargeStorage cache & External Media hardening', () => {
  installMemoryLocalStorage();

  // Embedded lorebook preserves vectorized, decorators, delayUntilRecursion <= 10, delay <= 200
  const tavernData = loadTsModuleSync('src/core/tavern/tavernData.ts');
  const card = tavernData.normalizeTavernCard({
    id: 'card_wb_check',
    name: '测试角色',
    worldBookEntries: [
      {
        id: 'e1',
        keywords: [],
        content: '@@activate\n向量与装饰器设定',
        enabled: true,
        vectorized: true,
        delayUntilRecursion: 8,
        delay: 120,
      },
    ],
  });
  assert.equal(card.worldBookEntries?.length, 1, '带 vectorized / @@activate 的无关键词内置世界书条目不可被误丢弃');
  assert.equal(card.worldBookEntries[0].vectorized, true);
  assert.equal(card.worldBookEntries[0].delayUntilRecursion, 8);
  assert.equal(card.worldBookEntries[0].delay, 120);

  // Prompt Manager: namesBehavior=0 activates in group trigger + mergeAdjacentMessages respects speaker boundary + marker cacheBreakpoint roundtrip
  const jb = loadTsModuleSync('src/core/tavern/tavernJailbreak.ts');
  const compiledGroup = jb.compileTavernJailbreakPayload({
    config: { enabled: false, activePresetId: '', presets: [] },
    systemPrompt: 'SYS',
    messages: [
      { id: 'm1', role: 'assistant', name: '莲', content: '你好。' },
      { id: 'm2', role: 'assistant', name: '林汐', content: '我也来了。' },
    ],
    namesBehaviorOverride: 0,
    trigger: 'group',
    macroContext: { char: '莲', user: '旅人' },
  });
  assert.match(compiledGroup.messages[0].content, /^莲: /, '群聊模式下 namesBehavior=0 应自动加发言人前缀');
  assert.match(compiledGroup.messages[1].content, /^林汐: /);

  const mergedCompiled = jb.compileTavernJailbreakPayload({
    config: {
      enabled: true,
      activePresetId: 'p_merge',
      presets: [{
        id: 'p_merge',
        name: 'Merge Test',
        postProcessing: 'merge',
        entries: [],
        stripTags: [],
        stopStrings: [],
      }],
    },
    systemPrompt: 'SYS',
    messages: [
      { id: 'm1', role: 'assistant', name: '莲', content: '第一句' },
      { id: 'm2', role: 'assistant', name: '林汐', content: '第二句' },
    ],
  });
  assert.equal(mergedCompiled.messages.length, 2, '不同 speaker name 的连续同角色消息不应被合并抹平');

  const importedRes = jb.importTavernJailbreakJson(
    { enabled: true, activePresetId: '', presets: [] },
    JSON.stringify({
      prompts: [
        { identifier: 'chatHistory', name: 'Chat History', marker: true, cache_breakpoint: true },
      ],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'chatHistory', enabled: true }] }],
    }),
    'CacheMarkerTest',
  );
  const parsedPreset = importedRes.config.presets[importedRes.config.presets.length - 1];
  const histEntry = parsedPreset.entries.find((e) => e.marker === 'chat_history');
  assert.equal(histEntry?.cacheBreakpoint, true, 'Marker 条目的 cacheBreakpoint 应在导入时保留');
  const exportedJson = JSON.parse(jb.exportPresetAsSillyTavernJson(parsedPreset));
  const exportedHist = exportedJson.prompts.find((p) => p.identifier === 'chatHistory');
  assert.equal(exportedHist?.cache_breakpoint, true, 'Marker 条目的 cache_breakpoint 应在导出时保留');

  // World Info keep_activate_after_match preserves original activatedAtTurn across later turns & regenerate
  const wb = loadTsModuleSync('src/core/tavern/tavernWorldbooks.ts');
  const keepEntry = {
    id: 'wb_keep_1',
    name: '永久激活测试',
    keywords: ['封印'],
    secondaryKeywords: [],
    content: '@@keep_activate_after_match\n封印已解开',
    enabled: true,
    constant: false,
    order: 100,
    position: 'after_char',
    role: 'system',
  };
  const books = [{ id: 'b1', name: 'B1', enabled: true, boundCardIds: ['c1'], entries: [keepEntry] }];
  const turn3Msgs = [
    { role: 'user', content: '第1轮' },
    { role: 'user', content: '第2轮' },
    { role: 'user', content: '解开封印吧' },
  ];
  const turn3 = wb.matchTavernWorldbooks(books, turn3Msgs, { cardId: 'c1', sessionKey: 'sess_w63_keep', commitTimingState: true });
  assert.ok(turn3.some((m) => m.entry.id === 'wb_keep_1'));
  const turn5Msgs = [
    { role: 'user', content: '第1轮' },
    { role: 'user', content: '第2轮' },
    { role: 'user', content: '普通聊' },
    { role: 'user', content: '普通聊' },
    { role: 'user', content: '第5轮普通聊' },
  ];
  wb.matchTavernWorldbooks(books, turn5Msgs, { cardId: 'c1', sessionKey: 'sess_w63_keep', commitTimingState: true });
  // On turn 4 (simulating rollback/regenerate after turn 3), permanent activation from turn 3 must still hold!
  const turn4Msgs = [
    { role: 'user', content: '第1轮' },
    { role: 'user', content: '第2轮' },
    { role: 'user', content: '普通聊' },
    { role: 'user', content: '第4轮重抽' },
  ];
  const matchedOnTurn4 = wb.matchTavernWorldbooks(books, turn4Msgs, { cardId: 'c1', sessionKey: 'sess_w63_keep', commitTimingState: true });
  assert.ok(
    matchedOnTurn4.some((m) => m.entry.id === 'wb_keep_1'),
    'keep_activate_after_match 在更早轮次激活后，不应被后续轮次覆写 activatedAtTurn 导致重抽失效',
  );

  // CCv3 standalone JSON data.assets extraction + V3 export emits group_only_greetings
  const parser = loadTsModuleSync('src/core/tavern/tavernCardParser.ts');
  const parsedV3 = parser.TavernCardParser.parseJsonCard(JSON.stringify({
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: 'V3角色',
      description: 'desc',
      first_mes: 'hi',
      assets: [
        { type: 'icon', uri: 'https://example.com/icon.png', name: 'main', ext: 'png' },
        { type: 'emotion', uri: 'data:image/png;base64,AAAA', name: 'smile', ext: 'png' },
      ],
    },
  }));
  assert.equal(parsedV3.v3Assets?.main, 'https://example.com/icon.png');
  assert.equal(parsedV3.v3Assets?.smile, 'data:image/png;base64,AAAA');
  assert.equal(parsedV3.v3AssetTypes?.smile, 'emotion');

  const parserSrc = readRepo('src/core/tavern/tavernCardParser.ts');
  assert.ok((parserSrc.match(/group_only_greetings/g) || []).length >= 3, 'V3 PNG/.charx 导出应写入 group_only_greetings');

  // External media hardening: HTML background & CSS image-set
  const extMedia = loadTsModuleSync('src/core/tavern/tavernExternalMedia.ts');
  const blocked = extMedia.blockExternalMediaInMarkup(
    '<table background="https://evil.example/bg.png"><div style="background-image: image-set(url(https://evil.example/a.webp) 1x)">hi</div></table>',
    true,
  );
  assert.ok(!blocked.content.includes('evil.example'), 'HTML background 与 CSS image-set 外链图片应全部拦截');
  assert.ok(blocked.blockedCount >= 2);

  // LargeStorage & RemoteSync & VectorMemory source checks
  const largeSrc = readRepo('src/core/tavern/tavernLargeStorage.ts');
  assert.ok((largeSrc.match(/parsedSnapshotCache\.delete\(key\)/g) || []).length >= 3);
  const syncSrc = readRepo('src/core/tavern/tavernRemoteSync.ts');
  assert.match(syncSrc, /dataBankDocs\?:/);
  assert.match(syncSrc, /globalVariables\?:/);
  const vecSrc = readRepo('src/core/tavern/tavernVectorMemory.ts');
  assert.match(vecSrc, /fullText\?:/);
  assert.match(vecSrc, /sum1::\$\{item\.fullText \|\| item\.text\}/);
});

test('Wave 63 #7, #8 & #13: Macros 2.0, STscript || pipe-break, ReDoS guard, /setvar index=, /flushvar key, /trimstart & /custom-css', async () => {
  installMemoryLocalStorage();
  const macros = loadTsModuleSync('src/core/tavern/tavernMacros.ts');

  // Moment.js [literal] escape & Do ordinal day
  const dt = macros.expandTavernMacros('{{datetimeformat::YYYY [年] MM [月] Do}}', {
    char: '莲',
    user: '旅人',
    allowDeviceTime: true,
    date: new Date(2026, 2, 21, 14, 5, 9),
  });
  assert.equal(dt, '2026 年 03 月 21st');

  // getvar/getglobalvar structured index miss returns ''
  const miss = macros.expandTavernMacros('{{getvar::bag::99}}', {
    char: '莲',
    user: '旅人',
    variables: { bag: '["剑","盾"]' },
  });
  assert.equal(miss, '', '结构化索引越界应返回空串而非原始 JSON 字符串');

  // hasglobalvar nested path
  const hasNested = macros.expandTavernMacros('{{hasglobalvar::world.city}}', {
    char: '莲',
    user: '旅人',
    globalVariables: { world: '{"city":"银月城"}' },
  });
  assert.equal(hasNested, 'true');

  // Nested utility macro inside {{if ...}}
  const condOut = macros.expandTavernMacros('{{if {{roll:1d6}} >= 1}}命中{{else}}未中{{/if}}|{{if {{upper::yes}} == YES}}OK{{else}}NO{{/if}}', {
    char: '莲',
    user: '旅人',
  });
  assert.equal(condOut, '命中|OK');

  // Escaped comma in random choices
  const choiceOut = macros.expandTavernMacros('{{random:A\\, B}}', {
    char: '莲',
    user: '旅人',
  });
  assert.equal(choiceOut, 'A, B');

  // STscript || pipe-break, ReDoS guard, /setvar index=, /flushvar key, /trimstart, /custom-css
  const lite = loadTsModuleSync('src/core/tavern/tavernSlashRuntimeLite.ts');
  assert.ok(lite.KNOWN_STSCRIPT_COMMANDS.has('trimstart'));
  assert.ok(lite.KNOWN_STSCRIPT_COMMANDS.has('custom-css'));
  const pipeSteps = lite.splitStScriptPipelineDetailed('/echo hello || /echo {{pipe}}');
  assert.equal(pipeSteps.length, 2);
  assert.equal(pipeSteps[1].breakPipe, true);

  const slash = loadTsModuleSync('src/core/tavern/tavernSlashCommands.ts');
  const vars = { a: '1', b: '2', arr: '["x","y"]' };
  let cssEnabled = true;
  const notices = [];
  const host = {
    charName: '莲',
    userName: '旅人',
    notice: (msg) => notices.push(msg),
    getVariables: () => ({ ...vars }),
    updateVariables: (patch) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined) delete vars[k];
        else vars[k] = String(v);
      }
    },
    toggleCustomCss: (mode) => {
      cssEnabled = mode === 'on' ? true : mode === 'off' ? false : !cssEnabled;
      return cssEnabled ? 'on' : 'off';
    },
  };

  // || breaks pipe so second step sees empty {{pipe}}
  const breakRes = await slash.executeTavernSlashScript('/pass SECRET || /pass [{{pipe}}]', host);
  assert.equal(breakRes.pipe, '[]', '|| 应清空上一步 pipe 传递');

  // /setvar index= & /getvar index=
  await slash.executeTavernSlashScript('/setvar key=arr index=1 z', host);
  const getIdxRes = await slash.executeTavernSlashScript('/getvar key=arr index=1', host);
  assert.equal(getIdxRes.pipe, 'z');

  // /flushvar key only removes that single key
  await slash.executeTavernSlashScript('/flushvar a', host);
  assert.equal('a' in vars, false);
  assert.equal(vars.b, '2', '/flushvar a 不应误删其他变量 b');

  // /re-test ReDoS rejection
  const redosRes = await slash.executeTavernSlashScript('/re-test pattern="/(a+)+$/" aaaaaaaaaaaaaaaaaaaaaaaaa!', host);
  assert.equal(redosRes.pipe, 'false', '高风险嵌套量词正则应被安全拦截');

  // /trimstart trims leading incomplete fragment
  const trimRes = await slash.executeTavernSlashScript('/pass 残缺开头。真正的第一句！第二句 | /trimstart', host);
  assert.equal(trimRes.pipe, '真正的第一句！第二句');

  // /custom-css off/on
  const cssOff = await slash.executeTavernSlashScript('/custom-css off', host);
  assert.equal(cssEnabled, false);
  assert.equal(cssOff.pipe, 'off');

  // tavernGeneration enableCustomCss + openRouterAllowFallbacks override
  const gen = loadTsModuleSync('src/core/tavern/tavernGeneration.ts');
  const normGen = gen.normalizeTavernGenerationConfig({ enableCustomCss: false });
  assert.equal(normGen.enableCustomCss, false);
  const effSamplers = gen.resolveEffectiveAdvancedSamplers(
    { openRouterAllowFallbacks: false },
    { openRouterAllowFallbacks: true },
  );
  assert.equal(effSamplers.openRouterAllowFallbacks, true, '单通道显式 openRouterAllowFallbacks 应覆盖全局配置');
});

test('Wave 63 #3a, #5, #6, #10, #11a, #13 UI & #14 Four-Way Bundle Slimming', () => {
  // QuickReply chained composer handles all 4 combinations cleanly
  const qr = loadTsModuleSync('src/core/tavern/tavernQuickReplies.ts');
  assert.equal(qr.composeChainedQuickReplyMessage('/echo a', '/echo b', true), '/echo a | /echo b');
  assert.equal(qr.composeChainedQuickReplyMessage('/echo a', '普通台词', true), '/echo a | /send 普通台词');
  assert.equal(qr.composeChainedQuickReplyMessage('普通台词', '/echo b', true), '/send 普通台词 | /echo b');
  assert.equal(qr.composeChainedQuickReplyMessage('第一句', '第二句', true), '第一句\n第二句');

  // DelimitedListInput & UI bugfixes wiring
  const delimitedSrc = readRepo('src/components/tavern/DelimitedListInput.tsx');
  assert.match(delimitedSrc, /export const DelimitedListInput/);
  assert.match(delimitedSrc, /export const DelimitedListTextarea/);

  const extSrc = readRepo('src/components/tavern/TavernExtensionsPanel.tsx') + '\n' + readRepo('src/components/tavern/TavernExtensionsQrSection.tsx');
  assert.equal((extSrc.match(/ST 级联引用快捷集/g) || []).length, 1, 'TavernExtensionsPanel 不应再有重复渲染的 contextSets 区块');

  const wbSrc = (readRepo('src/components/tavern/TavernWorldbookManager.tsx') + '\n' + readRepo('src/components/tavern/TavernWorldbookEntryEditor.tsx'));
  assert.match(wbSrc, /excludedTags/);
  assert.match(wbSrc, /value="global">跟随全局设置/);
  assert.match(wbSrc, /max="10"/);

  const dbSrc = readRepo('src/components/tavern/TavernDataBankPanel.tsx');
  assert.match(dbSrc, /dbBindCardId !== '__current_chat__'/);

  const jbUiSrc = readRepo('src/components/tavern/TavernJailbreakEditor.tsx');
  assert.match(jbUiSrc, /onDirtyChange\?: \(dirty: boolean\) => void/);
  assert.match(jbUiSrc, /当前破甲预设还有未保存修改/);

  const appearanceSrc = readRepo('src/components/tavern/TavernApiAppearanceSection.tsx');
  assert.match(appearanceSrc, /enableCustomCss !== false/);

  const msgSrc = readRepo('src/components/tavern/TavernMessageItem.tsx');
  assert.match(msgSrc, /cacheCreationTokens/);
  assert.match(msgSrc, /reasoningTokens/);

  const inspectorSrc = readRepo('src/components/tavern/TavernPromptInspectorModal.tsx');
  assert.match(inspectorSrc, /actualUsage\.reasoningTokens/);
  assert.match(inspectorSrc, /actualUsage\.cacheCreationTokens/);

  // Batch 5: Four-way lazy slimming & vite zero-cycle chunking
  const apiSrc = (readRepo('src/components/tavern/TavernApiTab.tsx') + '\n' + readRepo('src/components/tavern/TavernApiAdvancedModelSection.tsx'));
  assert.match(apiSrc, /import\('\.\/TavernApiGenerationSection'\)/);
  assert.match(apiSrc, /enablePromptCache === true/);
  assert.match(apiSrc, /openRouterIgnoreProviders/);

  const cardsSrc = readRepo('src/components/tavern/TavernCardsTab.tsx');
  assert.match(cardsSrc, /import\('\.\/TavernCardStudioModal'\)/);

  const chatSrc = (readRepo('src/components/tavern/TavernChatTab.tsx') + '\n' + readRepo('src/components/tavern/TavernChatModalsHost.tsx'));
  assert.match(chatSrc, /import\('\.\/tavernSlashExecutor'\)/);
  assert.match(chatSrc, /generationConfig\.enableCustomCss === false/);
  assert.match(chatSrc, /inlineOpenThink/);

  const viteSrc = readRepo('vite.config.ts');
  assert.match(viteSrc, /DelimitedListInput\.tsx/);
  assert.match(viteSrc, /tavern-immersive-core/);
});
