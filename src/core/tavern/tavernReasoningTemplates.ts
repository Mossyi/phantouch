import { shieldNonThinkingCode } from './tavernCodeShield';

export const TAVERN_REASONING_TEMPLATE_KEY = 'ycy_tavern_reasoning_template_v1';

export type TavernReasoningPresetId =
  | 'auto'
  | 'think_xml'
  | 'think_xml_compact'
  | 'thinking_xml'
  | 'thought_xml'
  | 'gemma4'
  | 'openai_harmony'
  | 'bracket_thought'
  | 'thinking_process'
  | 'zh_bracket'
  | 'custom';

export interface TavernReasoningTemplateConfig {
  enabled: boolean;
  presetId: TavernReasoningPresetId;
  prefix: string;
  suffix: string;
  /** ST 1.19+ 思考块与正文之间的自定义分隔符（默认 `'\n\n'`） */
  separator?: string;
  /** ST 1.19+ 独立自动解析开关（false 时保留原始标签正文，不自动剥离思考块） */
  autoParse?: boolean;
  /** ST 1.19+ 展示隐藏/空思考块占位（默认 false） */
  showHidden?: boolean;
  /** 将最近 N 轮助手的思考链回灌到后续提示词上下文（0 = 不回灌，1-10 = 回灌最近 N 轮） */
  includeInContextDepth: number;
}

export const BUILTIN_REASONING_TEMPLATES: Record<Exclude<TavernReasoningPresetId, 'auto' | 'custom'>, { label: string; prefix: string; suffix: string; compact?: boolean }> = {
  think_xml: { label: 'DeepSeek / Qwen (<think>)', prefix: '<think>', suffix: '</think>' },
  think_xml_compact: { label: 'Think XML 紧凑无换行 (ST 1.20)', prefix: '<think>', suffix: '</think>', compact: true },
  thinking_xml: { label: 'Claude (<thinking>)', prefix: '<thinking>', suffix: '</thinking>' },
  thought_xml: { label: 'Gemini / Claude (<thought>)', prefix: '<thought>', suffix: '</thought>' },
  gemma4: { label: 'Gemma 4 (<|channel>thought)', prefix: '<|channel>thought\n', suffix: '<channel|>' },
  openai_harmony: {
    label: 'OpenAI Harmony (gpt-oss)',
    prefix: '<|start|>assistant<|channel|>analysis<|message|>',
    suffix: '<|start|>assistant<|channel|>final<|message|>',
  },
  bracket_thought: { label: '方括号 ([Thought])', prefix: '[Thought]', suffix: '[/Thought]' },
  thinking_process: { label: '纯文本段落 (Thinking Process:)', prefix: 'Thinking Process:\n', suffix: '\n\n' },
  zh_bracket: { label: '中文标签 ([思考])', prefix: '[思考]', suffix: '[/思考]' },
};

export const DEFAULT_TAVERN_REASONING_TEMPLATE_CONFIG: TavernReasoningTemplateConfig = {
  enabled: true,
  presetId: 'auto',
  prefix: '<think>',
  suffix: '</think>',
  separator: '\n',
  autoParse: true,
  showHidden: false,
  includeInContextDepth: 0,
};

const sanitizeTag = (val: unknown, fallback: string): string => {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().slice(0, 80);
  return trimmed || fallback;
};

export const normalizeTavernReasoningTemplateConfig = (value: unknown): TavernReasoningTemplateConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<TavernReasoningTemplateConfig>
    : {};
  const presetId: TavernReasoningPresetId = (
    raw.presetId === 'auto'
    || raw.presetId === 'think_xml'
    || raw.presetId === 'think_xml_compact'
    || raw.presetId === 'thinking_xml'
    || raw.presetId === 'thought_xml'
    || raw.presetId === 'gemma4'
    || raw.presetId === 'openai_harmony'
    || raw.presetId === 'bracket_thought'
    || raw.presetId === 'thinking_process'
    || raw.presetId === 'zh_bracket'
    || raw.presetId === 'custom'
  ) ? raw.presetId : 'auto';
  const depthNum = Number(raw.includeInContextDepth);
  const includeInContextDepth = Number.isFinite(depthNum) ? Math.min(10, Math.max(0, Math.round(depthNum))) : 0;
  const separator = typeof raw.separator === 'string' ? raw.separator.slice(0, 32) : '\n';
  return {
    enabled: raw.enabled !== false,
    presetId,
    prefix: sanitizeTag(raw.prefix, '<think>'),
    suffix: sanitizeTag(raw.suffix, '</think>'),
    separator,
    autoParse: raw.autoParse !== false,
    showHidden: raw.showHidden === true,
    includeInContextDepth,
  };
};

