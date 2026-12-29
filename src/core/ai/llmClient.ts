import { createSseParser, LlmStreamInterrupted } from './sseParser';
import { LLMConfig, ChatMessage, ToolActionLog, AIPersona } from '../../types';
import { LLM_TOOLS } from './toolDefinitions';
import { getPersonaPrompt } from './personaPrompts';
import { DeviceManager } from '../deviceManager';
import { buildCustomModelChatUrl, isLocalApiBaseUrl, isVolcengineArkPlanApiBaseUrl, parseApiBaseUrl, parseCustomModelApiBaseUrl, parseLocalNetworkApiBaseUrl } from '../apiBaseUrl';
import { normalizeLlmConfig } from '../llmConfig';
import { fetchTextStreamWithTimeout, fetchTextWithTimeout } from '../httpClient';
import { penaltyKeysToDrop, samplingPenaltyFields, type PenaltyParameterKey } from './llmRequestPenalties';
import { stripCustomHiddenTags, deduplicateRepetitiveText, extractThinkingArtifacts } from '../tavern/tavernTextSanitizer';
import {
  applyExcludeBodyParams,
  mergeCustomBodyOverrides,
  applyOpenRouterClaudeCaching,
  callOrStreamAnthropicAPI,
  callOrStreamGeminiAPI,
  callOrStreamKoboldAPI,
  expandCustomRequestHeaders,
  expandCustomRequestMacros,
  extractOpenAiCitations,
  extractOpenAiInlineImages,
  extractOpenAiLogprobs,
  isClaude5SamplingLockedModel,
  isKoboldNativeEndpoint,
  normalizeLlmFinishReason,
  parseRetryAfterHeaderMs,
  sanitizeApiKeyForHeader,
  stripConflictingHeaders,
  type CustomRequestMacroContext,
  type LlmApiProtocol,
  type LlmFinishReason,
  type LlmJsonSchemaConfig,
  type LlmReasoningEffort,
  type LlmTokenLogprob,
  type LlmUsageStats,
  type LlmWebCitation,
} from './nativeProviderAdapters';
import {
  buildTextCompletionsUrl,
  compileInstructPrompt,
  normalizeInstructTemplate,
  type InstructTemplateId,
} from './instructTemplates';

export { describeEarlyStopWarning } from './nativeProviderAdapters';
export type { LlmApiProtocol, LlmJsonSchemaConfig, LlmReasoningEffort, LlmTokenLogprob, LlmUsageStats, LlmWebCitation } from './nativeProviderAdapters';
export type { InstructTemplateId } from './instructTemplates';

export interface NormalizedLlmToolCall {
  id: string;
  name: string;
  argumentsJson: string | null;
}

export interface LlmGenerationOptions {
  topP: number;
  maxTokens: number;
  historyMessages: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  stop?: string[];
  protocol?: LlmApiProtocol;
  reasoningEffort?: LlmReasoningEffort;
  verbosity?: 'auto' | 'low' | 'medium' | 'high';
  requestImageResolution?: 'auto' | 'low' | 'high';
  thinkingBudget?: number;
  enablePromptCache?: boolean;
  promptCacheTtl?: '5m' | '1h';
  cachingAtDepth?: number;
  enableWebSearch?: boolean;
  openAiServiceTier?: 'auto' | 'default' | 'flex' | 'priority';
  openAiTokenLimitParameter?: 'auto' | 'max_tokens' | 'max_completion_tokens';
  openAiPromptCacheKey?: string;
  enableGeminiUrlContext?: boolean;
  geminiMediaResolution?: 'low' | 'medium' | 'high';
  requestInlineImages?: boolean;
  requestImageAspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  enableLogprobs?: boolean;
  excludeBodyParams?: string[];
  openRouterMiddleOut?: 'auto' | 'on' | 'off';
  openRouterProviders?: string[];
  /** ST 1.17 OpenRouter 供应商黑名单（provider.ignore），屏蔽限速/降智/审查节点 */
  openRouterIgnoreProviders?: string[];
  /** Wave 71: OpenRouter 严格允许供应商白名单（provider.only） */
  openRouterOnlyProviders?: string[];
  openRouterQuantizations?: string[];
  openRouterAllowFallbacks?: boolean;
  /** Wave 71: OpenRouter 供应商排序策略（price / throughput / latency） */
  openRouterSort?: 'price' | 'throughput' | 'latency';
  /** Wave 71: OpenRouter 隐私数据留存控制（deny = ZDR 零数据留存） */
  openRouterDataCollection?: 'allow' | 'deny';
  /** Wave 71: OpenRouter 多模型自动故障转移列表（models） */
  openRouterFallbackModels?: string[];
  topK?: number;
  minP?: number;
  repetitionPenalty?: number;
  seed?: number;
  logitBias?: Record<string, number>;
  dryMultiplier?: number;
  dryBase?: number;
  dryAllowedLength?: number;
  /** ST 1.16+ DRY 回看窗口长度（0 = 全上下文，1..8192） */
  dryPenaltyLastN?: number;
  drySequenceBreakers?: string;
  xtcProbability?: number;
  xtcThreshold?: number;
  /** ST 1.16 Adaptive-P 采样器目标概率（0..1）与衰减因子（0..0.99） */
  adaptiveTarget?: number;
  adaptiveDecay?: number;
  topNSigma?: number;
  typicalP?: number;
  topA?: number;
  tfsZ?: number;
  smoothingFactor?: number;
  mirostatMode?: 0 | 1 | 2;
  mirostatTau?: number;
  mirostatEta?: number;
  banEosToken?: boolean;
  dynamicTemperature?: boolean;
  minTemp?: number;
  maxTemp?: number;
  cfgScale?: number;
  negativePrompt?: string;
  instructTemplate?: InstructTemplateId;
  customHeaders?: Record<string, string>;
  customBody?: Record<string, unknown>;
  /** Wave 74 (ST 1.20.2): 跨协议结构化输出 JSON Schema 约束 */
  jsonSchema?: LlmJsonSchemaConfig;
}

export interface LlmSendRuntimeOptions {
  forceCustomSystemPrompt?: boolean;
  assistantPrefill?: string;
  hiddenOutputTags?: string[];
  stop?: string[];
  historyMessages?: number;
  allowEmptyAfterStrip?: boolean;
  singleUserMode?: boolean;
  customTools?: Array<Record<string, unknown>>;
  customToolExecutor?: (name: string, args: Record<string, any>) => Promise<{ success: boolean; summary: string }>;
  /** ST 1.18 可配置工具调用最大递归轮次（1..10，默认 5） */
  maxToolIterations?: number;
  /** ST 1.19 自定义请求头/请求体宏上下文（{{char}} / {{user}} / {{model}}） */
  requestMacroContext?: CustomRequestMacroContext;
  /** Wave 52: 推理模型实时思考流增量回调（OpenAI reasoning_content / Claude thinking_delta / Gemini thought） */
  onReasoningDelta?: (fullReasoning: string) => void;
  /** Wave 74 (ST 1.20.2): 本次请求级结构化输出 JSON Schema 约束 */
  jsonSchema?: LlmJsonSchemaConfig;
}

interface LlmCallRuntimeContext {
  assistantPrefill?: string;
  hiddenOutputTags: string[];
  stop: string[];
  customTools?: Array<Record<string, unknown>>;
  requestMacroContext?: CustomRequestMacroContext;
  onReasoningDelta?: (fullReasoning: string) => void;
  jsonSchema?: LlmJsonSchemaConfig;
}

export const isOpenAiMaxCompletionModelForRequest = (rawUrl: string, model?: string): boolean => {
  if (!/(?:^|\/\/)(?:api\.)?openai\.com\b/i.test(rawUrl)) return false;
  const trimmedModel = (model || '').trim();
  if (/^(?:openai\/)?(?:o1|o3|o4)(?:[-_.]|$)/i.test(trimmedModel)) return true;
  const gptMajor = /^(?:openai\/)?gpt-(\d+)(?:\.\d+)?(?:[-_.]|$)/i.exec(trimmedModel)?.[1];
  return gptMajor !== undefined && Number(gptMajor) >= 5;
};

export const resolveOpenAiReasoningEffortForModel = (
  rawUrl: string,
  model?: string,
  reasoningEffort?: LlmReasoningEffort,
  forResponsesApi = false,
): string | undefined => {
  if (!reasoningEffort || reasoningEffort === 'none') return undefined;
  const trimmedModel = (model || '').trim();
  // Wave 71: xAI 仅 grok-3-mini 支持 reasoning_effort，grok-4 发送会触发 HTTP 400
  if (/(?:^|\/\/)(?:api\.)?x\.ai\b/i.test(rawUrl) && /(?:^|\/)grok-4(?:[-_.]|$)/i.test(trimmedModel)) {
    return undefined;
  }
  // Wave 71 + 73 + 74: DeepSeek / 智谱 BigModel / 阿里云 DashScope Qwen3 / Moonshot Kimi / 硅基流动 SiliconFlow / 火山方舟 Ark Chat 使用专用思考字段而非 reasoning_effort
  if (/(?:^|\/\/)api\.deepseek\.com\b/i.test(rawUrl)) return undefined;
  if (/(?:^|\/\/)open\.bigmodel\.cn\b/i.test(rawUrl) && /glm-(?:4\.[5-9]|[5-9])/i.test(trimmedModel)) return undefined;
  if (/(?:^|\/\/)dashscope(?:-[a-z]+)?\.aliyuncs\.com\b/i.test(rawUrl) && /qwen-?3|qwq/i.test(trimmedModel)) return undefined;
  if (/(?:^|\/\/)api\.moonshot\.(?:cn|ai)\b/i.test(rawUrl)) return undefined;
  if (/(?:^|\/\/)api\.siliconflow\.(?:cn|com)\b/i.test(rawUrl)) return undefined;
  if (!forResponsesApi && /(?:^|\/\/)ark\.[^/]+\.(?:volces\.com|bytepluses\.com)\/api\/v3(?:\/|$)/i.test(rawUrl)) return undefined;
  const isOfficialOpenAi = /(?:^|\/\/)(?:api\.)?openai\.com\b/i.test(rawUrl);
  if (!isOfficialOpenAi || reasoningEffort !== 'max') return reasoningEffort;
  const gptMajor = /^(?:openai\/)?gpt-(\d+)(?:\.\d+)?(?:[-_.]|$)/i.exec(trimmedModel)?.[1];
  if (forResponsesApi || (gptMajor !== undefined && Number(gptMajor) >= 6)) return 'max';
  if (/^(?:openai\/)?gpt-5\.6(?:[-_.]|$)/i.test(trimmedModel)) return 'xhigh';
  return 'high';
};

export const isOpenAiReasoningSamplingLockedForRequest = (
  rawUrl: string,
  model?: string,
  reasoningEffort?: string,
): boolean => {
  const trimmedModel = (model || '').trim();
  // ST 1.20.1+ openai.js:3158: Claude 5 / Fable 移除采样参数，跨直连与中转均禁止发送
  if (isClaude5SamplingLockedModel(trimmedModel)) return true;
  if (!/(?:^|\/\/)(?:api\.)?openai\.com\b/i.test(rawUrl)) return false;
  const hasActiveEffort = Boolean(reasoningEffort && reasoningEffort !== 'none');
  if (/^(?:openai\/)?(?:o1|o3|o4)(?:[-_.]|$)/i.test(trimmedModel)) return true;
  // ST 1.20.1+ openai.js:3145: gpt-6-astra / gpt-6.1-sol 始终锁定采样参数
  if (/(?:^|\/)(?:gpt-6-astra|gpt-6\.1-sol)(?:[-_.]|$)/i.test(trimmedModel)) return true;
  const gptMajor = /^(?:openai\/)?gpt-(\d+)(?:\.\d+)?(?:[-_.]|$)/i.exec(trimmedModel)?.[1];
  return hasActiveEffort && gptMajor !== undefined && Number(gptMajor) >= 5;
};

/**
 * Wave 68 (ST staging openai.js 对齐):
 * xAI `api.x.ai` 的 Grok 4 / Grok 3 Mini 推理模型拒绝 `presence_penalty` / `frequency_penalty` / `stop`（HTTP 400）。
 */
export const isXaiPenaltyAndStopLockedForRequest = (rawUrl: string, model?: string): boolean => {
  if (!/(?:^|\/\/)(?:api\.)?x\.ai\b/i.test(rawUrl)) return false;
  const trimmedModel = (model || '').trim();
  return /(?:^|\/)(?:grok-4(?:[-_.]|$)|grok-3-mini(?:[-_.]|$))/i.test(trimmedModel);
};

export const extractOpenAIUsageStats = (rawUsage: unknown, model?: string): LlmUsageStats | undefined => {
  if (!rawUsage || typeof rawUsage !== 'object' || Array.isArray(rawUsage)) return undefined;
  const u = rawUsage as Record<string, any>;
  const parseTok = (v: unknown): number => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const promptTokens = parseTok(u.prompt_tokens ?? u.input_tokens);
  const completionTokens = parseTok(u.completion_tokens ?? u.output_tokens);
  const totalTokens = parseTok(u.total_tokens);
  const cachedTokens = parseTok(
    u.prompt_tokens_details?.cached_tokens
    ?? u.input_tokens_details?.cached_tokens
    ?? u.prompt_cache_hit_tokens
    ?? u.cache_read_input_tokens,
  );
  const cacheCreationTokens = parseTok(u.cache_creation_input_tokens);
  const reasoningTokens = parseTok(
    u.completion_tokens_details?.reasoning_tokens
    ?? u.output_tokens_details?.reasoning_tokens
    ?? u.reasoning_tokens,
  );
  if (!Number.isFinite(promptTokens) && !Number.isFinite(completionTokens) && !Number.isFinite(totalTokens)) {
    return undefined;
  }
  return {
    ...(Number.isFinite(promptTokens) && promptTokens >= 0 ? { promptTokens: Math.round(promptTokens) } : {}),
    ...(Number.isFinite(completionTokens) && completionTokens >= 0 ? { completionTokens: Math.round(completionTokens) } : {}),
    ...(Number.isFinite(totalTokens) && totalTokens >= 0
      ? { totalTokens: Math.round(totalTokens) }
      : (Number.isFinite(promptTokens) && Number.isFinite(completionTokens)
        ? { totalTokens: Math.round(promptTokens + completionTokens) }
        : {})),
    ...(Number.isFinite(cachedTokens) && cachedTokens > 0 ? { cachedTokens: Math.round(cachedTokens) } : {}),
    ...(Number.isFinite(cacheCreationTokens) && cacheCreationTokens > 0 ? { cacheCreationTokens: Math.round(cacheCreationTokens) } : {}),
    ...(Number.isFinite(reasoningTokens) && reasoningTokens > 0 ? { reasoningTokens: Math.round(reasoningTokens) } : {}),
    ...(model ? { model } : {}),
  };
};

const shouldDropExtraParams = (status: number, responseText: string): boolean => {
  if (status !== 400 && status !== 422) return false;
  return /reasoning_effort|\breasoning\b|enable_thinking|thinking_budget|\bthinking\b|service_tier|verbosity|modalities|top_k|min_p|repetition_penalty|presence_penalty|frequency_penalty|seed|logit_bias|dry_multiplier|dry_base|dry_allowed_length|dry_sequence_breakers|xtc_probability|xtc_threshold|top_n_sigma|typical_p|top_a|tfs_z|smoothing_factor|mirostat|ban_eos_token|dynamic_temperature|min_temp|max_temp|guidance_scale|negative_prompt|unknown field|unrecognized|extra_forbidden|not permitted|unsupported|not supported/i.test(String(responseText || ''));
};

const extractOpenAiTextContent = (content: unknown): string | undefined => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return undefined;
  const parts: string[] = [];
  for (const part of content) {
    if (typeof part === 'string') parts.push(part);
    else if (part && typeof part === 'object' && (part.type === 'text' || part.type === 'output_text' || !part.type) && typeof part.text === 'string') {
      parts.push(part.text);
    }
  }
  return parts.length > 0 ? parts.join('') : undefined;
};

export const normalizeStopStrings = (value: unknown, maxCount = 16): string[] => {
  if (!Array.isArray(value)) return [];
  const cap = Math.max(1, Math.min(32, Math.round(maxCount)));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const bounded = item.slice(0, 120);
    if (!bounded || seen.has(bounded)) continue;
    seen.add(bounded);
    out.push(bounded);
    if (out.length >= cap) break;
  }
  return out;
};

export const shouldDropStopParameter = (status: number, responseText: string): boolean => {
  if (status !== 400 && status !== 422) return false;
  return /\bstop(?:ping)?\b/i.test(String(responseText || ''));
};

export const shouldDropTopPParameter = (status: number, responseText: string): boolean => {
  if (status !== 400 && status !== 422) return false;
  const text = String(responseText || '');
  return /\btop_p\b/i.test(text) && (
    /cannot both be specified|both.*cannot|mutually exclusive|not support|unsupported|unknown parameter|unrecognized|invalid parameter|not allowed|disabled|不支持|不能同时|冲突/i.test(text)
  );
};

