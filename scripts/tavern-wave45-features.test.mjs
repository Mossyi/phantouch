import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const rootDir = process.cwd();

async function loadBundledModule(relPath) {
  const abs = path.resolve(rootDir, relPath);
  const res = await esbuild.build({
    entryPoints: [abs],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
    plugins: [
      {
        name: 'stub-capacitor',
        setup(build) {
          build.onResolve({ filter: /^@capacitor/ }, (args) => ({ path: args.path, namespace: 'cap-stub' }));
          build.onLoad({ filter: /.*/, namespace: 'cap-stub' }, () => ({
            contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const BleClient = {}; export const registerPlugin = () => ({}); export default {};',
            loader: 'js',
          }));
        },
      },
    ],
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

test('Wave 45.1: maxTokens 65536 unlock, -2..2 penalties, hideChatAvatars CSS, playSoundUnfocused & WI budget fields', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const cfg = gen.normalizeTavernGenerationConfig({
    maxTokens: 32768,
    frequencyPenalty: -1.25,
    presencePenalty: -0.75,
    playSoundUnfocused: true,
    worldbookContextPercent: 35,
    worldbookMinActivationsDepthMax: 40,
    hideChatAvatars: true,
  });
  assert.equal(cfg.maxTokens, 32768);
  assert.equal(cfg.frequencyPenalty, -1.25);
  assert.equal(cfg.presencePenalty, -0.75);
  assert.equal(cfg.playSoundUnfocused, true);
  assert.equal(cfg.worldbookContextPercent, 35);
  assert.equal(cfg.worldbookMinActivationsDepthMax, 40);

  const clamped = gen.normalizeTavernGenerationConfig({
    maxTokens: 999999,
    frequencyPenalty: -5,
    presencePenalty: 5,
    worldbookContextPercent: 95,
  });
  assert.equal(clamped.maxTokens, 65536);
  assert.equal(clamped.frequencyPenalty, -2);
  assert.equal(clamped.presencePenalty, 2);
  assert.equal(clamped.worldbookContextPercent, 80);

  const css = gen.buildTavernVisualCustomCss({ hideChatAvatars: true });
  assert.match(css, /\.tavern-msg-avatar\s*\{\s*display:\s*none !important;/);
});

test('Wave 45.2: Prompt Manager granular ST markers (WI Before/After & sandwiched char slots) round-trip', async () => {
  const jb = await loadBundledModule('src/core/tavern/tavernJailbreak.ts');
  const stSandwiched = JSON.stringify({
    name: 'GranularPreset',
    prompts: [
      { identifier: 'worldInfoBefore', name: 'WI Before', marker: true, system_prompt: true },
      { identifier: 'charDescription', name: 'Char Desc', marker: true, system_prompt: true },
      { identifier: 'midRule', name: 'Mid Rule', role: 'system', content: 'MIDDLE_SANDWICH_RULE', marker: false, injection_position: 0 },
      { identifier: 'scenario', name: 'Scenario', marker: true, system_prompt: true },
      { identifier: 'worldInfoAfter', name: 'WI After', marker: true, system_prompt: true },
      { identifier: 'chatHistory', name: 'Chat History', marker: true, system_prompt: true },
    ],
    prompt_order: [{
      character_id: 100001,
      order: [
        { identifier: 'worldInfoBefore', enabled: true },
        { identifier: 'charDescription', enabled: true },
        { identifier: 'midRule', enabled: true },
        { identifier: 'scenario', enabled: true },
        { identifier: 'worldInfoAfter', enabled: true },
        { identifier: 'chatHistory', enabled: true },
      ],
    }],
  });

  const imported = jb.importTavernJailbreakJson(jb.normalizeTavernJailbreakConfig({}), stSandwiched);
  assert.equal(imported.error, undefined);
  const preset = jb.getActiveTavernJailbreakPreset(imported.config);
  const markers = preset.entries.filter((e) => e.marker).map((e) => e.marker);
  assert.deepEqual(markers, ['worldbook_before', 'char_description', 'scenario', 'worldbook_after', 'chat_history']);

  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: '',
    messages: [{ role: 'user', content: '你好' }],
    config: { ...imported.config, enabled: true },
    markerSlots: {
      worldbook_before: 'WB_BEFORE_SLOT',
      worldbook_after: 'WB_AFTER_SLOT',
      char_description: 'CHAR_DESC_SLOT',
      scenario: 'SCENARIO_SLOT',
    },
  });
  const sysText = [compiled.systemPrompt, ...compiled.messages.map((m) => m.content)].join('\n');
  assert.ok(sysText.indexOf('WB_BEFORE_SLOT') < sysText.indexOf('CHAR_DESC_SLOT'));
  assert.ok(sysText.indexOf('CHAR_DESC_SLOT') < sysText.indexOf('MIDDLE_SANDWICH_RULE'));
  assert.ok(sysText.indexOf('MIDDLE_SANDWICH_RULE') < sysText.indexOf('SCENARIO_SLOT'));
  assert.ok(sysText.indexOf('SCENARIO_SLOT') < sysText.indexOf('WB_AFTER_SLOT'));

  const exported = jb.exportPresetAsSillyTavernJson(preset);
  assert.match(exported, /"worldInfoBefore"/);
  assert.match(exported, /"worldInfoAfter"/);
  assert.match(exported, /"scenario"/);

  const expanded = jb.expandPresetToGranularMarkers(jb.createEmptyTavernJailbreakPreset('ExpandTest'));
  assert.ok(expanded.entries.some((e) => e.marker === 'worldbook_before'));
  assert.ok(expanded.entries.some((e) => e.marker === 'worldbook_after'));
  assert.ok(expanded.entries.some((e) => e.marker === 'char_description'));
  assert.ok(expanded.entries.some((e) => e.marker === 'dialogue_examples'));
});

test('Wave 45.3: STscript /foreach, /return, /regex, /qr-set-on|off, /newchat & slash_command regex hook', async () => {
  const sc = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  const vars = {};
  const notices = [];
  const qrStates = new Map();
  let newChatCalled = 0;

  const host = {
    getVariables: () => vars,
    updateVariables: (patch) => Object.assign(vars, patch),
    notice: (m) => notices.push(m),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    runNamedRegex: (name, text) => (name === 'shout' ? text.toUpperCase() : text),
    toggleQuickReplySet: (setName, enabled) => {
      qrStates.set(setName, enabled);
      return `${setName}:${enabled ? 'on' : 'off'}`;
    },
    startNewChat: () => {
      newChatCalled += 1;
      return 'newchat_ok';
    },
    applySlashCommandRegex: (text) => text.replace(/SECRET/g, '[REDACTED]'),
  };

  // /foreach over JSON array
  const r1 = await sc.executeTavernSlashScript('/foreach ["a","b","c"] {: /upper {{var::item}} :}', host);
  assert.equal(r1.handled, true);
  assert.equal(r1.pipe, '["A","B","C"]');

  // /return early exits top-level pipeline
  const r2 = await sc.executeTavernSlashScript('/return EARLY_VAL | /pass SHOULD_NOT_RUN', host);
  assert.equal(r2.handled, true);
  assert.equal(r2.pipe, 'EARLY_VAL');

  // /regex + applySlashCommandRegex
  const r3 = await sc.executeTavernSlashScript('/regex name="shout" hello secret', host);
  assert.equal(r3.handled, true);
  assert.equal(r3.pipe, 'HELLO [REDACTED]');

  // /qr-set-on & /qr-set-off
  await sc.executeTavernSlashScript('/qr-set-on RPG面板 | /qr-set-off 旧面板', host);
  assert.equal(qrStates.get('RPG面板'), true);
  assert.equal(qrStates.get('旧面板'), false);

  // /newchat
  const r4 = await sc.executeTavernSlashScript('/newchat', host);
  assert.equal(r4.handled, true);
  assert.equal(newChatCalled, 1);
});

test('Wave 45.4: Macros {{authorsNote}}, {{chatName}}, {{comment::...}}, {{var::k}} & reasoning prompt transform', async () => {
  const mac = await loadBundledModule('src/core/tavern/tavernMacros.ts');
  const out = mac.expandTavernMacros(
    'AN={{authorsNote}}|CHAT={{chatName}}|V={{var::hp}}{{comment::hidden note here}}|END',
    {
      authorsNote: '紧张悬疑',
      chatName: '雨夜序章',
      variables: { hp: '88' },
    },
  );
  assert.equal(out, 'AN=紧张悬疑|CHAT=雨夜序章|V=88|END');

  const rt = await loadBundledModule('src/core/tavern/tavernReasoningTemplates.ts');
  const injected = rt.applyReasoningBackInjectionToMessages(
    [{ role: 'assistant', content: '正文', thinking: '内部秘密草稿' }],
    { enabled: true, presetId: 'think_xml', includeInContextDepth: 1, prefix: '<think>', suffix: '</think>' },
    'deepseek-r1',
    (thought) => thought.replace('秘密', '[过滤]'),
  );
  assert.match(injected[0].content, /<think>\n内部\[过滤\]草稿\n<\/think>\n正文/);
});

test('Wave 45.5: Group template supports up to 8 members & Card PNG/CharX export includes external worldbook', async () => {
  const gc = await loadBundledModule('src/core/tavern/tavernGroupChat.ts');
  const cards = Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, name: `角色${i}` }));
  const parsed = gc.parseGroupSceneTemplateJson(
    JSON.stringify({ memberNames: cards.map((c) => c.name), settings: { autoModeDelaySec: 12, allowSelfResponses: true } }),
    cards,
    'c0',
  );
  assert.ok(parsed);
  assert.equal(parsed.participantIds.length, 7);
  assert.equal(parsed.settings.autoModeDelaySec, 12);
  assert.equal(parsed.settings.allowSelfResponses, true);

  const { TavernCardParser } = await loadBundledModule('src/core/tavern/tavernCardParser.ts');
  const card = {
    id: 'card_wb',
    name: '莲',
    avatar: '🌸',
    tag: '剧情',
    description: '测试角色',
    personality: '冷静',
    scenario: '雨夜',
    firstMessage: '你好',
    linkedWorldbookId: 'wb_ext_1',
    hardwareEnchanted: false,
    source: 'preset',
  };
  const extBooks = [{
    id: 'wb_ext_1',
    name: '专属秘境',
    description: '',
    enabled: true,
    boundCardIds: ['card_wb'],
    entries: [{
      id: 'e1',
      name: '秘境法则',
      keywords: ['秘境'],
      secondaryKeywords: [],
      content: '秘境中禁止飞行',
      enabled: true,
      priority: 100,
      caseSensitive: false,
    }],
  }];
  const charxBytes = TavernCardParser.exportCharxCard(card, extBooks);
  const decodedText = new TextDecoder('utf-8', { fatal: false }).decode(charxBytes);
  assert.match(decodedText, /秘境中禁止飞行/);
});

