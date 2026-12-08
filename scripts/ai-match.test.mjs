import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { existsSync,readFileSync } from 'node:fs';
const round3Modules=['src/core/tavern/signInCodeEngine','src/core/tavern/tavernChatRepository','src/core/tavern/tavernData','src/core/tavern/tavernLargeStorage','src/core/match/matchBranchActions','src/components/match/useMatchReplies','src/core/match/matchProfileTransfer','src/core/match/matchBranches','src/core/match/matchMoments','src/core/match/matchAuxiliary','src/core/match/matchSocial','src/core/match/matchGroupRooms','src/core/match/matchLetters','src/core/match/matchRoomAssociations','src/core/match/matchSecrets','src/core/match/matchDates','src/core/match/matchRoomTransfer','src/core/match/matchSpeechQueue','src/core/match/matchPresentation','src/core/match/matchTemplates','src/core/match/matchRecapModel','src/core/match/matchRecap','src/core/match/matchBondWall','src/core/match/matchBookmarks','src/core/match/matchOpeners','src/core/match/matchGroupSearch','src/core/match/matchSpeechVoice','src/core/match/matchDailyQuests','src/core/match/matchBook','src/core/match/matchQuiz','src/core/match/matchStrip','src/core/match/matchNavigation'];
const round3Exports=round3Modules.filter(f=>existsSync(f+'.ts')).map(f=>'export * from '+JSON.stringify('./'+f)+';').join('\n');
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const bundle = await build({
  stdin: {
    contents: "export * from './src/core/match/matchProfiles'; export * from './src/core/match/matchRooms'; export {parseMatchModelObject,draftMatchCustomProfile} from './src/core/match/matchGeneration';".replace(existsSync('src/core/match/matchMoments.ts')?'__never__':'parseMatchModelObject,','') + '\n' + round3Exports,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent',
});
const cjs = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(
  createRequire(resolve('package.json')), cjs, cjs.exports,
);
const api = cjs.exports;

test('匹配池提供 200 个不同的成年 AI 角色、两种性别与六类聊天风格', () => {
  assert.equal(api.MATCH_PROFILES.length, 200);
  assert.equal(new Set(api.MATCH_PROFILES.map(item => item.id)).size, 200);
  for (const [gender, count] of [['男', 100], ['女', 100]]) {
    assert.equal(api.MATCH_PROFILES.filter(item => item.gender === gender).length, count);
  }
  assert.equal(new Set(api.MATCH_PROFILES.map(item => item.style)).size, 6);
  for (const profile of api.MATCH_PROFILES) {
    assert.ok(profile.age >= 18, profile.name);
    assert.equal(api.createMatchRoom(profile).messages[0].content, profile.opener, profile.name);
  }
  assert.equal(new Set(api.MATCH_PROFILES.flatMap(profile => profile.sampleReplies)).size, 400);
  assert.ok(api.MATCH_PROFILES.some(profile => profile.opener === '我想操你'));
  assert.ok(api.MATCH_PROFILES.some(profile => profile.opener.includes('想被怎么调教')));
  assert.ok(api.MATCH_PROFILES.every(profile => !/管你|被管|管我/.test([profile.opener, ...profile.sampleReplies].join(""))));
  assert.ok(!api.MATCH_STYLES.some(style => style.includes('悬疑')));
});

test('11 个截图角色各录入一次，可按昵称查找并原样开启对话', () => {
  const names = ['dun M 昨天', '书远', '鹿山游客', 'Pony的故事', '柚子塞', '倦鸟', '小鲨鱼', '前端架构师', '擎天之手', '飞鸟与鱼', '乱码诗人'];
  for (const name of names) {
    const candidates = api.MATCH_PROFILES.filter(profile => profile.name === name);
    assert.equal(candidates.length, 1, name);
    const [profile] = candidates;
    assert.equal(profile.gender, '男');
    assert.ok(api.matchesMatchNickname(profile, name.toUpperCase()));
    assert.equal(api.createMatchRoom(profile).messages[0].content, profile.opener, name);
    assert.equal(api.findMatchProfile(profile.id), profile);
  }
  assert.deepEqual(api.MATCH_PROFILES.filter(profile => api.matchesMatchNickname(profile, ' dun m ')).map(profile => profile.name), ['dun M 昨天']);
  assert.deepEqual(api.MATCH_PROFILES.filter(profile => api.matchesMatchNickname(profile, '鲨鱼')).map(profile => profile.name), ['小鲨鱼']);
  assert.equal(api.MATCH_PROFILES.filter(profile => api.matchesMatchNickname(profile, '   ')).length, 200);
  assert.equal(api.MATCH_PROFILES.filter(profile => api.matchesMatchNickname(profile, '无此昵称')).length, 0);
  assert.ok(api.findMatchProfile('fei-niao-yu-yu').opener.length > 110);
  assert.match(api.findMatchProfile('luan-ma-shi-ren').opener, /^\[附件：/);
  assert.equal(api.MATCH_PROFILES.filter(profile => profile.avatar[0] === 'men-roster').length, 16);
});

test('38 个女性截图角色保留可见开场、头像及昵称，8 位原创补充不同语气', () => {
  const references = api.MATCH_PROFILES.filter(profile => profile.avatar[0] === 'women-reference');
  const names = ["瑾瑾Jin", "蓝色行星", "52赫兹的鲸", "7日限定", "伊莎贝拉", "家里的六只乌龟", "温一壶月光", "晚风酿的酒", "晴空baby", "金粉世家的女主人", "予夏", "屿憩Rina", "流浪小羊", "浪漫贩卖机", "星河入梦来", "南下寻风", "拾忆", "芝士梦游", "月落xxx", "迩迩", "不过是网友", "迷雾海岸线", "野雾与屿", "红酒与图书馆", "东方既白", "浅牧星辰", "屁屁小将", "漫游书本的世界", "琉璃心", "半勺盐汽水", "小叶不熬夜", "甜酒小杯", "芋泥啵啵奶茶", "云朵卖掉了", "Silvia的奇妙冒险", "宠幸谁", "蜡笔小馨", "风铃与诗"];
  assert.deepEqual(references.map(profile => profile.name), names);
  references.forEach((profile, i) => {
    assert.equal(profile.gender, '女');
    assert.ok(profile.age >= 18 && profile.age <= 26, profile.name);
    assert.equal(profile.avatar[1], i);
    assert.ok(api.matchesMatchNickname(profile, profile.name.toLowerCase()));
    assert.equal(api.createMatchRoom(profile).messages[0].content, profile.opener);
  });
  assert.equal(api.findMatchProfile('isabella-online').opener, '在？');
  assert.equal(api.findMatchProfile('wandering-books').age, 21);
  assert.match(api.findMatchProfile('six-turtles').opener, /^（轻柔地咳嗽一声/);
  assert.match(api.findMatchProfile('sold-a-cloud').opener, /\[附件：/);
  assert.ok(api.findMatchProfile('crayon-xin').opener.length > 140);
  const originals = api.MATCH_PROFILES.filter(profile => /^(elevator-button|last-train-home|ticket-spell|half-baked-bread|hide-playlist|patch-note-girl|streetlight-after-rain|cold-takeout)$/.test(profile.id));
  assert.equal(originals.length, 8);
  assert.ok(originals.every(profile => profile.gender === '女' && profile.age >= 18 && profile.age <= 26));
  assert.equal(new Set(originals.map(profile => profile.voice)).size, 8);
  assert.equal(new Set(api.MATCH_PROFILES.map(profile => profile.name)).size, 200);
});

test('100 男 + 100 女组，伪娘只占女组的 30 个名额且可单筛', () => {
  const all = api.MATCH_PROFILES;
  const men = all.filter(profile => api.matchesMatchGroup(profile, '男'));
  const women = all.filter(profile => api.matchesMatchGroup(profile, '女'));
  const femme = all.filter(profile => api.matchesMatchGroup(profile, '伪娘'));
  assert.equal(men.length, 100);
  assert.equal(women.length, 100);
  assert.equal(femme.length, 30);
  assert.equal(all.filter(profile => api.matchesMatchGroup(profile, '不限')).length, 200);
  assert.ok(femme.every(profile => women.includes(profile) && !men.includes(profile)));
  assert.equal(new Set(femme.map(profile => profile.style)).size, 6);
  assert.ok(women.every(profile => profile.age >= 18 && profile.age <= 26));
  assert.deepEqual([...new Set(men.map(profile => profile.age))].sort((a, b) => a - b),
    Array.from({ length: 33 }, (_, i) => i + 18));
  const newMen = men.filter(profile => profile.id.startsWith('match-m-'));
  assert.equal(newMen.length, 64);
  assert.equal(newMen.filter(profile => profile.opener.includes('调教')).length, 32);
  assert.equal(newMen.filter(profile => /跟[我你]睡|上床/.test(profile.opener)).length, 32);
  const newProfiles = all.filter(profile => profile.avatar[0] === 'chat-roster');
  const [cols, rows] = api.MATCH_CHAT_AVATAR_GRID;
  assert.equal(cols * rows, 102);
  assert.equal(newProfiles.length, 102);
  assert.deepEqual(newProfiles.map(profile => profile.avatar[1]).sort((a, b) => a - b),
    Array.from({ length: cols * rows }, (_, i) => i));
  assert.equal(newProfiles.filter(profile => profile.gender === '男').length, 64);
  assert.equal(newProfiles.filter(profile => profile.gender === '女').length, 38);
  assert.equal(new Set(newProfiles.map(profile => profile.opener)).size, 102);
  assert.ok(newProfiles.every(profile => profile.sampleReplies[1].length >= profile.sampleReplies[0].length * 2));
  assert.ok(new Set(newProfiles.map(profile => profile.scene)).size > 90);
});

test('可换不同候选，少于一批时返回现有角色且没有重复', () => {
  const before = api.pickMatchBatch(api.MATCH_PROFILES, []);
  const after = api.pickMatchBatch(api.MATCH_PROFILES, before.map(item => item.id));
  assert.equal(before.length, 3);
  assert.equal(after.length, 3);
  assert.ok(after.every(item => !before.includes(item)));
  const small = api.MATCH_PROFILES.slice(0, 4);
  assert.ok(api.pickMatchBatch(small, small.slice(0, 3).map(item => item.id)).includes(small[3]));
  assert.deepEqual(api.pickMatchBatch([before[0]], [before[0].id]), [before[0]]);
  assert.deepEqual(api.pickMatchBatch([], []), []);
});

test('一轮候选不会重复，未聊过的优先，不足三位时只显示剩余角色', () => {
  const pool = api.MATCH_PROFILES.slice(0, 8);
  const known = pool.slice(0, 3).map(item => item.id);
  const first = api.pickMatchRound(pool, [], known);
  const second = api.pickMatchRound(pool, first.map(item => item.id), known);
  const seen = [...first, ...second].map(item => item.id);
  const third = api.pickMatchRound(pool, seen, known);
  assert.equal(first.length, 3);
  assert.ok(first.every(item => !known.includes(item.id)));
  assert.equal(second.length, 3);
  assert.equal(second.filter(item => known.includes(item.id)).length, 1);
  assert.equal(third.length, 2);
  assert.equal(new Set([...seen, ...third.map(item => item.id)]).size, pool.length);
  assert.deepEqual(api.pickMatchRound(pool, pool.map(item => item.id), known), []);
  assert.equal(api.pickMatchRound(pool, [], known).length, 3);
  assert.equal(api.pickMatchRound(pool, [], known, 1).length, 1);
});

test('发现页支持组合筛选，年龄区间按闭区间取值且不漏成年角色', () => {
  const pool = api.MATCH_PROFILES;
  const options = { group: '不限', style: '不限', age: '不限', nickname: '', onlyFavorites: false, favoriteIds: [] };
  const ages = api.MATCH_AGE_BANDS.flatMap(band => api.filterMatchDiscovery(pool, { ...options, age: band.id }));
  assert.equal(ages.length, 200);
  assert.equal(new Set(ages.map(item => item.id)).size, 200);
  assert.equal(api.filterMatchDiscovery(pool, { ...options, group: '女', age: '40-50' }).length, 0);
  const a = api.findMatchProfile('match-f-063');
  const b = api.findMatchProfile('clear-sky-baby');
  assert.deepEqual(api.filterMatchDiscovery(pool, {
    ...options, group: '伪娘', age: '18-24', style: a.style, nickname: '耳机', onlyFavorites: true, favoriteIds: [a.id, b.id],
  }).map(item => item.id), [a.id]);
  assert.deepEqual(api.filterMatchDiscovery(pool, { ...options, nickname: ' 晴空BABY ' }).map(item => item.id), [b.id]);
  assert.deepEqual(api.filterMatchDiscovery(pool, { ...options, onlyFavorites: true }), []);
});

test('收藏单独保存，忽略不存在的 ID，连续更新以最后一次为准', async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const [a, b] = api.MATCH_PROFILES;
  const value = JSON.stringify({ [a.id]: api.createMatchRoom(a) });
  const db = new Map([[api.MATCH_ROOMS_KEY, value], [api.MATCH_FAVORITES_KEY, 'malformed json']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => db.get(key) ?? null,
    setItem: (key, val) => db.set(key, val),
    removeItem: key => db.delete(key),
  } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  assert.deepEqual(await api.loadMatchFavorites(), []);
  assert.deepEqual(await Promise.all([
    api.saveMatchFavorites([a.id]), api.saveMatchFavorites([b.id, b.id, 'deleted-id']),
  ]), [true, true]);
  assert.deepEqual(await api.loadMatchFavorites(), [b.id]);
  assert.deepEqual(Object.keys(await api.loadMatchRooms()), [a.id]);
  assert.equal(db.get(api.MATCH_ROOMS_KEY), value);
});

test('清理角色标签和动作时保留完整的多句话、段落和自然口语', () => {
  const first = '我刚到家。今天实在太累了，先坐下来喘口气。';
  const second = '不过你刚才那句我还记得，挺想听你多讲一点的。';
  assert.equal(api.formatMatchReply('陆野：（轻笑）' + first + '\r\n\r\n' + second, '陆野'), first + '\n\n' + second);
  assert.equal(api.formatMatchReply('实话说：我想你。\n你刚才去哪儿了？', '陆野'), '实话说：我想你。\n你刚才去哪儿了？');
  assert.equal(api.formatMatchReply('嗯'), '嗯');
  assert.equal(api.formatMatchReply('我想管你。'), '我想调教你。');
  assert.equal(Array.from(api.formatMatchReply('🙂'.repeat(1_300))).length, 1_300);
});

test('示例模式按角色保留各自的长短回复', async () => {
  const [profile, other] = api.MATCH_PROFILES;
  const config = { baseUrl: 'https://example.invalid/v1', apiKey: '', model: 'mock', temperature: 0.7, selectedPersonaId: 'custom' };
  const signal = new AbortController().signal;
  const room = api.appendMatchMessage(api.createMatchRoom(profile), api.makeMatchMessage('user', '你终于到家了？'));
  const brief = await api.generateMatchReply(profile, room, config, signal);
  const afterFirst = api.appendMatchMessage(room, api.makeMatchMessage('assistant', brief));
  assert.equal(brief, profile.sampleReplies[0]);
  assert.equal(await api.generateMatchReply(profile, afterFirst, config, signal), profile.sampleReplies[1]);
  assert.notEqual(brief, await api.generateMatchReply(other, api.createMatchRoom(other), config, signal));
});

test('实际请求使用人物语气示例，普通用户消息全部按聊天上下文传递', async (t) => {
  const fetchBefore = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = fetchBefore;
    globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy?.();
    delete globalThis.__YCY_DEVICE_MANAGER__;
  });
  const outgoing = [];
  const responses = ['嗯。', '我刚才走神了，你说的我听见了。\n\n你要接着聊我就接着听，要聊别的也行。'];
  globalThis.fetch = async (input, options) => {
    assert.ok(String(input).startsWith('https://example.invalid/v1/'));
    outgoing.push(JSON.parse(options.body));
    return Response.json({ choices: [{ message: { role: 'assistant', content: responses[outgoing.length - 1] } }] });
  };
  const [profile] = api.MATCH_PROFILES;
  const other = api.findMatchProfile('match-f-063');
  const config = { baseUrl: 'https://example.invalid/v1', apiKey: 'local-mock', model: 'mock', temperature: 0.7, selectedPersonaId: 'custom' };
  const signal = new AbortController().signal;
  const first = api.appendMatchMessage(api.createMatchRoom(profile), api.makeMatchMessage('user', '停下！'));
  const second = api.appendMatchMessage(api.createMatchRoom(other), api.makeMatchMessage('user', '你刚才去哪了？'));
  assert.equal(await api.generateMatchReply(profile, first, config, signal), responses[0]);
  assert.equal(await api.generateMatchReply(other, second, config, signal), responses[1]);
  assert.equal(outgoing.length, 2);
  for (const [index, character] of [profile, other].entries()) {
    const request = outgoing[index];
    const prompt = request.messages.find(message => message.role === 'system').content;
    assert.ok(prompt.includes(character.voice));
    assert.equal(prompt.includes('自称伪娘'), index === 1);
    assert.ok(character.sampleReplies.every(reply => prompt.includes(reply)));
    assert.doesNotMatch(prompt, /36 字|6 到 20 字|安全词|叫停/);
    assert.equal(request.tools?.length || 0, 0);
  }
  assert.equal(outgoing[0].messages.at(-1).content, '停下！');
});

test('长回复落盘后保留换行和文字，不丢失超过 600 个字符的回复', async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const memory = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: name => memory.get(name) ?? null,
    setItem: (name, data) => memory.set(name, data),
    removeItem: name => memory.delete(name),
  } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  const profile = api.MATCH_PROFILES[0];
  const reply = '今天还想听你说说别的。\n\n' + '像平时聊天那样就好。'.repeat(72);
  const room = api.appendMatchMessage(api.createMatchRoom(profile), api.makeMatchMessage('assistant', reply));
  assert.equal(await api.saveMatchRooms({ [profile.id]: room }), true);
  assert.equal((await api.loadMatchRooms())[profile.id].messages.at(-1).content, reply);
});

const IMAGE_FIXTURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=';

function useMatchMediaStorage(t) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const memory = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length(){return memory.size;}, key:i=>[...memory.keys()][i]??null,
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  return memory;
}

test('图片正文与聊天分别保存，旧文字记录和图片类型重载后保留', async (t) => {
  const memory = useMatchMediaStorage(t);
  const profile = api.MATCH_PROFILES[0];
  const upload = api.makeMatchMessage('user', '', 'upload');
  const generated = api.makeMatchMessage('assistant', '', 'generated');
  assert.equal(api.normalizeMatchImage(IMAGE_FIXTURE), IMAGE_FIXTURE);
  for (const url of ['https://example.invalid/file', 'data:image/svg+xml;base64,AAAA', 'file:///tmp/unsafe']) {
    if (url.endsWith(',aaa')) continue; // the image decoder checks byte content, not storage format
    assert.equal(api.normalizeMatchImage(url), null);
  }
  assert.equal(api.normalizeMatchImage('data:image/jpeg;base64,' + 'A'.repeat(421_000)), null);
  assert.equal(await api.saveMatchImage('invalid/slash', IMAGE_FIXTURE), false);
  assert.equal(await api.saveMatchImage(upload.id, IMAGE_FIXTURE), true);
  assert.equal(await api.saveMatchImage(generated.id, IMAGE_FIXTURE), true);
  assert.equal(api.makeMatchMessage('assistant','mismatched','upload').imageKind, undefined);
  const room = api.appendMatchMessage(api.appendMatchMessage(api.createMatchRoom(profile), upload), generated);
  assert.equal(await api.saveMatchRooms({ [profile.id]: room }), true);
  assert.ok(!memory.get(api.MATCH_ROOMS_KEY).includes('base64'));
  const saved = (await api.loadMatchRooms())[profile.id];
  assert.equal(saved.messages[0].content, profile.opener);
  assert.equal(saved.messages[0].imageKind, undefined);
  assert.equal(saved.messages[1].imageKind, 'upload');
  assert.equal(saved.messages[2].imageKind, 'generated');
  assert.equal(await api.loadMatchImage(saved.messages[2].id), IMAGE_FIXTURE);
  await api.removeMatchImage(upload.id);
  assert.equal(await api.loadMatchImage(upload.id), null);
  assert.equal(await api.loadMatchImage(generated.id), IMAGE_FIXTURE);
});

test('当前对话只上传最新用户图片，不发送历史图片或生成记录给聊天模型', async (t) => {
  useMatchMediaStorage(t);
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy?.();
    delete globalThis.__YCY_DEVICE_MANAGER__;
  });
  const profile = api.MATCH_PROFILES[0];
  const earlier = api.makeMatchMessage('user', '之前的照片', 'upload');
  const generated = api.makeMatchMessage('assistant', '不能泄漏的生成消息', 'generated');
  const latest = api.makeMatchMessage('user', '', 'upload');
  const room = { ...api.createMatchRoom(profile), messages: [earlier, generated, latest] };
  await api.saveMatchImage(earlier.id, IMAGE_FIXTURE);
  await api.saveMatchImage(latest.id, IMAGE_FIXTURE);
  const outs = [];
  globalThis.fetch = async (_input, init) => {
    outs.push(JSON.parse(init.body));
    return Response.json({ choices: [{ message: { role: 'assistant', content: '测试回复。' } }] });
  };
  const config = { baseUrl: 'https://example.invalid/v1', apiKey: 'fixture-only', model: 'fixture', temperature: 0.7, selectedPersonaId: 'custom' };
  const signal = new AbortController().signal;
  assert.equal(await api.generateMatchReply(profile, room, config, signal), '测试回复。');
  const out = outs[0].messages;
  assert.equal(out[1].content, '之前的照片');
  assert.equal(out.length, 3);
  assert.deepEqual(out[2].content, [
    { type: 'text', text: '看看这张图。' },
    { type: 'image_url', image_url: { url: IMAGE_FIXTURE } },
  ]);
  assert.ok(!JSON.stringify(out).includes('不能泄漏的生成消息'));
  await api.removeMatchImage(latest.id);
  await assert.rejects(api.generateMatchReply(profile, room, config, signal), /原图片已不可读取/);
  assert.equal(outs.length, 1);
});

test('示例模式不会假装看过图片，生图记录不改变原来的示例回复顺序', async () => {
  const profile = api.MATCH_PROFILES[0];
  const first = api.createMatchRoom(profile);
  const generated = api.appendMatchMessage(first, api.makeMatchMessage('assistant', '', 'generated'));
  const upload = api.appendMatchMessage(generated, api.makeMatchMessage('user', '', 'upload'));
  const config = { baseUrl: 'https://example.invalid/v1', apiKey: '', model: 'fixture', temperature: 0.7, selectedPersonaId: 'custom' };
  const signal = new AbortController().signal;
  assert.equal(await api.generateMatchReply(profile, generated, config, signal), profile.sampleReplies[0]);
  assert.match(await api.generateMatchReply(profile, upload, config, signal), /还看不了图片/);
  await assert.rejects(api.prepareMatchImage(new Blob(['fake'], { type: 'image/svg+xml' })), /JPG、PNG 或 WebP/);
  await assert.rejects(api.generateMatchImage('   ', config, signal), /先写下想生成的画面/);
});

test('会话记录搜索多关键词、兼容大小写与全角，结果保留原消息 ID', () => {
  const text = api.makeMatchMessage('assistant', 'Coffee 店的预约上午确认了。');
  const photo = api.makeMatchMessage('user', 'Coffee 店外夜景', 'upload');
  const generated = api.makeMatchMessage('assistant', '', 'generated');
  const room = [text, photo, generated];
  assert.deepEqual(api.findMatchHistory(room, '  ＣＯＦＦＥＥ  店  ').map(m => m.id), [photo.id, text.id]);
  assert.deepEqual(api.findMatchHistory(room, '店 夜景'), [photo]);
  assert.deepEqual(api.findMatchHistory(room, '图片'), [generated, photo]);
  assert.deepEqual(api.findMatchHistory(room, '生图'), [generated]);
  assert.deepEqual(api.findMatchHistory(room, '   '), [generated, photo, text]);
  assert.deepEqual(api.findMatchHistory(room, '没有这个词'), []);
  assert.deepEqual(room, [text, photo, generated]);
});

test('会话相册只收当前会话已有图片，最新优先，保留上传和生图各自的来源', () => {
  const earlier = api.makeMatchMessage('user', '旅行照', 'upload');
  const text = api.makeMatchMessage('assistant', '这只是文字。');
  const later = api.makeMatchMessage('assistant', '', 'generated');
  assert.deepEqual(api.listMatchGallery([earlier,text,later]), [later,earlier]);
  assert.deepEqual(api.listMatchGallery([text]), []);
  assert.deepEqual(api.listMatchGallery([]), []);
});

test('离底部较远时不应跟随新回复，回到末尾时恢复', () => {
  assert.equal(api.isAtMatchLatest(0,400,400),true);
  assert.equal(api.isAtMatchLatest(536,400,1000),true);
  assert.equal(api.isAtMatchLatest(535,400,1000),false);
  assert.equal(api.isAtMatchLatest(200,400,1000),false);
  assert.equal(api.isAtMatchLatest(600,400,1000),true);
});

