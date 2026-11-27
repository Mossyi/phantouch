import test from 'node:test';
import assert from 'node:assert/strict';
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

test('Wave 15 #1: ST Repetition-Inspector & SloppySeconds detects CN/EN clichés and cross-turn repetition', async () => {
  const { inspectChatSlopAndRepetition } = await loadBundledModule('../src/core/tavern/tavernSlopInspector.ts');

  const messages = [
    { role: 'assistant', content: '她眼中闪过一丝冷意，空气仿佛凝固，轻轻抚过冰冷的银质表壳。' },
    { role: 'assistant', content: '她不由自主地后退半步，眼中闪过一丝犹豫，轻轻抚过冰冷的银质表壳。' },
    { role: 'assistant', content: '声音低沉而沙哑，轻轻抚过冰冷的银质表壳，a testament to her resolve.' },
  ];

  const report = inspectChatSlopAndRepetition(messages);
  assert.equal(report.totalAiMessages, 3);
  assert.ok(report.healthScore < 90);
  assert.ok(report.clicheHits.some((h) => h.phrase === '眼中闪过一丝' && h.count === 2));
  assert.ok(report.clicheHits.some((h) => h.phrase === 'a testament to'));
  assert.ok(report.repeatedPhrases.some((h) => h.phrase.includes('轻轻抚过') || h.phrase.includes('冰冷的银')));
  assert.ok(report.suggestedAntiSlopRule.includes('眼中闪过一丝'));
});

test('Wave 15 #2 & #3: ProsePolisher rewrite prompt & ace-draft-upgrader prompt builders', async () => {
  const {
    buildMessageRewritePrompt,
    buildDraftUpgradePrompt,
    TAVERN_REWRITE_STYLE_PRESETS,
  } = await loadBundledModule('../src/core/tavern/tavernSlopInspector.ts');

  assert.equal(TAVERN_REWRITE_STYLE_PRESETS.length, 4);
  const rw = buildMessageRewritePrompt('她眼中闪过一丝笑意。', 'polish', '莲');
  assert.ok(rw.systemPrompt.includes('莲'));
  assert.ok(rw.userPrompt.includes('她眼中闪过一丝笑意'));

  const customRw = buildMessageRewritePrompt('原文', 'custom', '莲', '改写为古风文言');
  assert.ok(customRw.systemPrompt.includes('改写为古风文言'));

  const up = buildDraftUpgradePrompt('我闪身躲开并反问她', '莲', '旅人', [
    { role: 'assistant', content: '她挥手拂落桌上的茶杯。' },
  ]);
  assert.ok(up.systemPrompt.includes('旅人'));
  assert.ok(up.userPrompt.includes('我闪身躲开并反问她'));
});

test('Wave 15 #4: ST CardRefinery card linter computes permanent vs first-turn tokens and flags pitfalls', async () => {
  const { auditTavernCharacterCard } = await loadBundledModule('../src/core/tavern/tavernCardLinter.ts');

  const healthy = auditTavernCharacterCard({
    name: '莲',
    description: '{{char}} 是旧钟楼的守夜人，性格沉静果断，熟知城中密道与古老契约，始终对 {{user}} 保持克制的关切与暗中守护。',
    personality: '外冷内热，重诺守信，擅长推理与应急处置。',
    scenario: '雨夜的星穹钟楼，{{user}} 带着银色钥匙前来赴约。',
    firstMessage: '“你比约定的时间晚了三分钟，{{user}}。”她收起怀表，指尖轻叩栏杆。',
    alternateGreetings: ['开场白A', '开场白B'],
  });
  assert.ok(healthy.score >= 95);
  assert.ok(healthy.permanentTokens > 0);
  assert.ok(healthy.firstTurnTokens > 0);

  const flawed = auditTavernCharacterCard({
    name: '',
    description: '<script>alert(1)</script>',
    personality: '',
    firstMessage: '',
    alternateGreetings: ['重复开场', '重复开场'],
  });
  assert.ok(flawed.score <= 60);
  assert.ok(flawed.issues.some((i) => i.code === 'missing_name'));
  assert.ok(flawed.issues.some((i) => i.code === 'unsafe_script'));
  assert.ok(flawed.issues.some((i) => i.code === 'dup_greetings'));
});

test('Wave 15 #5: Slash commands /inrep, /polish, /upgrade-draft, /novel execute cleanly', async () => {
  const { executeTavernSlashScript } = await loadBundledModule('../src/core/tavern/tavernSlashCommands.ts');

  const notices = [];
  const host = {
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: (msg) => notices.push(msg),
    sendMessage: () => {},
    insertSystemNote: () => {},
    impersonate: () => {},
    continueLast: () => {},
    setHideRecent: () => {},
    openSlopInspector: () => 'opened-inrep',
    polishLastMessage: async (spec) => `polished:${spec || 'polish'}`,
    upgradeDraftInput: async (txt) => `upgraded:${txt}`,
    openNovelReader: () => 'opened-novel',
  };

  assert.equal((await executeTavernSlashScript('/inrep', host)).pipe, 'opened-inrep');
  assert.equal((await executeTavernSlashScript('/polish expand', host)).pipe, 'polished:expand');
  assert.equal((await executeTavernSlashScript('/upgrade-draft 我推开门', host)).pipe, 'upgraded:我推开门');
  assert.equal((await executeTavernSlashScript('/novel', host)).pipe, 'opened-novel');
  assert.ok(notices.length >= 4);
});