export const normalizeLlmGenerationOptions = (value: unknown): LlmGenerationOptions => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<LlmGenerationOptions>
    : {};
  const topP = Number(raw.topP);
  const maxTokens = Number(raw.maxTokens);
  const historyMessages = Number(raw.historyMessages);
  const freq = Number(raw.frequencyPenalty);
  const pres = Number(raw.presencePenalty);
  const stop = normalizeStopStrings(raw.stop);
  const protocol: LlmApiProtocol | undefined = raw.protocol === 'anthropic' || raw.protocol === 'gemini' || raw.protocol === 'openai' || raw.protocol === 'text_completion'
    ? raw.protocol
    : undefined;
  const reasoningEffort: LlmReasoningEffort | undefined = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(String(raw.reasoningEffort))
    ? raw.reasoningEffort as LlmReasoningEffort
    : undefined;
  const parseOptNum = (v: unknown): number => (v === undefined || v === null || v === '' ? NaN : Number(v));
  const thinkingBudget = parseOptNum(raw.thinkingBudget);
  const topK = parseOptNum(raw.topK);
  const minP = parseOptNum(raw.minP);
  const repetitionPenalty = parseOptNum(raw.repetitionPenalty);
  const seedNum = parseOptNum(raw.seed);
  const seed = Number.isInteger(seedNum) && seedNum >= 0 && seedNum <= 2_147_483_647
    ? seedNum
    : undefined;
  const instructTemplate = normalizeInstructTemplate(raw.instructTemplate);
  const dryMultiplier = parseOptNum(raw.dryMultiplier);
  const dryBase = parseOptNum(raw.dryBase);
  const dryAllowedLength = parseOptNum(raw.dryAllowedLength);
  const dryPenaltyLastN = parseOptNum(raw.dryPenaltyLastN);
  const xtcProbability = parseOptNum(raw.xtcProbability);
  const xtcThreshold = parseOptNum(raw.xtcThreshold);
  const adaptiveTarget = parseOptNum(raw.adaptiveTarget);
  const adaptiveDecay = parseOptNum(raw.adaptiveDecay);
  const minTemp = parseOptNum(raw.minTemp);
  const maxTemp = parseOptNum(raw.maxTemp);
  const cfgScale = parseOptNum(raw.cfgScale);
  const negativePrompt = typeof raw.negativePrompt === 'string' && raw.negativePrompt.trim()
    ? raw.negativePrompt.trim().slice(0, 2_000)
    : undefined;
  let logitBias: Record<string, number> | undefined;
  if (raw.logitBias && typeof raw.logitBias === 'object' && !Array.isArray(raw.logitBias)) {
    const cleanBias: Record<string, number> = {};
    let count = 0;
    for (const [k, v] of Object.entries(raw.logitBias)) {
      if (count >= 64) break;
      const key = String(k || '').trim().slice(0, 40);
      const val = Number(v);
      if (!key || !Number.isFinite(val)) continue;
      cleanBias[key] = Math.min(100, Math.max(-100, Math.round(val * 100) / 100));
      count += 1;
    }
    if (count > 0) logitBias = cleanBias;
  }
  return {
    topP: Number.isFinite(topP) ? Math.min(1, Math.max(0.05, topP)) : 0.9,
    maxTokens: Number.isFinite(maxTokens) ? Math.min(65_536, Math.max(128, Math.round(maxTokens))) : 3_000,
    historyMessages: Number.isFinite(historyMessages) ? Math.min(2_000, Math.max(1, Math.round(historyMessages))) : 200,
    ...(Object.prototype.hasOwnProperty.call(raw, 'frequencyPenalty') && Number.isFinite(freq)
      ? { frequencyPenalty: Math.min(2, Math.max(-2, freq)) }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(raw, 'presencePenalty') && Number.isFinite(pres)
      ? { presencePenalty: Math.min(2, Math.max(-2, pres)) }
      : {}),
    ...(stop.length > 0 ? { stop } : {}),
    ...(protocol ? { protocol } : {}),
    ...(reasoningEffort ? { reasoningEffort } : {}),
    ...(raw.verbosity === 'low' || raw.verbosity === 'medium' || raw.verbosity === 'high' || raw.verbosity === 'auto'
      ? { verbosity: raw.verbosity }
      : {}),
    ...(raw.requestImageResolution === 'low' || raw.requestImageResolution === 'high' || raw.requestImageResolution === 'auto'
      ? { requestImageResolution: raw.requestImageResolution }
      : {}),
    ...(Number.isFinite(thinkingBudget) && thinkingBudget >= 0
      ? { thinkingBudget: thinkingBudget === 0 ? 0 : Math.min(32_768, Math.max(128, Math.round(thinkingBudget))) }
      : {}),
    ...(raw.enablePromptCache === true ? { enablePromptCache: true } : {}),
    ...(raw.promptCacheTtl === '1h' || raw.promptCacheTtl === '5m' ? { promptCacheTtl: raw.promptCacheTtl } : {}),
    ...(raw.cachingAtDepth !== undefined && raw.cachingAtDepth !== null && Number.isFinite(Number(raw.cachingAtDepth))
      ? { cachingAtDepth: Math.min(10, Math.max(0, Math.round(Number(raw.cachingAtDepth)))) }
      : {}),
    ...(raw.enableWebSearch === true ? { enableWebSearch: true } : {}),
    ...(raw.openAiServiceTier === 'auto' || raw.openAiServiceTier === 'default' || raw.openAiServiceTier === 'flex' || raw.openAiServiceTier === 'priority'
      ? { openAiServiceTier: raw.openAiServiceTier }
      : {}),
    ...(raw.openAiTokenLimitParameter === 'auto' || raw.openAiTokenLimitParameter === 'max_tokens' || raw.openAiTokenLimitParameter === 'max_completion_tokens'
      ? { openAiTokenLimitParameter: raw.openAiTokenLimitParameter }
      : {}),
    ...(typeof raw.openAiPromptCacheKey === 'string' && raw.openAiPromptCacheKey.trim()
      ? { openAiPromptCacheKey: raw.openAiPromptCacheKey.trim().slice(0, 64) }
      : {}),
    ...(raw.enableGeminiUrlContext === true ? { enableGeminiUrlContext: true } : {}),
    ...(raw.geminiMediaResolution === 'low' || raw.geminiMediaResolution === 'medium' || raw.geminiMediaResolution === 'high'
      ? { geminiMediaResolution: raw.geminiMediaResolution }
      : {}),
    ...(raw.requestInlineImages === true ? { requestInlineImages: true } : {}),
    ...(raw.requestImageAspectRatio === '1:1' || raw.requestImageAspectRatio === '16:9' || raw.requestImageAspectRatio === '9:16' || raw.requestImageAspectRatio === '4:3' || raw.requestImageAspectRatio === '3:4'
      ? { requestImageAspectRatio: raw.requestImageAspectRatio }
      : {}),
    ...(raw.enableLogprobs === true ? { enableLogprobs: true } : {}),
    ...(raw.openRouterMiddleOut === 'auto' || raw.openRouterMiddleOut === 'on' || raw.openRouterMiddleOut === 'off'
      ? { openRouterMiddleOut: raw.openRouterMiddleOut }
      : {}),
    ...(Array.isArray(raw.openRouterProviders)
      ? {
          openRouterProviders: [...new Set(
            raw.openRouterProviders
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 60)),
          )].slice(0, 10),
        }
      : {}),
    ...(Array.isArray(raw.openRouterIgnoreProviders)
      ? {
          openRouterIgnoreProviders: [...new Set(
            raw.openRouterIgnoreProviders
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 60)),
          )].slice(0, 12),
        }
      : {}),
    ...(Array.isArray(raw.openRouterOnlyProviders)
      ? (() => {
          const list = [...new Set(
            raw.openRouterOnlyProviders
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 60)),
          )].slice(0, 12);
          return list.length > 0 ? { openRouterOnlyProviders: list } : {};
        })()
      : {}),
    ...(Array.isArray(raw.openRouterQuantizations)
      ? {
          openRouterQuantizations: [...new Set(
            raw.openRouterQuantizations
              .filter((s): s is string => typeof s === 'string' && /^[a-z0-9_-]{2,16}$/i.test(s.trim()))
              .map((s) => s.trim().toLowerCase()),
          )].slice(0, 8),
        }
      : {}),
    ...(raw.openRouterAllowFallbacks === false ? { openRouterAllowFallbacks: false } : {}),
    ...(raw.openRouterSort === 'price' || raw.openRouterSort === 'throughput' || raw.openRouterSort === 'latency'
      ? { openRouterSort: raw.openRouterSort }
      : {}),
    ...(raw.openRouterDataCollection === 'allow' || raw.openRouterDataCollection === 'deny'
      ? { openRouterDataCollection: raw.openRouterDataCollection }
      : {}),
    ...(Array.isArray(raw.openRouterFallbackModels)
      ? (() => {
          const list = [...new Set(
            raw.openRouterFallbackModels
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 120)),
          )].slice(0, 5);
          return list.length > 0 ? { openRouterFallbackModels: list } : {};
        })()
      : {}),
    ...(Array.isArray(raw.excludeBodyParams)
      ? {
          excludeBodyParams: [...new Set(
            raw.excludeBodyParams
              .filter((s): s is string => typeof s === 'string' && /^[a-zA-Z0-9_.-]{1,64}$/.test(s.trim()))
              .map((s) => s.trim()),
          )].slice(0, 24),
        }
      : {}),
    ...(Number.isFinite(topK) && topK >= 1 ? { topK: Math.min(500, Math.round(topK)) } : {}),
    ...(Number.isFinite(minP) && minP >= 0 && minP <= 1 ? { minP: Math.round(minP * 1000) / 1000 } : {}),
    ...(Number.isFinite(repetitionPenalty) && repetitionPenalty >= 0.5 && repetitionPenalty <= 2 ? { repetitionPenalty: Math.round(repetitionPenalty * 1000) / 1000 } : {}),
    ...(seed !== undefined ? { seed } : {}),
    ...(logitBias ? { logitBias } : {}),
    ...(Number.isFinite(dryMultiplier) && dryMultiplier > 0 && dryMultiplier <= 5 ? { dryMultiplier: Math.round(dryMultiplier * 100) / 100 } : {}),
    ...(Number.isFinite(dryBase) && dryBase >= 1 && dryBase <= 4 ? { dryBase: Math.round(dryBase * 100) / 100 } : {}),
    ...(Number.isFinite(dryAllowedLength) && dryAllowedLength >= 1 && dryAllowedLength <= 20 ? { dryAllowedLength: Math.round(dryAllowedLength) } : {}),
    ...(Number.isFinite(dryPenaltyLastN) && dryPenaltyLastN > 0 && dryPenaltyLastN <= 8_192 ? { dryPenaltyLastN: Math.round(dryPenaltyLastN) } : {}),
    ...(typeof raw.drySequenceBreakers === 'string' && raw.drySequenceBreakers.trim() ? { drySequenceBreakers: raw.drySequenceBreakers.trim().slice(0, 200) } : {}),
    ...(Number.isFinite(xtcProbability) && xtcProbability > 0 && xtcProbability <= 1 ? { xtcProbability: Math.round(xtcProbability * 1000) / 1000 } : {}),
    ...(Number.isFinite(xtcThreshold) && xtcThreshold >= 0 && xtcThreshold <= 0.5 ? { xtcThreshold: Math.round(xtcThreshold * 1000) / 1000 } : {}),
    ...(Number.isFinite(adaptiveTarget) && adaptiveTarget > 0 && adaptiveTarget < 1 ? { adaptiveTarget: Math.round(adaptiveTarget * 1000) / 1000 } : {}),
    ...(Number.isFinite(adaptiveDecay) && adaptiveDecay >= 0 && adaptiveDecay <= 0.99 ? { adaptiveDecay: Math.round(adaptiveDecay * 1000) / 1000 } : {}),
    ...(Number.isFinite(Number(raw.topNSigma)) && Number(raw.topNSigma) > 0 && Number(raw.topNSigma) <= 5 ? { topNSigma: Math.round(Number(raw.topNSigma) * 100) / 100 } : {}),
    ...(Number.isFinite(Number(raw.typicalP)) && Number(raw.typicalP) > 0 && Number(raw.typicalP) < 1 ? { typicalP: Math.round(Number(raw.typicalP) * 1000) / 1000 } : {}),
    ...(Number.isFinite(Number(raw.topA)) && Number(raw.topA) > 0 && Number(raw.topA) <= 1 ? { topA: Math.round(Number(raw.topA) * 1000) / 1000 } : {}),
    ...(Number.isFinite(Number(raw.tfsZ)) && Number(raw.tfsZ) > 0 && Number(raw.tfsZ) < 1 ? { tfsZ: Math.round(Number(raw.tfsZ) * 1000) / 1000 } : {}),
    ...(Number.isFinite(Number(raw.smoothingFactor)) && Number(raw.smoothingFactor) > 0 && Number(raw.smoothingFactor) <= 2 ? { smoothingFactor: Math.round(Number(raw.smoothingFactor) * 100) / 100 } : {}),
    ...(raw.mirostatMode === 1 || raw.mirostatMode === 2 ? { mirostatMode: raw.mirostatMode } : {}),
    ...(Number.isFinite(Number(raw.mirostatTau)) && Number(raw.mirostatTau) > 0 && Number(raw.mirostatTau) <= 10 ? { mirostatTau: Math.round(Number(raw.mirostatTau) * 100) / 100 } : {}),
    ...(Number.isFinite(Number(raw.mirostatEta)) && Number(raw.mirostatEta) > 0 && Number(raw.mirostatEta) <= 1 ? { mirostatEta: Math.round(Number(raw.mirostatEta) * 1000) / 1000 } : {}),
    ...(raw.banEosToken === true ? { banEosToken: true } : {}),
    ...(raw.dynamicTemperature === true ? { dynamicTemperature: true } : {}),
    ...(Number.isFinite(minTemp) && minTemp >= 0 && minTemp <= 2 ? { minTemp: Math.round(minTemp * 100) / 100 } : {}),
    ...(Number.isFinite(maxTemp) && maxTemp >= 0 && maxTemp <= 5 ? { maxTemp: Math.round(maxTemp * 100) / 100 } : {}),
    ...(Number.isFinite(cfgScale) && cfgScale > 1 && cfgScale <= 10 ? { cfgScale: Math.round(cfgScale * 100) / 100 } : {}),
    ...(negativePrompt ? { negativePrompt } : {}),
    ...(instructTemplate ? { instructTemplate } : {}),
    ...(raw.customHeaders && typeof raw.customHeaders === 'object' && !Array.isArray(raw.customHeaders) ? { customHeaders: raw.customHeaders } : {}),
    ...(raw.customBody && typeof raw.customBody === 'object' && !Array.isArray(raw.customBody) ? { customBody: raw.customBody } : {}),
    ...(raw.jsonSchema && typeof raw.jsonSchema === 'object' && !Array.isArray(raw.jsonSchema) && raw.jsonSchema.schema && typeof raw.jsonSchema.schema === 'object'
      ? { jsonSchema: raw.jsonSchema }
      : {}),
  };
};

export const buildAdvancedOpenAiSamplerBody = (
  gen: LlmGenerationOptions,
  baseUrl = '',
  macroCtx?: CustomRequestMacroContext,
  model?: string,
): Record<string, unknown> => {
  const effectiveModel = model || macroCtx?.model;
  const isClaude5Locked = isClaude5SamplingLockedModel(effectiveModel);
  const isOpenRouter = /openrouter\.ai/i.test(baseUrl);
  const openRouterProviderBlock: Record<string, unknown> = {};
  if (gen.openRouterProviders && gen.openRouterProviders.length > 0) {
    openRouterProviderBlock.order = gen.openRouterProviders;
  }
  if (gen.openRouterOnlyProviders && gen.openRouterOnlyProviders.length > 0) {
    openRouterProviderBlock.only = gen.openRouterOnlyProviders;
  }
  if (gen.openRouterIgnoreProviders && gen.openRouterIgnoreProviders.length > 0) {
    openRouterProviderBlock.ignore = gen.openRouterIgnoreProviders;
  }
  if (gen.openRouterQuantizations && gen.openRouterQuantizations.length > 0) {
    openRouterProviderBlock.quantizations = gen.openRouterQuantizations;
  }
  if (gen.openRouterSort) {
    openRouterProviderBlock.sort = gen.openRouterSort;
  }
  if (gen.openRouterDataCollection) {
    openRouterProviderBlock.data_collection = gen.openRouterDataCollection;
  }
  if (Object.keys(openRouterProviderBlock).length > 0 || gen.openRouterAllowFallbacks === false) {
    openRouterProviderBlock.allow_fallbacks = gen.openRouterAllowFallbacks !== false;
  }
  const openRouterReasoning: Record<string, unknown> = {};
  if (gen.reasoningEffort === 'none') {
    // Wave 74: OpenRouter 显式关闭推理必须发送 { enabled: false }，避免默认推理模型继续烧思考 token
    openRouterReasoning.enabled = false;
  } else if (typeof gen.thinkingBudget === 'number' && gen.thinkingBudget >= 1024) {
    // Wave 74: OpenRouter reasoning.max_tokens 与 reasoning.effort 严格互斥（同时发送返回 HTTP 400）
    openRouterReasoning.max_tokens = Math.min(32_768, Math.round(gen.thinkingBudget));
  } else if (gen.reasoningEffort) {
    openRouterReasoning.effort = gen.reasoningEffort;
  }
  const openRouterFallbackList = isOpenRouter && gen.openRouterFallbackModels && gen.openRouterFallbackModels.length > 0
    ? [...new Set([effectiveModel, ...gen.openRouterFallbackModels].filter((m): m is string => typeof m === 'string' && m.trim().length > 0))].slice(0, 6)
    : [];
  const openRouterExtras: Record<string, unknown> = isOpenRouter
    ? {
        ...(gen.openRouterMiddleOut === 'on' ? { transforms: ['middle-out'] } : gen.openRouterMiddleOut === 'off' ? { transforms: [] } : {}),
        ...(Object.keys(openRouterProviderBlock).length > 0 ? { provider: openRouterProviderBlock } : {}),
        ...(Object.keys(openRouterReasoning).length > 0 ? { reasoning: openRouterReasoning } : {}),
        ...(openRouterFallbackList.length > 1 ? { models: openRouterFallbackList } : {}),
      }
    : {};
  const isOfficialOpenAi = /(?:^|\/\/)(?:api\.)?openai\.com\b/i.test(baseUrl);
  const openAiPromptCacheExtras: Record<string, unknown> = isOfficialOpenAi && gen.enablePromptCache
    ? {
        ...(gen.promptCacheTtl === '1h' ? { prompt_cache_retention: '24h' } : {}),
        ...(gen.openAiPromptCacheKey ? { prompt_cache_key: gen.openAiPromptCacheKey } : {}),
      }
    : {};
  const isMistral = /(?:^|\/\/)(?:api\.)?mistral\.ai\b/i.test(baseUrl);
  const isDeepSeekOfficial = /(?:^|\/\/)api\.deepseek\.com\b/i.test(baseUrl);
  const isZhipuBigModel = /(?:^|\/\/)open\.bigmodel\.cn\b/i.test(baseUrl) && /glm-(?:4\.[5-9]|[5-9])/i.test(effectiveModel || '');
  const isMoonshotThinking = /(?:^|\/\/)api\.moonshot\.(?:cn|ai)\b/i.test(baseUrl) && /kimi-k2(?:\.5|-thinking)/i.test(effectiveModel || '');
  const isDashScopeQwenThinking = /(?:^|\/\/)dashscope(?:-[a-z]+)?\.aliyuncs\.com\b/i.test(baseUrl) && /qwen-?3|qwq/i.test(effectiveModel || '');
  const isSiliconFlow = /(?:^|\/\/)api\.siliconflow\.(?:cn|com)\b/i.test(baseUrl);
  const isVolcengineArkChat = /(?:^|\/\/)ark\.[^/]+\.(?:volces\.com|bytepluses\.com)\/api\/v3(?:\/|$)/i.test(baseUrl);
  const providerThinkingExtras: Record<string, unknown> = {};
  if ((isDeepSeekOfficial || isZhipuBigModel || isMoonshotThinking || isVolcengineArkChat) && gen.reasoningEffort) {
    providerThinkingExtras.thinking = { type: gen.reasoningEffort === 'none' ? 'disabled' : 'enabled' };
  } else if ((isDashScopeQwenThinking || isSiliconFlow) && gen.reasoningEffort) {
    providerThinkingExtras.enable_thinking = gen.reasoningEffort !== 'none';
    if (gen.reasoningEffort !== 'none' && typeof gen.thinkingBudget === 'number' && gen.thinkingBudget >= 1024) {
      providerThinkingExtras.thinking_budget = Math.min(32_768, Math.round(gen.thinkingBudget));
    }
  }
  const rawExpandedCustomBody = gen.customBody ? expandCustomRequestMacros(gen.customBody, macroCtx) : undefined;
  const expandedCustomBody = rawExpandedCustomBody && typeof rawExpandedCustomBody === 'object' && !Array.isArray(rawExpandedCustomBody)
    ? Object.fromEntries(
        Object.entries(rawExpandedCustomBody).filter(([k]) => !['model', 'messages', 'contents', 'prompt', 'input', 'stream'].includes(k)),
      )
    : undefined;
  const resolvedChatEffort = !isOpenRouter
    ? resolveOpenAiReasoningEffortForModel(baseUrl, effectiveModel, gen.reasoningEffort, false)
    : undefined;
  return mergeCustomBodyOverrides({
    ...openRouterExtras,
    ...openAiPromptCacheExtras,
    ...providerThinkingExtras,
    ...(resolvedChatEffort ? { reasoning_effort: resolvedChatEffort } : {}),
    ...(gen.verbosity && gen.verbosity !== 'auto' ? { verbosity: gen.verbosity } : {}),
  ...(!isClaude5Locked && typeof gen.topK === 'number' ? { top_k: gen.topK } : {}),
  ...(typeof gen.minP === 'number' ? { min_p: gen.minP } : {}),
  ...(typeof gen.repetitionPenalty === 'number' ? { repetition_penalty: gen.repetitionPenalty } : {}),
  ...(typeof gen.seed === 'number' ? (isMistral ? { random_seed: gen.seed } : { seed: gen.seed }) : {}),
  ...(!isMistral && gen.logitBias ? { logit_bias: gen.logitBias } : {}),
  ...(typeof gen.dryMultiplier === 'number' && gen.dryMultiplier > 0 ? {
    dry_multiplier: gen.dryMultiplier,
    ...(typeof gen.dryBase === 'number' ? { dry_base: gen.dryBase } : {}),
    ...(typeof gen.dryAllowedLength === 'number' ? { dry_allowed_length: gen.dryAllowedLength } : {}),
    ...(typeof gen.dryPenaltyLastN === 'number' && gen.dryPenaltyLastN > 0 ? { dry_penalty_last_n: gen.dryPenaltyLastN } : {}),
    ...(gen.drySequenceBreakers ? {
      dry_sequence_breakers: (() => {
        try {
          const parsed = JSON.parse(gen.drySequenceBreakers);
          if (Array.isArray(parsed)) return parsed.map(String).slice(0, 16);
        } catch {}
        return gen.drySequenceBreakers.split(/[,，]+/).map((s) => s.trim()).filter(Boolean).slice(0, 16);
      })(),
    } : {}),
  } : {}),
  ...(typeof gen.xtcProbability === 'number' && gen.xtcProbability > 0 ? {
    xtc_probability: gen.xtcProbability,
    ...(typeof gen.xtcThreshold === 'number' ? { xtc_threshold: gen.xtcThreshold } : {}),
  } : {}),
  ...(typeof gen.adaptiveTarget === 'number' && gen.adaptiveTarget > 0 && gen.adaptiveTarget < 1 ? {
    adaptive_target: gen.adaptiveTarget,
    ...(typeof gen.adaptiveDecay === 'number' ? { adaptive_decay: gen.adaptiveDecay } : {}),
  } : {}),
  ...(typeof gen.topNSigma === 'number' && gen.topNSigma > 0 ? { top_n_sigma: gen.topNSigma } : {}),
  ...(typeof gen.typicalP === 'number' && gen.typicalP > 0 && gen.typicalP < 1 ? { typical_p: gen.typicalP } : {}),
  ...(typeof gen.topA === 'number' && gen.topA > 0 ? { top_a: gen.topA } : {}),
  ...(typeof gen.tfsZ === 'number' && gen.tfsZ > 0 && gen.tfsZ < 1 ? { tfs_z: gen.tfsZ } : {}),
  ...(typeof gen.smoothingFactor === 'number' && gen.smoothingFactor > 0 ? { smoothing_factor: gen.smoothingFactor } : {}),
  ...(gen.mirostatMode === 1 || gen.mirostatMode === 2 ? {
    mirostat_mode: gen.mirostatMode,
    ...(typeof gen.mirostatTau === 'number' ? { mirostat_tau: gen.mirostatTau } : {}),
    ...(typeof gen.mirostatEta === 'number' ? { mirostat_eta: gen.mirostatEta } : {}),
  } : {}),
  ...(gen.banEosToken === true ? { ban_eos_token: true } : {}),
  ...(gen.dynamicTemperature ? {
    dynamic_temperature: true,
    ...(typeof gen.minTemp === 'number' ? { min_temp: gen.minTemp } : {}),
    ...(typeof gen.maxTemp === 'number' ? { max_temp: gen.maxTemp } : {}),
  } : {}),
  ...(typeof gen.cfgScale === 'number' && gen.cfgScale > 1 ? {
    guidance_scale: gen.cfgScale,
    ...(gen.negativePrompt ? { negative_prompt: gen.negativePrompt } : {}),
  } : {}),
  }, expandedCustomBody);
};

