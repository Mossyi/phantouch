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

test('Wave 46.1: 12 stop strings limit, default 4-stop API cap, and client-side stop guard skipping <think> blocks', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const jb = await loadBundledModule('src/core/tavern/tavernJailbreak.ts');

  assert.equal(gen.MAX_CLIENT_STOP_STRINGS, 12);
  assert.equal(jb.TAVERN_JAILBREAK_MAX_STOP_STRINGS, 12);

  const rawStops = Array.from({ length: 15 }, (_, i) => `STOP_${i + 1}`);
  const cfg = gen.normalizeTavernGenerationConfig({ customStoppingStrings: rawStops });
  assert.equal(cfg.customStoppingStrings.length, 12);

  // OpenAI-compliant default cap remains 4 for API payload
  const apiStops = gen.mergeCustomStoppingStrings(rawStops, [], undefined);
  assert.equal(apiStops.length, 4);

  // Client-side stop merge allows up to 12
  const clientStops = gen.mergeCustomStoppingStrings(rawStops, [], undefined, gen.MAX_CLIENT_STOP_STRINGS);
  assert.equal(clientStops.length, 12);

  // Truncates visible text outside <think>, ignores stop string inside closed <think>
  const withClosedThink = '<think>User: internal reasoning should not cut</think>\n她抬起头。\nUser: 我抢话了';
  const r1 = gen.applyClientStopStrings(withClosedThink, ['\nUser:']);
  assert.equal(r1.matchedStop, '\nUser:');
  assert.equal(r1.text, '<think>User: internal reasoning should not cut</think>\n她抬起头。');

  // Ignores stop string inside an unclosed streaming <think> block
  const withUnclosedThink = '<think>思考中\nUser: 不应误截断';
  const r2 = gen.applyClientStopStrings(withUnclosedThink, ['\nUser:']);
  assert.equal(r2.matchedStop, null);
  assert.equal(r2.text, withUnclosedThink);
});

test('Wave 46.2: Persistent destructive regex on commit & STscript /regex-preset', async () => {
  const rx = await loadBundledModule('src/core/tavern/tavernRegexScripts.ts');
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const scripts = [
    {
      id: 'persist_1',
      scriptName: 'Strip OOC tag',
      findRegex: '\\[OOC:[^\\]]*\\]',
      replaceString: '',
      placement: [2],
      disabled: false,
      markdownOnly: false,
      promptOnly: false,
    },
    {
      id: 'display_only',
      scriptName: 'Display only should be skipped',
      findRegex: '你好',
      replaceString: 'DISPLAY_REPLACED',
      placement: [2],
      disabled: false,
      markdownOnly: true,
      promptOnly: false,
    },
    {
      id: 'prompt_only',
      scriptName: 'Prompt only should be skipped',
      findRegex: '世界',
      replaceString: 'PROMPT_REPLACED',
      placement: [2],
      disabled: false,
      markdownOnly: false,
      promptOnly: true,
    },
    {
      id: 'disabled_1',
      scriptName: 'Disabled should be skipped',
      findRegex: '保留',
      replaceString: 'GONE',
      placement: [2],
      disabled: true,
      markdownOnly: false,
      promptOnly: false,
    },
  ];

  const committed = rx.applyPersistentStRegexOnCommit('你好世界，保留[OOC:系统测试]', scripts, 'ai_output');
  assert.equal(committed, '你好世界，保留');

  assert.equal(slash.isTavernSlashScript('/regex-preset 精简叙事'), true);

  let switchedQuery = '';
  const res = await slash.executeTavernSlashScript('/regex-preset 精简叙事', {
    charName: '莲',
    userName: '旅人',
    messages: [],
    variables: {},
    getVariables: () => ({}),
    getGlobalVariables: () => ({}),
    setVariables: () => {},
    notice: () => {},
    switchRegexPreset: (q) => {
      switchedQuery = q;
      return `已切换正则方案「${q}」（启用 3 条）`;
    },
  });
  assert.equal(res.handled, true);
  assert.equal(switchedQuery, '精简叙事');
  assert.ok(res.pipe.includes('精简叙事'));
});

