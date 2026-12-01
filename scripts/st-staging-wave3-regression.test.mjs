import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = process.cwd();

const makeMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = makeMemoryStorage();
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    localStorage: globalThis.localStorage,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/core/tavern/tavernMacros';",
      "export * from './src/core/tavern/tavernReasoningTemplates';",
      "export * from './src/core/tavern/tavernMcpClient';",
      "export * from './src/core/tavern/tavernToolCalling';",
      "export * from './src/core/tavern/signInCodeEngine';",
    ].join('\n'),
    resolveDir: ROOT,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});

const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const {
  expandTavernMacros,
  saveTavernReasoningTemplateConfig,
  resolveReasoningDelimiters,
  extractCustomReasoningFromReply,
  applyReasoningBackInjectionToMessages,
  saveTavernMcpServers,
  discoverTavernMcpTools,
  buildTavernMcpOpenAiTools,
  callTavernMcpTool,
  makeMcpNamespacedToolName,
  getEffectiveTavernTools,
  SignInCodeEngine,
} = api;

test('ST staging #1: Expression macros ({{defaultExpression}}, {{lastExpression}}, {{availableExpressions}}) expand cleanly', () => {
  const out = expandTavernMacros(
    '默认={{defaultExpression}} | 上次={{lastExpression}} | 可用=[{{availableExpressions}}]',
    {
      char: '莲',
      user: '旅人',
      defaultExpression: 'neutral',
      lastExpression: 'shy',
      availableExpressions: ['neutral', 'happy', 'shy', 'blush'],
    },
  );
  assert.equal(out, '默认=neutral | 上次=shy | 可用=[neutral, happy, shy, blush]');
});

test('ST staging #2: Macros 2.0 inner-to-outer recursive macro nesting evaluates nested getvar, pick, and reverse safely', () => {
  const vars = {
    active_key: '莲_mood',
    '莲_mood': '微醺害羞',
    word: 'abc',
  };
  const out = expandTavernMacros(
    '状态={{getvar::{{getvar::active_key}}}} | 倒序={{reverse::{{getvar::word}}}} | 固定={{pick::{{char}}微笑::{{char}}微笑}}',
    {
      char: '莲',
      user: '旅人',
      variables: vars,
    },
  );
  assert.equal(out, '状态=微醺害羞 | 倒序=cba | 固定=莲微笑');
});

test('ST staging #3: Reasoning Templates resolve model delimiters, extract custom tags, and back-inject last N assistant thoughts', () => {
  globalThis.localStorage.clear();
  const autoGemini = resolveReasoningDelimiters({ enabled: true, presetId: 'auto', prefix: '<think>', suffix: '</think>', includeInContextDepth: 0 }, 'gemini-2.5-pro');
  assert.deepEqual(autoGemini, { prefix: '<thought>', suffix: '</thought>' });

  const customCfg = saveTavernReasoningTemplateConfig({
    enabled: true,
    presetId: 'custom',
    prefix: '[内心推演]',
    suffix: '[/内心推演]',
    includeInContextDepth: 1,
  });
  const extracted = extractCustomReasoningFromReply('[内心推演]先试探对方态度[/内心推演]\n她轻轻举起酒杯。', customCfg);
  assert.equal(extracted.thinking, '先试探对方态度');
  assert.equal(extracted.cleanedReply, '她轻轻举起酒杯。');

  const injected = applyReasoningBackInjectionToMessages([
    { role: 'assistant', content: '第一轮回复', thinking: '旧思考不应回灌' },
    { role: 'user', content: '你好' },
    { role: 'assistant', content: '第二轮回复', thinking: '最近一轮关键思考' },
  ], customCfg);
  assert.equal(injected[0].content, '第一轮回复');
  assert.match(injected[2].content, /\[内心推演\]\n最近一轮关键思考\n\[\/内心推演\]\n第二轮回复/);
});

test('ST staging #4: Dynamic sprite breathing & TTS speaking pulse hooks and CSS keyframes are wired', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(css, /@keyframes tavern-sprite-breathe/);
  assert.match(css, /@keyframes tavern-sprite-speaking/);
  assert.match(css, /\.tavern-sprite-fade/);

  const ttsHook = fs.readFileSync(path.join(ROOT, 'src/components/tavern/hooks/useTavernTts.ts'), 'utf8');
  assert.match(ttsHook, /isTtsSpeaking/);

  const chatSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.match(chatSrc, /tavern-sprite-speaking/);
  assert.match(chatSrc, /tavern-sprite-breathe/);
});

test('ST staging #5: Remote MCP-over-HTTP discovers tools, exposes namespaced OpenAI tools, calls JSON-RPC, and strips auth on backup', async () => {
  globalThis.localStorage.clear();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.method === 'tools/list') {
      return new Response(JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          tools: [
            { name: 'get_weather', description: 'Get RPG town weather', inputSchema: { type: 'object', properties: { city: { type: 'string' } } } },
          ],
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (body.method === 'tools/call') {
      return new Response(JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          content: [{ type: 'text', text: `天气：${body.params.arguments.city} 细雨微凉` }],
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { status: 404 });
  };

  try {
    const [srv] = saveTavernMcpServers([{
      id: 'mcp_rpg',
      name: 'RPG 世界服',
      slug: 'rpg',
      url: 'http://127.0.0.1:8787/mcp',
      enabled: true,
      authHeader: 'secret-mcp-token',
      rememberAuth: true,
      discoveredTools: [],
    }]);
    const tools = await discoverTavernMcpTools(srv);
    assert.equal(tools.length, 1);
    const [updatedSrv] = saveTavernMcpServers([{ ...srv, discoveredTools: tools }]);

    const openAiTools = buildTavernMcpOpenAiTools([updatedSrv]);
    assert.equal(openAiTools.length, 1);
    const nsName = makeMcpNamespacedToolName(updatedSrv.id, 'get_weather');
    assert.equal(openAiTools[0].function.name, nsName);
    assert.ok(getEffectiveTavernTools([updatedSrv]).length > 4);

    const callRes = await callTavernMcpTool(nsName, { city: '星港' }, [updatedSrv]);
    assert.equal(callRes.success, true);
    assert.match(callRes.summary, /星港 细雨微凉/);

    // Verify full backup strips authHeader
    const backup = JSON.parse(SignInCodeEngine.generateSignInCode().jsonStr).snapshot;
    assert.ok(backup['ycy_tavern_mcp_servers_v1']);
    assert.equal(backup['ycy_tavern_mcp_servers_v1'].value[0].authHeader, '');
    assert.equal(backup['ycy_tavern_mcp_servers_v1'].value[0].rememberAuth, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});