const extractSafeCustomBodyOverrides = (
  customBody: Record<string, unknown> | undefined,
  macroCtx?: CustomRequestMacroContext,
): Record<string, unknown> | undefined => {
  if (!customBody) return undefined;
  const raw = expandCustomRequestMacros(customBody, macroCtx);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw).filter(([k]) => !['model', 'messages', 'contents', 'prompt', 'input', 'stream'].includes(k));
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

const sanitizeOpenAiWireMessages = (messages: any[]): any[] => (
  messages.map((msg) => {
    if (!msg || typeof msg !== 'object') return msg;
    if (!('cacheControl' in msg) && !('_anthropicThinkingBlocks' in msg)) return msg;
    const { cacheControl: _cc, _anthropicThinkingBlocks: _atb, ...clean } = msg;
    return clean;
  })
);

interface CompatibleAssistantMessage {
  content: string | null;
  raw_content?: string;
  tool_calls?: unknown[];
  reasoning_content?: string;
  reasoning_details?: unknown[];
  responses_output?: unknown[];
  usage?: LlmUsageStats;
  logprobs?: LlmTokenLogprob[];
  citations?: LlmWebCitation[];
  inlineImages?: string[];
}

export const normalizeLlmRequestTemperature = (
  model: unknown,
  value: unknown,
  reasoningEffort?: LlmReasoningEffort,
): number => {
  const parsed = Number(value);
  const temperature = Number.isFinite(parsed) ? parsed : 0.7;
  const modelId = String(model || '').trim();
  if (/^(?:moonshot\/)?kimi-k2\.5(?:$|[-_.])/i.test(modelId)) {
    return reasoningEffort === 'none' ? 0.6 : 1.0;
  }
  if (/^minimax-m3(?:$|[-_.])/i.test(modelId)) {
    return Math.max(0.01, Math.min(1, temperature));
  }
  if (/^glm-5\.3(?:$|[-_.])/i.test(modelId)) {
    return Math.max(0, Math.min(1, temperature));
  }
  return Math.max(0, Math.min(2, temperature));
};

/** 流式工具分片没带 index 时，沿用上一个工具，避免并行调用被并进第 0 个。 */
export const nextToolCallIndex = (raw: unknown, last: number): number | null => {
  if (raw === undefined || raw === null) return last;
  const index = Number(raw);
  if (!Number.isInteger(index) || index < 0 || index >= 5) return null;
  return index;
};

export const isMultimodalUnsupportedError = (err: any): boolean => {
  if (!err) return false;
  const msg = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);
  if (
    msg.includes('rate limit')
    || msg.includes('rate_limit')
    || msg.includes('quota')
    || msg.includes('context length')
    || msg.includes('context_length')
    || msg.includes('maximum context')
    || msg.includes('model_not_found')
    || msg.includes('model not found')
    || msg.includes('unauthorized')
    || msg.includes('invalid_api_key')
    || msg.includes('authentication')
    || status === 401
    || status === 403
    || status === 429
    || /\b(?:401|403|429)\b/.test(msg)
  ) {
    return false;
  }
  if (
    msg.includes('image') ||
    msg.includes('vision') ||
    msg.includes('multimodal') ||
    msg.includes('image_url') ||
    msg.includes('must be a string') ||
    msg.includes('must be string') ||
    msg.includes('expected a string') ||
    msg.includes('type array') ||
    status === 400 ||
    status === 422 ||
    /\b(?:400|422)\b/.test(msg)
  ) {
    return true;
  }
  return false;
};

export const hasImageParts = (messages: any[]): boolean => {
  return messages.some((msg) => {
    if (Array.isArray(msg?.content)) {
      return msg.content.some((part: any) => part?.type === 'image_url' || part?.image_url || part?.type === 'input_audio');
    }
    return false;
  });
};

export const degradeApiMessagesToText = (messages: any[]): void => {
  for (const msg of messages) {
    if (Array.isArray(msg?.content)) {
      const textParts: string[] = [];
      let hadImage = false;
      let hadAudio = false;
      for (const part of msg.content) {
        if (part?.type === 'text' && typeof part.text === 'string') {
          textParts.push(part.text);
        } else if (part?.type === 'image_url' || part?.image_url) {
          hadImage = true;
        } else if (part?.type === 'input_audio') {
          hadAudio = true;
        }
      }
      let baseText = textParts.join('\n').trim();
      if (hadImage) {
        baseText = baseText
          ? `${baseText}\n（[系统提示] 当前使用的模型不支持直接识别图片，本次已自动降级为纯文本交互）`
          : '（[系统提示] 用户发送了一张图片，但当前模型不支持图片识别，请告知用户并以文本继续对话）';
      }
      if (hadAudio) {
        baseText = baseText
          ? `${baseText}\n（[系统提示] 当前使用的模型不支持直接识别音频附件，本次已自动降级为纯文本交互）`
          : '（[系统提示] 用户发送了一段音频，但当前模型不支持直接音频理解，请告知用户并以文本继续对话）';
      }
      msg.content = baseText;
    }
  }
};

const normalizeReasoningDetails = (value: unknown): unknown[] | undefined => {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  try {
    const serialized = JSON.stringify(value.slice(0, 20));
    if (serialized.length > 500_000) return undefined;
    return JSON.parse(serialized);
  } catch {
    return undefined;
  }
};

export const buildAssistantToolHistoryMessage = (
  message: CompatibleAssistantMessage,
  calls: NormalizedLlmToolCall[],
): Record<string, unknown> => {
  const historyMessage: Record<string, unknown> = {
    role: 'assistant',
    content: typeof message.content === 'string' ? message.content.slice(0, 500_000) : null,
    tool_calls: calls.map((call) => ({
      id: call.id,
      type: 'function',
      function: { name: call.name, arguments: call.argumentsJson || '{}' },
    })),
  };
  if (typeof message.reasoning_content === 'string' && message.reasoning_content) {
    historyMessage.reasoning_content = message.reasoning_content.slice(0, 500_000);
  }
  const reasoningDetails = normalizeReasoningDetails(message.reasoning_details);
  if (reasoningDetails) historyMessage.reasoning_details = reasoningDetails;
  if (Array.isArray(message.responses_output) && message.responses_output.length > 0) {
    // Kept only in local request history. The Responses adapter replays these
    // provider-native items so reasoning and function calls remain valid.
    historyMessage.__responses_output = message.responses_output;
  }
  return historyMessage;
};

const toResponsesTools = (tools: Array<Record<string, unknown>>): Record<string, unknown>[] => {
  const out: Record<string, unknown>[] = [];
  for (const tool of tools as any[]) {
    const fn = tool?.function;
    if (!fn || typeof fn.name !== 'string') continue;
    out.push({
      type: 'function',
      name: fn.name,
      description: typeof fn.description === 'string' ? fn.description : '',
      parameters: fn.parameters && typeof fn.parameters === 'object' ? fn.parameters : { type: 'object', properties: {} },
    });
  }
  return out;
};

export const convertChatMessagesToResponsesInput = (messages: any[]): Record<string, unknown>[] => {
  const input: Record<string, unknown>[] = [];
  for (const message of messages) {
    if (!message || typeof message !== 'object') continue;
    if (message.role === 'assistant' && Array.isArray(message.__responses_output)) {
      for (const item of message.__responses_output) {
        if (item && typeof item === 'object' && !Array.isArray(item)) input.push(item);
      }
      continue;
    }
    if (message.role === 'tool') {
      input.push({
        type: 'function_call_output',
        call_id: String(message.tool_call_id || '').slice(0, 200),
        output: String(message.content || '').slice(0, 500_000),
      });
      continue;
    }
    if (message.role === 'assistant' && Array.isArray(message.tool_calls)) {
      if (typeof message.content === 'string' && message.content) {
        input.push({ role: 'assistant', content: message.content.slice(0, 500_000) });
      }
      for (const call of message.tool_calls.slice(0, 20)) {
        const fn = call?.function;
        if (!fn || typeof fn.name !== 'string') continue;
        input.push({
          type: 'function_call',
          call_id: String(call.id || '').slice(0, 200),
          name: fn.name.slice(0, 100),
          arguments: typeof fn.arguments === 'string' ? fn.arguments.slice(0, 20_000) : '{}',
        });
      }
      continue;
    }
    if (['system', 'developer', 'user', 'assistant'].includes(message.role)) {
      if (Array.isArray(message.content)) {
        const textPartType = message.role === 'assistant' ? 'output_text' : 'input_text';
        const parts: Array<Record<string, unknown>> = [];
        for (const part of message.content) {
          if (part && typeof part.text === 'string' && part.text) {
            parts.push({ type: textPartType, text: part.text.slice(0, 500_000) });
          } else if (part?.type === 'image_url' || part?.image_url) {
            const url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url;
            if (typeof url === 'string' && url) parts.push({ type: 'input_image', image_url: url.slice(0, 2_000_000) });
          } else if (part?.type === 'file' && typeof part?.file?.file_data === 'string' && part.file.file_data) {
            parts.push({
              type: 'input_file',
              filename: typeof part.file.filename === 'string' && part.file.filename ? part.file.filename.slice(0, 120) : 'document.pdf',
              file_data: part.file.file_data.slice(0, 10_000_000),
            });
          } else if (part?.type === 'input_audio' && part?.input_audio?.data) {
            parts.push({
              type: 'input_audio',
              input_audio: {
                data: String(part.input_audio.data).slice(0, 10_000_000),
                format: typeof part.input_audio.format === 'string' ? part.input_audio.format : 'mp3',
              },
            });
          }
        }
        const text = parts.filter((part) => part.type === textPartType).map((part) => String(part.text || '')).join('\n');
        input.push(parts.some((part) => part.type !== textPartType)
          ? { role: message.role, content: parts }
          : { role: message.role, content: text.slice(0, 500_000) });
      } else {
        input.push({
          role: message.role,
          content: typeof message.content === 'string' ? message.content.slice(0, 500_000) : '',
        });
      }
    }
  }
  return input;
};

export const normalizeOpenAIResponsesMessage = (response: any): CompatibleAssistantMessage => {
  const output = Array.isArray(response?.output) ? response.output : [];
  let content = '';
  const reasoningParts: string[] = [];
  const toolCalls: Record<string, unknown>[] = [];
  const citations: LlmWebCitation[] = [];
  const seenCitationUrls = new Set<string>();
  const inlineImages: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'reasoning') {
      if (Array.isArray(item.summary)) {
        for (const s of item.summary) {
          if (typeof s?.text === 'string' && s.text.trim()) reasoningParts.push(s.text.trim());
        }
      }
      if (Array.isArray(item.content)) {
        for (const c of item.content) {
          if (typeof c?.text === 'string' && c.text.trim()) reasoningParts.push(c.text.trim());
        }
      }
      if (typeof item.text === 'string' && item.text.trim()) {
        reasoningParts.push(item.text.trim());
      }
    }
    if (item.type === 'image_generation_call' && typeof item.result === 'string' && item.result.trim()) {
      const b64 = item.result.trim();
      inlineImages.push(b64.startsWith('data:image/') ? b64 : `data:image/png;base64,${b64}`);
    }
    if (item.type === 'message' && Array.isArray(item.content)) {
      for (const part of item.content) {
        if ((part?.type === 'output_text' || part?.type === 'text') && typeof part.text === 'string') {
          content += part.text;
          if (Array.isArray(part.annotations)) {
            for (const ann of part.annotations) {
              const url = typeof ann?.url === 'string' ? ann.url.trim() : '';
              if (!url || !/^https?:\/\//i.test(url) || seenCitationUrls.has(url)) continue;
              seenCitationUrls.add(url);
              citations.push({
                title: typeof ann?.title === 'string' && ann.title.trim() ? ann.title.trim().slice(0, 160) : url.slice(0, 120),
                url: url.slice(0, 500),
              });
            }
          }
        }
      }
    }
    if (item.type === 'function_call' && typeof item.name === 'string') {
      toolCalls.push({
        id: String(item.call_id || item.id || `tool-${toolCalls.length}`).slice(0, 200),
        type: 'function',
        function: {
          name: item.name.slice(0, 100),
          arguments: typeof item.arguments === 'string' ? item.arguments.slice(0, 20_000) : '{}',
        },
      });
    }
  }
  if (!content && typeof response?.output_text === 'string') content = response.output_text;
  const reasoningContent = reasoningParts.join('\n\n').trim();
  return {
    content,
    ...(reasoningContent ? { reasoning_content: reasoningContent } : {}),
    ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
    ...(citations.length > 0 ? { citations } : {}),
    ...(inlineImages.length > 0 ? { inlineImages } : {}),
    ...(output.length > 0 ? { responses_output: output } : {}),
  };
};

export interface LlmModelProbeResult {
  ok: boolean;
  latencyMs: number;
  message: string;
}

