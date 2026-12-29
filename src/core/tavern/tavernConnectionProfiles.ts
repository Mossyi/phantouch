import { parseCustomModelApiBaseUrl } from '../apiBaseUrl';
import { normalizeInstructTemplate, type InstructTemplateId } from '../ai/instructTemplates';
import { loadTavernJailbreakConfig, saveTavernJailbreakConfig } from './tavernJailbreak';
import type { TavernReasoningPresetId } from './tavernReasoningTemplates';
import type { TavernApiProtocol, TavernModelConfig, TavernReasoningEffort } from './tavernTypes';

export const TAVERN_CONNECTION_PROFILES_KEY = 'ycy_tavern_connection_profiles_v1';
export const MAX_TAVERN_CONNECTION_PROFILES = 20;

const DZMM_CARD_CHAT_BASE_URL = 'https://api.sillytraven.dev/api/xiaoshuoai/ext/v2';
const BLOCKED_HEADER_KEYS = new Set(['host', 'content-length', 'transfer-encoding', 'connection', 'origin', 'referer', 'cookie', 'keep-alive', 'upgrade']);
const BLOCKED_BODY_KEYS = new Set(['messages', 'contents', 'input', 'model', 'stream', 'tools', 'system', 'systemInstruction']);

export interface TavernConnectionProfile {
  id: string;
  name: string;
  provider: 'dzmm' | 'custom';
  protocol: TavernApiProtocol;
  baseUrl: string;
  apiKey: string;
  rememberApiKey: boolean;
  model: string;
  userName: string;
  reasoningEffort?: TavernReasoningEffort;
  verbosity?: 'auto' | 'low' | 'medium' | 'high';
  requestImageResolution?: 'auto' | 'low' | 'high';
  thinkingBudget?: number;
  enablePromptCache?: boolean;
  promptCacheTtl?: '5m' | '1h';
  /** Wave 59: ST 可配置 Prompt 缓存滚动深度（0..10，默认 2） */
  cachingAtDepth?: number;
  enableWebSearch?: boolean;
  openAiServiceTier?: 'auto' | 'default' | 'flex' | 'priority';
  openAiTokenLimitParameter?: 'auto' | 'max_tokens' | 'max_completion_tokens';
  openAiPromptCacheKey?: string;
  enableGeminiUrlContext?: boolean;
  geminiMediaResolution?: 'low' | 'medium' | 'high';
  requestImageAspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  enableLogprobs?: boolean;
  enableToolCalling?: boolean;
  /** Wave 74: 持久化并恢复工具调用最大递归轮次（1..10） */
  toolRecursionLimit?: number;
  excludeBodyParams?: string[];
  openRouterMiddleOut?: 'auto' | 'on' | 'off';
  openRouterProviders?: string[];
  openRouterIgnoreProviders?: string[];
  openRouterOnlyProviders?: string[];
  openRouterQuantizations?: string[];
  openRouterAllowFallbacks?: boolean;
  openRouterSort?: 'price' | 'throughput' | 'latency';
  openRouterDataCollection?: 'allow' | 'deny';
  openRouterFallbackModels?: string[];
  /** ST 1.19 `bind_preset_to_connection`：切换该连接方案时自动联动切换的破甲/编排预设 ID */
  boundPresetId?: string;
  /** ST 1.19 `connection-manager`：切换方案时联动的正则预设 ID */
  boundRegexPresetId?: string;
  /** ST 1.19 `connection-manager`：切换方案时联动的思维链模板 ID */
  boundReasoningTemplateId?: TavernReasoningPresetId;
  /** ST 1.19 `connection-manager`：切换方案时联动的全局自定义停止词 */
  boundStoppingStrings?: string[];
  /** ST 1.19 `connection-manager`：切换方案时联动的开头引导（Start Reply With / userPromptBias） */
  boundStartReplyWith?: string;
  /** 故障自动切换（Failover）备选连接方案 ID */
  fallbackProfileId?: string;
  topK?: number;
  minP?: number;
  repetitionPenalty?: number;
  seed?: number;
  logitBias?: Record<string, number>;
  dryMultiplier?: number;
  dryBase?: number;
  dryAllowedLength?: number;
  drySequenceBreakers?: string;
  xtcProbability?: number;
  xtcThreshold?: number;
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
  updatedAt: number;
}

