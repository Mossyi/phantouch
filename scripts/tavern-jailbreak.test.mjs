import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const origSetInterval = globalThis.setInterval;
globalThis.setInterval = ((fn, ms, ...args) => {
  const handle = origSetInterval(fn, ms, ...args);
  handle?.unref?.();
  return handle;
});

const loadBundledModule = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};

const load = () => loadBundledModule('../src/core/tavern/tavernJailbreak.ts');

test('破甲默认配置关闭且所有初始条目留空；兼容旧版 v1 三字段自动迁移', async () => {
  const m = await load();
  const cfg = m.normalizeTavernJailbreakConfig(null);
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.presets.length, 1);
  assert.ok(cfg.presets[0].entries.every((e) => e.content === ''));
  assert.equal(m.hasActiveTavernJailbreakContent(cfg), false);

  const migrated = m.normalizeTavernJailbreakConfig({
    enabled: true,
    activePresetId: 'legacy_1',
    presets: [
      {
        id: 'legacy_1',
        name: '旧版方案',
        systemPrefix: '旧前置',
        postHistoryPrompt: '旧后置',
        postHistoryRole: 'user',
        assistantPrefill: '旧预填',
      },
    ],
  });
  assert.equal(migrated.presets[0].entries.length, 3);
  assert.equal(migrated.presets[0].entries[0].content, '旧前置');
  assert.equal(migrated.presets[0].entries[1].role, 'user');
  assert.equal(migrated.presets[0].entries[1].position, 'in_chat');
  assert.equal(migrated.presets[0].entries[2].position, 'prefill');
});

test('多条目深度注入 (@D0/@D1)、注释剥离与跨条目 setvar/getvar 宏编排', async () => {
  const m = await load();
  const cfg = m.normalizeTavernJailbreakConfig({
    enabled: true,
    activePresetId: 'p1',
    presets: [
      {
        id: 'p1',
        name: '高级多条目',
        postProcessing: 'none',
        prependPrefillToReply: true,
        entries: [
          { id: 'e1', name: '前置', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '{{// 内部注释不会发出}}{{setvar::tone::温柔}}保持{{getvar::tone}}口吻，对象：{{char}}与{{user}}' },
          { id: 'e2', name: '关闭的条目', enabled: false, role: 'system', position: 'before_system', depth: 0, content: '不应该出现' },
          { id: 'e3', name: '深度1提醒', enabled: true, role: 'system', position: 'in_chat', depth: 1, content: '[@D1 {{getvar::tone}}]' },
          { id: 'e4', name: '深度0收尾', enabled: true, role: 'user', position: 'in_chat', depth: 0, content: '[@D0 紧跟最新消息]' },
          { id: 'e5', name: '预填', enabled: true, role: 'assistant', position: 'prefill', depth: 0, content: '「' },
        ],
      },
    ],
  });

  const history = [
    { id: 'a1', role: 'assistant', content: '开场白', timestamp: 1 },
    { id: 'u1', role: 'user', content: '你好', timestamp: 2 },
  ];
  const compiled = m.compileTavernJailbreakPayload({
    systemPrompt: '角色卡正文',
    messages: history,
    config: cfg,
    macroContext: { char: 'Ren', user: '旅人' },
  });

  assert.equal(history.length, 2, '不能修改原始消息数组');
  assert.equal(compiled.appliedEntryCount, 4);
  assert.equal(compiled.systemPrompt, '保持温柔口吻，对象：Ren与旅人\n\n角色卡正文');
  assert.equal(compiled.systemPrompt.includes('内部注释'), false);
  assert.equal(compiled.systemPrompt.includes('不应该出现'), false);

  // 顺序：a1 -> @D1 -> u1 -> @D0 -> prefill
  assert.deepEqual(
    compiled.messages.map((x) => `${x.role}:${x.content}`),
    [
      'assistant:开场白',
      'system:[@D1 温柔]',
      'user:你好',
      'user:[@D0 紧跟最新消息]',
      'assistant:「',
    ],
  );
  assert.equal(compiled.activePrefillText, '「');
  assert.equal(m.stitchTavernJailbreakPrefill('欢迎回来。」', '「', true), '「欢迎回来。」');
  assert.equal(m.stitchTavernJailbreakPrefill('「欢迎回来。」', '「', true), '「欢迎回来。」');
});

test('五种消息后处理模式正确工作并保留用户图片附件', async () => {
  const m = await load();
  const baseEntries = [
    { id: 'e1', name: '后置系统', enabled: true, role: 'system', position: 'after_system', depth: 0, content: '补充规则' },
    { id: 'e2', name: '末尾系统', enabled: true, role: 'system', position: 'in_chat', depth: 0, content: '末尾约束' },
  ];
  const history = [
    { id: 'a1', role: 'assistant', content: '开场白' },
    { id: 'u1', role: 'user', content: '看这张图', images: ['data:image/png;base64,AAA'] },
  ];

  // 1. semi_strict：末尾 system 转为 user 并与 u1 合并，且图片不丢失
  const semi = m.compileTavernJailbreakPayload({
    systemPrompt: '基础设定',
    messages: history,
    config: { enabled: true, activePresetId: 'p', presets: [{ id: 'p', name: 'p', postProcessing: 'semi_strict', entries: baseEntries }] },
  });
  assert.equal(semi.systemPrompt, '基础设定\n\n补充规则');
  assert.equal(semi.messages.length, 2);
  assert.equal(semi.messages[0].role, 'assistant');
  assert.equal(semi.messages[1].role, 'user');
  assert.match(semi.messages[1].content, /看这张图[\s\S]*末尾约束/);
  assert.deepEqual(semi.messages[1].images, ['data:image/png;base64,AAA']);

  // 2. strict：开场白前自动补起始 user
  const strict = m.compileTavernJailbreakPayload({
    systemPrompt: '基础设定',
    messages: history,
    config: { enabled: true, activePresetId: 'p', presets: [{ id: 'p', name: 'p', postProcessing: 'strict', entries: baseEntries }] },
  });
  assert.equal(strict.messages[0].role, 'user');
  assert.equal(strict.messages[1].role, 'assistant');
  assert.equal(strict.messages[2].role, 'user');

  // 3. single_user：压扁为单条 user 且保留图片与末尾 prefill
  const single = m.compileTavernJailbreakPayload({
    systemPrompt: '基础设定',
    messages: history,
    config: {
      enabled: true,
      activePresetId: 'p',
      presets: [{
        id: 'p',
        name: 'p',
        postProcessing: 'single_user',
        entries: [...baseEntries, { id: 'pf', name: 'pf', enabled: true, role: 'assistant', position: 'prefill', depth: 0, content: '好的：' }],
      }],
    },
  });
  assert.equal(single.systemPrompt, '');
  assert.equal(single.messages.length, 2);
  assert.equal(single.messages[0].role, 'user');
  assert.deepEqual(single.messages[0].images, ['data:image/png;base64,AAA']);
  assert.equal(single.messages[1].role, 'assistant');
  assert.equal(single.messages[1].content, '好的：');
});

