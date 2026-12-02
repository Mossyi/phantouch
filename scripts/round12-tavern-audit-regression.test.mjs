import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = process.cwd();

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
  const source = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
};

const makeLocalStorage = (opts = {}) => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (opts.failWhen && opts.failWhen(k, v)) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(String(k), String(v));
    },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => { map.clear(); },
  };
};

test('Round12 #1: parseNarrativeTokens pairs matching action delimiters and ignores snake_case', async () => {
  const { parseNarrativeTokens } = await loadBundledModule('../src/components/tavern/TavernMessageContent.tsx');
  const tokens = parseNarrativeTokens('好呀~ 今天 *轻轻笑了一声*');
  const actionTokens = tokens.filter((t) => t.type === 'action');
  assert.equal(actionTokens.length, 1);
  assert.equal(actionTokens[0].text, '*轻轻笑了一声*');

  const snakeTokens = parseNarrativeTokens('变量 player_max_hp 设为 100');
  assert.equal(snakeTokens.some((t) => t.type === 'action'), false);
});

test('Round12 #2: executeTavernBuiltInTool guards null args and prioritizes keyword hits over unrelated constants in search_lore', async () => {
  const { executeTavernBuiltInTool } = await loadBundledModule('../src/core/tavern/tavernToolCalling.ts');
  const ctx = {
    cardId: 'card_1',
    charName: '艾琳',
    getVariables: () => ({}),
    updateVariables: () => {},
    worldbooks: [{
      id: 'wb_1',
      name: '设定书',
      description: '',
      enabled: true,
      boundCardIds: [],
      scanDepth: 6,
      tokenBudget: 4000,
      recursiveScan: false,
      entries: [
        { id: 'c1', name: '常驻1', keywords: [], secondaryKeywords: [], content: '世界观背景1', enabled: true, constant: true, priority: 100, caseSensitive: false },
        { id: 'c2', name: '常驻2', keywords: [], secondaryKeywords: [], content: '世界观背景2', enabled: true, constant: true, priority: 100, caseSensitive: false },
        { id: 'c3', name: '常驻3', keywords: [], secondaryKeywords: [], content: '世界观背景3', enabled: true, constant: true, priority: 100, caseSensitive: false },
        { id: 'c4', name: '常驻4', keywords: [], secondaryKeywords: [], content: '世界观背景4', enabled: true, constant: true, priority: 100, caseSensitive: false },
        { id: 'k1', name: '圣剑资料', keywords: ['星辰圣剑'], secondaryKeywords: [], content: '星辰圣剑封印在北境神殿深处。', enabled: true, constant: false, priority: 50, caseSensitive: false },
      ],
    }],
  };

  // null args must not throw
  const nullRoll = await executeTavernBuiltInTool('roll_dice', null, ctx);
  assert.equal(nullRoll.success, true);

  const lore = await executeTavernBuiltInTool('search_lore', { query: '星辰圣剑' }, ctx);
  assert.equal(lore.success, true);
  assert.ok(lore.summary.includes('星辰圣剑封印在北境神殿深处'), `expected keyword hit, got: ${lore.summary}`);
});

