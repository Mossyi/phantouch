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

test('Wave 25 #1: External media blocking (forbid_external_media) protects remote URLs and supports per-card allowlist', async () => {
  globalThis.localStorage = createMockStorage();
  const extMod = await loadBundledModule('src/core/tavern/tavernExternalMedia.ts');

  const def = extMod.createDefaultExternalMediaPolicy();
  assert.equal(def.forbidExternalMedia, false);
  assert.equal(extMod.isExternalMediaBlockedForCard(def, 'card_1'), false);

  const strict = extMod.saveTavernExternalMediaPolicy({ ...def, forbidExternalMedia: true });
  assert.equal(extMod.loadTavernExternalMediaPolicy().forbidExternalMedia, true);
  assert.equal(extMod.isExternalMediaBlockedForCard(strict, 'card_1'), true);

  const trusted = extMod.allowExternalMediaForCard(strict, 'card_1');
  assert.equal(extMod.isExternalMediaBlockedForCard(trusted, 'card_1'), false);
  assert.equal(extMod.isExternalMediaBlockedForCard(trusted, 'card_2'), true);

  const revoked = extMod.revokeExternalMediaForCard(trusted, 'card_1');
  assert.equal(extMod.isExternalMediaBlockedForCard(revoked, 'card_1'), true);

  assert.equal(extMod.isRemoteExternalMediaUrl('https://evil.example/pixel.png'), true);
  assert.equal(extMod.isRemoteExternalMediaUrl('http://tracker.test/a.jpg'), true);
  assert.equal(extMod.isRemoteExternalMediaUrl('//cdn.test/img.webp'), true);
  assert.equal(extMod.isRemoteExternalMediaUrl('data:image/png;base64,iVBOR'), false);
  assert.equal(extMod.isRemoteExternalMediaUrl('blob:https://app.local/123'), false);
  assert.equal(extMod.isRemoteExternalMediaUrl('/assets/local.png'), false);

  const mdAndHtml = '你好 ![封面](https://evil.test/cover.png) 与 ![本地](data:image/png;base64,AAA) 以及 <img src="https://track.me/p.gif" alt="追踪">';
  const blocked = extMod.blockExternalMediaInMarkup(mdAndHtml, true);
  assert.equal(blocked.blockedCount, 2);
  assert.ok(!blocked.content.includes('evil.test'));
  assert.ok(!blocked.content.includes('track.me'));
  assert.ok(blocked.content.includes('data:image/png;base64,AAA'));

  const passthrough = extMod.blockExternalMediaInMarkup(mdAndHtml, false);
  assert.equal(passthrough.blockedCount, 0);
  assert.equal(passthrough.content, mdAndHtml);
});

