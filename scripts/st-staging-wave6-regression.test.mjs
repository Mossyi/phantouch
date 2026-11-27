import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const createMemoryStorage = () => {
  const store = new Map();
  return {
    get length() { return store.size; },
    key: (index) => ([...store.keys()][index] ?? null),
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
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

// Minimal STORE-only ZIP builder for testing real `.zip` sprite pack import
const buildStoredZip = (files) => {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data } of files) {
    const nameBytes = enc.encode(name);
    const dataBytes = data instanceof Uint8Array ? data : enc.encode(data);
    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);
    offset += local.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + 22;
  const out = new Uint8Array(total);
  let p = 0;
  for (const part of localParts) { out.set(part, p); p += part.length; }
  for (const part of centralParts) { out.set(part, p); p += part.length; }
  out.set(eocd, p);
  return out.buffer;
};

test('Wave 6 #1: ZIP sprite pack importer groups costumes by subfolder and resolveActiveCardSprite switches outfits', async () => {
  const {
    importSpritePackFromZip,
    upsertCardCostume,
    setCardActiveCostume,
    mapSpriteFilenameToEmotion,
  } = await loadBundledModule('../src/core/tavern/tavernCostumes.ts');
  const { resolveActiveCardSprite } = await loadBundledModule('../src/core/tavern/tavernEmotions.ts');

  assert.equal(mapSpriteFilenameToEmotion('char_happy_01.png'), 'smile');
  assert.equal(mapSpriteFilenameToEmotion('害羞.webp'), 'blush');
  assert.equal(mapSpriteFilenameToEmotion('unknown_bg.png'), null);

  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const zipBuf = buildStoredZip([
    { name: '睡衣/happy.png', data: fakePng },
    { name: '睡衣/blush.webp', data: fakePng },
    { name: '晚礼服/angry.png', data: fakePng },
    { name: 'ignored.txt', data: 'hello' },
  ]);

  const res = await importSpritePackFromZip(zipBuf);
  assert.equal(res.importedCount, 3);
  assert.deepEqual(res.costumeNames.sort(), ['晚礼服', '睡衣']);
  assert.ok(res.costumes['睡衣'].smile?.startsWith('data:image/png;base64,'));
  assert.ok(res.costumes['睡衣'].blush?.startsWith('data:image/webp;base64,'));

  const cardId = 'wave6_costume_card';
  upsertCardCostume(cardId, '睡衣', res.costumes['睡衣'], false);
  const card = { id: cardId, avatar: '🌸', expressions: { neutral: 'https://example.com/default.png' } };
  assert.equal(resolveActiveCardSprite(card, 'smile'), 'https://example.com/default.png');

  const sw = setCardActiveCostume(cardId, '睡衣');
  assert.equal(sw.ok, true);
  assert.ok(resolveActiveCardSprite(card, 'smile').startsWith('data:image/png;base64,'));

  setCardActiveCostume(cardId, 'default');
  assert.equal(resolveActiveCardSprite(card, 'smile'), 'https://example.com/default.png');
});

test('Wave 6 #2: Tool Calling includes list_worldbook_keys, configurable recursion limit, and message trace UI', async () => {
  const { TAVERN_BUILTIN_TOOLS, executeTavernBuiltInTool } = await loadBundledModule('../src/core/tavern/tavernToolCalling.ts');
  const { normalizeTavernModelConfig } = await loadBundledModule('../src/core/tavern/tavernData.ts');

  assert.ok(TAVERN_BUILTIN_TOOLS.some((t) => t.function?.name === 'list_worldbook_keys'));
  const res = await executeTavernBuiltInTool('list_worldbook_keys', { filter: '星港' }, {
    cardId: 'card_1',
    charName: '清寒',
    getVariables: () => ({}),
    updateVariables: () => {},
    worldbooks: [{
      id: 'wb1',
      name: '设定书',
      enabled: true,
      boundCardIds: ['card_1'],
      entries: [
        { id: 'e1', name: '星港夜市', keywords: ['星港', '集市'], content: '霓虹闪烁', enabled: true },
        { id: 'e2', name: '禁闭室', keywords: ['禁闭'], content: '安静', enabled: true },
      ],
    }],
  });
  assert.equal(res.success, true);
  assert.ok(res.summary.includes('星港夜市'));
  assert.ok(!res.summary.includes('禁闭室'));

  const cfg = normalizeTavernModelConfig({ provider: 'custom', enableToolCalling: true, toolRecursionLimit: 8 });
  assert.equal(cfg.toolRecursionLimit, 8);
  const clamped = normalizeTavernModelConfig({ provider: 'custom', enableToolCalling: true, toolRecursionLimit: 99 });
  assert.equal(clamped.toolRecursionLimit, 10);

  const msgItemSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  assert.ok(msgItemSrc.includes('工具调用轨迹'));
});

