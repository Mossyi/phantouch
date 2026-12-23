import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const moduleCache = new Map();
const loadTsModule = (relPath) => {
  const fullPath = path.resolve(repoRoot, relPath);
  if (moduleCache.has(fullPath)) return moduleCache.get(fullPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: fullPath,
  }).outputText;

  const mod = { exports: {} };
  moduleCache.set(fullPath, mod.exports);

  const localRequire = (spec) => {
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(fullPath), spec);
      for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return loadTsModule(path.relative(repoRoot, candidate));
        }
      }
    }
    if (spec === 'react') return { useCallback: (fn) => fn, useState: (v) => [v, () => {}] };
    throw new Error(`Unexpected import ${spec} from ${relPath}`);
  };

  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', transpiled);
  fn(mod.exports, localRequire, mod, fullPath, path.dirname(fullPath));
  moduleCache.set(fullPath, mod.exports);
  return mod.exports;
};

test('Wave 60 #1/#11: cacheControl 透传与剥离、customBody 后置覆盖、Anthropic/Gemini names_behavior 与预设导入导出', () => {
  const jb = loadTsModule('src/core/tavern/tavernJailbreak.ts');
  const adapters = loadTsModule('src/core/ai/nativeProviderAdapters.ts');

  // 1. squashConsecutiveSystemMessages 保留 cacheControl
  const squashed = jb.squashConsecutiveSystemMessages([
    { role: 'system', content: 'Sys A' },
    { role: 'system', content: 'Sys B', cacheControl: true },
    { role: 'user', content: 'Hi' },
  ]);
  assert.equal(squashed.length, 2);
  assert.equal(squashed[0].cacheControl, true);

  // 2. applyOpenRouterClaudeCaching 标记显式断点并清除全部残留 cacheControl 字段
  const orCached = adapters.applyOpenRouterClaudeCaching(
    [
      { role: 'system', content: 'System', cacheControl: true },
      { role: 'user', content: 'U1', cacheControl: true },
      { role: 'assistant', content: 'A1', cacheControl: true },
      { role: 'user', content: 'U2', cacheControl: true },
      { role: 'assistant', content: 'A2', cacheControl: true },
    ],
    'https://openrouter.ai/api/v1',
    'anthropic/claude-sonnet-4.5',
    '1h',
    2,
  );
  assert.equal(orCached.applied, true);
  assert.equal(orCached.messages.every((m) => !('cacheControl' in m)), true, '所有残留 cacheControl 必须剥离');

  // 3. Anthropic & Gemini customBody 后置覆盖 + names_behavior 说话人归属
  const anthropicBody = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-test',
    model: 'claude-3-7-sonnet',
    messages: [
      { role: 'system', content: 'System' },
      { role: 'user', name: 'Alice', content: 'Hello there' },
      { role: 'assistant', name: 'Luna', content: 'Greetings' },
    ],
    temperature: 0.7,
    maxTokens: 1024,
    customBody: { temperature: 0.25, top_p: 0.88 },
  }, false);
  assert.equal(anthropicBody.temperature, 0.25, 'customBody 应允许覆盖内置 temperature');
  assert.equal(anthropicBody.top_p, 0.88);
  assert.match(anthropicBody.messages[0].content[0].text, /^Alice: Hello there/);
  assert.match(anthropicBody.messages[1].content[0].text, /^Luna: Greetings/);

  const geminiBody = adapters.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: 'gk-test',
    model: 'gemini-2.5-pro',
    messages: [{ role: 'user', name: 'Bob', content: 'Ping' }],
    temperature: 0.7,
    maxTokens: 1024,
    customBody: { cachedContent: 'cachedContents/abc' },
  });
  assert.equal(geminiBody.cachedContent, 'cachedContents/abc');
  assert.match(geminiBody.contents[0].parts[0].text, /^Bob: Ping/);

  // 4. namesBehavior === 0 区分群聊与单聊
  const baseMsgs = [{ id: 'm1', role: 'assistant', content: 'Hi', name: 'Luna' }];
  const soloRes = jb.applyNamesBehaviorToMessages(baseMsgs, 0, { char: 'Luna', user: 'Hero' }, { isGroup: false });
  const groupRes = jb.applyNamesBehaviorToMessages(baseMsgs, 0, { char: 'Luna', user: 'Hero' }, { isGroup: true });
  assert.equal(soloRes[0].content, 'Hi');
  assert.equal(groupRes[0].content, 'Luna: Hi');

  // 5. ST 预设导入导出往返 custom_body / continue_prefill / continue_postfix / extended_ttl
  const stJson = JSON.stringify({
    name: 'Wave60 Preset',
    temperature: 0.85,
    custom_body: { reasoning: { exclude: false }, min_tokens: 32 },
    continue_prefill: true,
    continue_postfix: '\n',
    extended_ttl: true,
    prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'Hello', enabled: true }],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
  });
  const importedRes = jb.importTavernJailbreakJson(jb.DEFAULT_TAVERN_JAILBREAK_CONFIG, stJson);
  const importedPreset = importedRes.config.presets.find((p) => p.name === 'Wave60 Preset');
  assert.ok(importedPreset);
  assert.equal(importedPreset.importedSamplers?.continuePrefill, true);
  assert.equal(importedPreset.importedSamplers?.continuePostfix, 'newline');
  assert.equal(importedPreset.importedSamplers?.promptCacheTtl, '1h');
  assert.deepEqual(importedPreset.importedSamplers?.customBody, { reasoning: { exclude: false }, min_tokens: 32 });
  const exported = JSON.parse(jb.exportPresetAsSillyTavernJson(importedPreset));
  assert.equal(exported.continue_prefill, true);
  assert.equal(exported.continue_postfix, '\n');
  assert.equal(exported.prompt_cache_ttl, '1h');
  assert.equal(exported.extended_ttl, true);
  assert.deepEqual(exported.custom_body, { reasoning: { exclude: false }, min_tokens: 32 });
});

