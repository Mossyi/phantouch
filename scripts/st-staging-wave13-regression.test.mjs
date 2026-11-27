import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const createMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (index) => ([...map.keys()][index] ?? null),
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMemoryStorage();
}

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

test('Wave 13 #1: Context cutoff divider accurately locates first in-context message', async () => {
  const { computeTavernContextCutoffMessageId } = await loadBundledModule('../src/core/tavern/tavernContext.ts');

  const msgs = Array.from({ length: 26 }, (_, idx) => ({
    id: `m_${idx + 1}`,
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `这是第 ${idx + 1} 轮剧情对话内容，包含人物行动、心理与环境细节。`,
  }));

  // historyMessages=20 强制只保留最近 20 条（m_7..m_26），丢弃前 6 条
  const cutoffByCount = computeTavernContextCutoffMessageId(
    msgs,
    { contextWindowTokens: 32_768, maxTokens: 1024, historyMessages: 20 },
    1000,
    256,
  );
  assert.equal(cutoffByCount.droppedCount, 6);
  assert.equal(cutoffByCount.includedCount, 20);
  assert.equal(cutoffByCount.firstIncludedMessageId, 'm_7');

  // 全部在窗口内时返回 null
  const noCutoff = computeTavernContextCutoffMessageId(
    msgs.slice(0, 4),
    { contextWindowTokens: 32_768, maxTokens: 1024, historyMessages: 20 },
    1000,
    256,
  );
  assert.equal(noCutoff.droppedCount, 0);
  assert.equal(noCutoff.firstIncludedMessageId, null);
});

test('Wave 13 #2: Worldbook Apply Current Sorting reindex & rename impact tracking', async () => {
  const {
    createTavernWorldbookEntry,
    applyWorldbookEntryOrderReindex,
    collectWorldbookRenameImpact,
  } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');

  const entries = [
    { ...createTavernWorldbookEntry(), id: 'e1', name: '雪原遗迹', order: 5, priority: 20 },
    { ...createTavernWorldbookEntry(), id: 'e2', name: '暗影契约', order: 99, priority: 80 },
    { ...createTavernWorldbookEntry(), id: 'e3', name: '星穹钟楼', order: 40, priority: 50 },
  ];

  const ascByPriority = applyWorldbookEntryOrderReindex(entries, {
    start: 100,
    step: 20,
    direction: 'asc',
    sortBy: 'priority',
  });
  assert.deepEqual(ascByPriority.entries.map((e) => e.id), ['e2', 'e3', 'e1']);
  assert.deepEqual(ascByPriority.entries.map((e) => e.order), [100, 120, 140]);

  const descCurrent = applyWorldbookEntryOrderReindex(entries, {
    start: 10,
    step: 5,
    direction: 'desc',
    sortBy: 'current',
  });
  assert.deepEqual(descCurrent.entries.map((e) => e.order), [20, 15, 10]);

  const impact = collectWorldbookRenameImpact(
    { id: 'wb1', name: '设定集', boundCardIds: ['c1'], boundPersonaIds: ['p1', 'p2'], boundChatIds: ['chat1'] },
    [{ id: 'c1', name: '莲' }],
  );
  assert.deepEqual(impact.boundCardNames, ['莲']);
  assert.equal(impact.boundPersonaCount, 2);
  assert.equal(impact.boundChatCount, 1);
});

test('Wave 13 #3: Author Note template library built-ins and custom persistence', async () => {
  const {
    BUILT_IN_AUTHOR_NOTE_TEMPLATES,
    saveCustomAuthorNoteTemplate,
    deleteCustomAuthorNoteTemplate,
    listAllAuthorNoteTemplates,
  } = await loadBundledModule('../src/core/tavern/tavernAuthorNote.ts');

  globalThis.localStorage.clear();
  assert.ok(BUILT_IN_AUTHOR_NOTE_TEMPLATES.length >= 5);

  const saved = saveCustomAuthorNoteTemplate('雨夜电影感', '保持胶片颗粒感与极简对白，留白为主。');
  assert.equal(saved.length, 1);
  assert.equal(listAllAuthorNoteTemplates().length, BUILT_IN_AUTHOR_NOTE_TEMPLATES.length + 1);

  deleteCustomAuthorNoteTemplate(saved[0].id);
  assert.equal(listAllAuthorNoteTemplates().length, BUILT_IN_AUTHOR_NOTE_TEMPLATES.length);
});