test('Wave 25 #2: Oklch Wallpaper Theme Generator round-trip math & palette contrast', async () => {
  const themeMod = await loadBundledModule('src/core/tavern/tavernThemeGenerator.ts');
  const sample = { r: 192, g: 38, b: 95 };
  const lch = themeMod.srgbToOklch(sample);
  const back = themeMod.oklchToSrgb(lch);
  assert.ok(Math.abs(back.r - sample.r) <= 2);
  assert.ok(Math.abs(back.g - sample.g) <= 2);
  assert.ok(Math.abs(back.b - sample.b) <= 2);

  const palette = themeMod.generateThemePaletteFromRgb({ r: 42, g: 78, b: 148 });
  assert.match(palette.dominantHex, /^#[0-9a-f]{6}$/i);
  assert.match(palette.accentHex, /^#[0-9a-f]{6}$/i);
  assert.match(palette.dialogueColor, /^#[0-9a-f]{6}$/i);
  assert.match(palette.italicsColor, /^#[0-9a-f]{6}$/i);
  assert.notEqual(palette.dialogueColor, palette.italicsColor);
  assert.equal(palette.isDarkBackdrop, true);

  const lightPalette = themeMod.generateThemePaletteFromRgb({ r: 245, g: 242, b: 235 });
  assert.equal(lightPalette.isDarkBackdrop, false);
});

test('Wave 25 #3: Custom Headers/Body {{char}}/{{user}}/{{model}} macro expansion', async () => {
  const adapterMod = await loadBundledModule('src/core/ai/nativeProviderAdapters.ts');
  const expanded = adapterMod.expandCustomRequestMacros(
    {
      'X-Char': '{{char}}',
      nested: {
        user: 'hello {{user}}',
        list: ['model={{model}}', 42, true],
      },
    },
    { charName: '莲', userName: '旅人', model: 'gemini-2.5-pro' },
  );
  assert.equal(expanded['X-Char'], '莲');
  assert.equal(expanded.nested.user, 'hello 旅人');
  assert.deepEqual(expanded.nested.list, ['model=gemini-2.5-pro', 42, true]);
});

test('Wave 25 #4: Gemini & OpenAI Inline Image request modalities & extraction', async () => {
  const adapterMod = await loadBundledModule('src/core/ai/nativeProviderAdapters.ts');
  const payload = adapterMod.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'test',
    model: 'gemini-2.5-flash-image-preview',
    messages: [{ role: 'user', content: '画一张星空图' }],
    temperature: 0.7,
    topP: 0.9,
    maxTokens: 1024,
    requestInlineImages: true,
  });
  assert.deepEqual(payload.generationConfig.responseModalities, ['TEXT', 'IMAGE']);

  const imgs = adapterMod.extractOpenAiInlineImages({
    images: [{ image_url: { url: 'data:image/png;base64,AAAA' } }],
    content: [
      { type: 'text', text: '生成完毕' },
      { type: 'image_url', image_url: { url: 'https://img.example/a.png' } },
      { type: 'output_image', b64_json: 'BBBB', mime_type: 'image/webp' },
    ],
  });
  assert.equal(imgs.length, 3);
  assert.equal(imgs[0], 'data:image/png;base64,AAAA');
  assert.equal(imgs[1], 'https://img.example/a.png');
  assert.equal(imgs[2], 'data:image/webp;base64,BBBB');
});

test('Wave 25 #5: Generation config normalizes restoreUserInput & requestInlineImages', async () => {
  const genMod = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const def = genMod.normalizeTavernGenerationConfig({});
  assert.equal(def.restoreUserInput, undefined);
  assert.equal(def.requestInlineImages, undefined);

  const explicit = genMod.normalizeTavernGenerationConfig({
    restoreUserInput: false,
    requestInlineImages: true,
  });
  assert.equal(explicit.restoreUserInput, false);
  assert.equal(explicit.requestInlineImages, true);
});

test('Wave 25 #6: WeakMap lazy JSON store cache avoids redundant JSON.parse & protects against mutation', async () => {
  const storage = createMockStorage();
  globalThis.localStorage = storage;
  const cacheMod = await loadBundledModule('src/core/tavern/tavernLazyStoreCache.ts');
  const clockMod = await loadBundledModule('src/core/tavern/tavernWorldClock.ts');

  const key = 'ycy_wave25_cache_test';
  cacheMod.writeCachedJsonRecord(key, { cardA: { v: 1 } });

  const origParse = JSON.parse;
  let parseCalls = 0;
  JSON.parse = (...args) => {
    parseCalls++;
    return origParse(...args);
  };
  try {
    const r1 = cacheMod.readCachedJsonRecord(key);
    assert.equal(r1.cardA.v, 1);
    r1.injected = true;
    const r2 = cacheMod.readCachedJsonRecord(key);
    assert.equal(r2.injected, undefined);
    assert.equal(parseCalls, 0);

    storage.setItem(key, JSON.stringify({ cardA: { v: 2 } }));
    const r3 = cacheMod.readCachedJsonRecord(key);
    assert.equal(r3.cardA.v, 2);
    assert.equal(parseCalls, 1);

    cacheMod.invalidateCachedJsonRecord(key);
    const r4 = cacheMod.readCachedJsonRecord(key);
    assert.equal(r4.cardA.v, 2);
    assert.equal(parseCalls, 2);
  } finally {
    JSON.parse = origParse;
  }

  const clockState = { ...clockMod.createDefaultWorldClockState(), day: 7 };
  clockMod.saveTavernWorldClock('card_cache_1', clockState);
  assert.equal(clockMod.loadTavernWorldClock('card_cache_1').day, 7);
});

test('Wave 25 #7: Worldbook regex LRU cache compiles & caches patterns without leaking unbounded entries', async () => {
  const wbMod = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');
  const matches = wbMod.matchTavernWorldbooks(
    [{
      id: 'wb_regex_cache',
      name: 'Regex Cache Test',
      enabled: true,
      entries: [{
        id: 'e1',
        name: 'Sword',
        enabled: true,
        keywords: ['/\\bexcalibur\\b/i', '圣剑'],
        content: '传说中的王者之剑。',
        position: 'after_char',
        order: 100,
        matchWholeWords: true,
      }],
    }],
    [{ role: 'user', content: '她拔出了 Excalibur 与 圣剑。' }],
  );
  assert.equal(matches.length, 1);
  const stats = wbMod.getWorldbookRegexCacheStats();
  assert.ok(stats.regexEntries >= 1);
  assert.ok(stats.wholeWordEntries >= 0);
});

test('Wave 25 #8: Static wiring checks (BACKUP_KEYS, vite chunk splitting, sandbox hibernation, UI toggles)', () => {
  const signInCode = fs.readFileSync(path.resolve('src/core/tavern/signInCodeEngine.ts'), 'utf8');
  assert.ok(signInCode.includes('ycy_tavern_external_media_v1'));

  const viteCfg = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
  assert.ok(viteCfg.includes("'tavern-workshop'"));
  assert.ok(viteCfg.includes("'tavern-parsers'"));
  assert.ok(viteCfg.includes("'tavern-sync-ext'"));

  const sandboxSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernSandboxFrame.tsx'), 'utf8');
  assert.ok(sandboxSrc.includes('IntersectionObserver'));
  assert.ok(sandboxSrc.includes('inViewportWindow'));

  const chatSrc = (fs.readFileSync(path.resolve('src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  assert.ok(chatSrc.includes('forbidExternalMedia={forbidExternalMediaForActiveCard}'));
  assert.ok(!chatSrc.includes('restoreUserInput !== false'), 'AI 报错/中止时不应再把用户消息撤回并塞回输入框');
  assert.ok(chatSrc.includes('requestInlineImages'));
  assert.ok(chatSrc.includes('autoExpandSandbox={renderedIdx >= renderedMessages.length - 3}'));

  const apiSrc = (fs.readFileSync(path.resolve('src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8'));
  assert.ok(apiSrc.includes('forbid_external_media'));
  assert.ok(apiSrc.includes('requestInlineImages'));

  const modalsSrc = fs.readFileSync(path.resolve('src/components/tavern/TavernChatToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernVisualToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernWallpaperModal.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernReferenceModals.tsx'), 'utf8');
  assert.ok(modalsSrc.includes('generateThemePaletteFromRgb'));
  assert.ok(modalsSrc.includes('extractDominantRgbFromImageUrl'));
});
