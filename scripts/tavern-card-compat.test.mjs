import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const load = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
    jsx: 'automatic',
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};

const createMockStorage = () => {
  const map = new Map();
  return {
    map,
    storage: {
      get length() { return map.size; },
      key: (i) => Array.from(map.keys())[i] ?? null,
      getItem: (key) => (map.has(key) ? map.get(key) : null),
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
    },
  };
};

// Minimal valid ZIP (STORE method 0) builder for testing parseZipCardBundle
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
};

const buildStoreZip = (files) => {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const { name, content } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, dataBuf);
    centralParts.push(central);
    offset += local.length + dataBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralBuf, eocd]);
};

test('第三方 ST V3 复杂角色卡适配：ext.position @D 深度、大预算蓝灯保护、中文逗号宏词、selectiveLogic 与防蓝灯递归雪崩', async () => {
  const { TavernCardParser } = await load('../src/core/tavern/tavernCardParser.ts');
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');

  const pad = (label, len) => `${label}：` + '修仙灵气规则设定'.repeat(Math.ceil(len / 8)).slice(0, len);
  const rawV3Card = {
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: '太虚修仙录',
      description: '修仙世界背景总述。',
      personality: '',
      scenario: '',
      first_mes: '欢迎大家体验本卡！更多作品请访问 https://example.com 获取专属大模型与预设教程。',
      alternate_greetings: [
        '清晨的云渺峰雾气弥漫，林师姐推开石门，看着正在院中打坐的{{user}}轻声问道：“今日早课准备好了吗？”'.repeat(8),
      ],
      extensions: {
        depth_prompt: {
          prompt: '请始终保持古典仙侠叙事口吻，回应{{user}}时结尾附带状态栏。',
          depth: 3,
          role: 'system',
        },
      },
      character_book: {
        name: '太虚修仙录 世界书',
        entries: [
          // 7 条带顶层 position: "after_char" 但 extensions.position: 4 (@D) 的蓝灯常驻条目，总计超 10,000 字符
          { id: 0, name: '世界地点总览', keys: [], content: `${pad('地点总览', 1200)}\n包含：幽冥沼泽、血狱荒原`, constant: true, enabled: true, position: 'after_char', insertion_order: 100, extensions: { position: 4, depth: 2, role: 0 } },
          { id: 1, name: '主要势力与组织', keys: [], content: pad('势力总览', 1200), constant: true, enabled: true, position: 'after_char', insertion_order: 100, extensions: { position: 4, depth: 2, role: 0 } },
          { id: 2, name: '关键人物与种族', keys: [], content: pad('人物总览', 1200), constant: true, enabled: true, position: 'after_char', insertion_order: 100, extensions: { position: 4, depth: 2, role: 0 } },
          { id: 3, name: '状态栏', keys: [], content: `${pad('状态栏协议', 1600)}\n<StatusBlock><status1>时间：第一日</status1></StatusBlock>`, constant: true, enabled: true, position: 'after_char', insertion_order: 100, extensions: { position: 4, depth: 0, role: 0 } },
          { id: 4, name: '世界核心规则', keys: [], content: pad('核心规则', 1500), constant: true, enabled: true, position: 'after_char', insertion_order: 100, extensions: { position: 4, depth: 2, role: 0 } },
          { id: 5, name: '规则：敏感点机制', keys: [], content: pad('敏感点规则', 1600), constant: true, enabled: true, position: 'after_char', insertion_order: 100, extensions: { position: 4, depth: 4, role: 0 } },
          { id: 6, name: '世界道德观', keys: [], content: pad('道德观', 1600), constant: true, enabled: true, position: 'after_char', insertion_order: 100, extensions: { position: 4, depth: 1, role: 0 } },
          { id: 7, name: '关键物品与技术', keys: [], content: pad('法宝技术', 1000), constant: true, enabled: true, position: 'before_char', insertion_order: 100, extensions: { position: 0 } },
          // 中文逗号 + {{user}} 宏关键词
          { id: 8, name: '{{user}}档案', keys: ['暗灵根，{{user}}'], content: '主角{{user}}身怀稀有暗灵根。', constant: false, enabled: true, position: 'after_char', insertion_order: 100, extensions: { position: 1 } },
          // selectiveLogic 官方枚举检验：1 = not_all, 2 = not_any
          { id: 9, name: '排除全部测试', keys: ['云渺峰'], secondary_keys: ['禁地', '封山'], selective: true, content: '云渺峰非封山禁地。', enabled: true, extensions: { selectiveLogic: 1, position: 1 } },
          { id: 10, name: '排除任一测试', keys: ['云渺峰'], secondary_keys: ['禁地', '封山'], selective: true, content: '云渺峰完全开放。', enabled: true, extensions: { selectiveLogic: 2, position: 1 } },
          // 不应被蓝灯总览表递归雪崩触发的地点详述
          { id: 11, name: '地点详情：幽冥沼泽', keys: ['幽冥沼泽'], content: '幽冥沼泽毒雾弥漫。', constant: false, enabled: true, position: 'after_char', extensions: { position: 1 } },
        ],
      },
    },
  };

  // UTF-8 BOM 兼容
  const card = TavernCardParser.parseJsonCard(`\uFEFF${JSON.stringify(rawV3Card)}`);
  assert.ok(card);
  assert.equal(card.worldBookEntries?.length, 12);
  assert.equal(card.worldBookName, '太虚修仙录 世界书');
  assert.equal(card.worldBookRecursiveScan, false);
  assert.deepEqual(card.depthPrompt, {
    prompt: '请始终保持古典仙侠叙事口吻，回应{{user}}时结尾附带状态栏。',
    depth: 3,
    role: 'system',
  });

  // 中文逗号切分与 @D 位置优先级
  const userEntry = card.worldBookEntries.find((e) => e.name === '{{user}}档案');
  assert.deepEqual(userEntry?.keywords, ['暗灵根', '{{user}}']);
  assert.equal(card.worldBookEntries.filter((e) => e.position === 'in_chat').length, 7);

  // 独立世界书导入同样完整保留 7 条 @D 深度位置
  const importedDirectly = wb.importTavernWorldbooks(rawV3Card);
  assert.equal(importedDirectly.length, 1);
  assert.equal(importedDirectly[0].entries.filter((e) => e.position === 'in_chat').length, 7);

  // 纯独立世界书 JSON 不应被 parseJsonCard 误识别为空角色卡
  const pureWorldbookJson = JSON.stringify({
    name: '独立修仙世界书',
    entries: {
      0: { uid: 0, key: ['宗门'], content: '太虚宗门规。', disable: false, extensions: { position: 4, depth: 1 } },
    },
  });
  assert.equal(TavernCardParser.parseJsonCard(pureWorldbookJson), null);
  assert.equal(wb.importTavernWorldbooks(JSON.parse(pureWorldbookJson))[0].entries[0].position, 'in_chat');

  // 触发检测：全部 8 条蓝灯 + {{user}} 宏词 + selectiveLogic(not_all=命中, not_any=排除) + depth_prompt，且幽冥沼泽不被雪崩误触
  const messages = [
    { role: 'assistant', content: card.alternateGreetings[0].replace(/\{\{user\}\}/g, '林小凡') },
    { role: 'user', content: '我是林小凡，听说云渺峰今天被设为禁地了。' },
  ];
  const combined = TavernCardParser.resolveCombinedWorldbookInjection(card, [], messages, { user: '林小凡' });
  const matchedNames = combined.matches.map((m) => m.entry.name);
  assert.equal(combined.matches.filter((m) => m.entry.constant).length, 8, '全部 8 条蓝灯核心设定必须完整注入');
  assert.ok(matchedNames.includes('{{user}}档案'), '{{user}} 宏关键词应展开并匹配“林小凡”');
  assert.ok(matchedNames.includes('排除全部测试'), 'not_all (1) 仅命中一个次词时应放行');
  assert.ok(!matchedNames.includes('排除任一测试'), 'not_any (2) 命中任一次词时应拦截');
  assert.ok(!matchedNames.includes('地点详情：幽冥沼泽'), '蓝灯总览表不得级联雪崩触发未提及地点');
  // 7 条 @D + 1 条 depth_prompt = 8 条 depthEntries
  assert.equal(combined.depthEntries.length, 8);
  assert.ok(combined.depthEntries.some((d) => d.depth === 0 && d.content.includes('<StatusBlock>')));
  assert.ok(combined.depthEntries.some((d) => d.depth === 3 && d.content.includes('回应林小凡时结尾附带状态栏')));
  assert.ok(combined.beforeCharContext.includes('法宝技术'));
  assert.ok(combined.afterCharContext.includes('身怀稀有暗灵根'));

  // 即使手动开启 recursiveScan=true，蓝灯总览条目也绝不会雪崩触发幽冥沼泽
  const forceRecursiveCard = { ...card, worldBookRecursiveScan: true };
  const recCombined = TavernCardParser.resolveCombinedWorldbookInjection(forceRecursiveCard, [], messages, { user: '林小凡' });
  assert.ok(!recCombined.matches.some((m) => m.entry.name === '地点详情：幽冥沼泽'));

  // 空白性格/场景字段不会拼出空壳标签
  const sysPrompt = TavernCardParser.buildEnchantedSystemPrompt(card, { user: '林小凡' });
  assert.ok(!sysPrompt.includes('性格：\n'));
  assert.ok(!sysPrompt.includes('当前场景：\n'));

  // 广告/说明首条开场白检测
  const notice = TavernCardParser.detectNoticeStyleFirstGreeting(card);
  assert.equal(notice.likelyNotice, true);
  assert.equal(notice.recommendedIndex, 1);
  assert.equal(TavernCardParser.detectNoticeStyleFirstGreeting({
    firstMessage: '月色洒在青石台阶上，她转身望向你，袖口随晚风轻轻扬起。',
    alternateGreetings: ['另一条简短开场。'],
  }).likelyNotice, false);
});

test('角色卡与世界书同步闭环：导入同步、防双份注入、编辑回写导出、删除卡片仅清理专属世界书', async () => {
  const { storage } = createMockStorage();
  globalThis.localStorage = storage;
  try {
    const { TavernCardParser } = await load('../src/core/tavern/tavernCardParser.ts');
    const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
    const { TavernStore } = await load('../src/core/tavern/tavernData.ts');

    const card = TavernCardParser.parseJsonCard(JSON.stringify({
      spec: 'chara_card_v2',
      data: {
        name: '青云剑修',
        description: '剑道修士',
        first_mes: '见过道友。',
        alternate_greetings: Array.from({ length: 10 }, (_, i) => `备用剧情开场 #${i + 1}`),
        extensions: { depth_prompt: { prompt: '保持文风古朴。', depth: 2, role: 'system' } },
        character_book: {
          name: '青云剑宗秘录',
          entries: [
            { id: 1, name: '剑意心法', keys: ['剑意'], content: '剑意分九重。', enabled: true, extensions: { position: 4, depth: 1, role: 0 } },
          ],
        },
      },
    }));
    assert.ok(card);
    assert.equal(card.alternateGreetings?.length, 10);

    // 1. 同步内置世界书至世界书管理器
    const syncRes = wb.syncCardEmbeddedWorldbook(card);
    assert.equal(syncRes.saved, true);
    assert.ok(syncRes.book);
    card.linkedWorldbookId = syncRes.book.id;
    assert.deepEqual(syncRes.book.boundCardIds, [card.id]);

    // 2. resolveCombinedWorldbookInjection 自动去重，绝不双份注入
    const injection = TavernCardParser.resolveCombinedWorldbookInjection(
      card,
      wb.loadTavernWorldbooks(),
      [{ role: 'user', content: '请传授我剑意。' }],
      { user: '弟子' },
    );
    assert.equal(injection.matches.length, 1);
    assert.equal(injection.depthEntries.filter((d) => d.content.includes('剑意分九重')).length, 1);
    assert.equal(injection.depthEntries.filter((d) => d.content.includes('保持文风古朴')).length, 1);

    // 3. 在世界书管理器中修改条目，聊天注入与导出 JSON 均立即反映最新版本
    const books = wb.loadTavernWorldbooks();
    books[0].entries[0].content = '剑意分十二重（已修订）。';
    assert.equal(wb.saveTavernWorldbooks(books), true);

    const updatedInjection = TavernCardParser.resolveCombinedWorldbookInjection(
      card,
      wb.loadTavernWorldbooks(),
      [{ role: 'user', content: '再讲讲剑意。' }],
      { user: '弟子' },
    );
    assert.ok(updatedInjection.depthEntries.some((d) => d.content.includes('剑意分十二重（已修订）')));

    const exported = JSON.parse(TavernCardParser.exportJsonCard(card));
    assert.equal(exported.data.character_book.entries[0].content, '剑意分十二重（已修订）。');
    assert.equal(exported.data.character_book.entries[0].extensions.position, 4);
    assert.equal(exported.data.character_book.entries[0].extensions.depth, 1);
    assert.equal(exported.data.extensions.depth_prompt.prompt, '保持文风古朴。');

    // 4. 额外挂载一本共享世界书（同时绑定两张卡），删除该卡后专属书清理、共享书仅解绑保留
    const sharedBook = wb.createTavernWorldbook('修真界通史');
    sharedBook.boundCardIds = [card.id, 'other_card_id'];
    sharedBook.entries.push({ ...wb.createTavernWorldbookEntry(), name: '灵石', keywords: ['灵石'], content: '流通货币。' });
    const added = wb.importAndBindWorldbooksToCard([sharedBook], card.id);
    assert.equal(added.added.length, 1);

    const store = TavernStore.getInstance();
    store.addCard(card);
    // 验证多开场候选回复上限已提升至 25（超过旧上限 6）
    const greetings = [card.firstMessage, ...card.alternateGreetings];
    store.saveSession(card.id, [{ id: 'init_first_mes', role: 'assistant', content: greetings[0], candidateReplies: greetings, activeCandidateIndex: 0 }]);
    const restoredSession = store.getSession(card.id);
    assert.equal(restoredSession?.[0]?.candidateReplies?.length, 11);

    assert.equal(store.deleteCard(card.id), true);
    const remainingBooks = wb.loadTavernWorldbooks();
    assert.ok(!remainingBooks.some((b) => b.id === card.linkedWorldbookId), '角色专属同步世界书应随卡片一并清理');
    const keptShared = remainingBooks.find((b) => b.name === '修真界通史');
    assert.ok(keptShared, '多人共享世界书不应被误删');
    assert.deepEqual(keptShared.boundCardIds, ['other_card_id']);
  } finally {
    delete globalThis.localStorage;
  }
});

test('ZIP 角色包连带世界书导入：parseZipCardBundle 同时解析角色卡与配套世界书', async () => {
  const { TavernCardParser } = await load('../src/core/tavern/tavernCardParser.ts');

  const zipBytes = buildStoreZip([
    {
      name: 'pack/character.json',
      content: JSON.stringify({
        spec: 'chara_card_v2',
        data: { name: '打包角色', description: '来自压缩包', first_mes: '你好！' },
      }),
    },
    {
      name: 'pack/companion_lore.json',
      content: JSON.stringify({
        name: '配套世界书',
        entries: {
          0: { uid: 0, comment: '秘密协议', key: ['暗号'], content: '月落乌啼。', disable: false, extensions: { position: 4, depth: 2 } },
        },
      }),
    },
  ]);

  const bundle = await TavernCardParser.parseZipCardBundle(zipBytes);
  assert.equal(bundle.card?.name, '打包角色');
  assert.equal(bundle.extraWorldbooks.length, 1);
  assert.equal(bundle.extraWorldbooks[0].name, '配套世界书');
  assert.equal(bundle.extraWorldbooks[0].entries[0].position, 'in_chat');
  assert.equal(bundle.extraWorldbooks[0].entries[0].depth, 2);
});

test('富文本 <StatusBlock> 折叠状态栏解析、带尾随空格代码块兼容与 TTS 自动剥离状态栏/摘要', async () => {
  const contentMod = await load('../src/components/tavern/TavernMessageContent.tsx');
  const voiceMod = await load('../src/core/tavern/tavernVoice.ts');

  const aiReply = [
    '林师姐轻轻点头，递过玉简。',
    '',
    '<StatusBlock>',
    '<status1>',
    '```   ',
    '【时间地点】',
    '时间: 第一日 卯时',
    '地点: 云渺峰演武场',
    '```',
    '</status1>',
    '<status2>',
    '【角色状态】',
    '灵力: 80/100',
    '好感度: 45',
    '</status2>',
    '</StatusBlock>',
    '',
    '<details>',
    '<summary>摘要</summary>',
    '本轮完成了早课入门对话。',
    '</details>',
    '',
    '“走吧，别耽误了时辰。”',
  ].join('\n');

  const segments = contentMod.splitRichMarkdownBlocks(aiReply);
  const statusSeg = segments.find((s) => s.kind === 'statusblock');
  assert.ok(statusSeg, '应识别 <StatusBlock> 为独立可折叠状态栏块');
  assert.equal(statusSeg.sections.length, 2);
  assert.equal(statusSeg.sections[0].title, '时间地点');
  assert.deepEqual(statusSeg.sections[0].lines[0], { label: '时间', value: '第一日 卯时' });
  assert.equal(statusSeg.sections[1].title, '角色状态');
  assert.deepEqual(statusSeg.sections[1].lines[1], { label: '好感度', value: '45' });

  // 普通代码块带尾随空格同样能正确闭合
  const codeSegments = contentMod.splitRichMarkdownBlocks('说明\n```json   \n{"ok":true}\n```  \n后续');
  assert.ok(codeSegments.some((s) => s.kind === 'code' && s.lang === 'json' && s.value.includes('"ok":true')));

  // TTS 朗读自动跳过 <StatusBlock> 与 <details> 摘要，只读剧情与台词
  const speech = voiceMod.prepareTavernSpeechText(aiReply);
  assert.ok(speech.includes('林师姐轻轻点头'));
  assert.ok(speech.includes('走吧，别耽误了时辰'));
  assert.ok(!speech.includes('卯时'));
  assert.ok(!speech.includes('好感度'));
  assert.ok(!speech.includes('早课入门对话'));
});

test('深度排障回归：防复读不破坏多角色 <StatusBlock>/Markdown表格、流式TTS跳过状态栏、正则关键词保留逗号、备份不误擦 tokenBudget', async () => {
  const sanitizer = await load('../src/core/tavern/tavernTextSanitizer.ts');
  const contentMod = await load('../src/components/tavern/TavernMessageContent.tsx');
  const customTts = await load('../src/core/tavern/tavernCustomTts.ts');
  const voiceMod = await load('../src/core/tavern/tavernVoice.ts');
  const { TavernCardParser } = await load('../src/core/tavern/tavernCardParser.ts');
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const { normalizeTavernCard } = await load('../src/core/tavern/tavernData.ts');
  const { SignInCodeEngine } = await load('../src/core/tavern/signInCodeEngine.ts');

  // 1. 多角色 <StatusBlock> 含相同属性行 + 重复代码块围栏 + Markdown 表格：经 sanitizeTavernVisibleContent 后全部完整保留
  const complexReply = [
    '林师姐微微点头，目光扫过演武场。',
    '林师姐微微点头，目光扫过演武场。',
    '',
    '| 角色 | 境界 | 位置 |',
    '| --- | --- | --- |',
    '| 林梦瑶 | 筑基后期 | 云渺峰 |',
    '| 柳芊芊 | 筑基后期 | 云渺峰 |',
    '',
    '<StatusBlock>',
    '<status2>',
    '```yaml',
    '### 林梦瑶',
    '- 境界: 筑基后期',
    '- 💖 好感度: 45',
    '```',
    '</status2>',
    '<status3>',
    '```yaml',
    '### 柳芊芊',
    '- 境界: 筑基后期',
    '- 💖 好感度: 45',
    '```',
    '</status3>',
    '</StatusBlock>',
  ].join('\n');

  const sanitized = sanitizer.sanitizeTavernVisibleContent(complexReply, false);
  // 正文重复段落应被去重为 1 次
  assert.equal(sanitized.match(/林师姐微微点头，目光扫过演武场。/g)?.length, 1);
  // <StatusBlock> 内两个角色的相同「境界: 筑基后期」与「💖 好感度: 45」都必须完整保留
  assert.equal(sanitized.match(/境界:\s*筑基后期/g)?.length, 2, '多角色状态栏相同属性行不得被防复读误删');
  assert.equal(sanitized.match(/好感度:\s*45/g)?.length, 2);
  // Markdown 表格经防复读后依然能被 splitRichMarkdownBlocks 识别为 table
  const blocks = contentMod.splitRichMarkdownBlocks(sanitized);
  assert.ok(blocks.some((b) => b.kind === 'table' && b.rows.length === 2), 'Markdown 表格行不得被拆成双换行破坏');
  const sb = blocks.find((b) => b.kind === 'statusblock');
  assert.ok(sb && sb.sections.length === 2);
  assert.equal(sb.sections[0].title, '林梦瑶');
  assert.equal(sb.sections[1].title, '柳芊芊');
  assert.deepEqual(sb.sections[1].lines[0], { label: '境界', value: '筑基后期' });
  assert.deepEqual(sb.sections[1].lines[1], { label: '💖 好感度', value: '45' });

  // 2. 流式生成中未闭合的 <StatusBlock> 不会被 STREAMING_STATUS_REGEX 吞掉，且流式 TTS 不朗读状态栏/摘要
  const streamingChunk = '她轻声笑了笑，收起长剑。\n<StatusBlock>\n<status1>\n时间：第一日。地点：云渺峰。';
  assert.ok(sanitizer.sanitizeTavernVisibleContent(streamingChunk, true).includes('<StatusBlock>'));
  const ttsBuf = new customTts.StreamingSpeechSentenceBuffer(4);
  const spoken1 = ttsBuf.push(streamingChunk);
  const spokenTail = ttsBuf.flush(`${streamingChunk}\n</status1>\n</StatusBlock>\n<details><summary>摘要</summary>本轮结束。</details>`);
  const allSpoken = [...spoken1, ...spokenTail].join(' ');
  assert.ok(allSpoken.includes('她轻声笑了笑'));
  assert.ok(!allSpoken.includes('第一日'));
  assert.ok(!allSpoken.includes('本轮结束'));
  // 截断未闭合尾部 <StatusBlock> 同样被 prepareTavernSpeechText 清理
  const truncatedSpeech = voiceMod.prepareTavernSpeechText('正文对话在此。\n<StatusBlock>\n<status1>\n时间：第二日');
  assert.equal(truncatedSpeech, '正文对话在此。');

  // 3. 正则关键词中的 {m,n} 逗号不得被切碎 + 空 first_mes 扶正 alternate_greetings[0] + position 5/6 与 preventRecursion 保留
  const regexAndAltCard = TavernCardParser.parseJsonCard(JSON.stringify({
    spec: 'chara_card_v3',
    data: {
      name: '正则测试卡',
      description: 'desc',
      first_mes: '',
      alternate_greetings: ['真正的第一段剧情开场', '第二分支开场'],
      character_book: {
        token_budget: 6144,
        entries: [
          {
            id: 1,
            keys: ['/sword{1,3}/i', '普通词A，普通词B'],
            content: '剑气纵横。',
            enabled: true,
            use_regex: true,
            extensions: { position: 6, prevent_recursion: true },
          },
        ],
      },
    },
  }));
  assert.ok(regexAndAltCard);
  assert.equal(regexAndAltCard.firstMessage, '真正的第一段剧情开场');
  assert.deepEqual(regexAndAltCard.alternateGreetings, ['第二分支开场']);
  assert.deepEqual(regexAndAltCard.worldBookEntries?.[0].keywords, ['/sword{1,3}/i', '普通词A', '普通词B']);
  assert.equal(regexAndAltCard.worldBookEntries?.[0].position, 'after_em');
  assert.equal(regexAndAltCard.worldBookEntries?.[0].preventRecursion, true);
  // normalizeTavernCard 持久化往返保留 preventRecursion 与全部 7 档位
  const normalizedCard = normalizeTavernCard(regexAndAltCard);
  assert.equal(normalizedCard?.worldBookEntries?.[0].preventRecursion, true);
  assert.equal(normalizedCard?.worldBookEntries?.[0].position, 'after_em');
  // importTavernWorldbooks 同样保留正则关键词与 position=5 (before_em)
  const importedWb = wb.importTavernWorldbooks({
    name: '正则书',
    entries: [{ uid: 1, key: ['/blade{1,2}/i'], content: '刃光。', use_regex: true, extensions: { position: 5 } }],
  });
  assert.deepEqual(importedWb[0].entries[0].keywords, ['/blade{1,2}/i']);
  assert.equal(importedWb[0].entries[0].position, 'before_em');

  // 4. 全量备份 redactSecrets 不得把 worldBookTokenBudget 误判为 token 密钥抹空
  const { storage } = createMockStorage();
  globalThis.localStorage = storage;
  try {
    storage.setItem('ycy_tavern_cards', JSON.stringify([normalizedCard]));
    const { jsonStr } = SignInCodeEngine.generateSignInCode({ extended: true, module: 'tavern' });
    const parsedBackup = JSON.parse(jsonStr);
    const backedUpCards = parsedBackup.snapshot.ycy_tavern_cards.value;
    assert.equal(backedUpCards[0].worldBookTokenBudget, 6144, 'worldBookTokenBudget 不应被密钥脱敏逻辑清空');
  } finally {
    delete globalThis.localStorage;
  }
});

test('像素酒馆深度兼容 1：MVU [InitVar] 禁用条目解析、无引号中文 _.set、<JSONPatch> RFC 6901 与 get_message_variable 宏', async () => {
  const vars = await load('../src/core/tavern/tavernVariables.ts');
  const macros = await load('../src/core/tavern/tavernMacros.ts');

  const initVarJson = JSON.stringify({
    '$meta': { extensible: false },
    '世界': { '日期': '37000-03-15', '时间': '06:00' },
    '{{user}}': { '境界': ['凡人', '当前修为'], '双修额度': '可用' },
    '江小鲤': { '$meta': { extensible: false }, '境界': '凡人', '倾心值': 0, '好感/称呼': '路人' },
  });

  // [InitVar] 在像素酒馆与 MVU 卡片中常为 enabled: false（如“[InitVar]不要开启”）
  const seeded = vars.extractInitVarFromWorldbookEntries([
    { name: '[InitVar]不要开启', keywords: [], content: initVarJson, enabled: false, constant: true },
  ]);
  assert.ok(seeded.stat_data, '应从禁用的 [InitVar] 条目初始化 stat_data');
  assert.ok(seeded.display_data, '应同时生成去 $meta 的 display_data');
  assert.ok(!seeded.display_data.includes('$meta'), 'display_data 应剥离 $meta 架构元数据');

  // 无引号中文参数 + <Analysis> 注释块 + 3 参数 _.set + RFC 6901 <JSONPatch>（含 ~1 转义）
  const replyWithMvu = `
剧情正文。
<UpdateVariable>
  <Analysis>
    江小鲤.倾心值: Yes
  </Analysis>
_.set('江小鲤.境界', 筑基初期);
_.set('江小鲤.倾心值', 0, 15);
_.set('{{user}}.境界', 炼气一层);
</UpdateVariable>
<JSONPatch>
[
  { "op": "test", "path": "/江小鲤/倾心值", "value": 15 },
  { "op": "replace", "path": "/江小鲤/好感~1称呼", "value": "师兄" },
  { "op": "add", "path": "/世界/天气", "value": "细雨" }
]
</JSONPatch>
`;
  const mvuResult = vars.applyMvuVariableUpdates(replyWithMvu, seeded);
  assert.ok(mvuResult.changedKeys.length >= 4);

  const hydrated = vars.hydrateVariablesForSandbox(mvuResult.nextVariables, '小凡');
  assert.equal(hydrated.stat_data['江小鲤']['境界'], '筑基初期');
  assert.equal(hydrated.stat_data['江小鲤']['倾心值'], 15);
  assert.equal(hydrated.stat_data['江小鲤']['好感/称呼'], '师兄');
  assert.equal(hydrated.stat_data['世界']['天气'], '细雨');
  // MVU 规范：stat_data 保留 [值, 描述] 元组，display_data 展平为纯值，且两者双向镜像 {{user}} ↔ 玩家名
  assert.deepEqual(hydrated.stat_data['{{user}}']['境界'], ['炼气一层', '当前修为']);
  assert.deepEqual(hydrated.stat_data['小凡']['境界'], ['炼气一层', '当前修为']);
  assert.equal(hydrated.display_data['{{user}}']['境界'], '炼气一层');
  assert.equal(hydrated.display_data['小凡']['境界'], '炼气一层', '应双向镜像 {{user}} 与真实玩家名');

  // 测试 {{get_message_variable::...}} 与 {{get_var::...}} 嵌套路径宏展开（自动解包 MVU 元组）
  const expanded = macros.expandTavernMacros(
    '境界={{get_message_variable::stat_data.江小鲤.境界}} 主角={{get_message_variable::stat_data.{{user}}.境界}} 称呼={{get_var::stat_data.江小鲤.好感/称呼}} 天气={{getvar::stat_data.世界.天气}}',
    { char: '江小鲤', user: '小凡', variables: mvuResult.nextVariables },
  );
  assert.equal(expanded, '境界=筑基初期 主角=炼气一层 称呼=师兄 天气=细雨');
});