export const probeVolcenginePlanModel = async (
  config: Pick<LLMConfig, 'baseUrl' | 'apiKey' | 'model'>,
  signal?: AbortSignal,
): Promise<LlmModelProbeResult> => {
  const startedAt = performance.now();
  const rawUrl = parseApiBaseUrl(config.baseUrl);
  if (!rawUrl || !isVolcengineArkPlanApiBaseUrl(rawUrl)) {
    return { ok: false, latencyMs: 0, message: '必须使用火山方舟 Plan 地址 /api/plan/v3' };
  }
  const cleanApiKey = sanitizeApiKeyForHeader(config.apiKey);
  if (!cleanApiKey) return { ok: false, latencyMs: 0, message: '尚未配置 Agent Plan API Key' };
  const model = config.model.trim();
  if (!model) return { ok: false, latencyMs: 0, message: '模型名称为空' };

  try {
    const { response, text } = await fetchTextWithTimeout(
      `${rawUrl}/responses`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cleanApiKey}`,
        },
        body: JSON.stringify({
          model,
          input: [{ role: 'user', content: '仅回复 OK' }],
          // Reasoning models can consume the first tokens internally before
          // emitting the requested text, so a tiny cap creates false failures.
          max_output_tokens: 512,
        }),
        signal,
      },
      { timeoutMs: 60_000, maxBytes: 1_000_000, timeoutMessage: `${model} 检测超过 60 秒` },
    );
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {}
    if (!response.ok) {
      const detail = parsed?.error?.message || parsed?.message || text || `HTTP ${response.status}`;
      return { ok: false, latencyMs, message: `HTTP ${response.status}: ${String(detail).slice(0, 300)}` };
    }
    const normalized = normalizeOpenAIResponsesMessage(parsed);
    if (!normalized.content?.trim()) {
      const status = typeof parsed?.status === 'string' ? parsed.status : '响应无文本';
      return { ok: false, latencyMs, message: status === 'incomplete' ? '输出额度不足或响应未完成' : status };
    }
    return { ok: true, latencyMs, message: normalized.content.trim().slice(0, 80) };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    return {
      ok: false,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      message: error instanceof Error ? error.message.slice(0, 300) : '未知网络错误',
    };
  }
};

export const mergeLlmReplySegments = (current: string, incoming: string): string => {
  const previous = typeof current === 'string' ? current.trim() : '';
  const next = typeof incoming === 'string' ? incoming.trim() : '';
  if (!previous) return deduplicateRepetitiveText(next);
  if (!next) return deduplicateRepetitiveText(previous);
  if (previous === next || previous.includes(next)) return deduplicateRepetitiveText(previous);
  if (next.includes(previous)) return deduplicateRepetitiveText(next);

  // Some providers repeat the end of the pre-tool reply after a tool result.
  const maximumOverlap = Math.min(previous.length, next.length);
  for (let overlap = maximumOverlap; overlap >= 4; overlap -= 1) {
    if (previous.slice(-overlap) === next.slice(0, overlap)) {
      return deduplicateRepetitiveText(`${previous}${next.slice(overlap)}`);
    }
  }
  return deduplicateRepetitiveText(`${previous}\n\n${next}`);
};

export const normalizeLlmToolCalls = (
  value: unknown,
  maxCalls: number = 5,
): { calls: NormalizedLlmToolCall[]; exceeded: boolean } => {
  if (!Array.isArray(value)) return { calls: [], exceeded: false };
  const safeMax = Math.max(0, Math.min(20, Math.floor(maxCalls)));
  const usedIds = new Set<string>();
  const calls: NormalizedLlmToolCall[] = [];
  for (let index = 0; index < Math.min(value.length, safeMax); index++) {
    const item = value[index];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const fn = (item as Record<string, unknown>).function;
    if (!fn || typeof fn !== 'object' || Array.isArray(fn)) continue;
    const rawName = (fn as Record<string, unknown>).name;
    if (typeof rawName !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(rawName)) continue;
    const rawId = (item as Record<string, unknown>).id;
    let id = typeof rawId === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(rawId)
      ? rawId
      : `tool-${index}`;
    if (usedIds.has(id)) id = `tool-${index}-${calls.length}`;
    usedIds.add(id);
    const rawArguments = (fn as Record<string, unknown>).arguments;
    calls.push({
      id,
      name: rawName,
      argumentsJson: typeof rawArguments === 'string' && rawArguments.length <= 20_000
        ? rawArguments
        : null,
    });
  }
  return { calls, exceeded: value.length > safeMax };
};

export class LLMClient {
  private config: LLMConfig;
  private deviceManager: DeviceManager;
  private hardwareToolsEnabled: boolean;
  private authorizeHardwareTool?: (name: string, args: Record<string, unknown>) => boolean;
  private onHardwareToolResult?: (entry: ToolActionLog) => void;
  private generation: LlmGenerationOptions;
  private assistantPrefill?: string;
  private hiddenOutputTags: string[];

  constructor(
    config: LLMConfig,
    options: {
      hardwareToolsEnabled?: boolean;
      authorizeHardwareTool?: (name: string, args: Record<string, unknown>) => boolean;
      onHardwareToolResult?: (entry: ToolActionLog) => void;
      generation?: Partial<LlmGenerationOptions>;
      assistantPrefill?: string;
      hiddenOutputTags?: string[];
    } = {},
  ) {
    this.config = normalizeLlmConfig(config);
    this.deviceManager = DeviceManager.getInstance();
    this.hardwareToolsEnabled = options.hardwareToolsEnabled ?? true;
    this.authorizeHardwareTool = options.authorizeHardwareTool;
    this.onHardwareToolResult = options.onHardwareToolResult;
    this.generation = normalizeLlmGenerationOptions(options.generation);
    this.assistantPrefill = typeof options.assistantPrefill === 'string' && options.assistantPrefill.trim()
      ? options.assistantPrefill
      : undefined;
    this.hiddenOutputTags = Array.isArray(options.hiddenOutputTags) ? options.hiddenOutputTags : [];
  }

  updateConfig(config: Partial<LLMConfig>) {
    this.config = normalizeLlmConfig(config, this.config);
  }

  setHardwareToolsEnabled(enabled: boolean) {
    this.hardwareToolsEnabled = enabled === true;
  }

  /**
   * 发送聊天请求并处理 Function Calling 循环
   */
  async sendMessage(
    history: ChatMessage[],
    customPersonas: AIPersona[] = [],
    customSystemPrompt?: string,
    signal?: AbortSignal,
    onTextDelta?: (fullText: string) => void,
    runtimeOptions?: LlmSendRuntimeOptions,
  ): Promise<{
    reply: string;
    rawReply: string;
    toolLogs: ToolActionLog[];
    thinking?: string;
    reasoningDetails?: unknown[];
    anthropicThinkingBlocks?: Array<Record<string, unknown>>;
    usage?: LlmUsageStats;
    citations?: LlmWebCitation[];
    logprobs?: LlmTokenLogprob[];
    inlineImages?: string[];
  }> {
    if (!this.config.apiKey && !isLocalApiBaseUrl(this.config.baseUrl) && !parseLocalNetworkApiBaseUrl(this.config.baseUrl)) {
      throw new Error('请先在【设置】页面配置 AI 模型的 API Key。');
    }
    const requestStartedAt = performance.now();

    const effectivePrefill = runtimeOptions?.assistantPrefill !== undefined
      ? (runtimeOptions.assistantPrefill.trim() ? runtimeOptions.assistantPrefill : undefined)
      : this.assistantPrefill;
    const effectiveHiddenTags = runtimeOptions?.hiddenOutputTags !== undefined
      ? runtimeOptions.hiddenOutputTags
      : this.hiddenOutputTags;
    const effectiveStop = runtimeOptions?.stop !== undefined
      ? normalizeStopStrings(runtimeOptions.stop)
      : (this.generation.stop ?? []);
    const effectiveHistoryLimit = typeof runtimeOptions?.historyMessages === 'number' && Number.isFinite(runtimeOptions.historyMessages)
      ? Math.min(2_000, Math.max(1, Math.round(runtimeOptions.historyMessages)))
      : this.generation.historyMessages;

    const useCustomPromptDirectly = (this.config.selectedPersonaId === 'custom' || runtimeOptions?.forceCustomSystemPrompt === true)
      && typeof customSystemPrompt === 'string';
    const systemPrompt = useCustomPromptDirectly
      ? customSystemPrompt
      : getPersonaPrompt(this.config.selectedPersonaId, customPersonas, customSystemPrompt);
    const deviceState = this.deviceManager.getState();

    // 只有明确开启硬件联动的会话才能看到设备状态与工具。
    // Wave 54: 将静态硬件说明与易变的实时设备状态分离，静态说明留在 system 首部，易变遥测注入到 @D1 保护 Prompt KV 前缀缓存。
    const hardwareContext = this.hardwareToolsEnabled
      ? `

【附加硬件联动能力】
这是附加到当前角色卡上的后台能力，不是新的人格、文风或剧情模式。角色卡、既有对话语气与用户当前话题始终优先。
- 先像未开启硬件联动时一样，生成完整、自然且符合人设的角色回复；不得用设备播报、控制说明或固定调教话术替代原回复。
- 仅在当前对话确实需要时调用工具，不要求每轮提及硬件，也不要为了调用工具改变语气、篇幅或剧情方向。
- 工具调用前已经说出的角色台词属于本轮正式回复。工具返回后不要重写或复述，只在剧情自然需要时追加一句简短后续。`
      : `

【纯文字模式】
本次会话未获得硬件权限。不得声称已经读取、控制或改变任何真实设备，也不得输出伪造的工具调用结果。`;
    const liveHardwareStateBlock = this.hardwareToolsEnabled
      ? `【当前设备状态】
- 连接模式: ${deviceState.connectionMode} (状态: ${deviceState.connectionStatus})
- 电击器 EMS: 通道A=${deviceState.ems.strengthA}/200, 通道B=${deviceState.ems.strengthB}/200, 活跃波形=${deviceState.ems.activeWaveA || '无'}
- 飞机杯/跳蛋 马达: A(主抽插)=${deviceState.toy.motorA}/20, B(吮吸)=${deviceState.toy.motorB}/20, C(旋转)=${deviceState.toy.motorC}/20, 活跃模式=${deviceState.toy.activePattern || '手动'}
- 智能灌肠机: 蠕动泵=${deviceState.enema.peristalticState === 1 ? '注水' : deviceState.enema.peristalticState === 2 ? '抽水' : '停止'}, 抽水泵=${deviceState.enema.waterPumpState === 1 ? '开启' : '关闭'}, 压力A=${deviceState.enema.pressureA}, 压力B=${deviceState.enema.pressureB}, 电量=${deviceState.enema.battery}%`
      : '';
    const systemContext = `${systemPrompt}${hardwareContext}`;

    // 格式化 OpenAI 消息数组
    const historySlice = history.slice(-effectiveHistoryLimit);
    const foldPureTextIntoSingleUser = Boolean(
      runtimeOptions?.singleUserMode
      && !this.hardwareToolsEnabled
      && !systemPrompt.trim()
      && historySlice.length > 0
      && historySlice[0]?.role === 'user',
    );
    const apiMessages: any[] = foldPureTextIntoSingleUser
      ? []
      : [{ role: 'system', content: systemContext }];

    // 找到当前请求切片中最后一条真实用户消息的索引（跳过破甲在 @D0 注入的纯文本 user 条目，防止 postProcessing='none' 时把用户刚发的图片当历史丢弃）
    let lastUserIndex = -1;
    for (let i = historySlice.length - 1; i >= 0; i--) {
      if (historySlice[i]?.role === 'user' && !/^jb_(?:ic|il|bs|as)_/.test(String(historySlice[i]?.id || ''))) {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex < 0) {
      for (let i = historySlice.length - 1; i >= 0; i--) {
        if (historySlice[i]?.role === 'user') {
          lastUserIndex = i;
          break;
        }
      }
    }

    for (let index = 0; index < historySlice.length; index++) {
      const msg = historySlice[index];
      // Wave 54: 实时设备状态在最新一轮用户消息前（@D1）动态注入，避免污染 system 首部 KV 缓存
      if (liveHardwareStateBlock && index === lastUserIndex) {
        apiMessages.push({ role: 'system', content: liveHardwareStateBlock });
      }
      const prefixHardwareNote = foldPureTextIntoSingleUser && index === 0
        ? `${hardwareContext.trim()}\n\n`
        : '';
      const rawMsgName = typeof (msg as any).name === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test((msg as any).name.trim())
        ? (msg as any).name.trim()
        : undefined;
      if (msg.role === 'user') {
        // 关键防护：仅最新一轮用户发言附带图片/音频；历史轮次均转为纯文本，彻底杜绝非多模态模型被历史媒体持续报错卡死
        const isLatestUserTurn = index === lastUserIndex;
        const msgImages = isLatestUserTurn && Array.isArray((msg as any).images)
          ? ((msg as any).images as unknown[]).filter((img): img is string => typeof img === 'string' && (img.startsWith('data:image/') || /^https?:\/\//i.test(img))).slice(0, 3)
          : [];
        const msgAudios = isLatestUserTurn && Array.isArray((msg as any).audios)
          ? ((msg as any).audios as Array<{ dataUrl?: string; mimeType?: string; format?: string; name?: string }>)
              .filter((a) => typeof a?.dataUrl === 'string' && /^data:audio\/[a-z0-9.+-]+;base64,/i.test(a.dataUrl))
              .slice(0, 2)
          : [];
        if (msgImages.length > 0 || msgAudios.length > 0) {
          const rawText = String(msg.content ?? '').trim();
          const defaultPrompt = msgAudios.length > 0 && msgImages.length === 0
            ? '（请倾听附带的音频并结合剧情作出自然回应）'
            : '（请查看附带的媒体内容并结合剧情作出回应）';
          const contentParts: any[] = [
            { type: 'text', text: `${prefixHardwareNote}${rawText || defaultPrompt}`.slice(0, 200_000) },
          ];
          for (const imgUrl of msgImages) {
            const imgDetail = this.generation.requestImageResolution && this.generation.requestImageResolution !== 'auto'
              ? this.generation.requestImageResolution
              : undefined;
            contentParts.push({
              type: 'image_url',
              image_url: { url: imgUrl, ...(imgDetail ? { detail: imgDetail } : {}) },
            });
          }
          for (const aud of msgAudios) {
            const m = aud.dataUrl!.match(/^data:(audio\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i);
            if (!m) continue;
            const mimeType = m[1].toLowerCase();
            const base64Data = m[2].replace(/\s+/g, '');
            const format = aud.format || (mimeType.includes('wav') ? 'wav' : 'mp3');
            contentParts.push({
              type: 'input_audio',
              input_audio: { data: base64Data, format },
              _mimeType: mimeType,
            });
          }
          apiMessages.push({
            role: 'user',
            ...(rawMsgName ? { name: rawMsgName } : {}),
            ...(msg.cacheControl === true ? { cacheControl: true } : {}),
            content: contentParts,
          });
        } else {
          apiMessages.push({
            role: 'user',
            ...(rawMsgName ? { name: rawMsgName } : {}),
            ...(msg.cacheControl === true ? { cacheControl: true } : {}),
            content: `${prefixHardwareNote}${String(msg.content)}`.slice(0, 200_000),
          });
        }
      } else if (msg.role === 'assistant') {
        // Wave 71: DeepSeek 官方 deepseek-reasoner 跨轮历史消息携带 reasoning_content 会触发 HTTP 400
        const stripCrossTurnReasoning = /(?:^|\/\/)api\.deepseek\.com\b/i.test(this.config.baseUrl || '')
          && /deepseek-reasoner/i.test(this.config.model || '');
        const prevReasoningContent = !stripCrossTurnReasoning && typeof (msg as any).reasoningContent === 'string' && (msg as any).reasoningContent.trim()
          ? String((msg as any).reasoningContent).slice(0, 500_000)
          : undefined;
        const prevReasoningDetails = normalizeReasoningDetails((msg as any).reasoningDetails);
        const prevAnthropicThinkingBlocks = Array.isArray((msg as any).anthropicThinkingBlocks) && (msg as any).anthropicThinkingBlocks.length > 0
          ? (msg as any).anthropicThinkingBlocks
          : undefined;
        apiMessages.push({
          role: 'assistant',
          ...(rawMsgName ? { name: rawMsgName } : {}),
          ...(msg.cacheControl === true ? { cacheControl: true } : {}),
          ...(prevReasoningContent ? { reasoning_content: prevReasoningContent } : {}),
          ...(prevReasoningDetails ? { reasoning_details: prevReasoningDetails } : {}),
          ...(prevAnthropicThinkingBlocks ? { _anthropicThinkingBlocks: prevAnthropicThinkingBlocks } : {}),
          content: String(msg.content).slice(0, 200_000),
        });
      } else if (msg.role === 'system') {
        apiMessages.push({
          role: 'system',
          ...(msg.cacheControl === true ? { cacheControl: true } : {}),
          content: String(msg.content).slice(0, 80_000),
        });
      }
    }
    if (liveHardwareStateBlock && lastUserIndex < 0) {
      apiMessages.push({ role: 'system', content: liveHardwareStateBlock });
    }

    const toolLogs: ToolActionLog[] = [];
    const effectiveMacroCtx: CustomRequestMacroContext = {
      ...(runtimeOptions?.requestMacroContext || {}),
      model: runtimeOptions?.requestMacroContext?.model || this.config.model,
    };
    const expandedCustomHeaders = expandCustomRequestHeaders(this.generation.customHeaders, effectiveMacroCtx);
    const expandedCustomBody = this.generation.customBody
      ? (expandCustomRequestMacros(this.generation.customBody, effectiveMacroCtx) as Record<string, unknown>)
      : undefined;
    const activeProtocol: LlmApiProtocol = this.generation.protocol || 'openai';
    if (activeProtocol === 'text_completion' && (this.hardwareToolsEnabled || runtimeOptions?.customTools?.length)) {
      throw new Error('文本补全协议不支持工具调用，请关闭工具调用后重试');
    }
    const isKoboldRoute = activeProtocol === 'text_completion' && isKoboldNativeEndpoint(this.config.baseUrl);
    if (activeProtocol === 'anthropic' || activeProtocol === 'gemini' || isKoboldRoute) {
      const rawBaseUrl = parseCustomModelApiBaseUrl(this.config.baseUrl);
      if (!rawBaseUrl) throw new Error('API 地址无效：只支持 http 或 https，且不能包含账号密码、查询串或片段');
      const isAnthropicThinkingActive = activeProtocol === 'anthropic' && (
        (typeof this.generation.thinkingBudget === 'number' && this.generation.thinkingBudget >= 1024)
        || (/claude-(?:opus-4-[67]|sonnet-4-6|opus-5|sonnet-5|fable)/i.test(this.config.model || '')
          && Boolean(this.generation.reasoningEffort && this.generation.reasoningEffort !== 'none'))
      );
      const nativeStripPrefill = isAnthropicThinkingActive ? undefined : effectivePrefill;
      const hardwareToolNames = new Set(LLM_TOOLS.map((t) => t.function.name));
      const safeCustomTools = (runtimeOptions?.customTools || []).filter(
        (t) => !(this.hardwareToolsEnabled && hardwareToolNames.has(String((t as any)?.function?.name || ''))),
      );
      const nativeCustomToolNames = new Set(safeCustomTools.map((t) => String((t as any)?.function?.name || '')));
      const nativeCombinedTools = isKoboldRoute
        ? []
        : [
            ...(this.hardwareToolsEnabled ? LLM_TOOLS : []),
            ...safeCustomTools,
          ];
      let aiSafetyStopTriggered = false;
      let preservedNativeReply = '';
      let preservedNativeRaw = '';
      let mergedThinking = '';
      let latestAnthropicThinkingBlocks: Array<Record<string, unknown>> | undefined;
      let latestUsage: LlmUsageStats | undefined;
      const collectedCitations: LlmWebCitation[] = [];
      const seenCitationUrls = new Set<string>();
      const collectedInlineImages: string[] = [];

      const maxNativeLoops = nativeCombinedTools.length > 0
        ? Math.min(10, Math.max(1, Math.round(runtimeOptions?.maxToolIterations ?? 5)))
        : 1;
      for (let loop = 0; loop < maxNativeLoops; loop += 1) {
        if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
        const roundStripPrefill = loop === 0 ? nativeStripPrefill : undefined;
        let nativePartial = '';
        const nativeParams = {
          baseUrl: rawBaseUrl,
          apiKey: this.config.apiKey,
          model: this.config.model,
          messages: apiMessages,
          temperature: normalizeLlmRequestTemperature(this.config.model, this.config.temperature),
          topP: this.generation.topP,
          topK: this.generation.topK,
          frequencyPenalty: this.generation.frequencyPenalty,
          presencePenalty: this.generation.presencePenalty,
          seed: this.generation.seed,
          maxTokens: this.generation.maxTokens,
          stop: effectiveStop,
          reasoningEffort: this.generation.reasoningEffort,
          thinkingBudget: this.generation.thinkingBudget,
          enablePromptCache: this.generation.enablePromptCache,
          promptCacheTtl: this.generation.promptCacheTtl,
      cachingAtDepth: this.generation.cachingAtDepth,
          enableWebSearch: this.generation.enableWebSearch,
          enableGeminiUrlContext: this.generation.enableGeminiUrlContext,
          geminiMediaResolution: this.generation.geminiMediaResolution,
          requestInlineImages: this.generation.requestInlineImages,
          requestImageAspectRatio: this.generation.requestImageAspectRatio,
          jsonSchema: runtimeOptions?.jsonSchema || this.generation.jsonSchema,
          excludeBodyParams: this.generation.excludeBodyParams,
          customHeaders: expandedCustomHeaders,
          customBody: expandedCustomBody,
          ...(nativeCombinedTools.length > 0 ? { tools: nativeCombinedTools as any } : {}),
          signal,
          onTextDelta: onTextDelta
            ? (fullText: string) => {
                nativePartial = stripCustomHiddenTags(fullText, effectiveHiddenTags, true, roundStripPrefill);
                onTextDelta(mergeLlmReplySegments(preservedNativeReply, nativePartial));
              }
            : undefined,
          onReasoningDelta: runtimeOptions?.onReasoningDelta,
        };
        const runNativeCall = () => (activeProtocol === 'anthropic'
          ? callOrStreamAnthropicAPI(nativeParams)
          : activeProtocol === 'gemini'
            ? callOrStreamGeminiAPI(nativeParams)
            : callOrStreamKoboldAPI(
                {
                  ...nativeParams,
                  assistantPrefill: effectivePrefill,
                  instructTemplate: this.generation.instructTemplate,
                  minP: this.generation.minP,
                  repetitionPenalty: this.generation.repetitionPenalty,
                  dryMultiplier: this.generation.dryMultiplier,
                  dryBase: this.generation.dryBase,
                  dryAllowedLength: this.generation.dryAllowedLength,
                  drySequenceBreakers: this.generation.drySequenceBreakers,
                  xtcProbability: this.generation.xtcProbability,
                  xtcThreshold: this.generation.xtcThreshold,
                  topNSigma: this.generation.topNSigma,
                  typicalP: this.generation.typicalP,
                  topA: this.generation.topA,
                  tfsZ: this.generation.tfsZ,
                  smoothingFactor: this.generation.smoothingFactor,
                  mirostatMode: this.generation.mirostatMode,
                  mirostatTau: this.generation.mirostatTau,
                  mirostatEta: this.generation.mirostatEta,
                  banEosToken: this.generation.banEosToken,
                },
                Boolean(onTextDelta),
              ));
        const nativeResult = await runNativeCall().catch(async (error: unknown) => {
          if (signal?.aborted) throw error;
          if (error instanceof LlmStreamInterrupted) {
            throw new LlmStreamInterrupted(error.message,
              mergeLlmReplySegments(preservedNativeReply, stripCustomHiddenTags(error.partialReply, effectiveHiddenTags, true, roundStripPrefill)), error.nonRetryable);
          }
          const combinedPartial = mergeLlmReplySegments(preservedNativeReply, nativePartial);
          if (combinedPartial) throw new LlmStreamInterrupted(error instanceof Error ? error.message : String(error), combinedPartial, true);
          if ((activeProtocol === 'anthropic' || activeProtocol === 'gemini') && hasImageParts(apiMessages) && isMultimodalUnsupportedError(error)) {
            console.warn('⚠️ 原生模型通道拒绝多模态图片，已自动降级为纯文本重试');
            degradeApiMessagesToText(apiMessages);
            return await runNativeCall();
          }
          throw error;
        });

        const tagThinking = extractThinkingArtifacts(nativeResult.content, effectiveHiddenTags, roundStripPrefill);
        const turnThinking = [nativeResult.thinking, tagThinking].filter(Boolean).join('\n\n').trim();
        if (turnThinking) {
          mergedThinking = [mergedThinking, turnThinking].filter(Boolean).join('\n\n').slice(0, 40_000);
        }
        if (Array.isArray(nativeResult.anthropicThinkingBlocks) && nativeResult.anthropicThinkingBlocks.length > 0) {
          latestAnthropicThinkingBlocks = nativeResult.anthropicThinkingBlocks as Array<Record<string, unknown>>;
        }
        if (nativeResult.usage) {
          const prev = latestUsage;
          const nextU = nativeResult.usage;
          const sumOpt = (a?: number, b?: number) => (a !== undefined || b !== undefined ? (a || 0) + (b || 0) : undefined);
          latestUsage = {
            ...(prev || {}),
            ...nextU,
            ...(sumOpt(prev?.promptTokens, nextU.promptTokens) !== undefined ? { promptTokens: sumOpt(prev?.promptTokens, nextU.promptTokens) } : {}),
            ...(sumOpt(prev?.completionTokens, nextU.completionTokens) !== undefined ? { completionTokens: sumOpt(prev?.completionTokens, nextU.completionTokens) } : {}),
            ...(sumOpt(prev?.totalTokens, nextU.totalTokens) !== undefined ? { totalTokens: sumOpt(prev?.totalTokens, nextU.totalTokens) } : {}),
            ...(sumOpt(prev?.cachedTokens, nextU.cachedTokens) !== undefined ? { cachedTokens: sumOpt(prev?.cachedTokens, nextU.cachedTokens) } : {}),
            ...(sumOpt(prev?.cacheCreationTokens, nextU.cacheCreationTokens) !== undefined ? { cacheCreationTokens: sumOpt(prev?.cacheCreationTokens, nextU.cacheCreationTokens) } : {}),
            ...(sumOpt(prev?.reasoningTokens, nextU.reasoningTokens) !== undefined ? { reasoningTokens: sumOpt(prev?.reasoningTokens, nextU.reasoningTokens) } : {}),
          };
        }
        for (const c of nativeResult.citations || []) {
          if (!seenCitationUrls.has(c.url)) {
            seenCitationUrls.add(c.url);
            collectedCitations.push(c);
          }
        }
        for (const img of nativeResult.inlineImages || []) {
          if (collectedInlineImages.length < 4 && !collectedInlineImages.includes(img)) {
            collectedInlineImages.push(img);
          }
        }

        const cleanPiece = stripCustomHiddenTags(nativeResult.content, effectiveHiddenTags, false, roundStripPrefill).trim().slice(0, 200_000);
        const rawPiece = nativeResult.content.trim().slice(0, 200_000);

        const rawNativeCalls = Array.isArray(nativeResult.toolCalls) ? nativeResult.toolCalls : [];
        const normalizedNative = normalizeLlmToolCalls(rawNativeCalls, 5);
        if (normalizedNative.exceeded) throw new Error('模型单轮工具调用超过 5 个，已拒绝执行');
        if (rawNativeCalls.length > 0 && normalizedNative.calls.length === 0) {
          throw new Error('模型返回的工具调用结构无效');
        }

        if (nativeCombinedTools.length > 0 && normalizedNative.calls.length > 0) {
          if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
          if (toolLogs.length + normalizedNative.calls.length > 12) {
            throw new Error('模型本轮累计工具调用超过 12 个，已拒绝继续执行');
          }
          // 若首轮末尾带有显式 Assistant Prefill 占位，先弹出避免污染多轮工具历史
          const tailMsg = apiMessages.at(-1);
          const tailContent = typeof tailMsg?.content === 'string' ? tailMsg.content.trim() : '';
          if (
            effectivePrefill
            && tailMsg
            && tailMsg.role === 'assistant'
            && !Array.isArray(tailMsg.tool_calls)
            && (tailContent === effectivePrefill.trim() || tailContent.endsWith(effectivePrefill.trim()))
          ) {
            if (tailContent === effectivePrefill.trim()) apiMessages.pop();
            else tailMsg.content = tailContent.slice(0, tailContent.length - effectivePrefill.trim().length).trimEnd();
          }
          if (cleanPiece) preservedNativeReply = mergeLlmReplySegments(preservedNativeReply, cleanPiece);
          if (rawPiece) preservedNativeRaw = mergeLlmReplySegments(preservedNativeRaw, rawPiece);
          const sigById = new Map(rawNativeCalls.map((c) => [c.id, c.thoughtSignature]));
          apiMessages.push({
            role: 'assistant',
            content: rawPiece || '',
            tool_calls: normalizedNative.calls.map((c) => ({
              id: c.id,
              type: 'function',
              function: { name: c.name, arguments: c.argumentsJson ?? '{}' },
              ...(sigById.get(c.id) ? { thoughtSignature: sigById.get(c.id) } : {}),
            })),
            ...(nativeResult.anthropicThinkingBlocks?.length
              ? { _anthropicThinkingBlocks: nativeResult.anthropicThinkingBlocks }
              : {}),
          });
          // 与 OpenAI 路径一致：批内若包含 emergency_stop，优先触发安全急停，阻止同批电击指令先执行
          if (normalizedNative.calls.some((call) => call.name === 'emergency_stop' && call.argumentsJson !== null)) {
            aiSafetyStopTriggered = true;
          }
          for (const tc of normalizedNative.calls) {
            const fnName = tc.name;
            let fnArgs: Record<string, any> = {};
            let argsValid = tc.argumentsJson !== null;
            try {
              const parsedArgs = tc.argumentsJson === null ? null : JSON.parse(tc.argumentsJson);
              if (!parsedArgs || typeof parsedArgs !== 'object' || Array.isArray(parsedArgs)) argsValid = false;
              else fnArgs = parsedArgs;
            } catch {
              argsValid = false;
            }
            if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
            const isCustomTool = nativeCustomToolNames.has(fnName) && typeof runtimeOptions?.customToolExecutor === 'function';
            let execResult: { success: boolean; summary: string };
            let hardwareDispatched = false;
            if (!argsValid) {
              execResult = { success: false, summary: '工具参数不是有效的 JSON 对象，未执行' };
            } else if (isCustomTool) {
              try {
                execResult = await runtimeOptions!.customToolExecutor!(fnName, fnArgs);
              } catch (toolErr: any) {
                if (toolErr instanceof DOMException && toolErr.name === 'AbortError') throw toolErr;
                execResult = { success: false, summary: `工具执行异常: ${String(toolErr?.message || toolErr || '未知错误').slice(0, 300)}` };
              }
            } else if (!this.hardwareToolsEnabled && fnName !== 'get_device_status') {
              execResult = { success: false, summary: '硬件调控已被用户关闭（纯文字安全模式），指令已忽略' };
            } else if (aiSafetyStopTriggered && fnName !== 'get_device_status' && fnName !== 'emergency_stop') {
              execResult = { success: false, summary: '本轮已执行 AI 安全停止，后续硬件指令已忽略' };
            } else if (fnName !== 'get_device_status' && this.authorizeHardwareTool && !this.authorizeHardwareTool(fnName, fnArgs)) {
              execResult = { success: false, summary: '硬件动作已取消：回合或授权失效' };
            } else {
              if (fnName === 'emergency_stop') aiSafetyStopTriggered = true;
              hardwareDispatched = fnName !== 'get_device_status';
              execResult = await this.executeTool(fnName, fnArgs);
            }
            const log: ToolActionLog = {
              id: tc.id,
              toolName: fnName,
              args: fnArgs,
              summary: execResult.summary,
              timestamp: Date.now(),
              success: execResult.success,
            };
            toolLogs.push(log);
            if (hardwareDispatched) this.onHardwareToolResult?.(log);
            apiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: fnName,
              content: JSON.stringify(
                isCustomTool
                  ? { success: execResult.success, result: execResult.summary }
                  : { success: execResult.success, result: execResult.summary, currentState: this.deviceManager.getState() },
              ),
            });
          }
          if (loop + 1 < maxNativeLoops) continue;
          break;
        }

        const latencyMs = Math.max(1, Math.round(performance.now() - requestStartedAt));
        const combinedCleanReply = mergeLlmReplySegments(preservedNativeReply, cleanPiece);
        const combinedRawReply = mergeLlmReplySegments(preservedNativeRaw, rawPiece);
        const completionTokens = latestUsage?.completionTokens;
        const usage: LlmUsageStats = {
          ...(latestUsage || {}),
          latencyMs,
          ...(completionTokens && latencyMs > 0 ? { tokensPerSec: Math.round((completionTokens / (latencyMs / 1000)) * 10) / 10 } : {}),
          model: this.config.model,
        };
        const nativeInlineImages = collectedInlineImages.length > 0 ? collectedInlineImages : undefined;
        if (!combinedCleanReply && !nativeInlineImages && !(runtimeOptions?.allowEmptyAfterStrip && combinedRawReply.trim())) {
          throw new Error('大模型未返回有效文本内容');
        }
        return {
          reply: deduplicateRepetitiveText(combinedCleanReply),
          rawReply: combinedRawReply.slice(0, 200_000),
          toolLogs,
          ...(mergedThinking ? { thinking: mergedThinking } : {}),
          ...(latestAnthropicThinkingBlocks?.length ? { anthropicThinkingBlocks: latestAnthropicThinkingBlocks } : {}),
          usage,
          ...(collectedCitations.length > 0 ? { citations: collectedCitations } : {}),
          ...(nativeInlineImages ? { inlineImages: nativeInlineImages } : {}),
        };
      }
      const latencyMs = Math.max(1, Math.round(performance.now() - requestStartedAt));
      return {
        reply: deduplicateRepetitiveText(preservedNativeReply) || '已执行工具操作。',
        rawReply: preservedNativeRaw.slice(0, 200_000),
        toolLogs,
        ...(mergedThinking ? { thinking: mergedThinking } : {}),
        ...(latestAnthropicThinkingBlocks?.length ? { anthropicThinkingBlocks: latestAnthropicThinkingBlocks } : {}),
        usage: { ...(latestUsage || {}), latencyMs, model: this.config.model },
        ...(collectedCitations.length > 0 ? { citations: collectedCitations } : {}),
        ...(collectedInlineImages.length > 0 ? { inlineImages: collectedInlineImages } : {}),
      };
    }

    // OpenAI 协议路径清理仅用于 Gemini 原生适配器的内部 _mimeType 字段，避免严格校验接口报错
    for (const msg of apiMessages) {
      if (Array.isArray(msg?.content)) {
        msg.content = msg.content.map((part: any) => {
          if (part?.type === 'input_audio' && '_mimeType' in part) {
            const { _mimeType: _unused, ...cleanPart } = part;
            return cleanPart;
          }
          return part;
        });
      }
    }

    let preservedReply = '';
    let preservedRawReply = '';
    let preservedThinking = '';
    let latestReasoningDetails: unknown[] | undefined;
    let latestUsage: LlmUsageStats | undefined;
    let latestLogprobs: LlmTokenLogprob[] | undefined;
    let latestCitations: LlmWebCitation[] | undefined;
    const latestInlineImages: string[] = [];
    let currentIteration = 0;
    let aiSafetyStopTriggered = false;
    const rawMaxIter = Number(runtimeOptions?.maxToolIterations);
    const maxIterations = Number.isFinite(rawMaxIter) && rawMaxIter >= 1
      ? Math.min(10, Math.max(1, Math.round(rawMaxIter)))
      : 5; // ST 1.18 可配置工具递归轮次上限（1..10，默认 5 防死循环）
    const customTools = Array.isArray(runtimeOptions?.customTools) && runtimeOptions!.customTools.length > 0
      ? runtimeOptions!.customTools
      : undefined;
    const customToolNames = new Set(
      (customTools || [])
        .map((t: any) => String(t?.function?.name || t?.name || '').trim())
        .filter(Boolean),
    );
    const hasActiveTools = activeProtocol !== 'text_completion' && (this.hardwareToolsEnabled || Boolean(customTools));

    while (currentIteration < maxIterations) {
      currentIteration++;

      if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
      const iterationCallCtx: LlmCallRuntimeContext = {
        assistantPrefill: currentIteration === 1 ? effectivePrefill : undefined,
        hiddenOutputTags: effectiveHiddenTags,
        stop: effectiveStop,
        requestMacroContext: effectiveMacroCtx,
        ...(runtimeOptions?.onReasoningDelta ? { onReasoningDelta: runtimeOptions.onReasoningDelta } : {}),
        ...(customTools ? { customTools } : {}),
        ...((runtimeOptions?.jsonSchema || this.generation.jsonSchema)
          ? { jsonSchema: runtimeOptions?.jsonSchema || this.generation.jsonSchema }
          : {}),
      };
      // Tool calls stay buffered until the SSE response finishes, so incomplete JSON
      // can never reach a hardware action while ordinary text appears immediately.
      let message: CompatibleAssistantMessage | null = null;
      let attemptPreview = preservedReply;
      const publishDelta = (iterationText: string) => {
        attemptPreview = mergeLlmReplySegments(preservedReply, iterationText);
        onTextDelta?.(attemptPreview);
      };
      try {
        message = onTextDelta
          ? await this.streamOpenAICompatibleAPI(
              apiMessages,
              signal,
              publishDelta,
              hasActiveTools,
              iterationCallCtx,
            )
          : await this.callOpenAICompatibleAPI(apiMessages, signal, iterationCallCtx);
      } catch (firstError: any) {
        if (signal?.aborted) throw firstError;
        if (firstError instanceof LlmStreamInterrupted && (preservedReply || firstError.nonRetryable)) {
          throw new LlmStreamInterrupted(firstError.message,
            mergeLlmReplySegments(preservedReply, firstError.partialReply), true);
        }
        if (firstError?.nonRetryable) throw firstError;
        if (attemptPreview) throw new LlmStreamInterrupted(firstError instanceof Error ? firstError.message : String(firstError), attemptPreview, true);
        const hadImage = hasImageParts(apiMessages);
        if (hadImage && isMultimodalUnsupportedError(firstError)) {
          console.warn('⚠️ 远端模型不支持多模态视觉图片，已自动降级为纯文本重试:', firstError?.message);
          degradeApiMessagesToText(apiMessages);
          try {
            message = onTextDelta
              ? await this.streamOpenAICompatibleAPI(
                  apiMessages,
                  signal,
                  publishDelta,
                  hasActiveTools,
                  iterationCallCtx,
                )
              : await this.callOpenAICompatibleAPI(apiMessages, signal, iterationCallCtx);
          } catch (retryError: any) {
            if (toolLogs.length > 0 && retryError && typeof retryError === 'object') {
              retryError.nonRetryable = true;
            }
            throw retryError;
          }
        } else {
          if (toolLogs.length > 0 && firstError && typeof firstError === 'object') {
            firstError.nonRetryable = true;
          }
          throw firstError;
        }
      }

      if (!message) {
        const emptyErr = new Error('大模型未返回有效响应');
        if (toolLogs.length > 0) (emptyErr as any).nonRetryable = true;
        throw emptyErr;
      }

      const turnDirectReasoning = typeof message.reasoning_content === 'string' && message.reasoning_content.trim()
        ? message.reasoning_content.trim()
        : (typeof (message as any).reasoning === 'string' && (message as any).reasoning.trim()
            ? (message as any).reasoning.trim()
            : (Array.isArray(message.reasoning_details)
                ? message.reasoning_details
                    .map((d: any) => (typeof d?.text === 'string' ? d.text : (typeof d?.summary === 'string' ? d.summary : '')))
                    .filter(Boolean)
                    .join('\n')
                    .trim()
                : ''));
      if (turnDirectReasoning) {
        preservedThinking = [preservedThinking, turnDirectReasoning].filter(Boolean).join('\n\n');
      }
      const turnReasoningDetails = normalizeReasoningDetails(message.reasoning_details);
      if (turnReasoningDetails) {
        latestReasoningDetails = turnReasoningDetails;
      }
      if (message.usage) {
        const addOpt = (a?: number, b?: number) => (
          a !== undefined || b !== undefined ? (a || 0) + (b || 0) : undefined
        );
        latestUsage = {
          ...(latestUsage || {}),
          ...message.usage,
          ...(addOpt(latestUsage?.promptTokens, message.usage.promptTokens) !== undefined
            ? { promptTokens: addOpt(latestUsage?.promptTokens, message.usage.promptTokens) }
            : {}),
          ...(addOpt(latestUsage?.completionTokens, message.usage.completionTokens) !== undefined
            ? { completionTokens: addOpt(latestUsage?.completionTokens, message.usage.completionTokens) }
            : {}),
          ...(addOpt(latestUsage?.totalTokens, message.usage.totalTokens) !== undefined
            ? { totalTokens: addOpt(latestUsage?.totalTokens, message.usage.totalTokens) }
            : {}),
          ...(addOpt(latestUsage?.cachedTokens, message.usage.cachedTokens) !== undefined
            ? { cachedTokens: addOpt(latestUsage?.cachedTokens, message.usage.cachedTokens) }
            : {}),
          ...(addOpt(latestUsage?.cacheCreationTokens, message.usage.cacheCreationTokens) !== undefined
            ? { cacheCreationTokens: addOpt(latestUsage?.cacheCreationTokens, message.usage.cacheCreationTokens) }
            : {}),
          ...(addOpt(latestUsage?.reasoningTokens, message.usage.reasoningTokens) !== undefined
            ? { reasoningTokens: addOpt(latestUsage?.reasoningTokens, message.usage.reasoningTokens) }
            : {}),
        };
      }
      if (message.logprobs && message.logprobs.length > 0) latestLogprobs = message.logprobs;
      if (message.citations && message.citations.length > 0) {
        const mergedCit = [...(latestCitations || [])];
        const seenCit = new Set(mergedCit.map((c) => c.url));
        for (const c of message.citations) {
          if (c?.url && !seenCit.has(c.url) && mergedCit.length < 20) {
            seenCit.add(c.url);
            mergedCit.push(c);
          }
        }
        latestCitations = mergedCit;
      }
      if (Array.isArray(message.inlineImages) && message.inlineImages.length > 0) {
        for (const img of message.inlineImages) {
          if (img && !latestInlineImages.includes(img) && latestInlineImages.length < 4) {
            latestInlineImages.push(img);
          }
        }
      }

      const normalizedToolCalls = normalizeLlmToolCalls(message.tool_calls, 5);
      if (normalizedToolCalls.exceeded) throw new Error('模型单轮工具调用超过 5 个，已拒绝执行');
      if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0 && normalizedToolCalls.calls.length === 0) {
        throw new Error('模型返回的工具调用结构无效');
      }

      // 如果有 Tool Calls
      if (normalizedToolCalls.calls.length > 0) {
        if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
        if (toolLogs.length + normalizedToolCalls.calls.length > 12) {
          throw new Error('模型本轮累计工具调用超过 12 个，已拒绝继续执行');
        }
        // 仅当首轮请求末尾带有显式 Assistant Prefill 占位时移除它，避免续写模式误删真实历史 assistant 消息
        const tailMsg = apiMessages.at(-1);
        const tailContent = typeof tailMsg?.content === 'string' ? tailMsg.content.trim() : '';
        if (
          effectivePrefill
          && tailMsg
          && tailMsg.role === 'assistant'
          && !Array.isArray(tailMsg.tool_calls)
          && (tailContent === effectivePrefill.trim() || tailContent.endsWith(effectivePrefill.trim()))
        ) {
          if (tailContent === effectivePrefill.trim()) {
            apiMessages.pop();
          } else {
            tailMsg.content = tailContent.slice(0, tailContent.length - effectivePrefill.trim().length).trimEnd();
          }
        }
        apiMessages.push(buildAssistantToolHistoryMessage(message, normalizedToolCalls.calls));
        if (typeof message.content === 'string' && message.content.trim()) {
          preservedReply = mergeLlmReplySegments(preservedReply, message.content);
        }
        const rawSegment = typeof message.raw_content === 'string' ? message.raw_content : message.content;
        if (typeof rawSegment === 'string' && rawSegment.trim()) {
          preservedRawReply = mergeLlmReplySegments(preservedRawReply, rawSegment);
        }

        // Give a recognized stop intention priority inside the same model batch.
        if (normalizedToolCalls.calls.some((call) => call.name === 'emergency_stop' && call.argumentsJson !== null)) {
          aiSafetyStopTriggered = true;
        }
        for (const tc of normalizedToolCalls.calls) {
          const fnName = tc.name;
          let fnArgs: Record<string, any> = {};
          let argsValid = tc.argumentsJson !== null;
          try {
            const parsedArgs = tc.argumentsJson === null ? null : JSON.parse(tc.argumentsJson);
            if (!parsedArgs || typeof parsedArgs !== 'object' || Array.isArray(parsedArgs)) argsValid = false;
            else fnArgs = parsedArgs;
          } catch {
            argsValid = false;
          }

          if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
          // 执行工具动作：优先路由酒馆自定义纯文字工具（不触碰硬件 DeviceManager）
          const isCustomTool = customToolNames.has(fnName) && typeof runtimeOptions?.customToolExecutor === 'function';
          let execResult: { success: boolean; summary: string };
          let hardwareDispatched = false;
          if (!argsValid) {
            execResult = { success: false, summary: '工具参数不是有效的 JSON 对象，未执行' };
          } else if (isCustomTool) {
            try {
              execResult = await runtimeOptions!.customToolExecutor!(fnName, fnArgs);
            } catch (toolErr: any) {
              if (toolErr instanceof DOMException && toolErr.name === 'AbortError') throw toolErr;
              execResult = { success: false, summary: `工具执行异常: ${String(toolErr?.message || toolErr || '未知错误').slice(0, 300)}` };
            }
          } else if (!this.hardwareToolsEnabled && fnName !== 'get_device_status') {
            execResult = { success: false, summary: '硬件调控已被用户关闭（纯文字安全模式），指令已忽略' };
          } else if (aiSafetyStopTriggered && fnName !== 'get_device_status' && fnName !== 'emergency_stop') {
            execResult = { success: false, summary: '本轮已执行 AI 安全停止，后续硬件指令已忽略' };
          } else if (fnName !== 'get_device_status' && this.authorizeHardwareTool && !this.authorizeHardwareTool(fnName, fnArgs)) {
            execResult = { success: false, summary: '硬件动作已取消：回合或授权失效' };
          } else {
            if (fnName === 'emergency_stop') aiSafetyStopTriggered = true;
            hardwareDispatched = fnName !== 'get_device_status';
            execResult = await this.executeTool(fnName, fnArgs);
          }
          
          const log: ToolActionLog = {
            id: tc.id,
            toolName: fnName,
            args: fnArgs,
            summary: execResult.summary,
            timestamp: Date.now(),
            success: execResult.success
          };
          toolLogs.push(log);
          if (hardwareDispatched) this.onHardwareToolResult?.(log);

          // 添加 Tool 结果消息给模型（酒馆自定义工具不泄露硬件状态）
          apiMessages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(
              isCustomTool
                ? { success: execResult.success, result: execResult.summary }
                : { success: execResult.success, result: execResult.summary, currentState: this.deviceManager.getState() },
            )
          });
        }
      } else {
        // 普通文本回复（thinking/usage/citations/inlineImages 已在分支前统一收集）
        const rawPiece = typeof message.raw_content === 'string'
          ? message.raw_content
          : (typeof message.content === 'string' ? message.content : '');
        const combinedRawReply = mergeLlmReplySegments(preservedRawReply, rawPiece);
        const hasValidCleanReply = typeof message.content === 'string' && message.content.trim().length > 0;
        const hasPreservedReply = preservedReply.trim().length > 0;
        if (!hasValidCleanReply && !hasPreservedReply && latestInlineImages.length === 0 && !(runtimeOptions?.allowEmptyAfterStrip && combinedRawReply.trim().length > 0)) {
          throw new Error('大模型未返回有效文本内容');
        }
        const combinedReply = hasValidCleanReply
          ? mergeLlmReplySegments(preservedReply, message.content!)
          : preservedReply;
        const latencyMs = Math.max(1, Math.round(performance.now() - requestStartedAt));
        const tagThinking = extractThinkingArtifacts(combinedRawReply, effectiveHiddenTags, effectivePrefill);
        const mergedThinking = [preservedThinking, tagThinking].filter(Boolean).join('\n\n').trim().slice(0, 40_000) || undefined;
        const completionTokens = latestUsage?.completionTokens;
        const usage: LlmUsageStats = {
          ...(latestUsage || {}),
          latencyMs,
          ...(completionTokens && latencyMs > 0 ? { tokensPerSec: Math.round((completionTokens / (latencyMs / 1000)) * 10) / 10 } : {}),
          model: this.config.model,
        };
        return {
          reply: stripCustomHiddenTags(combinedReply, effectiveHiddenTags, false).trim().slice(0, 200_000),
          rawReply: combinedRawReply.trim().slice(0, 200_000),
          toolLogs,
          ...(mergedThinking ? { thinking: mergedThinking } : {}),
          ...(latestReasoningDetails?.length ? { reasoningDetails: latestReasoningDetails } : {}),
          usage,
          ...(latestCitations ? { citations: latestCitations } : {}),
          ...(latestLogprobs ? { logprobs: latestLogprobs } : {}),
          ...(latestInlineImages.length > 0 ? { inlineImages: latestInlineImages } : {}),
        };
      }
    }

    const maxIterLatencyMs = Math.max(1, Math.round(performance.now() - requestStartedAt));
    const maxIterThinking = [preservedThinking, extractThinkingArtifacts(preservedRawReply, effectiveHiddenTags, effectivePrefill)]
      .filter(Boolean).join('\n\n').trim().slice(0, 40_000) || undefined;
    return {
      reply: stripCustomHiddenTags(deduplicateRepetitiveText(preservedReply), effectiveHiddenTags, false).trim().slice(0, 200_000) || '已执行工具操作。',
      rawReply: preservedRawReply.trim().slice(0, 200_000),
      toolLogs,
      ...(maxIterThinking ? { thinking: maxIterThinking } : {}),
      ...(latestReasoningDetails?.length ? { reasoningDetails: latestReasoningDetails } : {}),
      usage: { ...(latestUsage || {}), latencyMs: maxIterLatencyMs, model: this.config.model },
      ...(latestCitations ? { citations: latestCitations } : {}),
      ...(latestLogprobs ? { logprobs: latestLogprobs } : {}),
      ...(latestInlineImages.length > 0 ? { inlineImages: latestInlineImages } : {}),
    };
  }

  private async executeTool(name: string, args: Record<string, any>): Promise<{ success: boolean; summary: string }> {
    const numberArg = (key: string, fallback: number, min: number, max: number) => {
      const value = Number(args[key]);
      if (!Number.isFinite(value)) return fallback;
      return Math.min(max, Math.max(min, value));
    };
    const channelArg = (): 'A' | 'B' | 'AB' => {
      const value = String(args.channel || 'AB').toUpperCase();
      if (value !== 'A' && value !== 'B' && value !== 'AB') throw new Error('无效 EMS 通道');
      return value;
    };
    const commandResult = (summary: string) => ({
      success: !/(拒绝|未知|未找到|不支持|失败)/.test(summary),
      summary,
    });
    try {
      switch (name) {
        case 'set_ems_strength': {
          const channel = channelArg();
          const strength = numberArg('strength', 0, 0, 200);
          // 模型不应拥有"无限期电击"的能力：每次下发都必须带时长，缺省 5 秒后自动归零。
          const holdSec = numberArg('duration_sec', 5, 1, 60);
          const res = await this.deviceManager.setEmsStrength(
            channel,
            strength,
            strength > 0 ? holdSec : undefined,
          );
          return commandResult(res);
        }
        case 'send_ems_wave': {
          const channel = channelArg();
          const waveName = String(args.wave_name || 'breathe').slice(0, 100);
          // 兼容旧字段名 duration；对外统一按 duration_sec 暴露给模型。
          const durationSec = numberArg('duration_sec', numberArg('duration', 5, 1, 60), 1, 60);
          const res = await this.deviceManager.sendEmsWave(channel, waveName, durationSec);
          return commandResult(res);
        }
        case 'set_toy_motor': {
          const mA = numberArg('motor_a', 0, 0, 20);
          const mB = numberArg('motor_b', 0, 0, 20);
          const mC = numberArg('motor_c', 0, 0, 20);
          const holdSec = numberArg('duration_sec', 30, 1, 300);
          const res = await this.deviceManager.setTimedToyMotor(mA, mB, mC, holdSec);
          return commandResult(res);
        }
        case 'toy_pattern': {
          const pName = String(args.pattern_name || 'gentle').slice(0, 100);
          const dur = numberArg('duration_sec', 30, 1, 3600);
          const res = await this.deviceManager.playToyPattern(pName, dur);
          return commandResult(res);
        }
        case 'toy_turbo': {
          const dur = numberArg('duration_sec', 5, 1, 60);
          const res = await this.deviceManager.triggerTurbo(dur);
          return commandResult(res);
        }
        case 'toy_edge': {
          const rounds = numberArg('rounds', 3, 1, 20);
          const res = await this.deviceManager.playToyPattern('edging_tease', rounds * 20);
          return commandResult(`开启边缘控射调教（${rounds} 轮）: ${res}`);
        }
        case 'enema_fill': {
          const dur = numberArg('duration_sec', 10, 1, 60);
          const res = await this.deviceManager.enemaFill(dur);
          return commandResult(res);
        }
        case 'enema_drain': {
          const dur = numberArg('duration_sec', 10, 1, 60);
          const res = await this.deviceManager.enemaDrain(dur);
          return commandResult(res);
        }
        case 'enema_pattern': {
          const pName = String(args.pattern_name || 'pre_fill').slice(0, 100);
          const dur = args.duration_sec !== undefined ? numberArg('duration_sec', 30, 1, 120) : undefined;
          const res = await this.deviceManager.playEnemaPattern(pName, dur);
          return commandResult(res);
        }
        case 'emergency_stop': {
          const result = await this.deviceManager.emergencyStopDetailed(true);
          return { success: result.ok, summary: result.summary };
        }
        case 'get_device_status': {
          const state = this.deviceManager.getState();
          return { success: true, summary: `当前状态已同步: 电击A=${state.ems.strengthA} B=${state.ems.strengthB}, 马达=${state.toy.motorA}/${state.toy.motorB}/${state.toy.motorC}` };
        }
        default:
          return { success: false, summary: `未知工具指令: ${name}` };
      }
    } catch (e: any) {
      return { success: false, summary: `执行失败: ${e.message}` };
    }
  }

  private async callOpenAICompatibleAPI(
    messages: any[],
    signal: AbortSignal | undefined,
    callCtx: LlmCallRuntimeContext,
  ): Promise<CompatibleAssistantMessage | null> {
    const rawUrl = parseCustomModelApiBaseUrl(this.config.baseUrl);
    if (!rawUrl) throw new Error('API 地址无效：只支持 http 或 https，且不能包含账号密码、查询串或片段');
    const useResponsesApi = isVolcengineArkPlanApiBaseUrl(rawUrl) || /\/responses$/i.test(rawUrl);
    const textOnly = this.generation.protocol === 'text_completion';
    const activeInstruct = !useResponsesApi && (textOnly || (!this.hardwareToolsEnabled && !callCtx.customTools?.length))
      ? (this.generation.instructTemplate && this.generation.instructTemplate !== 'off'
          ? this.generation.instructTemplate
          : (this.generation.protocol === 'text_completion' ? 'chatml' : undefined))
      : undefined;
    const compiledInstruct = activeInstruct
      ? compileInstructPrompt(activeInstruct, messages, callCtx.assistantPrefill)
      : undefined;
    const url = useResponsesApi
      ? (rawUrl.endsWith('/responses') ? rawUrl : `${rawUrl}/responses`)
      : activeInstruct
        ? buildTextCompletionsUrl(rawUrl)
        : buildCustomModelChatUrl(rawUrl);
    if (!url) throw new Error('API 地址无效：只支持 http 或 https，且不能包含账号密码、查询串或片段');

    const cleanApiKey = sanitizeApiKeyForHeader(this.config.apiKey);
    const expandedCustomHeaders = stripConflictingHeaders(
      expandCustomRequestHeaders(this.generation.customHeaders, callCtx.requestMacroContext),
      cleanApiKey ? ['authorization'] : [],
    );
    const headers = {
      'Content-Type': 'application/json',
      ...(new URL(rawUrl).hostname.toLowerCase() === 'generativelanguage.googleapis.com'
        ? { 'x-goog-api-client': 'yiciyuan-openai/1.0.0' }
        : {}),
      ...expandedCustomHeaders,
      ...(cleanApiKey ? { Authorization: `Bearer ${cleanApiKey}` } : {}),
    };
    const isClaude5Locked = isClaude5SamplingLockedModel(this.config.model);
    const isXaiLocked = isXaiPenaltyAndStopLockedForRequest(rawUrl, this.config.model);
    const penalties: Partial<Record<PenaltyParameterKey, number>> = (useResponsesApi || isClaude5Locked || isXaiLocked)
      ? {}
      : { ...samplingPenaltyFields(this.generation) };
    let activeStop = (useResponsesApi || isXaiLocked)
      ? []
      : [...new Set([...callCtx.stop, ...(compiledInstruct?.stop || [])])].slice(0, 4);
    const hwNames = this.hardwareToolsEnabled ? new Set(LLM_TOOLS.map((t) => t.function.name)) : null;
    const combinedTools = [
      ...(this.hardwareToolsEnabled ? LLM_TOOLS : []),
      ...(callCtx.customTools || []).filter((t) => !hwNames || !hwNames.has(String((t as any)?.function?.name || ''))),
    ];
    const isArkPlanResponses = isVolcengineArkPlanApiBaseUrl(rawUrl);
    const isOpenAiMaxCompletionModel = this.generation.openAiTokenLimitParameter === 'max_completion_tokens'
      ? true
      : this.generation.openAiTokenLimitParameter === 'max_tokens'
        ? false
        : isOpenAiMaxCompletionModelForRequest(rawUrl, this.config.model);
    const isOpenAiReasoningSamplingLocked = isOpenAiReasoningSamplingLockedForRequest(rawUrl, this.config.model, this.generation.reasoningEffort);
    let useMaxCompletionTokens = !useResponsesApi && !compiledInstruct && isOpenAiMaxCompletionModel;
    let includeTemperature = !(useResponsesApi && isArkPlanResponses) && !isOpenAiReasoningSamplingLocked;
    let includeTopP = !(useResponsesApi && isArkPlanResponses) && includeTemperature;
    let includeVerbosity = Boolean(this.generation.verbosity && this.generation.verbosity !== 'auto');
    let includeExtraParams = !useResponsesApi;
    let includeOpenRouterCache = !useResponsesApi && !compiledInstruct && this.generation.enablePromptCache === true;
    const isDeepSeekReasoner = /(?:^|\/\/)api\.deepseek\.com\b/i.test(rawUrl) && /deepseek-reasoner/i.test(this.config.model || '');
    let includeLogprobs = !useResponsesApi && !compiledInstruct && !isDeepSeekReasoner && this.generation.enableLogprobs === true;
    let includeWebSearch = !compiledInstruct && this.generation.enableWebSearch === true && (!useResponsesApi || !isArkPlanResponses);
    let includeInlineImages = !useResponsesApi && !compiledInstruct && this.generation.requestInlineImages === true;
    const effectiveJsonSchema = callCtx.jsonSchema || this.generation.jsonSchema;
    let includeJsonSchema = !compiledInstruct && Boolean(effectiveJsonSchema?.schema);
    let includeReasoningSummary = /(?:^|\/\/)(?:api\.)?openai\.com\b/i.test(rawUrl);
    let swappedMaxCompletionTokens = false;
    let droppedTemperature = false;
    let droppedVerbosity = false;
    let droppedReasoningSummary = false;
    let droppedPenalty = false;
    let droppedStop = false;
    let droppedTopP = false;
    let droppedExtra = false;
    let droppedOpenRouterCache = false;
    let droppedLogprobs = false;
    let droppedWebSearch = false;
    let droppedInlineImages = false;
    let droppedJsonSchema = false;
    let responseText = '';
    let resp: Response | null = null;
    while (resp === null || !resp.ok) {
      const extraBody: Record<string, unknown> = includeExtraParams
        ? buildAdvancedOpenAiSamplerBody(this.generation, rawUrl, callCtx.requestMacroContext, this.config.model)
        : {};
      const openRouterCached = includeOpenRouterCache
        ? applyOpenRouterClaudeCaching(messages, rawUrl, this.config.model || '', this.generation.promptCacheTtl, this.generation.cachingAtDepth)
        : { messages, applied: false };
      const wireMessages = sanitizeOpenAiWireMessages(openRouterCached.messages);
      const customBodyOverrides = (includeExtraParams || useResponsesApi)
        ? extractSafeCustomBodyOverrides(this.generation.customBody, callCtx.requestMacroContext)
        : undefined;
      const webSearchExtra: Record<string, unknown> = includeWebSearch
        ? (/openrouter\.ai/i.test(rawUrl)
            ? { plugins: [{ id: 'web' }] }
            : /search/i.test(this.config.model || '')
              ? { web_search_options: {} }
              : {})
        : {};
      const responsesTools: Record<string, unknown>[] = [
        ...toResponsesTools(combinedTools),
        ...(useResponsesApi && includeWebSearch ? [{ type: 'web_search_preview' }] : []),
      ];
      const isOfficialOpenAiResp = /(?:^|\/\/)(?:api\.)?openai\.com\b/i.test(rawUrl);
      const resolvedRespEffort = resolveOpenAiReasoningEffortForModel(rawUrl, this.config.model, this.generation.reasoningEffort, true);
      const responsesReasoning = resolvedRespEffort
        ? {
            effort: resolvedRespEffort,
            ...(includeReasoningSummary ? { summary: 'auto' } : {}),
          }
        : undefined;
      const responsesTextConfig: Record<string, unknown> = {
        ...(includeVerbosity && this.generation.verbosity && this.generation.verbosity !== 'auto'
          ? { verbosity: this.generation.verbosity }
          : {}),
        ...(includeJsonSchema && effectiveJsonSchema?.schema
          ? {
              format: {
                type: 'json_schema',
                name: effectiveJsonSchema.name || 'structured_output',
                ...(effectiveJsonSchema.description ? { description: effectiveJsonSchema.description } : {}),
                schema: effectiveJsonSchema.schema,
                ...(effectiveJsonSchema.strict !== undefined ? { strict: effectiveJsonSchema.strict } : {}),
              },
            }
          : {}),
      };
      const baseRawBody: Record<string, unknown> = useResponsesApi
        ? {
            model: this.config.model || 'doubao-seed-2.1-lite',
            input: convertChatMessagesToResponsesInput(wireMessages),
            max_output_tokens: this.generation.maxTokens,
            // Wave 68: OpenAI 官方 Responses API 默认关闭服务端 30 天留存保护隐私（允许 customBody 显式覆写）
            ...(isOfficialOpenAiResp ? { store: false } : {}),
            ...(isOfficialOpenAiResp && this.generation.openAiServiceTier ? { service_tier: this.generation.openAiServiceTier } : {}),
            ...(includeTemperature ? { temperature: normalizeLlmRequestTemperature(this.config.model, this.config.temperature, this.generation.reasoningEffort) } : {}),
            ...(includeTopP ? { top_p: this.generation.topP } : {}),
            ...(responsesReasoning ? { reasoning: responsesReasoning } : {}),
            ...(isOfficialOpenAiResp && this.generation.enablePromptCache && this.generation.promptCacheTtl === '1h'
              ? { prompt_cache_retention: '24h' }
              : {}),
            ...(isOfficialOpenAiResp && this.generation.enablePromptCache && this.generation.openAiPromptCacheKey
              ? { prompt_cache_key: this.generation.openAiPromptCacheKey }
              : {}),
            ...(Object.keys(responsesTextConfig).length > 0 ? { text: responsesTextConfig } : {}),
            ...(responsesTools.length > 0 ? { tools: responsesTools } : {}),
          }
        : compiledInstruct
          ? {
              ...extraBody,
              model: this.config.model || 'deepseek-chat',
              prompt: compiledInstruct.prompt,
              temperature: normalizeLlmRequestTemperature(this.config.model, this.config.temperature, this.generation.reasoningEffort),
              ...(includeTopP ? { top_p: this.generation.topP } : {}),
              max_tokens: this.generation.maxTokens,
              ...penalties,
              ...(activeStop.length > 0 ? { stop: activeStop } : {}),
              stream: false,
            }
          : {
              ...extraBody,
              ...webSearchExtra,
              ...(includeInlineImages ? { modalities: ['text', 'image'] } : {}),
              ...(includeJsonSchema && effectiveJsonSchema?.schema
                ? {
                    response_format: {
                      type: 'json_schema',
                      json_schema: {
                        name: effectiveJsonSchema.name || 'structured_output',
                        ...(effectiveJsonSchema.description ? { description: effectiveJsonSchema.description } : {}),
                        schema: effectiveJsonSchema.schema,
                        ...(effectiveJsonSchema.strict !== undefined ? { strict: effectiveJsonSchema.strict } : {}),
                      },
                    },
                  }
                : {}),
              model: this.config.model || 'deepseek-chat',
              messages: wireMessages,
              ...(combinedTools.length > 0 ? { tools: combinedTools } : {}),
              ...(includeTemperature ? { temperature: normalizeLlmRequestTemperature(this.config.model, this.config.temperature, this.generation.reasoningEffort) } : {}),
              ...(includeTopP ? { top_p: this.generation.topP } : {}),
              ...(useMaxCompletionTokens
                ? { max_completion_tokens: this.generation.maxTokens }
                : { max_tokens: this.generation.maxTokens }),
              ...(includeExtraParams && isOfficialOpenAiResp && this.generation.openAiServiceTier ? { service_tier: this.generation.openAiServiceTier } : {}),
              ...penalties,
              ...(activeStop.length > 0 ? { stop: activeStop } : {}),
              ...(includeLogprobs ? { logprobs: true, top_logprobs: 5 } : {}),
              stream: false,
            };
      const rawBody = mergeCustomBodyOverrides(baseRawBody, customBodyOverrides);
      const body = applyExcludeBodyParams(rawBody, this.generation.excludeBodyParams);
      const result = await fetchTextWithTimeout(
        url,
        { method: 'POST', headers, body: JSON.stringify(body), signal },
        { timeoutMs: 45_000, maxBytes: 5_000_000, timeoutMessage: 'API 请求超过 45 秒' },
      );
      resp = result.response;
      responseText = result.text;
      if (resp.ok) break;
      let retried = false;
      const isBadRequest = resp.status === 400 || resp.status === 422;
      if (useResponsesApi) {
        if (!droppedTemperature && (includeTemperature || includeTopP) && isBadRequest && /(?:temperature|top_p).*(?:unsupported|not support|only the default|does not support|not allowed|invalid)/i.test(responseText)) {
          includeTemperature = false;
          includeTopP = false;
          droppedTemperature = true;
          retried = true;
        }
        if (!droppedVerbosity && includeVerbosity && isBadRequest && /verbosity|text\.verbosity/i.test(responseText)) {
          includeVerbosity = false;
          droppedVerbosity = true;
          retried = true;
        }
        if (!droppedWebSearch && includeWebSearch && isBadRequest && /web_search/i.test(responseText)) {
          includeWebSearch = false;
          droppedWebSearch = true;
          retried = true;
        }
        if (!droppedReasoningSummary && includeReasoningSummary && isBadRequest && /reasoning.*summary|verified|organization must be verified/i.test(responseText)) {
          includeReasoningSummary = false;
          droppedReasoningSummary = true;
          retried = true;
        }
        if (!droppedJsonSchema && includeJsonSchema && isBadRequest && /text\.format|json_schema|response_format|structured|schema/i.test(responseText)) {
          includeJsonSchema = false;
          droppedJsonSchema = true;
          retried = true;
        }
        if (!retried) break;
        continue;
      }
      if (!swappedMaxCompletionTokens && !useMaxCompletionTokens && !compiledInstruct && isBadRequest && /max_completion_tokens|max_tokens.*unsupported/i.test(responseText)) {
        useMaxCompletionTokens = true;
        swappedMaxCompletionTokens = true;
        retried = true;
      }
      if (!droppedTemperature && includeTemperature && isBadRequest && /temperature.*(?:unsupported|not support|only the default|only .* is allowed|does not support|not allowed|invalid)/i.test(responseText)) {
        includeTemperature = false;
        includeTopP = false;
        droppedTemperature = true;
        retried = true;
      }
      if (!droppedInlineImages && includeInlineImages && isBadRequest && /modalit|image.*(?:not support|unsupported|invalid)|output.*image/i.test(responseText)) {
        includeInlineImages = false;
        droppedInlineImages = true;
        retried = true;
      }
      if (!droppedJsonSchema && includeJsonSchema && isBadRequest && /response_format|json_schema|structured|schema/i.test(responseText)) {
        includeJsonSchema = false;
        droppedJsonSchema = true;
        retried = true;
      }
      if (!droppedLogprobs && includeLogprobs && isBadRequest && /logprobs|top_logprobs/i.test(responseText)) {
        includeLogprobs = false;
        droppedLogprobs = true;
        retried = true;
      }
      if (!droppedWebSearch && includeWebSearch && isBadRequest && /plugins|web_search/i.test(responseText)) {
        includeWebSearch = false;
        droppedWebSearch = true;
        retried = true;
      }
      if (!droppedOpenRouterCache && openRouterCached.applied && isBadRequest && /cache_control|content.*array|invalid_request|must be a? ?string|expected a? ?string|should be a (?:valid )?string/i.test(responseText)) {
        includeOpenRouterCache = false;
        droppedOpenRouterCache = true;
        retried = true;
      }
      const rejected = penaltyKeysToDrop(resp.status, responseText, Object.keys(penalties), false);
      if (rejected.length > 0) {
        for (const key of rejected) delete penalties[key];
        retried = true;
      }
      if (!droppedStop && activeStop.length > 0 && shouldDropStopParameter(resp.status, responseText)) {
        activeStop = [];
        droppedStop = true;
        retried = true;
      }
      if (!droppedTopP && includeTopP && shouldDropTopPParameter(resp.status, responseText)) {
        includeTopP = false;
        droppedTopP = true;
        retried = true;
      }
      if (!droppedExtra && includeExtraParams && Object.keys(extraBody).length > 0 && shouldDropExtraParams(resp.status, responseText)) {
        includeExtraParams = false;
        droppedExtra = true;
        retried = true;
      }
      if (!retried) break;
    }
    if (!resp?.ok) {
      let errMsg = responseText.slice(0, 2000);
      try {
        const parsedError = JSON.parse(responseText);
        const error = parsedError?.error;
        errMsg = typeof error?.message === 'string'
          ? error.message.slice(0, 2000)
          : typeof error === 'string'
            ? error.slice(0, 2000)
            : errMsg;
      } catch {}
      const httpErr = new Error(`API 请求失败 (${resp?.status ?? 0}): ${errMsg}`);
      (httpErr as any).status = resp?.status ?? 0;
      const retryMs = parseRetryAfterHeaderMs(resp?.headers);
      if (retryMs !== undefined) (httpErr as any).retryAfterMs = retryMs;
      throw httpErr;
    }

    try {
      const parsed = JSON.parse(responseText);
      const rawMessage = useResponsesApi
        ? normalizeOpenAIResponsesMessage(parsed)
        : (Array.isArray(parsed?.choices)
          ? (parsed.choices[0]?.message || (typeof parsed.choices[0]?.text === 'string' ? { content: parsed.choices[0].text } : null))
          : null);
      const parsedInlineImages = !useResponsesApi ? extractOpenAiInlineImages(rawMessage) : [];
      if (rawMessage) {
        const extractedText = extractOpenAiTextContent(rawMessage.content);
        if (typeof extractedText === 'string') {
          rawMessage.raw_content = extractedText;
          rawMessage.content = stripCustomHiddenTags(
            extractedText,
            callCtx.hiddenOutputTags,
            false,
            callCtx.assistantPrefill,
          );
        }
      }
      const usage = extractOpenAIUsageStats(parsed?.usage, this.config.model);
      const rawFinish = useResponsesApi
        ? (typeof parsed?.incomplete_details?.reason === 'string' ? parsed.incomplete_details.reason : undefined)
        : (typeof parsed?.choices?.[0]?.finish_reason === 'string' ? parsed.choices[0].finish_reason : undefined);
      const finishReason = normalizeLlmFinishReason(rawFinish);
      if (rawMessage && (usage || finishReason || rawFinish)) {
        rawMessage.usage = {
          ...(usage || { model: this.config.model }),
          ...(finishReason ? { finishReason } : {}),
          ...(rawFinish ? { rawFinishReason: rawFinish } : {}),
        };
      }
      const parsedLogprobs = !useResponsesApi ? extractOpenAiLogprobs(parsed?.choices?.[0]?.logprobs) : [];
      const parsedCitations = !useResponsesApi ? extractOpenAiCitations(rawMessage) : [];
      if (rawMessage && parsedLogprobs.length > 0) rawMessage.logprobs = parsedLogprobs;
      if (rawMessage && parsedCitations.length > 0) rawMessage.citations = parsedCitations;
      if (rawMessage && parsedInlineImages.length > 0) rawMessage.inlineImages = parsedInlineImages;
      return rawMessage;
    } catch {
      throw new Error('API 返回的不是有效 JSON');
    }
  }

  private async streamOpenAICompatibleAPI(
    messages: any[],
    signal: AbortSignal | undefined,
    onTextDelta: (fullText: string) => void,
    includeTools: boolean,
    callCtx: LlmCallRuntimeContext,
  ): Promise<CompatibleAssistantMessage> {
    const rawUrl = parseCustomModelApiBaseUrl(this.config.baseUrl);
    if (!rawUrl) throw new Error('API 地址无效：只支持 http 或 https，且不能包含账号密码、查询串或片段');
    if (isVolcengineArkPlanApiBaseUrl(rawUrl) || /\/responses$/i.test(rawUrl)) {
      return this.streamOpenAIResponsesAPI(messages, signal, onTextDelta, includeTools, rawUrl, callCtx);
    }
    const textOnly = this.generation.protocol === 'text_completion';
    const activeInstruct = (textOnly || !includeTools)
      ? (this.generation.instructTemplate && this.generation.instructTemplate !== 'off'
          ? this.generation.instructTemplate
          : (this.generation.protocol === 'text_completion' ? 'chatml' : undefined))
      : undefined;
    const compiledInstruct = activeInstruct
      ? compileInstructPrompt(activeInstruct, messages, callCtx.assistantPrefill)
      : undefined;
    const url = activeInstruct ? buildTextCompletionsUrl(rawUrl) : buildCustomModelChatUrl(rawUrl);
    if (!url) throw new Error('API 地址无效：只支持 http 或 https，且不能包含账号密码、查询串或片段');
    let reply = '';
    let streamError = '';
    let reasoningContent = '';
    let streamedUsage: LlmUsageStats | undefined;
    let streamedFinishReason: LlmFinishReason | undefined;
    let streamedRawFinishReason: string | undefined;
    const streamedLogprobs: LlmTokenLogprob[] = [];
    const streamedInlineImages: string[] = [];
    const streamedCitations: LlmWebCitation[] = [];
    const seenStreamCitationUrls = new Set<string>();
    const streamedReasoningDetails = new Map<number, Record<string, unknown>>();
    const streamedToolCalls = new Map<number, {
      id?: string;
      type?: string;
      function?: { name?: string; arguments?: string };
    }>();
    let lastToolIndex = 0;
    let toolCallLimitExceeded = false;
    const consumeEvent = (data: string) => {
      if (!data || data === '[DONE]') return;
      try {
        const parsed = JSON.parse(data);
        if (parsed?.error) {
          const errObj = parsed.error;
          streamError = typeof errObj?.message === 'string'
            ? errObj.message.slice(0, 2000)
            : typeof errObj === 'string'
              ? errObj.slice(0, 2000)
              : JSON.stringify(errObj).slice(0, 2000);
          return;
        }
        const eventUsage = extractOpenAIUsageStats(parsed?.usage, this.config.model);
        if (eventUsage) streamedUsage = { ...(streamedUsage || {}), ...eventUsage };
        const choice0 = parsed?.choices?.[0];
        if (choice0?.finish_reason) {
          streamedRawFinishReason = String(choice0.finish_reason).trim() || streamedRawFinishReason;
          streamedFinishReason = normalizeLlmFinishReason(choice0.finish_reason) ?? streamedFinishReason;
        }
        if (choice0?.logprobs && streamedLogprobs.length < 400) {
          const piece = extractOpenAiLogprobs(choice0.logprobs);
          for (const lp of piece) {
            if (streamedLogprobs.length >= 400) break;
            streamedLogprobs.push(lp);
          }
        }
        const delta = choice0?.delta;
        const deltaCitations = [
          ...extractOpenAiCitations(delta),
          ...extractOpenAiCitations(choice0?.message),
        ];
        for (const c of deltaCitations) {
          if (!seenStreamCitationUrls.has(c.url) && streamedCitations.length < 20) {
            seenStreamCitationUrls.add(c.url);
            streamedCitations.push(c);
          }
        }
        const deltaInlineImages = extractOpenAiInlineImages(delta);
        if (deltaInlineImages.length > 0) {
          for (const img of deltaInlineImages) {
            if (!streamedInlineImages.includes(img) && streamedInlineImages.length < 4) {
              streamedInlineImages.push(img);
            }
          }
        }
        const content = extractOpenAiTextContent(delta?.content)
          ?? (typeof choice0?.text === 'string' ? choice0.text : undefined);
        if (typeof content === 'string' && content) {
          reply += content;
          onTextDelta(stripCustomHiddenTags(reply, callCtx.hiddenOutputTags, true, callCtx.assistantPrefill));
        }
        const reasoningDelta = typeof delta?.reasoning_content === 'string'
          ? delta.reasoning_content
          : (typeof delta?.reasoning === 'string' ? delta.reasoning : '');
        if (reasoningDelta) {
          reasoningContent = `${reasoningContent}${reasoningDelta}`.slice(0, 500_000);
          callCtx.onReasoningDelta?.(reasoningContent);
        }
        if (Array.isArray(delta?.reasoning_details)) {
          for (let detailIndex = 0; detailIndex < Math.min(delta.reasoning_details.length, 20); detailIndex++) {
            const detail = delta.reasoning_details[detailIndex];
            if (!detail || typeof detail !== 'object' || Array.isArray(detail)) continue;
            const index = detail.index !== null && detail.index !== undefined && detail.index !== '' && Number.isInteger(Number(detail.index))
              ? Number(detail.index)
              : detailIndex;
            if (index < 0 || index >= 20) continue;
            const current = streamedReasoningDetails.get(index) || {};
            const next = { ...current, ...detail } as Record<string, unknown>;
            if (typeof detail.text === 'string' && typeof current.text === 'string') {
              next.text = detail.text.startsWith(current.text)
                ? detail.text.slice(0, 500_000)
                : `${current.text}${detail.text}`.slice(0, 500_000);
            }
            if (typeof detail.summary === 'string' && typeof current.summary === 'string') {
              next.summary = detail.summary.startsWith(current.summary)
                ? detail.summary.slice(0, 500_000)
                : `${current.summary}${detail.summary}`.slice(0, 500_000);
            }
            streamedReasoningDetails.set(index, next);
          }
          if (!reasoningDelta && callCtx.onReasoningDelta) {
            const detailText = [...streamedReasoningDetails.entries()]
              .sort((a, b) => a[0] - b[0])
              .map(([, d]) => (typeof d.text === 'string' && d.text.trim() ? d.text : (typeof d.summary === 'string' ? d.summary : '')))
              .filter(Boolean)
              .join('\n\n')
              .slice(0, 500_000);
            if (detailText) {
              callCtx.onReasoningDelta(detailText);
            }
          }
        }
        if (!Array.isArray(delta?.tool_calls)) return;
        for (const partialCall of delta.tool_calls) {
          let index: number | null;
          if (partialCall?.index !== undefined && partialCall?.index !== null) {
            const rawIdx = Number(partialCall.index);
            if (Number.isInteger(rawIdx) && rawIdx >= 5) {
              toolCallLimitExceeded = true;
              continue;
            }
            index = nextToolCallIndex(partialCall.index, lastToolIndex);
          } else {
            const existingLast = streamedToolCalls.get(lastToolIndex);
            if (
              typeof partialCall?.id === 'string'
              && partialCall.id
              && existingLast?.id
              && existingLast.id !== partialCall.id
            ) {
              const candidate = lastToolIndex + 1;
              if (candidate >= 5) {
                toolCallLimitExceeded = true;
                continue;
              }
              index = candidate;
            } else {
              index = lastToolIndex;
            }
          }
          if (index === null) continue;
          lastToolIndex = index;
          const current = streamedToolCalls.get(index) || {};
          if (typeof partialCall?.id === 'string') current.id = partialCall.id.slice(0, 200);
          if (typeof partialCall?.type === 'string') current.type = partialCall.type;
          const fn = partialCall?.function;
          if (fn && typeof fn === 'object') {
            current.function ||= {};
            if (typeof fn.name === 'string') {
              current.function.name = `${current.function.name || ''}${fn.name}`.slice(0, 100);
            }
            if (typeof fn.arguments === 'string') {
              current.function.arguments = `${current.function.arguments || ''}${fn.arguments}`.slice(0, 20_000);
            }
          }
          streamedToolCalls.set(index, current);
        }
      } catch {
        // Some compatible providers send keepalive records that are not JSON payloads.
      }
    };
    let sse = createSseParser(consumeEvent);
    const consumeChunk = (chunk: string) => sse.push(chunk);

    const cleanApiKey = sanitizeApiKeyForHeader(this.config.apiKey);
    const expandedCustomHeaders = stripConflictingHeaders(
      expandCustomRequestHeaders(this.generation.customHeaders, callCtx.requestMacroContext),
      cleanApiKey ? ['authorization'] : [],
    );
    const headers = {
      'Content-Type': 'application/json',
      ...(new URL(rawUrl).hostname.toLowerCase() === 'generativelanguage.googleapis.com'
        ? { 'x-goog-api-client': 'yiciyuan-openai/1.0.0' }
        : {}),
      ...expandedCustomHeaders,
      ...(cleanApiKey ? { Authorization: `Bearer ${cleanApiKey}` } : {}),
    };
    const hwNames = this.hardwareToolsEnabled ? new Set(LLM_TOOLS.map((t) => t.function.name)) : null;
    const combinedTools = [
      ...(this.hardwareToolsEnabled ? LLM_TOOLS : []),
      ...(callCtx.customTools || []).filter((t) => !hwNames || !hwNames.has(String((t as any)?.function?.name || ''))),
    ];
    const isClaude5StreamLocked = isClaude5SamplingLockedModel(this.config.model);
    const isXaiStreamLocked = isXaiPenaltyAndStopLockedForRequest(rawUrl, this.config.model);
    const penalties: Partial<Record<PenaltyParameterKey, number>> = (isClaude5StreamLocked || isXaiStreamLocked)
      ? {}
      : { ...samplingPenaltyFields(this.generation) };
    let activeStop = isXaiStreamLocked
      ? []
      : [...new Set([...callCtx.stop, ...(compiledInstruct?.stop || [])])].slice(0, 4);
    const isStreamMaxCompletionModel = this.generation.openAiTokenLimitParameter === 'max_completion_tokens'
      ? true
      : this.generation.openAiTokenLimitParameter === 'max_tokens'
        ? false
        : isOpenAiMaxCompletionModelForRequest(rawUrl, this.config.model);
    let useMaxCompletionTokens = !compiledInstruct && isStreamMaxCompletionModel;
    let includeTemperature = !isOpenAiReasoningSamplingLockedForRequest(rawUrl, this.config.model, this.generation.reasoningEffort);
    let includeTopP = includeTemperature;
    let swappedMaxCompletionTokens = false;
    let droppedTemperature = false;
    let includeStreamOptions = !compiledInstruct;
    let includeExtraParams = true;
    let includeOpenRouterCache = !compiledInstruct && this.generation.enablePromptCache === true;
    const isDeepSeekReasonerStream = /(?:^|\/\/)api\.deepseek\.com\b/i.test(rawUrl) && /deepseek-reasoner/i.test(this.config.model || '');
    let includeLogprobs = !compiledInstruct && !isDeepSeekReasonerStream && this.generation.enableLogprobs === true;
    let includeWebSearch = !compiledInstruct && this.generation.enableWebSearch === true;
    let includeInlineImages = !compiledInstruct && this.generation.requestInlineImages === true;
    const effectiveStreamJsonSchema = callCtx.jsonSchema || this.generation.jsonSchema;
    let includeJsonSchema = !compiledInstruct && Boolean(effectiveStreamJsonSchema?.schema);
    let droppedStop = false;
    let droppedTopP = false;
    let droppedStreamOptions = false;
    let droppedExtra = false;
    let droppedOpenRouterCache = false;
    let droppedLogprobs = false;
    let droppedWebSearch = false;
    let droppedInlineImages = false;
    let droppedJsonSchema = false;
    let resp: Response | null = null;
    let responseText = '';
    while (resp === null || !resp.ok) {
      // 每次重试前清空上次 400 错误体残留在 SSE buffer 中的非流式 JSON，避免污染重试后的首个 data: 事件
      sse = createSseParser(consumeEvent);
      streamError = '';
      const extraBody: Record<string, unknown> = includeExtraParams
        ? buildAdvancedOpenAiSamplerBody(this.generation, rawUrl, callCtx.requestMacroContext, this.config.model)
        : {};
      const openRouterCached = includeOpenRouterCache
        ? applyOpenRouterClaudeCaching(messages, rawUrl, this.config.model || '', this.generation.promptCacheTtl, this.generation.cachingAtDepth)
        : { messages, applied: false };
      const wireMessages = sanitizeOpenAiWireMessages(openRouterCached.messages);
      const customBodyOverrides = includeExtraParams
        ? extractSafeCustomBodyOverrides(this.generation.customBody, callCtx.requestMacroContext)
        : undefined;
      const webSearchExtra: Record<string, unknown> = includeWebSearch
        ? (/openrouter\.ai/i.test(rawUrl)
            ? { plugins: [{ id: 'web' }] }
            : /search/i.test(this.config.model || '')
              ? { web_search_options: {} }
              : {})
        : {};
      const baseRawBody: Record<string, unknown> = compiledInstruct
        ? {
            ...extraBody,
            model: this.config.model || 'deepseek-chat',
            prompt: compiledInstruct.prompt,
            temperature: normalizeLlmRequestTemperature(this.config.model, this.config.temperature, this.generation.reasoningEffort),
            ...(includeTopP ? { top_p: this.generation.topP } : {}),
            max_tokens: this.generation.maxTokens,
            ...penalties,
            ...(activeStop.length > 0 ? { stop: activeStop } : {}),
            stream: true,
          }
        : {
            ...extraBody,
            ...webSearchExtra,
            ...(includeInlineImages ? { modalities: ['text', 'image'] } : {}),
            ...(includeJsonSchema && effectiveStreamJsonSchema?.schema
              ? {
                  response_format: {
                    type: 'json_schema',
                    json_schema: {
                      name: effectiveStreamJsonSchema.name || 'structured_output',
                      ...(effectiveStreamJsonSchema.description ? { description: effectiveStreamJsonSchema.description } : {}),
                      schema: effectiveStreamJsonSchema.schema,
                      ...(effectiveStreamJsonSchema.strict !== undefined ? { strict: effectiveStreamJsonSchema.strict } : {}),
                    },
                  },
                }
              : {}),
            model: this.config.model || 'deepseek-chat',
            messages: wireMessages,
            ...(includeTemperature ? { temperature: normalizeLlmRequestTemperature(this.config.model, this.config.temperature, this.generation.reasoningEffort) } : {}),
            ...(includeTopP ? { top_p: this.generation.topP } : {}),
            ...(useMaxCompletionTokens
              ? { max_completion_tokens: this.generation.maxTokens }
              : { max_tokens: this.generation.maxTokens }),
            ...(includeExtraParams && /(?:^|\/\/)(?:api\.)?openai\.com\b/i.test(rawUrl) && this.generation.openAiServiceTier
              ? { service_tier: this.generation.openAiServiceTier }
              : {}),
            ...penalties,
            ...(activeStop.length > 0 ? { stop: activeStop } : {}),
            stream: true,
            ...(includeStreamOptions ? { stream_options: { include_usage: true } } : {}),
            ...(includeTools && combinedTools.length > 0 ? { tools: combinedTools } : {}),
            ...(includeLogprobs ? { logprobs: true, top_logprobs: 5 } : {}),
          };
      const rawBody = mergeCustomBodyOverrides(baseRawBody, customBodyOverrides);
      const body = applyExcludeBodyParams(rawBody, this.generation.excludeBodyParams);
      const result = await fetchTextStreamWithTimeout(
        url,
        { method: 'POST', headers, body: JSON.stringify(body), signal },
        consumeChunk,
        { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: '流式 API 请求超过 90 秒' },
      );
      sse.flush();
      resp = result.response;
      responseText = result.text;
      if (resp.ok || reply) break;
      let retried = false;
      const isBadRequest = resp.status === 400 || resp.status === 422;
      if (!swappedMaxCompletionTokens && !useMaxCompletionTokens && !compiledInstruct && isBadRequest && /max_completion_tokens|max_tokens.*unsupported/i.test(responseText)) {
        useMaxCompletionTokens = true;
        swappedMaxCompletionTokens = true;
        retried = true;
      }
      if (!droppedTemperature && includeTemperature && isBadRequest && /temperature.*(?:unsupported|not support|only the default|only .* is allowed|does not support|not allowed|invalid)/i.test(responseText)) {
        includeTemperature = false;
        includeTopP = false;
        droppedTemperature = true;
        retried = true;
      }
      if (!droppedInlineImages && includeInlineImages && isBadRequest && /modalit|image.*(?:not support|unsupported|invalid)|output.*image/i.test(responseText)) {
        includeInlineImages = false;
        droppedInlineImages = true;
        retried = true;
      }
      if (!droppedJsonSchema && includeJsonSchema && isBadRequest && /response_format|json_schema|structured|schema/i.test(responseText)) {
        includeJsonSchema = false;
        droppedJsonSchema = true;
        retried = true;
      }
      if (!droppedLogprobs && includeLogprobs && isBadRequest && /logprobs|top_logprobs/i.test(responseText)) {
        includeLogprobs = false;
        droppedLogprobs = true;
        retried = true;
      }
      if (!droppedWebSearch && includeWebSearch && isBadRequest && /plugins|web_search/i.test(responseText)) {
        includeWebSearch = false;
        droppedWebSearch = true;
        retried = true;
      }
      if (!droppedOpenRouterCache && openRouterCached.applied && isBadRequest && /cache_control|content.*array|invalid_request|must be a? ?string|expected a? ?string|should be a (?:valid )?string/i.test(responseText)) {
        includeOpenRouterCache = false;
        droppedOpenRouterCache = true;
        retried = true;
      }
      const rejected = penaltyKeysToDrop(resp.status, responseText, Object.keys(penalties), reply.length > 0);
      if (rejected.length > 0) {
        for (const key of rejected) delete penalties[key];
        retried = true;
      }
      if (!droppedStop && activeStop.length > 0 && shouldDropStopParameter(resp.status, responseText)) {
        activeStop = [];
        droppedStop = true;
        retried = true;
      }
      if (!droppedTopP && includeTopP && shouldDropTopPParameter(resp.status, responseText)) {
        includeTopP = false;
        droppedTopP = true;
        retried = true;
      }
      if (!droppedStreamOptions && includeStreamOptions && isBadRequest && /stream_options|include_usage/i.test(responseText)) {
        includeStreamOptions = false;
        droppedStreamOptions = true;
        retried = true;
      }
      if (!droppedExtra && includeExtraParams && Object.keys(extraBody).length > 0 && shouldDropExtraParams(resp.status, responseText)) {
        includeExtraParams = false;
        droppedExtra = true;
        retried = true;
      }
      if (!retried) break;
    }
    if (!resp?.ok) {
      let errMsg = responseText.slice(0, 2000);
      try {
        const parsedError = JSON.parse(responseText);
        const error = parsedError?.error;
        errMsg = typeof error?.message === 'string'
          ? error.message.slice(0, 2000)
          : typeof error === 'string'
            ? error.slice(0, 2000)
            : errMsg;
      } catch {}
      const httpErr = new Error(`API 流式请求失败 (${resp?.status ?? 0}): ${errMsg}`);
      (httpErr as any).status = resp?.status ?? 0;
      const retryMs = parseRetryAfterHeaderMs(resp?.headers);
      if (retryMs !== undefined) (httpErr as any).retryAfterMs = retryMs;
      throw httpErr;
    }
    const tool_calls = [...streamedToolCalls.entries()]
      .sort(([left], [right]) => left - right)
      .map(([, toolCall]) => toolCall);
    if (toolCallLimitExceeded) {
      while (tool_calls.length <= 5) {
        tool_calls.push({ id: `overflow-${tool_calls.length}`, type: 'function', function: { name: 'overflow', arguments: '{}' } });
      }
    }
    if (streamError) {
      const partial = stripCustomHiddenTags(reply, callCtx.hiddenOutputTags, true, callCtx.assistantPrefill);
      throw new LlmStreamInterrupted(`API 流式返回错误: ${streamError}`, partial, Boolean(reply || tool_calls.length || streamedInlineImages.length));
    }
    if (reply || tool_calls.length > 0 || streamedInlineImages.length > 0) {
      const reasoning_details = [...streamedReasoningDetails.entries()]
        .sort(([left], [right]) => left - right)
        .map(([, detail]) => detail);
      return {
        content: stripCustomHiddenTags(reply, callCtx.hiddenOutputTags, false, callCtx.assistantPrefill),
        raw_content: reply,
        ...(tool_calls.length > 0 ? { tool_calls } : {}),
        ...(reasoningContent ? { reasoning_content: reasoningContent } : {}),
        ...(reasoning_details.length > 0 ? { reasoning_details } : {}),
        ...(streamedUsage || streamedFinishReason || streamedRawFinishReason ? {
          usage: {
            ...(streamedUsage || { model: this.config.model }),
            ...(streamedFinishReason ? { finishReason: streamedFinishReason } : {}),
            ...(streamedRawFinishReason ? { rawFinishReason: streamedRawFinishReason } : {}),
          },
        } : {}),
        ...(streamedCitations.length > 0 ? { citations: streamedCitations } : {}),
        ...(streamedLogprobs.length > 0 ? { logprobs: streamedLogprobs } : {}),
        ...(streamedInlineImages.length > 0 ? { inlineImages: streamedInlineImages } : {}),
      };
    }
    try {
      const parsedFallback = JSON.parse(responseText);
      if (parsedFallback?.error) {
        const errMsg = typeof parsedFallback.error === 'string'
          ? parsedFallback.error
          : (parsedFallback.error?.message || JSON.stringify(parsedFallback.error));
        throw new Error(`API 返回错误: ${String(errMsg).slice(0, 1000)}`);
      }
      const fallbackChoice = parsedFallback?.choices?.[0];
      const fallbackMessage = fallbackChoice?.message;
      const fallback = extractOpenAiTextContent(fallbackMessage?.content)
        ?? (typeof fallbackChoice?.text === 'string' ? fallbackChoice.text : undefined);
      const cleanedFallback = typeof fallback === 'string'
        ? stripCustomHiddenTags(fallback, callCtx.hiddenOutputTags, false, callCtx.assistantPrefill)
        : '';
      if (typeof fallback === 'string' && cleanedFallback) {
        onTextDelta(cleanedFallback);
      }
      const fallbackUsage = extractOpenAIUsageStats(parsedFallback?.usage, this.config.model);
      const fallbackRawFinish = typeof fallbackChoice?.finish_reason === 'string' && fallbackChoice.finish_reason.trim()
        ? fallbackChoice.finish_reason.trim()
        : undefined;
      const fallbackFinish = normalizeLlmFinishReason(fallbackRawFinish);
      const fallbackLogprobs = extractOpenAiLogprobs(fallbackChoice?.logprobs);
      const fallbackCitations = extractOpenAiCitations(fallbackMessage);
      const fallbackInlineImages = extractOpenAiInlineImages(fallbackMessage);
      const fallbackReasoning = typeof fallbackMessage?.reasoning_content === 'string'
        ? fallbackMessage.reasoning_content
        : (typeof fallbackMessage?.reasoning === 'string' ? fallbackMessage.reasoning : undefined);
      return {
        content: cleanedFallback,
        ...(typeof fallback === 'string' ? { raw_content: fallback } : {}),
        ...(Array.isArray(fallbackMessage?.tool_calls) ? { tool_calls: fallbackMessage.tool_calls } : {}),
        ...(fallbackReasoning ? { reasoning_content: fallbackReasoning } : {}),
        ...(Array.isArray(fallbackMessage?.reasoning_details) ? { reasoning_details: fallbackMessage.reasoning_details } : {}),
        ...(fallbackUsage || fallbackFinish || fallbackRawFinish ? {
          usage: {
            ...(fallbackUsage || { model: this.config.model }),
            ...(fallbackFinish ? { finishReason: fallbackFinish } : {}),
            ...(fallbackRawFinish ? { rawFinishReason: fallbackRawFinish } : {}),
          },
        } : {}),
        ...(fallbackCitations.length > 0 ? { citations: fallbackCitations } : {}),
        ...(fallbackLogprobs.length > 0 ? { logprobs: fallbackLogprobs } : {}),
        ...(fallbackInlineImages.length > 0 ? { inlineImages: fallbackInlineImages } : {}),
      };
    } catch (fallbackErr) {
      if (fallbackErr instanceof Error && fallbackErr.message.startsWith('API 返回错误:')) {
        throw fallbackErr;
      }
    }
    return { content: '' };
  }

  private async streamOpenAIResponsesAPI(
    messages: any[],
    signal: AbortSignal | undefined,
    onTextDelta: (fullText: string) => void,
    includeTools: boolean,
    rawUrl: string,
    callCtx: LlmCallRuntimeContext,
  ): Promise<CompatibleAssistantMessage> {
    const url = rawUrl.endsWith('/responses') ? rawUrl : `${rawUrl}/responses`;
    let reply = '';
    let streamedReasoning = '';
    let completedResponse: any = null;
    let streamError = '';
    const streamedOutput = new Map<number, Record<string, any>>();

    const consumeEvent = (data: string) => {
      if (!data || data === '[DONE]') return;
      try {
        const parsed = JSON.parse(data);
        if (
          (parsed?.type === 'response.reasoning_summary_text.delta'
            || parsed?.type === 'response.reasoning_text.delta'
            || parsed?.type === 'response.reasoning.delta')
          && typeof parsed.delta === 'string'
        ) {
          streamedReasoning += parsed.delta;
          callCtx.onReasoningDelta?.(streamedReasoning);
          return;
        }
        if (parsed?.type === 'response.output_text.delta' && typeof parsed.delta === 'string') {
          reply += parsed.delta;
          onTextDelta(stripCustomHiddenTags(reply, callCtx.hiddenOutputTags, true, callCtx.assistantPrefill));
          return;
        }
        if (parsed?.type === 'response.output_item.added' || parsed?.type === 'response.output_item.done') {
          const index = Number(parsed.output_index);
          if (Number.isInteger(index) && index >= 0 && index < 100 && parsed.item && typeof parsed.item === 'object') {
            streamedOutput.set(index, parsed.item);
          }
          return;
        }
        if (parsed?.type === 'response.function_call_arguments.delta' && typeof parsed.delta === 'string') {
          const index = Number(parsed.output_index);
          if (Number.isInteger(index) && index >= 0 && index < 100) {
            const current = streamedOutput.get(index) || {
              type: 'function_call',
              id: parsed.item_id,
              call_id: parsed.call_id,
              name: parsed.name,
              arguments: '',
            };
            current.arguments = `${current.arguments || ''}${parsed.delta}`.slice(0, 20_000);
            streamedOutput.set(index, current);
          }
          return;
        }
        if ((parsed?.type === 'response.completed' || parsed?.type === 'response.incomplete') && parsed.response) {
          completedResponse = parsed.response;
          return;
        }
        if (parsed?.type === 'response.failed') {
          const message = parsed?.response?.error?.message || parsed?.error?.message;
          streamError = typeof message === 'string' ? message.slice(0, 2000) : '模型生成失败';
          return;
        }
        if (parsed?.type === 'error') {
          const message = parsed?.error?.message || parsed?.message;
          streamError = typeof message === 'string' ? message.slice(0, 2000) : '流式响应返回错误';
        }
      } catch {
        // Ignore provider keepalive records that are not JSON.
      }
    };
    let sse = createSseParser(consumeEvent);
    const consumeChunk = (chunk: string) => sse.push(chunk);

    const dedupedStreamResponsesTools = (() => {
      if (!includeTools) return [];
      const customList = Array.isArray(callCtx.customTools) ? callCtx.customTools : [];
      const customNames = new Set(customList.map((t: any) => t?.function?.name).filter(Boolean));
      const baseTools = this.hardwareToolsEnabled
        ? LLM_TOOLS.filter((t) => !customNames.has(t.function.name))
        : [];
      return toResponsesTools([...baseTools, ...customList]);
    })();
    const activeResponsesTools = dedupedStreamResponsesTools;
    const streamResponsesCustomBody = extractSafeCustomBodyOverrides(this.generation.customBody, callCtx.requestMacroContext);
    const isArkPlanStreamResp = isVolcengineArkPlanApiBaseUrl(rawUrl);
    const isOfficialOpenAiStreamResp = /(?:^|\/\/)(?:api\.)?openai\.com\b/i.test(rawUrl);
    const hasStreamReasoningEffort = Boolean(this.generation.reasoningEffort && this.generation.reasoningEffort !== 'none');
    const isStreamResponsesReasoningLocked = isArkPlanStreamResp
      || isOpenAiReasoningSamplingLockedForRequest(rawUrl, this.config.model, this.generation.reasoningEffort);
    const resolvedStreamRespEffort = resolveOpenAiReasoningEffortForModel(rawUrl, this.config.model, this.generation.reasoningEffort, true);
    let includeStreamReasoningSummary = isOfficialOpenAiStreamResp;
    let includeStreamTemp = !isStreamResponsesReasoningLocked;
    let includeStreamVerbosity = Boolean(this.generation.verbosity && this.generation.verbosity !== 'auto');
    let includeStreamWebSearch = this.generation.enableWebSearch === true && !isArkPlanStreamResp;
    const effectiveStreamRespJsonSchema = callCtx.jsonSchema || this.generation.jsonSchema;
    let includeStreamJsonSchema = Boolean(effectiveStreamRespJsonSchema?.schema);
    const cleanApiKey = sanitizeApiKeyForHeader(this.config.apiKey);
    const safeCustomHeaders = stripConflictingHeaders(
      expandCustomRequestHeaders(this.generation.customHeaders, callCtx.requestMacroContext),
      cleanApiKey ? ['authorization'] : [],
    );
    let resp!: Response;
    let responseText = '';
    for (let attempt = 0; attempt < 4; attempt += 1) {
      // Wave 71: 每次重试前重置 SSE 解析器与错误状态，防止上次 400 响应体残渣污染重试流
      sse = createSseParser(consumeEvent);
      streamError = '';
      const streamResponsesReasoning = resolvedStreamRespEffort
        ? {
            effort: resolvedStreamRespEffort,
            ...(includeStreamReasoningSummary ? { summary: 'auto' } : {}),
          }
        : undefined;
      const streamTools: Record<string, unknown>[] = [
        ...activeResponsesTools,
        ...(includeStreamWebSearch ? [{ type: 'web_search_preview' }] : []),
      ];
      const streamResponsesTextConfig: Record<string, unknown> = {
        ...(includeStreamVerbosity && this.generation.verbosity && this.generation.verbosity !== 'auto'
          ? { verbosity: this.generation.verbosity }
          : {}),
        ...(includeStreamJsonSchema && effectiveStreamRespJsonSchema?.schema
          ? {
              format: {
                type: 'json_schema',
                name: effectiveStreamRespJsonSchema.name || 'structured_output',
                ...(effectiveStreamRespJsonSchema.description ? { description: effectiveStreamRespJsonSchema.description } : {}),
                schema: effectiveStreamRespJsonSchema.schema,
                ...(effectiveStreamRespJsonSchema.strict !== undefined ? { strict: effectiveStreamRespJsonSchema.strict } : {}),
              },
            }
          : {}),
      };
      const baseStreamResponsesBody: Record<string, unknown> = {
        model: this.config.model || 'doubao-seed-2.1-lite',
        input: convertChatMessagesToResponsesInput(sanitizeOpenAiWireMessages(messages)),
        max_output_tokens: this.generation.maxTokens,
        ...(isOfficialOpenAiStreamResp ? { store: false } : {}),
        ...(isOfficialOpenAiStreamResp && this.generation.openAiServiceTier ? { service_tier: this.generation.openAiServiceTier } : {}),
        ...(includeStreamTemp ? { temperature: normalizeLlmRequestTemperature(this.config.model, this.config.temperature, this.generation.reasoningEffort) } : {}),
        ...(includeStreamTemp && typeof this.generation.topP === 'number' ? { top_p: this.generation.topP } : {}),
        stream: true,
        ...(streamResponsesReasoning ? { reasoning: streamResponsesReasoning } : {}),
        ...(isOfficialOpenAiStreamResp && this.generation.enablePromptCache && this.generation.promptCacheTtl === '1h'
          ? { prompt_cache_retention: '24h' }
          : {}),
        ...(isOfficialOpenAiStreamResp && this.generation.enablePromptCache && this.generation.openAiPromptCacheKey
          ? { prompt_cache_key: this.generation.openAiPromptCacheKey }
          : {}),
        ...(Object.keys(streamResponsesTextConfig).length > 0 ? { text: streamResponsesTextConfig } : {}),
        ...(streamTools.length > 0 ? { tools: streamTools } : {}),
      };
      const body = applyExcludeBodyParams(
        mergeCustomBodyOverrides(baseStreamResponsesBody, streamResponsesCustomBody),
        this.generation.excludeBodyParams,
      );
      const responsesProviderLabel = isArkPlanStreamResp ? '火山方舟 Responses' : (isOfficialOpenAiStreamResp ? 'OpenAI Responses' : 'Responses API');
      const streamResult = await fetchTextStreamWithTimeout(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...safeCustomHeaders,
            ...(cleanApiKey ? { Authorization: `Bearer ${cleanApiKey}` } : {}),
          },
          body: JSON.stringify(body),
          signal,
        },
        consumeChunk,
        { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: `${responsesProviderLabel} 流式请求超过 90 秒` },
      );
      resp = streamResult.response;
      responseText = streamResult.text;
      if (resp.ok) break;
      const isBad = resp.status === 400 || resp.status === 422;
      let retried = false;
      if (includeStreamTemp && isBad && /(?:temperature|top_p).*(?:unsupported|not support|only the default|only .* is allowed|does not support|not allowed|invalid)/i.test(responseText)) {
        includeStreamTemp = false;
        retried = true;
      }
      if (includeStreamVerbosity && isBad && /verbosity|text\.verbosity/i.test(responseText)) {
        includeStreamVerbosity = false;
        retried = true;
      }
      if (includeStreamWebSearch && isBad && /web_search/i.test(responseText)) {
        includeStreamWebSearch = false;
        retried = true;
      }
      if (includeStreamReasoningSummary && isBad && /reasoning.*summary|verified|organization must be verified/i.test(responseText)) {
        includeStreamReasoningSummary = false;
        retried = true;
      }
      if (includeStreamJsonSchema && isBad && /text\.format|json_schema|response_format|structured|schema/i.test(responseText)) {
        includeStreamJsonSchema = false;
        retried = true;
      }
      if (!retried || reply.length > 0) break;
    }
    sse.flush();
    const responsesErrLabel = isArkPlanStreamResp ? '火山方舟 Responses' : (isOfficialOpenAiStreamResp ? 'OpenAI Responses' : 'Responses API');
    if (!resp.ok) {
      let errMsg = responseText.slice(0, 2000);
      try {
        const parsedError = JSON.parse(responseText);
        errMsg = typeof parsedError?.error?.message === 'string' ? parsedError.error.message.slice(0, 2000) : errMsg;
      } catch {}
      const err = new Error(`${responsesErrLabel} 请求失败 (${resp.status}): ${errMsg}`);
      (err as any).status = resp.status;
      const retryAfterMs = parseRetryAfterHeaderMs(resp.headers);
      if (retryAfterMs !== undefined) (err as any).retryAfterMs = retryAfterMs;
      throw err;
    }
    if (streamError) throw new LlmStreamInterrupted(`${responsesErrLabel} 请求失败: ${streamError}`,
      stripCustomHiddenTags(reply, callCtx.hiddenOutputTags, true, callCtx.assistantPrefill), Boolean(reply || streamedOutput.size));

    if (!completedResponse && streamedOutput.size === 0) {
      try {
        completedResponse = JSON.parse(responseText);
      } catch {}
    }
    const normalized = normalizeOpenAIResponsesMessage(completedResponse || {
      output: [...streamedOutput.entries()]
        .sort(([left], [right]) => left - right)
        .map(([, item]) => item),
    });
    const rawContent = completedResponse && normalized.content ? normalized.content : (reply || normalized.content || '');
    const content = stripCustomHiddenTags(rawContent, callCtx.hiddenOutputTags, false, callCtx.assistantPrefill);
    if (rawContent !== reply && content) onTextDelta(content);
    const respUsage = extractOpenAIUsageStats(completedResponse?.usage, this.config.model);
    const rawRespFinish = typeof completedResponse?.incomplete_details?.reason === 'string'
      ? completedResponse.incomplete_details.reason
      : undefined;
    const respFinish = normalizeLlmFinishReason(
      rawRespFinish
      ?? (completedResponse?.status === 'completed' ? 'stop' : undefined),
    );
    const mergedReasoning = (normalized.reasoning_content || streamedReasoning).trim();
    return {
      ...normalized,
      content,
      raw_content: rawContent,
      ...(mergedReasoning ? { reasoning_content: mergedReasoning } : {}),
      ...(respUsage || respFinish || rawRespFinish ? {
        usage: {
          ...(respUsage || { model: this.config.model }),
          ...(respFinish ? { finishReason: respFinish } : {}),
          ...(rawRespFinish ? { rawFinishReason: rawRespFinish } : {}),
        },
      } : {}),
    };
  }
}
