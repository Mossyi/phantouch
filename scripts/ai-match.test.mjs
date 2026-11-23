import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const bundle = await build({
  stdin: {
    contents: "export * from './src/core/match/matchProfiles'; export * from './src/core/match/matchRooms';",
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
  assert.match(api.describeMatchError(new Error('content_filter policy blocked')), /破甲/);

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