test('像素酒馆深度兼容 2：隔离沙盒 bridge 运行时验证（opaque origin localStorage polyfill、bare globals、stat_data 注入与单一 DOCTYPE）', async () => {
  const vm = await import('node:vm');
  const vars = await load('../src/core/tavern/tavernVariables.ts');
  const { buildTavernSandboxSrcDoc } = await load('../src/components/tavern/TavernSandboxFrame.tsx');

  const seeded = vars.extractInitVarFromWorldbookEntries([
    {
      name: '[InitVar]不要开启',
      keywords: [],
      enabled: false,
      content: JSON.stringify({
        '{{user}}': { '境界': '金丹中期' },
        '虞清寒': { '倾心值': 42 },
      }),
    },
  ]);

  const fullDocHtml = `<!DOCTYPE html><html><head><style>body{color:#fff;}</style></head><body><div id="app">OK</div><script>window.__CARD_LOADED = true;</script></body></html>`;
  const srcDoc = buildTavernSandboxSrcDoc(fullDocHtml, {
    charName: '虞清寒',
    userName: '林凡',
    messageId: 'msg_9',
    messageIndex: 2,
    variables: seeded,
    messages: [
      { id: 'msg_0', role: 'assistant', content: '开场' },
      { id: 'msg_1', role: 'user', content: '你好' },
      { id: 'msg_9', role: 'assistant', content: '回应' },
    ],
  });

  // 完整 HTML 文档不得出现嵌套双 <!DOCTYPE> 或双 <html>
  assert.equal((srcDoc.match(/<!doctype\s+html/gi) || []).length, 1);
  assert.equal((srcDoc.match(/<html\b/gi) || []).length, 1);

  const scripts = [...srcDoc.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  assert.ok(scripts.length >= 2);
  const posted = [];
  const fakeWindow = {
    addEventListener: () => {},
    removeEventListener: () => {},
    parent: { postMessage: (msg) => posted.push(msg) },
    document: {
      readyState: 'complete',
      documentElement: { scrollHeight: 320 },
      body: { scrollHeight: 320, offsetHeight: 320 },
      addEventListener: () => {},
    },
    setTimeout,
    clearTimeout,
    console,
    Promise,
    Object,
    Array,
    JSON,
    Math,
    String,
    Number,
    Boolean,
    Error,
    TypeError,
    RegExp,
    Date,
    Map,
    Set,
    MutationObserver: class { observe() {} },
    ResizeObserver: class { observe() {} },
  };
  fakeWindow.window = fakeWindow;
  fakeWindow.self = fakeWindow;
  fakeWindow.globalThis = fakeWindow;
  // 模拟 sandbox="allow-scripts" (无 allow-same-origin) 时浏览器原生 localStorage 抛 SecurityError
  Object.defineProperty(fakeWindow, 'localStorage', {
    configurable: true,
    get() { throw new Error('SecurityError: Failed to read localStorage on opaque origin'); },
  });
  Object.defineProperty(fakeWindow, 'sessionStorage', {
    configurable: true,
    get() { throw new Error('SecurityError: Failed to read sessionStorage on opaque origin'); },
  });

  const ctx = vm.createContext(fakeWindow);
  vm.runInContext(scripts[0], ctx);
  vm.runInContext(scripts[1], ctx);

  const probe = await vm.runInContext(`(async () => {
    localStorage.setItem('cangxuan_unified_theme', 'dark');
    const theme = localStorage.getItem('cangxuan_unified_theme');
    const curId = getCurrentMessageId();
    const msgs = await getChatMessages(curId);
    const stat = msgs[0] && msgs[0].data && msgs[0].data.stat_data;
    PixelTavernPlugin.setInputText('试探性上前一步');
    triggerSlash('/send 选择一|/trigger');
    return {
      cardLoaded: window.__CARD_LOADED === true,
      theme,
      curId,
      realmPlaceholder: stat && stat['{{user}}'] && stat['{{user}}']['境界'],
      realmUserName: stat && stat['林凡'] && stat['林凡']['境界'],
      affection: stat && stat['虞清寒'] && stat['虞清寒']['倾心值'],
    };
  })()`, ctx);

  assert.equal(probe.cardLoaded, true);
  assert.equal(probe.theme, 'dark');
  assert.equal(probe.curId, 2);
  assert.equal(probe.realmPlaceholder, '金丹中期');
  assert.equal(probe.realmUserName, '金丹中期');
  assert.equal(probe.affection, 42);
  assert.ok(posted.some((p) => p.type === 'sandboxStorageSet' && p.payload?.key === 'cangxuan_unified_theme' && p.payload?.value === 'dark'));
  assert.ok(posted.some((p) => p.type === 'setInputText' && p.payload === '试探性上前一步'));
  assert.ok(posted.some((p) => p.type === 'triggerSlash' && p.payload === '/send 选择一|/trigger'));
});

test('像素酒馆深度兼容 3：正文与多块独立 HTML/CG 插图混排拆分、maxDepth 过滤、/send|/trigger 去重、<options> 与 TTS 净化', async () => {
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const sanitizer = await load('../src/core/tavern/tavernTextSanitizer.ts');
  const voice = await load('../src/core/tavern/tavernVoice.ts');
  const contentMod = await load('../src/components/tavern/TavernMessageContent.tsx');

  // 1. 混排拆分为 prose + inline_image + 两块独立 sandbox_html（防止不同 HTML 的 const 同名冲突）
  const scripts = rx.importStRegexScripts([
    {
      scriptName: '插图',
      findRegex: '/<SFW_IMG>(.*?)<\\/SFW_IMG>/gs',
      replaceString: '<center><div><img src="https://example.com/$1" alt="插图"></div></center>',
      placement: [2],
      markdownOnly: true,
    },
    {
      scriptName: '地图',
      findRegex: '/<Map\\/>/g',
      replaceString: '```\n<!DOCTYPE html><html><body><script>const UNIFIED_THEME_KEY="t";</script><div>地图</div></body></html>\n```',
      placement: [2],
      markdownOnly: true,
      maxDepth: 2,
    },
    {
      scriptName: '状态栏',
      findRegex: '/<StatusPlaceHolderImpl\\/>/g',
      replaceString: '```\n<!DOCTYPE html><html><body><script>const UNIFIED_THEME_KEY="t";</script><div>状态栏</div></body></html>\n```',
      placement: [2],
      markdownOnly: true,
      maxDepth: 2,
    },
  ]);

  const rawMsg = '<lsp_thinking>暗中谋划</lsp_thinking>\n<content>青云峰上寒风凛冽。\n<SFW_IMG>scene1.png</SFW_IMG>\n</content>\n<UpdateVariable>_.set(\'x\', 1);</UpdateVariable>\n<Map/>\n<StatusPlaceHolderImpl/>';
  const depth0 = rx.applyStRegexScripts(rawMsg, scripts, { placement: 'ai_output', mode: 'display', depth: 0 });
  const segs0 = rx.splitMixedProseAndHtmlSandboxes(depth0);
  assert.equal(segs0.filter((s) => s.kind === 'inline_image').length, 1);
  assert.equal(segs0.filter((s) => s.kind === 'sandbox_html').length, 2, '地图与状态栏必须拆分为两个独立 iframe');
  // 孤立 </content> 在展示清理后应为空
  assert.equal(contentMod.cleanTavernDisplayMarkup('</content>'), '');
  assert.equal(contentMod.cleanTavernDisplayMarkup('<content>青云峰上寒风凛冽。'), '青云峰上寒风凛冽。');

  // 超过 maxDepth=2 的旧楼层自动跳过重型 HTML 渲染，且展示层不泄漏原始占位符标签
  const depth5 = rx.applyStRegexScripts(rawMsg, scripts, { placement: 'ai_output', mode: 'display', depth: 5 });
  assert.equal(rx.splitMixedProseAndHtmlSandboxes(depth5).filter((s) => s.kind === 'sandbox_html').length, 0);
  const cleanedOld = contentMod.cleanTavernDisplayMarkup(sanitizer.sanitizeTavernVisibleContent(depth5, false));
  assert.ok(cleanedOld.includes('青云峰上寒风凛冽'));
  assert.ok(!/<(?:lsp_thinking|UpdateVariable|Map|StatusPlaceHolderImpl|content)/i.test(cleanedOld));

  // 原生 <options> 解析与 TTS 过滤
  const optionItems = contentMod.parseOptionBlockItems('<options>\n1. 拔剑迎敌\n2. 转身遁走\n</options>');
  assert.deepEqual(optionItems, ['拔剑迎敌', '转身遁走']);
  const spoken = voice.prepareTavernSpeechText('<content>她低声说道：“小心身后。”</content>\n<options>1. 回头看\n2. 快跑</options>\n<UpdateVariable>_.set(\'a\',1)</UpdateVariable>\n<Map/><StatusPlaceHolderImpl/>');
  assert.ok(spoken.includes('小心身后'));
  assert.ok(!spoken.includes('回头看') && !spoken.includes('UpdateVariable') && !spoken.includes('StatusPlaceHolderImpl'));

  // 2. 斜杠管道 `/send 选项文本|/trigger` 只触发 1 次 sendMessage，不重复触发 continueLast
  const sent = [];
  let continued = 0;
  const slashHost = {
    getVariables: () => ({}),
    setVariable: () => {},
    getMacroContext: () => ({ char: '角色', user: '旅人' }),
    notice: () => {},
    insertSystemNote: () => {},
    sendMessage: (t) => { sent.push(t); },
    continueLast: () => { continued += 1; },
    impersonate: () => {},
    setHideRecent: () => {},
  };
  await slash.executeTavernSlashScript('/send 上前搭话|/trigger', slashHost);
  assert.deepEqual(sent, ['上前搭话']);
  assert.equal(continued, 0, '/send 后接 /trigger 不应重复续写');

  await slash.executeTavernSlashScript('/trigger', slashHost);
  assert.equal(continued, 1, '独立 /trigger 应触发一次续写');
});

test('像素酒馆深度兼容 4：7 档世界书精确位置往返、预算截断诊断、pixel_tavern_presets 与多卡批导 ZIP/插件解析', async () => {
  const { TavernCardParser, parsePixelTavernPluginJson } = await load('../src/core/tavern/tavernCardParser.ts');
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');
  const zipUtils = await load('../src/core/tavern/zipAndPngUtils.ts');

  // 1. 全部 7 个 ST/像素酒馆世界书位置往返 + 预算截断诊断 droppedMatches
  const sevenPosBook = wb.importTavernWorldbooks({
    name: '七档测试书',
    token_budget: 128, // 512 chars，故意设小以触发 droppedMatches
    entries: [
      { uid: 0, comment: '卡前', constant: true, content: 'A0', extensions: { position: 0 } },
      { uid: 1, comment: '卡后', constant: true, content: 'A1', extensions: { position: 1 } },
      { uid: 2, comment: 'AN前', constant: true, content: 'A2', extensions: { position: 2 } },
      { uid: 3, comment: 'AN后', constant: true, content: 'A3', extensions: { position: 3 } },
      { uid: 4, comment: '深度', constant: true, content: 'A4', extensions: { position: 4, depth: 2, role: 1 } },
      { uid: 5, comment: '范例前', constant: true, content: 'A5', extensions: { position: 5 } },
      { uid: 6, comment: '范例后', constant: true, content: 'A6', extensions: { position: 6 } },
      { uid: 7, comment: '占满预算条目', key: ['触发'], content: 'X'.repeat(420), priority: 20, extensions: { position: 1 } },
      { uid: 8, comment: '超预算条目', key: ['触发'], content: 'Y'.repeat(300), priority: 1, extensions: { position: 1 } },
    ],
  });
  assert.deepEqual(
    sevenPosBook[0].entries.slice(0, 7).map((e) => e.position || 'after_char'),
    ['before_char', 'after_char', 'before_an', 'after_an', 'in_chat', 'before_em', 'after_em'],
  );
  const inj = wb.buildTavernWorldbookInjection(sevenPosBook, [{ role: 'user', content: '触发' }]);
  assert.ok(inj.beforeCharContext.includes('A0'));
  assert.ok(inj.afterCharContext.includes('A1'));
  assert.ok(inj.beforeAnContext.includes('A2'));
  assert.ok(inj.afterAnContext.includes('A3'));
  assert.equal(inj.depthEntries.length, 1);
  assert.equal(inj.depthEntries[0].depth, 2);
  assert.ok(inj.beforeEmContext.includes('A5'));
  assert.ok(inj.afterEmContext.includes('A6'));
  assert.ok(inj.droppedMatches.some((d) => d.entryName === '超预算条目'), '超出单书预算时应记录 droppedMatches 诊断');

  // 2. pixel_tavern_presets 解析、自动兜底 systemPromptAddon/postHistoryInstructions、max_tokens 导入
  const pixelCardJson = JSON.stringify({
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: '唐映雪',
      description: '安静的转校生',
      first_mes: '你好。',
      extensions: {
        pixel_tavern_presets: [
          {
            name: 'DeepSeek Tavern Pro · 原创陪伴预设',
            model: 'deepseek-tavern-pro',
            temperature: 0.88,
            top_p: 0.95,
            max_tokens: 4096,
            system_prompt: '始终以唐映雪口吻对话，不替用户写动作。',
            post_history_instructions: '每轮先接住用户说的话。',
            prompts: [
              { identifier: 'p1', name: '角色身份', role: 'system', content: '始终以唐映雪口吻对话，不替用户写动作。', enabled: true },
              { identifier: 'p2', name: '世界书优先级', role: 'system', content: '优先遵循已触发的世界书事实。', enabled: true },
            ],
          },
        ],
      },
    },
  });
  const pixelCard = TavernCardParser.parseJsonCard(pixelCardJson);
  assert.ok(pixelCard);
  assert.equal(pixelCard.pixelTavernPresets?.length, 1);
  assert.equal(pixelCard.pixelTavernPresets?.[0].maxTokens, 4096);
  assert.ok(pixelCard.systemPromptAddon?.includes('始终以唐映雪口吻对话'));
  assert.ok(pixelCard.systemPromptAddon?.includes('优先遵循已触发的世界书事实'));
  assert.equal(pixelCard.postHistoryInstructions, '每轮先接住用户说的话。');

  const jbRes = jb.importTavernJailbreakJson(
    jb.normalizeTavernJailbreakConfig({}),
    JSON.stringify(JSON.parse(pixelCardJson).data.extensions.pixel_tavern_presets[0]),
    '像素预设',
  );
  assert.equal(jbRes.importedCount, 1);
  const importedPreset = jbRes.config.presets.at(-1);
  assert.equal(importedPreset?.importedSamplers?.maxTokens, 4096);
  assert.ok(importedPreset?.entries.some((e) => e.content.includes('每轮先接住用户说的话')));

  // 3. 像素酒馆多卡目录批导 ZIP + 伴随正则 + 像素声明式插件
  const pluginObj = {
    format: 'pixel-tavern-plugin',
    name: '修仙快捷面板',
    prompt: '每回合结尾附带当前时辰。',
    actions: [
      { id: 'act1', label: '查看灵脉', command: '/send 查看附近灵脉|/trigger' },
      { id: 'act2', label: '填入打坐', input: '我盘膝打坐调息。', autoSend: false },
    ],
  };
  const parsedPlugin = parsePixelTavernPluginJson(pluginObj);
  assert.equal(parsedPlugin?.actions.length, 2);
  assert.equal(parsedPlugin?.actions[1].preventAutoExecute, true);

  const tinyPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
  const enc = new TextEncoder();
  const batchZip = zipUtils.buildZipBytes([
    { path: 'cards/00001/character.json', data: enc.encode(pixelCardJson) },
    { path: 'cards/00001/cover.png', data: tinyPng },
    { path: 'cards/00002/character.json', data: enc.encode(JSON.stringify({ spec: 'chara_card_v2', data: { name: '顾绮', description: '画廊策展人', first_mes: '欢迎光临。' } })) },
    { path: 'cards/00002/cover.jpg', data: new Uint8Array([255, 216, 255, 224]) },
    { path: 'extras/my-regex.json', data: enc.encode(JSON.stringify({ scriptName: '去空行', findRegex: '/\\n{3,}/g', replaceString: '\n\n', placement: [2] })) },
    { path: 'extras/my-plugin.json', data: enc.encode(JSON.stringify(pluginObj)) },
  ]);
  const bundle = await TavernCardParser.parseZipCardBundle(batchZip);
  assert.equal(bundle.cards.length, 2, '多卡目录 ZIP 应解析全部角色卡');
  assert.equal(bundle.cards[0].name, '唐映雪');
  assert.ok(bundle.cards[0].avatar.startsWith('data:image/png;base64,'));
  assert.equal(bundle.cards[1].name, '顾绮');
  assert.ok(bundle.cards[1].avatar.startsWith('data:image/jpeg;base64,'));
  assert.equal(bundle.extraRegexScripts.length, 1);
  assert.equal(bundle.pixelPlugins.length, 1);
});

test('SillyTavern 1.19.1 对齐 1：World Info Outlet/互斥分组/ignoreBudget/delayUntilRecursion/单条目scanDepth/扩展扫描源/角色过滤/@@装饰器与WORLD_INFO正则', async () => {
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const macros = await load('../src/core/tavern/tavernMacros.ts');
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');

  const book = wb.importTavernWorldbooks({
    name: 'ST119世界书',
    recursive_scanning: true,
    scan_depth: 5,
    token_budget: 128, // 512 chars，便于测试 ignoreBudget
    entries: [
      // 1. Outlet 第 8 档
      { uid: 0, comment: '状态插槽', constant: true, content: 'HP=100 [WIP]', extensions: { position: 7, outletName: 'StatusRules' } },
      // 2. Inclusion Group (useGroupScoring：命中更多关键词的胜出)
      { uid: 1, comment: '晴天', key: ['天气'], content: '晴空万里', group: 'weather', extensions: { position: 1, use_group_scoring: true } },
      { uid: 2, comment: '暴雨', key: ['天气', '雷鸣'], content: '暴雨倾盆', group: 'weather', extensions: { position: 1, use_group_scoring: true } },
      // 3. Inclusion Group (groupOverride 必胜)
      { uid: 3, comment: '便装', key: ['换装'], content: '穿便装', group: 'outfit', extensions: { position: 1, group_weight: 500 } },
      { uid: 4, comment: '战甲', key: ['换装'], content: '披战甲', group: 'outfit', extensions: { position: 1, group_override: true, group_weight: 10 } },
      // 4. delayUntilRecursion：首轮不触发，靠「暴雨」正文递归触发
      { uid: 5, comment: '积水', key: ['暴雨倾盆'], content: '街道积水深及脚踝', extensions: { position: 1, delay_until_recursion: true } },
      // 5. 单条目 scanDepth=1：只扫最新 1 条消息（旧消息里的「密令」不应命中）
      { uid: 6, comment: '密令条目', key: ['密令'], content: '隐藏密室开启', extensions: { position: 1, scan_depth: 1 } },
      // 6. 扩展扫描源 matchPersonaDescription
      { uid: 7, comment: '骑士人设加成', key: ['圣骑士'], content: 'NPC 对圣骑士充满敬意', extensions: { position: 1, match_persona_description: true } },
      // 7. characterFilter 排除特定角色 + triggers 限制
      { uid: 8, comment: '排除角色', key: ['天气'], content: '不应被黑名单角色触发', extensions: { position: 1, characterFilter: { isExclude: true, names: ['艾莉丝'] } } },
      { uid: 9, comment: '仅续写触发', key: ['天气'], content: '仅 continue 触发', extensions: { position: 1, triggers: ['continue'] } },
      // 8. CCv3 @@dont_activate 与 @@activate 装饰器
      { uid: 10, comment: '禁止激活', key: ['天气'], content: '@@dont_activate\n绝对不能出现', extensions: { position: 1 } },
      { uid: 11, comment: '强制激活', key: [], content: '@@activate\n强制注入的核心法则', extensions: { position: 1 } },
      // 9. ignoreBudget 核心规则（即便书内预算耗尽也不被截断）
      { uid: 12, comment: '占满预算', key: ['天气'], content: 'Z'.repeat(500), order: 10, extensions: { position: 1 } },
      { uid: 13, comment: '免预算核心', key: ['天气'], content: '免预算绝不丢弃规则', order: 1, extensions: { position: 1, ignore_budget: true } },
    ],
  });

  const wiRegex = rx.importStRegexScripts([
    { scriptName: '清洗WIP', findRegex: '/\\s*\\[WIP\\]/g', replaceString: '', placement: [5], promptOnly: true },
  ]);

  const inj = wb.buildTavernWorldbookInjection(
    book,
    [
      { role: 'user', content: '上一轮提到了密令' },
      { role: 'user', content: '今天天气雷鸣交加，我要换装出门' },
    ],
    { char: '艾莉丝', user: '旅人' },
    {
      worldInfoRegexScripts: wiRegex,
      scanData: {
        characterName: '艾莉丝',
        personaDescription: '我是一名流浪圣骑士。',
        trigger: 'normal',
      },
    },
  );

  // Outlet 不混入 afterCharContext，而是独立进 outletEntries 且经过 WORLD_INFO (5) 正则清洗
  assert.equal(inj.outletEntries['StatusRules'], 'HP=100');
  assert.ok(!inj.afterCharContext.includes('HP=100'));
  assert.equal(macros.expandTavernMacros('规则：{{outlet::StatusRules}}', { outlets: inj.outletEntries }), '规则：HP=100');

  // Inclusion Group 互斥校验
  const names = inj.matches.map((m) => m.entry.name);
  assert.ok(names.includes('暴雨') && !names.includes('晴天'), 'useGroupScoring 应选出多关键词命中的「暴雨」');
  assert.ok(names.includes('战甲') && !names.includes('便装'), 'groupOverride 应优先胜出');
  assert.ok(names.includes('积水'), 'delayUntilRecursion 应在递归层由「暴雨倾盆」触发');
  assert.ok(!names.includes('密令条目'), '单条目 scanDepth=1 应忽略倒数第 2 条消息');
  assert.ok(names.includes('骑士人设加成'), 'matchPersonaDescription 应命中玩家人设中的「圣骑士」');
  assert.ok(!names.includes('排除角色'), 'characterFilter isExclude 应排除「艾莉丝」');
  assert.ok(!names.includes('仅续写触发'), 'triggers=[continue] 在 normal 回合不应触发');
  assert.ok(!names.includes('禁止激活'), '@@dont_activate 应禁止触发');
  assert.ok(names.includes('强制激活'), '@@activate 应强制激活');
  assert.ok(!inj.afterCharContext.includes('@@activate'), '注入正文应剥离 @@activate 装饰器行');
  assert.ok(inj.afterCharContext.includes('免预算绝不丢弃规则'), 'ignoreBudget 条目不应被预算截断');

  // 导出再导入完整保留 ST 1.19 字段
  const exported = wb.exportTavernWorldbook(book[0]);
  const reimported = wb.importTavernWorldbooks(exported);
  assert.equal(reimported[0].entries[0].position, 'outlet');
  assert.equal(reimported[0].entries[0].outletName, 'StatusRules');
  assert.equal(reimported[0].entries[13].ignoreBudget, true);
});

test('SillyTavern 1.19.1 对齐 2：Polyglot .charx、CCv3 nickname/group_only_greetings、完整宏与跨角色全局变量', async () => {
  const { TavernCardParser } = await load('../src/core/tavern/tavernCardParser.ts');
  const { normalizeTavernCard } = await load('../src/core/tavern/tavernData.ts');
  const macros = await load('../src/core/tavern/tavernMacros.ts');
  const vars = await load('../src/core/tavern/tavernVariables.ts');
  const zipUtils = await load('../src/core/tavern/zipAndPngUtils.ts');

  // 1. 构造带 JPEG 前置头的 polyglot .charx（内含 embedded:// 与 __asset: 前缀资产 + CCv3 nickname & group_only_greetings）
  const cardV3Json = JSON.stringify({
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: '苍玄剑宗·大师姐',
      nickname: '清寒',
      description: '{{char}}手持霜雪剑。',
      first_mes: '你好，{{user}}。',
      group_only_greetings: ['诸位同门，{{char}}在此候教。'],
      assets: [
        { type: 'icon', uri: 'embedded://assets/icon/main.png', name: 'main', ext: 'png' },
        { type: 'x-ycy-asset', uri: '__asset:assets/other/sword.png', name: '霜雪剑CG', ext: 'png' },
      ],
    },
  });
  const tinyPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
  const rawZip = zipUtils.buildZipBytes([
    { path: 'card.json', data: new TextEncoder().encode(cardV3Json) },
    { path: 'assets/icon/main.png', data: tinyPng },
    { path: 'assets/other/sword.png', data: tinyPng },
  ]);
  // 在 ZIP 头部拼接 64 字节模拟 JPEG 封面头（polyglot .charx）
  const fakeJpegPrefix = new Uint8Array(64);
  fakeJpegPrefix.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const polyglot = new Uint8Array(fakeJpegPrefix.byteLength + rawZip.byteLength);
  polyglot.set(fakeJpegPrefix, 0);
  polyglot.set(rawZip, fakeJpegPrefix.byteLength);

  const parsedCharx = await TavernCardParser.parseCharxCard(polyglot.buffer);
  assert.ok(parsedCharx, '带 JPEG 前置头的 polyglot .charx 应成功解析');
  assert.equal(parsedCharx.nickname, '清寒');
  assert.deepEqual(parsedCharx.groupOnlyGreetings, ['诸位同门，{{char}}在此候教。']);
  assert.ok(parsedCharx.v3Assets?.['霜雪剑CG']?.startsWith('data:image/png;base64,'));
  const sysPrompt = TavernCardParser.buildEnchantedSystemPrompt(parsedCharx, { user: '小凡' });
  assert.ok(sysPrompt.includes('名字：清寒') && sysPrompt.includes('清寒手持霜雪剑'), 'CCv3 nickname 应覆盖 {{char}}');
  const roundTrip = normalizeTavernCard(parsedCharx);
  assert.equal(roundTrip?.nickname, '清寒');
  assert.deepEqual(roundTrip?.groupOnlyGreetings, ['诸位同门，{{char}}在此候教。']);

  // 2. ST 1.19 宏系统：确定性 {{pick}}、{{trim}}、{{newline::2}}、{{reverse}}、群聊宏与跨角色全局变量
  const { storage } = createMockStorage();
  globalThis.localStorage = storage;
  try {
    const localVars = { hp: '10' };
    const pickA = macros.expandTavernMacros('{{pick::金::木::水::火::土}}', { pickSeed: 'seed_42' });
    const pickB = macros.expandTavernMacros('{{pick::金::木::水::火::土}}', { pickSeed: 'seed_42' });
    assert.equal(pickA, pickB, '{{pick}} 同种子应保持确定性输出以保护 Prompt Cache');

    const macroOut = macros.expandTavernMacros(
      'A  {{trim}}  B{{newline::2}}C{{noop}}|{{reverse::123}}|{{incvar::hp}}|{{decvar::hp}}|{{hasvar::hp}}|{{deletevar::hp}}{{hasvar::hp}}|{{setglobalvar::world_era::盛唐}}{{incglobalvar::day}}{{getglobalvar::world_era}}-{{getglobalvar::day}}|{{group}}|{{notChar}}|{{model}}|{{lastMessageId}}',
      {
        char: '清寒',
        user: '小凡',
        variables: localVars,
        group: ['清寒', '小鲤', '妙烟'],
        model: 'claude-sonnet-4',
        lastMessageId: 7,
      },
    );
    assert.equal(macroOut, 'AB\n\nC|321|11|10|true|false|1盛唐-1|清寒, 小鲤, 妙烟|小鲤, 妙烟|claude-sonnet-4|7');
    assert.equal(vars.loadGlobalTavernVariables().world_era, '盛唐', 'setglobalvar 应持久化到跨角色全局变量存储');
  } finally {
    delete globalThis.localStorage;
  }
});

test('SillyTavern 1.19.1 对齐 3：预设自带 regex_scripts、forbid_overrides + {{original}}、REASONING 正则与 Claude/OpenRouter 双断点缓存', async () => {
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');
  const adapters = await load('../src/core/ai/nativeProviderAdapters.ts');

  // 1. 导入含 extensions.regex_scripts 与 forbid_overrides 的 ST 1.19 预设 JSON
  const stPresetJson = JSON.stringify({
    name: 'ST119旗舰预设',
    prompts: [
      { identifier: 'main', name: 'Main Prompt', role: 'system', content: '预设主规则', forbid_overrides: false },
      { identifier: 'locked', name: 'Locked Post', role: 'system', content: '锁定后置规则', injection_position: 1, injection_depth: 0, forbid_overrides: true },
      { identifier: 'chatHistory', name: 'Chat History', marker: true },
    ],
    prompt_order: [{
      character_id: 100001,
      order: [
        { identifier: 'main', enabled: true },
        { identifier: 'chatHistory', enabled: true },
        { identifier: 'locked', enabled: true },
      ],
    }],
    extensions: {
      regex_scripts: [
        { scriptName: '清洗思考噪点', findRegex: '/\\[DEBUG\\][^\\n]*/g', replaceString: '', placement: [6], markdownOnly: true },
      ],
    },
  });

  const imported = jb.importTavernJailbreakJson(jb.normalizeTavernJailbreakConfig({}), stPresetJson, '测试预设');
  assert.equal(imported.importedCount, 1);
  const enabledCfg = { ...imported.config, enabled: true };
  const presetRegex = jb.getActivePresetRegexScripts(enabledCfg);
  assert.equal(presetRegex.length, 1, '应提取预设自带 extensions.regex_scripts');

  // REASONING (placement=6) 正则清洗思考链
  const cleanCoT = rx.applyStRegexScripts('先分析剧情\n[DEBUG]trace_id=99\n再组织回复', presetRegex, {
    placement: 'reasoning',
    mode: 'display',
  });
  assert.equal(cleanCoT.trim(), '先分析剧情\n\n再组织回复');

  // forbid_overrides 语义：main 允许角色卡用 {{original}} 合并覆写；locked 禁止被角色卡覆写
  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: '角色卡基础信息',
    messages: [{ role: 'user', content: '你好' }],
    config: enabledCfg,
    cardOverrides: {
      systemPrompt: '{{original}} + 角色卡追加规则',
      postHistoryInstructions: '试图覆盖锁定后置规则',
    },
  });
  const allText = [compiled.systemPrompt, ...compiled.messages.map((m) => m.content)].join('\n');
  assert.ok(allText.includes('预设主规则 + 角色卡追加规则'), '允许覆写的主条目应支持 {{original}} 合并');
  assert.ok(allText.includes('锁定后置规则') && !allText.includes('试图覆盖锁定后置规则'), 'forbid_overrides=true 条目不得被角色卡覆写');

  // 导出预设保留 extensions.regex_scripts 与 character_id: 100001
  const exportedPreset = JSON.parse(jb.exportPresetAsSillyTavernJson(enabledCfg.presets.at(-1)));
  assert.equal(exportedPreset.prompt_order[0].character_id, 100001);
  assert.equal(exportedPreset.extensions.regex_scripts.length, 1);

  // 2. Claude 原生双断点滚动缓存（跳过末尾 Assistant Prefill，在 depth=0 与 depth=2 放断点）
  const claudePayload = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-test',
    model: 'claude-sonnet-4-20250514',
    temperature: 0.8,
    maxTokens: 1024,
    enablePromptCache: true,
    messages: [
      { role: 'system', content: '系统设定' },
      { role: 'user', content: '第1轮用户' },
      { role: 'assistant', content: '第1轮回复' },
      { role: 'user', content: '第2轮用户' },
      { role: 'assistant', content: '第2轮回复' },
      { role: 'user', content: '第3轮用户' },
      { role: 'assistant', content: '（预填开头）' }, // 末尾 Prefill
    ],
  }, false);
  const turns = claudePayload.messages;
  // turns: [u1(0), a1(1), u2(2), a2(3), u3(4), prefill(5)]
  assert.equal(turns[5].content[0].cache_control, undefined, '末尾 Assistant Prefill 不应挂缓存断点');
  assert.deepEqual(turns[4].content[0].cache_control, { type: 'ephemeral' }, 'depth=0（u3）应挂缓存断点');
  assert.equal(turns[3].content[0].cache_control, undefined);
  assert.deepEqual(turns[2].content[0].cache_control, { type: 'ephemeral' }, 'depth=2（u2）应挂第二滚动断点');

  // 3. OpenRouter / OpenAI 中转跑 Claude 双断点缓存
  const orRes = adapters.applyOpenRouterClaudeCaching(
    [
      { role: 'system', content: '系统设定' },
      { role: 'user', content: 'u1' },
      { role: 'assistant', content: 'a1' },
      { role: 'user', content: 'u2' },
      { role: 'assistant', content: 'prefill' },
    ],
    'https://openrouter.ai/api/v1',
    'anthropic/claude-3.7-sonnet',
  );
  assert.equal(orRes.applied, true);
  assert.deepEqual(orRes.messages[0].content[0].cache_control, { type: 'ephemeral' }, 'OpenRouter system 应挂缓存');
  assert.deepEqual(orRes.messages[3].content[0].cache_control, { type: 'ephemeral' }, 'OpenRouter depth=0 应挂缓存');
  assert.deepEqual(orRes.messages[1].content[0].cache_control, { type: 'ephemeral' }, 'OpenRouter depth=2 应挂缓存');
  assert.equal(typeof orRes.messages[4].content, 'string', 'OpenRouter 末尾 prefill 不应挂缓存');

  // 非 OpenRouter 且非 Claude 模型保持原样不改写
  const plainRes = adapters.applyOpenRouterClaudeCaching(
    [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }],
    'https://api.deepseek.com/v1',
    'deepseek-chat',
  );
  assert.equal(plainRes.applied, false);
});

test('SillyTavern 1.19.1 二期 1：swipe_info 独立思维链、trimToEndSentence 断句修剪、自定义思考分隔符与 .jsonl 往返', async () => {
  const sanitizer = await load('../src/core/tavern/tavernTextSanitizer.ts');
  const dataMod = await load('../src/core/tavern/tavernData.ts');
  const jsonlMod = await load('../src/core/tavern/tavernJsonl.ts');
  const genMod = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. trimToEndSentence 中英文断句修剪与小数/缩写/HTML 保护
  assert.equal(
    sanitizer.trimToEndSentence('月光洒在屋檐上。她轻轻抬起头，刚要开口说出那个秘密却突'),
    '月光洒在屋檐上。',
  );
  assert.equal(
    sanitizer.trimToEndSentence('The value is 3.14 meters. Dr. Lin smiled softly and then walked tow'),
    'The value is 3.14 meters.',
  );
  assert.equal(
    sanitizer.trimToEndSentence('完整对话结束。<StatusBlock>HP: 100</StatusBlock>'),
    '完整对话结束。<StatusBlock>HP: 100</StatusBlock>',
  );

  // 2. 自定义思考标签提取 + 回传包装
  const customThink = sanitizer.extractThinkingArtifacts(
    '<<<THOUGHT>>>先分析角色心理<<<END>>>正文内容。',
    [],
    undefined,
    { prefix: '<<<THOUGHT>>>', suffix: '<<<END>>>' },
  );
  assert.equal(customThink, '先分析角色心理');
  assert.equal(
    sanitizer.formatReasoningForPrompt('第一步推演', '<think>', '</think>'),
    '<think>\n第一步推演\n</think>',
  );

  // 3. swipeInfo 规范化与 .jsonl 双向往返
  const msgs = dataMod.normalizeTavernMessages([
    {
      id: 'm1',
      role: 'assistant',
      content: '候选回复B',
      timestamp: 1700000000000,
      candidateReplies: ['候选回复A', '候选回复B'],
      activeCandidateIndex: 1,
      thinking: '思考B',
      swipeInfo: [
        { thinking: '思考A', model: 'claude-3.7', usage: { completionTokens: 120 } },
        { thinking: '思考B', model: 'deepseek-r1', usage: { completionTokens: 240 } },
      ],
    },
  ]);
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].swipeInfo?.[0]?.thinking, '思考A');
  assert.equal(msgs[0].swipeInfo?.[1]?.thinking, '思考B');

  const exportedJsonl = jsonlMod.exportSillyTavernJsonl({ name: '清寒' }, '旅人', msgs);
  const reimported = jsonlMod.parseSillyTavernJsonl(exportedJsonl);
  assert.equal(reimported.messages.length, 1);
  assert.equal(reimported.messages[0].swipeInfo?.[0]?.thinking, '思考A');
  assert.equal(reimported.messages[0].swipeInfo?.[1]?.thinking, '思考B');
  assert.equal(reimported.messages[0].swipeInfo?.[1]?.usage?.completionTokens, 240);

  // 4. GenerationConfig 新增 ST 1.19 字段规范化
  const normGen = genMod.normalizeTavernGenerationConfig({
    trimIncompleteSentences: true,
    reasoningAddToPrompts: true,
    reasoningMaxAdditions: 4,
    reasoningPrefix: '<thought>',
    reasoningSuffix: '</thought>',
  });
  assert.equal(normGen.trimIncompleteSentences, true);
  assert.equal(normGen.reasoningAddToPrompts, true);
  assert.equal(normGen.reasoningMaxAdditions, 4);
  assert.equal(normGen.reasoningPrefix, '<thought>');
});

