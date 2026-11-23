import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { indexedDB } from 'fake-indexeddb';
const load = async path => {
  const result = await build({ entryPoints: [path], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const games = await load('src/core/tavern/storyInteractions.ts');
const branch = await load('src/core/tavern/tavernBranchMemory.ts');
const audio = await load('src/core/tavern/sceneAudio.ts');
const messages = [{ id: 'intro', role: 'assistant', content: '你好。' }, { id: 'event', role: 'user', content: '一起去车站。' }];
const baseResult = { id: 'game1', kind: 'memory', cue: '记住暗号', success: true, score: 100, errors: 0, elapsedMs: 6000, createdAt: 123456, sourceMessageId: 'event' };

test('记忆游戏观察时不接受输入，正确复现后才完成且结果不能重复计分', () => {
  let state = games.createStoryGame('memory', 1000, () => 0.5);
  assert.equal(games.advanceStoryGame(state, { type: 'symbol', value: 2 }, 1100), state);
  assert.equal(games.finishStoryGame(state, '', 'event', 1100), null);
  state = games.advanceStoryGame(state, { type: 'observed' }, 5000);
  for (const value of state.sequence) state = games.advanceStoryGame(state, { type: 'symbol', value }, 5500);
  assert.equal(state.done, true); assert.equal(state.success, true);
  assert.equal(games.finishStoryGame(state, '暗号', 'event', 6000, 10000).score, 100);
  assert.equal(games.advanceStoryGame(state, { type: 'replay' }, 6500), state);
});
test('记忆失误与重看消耗机会，三次后失败，非法按键不计成绩', () => {
  let state = games.createStoryGame('memory', 0, () => 0);
  state = games.advanceStoryGame(state, { type: 'observed' }, 100);
  assert.equal(games.advanceStoryGame(state, { type: 'symbol', value: 90 }, 200), state);
  for (let at = 0; at < 3; at++) {
    state = games.advanceStoryGame(state, { type: 'observed' }, 200);
    state = games.advanceStoryGame(state, { type: at === 1 ? 'replay' : 'symbol', value: 1 }, 300);
  }
  assert.equal(state.errors, 3); assert.equal(state.done, true); assert.equal(state.success, false);
});
test('时机判定使用实际点击时间，连点冷却不会重复结算', () => {
  let state = games.createStoryGame('timing', 0, () => 0);
  state = games.advanceStoryGame(state, { type: 'capture' }, 500);
  assert.equal(state.errors, 0); assert.equal(state.captures.length, 1);
  assert.equal(games.advanceStoryGame(state, { type: 'capture' }, 501), state);
  state = games.advanceStoryGame(state, { type: 'capture' }, 1900);
  state = games.advanceStoryGame(state, { type: 'capture' }, 2900);
  assert.equal(state.done, true); assert.equal(state.success, true);
  assert.equal(games.finishStoryGame(state, '', 'event', 3000).score, 100);
  assert.equal(games.storyTimingPosition(100, 100), 0);
  assert.equal(games.storyTimingPosition(100, 1300), 100);
  assert.equal(games.storyTimingPosition(100, 2500), 0);
});
test('时机挑战三次偏离后失败，不允许第四次补分', () => {
  let state = games.createStoryGame('timing', 0, () => 0);
  for (const now of [0, 2400, 4800]) state = games.advanceStoryGame(state, { type: 'capture' }, now);
  assert.equal(state.done, true); assert.equal(state.success, false); assert.equal(state.errors, 3);
  assert.equal(games.advanceStoryGame(state, { type: 'capture' }, 5300), state);
});
test('排序需要完整提交，撤回不计失误，错误提交会重排机会', () => {
  let state = games.createStoryGame('order', 0, () => 0.999);
  assert.notDeepEqual(state.options, [0, 1, 2, 3]);
  assert.equal(games.advanceStoryGame(state, { type: 'submit' }, 10), state);
  state = games.advanceStoryGame(state, { type: 'clue', value: 1 }, 10);
  assert.equal(games.advanceStoryGame(state, { type: 'clue', value: 1 }, 20), state);
  state = games.advanceStoryGame(state, { type: 'undo' }, 30);
  assert.deepEqual(state.order, []); assert.equal(state.errors, 0);
  for (const value of [1, 0, 2, 3]) state = games.advanceStoryGame(state, { type: 'clue', value }, 40);
  state = games.advanceStoryGame(state, { type: 'submit' }, 50);
  assert.equal(state.errors, 1); assert.equal(state.done, false);
  for (const value of [0, 1, 2, 3]) state = games.advanceStoryGame(state, { type: 'clue', value }, 60);
  state = games.advanceStoryGame(state, { type: 'submit' }, 70);
  assert.equal(state.done, true); assert.equal(state.success, true);
  assert.equal(games.finishStoryGame(state, '', 'event', 1000).score, 85);
});
test('成绩、回忆规范化抵御损坏数据，限长、去重并且不修改原对象', () => {
  const raw = { results: [baseResult, baseResult, { ...baseResult, id: 'bad', kind: 'unknown' }], memories: [{ id: 'memo', sourceMessageId: 'intro', title: '约定', excerpt: '你好。', createdAt: 0 }] };
  const clean = games.normalizeStoryPlayState(raw);
  assert.equal(clean.results.length, 1); assert.equal(raw.results.length, 3);
  const capped = games.normalizeStoryPlayState({ results: Array.from({ length: 40 }, (_, at) => ({ ...baseResult, id: `g${at}`, score: 999, cue: '字'.repeat(500) })) });
  assert.equal(capped.results.length, 30); assert.equal(capped.results[0].score, 100); assert.equal(capped.results[0].cue.length, 240);
});
test('成绩及回忆随分支、存档往返，开启新对话不会继承旧成绩', () => {
  let library = branch.migrateLegacyBranchMemory({}, messages);
  const play = { results: [baseResult], memories: [{ id: 'memo', sourceMessageId: 'intro', title: '初次见面', excerpt: '你好。', createdAt: 123 }] };
  library = branch.setActiveStoryPlay(library, play);
  const restored = branch.normalizeBranchLibrary(JSON.parse(JSON.stringify(library)));
  assert.deepEqual(branch.activeBranchSession(restored).storyPlay, play);
  const forked = branch.forkBranchSession(library, messages);
  assert.deepEqual(branch.activeBranchSession(forked).storyPlay, play);
  assert.notEqual(branch.activeBranchSession(forked).storyPlay.results, play.results);
  const snapshot = branch.normalizeArchiveBranchMemory(JSON.parse(JSON.stringify(branch.archiveBranchSnapshot(library, messages))));
  const restoredArchive = branch.restoreBranchSnapshot(branch.startFreshBranchSession(library), snapshot, messages);
  assert.deepEqual(branch.activeBranchSession(restoredArchive).storyPlay, play);
  assert.equal(branch.activeBranchSession(branch.startFreshBranchSession(library)).storyPlay, undefined);
});
test('删除来源消息会清理对应成绩；回退到继续剧情之前可重新带入', () => {
  let play = games.markStoryGameContinued({ results: [baseResult], memories: [] }, 'game1', 'continued');
  assert.equal(play.results[0].continuedMessageId, 'continued');
  assert.equal(games.reconcileStoryPlayState(play, new Set(['event'])).results[0].continuedMessageId, undefined);
  const library = branch.setActiveStoryPlay(branch.migrateLegacyBranchMemory({}, messages), play);
  const fork = branch.forkBranchSession(library, messages.slice(0, 1));
  assert.equal(branch.activeBranchSession(fork).storyPlay.results.length, 0);
  assert.equal(games.reconcileStoryPlayState(play, new Set()).results.length, 0);
});
test('导入会话的长消息编号在成绩、回忆、继续剧情和存档往返中保持完整', () => {
  const sourceId = 'a'.repeat(200), continuedId = 'b'.repeat(200);
  const history = [{ id: sourceId, role: 'assistant', content: '原文。' }, { id: continuedId, role: 'user', content: '互动成绩。' }];
  const play = games.normalizeStoryPlayState({ results: [{ ...baseResult, sourceMessageId: sourceId, continuedMessageId: continuedId }], memories: [{ id: 'memo', title: '旧档案', sourceMessageId: sourceId, excerpt: '原文。', createdAt: 1 }] });
  const reconciled = games.reconcileStoryPlayState(play, new Set(history.map(message => message.id)));
  assert.equal(reconciled.results.length, 1); assert.equal(reconciled.memories.length, 1);
  assert.equal(reconciled.results[0].continuedMessageId, continuedId);
  const library = branch.setActiveStoryPlay(branch.migrateLegacyBranchMemory({}, history), reconciled);
  const snapshot = branch.normalizeArchiveBranchMemory(JSON.parse(JSON.stringify(branch.archiveBranchSnapshot(library, history))));
  assert.equal(snapshot.storyPlay.results[0].sourceMessageId, sourceId);
  assert.equal(snapshot.storyPlay.memories[0].sourceMessageId, sourceId);
});
test('重复保存同一成绩只保留一条，剧情事件包含程序实际分数', () => {
  let play = games.addStoryGameResult({ results: [], memories: [] }, baseResult);
  play = games.addStoryGameResult(play, baseResult);
  assert.equal(play.results.length, 1);
  const event = games.storyGameEventText(baseResult);
  assert.match(event, /100\/100/); assert.match(event, /6\.0 秒/); assert.match(event, /失误 0 次/);
  assert.equal(games.isStoryInteractionTurn([{ role: 'user', content: event }, { role: 'assistant', content: '你通过了。' }]), true);
  assert.equal(games.isStoryInteractionTurn([{ role: 'user', content: event }, { role: 'user', content: '换个话题' }]), false);
});

test('本地音乐播放会压低朗读期间音量并释放旧音轨；停止能取消尚未完成的播放', async () => {
  const oldAudio = globalThis.Audio;
  const oldCreate = URL.createObjectURL, oldRevoke = URL.revokeObjectURL;
  const tracks = [], revoked = [], states = [];
  let pending = false;
  globalThis.Audio = class {
    constructor(src) { this.src = src; this.paused = false; tracks.push(this); }
    play() { return pending ? new Promise(resolve => { this.finishPlay = resolve; }) : Promise.resolve(); }
    pause() { this.paused = true; }
    removeAttribute() {}
  };
  URL.createObjectURL = () => `blob:fixture-${tracks.length}`;
  URL.revokeObjectURL = value => revoked.push(value);
  try {
    const player = new audio.SceneAudioPlayer(value => states.push(value), () => {});
    const music = { cardId: 'alice', name: 'test.mp3', blob: new Blob(['audio']) };
    await player.play({ sound: 'music', volume: 0.5 }, music);
    assert.equal(tracks[0].volume, 0.5);
    player.setSpeaking(true); assert.equal(tracks[0].volume, 0.1);
    player.setVolume(0); assert.equal(tracks[0].volume, 0);
    player.setSpeaking(false); player.setVolume(0.5); assert.equal(tracks[0].volume, 0.5);
    player.stop(); assert.equal(tracks[0].paused, true); assert.equal(revoked.length, 1);
    pending = true;
    const playing = player.play({ sound: 'music', volume: 0.2 }, music);
    player.stop(); tracks[1].finishPlay(); await playing;
    assert.equal(states.at(-1), false); assert.equal(tracks[1].paused, true); assert.equal(revoked.length, 2);
    await assert.rejects(player.play({ sound: 'music', volume: 0.2 }, null));
    assert.equal(states.at(-1), false);
  } finally { globalThis.Audio = oldAudio; URL.createObjectURL = oldCreate; URL.revokeObjectURL = oldRevoke; }
});
test('场景音量限制与语音压低音量，默认音量保守且不接受异常值', () => {
  assert.deepEqual(audio.normalizeSceneAudioSettings({ sound: 'toString', volume: NaN }), { sound: 'rain', volume: 0.25 });
  assert.equal(audio.sceneAudioVolume(1, true), 0.2);
  assert.equal(audio.sceneAudioVolume(0, true), 0);
  assert.equal(audio.sceneAudioVolume(99, false), 1);
  assert.equal(audio.validateSceneMusicFile({ size: 1, type: 'text/html', name: 'song.mp3' }), '请选择 MP3、M4A、WAV 等音频文件。');
  assert.equal(audio.validateSceneMusicFile({ size: 100, type: '', name: 'song.MP3' }), null);
  assert.ok(audio.validateSceneMusicFile({ size: 11 * 1024 * 1024, type: 'audio/mpeg', name: 'song.mp3' }));
});
test('本地音乐按角色分开保存在 IndexedDB，拒绝文件不覆盖原曲', async () => {
  const previous = globalThis.indexedDB; globalThis.indexedDB = indexedDB;
  try {
    const file = new File(['audio bytes'], 'rain.mp3', { type: 'audio/mpeg' });
    await audio.saveSceneMusic('alice', file);
    const track = await audio.loadSceneMusic('alice');
    assert.equal(track.name, 'rain.mp3'); assert.equal(await track.blob.text(), 'audio bytes');
    assert.equal(await audio.loadSceneMusic('bob'), null);
    await assert.rejects(audio.saveSceneMusic('alice', new File(['x'], 'bad.html', { type: 'text/html' })));
    assert.equal((await audio.loadSceneMusic('alice')).name, 'rain.mp3');
  } finally { globalThis.indexedDB = previous; }
});
