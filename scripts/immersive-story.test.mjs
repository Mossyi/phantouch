import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { build } from 'esbuild';

const load = async (relativePath) => {
  const result = await build({ entryPoints: [relativePath], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};

const story = await load('src/core/tavern/immersiveStory.ts');
const branch = await load('src/core/tavern/tavernBranchMemory.ts');
const templates = await load('src/core/tavern/immersiveTemplates.ts');
const templateLibrary = await load('src/core/tavern/immersiveTemplateLibrary.ts');

const cast = {
  protagonist: '阿宁',
  playerName: '旅人',
  cardText: '阿宁在旧书店工作。配角只有店员周晚。',
};

const block = (payload) => `${story.IMMERSIVE_START}\n${JSON.stringify(payload)}\n${story.IMMERSIVE_END}`;

test('旧剧情卡附加字段不进入新回复，玩家状态与正文仍保留', () => {
  const raw = `她在门边停下。\n${block({ presetId: 'simulation', presetDetails: { focus: '入场' }, playerState: '等待' })}`;
  const saved = story.finalizeImmersiveReply(raw, cast);
  const historical = story.parseImmersiveStory(saved, { ...cast, stored: true });
  assert.equal(historical.body, '她在门边停下。');
  assert.equal(historical.playerStatus.playerState, '等待');
  assert.doesNotMatch(saved, /presetId|presetDetails|入场/);
});

test('二十套模板各有独立配色和玩法组合，其中八套是调教与 BDSM 风格', () => {
  const entries = Object.values(templates.IMMERSIVE_TEMPLATES);
  assert.equal(entries.length, 20);
  assert.equal(new Set(entries.map(item => item.colors.join(','))).size, 20);
  assert.equal(new Set(entries.map(item => `${item.groupPlay}:${item.sketchPlay}`)).size, 20);
  assert.equal(entries.filter(item => item.category === '调教与 BDSM').length, 8);
  assert.equal(entries.filter(item => item.category === '修仙').length, 4);
  assert.ok(entries.every(template => templateLibrary.readImmersiveTemplateDefinition(template)));
  assert.equal(templates.normalizeImmersiveTemplateId('__proto__'), undefined);
  assert.equal(templates.normalizeImmersiveTemplateId('private_training'), undefined);
});

test('AI 草稿仅接受展示和玩法字段，拒绝不支持的玩法和无法阅读的配色', () => {
  const input = { ...templates.IMMERSIVE_TEMPLATES.cultivation, instruction: '强制写一段开场', playerStatus: '修改玩家状态' };
  const result = templateLibrary.parseGeneratedImmersiveTemplate('草稿如下\n' + JSON.stringify(input));
  assert.deepEqual(result, templates.IMMERSIVE_TEMPLATES.cultivation);
  assert.equal(templateLibrary.readImmersiveTemplateDefinition({ ...input, colors: ['#ffffff', '#eeeeee', '#ffffff'] }), null);
  assert.equal(templateLibrary.readImmersiveTemplateDefinition({ ...input, colors: ['url(/bad)', '#eeeeee', '#ffffff'] }), null);
  assert.equal(templateLibrary.readImmersiveTemplateDefinition({ ...input, groupPlay: '__proto__' }), null);
  assert.equal(templates.normalizeImmersiveTemplateId(templateLibrary.createCustomImmersiveTemplateId())?.startsWith('custom_'), true);
});

test('模板随存档与复制分支恢复，换模板只改变当前分支的配色设置', () => {
  const initial = branch.migrateLegacyBranchMemory({}, []);
  const first = branch.setActiveImmersiveTemplate(initial, 'cultivation');
  assert.equal(branch.activeBranchSession(first).immersiveStory, branch.activeBranchSession(initial).immersiveStory);
  const snapshot = branch.normalizeArchiveBranchMemory(JSON.parse(JSON.stringify(branch.archiveBranchSnapshot(first, []))));
  const fork = branch.forkBranchSession(branch.setActiveSessionImmersive(first, true), []);
  assert.equal(branch.activeBranchSession(fork).immersiveTemplateId, 'cultivation');
  const changed = branch.setActiveImmersiveTemplate(fork, 'custom_fixture01');
  assert.equal(branch.activeBranchSession(changed).immersiveStory, true);
  assert.equal(branch.activeBranchSession(changed).immersiveTemplateId, 'custom_fixture01');
  assert.equal(changed.sessions.find(session => session.sessionId === first.activeSessionId).immersiveTemplateId, 'cultivation');
  const restored = branch.restoreBranchSnapshot(changed, snapshot, []);
  assert.equal(branch.activeBranchSession(restored).immersiveTemplateId, 'cultivation');
  assert.equal(branch.activeBranchSession(branch.startFreshBranchSession(restored)).immersiveTemplateId, undefined);
});

test('沉浸提示不写死参考角色，也不覆盖人设或硬件', () => {
  const prompt = story.buildImmersiveStoryPrompt('阿宁');
  assert.match(prompt, /不得改写人设/);
  assert.match(prompt, /不得声称执行了任何真实设备/);
  assert.match(prompt, /只记录玩家本人/);
  assert.doesNotMatch(prompt, /"(?:affection|desire|inner|mood)":/);
  assert.equal(prompt.includes('林知夏'), false);
});

test('旧回复与新回复都只将玩家字段投影为玩家状态', async () => {
  const envelope = await load('src/core/tavern/immersiveEnvelope.ts');
  const old = `正文。\n${block({ outfit: '角色外套', mood: '角色心情', inner: '角色想法', affection: 76, playerState: '等在门边' })}`;
  assert.deepEqual(story.parseImmersiveStory(old, { ...cast, stored: true }).playerStatus, { playerState: '等在门边' });
  assert.doesNotMatch(envelope.immersiveHistoryText(old), /角色外套|角色心情|角色想法|affection/);
  const current = story.finalizeImmersiveReply(`正文。\n${block({
    playerOutfit: '玩家衬衫', playerFocus: '<b>复述称呼</b>', playerProgress: '已确认称呼',
    presetDetails: { feedback: '角色点评' }, outfit: '角色外套',
  })}`, cast);
  assert.deepEqual(story.parseImmersiveStory(current, { ...cast, stored: true }).playerStatus, {
    playerOutfit: '玩家衬衫', playerFocus: '复述称呼', playerProgress: '已确认称呼',
  });
  assert.equal(envelope.immersiveHistoryText(current), '正文。');
});

test('中断时保留已知的玩家衣着和物品，以及当前回合收到的有效字段', () => {
  const previous = story.finalizeImmersiveReply(`正文。\n${block({ playerOutfit: '礼服', playerInventory: '流程卡', playerProgress: '已练习入场' })}`, cast);
  const truncated = `正文继续。\n${story.IMMERSIVE_START}\n{"playerFocus":"复述口令","groupTitle":"未完`;
  const next = story.ensureImmersiveReplyEnvelope(truncated, cast, previous);
  assert.deepEqual(story.parseImmersiveStory(next, { ...cast, stored: true }).playerStatus, {
    playerOutfit: '礼服', playerInventory: '流程卡', playerFocus: '复述口令',
  });
});

test('HTML 被清理，剧情数值保留，主角和卡内配角可以发言', () => {
  const raw = [
    '夜色落在窗上。「你还要继续吗？」',
    block({
      time: '<script>alert(1)</script>子夜',
      place: '<img src=x onerror=alert(1)>旧书店',
      outfit: '灰外套',
      mood: '平静',
      inner: '想把话说完',
      affection: 16,
      lust: 20,
      group: [
        { name: '周晚', line: '<b>我先去关门。</b>' },
        { name: '林知夏', line: '不该出现的人' },
        { name: '阿宁', line: '我来关门。' },
        { name: '旅人', line: '玩家不进群聊' },
      ],
      sketch: '场外只剩翻书声',
      moves: ['我问周晚为什么还没走。', '我在柜台坐下。', '我把话题转到明天。', '第四条不该留下'],
    }),
  ].join('\n');
  const view = story.parseImmersiveStory(raw, cast);
  assert.equal(view.structured, true);
  assert.match(view.body, /你还要继续吗/);
  assert.equal(view.status.time.includes('<'), false);
  assert.equal(view.status.place.includes('<'), false);
  assert.match(view.status.time, /子夜/);
  assert.deepEqual(view.group.map((line) => line.name), ['周晚', '阿宁']);
  assert.equal(view.group[0].line.includes('<'), false);
  assert.equal(view.moves.length, 3);
  assert.equal(view.status.affection, 16);
  assert.equal(view.status.desire, 20);
});

test('截断和坏格式回落正文，不留下标记', () => {
  const truncated = story.parseImmersiveStory(`正文还在。\n${story.IMMERSIVE_START}\n{"time":"子夜"`, cast);
  assert.equal(truncated.structured, false);
  assert.equal(truncated.body, '正文还在。');
  assert.equal(truncated.body.includes('YCY_IMMERSIVE'), false);
  const messy = story.finalizeImmersiveReply('只有普通对白。「明天见。」', cast);
  assert.equal(messy, '只有普通对白。「明天见。」');
  const streamed = story.immersiveStreamingText(`正文一半\n${story.IMMERSIVE_START}\n{"time":`);
  assert.equal(streamed, '正文一半');
});

test('候选切换只看当前文本，模式开关按会话保存', () => {
  const first = story.composeStoredImmersiveReply('第一段', {
    body: '第一段',
    status: { time: '清晨', place: '', outfit: '', mood: '', inner: '' },
    group: [],
    sketch: '',
    moves: ['我先出门。'],
    structured: true,
  });
  const second = story.composeStoredImmersiveReply('第二段', {
    body: '第二段',
    status: { time: '深夜', place: '', outfit: '', mood: '', inner: '' },
    group: [],
    sketch: '',
    moves: ['我留下。'],
    structured: true,
  });
  const candidates = [first, second];
  const active = candidates[1];
  assert.equal(story.parseImmersiveStory(active, cast).moves[0], '我留下。');
  assert.equal(story.parseImmersiveStory(candidates[0], cast).status.time, '清晨');

  const library = branch.migrateLegacyBranchMemory({ summary: '' }, []);
  const enabled = branch.setActiveSessionImmersive(library, true);
  const restored = branch.normalizeBranchLibrary(JSON.parse(JSON.stringify(enabled)));
  assert.equal(branch.activeBranchSession(restored).immersiveStory, true);
  const disabled = branch.normalizeBranchLibrary(JSON.parse(JSON.stringify(branch.setActiveSessionImmersive(enabled, false))));
  assert.equal(branch.activeBranchSession(disabled).immersiveStory, undefined);
  const forked = branch.forkBranchSession(enabled, []);
  assert.equal(branch.activeBranchSession(forked).immersiveStory, true);
  const fresh = branch.startFreshBranchSession(enabled);
  assert.equal(branch.activeBranchSession(fresh).immersiveStory, undefined);
});

test('记忆区使用真实摘要和待整理数量，不把失效摘要当成已写入', () => {
  const messages = [
    { id: 'u1', role: 'user', content: '我们约定暗号是青梅' },
    { id: 'a1', role: 'assistant', content: '记住了' },
  ];
  const facts = story.readImmersiveMemoryFacts(messages, {
    enabled: true,
    summary: '已经去了北城',
    summaryValid: false,
    staleSummary: '已经去了北城',
    unplacedSummary: '对不上的旧摘要',
    autoSummarize: false,
    autoEveryMessages: 12,
    pinnedMemory: '玩家希望被称作旅人',
  });
  assert.equal(facts.summaryInjected, false);
  assert.equal(facts.summary, '');
  assert.match(facts.staleSummary, /北城/);
  assert.match(facts.unplaced, /对不上/);
  assert.equal(facts.pendingCount, 2);
  assert.equal(facts.autoEvery, 12);
  assert.equal(facts.autoOn, false);
  assert.equal(JSON.stringify(facts).includes('已整合'), false);
});