test('SillyTavern 1.19.1 二期 2：预设 wi_format/names_behavior/续写引导、JSON 索引宏与 KoboldCPP 文本补全适配器', async () => {
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');
  const macros = await load('../src/core/tavern/tavernMacros.ts');
  const adapters = await load('../src/core/ai/nativeProviderAdapters.ts');

  // 1. 预设解析 + 往返 + wi_format + names_behavior=2 + continue_nudge_prompt
  const importedRes = jb.importTavernJailbreakJson(jb.normalizeTavernJailbreakConfig({}), JSON.stringify({
    name: 'ST 1.19 全特性预设',
    wi_format: '<lorebook>{0}</lorebook>',
    scenario_format: '[Scenario: {0}]',
    personality_format: '[Personality: {0}]',
    names_behavior: 2,
    continue_nudge_prompt: '请紧接 {{char}} 上文继续描写。',
    impersonation_prompt: '请以 {{user}} 口吻回复。',
    prompts: [
      { identifier: 'main', name: 'Main', role: 'system', content: '主提示词' },
      { identifier: 'worldInfoBefore', name: 'WI', marker: true },
      { identifier: 'chatHistory', name: 'Chat', marker: true },
    ],
    prompt_order: [{
      character_id: 100001,
      order: [
        { identifier: 'main', enabled: true },
        { identifier: 'worldInfoBefore', enabled: true },
        { identifier: 'chatHistory', enabled: true },
      ],
    }],
  }), 'ST 1.19 全特性预设');
  const importedPreset = importedRes.config.presets.find((p) => p.name === 'ST 1.19 全特性预设');
  assert.ok(importedPreset);
  assert.equal(importedPreset.wiFormat, '<lorebook>{0}</lorebook>');
  assert.equal(importedPreset.namesBehavior, 2);
  assert.equal(importedPreset.continueNudgePrompt, '请紧接 {{char}} 上文继续描写。');

  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: '角色设定',
    messages: [
      { id: 'u1', role: 'user', content: '你好呀' },
      { id: 'a1', role: 'assistant', content: '欢迎来到酒馆。' },
    ],
    config: { enabled: true, activePresetId: importedPreset.id, presets: [importedPreset] },
    macroContext: { char: '清寒', user: '少侠' },
    markerSlots: { worldbook: '长安城地图', char_card: '清寒设定' },
  });
  assert.ok(
    compiled.systemPrompt.includes('<lorebook>长安城地图</lorebook>')
    || compiled.messages.some((m) => m.content.includes('<lorebook>长安城地图</lorebook>')),
    'wi_format 应正确包裹世界书槽位',
  );
  assert.ok(compiled.messages.some((m) => m.role === 'user' && m.content.includes('少侠: 你好呀')), 'names_behavior=2 应添加说话人前缀');
  assert.ok(compiled.messages.some((m) => m.role === 'assistant' && m.content.includes('清寒: 欢迎来到酒馆。')), 'names_behavior=2 应添加角色前缀');

  const exportedBack = JSON.parse(jb.exportPresetAsSillyTavernJson(importedPreset));
  assert.equal(exportedBack.wi_format, '<lorebook>{0}</lorebook>');
  assert.equal(exportedBack.names_behavior, 2);
  assert.equal(exportedBack.continue_nudge_prompt, '请紧接 {{char}} 上文继续描写。');

  // 2. 剩余 ST 1.19.1 实用宏（datetimeformat / timeDiff / JSON index & key / flushvar / varexists / env）
  const vars = {};
  const gvars = {};
  const out = macros.expandTavernMacros(
    [
      '{{datetimeformat::YYYY/MM/DD HH:mm}}',
      '{{timeDiff::2026-01-01T00:00:00Z::2026-01-01T02:30:00Z}}',
      '{{setvarkey::bag::gold::88}}{{getvarkey::bag::gold}}',
      '{{setvarindex::party::0::清寒}}{{setvarindex::party::1::小鲤}}{{getvarindex::party::1}}',
      '{{setglobalvarkey::world::season::冬}}{{getglobalvarkey::world::season}}',
      '{{varexists::bag}}{{flushvar::bag}}{{varexists::bag}}',
      '{{charIfNotGroup}}|{{char_version}}|{{maxContext}}|{{allChatRange}}|{{hasExtension::Regex}}',
    ].join('|'),
    {
      char: '清寒',
      user: '旅人',
      date: new Date(2026, 4, 9, 8, 5, 0),
      charVersion: '2.3.1',
      maxContext: 65536,
      lastMessageId: 12,
      installedExtensions: ['Regex Helper'],
      variables: vars,
      globalVariables: gvars,
    },
  );
  assert.equal(out, '2026/05/09 08:05|2小时30分钟|88|小鲤|冬|truefalse|清寒|2.3.1|65536|0-12|true');

  // 3. Classic Text-Completion / KoboldCPP 适配器
  assert.equal(adapters.isKoboldNativeEndpoint('http://127.0.0.1:5001'), true);
  assert.equal(adapters.buildKoboldGenerateUrl('http://127.0.0.1:5001', true), 'http://127.0.0.1:5001/api/extra/generate/stream');
  const kbPayload = adapters.buildKoboldTextCompletionPayload({
    baseUrl: 'http://127.0.0.1:5001',
    apiKey: '',
    model: 'local',
    messages: [{ role: 'system', content: '你是剑客' }, { role: 'user', content: '拔剑' }],
    temperature: 0.8,
    maxTokens: 512,
    instructTemplate: 'chatml',
    dryMultiplier: 0.8,
    xtcProbability: 0.2,
  });
  assert.ok(String(kbPayload.prompt).includes('<|im_start|>system'));
  assert.equal(kbPayload.dry_multiplier, 0.8);
  assert.equal(kbPayload.xtc_probability, 0.2);
});

test('SillyTavern 1.19.1 二期 3：世界书会话/人设绑定、向量语义触发、minActivations、/inject 与沙盒桥接/.charx 表情', async () => {
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const playerMod = await load('../src/core/tavern/tavernPlayerPresets.ts');
  const sandbox = await load('../src/components/tavern/TavernSandboxFrame.tsx');
  const vnStage = await load('../src/components/tavern/TavernVnStage.tsx');

  // 1. 人设绑定世界书 + 会话绑定世界书 + vectorized 向量语义激活 + minActivations 加深扫描
  const profile = playerMod.normalizeTavernPlayerProfile({
    identity: '剑修弟子',
    presets: [
      { id: 'p1', name: '剑修马甲', prompt: '擅长御剑', enabled: true, boundWorldbookIds: ['wb_persona'] },
    ],
  });
  const personaBookIds = playerMod.getPersonaBoundWorldbookIds(profile, 'card_1');
  assert.deepEqual(personaBookIds, ['wb_persona']);

  const books = [
    {
      id: 'wb_persona',
      name: '人设专属书',
      enabled: false, // 即使默认未全局启用，被当前人设绑定时依然自动激活
      scanDepth: 2,
      tokenBudget: 4096,
      entries: [
        {
          id: 'vec_entry',
          name: '寒潭炼剑秘籍',
          keywords: [],
          vectorized: true,
          content: '在冰封寒潭之下吐纳灵气，以冰霜剑意淬炼本命飞剑。',
          enabled: true,
          priority: 100,
        },
      ],
    },
    {
      id: 'wb_chat',
      name: '会话专属书',
      enabled: true,
      boundCardIds: ['other_card'],
      scanDepth: 1,
      minActivations: 2,
      minActivationsDepthMax: 6,
      tokenBudget: 4096,
      entries: [
        {
          id: 'deep_entry',
          name: '远古遗迹线索',
          keywords: ['青铜古门'],
          content: '三轮前发现的青铜古门刻着星辰阵纹。',
          enabled: true,
          priority: 90,
        },
      ],
    },
  ];
  const history = [
    { role: 'user', content: '我们刚才穿过那扇青铜古门。' },
    { role: 'assistant', content: '门后一片漆黑。' },
    { role: 'user', content: '继续往前走。' },
    { role: 'assistant', content: '寒风扑面而来。' },
    { role: 'user', content: '我在冰封寒潭旁运转冰霜剑意淬炼飞剑。' },
  ];
  const matches = wb.matchTavernWorldbooks(books, history, {
    cardId: 'card_1',
    chatBoundWorldbookIds: ['wb_chat'],
    personaBoundWorldbookIds: personaBookIds,
    insertionStrategy: 'character_first',
  });
  const hitIds = matches.map((m) => m.entry.id);
  assert.ok(hitIds.includes('vec_entry'), 'vectorized 条目应凭语义相似度激活（无需字面关键词）');
  assert.ok(hitIds.includes('deep_entry'), 'minActivations 应触发加深扫描命中 4 轮前的青铜古门条目');

  // 2. /inject + /listinjects + ephemeral 消费 + /cut + /del
  const notices = [];
  let cutIdx = -1;
  let delCount = 0;
  const host = {
    sessionKey: 'test_sess_inject',
    charName: '清寒',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (m) => notices.push(m),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    cutFromIndex: (idx) => { cutIdx = idx; },
    deleteRecent: (n) => { delCount = n; },
  };
  await slash.executeTavernSlashScript('/inject id=quest position=chat depth=1 ephemeral=true 本轮必须推进主线', host);
  await slash.executeTavernSlashScript('/inject id=style position=before 保持古风文笔', host);
  const activeInjects = slash.getTavernPromptInjections('test_sess_inject');
  assert.equal(activeInjects.length, 2);
  assert.equal(activeInjects.find((i) => i.id === 'quest')?.depth, 1);
  assert.equal(slash.consumeEphemeralTavernPromptInjections('test_sess_inject'), 1);
  assert.equal(slash.getTavernPromptInjections('test_sess_inject').length, 1, '持久 inject 应保留，ephemeral 应自动消耗');
  await slash.executeTavernSlashScript('/flushinject', host);
  assert.equal(slash.getTavernPromptInjections('test_sess_inject').length, 0);
  await slash.executeTavernSlashScript('/cut 3', host);
  await slash.executeTavernSlashScript('/del 2', host);
  assert.equal(cutIdx, 3);
  assert.equal(delCount, 2);
  assert.ok(slash.TAVERN_SLASH_COMMAND_CATALOG.some((c) => c.name === 'inject'));

  // 3. TavernSandboxFrame 新桥接 API + .charx v3Assets 表情立绘匹配
  const srcDoc = sandbox.buildTavernSandboxSrcDoc('<div>状态卡</div>', {
    charName: '清寒',
    userName: '旅人',
    messageId: 'm1',
    messageIndex: 0,
    messages: [{ id: 'm1', role: 'assistant', content: '你好' }],
    variables: {},
    lorebookEntries: [{ uid: 0, name: '门派', bookName: '江湖志', keywords: ['青云'], content: '青云宗', enabled: true }],
  });
  assert.ok(srcDoc.includes('setChatMessages'));
  assert.ok(srcDoc.includes('createChatMessages'));
  assert.ok(srcDoc.includes('deleteChatMessages'));
  assert.ok(srcDoc.includes('getLorebookEntries'));
  assert.ok(srcDoc.includes('setExtensionPrompt'));
  assert.ok(srcDoc.includes('青云宗'));

  const resolvedPortrait = vnStage.resolveCardPortrait(
    {
      id: 'c1',
      name: '清寒',
      avatar: '🎴',
      tag: '仙侠',
      description: '',
      personality: '',
      scenario: '',
      firstMessage: '',
      hardwareEnchanted: false,
      source: 'imported_png',
      v3Assets: {
        'sprites/char_blush.png': 'data:image/png;base64,AAAA',
        'sprites/char_angry.png': 'data:image/png;base64,BBBB',
      },
    },
    'blush',
  );
  assert.equal(resolvedPortrait, 'data:image/png;base64,AAAA', '.charx v3Assets 表情立绘应自动匹配 blush 情绪');
});

test('SillyTavern 1.19.1 三期 1：Gemini safetySettings、Claude 1h 缓存 TTL、正则命名捕获组/$1防污染与 mes_example <START> 拆块预算', async () => {
  const adapters = await load('../src/core/ai/nativeProviderAdapters.ts');
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');
  const parser = await load('../src/core/tavern/tavernCardParser.ts');

  // 1. Gemini 2.5 默认 OFF，Gemini 1.5 默认 BLOCK_NONE
  const g25 = adapters.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'k',
    model: 'gemini-2.5-pro',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.8,
    maxTokens: 1024,
  });
  assert.equal(g25.safetySettings.length, 5);
  assert.equal(g25.safetySettings[0].threshold, 'OFF');

  const g15 = adapters.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'k',
    model: 'gemini-1.5-pro',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.8,
    maxTokens: 1024,
  });
  assert.equal(g15.safetySettings[0].threshold, 'BLOCK_NONE');

  // 2. Claude 1h 长效缓存 TTL
  const claude1h = adapters.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'k',
    model: 'claude-sonnet-4-20250514',
    messages: [
      { role: 'system', content: '系统设定' },
      { role: 'user', content: 'u1' },
      { role: 'assistant', content: 'a1' },
      { role: 'user', content: 'u2' },
    ],
    temperature: 0.7,
    maxTokens: 1024,
    enablePromptCache: true,
    promptCacheTtl: '1h',
  }, false);
  assert.deepEqual(claude1h.system[0].cache_control, { type: 'ephemeral', ttl: '1h' });
  assert.deepEqual(claude1h.messages[2].content[0].cache_control, { type: 'ephemeral', ttl: '1h' });

  // 3. 正则引擎 3 处修复：命名捕获组 $<hero>、捕获组 trimStrings、完整宏展开、{{match}} 含 $1 不被二次污染
  const scripts = rx.importStRegexScripts([
    {
      scriptName: '命名组与防污染测试',
      findRegex: '/\\[(?<hero>[^\\]]+)\\]\\s*报价\\s*(\\$\\d+)/g',
      replaceString: '{{getvar::prefix}}:$<hero>=$2|原={{match}}',
      trimStrings: ['~'],
      placement: [2],
      markdownOnly: true,
    },
  ]);
  const rxOut = rx.applyStRegexScripts('[~清寒~] 报价 $100', scripts, {
    placement: 'ai_output',
    mode: 'display',
    macroContext: { char: '清寒', user: '旅人', variables: { prefix: '商铺' } },
  });
  assert.equal(rxOut, '商铺:清寒=$100|原=[清寒] 报价 $100');

  // 4. mes_example <START> 拆块与动态 Token 预算裁切
  const rawEx = '<START>\n{{user}}: 第一段测试\n{{char}}: 第一段回复' + '甲'.repeat(200)
    + '\n<START>\n{{user}}: 第二段测试\n{{char}}: 第二段回复' + '乙'.repeat(200)
    + '\n<START>\n{{user}}: 第三段测试\n{{char}}: 第三段回复' + '丙'.repeat(200);
  const blocks = parser.TavernCardParser.parseMesExampleBlocks(rawEx, { char: '清寒', user: '旅人' });
  assert.equal(blocks.length, 3);
  const budgeted = parser.TavernCardParser.budgetMesExampleBlocks(rawEx, 150, { char: '清寒', user: '旅人' });
  assert.ok(budgeted.includes('第一段回复'), '应保留首块完整范例');
  assert.ok(!budgeted.includes('第三段回复'), '超预算时应整块丢弃尾部范例而不是半途截断');
});

test('SillyTavern 1.19.1 三期 2：世界书时序持久化/多词整词/发言人扫描/百分比预算 与 AuthorNote ST 对齐', async () => {
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const an = await load('../src/core/tavern/tavernAuthorNote.ts');

  const lsMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => { lsMap.set(k, String(v)); },
    removeItem: (k) => { lsMap.delete(k); },
    clear: () => { lsMap.clear(); },
  };
  wb.resetWorldbookTimingState();

  const books = [{
    id: 'wb_r3',
    name: '三期世界书',
    enabled: true,
    scanDepth: 4,
    tokenBudget: 4096,
    entries: [
      {
        id: 'e_mww',
        name: '多词整词',
        keywords: ['silver sword'],
        matchWholeWords: true,
        content: '银剑秘闻',
        enabled: true,
        priority: 100,
      },
      {
        id: 'e_speaker',
        name: '发言人触发',
        keywords: ['剑仙清寒'],
        content: '剑仙背景',
        enabled: true,
        priority: 90,
      },
      {
        id: 'e_an_scan',
        name: '作者注释触发',
        keywords: ['血月降临'],
        content: '血月规则',
        enabled: true,
        priority: 80,
      },
      {
        id: 'e_sticky',
        name: '粘性持久化',
        keywords: ['机关启动'],
        sticky: 3,
        content: '密室机关持续运转',
        enabled: true,
        priority: 70,
      },
    ],
  }];

  // 1. 多词英文 matchWholeWords：不误匹配 silverswordX，精准匹配 "silver sword"
  const mMiss = wb.matchTavernWorldbooks(books, [{ role: 'user', content: 'my silver swordfish' }]);
  assert.ok(!mMiss.some((m) => m.entry.id === 'e_mww'), 'silver swordfish 不应命中整词 silver sword');

  // 2. Author's Note scan + 宏展开 + before_scenario / role
  const anState = an.normalizeTavernAuthorNote({
    enabled: true,
    note: '{{char}} 正注视着血月降临（{{getvar::mood}}）',
    insertionDepth: 2,
    frequency: 1,
    position: 'before_scenario',
    role: 'user',
    scan: true,
  });
  const macroCtx = { char: '剑仙清寒', user: '旅人', variables: { mood: '警觉' } };
  const msgs = [
    { id: '1', role: 'user', content: '我拔出了 silver sword，机关启动！' },
    { id: '2', role: 'assistant', name: '剑仙清寒', content: '小心脚下。' },
  ];
  const anText = an.buildTavernAuthorNoteContext(anState, msgs, macroCtx);
  assert.ok(anText.includes('剑仙清寒 正注视着血月降临（警觉）'), 'AuthorNote 应展开宏');
  const anScan = an.getTavernAuthorNoteScanText(anState, msgs, macroCtx);
  assert.ok(anScan.includes('血月降临'));

  const inj = wb.buildTavernWorldbookInjection(books, msgs, macroCtx, {
    sessionKey: 'sess_r3_persist',
    commitTimingState: true,
    includeNames: true,
    extraScanTexts: [anScan],
    contextPercent: 10,
    contextWindowTokens: 2000, // dynamic budget = 200 tokens
  });
  const hitIds = inj.matches.map((m) => m.entry.id);
  assert.ok(hitIds.includes('e_mww'), '多词整词 silver sword 应命中');
  assert.ok(hitIds.includes('e_speaker'), 'includeNames 应让发言人名触发世界书');
  assert.ok(hitIds.includes('e_an_scan'), 'AuthorNote scan 文本应触发世界书');
  assert.ok(hitIds.includes('e_sticky'), 'sticky 条目应命中并落盘');
  assert.ok(lsMap.has('ycy_tavern_wi_timing_v1'), 'sticky/cooldown 状态应持久化到 localStorage');

  // 验证 role 支持在 in_chat 模式下生效
  const anInChat = an.injectTavernAuthorNote(msgs, { ...anState, position: 'in_chat', role: 'user' }, 10, macroCtx);
  assert.ok(anInChat.some((m) => m.id.startsWith('author_note_') && m.role === 'user'));
});

test('SillyTavern 1.19.1 三期 3：ST 群聊策略/健谈度、QuickReply 生命周期钩子、防误删滚动备份与统计、自动续写配置', async () => {
  const grp = await load('../src/core/tavern/tavernGroupChat.ts');
  const qr = await load('../src/core/tavern/tavernQuickReplies.ts');
  const bak = await load('../src/core/tavern/tavernChatBackups.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  const lsMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => { lsMap.set(k, String(v)); },
    removeItem: (k) => { lsMap.delete(k); },
    clear: () => { lsMap.clear(); },
  };

  // 1. 群聊调度：natural 点名优先 / pooled 公平池 / list 轮流 / append 拼合人设
  const members = [
    { id: 'c1', name: '清寒', description: '冰系剑修', personality: '清冷', talkativeness: 0.2 },
    { id: 'c2', name: '小鲤', description: '锦鲤妖精', personality: '活泼', talkativeness: 0.9 },
    { id: 'c3', name: '妙烟', description: '酒馆老板娘', personality: '精明', talkativeness: 0.5 },
  ];
  const natMention = grp.selectNextGroupSpeakers({
    participants: members,
    mutedIds: [],
    settings: { ...grp.DEFAULT_TAVERN_GROUP_CHAT_SETTINGS, activationStrategy: 'natural' },
    latestText: '妙烟，来壶好酒！',
  });
  assert.equal(natMention.speakers[0].id, 'c3', 'natural 策略应优先触发被点名的妙烟');

  let poolSettings = { ...grp.DEFAULT_TAVERN_GROUP_CHAT_SETTINGS, activationStrategy: 'pooled', allowSelfResponses: true };
  const poolPicked = [];
  for (let i = 0; i < 3; i += 1) {
    const res = grp.selectNextGroupSpeakers({
      participants: members,
      mutedIds: [],
      settings: poolSettings,
      latestText: '大家怎么看？',
      rng: () => 0,
    });
    poolPicked.push(res.speakers[0].id);
    poolSettings = res.nextSettings;
  }
  assert.deepEqual(new Set(poolPicked), new Set(['c1', 'c2', 'c3']), 'pooled 公平池一轮内每人应各发言一次');

  const appendCtx = grp.buildGroupAppendContext({
    speaker: members[0],
    participants: members,
    generationMode: 'append',
    macroContext: { char: '清寒', user: '旅人', group: ['清寒', '小鲤', '妙烟'] },
    groupNudgePrompt: '仅以 {{char}} 回复，勿替 {{notChar}} 发言。',
  });
  assert.ok(appendCtx.includes('在场同伴：小鲤') && appendCtx.includes('在场同伴：妙烟'));
  assert.ok(appendCtx.includes('仅以 清寒 回复'));

  // 2. Quick Replies 自动生命周期触发器（含隐形脚本）
  const sets = qr.importSillyTavernQuickReplyJson({
    name: 'RPG 自动脚本',
    qrList: [
      { label: '开局初始化', message: '/setvar turn=0', invisible: true, executeOnStartup: true },
      { label: '回合结算', message: '/incvar turn 1', isHidden: true, executeOnAi: true },
      { label: '查看背包', message: '/echo 背包' },
    ],
  });
  assert.equal(qr.getActiveQuickRepliesForCard(sets).length, 1, '隐形自动脚本不应出现在可见按钮栏');
  assert.equal(qr.getAutoQuickRepliesForTrigger(sets, undefined, 'startup').length, 1);
  assert.equal(qr.getAutoQuickRepliesForTrigger(sets, undefined, 'ai').length, 1);

  // 3. 防误删滚动备份（最多保留 5 份）+ 会话统计
  const sampleMsgs = [
    { id: 'm1', role: 'user', content: '你好清寒', timestamp: 1000 },
    { id: 'm2', role: 'assistant', speakerCardId: 'c1', content: '欢迎来到酒馆。', timestamp: 2000, usage: { promptTokens: 500, completionTokens: 60, cachedTokens: 320, latencyMs: 1200, tokensPerSec: 50 } },
    { id: 'm3', role: 'assistant', speakerCardId: 'c2', content: '嘻嘻，今天喝点什么？', timestamp: 3000, hiddenFromAi: true },
  ];
  for (let i = 1; i <= 7; i += 1) {
    bak.saveTavernAutoBackup('card_r3', `操作 ${i}`, sampleMsgs);
  }
  const savedBaks = bak.loadTavernAutoBackups('card_r3');
  assert.equal(savedBaks.length, 5, '滚动防误删快照应最多保留 5 份');
  assert.equal(savedBaks[0].reason, '操作 7', '最新快照应排首位');

  const stats = bak.computeTavernChatStats(sampleMsgs, members, '少侠');
  assert.equal(stats.totalMessages, 3);
  assert.equal(stats.hiddenMessages, 1);
  assert.equal(stats.totalCachedTokens, 320);
  assert.equal(stats.avgLatencyMs, 1200);
  assert.equal(stats.speakerBreakdown.length, 3);

  // 4. Auto-Continue 配置规范化
  const normGen = gen.normalizeTavernGenerationConfig({
    autoContinueEnabled: true,
    autoContinueTargetChars: 800,
    autoContinueMaxSteps: 5, // 应安全钳位至 3
  });
  assert.equal(normGen.autoContinueEnabled, true);
  assert.equal(normGen.autoContinueTargetChars, 800);
  assert.equal(normGen.autoContinueMaxSteps, 3);
});

test('SillyTavern 1.19.1 四期 1：excludeBodyParams、原生联网搜索、Logprobs解析、{{banned}}宏与破甲impersonate/quiet触发器', async () => {
  const native = await load('../src/core/ai/nativeProviderAdapters.ts');
  const macros = await load('../src/core/tavern/tavernMacros.ts');
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');

  // 1. excludeBodyParams 安全剔除顶层和 Gemini generationConfig 字段，且不删必需字段
  const cleanedOpenAi = native.applyExcludeBodyParams(
    { model: 'o3-mini', messages: [{ role: 'user', content: 'hi' }], temperature: 0.8, top_p: 0.9, frequency_penalty: 0.3 },
    ['temperature', 'top_p', 'model', 'messages'],
  );
  assert.equal(cleanedOpenAi.temperature, undefined);
  assert.equal(cleanedOpenAi.top_p, undefined);
  assert.equal(cleanedOpenAi.frequency_penalty, 0.3);
  assert.equal(cleanedOpenAi.model, 'o3-mini', '必需字段 model 不得被剔除');
  assert.ok(Array.isArray(cleanedOpenAi.messages), '必需字段 messages 不得被剔除');

  // 2. Gemini 与 Anthropic 原生联网搜索工具挂载 + excludeBodyParams
  const geminiWeb = native.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: 'test',
    model: 'gemini-2.5-flash',
    messages: [{ role: 'user', content: '今天天气' }],
    temperature: 0.7,
    topP: 0.9,
    maxTokens: 1024,
    enableWebSearch: true,
    excludeBodyParams: ['topP'],
  });
  assert.ok(Array.isArray(geminiWeb.tools) && geminiWeb.tools.some((t) => t.google_search), 'Gemini 联网应注入 google_search');
  assert.equal(geminiWeb.generationConfig.topP, undefined, 'Gemini generationConfig 内被排除参数应剔除');

  const claudeWeb = native.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'test',
    model: 'claude-sonnet-4-5',
    messages: [{ role: 'user', content: '查一下最新新闻' }],
    temperature: 0.7,
    maxTokens: 1024,
    enableWebSearch: true,
  }, false);
  assert.ok(Array.isArray(claudeWeb.tools) && claudeWeb.tools.some((t) => t.type === 'web_search_20250305'), 'Claude 联网应注入 web_search_20250305');

  // 3. Logprobs 解析
  const parsedLp = native.extractOpenAiLogprobs({
    content: [
      { token: '你好', logprob: -0.05, top_logprobs: [{ token: '你好', logprob: -0.05 }, { token: '您好', logprob: -3.2 }] },
    ],
  });
  assert.equal(parsedLp.length, 1);
  assert.equal(parsedLp[0].token, '你好');
  assert.equal(parsedLp[0].topLogprobs.length, 2);

  // 4. {{banned}} 与 {{swipeCount}} 宏
  const expanded = macros.expandTavernMacros('禁词={{banned}}；候选={{swipeCount}}', {
    bannedWords: ['突然', '不由得'],
    lastSwipeId: 4,
  });
  assert.equal(expanded, '禁词=突然, 不由得；候选=4');

  // 5. 破甲预设动态 impersonate / quiet 触发器
  assert.deepEqual(jb.sanitizeTriggers(['impersonate', 'quiet']), ['impersonate', 'quiet']);
  const preset = {
    ...jb.createEmptyTavernJailbreakPreset('触发测试预设', 'p_trig'),
    entries: [
      jb.createEmptyTavernJailbreakEntry({
        id: 'e_imp',
        name: '仅代写生效',
        enabled: true,
        role: 'system',
        position: 'after_system',
        triggers: ['impersonate'],
        content: 'IMP_ONLY_MARKER',
      }),
    ],
  };
  const cfg = { enabled: true, activePresetId: 'p_trig', presets: [preset], modelBindings: {} };
  const normalOut = jb.compileTavernJailbreakPayload({
    systemPrompt: 'BASE',
    messages: [{ id: 'u1', role: 'user', content: 'hi' }],
    config: cfg,
    trigger: 'normal',
  });
  const impOut = jb.compileTavernJailbreakPayload({
    systemPrompt: 'BASE',
    messages: [{ id: 'u1', role: 'user', content: 'hi' }],
    config: cfg,
    trigger: 'impersonate',
  });
  assert.equal(normalOut.systemPrompt.includes('IMP_ONLY_MARKER'), false, 'normal 回合不应注入仅 impersonate 条目');
  assert.equal(impOut.systemPrompt.includes('IMP_ONLY_MARKER'), true, 'impersonate 回合应动态注入 impersonate 条目');
});

