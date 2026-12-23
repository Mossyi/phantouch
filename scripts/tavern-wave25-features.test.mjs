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

test('Wave 25 #1: <shock>JSON</shock> hardware fallback bridge enforces whitelist, bounds, code-fence ignore, emergency_stop short-circuit, and display stripping', async () => {
  const {
    shouldInjectShockTagBridge,
    buildShockTagProtocolPrompt,
    parseShockTagCommands,
    stripShockTagsForDisplay,
    executeShockTagCommands,
  } = await loadBundledModule('src/core/tavern/tavernShockTagBridge.ts');

  // Protocol gating
  assert.equal(shouldInjectShockTagBridge({ hardwareEnchanted: false, provider: 'dzmm' }), false);
  assert.equal(shouldInjectShockTagBridge({ hardwareEnchanted: true, useImmersiveStory: true, provider: 'dzmm' }), false);
  assert.equal(shouldInjectShockTagBridge({ hardwareEnchanted: true, shockTagFallbackEnabled: false, provider: 'dzmm' }), false);
  assert.equal(shouldInjectShockTagBridge({ hardwareEnchanted: true, provider: 'dzmm' }), true);
  assert.equal(shouldInjectShockTagBridge({ hardwareEnchanted: true, provider: 'custom', protocol: 'anthropic', model: 'claude-3-7-sonnet' }), true);
  assert.equal(shouldInjectShockTagBridge({ hardwareEnchanted: true, provider: 'custom', protocol: 'gemini', model: 'gemini-2.5-pro' }), true);
  assert.equal(shouldInjectShockTagBridge({ hardwareEnchanted: true, provider: 'custom', protocol: 'openai', model: 'deepseek-reasoner' }), true);
  assert.equal(shouldInjectShockTagBridge({ hardwareEnchanted: true, provider: 'custom', protocol: 'openai', model: 'gpt-4o' }), false);

  const prompt = buildShockTagProtocolPrompt({ ems: { connected: true, strengthA: 12, strengthB: 8, maxStrength: 60 } });
  assert.match(prompt, /<shock>/);
  assert.match(prompt, /emergency_stop/);
  assert.match(prompt, /0~60/);

  // Code block ignored, invalid tools ignored, max 2 commands, invalid bounds rejected
  const raw = [
    '正文开始。',
    '```xml',
    '<shock>{"tool":"set_ems_strength","channel":"AB","strength":99,"duration_sec":5}</shock>',
    '```',
    '<shock>{"tool":"exec_shell","cmd":"rm -rf /"}</shock>',
    '<shock>{"tool":"set_ems_strength","channel":"ab","strength":999,"duration_sec":999}</shock>',
    '<shock>{"tool":"set_toy_motor","motor_a":99,"motor_b":-5,"motor_c":4,"duration_sec":999}</shock>',
    '<shock>{"tool":"set_ems_strength","channel":"ab","strength":20,"duration_sec":6}</shock>',
    '<shock>{"tool":"set_toy_motor","motor_a":20,"motor_b":0,"motor_c":4,"duration_sec":30}</shock>',
    '<shock>{"tool":"toy_turbo","duration_sec":3}</shock>',
  ].join('\n');

  const cmds = parseShockTagCommands(raw);
  assert.equal(cmds.length, 2);
  assert.equal(cmds[0].tool, 'set_ems_strength');
  assert.deepEqual(cmds[0].args, { channel: 'AB', strength: 20, duration_sec: 6 });
  assert.equal(cmds[1].tool, 'set_toy_motor');
  assert.deepEqual(cmds[1].args, { motor_a: 20, motor_b: 0, motor_c: 4, duration_sec: 30 });

  // emergency_stop overrides batch and drops other commands
  const stopBatch = parseShockTagCommands(
    '停！<shock>{"tool":"set_ems_strength","channel":"A","strength":30,"duration_sec":5}</shock><shock>{"tool":"emergency_stop"}</shock>',
  );
  assert.equal(stopBatch.length, 1);
  assert.equal(stopBatch[0].tool, 'emergency_stop');

  // Display stripping handles both complete & streaming partial tags
  assert.equal(
    stripShockTagsForDisplay('你好<shock>{"tool":"toy_turbo","duration_sec":3}</shock>世界', false),
    '你好世界',
  );
  assert.equal(
    stripShockTagsForDisplay('正在输出<shock>{"tool":"set_ems', true),
    '正在输出',
  );
  assert.equal(stripShockTagsForDisplay('正在输出<sho', true), '正在输出');

  // Executor calls DeviceManager safely and schedules toy auto-stop
  const calls = [];
  const mockDevice = {
    async setEmsStrength(ch, st, dur) { calls.push(['setEmsStrength', ch, st, dur]); return '已设定 EMS'; },
    async sendEmsWave(ch, w, dur) { calls.push(['sendEmsWave', ch, w, dur]); return '已发波形'; },
    async setToyMotor(a, b, c) { calls.push(['setToyMotor', a, b, c]); return '已设定马达'; },
    scheduleOutputStop(ch, dur) { calls.push(['scheduleOutputStop', ch, dur]); },
    async playToyPattern(p, dur) { calls.push(['playToyPattern', p, dur]); return '已播放'; },
    async triggerTurbo(dur) { calls.push(['triggerTurbo', dur]); return '已爆发'; },
    async enemaFill(dur) { calls.push(['enemaFill', dur]); return '注液'; },
    async enemaDrain(dur) { calls.push(['enemaDrain', dur]); return '排液'; },
    async playEnemaPattern(p, dur) { calls.push(['playEnemaPattern', p, dur]); return '模式'; },
    async emergencyStop(fromAi) { calls.push(['emergencyStop', fromAi]); return '已急停'; },
  };
  const logs = await executeShockTagCommands(cmds, mockDevice);
  assert.equal(logs.length, 2);
  assert.equal(logs[0].success, true);
  assert.equal(logs[1].success, true);
  assert.deepEqual(calls, [
    ['setEmsStrength', 'AB', 20, 6],
    ['setToyMotor', 20, 0, 4],
    ['scheduleOutputStop', 'toy', 30],
  ]);
});