test('原生导入 SillyTavern / RisuAI 预设 JSON 并支持 SillyTavern 格式无损导出', async () => {
  const m = await load();
  const baseCfg = m.normalizeTavernJailbreakConfig(null);

  const stJson = JSON.stringify({
    prompt_post_processing: 'semi',
    custom_stopping_strings: '["\\\\n{{user}}:", "</s>"]',
    prompts: [
      { identifier: 'main', name: 'Main Prompt', role: 'system', content: '主提示词', injection_position: 0 },
      { identifier: 'charDescription', name: 'Char Desc', marker: true },
      { identifier: 'charPersonality', name: 'Char Personality', marker: true },
      { identifier: 'afterChar', name: 'After Char', role: 'system', content: '设定后提示', injection_position: 0, injection_trigger: ['normal', 'continue'] },
      { identifier: 'chatHistory', name: 'Chat History', marker: true },
      { identifier: 'depthBlock', name: 'Depth 2 Block', role: 'system', content: '深度2内容', injection_position: 1, injection_depth: 2 },
      { identifier: 'disabledBlock', name: 'Disabled', role: 'user', content: '暂时关闭', injection_position: 0 },
      { identifier: 'prefillBlock', name: 'Prefill', role: 'assistant', content: '开始：', injection_position: 0 },
    ],
    prompt_order: [
      {
        character_id: 100000,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'charDescription', enabled: true },
          { identifier: 'charPersonality', enabled: true },
          { identifier: 'afterChar', enabled: true },
          { identifier: 'chatHistory', enabled: true },
          { identifier: 'depthBlock', enabled: true },
          { identifier: 'disabledBlock', enabled: false },
          { identifier: 'prefillBlock', enabled: true },
        ],
      },
    ],
  });

  const importedSt = m.importTavernJailbreakJson(baseCfg, stJson, 'MyClaudePreset.json');
  assert.equal(importedSt.error, undefined);
  assert.equal(importedSt.detectedFormat, 'sillytavern');
  const stPreset = m.getActiveTavernJailbreakPreset(importedSt.config);
  assert.equal(stPreset.name, 'MyClaudePreset');
  assert.equal(stPreset.postProcessing, 'semi_strict');
  assert.deepEqual(stPreset.stopStrings, ['\\n{{user}}:', '</s>']);
  assert.equal(m.hasInterleavedMarkers(stPreset), true);
  // 5 条内容条目 + 2 个结构槽位（char_card 与 chat_history，重复的 charPersonality 自动去重）
  assert.equal(stPreset.entries.length, 7);
  assert.equal(stPreset.entries.filter((e) => !e.marker).length, 5);
  assert.equal(stPreset.entries[1].marker, 'char_card');
  assert.deepEqual(stPreset.entries[2].triggers, ['normal', 'continue']);
  assert.equal(stPreset.entries[3].marker, 'chat_history');
  assert.equal(stPreset.entries[4].position, 'in_chat');
  assert.equal(stPreset.entries[4].depth, 2);
  assert.equal(stPreset.entries[5].enabled, false);
  assert.equal(stPreset.entries[6].position, 'prefill');

  // 导出再重新导入应保持条目数、混排槽位、triggers 与 stopStrings 一致
  const exported = m.exportPresetAsSillyTavernJson(stPreset);
  const reimported = m.importTavernJailbreakJson(baseCfg, exported, 'RoundTrip.json');
  assert.equal(reimported.detectedFormat, 'sillytavern');
  const roundTripPreset = m.getActiveTavernJailbreakPreset(reimported.config);
  assert.equal(roundTripPreset.entries.length, 7);
  assert.deepEqual(roundTripPreset.stopStrings, ['\\n{{user}}:', '</s>']);
  assert.deepEqual(roundTripPreset.entries[2].triggers, ['normal', 'continue']);

  // RisuAI 导入测试（同时保留 chat_history 混排槽位）
  const risuJson = JSON.stringify({
    name: 'Risu 方案',
    promptTemplate: [
      { type: 'plain', role: 'system', text: 'Risu 前置' },
      { type: 'chat' },
      { type: 'jailbreak', role: 'system', text: 'Risu 后置' },
    ],
  });
  const importedRisu = m.importTavernJailbreakJson(baseCfg, risuJson);
  assert.equal(importedRisu.detectedFormat, 'risuai');
  const risuPreset = m.getActiveTavernJailbreakPreset(importedRisu.config);
  assert.equal(risuPreset.entries.filter((e) => !e.marker).length, 2);
  assert.equal(risuPreset.entries[1].marker, 'chat_history');

  // 畸形 JSON 拒绝
  const bad = m.importTavernJailbreakJson(baseCfg, '{broken');
  assert.ok(bad.error);
});

test('按模型关键词自动匹配方案、同深度 injection_order 排序、额外宏与采样参数提取', async () => {
  const m = await load();
  const cfg = m.normalizeTavernJailbreakConfig({
    enabled: true,
    autoMatchByModel: true,
    activePresetId: 'default_p',
    presets: [
      { id: 'default_p', name: '通用方案', modelMatch: '', entries: [{ id: 'd1', name: 'd', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '默认' }] },
      {
        id: 'claude_p',
        name: 'Claude 方案',
        modelMatch: 'claude, sonnet, opus',
        postProcessing: 'semi_strict',
        entries: [
          { id: 'c_high', name: '后排', enabled: true, role: 'user', position: 'in_chat', depth: 0, order: 200, content: 'SECOND:{{lastUserMessage}}' },
          { id: 'c_low', name: '前排', enabled: true, role: 'user', position: 'in_chat', depth: 0, order: 50, content: 'FIRST:{{lastCharMessage}}' },
        ],
      },
    ],
  });

  // 1. 命中 Claude 模型
  const resClaude = m.resolveActiveTavernJailbreakPreset(cfg, 'anthropic/claude-3-7-sonnet');
  assert.equal(resClaude.matchedByModel, true);
  assert.equal(resClaude.preset.id, 'claude_p');

  // 2. 未命中则回落手动方案
  const resFallback = m.resolveActiveTavernJailbreakPreset(cfg, 'deepseek-chat');
  assert.equal(resFallback.matchedByModel, false);
  assert.equal(resFallback.preset.id, 'default_p');

  // 3. 同深度按 order 升序排序并展开 lastUserMessage / lastCharMessage
  const compiled = m.compileTavernJailbreakPayload({
    systemPrompt: '系统',
    messages: [
      { id: 'a1', role: 'assistant', content: '上一句角色台词' },
      { id: 'u1', role: 'user', content: '最新用户发言' },
    ],
    config: cfg,
    currentModelId: 'claude-3-7-sonnet',
  });
  assert.equal(compiled.matchedByModel, true);
  const lastMsg = compiled.messages[compiled.messages.length - 1].content;
  assert.ok(lastMsg.indexOf('FIRST:上一句角色台词') < lastMsg.indexOf('SECOND:最新用户发言'));
  assert.ok(m.estimateTavernJailbreakReserveTokens(cfg, 'claude-3-7-sonnet') > 0);

  // 4. SillyTavern 采样参数提取
  const withSamplers = m.importTavernJailbreakJson(cfg, JSON.stringify({
    temperature: 1.15,
    top_p: 0.92,
    openai_max_tokens: 4096,
    frequency_penalty: 0.3,
    presence_penalty: 0.2,
    prompts: [{ identifier: 'm', name: 'M', role: 'system', content: 'Hello', injection_position: 0 }],
    prompt_order: [{ character_id: 100000, order: [{ identifier: 'm', enabled: true }] }],
  }), 'SamplerTest.json');
  const importedPreset = m.getActiveTavernJailbreakPreset(withSamplers.config);
  assert.deepEqual(importedPreset.importedSamplers, {
    temperature: 1.15,
    topP: 0.92,
    maxTokens: 4096,
    frequencyPenalty: 0.3,
    presencePenalty: 0.2,
  });
});

