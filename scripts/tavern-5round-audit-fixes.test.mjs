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

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
}

test('5-Round Audit P0: /enema safety, emergency_stop priority after 2 tags, and DeviceSystemState ceiling prompt', async () => {
  const {
    parseShockSlashInvocation,
    parseShockTagCommands,
    buildShockTagProtocolPrompt,
  } = await loadBundledModule('src/core/tavern/tavernShockTagBridge.ts');

  // /enema safety: never default stop/off/invalid/empty to enema_fill!
  assert.equal(parseShockSlashInvocation('enema', ''), null);
  assert.equal(parseShockSlashInvocation('enema', 'typo'), null);
  assert.deepEqual(parseShockSlashInvocation('enema', 'stop'), { tool: 'emergency_stop', args: {} });
  assert.deepEqual(parseShockSlashInvocation('enema', 'off'), { tool: 'emergency_stop', args: {} });
  assert.deepEqual(parseShockSlashInvocation('enema', 'fill 12'), { tool: 'enema_fill', args: { duration_sec: 12 } });
  assert.deepEqual(parseShockSlashInvocation('enema', 'drain 8'), { tool: 'enema_drain', args: { duration_sec: 8 } });

  // emergency_stop appearing as the 3rd <shock> tag must still override and abort stimulation
  const cmds = parseShockTagCommands(
    'text <shock>{"tool":"set_ems_strength","channel":"A","strength":20,"duration_sec":5}</shock>'
    + '<shock>{"tool":"set_toy_motor","motor_a":5,"duration_sec":10}</shock>'
    + '<shock>{"tool":"emergency_stop"}</shock>',
  );
  assert.equal(cmds.length, 1);
  assert.equal(cmds[0].tool, 'emergency_stop');

  // DeviceSystemState shape (`devices.ems.isConnected` + `limitA/limitB`) must be recognized
  const prompt = buildShockTagProtocolPrompt({
    devices: { ems: { isConnected: true }, toy: { isConnected: true }, enema: { isConnected: false } },
    ems: { strengthA: 12, strengthB: 8, limitA: 45, limitB: 30 },
    toy: { motorA: 3, motorB: 0, motorC: 0 },
  });
  assert.ok(prompt.includes('EMS电击已连'));
  assert.ok(prompt.includes('安全上限=45'));
  assert.ok(prompt.includes('玩具马达已连'));
});

test('5-Round Audit P0: SSRF trailing dot, *.localhost, 0.0.0.0/8, and multi-key comma pool', async () => {
  const { isPrivateNetworkHost } = await loadBundledModule('src/core/apiBaseUrl.ts');
  const { sanitizeApiKeyForHeader } = await loadBundledModule('src/core/apiKeyPool.ts');
  const { validateSafePublicHttpsUrl } = await loadBundledModule('src/core/tavern/tavernWebScraper.ts');
  const { buildMediaWikiQueryUrl } = await loadBundledModule('src/core/tavern/tavernWikiScraper.ts');

  assert.equal(isPrivateNetworkHost('localhost.'), true);
  assert.equal(isPrivateNetworkHost('sub.localhost'), true);
  assert.equal(isPrivateNetworkHost('router.local.'), true);
  assert.equal(isPrivateNetworkHost('nas.lan.'), true);
  assert.equal(isPrivateNetworkHost('0.1.2.3'), true);
  assert.equal(isPrivateNetworkHost('198.18.0.1'), true);
  assert.equal(isPrivateNetworkHost('224.0.0.1'), true);
  assert.throws(() => validateSafePublicHttpsUrl('https://localhost./secret'));
  assert.throws(() => validateSafePublicHttpsUrl('https://sub.localhost/secret'));
  assert.throws(() => validateSafePublicHttpsUrl('https://0.1.2.3/secret'));

  // Comma-separated multi-key pool extracts clean single key
  assert.equal(sanitizeApiKeyForHeader('sk-first-key, sk-second-key'), 'sk-first-key');
  assert.equal(sanitizeApiKeyForHeader('sk-a；sk-b'), 'sk-a');

  // MediaWiki batch query includes exlimit=max & exintro=1 for >1 titles so articles 2..10 aren't dropped
  const multiUrl = buildMediaWikiQueryUrl('https://zh.wikipedia.org/w/api.php', ['亚瑟王', '圣杯']);
  assert.ok(multiUrl.includes('exlimit=max'));
  assert.ok(multiUrl.includes('exintro=1'));
});