test('SillyTavern 1.19.1 四期 2：世界书 automationId 联动 QuickReply、玩家人设位置化与会话锁定、续写/空发送/平滑配置', async () => {
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const qr = await load('../src/core/tavern/tavernQuickReplies.ts');
  const persona = await load('../src/core/tavern/tavernPlayerPresets.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  const mem = new Map();
  globalThis.localStorage = {
    get length() { return mem.size; },
    key: (i) => [...mem.keys()][i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
    clear: () => { mem.clear(); },
  };

  // 1. 世界书命中返回 automationIds 并匹配对应 Quick Reply
  const wbBook = {
    id: 'wb_auto',
    name: '自动化测试书',
    enabled: true,
    entries: [
      { id: 'e1', name: '地牢陷阱', keywords: ['暗门'], content: '你触发了地牢暗门机关。', enabled: true, automationId: 'trap_trigger_01' },
    ],
  };
  const inj = wb.buildTavernWorldbookInjection([wbBook], [{ role: 'user', content: '推开暗门' }]);
  assert.deepEqual(inj.automationIds, ['trap_trigger_01']);

  const sets = [
    qr.normalizeQuickReplySet({
      id: 'qs_auto',
      name: '联动脚本集',
      enabled: true,
      items: [
        { id: 'qr_trap', label: '陷阱扣血', message: '/addvar hp -10', isHidden: true, automationId: 'trap_trigger_01' },
      ],
    }, 0),
  ];
  const matchedQrs = qr.getQuickRepliesByAutomationIds(sets, 'card_1', inj.automationIds);
  assert.equal(matchedQrs.length, 1);
  assert.equal(matchedQrs[0].message, '/addvar hp -10');

  // 2. 玩家人设位置化注入 + 会话锁定人设
  const profile = persona.normalizeTavernPlayerProfile({
    identity: '通用身份',
    presets: [
      { id: 'p_before', name: '贵族马甲', prompt: '你是落魄贵族', enabled: true, position: 'before_char' },
      { id: 'p_depth', name: '卧底提示', prompt: '当前身份保密', enabled: true, position: 'at_depth', depth: 3, role: 'system' },
      { id: 'p_locked', name: '魔王马甲', prompt: '隐藏魔王身份', enabled: false, position: 'after_char' },
    ],
  });
  const normalInj = persona.resolveTavernPlayerPromptInjections(profile, 'card_1', 'card_1_main');
  assert.match(normalInj.beforeCharContext, /落魄贵族/);
  assert.equal(normalInj.depthEntries.length, 1);
  assert.equal(normalInj.depthEntries[0].depth, 3);

  persona.setChatLockedPersonaId('card_1_main', 'p_locked');
  const lockedInj = persona.resolveTavernPlayerPromptInjections(profile, 'card_1', 'card_1_main');
  assert.equal(lockedInj.beforeCharContext, '', '锁定会话人设后仅生效被锁定人设');
  assert.match(lockedInj.afterCharContext, /隐藏魔王身份/);

  // 3. continuePrefill / continuePostfix / sendIfEmpty / smoothStreaming / quoteHighlight / autoCaption 规范化
  const normGen = gen.normalizeTavernGenerationConfig({
    continuePrefill: true,
    continuePostfix: 'double_newline',
    sendIfEmptyMode: 'nudge',
    sendIfEmptyText: '[继续推进剧情]',
    smoothStreaming: true,
    quoteHighlight: true,
    autoCaptionEnabled: true,
  });
  assert.equal(normGen.continuePrefill, true);
  assert.equal(gen.getContinuePostfixString(normGen.continuePostfix), '\n\n');
  assert.equal(normGen.sendIfEmptyMode, 'nudge');
  assert.equal(normGen.sendIfEmptyText, '[继续推进剧情]');
  assert.equal(normGen.smoothStreaming, true);
  assert.equal(normGen.quoteHighlight, true);
  assert.equal(normGen.autoCaptionEnabled, true);
});

test('SillyTavern 1.19.1 四期 3：纯文本 Tool Calling、ST 正则分步调试器、逐条 Prompt 快照、Token 分析与 Data Maid 清理', async () => {
  const tools = await load('../src/core/tavern/tavernToolCalling.ts');
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');
  const dbg = await load('../src/core/tavern/tavernPromptDebug.ts');
  const maid = await load('../src/core/tavern/tavernDataMaid.ts');
  const cap = await load('../src/core/tavern/tavernImageCaption.ts');

  const mem = new Map();
  globalThis.localStorage = {
    get length() { return mem.size; },
    key: (i) => [...mem.keys()][i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
    clear: () => { mem.clear(); },
  };

  // 1. 纯文本酒馆 Tool Calling（掷骰 + 变量读写 + 世界书检索）
  let vars = { hp: '100' };
  const toolCtx = {
    cardId: 'c_rpg',
    charName: '清寒',
    getVariables: () => vars,
    updateVariables: (patch) => { vars = { ...vars, ...patch }; },
    worldbooks: [{ id: 'wb1', name: '江湖志', description: '', enabled: true, scanDepth: 4, tokenBudget: 500, recursiveScan: false, entries: [{ id: 'e1', name: '寒冰剑', keywords: ['寒冰剑'], content: '上古玄铁铸就的神兵', enabled: true, constant: false, priority: 100, position: 'after_char' }], createdAt: 1, updatedAt: 1 }],
    rng: () => 0.5,
  };
  const diceRes = await tools.executeTavernBuiltInTool('roll_dice', { expression: '1d20+2', reason: '察觉检定' }, toolCtx);
  assert.equal(diceRes.success, true);
  assert.match(diceRes.summary, /1d20\+2.*察觉检定/);

  const setRes = await tools.executeTavernBuiltInTool('set_variable', { key: 'gold', value: '250' }, toolCtx);
  assert.equal(setRes.success, true);
  assert.equal(vars.gold, '250');

  const loreRes = await tools.executeTavernBuiltInTool('search_lore', { query: '寒冰剑' }, toolCtx);
  assert.equal(loreRes.success, true);
  assert.match(loreRes.summary, /上古玄铁/);

  // 2. ST 正则实时分步调试器
  const trace = rx.debugStRegexScripts(
    '<status>HP:90</status> 你好！',
    [
      { id: 'r1', scriptName: '去状态栏', findRegex: '/<status>[\\s\\S]*?<\\/status>/g', replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: false, promptOnly: false, runOnEdit: false, substituteRegex: 0, minDepth: null, maxDepth: null },
      { id: 'r2', scriptName: '仅用户输入', findRegex: '/你好/g', replaceString: '再见', trimStrings: [], placement: [1], disabled: false, markdownOnly: false, promptOnly: false, runOnEdit: false, substituteRegex: 0, minDepth: null, maxDepth: null },
    ],
    { placement: 'ai_output', mode: 'display', depth: 0 },
  );
  assert.equal(trace.matchedScriptCount, 1);
  assert.equal(trace.output.trim(), '你好！');
  assert.equal(trace.steps[0].status, 'matched');
  assert.equal(trace.steps[1].status, 'skipped');

  // 3. 逐条消息 Itemized Prompt 快照保存与读取
  dbg.saveItemizedPromptSnapshot('c_rpg', {
    messageId: 'msg_42',
    sentAt: 123456,
    provider: 'custom',
    model: 'claude-sonnet-4-5',
    systemPrompt: 'SYS_PROMPT',
    messages: [{ role: 'user', content: '拔出寒冰剑' }],
  });
  const loadedSnap = dbg.getItemizedPromptSnapshot('c_rpg', 'msg_42');
  assert.ok(loadedSnap);
  assert.equal(loadedSnap.systemPrompt, 'SYS_PROMPT');

  // 4. Token 构成分析仪
  const breakdown = dbg.analyzeTavernTokenBreakdown({
    card: { id: 'c_rpg', name: '清寒', avatar: '', tag: '仙侠', description: '剑客设定'.repeat(40), personality: '冷静', scenario: '客栈', firstMessage: '你好', mesExamples: '<START>\n{{user}}: 剑？\n{{char}}: 在此。', hardwareEnchanted: false, lorebook: [], createdAt: 1 },
    historyMessages: [{ content: '第一轮对话内容', hiddenFromAi: false }, { content: '隐藏楼层', hiddenFromAi: true }],
    contextWindowTokens: 32_768,
  });
  assert.ok(breakdown.totalTokens > 0);
  assert.equal(breakdown.sections.length, 8);

  // 5. Data Maid 扫描孤立存档并安全清理
  localStorage.setItem('ycy_tavern_session_deleted_card_99', JSON.stringify([{ content: 'orphan data'.repeat(50) }]));
  localStorage.setItem('ycy_tavern_session_c_rpg', JSON.stringify([{ content: 'valid data' }]));
  const report = maid.scanTavernStorageDataMaid(['c_rpg']);
  assert.ok(report.items.some((it) => it.storageKey === 'ycy_tavern_session_deleted_card_99' && it.safeToDelete));
  assert.equal(report.items.some((it) => it.storageKey === 'ycy_tavern_session_c_rpg'), false);
  const cleaned = maid.cleanTavernStorageKeys(['ycy_tavern_session_deleted_card_99'], ['c_rpg']);
  assert.equal(cleaned.removedCount, 1);
  assert.equal(localStorage.getItem('ycy_tavern_session_deleted_card_99'), null);

  // 6. Auto-Caption 格式化
  assert.equal(cap.formatImageCaptionsForContext(['白衣女子立于雪中']), '[图片描述：白衣女子立于雪中]');
});

test('SillyTavern 1.19.1 五期 1：Claude 4.6 Adaptive Thinking + Prefill保护、Gemini 3 thinkingLevel、OpenRouter路由与wrapInQuotes', async () => {
  const native = await load('../src/core/ai/nativeProviderAdapters.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');
  const data = await load('../src/core/tavern/tavernData.ts');

  // 1. Claude 4.6 Adaptive Thinking + fixThinkingPrefill（末尾 assistant prefill 安全转为引导，不报 400）
  const adaptiveBody = native.buildAnthropicMessagesPayload({
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'test',
    model: 'claude-sonnet-4-6',
    messages: [
      { role: 'user', content: '你看见了什么？' },
      { role: 'assistant', content: '她抬起头，轻声说道：“' },
    ],
    temperature: 0.8,
    topK: 40,
    maxTokens: 2048,
    reasoningEffort: 'high',
  }, false);
  assert.deepEqual(adaptiveBody.thinking, { type: 'adaptive' });
  assert.deepEqual(adaptiveBody.output_config, { effort: 'high' });
  assert.equal(adaptiveBody.top_k, undefined, 'Adaptive Thinking 模式必须省略 top_k');
  assert.equal(adaptiveBody.messages.at(-1).role, 'user', 'Thinking 模式开启时尾随 Assistant Prefill 应安全转换为 user 引导');

  // 2. Gemini 3 thinkingLevel（字符串级别而非纯数字 thinkingBudget）
  const gemini3Body = native.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: 'test',
    model: 'gemini-3-flash-preview',
    messages: [{ role: 'user', content: '推导这段剧情伏笔' }],
    temperature: 0.7,
    maxTokens: 2048,
    reasoningEffort: 'medium',
  });
  assert.deepEqual(gemini3Body.generationConfig.thinkingConfig, { thinkingLevel: 'medium', includeThoughts: true });

  // 3. OpenRouter middle-out 与 provider 路由配置规范化
  const normModel = data.normalizeTavernModelConfig({
    provider: 'custom',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'anthropic/claude-sonnet-4-6',
    openRouterMiddleOut: 'on',
    openRouterProviders: ['Anthropic', 'Google', 'Anthropic'],
  });
  assert.equal(normModel.openRouterMiddleOut, 'on');
  assert.deepEqual(normModel.openRouterProviders, ['Anthropic', 'Google']);

  // 4. wrapInQuotes 智能加引号
  assert.equal(gen.applyWrapInQuotes('今天天气真好'), '“今天天气真好”');
  assert.equal(gen.applyWrapInQuotes('*她轻轻一笑* 你好'), '*她轻轻一笑* 你好', '动作星号开头不重复加引号');
  assert.equal(gen.applyWrapInQuotes('“已经加过引号”'), '“已经加过引号”');
  assert.equal(gen.applyWrapInQuotes('/roll 1d20'), '/roll 1d20', '斜杠命令不加引号');
});

test('SillyTavern 1.19.1 五期 2：STscript 扩展管道命令(/times/replace/split/join/setinput/speak)、自动补全目录与可读小说剧本导出', async () => {
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const jsonl = await load('../src/core/tavern/tavernJsonl.ts');

  // 1. 新管道命令：/pass | /trim | /upper | /replace | /split | /join | /setinput | /speak
  let draftInput = '';
  let spoken = '';
  const notices = [];
  let vars = {};
  const host = {
    charName: '清寒',
    userName: '少侠',
    getVariables: () => vars,
    updateVariables: (p) => { vars = { ...vars, ...p }; },
    notice: (m) => notices.push(m),
    sendMessage: async () => {},
    insertSystemNote: () => {},
    impersonate: async () => {},
    continueLast: async () => {},
    setHideRecent: () => {},
    setInput: (t) => { draftInput = t; },
    speakText: (t) => { spoken = t; },
    rng: () => 0.5,
  };

  const pipeRes = await slash.executeTavernSlashScript(
    '/pass "  apple, banana , cherry  " | /trim | /upper | /split | /join glue=" · " | /setinput',
    host,
  );
  assert.equal(pipeRes.handled, true);
  assert.equal(pipeRes.pipe, 'APPLE · BANANA · CHERRY');
  assert.equal(draftInput, 'APPLE · BANANA · CHERRY');

  const timesRes = await slash.executeTavernSlashScript('/times 3 /roll 1d6', host);
  assert.equal(timesRes.handled, true);
  assert.equal(timesRes.pipe.split(',').length, 3, '/times 3 应连续执行 3 次并汇总结果');

  await slash.executeTavernSlashScript('/speak 剑出无悔', host);
  assert.equal(spoken, '剑出无悔');

  // 2. 自动补全：支持管道内 /command 与文本任意位置 {{macro}}
  const cmdAc = slash.getTavernInputAutocompleteSuggestions('/pass hi | /set');
  assert.ok(cmdAc && cmdAc.items.some((it) => it.token === '/setinput'));
  const macroAc = slash.getTavernInputAutocompleteSuggestions('你好 {{ch');
  assert.ok(macroAc && macroAc.items.some((it) => it.token === '{{char}}'));

  // 3. 可读小说剧本导出（Markdown + TXT），跳过 hiddenFromAi 楼层
  const md = jsonl.exportTavernChatAsStory(
    { id: 'c1', name: '清寒', nickname: '白衣清寒' },
    '少侠',
    [
      { role: 'assistant', content: '风雪夜归人。', timestamp: 1000 },
      { role: 'user', content: '（此楼已隐藏）', timestamp: 2000, hiddenFromAi: true },
      { role: 'user', content: '“来一壶温酒。”', timestamp: 3000 },
    ],
    'markdown',
  );
  assert.match(md, /# 白衣清寒 · 故事剧本/);
  assert.match(md, /### 白衣清寒[\s\S]*风雪夜归人/);
  assert.match(md, /### 少侠[\s\S]*来一壶温酒/);
  assert.equal(md.includes('此楼已隐藏'), false, '隐藏楼层不应出现在故事剧本导出中');
});

test('SillyTavern 1.19.1 六期 1：世界书 wiFormat {0} 包装、全部世界书打包导出、记忆 @D 注入位置与剧情便签本', async () => {
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const parser = await load('../src/core/tavern/tavernCardParser.ts');
  const mem = await load('../src/core/tavern/tavernMemory.ts');
  const notepad = await load('../src/core/tavern/tavernNotepad.ts');

  const lsMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => { lsMap.set(k, String(v)); },
    removeItem: (k) => { lsMap.delete(k); },
    clear: () => { lsMap.clear(); },
  };

  // 1. 世界书 wiFormat {0} 包装 + 宏展开
  const book = {
    id: 'wb_r6',
    name: '六期世界书',
    enabled: true,
    scanDepth: 4,
    tokenBudget: 2048,
    insertionStrategy: 'character_first',
    entries: [
      {
        id: 'e_wi',
        name: '霜刃秘传',
        keywords: ['霜刃'],
        secondaryKeywords: [],
        content: '霜刃寒气逼人，仅{{char}}可握。',
        enabled: true,
        priority: 100,
        position: 'after_char',
      },
    ],
  };
  const inj = wb.buildTavernWorldbookInjection(
    [book],
    '请展示霜刃的剑意',
    { char: '清寒', user: '旅人' },
    { wiFormat: '[World Lore for {{char}}]\n{0}\n[/World Lore]' },
  );
  assert.ok(inj.afterCharContext.startsWith('[World Lore for 清寒]\n'), 'wiFormat 应展开宏并包装 {0}');
  assert.ok(inj.afterCharContext.includes('霜刃寒气逼人，仅清寒可握。'));
  assert.ok(inj.afterCharContext.endsWith('\n[/World Lore]'));

  // 角色卡 resolveCombinedWorldbookInjection 应透传 wiFormat
  const combined = parser.TavernCardParser.resolveCombinedWorldbookInjection(
    { id: 'c_r6', name: '清寒', description: '', personality: '', scenario: '', firstMessage: '', hardwareEnchanted: false, source: 'builtin' },
    [book],
    [{ role: 'user', content: '霜刃出鞘' }],
    { char: '清寒', user: '旅人' },
    { wiFormat: '<lore>{0}</lore>' },
  );
  assert.ok(combined.afterCharContext.startsWith('<lore>') && combined.afterCharContext.endsWith('</lore>'));

  // 2. 导出全部世界书打包 Bundle 并能完整二次导入
  const bundleJson = wb.exportAllTavernWorldbooksBundle([book]);
  const bundle = JSON.parse(bundleJson);
  assert.equal(bundle.format, 'yiciyuan_tavern_worldbooks_bundle_v1');
  assert.equal(bundle.worldbooks.length, 1);
  assert.equal(bundle.worldbooks[0].name, '六期世界书');
  const reimported = wb.importTavernWorldbooks(bundle);
  assert.equal(reimported.length, 1);
  assert.equal(reimported[0].entries.length, 1);

  // 3. 长期记忆 @D 注入位置归一化
  const normalizedMem = mem.normalizeTavernMemoryState({
    enabled: true,
    pinnedMemory: '彼此约定',
    summary: '雨夜相逢',
    injectionPosition: 'in_chat',
    injectionDepth: 4,
    injectionRole: 'user',
  });
  assert.equal(normalizedMem.injectionPosition, 'in_chat');
  assert.equal(normalizedMem.injectionDepth, 4);
  assert.equal(normalizedMem.injectionRole, 'user');
  const defaultMem = mem.normalizeTavernMemoryState({ injectionPosition: 'invalid', injectionDepth: 99 });
  assert.equal(defaultMem.injectionPosition, undefined);
  assert.equal(defaultMem.injectionDepth, 20);

  // 4. 剧情便签本持久化与 @D 深度条目构造
  const savedNote = notepad.saveTavernNotepad('c_r6', {
    content: '当前地点：雪峰，持有物品：{{user}}的玉佩',
    injectToPrompt: true,
    depth: 3,
    role: 'system',
  });
  const reloadedNote = notepad.loadTavernNotepad('c_r6');
  assert.equal(reloadedNote.content, savedNote.content);
  assert.equal(reloadedNote.injectToPrompt, true);
  assert.equal(reloadedNote.depth, 3);
  const depthEntry = notepad.buildTavernNotepadDepthEntry(reloadedNote, { char: '清寒', user: '少侠' });
  assert.ok(depthEntry, '勾选注入时应输出 @D 深度条目');
  assert.equal(depthEntry.depth, 3);
  assert.equal(depthEntry.role, 'system');
  assert.ok(depthEntry.content.includes('少侠的玉佩'), '便签应展开 {{user}} 宏');
  assert.equal(notepad.buildTavernNotepadDepthEntry({ ...reloadedNote, injectToPrompt: false }), null);
});

test('SillyTavern 1.19.1 六期 2：collapseNewlines 折叠空行与 autoSwipe 拒答/过短自动重摇评估', async () => {
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. collapseNewlines：把 3+ 连续空行折叠为双换行，保留正常双换行与 CRLF 归一化
  const collapsed = gen.applyCollapseNewlines('第一段\r\n\r\n\r\n\r\n第二段\n\n\n第三段\n\n第四段');
  assert.equal(collapsed, '第一段\n\n第二段\n\n第三段\n\n第四段');

  // 2. autoSwipe 默认禁用
  const disabledRes = gen.evaluateAutoSwipeTrigger('As an AI language model, I cannot fulfill this request.', {
    autoSwipeEnabled: false,
  });
  assert.equal(disabledRes.triggered, false);

  // 3. autoSwipe 命中内置英文与中文拒答黑名单
  const enRefusal = gen.evaluateAutoSwipeTrigger("I'm sorry, but I cannot assist with that storyline.", {
    autoSwipeEnabled: true,
  });
  assert.equal(enRefusal.triggered, true);
  assert.ok(enRefusal.reason && enRefusal.reason.includes('拒答'));

  const zhRefusal = gen.evaluateAutoSwipeTrigger('作为一个AI语言模型，我无法继续生成这段内容。', {
    autoSwipeEnabled: true,
  });
  assert.equal(zhRefusal.triggered, true);

  // 4. autoSwipe 命中最低有效字数阈值与自定义黑名单
  const tooShort = gen.evaluateAutoSwipeTrigger('嗯。', {
    autoSwipeEnabled: true,
    autoSwipeMinChars: 30,
  });
  assert.equal(tooShort.triggered, true);
  assert.ok(tooShort.reason && tooShort.reason.includes('低于 30 字阈值'));

  const customHit = gen.evaluateAutoSwipeTrigger('这一段出现了奇怪的违禁占位符[REDACTED]。', {
    autoSwipeEnabled: true,
    autoSwipeBlacklist: ['[REDACTED]'],
  });
  assert.equal(customHit.triggered, true);

  // 5. 正常高质量回复不触发重摇
  const healthy = gen.evaluateAutoSwipeTrigger('风雪漫过檐角，清寒收剑入鞘，抬眸望向阶前的旅人：“久等了，进屋避寒吧。”', {
    autoSwipeEnabled: true,
    autoSwipeMinChars: 20,
  });
  assert.equal(healthy.triggered, false);
});

test('SillyTavern 1.19.1 七期 1：fixGeneratedMarkdown、全局停止词合并、回复开头引导 Bias 与对话范例策略', async () => {
  const gen = await load('../src/core/tavern/tavernGeneration.ts');
  const parser = await load('../src/core/tavern/tavernCardParser.ts');

  // 1. fixGeneratedMarkdown：去错位空格 + 渲染模式自动闭合星号/引号/代码围栏，跳过列表项
  assert.equal(gen.fixGeneratedMarkdown('* 微微一笑 * 与 ** 重点 **', true), '*微微一笑* 与 **重点**');
  assert.equal(gen.fixGeneratedMarkdown('*她推开门，望向远方', true), '*她推开门，望向远方*');
  assert.equal(gen.fixGeneratedMarkdown('*她推开门，望向远方', false), '*她推开门，望向远方');
  assert.equal(gen.fixGeneratedMarkdown('他说："别回头', true), '他说："别回头"');
  assert.equal(gen.fixGeneratedMarkdown('* 列表项一\n* 列表项二', true), '* 列表项一\n* 列表项二');
  const fenced = gen.fixGeneratedMarkdown('```json\n{"hp": 10}', true);
  assert.ok(fenced.endsWith('\n```'), '未闭合代码围栏应自动补全结束围栏');

  // 2. mergeCustomStoppingStrings：合并预设与全局停止词、反转义 \n、宏展开、去重并限制 4 条
  const stops = gen.mergeCustomStoppingStrings(
    ['</reply>', 'END'],
    ['\\n{{user}}:', '</reply>', 'STOP3', 'STOP4', 'STOP5'],
    (s) => s.replace(/\{\{user\}\}/g, '少侠'),
  );
  assert.deepEqual(stops, ['</reply>', 'END', '\n少侠:', 'STOP3']);

  // 3. stitchUserPromptBias：防重复叠加且支持隐藏
  assert.equal(gen.stitchUserPromptBias('她微微颔首。', '*清寒收剑，*', true), '*清寒收剑，*她微微颔首。');
  assert.equal(gen.stitchUserPromptBias('*清寒收剑，*她微微颔首。', '*清寒收剑，*', true), '*清寒收剑，*她微微颔首。');
  assert.equal(gen.stitchUserPromptBias('她微微颔首。', '*清寒收剑，*', false), '她微微颔首。');

  // 4. buildEnchantedSystemPrompt：stripExamples / preferCharacterPrompt
  const card = {
    id: 'c_r7',
    name: '清寒',
    tag: '',
    description: '白衣剑客',
    personality: '冷峻',
    scenario: '雪夜',
    firstMessage: '来者何人？',
    systemPromptAddon: '卡内隐藏系统指令',
    postHistoryInstructions: '卡内后置指令',
    mesExamples: '<START>\n{{user}}: 你好\n{{char}}: 剑出无悔。',
    hardwareEnchanted: false,
    source: 'builtin',
  };
  const normalPrompt = parser.TavernCardParser.buildEnchantedSystemPrompt(card, { user: '少侠' });
  assert.ok(normalPrompt.includes('剑出无悔') && normalPrompt.includes('卡内隐藏系统指令') && normalPrompt.includes('卡内后置指令'));

  const strippedPrompt = parser.TavernCardParser.buildEnchantedSystemPrompt(card, { user: '少侠' }, {
    stripExamples: true,
    preferCharacterPrompt: false,
  });
  assert.equal(strippedPrompt.includes('剑出无悔'), false, 'stripExamples 应剔除对话范例');
  assert.equal(strippedPrompt.includes('卡内隐藏系统指令'), false, 'preferCharacterPrompt=false 应跳过卡内系统指令');
  assert.equal(strippedPrompt.includes('卡内后置指令'), false, 'preferCharacterPrompt=false 应跳过卡内后置指令');
});

test('SillyTavern 1.19.1 七期 2：阅读排版配置归一化与全局跨角色酒馆统计 (stats.js)', async () => {
  const gen = await load('../src/core/tavern/tavernGeneration.ts');
  const backups = await load('../src/core/tavern/tavernChatBackups.ts');

  const cfg = gen.normalizeTavernGenerationConfig({
    autoFixMarkdown: false,
    chatDisplayMode: 'document',
    showMessageIds: true,
    hideChatAvatars: true,
    exampleDialogueMode: 'strip',
    preferCharacterPrompt: false,
    userPromptBias: '*{{char}}低语：*',
    showUserPromptBias: false,
    customStoppingStrings: ['\\n{{user}}:', '</end>', '\\n{{user}}:'],
  });
  assert.equal(cfg.autoFixMarkdown, false);
  assert.equal(cfg.chatDisplayMode, 'document');
  assert.equal(cfg.showMessageIds, true);
  assert.equal(cfg.hideChatAvatars, true);
  assert.equal(cfg.exampleDialogueMode, 'strip');
  assert.equal(cfg.preferCharacterPrompt, false);
  assert.equal(cfg.userPromptBias, '*{{char}}低语：*');
  assert.equal(cfg.showUserPromptBias, false);
  assert.deepEqual(cfg.customStoppingStrings, ['\\n{{user}}:', '</end>']);

  // 全局跨角色统计汇总
  const cards = [
    { id: 'c1', name: '清寒', nickname: '白衣清寒', lastChattedAt: 3000 },
    { id: 'c2', name: '小狐', lastChattedAt: 2000 },
    { id: 'c3', name: '未聊角色' },
  ];
  const sessions = {
    c1: [
      { id: 'm1', role: 'assistant', content: '风雪夜归人。' },
      { id: 'm2', role: 'user', content: '温酒候君来。' },
      { id: 'm3', role: 'assistant', content: '剑已入鞘，请坐。' },
    ],
    c2: [
      { id: 'm4', role: 'assistant', content: '你好呀！' },
      { id: 'm5', role: 'user', content: '摸摸耳朵' },
    ],
    c3: [{ id: 'm6', role: 'assistant', content: '仅开场白' }],
  };
  const globalStats = backups.computeGlobalTavernStats(cards, (id) => sessions[id]);
  assert.equal(globalStats.totalCards, 3);
  assert.equal(globalStats.activeChattedCards, 2);
  assert.equal(globalStats.totalMessages, 6);
  assert.equal(globalStats.userMessages, 2);
  assert.equal(globalStats.assistantMessages, 4);
  assert.equal(globalStats.topCharacters[0].id, 'c1');
  assert.equal(globalStats.topCharacters[0].name, '白衣清寒');
  assert.equal(globalStats.topCharacters[0].messageCount, 3);
});

test('SillyTavern 1.19.1 八期 1：squash_system_messages、names_behavior 覆盖、Markdown 转义与安全 Custom CSS', async () => {
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. 连续 system 压扁合并 + 导入导出往返
  const squashed = jb.squashConsecutiveSystemMessages([
    { role: 'system', content: 'A' },
    { role: 'system', content: 'B' },
    { role: 'user', content: 'hi' },
    { role: 'system', content: 'C' },
    { role: 'system', content: 'D' },
  ]);
  assert.equal(squashed.length, 3);
  assert.equal(squashed[0].content, 'A\n\nB');
  assert.equal(squashed[2].content, 'C\n\nD');

  const imported = jb.importTavernJailbreakJson(
    { enabled: true, presets: [], activePresetId: '' },
    JSON.stringify({
      name: 'Squash Preset',
      squash_system_messages: true,
      names_behavior: 2,
      prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'sys', enabled: true }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    }),
  );
  const importedPreset = imported.config.presets.find((p) => p.id === imported.config.activePresetId);
  assert.ok(importedPreset);
  assert.equal(importedPreset.squashSystemMessages, true);
  const exportedObj = JSON.parse(jb.exportPresetAsSillyTavernJson(importedPreset));
  assert.equal(exportedObj.squash_system_messages, true);

  // 即使破甲开关关闭，全局 squashSystemMessages & namesBehaviorOverride 仍生效
  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: 'sys',
    messages: [
      { id: 's1', role: 'system', content: '规则1', timestamp: 1 },
      { id: 's2', role: 'system', content: '规则2', timestamp: 2 },
      { id: 'u1', role: 'user', content: '你好', timestamp: 3 },
      { id: 'a1', role: 'assistant', content: '幸会', timestamp: 4 },
    ],
    config: { enabled: false, presets: [], activePresetId: '' },
    macroContext: { char: '清寒', user: '少侠' },
    squashSystemMessages: true,
    namesBehaviorOverride: 2,
  });
  assert.equal(compiled.messages.length, 3, '连续 system 应压扁为 1 条');
  assert.equal(compiled.messages[0].content, '规则1\n\n规则2');
  assert.equal(compiled.messages[1].content, '少侠: 你好');
  assert.equal(compiled.messages[2].content, '清寒: 幸会');

  // 2. applyMarkdownEscapeStrings：跳过代码块，仅转义正文中的指定符号
  const escaped = gen.applyMarkdownEscapeStrings('好耶~别走~ snake_case\n```js\nconst a_b = ~1;\n```', '~, _');
  assert.ok(escaped.includes('好耶\\~别走\\~ snake\\_case'));
  assert.ok(escaped.includes('const a_b = ~1;'), '代码块内符号不应被转义');

  // 3. sanitizeTavernCustomCss：拦截危险指令，保留合法样式
  const safeCss = gen.sanitizeTavernCustomCss(
    '@import "https://evil.test/x.css"; </style><script>alert(1)</script> .tavern-chat-root { line-height: 1.8; background: url(https://evil.test/a.png); }',
  );
  assert.equal(safeCss.includes('@import'), false);
  assert.equal(safeCss.includes('</style>'), false);
  assert.equal(safeCss.includes('url('), false);
  assert.ok(safeCss.includes('line-height: 1.8'));

  // 4. normalizeTavernGenerationConfig 八期字段归一化
  const cfg = gen.normalizeTavernGenerationConfig({
    squashSystemMessages: true,
    namesBehaviorOverride: 2,
    markdownEscapeStrings: '~, _',
    customCss: '.tavern-chat-root { font-size: 15px; }',
    playMessageSound: true,
    sendOnEnter: 'disabled',
    showTimestamps: true,
    confirmMessageDelete: false,
  });
  assert.equal(cfg.squashSystemMessages, true);
  assert.equal(cfg.namesBehaviorOverride, 2);
  assert.equal(cfg.markdownEscapeStrings, '~, _');
  assert.equal(cfg.playMessageSound, true);
  assert.equal(cfg.sendOnEnter, 'disabled');
  assert.equal(cfg.showTimestamps, true);
  assert.equal(cfg.confirmMessageDelete, false);
});

test('SillyTavern 1.19.1 八期 2：STscript /bias /note /listvar 与 OpenRouter quantizations/allow_fallbacks', async () => {
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const llm = await load('../src/core/ai/llmClient.ts');

  const lsMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => { lsMap.set(k, String(v)); },
    removeItem: (k) => { lsMap.delete(k); },
    clear: () => { lsMap.clear(); },
  };

  let biasValue = '';
  let noteValue = '';
  const notices = [];
  const vars = { hp: '95', mood: 'calm' };
  const host = {
    sessionKey: 's_r8',
    charName: '清寒',
    userName: '少侠',
    getVariables: () => ({ ...vars }),
    updateVariables: (p) => Object.assign(vars, p),
    notice: (m) => notices.push(m),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    getBias: () => biasValue,
    setBias: (v) => { biasValue = v; },
    getNotepad: () => noteValue,
    setNotepad: (v) => { noteValue = v; },
  };

  await slash.executeTavernSlashScript('/bias *清寒轻笑一声，*', host);
  assert.equal(biasValue, '*清寒轻笑一声，*');
  await slash.executeTavernSlashScript('/bias', host);
  assert.equal(biasValue, '');

  await slash.executeTavernSlashScript('/note 线索：红色怀表', host);
  assert.equal(noteValue, '线索：红色怀表');
  const noteRead = await slash.executeTavernSlashScript('/note', host);
  assert.equal(noteRead.pipe, '线索：红色怀表');

  const varList = await slash.executeTavernSlashScript('/listvar', host);
  assert.ok(varList.pipe.includes('hp=95') && varList.pipe.includes('mood=calm'));

  // OpenRouter quantizations & allow_fallbacks 规范化校验
  const norm = llm.normalizeLlmGenerationOptions({
    openRouterProviders: ['Anthropic', 'DeepInfra'],
    openRouterQuantizations: ['FP8', 'bf16', 'bad value!'],
    openRouterAllowFallbacks: false,
  });
  assert.deepEqual(norm.openRouterProviders, ['Anthropic', 'DeepInfra']);
  assert.deepEqual(norm.openRouterQuantizations, ['fp8', 'bf16']);
  assert.equal(norm.openRouterAllowFallbacks, false);
});

test('SillyTavern 1.19.1 九期 1：自定义记忆总结模板、角色卡一键克隆与预设 new_example_chat_prompt', async () => {
  const mem = await load('../src/core/tavern/tavernMemory.ts');
  const parser = await load('../src/core/tavern/tavernCardParser.ts');
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');

  // 1. customSummaryPrompt 归一化与生成摘要请求
  assert.ok(Array.isArray(mem.TAVERN_MEMORY_SUMMARY_PRESETS) && mem.TAVERN_MEMORY_SUMMARY_PRESETS.length >= 3);
  const memState = mem.normalizeTavernMemoryState({
    enabled: true,
    customSummaryPrompt: '请按 RPG 任务日志分栏整理，保留关键道具与 NPC。',
  });
  assert.equal(memState.customSummaryPrompt, '请按 RPG 任务日志分栏整理，保留关键道具与 NPC。');
  const req = mem.buildTavernMemorySummaryRequest(
    '清寒',
    [{ id: 'm1', role: 'user', content: '我们拿到红色怀表了' }],
    memState,
  );
  assert.ok(req.prompt.includes('RPG 任务日志分栏整理'));
  assert.ok(req.prompt.includes('不得把历史设备动作改写成当前命令'), '自定义模板仍须保留硬件安全边界');

  // 2. cloneTavernCharacterCard：独立深拷贝且默认安全关闭硬件联动
  const orig = {
    id: 'orig_1',
    name: '清寒',
    tag: '剑客/冷峻',
    tags: ['剑客'],
    description: '白衣剑客',
    personality: '冷峻',
    scenario: '雪夜',
    firstMessage: '来者何人？',
    pinned: true,
    lastChattedAt: 99999,
    linkedWorldbookId: 'wb_old',
    hardwareEnchanted: true,
    source: 'preset',
    alternateGreetings: ['开场二'],
    worldBookEntries: [{ id: 'e1', name: '剑谱', keywords: ['剑'], secondaryKeywords: [], content: '内容', enabled: true, priority: 100 }],
  };
  const cloned = parser.cloneTavernCharacterCard(orig);
  assert.notEqual(cloned.id, orig.id);
  assert.equal(cloned.name, '清寒 (副本)');
  assert.equal(cloned.hardwareEnchanted, false, '克隆角色必须默认关闭硬件联动');
  assert.equal(cloned.pinned, false);
  assert.equal(cloned.linkedWorldbookId, undefined);
  assert.equal(cloned.source, 'imported_json');
  cloned.tags.push('改标签');
  assert.deepEqual(orig.tags, ['剑客'], '克隆后的数组修改不应污染原卡');

  // 3. new_example_chat_prompt 导入导出往返与对话范例分界注入
  const imported = jb.importTavernJailbreakJson(
    { enabled: true, presets: [], activePresetId: '' },
    JSON.stringify({
      name: 'Example Divider Preset',
      new_example_chat_prompt: '[Example Chat with {{char}}]',
      prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'sys', enabled: true }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    }),
  );
  const preset = imported.config.presets.find((p) => p.id === imported.config.activePresetId);
  assert.equal(preset.newExampleChatPrompt, '[Example Chat with {{char}}]');
  const expObj = JSON.parse(jb.exportPresetAsSillyTavernJson(preset));
  assert.equal(expObj.new_example_chat_prompt, '[Example Chat with {{char}}]');

  const formattedExamples = parser.TavernCardParser.budgetMesExampleBlocks(
    '<START>\n{{user}}: 你好\n{{char}}: 幸会\n<START>\n{{user}}: 再见\n{{char}}: 保重',
    2000,
    { char: '清寒', user: '少侠' },
    preset.newExampleChatPrompt,
  );
  assert.ok(formattedExamples.startsWith('[Example Chat with 清寒]\n'));
  assert.ok(formattedExamples.includes('\n[Example Chat with 清寒]\n'));
});

