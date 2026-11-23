export type TavernGenerationPresetId = 'creative' | 'balanced' | 'precise' | 'longform' | 'custom';
export type TavernPromptSectionId = 'player' | 'memory' | 'style' | 'worldbook' | 'diary';

export type TavernContinuePostfix = 'none' | 'space' | 'newline' | 'double_newline';
export type TavernSendIfEmptyMode = 'off' | 'nudge' | 'silent';

export interface TavernGenerationConfig {
  presetId: TavernGenerationPresetId;
  temperature: number;
  topP: number;
  maxTokens: number;
  historyMessages: number;
  contextWindowTokens: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  promptOrder: TavernPromptSectionId[];
  enabledPromptSections: TavernPromptSectionId[];
  /** ST 1.19 `trim_sentences`：输出触顶截断半句时自动修剪至上一完整句尾 */
  trimIncompleteSentences?: boolean;
  /** ST 1.19 `reasoning.add_to_prompts`：将最近 N 轮助手思维链重新带入上下文以维持推理连贯 */
  reasoningAddToPrompts?: boolean;
  /** ST 1.19 `reasoning.max_additions`：最多回传几轮思维链（1..10，默认 1） */
  reasoningMaxAdditions?: number;
  /** ST 1.19 自定义思考块起始标签（默认 `<think>`） */
  reasoningPrefix?: string;
  /** ST 1.19 自定义思考块结束标签（默认 `</think>`） */
  reasoningSuffix?: string;
  /** ST 1.19 `auto_continue`：截断或未达目标字数时自动无缝续写 */
  autoContinueEnabled?: boolean;
  /** 自动续写目标最小字数（0 = 仅在半句截断时自动续写；200..4000 = 兼顾目标长度） */
  autoContinueTargetChars?: number;
  /** 单回合最多自动续写轮数（1..3，默认 2，防死循环） */
  autoContinueMaxSteps?: number;
  /** ST 1.19 `continue_prefill`：续写时直接将末尾未完成回复作为 assistant 预填，不额外追加 user 催促 */
  continuePrefill?: boolean;
  /** ST 1.19 `continue_postfix`：续写新段拼接分隔符（默认 none） */
  continuePostfix?: TavernContinuePostfix;
  /** ST 1.19 `send_if_empty`：空输入框点击发送时的推进模式（关闭 / 发送自定义推进语 / 静默续演不插用户气泡） */
  sendIfEmptyMode?: TavernSendIfEmptyMode;
  /** 空发送自定义推进语（默认 `[Continue]`） */
  sendIfEmptyText?: string;
  /** ST 1.19 `smooth_streaming`：流式回复平滑逐字缓冲渲染 */
  smoothStreaming?: boolean;
  /** ST 1.19 对话引号高亮与旁白斜体柔化排版开关 */
  quoteHighlight?: boolean;
  /** ST 1.19 `extensions/caption`：上传图片自动生成文字描述，便于纯文本模型和长历史记忆图片 */
  autoCaptionEnabled?: boolean;
  /** ST 1.19 `wrap_in_quotes`：玩家发送普通纯台词时自动包裹中文双引号“...” */
  wrapInQuotes?: boolean;
}

export const TAVERN_PROMPT_SECTION_LABELS: Record<TavernPromptSectionId, string> = {
  player: '玩家身份与预设',
  memory: '长期记忆',
  style: '风格增强',
  worldbook: '角色世界书',
  diary: '共享日记',
};

export const TAVERN_PROMPT_SECTION_IDS = Object.keys(TAVERN_PROMPT_SECTION_LABELS) as TavernPromptSectionId[];

export const TAVERN_GENERATION_PRESETS: Record<Exclude<TavernGenerationPresetId, 'custom'>, Omit<TavernGenerationConfig, 'presetId' | 'promptOrder' | 'enabledPromptSections'>> = {
  creative: { temperature: 1.1, topP: 0.96, maxTokens: 3_600, historyMessages: 300, contextWindowTokens: 65_536, frequencyPenalty: 0.4, presencePenalty: 0.3 },
  balanced: { temperature: 0.8, topP: 0.9, maxTokens: 3_000, historyMessages: 300, contextWindowTokens: 65_536, frequencyPenalty: 0.35, presencePenalty: 0.25 },
  precise: { temperature: 0.45, topP: 0.78, maxTokens: 2_048, historyMessages: 200, contextWindowTokens: 32_768, frequencyPenalty: 0.3, presencePenalty: 0.2 },
  longform: { temperature: 0.9, topP: 0.94, maxTokens: 4_096, historyMessages: 300, contextWindowTokens: 65_536, frequencyPenalty: 0.35, presencePenalty: 0.25 },
};

