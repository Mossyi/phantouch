

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const lookup = new Map();
const source = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');
const load = (key) => {
  if (!lookup.has(key)) lookup.set(key, build({
    entryPoints: [fileURLToPath(new URL('../src/' + key + '.ts', import.meta.url))],
    bundle: true, platform: 'node', write: false, format: 'esm', logLevel: 'silent',
  }).then(({ outputFiles }) => import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))));
  return lookup.get(key);
};
const tavern = (key) => load('core/tavern/' + key);
const ai = (key) => load('core/ai/' + key);
const frame = (x) => 'data: ' + JSON.stringify(x) + '\n\n';
const fixture = { baseUrl: 'https://example.invalid/v1', apiKey: 'test-key', model: 'mock', temperature: .7, selectedPersonaId: 'custom' };
const user = { id: 'user', role: 'user', content: 'hello', timestamp: 1 };
const chat = source('components/tavern/TavernChatTab.tsx');
const sse = (body) => new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
async function mockFetch(fn, run) {
  const saved = globalThis.fetch;
  globalThis.fetch = fn;
  try { return await run(); }
  finally {
    globalThis.fetch = saved;
    globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy();
    delete globalThis.__YCY_DEVICE_MANAGER__;
  }
}

test('#1 keeps the new suffix even if the first paragraph starts with the user input', async () => {
  const { deduplicateRepetitiveText: clean } = await tavern('tavernTextSanitizer');
  assert.equal(clean('Open the door, then check the hallway.', 'Open the door'), 'then check the hallway.');
  assert.equal(clean('Open the door', 'Open the door'), '');
  assert.equal(clean('OPEN THE DOOR, then check the hallway.', 'Open the door'), 'OPEN THE DOOR, then check the hallway.');
});

test('#2 stream errors expose partial text without Key rollover', async () => {
  const { LLMClient } = await ai('llmClient');
  const { executeWithKeyPoolAndFallback } = await tavern('tavernKeyPool');
  const { callOrStreamAnthropicAPI, callOrStreamGeminiAPI } = await ai('nativeProviderAdapters');
  let attempts = 0;
  const check = (err) => err.name === 'LlmStreamInterrupted' && err.partialReply === 'partial' && err.nonRetryable;
  await mockFetch(async () => {
    attempts++;
    return sse(frame({ choices: [{ delta: { content: 'partial' } }] }) + frame({ error: { message: 'overloaded' } }));
  }, async () => {
    await assert.rejects(executeWithKeyPoolAndFallback({
      primaryConfig: { ...fixture, apiKey: 'mock1,mock2', provider: 'custom' },
      run: (cfg) => new LLMClient(cfg, { hardwareToolsEnabled: false }).sendMessage([user], [], '', undefined, () => {}),
    }), check);
    assert.equal(attempts, 1);
  });
  const params = { ...fixture, maxTokens: 512, messages: [user], onTextDelta: () => {} };
  for (const [call, chunk, error] of [
    [callOrStreamAnthropicAPI, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'partial' } }, { type: 'error', error: { message: 'overloaded' } }],
    [callOrStreamGeminiAPI, { candidates: [{ content: { parts: [{ text: 'partial' }] } }] }, { error: { message: 'overloaded' } }],
  ]) {
    await mockFetch(async () => sse(frame(chunk) + frame(error)), async () => { await assert.rejects(call(params), check); });
  }
});

test('#3 Responses uses authoritative completion and reconciles the displayed delta', async () => {
  const { LLMClient } = await ai('llmClient');
  const delta = { type: 'response.output_text.delta', delta: 'A' };
  const complete = { type: 'response.completed', response: { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'AB' }] }] } };
  await mockFetch(async () => sse(frame(delta) + frame(complete)), async () => {
    const client = new LLMClient(fixture, { hardwareToolsEnabled: false });
    const shown = [];
    const final = await client.streamOpenAIResponsesAPI([user], undefined, (text) => shown.push(text), false, fixture.baseUrl, { stop: [], hiddenOutputTags: [] });
    assert.equal(final.content, 'AB');
    assert.deepEqual(shown, ['A', 'AB']);
  });
});

