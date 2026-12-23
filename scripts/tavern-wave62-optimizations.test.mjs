import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const moduleCache = new Map();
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
    if (spec === '@capacitor/core') {
      return { Capacitor: { isNativePlatform: () => false }, CapacitorHttp: {}, registerPlugin: () => ({}) };
    }
    return {};
  };

  const fn = new Function('require', 'module', 'exports', transpiled);
  fn(req, mod, mod.exports);
  moduleCache.set(absPath, mod.exports);
  return mod.exports;
};

const readRepo = (relPath) => fs.readFileSync(path.resolve(repoRoot, relPath), 'utf8');

test('Wave 62 #1: OpenAI Responses API reasoning summary, prompt_cache_retention & usage extraction', () => {
  const llmSrc = readRepo('src/core/ai/llmClient.ts');
  assert.match(llmSrc, /summary:\s*'auto'/, 'Responses API 应发送 reasoning.summary: auto');
  assert.match(llmSrc, /prompt_cache_retention:\s*'24h'/, 'OpenAI 官方接口应支持 prompt_cache_retention: 24h');
  assert.match(llmSrc, /response\.reasoning_summary_text\.delta/, 'Responses API 流式解析应支持 reasoning_summary_text.delta');
  assert.match(llmSrc, /cache_creation_input_tokens/, 'OpenAI usage 提取应兼容 cache_creation_input_tokens');
  assert.match(llmSrc, /output_tokens_details\?\.reasoning_tokens/, 'OpenAI usage 提取应兼容 reasoning_tokens');
  assert.match(llmSrc, /item\.type === 'reasoning'/, 'Responses API 非流式归一化应提取 reasoning item 到 reasoning_content');
});

test('Wave 62 #2: Quick Replies ST contextSets (contextList) resolution, cycle guard & chained flag', () => {
  const qr = loadTsModuleSync('src/core/tavern/tavernQuickReplies.ts');
  const sets = [
    {
      id: 'set_main',
      name: '主快捷栏',
      enabled: true,
      items: [
        {
          id: 'qr_parent',
          label: '战斗动作',
          message: '/echo 拔剑',
          children: [
            { id: 'inline_1', label: '防御姿态', message: '举起盾牌' },
          ],
          contextSets: [
            { set: '连招库', isChained: true },
            { set: '连招库', isChained: false },
            { set: '主快捷栏', isChained: false },
          ],
        },
      ],
    },
    {
      id: 'set_combo',
      name: '连招库',
      enabled: false,
      items: [
        { id: 'c1', label: '突刺', message: '/echo 向前突刺' },
        { id: 'c2', label: '回旋斩', message: '/echo 回旋斩', isHidden: true },
      ],
    },
  ];
  const active = qr.getActiveQuickRepliesForCard(sets);
  assert.equal(active.length, 1);
  assert.deepEqual(active[0].contextSets, [
    { set: '连招库', isChained: true },
    { set: '连招库', isChained: false },
    { set: '主快捷栏', isChained: false },
  ]);

  const resolved = qr.resolveQuickReplyContextSubItems(active[0], sets);
  // inline_1 + c1 (c2 hidden skipped, duplicate set ref deduped, self qr_parent skipped by cycle guard)
  assert.equal(resolved.length, 2);
  assert.equal(resolved[0].label, '防御姿态');
  assert.equal(resolved[0].isChained, undefined);
  assert.equal(resolved[1].label, '突刺');
  assert.equal(resolved[1].isChained, true);
  assert.equal(resolved[1].fromContextSet, '连招库');

  const barSrc = readRepo('src/components/tavern/TavernQuickReplyBar.tsx');
  assert.match(barSrc, /resolveQuickReplyContextSubItems/);
  assert.match(barSrc, /composeChainedQuickReplyMessage/);
  const extSrc = readRepo('src/components/tavern/TavernExtensionsPanel.tsx');
  assert.match(extSrc, /contextSets/);
});