test('Wave 45.6: Lazy-split boundaries & UI controls wired cleanly in source files', () => {
  const textRulesSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernTextRulesTab.tsx'), 'utf8');
  assert.match(textRulesSrc, /lazy\(\(\) =>\s*import\('\.\/TavernExtensionsPanel'\)/);

  const lorebookSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernLorebookTab.tsx'), 'utf8');
  assert.match(lorebookSrc, /lazy\(\(\) =>\s*import\('\.\/TavernWorldbookManager'\)/);

  const chatSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.match(chatSrc, /lazy\(\(\) => import\('\.\/TavernChatQuickMenuSheet'\)/);

  const extSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsPanel.tsx'), 'utf8');
  assert.match(extSrc, /executeOnGroupMemberDraft/);

  const jbEditorSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernJailbreakEditor.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernJailbreakAdvancedPanels.tsx'), 'utf8');
  assert.match(jbEditorSrc, /expandPresetToGranularMarkers/);
  assert.match(jbEditorSrc, /forbidOverrides/);
  assert.match(jbEditorSrc, /squashSystemMessages/);

  const wbMgrSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8');
  assert.match(wbMgrSrc, /delayUntilRecursion/);
  assert.match(wbMgrSrc, /useGroupScoring/);
  assert.match(wbMgrSrc, /automationId/);
});