test('#4 SSE accepts mixed endings, multi-line data and split UTF-8', async () => {
  const { createSseParser } = await ai('sseParser');
  const seen = [];
  const p = createSseParser((value) => seen.push(value));
  for (const part of ['event: chunk\r', '\ndata: A\r', '\ndata: B\r', '\rdata: C\n\n', 'data: pending']) p.push(part);
  assert.deepEqual(seen, ['A\nB', 'C']);
  const { DZMMApiClient } = await tavern('dzmmApiClient');
  const bytes = new TextEncoder().encode('data: {"choices":\r\ndata: [{"delta":{"content":"中文"}}]}\r\n\r\n');
  await mockFetch(async () => sse(new ReadableStream({
    start(controller) { for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); controller.close(); },
  })), async () => {
    assert.equal(await DZMMApiClient.chatWithCard({ apiToken: 'test', model: 'mock', userName: 'U', card: { id: '1' }, messages: [user] }), '中文');
  });
});

test('#5 unclosed Prefill stays hidden through completion', async () => {
  const { stripCustomHiddenTags: clean } = await tavern('tavernTextSanitizer');
  for (const streaming of [false, true]) {
    assert.equal(clean('private thought', [], streaming, '<think>'), '');
    assert.equal(clean('private thought</think>Answer', [], streaming, '<think>'), 'Answer');
    assert.equal(clean('nested</scratchpad>', ['scratchpad'], streaming, '<think><scratchpad>'), '');
  }
});

test('#6 false and over-depth pure branches never write variables', async () => {
  const { expandTavernMacros: expand } = await tavern('tavernMacros');
  const vars = { count: '0' };
  const ctx = { variables: vars, globalVariables: {} };
  assert.equal(expand('{{#if_pure 0}}{{incvar::count}}yes{{:else}}no{{/if}}', ctx), 'no');
  assert.equal(vars.count, '0');
  expand('{{#if 1}}'.repeat(14) + '{{#if 0}}{{incvar::count}}{{/if}}' + '{{/if}}'.repeat(14), ctx);
  assert.equal(vars.count, '0');
});

test('#7 rechecks cancellation before worldbook commits and guards automation writes', () => {
  assert.match(chat, /if \(!requestAlive\(\) \|\| requestController\.signal\.aborted\) return;\s*const combinedWorldbookResult/);
  assert.match(chat, /runAutomationQuickReplies\(combinedWorldbookResult\.automationIds, requestAlive\)/);
  const writes = chat.slice(chat.indexOf('const runAutomationQuickReplies'), chat.indexOf('const handleCutFromMessage'));
  assert.match(writes, /const stillInScope = \(\) => \(!roundAlive \|\| roundAlive\(\)\)/);
  for (const site of ['updateVariables: (patch)', 'flushVariables: ()', 'insertSystemNote: (text)']) {
    assert.ok(writes.includes(site + ' => {\n            if (!stillInScope()) return;'));
  }
});



test('#8 hard budget drops optional history before rejecting required content', async () => {
  const c = await tavern('tavernContext');
  const generation = { contextWindowTokens: 4096, maxTokens: 800 };
  const large = '日日夜夜春夏秋冬'.repeat(450);
  const initial = c.buildTavernContextWindow({ systemPrompt: large, messages: [user], generation, runtimeReserveTokens: 256 });
  assert.equal(initial.hardOverflow, true);
  assert.equal(initial.messages.length, 0);
  const fit = c.fitCompiledTavernRequest('System', [{ id: 'old', role: 'assistant', content: large }, user], generation);
  assert.deepEqual(fit.messages.map((x) => x.id), ['user']);
  assert.equal(fit.hardOverflow, false);
  assert.equal(c.fitCompiledTavernRequest(large, [user], generation).hardOverflow, true);
});

const worldbook = async () => {
  const w = await tavern('tavernWorldbooks');
  const entry = (id, patch) => ({ ...w.createTavernWorldbookEntry(), id, name: id, enabled: true, content: 'Weather report', keywords: ['weather'], ...patch });
  const book = (entries, patch = {}) => ({ ...w.createTavernWorldbook('Example'), id: 'book', enabled: true, entries, ...patch });
  return { w, entry, book };
};

test('#9 filters hard-ineligible entries before the retrieval cap', async () => {
  const { w, entry, book } = await worldbook();
  const { collectWorldbookVectorCandidates: collect } = await tavern('tavernVectorMemory');
  const b = book([
    entry('hidden', { content: '@@dont_activate\nNotes' }), entry('off', { enabled: false }),
    entry('wrong', { characterFilter: { names: ['other'] } }), entry('delayed', { delay: 5 }), entry('valid'),
  ]);
  const eligibility = w.buildWorldbookVectorEligibility([user], { scanData: { characterName: 'current' } });
  assert.deepEqual(collect(null, [b], { includeAllEntries: true, maxCandidates: 1, isEligible: eligibility }).map((x) => x.entryId), ['valid']);
});