test('Wave 46.3: Memory custom summaryTemplate wrapper & independent overrideResponseLength', async () => {
  const mem = await loadBundledModule('src/core/tavern/tavernMemory.ts');

  const normalized = mem.normalizeTavernMemoryState({
    summary: '两人在雨夜的旧书店重逢，立下了寻剑之约。',
    summaryTemplate: '<story_memory>\n{{summary}}\n</story_memory>',
    overrideResponseLength: 1024,
  });
  assert.equal(normalized.overrideResponseLength, 1024);
  assert.equal(normalized.summaryTemplate, '<story_memory>\n{{summary}}\n</story_memory>');

  // Clamping check
  const clampedLow = mem.normalizeTavernMemoryState({ overrideResponseLength: 16 });
  assert.equal(clampedLow.overrideResponseLength, 128);
  const clampedHigh = mem.normalizeTavernMemoryState({ overrideResponseLength: 99999 });
  assert.equal(clampedHigh.overrideResponseLength, 8192);

  const built = mem.buildTavernMemoryContext(normalized, '雨夜重逢');
  assert.ok(built.includes('<story_memory>'));
  assert.ok(built.includes('两人在雨夜的旧书店重逢，立下了寻剑之约。'));
  assert.ok(built.includes('</story_memory>'));
});

test('Wave 46.4: Data Bank forceChunkDelimiter respects explicit section boundaries', async () => {
  const db = await loadBundledModule('src/core/tavern/tavernDataBank.ts');

  const text = '第一卷：风起青萍之末\n细节甲\n---\n第二卷：剑落苍穹之时\n细节乙\n---\n第三卷：雪夜归人\n细节丙';
  const chunks = db.chunkDataBankText(text, 200, 30, '---');
  assert.equal(chunks.length, 3);
  assert.ok(chunks[0].text.includes('第一卷'));
  assert.ok(!chunks[0].text.includes('第二卷'));
  assert.ok(chunks[1].text.includes('第二卷'));
  assert.ok(chunks[2].text.includes('第三卷'));

  // Escaped \n\n delimiter works cleanly
  const paraText = '段落一内容在这里。\n\n段落二内容在这里。\n\n段落三内容在这里。';
  const paraChunks = db.chunkDataBankText(paraText, 200, 0, '\\n\\n');
  assert.equal(paraChunks.length, 3);
  assert.equal(paraChunks[1].text, '段落二内容在这里。');
});

test('Wave 46.5: Prompt Inspector cross-turn diff computation', async () => {
  const mod = await loadBundledModule('src/components/tavern/TavernPromptInspectorModal.tsx');

  const prev = {
    provider: 'openai',
    model: 'gpt-4o',
    systemPrompt: '你是莲。\n场景：酒馆大厅\n旧世界书：已失效设定',
    messages: [
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '欢迎光临。' },
    ],
    sentAt: 1000,
  };
  const curr = {
    provider: 'openai',
    model: 'gpt-4o',
    systemPrompt: '你是莲。\n场景：酒馆大厅\n新世界书：霜月长剑觉醒',
    messages: [
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '欢迎光临。' },
      { role: 'user', content: '拔出霜月剑吧！' },
    ],
    sentAt: 2000,
  };

  const diff = mod.computePromptSnapshotDiff(prev, curr);
  assert.ok(diff);
  assert.deepEqual(diff.addedSystemLines, ['新世界书：霜月长剑觉醒']);
  assert.deepEqual(diff.removedSystemLines, ['旧世界书：已失效设定']);
  assert.equal(diff.messageDelta, 1);
  assert.ok(diff.tokenDelta > 0);
});