export const DEFAULT_TAVERN_GENERATION_CONFIG: TavernGenerationConfig = {
  presetId: 'balanced',
  ...TAVERN_GENERATION_PRESETS.balanced,
  promptOrder: [...TAVERN_PROMPT_SECTION_IDS],
  enabledPromptSections: [...TAVERN_PROMPT_SECTION_IDS],
};

const finiteNumber = (value: unknown, fallback: number, min: number, max: number, decimals = 2): number => {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const bounded = Math.min(max, Math.max(min, parsed));
  const scale = 10 ** decimals;
  return Math.round(bounded * scale) / scale;
};

const normalizeSections = (value: unknown, includeMissing: boolean): TavernPromptSectionId[] => {
  const valid = Array.isArray(value)
    ? value.filter((item): item is TavernPromptSectionId => TAVERN_PROMPT_SECTION_IDS.includes(item as TavernPromptSectionId))
    : [];
  const unique = [...new Set(valid)];
  return includeMissing
    ? [...unique, ...TAVERN_PROMPT_SECTION_IDS.filter((id) => !unique.includes(id))]
    : unique;
};

export const normalizeTavernGenerationConfig = (value: unknown): TavernGenerationConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const presetId: TavernGenerationPresetId = ['creative', 'balanced', 'precise', 'longform', 'custom'].includes(String(raw.presetId))
    ? raw.presetId as TavernGenerationPresetId
    : DEFAULT_TAVERN_GENERATION_CONFIG.presetId;
  const isLegacyMessageWindow = raw.contextWindowTokens === undefined;
  // 旧版本 balanced(1200) 和 precise(900) 在思维链大模型下容易截断，非自定义配置时自动升级至当前预设推荐预算
  const isLegacyLowPresetMaxTokens = (raw.maxTokens === 1_200 || raw.maxTokens === 900) && presetId !== 'custom';
  const effectiveMaxTokens = isLegacyLowPresetMaxTokens
    ? (TAVERN_GENERATION_PRESETS[presetId as Exclude<TavernGenerationPresetId, 'custom'>]?.maxTokens ?? DEFAULT_TAVERN_GENERATION_CONFIG.maxTokens)
    : raw.maxTokens;
  return {
    presetId,
    temperature: finiteNumber(raw.temperature, DEFAULT_TAVERN_GENERATION_CONFIG.temperature, 0, 2),
    topP: finiteNumber(raw.topP, DEFAULT_TAVERN_GENERATION_CONFIG.topP, 0.05, 1),
    maxTokens: finiteNumber(effectiveMaxTokens, DEFAULT_TAVERN_GENERATION_CONFIG.maxTokens, 128, 8_192, 0),
    historyMessages: isLegacyMessageWindow
      ? 200
      : finiteNumber(raw.historyMessages, DEFAULT_TAVERN_GENERATION_CONFIG.historyMessages, 20, 2_000, 0),
    contextWindowTokens: finiteNumber(raw.contextWindowTokens, DEFAULT_TAVERN_GENERATION_CONFIG.contextWindowTokens, 4_096, 1_048_576, 0),
    frequencyPenalty: finiteNumber(raw.frequencyPenalty, DEFAULT_TAVERN_GENERATION_CONFIG.frequencyPenalty ?? 0.35, 0, 2),
    presencePenalty: finiteNumber(raw.presencePenalty, DEFAULT_TAVERN_GENERATION_CONFIG.presencePenalty ?? 0.25, 0, 2),
    promptOrder: normalizeSections(raw.promptOrder, true),
    enabledPromptSections: raw.enabledPromptSections === undefined
      ? [...TAVERN_PROMPT_SECTION_IDS]
      : normalizeSections(raw.enabledPromptSections, false),
    ...(raw.trimIncompleteSentences === true ? { trimIncompleteSentences: true } : {}),
    ...(raw.reasoningAddToPrompts === true ? { reasoningAddToPrompts: true } : {}),
    ...(raw.reasoningMaxAdditions !== undefined
      ? { reasoningMaxAdditions: finiteNumber(raw.reasoningMaxAdditions, 1, 1, 10, 0) }
      : {}),
    ...(typeof raw.reasoningPrefix === 'string' && raw.reasoningPrefix.trim()
      ? { reasoningPrefix: raw.reasoningPrefix.trim().slice(0, 40) }
      : {}),
    ...(typeof raw.reasoningSuffix === 'string' && raw.reasoningSuffix.trim()
      ? { reasoningSuffix: raw.reasoningSuffix.trim().slice(0, 40) }
      : {}),
    ...(raw.autoContinueEnabled === true ? { autoContinueEnabled: true } : {}),
    ...(raw.autoContinueTargetChars !== undefined
      ? { autoContinueTargetChars: finiteNumber(raw.autoContinueTargetChars, 0, 0, 4_000, 0) }
      : {}),
    ...(raw.autoContinueMaxSteps !== undefined
      ? { autoContinueMaxSteps: finiteNumber(raw.autoContinueMaxSteps, 2, 1, 3, 0) }
      : {}),
    ...(raw.continuePrefill === true ? { continuePrefill: true } : {}),
    ...(raw.continuePostfix === 'none' || raw.continuePostfix === 'space' || raw.continuePostfix === 'newline' || raw.continuePostfix === 'double_newline'
      ? { continuePostfix: raw.continuePostfix }
      : {}),
    ...(raw.sendIfEmptyMode === 'off' || raw.sendIfEmptyMode === 'nudge' || raw.sendIfEmptyMode === 'silent'
      ? { sendIfEmptyMode: raw.sendIfEmptyMode }
      : {}),
    ...(typeof raw.sendIfEmptyText === 'string' && raw.sendIfEmptyText.trim()
      ? { sendIfEmptyText: raw.sendIfEmptyText.trim().slice(0, 200) }
      : {}),
    ...(raw.smoothStreaming === true ? { smoothStreaming: true } : {}),
    ...(raw.quoteHighlight === true ? { quoteHighlight: true } : {}),
    ...(raw.autoCaptionEnabled === true ? { autoCaptionEnabled: true } : {}),
    ...(raw.wrapInQuotes === true ? { wrapInQuotes: true } : {}),
  };
};