test('#10 removes recursion dependent on a group loser', async () => {
  const { w, entry, book } = await worldbook();
  const b = book([
    entry('first', { keywords: ['start'], group: 'weather', content: 'branch clue' }),
    entry('winner', { keywords: ['branch clue'], group: 'weather', groupOverride: true, delayUntilRecursion: true }),
    entry('dependent', { keywords: ['branch clue'] }),
    entry('independent', { keywords: ['start'] }),
  ], { recursiveScan: true });
  const found = w.matchTavernWorldbooks([b], [{ role: 'user', content: 'start' }]).map((x) => x.entry.id);
  assert.ok(!found.includes('dependent'));
  assert.ok(found.includes('independent'));
});

test('#11 charges CJK tokens and preserves the explicit ignoreBudget override', async () => {
  const { w, entry, book } = await worldbook();
  const { estimateTavernTokens } = await tavern('tavernContext');
  const body = '日日夜夜春夏秋冬'.repeat(50);
  const raw = w.buildTavernWorldbookInjection([book([entry('one', { content: body, constant: true })], { tokenBudget: 128 })], []);
  assert.ok(estimateTavernTokens(raw.topContext) <= 128);
  assert.ok(raw.topContext.length > 0);
  const ignored = w.buildTavernWorldbookInjection([book([entry('one', { content: body, constant: true, ignoreBudget: true })], { tokenBudget: 128 })], []);
  assert.ok(ignored.topContext.includes(body));
});


test('#12 vector cache preserves endpoint path case', async () => {
  const { embedTextsWithCache } = await tavern('tavernVectorMemory');
  let calls = 0;
  await mockFetch(async () => new Response(JSON.stringify({ data: [{ index: 0, embedding: [++calls, 1] }] })), async () => {
    const opts = { ...fixture, baseUrl: 'https://example.invalid/Case' };
    const items = [{ id: 'entry', text: 'catalogue' }];
    assert.deepEqual(await embedTextsWithCache('round3', items, opts), [[1, 1]]);
    assert.deepEqual(await embedTextsWithCache('round3', items, { ...opts, baseUrl: 'https://example.invalid/case' }), [[2, 1]]);
    assert.equal(calls, 2);
  });
});

test('#13 flatten and merge prioritize latest real user media', async () => {
  const j = await tavern('tavernJailbreak');
  const preset = j.createEmptyTavernJailbreakPreset('Test');
  const history = [
    { ...user, id: 'old', images: ['old1', 'old2', 'old3'] },
    { ...user, id: 'new', images: ['fresh'], audios: [{ dataUrl: 'audio' }] },
    { ...user, id: 'jb_ic_note', content: 'note' },
  ];
  for (const mode of ['single_user', 'merge', 'strict']) {
    const compiled = j.compileTavernJailbreakPayload({
      systemPrompt: 'System', messages: history,
      config: { enabled: true, activePresetId: preset.id, presets: [{ ...preset, postProcessing: mode, entries: [] }] },
    });
    assert.deepEqual(compiled.messages.flatMap((msg) => msg.images || []), ['fresh']);
    assert.equal(compiled.messages.flatMap((msg) => msg.audios || [])[0].dataUrl, 'audio');
  }
});

test('#14 no replacement expansion before matching; prompt and debug are read-only', async () => {
  const r = await tavern('tavernRegexScripts');
  let reads = 0;
  const vars = { count: '0' };
  const ctx = { variables: vars, globalVariables: {}, get char() { reads++; return 'role'; } };
  const rule = r.normalizeStRegexScript({ findRegex: '/pear/g', replaceString: '{{char}}{{incvar::count}}' });
  const params = { placement: 'ai_output', mode: 'prompt', macroContext: ctx };
  assert.equal(r.applyStRegexScripts('apple', [rule], params), 'apple');
  assert.equal(reads, 0);
  assert.equal(r.applyStRegexScripts('pear', [rule], params), 'role');
  assert.equal(vars.count, '0');
  assert.equal(r.debugStRegexScripts('pear', [rule], params).output, 'role');
  assert.equal(vars.count, '0');
});

test('#15 DZMM degrades two independently rejected fields with one signal', async () => {
  const { DZMMApiClient } = await tavern('dzmmApiClient');
  const signals = [];
  await mockFetch(async (_url, init) => {
    signals.push(init.signal);
    const body = JSON.parse(init.body);
    const param = body.frequency_penalty ? 'frequency_penalty' : body.stop ? 'stop' : null;
    if (param) return new Response(JSON.stringify({ error: { param, message: 'unsupported parameter' } }), { status: 422 });
    return sse(frame({ choices: [{ delta: { content: 'ok' } }] }));
  }, async () => {
    const result = await DZMMApiClient.chatWithCard({ apiToken: 'mock', model: 'test', userName: 'U', card: { id: 'card' }, messages: [user], frequencyPenalty: .5, stop: ['END'] });
    assert.equal(result, 'ok');
    assert.equal(signals.length, 3);
    assert.ok(signals.every((s) => s === signals[0]));
  });
});