test('Wave 46.6: Chat-scoped Quick Reply sets & STscript /qr-chat-set-on / /qr-chat-set-off', async () => {
  const qr = await loadBundledModule('src/core/tavern/tavernQuickReplies.ts');
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');

  const sets = [
    {
      id: 'qr_combat',
      name: '战斗指令',
      enabled: false,
      boundCardIds: [],
      boundSessionKeys: [],
      items: [{ id: 'i1', label: '挥剑', message: '/roll 1d20' }],
    },
  ];

  // Disabled globally and unbound -> inactive
  assert.equal(qr.isQuickReplySetActiveForContext(sets[0], 'card_a', 'card_a_sess1'), false);
  assert.equal(qr.getActiveQuickRepliesForCard(sets, 'card_a', 'card_a_sess1').length, 0);

  // Enable strictly for card_a_sess1
  const onRes = qr.toggleChatScopedQuickReplySet(sets, '战斗指令', 'card_a_sess1', true);
  assert.ok(onRes);
  assert.equal(onRes.matchedName, '战斗指令');
  assert.equal(qr.isQuickReplySetActiveForContext(onRes.sets[0], 'card_a', 'card_a_sess1'), true);
  assert.equal(qr.isQuickReplySetActiveForContext(onRes.sets[0], 'card_a', 'card_a_sess2'), false);
  assert.equal(qr.getActiveQuickRepliesForCard(onRes.sets, 'card_a', 'card_a_sess1').length, 1);
  assert.equal(qr.getActiveQuickRepliesForCard(onRes.sets, 'card_a', 'card_a_sess2').length, 0);

  // Disable for card_a_sess1
  const offRes = qr.toggleChatScopedQuickReplySet(onRes.sets, '战斗指令', 'card_a_sess1', false);
  assert.ok(offRes);
  assert.equal(qr.getActiveQuickRepliesForCard(offRes.sets, 'card_a', 'card_a_sess1').length, 0);

  // Slash command integration
  assert.equal(slash.isTavernSlashScript('/qr-chat-set-on 战斗指令'), true);
  assert.equal(slash.isTavernSlashScript('/qr-chat-set-off 战斗指令'), true);

  const calls = [];
  const rOn = await slash.executeTavernSlashScript('/qr-chat-set-on 战斗指令', {
    charName: '莲',
    userName: '旅人',
    messages: [],
    variables: {},
    getVariables: () => ({}),
    getGlobalVariables: () => ({}),
    setVariables: () => {},
    notice: () => {},
    toggleChatQuickReplySet: (q, enabled) => {
      calls.push([q, enabled]);
      return enabled ? `已为当前分支启用「${q}」` : `已为当前分支关闭「${q}」`;
    },
  });
  const rOff = await slash.executeTavernSlashScript('/qr-chat-set-off 战斗指令', {
    charName: '莲',
    userName: '旅人',
    messages: [],
    variables: {},
    getVariables: () => ({}),
    getGlobalVariables: () => ({}),
    setVariables: () => {},
    notice: () => {},
    toggleChatQuickReplySet: (q, enabled) => {
      calls.push([q, enabled]);
      return enabled ? `已为当前分支启用「${q}」` : `已为当前分支关闭「${q}」`;
    },
  });
  assert.equal(rOn.handled, true);
  assert.equal(rOff.handled, true);
  assert.deepEqual(calls, [['战斗指令', true], ['战斗指令', false]]);
});

test('Wave 46.7: UI wiring, Worldbook rename relink, Swipe branch, 1-5 Star rating, 5th lazy-split & invariants', () => {
  const chatSrc = ((fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const apiSrc = ((fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernApiBackupSection.tsx'), 'utf8'));
  const cardsSrc = ((fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernCardsAuxModals.tsx'), 'utf8'));
  const wbMgrSrc = (fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8') + '\n' + fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernWorldbookEntryEditor.tsx'), 'utf8'));
  const swipeSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernSwipeGalleryModal.tsx'), 'utf8');
  const memModalSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernMemoryModal.tsx'), 'utf8');
  const inspectorSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernPromptInspectorModal.tsx'), 'utf8');

  // Strict forbidden substring invariant
  assert.equal(chatSrc.includes('\u597d\u611f'), false, 'TavernChatTab must never contain forbidden substring');

  // Client stop guard, persistent regex, cross-turn diff, swipe branch & chat-scoped QR wired
  assert.ok(chatSrc.includes('applyClientStopStrings('));
  assert.ok(chatSrc.includes('applyPersistentStRegexOnCommit('));
  assert.ok(chatSrc.includes('commitSentPromptSnapshot('));
  assert.ok(chatSrc.includes('toggleChatScopedQuickReplySet('));
  assert.ok(swipeSrc.includes('onBranchFromSwipe'));
  assert.ok(swipeSrc.includes('开分支'));
  assert.ok(memModalSrc.includes('summaryTemplate'));
  assert.ok(memModalSrc.includes('overrideResponseLength'));
  assert.ok(wbMgrSrc.includes('forceChunkDelimiter'));
  assert.ok(wbMgrSrc.includes('worldBookName: normalizedBook.name'));
  assert.ok(cardsSrc.includes('评 ${star} 星'));
  assert.ok(inspectorSrc.includes('上下轮 Diff'));

  // 5th lazy-split slimming contracts
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/tavern/TavernChatAuxModals.tsx')));
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/tavern/TavernCardCleanupDrawer.tsx')));
  assert.ok(chatSrc.includes("import('./TavernChatAuxModals')"));
  assert.ok(cardsSrc.includes("import('./TavernChatAuxModals')"));
  assert.ok(cardsSrc.includes("import('./TavernCardCleanupDrawer')"));
  assert.ok(apiSrc.includes("import('./TavernJailbreakEditor')"));
  assert.ok(apiSrc.includes("import('../DataManagementPanel')"));
  assert.ok(apiSrc.includes("import('./TavernHardwareDiagCard')"));
});
