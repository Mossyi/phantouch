import type { TavernBackupMessageInput } from './tavernChatBackups';

/**
 * ST `ST-Calc`：API Token 账单与 Prompt 缓存省钱实时估算器
 * 参考主流 API 官方公开单价（美元 / 百万 Token），并自动按缓存命中折扣折算实际节省金额。
 */

export interface ModelPricingSpec {
  id: string;
  label: string;
  match: RegExp;
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  /** 缓存命中输入折扣倍率（如 0.1 表示 1 折） */
  cacheReadMultiplier: number;
  /** 缓存写入附加倍率（如 Anthropic 5m 写缓存 1.25×；默认 1.0 表示无额外写费） */
  cacheWriteMultiplier?: number;
  /** 1 小时缓存写入附加倍率（Anthropic Extended 1h Cache 为 2.0×） */
  cacheWrite1hMultiplier?: number;
}

export const DEFAULT_USD_TO_CNY = 7.25;

export const MODEL_PRICING_TABLE: readonly ModelPricingSpec[] = [
  { id: 'claude_opus_5', label: 'Claude Opus 4.5–5', match: /claude.*opus.*(?:4\.[56789]|4-[56789]|5)/i, inputPerMillionUsd: 5, outputPerMillionUsd: 25, cacheReadMultiplier: 0.1, cacheWriteMultiplier: 1.25, cacheWrite1hMultiplier: 2.0 },
  { id: 'claude_opus', label: 'Claude Opus 3/4', match: /claude.*opus/i, inputPerMillionUsd: 15, outputPerMillionUsd: 75, cacheReadMultiplier: 0.1, cacheWriteMultiplier: 1.25, cacheWrite1hMultiplier: 2.0 },
  { id: 'claude_sonnet', label: 'Claude Sonnet / Fable', match: /claude.*(?:sonnet|fable)/i, inputPerMillionUsd: 3, outputPerMillionUsd: 15, cacheReadMultiplier: 0.1, cacheWriteMultiplier: 1.25, cacheWrite1hMultiplier: 2.0 },
  { id: 'claude_haiku_45', label: 'Claude Haiku 4.5+', match: /claude.*haiku.*(?:4\.[5-9]|4-[5-9]|5)/i, inputPerMillionUsd: 1, outputPerMillionUsd: 5, cacheReadMultiplier: 0.1, cacheWriteMultiplier: 1.25, cacheWrite1hMultiplier: 2.0 },
  { id: 'claude_haiku', label: 'Claude Haiku', match: /claude.*haiku/i, inputPerMillionUsd: 0.8, outputPerMillionUsd: 4, cacheReadMultiplier: 0.1, cacheWriteMultiplier: 1.25, cacheWrite1hMultiplier: 2.0 },
  { id: 'gpt_6', label: 'GPT-6 / 6.1 (Astra/Sol/Luna/Terra)', match: /gpt-?6/i, inputPerMillionUsd: 2.0, outputPerMillionUsd: 12, cacheReadMultiplier: 0.1 },
  { id: 'gpt_5_nano', label: 'GPT-5 / 4.1 Nano', match: /(?:gpt-?5|gpt-?4\.1)-?nano/i, inputPerMillionUsd: 0.05, outputPerMillionUsd: 0.4, cacheReadMultiplier: 0.1 },
  { id: 'gpt_5_mini', label: 'GPT-5 / 4.1 Mini', match: /(?:gpt-?4o|gpt-?4\.1|gpt-?5|o4)-?mini/i, inputPerMillionUsd: 0.4, outputPerMillionUsd: 1.6, cacheReadMultiplier: 0.25 },
  { id: 'gpt_5', label: 'GPT-5', match: /gpt-?5/i, inputPerMillionUsd: 1.25, outputPerMillionUsd: 10, cacheReadMultiplier: 0.1 },
  { id: 'gpt_4o', label: 'GPT-4o / 4.1', match: /gpt-?4(?:\.1|o)/i, inputPerMillionUsd: 2.5, outputPerMillionUsd: 10, cacheReadMultiplier: 0.5 },
  { id: 'o3_mini', label: 'OpenAI o1 / o3 Mini', match: /(?:^|\/)o[13]-?mini/i, inputPerMillionUsd: 1.1, outputPerMillionUsd: 4.4, cacheReadMultiplier: 0.5 },
  { id: 'o1_o3', label: 'OpenAI o1 / o3', match: /(?:^|\/)o[13](?:[-_.]|$)/i, inputPerMillionUsd: 2.0, outputPerMillionUsd: 8.0, cacheReadMultiplier: 0.25 },
  { id: 'gemini_4', label: 'Gemini 4', match: /gemini-?4|gemini.*(?:carbon|neon|hydrogen|helium)/i, inputPerMillionUsd: 2.0, outputPerMillionUsd: 12, cacheReadMultiplier: 0.1 },
  { id: 'gemini_3_pro', label: 'Gemini 3 Pro', match: /gemini-?3.*pro/i, inputPerMillionUsd: 2.0, outputPerMillionUsd: 12, cacheReadMultiplier: 0.1 },
  { id: 'gemini_3_flash', label: 'Gemini 3 / 3.8 Flash', match: /gemini-?3.*flash/i, inputPerMillionUsd: 0.3, outputPerMillionUsd: 2.5, cacheReadMultiplier: 0.1 },
  { id: 'gemini_25_flash_lite', label: 'Gemini Flash-Lite', match: /gemini.*flash-?lite/i, inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4, cacheReadMultiplier: 0.25 },
  { id: 'gemini_25_pro', label: 'Gemini 2.5 Pro', match: /gemini-?2\.5.*pro/i, inputPerMillionUsd: 1.25, outputPerMillionUsd: 10, cacheReadMultiplier: 0.25 },
  { id: 'gemini_pro', label: 'Gemini Pro', match: /gemini.*pro/i, inputPerMillionUsd: 1.25, outputPerMillionUsd: 10, cacheReadMultiplier: 0.25 },
  { id: 'gemini_flash', label: 'Gemini Flash', match: /gemini.*flash/i, inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6, cacheReadMultiplier: 0.25 },
  { id: 'deepseek_r1', label: 'DeepSeek R1 / Reasoner', match: /deepseek.*(?:r1|reasoner)/i, inputPerMillionUsd: 0.55, outputPerMillionUsd: 2.19, cacheReadMultiplier: 0.25 },
  { id: 'deepseek_v3', label: 'DeepSeek V3 / V4 / Flash', match: /deepseek/i, inputPerMillionUsd: 0.27, outputPerMillionUsd: 1.1, cacheReadMultiplier: 0.25 },
  { id: 'grok_fast_mini', label: 'Grok 3 Mini / 4 Fast', match: /grok-(?:3-mini|4(?:\.\d+)?-fast)/i, inputPerMillionUsd: 0.3, outputPerMillionUsd: 0.5, cacheReadMultiplier: 0.25 },
  { id: 'grok', label: 'Grok', match: /grok/i, inputPerMillionUsd: 3, outputPerMillionUsd: 15, cacheReadMultiplier: 0.25 },
  { id: 'glm', label: 'GLM-4 / 5', match: /glm-?[45]/i, inputPerMillionUsd: 0.5, outputPerMillionUsd: 2.0, cacheReadMultiplier: 0.2 },
  { id: 'kimi', label: 'Kimi K2', match: /kimi/i, inputPerMillionUsd: 0.6, outputPerMillionUsd: 2.5, cacheReadMultiplier: 0.25 },
  { id: 'doubao', label: 'Doubao / Seed', match: /doubao|seed/i, inputPerMillionUsd: 0.3, outputPerMillionUsd: 1.2, cacheReadMultiplier: 0.25 },
  { id: 'minimax', label: 'MiniMax M2 / M4', match: /minimax/i, inputPerMillionUsd: 0.3, outputPerMillionUsd: 1.2, cacheReadMultiplier: 0.25 },
  { id: 'qwen', label: 'Qwen', match: /qwen/i, inputPerMillionUsd: 0.4, outputPerMillionUsd: 1.2, cacheReadMultiplier: 0.25 },
];

