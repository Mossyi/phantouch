import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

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

test('Wave 11 #1: STscript /run, /: shorthand, and /qr-create programmatic Quick Replies', async () => {
  const {
    findQuickReplyByTarget,
    createQuickReplyProgrammatically,
  } = await loadBundledModule('../src/core/tavern/tavernQuickReplies.ts');
  const { executeTavernSlashScript, isTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  assert.equal(isTavernSlashScript('/:buff'), true);
  let sets = [
    {
      id: 'set-1',
      name: 'RPG',
      enabled: true,
      items: [
        { id: 'qr-1', label: 'buff', message: '/calc 10 + 15', isHidden: true },
      ],
      updatedAt: 1,
    },
  ];
  const hit = findQuickReplyByTarget(sets, 'RPG.buff');
  assert.ok(hit && hit.item.label === 'buff');

  const host = {
    notice: () => {},
    getVariables: () => ({}),
    updateVariables: () => {},
    resolveQuickReplyScript: (target) => findQuickReplyByTarget(sets, target)?.item.message || null,
    createQuickReply: (params) => {
      const res = createQuickReplyProgrammatically(sets, params);
      sets = res.sets;
      return `created:${res.setName}:${params.label}`;
    },
  };

  const runRes = await executeTavernSlashScript('/:buff', host);
  assert.equal(runRes.handled, true);
  assert.equal(runRes.pipe, '25');

  const createRes = await executeTavernSlashScript('/qr-create set=RPG label=heal /calc 50 * 2', host);
  assert.equal(createRes.handled, true);
  assert.equal(findQuickReplyByTarget(sets, 'heal')?.item.message, '/calc 50 * 2');
});

test('Wave 11 #2: ST 1.19 World Info scripting (/findwi, /getwi, /setwi, /createwi)', async () => {
  const {
    createTavernWorldbook,
    findWorldbookEntryByQuery,
    updateWorldbookEntryContent,
    appendQuickWorldbookEntry,
  } = await loadBundledModule('../src/core/tavern/tavernWorldbooks.ts');
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  let books = [createTavernWorldbook('星穹学院')];
  const host = {
    notice: () => {},
    getVariables: () => ({}),
    updateVariables: () => {},
    queryWorldbookEntry: (query, bookName) => {
      const hit = findWorldbookEntryByQuery(books, query, { bookName });
      return hit
        ? { found: true, bookName: hit.book.name, entryName: hit.entry.name, content: hit.entry.content, enabled: hit.entry.enabled }
        : { found: false, content: '' };
    },
    mutateWorldbookEntry: ({ query, bookName, content, enabled }) => {
      const hit = findWorldbookEntryByQuery(books, query, { bookName });
      if (!hit) return 'not found';
      books = updateWorldbookEntryContent(books, hit.book.id, hit.entry.id, { content, enabled });
      return 'updated';
    },
    createWorldbookEntry: ({ bookName, name, keywords, content }) => {
      const res = appendQuickWorldbookEntry(books, { bookName, name, keywords, content });
      books = res.books;
      return `added:${res.entry.name}`;
    },
  };

  const cRes = await executeTavernSlashScript('/createwi key=银钥匙 comment=银钥匙 钟楼密室的入口钥匙。', host);
  assert.equal(cRes.handled, true);

  const gRes = await executeTavernSlashScript('/getwi 银钥匙', host);
  assert.equal(gRes.pipe, '钟楼密室的入口钥匙。');

  const sRes = await executeTavernSlashScript('/setwi key=银钥匙 enabled=off 已使用并折断。', host);
  assert.equal(sRes.pipe, 'updated');

  const gRes2 = await executeTavernSlashScript('/getwi 银钥匙', host);
  assert.equal(gRes2.pipe, '已使用并折断。');
  assert.equal(findWorldbookEntryByQuery(books, '银钥匙')?.entry.enabled, false);
});

test('Wave 11 #3 & #4: /random, /calc safe arithmetic, /char-info, and AI Alternate Greeting Tools', async () => {
  const { executeTavernSlashScript, evaluateSafeArithmeticExpression } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');
  const { buildAlternateGreetingPrompt, parseAlternateGreetingReply } = await loadBundledModule('../src/core/tavern/tavernCardWriter.ts');

  assert.equal(evaluateSafeArithmeticExpression('(10 + 5) * 2 - 4 / 2'), 28);
  assert.equal(evaluateSafeArithmeticExpression('10 / 0'), null);
  assert.equal(evaluateSafeArithmeticExpression('alert(1)'), null);

  const host = {
    notice: () => {},
    getVariables: () => ({}),
    updateVariables: () => {},
    rng: () => 0.5,
    getCharacterInfo: (f) => (f === 'name' ? '雪乃' : '冷清温柔的剑士'),
  };
  const rRand = await executeTavernSlashScript('/random 晴天, 雨夜, 雾晨', host);
  assert.equal(rRand.pipe, '雨夜');

  const rCalc = await executeTavernSlashScript('/calc (12 + 8) * 1.5', host);
  assert.equal(rCalc.pipe, '30');

  const rInfo = await executeTavernSlashScript('/char-info name', host);
  assert.equal(rInfo.pipe, '雪乃');

  const { systemPrompt, userPrompt } = buildAlternateGreetingPrompt(
    { name: '雪乃', description: '学院首席剑士', personality: '外冷内热', scenario: '星穹学院', firstMessage: '你好' },
    '雨夜咖啡馆重逢',
  );
  assert.match(systemPrompt, /备用开场白/);
  assert.match(userPrompt, /雨夜咖啡馆重逢/);
  assert.equal(
    parseAlternateGreetingReply('<think>构思场景</think>```md\n雨滴敲打着窗棂，她抬眸看向 {{user}}。\n```'),
    '雨滴敲打着窗棂，她抬眸看向 {{user}}。',
  );

  const cardsSrc = (fs.readFileSync(path.resolve('src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernCardStudioModal.tsx'), 'utf8'));
  assert.match(cardsSrc, /✨ AI 生成开场白/);
  assert.match(cardsSrc, /buildAlternateGreetingPrompt/);
});