test('Wave 25 #2: Mobile touch quick formatting bar wraps, unwraps, centers empty cursor, and toggles quote lines', async () => {
  const { TAVERN_QUICK_FORMAT_ACTIONS, applyQuickFormatToInput } =
    await loadBundledModule('src/core/tavern/tavernInputFormat.ts');

  const actionWrap = TAVERN_QUICK_FORMAT_ACTIONS.find((a) => a.id === 'action');
  const cornerWrap = TAVERN_QUICK_FORMAT_ACTIONS.find((a) => a.id === 'dialogue_corner');
  const quoteAct = TAVERN_QUICK_FORMAT_ACTIONS.find((a) => a.id === 'quote');
  const oocAct = TAVERN_QUICK_FORMAT_ACTIONS.find((a) => a.id === 'ooc');
  assert.ok(actionWrap && cornerWrap && quoteAct && oocAct);

  // Empty selection places cursor right inside markers
  const emptyWrap = applyQuickFormatToInput('', 0, 0, cornerWrap);
  assert.equal(emptyWrap.nextValue, '「」');
  assert.equal(emptyWrap.nextSelectionStart, 1);
  assert.equal(emptyWrap.nextSelectionEnd, 1);
  assert.equal(emptyWrap.unwrapped, false);

  // Clicking again immediately unwraps empty pair
  const emptyUnwrap = applyQuickFormatToInput(emptyWrap.nextValue, 1, 1, cornerWrap);
  assert.equal(emptyUnwrap.nextValue, '');
  assert.equal(emptyUnwrap.unwrapped, true);

  // Wrap selection and toggle unwrap
  const wrapped = applyQuickFormatToInput('她轻轻点头', 0, 5, actionWrap);
  assert.equal(wrapped.nextValue, '*她轻轻点头*');
  assert.equal(wrapped.nextSelectionStart, 1);
  assert.equal(wrapped.nextSelectionEnd, 6);
  const unwrapped = applyQuickFormatToInput(wrapped.nextValue, wrapped.nextSelectionStart, wrapped.nextSelectionEnd, actionWrap);
  assert.equal(unwrapped.nextValue, '她轻轻点头');
  assert.equal(unwrapped.unwrapped, true);

  // Quote line prefix toggles multi-line cleanly
  const quoted = applyQuickFormatToInput('第一行\n第二行', 0, 7, quoteAct);
  assert.equal(quoted.nextValue, '> 第一行\n> 第二行');
  const unquoted = applyQuickFormatToInput(quoted.nextValue, 0, quoted.nextValue.length, quoteAct);
  assert.equal(unquoted.nextValue, '第一行\n第二行');
  assert.equal(unquoted.unwrapped, true);
});