const FALLBACK_PRICING: ModelPricingSpec = {
  id: 'generic',
  label: '通用估算',
  match: /.*/,
  inputPerMillionUsd: 1.0,
  outputPerMillionUsd: 3.0,
  cacheReadMultiplier: 0.25,
};

export const resolveModelPricing = (modelName?: string): ModelPricingSpec => {
  const clean = String(modelName || '').trim();
  if (!clean) return FALLBACK_PRICING;
  return MODEL_PRICING_TABLE.find((spec) => spec.match.test(clean)) || FALLBACK_PRICING;
};

export interface ChatModelCostRow {
  model: string;
  pricingLabel: string;
  calls: number;
  promptTokens: number;
  cachedTokens: number;
  cacheCreationTokens?: number;
  completionTokens: number;
  reasoningTokens?: number;
  estimatedUsd: number;
  savedUsdByCache: number;
}

export interface ChatCostEstimateReport {
  measuredTurns: number;
  totalUsd: number;
  totalCny: number;
  savedUsdByCache: number;
  savedCnyByCache: number;
  byModel: ChatModelCostRow[];
}

export const estimateChatApiCost = (
  messages: ReadonlyArray<{ role: string; usage?: TavernBackupMessageInput['usage'] }>,
  usdToCny = DEFAULT_USD_TO_CNY,
  options?: { promptCacheTtl?: '5m' | '1h' },
): ChatCostEstimateReport => {
  const buckets = new Map<string, ChatModelCostRow>();
  let measuredTurns = 0;

  for (const msg of messages) {
    if (msg.role !== 'assistant' || !msg.usage) continue;
    const promptTok = Math.max(0, Number(msg.usage.promptTokens) || 0);
    const completionTok = Math.max(0, Number(msg.usage.completionTokens) || 0);
    const cachedTok = Math.min(promptTok, Math.max(0, Number(msg.usage.cachedTokens) || 0));
    const cacheWriteTok = Math.min(Math.max(0, promptTok - cachedTok), Math.max(0, Number(msg.usage.cacheCreationTokens) || 0));
    const reasoningTok = Math.max(0, Number((msg.usage as any).reasoningTokens) || 0);
    if (promptTok === 0 && completionTok === 0 && reasoningTok === 0) continue;
    measuredTurns += 1;

    const model = (msg.usage.model || '默认模型').trim() || '默认模型';
    const spec = resolveModelPricing(model);
    const uncachedInput = Math.max(0, promptTok - cachedTok - cacheWriteTok);
    const writeMult = options?.promptCacheTtl === '1h' && spec.cacheWrite1hMultiplier
      ? spec.cacheWrite1hMultiplier
      : (spec.cacheWriteMultiplier ?? 1);
    const inputCost = ((uncachedInput + cachedTok * spec.cacheReadMultiplier + cacheWriteTok * writeMult) / 1_000_000) * spec.inputPerMillionUsd;
    // Gemini `thoughtsTokenCount` is reported separately from `candidatesTokenCount` (`completionTokens`),
    // whereas OpenAI/DeepSeek `completion_tokens` already includes reasoning tokens.
    const billableOutputTok = completionTok + (spec.id.startsWith('gemini') ? reasoningTok : 0);
    const outputCost = (billableOutputTok / 1_000_000) * spec.outputPerMillionUsd;
    const savedByCache = ((cachedTok * (1 - spec.cacheReadMultiplier)) / 1_000_000) * spec.inputPerMillionUsd;

    const row = buckets.get(model) || {
      model,
      pricingLabel: spec.label,
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      cacheCreationTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      estimatedUsd: 0,
      savedUsdByCache: 0,
    };
    row.calls += 1;
    row.promptTokens += promptTok;
    row.cachedTokens += cachedTok;
    row.cacheCreationTokens = (row.cacheCreationTokens || 0) + cacheWriteTok;
    row.completionTokens += completionTok;
    row.reasoningTokens = (row.reasoningTokens || 0) + reasoningTok;
    row.estimatedUsd += inputCost + outputCost;
    row.savedUsdByCache += savedByCache;
    buckets.set(model, row);
  }

  const byModel = [...buckets.values()].sort((a, b) => b.estimatedUsd - a.estimatedUsd);
  const totalUsd = byModel.reduce((s, r) => s + r.estimatedUsd, 0);
  const savedUsdByCache = byModel.reduce((s, r) => s + r.savedUsdByCache, 0);

  return {
    measuredTurns,
    totalUsd,
    totalCny: totalUsd * usdToCny,
    savedUsdByCache,
    savedCnyByCache: savedUsdByCache * usdToCny,
    byModel,
  };
};

export const formatChatCostSummary = (report: ChatCostEstimateReport): string => {
  if (report.measuredTurns === 0) return '当前对话尚无带 Token 用量的 AI 回复，无法估算费用';
  const usdStr = report.totalUsd < 0.01 ? report.totalUsd.toFixed(4) : report.totalUsd.toFixed(3);
  const cnyStr = report.totalCny < 0.01 ? report.totalCny.toFixed(4) : report.totalCny.toFixed(3);
  const cachePart = report.savedUsdByCache > 0.00005
    ? `（缓存省下约 $${report.savedUsdByCache.toFixed(4)} / ¥${report.savedCnyByCache.toFixed(3)}）`
    : '';
  return `💰 本对话估算花费：约 $${usdStr}（≈ ¥${cnyStr}，统计 ${report.measuredTurns} 轮）${cachePart}`;
};