test('#16 invalid DZMM failover never sends to system; retry compiler selects actual model', async () => {
  const { executeWithKeyPoolAndFallback } = await tavern('tavernKeyPool');
  const attempts = [];
  await assert.rejects(executeWithKeyPoolAndFallback({
    primaryConfig: { ...fixture, provider: 'custom' },
    fallbackConfig: { config: { ...fixture, provider: 'dzmm' }, profileName: 'DZMM' },
    run: async (cfg) => { attempts.push(cfg.provider); throw Object.assign(new Error('limited'), { status: 429 }); },
  }), /不支持 DZMM/);
  assert.deepEqual(attempts, ['custom']);
  assert.match(chat, /fallback \? buildCompiledForChannel\(model, true\) : firstCompiled/);
  assert.match(chat, /sentAt: Date\.now\(\), provider: channelCfg\.provider/);
});

test('#17 /completions is retained and does not accept tools', async () => {
  const { LLMClient } = await ai('llmClient');
  let calls = 0;
  await mockFetch(async (url, init) => {
    calls++;
    assert.match(String(url), /\/v1\/completions$/);
    assert.equal(JSON.parse(init.body).tools, undefined);
    return new Response(JSON.stringify({ choices: [{ text: 'ok' }] }));
  }, async () => {
    const client = new LLMClient(fixture, { hardwareToolsEnabled: false, generation: { protocol: 'text_completion' } });
    await assert.rejects(client.sendMessage([user], [], '', undefined, undefined, {
      customTools: [{ type: 'function', function: { name: 'test' } }],
    }), /文本补全协议不支持工具调用/);
    assert.equal(calls, 0);
    assert.equal((await client.sendMessage([user], [], '')).reply, 'ok');
  });
});

test('#18 custom reasoning shields fenced and inline code', async () => {
  const r = await tavern('tavernReasoningTemplates');
  const literal = '\x60\x60\x60xml\n<think>example</think>\n\x60\x60\x60\n\x60<think>literal</think>\x60';
  const result = r.extractCustomReasoningFromReply('<think>private</think>\n' + literal,
    { ...r.DEFAULT_TAVERN_REASONING_TEMPLATE_CONFIG, presetId: 'think_xml' });
  assert.equal(result.thinking, 'private');
  assert.equal(result.cleanedReply, literal);
});

test('#19 min activation reaches the last allowed odd depth', async () => {
  const { w, entry, book } = await worldbook();
  const cfg = { minActivations: 1, minActivationsDepthMax: 2 };
  const matches = w.matchTavernWorldbooks([book([entry('orchard', { keywords: ['orchard'] })], { scanDepth: 1 })],
    [{ role: 'user', content: 'orchard' }, user], cfg);
  assert.deepEqual(matches.map((x) => x.entry.id), ['orchard']);
});

test('#20 continuation retains Latin word boundaries', async () => {
  const { mergeContinuationContent: merge } = await tavern('tavernTextSanitizer');
  assert.equal(merge('The door is', 'open.'), 'The door is open.');
  assert.equal(merge('门没有', '打开。'), '门没有打开。');
  assert.equal(merge('The door is ', 'open.'), 'The door is open.');
});

test('#21 failed first save retains the in-memory snapshot but marks it unsaved', async () => {
  const p = await tavern('tavernPromptDebug');
  const saved = globalThis.localStorage;
  const values = new Map();
  let fail = true;
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem(key, value) {
    if (fail) throw new Error('quota');
    values.set(key, value);
  } };
  try {
    p.clearItemizedPromptSnapshots();
    const record = { messageId: 'first', systemPrompt: 'sample', messages: [], provider: 'test', model: 'test', sentAt: 0 };
    p.saveItemizedPromptSnapshot('card', record);
    assert.equal(p.getItemizedPromptSnapshot('card', 'first')?.persisted, false);
    fail = false;
    p.saveItemizedPromptSnapshot('card', { ...record, messageId: 'next' });
    assert.equal(p.getItemizedPromptSnapshot('card', 'first')?.persisted, true);
    values.clear();
    assert.equal(p.getItemizedPromptSnapshot('card', 'first'), null);
  } finally {
    if (saved === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = saved;
  }
});