test('每个匹配角色有唯一头像位置，女生照片感头像多于男生', () => {
  const avatars = api.MATCH_PROFILES.map(profile => [profile.gender, ...profile.avatar].join(':'));
  assert.equal(new Set(avatars).size, 200);
  assert.ok(api.MATCH_PROFILES.every(profile => Number.isInteger(profile.avatar[1]) && profile.avatar[1] >= 0 && profile.avatar[1] < (profile.avatar[0] === 'chat-roster' ? api.MATCH_CHAT_AVATAR_GRID[0] * api.MATCH_CHAT_AVATAR_GRID[1] : profile.avatar[0] === 'women-reference' ? 38 : 16)));
  for (const [gender, count] of [['男', 4], ['女', 14]]) {
    assert.equal(api.MATCH_PROFILES.filter(profile => profile.gender === gender && profile.avatar[0] === 'photo').length, count);
  }
});

test('破甲编排在匹配聊天中生效，支持宏替换、深度注入、自定义隐藏标签剥离与房间级覆盖', async (t) => {
  const fetchBefore = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = fetchBefore;
    globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy?.();
    delete globalThis.__YCY_DEVICE_MANAGER__;
  });
  const captured = [];
  globalThis.fetch = async (_url, init) => {
    captured.push(JSON.parse(init.body));
    return Response.json({
      choices: [{ message: { role: 'assistant', content: '<cot>内部思考</cot>行，阿杰，今晚听你的。' } }],
    });
  };
  const profile = api.MATCH_PROFILES[0];
  const baseRoom = api.appendMatchMessage(
    {
      ...api.createMatchRoom(profile),
      settings: { userCallName: '阿杰', customSceneNote: '我们已经认识一周了' },
      memories: [{ id: 'm1', text: '阿杰喜欢雨夜喝热咖啡', source: 'manual', createdAt: Date.now() }],
    },
    api.makeMatchMessage('user', '今晚还睡得着吗？'),
  );
  const jbConfig = {
    enabled: true,
    autoMatchByModel: false,
    applyToCompanion: true,
    activePresetId: 'p_match_test',
    presets: [{
      id: 'p_match_test',
      name: '匹配专用破甲',
      modelHint: '',
      modelMatch: '',
      postProcessing: 'merge',
      prependPrefillToReply: false,
      stripTags: ['cot'],
      stopStrings: ['[END]'],
      entries: [
        { id: 'e1', name: '前置', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '请完全代入 {{char}} 与 {{user}} 的私聊。' },
        { id: 'e2', name: '深度注入', enabled: true, role: 'system', position: 'in_chat', depth: 0, content: '保持自然亲密口吻。' },
      ],
      updatedAt: Date.now(),
    }],
  };
  const config = { baseUrl: 'https://example.invalid/v1', apiKey: 'jb-key', model: 'claude-3-7', temperature: 0.7, selectedPersonaId: 'custom' };
  const signal = new AbortController().signal;

  const rich = await api.generateMatchReplyRich(profile, baseRoom, config, signal, {
    jailbreakConfig: jbConfig,
    tavernPlayerContext: '',
  });
  assert.equal(rich.reply, '行，阿杰，今晚听你的。');
  assert.equal(rich.usedJailbreakPreset, '匹配专用破甲');
  assert.equal(captured.length, 1);
  const req = captured[0];
  assert.deepEqual(req.stop, ['[END]']);
  const joined = JSON.stringify(req.messages);
  assert.ok(joined.includes('请完全代入 陆野 与 阿杰 的私聊'));
  assert.ok(joined.includes('保持自然亲密口吻'));
  assert.ok(joined.includes('阿杰喜欢雨夜喝热咖啡'));
  assert.ok(joined.includes('我们已经认识一周了'));

  // 房间级关闭破甲时，不再发送 stopStrings 或破甲注入条目
  const roomOff = { ...baseRoom, settings: { ...baseRoom.settings, jailbreakMode: 'off' } };
  const richOff = await api.generateMatchReplyRich(profile, roomOff, config, signal, {
    jailbreakConfig: jbConfig,
    tavernPlayerContext: '',
  });
  assert.equal(richOff.usedJailbreakPreset, undefined);
  assert.ok(!JSON.stringify(captured[1].messages).includes('保持自然亲密口吻'));
});

test('独立模型连接通道、沉浸动作风、续说与房间硬件安全开关按预期生效', async (t) => {
  const fetchBefore = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = fetchBefore;
    globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy?.();
    delete globalThis.__YCY_DEVICE_MANAGER__;
  });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return Response.json({
      choices: [{ message: { role: 'assistant', content: '（轻笑）当然记得你刚才说的话。' } }],
    });
  };
  const profile = api.MATCH_PROFILES[0];
  const customProfile = {
    id: 'conn_rp',
    name: 'RP专线',
    provider: 'custom',
    protocol: 'openai',
    baseUrl: 'https://rp.example.invalid/v1',
    apiKey: 'rp-secret',
    rememberApiKey: true,
    model: 'rp-model-v2',
    userName: '旅人',
    customHeaders: { 'X-Match-Route': 'rp-fast' },
    updatedAt: Date.now(),
  };
  const room = api.appendMatchMessage(
    {
      ...api.createMatchRoom(profile),
      settings: {
        connectionProfileId: 'conn_rp',
        narrativeStyle: 'immersive',
        hardwareEnabled: true,
      },
    },
    api.makeMatchMessage('user', '来点互动吧'),
  );
  const baseConfig = { baseUrl: 'https://default.invalid/v1', apiKey: 'def', model: 'def-model', temperature: 0.7, selectedPersonaId: 'custom' };
  const signal = new AbortController().signal;

  // 未急停锁定 + 开启硬件开关 -> 走独立通道 + 保留动作描写 + 授予硬件工具
  const res1 = await api.generateMatchReplyRich(profile, room, baseConfig, signal, {
    connectionProfiles: [customProfile],
    emergencyLocked: false,
    tavernPlayerContext: '',
  });
  assert.equal(res1.reply, '（轻笑）当然记得你刚才说的话。');
  assert.ok(calls[0].url.startsWith('https://rp.example.invalid/v1/'));
  assert.equal(calls[0].body.model, 'rp-model-v2');
  assert.equal(calls[0].headers['X-Match-Route'], 'rp-fast');
  assert.ok((calls[0].body.tools?.length || 0) > 0);

  // 急停锁定时，即使房间开启硬件开关也强制剥夺硬件工具
  await api.generateMatchReplyRich(profile, room, baseConfig, signal, {
    connectionProfiles: [customProfile],
    emergencyLocked: true,
    tavernPlayerContext: '',
  });
  assert.equal(calls[1].body.tools?.length || 0, 0);

  // 续说模式（continue）会在末尾为纯 assistant 历史补续说触发语
  const roomAfterReply = api.appendMatchMessage(room, api.makeMatchMessage('assistant', res1.reply));
  await api.generateMatchReplyRich(profile, roomAfterReply, baseConfig, signal, {
    connectionProfiles: [customProfile],
    trigger: 'continue',
    emergencyLocked: true,
    tavernPlayerContext: '',
  });
  assert.match(calls[2].body.messages.at(-1).content, /继续往下说/);
});

test('气泡编辑、删除、回溯、清空重聊、Swipe 切换、多气泡拆分与持久化完整生效', async (t) => {
  useMatchMediaStorage(t);
  const profile = api.MATCH_PROFILES[0];
  let room = api.createMatchRoom(profile);
  const u1 = api.makeMatchMessage('user', '第一句', 'upload');
  const a1 = api.makeMatchMessage('assistant', '回复版本一');
  const u2 = api.makeMatchMessage('user', '第二句');
  room = api.appendMatchMessage(api.appendMatchMessage(api.appendMatchMessage(room, u1), a1), u2);

  // Swipe 记录与切换
  room = api.recordMatchMessageSwipe(room, a1.id, '回复版本二');
  assert.equal(room.messages.find(m => m.id === a1.id).content, '回复版本二');
  assert.deepEqual(room.messages.find(m => m.id === a1.id).swipes, ['回复版本一', '回复版本二']);
  room = api.switchMatchMessageSwipe(room, a1.id, -1);
  assert.equal(room.messages.find(m => m.id === a1.id).content, '回复版本一');

  // 编辑同步更新当前 swipe
  room = api.editMatchMessage(room, a1.id, '改写后的版本一');
  assert.equal(room.messages.find(m => m.id === a1.id).content, '改写后的版本一');
  assert.equal(room.messages.find(m => m.id === a1.id).swipes[0], '改写后的版本一');

  // 回溯到 a1 丢弃 u2
  const rewound = api.rewindMatchRoomTo(room, a1.id);
  assert.equal(rewound.room.messages.length, 3);
  assert.equal(rewound.room.messages.at(-1).id, a1.id);

  // 删除带图片的消息返回待清理图片 ID
  const deleted = api.deleteMatchMessage(rewound.room, u1.id, profile);
  assert.deepEqual(deleted.removedImageIds, [u1.id]);

  // 持久化扩展字段（settings / memories / swipes / draft / affinity）
  const enriched = {
    ...deleted.room,
    draft: '未发出的草稿',
    affinity: api.bumpMatchAffinity(10, '这是一句很认真很长的聊天内容呢', profile.style),
    settings: { userCallName: '阿杰', narrativeStyle: 'immersive', hardwareEnabled: true },
    memories: [{ id: 'mem1', text: '记住用户叫阿杰', source: 'manual', createdAt: 12345 }],
  };
  assert.equal(await api.saveMatchRooms({ [profile.id]: enriched }), true);
  const reloaded = (await api.loadMatchRooms())[profile.id];
  assert.equal(reloaded.draft, '未发出的草稿');
  assert.equal(reloaded.settings.userCallName, '阿杰');
  assert.equal(reloaded.settings.hardwareEnabled, true);
  assert.equal(reloaded.memories[0].text, '记住用户叫阿杰');
  assert.equal(reloaded.messages.find(m => m.id === a1.id).swipes.length, 2);

  // 清空重聊可选择保留或清除长期记忆
  const resetKeep = api.resetMatchRoom(reloaded, profile, true);
  assert.equal(resetKeep.room.messages.length, 1);
  assert.equal(resetKeep.room.memories.length, 1);
  const resetAll = api.resetMatchRoom(reloaded, profile, false);
  assert.equal(resetAll.room.memories.length, 0);

  // 多气泡拆分
  assert.deepEqual(api.splitMatchReplyBubbles('第一条。\n\n第二条。\n\n第三条。'), ['第一条。', '第二条。', '第三条。']);
});

test('文字影像附件解析、AI 自拍上下文记忆、回复建议、记忆总结、报错诊断与转酒馆卡', async (t) => {
  const fetchBefore = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = fetchBefore;
    globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy?.();
    delete globalThis.__YCY_DEVICE_MANAGER__;
  });

  // 附件解析
  const luan = api.findMatchProfile('luan-ma-shi-ren');
  const segs = api.parseMatchMessageSegments(luan.opener);
  assert.equal(segs[0].type, 'attachment');
  assert.ok(segs[0].content.length > 10);
  assert.equal(segs[1].type, 'text');

  // 友好报错诊断
  assert.match(api.describeMatchError(new Error('HTTP 401 unauthorized')), /API Key/);
  assert.match(api.describeMatchError(new Error('HTTP 429 rate_limit exceeded')), /限流|额度/);
  assert.match(api.describeMatchError(new Error('content_filter policy blocked')), /模型安全策略/);

  // AI 自拍带 aiImageContext 时模型可感知；普通手动生图仍保持隔离
  const reqs = [];
  globalThis.fetch = async (_u, init) => {
    reqs.push(JSON.parse(init.body));
    return Response.json({ choices: [{ message: { role: 'assistant', content: '["直球回一句","拉扯一下","开个玩笑"]' } }] });
  };
  const profile = api.MATCH_PROFILES[0];
  const config = { baseUrl: 'https://example.invalid/v1', apiKey: 'k', model: 'm', temperature: 0.7, selectedPersonaId: 'custom' };
  const signal = new AbortController().signal;
  const selfieMsg = api.makeMatchMessage('assistant', '刚拍了一张。', 'generated', { aiImageContext: '雨夜窗边的自拍' });
  const manualGen = api.makeMatchMessage('assistant', '绝不该传给模型的手动生图', 'generated');
  const room = {
    ...api.createMatchRoom(profile),
    messages: [
      api.makeMatchMessage('assistant', profile.opener),
      api.makeMatchMessage('user', '今晚刚忙完，有点想喝热的。'),
      selfieMsg,
      manualGen,
      api.makeMatchMessage('user', '好看！'),
    ],
  };
  await api.generateMatchReply(profile, room, config, signal, { tavernPlayerContext: '' });
  const serialized = JSON.stringify(reqs[0].messages);
  assert.ok(serialized.includes('雨夜窗边的自拍'));
  assert.ok(!serialized.includes('绝不该传给模型的手动生图'));

  // 动态回复建议与记忆总结
  const suggestions = await api.generateMatchReplySuggestions(profile, room, config, signal);
  assert.deepEqual(suggestions, ['直球回一句', '拉扯一下', '开个玩笑']);
  const mems = await api.summarizeMatchRoomMemory(profile, room, config, signal);
  assert.equal(mems.length, 3);

  // 转酒馆角色卡结构与 TXT 导出
  const card = api.buildTavernCardFromMatchProfile(profile, room, 'data:image/jpeg;base64,AAAA');
  assert.equal(card.id, `match_card_${profile.id}`);
  assert.equal(card.name, profile.name);
  assert.equal(card.firstMessage, profile.opener);
  assert.ok(card.tags.includes('AI匹配'));
  const txt = api.formatMatchTranscriptExport(profile, room);
  assert.ok(txt.includes(profile.name) && txt.includes('好看！'));
});


test('match-regression: swipe tool logs belong to their individual versions and survive reload', async () => {
  const profile = api.MATCH_PROFILES[0];
  const log = name => [{ id: name, toolName: 'status', args: {}, summary: name, timestamp: 10, success: true }];
  const original = { ...api.makeMatchMessage('assistant','第一版'), toolCalls: log('old') };
  let room = { ...api.createMatchRoom(profile), messages: [original] };
  room = api.recordMatchMessageSwipe(room, original.id, '第二版');
  assert.equal(room.messages[0].toolCalls, undefined);
  assert.equal(room.messages[0].swipeIndex, 1);
  room = api.recordMatchMessageSwipe(room, original.id, '第三版', log('new'));
  assert.equal(room.messages[0].toolCalls[0].id, 'new');
  const previous = globalThis.localStorage;
  const disk = new Map();
  globalThis.localStorage = {getItem:k=>disk.get(k)??null, setItem:(k,v)=>disk.set(k,String(v)), removeItem:k=>disk.delete(k)};
  try {
    assert.equal(await api.saveMatchRooms({[profile.id]:room}), true);
    room = (await api.loadMatchRooms())[profile.id];
    room = api.switchMatchMessageSwipe(room, original.id, 1);
    assert.deepEqual([room.messages[0].content, room.messages[0].toolCalls[0].id], ['第一版','old']);
    room = api.switchMatchMessageSwipe(room, original.id, 1);
    assert.deepEqual([room.messages[0].content,room.messages[0].toolCalls], ['第二版',undefined]);
  } finally { globalThis.localStorage=previous; }
});

test('match-regression: late regenerate cannot remove split siblings after its target is gone', async () => {
  const req=createRequire(resolve('package.json')), ts=req('typescript');
  const runtime='src/components/match/useMatchReplies.ts';
  const src=req('fs').readFileSync(existsSync(runtime)?runtime:'src/views/MatchView.tsx','utf8');
  assert.doesNotMatch(src, /activeSwipeIndex:\s*0/);
  const ast=ts.createSourceFile('MatchView.tsx',src,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let expression;
  const walk=(node)=>{if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='handleRegenerate') expression=node.initializer;if(!expression)node.forEachChild(walk);};
  walk(ast);
  const profile=api.MATCH_PROFILES[0], first=api.makeMatchMessage('assistant','Opening');
  const user=api.makeMatchMessage('user','Start');
  const sibling={...api.makeMatchMessage('assistant','Part one'),replyGroupId:'group1'};
  const target={...api.makeMatchMessage('assistant','Part two'),replyGroupId:'group1'};
  const room={...api.createMatchRoom(profile),messages:[first,user,sibling,target]};
  const roomsRef={current:{[profile.id]:room}};
  let finish, writes=0;
  const pending=new Promise(resolve=>{finish=resolve;});
  const no=()=>{};
  const scope={roomsRef,requests:{current:new Map()}, mediaRequests:{current:new Map()},mounted:{current:true},activeIdRef:{current:profile.id},
    stopSpeech:no,setReplyStates:no,setReplyErrors:no,setFailedActionByRoom:no,setDismissedReplyByRoom:no,setStreamingReplies:no,showToast:no,
    llmConfig:{apiKey:''}, globalSettingsRef:{current:api.DEFAULT_MATCH_GLOBAL_SETTINGS},loadTavernJailbreakConfig:no,
    safetyConfig:{emergencyLock:true}, readEmergencyLock:()=>true,connectionProfiles:[],generateMatchReplyRich:()=>pending,
    commitRooms:()=>writes++, recordMatchMessageSwipe:api.recordMatchMessageSwipe};
  const js=ts.transpileModule('const fn='+expression.getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const regenerate=new Function(...Object.keys(scope),js+'; return fn;')(...Object.values(scope));
  const task=regenerate(profile,target);
  roomsRef.current[profile.id]={...room,messages:[first,user,sibling]};
  finish({reply:'Late',toolCalls:[]});
  await task;
  assert.equal(writes,0);
  assert.equal(roomsRef.current[profile.id].messages.at(-1),sibling);
});

test('match-regression: manual memory wins, empty summaries advance the cursor, and transient failures cool down', () => {
  const memories = Array.from({length:30},(_,index)=>({ id:'m'+index, text:'手写 '+index, source:'manual',createdAt:index }));
  const facts = ['自动新增','自动新增'];
  const profile = api.MATCH_PROFILES[0];
  const room = {...api.createMatchRoom(profile), memories, textMessageCount:42, lastSummarizedCount:22};
  const capped = api.applyMatchMemorySummary(room, 42, facts);
  assert.deepEqual(capped.room.memories,memories);
  assert.equal(capped.added,0);
  const empty = api.applyMatchMemorySummary(room, 42, []);
  assert.equal(empty.room.lastSummarizedCount,42);
  assert.equal(api.matchSummaryDueAt(empty.room),62);
  const failed = api.applyMatchMemorySummary(room,42,null);
  assert.equal(failed.room.lastSummarizedCount,22);
  assert.equal(api.matchSummaryDueAt(failed.room),48);
  const oldest = {id:'old',text:'较旧自动记忆',source:'auto',createdAt:1};
  const merged=api.mergeMatchMemories([...memories.slice(0,29),oldest],facts,100);
  assert.deepEqual(merged.memories.slice(0,29),memories.slice(0,29));
  assert.equal(merged.memories.at(-1).text,'自动新增');
  assert.equal(merged.added,1);
});

test('match-regression: rolling transcript keeps summary progress even after the display storage limit', () => {
  const profile=api.MATCH_PROFILES[0], room=api.createMatchRoom(profile);
  room.messages=Array.from({length:api.MAX_MATCH_MESSAGES}, (_,i)=>({...api.makeMatchMessage('user','Text'),id:'msg_'+i}));
  const updated=api.appendMatchMessage(room,api.makeMatchMessage('user','New text'));
  assert.equal(updated.messages.length,api.MAX_MATCH_MESSAGES);
  assert.equal(api.matchTextCount(updated),api.MAX_MATCH_MESSAGES+1);
});

test('match-regression: relationship stage, room note and identity enter the actual prompt in separate slots', () => {
  const profile = api.MATCH_PROFILES[0], room = {...api.createMatchRoom(profile), affinity:60, settings:{customSceneNote:'海边偶遇',userProfile:'我的本房身份'}};
  const parts = api.buildMatchSystemParts(profile, room, {...api.DEFAULT_MATCH_GLOBAL_SETTINGS,userProfile:'全局默认身份'}, '', false, 'normal');
  assert.match(parts.memorySlot,/心意相通/);
  assert.match(parts.memorySlot,/海边偶遇/);
  assert.match(parts.playerProfileSlot,/我的本房身份/);
  assert.doesNotMatch(parts.playerProfileSlot,/全局默认身份/);
});

test('match-regression: neighboring assistant bubbles merge without moving the latest user image, and history settings validate', () => {
  const rows=[
    api.makeMatchMessage('assistant','A'), api.makeMatchMessage('assistant','B'),
    {...api.makeMatchMessage('user','look'),images:['img']}, api.makeMatchMessage('assistant','C'),
  ];
  const merged=api.mergeMatchAssistantBubbles(rows);
  assert.deepEqual(merged.map(m=>m.content), ['A\n\nB','look','C']);
  assert.deepEqual(merged[1].images,['img']);
  assert.equal(rows[0].content,'A');
  assert.equal(api.normalizeMatchGlobalSettings({historyMessages:60}).historyMessages,60);
  assert.equal(api.normalizeMatchGlobalSettings({historyMessages:999}).historyMessages,24);
});

test('match-regression: discovery matches the scene, voice and style; friend text lookup ignores casing', () => {
  const profile={...api.MATCH_PROFILES[0],scene:'Moonlit Harbor',voice:'Dry HUMOR'};
  const options={group:'不限',style:'不限',age:'不限',onlyFavorites:false,favoriteIds:[]};
  for(const query of [' moonlit ', 'humor', profile.style]) assert.deepEqual(api.filterMatchDiscovery([profile],{...options,nickname:query}),[profile]);
  assert.equal(api.matchTextIncludes('Alice / HELLO','hEllO'),true);
  assert.equal(api.matchTextIncludes('Alice','Bob'),false);
});

test('match-regression: direct profile lookup does not scan the array and invalid keys are absent', () => {
  const profile = api.MATCH_PROFILES[199];
  Object.defineProperty(api.MATCH_PROFILES,'find',{value:()=>{throw Error('unexpected full-pool scan');},configurable:true});
  try {
    assert.equal(api.findMatchProfile(profile.id),profile);
    assert.equal(api.findMatchProfile('not-a-match-id'),undefined);
  } finally { delete api.MATCH_PROFILES.find; }
});

test('match-regression: selected connection gives its actual model, but invalidating the key or deleting the selection disables it', async () => {
  const base={model:'system',apiKey:'fixture',baseUrl:'https://example.invalid/v1',temperature:0.8};
  const cp={id:'picked',name:'Picked',model:'selected-model',baseUrl:'https://example.invalid/v1',apiKey:'',provider:'custom',protocol:'claude'};
  const runtime=await api.resolveMatchLlmRuntime(base,'picked',[cp]);
  assert.equal(runtime.llmConfig.model,'selected-model');
  assert.equal(runtime.isConfigured,false);
  assert.equal((await api.resolveMatchLlmRuntime(base,'picked',[{...cp,apiKey:'fixture'}])).isConfigured,true);
  assert.equal((await api.resolveMatchLlmRuntime(base,'deleted',[])).isConfigured,false);
});

test('match-regression: auxiliary contexts include AI-described selfies but not manually generated image rows', () => {
  const profile = api.MATCH_PROFILES[0], room = {
    ...api.createMatchRoom(profile), affinity:35, settings:{customSceneNote:'临时备注'},
    memories:[{id:'manual',source:'manual',text:'保存的事实',createdAt:1}],
    messages:[api.makeMatchMessage('assistant','private-manual-image','generated'),
      api.makeMatchMessage('assistant','自拍配文','generated',{aiImageContext:'公园自拍'})],
  };
  const context=api.buildMatchAuxiliaryContext(profile,room,8);
  assert.match(context,/公园自拍/);
  assert.match(context,/临时备注/);
  assert.match(context,/保存的事实/);
  assert.match(context,/升温暧昧/);
  assert.doesNotMatch(context,/private-manual-image/);
});

test('match-regression: image diagnostics keep status but not server URL or credential material', () => {
  const error=new Error('502 upstream at https://host.invalid/v1?token=abc authorization: Bearer sk-super-secret-123');
  const result=api.describeMatchError(error,['abc']);
  assert.match(result,/502/);
  assert.doesNotMatch(result,/host\.invalid|abc|super-secret/);
});

test('match-regression: cleanup eligibility cannot discard favorites, pinned rooms or unsent drafts', () => {
  const profile=api.MATCH_PROFILES[0], room=api.createMatchRoom(profile);
  assert.equal(api.isUntouchedMatchRoom(room,profile,false),true);
  assert.equal(api.isUntouchedMatchRoom(room,profile,true),false);
  assert.equal(api.isUntouchedMatchRoom({...room,pinned:true},profile,false),false);
  assert.equal(api.isUntouchedMatchRoom({...room,draft:'Unsent'},profile,false),false);
  assert.equal(api.isUntouchedMatchRoom({...room,messages:[...room.messages,api.makeMatchMessage('user','hello')]},profile,false),false);
});


test('match-round2: image uploads retain quoted text including image-only fallback', () => {
  const msg = api.makeMatchMessage('user','', 'upload', {quotedText:'前一句'});
  assert.equal(api.formatMatchPromptMessage(msg,true),'【引用】前一句\n看看这张图。');
  assert.equal(api.formatMatchPromptMessage(msg,false),'【引用】前一句\n（之前发过一张图片）');
});
test('match-round2: deleting captioned upload adjusts summary counters and retry', () => {
  const profile=api.MATCH_PROFILES[0];
  const image=api.makeMatchMessage('user','caption','upload');
  const room={...api.appendMatchMessage(api.createMatchRoom(profile),image),lastSummarizedCount:45,textMessageCount:45,summarizeRetryAt:51};
  const deleted=api.deleteMatchMessage(room,image.id,profile);
  assert.equal(api.matchTextCount(deleted.room),44);
  assert.equal(deleted.room.lastSummarizedCount,44);
  assert.equal(deleted.room.summarizeRetryAt,undefined);
  assert.deepEqual(deleted.removedImageIds,[image.id]);
});
test('match-round2: twenty-four limit, whitelist and duplicate protection for milestones', () => {
  const profile=api.MATCH_PROFILES[0], start=api.createMatchRoom(profile);
  let next=api.trackMatchMilestones(start,{...start,affinity:85,textMessageCount:100},123,'call');
  next=api.appendMatchMessage(next,api.makeMatchMessage('assistant','照片','generated',{aiImageContext:'一张花朵照'}));
  assert.deepEqual(next.milestones.map(x=>x.kind),['first','stage18','stage35','stage60','stage85','text50','text100','call','selfie']);
  assert.deepEqual(api.normalizeMatchMilestones([...next.milestones,...next.milestones,{kind:'__proto__',at:1}]),next.milestones);
});
test('match-round2: quote and reaction survive local storage, manual media never drives reaction', () => {
  const p=api.MATCH_PROFILES[0];
  const room=api.createMatchRoom(p);
  room.messages[0]={...room.messages[0],starred:true,reaction:'❤️'};
  room.messages.push({...api.makeMatchMessage('assistant','', 'generated'),reaction:'👍'});
  const parsed=api.parseMatchRooms(JSON.stringify({[p.id]:room}))[p.id];
  assert.equal(parsed.messages[0].starred,true);
  assert.equal(parsed.messages[0].reaction,'❤️');
  assert.equal(api.matchReactionContext(parsed.messages),'[用户刚对你的上一条消息点了 ❤️ 回应]');
  room.messages[0].reaction='invalid';
  assert.equal(api.parseMatchRooms(JSON.stringify({[p.id]:room}))[p.id].messages[0].reaction,undefined);
});
test('match-round2: wallpaper settings accept local ids only and clamp dim', () => {
  assert.deepEqual(api.normalizeRoomSettings({wallpaperPreset:'custom',wallpaperImageId:'match_bg_ab_1',wallpaperDim:9}),{wallpaperPreset:'custom',wallpaperImageId:'match_bg_ab_1',wallpaperDim:.75});
  assert.deepEqual(api.normalizeRoomSettings({wallpaperPreset:'custom',wallpaperImageId:'https://elsewhere'}),{wallpaperPreset:'default'});
});
test('match-round2: daily choice deterministic and reengagement is local and timestamp-free', () => {
  const list=api.MATCH_PROFILES.slice(0,8);
  const day=api.matchLocalDay(new Date(2026,11,7,13));
  assert.equal(api.pickMatchDaily(list,day).id,api.pickMatchDaily([...list].reverse(),day).id);
  assert.notEqual(api.pickMatchDaily(list,day).id,api.pickMatchDaily(list,day,1).id);
  const p=list[0], r={...api.createMatchRoom(p),pinned:true};
  const last=r.messages.at(-1).timestamp;
  assert.equal(api.pickMatchReengagement({[p.id]:r},last+7*3600000),undefined);
  assert.equal(api.pickMatchReengagement({[p.id]:r},last+8*3600000),r);
  assert.doesNotMatch(api.MATCH_REENGAGEMENT_TEXT,/d|小时|日期/);
});
test('match-round2: custom CRUD and capacity preserve the original 200 profiles', async()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const disk=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,String(v)),removeItem:k=>disk.delete(k)}});
  try {
    const p={...api.MATCH_PROFILES[0],id:'custom_test_0',name:'测试',avatarImageId:'match_avatar_custom_test_0_test'};
    await api.changeMatchCustomProfile(p.id,p);
    let list=await api.loadMatchCustomProfiles();
    assert.equal(list.length,1);
    assert.equal(api.findMatchProfile(p.id,list).name,'测试');
    assert.equal(api.getCombinedMatchProfiles(list).length,201);
    assert.equal(api.MATCH_PROFILES.length,200);
    assert.equal(api.normalizeMatchCustomProfile({...p,age:17}),null);
    for(let i=1;i<30;i++)await api.changeMatchCustomProfile('custom_test_'+i,{...p,id:'custom_test_'+i});
    await assert.rejects(()=>api.changeMatchCustomProfile('custom_test_30',{...p,id:'custom_test_30'}),/30/);
    await api.changeMatchCustomProfile(p.id,{...p,name:'更新'});
    list=await api.changeMatchCustomProfile('custom_test_1');
    assert.equal(list.length,29);
    assert.equal(list.find(x=>x.id===p.id).name,'更新');
  } finally {if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;}
});