/**
 * Wave 59: 统一合成单聊与群聊生效的思考链回注配置，彻底消除 `TavernGenerationConfig.reasoningAddToPrompts/reasoningMaxAdditions`
 * 与 `TavernReasoningTemplateConfig.includeInContextDepth` 分裂导致的群聊回注静默失效。
 */
export const resolveEffectiveReasoningBackInjectionConfig = (
  genConfig: {
    reasoningAddToPrompts?: boolean;
    reasoningMaxAdditions?: number;
    reasoningPrefix?: string;
    reasoningSuffix?: string;
    reasoningSeparator?: string;
  } | null | undefined,
  templateConfig: TavernReasoningTemplateConfig = loadTavernReasoningTemplateConfig(),
): TavernReasoningTemplateConfig => {
  const genDepth = genConfig?.reasoningAddToPrompts
    ? Math.min(10, Math.max(1, Math.round(genConfig.reasoningMaxAdditions ?? 1)))
    : 0;
  const effectiveDepth = Math.max(templateConfig.includeInContextDepth || 0, genDepth);
  const hasGenCustomTags = Boolean(genConfig?.reasoningPrefix?.trim() || genConfig?.reasoningSuffix?.trim());
  return {
    ...templateConfig,
    enabled: templateConfig.enabled || genDepth > 0,
    ...(hasGenCustomTags && templateConfig.presetId === 'auto'
      ? {
          presetId: 'custom' as const,
          prefix: genConfig?.reasoningPrefix?.trim() || templateConfig.prefix,
          suffix: genConfig?.reasoningSuffix?.trim() || templateConfig.suffix,
        }
      : {}),
    ...(genConfig?.reasoningSeparator !== undefined ? { separator: genConfig.reasoningSeparator } : {}),
    includeInContextDepth: effectiveDepth,
  };
};

export const loadTavernReasoningTemplateConfig = (): TavernReasoningTemplateConfig => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_REASONING_TEMPLATE_CONFIG };
  try {
    return normalizeTavernReasoningTemplateConfig(JSON.parse(localStorage.getItem(TAVERN_REASONING_TEMPLATE_KEY) || '{}'));
  } catch {
    return { ...DEFAULT_TAVERN_REASONING_TEMPLATE_CONFIG };
  }
};

export const saveTavernReasoningTemplateConfig = (
  patch: Partial<TavernReasoningTemplateConfig>,
): TavernReasoningTemplateConfig => {
  const current = loadTavernReasoningTemplateConfig();
  const normalized = normalizeTavernReasoningTemplateConfig({ ...current, ...patch });
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_REASONING_TEMPLATE_KEY, JSON.stringify(normalized));
    } catch {
      return current;
    }
  }
  return normalized;
};

export const resolveReasoningDelimiters = (
  config: TavernReasoningTemplateConfig,
  modelId?: string,
): { prefix: string; suffix: string } => {
  if (config.presetId === 'custom') {
    return { prefix: config.prefix || '<think>', suffix: config.suffix || '</think>' };
  }
  if (config.presetId !== 'auto') {
    const preset = BUILTIN_REASONING_TEMPLATES[config.presetId];
    return { prefix: preset.prefix, suffix: preset.suffix };
  }
  const lower = String(modelId || '').toLowerCase();
  if (/gemma[-_ /]?4/.test(lower)) {
    return {
      prefix: BUILTIN_REASONING_TEMPLATES.gemma4.prefix,
      suffix: BUILTIN_REASONING_TEMPLATES.gemma4.suffix,
    };
  }
  if (/gpt-oss|harmony/.test(lower)) {
    return {
      prefix: BUILTIN_REASONING_TEMPLATES.openai_harmony.prefix,
      suffix: BUILTIN_REASONING_TEMPLATES.openai_harmony.suffix,
    };
  }
  if (/gemini|claude|anthropic/.test(lower)) {
    return { prefix: '<thought>', suffix: '</thought>' };
  }
  return { prefix: '<think>', suffix: '</think>' };
};

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 按当前思考链模板提取自定义起止标签中的思维链内容，并返回剔除后的可见正文。
 */