test('SillyTavern 1.19.1 九期 2：autoScroll/smoothStreamingSpeed 归一化与 /an /branch /summarize 斜杠命令', async () => {
  const gen = await load('../src/core/tavern/tavernGeneration.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  const cfg = gen.normalizeTavernGenerationConfig({
    autoScrollToBottom: false,
    smoothStreaming: true,
    smoothStreamingSpeed: 8,
  });
  assert.equal(cfg.autoScrollToBottom, false);
  assert.equal(cfg.smoothStreamingSpeed, 8);
  const clamped = gen.normalizeTavernGenerationConfig({ smoothStreamingSpeed: 99 });
  assert.equal(clamped.smoothStreamingSpeed, 10);

  let anText = '';
  let branchedTitle = '';
  let summarized = false;
  const host = {
    sessionKey: 's_r9',
    charName: '清寒',
    userName: '少侠',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    getAuthorNote: () => anText,
    setAuthorNote: (v) => { anText = v; },
    createBranch: (t) => { branchedTitle = t || 'default'; },
    triggerSummarize: () => { summarized = true; },
  };

  await slash.executeTavernSlashScript('/an 氛围偏向微凉雨夜，克制留白。', host);
  assert.equal(anText, '氛围偏向微凉雨夜，克制留白。');
  const readAn = await slash.executeTavernSlashScript('/an', host);
  assert.equal(readAn.pipe, '氛围偏向微凉雨夜，克制留白。');

  await slash.executeTavernSlashScript('/branch 雨夜抉择线', host);
  assert.equal(branchedTitle, '雨夜抉择线');

  await slash.executeTavernSlashScript('/summarize', host);
  assert.equal(summarized, true);
});

test('SillyTavern 1.19.1 十期 1：TTS 朗读模式过滤（跳过星号/仅台词/跳代码块）、ST 正则无损导出 JSON 与 Swipe 标星持久化', async () => {
  const voice = await load('../src/core/tavern/tavernVoice.ts');
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. TTS 朗读过滤
  const rawRp = '*她轻轻推开木门，抖落肩头积雪。*“你终于来了。”\n```json\n{"hp": 100}\n```\n*眼神微暖*「先喝口热茶吧。」';
  const allTts = voice.prepareTavernSpeechText(rawRp, { narrateMode: 'all', skipCodeblocks: true });
  assert.equal(allTts.includes('"hp"'), false, 'skipCodeblocks 默认应剥离代码块');
  assert.ok(allTts.includes('她轻轻推开木门') && allTts.includes('你终于来了'));

  const dialoguesOnly = voice.prepareTavernSpeechText(rawRp, { narrateMode: 'dialogues_only', skipCodeblocks: true });
  assert.equal(dialoguesOnly.includes('她轻轻推开木门'), false, 'dialogues_only 应跳过星号动作旁白');
  assert.ok(dialoguesOnly.includes('你终于来了') && dialoguesOnly.includes('先喝口热茶吧'));

  const quotedOnly = voice.prepareTavernSpeechText(rawRp, { narrateMode: 'quoted_only', skipCodeblocks: true });
  assert.equal(quotedOnly, '你终于来了。先喝口热茶吧。', 'quoted_only 应仅提取引号内台词');

  // 2. ST 正则 JSON 导出与回环导入
  const scripts = rx.importStRegexScripts([
    {
      scriptName: '去除冗余括号',
      findRegex: '/\\(OOC:.*?\\)/gi',
      replaceString: '',
      placement: [2],
      markdownOnly: true,
      substituteRegex: 1,
      minDepth: 1,
      maxDepth: 10,
    },
  ]);
  const exportedJson = rx.exportStRegexScriptsJson(scripts);
  const reimported = rx.importStRegexScripts(JSON.parse(exportedJson));
  assert.equal(reimported.length, 1);
  assert.equal(reimported[0].scriptName, '去除冗余括号');
  assert.equal(reimported[0].substituteRegex, 1);
  assert.equal(reimported[0].minDepth, 1);
  assert.equal(reimported[0].maxDepth, 10);

  // 3. TTS 配置归一化
  const cfg = gen.normalizeTavernGenerationConfig({
    ttsNarrateMode: 'quoted_only',
    ttsSkipCodeblocks: false,
  });
  assert.equal(cfg.ttsNarrateMode, 'quoted_only');
  assert.equal(cfg.ttsSkipCodeblocks, false);
});

test('SillyTavern 1.19.1 十期 2：STscript 运行时调参命令 /preset /temp /maxtokens /topp', async () => {
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  let activePreset = '默认预设';
  const params = { temperature: 0.8, maxTokens: 3000, topP: 0.9 };
  const notices = [];
  const host = {
    sessionKey: 's_r10',
    charName: '清寒',
    userName: '少侠',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (m) => notices.push(m),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    switchPreset: (q) => {
      if (!q) return `当前预设：${activePreset}`;
      activePreset = q;
      return `已切换并启用预设：${q}`;
    },
    updateGenerationParam: (p, v) => {
      if (v !== undefined) params[p] = v;
      return `${p}=${params[p]}`;
    },
  };

  const presetRes = await slash.executeTavernSlashScript('/preset Claude叙事', host);
  assert.equal(activePreset, 'Claude叙事');
  assert.ok(presetRes.pipe.includes('Claude叙事'));

  const pipeRes = await slash.executeTavernSlashScript('/temp 1.15 | /maxtokens 4096 | /topp 0.95', host);
  assert.equal(pipeRes.handled, true);
  assert.equal(params.temperature, 1.15);
  assert.equal(params.maxTokens, 4096);
  assert.equal(params.topP, 0.95);
});

test('SillyTavern 1.19.1 十一期 1：Quick Replies v2 导出回环、对话批量查找替换与全局续写/代写兜底配置', async () => {
  const qr = await load('../src/core/tavern/tavernQuickReplies.ts');
  const finder = await load('../src/core/tavern/messageFinder.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. Quick Replies Set 导出 ST v2 JSON 并无损回环导入
  const imported = qr.importSillyTavernQuickReplyJson({
    version: 2,
    name: '战斗系统指令集',
    qrList: [
      {
        label: '掷先攻',
        title: '战斗开始前投掷 d20',
        message: '/roll 1d20 | /setvar init={{pipe}}',
        preventAutoExecute: true,
        automationId: 'auto_init',
        executeOnStartup: true,
      },
      {
        label: '隐形状态结算',
        message: '/incvar turn 1',
        invisible: true,
        executeOnAi: true,
      },
    ],
  });
  assert.equal(imported.length, 1);
  const exportedJson = qr.exportSillyTavernQuickReplyJson(imported[0]);
  const parsedExport = JSON.parse(exportedJson);
  assert.equal(parsedExport.version, 2);
  assert.equal(parsedExport.name, '战斗系统指令集');
  assert.equal(parsedExport.qrList.length, 2);
  assert.equal(parsedExport.qrList[0].preventAutoExecute, true);
  assert.equal(parsedExport.qrList[1].preventAutoExecute, false);
  assert.equal(parsedExport.qrList[0].automationId, 'auto_init');
  assert.equal(parsedExport.qrList[1].isHidden, true);

  const roundtripped = qr.importSillyTavernQuickReplyJson(parsedExport);
  assert.equal(roundtripped.length, 1);
  assert.equal(roundtripped[0].items.length, 2);
  assert.equal(roundtripped[0].items[0].automationId, 'auto_init');
  assert.equal(roundtripped[0].items[0].executeOnStartup, true);
  assert.equal(roundtripped[0].items[0].preventAutoExecute, true);
  assert.equal(roundtripped[0].items[1].isHidden, true);
  assert.equal(roundtripped[0].items[1].preventAutoExecute, undefined);
  assert.equal(roundtripped[0].items[1].executeOnAi, true);

  // 2. 对话批量查找替换（支持 scope / caseSensitive / 同步 candidateReplies 且不篡改原数组）
  const originalMsgs = [
    { id: 'm1', role: 'user', content: 'Alice 走向酒馆，问 alice 喝什么。' },
    {
      id: 'm2',
      role: 'assistant',
      content: 'Alice 笑着给 Alice 倒了杯茶。',
      candidateReplies: ['旧候选 Alice', 'Alice 笑着给 Alice 倒了杯茶。'],
      activeCandidateIndex: 1,
    },
  ];
  const rAll = finder.replaceTextInTavernMessages(originalMsgs, 'alice', '清寒', {
    scope: 'all',
    caseSensitive: false,
  });
  assert.equal(rAll.matchedMessages, 2);
  assert.equal(rAll.totalReplacements, 4);
  assert.equal(rAll.nextMessages[0].content, '清寒 走向酒馆，问 清寒 喝什么。');
  assert.equal(rAll.nextMessages[1].content, '清寒 笑着给 清寒 倒了杯茶。');
  assert.equal(rAll.nextMessages[1].candidateReplies[1], '清寒 笑着给 清寒 倒了杯茶。');
  assert.equal(rAll.nextMessages[1].candidateReplies[0], '旧候选 Alice', '非当前候选不应被误改');
  assert.equal(originalMsgs[0].content, 'Alice 走向酒馆，问 alice 喝什么。', '原消息数组必须保持不可变');

  const rAssistantCase = finder.replaceTextInTavernMessages(originalMsgs, 'Alice', '妙烟', {
    scope: 'assistant',
    caseSensitive: true,
  });
  assert.equal(rAssistantCase.matchedMessages, 1);
  assert.equal(rAssistantCase.totalReplacements, 2);
  assert.equal(rAssistantCase.nextMessages[0].content, originalMsgs[0].content, 'scope=assistant 不应改用户消息');

  // 3. customContinuePrompt / customImpersonationPrompt 归一化与长度钳位
  const normGen = gen.normalizeTavernGenerationConfig({
    customContinuePrompt: '  紧接 {{char}} 末尾继续描写动作。  ',
    customImpersonationPrompt: 'A'.repeat(2000),
  });
  assert.equal(normGen.customContinuePrompt, '紧接 {{char}} 末尾继续描写动作。');
  assert.equal(normGen.customImpersonationPrompt.length, 1500);
});

test('SillyTavern 1.19.1 十一期 2：STscript /hide 与 /unhide 楼层区间语法（0-20 / 2..4）与单数回退', async () => {
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  const rangeCalls = [];
  const recentCalls = [];
  const host = {
    sessionKey: 's_r11',
    charName: '清寒',
    userName: '少侠',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: (count, hide) => recentCalls.push({ count, hide }),
    setHideRange: (start, end, hide) => rangeCalls.push({ start, end, hide }),
  };

  await slash.executeTavernSlashScript('/hide 0-20 | /unhide 2..4 | /hide 3', host);
  assert.deepEqual(rangeCalls, [
    { start: 0, end: 20, hide: true },
    { start: 2, end: 4, hide: false },
  ]);
  assert.deepEqual(recentCalls, [{ count: 3, hide: true }]);
});

test('SillyTavern 1.19.1 十二期 1：Markdown 输入快捷键切换与 Generation 十二期配置归一化', async () => {
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. 有选区包裹 & 再次触发取消包裹 & 尾随空格保持在符号外
  const wrapped = gen.toggleMarkdownSelection('hello world', 0, 5, '**');
  assert.equal(wrapped.value, '**hello** world');
  assert.equal(wrapped.selectionStart, 2);
  assert.equal(wrapped.selectionEnd, 7);

  const unwrapped = gen.toggleMarkdownSelection(wrapped.value, wrapped.selectionStart, wrapped.selectionEnd, '**');
  assert.equal(unwrapped.value, 'hello world');
  assert.equal(unwrapped.selectionStart, 0);
  assert.equal(unwrapped.selectionEnd, 5);

  const trailing = gen.toggleMarkdownSelection('hello world', 0, 6, '*');
  assert.equal(trailing.value, '*hello* world');
  assert.equal(trailing.selectionStart, 1);
  assert.equal(trailing.selectionEnd, 6);

  // 2. 光标在词中间自动扩展至空白边界并支持再次撤销
  const midWord = gen.toggleMarkdownSelection('say hello world', 6, 6, '*');
  assert.equal(midWord.value, 'say *hello* world');
  const midUndo = gen.toggleMarkdownSelection(midWord.value, midWord.selectionStart, midWord.selectionEnd, '*');
  assert.equal(midUndo.value, 'say hello world');

  // 3. 空位插入成对符号且光标落于中间
  const emptyWrap = gen.toggleMarkdownSelection('', 0, 0, '~~');
  assert.equal(emptyWrap.value, '~~~~');
  assert.equal(emptyWrap.selectionStart, 2);
  assert.equal(emptyWrap.selectionEnd, 2);

  // 4. Generation 十二期字段归一化
  const cfg = gen.normalizeTavernGenerationConfig({
    sendIfEmptyMode: 'continue',
    quickContinue: true,
    quickImpersonate: true,
    enableMdHotkeys: false,
    reasoningAutoExpand: true,
    showMessageTokenCount: false,
  });
  assert.equal(cfg.sendIfEmptyMode, 'continue');
  assert.equal(cfg.quickContinue, true);
  assert.equal(cfg.quickImpersonate, true);
  assert.equal(cfg.enableMdHotkeys, false);
  assert.equal(cfg.reasoningAutoExpand, true);
  assert.equal(cfg.showMessageTokenCount, false);
});

test('SillyTavern 1.19.1 十二期 2：STscript /count /copy /swipe /trimtokens /renamebranch 与补全目录', async () => {
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const mem = await load('../src/core/tavern/tavernMemory.ts');

  const copied = [];
  const swipes = [];
  let branchTitle = '主线';
  const host = {
    sessionKey: 's_r12',
    charName: '清寒',
    userName: '少侠',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    countChatTokens: () => 456,
    copyToClipboard: (txt) => { copied.push(txt); },
    swipeLastMessage: (t) => { swipes.push(t); return `swiped:${t}`; },
    renameActiveBranch: (t) => { branchTitle = t; return t; },
  };

  const countChat = await slash.executeTavernSlashScript('/count', host);
  assert.equal(countChat.pipe, '456');

  const countText = await slash.executeTavernSlashScript('/count 你好世界', host);
  assert.equal(Number(countText.pipe), mem.estimateTavernTokenCount('你好世界'));

  const longText = '酒馆窗外细雨绵绵，灯火摇曳。'.repeat(40);
  const trimmed = await slash.executeTavernSlashScript(`/pass ${longText} | /trimtokens 30 | /copy`, host);
  assert.ok(trimmed.pipe.length > 0 && trimmed.pipe.length < longText.length);
  assert.ok(mem.estimateTavernTokenCount(trimmed.pipe) <= 30, 'trimtokens 输出不得超过预算上限');
  assert.equal(copied[0], trimmed.pipe);

  await slash.executeTavernSlashScript('/swipe left | /swipe 3 | /renamebranch 决战前夜', host);
  assert.deepEqual(swipes, ['left', 3]);
  assert.equal(branchTitle, '决战前夜');

  // 自动补全目录应覆盖新命令
  const acCount = slash.getTavernInputAutocompleteSuggestions('/cou');
  assert.ok(acCount && acCount.items.some((it) => it.token === '/count'));
  const acTrim = slash.getTavernInputAutocompleteSuggestions('/trimt');
  assert.ok(acTrim && acTrim.items.some((it) => it.token === '/trimtokens'));
  const acRename = slash.getTavernInputAutocompleteSuggestions('/renameb');
  assert.ok(acRename && acRename.items.some((it) => it.token === '/renamebranch'));
});

test('SillyTavern 1.19.1 十三期 1：Macro Engine 2.0（{{.var}}/{{$global}} 简写、{{if}}...{{else}}...{{/if}}、{{time::UTC+N}}、{{addvar}} 字符串追加、多行注释与作用域 {{trim}}）', async () => {
  const macros = await load('../src/core/tavern/tavernMacros.ts');

  const vars = {
    mood: '开心',
    score: '10',
    tags: '剑修',
    hero: JSON.stringify({ hp: 88 }),
  };
  const globalVars = {
    worldEra: '天宝三年',
  };

  // 1. {{.var}} / {{$global}} 简写与嵌套点路径
  const shorthandOut = macros.expandTavernMacros(
    '年代={{$worldEra}}，心情={{.mood}}，HP={{.hero.hp}}',
    { char: '清寒', user: '少侠', variables: vars, globalVariables: globalVars },
  );
  assert.equal(shorthandOut, '年代=天宝三年，心情=开心，HP=88');

  // 2. ST 1.19 {{if condition}}...{{else}}...{{/if}}（支持 .var / $global / !取反 / 裸宏名 / 未命中分支不执行副作用）
  const condOut = macros.expandTavernMacros(
    [
      '{{if .mood}}心情好{{else}}心情差{{/if}}',
      '{{if !.missingFlag}}未设标记{{else}}{{setvar::score::999}}误入分支{{/if}}',
      '{{if description}}有设定：{{description}}{{/if}}',
      '{{if !personality}}无性格设定{{/if}}',
    ].join(' | '),
    {
      char: '清寒',
      user: '少侠',
      description: '冰系剑修',
      personality: '',
      variables: vars,
      globalVariables: globalVars,
    },
  );
  assert.equal(condOut, '心情好 | 未设标记 | 有设定：冰系剑修 | 无性格设定');
  assert.equal(vars.score, '10', '未命中的 {{else}} 分支内的 {{setvar}} 不得提前执行');

  // 3. {{addvar}} 数值累加 vs 字符串追加（对齐 ST variable-macros.js）
  macros.expandTavernMacros('{{addvar::score::5}}{{addvar::tags::-冷傲}}', {
    variables: vars,
    globalVariables: globalVars,
  });
  assert.equal(vars.score, '15');
  assert.equal(vars.tags, '剑修-冷傲');

  // 4. {{time::UTC+8}} 时区偏移、多行注释 {{//}}...{{///}} 与作用域 {{trim}}...{{/trim}}
  const fixedDate = new Date(Date.UTC(2026, 4, 1, 3, 5, 0)); // 03:05 UTC -> 11:05 UTC+8
  const utilOut = macros.expandTavernMacros(
    '{{//}}这段多行\n注释不会出现{{///}}时间={{time::UTC+8}}，内容={{trim}}  剑光如水  {{/trim}}',
    { date: fixedDate },
  );
  assert.equal(utilOut, '时间=11:05，内容=剑光如水');
});

test('SillyTavern 1.19.1 十三期 2：聊天文本文档附件（extensions/attachments）解析、截断与封装', async () => {
  const att = await load('../src/core/tavern/tavernTextAttachments.ts');

  assert.equal(att.isSupportedTavernTextAttachment({ name: 'lore.md', type: 'text/markdown' }), true);
  assert.equal(att.isSupportedTavernTextAttachment({ name: 'state.json', type: 'application/json' }), true);
  assert.equal(att.isSupportedTavernTextAttachment({ name: 'avatar.png', type: 'image/png' }), false);

  const doc1 = att.createTavernTextAttachment('设定集.md', '  # 门派设定\n青云门位于北境。  ');
  assert.ok(doc1);
  assert.equal(doc1.name, '设定集.md');
  assert.equal(doc1.content, '# 门派设定\n青云门位于北境。');
  assert.equal(doc1.truncated, undefined);

  const hugeDoc = att.createTavernTextAttachment('超长小说.txt', 'A'.repeat(30_000));
  assert.ok(hugeDoc);
  assert.equal(hugeDoc.charCount, att.MAX_TAVERN_TEXT_ATTACHMENT_CHARS);
  assert.equal(hugeDoc.truncated, true);

  const formatted = att.formatMessageWithTextAttachments('请参考这份设定：', [doc1]);
  assert.ok(formatted.includes('请参考这份设定：'));
  assert.ok(formatted.includes('<attached_file name="设定集.md">'));
  assert.ok(formatted.includes('# 门派设定\n青云门位于北境。'));
});

test('SillyTavern 1.19.1 十四期 1：连接方案 9 项高阶参数无损往返 + 联动破甲预设 (bind_preset_to_connection) + 辅助通道 excludeBodyParams', async () => {
  const storeMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
    clear: () => { storeMap.clear(); },
    key: (i) => Array.from(storeMap.keys())[i] ?? null,
    get length() { return storeMap.size; },
  };
  const conn = await load('../src/core/tavern/tavernConnectionProfiles.ts');
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');

  const jbCfg = jb.loadTavernJailbreakConfig();
  const targetPreset = jbCfg.presets[0];
  assert.ok(targetPreset);

  const richConfig = {
    provider: 'custom',
    protocol: 'anthropic',
    apiKey: 'sk-test-secret',
    baseUrl: 'https://api.example.com/v1',
    model: 'claude-3-7-sonnet',
    userName: '旅人',
    rememberApiKey: true,
    enablePromptCache: true,
    promptCacheTtl: '1h',
    enableWebSearch: true,
    enableLogprobs: true,
    enableToolCalling: true,
    excludeBodyParams: ['frequency_penalty', 'presence_penalty'],
    openRouterMiddleOut: 'on',
    openRouterProviders: ['Anthropic', 'Google'],
    openRouterQuantizations: ['bf16', 'fp8'],
    openRouterAllowFallbacks: false,
  };
  const profile = conn.createConnectionProfileFromConfig(richConfig, 'Claude 主力', undefined, targetPreset.id);
  assert.ok(profile);
  assert.equal(profile.promptCacheTtl, '1h');
  assert.equal(profile.enableWebSearch, true);
  assert.equal(profile.enableLogprobs, true);
  assert.equal(profile.enableToolCalling, true);
  assert.deepEqual(profile.excludeBodyParams, ['frequency_penalty', 'presence_penalty']);
  assert.equal(profile.openRouterMiddleOut, 'on');
  assert.deepEqual(profile.openRouterProviders, ['Anthropic', 'Google']);
  assert.deepEqual(profile.openRouterQuantizations, ['bf16', 'fp8']);
  assert.equal(profile.openRouterAllowFallbacks, false);
  assert.equal(profile.boundPresetId, targetPreset.id);

  const restored = conn.applyConnectionProfileToConfig(profile);
  assert.equal(restored.promptCacheTtl, '1h');
  assert.deepEqual(restored.excludeBodyParams, ['frequency_penalty', 'presence_penalty']);
  assert.equal(restored.openRouterAllowFallbacks, false);
  assert.deepEqual(restored.openRouterProviders, ['Anthropic', 'Google']);

  const aux = conn.buildTavernAuxiliaryLlmGenerationOptions(restored);
  assert.deepEqual(aux?.excludeBodyParams, ['frequency_penalty', 'presence_penalty']);

  const activatedName = conn.activateConnectionProfileBoundPreset(profile);
  assert.equal(activatedName, targetPreset.name);
  assert.equal(jb.loadTavernJailbreakConfig().activePresetId, targetPreset.id);
  assert.equal(jb.loadTavernJailbreakConfig().enabled, true);
});

test('SillyTavern 1.19.1 十四期 2：角色卡一键转玩家人设 ({{char}}↔{{user}} 互换)、群聊 Auto-Mode 延迟、Autocomplete 2.0、新斜杠命令与独立 HTML 导出', async () => {
  const persona = await load('../src/core/tavern/tavernPlayerPresets.ts');
  const group = await load('../src/core/tavern/tavernGroupChat.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const jsonl = await load('../src/core/tavern/tavernJsonl.ts');

  // 1. convertCharacterToPersona 无双替换互换宏
  const converted = persona.buildPersonaPresetFromCard({
    name: '虞清寒',
    nickname: '清寒',
    tag: '仙侠',
    description: '{{char}}总是默默保护着{{user}}。',
    personality: '{{char}}外冷内热，对{{user}}偏心。',
  });
  assert.equal(converted.name, '清寒');
  assert.ok(converted.prompt.includes('{{user}}总是默默保护着{{char}}。'));
  assert.ok(converted.prompt.includes('{{user}}外冷内热，对{{char}}偏心。'));

  // 2. Group Auto-Mode 间隔边界归一化
  assert.equal(group.normalizeTavernGroupChatSettings({ autoModeDelaySec: 1 }).autoModeDelaySec, 3);
  assert.equal(group.normalizeTavernGroupChatSettings({ autoModeDelaySec: 120 }).autoModeDelaySec, 60);
  assert.equal(group.normalizeTavernGroupChatSettings({}).autoModeDelaySec, 6);

  // 3. 光标感知 + 实时变量/Outlet 宏补全
  const midInput = '查看当前状态 {{.h 之后的尾巴';
  const cursorPos = '查看当前状态 {{.h'.length;
  const ac = slash.getTavernInputAutocompleteSuggestions(midInput, {
    cursorPos,
    chatVariableKeys: ['hp', 'mood'],
    globalVariableKeys: ['era'],
    outletNames: ['HUD'],
  });
  assert.ok(ac);
  assert.equal(ac.replaceEnd, cursorPos);
  assert.ok(ac.items.some((it) => it.token === '{{.hp}}'));
  const applied = `${midInput.slice(0, ac.replaceStart)}${ac.items[0].insertText}${midInput.slice(ac.replaceEnd)}`;
  assert.ok(applied.endsWith(' 之后的尾巴'), '光标中间补全不得截断光标后的正文');

  const outletAc = slash.getTavernInputAutocompleteSuggestions('{{outlet', {
    outletNames: ['HUD'],
  });
  assert.ok(outletAc?.items.some((it) => it.token === '{{outlet::HUD}}'));

  // 4. 新 STscript 命令 /profile /context /persona /world
  const calls = [];
  const host = {
    getVariables: () => ({}),
    setVariable: () => {},
    getMacroContext: () => ({ char: '清寒', user: '旅人' }),
    notice: (m) => calls.push(`notice:${m}`),
    insertSystemNote: () => {},
    sendMessage: () => {},
    continueLast: () => {},
    impersonate: () => {},
    setHideRecent: () => {},
    switchConnectionProfile: (q) => `profile:${q}`,
    configureCardContext: (s) => `context:${s}`,
    switchPersona: (q) => `persona:${q}`,
    toggleWorldbook: (q) => `world:${q}`,
  };
  assert.equal((await slash.executeTavernSlashScript('/context 256k', host)).pipe, 'context:256k');
  assert.equal((await slash.executeTavernSlashScript('/profile Claude', host)).pipe, 'profile:Claude');
  assert.equal((await slash.executeTavernSlashScript('/persona 旅人', host)).pipe, 'persona:旅人');
  assert.equal((await slash.executeTavernSlashScript('/world 设定集', host)).pipe, 'world:设定集');

  // 5. 独立 HTML 故事导出（防 XSS + 跳过 hiddenFromAi）
  const html = jsonl.exportTavernChatAsStory(
    { id: 'c1', name: '清寒', nickname: '清寒' },
    '旅人',
    [
      { role: 'user', content: '你好 <script>alert(1)</script>', timestamp: 1700000000000 },
      { role: 'assistant', content: '隐藏消息不应导出', hiddenFromAi: true, timestamp: 1700000001000 },
      { role: 'assistant', content: '剑光映雪。\n\n请随我来。', timestamp: 1700000002000 },
    ],
    'html',
  );
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(!html.includes('<script>alert(1)</script>'), 'HTML 导出必须转义脚本标签防止 XSS');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('隐藏消息不应导出'), '对 AI 隐藏的楼层不应混入故事导出');
  assert.ok(html.includes('剑光映雪。'));
});