test('Wave 62 #3: Macros 2.0 {{summary}}, {{bias}} & {{arg::name}} + diagnostics + TavernChatTab wiring', () => {
  const macros = loadTsModuleSync('src/core/tavern/tavernMacros.ts');
  const diag = loadTsModuleSync('src/core/tavern/tavernMacroDiagnostics.ts');
  const diagReport = diag.diagnoseTavernMacros({
    sources: [{ source: 'quick_reply', text: '{{summary}} {{bias}} {{arg::target}}' }],
  });
  assert.equal(diagReport.items.length, 0, 'summary / bias / arg 宏不应触发未知宏告警');

  const out = macros.expandTavernMacros(
    '摘要={{summary}} | 偏置={{bias}} | 参数={{arg::target}} | 大小写={{arg::TARGET}} | 缺失={{arg::missing}}',
    {
      char: '莲',
      user: '旅人',
      summary: '两人在雨夜签订了契约',
      bias: '请放慢节奏描写细节',
      args: { target: '白银长剑' },
    },
  );
  assert.equal(out, '摘要=两人在雨夜签订了契约 | 偏置=请放慢节奏描写细节 | 参数=白银长剑 | 大小写=白银长剑 | 缺失=');

  const chatSrc = (readRepo('src/components/tavern/TavernChatTab.tsx') + '\n' + readRepo('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readRepo('src/components/tavern/tavernSlashExecutor.ts');
  assert.match(chatSrc, /contextCutoffInfo\.firstIncludedMessageId/);
  assert.match(chatSrc, /summary: typeof memoryState !== 'undefined'/);
  assert.match(chatSrc, /bias: currentGenForMacro\.userPromptBias \|\| ''/);
});

test('Wave 62 #4 & #8: STscript /run named args, /sendas raw=true, /profile none, /persona-set, /api, /model, /reasoning-toggle', async () => {
  const slash = loadTsModuleSync('src/core/tavern/tavernSlashCommands.ts');
  const lite = loadTsModuleSync('src/core/tavern/tavernSlashRuntimeLite.ts');
  for (const cmd of ['persona-set', 'api', 'model', 'reasoning-toggle']) {
    assert.ok(lite.KNOWN_STSCRIPT_COMMANDS.has(cmd), `STscript lite 应识别 /${cmd}`);
  }

  let savedProfileArg = '';
  let savedPersonaArg = '';
  let sentAs = null;
  let currentModel = 'gpt-5.2';
  let reasoningToggled = 0;

  const baseHost = {
    charName: '莲',
    userName: '旅人',
    notice: () => {},
    getVariables: () => ({}),
    updateVariables: () => {},
    switchConnectionProfile: (q) => { savedProfileArg = q; return `profile:${q}`; },
    switchPersona: (q) => { savedPersonaArg = q; return `persona:${q}`; },
    getCurrentApiSource: () => 'claude',
    queryOrSetModel: (m) => { if (m) currentModel = m; return currentModel; },
    toggleReasoningDisplay: () => { reasoningToggled += 1; return `toggled:${reasoningToggled}`; },
    sendAsCharacter: (name, text) => { sentAs = { name, text }; return 'sent'; },
    resolveQuickReplyScript: (target) => (
      target === 'greet'
        ? '/echo 你好 {{arg::who}}，持有 {{var::item}}'
        : null
    ),
  };

  // /profile none -> __none__
  const profRes = await slash.executeTavernSlashScript('/profile none', baseHost);
  assert.equal(savedProfileArg, '__none__');
  assert.equal(profRes.pipe, 'profile:__none__');

  // /persona-set alias
  const persRes = await slash.executeTavernSlashScript('/persona-set 旅人', baseHost);
  assert.equal(savedPersonaArg, '旅人');
  assert.equal(persRes.pipe, 'persona:旅人');

  // /api & /model
  const apiRes = await slash.executeTavernSlashScript('/api', baseHost);
  assert.equal(apiRes.pipe, 'claude');
  const modelGetRes = await slash.executeTavernSlashScript('/model', baseHost);
  assert.equal(modelGetRes.pipe, 'gpt-5.2');
  const modelSetRes = await slash.executeTavernSlashScript('/model claude-opus-4-6', baseHost);
  assert.equal(modelSetRes.pipe, 'claude-opus-4-6');
  assert.equal(currentModel, 'claude-opus-4-6');

  // /reasoning-toggle
  const rtRes = await slash.executeTavernSlashScript('/reasoning-toggle', baseHost);
  assert.equal(rtRes.pipe, 'toggled:1');

  // /sendas raw=true preserves quotes
  await slash.executeTavernSlashScript('/sendas name=莲 raw=true "她轻声说道"', baseHost);
  assert.deepEqual(sentAs, { name: '莲', text: '"她轻声说道"' });

  // /run with named args expands {{arg::who}} and scoped local var {{getvar::item}}
  const runRes = await slash.executeTavernSlashScript('/run who=星野 item=魔导书 greet', baseHost);
  assert.equal(runRes.pipe, '你好 星野，持有 魔导书');
});

test('Wave 62 #5: Native provider adapters (Anthropic top_p guard & Gemini penalties + thoughtsTokenCount)', () => {
  const adapters = loadTsModuleSync('src/core/ai/nativeProviderAdapters.ts');

  const anthropicClaude4 = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-ant-test',
    model: 'claude-sonnet-4-6',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.9,
    topP: 0.92,
    maxTokens: 1024,
  });
  assert.equal(anthropicClaude4.temperature, 0.9);
  assert.equal(anthropicClaude4.top_p, undefined, 'Claude 4.x+ 带 temperature 时不得同时发 top_p');

  const anthropicClaude4NoTemp = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-ant-test',
    model: 'claude-sonnet-4-6',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.9,
    topP: 0.92,
    maxTokens: 1024,
    excludeBodyParams: ['temperature'],
  });
  assert.equal(anthropicClaude4NoTemp.temperature, undefined);
  assert.equal(anthropicClaude4NoTemp.top_p, 0.92, '排除 temperature 后应安全发送 top_p');

  const anthropicClaude3 = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-ant-test',
    model: 'claude-3-5-sonnet-20241022',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.8,
    topP: 0.95,
    maxTokens: 1024,
  });
  assert.equal(anthropicClaude3.top_p, 0.95, 'Claude 3.x 允许同时发送 temperature 与 top_p');

  const geminiPayload = adapters.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: 'AIza-test',
    model: 'gemini-3-pro',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 1.0,
    topP: 0.95,
    maxTokens: 2048,
    frequencyPenalty: 0.4,
    presencePenalty: 0.25,
  });
  assert.equal(geminiPayload.generationConfig.frequencyPenalty, 0.4);
  assert.equal(geminiPayload.generationConfig.presencePenalty, 0.25);

  const adapterSrc = readRepo('src/core/ai/nativeProviderAdapters.ts');
  assert.match(adapterSrc, /thoughtsTokenCount/, 'Gemini usage 解析应提取 thoughtsTokenCount 为 reasoningTokens');
});