test('Wave 60 #4/#5/#6/#13b: 世界书 CCv3 @@/@@@ 装饰器防泄露、内嵌世界书全链路保真与分组打分上限放开', () => {
  const wb = loadTsModule('src/core/tavern/tavernWorldbooks.ts');
  const cardParser = loadTsModule('src/core/tavern/tavernCardParser.ts').TavernCardParser;
  const cardPrompt = loadTsModule('src/core/tavern/tavernCardPrompt.ts');

  // 1. 未知 @@ 装饰器必须剥离且触发后续 @@@ 回退，不阻断下方已知装饰器
  const parsedDeco = wb.parseWorldbookDecorators([
    '@@unknown_risu_flag foo',
    '@@@reverse_depth 1',
    '@@use_regex',
    '@@keep_activate_after_match',
    '@@ignore_on_max_context',
    '真正正文内容',
  ].join('\n'));
  assert.equal(parsedDeco.body, '真正正文内容');
  assert.equal(parsedDeco.reverseDepth, 1);
  assert.equal(parsedDeco.useRegexOverride, true);
  assert.equal(parsedDeco.keepActivateAfterMatch, true);
  assert.equal(parsedDeco.ignoreOnMaxContext, true);

  // 2. @@ignore_on_max_context 在预算不足时整条丢弃而非截断
  const overflowBook = wb.normalizeTavernWorldbook({
    id: 'wb_ovf',
    name: 'OverflowBook',
    tokenBudget: 128,
    entries: [{
      id: 'e_ovf',
      name: 'BigEntry',
      keywords: ['castle'],
      content: '@@ignore_on_max_context\n' + '城堡秘密设定。'.repeat(200),
      enabled: true,
    }],
  });
  const ovfRes = wb.buildTavernWorldbookInjection([overflowBook], [{ role: 'user', content: 'Tell me about the castle' }], {}, { globalTokenCap: 30 });
  assert.equal(ovfRes.droppedMatches.length, 1);
  assert.equal(ovfRes.topContext, '');

  // 3. delayUntilRecursion = 5 与三态 useGroupScoring = false 保留
  const bigBook = wb.normalizeTavernWorldbook({
    id: 'wb_big',
    name: 'BigLore',
    tokenBudget: 8192,
    entries: [{
      id: 'e_rec5',
      name: 'DeepRec',
      keywords: ['deep'],
      content: 'Deep content',
      delayUntilRecursion: 5,
      useGroupScoring: false,
      enabled: true,
    }],
  });
  assert.equal(bigBook.tokenBudget, 8192);
  assert.equal(bigBook.entries[0].delayUntilRecursion, 5);
  assert.equal(bigBook.entries[0].useGroupScoring, false);

  // 4. 卡片内嵌世界书三态 caseSensitive: false / matchWholeWords: false / useProbability: false / personaFilter 往返保真
  const card = {
    id: 'card_w60_wb',
    name: 'Tester',
    avatar: '🎴',
    tag: 'test',
    description: 'Desc',
    personality: 'Pers',
    scenario: 'Scen',
    firstMessage: 'Hello',
    hardwareEnchanted: false,
    source: 'imported_json',
    worldBookEntries: [{
      id: 'cb_1',
      name: 'SensitiveOff',
      keywords: ['Dragon'],
      content: 'Dragon lore',
      enabled: true,
      caseSensitive: false,
      matchWholeWords: false,
      probability: 10,
      useProbability: false,
      personaFilter: { names: ['Knight'] },
    }],
  };
  const roundTripped = cardParser.parseJsonCard(cardParser.exportJsonCard(card, []));
  assert.ok(roundTripped?.worldBookEntries?.length === 1);
  assert.equal(roundTripped.worldBookEntries[0].caseSensitive, false);
  assert.equal(roundTripped.worldBookEntries[0].matchWholeWords, false);
  assert.equal(roundTripped.worldBookEntries[0].useProbability, false);
  assert.deepEqual(roundTripped.worldBookEntries[0].personaFilter, { names: ['Knight'] });

  // 在全局 defaultCaseSensitive=true 下，条目 caseSensitive=false 仍应大小写不敏感命中，且 useProbability=false 无视 probability=10
  const hitKnight = cardPrompt.resolveCombinedWorldbookInjection(
    roundTripped,
    [],
    [{ role: 'user', content: 'i saw a dragon!' }],
    { user: 'Knight' },
    { defaultCaseSensitive: true, defaultMatchWholeWords: true, rng: () => 0.99, scanData: { personaName: 'Knight' } },
  );
  assert.equal(hitKnight.matches.length, 1);
  const missWizard = cardPrompt.resolveCombinedWorldbookInjection(
    roundTripped,
    [],
    [{ role: 'user', content: 'i saw a dragon!' }],
    { user: 'Wizard' },
    { defaultCaseSensitive: true, defaultMatchWholeWords: true, rng: () => 0.99, scanData: { personaName: 'Wizard' } },
  );
  assert.equal(missWizard.matches.length, 0);
});