const transientProfileKeys = new Map<string, { apiKey: string; origin: string }>();

const getProfileOrigin = (baseUrl: string): string => {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return '';
  }
};

const sanitizeId = (value: unknown, fallback: string): string => {
  const s = typeof value === 'string' ? value.trim() : '';
  return /^[a-zA-Z0-9_-]{1,80}$/.test(s) ? s : fallback;
};

export const normalizeProtocol = (value: unknown): TavernApiProtocol => (
  value === 'anthropic' || value === 'gemini' || value === 'text_completion' ? value : 'openai'
);

export const normalizeReasoningEffort = (value: unknown): TavernReasoningEffort | undefined => (
  value === 'none' || value === 'minimal' || value === 'low' || value === 'medium' || value === 'high' || value === 'xhigh' || value === 'max'
    ? value
    : undefined
);

export const normalizeThinkingBudget = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return undefined;
  if (num === 0) return 0;
  return Math.min(32_768, Math.max(128, Math.round(num)));
};

export const normalizeBoundedNumber = (value: unknown, min: number, max: number, decimals = 3): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num)) return undefined;
  const clamped = Math.min(max, Math.max(min, num));
  const scale = 10 ** decimals;
  return Math.round(clamped * scale) / scale;
};

export const normalizeSeed = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0 || num > 2_147_483_647) return undefined;
  return num;
};

export const normalizeLogitBias = (value: unknown): Record<string, number> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, number> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (count >= 64) break;
    const key = String(rawKey || '').trim().slice(0, 40);
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const num = Number(rawVal);
    if (!Number.isFinite(num)) continue;
    out[key] = Math.min(100, Math.max(-100, Math.round(num * 100) / 100));
    count += 1;
  }
  return count > 0 ? out : undefined;
};

export const normalizeCustomHeaders = (value: unknown): Record<string, string> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (count >= 10) break;
    const key = String(rawKey || '').trim().slice(0, 80);
    if (!key || !/^[a-zA-Z0-9_-]+$/.test(key) || BLOCKED_HEADER_KEYS.has(key.toLowerCase())) continue;
    if (typeof rawVal !== 'string') continue;
    const val = rawVal.replace(/[\r\n\0]/g, '').trim().slice(0, 500);
    if (!val) continue;
    out[key] = val;
    count += 1;
  }
  return count > 0 ? out : undefined;
};

export const normalizeCustomBody = (value: unknown): Record<string, unknown> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (count >= 20) break;
    const key = String(rawKey || '').trim().slice(0, 80);
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype' || BLOCKED_BODY_KEYS.has(key)) continue;
    if (rawVal === undefined) continue;
    out[key] = rawVal;
    count += 1;
  }
  if (count === 0) return undefined;
  try {
    const serialized = JSON.stringify(out);
    if (serialized.length > 8_000) return undefined;
    return JSON.parse(serialized) as Record<string, unknown>;
  } catch {
    return undefined;
  }
};