test('Wave 62 #6: 5 new modern Instruct templates (deepseek, gemma, llama4, glm, command_r)', () => {
  const inst = loadTsModuleSync('src/core/ai/instructTemplates.ts');
  const ids = ['deepseek', 'gemma', 'llama4', 'glm', 'command_r'];
  for (const id of ids) {
    assert.equal(inst.normalizeInstructTemplate(id), id, `应识别模板 ${id}`);
    assert.ok(Boolean(inst.INSTRUCT_TEMPLATE_META[id]), `元数据应包含 ${id}`);
    const compiled = inst.compileInstructPrompt(
      id,
      [
        { role: 'system', content: '你是导演' },
        { role: 'user', content: '开始剧情' },
      ],
    );
    assert.ok(compiled.prompt.includes('开始剧情'), `${id} 编译后应包含用户输入`);
    assert.ok(compiled.stop.length > 0, `${id} 应提供停止词`);
  }
  assert.ok(inst.compileInstructPrompt('deepseek', [{ role: 'user', content: 'hi' }]).prompt.includes('<｜User｜>'));
  assert.ok(inst.compileInstructPrompt('gemma', [{ role: 'user', content: 'hi' }]).prompt.includes('<start_of_turn>user'));
  assert.ok(inst.compileInstructPrompt('llama4', [{ role: 'user', content: 'hi' }]).prompt.includes('<|header_start|>user<|header_end|>'));
  assert.ok(inst.compileInstructPrompt('glm', [{ role: 'user', content: 'hi' }]).prompt.includes('<|user|>'));
  assert.ok(inst.compileInstructPrompt('command_r', [{ role: 'user', content: 'hi' }]).prompt.includes('<|START_OF_TURN_TOKEN|>'));
});