test('Wave 60 #7a/#8/#9: Macros 2.0 反斜杠转义、内置宏防泄露、STscript 一等闭包与集合/正则命令', async () => {
  const macros = loadTsModule('src/core/tavern/tavernMacros.ts');
  const slash = loadTsModule('src/core/tavern/tavernSlashCommands.ts');

  // 1. Macros 2.0 转义与内置宏
  assert.equal(
    macros.expandTavernMacros('Esc=\\{{user}} Real=\\\\{{user}} Orig={{original_char}} Char={{char}}', {
      char: '小莲',
      originalChar: '契约之莲',
      user: '阿明',
    }),
    'Esc={{user}} Real=\\阿明 Orig=契约之莲 Char=小莲',
  );
  assert.equal(
    macros.expandTavernMacros('G={{group}}|NM={{groupNotMuted}}|NC={{notChar}}|M={{isMobile}}', {
      char: '小莲',
      user: '阿明',
    }),
    'G=小莲|NM=小莲|NC=阿明|M=false',
  );
  assert.equal(
    macros.expandTavernMacros('A={{getvar::missing::默认值}}|B={{getvar::items::1}}', {
      variables: { items: '["剑","盾","药"]' },
    }),
    'A=默认值|B=盾',
  );

  // 2. STscript 闭包、命名参数、集合、正则与 /swipes-get / /hide 0
  const vars = {};
  const hideRanges = [];
  const host = {
    getVariables: () => vars,
    updateVariables: (patch) => Object.assign(vars, patch),
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    setHideRange: (s, e, h) => hideRanges.push([s, e, h]),
    getSwipesList: () => ['候选A', '候选B'],
  };

  const rClosure = await slash.executeTavernSlashScript('/let greet {: who=旅人 /pass 你好,{{var::who}} :} | /:greet who=星辰', host);
  assert.equal(rClosure.pipe, '你好,星辰');

  const rArr = await slash.executeTavernSlashScript('/pass ["a","bb","ccc"] | /len', host);
  assert.equal(rArr.pipe, '3');

  const rMap = await slash.executeTavernSlashScript('/pass [1,2,3] | /map {: /mul {{var::item}} 10 :}', host);
  assert.equal(rMap.pipe, '["10","20","30"]');

  const rFilter = await slash.executeTavernSlashScript('/pass [1,5,2,8] | /filter {: /if {{var::item}} > 3 {: /pass true :} else {: /pass false :} :}', host);
  assert.equal(rFilter.pipe, '["5","8"]');

  const rFind = await slash.executeTavernSlashScript('/pass [1,5,2,8] | /find {: /if {{var::item}} > 4 {: /pass true :} else {: /pass false :} :}', host);
  assert.equal(rFind.pipe, '5');

  const rGetSet = await slash.executeTavernSlashScript('/pass ["x","y"] | /setat index=1 value=Z | /getat index=1', host);
  assert.equal(rGetSet.pipe, 'Z');

  const rRegex = await slash.executeTavernSlashScript('/pass "HP: 120" | /re-replace find=/\\d+/ replace=999 | /re-test find=/999/', host);
  assert.equal(rRegex.pipe, 'true');

  const rSwipes = await slash.executeTavernSlashScript('/swipes-get', host);
  assert.equal(rSwipes.pipe, '["候选A","候选B"]');

  await slash.executeTavernSlashScript('/hide 0', host);
  assert.deepEqual(hideRanges, [[0, 0, true]]);
});