test('Wave 25 #3: Token color slice preview segments mixed CJK/English/digits/newlines with safe cap', async () => {
  const { segmentTextForTokenPreview, TAVERN_TOKEN_SLICE_COLORS } =
    await loadBundledModule('src/core/tavern/tavernTokenSlices.ts');

  const preview = segmentTextForTokenPreview('你好世界 Hello internationalization 2026!\n第二行');
  assert.ok(preview.slices.length >= 6);
  assert.equal(preview.cjkCount, 7);
  assert.equal(preview.latinWordCount, 2);
  assert.equal(preview.truncated, false);
  assert.ok(preview.slices.some((s) => s.isNewline && s.displayText === '↵'));
  assert.ok(preview.slices.every((s) => s.colorIndex >= 0 && s.colorIndex < TAVERN_TOKEN_SLICE_COLORS.length));

  // Long text truncates cleanly to maxSlices without throwing
  const huge = segmentTextForTokenPreview('测试文本 '.repeat(300), 50);
  assert.equal(huge.slices.length, 50);
  assert.equal(huge.truncated, true);
  assert.ok(huge.totalSlices > 50);
});

test('Wave 25 #4: Web scraper enforces strict HTTPS/SSRF rules and extracts clean readable article text', async () => {
  const { validateSafePublicHttpsUrl, extractReadableTextFromHtml } =
    await loadBundledModule('src/core/tavern/tavernWebScraper.ts');

  // Public HTTPS allowed
  assert.equal(validateSafePublicHttpsUrl('https://example.com/wiki/lore').hostname, 'example.com');

  // Non-HTTPS, credentials, localhost, LAN, IPv6-ULA, IPv4-mapped-IPv6, integer IP must all throw
  for (const bad of [
    'http://example.com/page',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://user:pass@example.com/secret',
    'https://localhost/admin',
    'https://127.0.0.1/internal',
    'https://192.168.1.1/router',
    'https://10.0.0.5/api',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/secret',
    'https://[::ffff:127.0.0.1]/secret',
    'https://2130706433/secret',
    'https://0x7f000001/secret',
    'https://mybox.local/api',
  ]) {
    assert.throws(() => validateSafePublicHttpsUrl(bad), `Expected SSRF block for ${bad}`);
  }

  // Readable HTML extraction strips scripts/styles/nav/footer & decodes entities
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>月面都市设定集 &amp; 编年史</title>
        <style>body { color: red; }</style>
        <script>alert('xss')</script>
      </head>
      <body>
        <nav>首页 | 登录 | 广告</nav>
        <article>
          <h1>第一章：静海穹顶</h1>
          <p>在 2149 年，月面都市&ldquo;静海穹顶&rdquo;完成了第三期生态环工程，全城拥有超过十二座低重力花园与轨道电梯中继站，市民普遍佩戴神经同步手环进行日常交互与记忆备份。</p>
          <p>机械师行会驻扎在南区深井，负责维护反应堆与外骨骼装甲。</p>
        </article>
        <footer>Copyright 2026</footer>
      </body>
    </html>
  `;
  const extracted = extractReadableTextFromHtml(html, 'https://example.com/lore');
  assert.equal(extracted.title, '月面都市设定集 & 编年史');
  assert.match(extracted.text, /静海穹顶/);
  assert.match(extracted.text, /机械师行会/);
  assert.doesNotMatch(extracted.text, /alert\('xss'\)/);
  assert.doesNotMatch(extracted.text, /首页 \| 登录/);
  assert.doesNotMatch(extracted.text, /Copyright 2026/);
});

test('Wave 25 #5: Per-character theme override sanitizes colors/CSS and scopes strictly under .tavern-chat-root', async () => {
  const {
    TAVERN_CARD_THEME_PRESETS,
    normalizeCardThemeOverride,
    buildCardThemeScopedCss,
  } = await loadBundledModule('src/core/tavern/tavernCardThemes.ts');

  assert.ok(TAVERN_CARD_THEME_PRESETS.length >= 6);

  const normalized = normalizeCardThemeOverride({
    presetId: 'cyber_neon',
    chatDisplayMode: 'document',
    avatarShape: 'portrait',
    accentColor: '#06B6D4',
    aiBubbleBg: 'javascript:alert(1)', // invalid hex -> stripped
    dialogueColor: '#22d3ee',
    bubbleRadius: 999, // clamped to 28
    customCss: '@import url(https://evil.test/x.css); </style><script>alert(1)</script> .tavern-chat-root .liquid-bubble-ai { letter-spacing: 0.5px; }',
  });
  assert.ok(normalized);
  assert.equal(normalized.accentColor, '#06b6d4');
  assert.equal(normalized.aiBubbleBg, undefined);
  assert.equal(normalized.bubbleRadius, 28);
  assert.doesNotMatch(normalized.customCss || '', /@import|<\/style>|javascript:|https:/i);

  const css = buildCardThemeScopedCss(normalized);
  assert.match(css, /\.tavern-chat-root/);
  assert.match(css, /border-radius: 28px !important/);
  assert.match(css, /color: #22d3ee !important/);
  assert.match(css, /height: 48px !important/);
});

test('Wave 25 #6: Character card URL import detects magic bytes, rejects HTML/SVG, and parses V2 JSON cards cleanly', async () => {
  const { detectCardFormatFromBytes, parseCharacterCardFromBytes } =
    await loadBundledModule('src/core/tavern/tavernCardUrlImport.ts');

  assert.equal(detectCardFormatFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(detectCardFormatFromBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00])), 'zip');
  assert.equal(detectCardFormatFromBytes(new TextEncoder().encode('  {"spec":"chara_card_v2"}')), 'json');
  assert.equal(detectCardFormatFromBytes(new TextEncoder().encode('<!DOCTYPE html><html></html>')), null);

  await assert.rejects(
    () => parseCharacterCardFromBytes(new TextEncoder().encode('<html><body>Not a card</body></html>')),
    /网页或 SVG/,
  );

  const sampleCardBytes = new TextEncoder().encode(JSON.stringify({
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: '星野凛',
      description: '月面天文台首席观测员。',
      personality: '冷静温柔',
      scenario: '深夜观测室',
      first_mes: '「今晚的星轨很安静，要一起看吗？」',
      tags: ['科幻', '观测员'],
    },
  }));
  const parsed = await parseCharacterCardFromBytes(sampleCardBytes, { url: 'https://example.com/rin.json' });
  assert.equal(parsed.name, '星野凛');
  assert.match(parsed.firstMessage, /星轨/);
});

test('Wave 25 UI & invariant contract: all 6 features wired cleanly and TavernChatTab preserves zero forbidden strings', () => {
  const chatTab = ((fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const modals = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernVisualToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernReferenceModals.tsx'), 'utf8');
  const wbMgr = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernWorldbookEntryEditor.tsx'), 'utf8'));
  const cardsTab = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8'));
  const apiTab = ((fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8'));

  // Strict repo invariant
  assert.equal(chatTab.includes('好感'), false, 'TavernChatTab.tsx must not contain forbidden string');

  // Feature wiring assertions
  assert.match(chatTab, /buildShockTagProtocolPrompt/);
  assert.match(chatTab, /executeShockTagCommands/);
  assert.match(chatTab, /TAVERN_QUICK_FORMAT_ACTIONS/);
  assert.match(chatTab, /buildCardThemeScopedCss/);
  assert.match(chatTab, /TavernCardThemeModal/);
  assert.match(modals, /segmentTextForTokenPreview/);
  assert.match(modals, /TavernCardThemeModal/);
  assert.match(wbMgr, /fetchWebPageForDataBank/);
  assert.match(cardsTab, /fetchCharacterCardFromUrl/);
  assert.match(apiTab, /shockTagFallbackEnabled/);
});