test('Wave 6 #3: No-Code Chat Typography & Avatar Style compiles safe scoped CSS rules', async () => {
  const { normalizeTavernGenerationConfig, buildTavernVisualCustomCss } = await loadBundledModule('../src/core/tavern/tavernGeneration.ts');

  const cfg = normalizeTavernGenerationConfig({
    chatFontSize: 16,
    chatLineHeight: 1.9,
    avatarShape: 'portrait',
    bubbleOpacity: 85,
    bubbleBlur: false,
  });
  assert.equal(cfg.chatFontSize, 16);
  assert.equal(cfg.chatLineHeight, 1.9);
  assert.equal(cfg.avatarShape, 'portrait');
  assert.equal(cfg.bubbleOpacity, 85);
  assert.equal(cfg.bubbleBlur, false);

  const css = buildTavernVisualCustomCss(cfg);
  assert.ok(css.includes('font-size: 16px'));
  assert.ok(css.includes('line-height: 1.9'));
  assert.ok(css.includes('opacity: 0.85'));
  assert.ok(css.includes('backdrop-filter: none'));
  assert.ok(css.includes('.tavern-msg-avatar'));
});

test('Wave 6 #4: STscript /addswipe, /trigger <member>, /getmessage, /mes-edit, /costume, /expression-set', async () => {
  const { executeTavernSlashScript, getTavernInputAutocompleteSuggestions } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const log = [];
  const host = {
    charName: '清寒',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (m) => log.push(['notice', m]),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => { log.push(['continue']); },
    setHideRecent: () => {},
    addSwipeToLast: (t) => { log.push(['addswipe', t]); return `swiped:${t}`; },
    triggerGroupMember: async (target) => { log.push(['trigger', target]); return `triggered:${target}`; },
    getMessageContent: (idx) => `msg_${idx}_text`,
    editMessageContent: (idx, next) => { log.push(['edit', idx, next]); return `edited:${idx}`; },
    setCostume: (c) => { log.push(['costume', c]); return `costume:${c}`; },
    setExpression: (e) => { log.push(['expr', e]); return `expr:${e}`; },
  };

  const r1 = await executeTavernSlashScript('/getmessage -1 | /addswipe 备选：{{pipe}}', host);
  assert.equal(r1.handled, true);
  assert.deepEqual(log.find((x) => x[0] === 'addswipe'), ['addswipe', '备选：msg_-1_text']);

  const r2 = await executeTavernSlashScript('/trigger 清寒 | /costume 睡衣 | /expression-set blush | /mes-edit id=0 新开场白', host);
  assert.equal(r2.handled, true);
  assert.deepEqual(log.find((x) => x[0] === 'trigger'), ['trigger', '清寒']);
  assert.deepEqual(log.find((x) => x[0] === 'costume'), ['costume', '睡衣']);
  assert.deepEqual(log.find((x) => x[0] === 'expr'), ['expr', 'blush']);
  assert.deepEqual(log.find((x) => x[0] === 'edit'), ['edit', 0, '新开场白']);

  const ac = getTavernInputAutocompleteSuggestions('/addsw')?.items || [];
  assert.ok(ac.some((i) => i.token === '/addswipe'));
  const acCostume = getTavernInputAutocompleteSuggestions('/cost')?.items || [];
  assert.ok(acCostume.some((i) => i.token === '/costume'));
});

test('Wave 6 #5: Hands-Free STT Auto-Send, Wake Word filtering, and Voice Command Mapping', async () => {
  const {
    loadTavernSttConfig,
    saveTavernSttConfig,
    processTavernSpeechTranscript,
  } = await loadBundledModule('../src/core/tavern/tavernSpeechCommands.ts');

  localStorage.clear();
  const cfg = saveTavernSttConfig({ autoSend: true, wakeWords: ['小酒馆'] });
  assert.equal(loadTavernSttConfig().autoSend, true);

  // Ignored when missing wake word
  const ignored = processTavernSpeechTranscript('随便聊聊天气', cfg);
  assert.equal(ignored.action, 'ignored');

  // Wake word stripped + voice command mapped to slash command
  const cmd = processTavernSpeechTranscript('小酒馆，重新生成！', cfg);
  assert.equal(cmd.action, 'command');
  assert.equal(cmd.text, '/regen');
  assert.equal(cmd.autoSend, true);

  // Normal message after wake word obeys autoSend
  const msg = processTavernSpeechTranscript('小酒馆：今晚月色真美', cfg);
  assert.equal(msg.action, 'message');
  assert.equal(msg.text, '今晚月色真美');
  assert.equal(msg.autoSend, true);
});