test('Wave 13 #4: Universal multi-platform chat importer (ChatGPT / Character.AI / OpenAI / broken JSONL)', async () => {
  const { parseUniversalChatImport } = await loadBundledModule('../src/core/tavern/tavernJsonl.ts');

  // 1. ChatGPT conversations.json mapping tree
  const chatGptPayload = JSON.stringify([
    {
      title: '钟楼夜话',
      current_node: 'n3',
      mapping: {
        n1: { parent: null, message: { author: { role: 'system' }, content: { parts: ['你是叙事助手'] }, create_time: 1700000001 } },
        n2: { parent: 'n1', message: { author: { role: 'user' }, content: { parts: ['今晚风很大'] }, create_time: 1700000002 } },
        n3: { parent: 'n2', message: { author: { role: 'assistant' }, content: { parts: ['她替你拢了拢衣领。'] }, create_time: 1700000003 } },
      },
    },
  ]);
  const resGpt = parseUniversalChatImport(chatGptPayload, 'conversations.json');
  assert.equal(resGpt.detectedFormat, 'chatgpt_json');
  assert.equal(resGpt.messages.length, 3);
  assert.equal(resGpt.messages[2].content, '她替你拢了拢衣领。');

  // 2. Character.AI turns export (with swipes)
  const caiPayload = JSON.stringify({
    character_name: '莲',
    turns: [
      { author: { is_human: true }, candidates: [{ raw_content: '你来了？' }] },
      { author: { is_human: false }, candidates: [{ raw_content: '嗯，一直等你。' }, { raw_content: '迟到了三分钟哦。' }] },
    ],
  });
  const resCai = parseUniversalChatImport(caiPayload, 'cai.json');
  assert.equal(resCai.detectedFormat, 'character_ai_json');
  assert.equal(resCai.messages.length, 2);
  assert.equal(resCai.messages[1].candidateReplies?.length, 2);

  // 3. OpenAI messages JSON
  const oaiPayload = JSON.stringify({
    messages: [
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '欢迎回来' },
    ],
  });
  const resOai = parseUniversalChatImport(oaiPayload, 'chat.json');
  assert.equal(resOai.detectedFormat, 'openai_messages_json');
  assert.equal(resOai.messages.length, 2);

  // 4. Fault-tolerant SillyTavern JSONL with damaged final line
  const damagedJsonl = [
    JSON.stringify({ user_name: '旅人', character_name: '莲' }),
    JSON.stringify({ name: '莲', is_user: false, mes: '契约成立。' }),
    '{"name":"旅人","is_user":true,"mes":"截断损坏行',
  ].join('\n');
  const resJsonl = parseUniversalChatImport(damagedJsonl, 'damaged.jsonl');
  assert.equal(resJsonl.detectedFormat, 'sillytavern_jsonl');
  assert.equal(resJsonl.messages.length, 1);
  assert.ok(resJsonl.warnings.some((w) => w.includes('1 行损坏')));
});

test('Wave 13 #5: Quick Replies starter packs idempotency & /expression-list + /context-cutoff commands', async () => {
  const {
    BUILT_IN_QR_STARTER_PACKS,
    installBuiltInQuickReplyPack,
  } = await loadBundledModule('../src/core/tavern/tavernQuickReplies.ts');
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const first = installBuiltInQuickReplyPack([], BUILT_IN_QR_STARTER_PACKS[0].id);
  assert.equal(first.installed, true);
  assert.equal(first.sets.length, 1);
  assert.ok(first.sets[0].items.length >= 3);

  // 重复安装应幂等跳过
  const second = installBuiltInQuickReplyPack(first.sets, BUILT_IN_QR_STARTER_PACKS[0].id);
  assert.equal(second.installed, false);
  assert.equal(second.sets.length, 1);

  const notices = [];
  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (msg) => notices.push(msg),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    listExpressions: ({ filter, format }) => {
      const list = ['neutral', 'happy', 'blush', 'angry'].filter((e) => !filter || e.includes(filter));
      return format === 'json' ? JSON.stringify(list) : (format === 'csv' ? list.join(',') : list.join('、'));
    },
    getContextCutoffSummary: () => '✂️ 上下文截断红线位于 #12 楼',
  };

  const exprRes = await executeTavernSlashScript('/expression-list format=json filter=b', host);
  assert.equal(exprRes.handled, true);
  assert.equal(exprRes.pipe, '["blush"]');

  const cutoffRes = await executeTavernSlashScript('/cutoff', host);
  assert.equal(cutoffRes.handled, true);
  assert.ok(cutoffRes.pipe.includes('#12 楼'));
  assert.ok(notices.some((n) => n.includes('#12 楼')));
});
