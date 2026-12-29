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

test('Wave 41-1: Prompt Cache Killer Audit detects volatile macros & top dynamic lore and scores clean prefixes as Grade A', async () => {
  const { auditTavernPromptCache } = await loadBundledModule('src/core/tavern/tavernCacheAudit.ts');

  const clean = auditTavernPromptCache({
    systemPrompt: '你是温和的文学叙事者，面向 {{user}} 扮演 {{char}}。',
    presetEntries: [{ name: 'Main', enabled: true, position: 'before_system', content: '保持沉浸文风。' }],
    authorNote: { enabled: true, text: '推进感情线', position: 'in_chat' },
    worldbookMatches: [{ bookName: '主世界', entryName: '世界观', constant: true, position: 'before_char', content: '赛博新东京' }],
    enablePromptCache: true,
    modelId: 'claude-3-7-sonnet',
  });
  assert.equal(clean.score, 100);
  assert.equal(clean.grade, 'A');
  assert.equal(clean.findings.length, 0);

  const dirty = auditTavernPromptCache({
    systemPrompt: '当前时间 {{time}}，随机天气 {{random::雨::晴}}，上条消息 {{lastMessage}}',
    authorNote: { enabled: true, text: '临时说明', position: 'before_scenario' },
    worldbookMatches: [
      { bookName: 'B', entryName: '绿灯1', constant: false, position: 'before_char', content: 'A' },
      { bookName: 'B', entryName: '绿灯2', constant: false, position: 'before_char', content: 'B' },
    ],
    enablePromptCache: false,
    modelId: 'claude-sonnet-4',
  });
  assert.equal(dirty.highCount, 3);
  assert.equal(dirty.mediumCount, 2);
  assert.equal(dirty.infoCount, 1);
  assert.equal(dirty.grade, 'D');
  assert.ok(dirty.score < 20);
});

test('Wave 41-2: ST Story String / Context Templates render conditional blocks & integrate with buildEnchantedSystemPrompt', async () => {
  const {
    renderTavernStoryString,
    TAVERN_STORY_STRING_PRESETS,
  } = await loadBundledModule('src/core/tavern/tavernStoryString.ts');
  const { TavernCardParser } = await loadBundledModule('src/core/tavern/tavernCardParser.ts');

  assert.equal(TAVERN_STORY_STRING_PRESETS.length, 5);

  const xml = renderTavernStoryString('xml_structured', undefined, {
    char: '莲',
    user: '旅人',
    description: '银发剑士',
    personality: '',
    scenario: '雨夜酒馆',
  });
  assert.match(xml, /<character name="莲">/);
  assert.match(xml, /<description>\n银发剑士\n<\/description>/);
  assert.doesNotMatch(xml, /<personality>/);
  assert.match(xml, /<scenario>\n雨夜酒馆\n<\/scenario>/);

  const custom = renderTavernStoryString('custom', 'HERO={{char}} {{#if scenario}}| LOC={{scenario}}{{/if}}', {
    char: '莲',
    user: '旅人',
    scenario: '天台',
  });
  assert.equal(custom, 'HERO=莲 | LOC=天台');

  const prompt = TavernCardParser.buildEnchantedSystemPrompt(
    {
      id: 'c1',
      name: '莲',
      description: '银发剑士',
      personality: '冷静',
      scenario: '雨夜',
      firstMessage: '你好',
      avatar: '',
      hardwareEnchanted: false,
    },
    { user: '旅人' },
    { storyStringTemplateId: 'xml_structured' },
  );
  assert.match(prompt, /<character name="莲">/);
  assert.match(prompt, /<personality>\n冷静\n<\/personality>/);
});

test('Wave 41-3: Inline scene image directive parser extracts [IMG:] / <scene_img> and ignores fenced code', async () => {
  const { extractInlineSceneImageDirectives } = await loadBundledModule('src/core/tavern/tavernInlineSceneImg.ts');

  const text = [
    '她倚在窗边望向霓虹雨幕。',
    '[IMG: cyberpunk rooftop in heavy rain, silver hair, neon reflections]',
    '```md',
    '[IMG: this is inside code block and must stay untouched]',
    '```',
    '<scene_img>warm candlelit tavern table, two glasses of wine</scene_img>',
  ].join('\n');

  const res = extractInlineSceneImageDirectives(text);
  assert.equal(res.directives.length, 2);
  assert.equal(res.directives[0].prompt, 'cyberpunk rooftop in heavy rain, silver hair, neon reflections');
  assert.equal(res.directives[1].prompt, 'warm candlelit tavern table, two glasses of wine');
  assert.doesNotMatch(res.cleanedText, /cyberpunk rooftop/);
  assert.doesNotMatch(res.cleanedText, /warm candlelit/);
  assert.match(res.cleanedText, /inside code block and must stay untouched/);
});