test('Wave 60 #3/#10/#14/#15: 群聊 APPEND/MANUAL/favOnly/depthPrompt、CCv3 元数据与 .charx 非图像资源往返', async () => {
  const grp = loadTsModule('src/core/tavern/tavernGroupChat.ts');
  const cardPrompt = loadTsModule('src/core/tavern/tavernCardPrompt.ts');
  const cardParser = loadTsModule('src/core/tavern/tavernCardParser.ts').TavernCardParser;

  const longDesc = '这是一段超长同伴角色设定。'.repeat(80); // > 900 chars
  const c1 = {
    id: 'g1', name: 'Alice', avatar: '🎴', tag: 'a', description: 'Alice desc', personality: 'kind',
    scenario: 'Forest', firstMessage: 'Hi', hardwareEnchanted: false, source: 'imported_json', pinned: false,
    depthPrompt: { prompt: 'Alice depth rule', depth: 2, role: 'system' },
  };
  const c2 = {
    id: 'g2', name: 'Bob', avatar: '🎴', tag: 'b', description: longDesc, personality: 'bold',
    scenario: 'Castle', firstMessage: 'Yo', mesExamples: '<START>\n{{user}}: hi\n{{char}}: yo',
    hardwareEnchanted: false, source: 'imported_json', pinned: true,
    depthPrompt: { prompt: 'Bob depth rule', depth: 3, role: 'system' },
  };

  // 1. APPEND 不再 600 字硬截断且保留 scenario / mesExamples
  const addon = grp.buildGroupAppendContext({
    speaker: c1,
    participants: [c1, c2],
    mutedIds: [],
    generationMode: 'append',
  });
  assert.equal(addon.includes(longDesc), true, 'APPEND 模式不应在 600 字截断同伴设定');
  assert.equal(addon.includes('背景：Castle'), true);
  assert.equal(addon.includes('对话范例'), true);

  // 2. MANUAL 严格模式返回空 + favOnly 优先收藏成员
  const strictManual = grp.selectNextGroupSpeakers({
    participants: [c1, c2],
    mutedIds: [],
    settings: { ...grp.DEFAULT_TAVERN_GROUP_CHAT_SETTINGS, activationStrategy: 'manual' },
    latestText: 'hello',
    manualStrict: true,
  });
  assert.deepEqual(strictManual.speakers, []);

  const favOnlyPick = grp.selectNextGroupSpeakers({
    participants: [c1, c2],
    mutedIds: [],
    settings: { ...grp.DEFAULT_TAVERN_GROUP_CHAT_SETTINGS, activationStrategy: 'list', favOnly: true },
    latestText: 'hello',
  });
  assert.deepEqual(favOnlyPick.speakers.map((s) => s.id), ['g2']);

  // 3. 群聊成员 depthPrompt 合并
  const mergedWb = cardPrompt.resolveCombinedWorldbookInjection(c1, [], [{ role: 'user', content: 'test' }], {}, {
    participantCards: [c1, c2],
  });
  assert.equal(mergedWb.depthEntries.some((d) => d.content.includes('Alice depth rule')), true);
  assert.equal(mergedWb.depthEntries.some((d) => d.content.includes('Bob depth rule')), true);

  // 4. CCv3 元数据 + .charx 非图像音频资产与原始 type 无损往返
  const audioDataUrl = 'data:audio/mpeg;base64,SUQzBAAAAAA=';
  const v3Card = {
    ...c1,
    ccv3CreationDate: 1700000000,
    ccv3ModificationDate: 1700001234,
    ccv3Sources: ['https://example.com/card/1'],
    creatorNotesMultilingual: { zh: '中文备注', en: 'English notes' },
    primaryWorldName: 'MyPrimaryWorld',
    v3Assets: { theme_bgm: audioDataUrl },
    v3AssetTypes: { theme_bgm: 'audio' },
  };
  const charxBytes = cardParser.exportCharxCard(v3Card, []);
  const reimported = await cardParser.parseCharxCard(charxBytes.buffer.slice(charxBytes.byteOffset, charxBytes.byteOffset + charxBytes.byteLength));
  assert.ok(reimported);
  assert.equal(reimported.ccv3CreationDate, 1700000000);
  assert.equal(reimported.ccv3ModificationDate, 1700001234);
  assert.deepEqual(reimported.ccv3Sources, ['https://example.com/card/1']);
  assert.deepEqual(reimported.creatorNotesMultilingual, { zh: '中文备注', en: 'English notes' });
  assert.equal(reimported.primaryWorldName, 'MyPrimaryWorld');
  assert.equal(reimported.v3Assets?.theme_bgm, audioDataUrl);
  assert.equal(reimported.v3AssetTypes?.theme_bgm, 'audio');
});