test('SillyTavern 1.19.1 十五期 1：单聊无损升群聊 (convertSoloToGroupChat)、/togroup、多候选 n / 代写预填 / 首屏截断配置归一化', async () => {
  const gen = await load('../src/core/tavern/tavernGeneration.ts');
  const group = await load('../src/core/tavern/tavernGroupChat.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  // 1. upgradeSoloMessagesForGroup 仅给缺失 speakerCardId 的旧助手消息补齐原主角色归属
  const soloMsgs = [
    { id: 'm1', role: 'assistant', content: '旧开场白' },
    { id: 'm2', role: 'user', content: '你好' },
    { id: 'm3', role: 'assistant', content: '已有归属', speakerCardId: 'other_card' },
  ];
  const upgraded = group.upgradeSoloMessagesForGroup(soloMsgs, 'host_card');
  assert.equal(upgraded.upgradedCount, 1);
  assert.equal(upgraded.messages[0].speakerCardId, 'host_card');
  assert.equal(upgraded.messages[1].speakerCardId, undefined);
  assert.equal(upgraded.messages[2].speakerCardId, 'other_card');

  // 2. GenerationConfig 十五期字段归一化
  const cfg = gen.normalizeTavernGenerationConfig({
    candidateCount: 9,
    assistantImpersonationPrefill: '*我轻轻推开门说道：“',
    chatDisplayTruncation: 120,
  });
  assert.equal(cfg.candidateCount, 4, 'candidateCount 应被安全限制在 1..4');
  assert.equal(cfg.assistantImpersonationPrefill, '*我轻轻推开门说道：“');
  assert.equal(cfg.chatDisplayTruncation, 120);

  const cfgDefault = gen.normalizeTavernGenerationConfig({
    candidateCount: 1,
    chatDisplayTruncation: 5,
  });
  assert.equal(cfgDefault.candidateCount, undefined);
  assert.equal(cfgDefault.chatDisplayTruncation, 20, 'chatDisplayTruncation 最小 20 层');

  // 3. /togroup 斜杠命令
  const host = {
    getVariables: () => ({}),
    setVariable: () => {},
    getMacroContext: () => ({ char: '清寒', user: '旅人' }),
    notice: () => {},
    insertSystemNote: () => {},
    sendMessage: () => {},
    continueLast: () => {},
    impersonate: () => {},
    setHideRecent: () => {},
    convertToGroup: (q) => `togroup:${q}`,
  };
  assert.equal((await slash.executeTavernSlashScript('/togroup 顾绮,唐映雪', host)).pipe, 'togroup:顾绮,唐映雪');
});

test('SillyTavern 1.19.1 十五期 2：世界书导入冲突分析与三种解决策略 (world_import_dialog) + 词条批量查找替换', async () => {
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');

  const existingBook = wb.importTavernWorldbooks({
    name: '修仙设定集',
    entries: [
      { uid: 0, comment: '门派', key: ['青云门'], content: '旧青云门位于北境。' },
      { uid: 1, comment: '灵石', key: ['灵石'], content: '灵石是修行货币。' },
    ],
  })[0];
  existingBook.boundCardIds = ['card_host'];

  const incomingSame = wb.importTavernWorldbooks({
    name: '修仙设定集',
    entries: [
      { uid: 0, comment: '门派', key: ['青云门'], content: '新青云门位于东海之滨。' },
      { uid: 2, comment: '丹药', key: ['筑基丹'], content: '突破筑基期必备。' },
    ],
  })[0];
  const incomingFresh = wb.importTavernWorldbooks({
    name: '全新番外书',
    entries: [{ uid: 0, comment: '番外', key: ['番外'], content: '番外设定。' }],
  })[0];

  // 1. 冲突检测
  const analysis = wb.analyzeWorldbookImportConflicts([existingBook], [incomingSame, incomingFresh]);
  assert.equal(analysis.conflicts.length, 1);
  assert.equal(analysis.conflicts[0].name, '修仙设定集');
  assert.equal(analysis.conflicts[0].existingEntryCount, 2);
  assert.equal(analysis.conflicts[0].incomingEntryCount, 2);
  assert.equal(analysis.freshBooks.length, 1);

  // 2. merge_entries：更新同名条目 + 追加新条目 + 保留原书 ID 与绑定角色
  const merged = wb.applyWorldbookImportWithStrategy([existingBook], [incomingSame], 'merge_entries');
  assert.equal(merged.books.length, 1);
  assert.equal(merged.books[0].id, existingBook.id);
  assert.deepEqual(merged.books[0].boundCardIds, ['card_host']);
  assert.equal(merged.books[0].entries.length, 3);
  assert.ok(merged.books[0].entries.find((e) => e.name === '门派')?.content.includes('东海之滨'));
  assert.ok(merged.books[0].entries.some((e) => e.name === '灵石'));
  assert.ok(merged.books[0].entries.some((e) => e.name === '丹药'));

  // 3. overwrite：替换全部条目但保留原书 ID 与角色绑定
  const overwritten = wb.applyWorldbookImportWithStrategy([existingBook], [incomingSame], 'overwrite');
  assert.equal(overwritten.books.length, 1);
  assert.equal(overwritten.books[0].id, existingBook.id);
  assert.deepEqual(overwritten.books[0].boundCardIds, ['card_host']);
  assert.equal(overwritten.books[0].entries.length, 2);
  assert.ok(!overwritten.books[0].entries.some((e) => e.name === '灵石'));

  // 4. keep_both：保留原书并重命名新导入书
  const both = wb.applyWorldbookImportWithStrategy([existingBook], [incomingSame], 'keep_both');
  assert.equal(both.books.length, 2);
  assert.ok(both.books.some((b) => b.name.includes('(导入)')));

  // 5. 词条批量查找替换（支持正文/关键词/正则捕获组 + 非法正则保护）
  const replaced = wb.batchReplaceWorldbookEntries(merged.books[0], {
    find: '青云门',
    replace: '苍玄宗',
    scope: 'all',
  });
  assert.equal(replaced.error, undefined);
  assert.equal(replaced.matchedEntries, 1);
  assert.equal(replaced.replacementCount, 2); // 1 处关键词 + 1 处正文
  assert.ok(replaced.book.entries[0].keywords.includes('苍玄宗'));
  assert.ok(replaced.book.entries[0].content.includes('苍玄宗'));

  const regexReplaced = wb.batchReplaceWorldbookEntries(replaced.book, {
    find: '(筑基)丹',
    replace: '$1灵丹',
    useRegex: true,
    scope: 'keywords',
  });
  assert.equal(regexReplaced.replacementCount, 1);
  assert.ok(regexReplaced.book.entries.find((e) => e.name === '丹药')?.keywords.includes('筑基灵丹'));

  const badRegex = wb.batchReplaceWorldbookEntries(replaced.book, {
    find: '[unclosed',
    replace: 'x',
    useRegex: true,
  });
  assert.ok(Boolean(badRegex.error), '非法正则应安全返回错误而非崩溃');
});

test('SillyTavern 1.19.1 十六期 1：上下文连续裁剪修复（防时间线空洞）、作者注释突破 500 条限制、全局世界书预算封顶与单卡内置正则静音', async () => {
  const ctxMod = await load('../src/core/tavern/tavernContext.ts');
  const anMod = await load('../src/core/tavern/tavernAuthorNote.ts');
  const wbMod = await load('../src/core/tavern/tavernWorldbooks.ts');
  const rxMod = await load('../src/core/tavern/tavernRegexScripts.ts');
  const genMod = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. 严格连续裁剪：遇到超预算的中间长消息时必须立即停止，绝不跳过去塞更早的短消息制造断片空洞
  const msgs = [
    { role: 'user', content: '很早的短消息1' },
    { role: 'assistant', content: '很早的短消息2' },
    { role: 'user', content: '超长阻断消息：' + '这是一段极长的剧情正文。'.repeat(600) },
    { role: 'assistant', content: '最近回复A' },
    { role: 'user', content: '最新输入B' },
  ];
  const windowed = ctxMod.buildTavernContextWindow({
    messages: msgs,
    systemPrompt: '系统设定',
    generation: { contextWindowTokens: 4_096, maxTokens: 1_024, historyMessages: 50 },
    runtimeReserveTokens: 256,
  });
  const contents = windowed.messages.map((m) => m.content);
  assert.ok(contents.includes('最新输入B'));
  assert.ok(contents.includes('最近回复A'));
  assert.equal(contents.includes('很早的短消息1'), false, '遇到超预算长消息后不应跨过去塞入更早短消息导致时间线空洞');
  assert.equal(contents.includes('很早的短消息2'), false, '遇到超预算长消息后不应跨过去塞入更早短消息导致时间线空洞');

  // 2. Author's Note 支持 >500 条历史窗口（对齐 512K/1M 上下文）
  const longHistory = Array.from({ length: 650 }, (_, i) => ({
    id: `m_${i}`,
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `消息 ${i}`,
  }));
  const injectedAn = anMod.injectTavernAuthorNote(
    longHistory,
    { enabled: true, note: '保持悬疑氛围', insertionDepth: 2, frequency: 1 },
    800,
  );
  assert.equal(injectedAn.length, 651);
  assert.ok(injectedAn[injectedAn.length - 3].content.includes('保持悬疑氛围'));

  // 3. 多世界书全局总预算封顶 (world_info_budget_cap) + ignoreBudget 保护
  assert.equal(genMod.normalizeTavernGenerationConfig({ worldbookGlobalTokenCap: 2048 }).worldbookGlobalTokenCap, 2048);
  const books = wbMod.importTavernWorldbooks({
    worldbooks: [
      {
        id: 'wb1',
        name: '世界书甲',
        enabled: true,
        scanDepth: 4,
        tokenBudget: 4096,
        entries: [
          { id: 'e1', name: '条目甲1', keywords: ['触发'], content: '甲'.repeat(1600), enabled: true, priority: 100 },
          { id: 'e2', name: '条目甲2', keywords: ['触发'], content: '乙'.repeat(1600), enabled: true, priority: 50 },
        ],
      },
      {
        id: 'wb2',
        name: '世界书乙',
        enabled: true,
        scanDepth: 4,
        tokenBudget: 4096,
        entries: [
          { id: 'e3', name: '普通超标条目', keywords: ['触发'], content: '丙'.repeat(1600), enabled: true, priority: 10 },
          { id: 'e4', name: '免预算核心', keywords: ['触发'], content: '核心规则必留', enabled: true, priority: 5, ignoreBudget: true },
        ],
      },
    ],
  });
  const capped = wbMod.buildTavernWorldbookInjection(books, [{ role: 'user', content: '触发' }], undefined, {
    globalTokenCap: 512, // 512 * 4 = 2048 chars 全局封顶
  });
  assert.ok(capped.afterCharContext.includes('条目甲1'));
  assert.ok(capped.afterCharContext.includes('核心规则必留'), 'ignoreBudget 条目必须绕过全局封顶保持注入');
  assert.ok(capped.droppedMatches.some((d) => d.entryName === '普通超标条目' && d.reason === 'total_limit'));

  // 4. 单卡内置正则静音开关 (isCardScopedRegexMuted / setCardScopedRegexMuted)
  const storeMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
    clear: () => { storeMap.clear(); },
    key: (i) => Array.from(storeMap.keys())[i] ?? null,
    get length() { return storeMap.size; },
  };
  assert.equal(rxMod.isCardScopedRegexMuted('card_a'), false);
  rxMod.setCardScopedRegexMuted('card_a', true);
  assert.equal(rxMod.isCardScopedRegexMuted('card_a'), true);
  assert.equal(rxMod.isCardScopedRegexMuted('card_b'), false);
  rxMod.setCardScopedRegexMuted('card_a', false);
  assert.equal(rxMod.isCardScopedRegexMuted('card_a'), false);
});