test('match-round2: actual model payload keeps the new image, quote and reaction but no private generated image or hardware', async t=>{
  useMatchMediaStorage(t);
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy?.();delete globalThis.__YCY_DEVICE_MANAGER__;});
  const profile=api.MATCH_PROFILES[0], room=api.createMatchRoom(profile);
  room.messages[0]={...room.messages[0],reaction:'🔥'};
  room.messages.push({...api.makeMatchMessage('assistant','private_picture_fixture','generated'),reaction:'😂'});
  const upload=api.makeMatchMessage('user','看看这个','upload',{quotedText:'quoted_fixture'});
  room.messages.push(upload);
  assert.equal(await api.saveMatchImage(upload.id,IMAGE_FIXTURE),true);
  let request;
  globalThis.fetch=async (_,init)=>{request=JSON.parse(init.body);return Response.json({choices:[{message:{role:'assistant',content:'收到。'}}]});};
  const config={baseUrl:'https://example.invalid/v1',apiKey:'fixture-only',model:'fixture',temperature:.7,selectedPersonaId:'custom'};
  await api.generateMatchReplyRich(profile,{...room,settings:{hardwareEnabled:true}},config,new AbortController().signal,{emergencyLocked:true});
  const payload=JSON.stringify(request.messages);
  assert.match(payload,/quoted_fixture/);
  assert.match(payload,/🔥/u);
  assert.match(payload,/data:image/);
  assert.doesNotMatch(payload,/private_picture_fixture|😂/u);
  assert.ok(!request.tools?.length);
});
test('match-round2: custom avatar with room reload and deletion cleanup; wallpaper bytes never join room metadata', async t=>{
  const disk=useMatchMediaStorage(t);
  const p={...api.MATCH_PROFILES[0],id:'custom_media',name:'本地角色',avatarImageId:'match_avatar_custom_media_1'};
  const bg='match_bg_custom_media_1';
  await api.saveMatchImage(p.avatarImageId,IMAGE_FIXTURE);
  await api.changeMatchCustomProfile(p.id,p);
  await api.saveMatchImage(bg,IMAGE_FIXTURE);
  const room={...api.createMatchRoom(p),settings:{wallpaperPreset:'custom',wallpaperDim:.55,wallpaperImageId:bg}};
  assert.equal(await api.saveMatchRooms({[p.id]:room}),true);
  assert.ok(!disk.get(api.MATCH_ROOMS_KEY).includes('base64'));
  assert.deepEqual((await api.loadMatchRooms())[p.id].settings,room.settings);
  await api.changeMatchCustomProfile(p.id);
  assert.equal(await api.loadMatchImage(p.avatarImageId),null);
  await api.removeMatchImage(bg);
  assert.equal(await api.loadMatchImage(bg),null);
});


const matchRound3Config={baseUrl:'https://example.invalid/v1',apiKey:'fixture-only',model:'fixture',temperature:.7,selectedPersonaId:'custom'};
function mockMatchRound3Model(t, respond) {
  const old=globalThis.fetch, requests=[];
  t.after(()=>{globalThis.fetch=old;globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy?.();delete globalThis.__YCY_DEVICE_MANAGER__;});
  globalThis.fetch=async (_,init)=>{const body=JSON.parse(init.body);requests.push(body);return Response.json({choices:[{message:{role:'assistant',content:respond(body,requests.length)}}]});};
  return requests;
}
test('match-round3: draft consumes fenced JSON after reasoning and passes presentation',async t=>{
  useMatchMediaStorage(t);
  const profile={...api.MATCH_PROFILES[0],gender:'女',presentation:'伪娘'};
  const requests=mockMatchRound3Model(t,()=>'<think>不应解析 {错误}</think>\n'+String.fromCharCode(96).repeat(3)+'json\n{"scene":"夜风","voice":"轻声","opener":"你也来啦","sampleReplies":["嗯","听你说完再回答"]}\n'+String.fromCharCode(96).repeat(3));
  const draft=await api.draftMatchCustomProfile(profile,matchRound3Config,new AbortController().signal);
  assert.equal(draft.opener,'你也来啦');
  assert.deepEqual(draft.sampleReplies,['嗯','听你说完再回答']);
  assert.ok(JSON.stringify(requests[0].messages).includes('伪娘'));
});
test('match-round3: author lookup normalizes group and preserves safe samples and palette',()=>{
  const builtIn=api.MATCH_PROFILES[0];
  assert.equal(api.MATCH_PROFILES.length,200);
  const p=api.normalizeMatchCustomProfile({...builtIn,id:'custom_group',presentation:'伪娘',gender:'男',color:'hsl(211 40% 50%)',sampleReplies:[' 好 ',' 更长一句 ']});
  assert.equal(p.gender,'女');
  assert.ok(api.matchesMatchGroup(p,'女'));
  assert.ok(api.matchesMatchGroup(p,'伪娘'));
  assert.equal(api.matchesMatchGroup(p,'男'),false);
  assert.equal(p.color,'hsl(211 40% 50%)');
  assert.deepEqual(p.sampleReplies,['好','更长一句']);
  assert.notEqual(api.normalizeMatchCustomProfile({...p,color:'url(https://example.invalid)'}).color,'url(https://example.invalid)');
});
test('match-round3: transfer validates input and emits portable image without device asset id',async t=>{
  useMatchMediaStorage(t);
  const {profile,avatar}=api.mapTavernToMatch({name:' 练习 ',description:'描述',scenario:'海边',firstMessage:'你好',avatar:IMAGE_FIXTURE},'custom_fixture');
  assert.equal(profile.age,18);assert.equal(profile.scene,'海边');assert.equal(profile.voice,'描述');assert.equal(avatar,IMAGE_FIXTURE);
  const key='match_avatar_custom_fixture_a';await api.saveMatchImage(key,avatar);
  const raw=await api.serializeMatchProfileFile({...profile,avatarImageId:key});
  assert.ok(!raw.includes(key));
  const parsed=api.parseMatchProfileFile(raw,'custom_other');
  assert.equal(parsed.profile.id,'custom_other');assert.equal(parsed.avatar,IMAGE_FIXTURE);
  const invalid=JSON.parse(raw);invalid.avatar='https://example.invalid/image';
  assert.throws(()=>api.parseMatchProfileFile(JSON.stringify(invalid)),/头像/);
  invalid.avatar=undefined;invalid.profile.age=16;
  assert.throws(()=>api.parseMatchProfileFile(JSON.stringify(invalid)),/18/);
});
test('match-round3: broken custom storage does not prevent built-in rooms or erase custom room keys',async t=>{
  const mem=useMatchMediaStorage(t), p=api.MATCH_PROFILES[0], room=api.createMatchRoom(p);
  mem.set(api.MATCH_CUSTOM_PROFILES_KEY,'{');
  mem.set(api.MATCH_ROOMS_KEY,JSON.stringify({[p.id]:room,custom_hidden:{...room,profileId:'custom_hidden'}}));
  mem.set(api.MATCH_FAVORITES_KEY,JSON.stringify([p.id,'custom_hidden']));
  await assert.rejects(api.loadMatchCustomProfiles);
  const rooms=await api.loadMatchRooms();
  assert.ok(rooms[p.id]);assert.ok(rooms.custom_hidden);
  assert.equal(await api.saveMatchFavorites([p.id,'custom_hidden']),true);
  assert.deepEqual(await api.loadMatchFavorites(),[p.id,'custom_hidden']);
});
test('match-round3: migration snapshot carries JSON types for four keys and the existing room map',t=>{
  const disk=useMatchMediaStorage(t);
  const data={ycy_match_custom_profiles_v1:[], ycy_match_settings_v1:{theme:'light'}, ycy_match_branches_v1:{}, ycy_match_moments_v1:[],[api.MATCH_ROOMS_KEY]:{}};
  for(const [k,v] of Object.entries(data))disk.set(k,JSON.stringify(v));
  const out=api.SignInCodeEngine.generateSignInCode();
  for(const [k,v] of Object.entries(data))assert.deepEqual(JSON.parse(out.jsonStr).snapshot[k].value,v,k);
  const result=api.SignInCodeEngine.restoreFromCode(out.jsonStr,{dryRun:true,mode:'overwrite'});
  assert.ok(result.success,result.message);
});
test('match-round3: clearing history only clears milestones and call stats for full reset',()=>{
  const p=api.MATCH_PROFILES[0], initial=api.createMatchRoom(p);
  const room=api.appendMatchMessage({...initial,textMessageCount:50,callCount:4,callTotalSec:100},api.makeMatchMessage('assistant','一张图片','generated',{aiImageContext:'风景'}));
  assert.ok(room.milestones.some(m=>m.kind==='selfie'));
  assert.ok(room.milestones.some(m=>m.kind==='text50'));
  const reset=api.resetMatchRoom(room,p,false).room;
  assert.deepEqual(reset.milestones.map(m=>m.kind),['first']);
  assert.equal(reset.callCount,undefined);
  const kept=api.resetMatchRoom(room,p,true).room;
  assert.deepEqual(kept.milestones,room.milestones);
  assert.equal(kept.callTotalSec,100);
});
test('match-round3: branch switch at capacity preserves current transcript and authorization; deletion returns assets',async t=>{
  useMatchMediaStorage(t);
  const p=api.MATCH_PROFILES[0], image=api.makeMatchMessage('assistant','', 'generated');
  const original=api.appendMatchMessage(api.createMatchRoom(p),image);
  const stored=await api.addMatchBranch({...original,settings:{hardwareEnabled:true}},'原先');
  for(let i=1;i<5;i++)await api.addMatchBranch(original,'备用 '+i);
  await assert.rejects(api.addMatchBranch(original,'第六条'),/5/);
  const main=api.appendMatchMessage(api.createMatchRoom(p),api.makeMatchMessage('user','现在'));
  await api.saveMatchRooms({[p.id]:main});
  const {room}=await api.switchMatchBranch(main,stored.id,next=>api.saveMatchRooms({[p.id]:next}));
  assert.equal(room.messages.at(-1).id,image.id);
  assert.equal(room.settings,undefined);
  const rows=await api.loadMatchBranches(p.id);
  assert.equal(rows.length,5);assert.ok(rows.some(b=>b.room.messages.at(-1).content==='现在'));
  assert.deepEqual(await api.unreferencedMatchBranchImages(p.id,[image.id,'loose']),['loose']);
  assert.ok((await api.deleteMatchBranches(p.id)).includes(image.id));
  assert.deepEqual(await api.loadMatchBranches(p.id),[]);
});
test('match-round3: moments persistence clamps 40, updates likes and comments and does not send clock metadata',async t=>{
  useMatchMediaStorage(t);
  const p=api.MATCH_PROFILES[0], clock=2537441744000;
  const requests=mockMatchRound3Model(t,(_,n)=>n===1?JSON.stringify({posts:[{id:p.id,text:'听了一首歌',mood:'放松'}]}):JSON.stringify({reply:'分享给你'}));
  const fresh=await api.generateMatchMoments([p],matchRound3Config,new AbortController().signal,clock);
  const m=fresh[0];assert.equal(m.at,clock);
  await api.updateMatchMoments(()=>[{...m},...Array.from({length:50},(_,i)=>({...m,id:'test_'+i}))]);
  const f=await api.toggleMatchMomentLike(m.id);assert.equal(f[0].liked,true);assert.equal(f.length,40);
  const reply=await api.generateMatchMomentComment(p,m,'我也喜欢',matchRound3Config,new AbortController().signal);
  const next=await api.commentMatchMoment(m.id,'我也喜欢',reply.reply);
  assert.equal(next[0].comments[0].reply,'分享给你');
  for(const r of requests){assert.ok(!r.tools?.length);assert.doesNotMatch(JSON.stringify(r.messages),new RegExp(String(clock)+'|weekday|timestamp'));}
  assert.equal((await api.removeMatchMomentsForProfile(p.id)).length,0);
});
test('match-round3: one-turn director guidance stays out of bubbles and respects room length override',async t=>{
  useMatchMediaStorage(t);
  const p=api.MATCH_PROFILES[0],room=api.appendMatchMessage(api.createMatchRoom(p),api.makeMatchMessage('user','你好'));
  const requests=mockMatchRound3Model(t,()=> '收到。');
  const dir='这个回合只用温柔语气';
  const options={globalSettings:{...api.DEFAULT_MATCH_GLOBAL_SETTINGS,jailbreakMode:'off',replyLength:'long'}};
  await api.generateMatchReplyRich(p,{...room,settings:{replyLength:'short'}},matchRound3Config,new AbortController().signal,{...options,directorNote:dir});
  await api.generateMatchReplyRich(p,room,matchRound3Config,new AbortController().signal,options);
  const first=requests[0].messages,second=requests[1].messages;
  assert.match(first.find(m=>m.role==='system').content,/80～160/);
  assert.ok(first.find(m=>m.role==='system').content.includes(dir));
  assert.ok(!first.filter(m=>m.role==='user').some(m=>String(m.content).includes(dir)));
  assert.ok(!JSON.stringify(second).includes(dir));assert.ok(!JSON.stringify(room.messages).includes(dir));
});
test('match-round3: favorite custom role contributes cohort preference and stats remain local',()=>{
  const p=api.normalizeMatchCustomProfile({...api.MATCH_PROFILES[0],id:'custom_preference',style:'慢热'});
  const similar={...p,id:'another'};
  const room={...api.createMatchRoom(p),callCount:1,callTotalSec:13};
  room.messages[0].reaction='❤️';
  const weight=api.buildMatchPreference([p.id],{[p.id]:room},[p]);
  const noCustom=api.buildMatchPreference([p.id],{[p.id]:room});
  assert.ok(weight(similar)>noCustom(similar));
  assert.equal(api.getMatchInteractionStats(room).favoriteReaction,'❤️');
  assert.equal(api.getMatchInteractionStats(room).callTotalSec,13);
});


test('match-round3: failed branch write keeps both durable lines and recovers pending switch',async t=>{
  useMatchMediaStorage(t);
  const p=api.MATCH_PROFILES[0];
  const target=api.appendMatchMessage(api.createMatchRoom(p),api.makeMatchMessage('user','分支内容'));
  const main=api.appendMatchMessage(api.createMatchRoom(p),api.makeMatchMessage('user','原主线'));
  const b=await api.addMatchBranch(target,'备用');
  await api.saveMatchRooms({[p.id]:main});
  await assert.rejects(api.switchMatchBranch(main,b.id,async()=>false),/保留/);
  assert.equal((await api.loadMatchRooms())[p.id].messages.at(-1).content,'原主线');
  assert.equal((await api.loadMatchBranches(p.id))[0].room.messages.at(-1).content,'分支内容');
});
test('match-round3: generated games reject repeated questions and exclude manual image/time metadata',async t=>{
  useMatchMediaStorage(t);
  const p=api.MATCH_PROFILES[0],room=api.createMatchRoom(p);
  const secret=2537441744999;
  room.messages.push({...api.makeMatchMessage('user','聊天文本'),timestamp:secret},api.makeMatchMessage('assistant','MANUAL_PRIVATE_PICTURE_FIXTURE','generated'));
  const requests=mockMatchRound3Model(t,()=>JSON.stringify({questions:['旧题','新题 1','新题 1','新题 2']}));
  assert.deepEqual(await api.generateMatchGameQuestions(matchRound3Config,new AbortController().signal,p,room,'快问快答',['旧题']),['新题 1','新题 2']);
  const prompt=JSON.stringify(requests[0].messages);
  assert.match(prompt,/聊天文本/);assert.ok(!prompt.includes(String(secret)));assert.ok(!prompt.includes('MANUAL_PRIVATE_PICTURE_FIXTURE'));
});