export const normalizeConnectionProfile = (value: unknown, index = 0): TavernConnectionProfile | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const provider: 'dzmm' | 'custom' = raw.provider === 'dzmm' ? 'dzmm' : 'custom';
  const baseUrl = provider === 'dzmm'
    ? DZMM_CARD_CHAT_BASE_URL
    : parseCustomModelApiBaseUrl(raw.baseUrl);
  if (!baseUrl) return null;
  const id = sanitizeId(raw.id, `conn_${Date.now().toString(36)}_${index}`);
  const rememberApiKey = raw.rememberApiKey === true;
  const storedKey = rememberApiKey && typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 4000) : '';
  const model = typeof raw.model === 'string' && raw.model.trim()
    ? raw.model.trim().slice(0, 200)
    : (provider === 'dzmm' ? 'nalang-max-0826-16k' : 'gpt-4o');
  const name = typeof raw.name === 'string' && raw.name.trim()
    ? raw.name.trim().slice(0, 48)
    : `${provider === 'dzmm' ? 'DZMM' : normalizeProtocol(raw.protocol).toUpperCase()} · ${model.slice(0, 24)}`;
  const reasoningEffort = normalizeReasoningEffort(raw.reasoningEffort);
  const thinkingBudget = normalizeThinkingBudget(raw.thinkingBudget);
  const topK = normalizeBoundedNumber(raw.topK, 1, 500, 0);
  const minP = normalizeBoundedNumber(raw.minP, 0, 1, 3);
  const repetitionPenalty = normalizeBoundedNumber(raw.repetitionPenalty, 0.5, 2, 3);
  const seed = normalizeSeed(raw.seed);
  const logitBias = normalizeLogitBias(raw.logitBias);
  const dryMultiplier = normalizeBoundedNumber(raw.dryMultiplier, 0, 5, 2);
  const dryBase = normalizeBoundedNumber(raw.dryBase, 1, 4, 2);
  const dryAllowedLength = normalizeBoundedNumber(raw.dryAllowedLength, 1, 20, 0);
  const xtcProbability = normalizeBoundedNumber(raw.xtcProbability, 0, 1, 3);
  const xtcThreshold = normalizeBoundedNumber(raw.xtcThreshold, 0, 0.5, 3);
  const dynamicTemperature = raw.dynamicTemperature === true;
  const minTemp = normalizeBoundedNumber(raw.minTemp, 0, 2, 2);
  const maxTemp = normalizeBoundedNumber(raw.maxTemp, 0, 5, 2);
  const cfgScale = normalizeBoundedNumber(raw.cfgScale, 1, 10, 2);
  const negativePrompt = typeof raw.negativePrompt === 'string' && raw.negativePrompt.trim()
    ? raw.negativePrompt.trim().slice(0, 2_000)
    : undefined;
  const instructTemplate = normalizeInstructTemplate(raw.instructTemplate);
  const customHeaders = normalizeCustomHeaders(raw.customHeaders);
  const customBody = normalizeCustomBody(raw.customBody);
  const promptCacheTtl: '5m' | '1h' | undefined = raw.promptCacheTtl === '1h' ? '1h' : (raw.promptCacheTtl === '5m' ? '5m' : undefined);
  const rawCacheDepth = raw.cachingAtDepth;
  const cachingAtDepth = rawCacheDepth !== undefined && rawCacheDepth !== null && rawCacheDepth !== '' && Number.isFinite(Number(rawCacheDepth))
    ? Math.min(10, Math.max(0, Math.round(Number(rawCacheDepth))))
    : undefined;
  const excludeBodyParams = Array.isArray(raw.excludeBodyParams)
    ? [...new Set(
      raw.excludeBodyParams
        .map((k) => String(k || '').trim())
        .filter((k) => /^[a-zA-Z0-9_.-]{1,64}$/.test(k)),
    )].slice(0, 32)
    : undefined;
  const openRouterMiddleOut: 'auto' | 'on' | 'off' | undefined = (
    raw.openRouterMiddleOut === 'on' || raw.openRouterMiddleOut === 'off' || raw.openRouterMiddleOut === 'auto'
      ? raw.openRouterMiddleOut
      : undefined
  );
  const openRouterProviders = Array.isArray(raw.openRouterProviders)
    ? [...new Set(
      raw.openRouterProviders
        .map((p) => String(p || '').trim().slice(0, 48))
        .filter(Boolean),
    )].slice(0, 12)
    : undefined;
  const openRouterIgnoreProviders = Array.isArray(raw.openRouterIgnoreProviders)
    ? [...new Set(
      raw.openRouterIgnoreProviders
        .map((p) => String(p || '').trim().slice(0, 48))
        .filter(Boolean),
    )].slice(0, 12)
    : undefined;
  const openRouterQuantizations = Array.isArray(raw.openRouterQuantizations)
    ? [...new Set(
      raw.openRouterQuantizations
        .map((q) => String(q || '').trim().slice(0, 24))
        .filter(Boolean),
    )].slice(0, 12)
    : undefined;
  const boundPresetId = typeof raw.boundPresetId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.boundPresetId.trim())
    ? raw.boundPresetId.trim()
    : undefined;
  const fallbackProfileId = typeof raw.fallbackProfileId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.fallbackProfileId.trim()) && raw.fallbackProfileId.trim() !== id
    ? raw.fallbackProfileId.trim()
    : undefined;
  const updatedAtRaw = Number(raw.updatedAt);

  return {
    id,
    name,
    provider,
    protocol: provider === 'dzmm' ? 'openai' : normalizeProtocol(raw.protocol),
    baseUrl,
    apiKey: storedKey,
    rememberApiKey,
    model,
    userName: typeof raw.userName === 'string' && raw.userName.trim() ? raw.userName.trim().slice(0, 40) : '旅人',
    ...(reasoningEffort ? { reasoningEffort } : {}),
    ...(raw.verbosity === 'auto' || raw.verbosity === 'low' || raw.verbosity === 'medium' || raw.verbosity === 'high' ? { verbosity: raw.verbosity } : {}),
    ...(raw.requestImageResolution === 'auto' || raw.requestImageResolution === 'low' || raw.requestImageResolution === 'high' ? { requestImageResolution: raw.requestImageResolution } : {}),
    ...(thinkingBudget !== undefined ? { thinkingBudget } : {}),
    ...(raw.enablePromptCache === true ? { enablePromptCache: true } : {}),
    ...(promptCacheTtl ? { promptCacheTtl } : {}),
    ...(cachingAtDepth !== undefined ? { cachingAtDepth } : {}),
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
    ...(raw.requestImageAspectRatio === '1:1' || raw.requestImageAspectRatio === '16:9' || raw.requestImageAspectRatio === '9:16' || raw.requestImageAspectRatio === '4:3' || raw.requestImageAspectRatio === '3:4'
      ? { requestImageAspectRatio: raw.requestImageAspectRatio }
      : {}),
    ...(raw.enableLogprobs === true ? { enableLogprobs: true } : {}),
    ...(raw.enableToolCalling === true ? { enableToolCalling: true } : {}),
    ...(Number.isFinite(Number(raw.toolRecursionLimit)) && Number(raw.toolRecursionLimit) >= 1
      ? { toolRecursionLimit: Math.min(10, Math.max(1, Math.round(Number(raw.toolRecursionLimit)))) }
      : {}),
    ...(excludeBodyParams && excludeBodyParams.length > 0 ? { excludeBodyParams } : {}),
    ...(openRouterMiddleOut ? { openRouterMiddleOut } : {}),
    ...(openRouterProviders && openRouterProviders.length > 0 ? { openRouterProviders } : {}),
    ...(openRouterIgnoreProviders && openRouterIgnoreProviders.length > 0 ? { openRouterIgnoreProviders } : {}),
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
    ...(openRouterQuantizations && openRouterQuantizations.length > 0 ? { openRouterQuantizations } : {}),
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
    ...(boundPresetId ? { boundPresetId } : {}),
    ...(typeof raw.boundRegexPresetId === 'string' && raw.boundRegexPresetId.trim()
      ? { boundRegexPresetId: raw.boundRegexPresetId.trim().slice(0, 80) }
      : {}),
    ...(typeof raw.boundReasoningTemplateId === 'string'
      && ['auto', 'think_xml', 'think_xml_compact', 'thinking_xml', 'thought_xml', 'gemma4', 'openai_harmony', 'bracket_thought', 'thinking_process', 'zh_bracket', 'custom'].includes(raw.boundReasoningTemplateId)
      ? { boundReasoningTemplateId: raw.boundReasoningTemplateId as TavernReasoningPresetId }
      : {}),
    ...(Array.isArray(raw.boundStoppingStrings)
      ? {
          boundStoppingStrings: [...new Set(
            raw.boundStoppingStrings
              .filter((s: unknown): s is string => typeof s === 'string' && s.length > 0)
              .map((s: string) => s.slice(0, 80)),
          )].slice(0, 8),
        }
      : {}),
    ...(typeof raw.boundStartReplyWith === 'string'
      ? { boundStartReplyWith: raw.boundStartReplyWith.slice(0, 300) }
      : {}),
    ...(fallbackProfileId ? { fallbackProfileId } : {}),
    ...(topK !== undefined ? { topK } : {}),
    ...(minP !== undefined ? { minP } : {}),
    ...(repetitionPenalty !== undefined ? { repetitionPenalty } : {}),
    ...(seed !== undefined ? { seed } : {}),
    ...(logitBias ? { logitBias } : {}),
    ...(dryMultiplier !== undefined && dryMultiplier > 0 ? { dryMultiplier } : {}),
    ...(dryBase !== undefined ? { dryBase } : {}),
    ...(dryAllowedLength !== undefined ? { dryAllowedLength } : {}),
    ...(typeof raw.drySequenceBreakers === 'string' && raw.drySequenceBreakers.trim() ? { drySequenceBreakers: raw.drySequenceBreakers.trim().slice(0, 200) } : {}),
    ...(xtcProbability !== undefined && xtcProbability > 0 ? { xtcProbability } : {}),
    ...(xtcThreshold !== undefined ? { xtcThreshold } : {}),
    ...(() => {
      const topNSigma = normalizeBoundedNumber(raw.topNSigma, 0, 5, 2);
      const typicalP = normalizeBoundedNumber(raw.typicalP, 0, 1, 3);
      const topA = normalizeBoundedNumber(raw.topA, 0, 1, 3);
      const tfsZ = normalizeBoundedNumber(raw.tfsZ, 0, 1, 3);
      const smoothingFactor = normalizeBoundedNumber(raw.smoothingFactor, 0, 2, 2);
      const mirostatTau = normalizeBoundedNumber(raw.mirostatTau, 0, 10, 2);
      const mirostatEta = normalizeBoundedNumber(raw.mirostatEta, 0, 1, 3);
      return {
        ...(topNSigma !== undefined && topNSigma > 0 ? { topNSigma } : {}),
        ...(typicalP !== undefined && typicalP > 0 && typicalP < 1 ? { typicalP } : {}),
        ...(topA !== undefined && topA > 0 ? { topA } : {}),
        ...(tfsZ !== undefined && tfsZ > 0 && tfsZ < 1 ? { tfsZ } : {}),
        ...(smoothingFactor !== undefined && smoothingFactor > 0 ? { smoothingFactor } : {}),
        ...(raw.mirostatMode === 1 || raw.mirostatMode === 2 ? { mirostatMode: raw.mirostatMode } : {}),
        ...(mirostatTau !== undefined && mirostatTau > 0 ? { mirostatTau } : {}),
        ...(mirostatEta !== undefined && mirostatEta > 0 ? { mirostatEta } : {}),
      };
    })(),
    ...(raw.banEosToken === true ? { banEosToken: true } : {}),
    ...(dynamicTemperature ? { dynamicTemperature: true } : {}),
    ...(minTemp !== undefined ? { minTemp } : {}),
    ...(maxTemp !== undefined ? { maxTemp } : {}),
    ...(cfgScale !== undefined && cfgScale > 1 ? { cfgScale } : {}),
    ...(negativePrompt ? { negativePrompt } : {}),
    ...(instructTemplate ? { instructTemplate } : {}),
    ...(customHeaders ? { customHeaders } : {}),
    ...(customBody ? { customBody } : {}),
    updatedAt: Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? Math.round(updatedAtRaw) : Date.now(),
  };
};