test('Prefill 打开思考标签（<thinking> / 自定义 <cot>）在流式与成文阶段均无损剥离且不误删正常正文', async () => {
  const m = await load();
  const compiled = {
    activePrefillText: '<thinking>\n',
    prependPrefillToReply: true,
    stripTags: ['cot', 'scratchpad'],
  };

  // 流式阶段尚未闭合 </thinking> 时完全隐藏，防止思维链闪烁泄露
  assert.equal(m.processReplyWithJailbreakPreset('内部规划：先描写雨声……', compiled, true), '');
  // 流式阶段出现 </thinking> 后立刻只显示正文，且绝不把 `<thinking>` 拼回正文
  assert.equal(
    m.processReplyWithJailbreakPreset('内部规划：先描写雨声</thinking>\n\n窗外下起了细雨。<cot>隐藏草稿', compiled, true),
    '窗外下起了细雨。',
  );
  // 成文阶段剥离思考块与自定义 <cot>/<scratchpad> 标签
  assert.equal(
    m.processReplyWithJailbreakPreset('内部规划</thinking>\n\n<cot>步骤1</cot>她推开了门。<scratchpad>备注</scratchpad>「你来了。」', compiled, false),
    '她推开了门。「你来了。」',
  );
  // 容错：若模型忽略了 <thinking> 预填直接输出正常正文，成文阶段不能把整条回复误清空
  assert.equal(
    m.processReplyWithJailbreakPreset('她微笑着递过一杯热茶。', compiled, false),
    '她微笑着递过一杯热茶。',
  );
  // 流式分片末尾刚好切在自定义隐藏标签前缀（如 `<co` 或 `</scra`）时不闪烁泄漏
  assert.equal(
    m.processReplyWithJailbreakPreset('内部规划</thinking>\n\n她抬头看向你。<co', compiled, true),
    '她抬头看向你。',
  );
  // 成文阶段若整条输出从头到尾都是因 max_tokens 截断而未闭合的自定义 `<cot>`，彻底隐藏防泄露
  assert.equal(
    m.processReplyWithJailbreakPreset('<cot>未闭合的长篇内部草稿推导……', { ...compiled, activePrefillText: '' }, false),
    '',
  );
});

test('全积木混排 (Interleaved Markers)、伪造前置多轮对话、触发时机过滤与停止词宏展开', async () => {
  const m = await load();
  const cfg = m.normalizeTavernJailbreakConfig({
    enabled: true,
    applyToCompanion: true,
    activePresetId: 'interleaved_1',
    presets: [
      {
        id: 'interleaved_1',
        name: '混排方案',
        postProcessing: 'none',
        stopStrings: ['\\n{{user}}:', '\\n{{char}}旁白:'],
        entries: [
          { id: 'top_sys', name: '顶部指令', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '[TOP]' },
          { id: 'mk_wb', name: '世界书', enabled: true, role: 'system', position: 'after_system', depth: 0, marker: 'worldbook', content: '' },
          { id: 'mid_bridge', name: '中间桥接', enabled: true, role: 'system', position: 'after_system', depth: 0, content: '[BRIDGE]' },
          { id: 'mk_char', name: '角色卡', enabled: true, role: 'system', position: 'after_system', depth: 0, marker: 'char_card', content: '' },
          { id: 'fake_u', name: '伪造用户确认', enabled: true, role: 'user', position: 'after_system', depth: 0, content: '请开始写作' },
          { id: 'fake_a', name: '伪造助手确认', enabled: true, role: 'assistant', position: 'after_system', depth: 0, content: '已就绪' },
          { id: 'mk_hist', name: '历史记录', enabled: true, role: 'system', position: 'in_chat', depth: 0, marker: 'chat_history', content: '' },
          { id: 'only_cont', name: '仅续写生效', enabled: true, role: 'system', position: 'in_chat', depth: 0, triggers: ['continue'], content: '[CONTINUE_ONLY]' },
          { id: 'only_norm', name: '仅正常对话生效', enabled: true, role: 'system', position: 'in_chat', depth: 0, triggers: ['normal'], content: '[NORMAL_ONLY]' },
        ],
      },
    ],
  });

  const normalCompiled = m.compileTavernJailbreakPayload({
    systemPrompt: '兜底系统',
    messages: [{ id: 'u1', role: 'user', content: '真实用户发言' }],
    config: cfg,
    macroContext: { char: 'Ren', user: '旅人' },
    trigger: 'normal',
    markerSlots: {
      worldbook: '[WORLDBOOK_SLOT]',
      char_card: '[CHAR_SLOT]',
      player_profile: '[PLAYER_SLOT]',
      memory: '[MEMORY_SLOT]',
      extra_system: '[EXTRA_SYS]',
    },
  });

  assert.equal(normalCompiled.interleavedMode, true);
  assert.equal(normalCompiled.systemPrompt, '[TOP]');
  assert.deepEqual(normalCompiled.stopStrings, ['\n旅人:', '\nRen旁白:']);
  assert.deepEqual(
    normalCompiled.messages.map((msg) => `${msg.role}:${msg.content}`),
    [
      'system:[WORLDBOOK_SLOT]',
      'system:[BRIDGE]',
      'system:[CHAR_SLOT]\n\n[PLAYER_SLOT]\n\n[MEMORY_SLOT]\n\n[EXTRA_SYS]',
      'user:请开始写作',
      'assistant:已就绪',
      'user:真实用户发言',
      'system:[NORMAL_ONLY]',
    ],
  );

  // 切换到 continue 触发器时，only_cont 生效而 only_norm 被过滤
  const contCompiled = m.compileTavernJailbreakPayload({
    systemPrompt: '兜底系统',
    messages: [{ id: 'u1', role: 'user', content: '继续' }],
    config: cfg,
    macroContext: { char: 'Ren', user: '旅人' },
    trigger: 'continue',
    markerSlots: { char_card: '[CHAR_SLOT]' },
  });
  assert.equal(contCompiled.messages.at(-1).content, '[CONTINUE_ONLY]');

  // 一键将普通四区方案转换为全积木混排，以及在仅有部分槽位时补齐缺失槽位而不重复已有槽位
  const converted = m.convertPresetToInterleavedMarkers(m.createEmptyTavernJailbreakPreset('普通'));
  assert.equal(m.hasInterleavedMarkers(converted), true);
  assert.deepEqual(
    converted.entries.filter((e) => e.marker).map((e) => e.marker),
    ['worldbook', 'char_card', 'player_profile', 'memory', 'chat_history'],
  );
  const partialPreset = m.normalizeTavernJailbreakPreset({
    id: 'partial_mk',
    name: '部分槽位',
    entries: [
      { id: 'mk_char', name: '角色卡', enabled: true, role: 'system', position: 'after_system', depth: 0, marker: 'char_card', content: '' },
      { id: 'mk_hist', name: '历史', enabled: true, role: 'system', position: 'in_chat', depth: 0, marker: 'chat_history', content: '' },
    ],
  });
  const completedPreset = m.convertPresetToInterleavedMarkers(partialPreset);
  assert.equal(completedPreset.entries.filter((e) => Boolean(e.marker)).length, 5);

  // SillyTavern 100001 非空组优先于 100000 空组，且仅针对 impersonate 的条目在导入时自动停用
  const st100001 = m.importTavernJailbreakJson(cfg, JSON.stringify({
    prompts: [
      { identifier: 'main', name: 'Main', role: 'system', content: '主提示', injection_position: 0 },
      { identifier: 'imp', name: 'Impersonate Only', role: 'system', content: '代替用户发言', injection_position: 0, injection_trigger: ['impersonate'] },
    ],
    prompt_order: [
      { character_id: 100000, order: [] },
      { character_id: 100001, order: [{ identifier: 'main', enabled: true }, { identifier: 'imp', enabled: true }] },
    ],
  }), 'ST100001.json');
  const st100001Preset = m.getActiveTavernJailbreakPreset(st100001.config);
  assert.equal(st100001Preset.entries.length, 2);
  assert.equal(st100001Preset.entries[0].enabled, true);
  assert.deepEqual(st100001Preset.entries[1].triggers, ['impersonate'], '仅 impersonate 触发的条目导入后应保留 impersonate 触发器');
  const st100001Normal = m.compileTavernJailbreakPayload({
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'hi' }],
    config: st100001.config,
    trigger: 'normal',
  });
  assert.equal(st100001Normal.systemPrompt.includes('代替用户发言'), false, 'normal 回合不应注入仅 impersonate 条目');
  const st100001Imp = m.compileTavernJailbreakPayload({
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'hi' }],
    config: st100001.config,
    trigger: 'impersonate',
  });
  assert.equal(st100001Imp.systemPrompt.includes('代替用户发言'), true, 'impersonate 回合应动态注入 impersonate 条目');
});