test('match-round4: custom timeline reload and switch survive an unrelated room write',async t=>{
 const disk=useMatchMediaStorage(t);
 disk.set(api.MATCH_CUSTOM_PROFILES_KEY,'[]');
 const p=api.normalizeMatchCustomProfile({...api.MATCH_PROFILES[0],id:'custom_r4_branch',name:'分支角色'});
 await api.changeMatchCustomProfile(p.id,p);
 const named=api.appendMatchMessage(api.createMatchRoom(p),api.makeMatchMessage('user','自建分支'));
 const main=api.appendMatchMessage(api.createMatchRoom(p),api.makeMatchMessage('user','自建主线'));
 const snap=await api.addMatchBranch(named,'甲');
 await api.saveMatchRooms({[p.id]:main});
 await api.addMatchBranch(api.createMatchRoom(api.MATCH_PROFILES[0]),'另一房间');
 assert.equal((await api.loadMatchBranches(p.id))[0].room.messages.at(-1).content,'自建分支');
 const switched=await api.switchMatchBranch(main,snap.id,next=>api.saveMatchRooms({[p.id]:next}));
 assert.equal(switched.room.messages.at(-1).content,'自建分支');
 assert.equal((await api.loadMatchBranches(p.id))[0].room.messages.at(-1).content,'自建主线');
});
test('match-round4: quote swipe does not inherit scroll container veto or catch vertical motion',()=>{
 const ui=readFileSync('src/components/match/MatchChatView.tsx','utf8');
 assert.doesNotMatch(ui,/closest\([^)]*data-allow-scroll/);assert.match(ui,/currentTarget\.animate/);
 assert.equal(api.shouldMatchQuoteSwipe(63,10),true);assert.equal(api.shouldMatchQuoteSwipe(63,53),false);
 assert.equal(api.shouldMatchQuoteSwipe(56,0),false);assert.equal(api.shouldMatchQuoteSwipe(-90,0),false);
});
test('match-round4: wide avatar is held for compression, malformed and remote images are rejected',()=>{
 const big='data:image/png;base64,'+btoa(atob(IMAGE_FIXTURE.split(',')[1])+'\x00'.repeat(360000));
 assert.ok(big.length>420000);assert.equal(api.normalizeMatchImage(big),null);
 assert.equal(api.mapTavernToMatch({name:'头像',avatar:big}).avatar,big);
 const file=JSON.stringify({format:'ycy-match-profile',version:1,profile:{name:'头像',age:31,gender:'女',opener:'你好'},avatar:big});
 assert.equal(api.parseMatchProfileFile(file).avatar,big);
 assert.equal(api.readMatchRawAvatar('data:image/png;base64,'+btoa('not actually PNG')),undefined);
 assert.equal(api.readMatchRawAvatar('https://example.invalid/x.png'),undefined);
 assert.equal(api.matchProfileExportName('甲/乙:*'),'匹配角色_甲_乙__.json');
 const ui=readFileSync('src/components/match/MatchDiscoveryModal.tsx','utf8');
 assert.ok(ui.indexOf('await store.hydrateLargeData()')<ui.indexOf('store.getCards()'));
});
test('match-round4: moments rotate the oldest authors and invalid dates have a local fallback',async t=>{
 useMatchMediaStorage(t);
 const list=api.MATCH_PROFILES.slice(0,7);
 const posts=list.map((p,i)=>({id:'m'+i,profileId:p.id,text:'条目'+i,at:i+1,comments:[],liked:false,mood:'随手记'}));
 const first=api.pickMatchMomentRoster(list,posts,3,()=>.5);
 const second=api.pickMatchMomentRoster(list,posts.map(m=>first.some(p=>p.id===m.profileId)?{...m,at:100}:m),3,()=>.5);
 assert.deepEqual(first,list.slice(0,3));assert.deepEqual(second,list.slice(3,6));
 assert.equal(api.formatMatchMomentDate(0),'刚刚');
 await api.updateMatchMoments(()=>posts);assert.equal((await api.deleteMatchMoment('m0')).length,6);
});
test('match-round4: director draft is consumed after resolved model result, never before',()=>{
 const src=readFileSync('src/views/MatchView.tsx','utf8');
 const split='src/components/match/useMatchReplies.ts';
 const send=existsSync(split)?readFileSync(split,'utf8'):src.slice(src.indexOf('  const send ='),src.indexOf('  const handleRegenerate'));
 const composer=src+readFileSync('src/components/match/MatchComposer.tsx','utf8');
 const completed=send.indexOf('const result = await generateMatchReplyRich');
 assert.ok(completed>0);assert.ok(send.indexOf('if(directorNote){setDirectors')>completed);
 assert.match(composer,/温柔一点/);assert.match(composer,/微信短句/);
});
test('match-round4: local stats handle midnight and display readable call duration without prompt injection',()=>{
 assert.equal(api.formatMatchCallDuration(59),'59 秒');
 assert.equal(api.formatMatchCallDuration(125),'2 分 5 秒');
 const first=new Date(2026,1,27,23,57), now=new Date(2026,1,28,0,2);
 assert.equal(api.matchKnownLocalDays(first.getTime(),now),2);
 assert.equal(api.matchKnownLocalDays(now.getTime(),first),1);
 const p=api.MATCH_PROFILES[0],room=api.createMatchRoom(p);
 room.milestones[0].at=first.getTime();
 assert.doesNotMatch(api.buildMatchSystemParts(p,room,api.DEFAULT_MATCH_GLOBAL_SETTINGS,'',false,'normal').systemPrompt,/相识第|2026/);
});
test('match-round4: voice slider previews immediately and persists after a bounded delay',()=>{
 const ui=readFileSync('src/components/match/MatchRoomExtras.tsx','utf8');
 assert.match(ui,/ambient\.setVolume\(value\)/);assert.match(ui,/setTimeout\(flush,200\)/);
 assert.match(ui,/value=\{volume\}/);assert.match(ui,/onPointerUp=\{flush\}/);
});
test('match-round4: voice messages keep original text across reload, voice length is bounded',()=>{
 const p=api.MATCH_PROFILES[0],m=api.makeMatchMessage('assistant','你好🙂，这是一条语音。',undefined,{voiceMode:true});
 const room=api.appendMatchMessage(api.createMatchRoom(p),m);
 const parsed=api.parseMatchRooms(JSON.stringify({[p.id]:room}))[p.id].messages.at(-1);
 assert.equal(parsed.voiceMode,true);assert.equal(parsed.content,m.content);
 assert.equal(api.estimateMatchVoiceSeconds('你好'),2);assert.equal(api.estimateMatchVoiceSeconds('说'.repeat(45)),10);assert.equal(api.estimateMatchVoiceSeconds('说'.repeat(1000)),60);
 assert.equal(api.makeMatchMessage('user','x',undefined,{voiceMode:true}).voiceMode,undefined);
});
test('match-round4: mark all as read preserves IDs and tags; swipe recognizes both axes',()=>{
 const p=api.MATCH_PROFILES[0],r={...api.createMatchRoom(p),unread:true,settings:{tag:'crush'}};
 const next=api.markMatchRoomsRead({[p.id]:r});
 assert.equal(next[p.id].unread,false);assert.equal(r.unread,true);assert.equal(next[p.id].settings.tag,'crush');
 assert.equal(api.matchSwipeDirection(100,18),'chat');assert.equal(api.matchSwipeDirection(-100,18),'skip');assert.equal(api.matchSwipeDirection(100,105),null);
});
test('match-round4: group CRUD, durable limit and disable missing members by pruning',async t=>{
 useMatchMediaStorage(t);
 const members=api.MATCH_PROFILES.slice(0,2).map(p=>p.id);
 await assert.rejects(api.createMatchGroup([members[0],members[0]],'重复',''),/两位/);
 const g=await api.createMatchGroup(members,'初始','雨天');
 await api.editMatchGroup(g.id,'改名','测试');
 assert.equal((await api.loadMatchGroups())[0].name,'改名');
 for(let i=1;i<8;i++)await api.createMatchGroup(members,'组'+i,'');
 await assert.rejects(api.createMatchGroup(members,'第9个',''),/8/);
 await api.deleteMatchGroup(g.id);assert.equal((await api.loadMatchGroups()).length,7);
 await api.pruneMatchGroupsForProfile(members[1]);assert.equal((await api.loadMatchGroups()).length,0);
});
test('match-round4: groups preserve speaker order and never send hardware, timestamps or image metadata',async t=>{
 useMatchMediaStorage(t);
 const [a,b]=api.MATCH_PROFILES.slice(0,2);
 const requests=mockMatchRound3Model(t,()=> '说了一句。');
 const g=await api.createMatchGroup([a.id,b.id],'旅行计划','找个话题');
 const u={...api.makeMatchMessage('user','你俩怎么看？'),timestamp:2537441744999};
 let live=await api.appendMatchGroupMessage(g.id,u,undefined);
 assert.deepEqual(api.orderMatchGroupMembers(live,b.id),[b.id,a.id]);
 const settings={...api.DEFAULT_MATCH_GLOBAL_SETTINGS,jailbreakMode:'off'};
 const m=await api.generateMatchGroupLine(live,b,[a,b],matchRound3Config,settings,new AbortController().signal);
 live=await api.appendMatchGroupMessage(g.id,m,u.id);
 assert.deepEqual(api.orderMatchGroupMembers(live,undefined,true),[a.id]);
 await api.generateMatchGroupLine(live,a,[a,b],matchRound3Config,settings,new AbortController().signal);
 assert.match(JSON.stringify(requests[1].messages),/另一位 AI/);assert.ok(JSON.stringify(requests[1].messages).includes(b.name));
 for(const payload of requests){assert.ok(!payload.tools?.length);assert.doesNotMatch(JSON.stringify(payload.messages),/2537441744999|image_url/);}
 assert.deepEqual(api.normalizeMatchGroup({...g,messages:[{...u,imageKind:'upload'}]}).messages,[]);
 await assert.rejects(api.appendMatchGroupMessage(g.id,{...u,id:'late'},undefined),/已变化/);
});
test('match-round4: migration snapshot includes group list and can validate restore',t=>{
 const disk=useMatchMediaStorage(t);
 disk.set('ycy_match_groups_v1','[]');
 const out=api.SignInCodeEngine.generateSignInCode();
 assert.deepEqual(JSON.parse(out.jsonStr).snapshot.ycy_match_groups_v1.value,[]);
 assert.equal(api.SignInCodeEngine.restoreFromCode(out.jsonStr,{dryRun:true,mode:'overwrite'}).success,true);
});
test('match-round4: gifts increase affinity by three, preserve draft and unlock one milestone',()=>{
 const p=api.MATCH_PROFILES[0], room={...api.createMatchRoom(p),draft:'不改旧草稿',affinity:34};
 const r=api.applyMatchGift(room,{id:'latte',note:'给你'});
 assert.equal(r.affinity,37);assert.equal(r.draft,'不改旧草稿');
 assert.deepEqual(r.messages.at(-1).gift,{id:'latte',note:'给你'});
 assert.equal(api.applyMatchGift(r,{id:'stars'}).milestones.filter(m=>m.kind==='gift').length,1);
 assert.throws(()=>api.applyMatchGift(r,{id:'unknown'}),/未知/);
 const restored=api.parseMatchRooms(JSON.stringify({[p.id]:r}))[p.id];assert.equal(restored.messages.at(-1).gift.id,'latte');
});
test('match-round4: remark, tags, call metadata normalize and moods ignore utility/non-AI bubbles',()=>{
 const p=api.MATCH_PROFILES[0];let room={...api.createMatchRoom(p),settings:{remarkName:'备注'.repeat(13),tag:'night',moodOverride:'温柔'}};
 const mood=api.makeMatchMessage('assistant','有点脸红');
 room=api.appendMatchMessage(room,mood);
 const record=api.makeMatchMessage('assistant','哈哈',undefined,{callMeta:{direction:'incoming',status:'missed',durationSec:100}});
 room=api.appendMatchMessage(room,record);
 room=api.appendMatchMessage(room,api.makeMatchMessage('user','我好开心'));
 const saved=api.parseMatchRooms(JSON.stringify({[p.id]:room}))[p.id];
 assert.equal(saved.settings.remarkName.length,20);assert.equal(saved.settings.tag,'night');assert.equal(saved.settings.moodOverride,'温柔');
 assert.deepEqual(saved.messages.at(-2).callMeta,{direction:'incoming',status:'missed',durationSec:0});
 assert.equal(api.inferMatchMood(saved.messages).label,'害羞');
 assert.equal(api.inferMatchMood([]).label,'平静');
 assert.equal(api.normalizeRoomSettings({tag:'constructor',moodOverride:'假'})?.tag,undefined);
});


test('match-round5: promises are bounded and normalize invalid rows plus Unicode duplicate titles',()=>{
 const rows=Array.from({length:22},(_,i)=>({id:'good_'+i,title:'约定 '+i,createdAt:i,done:false}));
 const out=api.normalizeMatchPromises([{id:'x',title:' Ａ '},{id:'y',title:'a'},{id:'bad/id',title:'无效'},...rows]);
 assert.equal(out.length,20);assert.equal(out[0].title,'Ａ');
 assert.ok(!out.some(p=>p.id==='y'||p.id==='bad/id'));
});
test('match-round5: promise switching gives reward once, creates milestone and full reset clears promises',()=>{
 const p=api.MATCH_PROFILES[0];
 const initial={...api.createMatchRoom(p),affinity:17};
 const planned=api.applyMatchPromiseAction(initial,{kind:'add',titles:['下次聊这本书']},42);
 const id=planned.promises[0].id;
 const done=api.applyMatchPromiseAction(planned,{kind:'toggle',id},43);
 assert.equal(done.affinity,19);assert.equal(done.promises[0].doneAt,43);assert.ok(done.milestones.some(m=>m.kind==='promise'));
 const again=api.applyMatchPromiseAction(api.applyMatchPromiseAction(done,{kind:'toggle',id},44),{kind:'toggle',id},45);
 assert.equal(again.affinity,19);
 const saved=api.parseMatchRooms(JSON.stringify({[p.id]:done}))[p.id];
 assert.equal(saved.promises[0].title,'下次聊这本书');
 assert.deepEqual(api.resetMatchRoom(saved,p,false).room.promises,[]);
 assert.equal(api.resetMatchRoom(saved,p,true).room.promises.length,1);
});
test('match-round5: only three open promises enter memory slot and timestamps never do',()=>{
 const p=api.MATCH_PROFILES[0],room=api.createMatchRoom(p);
 room.promises=[0,1,2,3,4].map(i=>({id:'px'+i,title:'小约定'+i,done:i===4,createdAt:2537441744910+i}));
 const {memorySlot}=api.buildMatchSystemParts(p,room,api.DEFAULT_MATCH_GLOBAL_SETTINGS,'',false,'normal');
 assert.match(memorySlot,/尚未兑现的小约定/);
 assert.match(memorySlot,/小约定3[\s\S]*小约定2[\s\S]*小约定1/);
 assert.doesNotMatch(memorySlot,/小约定0|小约定4|25374417449/);
});
test('match-round5: fate accepts only canonical coin/dice results, validates draw count and persists metadata',()=>{
 assert.equal(api.rollMatchFate('coin','谁开口',[],()=>0).result,'正面');
 assert.equal(api.rollMatchFate('dice','奇偶',[],()=>.999).result,'6');
 assert.equal(api.rollMatchFate('draw','选一个',['看书','咖啡','散步'],()=>.5).result,'咖啡');
 assert.throws(()=>api.rollMatchFate('draw','',['a','a']),/2–6/);
 assert.equal(api.normalizeMatchFate({kind:'dice',result:'7'}),undefined);
 const p=api.MATCH_PROFILES[0],m=api.makeMatchFateMessage({kind:'coin',result:'反面',prompt:'你先说'});
 const r=api.appendMatchMessage(api.createMatchRoom(p),m);
 assert.deepEqual(api.parseMatchRooms(JSON.stringify({[p.id]:r}))[p.id].messages.at(-1).fateMeta,m.fateMeta);
 assert.match(api.formatMatchPromptMessage(m,true),/请尊重结果接戏.*反面.*你先说/);
});
test('match-round5: actual private-chat payload includes fate outcome but no generated-photo metadata',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[0], m=api.makeMatchFateMessage({kind:'draw',result:'海边散步'});
 const room=api.appendMatchMessage(api.appendMatchMessage(api.createMatchRoom(p),api.makeMatchMessage('assistant','ROUND5_PRIVATE_IMAGE','generated')),m);
 const requests=mockMatchRound3Model(t,()=> '就去海边吧。');
 await api.generateMatchReplyRich(p,room,matchRound3Config,new AbortController().signal,{globalSettings:{...api.DEFAULT_MATCH_GLOBAL_SETTINGS,jailbreakMode:'off'},emergencyLocked:true});
 const payload=JSON.stringify(requests[0].messages);
 assert.match(payload,/请尊重结果接戏.*海边散步/);assert.doesNotMatch(payload,/ROUND5_PRIVATE_IMAGE/);
 assert.ok(!requests[0].tools?.length);
});
test('match-round5: letter storage enforces both caps, favorite and deletion',async t=>{
 const disk=useMatchMediaStorage(t);disk.set('ycy_match_letters_v1','[]');
 const all=Array.from({length:144},(_,i)=>({id:'letter_'+i,profileId:'profile_'+(i%11),title:'信 '+i,body:'正文',sign:'TA',createdAt:i+1,favorite:false}));
 const normalized=api.normalizeMatchLetters(all);
 assert.equal(normalized.length,120);
 for(const id of new Set(all.map(l=>l.profileId)))assert.ok(normalized.filter(l=>l.profileId===id).length<=12);
 const seed=all[0];await api.saveMatchLetter(seed);
 assert.equal((await api.toggleMatchLetterFavorite(seed.profileId,seed.id))[0].favorite,true);
 assert.deepEqual(await api.deleteMatchLetter(seed.profileId,seed.id),[]);
});
test('match-round5: room association cleanup removes letters, moments and groups only for the chosen character',async t=>{
 const disk=useMatchMediaStorage(t);disk.set('ycy_match_letters_v1','[]');disk.set('ycy_match_groups_v1','[]');disk.set('ycy_match_moments_v1','[]');
 const [p,q,r]=api.MATCH_PROFILES;
 const create=(x,n)=>({id:'test_letter_'+n,profileId:x.id,title:'信',body:'内容',sign:'落款',createdAt:n,favorite:false});
 await api.saveMatchLetter(create(p,1));await api.saveMatchLetter(create(q,2));
 await api.updateMatchMoments(()=>[p,q].map(x=>({id:x.id,profileId:x.id,text:'动态',at:10})));
 await api.createMatchGroup([p.id,q.id],'移除','');await api.createMatchGroup([q.id,r.id],'保留','');
 await api.pruneMatchRoomSocialData(p.id);
 assert.equal((await api.loadMatchLetters(p.id)).length,0);assert.equal((await api.loadMatchLetters(q.id)).length,1);
 assert.deepEqual((await api.loadMatchMoments()).map(m=>m.profileId),[q.id]);
 assert.deepEqual((await api.loadMatchGroups()).map(g=>g.name),['保留']);
});
test('match-round5: migration includes a restorable letters list and rejects malformed blobs',t=>{
 const disk=useMatchMediaStorage(t);disk.set('ycy_match_letters_v1','[]');
 const data=api.SignInCodeEngine.generateSignInCode(),out=JSON.parse(data.jsonStr);
 assert.deepEqual(out.snapshot.ycy_match_letters_v1.value,[]);
 assert.ok(api.SignInCodeEngine.restoreFromCode(data.jsonStr,{dryRun:true,mode:'overwrite'}).success);
 out.snapshot.ycy_match_letters_v1.value={};
 assert.equal(api.SignInCodeEngine.restoreFromCode(JSON.stringify(out),{dryRun:true,mode:'overwrite'}).success,false);
});
test('match-round5: online letter request has character context without wall-clock or utility metadata',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[1],now=2537441744999,room=api.createMatchRoom(p);
 room.messages.push({...api.makeMatchMessage('user','我很喜欢海边'),timestamp:now});
 room.messages.push(api.makeMatchMessage('assistant','通话记录 fixture',undefined,{callMeta:{direction:'incoming',status:'connected',durationSec:30}}));
 const requests=mockMatchRound3Model(t,()=>JSON.stringify({title:'海风',body:'我会记得你喜欢海边。',sign:'TA'}));
 const letter=await api.generateMatchLetter(p,room,matchRound3Config,new AbortController().signal,now);
 assert.equal(letter.createdAt,now);assert.equal(letter.title,'海风');
 const prompt=JSON.stringify(requests[0].messages);
 assert.match(prompt,/我很喜欢海边/);assert.doesNotMatch(prompt,/2537441744999|通话记录 fixture/);
 assert.ok(!requests[0].tools?.length);
});
test('match-round5: group drafts, scene and operations persist without deleting other groups',async t=>{
 const disk=useMatchMediaStorage(t);disk.set('ycy_match_groups_v1','[]');
 const [a,b,c]=api.MATCH_PROFILES;
 const g=await api.createMatchGroup([a.id,b.id],'主群','');
 const untouched=await api.createMatchGroup([a.id,c.id],'另一个群','另一个场景');
 const u=api.makeMatchMessage('user','你好');
 const m={...api.makeMatchMessage('assistant','旧回复'),speakerId:a.id};
 const n={...api.makeMatchMessage('assistant','后发言'),speakerId:b.id};
 let r=await api.appendMatchGroupMessage(g.id,u,undefined);r=await api.appendMatchGroupMessage(g.id,m,u.id);r=await api.appendMatchGroupMessage(g.id,n,m.id);
 assert.deepEqual(api.orderMatchGroupMembers(r),[b.id,a.id]);
 assert.deepEqual(api.orderMatchGroupMembers(r,a.id),[a.id,b.id]);
 assert.deepEqual(api.orderMatchGroupMembers(r,undefined,true),[a.id]);
 await api.saveMatchGroupDraft(g.id,'保留原草稿');r=await api.setMatchGroupScene(g.id,'下雨','新开场');
 assert.equal(r.scene,'下雨');assert.match(r.draft,/保留原草稿.*新开场/s);
 r=await api.replaceMatchGroupReply(g.id,n.id,n.id,{...n,content:'新回复'});assert.equal(r.messages.at(-1).content,'新回复');
 r=await api.deleteMatchGroupMessage(g.id,m.id);assert.equal(r.messages.length,2);
 r=await api.clearMatchGroupMessages(g.id);assert.equal(r.messages.length,0);assert.match(r.draft,/保留原草稿/);
 assert.deepEqual((await api.loadMatchGroups()).find(x=>x.id===untouched.id),untouched);
});
test('match-round5: group suggestions send a bounded text transcript and return three distinct ideas',async t=>{
 useMatchMediaStorage(t);
 const [a,b]=api.MATCH_PROFILES;
 const requests=mockMatchRound3Model(t,()=>JSON.stringify({lines:['好呀','好呀','继续说']}));
 const g={id:'group_5',name:'散步',scene:'公园',memberIds:[a.id,b.id],messages:[{...api.makeMatchMessage('user','我想听看法'),timestamp:2537441744999}]};
 const lines=await api.suggestMatchGroupReplies(g,[a,b],matchRound3Config,new AbortController().signal);
 assert.equal(new Set(lines).size,3);
 const payload=JSON.stringify(requests[0].messages);
 assert.match(payload,/我想听看法/);assert.doesNotMatch(payload,/2537441744999/);assert.ok(!requests[0].tools?.length);
});
test('match-round5: cross-room search supports case, width and multi-word queries with precise IDs',()=>{
 const [p,q]=api.MATCH_PROFILES;
 const m=api.makeMatchMessage('user','ＡＢＣ 周末咖啡'),n=api.makeMatchMessage('assistant','abc 周末散步'),other=api.makeMatchMessage('assistant','abc 缺少匹配词');
 const rooms={[p.id]:{...api.createMatchRoom(p),messages:[m,other],settings:{remarkName:'咖啡友'}},[q.id]:{...api.createMatchRoom(q),messages:[n]}};
 assert.deepEqual(api.searchAllMatchRooms(rooms,[p,q],'   '),[]);
 const hits=api.searchAllMatchRooms(rooms,[p,q],'Ａbc 周末');
 assert.equal(hits.length,2);assert.ok(hits.some(h=>h.profileId===p.id&&h.messageId===m.id&&h.displayName==='咖啡友'));
 assert.ok(hits.some(h=>h.profileId===q.id&&h.messageId===n.id));
});
test('match-round5: the local overview aggregates eligible friends without exporting date or texts',()=>{
 const [p,q]=api.MATCH_PROFILES;
 const rooms={[p.id]:{...api.createMatchRoom(p),textMessageCount:30,callTotalSec:70,affinity:40,promises:[{id:'p0',title:'仅本地',done:true,createdAt:2537441744999}]},[q.id]:{...api.createMatchRoom(q),textMessageCount:20,callTotalSec:5,affinity:30}};
 const value=api.summarizeMatchOverview(rooms,[p,q]);
 assert.deepEqual([value.friends,value.messageCount,value.callTotalSec,value.fulfilled],[2,50,75,1]);
 assert.equal(value.top.profileId,p.id);assert.doesNotMatch(JSON.stringify(value),/2537441744999|仅本地/);
});
test('match-round5: default voice preference normalizes false distinctly and shortcuts cover favorite and undo',()=>{
 assert.equal(api.normalizeRoomSettings({defaultVoiceReply:true}).defaultVoiceReply,true);
 assert.equal(api.normalizeRoomSettings({defaultVoiceReply:false}).defaultVoiceReply,false);
 assert.equal(api.normalizeRoomSettings({defaultVoiceReply:'true'})?.defaultVoiceReply,undefined);
 assert.deepEqual(['ArrowLeft','ArrowRight','ArrowUp','Backspace','z','Z','Enter'].map(api.matchSwipeShortcut),['skip','chat','favorite','undo','undo','undo',null]);
 assert.equal(Array.from(api.normalizeMatchRemark('甲'.repeat(30))).length,20);
 const ui=readFileSync('src/components/match/MatchRoomExtras.tsx','utf8');assert.match(ui,/value=\{remark\}/);assert.match(ui,/setTimeout\(flushRemark,200\)/);
});