export const loadTavernConnectionProfiles = (): TavernConnectionProfile[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_CONNECTION_PROFILES_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: TavernConnectionProfile[] = [];
    for (let i = 0; i < raw.length && out.length < MAX_TAVERN_CONNECTION_PROFILES; i += 1) {
      const normalized = normalizeConnectionProfile(raw[i], i);
      if (!normalized || seen.has(normalized.id)) continue;
      seen.add(normalized.id);
      const transientEntry = transientProfileKeys.get(normalized.id);
      const transientKey = transientEntry && transientEntry.origin === getProfileOrigin(normalized.baseUrl)
        ? transientEntry.apiKey
        : '';
      out.push({
        ...normalized,
        apiKey: normalized.apiKey || transientKey || '',
      });
    }
    return out;
  } catch {
    return [];
  }
};

export const saveTavernConnectionProfiles = (profiles: TavernConnectionProfile[]): boolean => {
  const sanitized: TavernConnectionProfile[] = [];
  const seen = new Set<string>();
  const pendingTransientUpdates: Array<[string, { apiKey: string; origin: string } | null]> = [];
  for (let i = 0; i < profiles.length && sanitized.length < MAX_TAVERN_CONNECTION_PROFILES; i += 1) {
    const item = profiles[i];
    const normalized = normalizeConnectionProfile(item, i);
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    if (item.apiKey && item.apiKey.trim() && !normalized.rememberApiKey) {
      pendingTransientUpdates.push([normalized.id, { apiKey: item.apiKey.trim().slice(0, 4000), origin: getProfileOrigin(normalized.baseUrl) }]);
    } else {
      pendingTransientUpdates.push([normalized.id, null]);
    }
    sanitized.push(normalized);
  }
  const commitTransientKeys = () => {
    for (const [id, keyVal] of pendingTransientUpdates) {
      if (keyVal !== null) transientProfileKeys.set(id, keyVal);
      else transientProfileKeys.delete(id);
    }
    for (const existingId of [...transientProfileKeys.keys()]) {
      if (!seen.has(existingId)) transientProfileKeys.delete(existingId);
    }
  };
  if (typeof localStorage === 'undefined') {
    commitTransientKeys();
    return true;
  }
  try {
    localStorage.setItem(TAVERN_CONNECTION_PROFILES_KEY, JSON.stringify(sanitized));
    commitTransientKeys();
    return true;
  } catch {
    return false;
  }
};