test('Wave 60 #2/#6b/#12/#13a: QR 导出、向量与 DataBank 配置、Dry-Run 逐条 Token 及源码结构守卫', () => {
  const qr = loadTsModule('src/core/tavern/tavernQuickReplies.ts');
  const vec = loadTsModule('src/core/tavern/tavernVectorMemory.ts');

  const qrExport = JSON.parse(qr.exportSillyTavernQuickReplyJson({
    id: 'qr1',
    name: 'TestQR',
    enabled: true,
    items: [{ id: 'i1', label: 'PreGen', message: '/pass hi', executeBeforeGeneration: true }],
    updatedAt: 1,
  }));
  assert.equal(qrExport.qrList[0].executeBeforeGeneration, true);

  const vCfg = vec.normalizeTavernVectorConfig({
    insertPosition: 'before_an',
    insertRole: 'user',
    insertTemplate: 'Mem:\n{{text}}',
    dataBankTopK: 5,
    dataBankQueryMessages: 4,
    dataBankInsertDepth: 3,
    dataBankInsertRole: 'assistant',
  });
  assert.equal(vCfg.insertPosition, 'before_an');
  assert.equal(vCfg.insertRole, 'user');
  assert.equal(vCfg.insertTemplate, 'Mem:\n{{text}}');
  assert.equal(vCfg.dataBankTopK, 5);
  assert.equal(vCfg.dataBankQueryMessages, 4);
  assert.equal(vCfg.dataBankInsertDepth, 3);
  assert.equal(vCfg.dataBankInsertRole, 'assistant');

  // 关键源码接线守卫
  const llmSrc = fs.readFileSync(path.resolve(repoRoot, 'src/core/ai/llmClient.ts'), 'utf8');
  assert.match(llmSrc, /sanitizeOpenAiWireMessages/);
  assert.match(llmSrc, /extractSafeCustomBodyOverrides/);
  assert.match(llmSrc, /anthropicThinkingBlocks\?:/);

  const chatSrc = (fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  assert.match(chatSrc, /getAutoQuickRepliesForTrigger\(loadTavernQuickReplySets\(\), activeCard\.id, trigger, sessionKey\)/);
  assert.match(chatSrc, /getQuickRepliesByAutomationIds\(loadTavernQuickReplySets\(\), activeCard\.id, automationIds, sessionKey\)/);
  assert.match(chatSrc, /const computedThinkingDurationMs = processedThinking/);
  assert.match(chatSrc, /getSwipesList:\s*\(\)\s*=>/);
  assert.doesNotMatch(chatSrc, /transformedMessages\[idx\] = \{ \.\.\.tm, content: `\$\{wrapped\}\$\{rSep\}\$\{tm\.content\}` \}/, '禁止旧版手拼造成双份 <think> 回注');

  const cardsSrc = (fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8'));
  assert.match(cardsSrc, /preferredProfileId:\s*editingCard\.preferredProfileId/);
  assert.match(cardsSrc, /sceneWallpaperLocked:\s*editingCard\.sceneWallpaperLocked/);
  assert.match(cardsSrc, /updateEditingCard\('nickname'/);

  const msgItemSrc = fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  assert.match(msgItemSrc, /showHiddenReasoning/);
  assert.match(chatSrc, /loadTavernReasoningTemplateConfig\(\)\.showHidden === true/);

  const inspectorSrc = fs.readFileSync(path.resolve(repoRoot, 'src/components/tavern/TavernPromptInspectorModal.tsx'), 'utf8');
  assert.match(inspectorSrc, /Cache Breakpoint/);
});
