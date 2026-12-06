import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const load = async path => {
  const result = await build({ entryPoints: [path], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent', loader: { '.css': 'empty' } });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const story = await load('src/core/tavern/immersiveStory.ts');
const envelope = await load('src/core/tavern/immersiveEnvelope.ts');
const sanitizer = await load('src/core/tavern/tavernTextSanitizer.ts');
const memory = await load('src/core/tavern/tavernMemory.ts');
const branch = await load('src/core/tavern/tavernBranchMemory.ts');
const voice = await load('src/core/tavern/tavernVoice.ts');
const settings = await load('src/core/tavern/immersiveGroupSettings.ts');
const jailbreak = await load('src/core/tavern/tavernJailbreak.ts');
const { applyClientStopStrings, mergeCustomStoppingStrings, MAX_CLIENT_STOP_STRINGS } = await load('src/core/tavern/tavernGeneration.ts');
const { fitCompiledTavernRequest } = await load('src/core/tavern/tavernContext.ts');
const worldbooks = await load('src/core/tavern/tavernWorldbooks.ts');
const { IMMERSIVE_TEMPLATES } = await load('src/core/tavern/immersiveTemplates.ts');
const cast = { protagonist: '阿宁', playerName: '旅人', cardText: '阿宁是店主，周晚是店员。' };
const payload = { date: '2024年5月14日', weekday: '周二', season: '初夏', clock: '22:52', time: '雨夜', place: '旧书店', affection: 0.14, desire: 0.28, outfit: '灰外套', mood: '平静', inner: '想把话说完', physical: '呼吸平稳', playerState: '站在柜台旁', groupTitle: '书店夜话', groupTime: '23:05', group: [{ name: '阿宁', line: '我来关门。' }, { name: '周晚', line: '等我一下。' }], sketch: ['门外，周晚望了一眼雨。', '周晚：「明天再来。」'].join('\n'), moves: ['我决定去北城。', '我留在店里。', '我先问问天气。'] };
const reply = (body, data = payload) => envelope.composeImmersiveEnvelope(body, data);

test('续写保留正文并且只保存一个剧情块，兼容旧版已经追加的消息', () => {
  const original = reply('她推开后门，正要说');
  const combined = sanitizer.mergeContinuationContent(original, '明天一起去看海吧。');
  const view = story.parseImmersiveStory(combined, cast);
  assert.equal(view.body, '她推开后门，正要说明天一起去看海吧。');
  assert.equal(view.status.clock, '22:52');
  assert.equal(combined.split(envelope.IMMERSIVE_START).length - 1, 1);
  assert.ok(story.parseImmersiveStory(`${original}\n\n明天一起去看海吧。`, cast).body.endsWith('明天一起去看海吧。'));
  assert.ok(sanitizer.buildContinuationInstruction(original).includes('正要说'));
  assert.equal(sanitizer.buildContinuationInstruction(original).includes('YCY'), false);
  assert.equal(sanitizer.isSentenceTruncated(original), true);
});

test('续写有新状态时采用新状态，重复正文只出现一次', () => {
  const merged = sanitizer.mergeContinuationContent(reply('夜色落在窗上。'), reply('夜色落在窗上。她合上书。', { ...payload, clock: '23:10' }));
  const view = story.parseImmersiveStory(merged, cast);
  assert.equal(view.body.split('夜色落在窗上。').length - 1, 1);
  assert.ok(view.body.includes('她合上书。'));
  assert.equal(view.status.clock, '23:10');
});

test('每个流式标记前缀和中止后的残片都不会泄露', () => {
  for (let length = 1; length <= envelope.IMMERSIVE_START.length; length++) {
    const input = `正文。\n${envelope.IMMERSIVE_START.slice(0, length)}`;
    assert.equal(story.immersiveStreamingText(sanitizer.sanitizeTavernVisibleContent(input, true)), '正文。', `prefix ${length}`);
    if (length >= 3) assert.equal(story.finalizeImmersiveReply(input, cast), '正文。');
  }
});

test('坏结构回退、JSON 值中的标记和后置正文不会丢字', () => {
  const view = story.parseImmersiveStory(reply('正文。', { ...payload, inner: `看见 ${envelope.IMMERSIVE_END} 的字样。` }), cast);
  assert.equal(view.structured, true);
  assert.equal(view.status.place, '旧书店');
  assert.equal(story.parseImmersiveStory(`正文。${envelope.IMMERSIVE_START}{bad}${envelope.IMMERSIVE_END}尾声。`, cast).body, '正文。\n\n尾声。');
});

test('去重只比较正文，小剧场不误删正文，真正重复的尾句仍被去掉', () => {
  const sentence = '她收起那封迟来的信。';
  const previous = reply('她此前一直在整理柜台。', { ...payload, sketch: sentence });
  const current = reply(`${sentence}「今晚留下吧。」`);
  assert.ok(story.parseImmersiveStory(sanitizer.trimTavernReplyEcho(current, previous), cast).body.includes(sentence));
  const actualEcho = sanitizer.trimTavernReplyEcho(current, reply(sentence, { ...payload, sketch: '很长的片段'.repeat(90) }));
  assert.equal(story.parseImmersiveStory(actualEcho, cast).body.includes(sentence), false);
  const quotedEcho = sanitizer.trimTavernReplyEcho(reply('「今晚留下吧。」她关上门。'), reply('「今晚留下吧。」'));
  assert.equal(story.parseImmersiveStory(quotedEcho, cast).body, '她关上门。');
  const preserved = sanitizer.sanitizeTavernVisibleContent(reply('正文。', { ...payload, inner: '别动别动别动别动' }));
  assert.equal(envelope.splitImmersiveReply(preserved).record.inner, '别动别动别动别动');
});

test('历史、摘要、召回与世界书只读取沉浸回复正文', () => {
  const content = reply('我们还在书店。', { ...payload, sketch: '独角鲸在跳舞。', moves: ['我决定去北城。'] });
  assert.equal(envelope.immersiveHistoryText(content), '我们还在书店。');
  const messages = [{ id: 'u1', role: 'user', content: '留下吧。' }, { id: 'a1', role: 'assistant', content }];
  assert.doesNotMatch(memory.buildTavernMemorySummaryRequest('阿宁', messages, {}).prompt, /北城|独角鲸|柜台旁/);
  assert.equal(branch.recallTavernHistory(messages, '北城 独角鲸 柜台旁').hits.length, 0);
  const books = [{ id: 'book', name: '测试世界书', enabled: true, entries: [
    { id: 'panel', keywords: ['独角鲸'], content: '仅折叠区命中' },
    { id: 'body', keywords: ['书店'], content: '正文命中' },
  ] }];
  assert.deepEqual(worldbooks.matchTavernWorldbooks(books, messages).map(match => match.entry.id), ['body']);
});

test('失效分支摘要不会重新注入，计数重新包括失效摘要覆盖的对话', () => {
  const messages = [{ id: 'u1', role: 'user', content: '新的选择' }, { id: 'a1', role: 'assistant', content: reply('新的回应') }];
  const value = { enabled: true, summary: '旧分支事实', summaryValid: false, summarizedThroughMessageId: 'a1', autoSummarize: true, autoEveryMessages: 12 };
  const facts = story.readImmersiveMemoryFacts(messages, value);
  assert.equal(facts.summaryInjected, false);
  assert.equal(facts.pendingCount, 2);
  assert.equal(facts.pendingReplies, 1);
  assert.equal(facts.pendingPreview.includes('YCY'), false);
  assert.equal(memory.buildTavernMemorySummaryRequest('阿宁', messages, value).prompt.includes('旧分支事实'), false);
});

test('自动与手动朗读的共用文本准备只保留正文', () => {
  const speech = voice.prepareTavernSpeechText(reply('夜色落在窗上。「明天见。」'));
  assert.equal(speech.includes('YCY'), false);
  assert.equal(speech.includes('time'), false);
  assert.ok(speech.includes('明天见'));
});

test('剧情分数规范化，主角可交替发言，多行小剧场保持排版', () => {
  const raw = reply('正文。', { ...payload, affection: Infinity, desire: -20, group: Array.from({ length: 10 }, (_, index) => ({ name: index % 2 ? '阿宁' : '周晚', line: `第${index}句` })) });
  const view = story.parseImmersiveStory(raw, cast);
  assert.equal(view.status.affection, null);
  assert.equal(view.status.desire, 0);
  assert.equal(view.group.length, 10);
  assert.equal(view.sketch.includes('\n'), true);
  assert.equal(story.parseImmersiveStory(reply('正文。'), cast).status.affection, 0.14);
});

test('群聊设定允许的成员才出场，禁用成员和整体关闭都生效', () => {
  const config = { ...settings.defaultImmersiveGroupSettings('阿宁'), name: '午夜书店', maxLines: 3, members: [settings.createImmersiveGroupMember('阿宁'), { ...settings.createImmersiveGroupMember('周晚'), enabled: false }, { ...settings.createImmersiveGroupMember('许舟'), identity: '邻居', relation: '多年朋友', personality: '沉稳', speakingStyle: '短句' }] };
  const raw = reply('正文。', { ...payload, group: [{ name: '阿宁', line: '第一句' }, { name: '周晚', line: '不该出场' }, { name: '许舟', line: '我来了' }, { name: '陌生人', line: '不该出现' }] });
  const view = story.parseImmersiveStory(raw, { ...cast, groupSettings: config });
  assert.deepEqual(view.group.map(line => line.name), ['阿宁', '许舟']);
  assert.equal(view.groupTitle, '午夜书店');
  assert.equal(story.parseImmersiveStory(raw, { ...cast, groupSettings: { ...config, enabled: false } }).group.length, 0);
  const prompt = story.buildImmersiveStoryPrompt('阿宁', config);
  assert.ok(prompt.includes('多年朋友'));
  assert.ok(prompt.includes('短句'));
  assert.equal(prompt.includes('周晚'), false);
});

test('修改成员设置不重写历史群名和人物台词', () => {
  const raw = story.finalizeImmersiveReply(reply('正文。'), cast);
  const newConfig = { ...settings.defaultImmersiveGroupSettings('阿宁'), name: '新的群名', enabled: false, members: [] };
  const view = story.parseImmersiveStory(raw, { ...cast, groupSettings: newConfig, stored: true });
  assert.equal(view.groupTitle, '书店夜话');
  assert.deepEqual(view.group.map(line => line.name), ['阿宁', '周晚']);
  assert.equal(story.parseImmersiveStory(raw, { ...cast, playerName: '周晚', stored: true }).group.length, 2);
});

test('群聊设置按卡保存、清理脏数据，存储失败返回失败而不声称已保存', t => {
  const original = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  t.after(() => { if (original) globalThis.localStorage = original; else delete globalThis.localStorage; });
  const config = settings.defaultImmersiveGroupSettings('阿宁');
  config.name = '书店夜话';
  assert.ok(settings.saveImmersiveGroupSettings('a', '阿宁', config));
  assert.equal(settings.loadImmersiveGroupSettings('b', '其他人'), null);
  assert.equal(settings.loadImmersiveGroupSettings('a', '阿宁').name, '书店夜话');
  const normalized = settings.normalizeImmersiveGroupSettings({ name: '<b>群</b>', maxLines: 999, members: [{ name: '周晚', enabled: false }, { name: '周晚' }] }, '阿宁');
  assert.equal(normalized.maxLines, 24);
  assert.equal(normalized.members.length, 1);
  assert.equal(normalized.members[0].enabled, false);
  globalThis.localStorage.setItem = () => { throw new Error('full'); };
  assert.equal(settings.saveImmersiveGroupSettings('a', '阿宁', config), null);
});

test('真实请求入口投影历史、注入群聊设定并关闭硬件工具', async () => {
  const source = await readFile('src/components/tavern/TavernChatTab.tsx', 'utf8');
  const ast = ts.createSourceFile('TavernChatTab.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations = new Map();
  const walk = node => { if (ts.isVariableDeclaration(node)) declarations.set(node.name.getText(ast), node.initializer?.getText(ast)); ts.forEachChild(node, walk); };
  walk(ast);
  const instantiate = (name, scope) => {
    const code = ts.transpileModule(`const handler = ${declarations.get(name)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    return new Function(...Object.keys(scope), `${code}; return handler;`)(...Object.values(scope));
  };
  const budget = instantiate('buildBudgetedHistory', { isTavernModelHistoryMessage: memory.isTavernModelHistoryMessage, store: { getGenerationConfig: () => ({}) }, authorNoteState: {}, immersiveHistoryText: envelope.immersiveHistoryText, injectTavernAuthorNote: history => history, buildTavernContextWindow: args => ({ messages: args.messages }) });
  const requests = [];
  const config = { ...settings.defaultImmersiveGroupSettings('阿宁'), name: '书店夜话' };
  let hardware;
  let provider = 'custom';
  const generate = instantiate('generateSafeSceneReply', {
    activeCard: { id: 'card_1' },
    memoryState: null,
    resolveCardGenerationConfig: (cfg) => cfg,
    store: { getTavernModelConfig: () => ({ provider, model: 'fixture' }), getGenerationConfig: () => ({}), getEffectiveGenerationConfig: () => ({}) },
    loadTavernTextRules: () => [], applyTavernTextRules: text => ({ text }), buildSafeScenePrompt: () => '场景', buildSafeSceneMarkerSlots: () => undefined, resolveTavernDebugSystemPrompt: () => ({ prompt: '场景' }),
    loadTavernJailbreakConfig: jailbreak.loadTavernJailbreakConfig,
    getActivePresetNudgePrompts: jailbreak.getActivePresetNudgePrompts,
    expandTavernMacros: (text) => text, applyClientStopStrings, mergeCustomStoppingStrings, MAX_CLIENT_STOP_STRINGS,
    estimateTavernJailbreakReserveTokens: jailbreak.estimateTavernJailbreakReserveTokens,
    compileTavernJailbreakPayload: jailbreak.compileTavernJailbreakPayload,
    fitCompiledTavernRequest,
    processReplyWithJailbreakPreset: jailbreak.processReplyWithJailbreakPreset,
    stitchTavernJailbreakPrefill: jailbreak.stitchTavernJailbreakPrefill,
    buildImmersiveStoryPrompt: story.buildImmersiveStoryPrompt, buildImmersiveTailReminder: story.buildImmersiveTailReminder, immersiveHistoryText: envelope.immersiveHistoryText, buildBudgetedHistory: budget, llmConfig: {},
    LLMClient: class { constructor(_, options) { hardware = options.hardwareToolsEnabled; } async sendMessage(history, _, prompt) { requests.push({ history, prompt }); return { reply: reply('新正文。') }; } },
    DZMMApiClient: { async chatWithCard(options) { requests.push({ history: options.messages, prompt: options.systemPrompt }); return reply('新正文。'); } },
    stripThinkingArtifacts: sanitizer.stripThinkingArtifacts, sanitizeTavernVisibleContent: sanitizer.sanitizeTavernVisibleContent, finalizeImmersiveReply: story.finalizeImmersiveReply, transformImmersiveBody: envelope.transformImmersiveBody,
  });
  await generate({ name: '阿宁' }, [{ id: 'a', role: 'assistant', content: reply('旧正文。') }], [], new AbortController().signal, null, null, { immersive: { ...cast, groupSettings: config } });
  assert.equal(hardware, false);
  assert.equal(requests[0].history[0].content.includes('北城'), false);
  assert.ok(requests[0].prompt.includes('书店夜话'));
  assert.ok(requests[0].history.at(-1).content.includes(envelope.IMMERSIVE_START));
  provider = 'dzmm';
  const savedReply = await generate({ name: '阿宁' }, [{ id: 'a', role: 'assistant', content: reply('旧正文。') }], [], new AbortController().signal, null, null, { immersive: { ...cast, groupSettings: config, templateId: 'cultivation' } });
  assert.equal(requests[1].history[0].content, '旧正文。');
  assert.ok(requests[1].prompt.includes('书店夜话'));
  assert.doesNotMatch(JSON.stringify(requests[1]), /修仙|传音|修真消息|cultivation|templateId|站在柜台旁/);
  assert.equal(story.parseImmersiveStory(savedReply, { ...cast, stored: true }).body, '新正文。');
});

test('真实组件默认五栏收起，正文只出现一次、尊重字号且每条回复有独立的折叠标识', async () => {
  const result = await build({
    stdin: { contents: "import React from 'react'; import {renderToStaticMarkup} from 'react-dom/server'; import {ImmersiveStoryCard} from './src/components/tavern/ImmersiveStoryCard'; export const render = props => renderToStaticMarkup(React.createElement('div',null,React.createElement(ImmersiveStoryCard,props),React.createElement(ImmersiveStoryCard,props)));", resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent', loader: { '.css': 'empty' },
    banner: { js: `import {createRequire} from 'node:module'; const require = createRequire(${JSON.stringify(`${process.cwd()}/package.json`)});` },
  });
  const { render } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
  const props = { view: story.parseImmersiveStory(reply('她望着窗外。「明天见。」'), cast), memory: story.readImmersiveMemoryFacts([], {}), onPickMove() {}, fontSize: 20 };
  const html = render(props);
  assert.equal((html.match(/aria-expanded="false"/g) || []).length, 10);
  assert.equal(html.includes('aria-expanded="true"'), false);
  assert.equal((html.match(/她望着窗外。/g) || []).length, 2);
  assert.ok(html.includes('--story-font-size:20px'));
  const ids = [...html.matchAll(/aria-controls="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, 10);
  assert.equal(html.includes('YCY_IMMERSIVE'), false);
  const cultivation = render({ ...props, template: IMMERSIVE_TEMPLATES.cultivation });
  assert.match(cultivation, /玩家状态栏[\s\S]*传音[\s\S]*修真消息/);
  assert.match(cultivation, /--story-base:#0b1c19/);
  assert.equal((cultivation.match(/她望着窗外。/g) || []).length, 2);
});

test('正文编辑和文本规则不会删除或改写原剧情块', () => {
  const original = reply('旧正文。');
  const edited = envelope.transformImmersiveBody(original, () => '修改后的正文。「继续聊吧。」');
  const view = story.parseImmersiveStory(edited, cast);
  assert.equal(view.body, '修改后的正文。「继续聊吧。」');
  assert.equal(view.groupTitle, '书店夜话');
  assert.deepEqual(view.moves, payload.moves);
  assert.equal(view.status.affection, 0.14);
  assert.equal(voice.prepareTavernSpeechText(edited).includes('YCY'), false);
});

test('沉浸解析兼容代码围栏、字符串原始换行、尾逗号、大小写/空格/漏写结束标记与思考块内提及', () => {
  // 1. Markdown ```json 围栏 + 字符串内原始换行 + 尾逗号 + 小写带空格结束标记
  const fencedWithNewline = [
    '雨声敲打窗棂。「坐吧。」',
    '<<< YCY_IMMERSIVE >>>',
    '```json',
    '{',
    '  "time": "子夜",',
    '  "place": "旧书店",',
    '  "affection": "52.5%",',
    '  "desire": "18/100",',
    '  "mood": "克制",',
    '  "inner": "想留住对方",',
    '  "sketch": "门外雨势渐大。',
    '周晚：「灯还亮着。」",',
    '  "group": [{"speaker": "阿宁", "text": "先喝口热茶。"}],',
    '  "moves": [{"text": "我接过茶杯。"}, "我坐到窗边。",],',
    '}',
    '```',
    '<<< end_ycy_immersive >>>',
  ].join('\n');
  const view1 = story.parseImmersiveStory(sanitizer.sanitizeTavernVisibleContent(fencedWithNewline, false), { ...cast, protagonist: '阿宁·旧书店店主' });
  assert.equal(view1.structured, true);
  assert.equal(view1.body, '雨声敲打窗棂。「坐吧。」');
  assert.equal(view1.status.place, '旧书店');
  assert.equal(view1.status.affection, 52.5);
  assert.equal(view1.status.desire, 18);
  assert.equal(view1.sketch.includes('\n'), true);
  assert.deepEqual(view1.group, [{ name: '阿宁', line: '先喝口热茶。' }]);
  assert.deepEqual(view1.moves, ['我接过茶杯。', '我坐到窗边。']);

  // 2. 漏写 <<<END_YCY_IMMERSIVE>>> 但 JSON 括号已完整闭合，且兼容两尖括号
  const missingEnd = '她轻轻合上书。\n<<YCY_IMMERSIVE>>\n{"time":"黄昏","place":"柜台","mood":"平静","inner":"再等一会"}';
  const view2 = story.parseImmersiveStory(sanitizer.sanitizeTavernVisibleContent(missingEnd, false), cast);
  assert.equal(view2.structured, true);
  assert.equal(view2.body, '她轻轻合上书。');
  assert.equal(view2.status.time, '黄昏');

  // 3. 完整 JSON 后紧跟未输出完的结束标记残片，流式与终态都不泄露
  const partialEnd = '她推开门。\n<<<YCY_IMMERSIVE>>>\n{"time":"清晨"}\n<<<END_YCY_';
  assert.equal(story.immersiveStreamingText(sanitizer.sanitizeTavernVisibleContent(partialEnd, true)), '她推开门。');
  assert.equal(story.parseImmersiveStory(partialEnd, cast).body, '她推开门。');
  assert.equal(story.parseImmersiveStory(partialEnd, cast).structured, true);

  // 4. <thinking> 思考块内提及 <<<YCY_IMMERSIVE>>> 不得吞掉正文与尾部真正的数据块
  const withThinkingMention = [
    '<thinking>',
    '系统提示要求在结尾追加 <<<YCY_IMMERSIVE>>> JSON 块。',
    '</thinking>',
    '她望向你，语气放软。「明天见。」',
    reply('', { ...payload, place: '门廊' }),
  ].join('\n');
  const cleanedThinking = sanitizer.sanitizeTavernVisibleContent(withThinkingMention, false);
  const viewThinking = story.parseImmersiveStory(cleanedThinking, cast);
  assert.equal(viewThinking.structured, true);
  assert.equal(viewThinking.body, '她望向你，语气放软。「明天见。」');
  assert.equal(viewThinking.status.place, '门廊');

  // 5. 正文先出现孤立标记，后方才是真正的数据块时，保留正文并成功解析
  const strayStart = '注意这里不要输出 <<<YCY_IMMERSIVE>>> 标签。\n她微笑点头。\n<<<YCY_IMMERSIVE>>>\n{"time":"午后","place":"后院"}\n<<<END_YCY_IMMERSIVE>>>';
  const viewStray = story.parseImmersiveStory(strayStart, cast);
  assert.equal(viewStray.structured, true);
  assert.equal(viewStray.status.place, '后院');
  assert.ok(viewStray.body.includes('她微笑点头。'));
});

test('沉浸兜底抢救支持无标记尾随 JSON 与误模仿【本轮剧情状态】，不误伤普通 JSON 聊天', () => {
  const bareFenced = [
    '灯火摇曳。「你想听哪个故事？」',
    '```json',
    '{"time":"雨夜","place":"旧书店","outfit":"米色针织衫","mood":"温和","inner":"有些期待","affection":66,"moves":["我想听关于钥匙的故事"]}',
    '```',
  ].join('\n');
  const finalized1 = story.finalizeImmersiveReply(bareFenced, cast);
  const view1 = story.parseImmersiveStory(finalized1, cast);
  assert.equal(view1.structured, true);
  assert.equal(view1.body, '灯火摇曳。「你想听哪个故事？」');
  assert.equal(view1.status.affection, 66);
  assert.equal(view1.moves[0], '我想听关于钥匙的故事');

  const echoedHistoryStatus = [
    '她把伞收进门后。',
    '【本轮剧情状态】',
    'time: 深夜',
    'place: 旧书店',
    'mood: 放松',
    'affection（虚构剧情数值）: 48.5',
  ].join('\n');
  const finalized2 = story.finalizeImmersiveReply(echoedHistoryStatus, cast);
  const view2 = story.parseImmersiveStory(finalized2, cast);
  assert.equal(view2.structured, true);
  assert.equal(view2.body, '她把伞收进门后。');
  assert.equal(view2.status.place, '旧书店');
  assert.equal(view2.status.affection, 48.5);
  assert.equal(view2.body.includes('本轮剧情状态'), false);

  // 普通技术问答里的 JSON 不满足沉浸签名，不得误吞
  const normalCodeReply = '配置示例如下：\n```json\n{"host":"127.0.0.1","port":8080,"debug":true}\n```';
  assert.equal(story.finalizeImmersiveReply(normalCodeReply, cast), normalCodeReply);
});

test('破甲预设开启时 tailReminder 稳居历史与 @D0 之后、Assistant Prefill 之前并兼容所有后处理模式', () => {
  const reminder = story.buildImmersiveTailReminder('阿宁');
  const history = [
    { id: 'a1', role: 'assistant', content: '欢迎光临。' },
    { id: 'u1', role: 'user', content: '我坐下了。', images: ['data:image/png;base64,abc'] },
  ];

  // 1. 未启用破甲：合并进末尾 user，不破坏图片附件、不产生连续 user
  const off = jailbreak.compileTavernJailbreakPayload({
    systemPrompt: '系统',
    messages: history,
    config: { enabled: false },
    tailReminder: reminder,
  });
  assert.equal(off.messages.length, 2);
  assert.equal(off.messages[1].role, 'user');
  assert.deepEqual(off.messages[1].images, ['data:image/png;base64,abc']);
  assert.ok(off.messages[1].content.includes('【沉浸剧情排版提醒】'));
  assert.ok(off.messages[1].content.includes(envelope.IMMERSIVE_START));
  // 不修改原历史对象
  assert.equal(history[1].content, '我坐下了。');

  // 2. 启用 SillyTavern 混排破甲 + @D0 + Prefill（strict 与 single_user 模式）
  for (const postProcessing of ['none', 'strict', 'single_user']) {
    const compiled = jailbreak.compileTavernJailbreakPayload({
      systemPrompt: '系统',
      messages: history,
      tailReminder: reminder,
      config: {
        enabled: true,
        activePresetId: 'p1',
        presets: [{
          id: 'p1',
          name: '混排测试',
          postProcessing,
          entries: [
            { id: 'm1', marker: 'char_card', enabled: true },
            { id: 'm2', marker: 'chat_history', enabled: true },
            { id: 'e_d0', name: 'D0', enabled: true, role: 'system', position: 'in_chat', depth: 0, order: 100, content: 'D0_JAILBREAK_RULE' },
            { id: 'e_pf', name: 'Prefill', enabled: true, role: 'assistant', position: 'prefill', depth: 0, order: 100, content: 'PREFILL_START' },
          ],
        }],
      },
      markerSlots: { char_card: '人设', extra_system: story.buildImmersiveStoryPrompt('阿宁') },
    });
    assert.equal(compiled.messages.at(-1).role, 'assistant', `${postProcessing}: prefill stays last`);
    assert.equal(compiled.messages.at(-1).content, 'PREFILL_START');
    const beforePrefill = compiled.messages.slice(0, -1);
    const tailMsg = beforePrefill.at(-1);
    assert.equal(tailMsg.role, 'user', `${postProcessing}: tail reminder uses user role right before prefill`);
    assert.ok(tailMsg.content.includes(envelope.IMMERSIVE_START), `${postProcessing}: tail reminder present`);
    if (postProcessing === 'single_user') {
      assert.equal(compiled.systemPrompt, '');
      assert.equal(beforePrefill.length, 1);
      assert.ok(tailMsg.content.indexOf('D0_JAILBREAK_RULE') < tailMsg.content.indexOf('【沉浸剧情排版提醒】'));
    }
    if (postProcessing === 'strict') {
      for (let i = 1; i < compiled.messages.length; i++) {
        assert.notEqual(compiled.messages[i].role, compiled.messages[i - 1].role, 'strict alternation preserved');
      }
    }
  }
});