export const createConnectionProfileFromConfig = (
  config: TavernModelConfig,
  name: string,
  existingId?: string,
  boundPresetId?: string,
  fallbackProfileId?: string,
): TavernConnectionProfile | null => {
  if (config.provider === 'system') return null;
  const id = existingId && /^[a-zA-Z0-9_-]{1,80}$/.test(existingId)
    ? existingId
    : `conn_${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 16) : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`}`;
  const effectiveFallbackId = fallbackProfileId ?? config.fallbackProfileId;
  const normalized = normalizeConnectionProfile({
    ...config,
    ...(boundPresetId ? { boundPresetId } : {}),
    ...(effectiveFallbackId ? { fallbackProfileId: effectiveFallbackId } : {}),
    id,
    name: name.trim() || `${config.provider === 'dzmm' ? 'DZMM' : (config.protocol || 'openai').toUpperCase()} · ${config.model}`,
    updatedAt: Date.now(),
  });
  if (!normalized) return null;
  return {
    ...normalized,
    apiKey: config.apiKey.trim().slice(0, 4000),
  };
};

export const upsertTavernConnectionProfile = (
  profile: TavernConnectionProfile,
): { profiles: TavernConnectionProfile[]; saved: boolean } => {
  const current = loadTavernConnectionProfiles();
  const next = [profile, ...current.filter((item) => item.id !== profile.id)].slice(0, MAX_TAVERN_CONNECTION_PROFILES);
  const saved = saveTavernConnectionProfiles(next);
  return { profiles: loadTavernConnectionProfiles(), saved };
};

export const deleteTavernConnectionProfile = (id: string): TavernConnectionProfile[] => {
  const next = loadTavernConnectionProfiles().filter((item) => item.id !== id);
  if (saveTavernConnectionProfiles(next)) {
    transientProfileKeys.delete(id);
  }
  return loadTavernConnectionProfiles();
};

export const applyConnectionProfileToConfig = (profile: TavernConnectionProfile): TavernModelConfig => ({
  provider: profile.provider,
  protocol: profile.protocol,
  activeProfileId: profile.id,
  fallbackProfileId: profile.fallbackProfileId,
  apiKey: profile.apiKey,
  baseUrl: profile.baseUrl,
  model: profile.model,
  userName: profile.userName,
  rememberApiKey: profile.rememberApiKey,
  reasoningEffort: profile.reasoningEffort,
  verbosity: profile.verbosity,
  requestImageResolution: profile.requestImageResolution,
  thinkingBudget: profile.thinkingBudget,
  enablePromptCache: profile.enablePromptCache,
  promptCacheTtl: profile.promptCacheTtl,
  cachingAtDepth: profile.cachingAtDepth,
  enableWebSearch: profile.enableWebSearch,
  openAiServiceTier: profile.openAiServiceTier,
  openAiTokenLimitParameter: profile.openAiTokenLimitParameter,
  openAiPromptCacheKey: profile.openAiPromptCacheKey,
  enableGeminiUrlContext: profile.enableGeminiUrlContext,
  geminiMediaResolution: profile.geminiMediaResolution,
  requestImageAspectRatio: profile.requestImageAspectRatio,
  enableLogprobs: profile.enableLogprobs,
  enableToolCalling: profile.enableToolCalling,
  toolRecursionLimit: profile.toolRecursionLimit,
  excludeBodyParams: profile.excludeBodyParams ? [...profile.excludeBodyParams] : undefined,
  openRouterMiddleOut: profile.openRouterMiddleOut,
  openRouterProviders: profile.openRouterProviders ? [...profile.openRouterProviders] : undefined,
  openRouterIgnoreProviders: profile.openRouterIgnoreProviders ? [...profile.openRouterIgnoreProviders] : undefined,
  openRouterOnlyProviders: profile.openRouterOnlyProviders ? [...profile.openRouterOnlyProviders] : undefined,
  openRouterQuantizations: profile.openRouterQuantizations ? [...profile.openRouterQuantizations] : undefined,
  openRouterAllowFallbacks: profile.openRouterAllowFallbacks,
  openRouterSort: profile.openRouterSort,
  openRouterDataCollection: profile.openRouterDataCollection,
  openRouterFallbackModels: profile.openRouterFallbackModels ? [...profile.openRouterFallbackModels] : undefined,
  topK: profile.topK,
  minP: profile.minP,
  repetitionPenalty: profile.repetitionPenalty,
  seed: profile.seed,
  logitBias: profile.logitBias,
  dryMultiplier: profile.dryMultiplier,
  dryBase: profile.dryBase,
  dryAllowedLength: profile.dryAllowedLength,
  drySequenceBreakers: profile.drySequenceBreakers,
  xtcProbability: profile.xtcProbability,
  xtcThreshold: profile.xtcThreshold,
  topNSigma: profile.topNSigma,
  typicalP: profile.typicalP,
  topA: profile.topA,
  tfsZ: profile.tfsZ,
  smoothingFactor: profile.smoothingFactor,
  mirostatMode: profile.mirostatMode,
  mirostatTau: profile.mirostatTau,
  mirostatEta: profile.mirostatEta,
  banEosToken: profile.banEosToken,
  dynamicTemperature: profile.dynamicTemperature,
  minTemp: profile.minTemp,
  maxTemp: profile.maxTemp,
  cfgScale: profile.cfgScale,
  negativePrompt: profile.negativePrompt,
  instructTemplate: profile.instructTemplate,
  customHeaders: profile.customHeaders,
  customBody: profile.customBody,
});

/**
 * 为酒馆中所有非主回复的辅助请求（记忆摘要、回复建议、AI 写卡、生图提示词、Prompt 试跑、连通性测试）
 * 统一构造自定义协议与请求头参数，确保切换 Claude / Gemini 原生协议及参数排除后全部功能一致可用。
 */
export const buildTavernAuxiliaryLlmGenerationOptions = (
  config: TavernModelConfig,
): {
  protocol?: TavernApiProtocol;
  instructTemplate?: InstructTemplateId;
  excludeBodyParams?: string[];
  customHeaders?: Record<string, string>;
  customBody?: Record<string, unknown>;
} | undefined => {
  if (config.provider !== 'custom') return undefined;
  return {
    ...(config.protocol ? { protocol: config.protocol } : {}),
    ...(config.instructTemplate ? { instructTemplate: config.instructTemplate } : {}),
    ...(config.excludeBodyParams && config.excludeBodyParams.length > 0 ? { excludeBodyParams: config.excludeBodyParams } : {}),
    ...(config.customHeaders ? { customHeaders: config.customHeaders } : {}),
    ...(config.customBody ? { customBody: config.customBody } : {}),
  };
};

/**
 * ST 1.19 `bind_preset_to_connection`：当切换已绑定破甲/编排预设的连接方案时，自动启用并切换到对应预设。
 * 返回被联动激活的预设名称；未绑定或预设不存在时返回 null。
 */
export const activateConnectionProfileBoundPreset = (
  profile: Pick<
    TavernConnectionProfile,
    'boundPresetId' | 'boundRegexPresetId' | 'boundReasoningTemplateId' | 'boundStoppingStrings' | 'boundStartReplyWith'
  >,
): string | null => {
  if (!profile.boundPresetId) return null;
  const jb = loadTavernJailbreakConfig();
  const matched = jb.presets.find((p) => p.id === profile.boundPresetId);
  if (!matched) return null;
  saveTavernJailbreakConfig({
    ...jb,
    enabled: true,
    activePresetId: matched.id,
  });
  return matched.name;
};

export interface FullProfileSnapshotApplyResult {
  presetName?: string;
  regexPresetName?: string;
  updatedGenerationFields: string[];
}

/**
 * ST 1.19 `connection-manager` 全栈快照一键联动：
 * 切换连接方案时一次性同步破甲预设、正则方案、思维链模板、全局停止词与回复开头引导。
 */
export const applyConnectionProfileFullSnapshot = (
  profile: TavernConnectionProfile,
  hooks: {
    applyRegexPreset?: (regexPresetId: string) => { presetName: string; enabledCount: number } | null;
    updateGenerationConfig?: (patch: {
      reasoningTemplateId?: TavernConnectionProfile['boundReasoningTemplateId'];
      customStoppingStrings?: string[];
      userPromptBias?: string;
    }) => void;
  } = {},
): FullProfileSnapshotApplyResult => {
  const result: FullProfileSnapshotApplyResult = { updatedGenerationFields: [] };
  const presetName = activateConnectionProfileBoundPreset(profile);
  if (presetName) result.presetName = presetName;

  if (profile.boundRegexPresetId && hooks.applyRegexPreset) {
    const rx = hooks.applyRegexPreset(profile.boundRegexPresetId);
    if (rx) result.regexPresetName = rx.presetName;
  }

  const genPatch: {
    reasoningTemplateId?: TavernConnectionProfile['boundReasoningTemplateId'];
    customStoppingStrings?: string[];
    userPromptBias?: string;
  } = {};
  if (profile.boundReasoningTemplateId) {
    genPatch.reasoningTemplateId = profile.boundReasoningTemplateId;
    result.updatedGenerationFields.push('思维链模板');
  }
  if (profile.boundStoppingStrings !== undefined) {
    genPatch.customStoppingStrings = [...profile.boundStoppingStrings];
    result.updatedGenerationFields.push('停止词');
  }
  if (profile.boundStartReplyWith !== undefined) {
    genPatch.userPromptBias = profile.boundStartReplyWith;
    result.updatedGenerationFields.push('开头引导');
  }
  if (result.updatedGenerationFields.length > 0 && hooks.updateGenerationConfig) {
    hooks.updateGenerationConfig(genPatch);
  }
  return result;
};

/**
 * Wave 50 (ST `CharacterLocks` / Connection Manager):
 * 切换角色卡进入聊天时，解析该卡是否绑定了专属连接方案 (`preferredProfileId`) 或专属破甲预设 (`preferredPresetId`)，
 * 仅在目标存在且与当前激活配置不同时返回需执行的切换计划（幂等不重复触发）。
 */
export const resolveCardAutoBindPlan = (
  card: { preferredProfileId?: string; preferredPresetId?: string } | null | undefined,
  profiles: readonly TavernConnectionProfile[],
  jailbreakConfig: { enabled: boolean; activePresetId?: string; presets: ReadonlyArray<{ id: string; name: string }> },
  currentModelConfig: Pick<TavernModelConfig, 'activeProfileId'>,
): {
  profileToApply: TavernConnectionProfile | null;
  presetToApply: { id: string; name: string } | null;
} => {
  if (!card) return { profileToApply: null, presetToApply: null };
  let profileToApply: TavernConnectionProfile | null = null;
  if (card.preferredProfileId && currentModelConfig.activeProfileId !== card.preferredProfileId) {
    profileToApply = profiles.find((p) => p.id === card.preferredProfileId) || null;
  }
  let presetToApply: { id: string; name: string } | null = null;
  if (card.preferredPresetId) {
    const matched = jailbreakConfig.presets.find((p) => p.id === card.preferredPresetId) || null;
    if (matched && (profileToApply || !jailbreakConfig.enabled || jailbreakConfig.activePresetId !== matched.id)) {
      presetToApply = { id: matched.id, name: matched.name };
    }
  }
  return { profileToApply, presetToApply };
};