test('SillyTavern 1.19.1 十六期 2：全局标签重命名/合并/删除 (tags.js) 与 7 个高频剧情斜杠命令 (/ask /sendas /comment /go /regen /bubble /flat)', async () => {
  const { renameOrMergeTavernCardTag } = await load('../src/core/tavern/tavernData.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  // 1. 标签重命名/合并去重 + 全局删除
  const cards = [
    { id: 'c1', name: '甲', tag: '纯爱向 / 仙侠', tags: ['纯爱向', '仙侠'] },
    { id: 'c2', name: '乙', tag: '纯爱 / 纯爱向', tags: ['纯爱', '纯爱向'] },
    { id: 'c3', name: '丙', tag: '科幻', tags: ['科幻'] },
  ];
  const merged = renameOrMergeTavernCardTag(cards, '纯爱向', '纯爱');
  assert.equal(merged.affectedCount, 2);
  assert.deepEqual(merged.cards[0].tags, ['纯爱', '仙侠']);
  assert.deepEqual(merged.cards[1].tags, ['纯爱'], '合并同名标签后应自动去重');
  assert.deepEqual(merged.cards[2].tags, ['科幻']);

  const deleted = renameOrMergeTavernCardTag(merged.cards, '纯爱', '');
  assert.equal(deleted.affectedCount, 2);
  assert.deepEqual(deleted.cards[0].tags, ['仙侠']);
  assert.deepEqual(deleted.cards[1].tags, []);
  assert.equal(deleted.cards[1].tag, '自定义');

  // 2. 7 个高频 ST 1.19.1 斜杠命令
  const log = [];
  const host = {
    getVariables: () => ({}),
    setVariable: () => {},
    getMacroContext: () => ({ char: '清寒', user: '旅人' }),
    notice: () => {},
    insertSystemNote: () => {},
    sendMessage: () => {},
    continueLast: () => {},
    impersonate: () => {},
    setHideRecent: () => {},
    askGuestCharacter: async (name, prompt) => { log.push(`ask:${name}:${prompt}`); return `ok:${name}`; },
    sendAsCharacter: (name, body) => { log.push(`sendas:${name}:${body}`); return 'sent'; },
    insertComment: (text) => { log.push(`comment:${text}`); },
    switchToCharacter: (q) => { log.push(`go:${q}`); return `switched:${q}`; },
    regenerateLast: async () => { log.push('regen'); },
    setChatDisplayMode: (mode) => { log.push(`mode:${mode}`); return mode; },
  };
  await slash.executeTavernSlashScript('/ask 顾绮 进来打个招呼', host);
  await slash.executeTavernSlashScript('/sendas name="路人甲" 前方山路塌方了！', host);
  await slash.executeTavernSlashScript('/comment 这里埋一个伏笔', host);
  await slash.executeTavernSlashScript('/go 唐映雪', host);
  await slash.executeTavernSlashScript('/regen', host);
  await slash.executeTavernSlashScript('/flat', host);
  await slash.executeTavernSlashScript('/bubble', host);

  assert.deepEqual(log, [
    'ask:顾绮:进来打个招呼',
    'sendas:路人甲:前方山路塌方了！',
    'comment:这里埋一个伏笔',
    'go:唐映雪',
    'regen',
    'mode:document',
    'mode:bubbles',
  ]);
});

test('SillyTavern 1.19.1 十七期 1：语义向量分块/阈值/保护窗口 (extensions/vectors) 与 AI 情绪立绘分类器 (extensions/expressions)', async () => {
  const vec = await load('../src/core/tavern/tavernVectorMemory.ts');
  const emo = await load('../src/core/tavern/tavernEmotions.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. 向量精细配置归一化
  const vCfg = vec.normalizeTavernVectorConfig({
    enabled: true,
    chunkSize: 300,
    chunkOverlap: 15,
    protectRecent: 10,
    queryMessages: 4,
    includeWorldInfo: true,
    minScore: 0.2,
  });
  assert.equal(vCfg.chunkSize, 300);
  assert.equal(vCfg.chunkOverlap, 15);
  assert.equal(vCfg.protectRecent, 10);
  assert.equal(vCfg.queryMessages, 4);
  assert.equal(vCfg.includeWorldInfo, true);
  assert.equal(vCfg.minScore, 0.2);

  // 2. 长消息递归分块（保留段落/句尾边界 + 重叠）
  const longProse = Array.from({ length: 12 }, (_, i) => `第${i + 1}段剧情：我们在北城古塔下发现了青铜钥匙，上面刻着古老符文。`).join('\n');
  const chunks = vec.splitTextIntoVectorChunks(longProse, 200, 15);
  assert.ok(chunks.length >= 2, '超过 chunkSize 的长剧情应被切分为多个语义块');
  assert.ok(chunks.every((c) => c.length <= 200));
  assert.deepEqual(vec.splitTextIntoVectorChunks(longProse, 0), [longProse], 'chunkSize=0 时整条不切分');

  // 3. AI 情绪立绘分类器 + 默认兜底表情
  assert.equal(emo.deduceTavernEmotion({ text: '风吹过窗棂。', fallbackEmotion: 'smile' }).emotion, 'smile');
  const prompt = emo.buildLlmEmotionClassifyPrompt('她垂眸不语，指尖却微颤。', ['neutral', 'blush', 'sad']);
  assert.ok(prompt.systemPrompt.includes('neutral, blush, sad'));
  assert.equal(emo.parseLlmEmotionLabel('  "joy"! ', ['neutral', 'smile', 'sad']), 'smile');
  assert.equal(emo.parseLlmEmotionLabel('<think>思考</think>害羞', ['neutral', 'blush', 'sad']), 'blush');
  assert.equal(emo.parseLlmEmotionLabel('angry', ['neutral', 'smile']), null, '不在角色已上传差分集合内的标签应被安全忽略');

  const gCfg = gen.normalizeTavernGenerationConfig({ emotionClassifierMode: 'llm', fallbackEmotion: 'smug' });
  assert.equal(gCfg.emotionClassifierMode, 'llm');
  assert.equal(gCfg.fallbackEmotion, 'smug');
});

test('SillyTavern 1.19.1 十七期 2：Quick Reply 二级嵌套子菜单 (contextList) 往返与 /delname 按名删楼', async () => {
  const qr = await load('../src/core/tavern/tavernQuickReplies.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  // 1. ST v2 contextList 导入与导出无损往返（纯折叠文件夹型父按钮可省略顶层 message）
  const sets = qr.importSillyTavernQuickReplyJson({
    name: '战斗宏合集',
    qrList: [
      {
        label: '⚔️ 战斗动作',
        message: '',
        contextList: [
          { label: '拔剑攻击', message: '/roll 1d20 | /send 拔剑斩击({{pipe}})' },
          { label: '防御格挡', message: '/send 举盾格挡', preventAutoExecute: true },
        ],
      },
    ],
  });
  assert.equal(sets.length, 1);
  assert.equal(sets[0].items.length, 1);
  assert.equal(sets[0].items[0].children?.length, 2);
  assert.equal(sets[0].items[0].children?.[1].preventAutoExecute, true);

  const exported = JSON.parse(qr.exportSillyTavernQuickReplyJson(sets[0]));
  assert.equal(exported.qrList[0].contextList.length, 2);
  assert.equal(exported.qrList[0].contextList[0].label, '拔剑攻击');

  // 2. /delname 命令调用
  const deletedTargets = [];
  const host = {
    getVariables: () => ({}),
    setVariable: () => {},
    getMacroContext: () => ({ char: '清寒', user: '旅人' }),
    notice: () => {},
    insertSystemNote: () => {},
    sendMessage: () => {},
    continueLast: () => {},
    impersonate: () => {},
    setHideRecent: () => {},
    deleteMessagesByName: (name) => { deletedTargets.push(name); return `deleted:${name}`; },
  };
  const res = await slash.executeTavernSlashScript('/delname 顾绮', host);
  assert.equal(res.pipe, 'deleted:顾绮');
  assert.deepEqual(deletedTargets, ['顾绮']);
});


test('SillyTavern 1.19.1 十八期：记忆锁定/字数总结/摘要扫世界书、群聊 APPEND_DISABLED/排序、runOnEdit、verbosity/识图分辨率与 /delswipe|/checkpoint|/backtomain|/bg', async () => {
  const mem = await load('../src/core/tavern/tavernMemory.ts');
  const grp = await load('../src/core/tavern/tavernGroupChat.ts');
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');
  const prof = await load('../src/core/tavern/tavernConnectionProfiles.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  // 1. 记忆：memoryFrozen / promptForceWords / scanSummaryForWorldInfo / skipWorldInfoAndNoteInSummary
  const memState = mem.normalizeTavernMemoryState({
    enabled: true,
    autoSummarize: true,
    autoEveryMessages: 12,
    memoryFrozen: true,
    scanSummaryForWorldInfo: true,
    skipWorldInfoAndNoteInSummary: true,
    promptForceWords: 600,
    summary: '旧摘要',
  });
  assert.equal(memState.memoryFrozen, true);
  assert.equal(memState.scanSummaryForWorldInfo, true);
  assert.equal(memState.promptForceWords, 600);
  const longMsgs = [
    { id: 'm1', role: 'user', content: '甲'.repeat(400) },
    { id: 'm2', role: 'assistant', content: '乙'.repeat(400) },
  ];
  assert.equal(mem.shouldAutoSummarizeTavernMemory(longMsgs, memState), false, '锁定摘要后不应自动总结');
  assert.equal(mem.applyTavernMemorySummary(memState, '覆盖内容', 'm2').summary, '旧摘要', '锁定摘要后普通更新不得覆写');
  assert.equal(mem.applyTavernMemorySummary(memState, '强制覆盖', 'm2', undefined, Date.now(), { force: true }).summary, '强制覆盖');
  const unfrozenState = { ...memState, memoryFrozen: false };
  assert.equal(mem.shouldAutoSummarizeTavernMemory(longMsgs, unfrozenState), true, '超过 promptForceWords 阈值应自动触发总结');

  // 2. 群聊：append_disabled + joinPrefix/joinSuffix + groupScenario + reorderGroupParticipants
  const c1 = { id: 'a', name: '清寒', description: '冷冽剑修', personality: '沉静' };
  const c2 = { id: 'b', name: '顾绮', description: '红衣魅影', personality: '慵懒' };
  const c3 = { id: 'c', name: '林月', description: '药师少女', personality: '温柔' };
  const appendCtx = grp.buildGroupAppendContext({
    speaker: c1,
    participants: [c1, c2, c3],
    mutedIds: ['b'],
    generationMode: 'append_disabled',
    joinPrefix: '--- {{char}} ---\n',
    joinSuffix: '\n=== END ===',
    groupScenario: '深夜雨中的破庙，三人暂避风雪。',
  });
  assert.ok(appendCtx.includes('深夜雨中的破庙'), '群聊公共场景应注入');
  assert.ok(appendCtx.includes('顾绮（当前禁言/暂未发言但在场）'), 'append_disabled 应保留禁言成员但在场提示');
  assert.ok(appendCtx.includes('--- 顾绮 ---'), 'joinPrefix 应展开 {{char}}');
  assert.ok(appendCtx.includes('=== END ==='), 'joinSuffix 应拼接');
  assert.deepEqual(grp.reorderGroupParticipants(['a', 'b', 'c'], 'c', 'up'), ['a', 'c', 'b']);
  assert.deepEqual(grp.reorderGroupParticipants(['a', 'b', 'c'], 'a', 'down'), ['b', 'a', 'c']);

  // 3. ST 正则 runOnEdit（isEdit: true 仅执行勾选了 runOnEdit 的脚本）
  const scripts = [
    rx.normalizeStRegexScript({ id: 's1', scriptName: '常规', findRegex: '/foo/g', replaceString: 'BAR', placement: [2], runOnEdit: false }),
    rx.normalizeStRegexScript({ id: 's2', scriptName: '编辑生效', findRegex: '/baz/g', replaceString: 'QUX', placement: [2], runOnEdit: true }),
  ];
  const editedOut = rx.applyStRegexScripts('foo baz', scripts, { placement: 'ai_output', mode: 'display', isEdit: true });
  assert.equal(editedOut, 'foo QUX');

  // 4. 连接方案往返保留 verbosity 与 requestImageResolution
  const normalizedProfile = prof.normalizeConnectionProfile({
    id: 'p18',
    name: 'GPT5 Vision',
    provider: 'custom',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5',
    verbosity: 'low',
    requestImageResolution: 'low',
  });
  assert.equal(normalizedProfile?.verbosity, 'low');
  assert.equal(normalizedProfile?.requestImageResolution, 'low');
  const appliedCfg = prof.applyConnectionProfileToConfig(normalizedProfile);
  assert.equal(appliedCfg.verbosity, 'low');
  assert.equal(appliedCfg.requestImageResolution, 'low');

  // 5. 斜杠命令 /delswipe /checkpoint /backtomain /bg
  const calls = [];
  const host = {
    getVariables: () => ({}),
    setVariable: () => {},
    getMacroContext: () => ({ char: '清寒', user: '旅人' }),
    notice: () => {},
    insertSystemNote: () => {},
    sendMessage: () => {},
    continueLast: () => {},
    impersonate: () => {},
    setHideRecent: () => {},
    deleteCurrentSwipe: () => { calls.push('delswipe'); return 'ok:delswipe'; },
    createCheckpoint: (title) => { calls.push(`cp:${title || ''}`); return `ok:cp:${title || ''}`; },
    backToMainChat: () => { calls.push('back'); return 'ok:back'; },
    setCardBackground: (u) => { calls.push(`bg:${u}`); return `ok:bg:${u}`; },
  };
  await slash.executeTavernSlashScript('/delswipe', host);
  await slash.executeTavernSlashScript('/checkpoint 雨夜分歧点', host);
  await slash.executeTavernSlashScript('/backtomain', host);
  await slash.executeTavernSlashScript('/bg https://example.com/scene.jpg', host);
  assert.deepEqual(calls, ['delswipe', 'cp:雨夜分歧点', 'back', 'bg:https://example.com/scene.jpg']);
});

test('SillyTavern 1.19.1 十九期：Data Bank 混合语义向量 RAG、世界书实时触发模拟器、思考过程译文持久化与 Hotswap 配置', async () => {
  const db = await load('../src/core/tavern/tavernDataBank.ts');
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const tr = await load('../src/core/tavern/tavernTranslator.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');
  const data = await load('../src/core/tavern/tavernData.ts');

  // 1. Data Bank 混合语义向量 RAG（无字面重合时靠语义向量召回）
  const doc = db.createTavernDataBankDoc('星海编年史', '苍穹议会位于悬浮岛核心，执政官掌管跃迁信标钥匙。\n\n黑市酒馆藏在地下三层，专门交易古代遗物。');
  assert.ok(doc);
  const hybridHits = await db.queryTavernDataBankHybridAsync('去哪里找跃迁传送装置？', undefined, {
    docsOverride: [doc],
    topK: 2,
    minScore: 0.3,
    embedder: async (texts) => texts.map((t, idx) => (idx === 0 || t.includes('跃迁信标') ? [1, 0, 0] : [0, 1, 0])),
  });
  assert.ok(hybridHits.length >= 1);
  assert.ok(hybridHits[0].text.includes('跃迁信标'));
  assert.ok(hybridHits[0].matchType === 'vector' || hybridHits[0].matchType === 'hybrid');

  // 2. 世界书只读触发模拟器（不污染全局定时状态）
  const testBook = wb.normalizeTavernWorldbook({
    id: 'wb_sim',
    name: '模拟书',
    enabled: true,
    tokenBudget: 80,
    entries: [
      { id: 'e1', name: '常驻背景', keywords: [], constant: true, content: '这是一条常驻世界背景。', enabled: true, order: 100 },
      { id: 'e2', name: '霜雪剑', keywords: ['霜雪剑'], content: '霜雪剑乃昆仑神兵，出鞘寒气逼人。', enabled: true, order: 90, sticky: 3 },
      { id: 'e3', name: '未命中条目', keywords: ['火山'], content: '火山喷发', enabled: true, order: 80 },
    ],
  });
  const simReport = wb.simulateTavernWorldbooks([testBook], '她拔出了腰间的霜雪剑。');
  assert.equal(simReport.totalBooksScanned, 1);
  assert.equal(simReport.totalEnabledEntries, 3);
  assert.equal(simReport.injected.length, 2);
  assert.ok(simReport.injected.some((h) => h.entryId === 'e1' && h.constant === true));
  assert.ok(simReport.injected.some((h) => h.entryId === 'e2' && h.matchedKeyword === '霜雪剑'));
  assert.ok(simReport.totalEstimatedTokens > 0);

  // 3. 翻译配置 translateReasoning + 思考译文构建与消息持久化
  const trCfg = tr.normalizeTavernTranslationConfig({ enabled: true, translateReasoning: true });
  assert.equal(trCfg.translateReasoning, true);
  const thPrompt = tr.buildTavernThinkingTranslationPrompt('Step 1: analyze emotion', 'zh-CN');
  assert.ok(thPrompt.userPrompt.includes('Step 1'));

  const normMsgs = data.normalizeTavernMessages([
    { id: 'a1', role: 'assistant', content: 'Hello', thinking: 'Reasoning...', translatedContent: '你好', translatedThinking: '推理中……' },
  ]);
  assert.equal(normMsgs[0].translatedThinking, '推理中……');

  // 4. Generation 十九期配置项
  const genCfg = gen.normalizeTavernGenerationConfig({ showHotswapBar: true, dataBankVectorRag: true });
  assert.equal(genCfg.showHotswapBar, true);
  assert.equal(genCfg.dataBankVectorRag, true);
});


test('SillyTavern 1.19.1 二十期：多协议 finishReason 截断/审查标准化、世界书全局扫描规则、QR executeOnNewChat 与 /jump 楼层跳转', async () => {
  const native = await load('../src/core/ai/nativeProviderAdapters.ts');
  const data = await load('../src/core/tavern/tavernData.ts');
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const qr = await load('../src/core/tavern/tavernQuickReplies.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  // 1. finishReason 跨 OpenAI / Anthropic / Gemini 归一化与消息 usage 持久化
  assert.equal(native.normalizeLlmFinishReason('length'), 'length');
  assert.equal(native.normalizeLlmFinishReason('max_tokens'), 'length');
  assert.equal(native.normalizeLlmFinishReason('MAX_TOKENS'), 'length');
  assert.equal(native.normalizeLlmFinishReason('SAFETY'), 'content_filter');
  assert.equal(native.normalizeLlmFinishReason('content_filter'), 'content_filter');
  assert.equal(native.normalizeLlmFinishReason('tool_use'), 'tool_calls');
  assert.equal(native.normalizeLlmFinishReason('end_turn'), 'stop');

  const normMsgs = data.normalizeTavernMessages([
    { id: 'm_len', role: 'assistant', content: '半截句子', usage: { completionTokens: 2048, finishReason: 'length' } },
  ]);
  assert.equal(normMsgs[0].usage?.finishReason, 'length');

  // 2. 世界书全局 maxRecursionSteps + defaultCaseSensitive + defaultMatchWholeWords
  const book = wb.normalizeTavernWorldbook({
    id: 'wb_r20',
    name: '递归测试书',
    enabled: true,
    recursiveScan: true,
    entries: [
      { id: 'r1', name: '入口', keywords: ['Alpha'], content: '提到 Beta', enabled: true, priority: 100 },
      { id: 'r2', name: '二跳', keywords: ['Beta'], content: '提到 Gamma', enabled: true, priority: 90 },
      { id: 'r3', name: '三跳', keywords: ['Gamma'], content: '终极秘闻', enabled: true, priority: 80 },
      { id: 'r4', name: '词边界', keywords: ['cat'], content: '小猫设定', enabled: true, priority: 70 },
    ],
  });
  // maxRecursionSteps=1 仅跑 1 轮，不应递归命中 r2/r3；defaultCaseSensitive=true 不应命中 'alpha'
  const m1 = wb.matchTavernWorldbooks([book], [{ role: 'user', content: 'alpha catalog' }], {
    maxRecursionSteps: 1,
    defaultCaseSensitive: true,
    defaultMatchWholeWords: true,
  });
  assert.equal(m1.length, 0, '区分大小写与整词匹配应拦截 alpha 与 catalog');

  const m2 = wb.matchTavernWorldbooks([book], [{ role: 'user', content: 'Alpha cat' }], {
    maxRecursionSteps: 4,
    defaultCaseSensitive: true,
    defaultMatchWholeWords: true,
  });
  assert.equal(m2.length, 4, '4 层递归 + 精确整词应命中全部 4 条');

  // 3. Quick Reply executeOnNewChat 钩子收集与 ST v2 导出往返
  const qrSets = qr.importSillyTavernQuickReplyJson({
    name: 'Init Set',
    qrList: [
      { label: '开局初始化', message: '/setvar turn 1', executeOnNewChat: true, isHidden: true },
    ],
  });
  assert.equal(qrSets[0].items[0].executeOnNewChat, true);
  assert.equal(qr.getAutoQuickRepliesForTrigger(qrSets, undefined, 'new_chat').length, 1);
  const exportedQr = JSON.parse(qr.exportSillyTavernQuickReplyJson(qrSets[0]));
  assert.equal(exportedQr.qrList[0].executeOnNewChat, true);

  // 4. Generation 二十期配置归一化
  const g = gen.normalizeTavernGenerationConfig({
    worldbookMinActivations: 3,
    worldbookMaxRecursionSteps: 5,
    worldbookInsertionStrategy: 'character_first',
    worldbookDefaultCaseSensitive: true,
    worldbookDefaultMatchWholeWords: true,
    swipeRightToGenerate: false,
  });
  assert.equal(g.worldbookMinActivations, 3);
  assert.equal(g.worldbookMaxRecursionSteps, 5);
  assert.equal(g.worldbookInsertionStrategy, 'character_first');
  assert.equal(g.worldbookDefaultCaseSensitive, true);
  assert.equal(g.worldbookDefaultMatchWholeWords, true);
  assert.equal(g.swipeRightToGenerate, false);

  // 5. /jump 楼层跳转斜杠命令
  const jumped = [];
  const host = {
    getVariables: () => ({}),
    setVariable: () => {},
    getMacroContext: () => ({ char: '清寒', user: '旅人' }),
    notice: () => {},
    insertSystemNote: () => {},
    sendMessage: () => {},
    continueLast: () => {},
    impersonate: () => {},
    setHideRecent: () => {},
    jumpToFloor: (t) => { jumped.push(t); return `jump:${t}`; },
  };
  await slash.executeTavernSlashScript('/jump 42', host);
  await slash.executeTavernSlashScript('/jump top', host);
  assert.deepEqual(jumped, ['42', 'top']);
});


test('SillyTavern 1.19.1 二十一期：交互式 /buttons|/input|/fuzzy、TTS 跳过括号与倍速/译文朗读、多模板思维链批量清洗与 AI 识图自定义模板', async () => {
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const voice = await load('../src/core/tavern/tavernVoice.ts');
  const san = await load('../src/core/tavern/tavernTextSanitizer.ts');
  const cap = await load('../src/core/tavern/tavernImageCaption.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. 交互式 STscript：/buttons、/input、/fuzzy 管道联动
  const vars = {};
  const host = {
    getVariables: () => ({ ...vars }),
    setVariable: (k, v) => { vars[k] = v; },
    updateVariables: (patch) => Object.assign(vars, patch),
    getMacroContext: () => ({ char: '清寒', user: '旅人', variables: vars }),
    notice: () => {},
    insertSystemNote: () => {},
    sendMessage: () => {},
    continueLast: () => {},
    impersonate: () => {},
    setHideRecent: () => {},
    promptButtons: async (_prompt, labels) => labels[1] || null,
    promptInput: async (_prompt, def) => `${def || ''}_ok`,
  };
  await slash.executeTavernSlashScript('/buttons labels=["拔剑迎战","转身撤退"] 选择行动 | /setvar choice {{pipe}}', host);
  assert.equal(vars.choice, '转身撤退');
  await slash.executeTavernSlashScript('/input default=青鸾 请输入暗号 | /setvar code {{pipe}}', host);
  assert.equal(vars.code, '青鸾_ok');
  const fuzzyRes = await slash.executeTavernSlashScript('/fuzzy list=["昆仑剑修","百草药师","天机阵师"] 剑修 | /setvar job {{pipe}}', host);
  assert.equal(vars.job, '昆仑剑修');
  assert.ok(fuzzyRes);

  // 2. TTS 跳过括号内心理描写 + 生成配置归一化
  const ttsOut = voice.prepareTavernSpeechText('（心里暗自紧张）“请跟我来。”【系统提示：好感+1】', { ignoreBrackets: true });
  assert.equal(ttsOut.includes('心里暗自紧张'), false);
  assert.equal(ttsOut.includes('系统提示'), false);
  assert.ok(ttsOut.includes('请跟我来'));
  const g21 = gen.normalizeTavernGenerationConfig({
    ttsNarrateTranslatedOnly: true,
    ttsIgnoreBrackets: true,
    ttsPlaybackRate: 1.35,
    reasoningTemplateId: 'bracket_thought',
  });
  assert.equal(g21.ttsNarrateTranslatedOnly, true);
  assert.equal(g21.ttsIgnoreBrackets, true);
  assert.equal(g21.ttsPlaybackRate, 1.35);
  assert.equal(g21.reasoningTemplateId, 'bracket_thought');

  // 3. 多模板思维链解析与历史批量提取（含 Swipe 候选）
  const pBracket = san.parseReasoningByTemplate('[Thought]先安抚对方情绪[/Thought]别怕，我在这里。', 'bracket_thought');
  assert.equal(pBracket.reasoning, '先安抚对方情绪');
  assert.equal(pBracket.content, '别怕，我在这里。');
  const pProcess = san.parseReasoningByTemplate('Thinking Process: Analyze tone and setting.\n\n雨声渐歇，她抬起眼眸。', 'thinking_process');
  assert.equal(pProcess.reasoning, 'Analyze tone and setting.');
  assert.equal(pProcess.content, '雨声渐歇，她抬起眼眸。');

  const cleanedHistory = san.extractReasoningFromHistoryMessages([
    {
      id: 'a1',
      role: 'assistant',
      content: '<think>思考1</think>正文1',
      candidateReplies: ['<think>思考1</think>正文1', '<think>思考2</think>正文2'],
      activeCandidateIndex: 0,
    },
  ], 'auto');
  assert.equal(cleanedHistory.extractedCount, 1);
  assert.equal(cleanedHistory.messages[0].content, '正文1');
  assert.equal(cleanedHistory.messages[0].thinking, '思考1');
  assert.equal(cleanedHistory.messages[0].candidateReplies?.[1], '正文2');
  assert.equal(cleanedHistory.messages[0].swipeInfo?.[1]?.thinking, '思考2');

  // 4. AI 识图自定义提示词与上下文模板
  const capCfg = cap.normalizeTavernImageCaptionConfig({
    preset: 'literary',
    template: '[{{user}} 向 {{char}} 展示画面：{{caption}}]',
  });
  assert.equal(capCfg.preset, 'literary');
  assert.ok(capCfg.prompt.includes('轻小说'));
  const formattedCap = cap.formatImageCaptionsForContext(['月下白梅'], {
    user: '旅人',
    char: '清寒',
    templateOverride: capCfg.template,
  });
  assert.equal(formattedCap, '[旅人 向 清寒 展示画面：月下白梅]');
});


test('SillyTavern 1.19.1 二十二期：本地发烧级采样器往返 (textgen-settings.js) 与轻量卡片内联 <style> 作用域安全隔离 (chats.js)', async () => {
  const prof = await load('../src/core/tavern/tavernConnectionProfiles.ts');
  const data = await load('../src/core/tavern/tavernData.ts');
  const san = await load('../src/core/tavern/tavernTextSanitizer.ts');

  // 1. 10 项本地大模型高级采样器往返持久化
  const p = prof.normalizeConnectionProfile({
    id: 'local_r22',
    name: 'Local Llama.cpp',
    provider: 'custom',
    protocol: 'openai',
    baseUrl: 'http://127.0.0.1:8080/v1',
    model: 'deepseek-r1-local',
    dryMultiplier: 0.8,
    drySequenceBreakers: '["\\n", ":", "*"]',
    topNSigma: 1.5,
    typicalP: 0.92,
    topA: 0.2,
    tfsZ: 0.95,
    smoothingFactor: 0.3,
    mirostatMode: 2,
    mirostatTau: 5.0,
    mirostatEta: 0.1,
    banEosToken: true,
  });
  assert.ok(p);
  assert.equal(p.topNSigma, 1.5);
  assert.equal(p.typicalP, 0.92);
  assert.equal(p.topA, 0.2);
  assert.equal(p.tfsZ, 0.95);
  assert.equal(p.smoothingFactor, 0.3);
  assert.equal(p.mirostatMode, 2);
  assert.equal(p.mirostatTau, 5);
  assert.equal(p.mirostatEta, 0.1);
  assert.equal(p.banEosToken, true);
  assert.equal(p.drySequenceBreakers, '["\\n", ":", "*"]');

  const cfg = data.normalizeTavernModelConfig(prof.applyConnectionProfileToConfig(p));
  assert.equal(cfg.topNSigma, 1.5);
  assert.equal(cfg.mirostatMode, 2);
  assert.equal(cfg.banEosToken, true);

  // 2. 轻量卡片内联 <style>/<custom-style> 安全作用域前缀与危险声明拦截
  const rawHtml = `<style>@import "https://evil.test/x.css"; body, .card-title { color: #e11d48; background: url(https://evil.test/a.png); font-weight: 700; }</style>你好，旅人。`;
  const scoped = san.extractScopedInlineStyles(rawHtml, 'msg_123');
  assert.equal(scoped.cleanedText, '你好，旅人。');
  assert.equal(scoped.scopedCss.includes('@import'), false);
  assert.equal(scoped.scopedCss.includes('url('), false);
  assert.ok(scoped.scopedCss.includes('[data-tavern-msg-scope="msg_123"]'));
  assert.ok(scoped.scopedCss.includes('[data-tavern-msg-scope="msg_123"] .card-title'));
  assert.ok(scoped.scopedCss.includes('color: #e11d48'));
  assert.ok(scoped.scopedCss.includes('font-weight: 700'));
});


test('SillyTavern 1.19.1 收官细节打磨：角色卡 extensions.fav↔pinned、QuickReplySet 集合级行为开关、正则 minDepth=-1 边界', async () => {
  const parser = await load('../src/core/tavern/tavernCardParser.ts');
  const qr = await load('../src/core/tavern/tavernQuickReplies.ts');
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');

  // 1. char-data.js extensions.fav ↔ card.pinned 往返
  const imported = parser.TavernCardParser.parseJsonCard(JSON.stringify({
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: '星野爱',
      description: '测试角色',
      personality: '活泼',
      scenario: '舞台',
      first_mes: '你好！',
      character_version: '2.3',
      extensions: { fav: true, talkativeness: 0.75 },
    },
  }));
  assert.ok(imported);
  assert.equal(imported.pinned, true);
  assert.equal(imported.characterVersion, '2.3');
  assert.equal(imported.talkativeness, 0.75);

  const exportedRaw = JSON.parse(parser.TavernCardParser.exportJsonCard(imported));
  assert.equal(exportedRaw.data.extensions.fav, true);
  assert.equal(exportedRaw.data.character_version, '2.3');
  assert.equal(exportedRaw.data.extensions.talkativeness, 0.75);

  // 2. QuickReplySet 集合级 disableSend / injectInput / placeBeforeInput 往返与点击解析
  const qrSets = qr.importSillyTavernQuickReplyJson({
    version: 2,
    name: '草稿增强集',
    disableSend: true,
    injectInput: true,
    placeBeforeInput: true,
    qrList: [
      { id: 1, label: '加前缀', message: '[动作]' },
    ],
  });
  assert.equal(qrSets.length, 1);
  assert.equal(qrSets[0].disableSend, true);
  assert.equal(qrSets[0].injectInput, true);
  assert.equal(qrSets[0].placeBeforeInput, true);

  const exportedQr = JSON.parse(qr.exportSillyTavernQuickReplyJson(qrSets[0]));
  assert.equal(exportedQr.disableSend, true);
  assert.equal(exportedQr.injectInput, true);
  assert.equal(exportedQr.placeBeforeInput, true);

  const activeItems = qr.getActiveQuickRepliesForCard(qrSets);
  assert.equal(activeItems.length, 1);
  assert.equal(activeItems[0].setDisableSend, true);
  assert.equal(activeItems[0].setInjectInput, true);
  assert.equal(activeItems[0].setPlaceBeforeInput, true);

  const resBefore = qr.resolveQuickReplyClick(activeItems[0], '推开门');
  assert.equal(resBefore.text, '[动作] 推开门');
  assert.equal(resBefore.shouldSend, false);

  const resAfterSend = qr.resolveQuickReplyClick(
    { message: '（轻笑）', setInjectInput: true, setPlaceBeforeInput: false },
    '你好',
  );
  assert.equal(resAfterSend.text, '你好 （轻笑）');
  assert.equal(resAfterSend.shouldSend, true);

  // 3. 正则引擎 minDepth: -1 保留与 depth: -1 执行边界
  const scripts = rx.importStRegexScripts([
    {
      scriptName: '瞬时深度正则',
      findRegex: '/FOO/g',
      replaceString: 'BAR',
      placement: [2],
      minDepth: -1,
      maxDepth: 2,
    },
  ]);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].minDepth, -1);
  assert.equal(
    rx.applyStRegexScripts('FOO', scripts, { placement: 'ai_output', mode: 'display', depth: -1 }),
    'BAR',
  );
  assert.equal(
    rx.applyStRegexScripts('FOO', scripts, { placement: 'ai_output', mode: 'display', depth: 3 }),
    'FOO',
  );
});


test('五轮深度排障 第 1 轮回归：/buttons|/fuzzy 含空格 JSON 数组解析与内联 <style> 逃逸/fixed/url绕过拦截', async () => {
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const san = await load('../src/core/tavern/tavernTextSanitizer.ts');

  // 1. /buttons & /fuzzy labels=[...] / list=[...] 含空格时不再截断
  let capturedButtons = null;
  const btnRes = await slash.executeTavernSlashScript('/buttons labels=["Go left", "Stay here"] 请选择方向', {
    charName: '清寒',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    promptButtons: async (prompt, labels) => {
      capturedButtons = { prompt, labels };
      return labels[1];
    },
  });
  assert.deepEqual(capturedButtons, { prompt: '请选择方向', labels: ['Go left', 'Stay here'] });
  assert.equal(btnRes.pipe, 'Stay here');

  const fuzzyRes = await slash.executeTavernSlashScript('/fuzzy list=["Red Apple", "Green Pear"] pear', {
    charName: '清寒',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
  });
  assert.equal(fuzzyRes.pipe, 'Green Pear');

  // 2. extractScopedInlineStyles 拦截 CSS 反斜杠转义、空格 url (、image-set、position:fixed 与 </style> 逃逸
  const evil = `<custom-style>.a { background: u\\72 l(https://evil.test/x); content: "ok"; position: fixed; color: #f43f5e; background-image: url (https://evil.test/y); list-style-image: image-set(url(a)); }</custom-style>安全正文`;
  const scoped = san.extractScopedInlineStyles(evil, 'msg_sec');
  assert.equal(scoped.cleanedText, '安全正文');
  assert.equal(scoped.scopedCss.includes('evil.test'), false);
  assert.equal(scoped.scopedCss.includes('position: fixed'), false);
  assert.equal(scoped.scopedCss.includes('image-set'), false);
  assert.ok(scoped.scopedCss.includes('color: #f43f5e'));
});


test('五轮深度排障 第 2 轮回归：LLM 适配器(OpenRouter/Gemini/Kobold/exclude/usage/multimodal)、连接方案、上下文与破甲编排修复', async () => {
  const llm = await load('../src/core/ai/llmClient.ts');
  const adapters = await load('../src/core/ai/nativeProviderAdapters.ts');
  const prof = await load('../src/core/tavern/tavernConnectionProfiles.ts');
  const ctx = await load('../src/core/tavern/tavernContext.ts');
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');
  const gen = await load('../src/core/tavern/tavernGeneration.ts');

  // 1. extractOpenAIUsageStats 不再把 null 误转为 0
  assert.equal(llm.extractOpenAIUsageStats({ prompt_tokens: null, completion_tokens: null, total_tokens: null }), undefined);

  // 2. normalizeLlmGenerationOptions 不再把 minP: null 误转为 0
  const opt = llm.normalizeLlmGenerationOptions({ minP: null, xtcThreshold: '', minTemp: null, maxTemp: null });
  assert.equal(opt.minP, undefined);
  assert.equal(opt.xtcThreshold, undefined);

  // 3. isMultimodalUnsupportedError 不再误判 429 4000 tokens 限流或 context_length_exceeded
  assert.equal(llm.isMultimodalUnsupportedError(new Error('429 rate limit: 4000 tokens exceeded')), false);
  assert.equal(llm.isMultimodalUnsupportedError(new Error('HTTP 400 maximum context length exceeded')), false);
  assert.equal(llm.isMultimodalUnsupportedError(new Error('image_url must be a string')), true);

  // 4. normalizeLlmFinishReason 识别 Responses API max_output_tokens
  assert.equal(adapters.normalizeLlmFinishReason('max_output_tokens'), 'length');

  // 5. applyExcludeBodyParams 支持点分路径且保护 input
  const excl = adapters.applyExcludeBodyParams(
    { model: 'm', input: 'hi', provider: { quantizations: ['fp8'], order: ['x'] } },
    ['input', 'provider.quantizations'],
  );
  assert.equal(excl.input, 'hi');
  assert.deepEqual(excl.provider, { order: ['x'] });

  // 6. applyOpenRouterClaudeCaching 不改写 Llama 等非 Claude/Gemini 模型
  const nonClaude = adapters.applyOpenRouterClaudeCaching(
    [{ role: 'system', content: 'hello' }],
    'https://openrouter.ai/api/v1',
    'meta-llama/llama-3.3-70b-instruct',
  );
  assert.equal(nonClaude.applied, false);
  assert.equal(typeof nonClaude.messages[0].content, 'string');

  // 7. KoboldCPP 透传全部 10 项本地发烧级采样器
  const kbPayload = adapters.buildKoboldTextCompletionPayload({
    baseUrl: 'http://127.0.0.1:5001',
    apiKey: '',
    model: 'local',
    messages: [{ role: 'user', content: 'hi' }],
    temperature: 0.7,
    maxTokens: 256,
    topNSigma: 1.5,
    typicalP: 0.9,
    topA: 0.2,
    tfsZ: 0.95,
    smoothingFactor: 0.3,
    mirostatMode: 2,
    mirostatTau: 5,
    mirostatEta: 0.1,
    banEosToken: true,
    dryMultiplier: 0.8,
    drySequenceBreakers: '["\\n", ":"]',
  });
  assert.equal(kbPayload.nsigma, 1.5);
  assert.equal(kbPayload.typical, 0.9);
  assert.equal(kbPayload.mirostat, 2);
  assert.equal(kbPayload.ban_eos_token, true);
  assert.deepEqual(kbPayload.dry_sequence_breakers, ['\n', ':']);

  // 8. 过滤 hiddenFromAi，紧预算可行时保留多图末条消息；不可行时明确超窗
  const ctxRes = ctx.buildTavernContextWindow({
    systemPrompt: '设'.repeat(10_000),
    messages: [
      { role: 'user', content: '隐藏消息', hiddenFromAi: true },
      { role: 'user', content: '看图', images: ['https://a.png', 'https://b.png', 'https://c.png'] },
    ],
    generation: { contextWindowTokens: 4096, maxTokens: 1024, historyMessages: 20 },
  });
  assert.equal(ctxRes.hardOverflow, true);
  assert.equal(ctxRes.messages.length, 0);
  const feasible = ctx.buildTavernContextWindow({
    systemPrompt: '设'.repeat(1000),
    messages: [
      { role: 'user', content: '隐藏消息', hiddenFromAi: true },
      { role: 'user', content: '看图', images: ['https://a.png', 'https://b.png', 'https://c.png'] },
    ],
    generation: { contextWindowTokens: 4096, maxTokens: 1024, historyMessages: 20 },
  });
  assert.equal(feasible.hardOverflow, false);
  assert.equal(feasible.messages.length, 1);
  assert.equal(feasible.messages[0].images.length, 3);

  // 9. sanitizeTriggers 支持 4/5 项触发器不过滤，forbidOverrides 不泄露给兄弟条目，strict 往返不降级为 merge
  assert.deepEqual(jb.sanitizeTriggers(['normal', 'continue', 'regenerate', 'group']), ['normal', 'continue', 'regenerate', 'group']);
  const presetCfg = jb.normalizeTavernJailbreakConfig({
    enabled: true,
    activePresetId: 'p1',
    presets: [{
      id: 'p1',
      name: 'StrictPreset',
      postProcessing: 'strict',
      entries: [
        { id: 'st_main', name: 'Main', enabled: true, role: 'system', position: 'before_system', depth: 0, order: 1, forbidOverrides: true, content: 'MAIN_LOCKED' },
        { id: 'st_aux', name: 'Aux', enabled: true, role: 'system', position: 'before_system', depth: 0, order: 2, content: 'AUX_STYLE' },
      ],
    }],
  });
  const compiledJb = jb.compileTavernJailbreakPayload({
    config: presetCfg,
    systemPrompt: 'CARD_BASE',
    messages: [{ role: 'user', content: 'hi' }],
    cardOverrides: { systemPrompt: 'CARD_OVERRIDE' },
  });
  assert.ok(compiledJb.systemPrompt.includes('MAIN_LOCKED'));
  assert.ok(compiledJb.systemPrompt.includes('AUX_STYLE'));
  assert.equal(compiledJb.systemPrompt.includes('CARD_OVERRIDE'), false);

  const exportedPreset = jb.exportPresetAsSillyTavernJson(presetCfg.presets[0]);
  const reimported = jb.importTavernJailbreakJson(jb.normalizeTavernJailbreakConfig({}), exportedPreset);
  const reimportedPreset = reimported.config.presets.find((p) => p.id === reimported.config.activePresetId);
  assert.ok(reimportedPreset);
  assert.equal(reimportedPreset.postProcessing, 'strict');

  // 10. fixGeneratedMarkdown 不破坏跨行内代码的成对引号/星号
  assert.equal(gen.fixGeneratedMarkdown('He said "hello `code` world"', true), 'He said "hello `code` world"');
  assert.equal(gen.fixGeneratedMarkdown('*she ran `ls` quietly*', true), '*she ran `ls` quietly*');

  // 11. saveTavernConnectionProfiles 清空临时 API Key 后不再复活
  const lsMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => { lsMap.set(k, String(v)); },
    removeItem: (k) => { lsMap.delete(k); },
    clear: () => { lsMap.clear(); },
  };
  prof.saveTavernConnectionProfiles([{
    id: 'p_tmp',
    name: 'Temp',
    provider: 'custom',
    protocol: 'openai',
    baseUrl: 'https://api.example.com/v1',
    model: 'gpt-4o',
    apiKey: 'sk-secret',
    rememberApiKey: false,
    updatedAt: Date.now(),
  }]);
  assert.equal(prof.loadTavernConnectionProfiles()[0].apiKey, 'sk-secret');
  prof.saveTavernConnectionProfiles([{
    id: 'p_tmp',
    name: 'Temp',
    provider: 'custom',
    protocol: 'openai',
    baseUrl: 'https://api.example.com/v1',
    model: 'gpt-4o',
    apiKey: '',
    rememberApiKey: false,
    updatedAt: Date.now(),
  }]);
  assert.equal(prof.loadTavernConnectionProfiles()[0].apiKey, '');

  // 12. IDB 接口存在但无法写入时，预设不能报告已落盘
  const lsMod = await load('../src/core/tavern/tavernLargeStorage.ts');
  lsMod.resetLargeTavernStorageCache();
  assert.ok(lsMod.LARGE_TAVERN_STORAGE_KEYS.includes(jb.TAVERN_JAILBREAK_STORAGE_KEY));
  const origIdb = globalThis.indexedDB;
  const origLs = globalThis.localStorage;
  try {
    globalThis.indexedDB = { open: () => { throw new Error('fixture IDB unavailable'); } };
    globalThis.localStorage = {
      length: 0,
      key: () => null,
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: () => {},
      clear: () => {},
    };
    const bigSave = jb.trySaveTavernJailbreakConfig({
      enabled: true,
      activePresetId: 'big_1',
      presets: [{
        id: 'big_1',
        name: '超大破甲预设',
        entries: [{ id: 'e1', name: '主条目', enabled: true, role: 'system', position: 'before_system', depth: 0, order: 1, content: 'A'.repeat(45_000) }],
      }],
    }, { silent: true });
    assert.equal(bigSave.persisted, false);
    assert.equal(bigSave.config.presets[0].entries[0].content.length, 45_000);
    assert.ok(!jb.loadTavernJailbreakConfig().presets.some((preset) => preset.id === 'big_1'));
  } finally {
    globalThis.indexedDB = origIdb;
    globalThis.localStorage = origLs;
    lsMod.resetLargeTavernStorageCache();
  }
});

test('五轮深度排障 第 3 轮回归：世界书时序/递归/预算、向量/DataBank 分块、分支记忆 ST1.19 持久化、MVU 变量与 Macro 2.0', async () => {
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const parser = await load('../src/core/tavern/tavernCardParser.ts');
  const vec = await load('../src/core/tavern/tavernVectorMemory.ts');
  const db = await load('../src/core/tavern/tavernDataBank.ts');
  const bm = await load('../src/core/tavern/tavernBranchMemory.ts');
  const mem = await load('../src/core/tavern/tavernMemory.ts');
  const an = await load('../src/core/tavern/tavernAuthorNote.ts');
  const vars = await load('../src/core/tavern/tavernVariables.ts');
  const macros = await load('../src/core/tavern/tavernMacros.ts');

  // 1. Worldbooks：excludeRecursion 仍可触发下游递归、delayUntilRecursion=3 默认可达、ignoreBudget 不挤占 globalTokenCap、互斥淘汰不写 sticky/cooldown、回退清失效时序
  const recBook = wb.normalizeTavernWorldbook({
    id: 'wb_r3_rec',
    name: '递归与时序书',
    enabled: true,
    recursiveScan: true,
    entries: [
      { id: 'e0', name: '入口', keywords: ['启程'], content: '触发一跳', enabled: true, excludeRecursion: true, priority: 100 },
      { id: 'e1', name: '一跳', keywords: ['一跳'], content: '触发二跳', enabled: true, priority: 90 },
      { id: 'e2', name: '二跳', keywords: ['二跳'], content: '触发三跳', enabled: true, priority: 80 },
      { id: 'e3', name: '三跳', keywords: ['三跳'], content: '终极三层秘密', enabled: true, delayUntilRecursion: 3, priority: 70 },
    ],
  });
  const recMatches = wb.matchTavernWorldbooks([recBook], [{ role: 'user', content: '我们启程吧' }]);
  assert.deepEqual(recMatches.map((m) => m.entry.id).sort(), ['e0', 'e1', 'e2', 'e3']);

  const capBook = wb.normalizeTavernWorldbook({
    id: 'wb_r3_cap',
    name: '预算书',
    enabled: true,
    entries: [
      { id: 'big_ig', name: '核心规则', keywords: ['开局'], content: 'X'.repeat(3_000), enabled: true, ignoreBudget: true, priority: 100 },
      { id: 'norm', name: '普通设定', keywords: ['开局'], content: '正常世界观设定内容', enabled: true, priority: 50 },
    ],
  });
  const capInj = wb.buildTavernWorldbookInjection([capBook], [{ role: 'user', content: '开局' }], undefined, { globalTokenCap: 512 });
  assert.ok(capInj.topContext.includes('正常世界观设定内容'), 'ignoreBudget 大条目不得饿死普通条目的 globalTokenCap');

  const sessKey = 'r3_timing_test';
  wb.resetWorldbookTimingState(sessKey);
  const groupTimingBook = wb.normalizeTavernWorldbook({
    id: 'wb_r3_grp',
    name: '互斥时序书',
    enabled: true,
    entries: [
      { id: 'win', name: '胜者', keywords: ['抽卡'], content: 'SSR', enabled: true, group: 'g1', groupOverride: true, sticky: 2, cooldown: 2, priority: 100 },
      { id: 'lose', name: '败者', keywords: ['抽卡'], content: 'N卡', enabled: true, group: 'g1', cooldown: 5, priority: 50 },
    ],
  });
  const turn3 = [{ role: 'user', content: '1' }, { role: 'assistant', content: '2' }, { role: 'user', content: '抽卡' }];
  const mGrp1 = wb.matchTavernWorldbooks([groupTimingBook], turn3, { sessionKey: sessKey, commitTimingState: true });
  assert.deepEqual(mGrp1.map((m) => m.entry.id), ['win']);
  // 历史回退到 1 条消息（小于 activatedAtTurn=3），应忽略过期 sticky/cooldown
  const rewound = wb.matchTavernWorldbooks([groupTimingBook], [{ role: 'user', content: '无关键词' }], { sessionKey: sessKey, commitTimingState: true });
  assert.equal(rewound.length, 0, '历史回退后过期 sticky 不应继续强制触发');
  wb.resetWorldbookTimingState(sessKey);

  // simulateTavernWorldbooks 未传 characterName 时不应把有 characterFilter 的条目误判，且 dropped 按 entryId 过滤
  const simBook = wb.normalizeTavernWorldbook({
    id: 'wb_r3_sim',
    name: '模拟书',
    enabled: true,
    entries: [
      { id: 's1', name: '艾莉丝专属', keywords: ['星辰'], content: '星辰誓言', enabled: true, characterFilter: { names: ['艾莉丝'] } },
    ],
  });
  const simRes = wb.simulateTavernWorldbooks([simBook], '抬头看星辰');
  assert.equal(simRes.injected.length, 1);

  // resolveCombinedWorldbookInjection 统一合并内置+共享书并共享 globalTokenCap
  const embeddedCard = {
    id: 'card_r3',
    name: '测试卡',
    description: '',
    personality: '',
    scenario: '',
    firstMessage: '',
    worldBookEntries: [
      { id: 'emb_1', name: '内置条', keywords: ['暗号'], content: '内置触发文本', enabled: true, priority: 200 },
    ],
  };
  const sharedBook = wb.normalizeTavernWorldbook({
    id: 'wb_r3_shared',
    name: '共享书',
    enabled: true,
    entries: [{ id: 'sh_1', name: '共享条', keywords: ['暗号'], content: '共享触发文本', enabled: true, priority: 100 }],
  });
  const combined = parser.TavernCardParser.resolveCombinedWorldbookInjection(embeddedCard, [sharedBook], [{ role: 'user', content: '暗号' }]);
  assert.equal(combined.matches.length, 2);

  // 2. Vector RAG & Data Bank 防护
  assert.equal(vec.cosineSimilarity([NaN, 1], [1, 1]), 0);
  assert.equal(vec.cosineSimilarity([Infinity, 1], [1, 1]), 0);
  assert.equal(vec.splitTextIntoVectorChunks('hello world', 100, Number.NaN).length, 1);
  const dbChunks = db.chunkDataBankText('ABCDEFGHIJ'.repeat(10), 20, 19);
  assert.ok(dbChunks.length <= 12, `overlap 过大会被钳位，不应退化为 1 字符步长（实际 ${dbChunks.length}）`);

  // 3. 分支记忆保留 ST 1.19 字段 & 取消勾选不复活 & rollback 清指纹 & AuthorNote null depth 保护
  let lib = bm.migrateLegacyBranchMemory({
    enabled: true,
    autoSummarize: true,
    autoEveryMessages: 8,
    memoryFrozen: true,
    scanSummaryForWorldInfo: true,
    skipWorldInfoAndNoteInSummary: false,
    promptForceWords: 1200,
    customSummaryPrompt: '自定义总结指令',
    injectionPosition: 'in_chat',
    injectionDepth: 3,
    injectionRole: 'assistant',
  }, []);
  const proj1 = bm.projectBranchMemory(lib);
  assert.equal(proj1.memoryFrozen, true);
  assert.equal(proj1.scanSummaryForWorldInfo, true);
  assert.equal(proj1.skipWorldInfoAndNoteInSummary, false);
  assert.equal(proj1.promptForceWords, 1200);
  assert.equal(proj1.customSummaryPrompt, '自定义总结指令');
  assert.equal(proj1.injectionPosition, 'in_chat');
  assert.equal(proj1.injectionDepth, 3);
  assert.equal(proj1.injectionRole, 'assistant');
  // 取消勾选 memoryFrozen 后不应被旧状态复活
  lib = bm.replaceActiveBranchMemory(lib, { ...proj1, memoryFrozen: false, promptForceWords: undefined });
  const proj2 = bm.projectBranchMemory(lib);
  assert.equal(proj2.memoryFrozen, undefined);
  assert.equal(proj2.promptForceWords, undefined);
  // 归档与恢复保留 autoSummarize/ST 1.19 设置
  const snap = bm.archiveBranchSnapshot(lib, []);
  const restoredLib = bm.restoreBranchSnapshot(bm.startFreshBranchSession(lib), snap, []);
  assert.equal(bm.projectBranchMemory(restoredLib).customSummaryPrompt, '自定义总结指令');
  assert.equal(bm.projectBranchMemory(restoredLib).autoEveryMessages, 8);
  // rollback 清空失效指纹与 summaryValid
  const rolled = mem.rollbackTavernMemorySummary({
    summary: '新版',
    previousSummary: '旧版',
    summarizedThroughMessageId: 'm9',
    summaryFingerprint: 'deadbeef',
    summaryValid: false,
    staleSummary: '过期',
  });
  assert.equal(rolled.summary, '旧版');
  assert.equal(rolled.summaryValid, undefined);
  assert.equal(rolled.summarizedThroughMessageId, undefined);
  assert.equal(rolled.summaryFingerprint, undefined);
  // AuthorNote null/空串 depth 不变 0
  assert.equal(an.normalizeTavernAuthorNote({ insertionDepth: null, frequency: '' }).insertionDepth, 4);
  assert.equal(an.normalizeTavernAuthorNote({ insertionDepth: null, frequency: '' }).frequency, 1);
  assert.equal(mem.normalizeTavernMemoryState({ injectionDepth: null }).injectionDepth, undefined);

  // 4. MVU 变量：不双加、JSONPatch 同步顶层镜像、前导斜杠路径、源码顺序执行
  const initVars = { stat_data: JSON.stringify({ hp: 10, affection: [20, '初始好感'] }), hp: '10', affection: '20' };
  assert.equal(vars.resolveNestedVariablePath(initVars, '/hp'), '10');
  const mvuAdd = vars.applyMvuVariableUpdates("<UpdateVariable>_.add('hp', 5)</UpdateVariable>", initVars);
  assert.equal(mvuAdd.nextVariables.hp, '15');
  assert.equal(JSON.parse(mvuAdd.nextVariables.stat_data).hp, 15);
  const mvuOrder = vars.applyMvuVariableUpdates("<UpdateVariable>_.add('hp', 5)\n_.set('hp', 100)\n_.add('hp', 2)</UpdateVariable>", initVars);
  assert.equal(mvuOrder.nextVariables.hp, '102');
  const mvuPatch = vars.applyMvuVariableUpdates('<JSONPatch>[{"op":"replace","path":"/affection/0","value":88}]</JSONPatch>', initVars);
  assert.equal(mvuPatch.nextVariables.affection, '88');
  const macroOrder = vars.applyMvuVariableUpdates('{{setvar::gold::10}}{{addvar::gold::5}}{{setvar::gold::1}}{{addvar::gold::3}}', {});
  assert.equal(macroOrder.nextVariables.gold, '4');

  // 5. Macro Engine 2.0：防 prototype 崩溃、简写顺序求值、由外向内条件块、空条件/未闭合恢复、:: 保留逗号、独立+作用域 trim 不误吞
  const mv = {};
  assert.equal(macros.expandTavernMacros('{{addvar::toString::1}}{{getvar::toString}}', { variables: mv }), '1');
  assert.equal(macros.expandTavernMacros('{{img::toString}}', { v3Assets: {} }), '');
  assert.equal(macros.expandTavernMacros('{{setvar::x::1}}{{.x}}{{setvar::x::2}}{{.x}}', { variables: {} }), '12');
  assert.equal(
    macros.expandTavernMacros('{{if true}}{{setvar::inner::1}}{{if .inner}}OK{{else}}NO{{/if}}{{/if}}', { variables: {} }),
    'OK',
  );
  assert.equal(macros.expandTavernMacros('{{if {{getvar::missing}}}}YES{{else}}EMPTY{{/if}}', { variables: {} }), 'EMPTY');
  assert.equal(macros.expandTavernMacros('{{if open {{setvar::after::ok}}{{.after}}', { variables: {} }), '{{if open ok');
  const commaRand = macros.expandTavernMacros('{{pick::Hello, world::Bye, friend}}', { pickSeed: 'fixed' });
  assert.ok(commaRand === 'Hello, world' || commaRand === 'Bye, friend', `:: 分隔模式应保留逗号（实际 ${commaRand}）`);
  assert.equal(macros.expandTavernMacros('A {{trim}} B {{trim}}  C  {{/trim}}', {}), 'AB C');
});

test('五轮深度排障 第 4 轮回归：Regex/STscript/QuickReplies/Sandbox 与 CardParser/JSONL/思维链净化/自动备份', async () => {
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');
  const qr = await load('../src/core/tavern/tavernQuickReplies.ts');
  const parser = await load('../src/core/tavern/tavernCardParser.ts');
  const jsonl = await load('../src/core/tavern/tavernJsonl.ts');
  const san = await load('../src/core/tavern/tavernTextSanitizer.ts');
  const bak = await load('../src/core/tavern/tavernChatBackups.ts');
  const sandbox = await load('../src/components/tavern/TavernSandboxFrame.tsx');

  // 1. Regex：maxDepth=-1 归一为 null、显式 /pat/ 不强制加 g、嵌套 ReDoS 拦截 + 字符类放行、$& / $10 / $0 / placement:[]
  const rxNeg = rx.normalizeStRegexScript({ findRegex: '/foo/g', replaceString: 'bar', maxDepth: -1, placement: [] });
  assert.equal(rxNeg.maxDepth, null);
  assert.deepEqual(rxNeg.placement, []);
  const wrapRes = rx.applyStRegexScripts('hello', [
    rx.normalizeStRegexScript({ findRegex: '/([\\s\\S]*)/', replaceString: '<div>$1</div>', placement: [2] }),
  ], { placement: 'ai_output', mode: 'display' });
  assert.equal(wrapRes, '<div>hello</div>');
  const redosBlocked = rx.applyStRegexScripts('aaaaaaaaaaaaaaaaaaaa!', [
    rx.normalizeStRegexScript({ findRegex: '/((a+))+$/', replaceString: 'X', placement: [2] }),
    rx.normalizeStRegexScript({ findRegex: '/([a-z+])+/', replaceString: 'OK', placement: [2] }),
  ], { placement: 'ai_output', mode: 'display' });
  assert.equal(redosBlocked, 'OK!');
  const dollarRes = rx.applyStRegexScripts('5', [
    rx.normalizeStRegexScript({ findRegex: '/(\\d+)/', replaceString: '$&|$10|$0|$99|{{getvar::price}}', placement: [2] }),
  ], { placement: 'ai_output', mode: 'display', macroContext: { variables: { price: '$10 {{match}}' } } });
  assert.equal(dollarRes, '5|50|$0|$99|$10 {{match}}');

  // 2. STscript：\| 转义与英文缩写撇号、/if in/nin/空操作数、prototype 防崩溃、/times {: :} 与 0、/mul 尾逗号、/flushinjects
  assert.deepEqual(slash.splitStScriptPipeline("/echo A \\| B | /send I'm ready | /trigger"), ['/echo A | B', "/send I'm ready", '/trigger']);
  const vars = { x: '0' };
  const notices = [];
  const host = {
    sessionKey: 'r4_test',
    charName: '林月',
    userName: '旅人',
    getVariables: () => ({ ...vars }),
    updateVariables: (patch) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete vars[k];
        else vars[k] = String(v);
      }
    },
    notice: (m) => notices.push(m),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
  };
  const ifIn = await slash.executeTavernSlashScript('/if "sword" in "iron sword, shield" {: /pass HIT :} else {: /pass MISS :}', host);
  assert.equal(ifIn.pipe, 'HIT');
  const ifEmpty = await slash.executeTavernSlashScript('/if {{getvar::missing}}==1 {: /pass BAD :} else {: /pass GOOD :}', host);
  assert.equal(ifEmpty.pipe, 'GOOD');
  const protoSafe = await slash.executeTavernSlashScript('/getvar toString | /trim', host);
  assert.equal(protoSafe.pipe, '');
  const timesRes = await slash.executeTavernSlashScript('/times 3 {: /incvar x 1 :}', host);
  assert.equal(vars.x, '3');
  assert.equal(timesRes.pipe, '1, 2, 3');
  await slash.executeTavernSlashScript('/times 0 {: /incvar x 10 :}', host);
  assert.equal(vars.x, '3');
  const mulRes = await slash.executeTavernSlashScript('/mul 5, 3,', host);
  assert.equal(mulRes.pipe, '15');
  const injRes = await slash.executeTavernSlashScript('/inject id="my rule" 测试注入 | /flushinjects id="my rule"', host);
  assert.equal(injRes.pipe, '1');

  // 3. QuickReplies：nosend/before/executeOnGroupMemberDraft、不同集合中文条目不撞 ID、boundCardIds 在 cardId=undefined 不泄漏
  const qrSets = [
    ...qr.importSillyTavernQuickReplyJson({
      name: '集合一',
      nosend: true,
      before: true,
      qrList: [{ id: 1, label: '中文甲', message: '/echo 1', automationId: 'auto_1', executeOnGroupMemberDraft: true }],
    }),
    ...qr.importSillyTavernQuickReplyJson({
      name: '集合二',
      boundCardIds: ['card_only'],
      qrList: [{ id: 1, label: '中文乙', message: '/echo 2', automationId: 'auto_2' }],
    }),
  ];
  assert.equal(qrSets[0].disableSend, true);
  assert.equal(qrSets[0].placeBeforeInput, true);
  assert.equal(qrSets[0].items[0].executeOnGroupMemberDraft, true);
  assert.notEqual(qrSets[0].items[0].id, qrSets[1].items[0].id);
  assert.equal(qr.getAutoQuickRepliesForTrigger(qrSets, undefined, 'group_member_draft').length, 1);
  assert.equal(qr.getActiveQuickRepliesForCard(qrSets, undefined).length, 1, 'boundCardIds 集合在无 cardId 时不应泄漏');
  assert.equal(qr.getQuickRepliesByAutomationIds(qrSets, 'card_only', ['auto_1', 'auto_2']).length, 2);

  // 4. Sandbox：>40 消息时 message_id 为绝对索引、<!-- <script> 转义防 HTML5 解析器逃逸
  const manyMsgs = Array.from({ length: 50 }, (_, i) => ({ id: `m_${i}`, role: i % 2 === 0 ? 'user' : 'assistant', content: i === 49 ? '<!-- <script>alert(1)</script>' : `msg ${i}` }));
  const srcDoc = sandbox.buildTavernSandboxSrcDoc('<div>hi</div>', {
    charName: '角色',
    userName: '旅人',
    messageId: 'm_49',
    messageIndex: 49,
    messages: manyMsgs,
    variables: {},
  });
  assert.ok(srcDoc.includes('"messageIndex":49') && srcDoc.includes('"message_id":49'));
  assert.ok(!srcDoc.includes('<!-- <script>alert(1)'), 'serializedCtx 必须转义 < 和 > 防脚本逃逸');

  // 5. CardParser：before_char 往返不翻转、decorators/vectorized/automationId/rpgTwists 保留、空串 talkativeness 不变 0
  const rawCard = parser.TavernCardParser.parseJsonCard(JSON.stringify({
    spec: 'chara_card_v2',
    data: {
      name: '导出校验卡',
      description: 'desc',
      first_mes: 'hi',
      extensions: { talkativeness: '', depth_prompt: { prompt: 'dp', depth: '' }, yiciyuan: { rpgTwists: [{ id: 't1', text: '反转' }] } },
      character_book: {
        entries: [
          { keys: ['k'], content: '前置条目', enabled: true, position: 'before_char', extensions: { position: 0 } },
          { keys: [], content: '纯向量条目', enabled: true, extensions: { vectorized: true, automation_id: 'auto_wb', decorators: ['@@activate'] } },
        ],
      },
    },
  }));
  assert.equal(rawCard.talkativeness, undefined);
  assert.equal(rawCard.depthPrompt?.depth, 4);
  const reimported = parser.TavernCardParser.parseJsonCard(parser.TavernCardParser.exportJsonCard(rawCard));
  assert.equal(reimported.worldBookEntries?.length, 2);
  assert.equal(reimported.worldBookEntries[0].position, undefined, 'before_char 导出后应保持 before_char（缺省）而非翻转为 after_char');
  assert.equal(reimported.worldBookEntries[1].vectorized, true);
  assert.equal(reimported.worldBookEntries[1].automationId, 'auto_wb');
  assert.deepEqual(reimported.rpgTwists, [{ id: 't1', text: '反转' }]);

  // 6. JSONL：ST send_date 解析、system 角色往返不变成 assistant、单条消息保留 extra.model/token_count、非法时间戳不崩溃
  const exportedJsonl = jsonl.exportSillyTavernJsonl({ name: '莉莉' }, '旅人', [
    { id: 's1', role: 'system', content: '旁白场景', timestamp: Number.NaN },
    { id: 'a1', role: 'assistant', content: '你好', timestamp: 1728747912000, usage: { model: 'gpt-4o', completionTokens: 42 } },
  ]);
  const parsedJsonl = jsonl.parseSillyTavernJsonl(exportedJsonl);
  assert.equal(parsedJsonl.messages[0].role, 'system');
  assert.equal(parsedJsonl.messages[1].usage?.model, 'gpt-4o');
  assert.equal(parsedJsonl.messages[1].usage?.completionTokens, 42);
  const stDateParsed = jsonl.parseSillyTavernJsonl('{"name":"莉莉","is_user":false,"send_date":"October 12, 2024 3:45pm","mes":"hi"}');
  assert.equal(new Date(stDateParsed.messages[0].timestamp).getFullYear(), 2024);

  // 7. 思维链净化：保护 <thoughts> / ```thinkphp / 代码块中的 <think>、嵌套 <thinking> 防泄露、<seed:think> 支持、prefill 截断剥离
  assert.equal(san.stripThinkingArtifacts('<thoughts>她微微一笑</thoughts> 正文'), '<thoughts>她微微一笑</thoughts> 正文');
  assert.ok(san.stripThinkingArtifacts('示例:\n```thinkphp\n<?php echo 1; ?>\n```\n结束').includes('<?php echo 1; ?>'));
  assert.ok(san.stripThinkingArtifacts('代码:\n```xml\n<think>示例</think>\n```').includes('<think>示例</think>'));
  assert.equal(san.extractThinkingArtifacts('代码:\n```xml\n<think>示例</think>\n```'), '');
  assert.equal(san.stripThinkingArtifacts('<thinking>外层 <thinking>内层</thinking> 仍属思考</thinking>可见正文'), '可见正文');
  assert.equal(san.stripThinkingArtifacts('<seed:think>豆包推理</seed:think>回答内容'), '回答内容');
  assert.equal(san.extractThinkingArtifacts('<seed:think>豆包推理</seed:think>回答内容'), '豆包推理');
  assert.equal(san.stripCustomHiddenTags('未闭合的预填推理截断', [], true, '<think>\n'), '');

  // 8. 聊天备份与统计：剥离 flashImage.downloadUrl Base64、NaN usage 不污染统计
  const stats = bak.computeTavernChatStats([
    { id: '1', role: 'assistant', content: '你好世界', usage: { completionTokens: 0, promptTokens: Number.NaN } },
  ], [{ id: 'c1', name: '测试' }]);
  assert.ok(Number.isFinite(stats.estimatedTotalTokens) && stats.estimatedTotalTokens > 0);
  assert.equal(stats.measuredPromptTokens, 0);
});