export const extractCustomReasoningFromReply = (
  rawReply: string,
  config: TavernReasoningTemplateConfig = loadTavernReasoningTemplateConfig(),
  modelId?: string,
): { thinking: string; cleanedReply: string } => {
  const src = String(rawReply || '');
  if (!config.enabled || config.autoParse === false || !src.trim()) return { thinking: '', cleanedReply: src };
  const { prefix, suffix } = resolveReasoningDelimiters(config, modelId);
  const trimmedPrefix = prefix.trim();
  const trimmedSuffix = suffix.trim();
  if (!trimmedPrefix || !trimmedSuffix) return { thinking: '', cleanedReply: src };

  const prefixPattern = prefix.endsWith('\n')
    ? `${escapeRegex(trimmedPrefix)}\\s*`
    : escapeRegex(prefix);
  const pairRe = new RegExp(`${prefixPattern}([\\s\\S]*?)${escapeRegex(trimmedSuffix)}`, 'gi');
  const thoughts: string[] = [];
  const { shielded, restore } = shieldNonThinkingCode(src);
  let cleaned = shielded.replace(pairRe, (_m, inner: string) => {
    const t = String(inner || '').trim();
    if (t) thoughts.push(t);
    return '';
  });

  // 处理仅有开头标签未闭合的截断思考块
  const openToken = cleaned.includes(prefix) ? prefix : trimmedPrefix;
  const openIdx = cleaned.indexOf(openToken);
  if (openIdx >= 0 && cleaned.indexOf(trimmedSuffix, openIdx + openToken.length) < 0) {
    const tailThought = cleaned.slice(openIdx + openToken.length).trim();
    if (tailThought) thoughts.push(tailThought);
    cleaned = cleaned.slice(0, openIdx);
  }

  return {
    thinking: restore(thoughts.join('\n\n')).trim(),
    cleanedReply: restore(cleaned).replace(/^\s+/, '').trim(),
  };
};

/**
 * 可选将最近 N 轮助手回复的思维链回灌到发给模型的历史上下文（ST staging Reasoning Back-Injection）。
 */
export const applyReasoningBackInjectionToMessages = <T extends { role: string; content: string; thinking?: string }>(
  messages: readonly T[],
  config: TavernReasoningTemplateConfig = loadTavernReasoningTemplateConfig(),
  modelId?: string,
  transformReasoning?: (thought: string, depthFromLatest: number) => string,
): T[] => {
  if (!config.enabled || config.includeInContextDepth <= 0) return [...messages];
  const { prefix, suffix } = resolveReasoningDelimiters(config, modelId);
  const assistantIndices: number[] = [];
  for (let i = messages.length - 1; i >= 0 && assistantIndices.length < config.includeInContextDepth; i -= 1) {
    if (messages[i].role === 'assistant' && messages[i].thinking?.trim()) {
      assistantIndices.push(i);
    }
  }
  if (assistantIndices.length === 0) return [...messages];
  const targetSet = new Set(assistantIndices);
  return messages.map((msg, idx) => {
    if (!targetSet.has(idx) || !msg.thinking?.trim()) return msg;
    const rawThought = msg.thinking.trim();
    const depthFromLatest = Math.max(0, messages.length - 1 - idx);
    const transformed = transformReasoning ? transformReasoning(rawThought, depthFromLatest) : rawThought;
    const thoughtSnippet = transformed.trim().slice(0, 1_500);
    if (!thoughtSnippet || msg.content.includes(prefix)) return msg;
    const separator = typeof config.separator === 'string' ? config.separator : '\n';
    const isCompact = config.presetId === 'think_xml_compact';
    return {
      ...msg,
      content: isCompact
        ? `${prefix}${thoughtSnippet}${suffix}${separator}${msg.content}`
        : `${prefix}\n${thoughtSnippet}\n${suffix}${separator}${msg.content}`,
    };
  });
};