test('LLMClient 真实链路：Prefill <thinking> 非流式与流式无泄漏、保留 rawReply 且 stop 参数报错 400 自动降级重试', async (t) => {
  const { LLMClient } = await loadBundledModule('../src/core/ai/llmClient.ts');
  const origFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = origFetch; });

  const capturedBodies = [];
  let rejectStopOnce = true;

  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    capturedBodies.push(body);
    if (rejectStopOnce && Array.isArray(body.stop)) {
      rejectStopOnce = false;
      return new Response(
        JSON.stringify({ error: { message: "Unsupported parameter: 'stop' is not supported with this model." } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (body.stream) {
      const encoder = new TextEncoder();
      const chunks = [
        'data: {"choices":[{"delta":{"content":"隐藏推理第一段"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"</thinking>\\n\\n<cot>草稿</cot>流式正式正文"}}]}\n\n',
        'data: [DONE]\n\n',
      ];
      const stream = new ReadableStream({
        start(controller) {
          for (const c of chunks) controller.enqueue(encoder.encode(c));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              role: 'assistant',
              content: '内部思维链...</thinking>\n\n<cot>隐藏步骤</cot>非流式正式正文',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const client = new LLMClient({
    provider: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    apiKey: '',
    model: 'test-model',
    temperature: 0.7,
    selectedPersonaId: 'custom',
  }, {
    hardwareToolsEnabled: false,
    assistantPrefill: '<thinking>\n',
    hiddenOutputTags: ['cot'],
    generation: { stop: ['\n旅人:'] },
  });

  // 1. 非流式：首次携带 stop 被 400 拒绝后自动移除 stop 重试成功，且剥离 prefill 打开的 </thinking> 与 <cot>
  const nonStreamRes = await client.sendMessage(
    [{ id: 'u1', role: 'user', content: '测试', timestamp: 1 }],
    [],
    '',
  );
  assert.equal(capturedBodies.length, 2);
  assert.deepEqual(capturedBodies[0].stop, ['\n旅人:']);
  assert.equal(capturedBodies[1].stop, undefined);
  assert.equal(nonStreamRes.reply, '非流式正式正文');
  assert.match(nonStreamRes.rawReply, /内部思维链[\s\S]*<cot>隐藏步骤<\/cot>非流式正式正文/);

  // 2. 流式：首个分片尚未闭合 </thinking> 时回调为空字符串，闭合后回调仅包含干净正文
  const streamDeltas = [];
  const streamRes = await client.sendMessage(
    [{ id: 'u2', role: 'user', content: '流式测试', timestamp: 2 }],
    [],
    '',
    undefined,
    (deltaText) => streamDeltas.push(deltaText),
  );
  assert.deepEqual(streamDeltas, ['', '流式正式正文']);
  assert.equal(streamRes.reply, '流式正式正文');
  assert.match(streamRes.rawReply, /隐藏推理第一段<\/thinking>/);

  // 3. postProcessing='none' 且末尾有 @D0 user 破甲条目时，真实用户刚发送的图片附件不能被当成历史消息丢弃
  await client.sendMessage(
    [
      { id: 'msg_real_u', role: 'user', content: '看图说话', images: ['data:image/png;base64,iVBORw0KGgo='], timestamp: 1 },
      { id: 'jb_ic_0_999', role: 'user', content: '[@D0 尾随 user 提示]', timestamp: 2 },
    ],
    [],
    '',
  );
  const lastBody = capturedBodies.at(-1);
  const realUserMsg = lastBody.messages.find((msg) => Array.isArray(msg.content));
  assert.ok(realUserMsg, '真实用户消息的多模态图片数组必须保留');
  assert.equal(realUserMsg.content[1].type, 'image_url');

  // 4. DZMMApiClient rawReturn=true 保留未闭合 </thinking> 以便破甲预填剥离器准确切除思考段
  const { DZMMApiClient } = await loadBundledModule('../src/core/tavern/dzmmApiClient.ts');
  const m = await load();
  const dzmmRaw = await DZMMApiClient.chatWithCard({
    apiToken: 'tok_test',
    model: 'nalang-max',
    userName: '旅人',
    card: { id: 'c1', name: 'Ren', description: '', personality: '', scenario: '', firstMessage: '', hardwareEnchanted: false },
    messages: [{ role: 'user', content: '测试' }],
    rawReturn: true,
  });
  assert.match(dzmmRaw, /<\/thinking>/, 'rawReturn=true 必须保留原始 </thinking> 标签');
  const dzmmCleaned = m.processReplyWithJailbreakPreset(
    dzmmRaw,
    { activePrefillText: '<thinking>\n', prependPrefillToReply: false, stripTags: ['cot'] },
    false,
  );
  assert.equal(dzmmCleaned, '流式正式正文');

  // 5. 当请求末尾含 Assistant Prefill 消息且第 1 轮返回 tool_calls 时，第 2 轮历史不得出现连续两条 assistant 消息
  let toolIteration = 0;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    capturedBodies.push(body);
    toolIteration += 1;
    if (toolIteration === 1) {
      return new Response(
        JSON.stringify({
          choices: [{
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_device_status', arguments: '{}' } }],
            },
          }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { role: 'assistant', content: '状态已确认。' } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  const toolRes = await client.sendMessage(
    [
      { id: 'u_tool', role: 'user', content: '查看状态', timestamp: 1 },
      { id: 'jb_pf_0', role: 'assistant', content: '<thinking>\n', timestamp: 2 },
    ],
    [],
    '',
  );
  assert.equal(toolRes.reply, '状态已确认。');
  const secondIterMessages = capturedBodies.at(-1).messages;
  for (let i = 1; i < secondIterMessages.length; i += 1) {
    assert.notEqual(
      secondIterMessages[i - 1].role === 'assistant' && secondIterMessages[i].role === 'assistant',
      true,
      '工具调用回传时不得产生连续两条 assistant 消息',
    );
  }
});

test('SignInCodeEngine 备份与迁移：完整保留破甲配置与 maxTokens/contextWindowTokens 数值且严格脱敏 apiKey', async (t) => {
  const { SignInCodeEngine } = await loadBundledModule('../src/core/tavern/signInCodeEngine.ts');
  const m = await load();
  const origStorage = globalThis.localStorage;
  const storeMap = new Map();
  globalThis.localStorage = {
    get length() { return storeMap.size; },
    key: (idx) => [...storeMap.keys()][idx] ?? null,
    getItem: (k) => storeMap.get(k) ?? null,
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
  };
  t.after(() => {
    if (origStorage) globalThis.localStorage = origStorage;
    else delete globalThis.localStorage;
  });

  m.saveTavernJailbreakConfig({
    enabled: true,
    applyToCompanion: false,
    activePresetId: 'backup_p1',
    presets: [{
      id: 'backup_p1',
      name: '备份方案',
      postProcessing: 'semi_strict',
      stopStrings: ['\\n{{user}}:'],
      importedSamplers: { temperature: 1.1, maxTokens: 4096 },
      entries: [{ id: 'e1', name: '条目1', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '自定义内容' }],
    }],
  });
  globalThis.localStorage.setItem('ycy_tavern_generation_config', JSON.stringify({
    presetId: 'custom',
    temperature: 0.85,
    maxTokens: 3200,
    contextWindowTokens: 65536,
  }));
  globalThis.localStorage.setItem('ycy_dzmm_config', JSON.stringify({
    provider: 'custom',
    apiKey: 'sk-secret-should-be-redacted',
    model: 'claude-3-7-sonnet',
  }));

  const { jsonStr } = SignInCodeEngine.generateSignInCode({ module: 'tavern' });
  storeMap.clear();

  const restoreRes = SignInCodeEngine.restoreFromCode(jsonStr);
  assert.equal(restoreRes.success, true);

  const restoredJb = m.loadTavernJailbreakConfig();
  assert.equal(restoredJb.enabled, true);
  assert.equal(restoredJb.applyToCompanion, false);
  assert.equal(restoredJb.presets[0].name, '备份方案');
  assert.equal(restoredJb.presets[0].entries[0].content, '自定义内容');
  assert.equal(restoredJb.presets[0].importedSamplers.maxTokens, 4096, 'importedSamplers.maxTokens 不能被误当成 secret token 抹空');

  const restoredGen = JSON.parse(globalThis.localStorage.getItem('ycy_tavern_generation_config'));
  assert.equal(restoredGen.maxTokens, 3200, 'generationConfig.maxTokens 不能被误当成 secret token 抹空');
  assert.equal(restoredGen.contextWindowTokens, 65536, 'contextWindowTokens 不能被误当成 secret token 抹空');

  const restoredDzmm = JSON.parse(globalThis.localStorage.getItem('ycy_dzmm_config'));
  assert.equal(restoredDzmm.apiKey, '', '真实 apiKey 必须依然被严格脱敏');
});

test('Round 3 深度回归：singleUserMode 零 system 发送、蓝灯常驻世界书与宏展开、闭标签预填回拼、部分槽位 @D0 定位与 ST/Risu 无损往返', async (t) => {
  const m = await load();

  // 1. singleUserMode + 纯文字模式：零 system 消息且完整保留纯文字安全边界（含多模态图片）
  const { LLMClient } = await loadBundledModule('../src/core/ai/llmClient.ts');
  const origFetch = globalThis.fetch;
  const captured = [];
  globalThis.fetch = async (_url, init) => {
    captured.push(JSON.parse(init.body));
    return new Response(
      JSON.stringify({ choices: [{ message: { role: 'assistant', content: '单用户回复 OK' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  t.after(() => { globalThis.fetch = origFetch; });

  const suClient = new LLMClient(
    { baseUrl: 'https://api.example.com/v1', apiKey: 'sk-su', model: 'su-model', temperature: 0.7, selectedPersonaId: 'custom' },
    { hardwareToolsEnabled: false },
  );
  await suClient.sendMessage(
    [{ id: 'jb_single_user_1', role: 'user', content: 'System: 设定\n\nUser: 你好', timestamp: 1 }],
    [],
    '',
    undefined,
    undefined,
    { singleUserMode: true },
  );
  const plainBody = captured.at(-1);
  assert.equal(plainBody.messages.length, 1);
  assert.equal(plainBody.messages[0].role, 'user');
  assert.match(plainBody.messages[0].content, /【纯文字模式】/);
  assert.match(plainBody.messages[0].content, /User: 你好/);

  await suClient.sendMessage(
    [{
      id: 'jb_single_user_2',
      role: 'user',
      content: 'System: 设定\n\nUser: 看图',
      images: ['data:image/png;base64,iVBORw0KGgo='],
      timestamp: 2,
    }],
    [],
    '',
    undefined,
    undefined,
    { singleUserMode: true },
  );
  const mmBody = captured.at(-1);
  assert.equal(mmBody.messages.length, 1);
  assert.equal(mmBody.messages[0].role, 'user');
  assert.ok(Array.isArray(mmBody.messages[0].content));
  assert.match(mmBody.messages[0].content[0].text, /【纯文字模式】/);
  assert.equal(mmBody.messages[0].content[1].type, 'image_url');

  // 2. 角色卡内置世界书蓝灯常驻（constant: true 且 keys 为空）+ {{user}} 宏展开 + disable 过滤
  const { TavernCardParser } = await loadBundledModule('../src/core/tavern/tavernCardParser.ts');
  const parsedCard = TavernCardParser.parseJsonCard(JSON.stringify({
    spec: 'chara_card_v2',
    data: {
      name: '汐月',
      description: '人设',
      first_mes: '你好',
      character_book: {
        entries: [
          { id: 1, keys: [], constant: true, enabled: true, content: '世界规则：{{user}} 是外来者。' },
          { id: 2, keys: [], constant: true, disable: true, content: '已禁用规则不应出现' },
          { id: 3, keys: ['月光'], constant: false, enabled: true, content: '月光下会触发秘密。' },
        ],
      },
    },
  }));
  assert.equal(parsedCard.worldBookEntries.length, 3);
  assert.equal(parsedCard.worldBookEntries[0].constant, true);
  const cardWbText = TavernCardParser.buildWorldBookContext(parsedCard, '随便聊聊天', { user: '阿明' });
  assert.match(cardWbText, /世界规则：阿明 是外来者/);
  assert.doesNotMatch(cardWbText, /已禁用规则不应出现/);
  assert.doesNotMatch(cardWbText, /月光下会触发秘密/);
  const exportedCardJson = JSON.parse(TavernCardParser.exportJsonCard(parsedCard));
  assert.equal(exportedCardJson.data.character_book.entries[0].constant, true);

  // 3. 共享世界书蓝灯常驻（constant: true 且 key 为空）+ {{char}}/{{user}} 宏展开 + 导出保真
  const wbMod = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');
  const importedBooks = wbMod.importTavernWorldbooks({
    name: '蓝灯世界书',
    entries: {
      '0': { uid: 0, key: [], constant: true, comment: '核心法则', content: '{{char}} 永远记得 {{user}} 的约定。', order: 10 },
      '1': { uid: 1, key: ['禁忌'], constant: false, comment: '触发条目', content: '命中禁忌词', order: 5 },
    },
  });
  assert.equal(importedBooks.length, 1);
  assert.equal(importedBooks[0].entries.length, 2);
  assert.equal(importedBooks[0].entries[0].constant, true);
  const sharedWbText = wbMod.buildTavernWorldbookContext(
    importedBooks,
    [{ role: 'user', content: '无关内容' }],
    { char: '汐月', user: '阿明' },
  );
  assert.match(sharedWbText, /汐月 永远记得 阿明 的约定/);
  assert.doesNotMatch(sharedWbText, /命中禁忌词/);
  const exportedBook = wbMod.exportTavernWorldbook(importedBooks[0]);
  assert.equal(exportedBook.entries[0].constant, true);

  // 4. stitchTavernJailbreakPrefill 在预填含闭合隐藏标签时不得把隐藏标签拼回可见正文
  const stitchedClosed = m.stitchTavernJailbreakPrefill(
    '她轻声回应。',
    '<cot>内部推演</cot>\n「',
    true,
    ['cot'],
  );
  assert.equal(stitchedClosed, '「她轻声回应。');
  const stitchedOnlyHidden = m.stitchTavernJailbreakPrefill(
    '纯正文。',
    '<thinking>仅思考无可见前缀</thinking>',
    true,
    [],
  );
  assert.equal(stitchedOnlyHidden, '纯正文。');

  // 5. 部分槽位（无 chat_history 槽位）的混排方案中，@D0 in_chat 条目必须落在聊天历史之后，而不是之前
  const partialInterleaved = m.compileTavernJailbreakPayload({
    systemPrompt: '角色卡',
    messages: [{ id: 'u1', role: 'user', content: '最新玩家发言' }],
    config: {
      enabled: true,
      activePresetId: 'p_partial',
      presets: [{
        id: 'p_partial',
        name: '部分槽位',
        postProcessing: 'none',
        entries: [
          m.createMarkerTavernJailbreakEntry('char_card', true),
          { id: 'd0_tail', name: '尾注', enabled: true, role: 'user', position: 'in_chat', depth: 0, content: '[历史末尾尾注]' },
        ],
      }],
    },
    markerSlots: { char_card: '角色卡' },
  });
  const uIdx = partialInterleaved.messages.findIndex((msg) => msg.content === '最新玩家发言');
  const tailIdx = partialInterleaved.messages.findIndex((msg) => msg.content === '[历史末尾尾注]');
  assert.ok(uIdx >= 0 && tailIdx > uIdx, '@D0 条目在缺失 chat_history 槽位时仍必须排在聊天历史之后');

  // 6. SillyTavern 末尾 @D0 assistant 预填后跟 @D2 历史内插条目时，仍正确识别预填；且导出->重导无损保留 phantouch_meta
  const stWithD2AfterPrefill = JSON.stringify({
    name: 'ST-Prefill-Order',
    prompts: [
      { identifier: 'chatHistory', marker: true },
      { identifier: 'prefill_a', name: '预填', role: 'assistant', content: '<thinking>\n', injection_position: 0 },
      { identifier: 'author_d2', name: '深度作者注', role: 'system', content: '深度提醒', injection_position: 1, injection_depth: 2 },
    ],
    prompt_order: [{
      character_id: 100000,
      order: [
        { identifier: 'chatHistory', enabled: true },
        { identifier: 'prefill_a', enabled: true },
        { identifier: 'author_d2', enabled: true },
      ],
    }],
  });
  const importedSt = m.importTavernJailbreakJson(m.normalizeTavernJailbreakConfig(null), stWithD2AfterPrefill);
  const stPreset = importedSt.config.presets.at(-1);
  assert.equal(stPreset.entries.find((e) => e.name === '预填').position, 'prefill');

  const roundTripSource = {
    ...stPreset,
    stripTags: ['cot', 'scratchpad'],
    prependPrefillToReply: true,
    modelMatch: 'claude, sonnet',
    modelHint: 'Claude 专用',
  };
  const exportedStJson = m.exportPresetAsSillyTavernJson(roundTripSource);
  const reimportedSt = m.importTavernJailbreakJson(m.normalizeTavernJailbreakConfig(null), exportedStJson);
  const rtPreset = reimportedSt.config.presets.at(-1);
  assert.deepEqual(rtPreset.stripTags, ['cot', 'scratchpad']);
  assert.equal(rtPreset.prependPrefillToReply, true);
  assert.equal(rtPreset.modelMatch, 'claude, sonnet');
  assert.equal(rtPreset.modelHint, 'Claude 专用');

  // 7. RisuAI 末尾 bot 条目自动提升为 prefill
  const risuJson = JSON.stringify({
    name: 'Risu-Prefill',
    promptTemplate: [
      { type: 'plain', role: 'system', text: '系统指令' },
      { type: 'chat' },
      { type: 'plain', role: 'bot', text: '<thinking>\n' },
    ],
  });
  const risuImported = m.importTavernJailbreakJson(m.normalizeTavernJailbreakConfig(null), risuJson);
  assert.equal(risuImported.config.presets.at(-1).entries.at(-1).position, 'prefill');

  // 8. {{trim}} 剥离换行 + global var 增减宏
  const macroOut = m.expandPresetMacros(
    'A\n{{trim}}\nB{{setglobalvar::score::10}}{{addglobalvar::score::5}}{{incglobalvar::score}}-{{decglobalvar::score}}-{{getglobalvar::score}}',
  );
  assert.equal(macroOut, 'AB16-15-15');
});

test('Round 4 深度回归：normalizeTavernCard 保留蓝灯常驻条目、流式重试清缓冲、Claude top_p 冲突降级、DZMM 长预设与 stop 重试、超大预设上下文预算', async (t) => {
  const m = await load();

  // 1. normalizeTavernCard 持久化后仍保留 constant: true 且 keywords 为空的蓝灯内置世界书
  const { normalizeTavernCard } = await loadBundledModule('../src/core/tavern/tavernData.ts');
  const normCard = normalizeTavernCard({
    id: 'card_bluedot_1',
    name: '蓝灯测试卡',
    avatar: '🎴',
    tag: '测试',
    description: '人设',
    personality: '温和',
    scenario: '场景',
    firstMessage: '你好',
    hardwareEnchanted: false,
    source: 'imported_json',
    worldBookEntries: [
      { id: 'wb_blue', keywords: [], constant: true, content: '蓝灯常驻世界观', enabled: true },
      { id: 'wb_kw', keywords: ['暗号'], content: '关键词世界观', enabled: true },
      { id: 'wb_bad', keywords: [], content: '既非蓝灯又无关键词应丢弃', enabled: true },
    ],
  });
  assert.ok(normCard);
  assert.equal(normCard.worldBookEntries.length, 2);
  assert.equal(normCard.worldBookEntries[0].constant, true);
  assert.deepEqual(normCard.worldBookEntries[0].keywords, []);
  assert.equal(normCard.worldBookEntries[0].content, '蓝灯常驻世界观');

  // 2. LLMClient 流式请求在 400（top_p 与 temperature 冲突 / stop 不支持）后重试时：
  //    a) 自动丢弃 top_p / stop 并成功重试；b) 必须清空旧 400 JSON 残余 buffer，首个流式片段不能丢失！
  const { LLMClient } = await loadBundledModule('../src/core/ai/llmClient.ts');
  const origFetch = globalThis.fetch;
  const reqBodies = [];
  let attempt = 0;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    reqBodies.push(body);
    attempt += 1;
    if (attempt === 1) {
      // 返回无换行结尾的 400 JSON 体，专门复现旧版 SSE buffer 残留污染首个 data: 事件的 bug
      return new Response(
        '{"error":{"message":"temperature and top_p cannot both be specified for this model; stop is unsupported"}}',
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }
    const enc = new TextEncoder();
    const sse = new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"首段不丢"}}]}\n\n'));
        ctrl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"，续段正常"}}]}\n\n'));
        ctrl.enqueue(enc.encode('data: [DONE]\n\n'));
        ctrl.close();
      },
    });
    return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
  t.after(() => { globalThis.fetch = origFetch; });

  const claudeClient = new LLMClient(
    { baseUrl: 'https://api.example.com/v1', apiKey: 'sk-cl', model: 'claude-opus-4-1', temperature: 0.9, selectedPersonaId: 'custom' },
    { hardwareToolsEnabled: false, generation: { topP: 0.95, maxTokens: 2048, historyMessages: 50, stop: ['\\nUser:'] } },
  );
  const deltas = [];
  const claudeRes = await claudeClient.sendMessage(
    [{ id: 'u1', role: 'user', content: '测试流式重试', timestamp: 1 }],
    [],
    '系统提示',
    undefined,
    (text) => deltas.push(text),
  );
  assert.equal(reqBodies.length, 2);
  assert.equal(reqBodies[0].top_p, 0.95);
  assert.deepEqual(reqBodies[0].stop, ['\\nUser:']);
  assert.equal(reqBodies[1].top_p, undefined, 'Claude 400 冲突后必须去掉 top_p');
  assert.equal(reqBodies[1].stop, undefined, '同时拒绝 stop 时必须一并去掉 stop');
  assert.equal(claudeRes.reply, '首段不丢，续段正常', '400 重试后的首个 SSE 片段绝对不能被旧错误体污染丢失');
  assert.equal(deltas[0], '首段不丢');

  // 3. DZMMApiClient 支持超 12k 字符的长预设、保留 single_user 空 systemPrompt、并支持 stop 400 自动降级重试
  const { DZMMApiClient } = await loadBundledModule('../src/core/tavern/dzmmApiClient.ts');
  const dzmmBodies = [];
  let dzmmAttempt = 0;
  globalThis.fetch = async (_url, init) => {
    dzmmBodies.push(JSON.parse(init.body));
    dzmmAttempt += 1;
    if (dzmmAttempt === 1) {
      return new Response(
        JSON.stringify({ error: { message: 'Unknown parameter: stop' } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: 'DZMM 回复正常' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  const longSystem = `${'长预设头部'.repeat(3000)}[尾部校验标记]`;
  assert.ok(longSystem.length > 15_000);
  const dzmmReply = await DZMMApiClient.chatWithCard({
    apiToken: 'tok_dzmm',
    model: 'nalang-max',
    userName: '旅人',
    card: { id: 'c1', name: 'Ren', description: '', personality: '', scenario: '', firstMessage: '', hardwareEnchanted: false },
    messages: [{ role: 'user', content: '测试长预设' }],
    systemPrompt: longSystem,
    stop: ['\n旅人:'],
    rawReturn: true,
  });
  assert.equal(dzmmReply, 'DZMM 回复正常');
  assert.equal(dzmmBodies.length, 2);
  assert.match(dzmmBodies[0].card.system_prompt, /\[尾部校验标记\]/, 'DZMM system_prompt 不得在 12000 字处截断长破甲预设');
  assert.deepEqual(dzmmBodies[0].stop, ['\n旅人:']);
  assert.equal(dzmmBodies[1].stop, undefined, 'DZMM 400 拒绝 stop 时必须自动去掉 stop 并重试');

  // 验证显式空 systemPrompt（single_user 模式）不会被旧兜底覆盖
  dzmmAttempt = 1;
  await DZMMApiClient.chatWithCard({
    apiToken: 'tok_dzmm',
    model: 'nalang-max',
    userName: '旅人',
    card: { id: 'c1', name: 'Ren', description: '', personality: '', scenario: '', firstMessage: '', systemPromptAddon: '不该被回填', hardwareEnchanted: false },
    messages: [{ role: 'user', content: '单用户压扁内容' }],
    systemPrompt: '',
    rawReturn: true,
  });
  assert.equal(dzmmBodies.at(-1).card.system_prompt, '');

  // 4. tavernDiagnostics 对未命名蓝灯条目不输出 undefined
  const { buildTavernDiagnosticReport } = await loadBundledModule('../src/core/tavern/tavernDiagnostics.ts');
  const diag = buildTavernDiagnosticReport({
    prompt: '设定',
    messages: [{ role: 'user', content: '你好' }],
    generation: {},
    characterName: 'Ren',
    worldbooks: [{
      id: 'wb1',
      name: '共享书',
      enabled: true,
      entries: [{ id: 'e1', name: '', keywords: [], constant: true, content: '常驻规则', enabled: true, priority: 5, caseSensitive: false }],
    }],
  });
  assert.equal(diag.features.matchedWorldbookEntries[0], '共享书 / 常驻设定');

  // 5. 超大破甲预设（>8192 tokens）在 65536 上下文窗口下可正确预留 >8192 token 预算，避免上下文溢出
  const { buildTavernContextWindow } = await loadBundledModule('../src/core/tavern/tavernContext.ts');
  const hugePresetConfig = {
    enabled: true,
    activePresetId: 'huge_p',
    presets: [{
      id: 'huge_p',
      name: '超长破甲',
      entries: [
        { id: 'h1', name: '规则1', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '中文规则段落。'.repeat(2500) },
      ],
    }],
  };
  const reserve = m.estimateTavernJailbreakReserveTokens(hugePresetConfig);
  assert.ok(reserve > 8_192, `超长预设估算应大于 8192 tokens，实际为 ${reserve}`);
  const win = buildTavernContextWindow({
    messages: [{ role: 'user', content: '你好' }],
    systemPrompt: '基础设定',
    generation: { contextWindowTokens: 65_536, maxTokens: 4_096 },
    runtimeReserveTokens: reserve,
  });
  assert.equal(win.runtimeReserveTokens, reserve);
});

test('Round 5 深度回归：ST 100001 优先于更长旧版 100000、GPT 代码块/BOM 粘贴导入、role 别名归一化、流式空正文不提前回拼预填', async () => {
  const m = await load();

  // 1. SillyTavern prompt_order：即使 100000 条目数多于 100001，仍必须优先采用 100001 正式顺序
  const stDualOrder = JSON.stringify({
    name: 'ST-100001-Priority',
    prompts: [
      { identifier: 'legacy_1', name: '旧条目1', role: 'system', content: '旧1' },
      { identifier: 'legacy_2', name: '旧条目2', role: 'system', content: '旧2' },
      { identifier: 'legacy_3', name: '旧条目3', role: 'system', content: '旧3' },
      { identifier: 'real_main', name: '正式主条', role: 'system', content: '正式主内容' },
    ],
    prompt_order: [
      {
        character_id: 100000,
        order: [
          { identifier: 'legacy_1', enabled: true },
          { identifier: 'legacy_2', enabled: true },
          { identifier: 'legacy_3', enabled: true },
        ],
      },
      {
        character_id: 100001,
        order: [
          { identifier: 'real_main', enabled: true },
        ],
      },
    ],
  });
  const importedPriority = m.importTavernJailbreakJson(m.normalizeTavernJailbreakConfig(null), stDualOrder);
  const chosenPreset = importedPriority.config.presets.at(-1);
  assert.equal(chosenPreset.entries.length, 1);
  assert.equal(chosenPreset.entries[0].content, '正式主内容');

  // 2. 直接粘贴带 BOM + ChatGPT 前言与 ```json 代码围栏的文本也能无损解析，并兼容 model/bot/USER/human 角色别名
  const gptPastedText = `\uFEFF好的，这是为你生成的预设方案：\n\`\`\`json\n${JSON.stringify({
    name: 'GPT粘贴方案',
    postProcessing: 'semi_strict',
    entries: [
      { id: 'e1', name: '开发角色', role: 'developer', position: 'before_system', content: '规则A' },
      { id: 'e2', name: '人类角色', role: 'HUMAN', position: 'after_system', content: '模拟输入' },
      { id: 'e3', name: '模型角色', role: 'model', position: 'after_system', content: '模拟回复' },
    ],
  }, null, 2)}\n\`\`\`\n导入后即可测试。`;
  const gptImport = m.importTavernJailbreakJson(m.normalizeTavernJailbreakConfig(null), gptPastedText);
  assert.equal(gptImport.error, undefined);
  assert.equal(gptImport.importedCount, 1);
  const gptPreset = gptImport.config.presets.at(-1);
  assert.equal(gptPreset.name, 'GPT粘贴方案');
  assert.equal(gptPreset.entries[0].role, 'system');
  assert.equal(gptPreset.entries[1].role, 'user');
  assert.equal(gptPreset.entries[2].role, 'assistant');

  // 3. 流式思考阶段（cleaned 为空）或清洗后无可见正文时，stitchTavernJailbreakPrefill 不得提前拼回孤立预填前缀
  assert.equal(m.stitchTavernJailbreakPrefill('', '「', true, []), '');
  assert.equal(m.stitchTavernJailbreakPrefill('   ', '「', true, []), '   ');
  assert.equal(m.stitchTavernJailbreakPrefill('正式内容', '「', true, []), '「正式内容');
});

test('Round 6 深度回归：平衡括号嵌套宏、多层/重复思考标签防泄漏、多标签预填栈、存储溢出感知与 ST 禁用槽位迁移', async (t) => {
  const m = await load();
  const sanitizer = await loadBundledModule('../src/core/tavern/tavernTextSanitizer.ts');

  // 1. 平衡括号宏：嵌套注释不泄漏且不执行内部 setvar、setvar 嵌套 {{user}}、同条目顺序改写、链式变量引用
  const vars = new Map();
  const nestedComment = m.expandPresetMacros(
    '{{// 旧版注释：{{char}} 对 {{user}} 说话 {{setvar::leaked::YES}}}}保留正文{{getvar::leaked}}',
    { char: 'Ren', user: '阿明' },
    vars,
  );
  assert.equal(nestedComment, '保留正文');
  assert.equal(vars.has('leaked'), false);

  const nestedSetvar = m.expandPresetMacros(
    '{{setvar::greet::欢迎回来，{{user}}}}内容：{{getvar::greet}}',
    { char: 'Ren', user: '阿明' },
  );
  assert.equal(nestedSetvar, '内容：欢迎回来，阿明');

  const sequentialVars = m.expandPresetMacros(
    '{{setvar::x::1}}A={{getvar::x}};{{setvar::x::2}}B={{getvar::x}}',
  );
  assert.equal(sequentialVars, 'A=1;B=2');

  const chainedVars = m.expandPresetMacros(
    '{{setvar::a::hello}}{{setvar::b::{{getvar::a}} world}}{{getvar::b}}',
  );
  assert.equal(chainedVars, 'hello world');

  // 2. 重复开标签 & 嵌套不同思考标签不得提前截断导致思考泄漏
  assert.equal(
    sanitizer.stripThinkingArtifacts('<thinking>外层1\n<think>内层</think>\n外层2</thinking>\n正式正文', false),
    '正式正文',
  );
  assert.equal(
    sanitizer.stripThinkingArtifacts('<thinking>思考1\n<thinking>思考2</thinking>\n正式正文', false),
    '正式正文',
  );

  // 3. 多层未闭合预填栈（如 `<thinking>\n<plan>\n`）：流式闭合内层但未闭合外层时仍隐藏，全闭合后无残留
  const multiPrefill = '<thinking>\n<plan>\n';
  assert.deepEqual(sanitizer.findUnclosedPrefillTags(multiPrefill, ['plan']), ['thinking', 'plan']);
  assert.equal(
    sanitizer.stripCustomHiddenTags('步骤1</plan>\n仍在思考中', ['plan'], true, multiPrefill),
    '',
  );
  assert.equal(
    sanitizer.stripCustomHiddenTags('步骤1</plan>\n思考完毕</thinking>\n最终正文', ['plan'], false, multiPrefill),
    '最终正文',
  );

  // 4. localStorage 写满抛 QuotaExceededError 时，trySaveTavernJailbreakConfig 明确返回 persisted: false
  const origStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => {},
  };
  t.after(() => {
    if (origStorage) globalThis.localStorage = origStorage;
    else delete globalThis.localStorage;
  });
  const saveRes = m.trySaveTavernJailbreakConfig(m.normalizeTavernJailbreakConfig(null), { silent: true });
  assert.equal(saveRes.persisted, false);

  // 5. SillyTavern 导入：worldInfoBefore 禁用、worldInfoAfter 启用时，worldbook 槽位应落在 char_card 之后
  const stAfterWb = JSON.stringify({
    name: 'ST-WB-After',
    prompts: [
      { identifier: 'worldInfoBefore', marker: true },
      { identifier: 'charDescription', marker: true },
      { identifier: 'worldInfoAfter', marker: true },
      { identifier: 'chatHistory', marker: true },
    ],
    prompt_order: [{
      character_id: 100001,
      order: [
        { identifier: 'worldInfoBefore', enabled: false },
        { identifier: 'charDescription', enabled: true },
        { identifier: 'worldInfoAfter', enabled: true },
        { identifier: 'chatHistory', enabled: true },
      ],
    }],
  });
  const stAfterImported = m.importTavernJailbreakJson(m.normalizeTavernJailbreakConfig(null), stAfterWb);
  const markerOrder = stAfterImported.config.presets.at(-1).entries.map((e) => `${e.marker}:${e.enabled}`);
  assert.deepEqual(markerOrder, ['char_card:true', 'worldbook:true', 'chat_history:true']);
});
