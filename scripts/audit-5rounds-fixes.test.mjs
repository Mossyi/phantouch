import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const ROOT = process.cwd();

async function loadBundledModule(relPath) {
  const abs = path.resolve(ROOT, relPath);
  const res = await esbuild.build({
    entryPoints: [abs],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

const createMockStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
    key(i) { return [...map.keys()][i] ?? null; },
  };
};

test('Audit Round 2: Macros 2.0 evaluates nested {{? ...}} & {{roll}} inside setvar/addvar and handles empty var {{if}} comparisons', async () => {
  const macrosMod = await loadBundledModule('src/core/tavern/tavernMacros.ts');
  const vars = { hp: '10' };
  const out = macrosMod.expandTavernMacros(
    '{{setvar::atk::{{? 10+5}}}}{{addvar::hp::{{? 3*4}}}}hp={{getvar::hp}},atk={{getvar::atk}}',
    { charName: '莲', userName: '旅人', variables: vars },
  );
  assert.equal(out, 'hp=22,atk=15');
  assert.equal(vars.atk, '15');
  assert.equal(vars.hp, '22');

  const emptyEq = macrosMod.expandTavernMacros(
    '{{if {{getvar::unset_mood}} == "angry"}}BAD{{else}}OK{{/if}}',
    { charName: '莲', userName: '旅人', variables: {} },
  );
  assert.equal(emptyEq, 'OK');

  const emptyLt = macrosMod.expandTavernMacros(
    '{{if {{getvar::unset_hp}} < 50}}LOW{{else}}HIGH{{/if}}',
    { charName: '莲', userName: '旅人', variables: {} },
  );
  assert.equal(emptyLt, 'LOW');
});

test('Audit Round 2: Worldbooks @@fallback deferred after normal entries, uppercase/v regex flags, and export decorators', async () => {
  const wbMod = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');
  const normalized = wbMod.normalizeTavernWorldbook({
    id: 'wb_fb',
    name: 'Fallback Book',
    enabled: true,
    minActivations: 2,
    insertionStrategy: 'character_first',
    entries: [
      { id: 'fb', name: 'Fallback', enabled: true, keywords: [], content: '@@fallback\n无词条命中时的默认设定。' },
      { id: 'normal', name: 'Sword', enabled: true, keywords: ['/Excalibur/GI'], content: '王者之剑。' },
    ],
  });
  assert.equal(normalized.entries.length, 2);

  // When normal entry matches, @@fallback placed BEFORE it must NOT fire
  const hitNormal = wbMod.matchTavernWorldbooks([normalized], [{ role: 'user', content: '她拔出了 excalibur！' }]);
  assert.deepEqual(hitNormal.map((m) => m.entry.id), ['normal']);

  // When nothing matches, @@fallback fires cleanly
  const hitFallback = wbMod.matchTavernWorldbooks([normalized], [{ role: 'user', content: '今天天气不错。' }]);
  assert.deepEqual(hitFallback.map((m) => m.entry.id), ['fb']);

  const exported = wbMod.exportTavernWorldbook(normalized);
  assert.equal(exported.min_activations, 2);
  assert.equal(exported.insertion_strategy, 'character_first');
  assert.ok(Array.isArray(exported.entries[0].extensions.decorators));
});

test('Audit Round 2: JSONL round-trip preserves images, speakerName, emotion, swipeInfo.pinned, and system/hidden roles', async () => {
  const jsonlMod = await loadBundledModule('src/core/tavern/tavernJsonl.ts');
  const exported = jsonlMod.exportSillyTavernJsonl({ name: '莲' }, '旅人', [
    {
      id: 'm1',
      role: 'system',
      content: '系统背景',
      timestamp: 1700000000000,
    },
    {
      id: 'm2',
      role: 'system',
      content: '隐藏旁白注释',
      hiddenFromAi: true,
      timestamp: 1700000001000,
    },
    {
      id: 'm3',
      role: 'assistant',
      content: '版本二',
      speakerName: '林医生',
      emotion: 'smile',
      images: ['data:image/png;base64,AAAA'],
      candidateReplies: ['版本一', '版本二'],
      activeCandidateIndex: 1,
      swipeInfo: [{ pinned: true, emotion: 'blush' }, { emotion: 'smile' }],
      timestamp: 1700000002000,
    },
    {
      id: 'm4',
      role: 'assistant',
      content: '',
      images: ['data:image/png;base64,BBBB'],
      timestamp: 1700000003000,
    },
  ]);
  const parsed = jsonlMod.parseSillyTavernJsonl(exported);
  assert.equal(parsed.messages.length, 4);
  assert.equal(parsed.messages[0].role, 'system');
  assert.equal(parsed.messages[0].hiddenFromAi, undefined);
  assert.equal(parsed.messages[1].role, 'system');
  assert.equal(parsed.messages[1].hiddenFromAi, true);
  assert.equal(parsed.messages[2].speakerName, '林医生');
  assert.equal(parsed.messages[2].emotion, 'smile');
  assert.deepEqual(parsed.messages[2].images, ['data:image/png;base64,AAAA']);
  assert.equal(parsed.messages[2].swipeInfo?.[0]?.pinned, true);
  assert.deepEqual(parsed.messages[3].images, ['data:image/png;base64,BBBB']);
});

test('Audit Round 3: expandCustomRequestHeaders encodes Chinese/Unicode safely, blocks CRLF, and handles $& macros', async () => {
  const adapterMod = await loadBundledModule('src/core/ai/nativeProviderAdapters.ts');
  const headers = adapterMod.expandCustomRequestHeaders(
    {
      'X-Char': '{{char}}',
      'X-User': '{{user}}',
      'X-Inject': 'ok\r\nEvil: 1',
      Host: 'evil.com',
    },
    { charName: '莲$&', userName: '旅人\n换行', model: 'gpt-4o' },
  );
  assert.equal(headers.Host, undefined);
  assert.ok(!/[\r\n]/.test(headers['X-Inject']));
  // All header values must be strictly ASCII / ISO-8859-1 safe for fetch()
  for (const val of Object.values(headers)) {
    assert.ok(/^[\u0020-\u007e]+$/.test(val), `Non-ASCII header value leaked: ${val}`);
  }
  assert.ok(decodeURIComponent(headers['X-Char']).includes('莲$&'));

  // Reject SVG data URLs in extractOpenAiInlineImages
  const imgs = adapterMod.extractOpenAiInlineImages({
    images: [
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:image/png;base64,AAAA',
    ],
  });
  assert.deepEqual(imgs, ['data:image/png;base64,AAAA']);
});

test('Audit Round 4: Deep-clone lazy store cache prevents nested mutation poisoning & SignInCodeEngine guards chat_worldbooks/worldbookGlobalTokenCap', async () => {
  globalThis.localStorage = createMockStorage();
  const cacheMod = await loadBundledModule('src/core/tavern/tavernLazyStoreCache.ts');
  const signInMod = await loadBundledModule('src/core/tavern/signInCodeEngine.ts');

  cacheMod.writeCachedJsonRecord('ycy_deep_test', { cardA: { items: [{ id: 1 }] } });
  const r1 = cacheMod.readCachedJsonRecord('ycy_deep_test');
  r1.cardA.items.push({ id: 999 });
  const r2 = cacheMod.readCachedJsonRecord('ycy_deep_test');
  assert.equal(r2.cardA.items.length, 1);

  assert.equal(signInMod.extractTavernChatSessionCardId('ycy_tavern_chat_card1'), 'card1');
  assert.equal(signInMod.extractTavernChatSessionCardId('ycy_tavern_chat_worldbooks_card1'), null);
  assert.equal(signInMod.extractTavernChatSessionCardId('ycy_tavern_chat_persona_lock_v1'), null);

  // Numeric worldbookGlobalTokenCap must survive redactSecrets intact
  globalThis.localStorage.setItem('ycy_tavern_generation_config', JSON.stringify({
    temperature: 0.9,
    worldbookGlobalTokenCap: 4096,
  }));
  const { base64Code } = signInMod.SignInCodeEngine.generateSignInCode();
  globalThis.localStorage.clear();
  const restored = signInMod.SignInCodeEngine.restoreFromCode(base64Code);
  assert.equal(restored.success, true);
  const restoredGen = JSON.parse(globalThis.localStorage.getItem('ycy_tavern_generation_config'));
  assert.equal(restoredGen.worldbookGlobalTokenCap, 4096);
});

test('Audit Round 5: External media blocking defeats data-src bypass, CSS url(), and video/iframe tags + scoped Oklch CSS', async () => {
  const extMod = await loadBundledModule('src/core/tavern/tavernExternalMedia.ts');
  const genMod = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  const bypassAttempt = '<img src="https://evil.com/track.gif" data-src="/local.png"> <div style="background:url(https://evil.com/bg.jpg)"></div> <video poster="https://evil.com/p.png"></video>';
  const blocked = extMod.blockExternalMediaInMarkup(bypassAttempt, true);
  assert.equal(blocked.blockedCount, 3);
  assert.ok(!blocked.content.includes('evil.com'));

  // Oklch visual CSS must NOT override user bubbles globally
  const css = genMod.buildTavernVisualCustomCss({ dialogueColor: '#551133', italicsColor: '#334455' });
  assert.ok(css.includes('.liquid-bubble-ai .tavern-dialogue-quote'));
  assert.ok(!css.includes('.tavern-chat-root .tavern-dialogue-quote {'));

  // Verify Sandbox CSP meta is emitted when forbidExternalMedia is enabled
  const sandboxSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernSandboxFrame.tsx'), 'utf8');
  assert.ok(sandboxSrc.includes('Content-Security-Policy'));
  assert.ok(sandboxSrc.includes("el.closest('.tavern-scroll-canvas')"));
});