const match6Letter=(profileId,i,favorite=false)=>({profileId,id:profileId+'_r6_'+i,title:'来信',body:'正文',sign:'TA',createdAt:i+1,favorite});
test('match-round6: room evicts oldest non-favorite rather than old favorite',async t=>{
 const disk=useMatchMediaStorage(t),id=api.MATCH_PROFILES[0].id;
 disk.set(api.MATCH_LETTERS_KEY,JSON.stringify(Array.from({length:12},(_,i)=>match6Letter(id,i,i===0))));
 const next=await api.saveMatchLetter(match6Letter(id,12));
 assert.equal(next.length,12);assert.ok(next.some(m=>m.id===match6Letter(id,0).id&&m.favorite));
 assert.ok(!next.some(m=>m.id===match6Letter(id,1).id));assert.equal(next[0].id,match6Letter(id,12).id);
});
test('match-round6: all-favorite room refuses another letter and leaves bytes unchanged',async t=>{
 const disk=useMatchMediaStorage(t),id=api.MATCH_PROFILES[0].id;
 const original=JSON.stringify(Array.from({length:12},(_,i)=>match6Letter(id,i,true)));disk.set(api.MATCH_LETTERS_KEY,original);
 await assert.rejects(api.saveMatchLetter(match6Letter(id,12)),/取消收藏或删除/);
 assert.equal(disk.get(api.MATCH_LETTERS_KEY),original);
});
test('match-round6: global cap protects favorites and refuses when all 120 are protected',async t=>{
 const disk=useMatchMediaStorage(t);
 const full=Array.from({length:120},(_,i)=>match6Letter('room'+i%12,i,true));
 disk.set(api.MATCH_LETTERS_KEY,JSON.stringify(full));
 assert.ok(api.normalizeMatchLetters([...full,match6Letter('new_room',999)]).every(x=>x.favorite));
 await assert.rejects(api.saveMatchLetter(match6Letter('new_room',999)),/120/);
});
test('match-round6: promise edit preserves identity, trims characters and rejects equivalent titles',()=>{
 const p=api.MATCH_PROFILES[0],r=api.applyMatchPromiseAction(api.createMatchRoom(p),{kind:'add',titles:['ABC','待改']},1);
 const target=r.promises.find(x=>x.title==='待改');
 assert.throws(()=>api.applyMatchPromiseAction(r,{kind:'edit',id:target.id,title:' ＡＢＣ '}),/同名/);
 const edited=api.applyMatchPromiseAction(r,{kind:'edit',id:target.id,title:' '+ '🍀'.repeat(122)+' '});
 const found=edited.promises.find(x=>x.id===target.id);assert.equal(Array.from(found.title).length,120);assert.equal(found.createdAt,target.createdAt);
});
test('match-round6: draw presets have three unique names and valid choices',()=>{
 assert.equal(api.MATCH_DRAW_PRESETS.length,3);assert.equal(new Set(api.MATCH_DRAW_PRESETS.map(p=>p.name)).size,3);
 for(const p of api.MATCH_DRAW_PRESETS)assert.ok(p.options.length>=2&&p.options.every(s=>s.trim()));
});
test('match-round6: group Enter respects composition and private chat reuses room navigation',()=>{
 const group=readFileSync('src/components/match/MatchGroupView.tsx','utf8'),v=readFileSync('src/views/MatchView.tsx','utf8');
 assert.match(group,/onKeyDown=.*shiftKey.*isComposing.*pointer:fine/);
 assert.match(group,/match-member-chip.*onPrivateChat\(profile\)/);assert.match(group,/onPrivateChat\(speaker\)/);
 assert.match(v,/onPrivateChat=\{p=>\{setGroupsOpen\(false\);openMatch\(p\)/);
});
test('match-round6: secrets normalize, unlock exactly at four thresholds, inject only text and reset',()=>{
 const p=api.MATCH_PROFILES[0],now=2537441744999;
 let room=api.createMatchRoom(p);
 for(const threshold of [18,35,60,85]){
  assert.equal(api.canUnlockMatchSecret({...room,affinity:threshold-1},threshold),false);
  room=api.addMatchSecret({...room,affinity:threshold},{threshold,text:'  秘闻 '+threshold+'  ',unlockedAt:now});
  assert.equal(api.canUnlockMatchSecret(room,threshold),false);
 }
 room.secrets.push({threshold:18,text:'重复',unlockedAt:1},{threshold:99,text:'非法',unlockedAt:1});
 const restored=api.parseMatchRooms(JSON.stringify({[p.id]:room}))[p.id];
 assert.equal(restored.secrets.length,4);
 const prompt=api.buildMatchSystemParts(p,restored,api.DEFAULT_MATCH_GLOBAL_SETTINGS,'',false,'normal').memorySlot;
 assert.match(prompt,/TA 曾向你敞开的秘密/);assert.match(prompt,/秘闻 85/);assert.doesNotMatch(prompt,/2537441744999|重复|非法/);
 assert.deepEqual(api.resetMatchRoom(restored,p,false).room.secrets,[]);
});
test('match-round6: secret auxiliary has no phone timestamp or tools; offline fallback is deterministic',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[0],now=2537441744999,r={...api.createMatchRoom(p),affinity:18};
 r.messages.push({...api.makeMatchMessage('user','测试用短句'),timestamp:now});
 const requests=mockMatchRound3Model(t,()=>JSON.stringify({text:'我有一个小秘密：每次路过街角的小书店，我都会挑一张没有写字的书签。盼着下次见面时，可以和你交换各自写在背面的那一句话。'}));
 const unlocked=await api.generateMatchSecret(p,r,18,matchRound3Config,new AbortController().signal,now);
 assert.equal(unlocked.unlockedAt,now);assert.match(unlocked.text,/小秘密/);
 const body=JSON.stringify(requests[0]);assert.match(body,/测试用短句/);assert.doesNotMatch(body,/2537441744999/);assert.ok(!requests[0].tools?.length);
 assert.equal(api.offlineMatchSecret(p,18),api.offlineMatchSecret(p,18));
});
test('match-round6: every date script completes three acts once and preserves handwritten memories',()=>{
 const p=api.MATCH_PROFILES[0],memo={id:'memo',text:'手写记忆不可覆盖',source:'manual',createdAt:1};
 assert.equal(api.MATCH_DATE_SCRIPTS.length,5);
 for(const script of api.MATCH_DATE_SCRIPTS){
  let room={...api.createMatchRoom(p),affinity:18,memories:[memo],settings:{customSceneNote:'原始场景'}};
  room=api.applyMatchDateAction(room,{kind:'start',scriptId:script.id}).room;
  for(const act of [1,2,3]){
   assert.equal(room.activeDate.act,act);
   const res=api.applyMatchDateAction(room,{kind:'choose',id:'1',expected:room.activeDate},2+act);
   room=res.room; assert.ok(res.actionText.includes(script.acts[act-1].choices[0].text));assert.equal(res.complete,act===3);
  }
  assert.equal(room.activeDate,undefined);assert.equal(room.affinity,22);assert.deepEqual(room.memories.find(m=>m.id==='memo'),memo);
  assert.ok(room.memories.some(m=>m.text.includes(script.title)));assert.ok(room.milestones.some(m=>m.kind==='date'));assert.equal(room.settings.customSceneNote,'原始场景');
 }
});
test('match-round6: date round-trips progress, rejects stale clicks and cancel removes temporary scene',()=>{
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p),script=api.MATCH_DATE_SCRIPTS[0];
 const start=api.applyMatchDateAction(r,{kind:'start',scriptId:script.id}).room;
 const act2=api.applyMatchDateAction(start,{kind:'choose',id:'2',expected:start.activeDate}).room;
 const saved=api.parseMatchRooms(JSON.stringify({[p.id]:act2}))[p.id];
 assert.deepEqual(saved.activeDate,act2.activeDate);
 assert.throws(()=>api.applyMatchDateAction(saved,{kind:'choose',id:'2',expected:start.activeDate}),/进度已变化/);
 const stopped=api.applyMatchDateAction(saved,{kind:'cancel'}).room;assert.equal(stopped.activeDate,undefined);assert.equal(stopped.affinity,r.affinity);
 const prompt=api.buildMatchSystemParts(p,saved,api.DEFAULT_MATCH_GLOBAL_SETTINGS,'',false,'normal');
 assert.ok(JSON.stringify(prompt).includes(script.acts[1].scene));
 assert.ok(!JSON.stringify(api.buildMatchSystemParts(p,stopped,api.DEFAULT_MATCH_GLOBAL_SETTINGS,'',false,'normal')).includes(script.acts[1].scene));
});
test('match-round6: inner thought clamps persisted text and ignores non-text, users and call cards',()=>{
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p);
 r.messages=[api.makeMatchMessage('assistant','普通文字'),api.makeMatchMessage('user','用户文字'),api.makeMatchMessage('assistant','图片','generated'),api.makeMatchMessage('assistant','通话',undefined,{callMeta:{direction:'incoming',status:'connected',durationSec:20}})].map(m=>({...m,innerThought:' \n'+'🪶'.repeat(161)}));
 const restored=api.parseMatchRooms(JSON.stringify({[p.id]:r}))[p.id];
 assert.equal(Array.from(restored.messages[0].innerThought??'').length,160);assert.ok(restored.messages.slice(1).every(m=>m.innerThought===undefined));
});
test('match-round6: actual rich chat and thought auxiliary payload omit private thought, manual image and clock',async t=>{
 useMatchMediaStorage(t);
 const profile=api.MATCH_PROFILES[0],r=api.createMatchRoom(profile),now=2537441744999;
 const a={...api.makeMatchMessage('assistant','正常回复'),timestamp:now-1,innerThought:'PRIVATE_THOUGHT_R6'};
 r.messages.push(a,{...api.makeMatchMessage('assistant','MANUAL_IMAGE_R6','generated'),timestamp:now},{...api.makeMatchMessage('user','继续说'),timestamp:now+1});
 const requests=mockMatchRound3Model(t,(_,n)=>n===1?'收到。':JSON.stringify({thought:'这句话在心里转了好几圈，我很想知道你是不是也听出了我藏起来的那一半。'}));
 await api.generateMatchReplyRich(profile,r,matchRound3Config,new AbortController().signal,{globalSettings:{...api.DEFAULT_MATCH_GLOBAL_SETTINGS,jailbreakMode:'off'},emergencyLocked:true});
 const thought=await api.generateMatchInnerThought(profile,r,a,matchRound3Config,new AbortController().signal);
 assert.ok(thought.length>=20&&thought.length<=60);assert.equal(requests.length,2);
 for(const body of requests){const payload=JSON.stringify(body.messages);assert.match(payload,/正常回复/);assert.doesNotMatch(payload,/PRIVATE_THOUGHT_R6|MANUAL_IMAGE_R6|253744174499/);assert.ok(!body.tools?.length);}
 assert.doesNotMatch(api.buildMatchAuxiliaryContext(profile,r,10),/PRIVATE_THOUGHT_R6/);
});
test('match-round6: migration does not export thought but retains fictional unlocked secrets',t=>{
 const disk=useMatchMediaStorage(t),p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p);
 r.messages[0].innerThought='MIGRATION_THOUGHT_R6';r.secrets=[{threshold:18,text:'备份小说秘闻',unlockedAt:99}];
 disk.set('ycy_tavern_ai_matches',JSON.stringify({[p.id]:r}));
 const data=api.SignInCodeEngine.generateSignInCode().jsonStr;
 assert.doesNotMatch(data,/MIGRATION_THOUGHT_R6|innerThought/);assert.match(data,/备份小说秘闻/);
});
test('match-round6: speech queue advances in order and skips user, call, tools and pure image',()=>{
 const make=(id,extra={})=>({id,role:'assistant',content:'候选 '+id,timestamp:1,...extra});
 const rows=[make('user',{role:'user'}),make('empty',{content:' '}),make('first'),make('call',{callMeta:{}}),make('tool',{toolCalls:[{}]}),make('pic',{imageKind:'generated'}),make('last')];
 assert.deepEqual(api.selectMatchSpeechQueue(rows,'user').map(m=>m.id),['first','last']);
 assert.deepEqual(api.selectMatchSpeechQueue(rows,'last').map(m=>m.id),['last']);
 assert.deepEqual(api.selectMatchSpeechQueue(rows,'absent'),[]);
 assert.deepEqual(api.selectMatchSpeechQueue(rows.slice(0,2)),[]);
});
test('match-round6: single room export strips device pointers, manual images, consent and thoughts and remaps IDs',()=>{
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p);
 r.settings={wallpaperPreset:'custom',wallpaperImageId:'match_bg_fixture',hardwareEnabled:true,connectionProfileId:'device_pointer'};
 r.messages=[{...api.makeMatchMessage('assistant','普通消息 data:image/png;base64,aGk='),id:'match_device_image_key',innerThought:'隐私片段'},{...api.makeMatchMessage('assistant','manual image fixture','generated'),id:'device_photo'}];
 const raw=api.serializeMatchRoom(p,r);
 assert.doesNotMatch(raw,/innerThought|隐私片段|wallpaperImageId|match_bg_fixture|device_pointer|match_device_image_key|device_photo|data:image|manual image fixture/);
 assert.equal(JSON.parse(raw).format,'ycy-match-room');
 const restored=api.parseMatchRoomTransfer(raw,p);assert.equal(restored.messages.length,1);assert.notEqual(restored.messages[0].id,r.messages[0].id);
 assert.equal(restored.settings?.hardwareEnabled??false,false);
});
test('match-round6: transfer rejects other profiles, malformed JSON and >2MB UTF-8',()=>{
 const [p,q]=api.MATCH_PROFILES,raw=api.serializeMatchRoom(p,api.createMatchRoom(p));
 assert.throws(()=>api.parseMatchRoomTransfer(raw,q),/不属于当前角色/);
 assert.throws(()=>api.parseMatchRoomTransfer('oops',p),/有效/);assert.throws(()=>api.parseMatchRoomTransfer(raw.replace('"version":1','"version":2'),p),/格式/);
 assert.throws(()=>api.parseMatchRoomTransfer('汉'.repeat(700000),p),/2 MB/);
 const value=JSON.parse(raw);value.exportedRoom.messages[0].timestamp=9e20;
 assert.throws(()=>api.parseMatchRoomTransfer(JSON.stringify(value),p),/格式/);
});
test('match-round6: theme and interaction controls are present and new panels are lazy',()=>{
 const css=readFileSync('src/views/matchView.css','utf8'),drawer=readFileSync('src/components/match/MatchProfileDrawer.tsx','utf8');
 const play=readFileSync('src/components/match/MatchPlayPanel.tsx','utf8'),extras=readFileSync('src/components/match/MatchRoomExtras.tsx','utf8');
 const view=readFileSync('src/views/MatchView.tsx','utf8'),promises=readFileSync('src/components/match/MatchPromisesSection.tsx','utf8');
 assert.match(css,/\[data-theme=["']?dark["']?\] \.match-letter-paper/);assert.match(css,/data-clean-view.+match-director/);
 assert.match(drawer,/React\.lazy\(.+MatchRoomTransferSection/);assert.match(play,/lazy\(.+MatchDatePanel/);assert.match(extras,/lazy\(.+MatchSecretsSection/);
 const src=readFileSync('src/core/match/matchRoomTransfer.ts','utf8');assert.match(src,/addMatchBranch\(original,'导入前主线'\)/);if(existsSync('src/core/match/matchBranchActions.ts')){
  const action=readFileSync('src/core/match/matchBranchActions.ts','utf8');
  assert.match(action,/prepareMatchRoomImport\(room,action\.room,alive,confirmFull/);assert.match(view,/confirmFull:\(\)=>window\.confirm/);
 }else assert.match(view,/prepareMatchRoomImport\(room,action\.room,alive,\(\)=>window\.confirm/);
 assert.match(promises,/待兑现.*已兑现/);
});

test('match-round6: import preparation protects prior mainline and never erases full branches',async t=>{
 const disk=useMatchMediaStorage(t);disk.set(api.MATCH_BRANCH_KEY,'{}');
 const p=api.MATCH_PROFILES[0],original=api.createMatchRoom(p);
 const next={...original,messages:[api.makeMatchMessage('assistant','还原测试')],settings:{hardwareEnabled:true}};
 const restored=await api.prepareMatchRoomImport(original,next,()=>true,()=>assert.fail('unexpected confirmation'));
 assert.equal(restored.settings.hardwareEnabled,false);assert.equal(restored.messages[0].content,'还原测试');
 assert.equal((await api.loadMatchBranches(p.id))[0].room.messages[0].content,original.messages[0].content);
 for(let i=1;i<5;i++)await api.addMatchBranch(original,'测试 '+i);
 const old=disk.get(api.MATCH_BRANCH_KEY);
 await assert.rejects(api.prepareMatchRoomImport(original,next,()=>true,()=>false),/取消/);
 await api.prepareMatchRoomImport(original,next,()=>true,()=>true);
 assert.equal(disk.get(api.MATCH_BRANCH_KEY),old);
 await assert.rejects(api.prepareMatchRoomImport(original,next,()=>false,()=>true),/已变化/);
});


const match7Connection=id=>({id,name:id,provider:'custom',protocol:'openai',baseUrl:'https://'+id+'.example.invalid/v1',apiKey:'fixture',rememberApiKey:true,model:id,updatedAt:1});
function match7Channels(t){
 const disk=useMatchMediaStorage(t);
 disk.set('ycy_tavern_connection_profiles_v1',JSON.stringify(['room_route','global_route'].map(match7Connection)));
 disk.set(api.MATCH_SETTINGS_KEY,JSON.stringify({connectionProfileId:'global_route'}));
 return disk;
}
test('match-round7: explicit auxiliary channel wins and missing name falls back to global',async t=>{
 match7Channels(t);
 const calls=mockMatchRound3Model(t,()=>'{"okay":true}');
 const signal=new AbortController().signal;
 await api.requestMatchAuxiliary(matchRound3Config,signal,'测试',{line:'HELLO'},'room_route');
 await api.requestMatchAuxiliary(matchRound3Config,signal,'测试',{line:'HELLO'});
 assert.deepEqual(calls.map(c=>c.model),['room_route','global_route']);
});
test('match-round7: letter, thought, game and secrets calls use the configured room channel',async t=>{
 match7Channels(t);
 const p=api.MATCH_PROFILES[0],r={...api.createMatchRoom(p),affinity:35,settings:{connectionProfileId:'room_route'}};
 const sig=new AbortController().signal;
 const calls=mockMatchRound3Model(t,()=>'{"title":"想说的话","body":"我还记得你说起老书店时的样子。","questions":["平时喜欢读什么？"]}');
 await api.generateMatchLetter(p,r,matchRound3Config,sig);
 await api.generateMatchInnerThought(p,r,r.messages[0],matchRound3Config,sig);
 await api.generateMatchGameQuestions(matchRound3Config,sig,p,r,'真心话',[]);
 await api.generateMatchSecret(p,r,18,matchRound3Config,sig);
 assert.equal(calls.length,4);assert.ok(calls.every(q=>q.model==='room_route'&&!q.tools?.length));
 const ui=readFileSync('src/components/match/MatchPromisesSection.tsx','utf8');assert.match(ui,/requestMatchAuxiliary.*room\.settings\?\.connectionProfileId/);
});
test('match-round7: selfie route records a photo milestone and manual generation does not',()=>{
 const f=readFileSync('src/components/match/useMatchMedia.ts','utf8');
 assert.match(f.slice(f.indexOf('const generateAiSelfie')),/trackMatchMilestones\(live, appendMatchMessage\(live, message\)\)/);
 const manual=f.slice(f.indexOf('const generatePicture'),f.indexOf('const generateAiSelfie'));
 assert.match(manual,/appendMatchMessage\(live, message\)/);assert.doesNotMatch(manual,/aiImageContext/);
 const room=api.createMatchRoom(api.MATCH_PROFILES[0]);
 const real=api.makeMatchMessage('assistant','给你看照片','generated',{aiImageContext:'河岸小路'});
 const other=api.makeMatchMessage('assistant','','generated');
 assert.ok(api.trackMatchMilestones(room,api.appendMatchMessage(room,real)).milestones.some(m=>m.kind==='selfie'));
 assert.ok(!api.appendMatchMessage(room,other).milestones.some(m=>m.kind==='selfie'));
});
test('match-round7: default queue selects just the latest six readable messages in chronological order',()=>{
 const make=i=>({id:'sp'+i,role:'assistant',content:'朗读第 '+i,timestamp:i});
 const rows=Array.from({length:12},(_,i)=>make(i));
 rows[6].role='user';rows[9].callMeta={}; rows[10].imageKind='generated';
 assert.deepEqual(api.selectMatchSpeechQueue(rows).map(m=>m.id),['sp3','sp4','sp5','sp7','sp8','sp11']);
 assert.deepEqual(api.selectMatchSpeechQueue(rows,'sp9').map(m=>m.id),['sp11']);
 assert.deepEqual(api.selectMatchSpeechQueue(rows,'missing'),[]);
});
test('match-round7: voice tuning clamps finite settings, persists and leaves untuned presets alone',()=>{
 assert.deepEqual(api.normalizeRoomSettings({voiceRate:4,voicePitch:.1}),{voiceRate:1.3,voicePitch:.85});
 assert.deepEqual(api.normalizeRoomSettings({voiceRate:NaN,voicePitch:Infinity}),undefined);
 assert.deepEqual(api.applyMatchVoiceTuning({voiceId:'test',rate:1,pitch:1},{voiceRate:.79,voicePitch:1.31}),{voiceId:'test',rate:.8,pitch:1.15});
 assert.equal(api.applyMatchVoiceTuning({rate:.96,pitch:1.1}).rate,.96);
});
test('match-round7: translation reloads only for ordinary text and disappears after editing',()=>{
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p),long='语'.repeat(1210);
 r.messages=[{...api.makeMatchMessage('assistant','原文'),translation:long},{...api.makeMatchMessage('user','用户'),translation:'Text'},{...api.makeMatchMessage('assistant','图','generated'),translation:'hidden'}];
 const saved=api.parseMatchRooms(JSON.stringify({[p.id]:r}))[p.id];
 assert.equal(saved.messages[0].translation.length,1200);assert.equal(saved.messages[1].translation,'Text');assert.equal(saved.messages[2].translation,undefined);
 assert.equal(api.editMatchMessage(saved,saved.messages[0].id,'新原文').messages[0].translation,undefined);
});
test('match-round7: translation routes correctly and is absent from rich chat, auxiliary and room export',async t=>{
 match7Channels(t);
 const p=api.MATCH_PROFILES[0],r={...api.createMatchRoom(p),settings:{connectionProfileId:'room_route'}};
 const msg={...api.makeMatchMessage('assistant','可见原文'),translation:'PRIVATE_TRANSLATION_R7',innerThought:'PRIVATE_THOUGHT_R7',timestamp:2537441744999};
 r.messages.push(msg,api.makeMatchMessage('user','继续'));
 const calls=mockMatchRound3Model(t,(_,i)=>i===1?'{"translation":"Visible source"}':'好。');
 const sig=new AbortController().signal;
 assert.equal(await api.translateMatchMessage(r,msg,matchRound3Config,sig),'Visible source');
 assert.equal(api.matchTranslationLanguage('一緒に話そう'),'简体中文');
 await api.generateMatchReplyRich(p,r,matchRound3Config,sig,{globalSettings:api.DEFAULT_MATCH_GLOBAL_SETTINGS,emergencyLocked:true});
 assert.deepEqual(calls.map(c=>c.model),['room_route','room_route']);
 for(const payload of calls)assert.doesNotMatch(JSON.stringify(payload.messages),/PRIVATE_|2537441744999/);
 assert.doesNotMatch(api.buildMatchAuxiliaryContext(p,r,10),/PRIVATE_/);
 assert.doesNotMatch(api.serializeMatchRoom(p,r),/PRIVATE_|translation/);
});
test('match-round7: scene templates enforce twenty max and support edit with duplicate protection',async t=>{
 const disk=useMatchMediaStorage(t);disk.set(api.MATCH_TEMPLATES_KEY,'{"scenes":[],"snippets":[]}');
 for(let i=0;i<20;i++)await api.updateMatchTemplates({kind:'scene',value:{name:'情景'+i,scene:'下着雨',opening:'来躲雨吧'}});
 let saved=await api.loadMatchTemplates();
 const id=saved.scenes[0].id;
 await assert.rejects(api.updateMatchTemplates({kind:'scene',value:{name:'其他场景',scene:'不同',opening:''}}),/20/);
 await assert.rejects(api.updateMatchTemplates({kind:'scene',value:{name:'情景１',scene:'备份',opening:'',id}}),/相同/);
 saved=await api.updateMatchTemplates({kind:'scene',value:{name:'新名',scene:'更新',opening:'',id}});assert.equal(saved.scenes[0].name,'新名');
 saved=await api.updateMatchTemplates({kind:'removeScene',id});assert.equal(saved.scenes.length,19);
});
test('match-round7: snippets cap at fifteen and remove one without losing neighbours',async t=>{
 const disk=useMatchMediaStorage(t);disk.set(api.MATCH_TEMPLATES_KEY,'{"scenes":[],"snippets":[]}');
 for(let i=0;i<15;i++)await api.updateMatchTemplates({kind:'snippet',value:{text:'短语'+i}});
 await assert.rejects(api.updateMatchTemplates({kind:'snippet',value:{text:'短语１'}}),/相同/);
 await assert.rejects(api.updateMatchTemplates({kind:'snippet',value:{text:'其他'}}),/15/);
 const {snippets}=await api.loadMatchTemplates();await api.updateMatchTemplates({kind:'removeSnippet',id:snippets[7].id});
 assert.equal((await api.loadMatchTemplates()).snippets.length,14);
 assert.equal(api.DEFAULT_MATCH_SNIPPETS.length,4);
});
test('match-round7: snippet insertion respects selection, UTF-16 caps and avoids a split emoji',()=>{
 assert.deepEqual(api.insertMatchSnippet('abcd','xyz',1,3,20),{draft:'axyzd',cursor:4});
 assert.deepEqual(api.insertMatchSnippet('你好','🍀',1,1,3),{draft:'你好',cursor:1});
 assert.deepEqual(api.insertMatchSnippet('你好','说',2,2,3),{draft:'你好说',cursor:3});
});
test('match-round7: migration exports and validates independent scene and snippet data',t=>{
 const disk=useMatchMediaStorage(t);const templates={scenes:[{id:'s1',name:'常用情景',scene:'室内',opening:'你好'}],snippets:[{id:'t1',text:'我在听'}]};
 disk.set('ycy_match_templates_v1',JSON.stringify(templates));
 const payload=api.SignInCodeEngine.generateSignInCode(),body=JSON.parse(payload.jsonStr);
 assert.deepEqual(body.snapshot.ycy_match_templates_v1.value,templates);
 assert.equal(api.SignInCodeEngine.restoreFromCode(payload.jsonStr,{mode:'overwrite',dryRun:true}).success,true);
 body.snapshot.ycy_match_templates_v1.value.snippets={};
 assert.equal(api.SignInCodeEngine.restoreFromCode(JSON.stringify(body),{mode:'overwrite',dryRun:true}).success,false);
});
test('match-round7: offline recap is bounded, persisted and cleared on full reset',()=>{
 const p=api.MATCH_PROFILES[0],r={...api.createMatchRoom(p),affinity:62};
 const recap=api.offlineMatchRecap(p,r,33);
 assert.ok(recap.summary.length>=150&&recap.summary.length<=300);assert.equal(recap.updatedAt,33);
 assert.equal(api.normalizeMatchRecap({title:'  标题  ',summary:'字'.repeat(310),updatedAt:Infinity}).summary.length,300);
 const saved=api.parseMatchRooms(JSON.stringify({[p.id]:{...r,recap}}))[p.id];
 assert.deepEqual(saved.recap,recap);
 assert.equal(api.resetMatchRoom(saved,p,false).room.recap,undefined);
});
test('match-round7: online recap includes relationship facts but not phone time, private display fields or manual image',async t=>{
 match7Channels(t);
 const p=api.MATCH_PROFILES[0],r={...api.createMatchRoom(p),affinity:62,settings:{connectionProfileId:'room_route'}};
 r.secrets=[{threshold:18,text:'SECRET_ALLOWED',unlockedAt:2537441744999}];r.dateRecap='约会完成了';
 r.messages.push({...api.makeMatchMessage('assistant','正常文字'),translation:'PRIVATE_TRANSLATION',innerThought:'PRIVATE_THOUGHT',timestamp:2537441744999},
   api.makeMatchMessage('assistant','MANUAL_IMAGE_R7','generated'));
 const expected=api.offlineMatchRecap(p,r).summary;
 const calls=mockMatchRound3Model(t,()=>JSON.stringify({title:'联网小传',summary:expected}));
 const result=await api.generateMatchRecap(p,r,matchRound3Config,new AbortController().signal,2537441744999);
 assert.equal(result.title,'联网小传');assert.equal(calls[0].model,'room_route');
 const payload=JSON.stringify(calls[0].messages);assert.match(payload,/SECRET_ALLOWED|约会完成了/);assert.doesNotMatch(payload,/PRIVATE_|MANUAL_IMAGE_R7|2537441744999/);
});
test('match-round7: bond wall uses five ordered thresholds, counts deduplicated letters and includes favorites',()=>{
 const p=api.MATCH_PROFILES.slice(0,7);
 const rooms=Object.fromEntries(p.slice(0,5).map((row,i)=>[row.id,{...api.createMatchRoom(row),affinity:[85,60,35,18,98][i]}]));
 const high=rooms[p[0].id];high.settings={remarkName:'备注',moodOverride:'开心'};high.secrets=[{threshold:18,text:'秘闻',unlockedAt:2537441744999}];
 high.promises=[{id:'p1',title:'诺言',done:true,createdAt:2537441744999}];
 const wall=api.buildMatchBondWall([...p,p[0]],rooms,new Set([p[5].id]),[{id:'l1',profileId:p[0].id},{id:'l1',profileId:p[0].id}]);
 assert.deepEqual(wall.map(g=>g.min),[85,60,35,18,0]);assert.deepEqual(wall.map(g=>g.rows.length),[2,1,1,1,1]);
 assert.deepEqual(wall[0].rows.map(r=>r.affinity),[98,85]);
 assert.deepEqual([wall[0].rows[1].name,wall[0].rows[1].secrets,wall[0].rows[1].promises,wall[0].rows[1].letters,wall[0].rows[1].mood],['备注',1,1,1,'开心']);
 assert.doesNotMatch(JSON.stringify(wall),/2537441744999/);
});
test('match-round7: room export filenames sanitize paths, control and bidi and keep the timestamp',()=>{
 assert.equal(api.matchRoomExportFileName(' 林/\\?\u202e . ',123),'匹配单房_林_____123.json');
 assert.equal(api.matchRoomExportFileName(' ... ',0),'匹配单房_未命名_0.json');
});
test('match-round7: thought badges remain independently visible, more actions fold and date controls are wired',()=>{
 const bubble=readFileSync('src/components/match/MatchBubbleContent.tsx','utf8'),head=readFileSync('src/components/match/MatchChatHeader.tsx','utf8'),grid=readFileSync('src/components/match/MatchToolsGrid.tsx','utf8');
 assert.match(bubble,/!editing&&thoughtOpen&&message.innerThought/);assert.doesNotMatch(bubble,/!editing&&selected&&thoughtOpen/);
 assert.match(bubble,/<details className="match-message-more"[^]*?<summary>/);
 assert.match(head,/正在连播 \{queueIndex\} \/ \{queueTotal\}/);assert.match(head,/onDateResume.*继续推进/);
 for(const name of ['互动与媒体','玩法与声音','记录与视图'])assert.ok(grid.includes(name));
 assert.equal([...grid.matchAll(/data-tool=/g)].length,15);
});
test('match-round7: new panels are lazy and recap poster uses an offline Canvas export',()=>{
 const cases=[['MatchLobbyView','MatchBondWallModal'],['MatchComposer','MatchSnippetsModal'],['MatchPlayPanel','MatchSceneTemplatesSection'],['MatchRoomExtras','MatchRecapSection'],...(existsSync('src/components/match/MatchDrawerModelTab.tsx')?[['MatchProfileDrawer','MatchDrawerModelTab'],['MatchDrawerModelTab','MatchVoiceTuning']]:[['MatchProfileDrawer','MatchVoiceTuning']])];
 for(const [parent,child] of cases)assert.match(readFileSync('src/components/match/'+parent+'.tsx','utf8'),new RegExp('lazy\\(\\(\\)=>import\\([\\x27\\x22]\\./'+child));
 const exports=readFileSync('src/components/match/matchExports.ts','utf8').split('export async function exportMatchRecapPoster')[1];
 assert.match(exports,/createElement\('canvas'\)/);assert.match(exports,/exportBinaryFile\('关系回顾_/);
});


test('match-round8: bookmark normalization trims controls, bidi and counts Unicode characters',()=>{
 assert.equal(api.normalizeMatchBookmark('  开头\u0000\n 内容\u202e  '),'开头 内容');
 assert.equal(Array.from(api.normalizeMatchBookmark('🌱'.repeat(30))).length,24);
 assert.equal(api.normalizeMatchBookmark('\u0009\u0000  '),undefined);
});
test('match-round8: bookmarks update by ID, round-trip from persistent room storage and clear without touching message text',async t=>{
 const disk=useMatchMediaStorage(t);disk.set(api.MATCH_ROOMS_KEY,'{}');
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p),m=r.messages[0];
 const updated=api.setMatchMessageBookmark(r,m.id,' 第一节 ');
 assert.equal(updated.messages[0].bookmark,'第一节');assert.equal(r.messages[0].bookmark,undefined);
 assert.equal(api.setMatchMessageBookmark(updated,'not-found','x'),updated);
 assert.equal(await api.saveMatchRooms({[p.id]:updated}),true);
 const saved=(await api.loadMatchRooms())[p.id];
 assert.equal(saved.messages[0].bookmark,'第一节');assert.equal(api.matchTextCount(saved),api.matchTextCount(r));
 const removed=api.setMatchMessageBookmark(saved,m.id,'  ');
 assert.equal(removed.messages[0].bookmark,undefined);assert.equal(removed.messages[0].content,m.content);
});
test('match-round8: bookmark list keeps message order, supports multiple keywords and supports image labels',()=>{
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p);
 const a={...api.makeMatchMessage('assistant','Sky garden','generated'),bookmark:'Rain 场景'},b={...api.makeMatchMessage('user','rain'),bookmark:'Garden 结尾'};
 assert.deepEqual(api.listMatchBookmarks([a,...r.messages,b],'GARDEN rain').map(m=>m.id),[a.id,b.id]);
 assert.equal(api.canBookmarkMatchMessage({...a,content:''}),true);
});
test('match-round8: chat/auxiliary payloads omit chapter, UI-only storage, reward receipt and device time',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p),now=2537441744999;
 r.dailyQuestRewards=['2049-11-18:chat_3'];
 r.messages.push({...api.makeMatchMessage('assistant','正常正文'),timestamp:now,bookmark:'PRIVATE_BOOKMARK_R8',innerThought:'PRIVATE_THOUGHT_R8',translation:'PRIVATE_TRANSLATION_R8'},
  api.makeMatchMessage('assistant','MANUAL_IMAGE_R8','generated'),api.makeMatchMessage('user','继续聊天'));
 const requests=mockMatchRound3Model(t,(_,i)=>i===1?'收到！':'{"questions":["你喜欢看书吗？"]}');
 const signal=new AbortController().signal;
 await api.generateMatchReplyRich(p,r,matchRound3Config,signal,{globalSettings:api.DEFAULT_MATCH_GLOBAL_SETTINGS,emergencyLocked:true});
 await api.generateMatchGameQuestions(matchRound3Config,signal,p,r,'真心话',[]);
 assert.equal(requests.length,2);
 for(const body of requests){
  const prompt=JSON.stringify(body.messages);
  assert.match(prompt,/正常正文/);assert.doesNotMatch(prompt,/PRIVATE_|MANUAL_IMAGE_R8|2537441744999|2049-11-18|chat_3|streak/);
  assert.ok(!body.tools?.length);
 }
});
test('match-round8: single room portable data keeps safe bookmarks and no private fields or reward receipts',()=>{
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p);
 r.dailyQuestRewards=['2049-11-18:chat_3'];r.settings={hardwareEnabled:true,wallpaperImageId:'match_bg_dont_copy'};
 r.messages[0]={...r.messages[0],bookmark:' 安全标题\u0001 ',innerThought:'PRIVATE_THOUGHT',translation:'PRIVATE_TRANSLATION'};
 const raw=api.serializeMatchRoom(p,r);
 assert.match(raw,/安全标题/);assert.doesNotMatch(raw,/PRIVATE_|wallpaperImageId|2049-11-18|dailyQuestRewards/);
 const result=api.parseMatchRoomTransfer(raw,p);
 assert.equal(result.messages[0].bookmark,'安全标题');assert.equal(!!result.settings?.hardwareEnabled,false);
});
test('match-round8: offline storybook generates clickable escaped chapter TOC entries',()=>{
 const p=api.MATCH_PROFILES[0],r=api.createMatchRoom(p);
 r.messages=[{...api.makeMatchMessage('assistant','开始'),bookmark:'开场 <b>'},{...api.makeMatchMessage('user','继续'),bookmark:'第二节'}];
 const html=api.buildMatchBookHtml(p.name,r);
 assert.match(html,/<nav class="toc">/);assert.match(html,/href="#chapter-1".*开场 &lt;b&gt;/);
 assert.match(html,/id="chapter-2" class="chapter-divider"/);assert.doesNotMatch(html,/开场 <b>/);
});
test('match-round8: cloning copies presentation and atlas without touching the built-in 200 or aliasing arrays',()=>{
 const p=api.MATCH_PROFILES[0],before=JSON.stringify(api.MATCH_PROFILES);
 const copied=api.cloneMatchProfileAsCustom({...p,name:'🌱'.repeat(24),avatarImageId:'never-copy'});
 assert.equal(copied.isCustom,true);assert.match(copied.id,/^custom_/);assert.notEqual(copied.id,p.id);
 assert.ok(copied.name.endsWith('·自订'));assert.equal(Array.from(copied.name).length,24);assert.equal(copied.avatarImageId,undefined);
 assert.deepEqual(copied.avatar,p.avatar);assert.notEqual(copied.avatar,p.avatar);
 assert.deepEqual(copied.sampleReplies,p.sampleReplies);assert.notEqual(copied.sampleReplies,p.sampleReplies);
 assert.deepEqual(api.normalizeMatchCustomProfile(copied).avatar,p.avatar);
 assert.equal(JSON.stringify(api.MATCH_PROFILES),before);assert.equal(api.MATCH_PROFILES.length,200);
});
test('match-round8: cloned profile cannot exceed the serialized capacity of 30',async t=>{
 const disk=useMatchMediaStorage(t),p=api.MATCH_PROFILES[0];
 const starts=Array.from({length:30},(_,i)=>({...api.cloneMatchProfileAsCustom(p),id:'custom_capacity'+i}));
 disk.set(api.MATCH_CUSTOM_PROFILES_KEY,JSON.stringify(starts));
 const clone=api.cloneMatchProfileAsCustom(p);
 await assert.rejects(api.changeMatchCustomProfile(clone.id,clone),/30/);
 assert.equal((await api.loadMatchCustomProfiles()).length,30);
});
test('match-round8: alt openers keep at most four unique normalized alternatives and round-trip role JSON',async ()=>{
 const p=api.cloneMatchProfileAsCustom(api.MATCH_PROFILES[0]);
 const custom={...p,opener:'Main',altOpeners:[' ｍａｉｎ ','Alpha',' alpha ','','文'.repeat(301),'Three','Four','Ignored']};
 const parsed=api.parseMatchProfileFile(await api.serializeMatchProfileFile(custom),'custom_opener_fixture').profile;
 assert.deepEqual(parsed.altOpeners,['Alpha','文'.repeat(300),'Three','Four']);assert.deepEqual(parsed.avatar,p.avatar);
});
test('match-round8: opening toggles in-place, preserves IDs, and stays unavailable after the user spoke or deleted their turn',()=>{
 const p={...api.cloneMatchProfileAsCustom(api.MATCH_PROFILES[0]),opener:'主开场',altOpeners:['另一个开场','第三句']};
 const start=api.createMatchRoom(p),switched=api.cycleMatchRoomOpener(start,p,-1);
 assert.equal(switched.messages[0].id,start.messages[0].id);assert.equal(switched.messages[0].content,'第三句');
 const played=api.appendMatchMessage(switched,api.makeMatchMessage('user','你好'));
 assert.equal(api.cycleMatchRoomOpener(played,p,1),played);
 const reduced=api.deleteMatchMessage(played,played.messages.at(-1).id,p).room;
 assert.equal(reduced.hasStarted,true);assert.equal(api.cycleMatchRoomOpener(reduced,p,1),reduced);
 assert.equal(api.resetMatchRoom(played,p,false).room.hasStarted,undefined);
});
test('match-round8: group search requires all words with case and width insensitive comparison',()=>{
 const rows=[{id:'a',content:'APPLE 海岸'},{id:'b',content:'ａｐｐｌｅ 晚上的海岸'},{id:'c',content:'APPLE 森林'}];
 assert.deepEqual(api.searchMatchGroupMessages(rows,' 海岸 Apple ').map(x=>x.id),['a','b']);
 assert.deepEqual(api.searchMatchGroupMessages(rows,'   '),[]);
});
test('match-round8: group speech resolves speaker-specific tuning and safe per-gender fallback',()=>{
 const chosen={...api.MATCH_PROFILES[0],gender:'男'},voiceId='alex';
 const fallback=api.resolveMatchSpeechVoice(chosen,{voiceRate:1.27,voicePitch:.89},'browser');
 assert.equal(fallback.gender,'male');assert.equal(fallback.rate,1.27);assert.equal(fallback.pitch,.89);
 const voice=api.resolveMatchSpeechVoice(chosen,{voiceId,voiceRate:1.18,voicePitch:1.04},'siliconflow');
 assert.equal(voice.siliconflowVoice,voiceId);assert.equal(voice.rate,1.18);assert.equal(voice.pitch,1.04);
 const groupUi=readFileSync('src/components/match/MatchGroupView.tsx','utf8');
 assert.match(groupUi,/speech\.speak\(m\.id,m\.content,speaker,rooms\[speaker\.id\]\?\.settings\)/);
 assert.match(groupUi,/closeRoom\(\)\{speech\.stop\(\)/);
});
test('match-round8: group search/voice additions do not grant hardware or insert a clock in chat payload',async t=>{
 useMatchMediaStorage(t);
 const [p,q]=api.MATCH_PROFILES,group={id:'tiny',name:'三人群',scene:'聊聊',memberIds:[p.id,q.id],messages:[{id:'u1',role:'user',content:'你好',timestamp:2537441744999}]};
 const requests=mockMatchRound3Model(t,()=> '收到。');
 await api.generateMatchGroupLine(group,p,[p,q],matchRound3Config,api.DEFAULT_MATCH_GLOBAL_SETTINGS,new AbortController().signal);
 assert.ok(!requests[0].tools?.length);assert.doesNotMatch(JSON.stringify(requests[0].messages),/2537441744999/);
});
test('match-round8: daily quest selection has three distinct deterministic tasks and rejects impossible dates',()=>{
 const a=api.matchDailyQuestSelection('2026-12-08');
 assert.equal(new Set(a.map(q=>q.id)).size,3);assert.deepEqual(api.matchDailyQuestSelection('2026-12-08'),a);
 assert.throws(()=>api.matchDailyQuestSelection('2026-02-30'),/无效/);
});
test('match-round8: quest counters cap to targets, update streak once and reset across local days',()=>{
 function fill(state,day){
  const tasks=api.matchDailyQuestSelection(day);
  for(const q of tasks)for(let i=0;i<q.goal+1;i++)state=api.recordMatchQuestProgress(state,q.event,day);
  return state;
 }
 const d1='2026-12-08',d2='2026-12-09',d4='2026-12-11';
 const first=fill(undefined,d1);assert.equal(first.streak,1);assert.equal(first.lastCompletedDay,d1);
 for(const q of api.matchDailyQuestSelection(d1))assert.equal(first.progress[q.id],q.goal);
 assert.deepEqual(api.resolveMatchQuestDay(first,d2).progress,{});
 assert.equal(fill(first,d2).streak,2);
 const missed=fill(first,d4);assert.equal(missed.streak,1);
 assert.equal(api.resolveMatchQuestDay(missed,d2),missed);
});
test('match-round8: reward strictly caps affinity and a claim cannot be credited again or to another target',()=>{
 const p=api.MATCH_PROFILES[0],r={...api.createMatchRoom(p),affinity:99},day='2026-12-08',q=api.matchDailyQuestSelection(day)[0];
 let st;for(let n=0;n<q.goal;n++)st=api.recordMatchQuestProgress(st,q.event,day);
 const next=api.claimMatchQuestReward(st,q.id,p.id,r,day);
 assert.equal(next.room.affinity,100);assert.equal(next.state.claimed[q.id],p.id);
 assert.throws(()=>api.claimMatchQuestReward(next.state,q.id,p.id,next.room,day),/已领取/);
 assert.throws(()=>api.claimMatchQuestReward(st,q.id,'other',r,day),/选择/);
 const reserve={...st,pending:{[q.id]:p.id}};
 assert.equal(api.claimMatchQuestReward(reserve,q.id,p.id,next.room,day).room,next.room);
 assert.throws(()=>api.claimMatchQuestReward(reserve,q.id,'other',{...r,profileId:'other'},day),/原来的房间/);
});
test('match-round8: quest storage validates strict schema and sign-in snapshot can restore the whole local checklist',t=>{
 const disk=useMatchMediaStorage(t),day='2026-12-08',q=api.matchDailyQuestSelection(day)[0];
 const defaultState=api.parseMatchDailyQuests('{not json',day);
 assert.equal(defaultState.day,day);assert.equal(defaultState.collapsed,true);
 let state=defaultState;
 for(let n=0;n<q.goal;n++)state=api.recordMatchQuestProgress(state,q.event,day);
 assert.equal(api.normalizeMatchDailyQuests({...state,progress:{[q.id]:999}}),undefined);
 disk.set(api.MATCH_DAILY_QUESTS_KEY,JSON.stringify(state));
 const snapshot=api.SignInCodeEngine.generateSignInCode(),pkg=JSON.parse(snapshot.jsonStr);
 assert.deepEqual(pkg.snapshot[api.MATCH_DAILY_QUESTS_KEY].value,JSON.parse(JSON.stringify(state)));
 assert.ok(api.SignInCodeEngine.restoreFromCode(snapshot.jsonStr,{mode:'overwrite',dryRun:true}).success);
 pkg.snapshot[api.MATCH_DAILY_QUESTS_KEY].value.day='not-a-date';
 assert.equal(api.SignInCodeEngine.restoreFromCode(JSON.stringify(pkg),{mode:'overwrite',dryRun:true}).success,false);
});
test('match-round8: a failed quest final write reserves the same room and a retry never increments twice',async t=>{
 const disk=useMatchMediaStorage(t),day=api.getMatchQuestDay(),q=api.matchDailyQuestSelection(day)[0],p=api.MATCH_PROFILES[0],peer=api.MATCH_PROFILES[1];
 disk.set(api.MATCH_DAILY_QUESTS_KEY,JSON.stringify(api.resolveMatchQuestDay(undefined,day)));
 for(let i=0;i<q.goal;i++)await api.recordMatchQuestEvent(q.event,day);
 let live=api.createMatchRoom(p),writes=0,fail=true;
 const old=localStorage.setItem;
 localStorage.setItem=(key,value)=>{if(fail&&key===api.MATCH_DAILY_QUESTS_KEY&&Object.keys(JSON.parse(value).claimed).length)throw new Error('quota');old(key,value);};
 const persist=async(_old,next)=>{writes++;live=next;};
 await assert.rejects(api.redeemMatchDailyQuest(q.id,p.id,()=>live,persist),/未能保存/);
 assert.equal(writes,1);assert.equal(live.affinity,12);
 fail=false;
 await assert.rejects(api.redeemMatchDailyQuest(q.id,peer.id,()=>api.createMatchRoom(peer),persist),/原来的房间/);
 const restored=await api.redeemMatchDailyQuest(q.id,p.id,()=>live,persist);
 assert.equal(restored.claimed[q.id],p.id);assert.equal(writes,1);
});
test('match-round8: voice tuning flushes before invoking preview and model tab is lazy and keyed to room',()=>{
 const voice=readFileSync('src/components/match/MatchVoiceTuning.tsx','utf8'),drawer=readFileSync('src/components/match/MatchProfileDrawer.tsx','utf8');
 const model=readFileSync('src/components/match/MatchDrawerModelTab.tsx','utf8');
 assert.match(voice,/flush\(\);if\(previewPlaying\)onStop\?\.\(\);else onPreview\(rate,pitch\)/);
 assert.match(drawer,/lazy\(\(\)=>import\('\.\/MatchDrawerModelTab'\)/);
 assert.match(model,/<MatchVoiceTuning key=\{room\.profileId\}/);
 assert.match(model,/useMatchScopedSpeech\(room\.profileId/);
});
test('match-round8: thought badge uses the same eligibility check and secondary actions close details',()=>{
 const bubble=readFileSync('src/components/match/MatchBubbleContent.tsx','utf8'),section=readFileSync('src/components/match/MatchSceneTemplatesSection.tsx','utf8');
 assert.match(bubble,/message\.innerThought&&canMatchInnerThought\(message\)&&<button/);
 assert.match(bubble,/ref=\{detailsRef\} onClick=/);assert.match(bubble,/detailsRef\.current\.open=false/);
 assert.match(section,/title=\{row\.scene\}/);assert.match(section,/已套用模板/);
});


test('match-round8: a bookmarked manual image restores only a local chapter node, never media or a model history turn',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[0],base=api.createMatchRoom(p);
 base.messages.push({...api.makeMatchMessage('assistant','MANUAL_PICTURE_PAYLOAD','generated'),bookmark:'仅设备章节'});
 const raw=api.serializeMatchRoom(p,base);
 assert.match(raw,/仅设备章节/);assert.doesNotMatch(raw,/MANUAL_PICTURE_PAYLOAD|imageKind|aiImageContext/);
 const room=api.parseMatchRoomTransfer(raw,p);
 const node=room.messages.at(-1);assert.equal(node.bookmark,'仅设备章节');assert.equal(node.content,'');assert.equal(node.bookmarkOnly,true);
 room.messages.push(api.makeMatchMessage('user','下一段故事'));
 const requests=mockMatchRound3Model(t,()=> '接着讲吧。');
 await api.generateMatchReplyRich(p,room,matchRound3Config,new AbortController().signal,{globalSettings:api.DEFAULT_MATCH_GLOBAL_SETTINGS,emergencyLocked:true});
 const payload=JSON.stringify(requests[0].messages);
 assert.doesNotMatch(payload,/仅设备章节|MANUAL_PICTURE_PAYLOAD|原图片未/);
});

const r9Signal=()=>new AbortController().signal;
const r9Source=p=>readFileSync(p,'utf8');
const r9Quiz=(id='love')=>{
 const theme=api.findMatchQuizTheme(id),user=theme.questions.map(q=>q.options[0]),ai=[...user];
 ai[4]=theme.questions[4].options[1];
 return {theme,user,ai,result:api.scoreMatchQuiz(id,user,ai,'本地测试点评')};
};
test('match-round9: user moments validate Unicode by code point and whitelist mood',()=>{
 assert.equal(api.createUserMatchMoment(' 😀 '.trim().repeat(240),'日常').text.length,480);
 assert.throws(()=>api.createUserMatchMoment('😀'.repeat(241),'日常'),/240/);
 assert.throws(()=>api.createUserMatchMoment('   ','日常'),/240/);
 assert.throws(()=>api.createUserMatchMoment('正文','未知'),/心情/);
});
test('match-round9: mentions are validated, unique, and limited to two',()=>{
 const m=api.createUserMatchMoment('示例','发呆',['p-one','p-one','bad id','p_two','p3']);
 assert.deepEqual(m.mentionIds,['p-one','p_two']);assert.equal(m.author,'user');assert.equal(m.text,'示例');
});
test('match-round9: moment roster prioritizes known mentions and deduplicates candidates',()=>{
 const [a,b,c,d]=api.MATCH_PROFILES;
 const m=api.createUserMatchMoment('示例','开心',[d.id,b.id]);
 assert.deepEqual(api.pickUserMomentVisitors(m,[a,b,c,d,b]).slice(0,2).map(p=>p.id),[d.id,b.id]);
 assert.equal(new Set(api.pickUserMomentVisitors(m,[a,b,c,d,b]).map(p=>p.id)).size,3);
 assert.deepEqual(api.pickUserMomentVisitors(m,[]),[]);
});
test('match-round9: visitor fallback is deterministic, character-specific and ignores the device clock',async t=>{
 useMatchMediaStorage(t);
 const [a,b]=api.MATCH_PROFILES,profiles=[{...a,style:'慢热'},{...b,style:'直球'}];
 const req=mockMatchRound3Model(t,()=>'{bad json');
 const m=api.createUserMatchMoment('只是分享一件趣事','日常',profiles.map(p=>p.id),1777771234567);
 const one=await api.generateUserMomentReactions(m,profiles,matchRound3Config,r9Signal());
 const two=await api.generateUserMomentReactions({...m,at:1888881234567},profiles,matchRound3Config,r9Signal());
 assert.deepEqual(one,two);assert.equal(new Set(one.map(r=>r.text)).size,2);assert.ok(one.every(r=>r.liked));
 assert.equal(req.length,2);assert.deepEqual(req[0].messages,req[1].messages);
 assert.doesNotMatch(JSON.stringify(req),/1777771234567|1888881234567|timestamp|innerThought|bookmark/);
 assert.ok(req.every(r=>!r.tools?.length));
});
test('match-round9: online moment reactions only accept selected IDs',async t=>{
 useMatchMediaStorage(t);
 const [a,b]=api.MATCH_PROFILES,m=api.createUserMatchMoment('看了新电影','开心',[a.id,b.id]);
 mockMatchRound3Model(t,()=>JSON.stringify({reactions:[{profileId:'unknown',text:'外部角色',liked:true},{profileId:a.id,text:'听起来不错',liked:false}]}));
 const rows=await api.generateUserMomentReactions(m,[a,b],matchRound3Config,r9Signal());
 assert.equal(rows.length,2);assert.deepEqual(rows[0],{profileId:a.id,text:'听起来不错',liked:false});
 assert.equal(rows[1].profileId,b.id);
});
test('match-round9: feed supports all, mine, liked and role filters',()=>{
 const p=api.MATCH_PROFILES[0],a={...api.offlineMatchMoment(p),profileId:p.id,liked:true,comments:[]},u=api.createUserMatchMoment('看看','开心',[p.id]),rows=[a,u];
 assert.deepEqual(api.filterMatchMoments(rows,'all'),rows);assert.deepEqual(api.filterMatchMoments(rows,'mine'),[u]);
 assert.deepEqual(api.filterMatchMoments(rows,'liked'),[a]);assert.deepEqual(api.filterMatchMoments(rows,{profileId:p.id}),rows);
 assert.deepEqual(api.filterMatchMoments(rows,{profileId:'absent'}),[]);
});
test('match-round9: player and legacy moments round-trip through the real migration snapshot',async t=>{
 const disk=useMatchMediaStorage(t),p=api.MATCH_PROFILES[0],u=api.createUserMatchMoment('原话','日常',[p.id]),a=api.offlineMatchMoment(p);
 const legacy={...a,id:'legacy',profileId:p.id,at:1,liked:false,comments:[{text:'以前的留言',reply:'旧回复'}]};
 await api.updateMatchMoments(()=>[u,legacy]);
 await api.applyUserMomentReactions(u.id,[{profileId:p.id,text:'留言',liked:true}]);
 await api.replyToUserMoment(u.id,p.id,'玩家回复');
 const rows=await api.loadMatchMoments();
 const stored=JSON.parse(disk.get(api.MATCH_MOMENTS_KEY)),own=rows.find(m=>m.author==='user');
 assert.deepEqual(own.likedByIds,[p.id]);assert.equal(own.comments[0].userReply,'玩家回复');
 assert.equal(rows.find(m=>m.id==='legacy').comments[0].reply,'旧回复');
 const pkg=api.SignInCodeEngine.generateSignInCode();
 assert.deepEqual(JSON.parse(pkg.jsonStr).snapshot[api.MATCH_MOMENTS_KEY].value,stored);
 disk.delete(api.MATCH_MOMENTS_KEY);
 assert.ok(api.SignInCodeEngine.restoreFromCode(pkg.jsonStr,{mode:'overwrite'}).success);
 assert.deepEqual(await api.loadMatchMoments(),rows);
 await api.removeMatchMomentsForProfile(p.id);
 const left=await api.loadMatchMoments();assert.equal(left.length,1);assert.equal(left[0].id,u.id);assert.deepEqual(left[0].comments,[]);
});
test('match-round9: aborted moment reaction batches cannot change an already persisted post',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[0],u=api.createUserMatchMoment('留在记录中','日常');
 await api.updateMatchMoments(()=>[u]);
 const ctrl=new AbortController();ctrl.abort();
 await api.applyUserMomentReactions(u.id,[{profileId:p.id,text:'晚到',liked:true}],ctrl.signal);
 assert.deepEqual((await api.loadMatchMoments())[0].comments,[]);
});
test('match-round9: the quiz has three unique five-question themes with two or three choices each',()=>{
 assert.deepEqual(api.MATCH_QUIZ_THEMES.map(t=>t.id),['love','night','spark']);
 for(const t of api.MATCH_QUIZ_THEMES){assert.equal(t.questions.length,5);assert.equal(new Set(t.questions.map(q=>q.question)).size,5);
 for(const q of t.questions)assert.ok(q.options.length>=2&&q.options.length<=3);}
});
test('match-round9: score derives from actual answers and rejects malformed choices',()=>{
 const {user,ai,result}=r9Quiz();
 assert.equal(result.score,80);assert.equal(result.matchedCount,4);
 assert.equal(api.scoreMatchQuiz('love',user,user,'').score,100);
 assert.throws(()=>api.scoreMatchQuiz('love',user.slice(1),ai,''),/5/);
 assert.throws(()=>api.scoreMatchQuiz('love',['outside',...user.slice(1)],ai,''),/选项/);
});
test('match-round9: offline quiz answers are deterministic and each is in its question choices',()=>{
 const p=api.MATCH_PROFILES[0];
 for(const theme of api.MATCH_QUIZ_THEMES){const one=api.offlineMatchQuizAnswers(theme.id,p);
 assert.deepEqual(one,api.offlineMatchQuizAnswers(theme.id,{...p,opener:'改变非种子字段'}));
 assert.ok(one.every((a,i)=>theme.questions[i].options.includes(a)));}
});
test('match-round9: quiz metadata is canonical and survives room JSON without local fields',()=>{
 const p=api.MATCH_PROFILES[0],{result}=r9Quiz();
 assert.equal(api.normalizeMatchQuizMeta({...result,score:12,matchedCount:39,total:200}).score,80);
 assert.equal(api.normalizeMatchQuizMeta({...result,pairs:[...result.pairs.slice(0,4),{...result.pairs[4],question:'假问题'}]}),undefined);
 const {room}=api.applyMatchQuizResult(api.createMatchRoom(p),result);
 const stored=api.parseMatchRooms(JSON.stringify({[p.id]:room}))[p.id],restored=api.parseMatchRoomTransfer(api.serializeMatchRoom(p,stored),p);
 assert.deepEqual(restored.messages.at(-1).quizMeta,result);assert.deepEqual(restored.completedQuizIds,['love']);
 assert.notEqual(restored.settings?.hardwareEnabled,true);
});
test('match-round9: first quiz settlement caps at 100 and cannot be farmed after resetting chat',()=>{
 const p=api.MATCH_PROFILES[0],{result}=r9Quiz();
 const one=api.applyMatchQuizResult({...api.createMatchRoom(p),affinity:98},result);
 assert.equal(one.room.affinity,100);assert.equal(one.rewarded,true);assert.ok(one.room.milestones.some(m=>m.kind==='quiz'));
 const two=api.applyMatchQuizResult({...one.room,affinity:70},result);
 assert.equal(two.room.affinity,70);assert.equal(two.rewarded,false);
 const reset=api.resetMatchRoom(two.room,p);
 assert.equal(api.applyMatchQuizResult(reset.room,result).rewarded,false);
 assert.equal(api.applyMatchQuizResult({...two.room,affinity:70},r9Quiz('night').result).room.affinity,73);
});
test('match-round9: connected quiz samples independent answers with no user answers, clock or tools',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[0],{user,ai}=r9Quiz();
 const room={...api.createMatchRoom(p),updatedAt:1777771234567,settings:{hardwareEnabled:true}};
 const req=mockMatchRound3Model(t,()=>JSON.stringify({answers:ai,verdict:'当回合点评'}));
 const out=await api.evaluateMatchQuiz('love',user,p,room,matchRound3Config,r9Signal());
 assert.equal(out.score,80);assert.equal(out.verdict,'当回合点评');assert.equal(req.length,1);
 assert.doesNotMatch(JSON.stringify(req),/1777771234567|timestamp|userAnswers|completedQuizIds/);
 assert.ok(!req[0].tools?.length);
});
test('match-round9: quiz result feeds safe text while hardware remains disabled in an enabled room',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[0],{result}=r9Quiz(),base={...api.createMatchRoom(p),settings:{hardwareEnabled:true}};
 const {room}=api.applyMatchQuizResult(base,{...result,verdict:'private_verdict'});
 const req=mockMatchRound3Model(t,()=> '那我们聊第四题吧。');
 await api.generateMatchReplyRich(p,room,matchRound3Config,r9Signal(),{globalSettings:api.DEFAULT_MATCH_GLOBAL_SETTINGS,emergencyLocked:false});
 const payload=JSON.stringify(req);
 assert.match(payload,/恋爱默契.*80%/);assert.doesNotMatch(payload,/private_verdict|quizMeta|completedQuizIds/);
 assert.ok(req.length&&req.every(r=>!r.tools?.length));
});
test('match-round9: strip projects only public text in timeline order and clips to eight messages',()=>{
 const rows=Array.from({length:10},(_,i)=>({id:String(i),role:i%2?'user':'assistant',content:'消息 '+i,innerThought:'secret',translation:'translation',bookmark:'chapter',timestamp:i}));
 rows[1].content='data:image/png;base64,fooAB+/=';
 const got=api.selectMatchStripMessages(rows,rows.map(m=>m.id).reverse());
 assert.deepEqual(got.map(m=>m.id),rows.slice(0,8).map(m=>m.id));assert.equal(got[1].text,'［附件］');
 assert.ok(got.every(m=>Object.keys(m).sort().join(',')==='id,role,text'));
});
test('match-round9: strip avoids empty or duplicate selections and emits card and image summaries',()=>{
 const base={role:'assistant',content:'',timestamp:0};
 const rows=[{...base,id:'empty'},{...base,id:'image',imageKind:'generated',content:''},{...base,id:'image',content:'duplicate'},{...base,id:'quiz',quizMeta:r9Quiz().result}];
 assert.deepEqual(api.selectMatchStripMessages(rows,['image','quiz','empty','missing']).map(m=>m.text),['［图片］','［默契测试 · 80%］']);
});
test('match-round9: strip line wrapping fits the fake width and never runs past six rows',()=>{
 const lines=api.wrapMatchStripText('长'.repeat(50),5,s=>Array.from(s).length);
 assert.equal(lines.length,6);assert.ok(lines.every(s=>Array.from(s).length<=5));assert.ok(lines.at(-1).endsWith('…'));
 assert.ok(720*(228+8*(64+32*api.MAX_MATCH_STRIP_LINES))<=api.MAX_MATCH_STRIP_PIXELS);
});
test('match-round9: delete/clear stops group speech and poster cancellation cannot report success',()=>{
 const s=r9Source('src/components/match/MatchGroupView.tsx');
 assert.ok(s.includes('if(speech.playing===m.id)speech.stop();void work(async()=>setRoom(await deleteMatchGroupMessage'));
 assert.ok(s.includes('speech.stop();void work(async()=>{setRoom(await clearMatchGroupMessages'));
 assert.ok(s.includes("result!=='cancelled')setNote('三人纪念海报已生成。')"));
});
test('match-round9: daily quest equality covers mutable counters and polling only runs in a visible document',()=>{
 const state=api.resolveMatchQuestDay(undefined,'2026-12-08'),q=api.matchDailyQuestSelection(state.day)[0];
 assert.ok(api.sameMatchQuestState(state,JSON.parse(JSON.stringify(state))));
 assert.equal(api.sameMatchQuestState(state,{...state,progress:{...state.progress,[q.id]:1}}),false);
 assert.equal(api.sameMatchQuestState(state,{...state,pending:{...state.pending,[q.id]:'a'}}),false);
 const s=r9Source('src/components/match/MatchDailyQuestsBar.tsx');
 assert.ok(s.includes("document.visibilityState==='visible')refresh"));
 assert.ok(s.includes('id&&rooms[id]?id:friends.length===1?friends[0].id:'));
});
test('match-round9: opener count and room-specific call display name are wired',()=>{
 assert.ok(r9Source('src/components/match/MatchDiscoveryModal.tsx').includes('备选开场白（{form.altOpeners?.length ?? 0}/4）'));
 assert.ok(r9Source('src/components/match/MatchCall.tsx').includes('name={getRoom()?.settings?.remarkName || profile.name}'));
});
test('match-round9: chapters preserve order and scrolling helpers anchor and clear return labels',()=>{
 const messages=[{id:'new',bookmark:' 第一 \n 章 '},{id:'skip'},{id:'old',bookmark:'第二章'}];
 assert.deepEqual(api.getMatchQuickChapters(messages),[{id:'new',label:'第一 章'},{id:'old',label:'第二章'}]);
 assert.equal(api.getMatchChapterOffset(100,50,200,250,60),230);
 assert.equal(api.getMatchChapterOffset(0,90,200,10,40),0);
 assert.equal(api.matchReturnPillLabel(true),'↓ 有新消息');assert.equal(api.matchReturnPillLabel(false),'↓ 回到底部');
 assert.match(r9Source('src/components/match/MatchChatHeader.tsx'),/!cleanView&&chapters.length>0/);
 assert.ok(r9Source('src/views/MatchView.tsx').includes('onChapter={id=>{setStaged(null);locateMessage(id)'));
});

const hotfixBranch=(id,room)=>({id,title:id,at:1,room});
function hotfixJournal(disk,p,target,previous,live,other=[]){
 disk.set(api.MATCH_BRANCH_KEY,JSON.stringify({[p.id]:[target,...other],$switch:{profileId:p.id,targetId:target.id,previous}}));
 if(live)disk.set(api.MATCH_ROOMS_KEY,JSON.stringify({[p.id]:live}));
}
test('match-hotfix: advanced switch finalizes the target without losing the previous timeline',async t=>{
 const disk=useMatchMediaStorage(t),p=api.MATCH_PROFILES[10],peer=api.MATCH_PROFILES[11],base=api.createMatchRoom(p);
 const target=hotfixBranch('target',{...base,messages:[api.makeMatchMessage('assistant','目标分支')]});
 const previous=hotfixBranch('previous',base);
 const live=api.appendMatchMessage(target.room,api.makeMatchMessage('user','后续新消息'));
 await api.saveMatchRooms({[p.id]:live});
 hotfixJournal(disk,p,target,previous,null);
 assert.deepEqual(await api.loadMatchBranches(peer.id),[]);
 assert.deepEqual((await api.loadMatchBranches(p.id)).map(b=>b.id),['previous']);
 assert.equal((await api.loadMatchRooms())[p.id].messages.at(-1).content,'后续新消息');
 assert.ok(!JSON.parse(disk.get(api.MATCH_BRANCH_KEY)).$switch);
});
test('match-hotfix: an ambiguous switch retains both timelines even at capacity and does not block other rooms',async t=>{
 const disk=useMatchMediaStorage(t),[p,q]=api.MATCH_PROFILES,room=api.createMatchRoom(p);
 const target=hotfixBranch('target',{...room,messages:[api.makeMatchMessage('assistant','目标')]});
 const other=Array.from({length:4},(_,i)=>hotfixBranch('extra_'+i,room));
 await api.saveMatchRooms({[p.id]:{...room,messages:[api.makeMatchMessage('assistant','第三条路线')]}});
 hotfixJournal(disk,p,target,hotfixBranch('previous',room),null,other);
 await api.addMatchBranch(api.createMatchRoom(q),'不相关的分支');
 assert.deepEqual((await api.loadMatchBranches(p.id)).map(b=>b.id),['previous','target','extra_0','extra_1','extra_2','extra_3']);
 assert.equal((await api.loadMatchBranches(q.id)).length,1);
});
test('match-hotfix: deleted room journal contributes both branches’ image IDs to real cleanup',async t=>{
 const disk=useMatchMediaStorage(t),p=api.MATCH_PROFILES[5],room=api.createMatchRoom(p);
 const target=api.makeMatchMessage('assistant','','generated'),previous=api.makeMatchMessage('assistant','','generated');
 await api.saveMatchImage(target.id,IMAGE_FIXTURE);await api.saveMatchImage(previous.id,IMAGE_FIXTURE);
 hotfixJournal(disk,p,hotfixBranch('target',{...room,messages:[target]}),hotfixBranch('previous',{...room,messages:[previous]}),null);
 await api.loadMatchBranches(api.MATCH_PROFILES[6].id); // unrelated read may clear the journal first
 assert.ok(await api.cleanupMatchDeletedRoom(p.id));
 assert.equal(await api.loadMatchImage(target.id),null);assert.equal(await api.loadMatchImage(previous.id),null);
 assert.ok(!JSON.parse(disk.get(api.MATCH_BRANCH_KEY)).$switch);
});
test('match-hotfix: a sole portable bookmark cannot be removed, and ghost bookmarks are stripped on both import paths',()=>{
 const p=api.MATCH_PROFILES[0],base=api.createMatchRoom(p),placeholder={id:'chapter',role:'assistant',content:'',timestamp:1,bookmarkOnly:true,bookmark:'第一章'};
 const room={...base,messages:[placeholder]};
 const retained=api.setMatchMessageBookmark(room,'chapter','');
 assert.equal(retained,room);assert.equal(api.parseMatchRooms(JSON.stringify({[p.id]:retained}))[p.id].messages.length,1);
 const ghost={...placeholder,bookmark:'   '},withOpener={...base,messages:[...base.messages,ghost]};
 assert.equal(api.parseMatchRooms(JSON.stringify({[p.id]:withOpener}))[p.id].messages.length,1);
 const encoded=JSON.parse(api.serializeMatchRoom(p,withOpener));
 assert.equal(encoded.exportedRoom.messages.length,1);
 encoded.exportedRoom.messages.push(ghost);
 assert.equal(api.parseMatchRoomTransfer(JSON.stringify(encoded),p).messages.length,1);
});
test('match-hotfix: complete tavern backup includes Match IDB blobs but not unrelated module blobs',async t=>{
 const {IDBFactory}=await import('fake-indexeddb');
 useMatchMediaStorage(t);
 const existing=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:new IDBFactory()});
 t.after(async()=>{await api.deleteTavernKvBlob(api.MATCH_MOMENTS_KEY);await api.deleteTavernKvBlob('ycy_llm_config');
   if(existing)Object.defineProperty(globalThis,'indexedDB',existing);else delete globalThis.indexedDB;});
 localStorage.setItem(api.MATCH_LETTERS_KEY,'[]');
 assert.equal(api.SignInCodeEngine.moduleForKey(api.MATCH_MOMENTS_KEY),'tavern');
 assert.ok(await api.saveTavernKvBlob(api.MATCH_MOMENTS_KEY,JSON.stringify([api.createUserMatchMoment('只有 IndexedDB','日常')])));
 assert.ok(await api.saveTavernKvBlob('ycy_llm_config',JSON.stringify({model:'settings-only'})));
 assert.equal(localStorage.getItem(api.MATCH_MOMENTS_KEY),null);
 const read=async mode=>JSON.parse(await api.SignInCodeEngine.generateCompleteBackup(mode,true)).snapshot;
 const tavern=await read('tavern'),all=await read('all');
 assert.equal(tavern[api.MATCH_MOMENTS_KEY].value[0].text,'只有 IndexedDB');
 assert.ok(tavern[api.MATCH_LETTERS_KEY]);assert.equal(tavern.ycy_llm_config,undefined);
 assert.equal(all.ycy_llm_config.value.model,'settings-only');
});
test('match-hotfix: no hardware tools for gift/fate regeneration; both clients recheck the live stop lock',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[1],req=mockMatchRound3Model(t,()=> '已接着聊。');
 for(const m of [api.makeMatchMessage('user','送一份礼物',undefined,{gift:{id:'latte'}}),api.makeMatchFateMessage({kind:'coin',result:'正面'})]){
  const room=api.appendMatchMessage({...api.createMatchRoom(p),settings:{hardwareEnabled:true}},m);
  await api.generateMatchReplyRich(p,room,matchRound3Config,r9Signal(),{globalSettings:api.DEFAULT_MATCH_GLOBAL_SETTINGS,getEmergencyLocked:()=>false});
 }
 assert.equal(req.length,2);assert.ok(req.every(r=>!r.tools?.length));
 const source=r9Source('src/core/match/matchGeneration.ts');
 assert.equal(source.split('authorizeHardwareTool: () => Boolean(hardwareEnabled && !options?.getEmergencyLocked?.())').length-1,2);
});
test('match-hotfix: Tavern export and model memory omit manual images, calls and bookmark placeholders',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[2],room=api.createMatchRoom(p);
 const user=api.makeMatchMessage('user','可见内容'),ai=api.makeMatchMessage('assistant','可见回复');
 const rows=[user,ai,api.makeMatchMessage('user','也保留'),api.makeMatchMessage('assistant','private-manual','generated'),
  api.makeMatchMessage('assistant','private-call',undefined,{callMeta:{direction:'incoming',status:'connected',durationSec:12}}),
  {...api.makeMatchMessage('assistant','private-bookmark'),bookmarkOnly:true,bookmark:'标题'}];
 const next={...room,messages:rows};
 assert.equal(api.matchTextCount(next),3);
 const result=await api.exportMatchRoomToTavern(p,next);
 const saved=await api.TavernStore.getInstance().getSessionAsync(result.card.id);
 assert.deepEqual(saved.map(m=>m.content),['可见内容','可见回复','也保留']);
 const req=mockMatchRound3Model(t,()=> '["这段话题"]');
 await api.summarizeMatchRoomMemory(p,next,matchRound3Config,r9Signal(),{globalSettings:api.DEFAULT_MATCH_GLOBAL_SETTINGS});
 const sent=JSON.stringify(req);assert.match(sent,/可见内容/);assert.doesNotMatch(sent,/private-manual|private-call|private-bookmark/);
});
test('match-hotfix: special cards reject edits at the core and quiz header still selects its bubble',()=>{
 const p=api.MATCH_PROFILES[0],room=api.createMatchRoom(p);
 const flags=[{quizMeta:{}},{fateMeta:{}},{callMeta:{}},{gift:{}},{bookmarkOnly:true}];
 for(const flag of flags){
  const entry={...api.makeMatchMessage('user','卡片摘要'),...flag},thread={...room,messages:[entry]};
  assert.equal(api.editMatchMessage(thread,entry.id,'覆写'),thread);
 }
 assert.equal(api.canTranslateMatchMessage({...api.makeMatchMessage('user','测验'),quizMeta:{}}),false);
 const bubble=r9Source('src/components/match/MatchBubbleContent.tsx'),view=r9Source('src/views/MatchView.tsx');
 assert.match(bubble,/summary, \.match-quiz-card details,/);
 assert.match(bubble,/!message\.quizMeta&&!message\.gift&&!message\.fateMeta&&!message\.callMeta/);
 assert.match(view,/!target\.quizMeta&&!target\.gift\)void handlePromiseAction/);
});
test('match-hotfix: swipe memo does not depend on a recreated candidate list or favorite/room object',()=>{
 const s=r9Source('src/views/MatchView.tsx');
 assert.match(s,/eligible\.map\(p=>p\.id\)\.sort\(\)\.join/);
 assert.match(s,/\[mode,swipePoolKey,globalSettings\.preferFavorites,deckSeed\]/);
});
test('match-hotfix: a room deleted between quest checks releases its reservation and the next claim reaches a milestone',async t=>{
 const disk=useMatchMediaStorage(t),day=api.getMatchQuestDay(),q=api.matchDailyQuestSelection(day)[0],[p,peer]=api.MATCH_PROFILES;
 const state={...api.resolveMatchQuestDay(undefined,day),progress:{[q.id]:q.goal}};
 disk.set(api.MATCH_DAILY_QUESTS_KEY,JSON.stringify(state));
 let reads=0;const absent=()=>++reads===1?api.createMatchRoom(p):undefined;
 await assert.rejects(api.redeemMatchDailyQuest(q.id,p.id,absent,async()=>assert.fail('missing room written')),/房间已删除/);
 assert.equal((await api.loadMatchDailyQuests()).pending[q.id],undefined);
 let live={...api.createMatchRoom(peer),affinity:17};
 await api.redeemMatchDailyQuest(q.id,peer.id,()=>live,async(_,next)=>{live=next;});
 assert.equal(live.affinity,19);assert.ok(live.milestones.some(m=>m.kind==='stage18'));
});
test('match-hotfix: explicit social cleanup releases only reservations for the deleted room',async t=>{
 const disk=useMatchMediaStorage(t),day=api.getMatchQuestDay(),[q1,q2]=api.matchDailyQuestSelection(day),[p,peer]=api.MATCH_PROFILES;
 const state={...api.resolveMatchQuestDay(undefined,day),progress:{[q1.id]:q1.goal,[q2.id]:q2.goal},pending:{[q1.id]:p.id,[q2.id]:peer.id}};
 disk.set(api.MATCH_DAILY_QUESTS_KEY,JSON.stringify(state));
 await api.pruneMatchRoomSocialData(p.id);
 const out=await api.loadMatchDailyQuests();assert.equal(out.pending[q1.id],undefined);assert.equal(out.pending[q2.id],peer.id);
 assert.match(r9Source('src/components/match/MatchDailyQuestsBar.tsx'),/reservation&&rooms\[reservation\]/);
});
test('match-hotfix: AI draft is cancellable while the Tavern dropdown and save form remain disabled',()=>{
 const s=r9Source('src/components/match/MatchDiscoveryModal.tsx');
 assert.match(s,/成年 AI 角色<select disabled=\{busy\}/);
 assert.match(s,/onClick=\{close\} disabled=\{busy&&!task\.current\}/);
 assert.match(s,/onClick=\{stopDraft\}>停止生成/);
 assert.match(s,/finally \{ if\(task\.current===abort\)/);
});
test('match-hotfix: never auto-delete customized rooms or openers with a bookmark, star or reaction',()=>{
 const p=api.MATCH_PROFILES[5],room=api.createMatchRoom(p);
 assert.ok(api.isUntouchedMatchRoom(room,p,false));
 for(const fields of [{settings:{remarkName:'备注'}},{recap:{}},{callCount:1},{completedQuizIds:['love']}]){
  assert.equal(api.isUntouchedMatchRoom({...room,...fields},p,false),false);
 }
 for(const fields of [{starred:true},{bookmark:'开场章'},{reaction:'❤️'}]){
  assert.equal(api.isUntouchedMatchRoom({...room,messages:[{...room.messages[0],...fields}]},p,false),false);
 }
});
test('match-hotfix: bulk cleanup excludes rooms with group, letter, moment or branch records',async t=>{
 useMatchMediaStorage(t);
 const [group1,group2,letter,moment,branch,empty]=api.MATCH_PROFILES;
 await api.createMatchGroup([group1.id,group2.id],'小群','普通场景');
 await api.saveMatchLetter({id:'letter',profileId:letter.id,body:'留着的信',createdAt:1});
 await api.updateMatchMoments(()=>[api.createUserMatchMoment('动态','日常',[moment.id])]);
 await api.addMatchBranch(api.createMatchRoom(branch),'历史分支');
 assert.deepEqual(await api.filterMatchCleanupCandidates([group1,group2,letter,moment,branch,empty].map(p=>p.id)),[empty.id]);
 assert.match(r9Source('src/views/MatchView.tsx'),/await filterMatchCleanupCandidates\(candidates\)/);
});
test('match-hotfix: changing profiles aborts quiz and secret actions and resets UI locks',()=>{
 const view=r9Source('src/views/MatchView.tsx'),quiz=r9Source('src/components/match/MatchQuizPanel.tsx'),secret=r9Source('src/components/match/MatchSecretsSection.tsx');
 assert.match(view,/<MatchPlayPanel key=\{activeProfile\.id\}/);
 assert.match(quiz,/useLayoutEffect\(\(\)=>\{reset\(\);return\(\)=>\{task\.current\?\.abort\(\);task\.current=null/);
 assert.match(secret,/useLayoutEffect\(\(\)=>\{setBusy\(null\);setNotice\(''\);return\(\)=>\{task\.current\?\.abort\(\);task\.current=null/);
});

const finalMatchUi=(file)=>r9Source('src/components/match/'+file);
test('match-final: record tabs fit four columns and every tab switch drops old message selections',()=>{
 const css=r9Source('src/views/matchView.css'),lib=finalMatchUi('MatchRoomLibrary.tsx');
 assert.match(css,/\.match-library-tabs\s*\{[^}]+repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
 assert.match(lib,/const resetList = \(\) => \{ setPicked\(new Set\(\)\);/);
 for(const tab of ['history','gallery','quotes','bookmarks']){
  const line=lib.split('\n').find(line=>line.includes("setTab('"+tab+"')"));
  assert.ok(line?.includes('resetList()'),tab);
 }
});
test('match-final: midnight and other bubble themes apply only to top-level message paragraphs',()=>{
 const css=r9Source('src/views/matchView.css');
 assert.doesNotMatch(css,/\.match-message(?:-user)?\s+p\b/);
 for(const suffix of ['','-user'])assert.ok(css.includes('.match-message'+suffix+' .match-bubble-body > p'));
 assert.match(css,/\[data-bubble-theme\]:not\([^\n]+\.match-message \.match-bubble-body > p/);
});
test('match-final: call cards never offer regeneration or speech, including direct regenerate entry',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[0],call=api.makeMatchMessage('assistant','通话已结束',undefined,{callMeta:{direction:'incoming',status:'connected',durationSec:5}});
 const req=mockMatchRound3Model(t,()=> '不应该请求');
 let stopped=0,written=0;
 const {handleRegenerate}=api.createMatchReplies(finalReplySetup(p,{...api.createMatchRoom(p),messages:[call]},()=>stopped++,()=>written++));
 await handleRegenerate(p,call);assert.deepEqual([req.length,stopped,written],[0,0,0]);
 assert.match(r9Source('src/views/MatchView.tsx'),/!item\.bookmarkOnly&&!item\.callMeta/);
 const bubble=finalMatchUi('MatchBubbleContent.tsx');
 assert.match(bubble,/message\.content && !message\.callMeta &&/);
 assert.match(bubble,/isLatestAssistant && message\.imageKind !== 'generated' && !message\.callMeta/);
});
test('match-final: audition stops chat queue first and cancelled custom speech never falls through',()=>{
 const view=r9Source('src/views/MatchView.tsx'),drawer=finalMatchUi('MatchProfileDrawer.tsx'),model=finalMatchUi('MatchDrawerModelTab.tsx'),speech=finalMatchUi('useMatchSpeech.ts');
 assert.match(view,/<MatchProfileDrawer stopSpeech=\{stopSpeech\}/);
 assert.match(drawer,/<MatchDrawerModelTab stopSpeech=\{stopSpeech\}/);
 assert.match(model,/stopSpeech\(\);setNotice\(''\);void preview\.speak/);
 assert.match(speech,/if\(played\|\|token!==seq\.current\)return;[\s\S]+?TTSManager\.getInstance\(\)\.prepare/);
});
test('match-final: return to bottom synchronously re-arms follow for the next stream frame',()=>{
 const s=finalMatchUi('useMatchChatNavigation.ts').split('const goToLatest = () => {')[1].split('useLayoutEffect')[0];
 assert.match(s,/followsLatest\.current = true;[\s\S]+setAtLatest\(true\);[\s\S]+log\.scrollTop = log\.scrollHeight/);
 assert.doesNotMatch(s,/syncLatestPosition\(log\)/);
});
test('match-final: delete and reset release the thought lock and discard transient room state',()=>{
 const view=r9Source('src/views/MatchView.tsx');
 const deletion=view.split('const handleDeleteRoom =')[1].split('const toggleRoomPin')[0];
 const reset=view.split('const handleResetRoom =')[1].split('const handlePromiseAction')[0];
 for(const token of ['cancelThought()','setStaged(null)','setCleanRoom(null)','setDirectorOpen(false)','setGiftRoom(null)','setLetterRoom(null)','activeIdRef.current=null']){
  assert.ok(deletion.includes(token),token);
 }
 for(const token of ['cancelThought()','suggestAbortRef.current?.abort()','setSuggestLoadingRoom(null)','setSuggestionsByRoom','setStaged(null)','updateAttached(id)','setDismissedReplyByRoom','followsLatest.current=true','setAtLatest(true)','setHasNewReply(false)']){
  assert.ok(reset.includes(token),token);
 }
});
function finalReplySetup(p,room,onStop,onCommit){
 const noop=()=>{};
 return {roomsRef:{current:{[p.id]:room}},requests:{current:new Map()},mediaRequests:{current:new Map()},safetyConfig:{emergencyLock:true},
  llmConfig:matchRound3Config,globalSettingsRef:{current:api.DEFAULT_MATCH_GLOBAL_SETTINGS},connectionProfiles:[],readEmergencyLock:()=>true,
  mounted:{current:true},activeIdRef:{current:p.id},stopSpeech:onStop,showToast:noop,setReplyStates:noop,setReplyErrors:noop,setFailedActionByRoom:noop,
  setDismissedReplyByRoom:noop,setStreamingReplies:noop,commitRooms:async next=>{onCommit(next);return true;}};
}
test('match-final: regeneration survives changed reaction/favorite references on target and siblings',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[3],room=api.createMatchRoom(p),user=api.makeMatchMessage('user','请继续');
 const prefix=api.makeMatchMessage('assistant','前一泡'),last={...api.makeMatchMessage('assistant','后一泡'),replyGroupId:prefix.id};
 prefix.replyGroupId=prefix.id;
 const thread={...room,messages:[...room.messages,user,prefix,last]};
 const events=[];let committed;
 const settings=finalReplySetup(p,thread,()=>events.push('speech stopped'),next=>{committed=next[p.id];});
 mockMatchRound3Model(t,()=>{
  events.push('network');
  settings.roomsRef.current={[p.id]:{...thread,messages:thread.messages.map(m=>m===prefix?{...m,reaction:'❤️'}:m===last?{...m,starred:true}:m)}};
  return '新的回复。';
 });
 await api.createMatchReplies(settings).handleRegenerate(p,last);
 assert.deepEqual(events,['speech stopped','network']);
 assert.equal(committed.messages.at(-1).id,last.id);
 assert.equal(committed.messages.at(-1).content,'新的回复。');
 assert.equal(committed.messages.at(-1).starred,true);
});
test('match-final: ambient failures are handled only by the current playback generation and stop is stable',()=>{
 const s=finalMatchUi('useMatchAmbient.ts');
 assert.match(s,/const stop=useCallback/);
 assert.match(s,/try\{[\s\S]+await next\.play\([\s\S]+\}catch\(error\)\{[\s\S]+generation\.current===token[\s\S]+setError/);
 assert.match(s,/return \{playing,error,play,[^\n]+,stop\}/);
});
test('match-final: rejected fetch uses offline dynamic, comment, letter and group suggestions; abort still cancels',async t=>{
 useMatchMediaStorage(t);
 const [p,q]=api.MATCH_PROFILES,room=api.createMatchRoom(p),cfg=matchRound3Config;
 const old=globalThis.fetch;
 globalThis.fetch=async()=>{throw new Error('offline fixture');};
 t.after(()=>{globalThis.fetch=old;globalThis.__YCY_DEVICE_MANAGER__?.simulator?.destroy?.();delete globalThis.__YCY_DEVICE_MANAGER__;});
 const group={memberIds:[p.id,q.id],messages:[],scene:'台阶'};
 const [moment]=await api.generateMatchMoments([p],cfg,r9Signal());assert.ok(moment.text);
 const reply=await api.generateMatchMomentComment(p,moment,'你好',cfg,r9Signal());assert.equal(reply.online,false);assert.ok(reply.reply);
 assert.ok((await api.generateMatchLetter(p,room,cfg,r9Signal())).body);
 assert.equal((await api.suggestMatchGroupReplies(group,[p,q],cfg,r9Signal())).length,3);
 const c=new AbortController();c.abort();
 await assert.rejects(api.generateMatchMomentComment(p,moment,'你好',cfg,c.signal),/已取消/);
});
test('match-final: poster captions and grapheme wrapping preserve whole emoji and ignore hidden fields',()=>{
 const m={id:'pictured',role:'user',imageKind:'upload',content:'公园散步 👩🏽‍💻',innerThought:'hidden',translation:'hidden',bookmark:'hidden'};
 const [line]=api.selectMatchStripMessages([m],[m.id]);
 assert.equal(line.text,'［图片］ 公园散步 👩🏽‍💻');
 const family='👩🏽‍💻', measure=s=>Array.from(new Intl.Segmenter().segment(s)).length;
 assert.deepEqual(api.wrapMatchStripText(family.repeat(3),1,measure),[family,family,family]);
 assert.deepEqual(api.wrapMatchStripText('你我他她',1,measure,2),['你','…']);
});
test('match-final: user quote poster credits user and recap text clears the footer with an avatar fallback',()=>{
 const room=finalMatchUi('MatchRoomLibrary.tsx'),view=r9Source('src/views/MatchView.tsx'),s=finalMatchUi('matchExports.ts');
 assert.match(room,/exportMatchPoster\(message\.role==='user'\?\(room\.settings\?\.userCallName\|\|globalUserName\|\|'你'\)/);
 assert.match(view,/exportMatchPoster\(target\.role==='user'\?\(live\.settings\?\.userCallName\|\|globalSettingsRef\.current\.userCallName\|\|'你'\)/);
 const card=s.split('export async function exportMatchBondCard')[1].split('export function exportMatchGroupScript')[0];
 assert.match(card,/ctx\.fillStyle=profile\.color;ctx\.fillRect[\s\S]+Array\.from\(name\)\[0\]/);
 assert.match(s,/bottom=1140-38;[\s\S]+wrapMatchStripText\(summary,[^\n]+Math\.floor\(\(bottom-startY\)\/step\)\+1/);
});
test('match-final: panel boundaries sync imported fields, require two real candidates, reset drag, and disable busy visitor links',()=>{
 const drawer=finalMatchUi('MatchProfileDrawer.tsx'),group=finalMatchUi('MatchGroupView.tsx'),promises=finalMatchUi('MatchPromisesSection.tsx');
 assert.match(drawer,/pendingDim\.current===undefined\)setDim[\s\S]+prev\[key\]\.trim\(\)===sourceFields\[key\]/);
 assert.match(group,/candidates\.length<2&&<p>先匹配或收藏两位角色/);
 assert.doesNotMatch(promises,/maxLength=\{240\}/);assert.match(promises,/maxLength=\{120\}/);
 assert.match(finalMatchUi('MatchSwipeDeck.tsx'),/useLayoutEffect\(\(\)=>\{setDrag\(\{x:0,y:0\}\);gesture\.current=null;\},\[profile\?\.id\]\)/);
 assert.match(finalMatchUi('MatchMomentsPanel.tsx'),/className="match-member-chip" disabled=\{busy\} onClick=\{\(\)=>onChat\(author/);
});
test('match-final: all seven Match storage keys are registered and full reset returns wallpaper to cleanup',()=>{
 for(const key of [api.MATCH_CUSTOM_PROFILES_KEY,api.MATCH_BRANCH_KEY,api.MATCH_MOMENTS_KEY,api.MATCH_GROUPS_KEY,api.MATCH_LETTERS_KEY,api.MATCH_TEMPLATES_KEY,api.MATCH_DAILY_QUESTS_KEY]){
  assert.ok(api.LARGE_TAVERN_STORAGE_KEYS.includes(key),key);
 }
 const p=api.MATCH_PROFILES[4],room={...api.createMatchRoom(p),settings:{wallpaperImageId:'wall_fixture',wallpaperPreset:'custom'}};
 assert.deepEqual(api.resetMatchRoom(room,p,false).removedImageIds,['wall_fixture']);
 assert.deepEqual(api.resetMatchRoom(room,p,true).removedImageIds,[]);
});
test('match-final: failed import/fork remove only their own checkpoint and tail fork is rejected',async t=>{
 useMatchMediaStorage(t);
 const p=api.MATCH_PROFILES[97],base=api.createMatchRoom(p),room=api.appendMatchMessage(base,api.makeMatchMessage('user','第二条'));
 const existing=await api.addMatchBranch(room,'已存在');
 let attempts=0;
 const options={room,readLive:()=>room,replaceTimeline:async()=>{attempts++;return false;},alive:()=>true,confirmFull:()=>false,onImported:()=>assert.fail(),showToast:()=>assert.fail()};
 await assert.rejects(api.runMatchBranchAction({...options,action:{kind:'import',room:base,original:room}}),/导入未能保存/);
 assert.deepEqual((await api.loadMatchBranches(p.id)).map(b=>b.id),[existing.id]);
 await assert.rejects(api.runMatchBranchAction({...options,action:{kind:'fork',messageId:room.messages[0].id}}),/未能分叉/);
 assert.deepEqual((await api.loadMatchBranches(p.id)).map(b=>b.id),[existing.id]);
 await assert.rejects(api.runMatchBranchAction({...options,action:{kind:'fork',messageId:room.messages.at(-1).id}}),/较早/);
 assert.equal(attempts,2);
});
test('match-wave3: emergency stop stays reachable above Match modals and ContractSurgeModal clears lightbox z-index',()=>{
 const estop=r9Source('src/components/EmergencyStopBtn.tsx');
 const bar=r9Source('src/components/DeviceStatusBar.tsx');
 const surge=r9Source('src/components/ContractSurgeModal.tsx');
 assert.doesNotMatch(estop,/activeTab !== 'chat'/);
 assert.match(estop,/activeTab !== 'tavern' && \(isHardwareActive \|\| isStopping\)/);
 assert.match(bar,/data-global-emergency-stop="true"/);
 assert.match(surge,/z-\[135\]/);
});
test('match-wave3: disabling room hardware mid-request revokes authorizeHardwareTool and gift/fate retry skips chat quest',()=>{
 const replies=finalMatchUi('useMatchReplies.ts');
 assert.match(replies,/getEmergencyLocked:\s*\(\)\s*=>[\s\S]+!roomsRef\.current\[id\]\?\.settings\?\.hardwareEnabled \|\| readEmergencyLock\(\)/);
 assert.match(replies,/emergencyLocked:\s*safetyConfig\.emergencyLock,\s*getEmergencyLocked:\s*\(\)\s*=>\s*!roomsRef\.current\[id\]\?\.settings\?\.hardwareEnabled \|\| readEmergencyLock\(\)/);
 assert.match(replies,/!nextRoom\.messages\.at\(-1\)\?\.quizMeta&&!nextRoom\.messages\.at\(-1\)\?\.gift&&!nextRoom\.messages\.at\(-1\)\?\.fateMeta/);
});
test('match-wave3: matchView.css isolates form contrast, keeps retry/toast/draft in clean view, styles voice transcript and caps tools basket',()=>{
 const css=r9Source('src/views/matchView.css');
 assert.match(css,/html \.match-view :is\(input:not\(\[type=checkbox\]\)[\s\S]+background-color:\s*var\(--match-input-bg\)\s*!important/);
 assert.match(css,/html \.match-view \.match-filters select,\s*html \.match-view \.match-candidate-search input/);
 const cleanLine=css.split('\n').find(line=>line.includes('.match-chat[data-clean-view="true"] :is(.match-chat-head'));
 assert.ok(cleanLine);
 assert.doesNotMatch(cleanLine,/\.match-retry|\.match-toast-bar|\.match-attachment-draft/);
 assert.match(css,/\.match-voice-bubble > p \{[\s\S]+white-space:pre-wrap;overflow-wrap:anywhere;user-select:text/);
 assert.match(css,/\.match-tools-basket \{[\s\S]+calc\(100dvh - var\(--match-tools-bottom, 62px\) - env\(safe-area-inset-top, 0px\) - 16px\)/);
});
test('match-wave3: chapter smooth jump computes targetAtEnd from targetTop with jumpGuardUntil',()=>{
 const nav=finalMatchUi('useMatchChatNavigation.ts');
 assert.match(nav,/const targetTop=getMatchChapterOffset\(/);
 assert.match(nav,/const targetAtEnd=isAtMatchLatest\(targetTop,log\.clientHeight,log\.scrollHeight\)/);
 assert.match(nav,/if \(atEnd && Date\.now\(\) < jumpGuardUntil\.current\) return;/);
});
test('match-wave3: stale daily quest reservation for a deleted room clears automatically on claim to another room',async t=>{
 useMatchMediaStorage(t);
 const [p,peer]=api.MATCH_PROFILES;
 const day=api.getMatchQuestDay();
 const q=api.matchDailyQuestSelection(day)[0];
 const state={version:1,day,progress:{[q.id]:q.goal},claimed:{},pending:{[q.id]:p.id},lastCompletedDay:day,streak:1,collapsed:false};
 localStorage.setItem(api.MATCH_DAILY_QUESTS_KEY,JSON.stringify(state));
 const rooms={[peer.id]:api.createMatchRoom(peer)};
 const next=await api.redeemMatchDailyQuest(q.id,peer.id,pid=>rooms[pid],async(_,updated)=>{rooms[peer.id]=updated;});
 assert.equal(next.claimed[q.id],peer.id);
 assert.equal(next.pending[q.id],undefined);
 assert.equal(rooms[peer.id].affinity,12);
});
test('match-wave3: untouched cleanup protects rooms with quest/moment affinity, hasStarted, or pending quest reservation',async t=>{
 useMatchMediaStorage(t);
 const [p1,p2,p3,p4]=api.MATCH_PROFILES;
 const rReward={...api.createMatchRoom(p1),affinity:12,dailyQuestRewards:[api.getMatchQuestDay()+':chat_3']};
 const rAffinity={...api.createMatchRoom(p2),affinity:11};
 const rStarted={...api.createMatchRoom(p3),hasStarted:true};
 assert.equal(api.isUntouchedMatchRoom(rReward,p1,false),false);
 assert.equal(api.isUntouchedMatchRoom(rAffinity,p2,false),false);
 assert.equal(api.isUntouchedMatchRoom(rStarted,p3,false),false);
 const day=api.getMatchQuestDay();
 const q=api.matchDailyQuestSelection(day)[0];
 localStorage.setItem(api.MATCH_DAILY_QUESTS_KEY,JSON.stringify({version:1,day,progress:{[q.id]:q.goal},claimed:{},pending:{[q.id]:p4.id},lastCompletedDay:day,streak:1,collapsed:false}));
 const kept=await api.filterMatchCleanupCandidates([p4.id]);
 assert.deepEqual(kept,[]);
});
test('match-wave3: suggestions close aborts, STT rebases live edits, keepOpen skips focus, and notice outranks mediaNotice',()=>{
 const view=r9Source('src/views/MatchView.tsx');
 assert.match(view,/onClose=\{\(\)=>\{if\(suggestLoadingRoom===activeProfile\.id\)\{suggestAbortRef\.current\?\.abort\(\);suggestAbortRef\.current=null;setSuggestLoadingRoom\(null\);\}setSuggestionsByRoom/);
 assert.match(view,/let committedPrefix = draftsRef\.current\[id\] \?\? '';[\s\S]+if \(liveDraft !== lastApplied\) committedPrefix = liveDraft;/);
 assert.match(view,/else if\(line\)\{updateDraft\(activeProfile\.id,line\);if\(!keepOpen\)textareaRef\.current\?\.focus\(\);\}/);
 assert.match(view,/\{toast \|\| notice \|\| mediaNotice \|\| favoritesNotice\}/);
});
test('match-wave3: manual summary is per-room, aborts auto-summary, and guards toasts to active room',()=>{
 const aids=finalMatchUi('useMatchAssistantAids.ts');
 assert.match(aids,/if \(!liveRoom \|\| manualSummaryRef\.current\.has\(id\) \|\| summarizingRooms\[id\]\) return;/);
 assert.match(aids,/summaryControllers\.current\.get\(id\)\?\.abort\(\);/);
 assert.match(aids,/if \(activeIdRef\.current === id\) showToast\(outcome\.added > 0/);
 assert.match(aids,/if \(mounted\.current && !controller\.signal\.aborted && activeIdRef\.current === id\) showToast\(describeMatchError\(error\)\)/);
});
test('match-wave3: branches panel reloads after busy clears, ambient uses speakingRef, header removes truncated label, avatar preserves emoji',()=>{
 assert.match(finalMatchUi('MatchBranchesPanel.tsx'),/const wasBusy=prevBusy\.current;prevBusy\.current=busy;\s*if\(wasBusy&&!busy&&!lock\.current\)/);
 assert.match(finalMatchUi('useMatchAmbient.ts'),/const speakingRef=useRef\(speaking\);[\s\S]+next\.setSpeaking\(speakingRef\.current\)/);
 assert.doesNotMatch(finalMatchUi('MatchChatHeader.tsx'),/label=\{"自动 · "\+mood\}/);
 assert.match(finalMatchUi('MatchAvatar.tsx'),/Array\.from\(profile\.name\)\.at\(-1\) \?\? ''/);
});