/**
 * ST 1.19 `wrap_in_quotes`：自动用中文双引号包裹普通台词；
 * 若已含引号、动作星号、心理括号、OOC 或斜杠命令则原样保持。
 */
export const applyWrapInQuotes = (text: string): string => {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (/^[/（(【[*“"「『]/.test(trimmed) || /[”"」』*]$/.test(trimmed)) return trimmed;
  return `“${trimmed}”`;
};

export const getContinuePostfixString = (postfix?: TavernContinuePostfix): string => {
  if (postfix === 'space') return ' ';
  if (postfix === 'newline') return '\n';
  if (postfix === 'double_newline') return '\n\n';
  return '';
};

export const applyTavernGenerationPreset = (
  value: unknown,
  presetId: Exclude<TavernGenerationPresetId, 'custom'>,
): TavernGenerationConfig => normalizeTavernGenerationConfig({
  ...normalizeTavernGenerationConfig(value),
  ...TAVERN_GENERATION_PRESETS[presetId],
  presetId,
});

export const isTavernPromptSectionEnabled = (value: unknown, section: TavernPromptSectionId): boolean => (
  normalizeTavernGenerationConfig(value).enabledPromptSections.includes(section)
);

export const assembleTavernPromptSections = (
  basePrompt: string,
  sections: Partial<Record<TavernPromptSectionId, string>>,
  value: unknown,
): string => {
  const config = normalizeTavernGenerationConfig(value);
  const enabled = new Set(config.enabledPromptSections);
  return [
    basePrompt.trim(),
    ...config.promptOrder
      .filter((section) => enabled.has(section))
      .map((section) => String(sections[section] || '').trim())
      .filter(Boolean),
  ].filter(Boolean).join('\n\n').slice(0, 80_000);
};
