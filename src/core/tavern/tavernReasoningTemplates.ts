import { shieldNonThinkingCode } from './tavernCodeShield';

export const TAVERN_REASONING_TEMPLATE_KEY = 'ycy_tavern_reasoning_template_v1';

export type TavernReasoningPresetId =
  | 'auto'
  | 'think_xml'
  | 'thought_xml'
  | 'gemma4'
  | 'openai_harmony'
  | 'zh_bracket'
  | 'custom';

export interface TavernReasoningTemplateConfig {
  enabled: boolean;
  presetId: TavernReasoningPresetId;
  prefix: string;
  suffix: string;
  /** 将最近 N 轮助手的思考链回灌到后续提示词上下文（0 = 不回灌，1-3 = 回灌最近 N 轮） */
  includeInContextDepth: number;
}

export const BUILTIN_REASONING_TEMPLATES: Record<Exclude<TavernReasoningPresetId, 'auto' | 'custom'>, { label: string; prefix: string; suffix: string }> = {
  think_xml: { label: 'DeepSeek / Qwen (<think>)', prefix: '<think>', suffix: '</think>' },
  thought_xml: { label: 'Gemini / Claude (<thought>)', prefix: '<thought>', suffix: '</thought>' },
  gemma4: { label: 'Gemma 4 (<|channel>thought)', prefix: '<|channel>thought\n', suffix: '<channel|>' },
  openai_harmony: {
    label: 'OpenAI Harmony (gpt-oss)',
    prefix: '<|start|>assistant<|channel|>analysis<|message|>',
    suffix: '<|start|>assistant<|channel|>final<|message|>',
  },
  zh_bracket: { label: '中文标签 ([思考])', prefix: '[思考]', suffix: '[/思考]' },
};

export const DEFAULT_TAVERN_REASONING_TEMPLATE_CONFIG: TavernReasoningTemplateConfig = {
  enabled: true,
  presetId: 'auto',
  prefix: '<think>',
  suffix: '</think>',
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
    || raw.presetId === 'thought_xml'
    || raw.presetId === 'gemma4'
    || raw.presetId === 'openai_harmony'
    || raw.presetId === 'zh_bracket'
    || raw.presetId === 'custom'
  ) ? raw.presetId : 'auto';
  const depthNum = Number(raw.includeInContextDepth);
  const includeInContextDepth = Number.isFinite(depthNum) ? Math.min(3, Math.max(0, Math.round(depthNum))) : 0;
  return {
    enabled: raw.enabled !== false,
    presetId,
    prefix: sanitizeTag(raw.prefix, '<think>'),
    suffix: sanitizeTag(raw.suffix, '</think>'),
    includeInContextDepth,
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
  if (!config.enabled || !src.trim()) return { thinking: '', cleanedReply: src };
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
    return {
      ...msg,
      content: `${prefix}\n${thoughtSnippet}\n${suffix}\n${msg.content}`,
    };
  });
};