test('5-Round Audit P0/P1: CSS fixpoint sanitizer, scoped card themes, single display mode, and sandbox hardware isolation', async () => {
  const { sanitizeTavernCustomCss } = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const { buildCardThemeScopedCss } = await loadBundledModule('src/core/tavern/tavernCardThemes.ts');

  // Split-token bypasses and protocol-relative URLs must be completely neutralized
  const malicious = '@imp://ort "//evil.example/a.css"; .x { background: u://rl("//evil.example/px"); position: fixed; } </st://yle>';
  const cleaned = sanitizeTavernCustomCss(malicious);
  assert.equal(cleaned.toLowerCase().includes('@import'), false);
  assert.equal(cleaned.toLowerCase().includes('url('), false);
  assert.equal(cleaned.includes('//'), false);
  assert.equal(cleaned.includes('<'), false);
  assert.equal(cleaned.toLowerCase().includes('position: fixed'), false);

  // Scoped card theme styles original prose; single-mode selection belongs to the display list.
  const scopedCss = buildCardThemeScopedCss({
    aiBubbleBg: '#111827',
    aiBubbleText: '#f8fafc',
    chatDisplayMode: 'single',
    customCss: '.estop-button { display: none; }',
  });
  assert.ok(scopedCss.includes('html[data-theme] .tavern-chat-root .liquid-bubble-ai'));
  assert.ok(scopedCss.includes('.liquid-bubble-ai [data-tavern-original-prose] .text-slate-800'));
  assert.ok(!scopedCss.includes('.tavern-msg-row:not(:last-of-type)'));
  const { getTavernDisplayRows } = await loadBundledModule('src/components/tavern/tavernMessageDisplay.ts');
  const latest = { role: 'assistant', text: 'latest' };
  assert.deepEqual(getTavernDisplayRows([{ role: 'assistant' }, latest, { role: 'user' }], 2, true, false), [{ message: latest, index: 1 }]);
  assert.ok(scopedCss.includes('.tavern-chat-root .estop-button'));

  // Sandbox triggerSlash hardware block contract in TavernChatTab.tsx
  const chatSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.equal(chatSrc.includes('好感'), false, 'Strict zero 好感 invariant');
  assert.ok(chatSrc.includes('handleSandboxTriggerSlash'));
  assert.ok(chatSrc.includes('安全拦截：已阻止沙盒脚本直接调用硬件联动指令'));
  assert.ok(chatSrc.includes('lastLoadedCardIdRef.current === activeCard.id'));
});