test('Round12 #3: Data Maid cleaning itemized prompts clears in-memory cache so old snapshots do not resurrect', async () => {
  const prevStorage = globalThis.localStorage;
  const storage = makeLocalStorage();
  globalThis.localStorage = storage;

  try {
    const debugMod = await loadBundledModule('../src/core/tavern/tavernPromptDebug.ts');
    debugMod.saveItemizedPromptSnapshot('card_old', {
      messageId: 'm_old',
      sentAt: Date.now(),
      provider: 'custom',
      model: 'gpt-4o',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
    });
    assert.ok(debugMod.getItemizedPromptSnapshot('card_old', 'm_old'));

    // Simulate Data Maid removing the localStorage key
    storage.removeItem(debugMod.TAVERN_ITEMIZED_PROMPTS_STORAGE_KEY);
    assert.equal(debugMod.getItemizedPromptSnapshot('card_old', 'm_old'), null);

    // Next save must NOT resurrect card_old
    debugMod.saveItemizedPromptSnapshot('card_new', {
      messageId: 'm_new',
      sentAt: Date.now(),
      provider: 'custom',
      model: 'gpt-4o',
      systemPrompt: 'sys2',
      messages: [{ role: 'user', content: 'hi2' }],
    });
    assert.equal(debugMod.getItemizedPromptSnapshot('card_old', 'm_old'), null);
    assert.ok(debugMod.getItemizedPromptSnapshot('card_new', 'm_new'));
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Round12 #4: exportTavernChatAsStory preserves prose after immersive block & parseSillyTavernJsonl strips UTF-8 BOM', async () => {
  const mod = await loadBundledModule('../src/core/tavern/tavernJsonl.ts');

  const bomJsonl = `\uFEFF{"user_name":"旅人","character_name":"莲"}\n{"name":"莲","is_user":false,"mes":"你好呀"}`;
  const parsed = mod.parseSillyTavernJsonl(bomJsonl);
  assert.equal(parsed.headerMeta?.charName, '莲');
  assert.equal(parsed.messages.length, 1);
  assert.equal(parsed.messages[0].content, '你好呀');

  const storyMd = mod.exportTavernChatAsStory(
    { id: 'c1', name: '莲' },
    '旅人',
    [{
      role: 'assistant',
      content: '第一段正文。\n\n<<<YCY_IMMERSIVE>>>\n{"mood":"开心"}\n<<<END_YCY_IMMERSIVE>>>\n\n续写出来的第二段正文。',
      timestamp: Date.now(),
    }],
    'markdown',
  );
  assert.ok(storyMd.includes('第一段正文。'));
  assert.ok(storyMd.includes('续写出来的第二段正文。'), `continuation prose after immersive block was stripped: ${storyMd}`);
  assert.equal(storyMd.includes('YCY_IMMERSIVE'), false);
});

test('Round12 #5: expandTavernMacros handles {{if .var == ""}} and decimal literals like .5 accurately', async () => {
  const { expandTavernMacros } = await loadBundledModule('../src/core/tavern/tavernMacros.ts');

  assert.equal(
    expandTavernMacros('{{if .status == ""}}EMPTY{{else}}SET{{/if}}', { variables: {} }),
    'EMPTY',
  );
  assert.equal(
    expandTavernMacros('{{if .status == "0"}}ZERO{{else}}NOT_ZERO{{/if}}', { variables: {} }),
    'NOT_ZERO',
  );
  assert.equal(
    expandTavernMacros('{{if .hp > .5}}HIGH{{else}}LOW{{/if}}', { variables: { hp: '0.8' } }),
    'HIGH',
  );
  assert.equal(
    expandTavernMacros('{{if .hp > .5}}HIGH{{else}}LOW{{/if}}', { variables: { hp: '0.2' } }),
    'LOW',
  );
});

test('Round12 #6: TavernVnStage uses safe-area insets and strips status_panel / status1 / options tags', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernVnStage.tsx'), 'utf8');
  assert.match(src, /pt-safe-header/);
  assert.match(src, /env\(safe-area-inset-bottom/);
  assert.match(src, /status_panel\|char_status\|status\[1-9\]/);
  assert.match(src, /StatusPlaceHolderImpl\|Map/);
});

test('Round12 #7: resolveComfyUiEndpoint allows percent-encoded promptId while blocking %2e traversal', async () => {
  const { resolveComfyUiEndpoint } = await loadBundledModule('../src/core/tavern/comfyUiImage.ts');
  const encoded = `history/${encodeURIComponent('job:123/abc')}`;
  const resolved = resolveComfyUiEndpoint('http://127.0.0.1:8188', encoded);
  assert.ok(resolved && resolved.includes('history/job%3A123%2Fabc'), `unexpected resolved url: ${resolved}`);
  assert.equal(resolveComfyUiEndpoint('http://127.0.0.1:8188', 'history/%2e%2e/secret'), null);
});

test('Round12 #8: selectNextGroupSpeakers natural mode shuffles rolled candidates so later members are not starved', async () => {
  const { selectNextGroupSpeakers, DEFAULT_TAVERN_GROUP_CHAT_SETTINGS } = await loadBundledModule('../src/core/tavern/tavernGroupChat.ts');
  const participants = ['a', 'b', 'c', 'd'].map((id) => ({
    id,
    name: `角色_${id}`,
    talkativeness: 1,
  }));
  // With deterministic rng returning 0.99 for rolls (all pass since talk=1) and 0.0 for shuffle swaps,
  // Fisher-Yates moves index 0 away from slot 0 so later members can be selected at index 0.
  const pickedIds = new Set();
  for (let seed = 0; seed < 20; seed += 1) {
    let step = 0;
    const rng = () => {
      step += 1;
      if (step <= 4) return 0.1; // all 4 pass talkativeness roll
      return ((seed * 37 + step * 17) % 100) / 100;
    };
    const res = selectNextGroupSpeakers({
      participants,
      mutedIds: [],
      settings: { ...DEFAULT_TAVERN_GROUP_CHAT_SETTINGS, activationStrategy: 'natural' },
      latestText: '大家好',
      maxSpeakers: 1,
      rng,
    });
    if (res.speakers[0]) pickedIds.add(res.speakers[0].id);
  }
  assert.ok(pickedIds.size >= 3, `expected later members to be fairly picked, got only: ${[...pickedIds].join(',')}`);
});

test('Round12 #9 & #10: PhoneCallOverlay stops ringtone on cleanup & freezes timer on ended; TavernChatTab filters hiddenFromAi for auto-summary & recall preview', () => {
  const phoneSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/PhoneCallOverlay.tsx'), 'utf8');
  assert.match(phoneSrc, /if \(!snapshot\.connectedAt \|\| snapshot\.phase === 'ended' \|\| snapshot\.phase === 'error'\) return;/);
  const stopToneMatches = [...phoneSrc.matchAll(/stopToneRef\.current\?\.\(\);/g)];
  assert.ok(stopToneMatches.length >= 5, `expected ringing cleanups to stop tone, got ${stopToneMatches.length}`);

  const chatSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  const memModalSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernMemoryModal.tsx'), 'utf8');
  assert.match(chatSrc, /const maybeAutoUpdateMemory = \(history: ChatMsg\[\]\) => \{[\s\S]*?const visibleHistory = history\.filter\(\(message\) => !message\.hiddenFromAi\);[\s\S]*?shouldAutoSummarizeTavernMemory\(visibleHistory, latest\)/);
  assert.match(chatSrc + '\n' + memModalSrc, /const visibleMessages = messages\.filter\(\(message\) => !message\.hiddenFromAi\);[\s\S]*?recallTavernHistory\(visibleMessages, latestUser/);
});

test('Round12 #11: saveTavernCustomTtsConfig preserves transient key on quota error & DiaryCapsuleEngine isolates load errors and rolls back failed openCapsule', async () => {
  const prevStorage = globalThis.localStorage;
  let shouldFail = false;
  const storage = makeLocalStorage({ failWhen: () => shouldFail });
  globalThis.localStorage = storage;

  try {
    const ttsMod = await loadBundledModule('../src/core/tavern/tavernCustomTts.ts');
    ttsMod.saveTavernCustomTtsConfig({
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-initial-tts',
      rememberApiKey: false,
    });
    assert.equal(ttsMod.loadTavernCustomTtsConfig().apiKey, 'sk-initial-tts');

    shouldFail = true;
    ttsMod.saveTavernCustomTtsConfig({ apiKey: 'sk-new-failed' });
    assert.equal(ttsMod.loadTavernCustomTtsConfig().apiKey, 'sk-initial-tts');
  } finally {
    globalThis.localStorage = prevStorage;
  }

  // DiaryCapsuleEngine isolation + rollback test
  const prevStorage2 = globalThis.localStorage;
  let failDiarySave = false;
  const storage2 = makeLocalStorage({ failWhen: () => failDiarySave });
  storage2.setItem('ycy_tavern_diaries', JSON.stringify([{ id: 'd1', date: '2026-01-01', author: '莲', avatar: '🌸', title: '记录1', content: '内容1' }]));
  storage2.setItem('ycy_tavern_capsules', '{broken-json');
  globalThis.localStorage = storage2;
  try {
    const { DiaryCapsuleEngine } = await loadBundledModule('../src/core/tavern/diaryCapsuleEngine.ts');
    const engine = DiaryCapsuleEngine.getInstance();
    assert.equal(engine.getDiaries().length, 1, 'corrupt capsules JSON must not wipe valid diaries');
    assert.equal(engine.getCapsules().length, 0);

    const cap = engine.createCapsule('测试胶囊', '誓言', 1);
    // Unlock it by backdating unlockAt in storage and reloading via fresh module
    storage2.setItem('ycy_tavern_capsules', JSON.stringify([{ ...cap, unlockAt: Date.now() - 10_000 }]));
    const { DiaryCapsuleEngine: FreshEngine } = await loadBundledModule('../src/core/tavern/diaryCapsuleEngine.ts');
    const eng2 = FreshEngine.getInstance();
    failDiarySave = true;
    assert.equal(eng2.openCapsule(cap.id), false);
    assert.equal(eng2.getCapsules()[0].isOpened, false, 'failed openCapsule must roll back isOpened');
  } finally {
    globalThis.localStorage = prevStorage2;
  }
});

test('Round12 #12: replaceTextInTavernMessages clears stale translatedContent & TavernSandboxFrame uses content hash + safe substituteParams', async () => {
  const { replaceTextInTavernMessages } = await loadBundledModule('../src/core/tavern/messageFinder.ts');
  const { nextMessages, matchedMessages } = replaceTextInTavernMessages(
    [{ id: 'm1', role: 'assistant', content: 'Hello Alice', translatedContent: '你好 爱丽丝' }],
    'Alice',
    'Bob',
  );
  assert.equal(matchedMessages, 1);
  assert.equal(nextMessages[0].content, 'Hello Bob');
  assert.equal(nextMessages[0].translatedContent, undefined);

  const sandboxSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernSandboxFrame.tsx'), 'utf8');
  assert.match(sandboxSrc, /function\(\) \{ return __ctx\.charName; \}/);
  assert.match(sandboxSrc, /Math\.imul\(hash, 16777619\)/);
});

test('Round12 #13: rescueTruncatedImmersiveJson rescues the LAST truncated block without dropping middle prose; zipAndPngUtils & dzmmApiClient harden error paths', async () => {
  const { rescueTruncatedImmersiveJson } = await loadBundledModule('../src/core/tavern/immersiveEnvelope.ts');
  const raw = '第一段。<<<YCY_IMMERSIVE>>>{"mood":"平静"}<<<END_YCY_IMMERSIVE>>>\n\n中间续写正文。\n\n<<<YCY_IMMERSIVE>>>{"mood":"害羞","place":"书房"';
  const rescued = rescueTruncatedImmersiveJson(raw);
  assert.ok(rescued);
  assert.ok(rescued.body.includes('第一段。'));
  assert.ok(rescued.body.includes('中间续写正文。'), `middle prose lost: ${rescued.body}`);
  assert.equal(rescued.record.mood, '害羞');
  assert.equal(rescued.record.place, '书房');

  const zipSrc = fs.readFileSync(path.join(ROOT, 'src/core/tavern/zipAndPngUtils.ts'), 'utf8');
  assert.match(zipSrc, /await writer\.abort\(error\)\.catch\(\(\) => undefined\);/);

  const dzmmSrc = fs.readFileSync(path.join(ROOT, 'src/core/tavern/dzmmApiClient.ts'), 'utf8');
  assert.match(dzmmSrc, /for \(let attempt = 1; !response\.ok; attempt\+\+\) \{[\s\S]*?catch \(err\) \{\s*cleanup\(\);\s*if \(timedOut\) throw new Error\('DZMM 请求超过 90 秒'\);/);
});
