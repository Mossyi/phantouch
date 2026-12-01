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

test('Audit Wave 2: tavernVoice does not clamp empty speed/pitch to 0.5 or force absoluteTuning without explicit tuning', async () => {
  const voiceMod = await loadBundledModule('src/core/tavern/tavernVoice.ts');
  const options = voiceMod.getTavernTtsVoiceOptions('siliconflow');
  assert.ok(options.length > 0);
  const voiceId = options[0].id;

  const cfgEmpty = voiceMod.resolveTavernVoiceConfig(
    { enabled: true, engine: 'siliconflow', voiceId, speed: '', pitch: null, gain: undefined },
    'siliconflow',
  );
  assert.ok(cfgEmpty);
  assert.equal(cfgEmpty.rate, 1);
  assert.equal(cfgEmpty.pitch, 1);
  assert.equal(cfgEmpty.gain, 0);
  assert.equal(cfgEmpty.absoluteTuning, undefined);

  const cfgExplicit = voiceMod.resolveTavernVoiceConfig(
    { enabled: true, engine: 'siliconflow', voiceId, speed: 1.25 },
    'siliconflow',
  );
  assert.ok(cfgExplicit);
  assert.equal(cfgExplicit.rate, 1.25);
  assert.equal(cfgExplicit.absoluteTuning, true);
});

test('Audit Wave 2: buildTavernCardsZipBundle exports V2 JSON and forkTavernCardVariant clears linkedWorldbookId', async () => {
  const mergeMod = await loadBundledModule('src/core/tavern/tavernCardMerge.ts');
  const writerMod = await loadBundledModule('src/core/tavern/tavernCardWriter.ts');
  const card = {
    id: 'card_origin',
    name: '莲',
    avatar: '🌸',
    tag: '测试',
    description: '角色描述',
    personality: '温柔',
    scenario: '深夜茶室',
    firstMessage: '晚上好。',
    mesExamples: '',
    systemPromptAddon: '自定义系统提示',
    linkedWorldbookId: 'wb_original_123',
    hardwareEnchanted: false,
    source: 'preset',
  };

  const forked = writerMod.forkTavernCardVariant(card, '番外');
  assert.notEqual(forked.id, card.id);
  assert.equal(forked.linkedWorldbookId, undefined);

  const zipBytes = mergeMod.buildTavernCardsZipBundle([card]);
  const rawZipText = new TextDecoder('utf-8', { fatal: false }).decode(zipBytes);
  assert.match(rawZipText, /"spec":\s*"chara_card_v2"/);
  assert.match(rawZipText, /"first_mes":\s*"晚上好。"/);
});

test('Audit Wave 2: stExtensionHost injects strict CSP blocking network exfiltration', async () => {
  const extMod = await loadBundledModule('src/core/tavern/stExtensionHost.ts');
  const doc = extMod.buildStExtensionSandboxDoc(
    {
      id: 'ext_test',
      name: 'ext_test',
      displayName: 'Test Ext',
      version: '1.0.0',
      author: 'test',
      description: 'desc',
      enabled: true,
      entryJs: 'console.log("ok");',
      styleCss: '',
      settings: {},
      installedAt: Date.now(),
    },
    {
      charName: '莲',
      userName: '旅人',
      characterId: 'card_1',
      messages: [],
      variables: {},
    },
  );
  assert.match(doc, /http-equiv="Content-Security-Policy"/i);
  assert.match(doc, /connect-src 'none'/i);
  assert.match(doc, /frame-src 'none'/i);
});