test('5-Round Audit P0/P1: Data Maid preserves group_relations, custom expressions avoid neutral pollution, and core engine edge cases', async () => {
  globalThis.localStorage = createMemoryStorage();
  const { scanTavernStorageDataMaid, cleanTavernStorageKeys } = await loadBundledModule('src/core/tavern/tavernDataMaid.ts');
  const { addCardCustomExpressionSprite, resolveCardSpriteWithVariants } = await loadBundledModule('src/core/tavern/tavernEmotions.ts');
  const { resolveCardEffectiveJailbreakConfig } = await loadBundledModule('src/core/tavern/tavernCardOverrides.ts');
  const { expandTavernMacros } = await loadBundledModule('src/core/tavern/tavernMacros.ts');
  const { applyWorldbookEntryOrderReindex, normalizeTavernWorldbookEntry } = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');
  const { applyQuickFormatToInput, TAVERN_QUICK_FORMAT_ACTIONS } = await loadBundledModule('src/core/tavern/tavernInputFormat.ts');
  const { segmentTextForTokenPreview } = await loadBundledModule('src/core/tavern/tavernTokenSlices.ts');
  const { composeImaginePrompt } = await loadBundledModule('src/core/tavern/tavernImageModes.ts');
  const { buildCustomTtsRequest, resolveCustomTtsConfigForSpeaker } = await loadBundledModule('src/core/tavern/tavernCustomTts.ts');

  // 1. Data Maid never flags or deletes ycy_tavern_group_relations_v1
  localStorage.setItem('ycy_tavern_group_relations_v1', JSON.stringify({ test: true }));
  const report = scanTavernStorageDataMaid(['card_valid']);
  assert.equal(report.items.some((i) => i.storageKey === 'ycy_tavern_group_relations_v1'), false);
  cleanTavernStorageKeys(['ycy_tavern_group_relations_v1']);
  assert.ok(localStorage.getItem('ycy_tavern_group_relations_v1'));

  // 2. Variant rotation must NOT pollute 'smile' with 'neutral' sprite
  const card = { id: 'card_v', name: '莲', avatar: '🌸', expressions: { neutral: 'data:image/png;base64,NEUTRAL' } };
  addCardCustomExpressionSprite(card.id, 'smile', 'data:image/png;base64,SMILE_A');
  addCardCustomExpressionSprite(card.id, 'smile', 'data:image/png;base64,SMILE_B');
  for (let i = 0; i < 6; i += 1) {
    const picked = resolveCardSpriteWithVariants(card, 'smile', { seed: i });
    assert.notEqual(picked, 'data:image/png;base64,NEUTRAL');
  }

  // 3. Per-card jailbreak override disables autoMatchByModel
  const jbRes = resolveCardEffectiveJailbreakConfig(
    'card_v',
    { enabled: true, autoMatchByModel: true, activePresetId: 'p1', presets: [{ id: 'p1', name: 'P1' }, { id: 'p2', name: 'P2' }] },
    { presetId: 'p2' },
  );
  assert.equal(jbRes.config.activePresetId, 'p2');
  assert.equal(jbRes.config.autoMatchByModel, false);

  // 4. Nested {{char}} / {{user}} inside {{description}} and {{outlet::...}} are expanded
  const expanded = expandTavernMacros('{{description}} | {{outlet::lore}}', {
    char: '艾莉丝',
    user: '旅人',
    description: '{{char}}总是微笑看着{{user}}',
    outlets: { lore: '{{char}}的佩剑' },
  });
  assert.equal(expanded, '艾莉丝总是微笑看着旅人 | 艾莉丝的佩剑');

  // 5. Worldbook order reindex has no 9x cliff and normalizeTavernWorldbookEntry preserves order
  const reindexed = applyWorldbookEntryOrderReindex([
    { id: 'e1', keywords: ['kw1'], content: 'a', priority: 10 },
    { id: 'e2', keywords: ['kw2'], content: 'b', priority: 20 },
  ], { start: 100, step: 10, direction: 'asc' });
  assert.equal(reindexed.entries[0].order, 100);
  assert.equal(reindexed.entries[1].order, 110);
  assert.ok(reindexed.entries[1].priority > reindexed.entries[0].priority);
  const normEntry = normalizeTavernWorldbookEntry(reindexed.entries[1]);
  assert.equal(normEntry.order, 110);

  // 6. line_prefix at start=0 on leading newline does not corrupt or duplicate text
  const quoteAction = TAVERN_QUICK_FORMAT_ACTIONS.find((a) => a.mode === 'line_prefix');
  const fmtRes = applyQuickFormatToInput('\nhello', 0, 0, quoteAction);
  assert.equal(fmtRes.nextValue, '> \nhello');

  // 7. Token slices guards NaN maxSlices
  const sliceRes = segmentTextForTokenPreview('hello world', Number.NaN);
  assert.ok(sliceRes.slices.length > 0);

  // 8. composeImaginePrompt keeps freeSubject across non-free_extend modes
  const faceComposed = composeImaginePrompt({
    mode: 'face',
    charName: '艾莉丝',
    freeSubject: 'crimson scarf under snowfall',
  });
  assert.ok(faceComposed.prompt.includes('crimson scarf under snowfall'));

  // 9. CosyVoice /v1 URL does not double-append /v1, and Voice Map blocks prototype keys
  const cv = buildCustomTtsRequest({
    provider: 'cosyvoice',
    baseUrl: 'http://127.0.0.1:9880/v1',
    apiKey: '',
    model: 'CosyVoice2',
    voiceId: '中文女',
    speed: 1.0,
    rememberApiKey: false,
    streamingSpeech: false,
  }, '你好');
  assert.equal(cv.url, 'http://127.0.0.1:9880/v1/audio/speech');
  const safeSpeaker = resolveCustomTtsConfigForSpeaker({
    provider: 'openai',
    baseUrl: 'https://api.openai.com',
    apiKey: '',
    model: 'tts-1',
    voiceId: 'alloy',
    speed: 1.0,
    rememberApiKey: false,
    streamingSpeech: false,
    voiceMap: {},
  }, 'constructor', 'toString');
  assert.equal(safeSpeaker.voiceId, 'alloy');
});
