export type TavernStoryStringTemplateId =
  | 'default'
  | 'xml_structured'
  | 'literary_script'
  | 'compact_budget'
  | 'chatml_minimal'
  | 'custom';

export interface TavernStoryStringTemplatePreset {
  id: Exclude<TavernStoryStringTemplateId, 'custom'>;
  name: string;
  description: string;
  template: string;
}

export interface TavernStoryStringSlots {
  char: string;
  user: string;
  description?: string;
  personality?: string;
  scenario?: string;
  persona?: string;
  mesExamples?: string;
  worldInfo?: string;
}

export const TAVERN_STORY_STRING_PRESETS: readonly TavernStoryStringTemplatePreset[] = [
  {
    id: 'default',
    name: '标准分段（默认）',
    description: '清晰标签分段，通用兼容 OpenAI / Claude / Gemini / DeepSeek',
    template: [
      '{{#if description}}【角色设定 · {{char}}】\n{{description}}{{/if}}',
      '{{#if personality}}【性格特质】\n{{personality}}{{/if}}',
      '{{#if scenario}}【当前场景】\n{{scenario}}{{/if}}',
      '{{#if persona}}【玩家身份 · {{user}}】\n{{persona}}{{/if}}',
      '{{#if mesExamples}}【对话语气示例】\n{{mesExamples}}{{/if}}',
    ].join('\n\n'),
  },
  {
    id: 'xml_structured',
    name: 'XML 结构化标签（Claude / Gemini 推荐）',
    description: '使用语义 XML 区块隔离角色设定、场景与玩家身份，显著减少设定串位',
    template: [
      '<character name="{{char}}">',
      '{{#if description}}<description>\n{{description}}\n</description>{{/if}}',
      '{{#if personality}}<personality>\n{{personality}}\n</personality>{{/if}}',
      '</character>',
      '{{#if scenario}}<scenario>\n{{scenario}}\n</scenario>{{/if}}',
      '{{#if persona}}<user_persona name="{{user}}">\n{{persona}}\n</user_persona>{{/if}}',
      '{{#if mesExamples}}<example_dialogue>\n{{mesExamples}}\n</example_dialogue>{{/if}}',
    ].join('\n'),
  },
  {
    id: 'literary_script',
    name: '文学剧本档案',
    description: '偏向轻小说与剧本演绎的叙事包装，适合文笔细腻的长篇剧情卡',
    template: [
      '### 登场人物：{{char}}',
      '{{#if description}}{{description}}{{/if}}',
      '{{#if personality}}性格底色：{{personality}}{{/if}}',
      '{{#if scenario}}### 幕启与舞台\n{{scenario}}{{/if}}',
      '{{#if persona}}### 对手戏角色（{{user}}）\n{{persona}}{{/if}}',
      '{{#if mesExamples}}### 台词风味参考\n{{mesExamples}}{{/if}}',
    ].join('\n\n'),
  },
  {
    id: 'compact_budget',
    name: '紧凑省流模式',
    description: '去除冗余装饰标题，最大限度节省上下文 Token 预算',
    template: [
      '{{#if description}}{{char}}: {{description}}{{/if}}',
      '{{#if personality}}Personality: {{personality}}{{/if}}',
      '{{#if scenario}}Scenario: {{scenario}}{{/if}}',
      '{{#if persona}}{{user}}: {{persona}}{{/if}}',
      '{{#if mesExamples}}Examples:\n{{mesExamples}}{{/if}}',
    ].join('\n'),
  },
  {
    id: 'chatml_minimal',
    name: 'ST 经典英文 Context Template',
    description: '对齐 SillyTavern 默认 Story String 格式，适配英文原版角色卡与本地微调模型',
    template: [
      '{{#if description}}{{description}}{{/if}}',
      "{{#if personality}}{{char}}'s personality: {{personality}}{{/if}}",
      '{{#if scenario}}Scenario: {{scenario}}{{/if}}',
      '{{#if persona}}User ({{user}}): {{persona}}{{/if}}',
      '{{#if mesExamples}}<START>\n{{mesExamples}}{{/if}}',
    ].join('\n\n'),
  },
];

export const getStoryStringPresetById = (
  id: TavernStoryStringTemplateId | undefined,
): TavernStoryStringTemplatePreset => {
  const matched = TAVERN_STORY_STRING_PRESETS.find((p) => p.id === id);
  return matched || TAVERN_STORY_STRING_PRESETS[0];
};

/**
 * 渲染 ST 风格 Story String（支持 `{{#if key}}...{{/if}}` 条件块与 `{{key}}` 槽位替换）。
 */
export const renderTavernStoryString = (
  templateId: TavernStoryStringTemplateId | undefined,
  customTemplate: string | undefined,
  slots: TavernStoryStringSlots,
): string => {
  const rawTpl = templateId === 'custom' && customTemplate && customTemplate.trim()
    ? customTemplate
    : getStoryStringPresetById(templateId).template;

  const map: Record<string, string> = {
    char: (slots.char || '').trim(),
    user: (slots.user || '').trim(),
    description: (slots.description || '').trim(),
    personality: (slots.personality || '').trim(),
    scenario: (slots.scenario || '').trim(),
    persona: (slots.persona || '').trim(),
    mesExamples: (slots.mesExamples || '').trim(),
    worldInfo: (slots.worldInfo || '').trim(),
  };

  // 先展开 {{#if key}}...{{/if}} 条件块
  const afterIf = rawTpl.replace(/\{\{#if\s+([a-zA-Z0-9_]+)\s*\}\}([\s\S]*?)\{\{\/if\}\}/g, (_, key: string, inner: string) => (
    map[key] ? inner : ''
  ));

  // 再替换 {{key}} 槽位
  const rendered = afterIf.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (whole, key: string) => (
    Object.prototype.hasOwnProperty.call(map, key) ? map[key] : whole
  ));

  return rendered
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};