test('Audit Wave 2: MCP enforces <=64 char tool name, normalizes empty schema, respects pause & ignores trailing SSE notifications', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  globalThis.localStorage = createMockStorage();
  try {
    const mcpMod = await loadBundledModule('src/core/tavern/tavernMcpClient.ts');
    const masterMod = await loadBundledModule('src/core/tavern/tavernExtensionMaster.ts');

    const longName = mcpMod.makeMcpNamespacedToolName(
      'very_long_server_slug_exceeding_limits',
      'extremely_long_remote_tool_name_that_would_otherwise_exceed_64_characters',
    );
    assert.ok(longName.length <= 64, `Expected <=64 chars, got ${longName.length}: ${longName}`);

    const norm = mcpMod.normalizeTavernMcpServer({
      id: 'srv_1',
      name: 'Demo',
      slug: 'demo',
      url: 'https://mcp.example.com/rpc',
      enabled: true,
      discoveredTools: [{ name: 'ping', description: 'Ping', inputSchema: {} }],
    });
    assert.ok(norm);
    assert.equal(norm.discoveredTools[0].inputSchema.type, 'object');
    assert.deepEqual(norm.discoveredTools[0].inputSchema.properties, {});

    // Mock SSE stream where a trailing notification arrives AFTER the real result frame
    globalThis.fetch = async (_url, init) => {
      const req = JSON.parse(String(init?.body || '{}'));
      const sseBody = [
        `data: ${JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: 'REAL_RESULT' }] } })}`,
        `data: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progress: 100 } })}`,
      ].join('\n\n');
      return new Response(sseBody, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    const callRes = await mcpMod.callTavernMcpTool(
      mcpMod.makeMcpNamespacedToolName(norm.id, 'ping'),
      {},
      [norm],
    );
    assert.equal(callRes.success, true);
    assert.equal(callRes.summary, 'REAL_RESULT');

    // Pausing MCP master switch must block tool calls
    masterMod.saveTavernExtensionMasterState({ paused: true, pauseMcp: true });
    const pausedRes = await mcpMod.callTavernMcpTool(
      mcpMod.makeMcpNamespacedToolName(norm.id, 'ping'),
      {},
      [norm],
    );
    assert.equal(pausedRes.success, false);
    assert.match(pausedRes.summary, /暂停/);
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  }
});

test('Audit Wave 2: external media blocker inspects multi-candidate srcset and bare CSS @import', async () => {
  const mediaMod = await loadBundledModule('src/core/tavern/tavernExternalMedia.ts');
  const html = '<source srcset="data:image/png;base64,AA 1x, https://tracker.example.com/pixel.png 2x"><style>@import "https://evil.example.com/a.css";</style>';
  const res = mediaMod.blockExternalMediaInMarkup(html, true);
  assert.equal(res.blockedCount, 2);
  assert.ok(!res.content.includes('tracker.example.com'));
  assert.ok(!res.content.includes('evil.example.com'));
});

test('Audit Wave 2: Macros 2.0 evaluates nested {{? {{roll::1d6}} + 5}} inside {{setvar}}', async () => {
  const macrosMod = await loadBundledModule('src/core/tavern/tavernMacros.ts');
  const vars = {};
  const out = macrosMod.expandTavernMacros(
    '{{setvar::dmg::{{? {{roll::1d6}} + 5}}}}dmg={{getvar::dmg}}',
    { charName: '莲', userName: '旅人', variables: vars },
  );
  const dmgVal = Number(vars.dmg);
  assert.ok(Number.isInteger(dmgVal) && dmgVal >= 6 && dmgVal <= 11, `Expected dmg in 6..11, got ${vars.dmg} (out=${out})`);
  assert.equal(out, `dmg=${dmgVal}`);
});

test('Audit Wave 2: tavernImageCaption blocks SSRF/http/credential/svg URLs and aborts immediately when signal is aborted', async () => {
  const capMod = await loadBundledModule('src/core/tavern/tavernImageCaption.ts');
  const dummyCfg = { apiKey: 'sk-test', baseUrl: 'https://api.example.com/v1', model: 'gpt-4o-mini', temperature: 0.5, selectedPersonaId: 'custom' };
  const blockedUrls = [
    'http://example.com/a.png',
    'https://127.0.0.1/secret.png',
    'https://192.168.1.10/cam.jpg',
    'https://user:pass@example.com/img.png',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  ];
  for (const url of blockedUrls) {
    const out = await capMod.generateTavernImageCaption(url, dummyCfg);
    assert.equal(out, '', `Expected blocked URL to return empty string: ${url}`);
  }
  const ac = new AbortController();
  ac.abort();
  const abortedOut = await capMod.generateTavernImageCaption('data:image/png;base64,AAAA', dummyCfg, undefined, ac.signal);
  assert.equal(abortedOut, '');
});

test('Audit Wave 2: overlayBack removes throwing layer so back stack never deadlocks', async () => {
  const backMod = await loadBundledModule('src/core/platform/overlayBack.ts');
  const stack = backMod.createBackStack();
  let bottomClosed = false;
  stack.push('tab', () => { bottomClosed = true; });
  stack.push('overlay', () => { throw new Error('broken modal close'); });

  assert.equal(stack.handleBack(), 'closed');
  assert.equal(stack.size, 1);
  assert.equal(stack.handleBack(), 'closed');
  assert.equal(bottomClosed, true);
});

test('Audit Wave 2: Workshop modules guard empty queries & NaN inputs', async () => {
  const facMod = await loadBundledModule('src/core/tavern/tavernFactions.ts');
  const effMod = await loadBundledModule('src/core/tavern/tavernStatusEffects.ts');
  const clkMod = await loadBundledModule('src/core/tavern/tavernWorldClock.ts');

  const facState = {
    enabled: true,
    worldTension: 50,
    tensionLabel: '紧张度',
    injectDepth: 3,
    factions: [
      { id: 'f1', name: '暗影公会', reputation: 0, stanceNote: '' },
      { id: 'f2', name: '影', reputation: 10, stanceNote: '' },
    ],
    updatedAt: 0,
  };
  assert.equal(facMod.adjustFactionReputation(facState, '   ', 10).matched, undefined);
  const exactRes = facMod.adjustFactionReputation(facState, '影', 5);
  assert.equal(exactRes.matched?.id, 'f2');
  assert.equal(exactRes.matched?.reputation, 15);

  const effNext = effMod.addStatusEffectItem(
    effMod.createDefaultStatusEffectsState(),
    { name: '虚弱', target: 'char', polarity: 'debuff', effectNote: 'test', remainingTurns: Number.NaN },
  );
  assert.equal(effNext.effects[0].remainingTurns, null);

  const clkNext = clkMod.advanceWorldClock(
    { ...clkMod.createDefaultWorldClockState(), totalMinutes: Number.NaN },
    30,
  );
  assert.equal(clkNext.totalMinutes, 30);
});

test('Audit Wave 2: worldbook @@fallback respects @@exclude_keys and probability=0', async () => {
  const wbMod = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');
  const book = {
    id: 'wb_fb',
    name: 'Fallback Book',
    enabled: true,
    scope: 'global',
    boundCardIds: [],
    scanDepth: 4,
    tokenBudget: 800,
    entries: [
      {
        id: 'e_excluded',
        name: 'Excluded Fallback',
        keywords: [],
        secondaryKeywords: [],
        content: '@@fallback\n@@exclude_keys 禁词\nFallback excluded body',
        enabled: true,
        constant: false,
        priority: 100,
        caseSensitive: false,
        useRegex: false,
      },
      {
        id: 'e_prob0',
        name: 'Zero Prob Fallback',
        keywords: [],
        secondaryKeywords: [],
        content: '@@fallback\nFallback prob0 body',
        enabled: true,
        constant: false,
        priority: 100,
        probability: 0,
        caseSensitive: false,
        useRegex: false,
      },
    ],
  };
  const res = wbMod.matchTavernWorldbooks(
    [book],
    [{ role: 'user', content: '这里出现了禁词' }],
    { rng: () => 0.5 },
  );
  assert.equal(res.length, 0);
});

test('Audit Wave 2: installBuiltInJailbreakPreset rejects cleanly at max cap', async () => {
  const jbMod = await loadBundledModule('src/core/tavern/tavernJailbreak.ts');
  const maxPresets = jbMod.TAVERN_JAILBREAK_MAX_PRESETS;
  const presets = Array.from({ length: maxPresets }, (_, i) => jbMod.createEmptyTavernJailbreakPreset(`方案_${i}`, `jb_${i}`));
  const cfg = {
    enabled: true,
    applyToCompanion: false,
    autoMatchByModel: false,
    activePresetId: presets[0].id,
    presets,
  };
  const starterId = jbMod.BUILT_IN_JAILBREAK_STARTER_PRESETS[0].id;
  const res = jbMod.installBuiltInJailbreakPreset(cfg, starterId);
  assert.equal(res.installed, false);
  assert.equal(res.config.presets.length, maxPresets);
});

test('Audit Wave 2: static safety guards across deviceManager, TTS, PhoneCall, TextRules, VirtualList and Worker', () => {
  const dmSrc = fs.readFileSync(path.resolve(ROOT, 'src/core/deviceManager.ts'), 'utf8');
  assert.match(dmSrc, /sendPacketWithTimeout\(/);
  assert.match(dmSrc, /this\.notifyEmergencyStop\(\)/);
  assert.match(dmSrc, /if \(err instanceof HardwareWriteTimeoutError\)\s*\{\s*void this\.handleEmsWriteTimeout\(err\)/);

  const ttsSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/hooks/useTavernTts.ts'), 'utf8');
  assert.match(ttsSrc, /if \(played \|\| ttsSequenceRef\.current !== seq\) return;/);

  const phoneSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/PhoneCallOverlay.tsx'), 'utf8');
  assert.match(phoneSrc, /hangUp\(\);\s*onEmergencyStop\(\);/);

  const storeSrc = fs.readFileSync(path.resolve(ROOT, 'src/store/useAppStore.ts'), 'utf8');
  assert.match(storeSrc, /stopCustomTtsPlayback\(\);/);

  const rulesSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernTextRulesTab.tsx'), 'utf8');
  assert.match(rulesSrc, /160 - ext\.length/);

  const vlistSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernVirtualizedMessageList.tsx'), 'utf8');
  assert.match(vlistSrc, /Math\.min\(count - 1, lo\)/);

  const workerSrc = fs.readFileSync(path.resolve(ROOT, 'cloudflare/updater-worker/src/index.ts'), 'utf8');
  assert.match(workerSrc, /validNative === null \|\| validNative < entry\.minNativeVersionCode/);
});