test('Wave 41-4: Custom Named Logit Bias Presets CRUD & JSON export/import round-trip', async () => {
  const {
    applyLogitBiasPreset,
    deleteCustomLogitBiasPreset,
    exportLogitBiasPresetsJson,
    importLogitBiasPresetsJson,
    TAVERN_LOGIT_BIAS_PRESETS,
    upsertCustomLogitBiasPreset,
  } = await loadBundledModule('src/core/tavern/tavernLogitBias.ts');

  assert.ok(TAVERN_LOGIT_BIAS_PRESETS.length >= 4);
  assert.ok(TAVERN_LOGIT_BIAS_PRESETS.some((p) => p.id === 'anti_cn_exclamation_cliche'));

  let presets = upsertCustomLogitBiasPreset([], '深夜克制风', [
    { id: 'lb_1', token: '6447', weight: -15, note: '减少感叹号', enabled: true },
    { id: 'lb_2', token: '9999', weight: -10, note: '停用项不存', enabled: false },
  ]);
  assert.equal(presets.length, 1);
  assert.equal(presets[0].entries.length, 1);

  const applied = applyLogitBiasPreset(
    [{ id: 'lb_old', token: '111', weight: -5, note: 'old', enabled: true }],
    presets[0].id,
    presets,
    true,
  );
  assert.equal(applied.length, 1);
  assert.equal(applied[0].token, '6447');

  const rawJson = exportLogitBiasPresetsJson(presets);
  const imported = importLogitBiasPresetsJson([], rawJson);
  assert.equal(imported.ok, true);
  assert.equal(imported.addedCount, 1);
  assert.equal(imported.presets[0].name, '深夜克制风');

  presets = deleteCustomLogitBiasPreset(imported.presets, imported.presets[0].id);
  assert.equal(presets.length, 0);
});

test('Wave 41-5: Multi-Bubble IM display splitter splits plain paragraphs & protects HTML/code/tables', async () => {
  const { splitImMultiBubbleSegments } = await loadBundledModule('src/core/tavern/tavernMessageSplitMerge.ts');

  const plain = '到家了吗？\n\n外面雨好大，记得喝点热的。\n\n明天见！';
  const split = splitImMultiBubbleSegments(plain);
  assert.deepEqual(split, ['到家了吗？', '外面雨好大，记得喝点热的。', '明天见！']);

  const withHtml = '<div class="card">状态栏</div>\n\n第二段正文';
  assert.equal(splitImMultiBubbleSegments(withHtml).length, 1);

  const withCode = '看代码：\n\n```ts\nconst a = 1;\n```';
  assert.equal(splitImMultiBubbleSegments(withCode).length, 1);

  const withTable = '属性表：\n\n| HP | MP |\n| 100 | 50 |';
  assert.equal(splitImMultiBubbleSegments(withTable).length, 1);
});

test('Wave 41-6: Generation config normalizes all Wave 41 settings safely', async () => {
  const { normalizeTavernGenerationConfig } = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  const cfg = normalizeTavernGenerationConfig({
    worldInfoOverflowAlert: false,
    expandUserInputMacros: 'display_and_prompt',
    storyStringTemplateId: 'xml_structured',
    customStoryStringTemplate: 'CUSTOM {{char}}',
    autoGenerateInlineSceneImages: true,
    autoCheckpointInterval: 15,
    multiBubbleImMode: true,
  });
  assert.equal(cfg.worldInfoOverflowAlert, false);
  assert.equal(cfg.expandUserInputMacros, 'display_and_prompt');
  assert.equal(cfg.storyStringTemplateId, 'xml_structured');
  assert.equal(cfg.customStoryStringTemplate, 'CUSTOM {{char}}');
  assert.equal(cfg.autoGenerateInlineSceneImages, true);
  assert.equal(cfg.autoCheckpointInterval, 15);
  assert.equal(cfg.multiBubbleImMode, true);

  // Interval below 5 is treated as disabled (undefined)
  const offCp = normalizeTavernGenerationConfig({ autoCheckpointInterval: 2 });
  assert.equal(offCp.autoCheckpointInterval, undefined);
});

test('Wave 41-7: Source invariants & full UI/runtime wiring checks', () => {
  const chatTab = (fs.readFileSync(path.resolve('src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const msgItem = fs.readFileSync(path.resolve('src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const inspector = fs.readFileSync(path.resolve('src/components/tavern/TavernPromptInspectorModal.tsx'), 'utf8');
  const apiTab = (fs.readFileSync(path.resolve('src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8'));
  const cardsTab = (fs.readFileSync(path.resolve('src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernCardStudioModal.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve('src/components/tavern/TavernCardManagementBars.tsx'), 'utf8'));

  // Strict invariants
  assert.equal(chatTab.includes('\u597d\u611f'), false, 'TavernChatTab must never contain forbidden 2-char substring');
  assert.ok(chatTab.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatTab.includes('data-composer-row="slim"'));
  assert.match(chatTab, /isLoading\s*\?\s*\(\s*<TavernStreamingBubble/);

  // Wave 41 runtime & UI wiring
  assert.ok(chatTab.includes('auditTavernPromptCache('));
  assert.ok(chatTab.includes('expandUserInputMacros'));
  assert.ok(chatTab.includes('worldInfoOverflowAlert'));
  assert.ok(chatTab.includes('autoCheckpointInterval'));
  assert.ok(chatTab.includes('autoGenerateInlineSceneImages'));
  assert.ok(chatTab.includes('storyStringTemplateId'));
  assert.ok(msgItem.includes('extractInlineSceneImageDirectives'));
  assert.ok(msgItem.includes('data-tavern-multi-bubble="true"'));
  assert.ok(msgItem.includes('data-tavern-inline-scene-imgs="true"'));
  assert.ok(inspector.includes('🛡️ 缓存体检'));
  assert.ok(apiTab.includes('upsertCustomLogitBiasPreset'));
  assert.ok(apiTab.includes('TAVERN_STORY_STRING_PRESETS'));
  assert.ok(cardsTab.includes('批量解绑专属世界书'));
});