test('Wave 62 #7: Cost estimator 2026 models, cacheCreationTokens write multiplier & reasoningTokens', () => {
  const cost = loadTsModuleSync('src/core/tavern/tavernCostEstimator.ts');
  assert.equal(cost.resolveModelPricing('claude-opus-5-20260601').id, 'claude_opus_5');
  assert.equal(cost.resolveModelPricing('gemini-3-pro').id, 'gemini_3_pro');
  assert.equal(cost.resolveModelPricing('gemini-3-flash').id, 'gemini_3_flash');
  assert.equal(cost.resolveModelPricing('gpt-5-mini').id, 'gpt_5_mini');
  assert.equal(cost.resolveModelPricing('glm-4.5-plus').id, 'glm');
  assert.equal(cost.resolveModelPricing('MiniMax-M2.5').id, 'minimax');

  const estimate = cost.estimateChatApiCost([
    {
      role: 'assistant',
      content: 'ok',
      usage: {
        model: 'claude-sonnet-4-6',
        promptTokens: 1_000_000,
        cachedTokens: 200_000,
        cacheCreationTokens: 300_000,
        completionTokens: 100_000,
        reasoningTokens: 50_000,
      },
    },
  ]);
  // Claude Sonnet: input=3, output=15, cacheRead=0.1, cacheWrite=1.25
  // normalInput = 500k -> 1.5 USD; cacheRead = 200k -> 0.06 USD; cacheWrite = 300k -> 1.125 USD; output = 100k -> 1.5 USD
  // total = 4.185 USD
  assert.equal(estimate.byModel[0].cacheCreationTokens, 300_000);
  assert.equal(estimate.byModel[0].reasoningTokens, 50_000);
  assert.ok(Math.abs(estimate.totalUsd - 4.185) < 0.001, `费用计算应计入 1.25x 缓存写入倍率，实得 ${estimate.totalUsd}`);
});

test('Wave 62 #9 & #10: Backup keys coverage, reasoningTokens persistence & TavernView slimming wiring', () => {
  const tavernData = loadTsModuleSync('src/core/tavern/tavernData.ts');
  const normalized = tavernData.normalizeTavernMessages([
    {
      id: 'm1',
      role: 'assistant',
      content: '回复正文',
      timestamp: 1700000000000,
      usage: {
        promptTokens: 500,
        completionTokens: 200,
        cachedTokens: 100,
        cacheCreationTokens: 50,
        reasoningTokens: 88,
        model: 'gpt-5',
      },
    },
  ]);
  assert.equal(normalized[0].usage?.reasoningTokens, 88, 'normalizeTavernMessages 必须保留 reasoningTokens');
  assert.equal(normalized[0].usage?.cacheCreationTokens, 50, 'normalizeTavernMessages 必须保留 cacheCreationTokens');

  const backupSrc = readRepo('src/core/tavern/signInCodeEngine.ts');
  for (const key of [
    'ycy_tavern_group_chat_settings_v1',
    'ycy_tavern_image_style_settings_v1',
    'ycy_tavern_text_blip_v1',
    'ycy_tavern_waifu_mode_v1',
    'ycy_tavern_card_auto_pins_v1',
  ]) {
    assert.ok(backupSrc.includes(`'${key}'`), `SignInCodeEngine.BACKUP_KEYS 应覆盖 ${key}`);
  }

  const chatSrc = (readRepo('src/components/tavern/TavernChatTab.tsx') + '\n' + readRepo('src/components/tavern/TavernChatModalsHost.tsx')) + '\n' + readRepo('src/components/tavern/tavernSlashExecutor.ts');
  assert.match(chatSrc, /<TavernQuickReplyBar/);
  assert.match(chatSrc, /buildTavernCommandPaletteActions/);
  assert.match(chatSrc, /tavernWorkshopSlashHost/);
  assert.match(chatSrc, /<TavernWorkshopModalGroup/);
  assert.match(chatSrc, /getCurrentApiSource:/);
  assert.match(chatSrc, /queryOrSetModel:/);
  assert.match(chatSrc, /toggleReasoningDisplay:/);

  const viteSrc = readRepo('vite.config.ts');
  assert.match(viteSrc, /TavernQuickReplyBar/);
  assert.match(viteSrc, /tavernChatCommandCatalog/);
});