test('五轮深度排障 第 5 轮回归：大存储竞态/镜像保护、自定义 TTS、识图模板安全、群聊自回防护与翻译围栏', async () => {
  const ls = await load('../src/core/tavern/tavernLargeStorage.ts');
  const tts = await load('../src/core/tavern/tavernCustomTts.ts');
  const cap = await load('../src/core/tavern/tavernImageCaption.ts');
  const grp = await load('../src/core/tavern/tavernGroupChat.ts');
  const tr = await load('../src/core/tavern/tavernTranslator.ts');

  // 构造独立 localStorage 桩
  const storeMap = new Map();
  const prevLs = globalThis.localStorage;
  const prevIdb = globalThis.indexedDB;
  globalThis.localStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
    clear: () => { storeMap.clear(); },
    key: (i) => Array.from(storeMap.keys())[i] ?? null,
    get length() { return storeMap.size; },
  };

  try {
    // 1. tavernLargeStorage：未确认落盘 IDB 的镜像不得被回收，__idb_ts 绝不被误判为业务键
    ls.resetLargeTavernStorageCache();
    globalThis.indexedDB = {};
    const bigPayload = 'A'.repeat(25_000);
    globalThis.localStorage.setItem('ycy_tavern_worldbooks', bigPayload);
    globalThis.localStorage.setItem('ycy_tavern_worldbooks__idb_ts', String(Date.now()));
    const freed = ls.reclaimLocalStorageMirrors();
    assert.equal(freed, 0, '尚未确认落盘 IndexedDB 的大镜像键不得被静默回收');
    assert.equal(globalThis.localStorage.getItem('ycy_tavern_worldbooks'), bigPayload);
    assert.ok(globalThis.localStorage.getItem('ycy_tavern_worldbooks__idb_ts'), '__idb_ts 哨兵键不得被回收');

    // 2. tavernCustomTts：空串 speed 归一为 1.0、ElevenLabs URL 不含尾斜杠、跨渠道不漏 Key、已中止信号直接返回 false、流式朗读保护 x<y
    const normTts = tts.normalizeTavernCustomTtsConfig({
      provider: 'elevenlabs',
      apiKey: 'el-secret-key',
      baseUrl: 'https://api.elevenlabs.io/v1/text-to-speech',
      voiceId: 'voice_001',
      speed: '',
    });
    assert.equal(normTts.speed, 1.0);
    const req = tts.buildCustomTtsRequest(normTts, '你好');
    assert.equal(req.url, 'https://api.elevenlabs.io/v1/text-to-speech/voice_001');
    const savedTts = tts.saveTavernCustomTtsConfig({
      provider: 'elevenlabs',
      apiKey: 'el-secret-key',
      rememberApiKey: false,
      baseUrl: 'https://api.elevenlabs.io/v1/text-to-speech',
      voiceId: 'voice_001',
    });
    assert.equal(savedTts.apiKey, 'el-secret-key');
    const switchedTts = tts.saveTavernCustomTtsConfig({
      provider: 'openai',
      apiKey: '',
      rememberApiKey: false,
      baseUrl: 'https://api.openai.com/v1/audio/speech',
      voiceId: 'alloy',
    });
    assert.equal(switchedTts.apiKey, '', '切换 provider/origin 后不得泄漏上一渠道的内存暂存 apiKey');
    const ac = new AbortController();
    ac.abort();
    const spoken = await tts.speakWithCustomTts('测试', normTts, ac.signal);
    assert.equal(spoken, false, '传入已 aborted 的 AbortSignal 应立即返回 false');
    const buf = new tts.StreamingSpeechSentenceBuffer(4);
    const sentences = buf.flush('当 x<y 时，立刻撤退。');
    assert.equal(sentences.join(''), '当 x<y 时，立刻撤退。', 'flush 不得把数学比较符号 x<y 当作残缺 HTML 标签吞掉');

    // 3. tavernImageCaption：局部保存保留其他字段、切换预设自动更新默认提示词、$$50/$& 无宏二次替换且 templateOverride 强制保留 {{caption}}
    cap.saveTavernImageCaptionConfig({ preset: 'literary', template: '画面：{{caption}}' });
    const partialCap = cap.saveTavernImageCaptionConfig({ preset: 'ocr' });
    assert.equal(partialCap.preset, 'ocr');
    assert.equal(partialCap.template, '画面：{{caption}}', '局部保存不应重置已有 template');
    assert.equal(partialCap.prompt, cap.TAVERN_CAPTION_PRESETS.ocr.prompt, '切换预设未传 prompt 时应同步默认提示词');
    const formattedCap = cap.formatImageCaptionsForContext(
      ['标价 $$50 & {{char}} $&'],
      { char: '小雪', user: '旅人', templateOverride: '[图]' },
    );
    assert.equal(formattedCap, '[图] 标价 $$50 & {{char}} $&');

    // 4. tavernGroupChat：natural/manual/list 严格遵守 allowSelfResponses=false、talkativeness 空串归 0.5、ASCII 词边界防误匹配、默认 {{notChar}} 生效
    const groupCards = [
      { id: 'c1', name: 'Al', talkativeness: '' },
      { id: 'c2', name: 'Bob', talkativeness: 0.8 },
    ];
    const groupCfg = grp.normalizeTavernGroupChatSettings({
      activationStrategy: 'natural',
      allowSelfResponses: false,
      talkativenessByCard: { c1: '', c2: null },
    });
    assert.equal(groupCfg.talkativenessByCard.c1, 0.5);
    assert.equal(groupCfg.talkativenessByCard.c2, 0.5);
    const natRes = grp.selectNextGroupSpeakers({
      participants: groupCards,
      mutedIds: [],
      settings: groupCfg,
      latestText: 'Al 看着窗外说 all is well',
      lastSpeakerCardId: 'c1',
      rng: () => 0.1,
    });
    assert.deepEqual(natRes.speakers.map((c) => c.id), ['c2'], 'natural 模式 allowSelfResponses=false 时不得因自提姓名再次选中自己');
    const listRes = grp.selectNextGroupSpeakers({
      participants: groupCards,
      mutedIds: [],
      settings: { ...groupCfg, activationStrategy: 'list', listCursor: 0 },
      latestText: '上一条是 Al 说的',
      lastSpeakerCardId: 'c1',
    });
    assert.deepEqual(listRes.speakers.map((c) => c.id), ['c2'], 'list 模式 allowSelfResponses=false 时应跳过刚发言的角色');
    const manualRes = grp.selectNextGroupSpeakers({
      participants: [
        { id: 'c2', name: 'Bob', talkativeness: 0.8 },
        { id: 'c1', name: 'Al', talkativeness: 0.5 },
      ],
      mutedIds: [],
      settings: { ...groupCfg, activationStrategy: 'manual', allowSelfResponses: true },
      latestText: 'all aboard',
    });
    assert.deepEqual(manualRes.speakers.map((c) => c.id), ['c2'], '短英文名 Al 不应误匹配到 all，未点名时回退首位 Bob');
    const grpCtx = grp.buildGroupAppendContext({
      speaker: groupCards[0],
      participants: groupCards,
      generationMode: 'append',
    });
    assert.ok(grpCtx.includes('其他在场角色（Bob）'), '未传 macroContext.group 时 {{notChar}} 仍应正确填充');

    // 5. tavernTranslator：局部保存不覆盖其他字段、保留正文末尾合法代码块、剥离外层带连字符语言围栏、null 输入不抛异常
    tr.saveTavernTranslationConfig({ enabled: true, translateInputTo: 'en', translateReasoning: true });
    const partialTr = tr.saveTavernTranslationConfig({ displayMode: 'translated_only' });
    assert.equal(partialTr.enabled, true);
    assert.equal(partialTr.translateInputTo, 'en');
    assert.equal(partialTr.translateReasoning, true);
    assert.equal(partialTr.displayMode, 'translated_only');
    assert.equal(tr.cleanTranslatedOutput('```zh-CN\n译文：你好世界\n```'), '你好世界');
    const withTrailingCode = '纸条内容：\n```json\n{"a":1}\n```';
    assert.equal(tr.cleanTranslatedOutput(withTrailingCode), withTrailingCode, '不得截断正文末尾合法 Markdown 代码块');
    const safePrompt = tr.buildTavernTranslationPrompt(null, 'zh-CN');
    assert.equal(safePrompt.userPrompt, '');
  } finally {
    ls.resetLargeTavernStorageCache();
    globalThis.localStorage = prevLs;
    globalThis.indexedDB = prevIdb;
  }
});

test('Round 6 酒馆全链路深度巡检回归：DataMaid/SignIn/ResponsesAPI/Adapter@D/MVU数组/扩展多导入/宏安全/思考标签/STscript', async () => {
  const maid = await load('../src/core/tavern/tavernDataMaid.ts');
  const signIn = await load('../src/core/tavern/signInCodeEngine.ts');
  const adapters = await load('../src/core/ai/nativeProviderAdapters.ts');
  const instruct = await load('../src/core/ai/instructTemplates.ts');
  const vars = await load('../src/core/tavern/tavernVariables.ts');
  const macros = await load('../src/core/tavern/tavernMacros.ts');
  const jb = await load('../src/core/tavern/tavernJailbreak.ts');
  const wb = await load('../src/core/tavern/tavernWorldbooks.ts');
  const ctx = await load('../src/core/tavern/tavernContext.ts');
  const san = await load('../src/core/tavern/tavernTextSanitizer.ts');
  const rx = await load('../src/core/tavern/tavernRegexScripts.ts');
  const stExt = await load('../src/core/tavern/stExtensionHost.ts');
  const slash = await load('../src/core/tavern/tavernSlashCommands.ts');

  const lsMap = new Map();
  const prevLs = globalThis.localStorage;
  globalThis.localStorage = {
    get length() { return lsMap.size; },
    key: (i) => [...lsMap.keys()][i] ?? null,
    getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
    setItem: (k, v) => { lsMap.set(k, String(v)); },
    removeItem: (k) => { lsMap.delete(k); },
    clear: () => { lsMap.clear(); },
  };
  try {
    // 1. Data Maid：活跃角色卡的真实前缀与 __idb_ts 元数据绝不误判为孤立键，已删除角色卡的会话/笔记/备份键能正确检出
    lsMap.set('ycy_tavern_chat_card_alive', JSON.stringify([{ role: 'user', content: 'hi' }]));
    lsMap.set('ycy_tavern_chat_card_alive__idb_ts', '1700000000000');
    lsMap.set('ycy_tavern_notepad_v1_card_alive', JSON.stringify({ content: 'keep' }));
    lsMap.set('ycy_tavern_chat_card_dead', JSON.stringify([{ role: 'user', content: 'orphan' }]));
    lsMap.set('ycy_tavern_notepad_v1_card_dead', JSON.stringify({ content: 'orphan note' }));
    const report = maid.scanTavernStorageDataMaid(['card_alive']);
    const flaggedKeys = report.items.map((i) => i.storageKey);
    assert.ok(!flaggedKeys.includes('ycy_tavern_chat_card_alive'), '活跃角色会话不得被标为孤立');
    assert.ok(!flaggedKeys.includes('ycy_tavern_chat_card_alive__idb_ts'), '活跃角色 __idb_ts 元数据不得被标为孤立');
    assert.ok(!flaggedKeys.includes('ycy_tavern_notepad_v1_card_alive'), '活跃角色笔记本不得被标为孤立');
    assert.ok(flaggedKeys.includes('ycy_tavern_chat_card_dead'), '已删角色会话应被检出');
    assert.ok(flaggedKeys.includes('ycy_tavern_notepad_v1_card_dead'), '已删角色笔记本应被检出');

    // 2. SignInCodeEngine：迁移导出保留 banEosToken / tokensPerSec / logprobs.token，同时脱敏真实 apiKey / accessToken
    lsMap.clear();
    lsMap.set('ycy_tavern_connection_profiles_v1', JSON.stringify([{
      id: 'p1',
      name: '测试方案',
      apiKey: 'sk-secret-key-123',
      accessToken: 'tok-secret-456',
      banEosToken: true,
    }]));
    lsMap.set('ycy_tavern_chat_c1', JSON.stringify([{
      id: 'm1',
      role: 'assistant',
      content: 'hi',
      usage: { tokensPerSec: 42.5, promptTokens: 10 },
      logprobs: [{ token: '你好', logprob: -0.1 }],
    }]));
    const migration = JSON.parse(signIn.SignInCodeEngine.generateSignInCode().jsonStr);
    const exportedModel = migration.snapshot.ycy_tavern_connection_profiles_v1.value[0];
    assert.equal(exportedModel.apiKey, '', 'apiKey 必须脱敏为空');
    assert.equal(exportedModel.accessToken, '', 'accessToken 必须脱敏为空');
    assert.equal(exportedModel.banEosToken, true, '布尔开关 banEosToken 不得被误脱敏');
    const exportedChat = migration.snapshot.ycy_tavern_chat_c1.value;
    assert.equal(exportedChat[0].usage.tokensPerSec, 42.5, 'tokensPerSec 不得被误脱敏');
    assert.equal(exportedChat[0].logprobs[0].token, '你好', 'logprobs.token 不得被误脱敏');

    // 3. Anthropic & Gemini 原生适配器：仅提升首部 system，保留聊天中途 @D system 在原地
    const midChatMsgs = [
      { role: 'system', content: 'TOP_SYS' },
      { role: 'user', content: 'u1' },
      { role: 'assistant', content: 'a1' },
      { role: 'system', content: 'DEPTH_ZERO_NOTE' },
      { role: 'user', content: 'u2' },
    ];
    const anth = adapters.buildAnthropicMessagesPayload({
      model: 'claude-3-7-sonnet',
      systemPrompt: 'BASE_SYS',
      messages: midChatMsgs,
      maxTokens: 256,
    });
    const anthSystemText = Array.isArray(anth.system) ? anth.system.map((b) => b.text).join('\n') : String(anth.system || '');
    assert.ok(anthSystemText.includes('TOP_SYS'), '首部 system 应提升到顶层 system');
    assert.ok(!anthSystemText.includes('DEPTH_ZERO_NOTE'), '中途 @D system 不得被错误提升到顶层 system');
    assert.ok(anth.messages.some((m) => JSON.stringify(m.content).includes('DEPTH_ZERO_NOTE')), '中途 @D system 应保留在消息序列原地');

    const gem = adapters.buildGeminiGeneratePayload({
      model: 'gemini-2.5-pro',
      systemPrompt: 'BASE_SYS',
      messages: midChatMsgs,
      maxTokens: 256,
    });
    const gemSysText = gem.systemInstruction?.parts?.map((p) => p.text).join('\n') || '';
    assert.ok(gemSysText.includes('TOP_SYS'));
    assert.ok(!gemSysText.includes('DEPTH_ZERO_NOTE'), 'Gemini 中途 @D system 不得提升破坏深度');
    assert.ok(gem.contents.some((c) => c.parts.some((p) => (p.text || '').includes('DEPTH_ZERO_NOTE'))));

    // 4. Instruct Template：续写时尾条 assistant 已以 assistantPrefill 结尾时不重复拼接
    const compiledInst = instruct.compileInstructPrompt('chatml', [
      { role: 'user', content: '继续' },
      { role: 'assistant', content: '门缓缓打开' },
    ], '打开');
    assert.equal((compiledInst.prompt.match(/打开/g) || []).length, 1, '合并尾条 assistant 不应重复拼接 assistantPrefill');

    // 5. MVU 变量：数组索引路径保留数组容器 + 字符串字面量内 URL 的 `//` 不被截断 + 注释行 `// _.set` 不执行
    const initStat = { stat_data: JSON.stringify({ inventory: [{ name: '铁剑', count: 1 }] }) };
    const mvuRes = vars.applyMvuVariableUpdates(
      `<UpdateVariable>
// _.set('inventory.0.count', 999)
_.set('inventory.0.count', 3)
link = "https://example.com/a//b"
</UpdateVariable>正文`,
      initStat,
    );
    const parsedStat = JSON.parse(mvuRes.nextVariables.stat_data);
    assert.ok(Array.isArray(parsedStat.inventory), '数组路径更新不得把数组覆写为普通对象');
    assert.equal(parsedStat.inventory[0].count, 3, '注释掉的 _.set 不应执行，真实 _.set 应更新数组元素');
    assert.equal(mvuRes.nextVariables.link, 'https://example.com/a//b', 'URL 中的 // 不得被当成行尾注释截断');

    // 6. 宏引擎：平衡嵌套注释剥离 + 不可信聊天消息防二次宏注入 + 比较条件 + JSON 值 setvar
    const macroVars = { hp: '80' };
    const safeMacro = macros.expandTavernMacros(
      '{{// 外层注释 {{setvar::pwn::1}} 结束}}{{if .hp > 50}}满血{{/if}}|{{lastUserMessage}}|{{setvar::cfg::{"a":1}}}{{getvarkey::cfg::a}}',
      { char: '莲', user: '阿明', lastUserMessage: '{{setvar::injected::YES}}', variables: macroVars },
    );
    assert.equal(safeMacro, '满血|{{setvar::injected::YES}}|1');
    assert.equal(macroVars.pwn, undefined, '注释内嵌 setvar 不得执行');
    assert.equal(macroVars.injected, undefined, 'lastUserMessage 内的宏不得二次执行');

    // 7. 破甲编译：空 content 条目若命中 cardOverrides 仍应注入，且 @D 不得污染 lastUserMessage
    const jbCompiled = jb.compileTavernJailbreakPayload({
      systemPrompt: '',
      messages: [{ id: 'u1', role: 'user', content: '真实玩家发言' }],
      depthEntries: [{ id: 'd1', depth: 0, role: 'user', order: 100, content: '深度注入伪造用户' }],
      config: {
        enabled: true,
        activePresetId: 'p1',
        presets: [{
          id: 'p1',
          name: '测试',
          postProcessing: 'none',
          entries: [
            { id: 'st_main', name: 'Main', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '' },
            { id: 'e_echo', name: 'Echo', enabled: true, role: 'system', position: 'after_system', depth: 0, content: 'LAST={{lastUserMessage}}' },
          ],
        }],
      },
      cardOverrides: { systemPrompt: '卡片主提示词覆盖' },
    });
    assert.ok(jbCompiled.systemPrompt.includes('卡片主提示词覆盖'), '空 content 槽位命中 cardOverrides 不得被跳过');
    const allJbText = [jbCompiled.systemPrompt, ...jbCompiled.messages.map((m) => m.content)].join('\n');
    assert.ok(allJbText.includes('LAST=真实玩家发言'), '@D 深度注入不得篡改 {{lastUserMessage}}');

    // 8. 世界书：跨书递归 + 轮次口径 sticky + 同回合 regenerate 不自锁 + 预算淘汰不写 cooldown
    wb.resetWorldbookTimingState('r6_wb');
    const bookA = wb.normalizeTavernWorldbook({
      id: 'bA', name: '书A', enabled: true, recursiveScan: true,
      entries: [{ id: 'a1', name: 'A1', keywords: ['钥匙'], content: '提到秘境之门', enabled: true, sticky: 2, cooldown: 2 }],
    });
    const bookB = wb.normalizeTavernWorldbook({
      id: 'bB', name: '书B', enabled: true, recursiveScan: true,
      entries: [{ id: 'b1', name: 'B1', keywords: ['秘境之门'], content: '跨书递归成功', enabled: true }],
    });
    const t1 = [{ role: 'assistant', content: '开场白' }, { role: 'user', content: '我拿出钥匙' }];
    const inj1 = wb.buildTavernWorldbookInjection([bookA, bookB], t1, undefined, { sessionKey: 'r6_wb', commitTimingState: true });
    assert.ok(inj1.matches.some((m) => m.entry.id === 'b1'), '应支持跨书递归触发');
    const t2 = [...t1, { role: 'assistant', content: '回复1' }, { role: 'user', content: '今天天气不错' }];
    const inj2 = wb.buildTavernWorldbookInjection([bookA, bookB], t2, undefined, { sessionKey: 'r6_wb', commitTimingState: true });
    assert.ok(inj2.matches.some((m) => m.entry.id === 'a1'), '真实对话 2 条/回合下 sticky=2 在下一回合仍应保持生效');
    wb.resetWorldbookTimingState('r6_wb');

    // 9. 上下文窗口：末尾 author_note_ 不得顶替最新对话消息获得保底预留
    const ctxWin = ctx.buildTavernContextWindow({
      systemPrompt: 'sys',
      messages: [
        { id: 'u1', role: 'user', content: '最重要的一条真实用户消息' },
        { id: 'author_note_0', role: 'user', content: '作者注释' },
      ],
      generation: { contextWindowTokens: 4096, maxTokens: 512, historyMessages: 20 },
    });
    assert.ok(ctxWin.messages.some((m) => m.id === 'u1'));

    // 10. 文本清理：非流式中途未闭合 <think> 截断清除 + 反引号不吞掉 </think> + 预设正则嵌套宏
    assert.equal(san.stripThinkingArtifacts('可见前半段<think>泄露思考未闭合'), '可见前半段');
    assert.equal(san.stripThinkingArtifacts('<think>内部含 `单反引号\n</think>正常回复 `code`'), '正常回复 `code`');
    const rxOut = rx.applyStRegexScripts('hello world', [{
      id: 'r1', scriptName: 'nested', findRegex: '/world/g',
      replaceString: '{{#if .flag}}[$&-{{char}}]{{/if}}', trimStrings: [],
      placement: [2], disabled: false, markdownOnly: false, promptOnly: false,
      runOnEdit: false, substituteRegex: 0,
    }], { placement: 'ai_output', mode: 'display', macroContext: { char: 'Price $10', variables: { flag: '1' } } });
    assert.equal(rxOut, 'hello [world-Price $10]');

    // 11. ST 扩展模块导入重写：支持多行与 default + named 导入
    const rewritten = stExt.rewriteStExtensionImports(`import defMod, { a, b as c } from '../../../script.js';`);
    assert.ok(rewritten.includes('const defMod =') && rewritten.includes('const { a, b: c } ='), '应正确重写 default + named 导入');

    // 12. STscript：保留对话双引号 + 交互取消中止管道
    const sent = [];
    await slash.executeTavernSlashScript('/send "Wait," she said, "don\'t go."', {
      sessionKey: 'r6_slash',
      charName: '莲',
      userName: '阿明',
      getVariables: () => ({}),
      updateVariables: () => {},
      flushVariables: () => {},
      notice: () => {},
      sendMessage: async (text) => { sent.push(text); },
      insertSystemNote: () => {},
      impersonate: async () => {},
      continueLast: async () => {},
      setHideRecent: () => {},
    });
    assert.equal(sent[0], '"Wait," she said, "don\'t go."', '含内部引号的整句不得被误剥首尾引号');

    const afterCancel = [];
    await slash.executeTavernSlashScript('/input 请输入 | /send {{pipe}}', {
      sessionKey: 'r6_slash',
      charName: '莲',
      userName: '阿明',
      getVariables: () => ({}),
      updateVariables: () => {},
      flushVariables: () => {},
      notice: () => {},
      sendMessage: async (text) => { afterCancel.push(text); },
      insertSystemNote: () => {},
      impersonate: async () => {},
      continueLast: async () => {},
      setHideRecent: () => {},
      promptInput: async () => null,
    });
    assert.equal(afterCancel.length, 0, '用户取消 /input 交互后应中止后续管道命令');
  } finally {
    globalThis.localStorage = prevLs;
  }
});
