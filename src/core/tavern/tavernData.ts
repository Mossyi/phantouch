import { normalizeMessageEditHistory } from './tavernMessageEditHistory';
import { maxTavernMessageImages, MAX_TAVERN_MESSAGE_AUDIO_LABELS, MAX_TAVERN_MESSAGE_CONTENT_CHARS, MAX_TAVERN_MESSAGE_ID_CHARS, MAX_TAVERN_SESSION_CONTENT_CHARS } from './tavernMessageAttachmentLimits';
import { TavernCharacterCard, TavernCharacterExpressions, TavernEmotionKey, TavernGroupScene, TavernImageModelConfig, TavernMessageUsage, TavernModelConfig, TavernPlayerPreset, TavernPlayerProfile, TavernSession, TavernVoiceSettings } from './tavernTypes';
import { unbindOrRemoveWorldbooksForCard } from './tavernWorldbooks';
import {
  normalizeBoundedNumber,
  normalizeCustomBody,
  normalizeCustomHeaders,
  normalizeLogitBias,
  normalizeProtocol,
  normalizeReasoningEffort,
  normalizeSeed,
  normalizeThinkingBudget,
} from './tavernConnectionProfiles';
import { normalizeInstructTemplate } from '../ai/instructTemplates';
import { TAVERN_EMOTION_KEYS } from './tavernEmotions';
import {
  DEFAULT_SILICONFLOW_IMAGE_MODEL,
  DEFAULT_SILICONFLOW_IMAGE_SIZE,
  DEFAULT_SILICONFLOW_IMAGE_STEPS,
  LOCAL_SD_DEFAULT_BASE_URL,
  LOCAL_SD_DEFAULT_CFG_SCALE,
  LOCAL_SD_DEFAULT_BACKEND,
  LOCAL_SD_DEFAULT_HEIGHT,
  LOCAL_SD_DEFAULT_SAMPLER,
  LOCAL_SD_DEFAULT_WIDTH,
  isSiliconflowImageModel,
  normalizeLocalSdCfgScale,
  normalizeLocalSdBackend,
  normalizeLocalSdDimension,
  normalizeLocalSdSampler,
  normalizeLocalSdScheduler,
  normalizeLocalSdSteps,
  normalizeSiliconflowImageSeed,
  normalizeSiliconflowImageSize,
  normalizeSiliconflowImageSteps,
  normalizeSiliconflowNegativePrompt,
  SILICONFLOW_IMAGE_BASE_URL,
} from './tavernImageModels';
import { parseApiBaseUrl, parseCustomModelApiBaseUrl, parseLocalNetworkApiBaseUrl } from '../apiBaseUrl';
import { inferTavernVoiceEngine } from './tavernVoice';
import {
  createTavernPlayerPresetId,
  MAX_TAVERN_PLAYER_PRESETS,
  normalizeTavernPlayerPreset,
  normalizeTavernPlayerProfile,
} from './tavernPlayerPresets';
import { normalizeTavernMemoryState, resolveCardGenerationConfig, TavernMemoryState } from './tavernMemory';
import { BRANCH_LOCAL_MIRROR_MAX_CHARS, clearBranchLibrary, normalizeArchiveBranchMemory, stampBranchLibrary, syncBranchMemoryCache, projectBranchMemory, type ArchiveBranchMemory, type TavernBranchLibrary } from './tavernBranchMemory';
import { normalizeTavernAuthorNote, TavernAuthorNoteState } from './tavernAuthorNote';
import { importStRegexScripts, normalizePersistentRegexRuleKeys } from './tavernRegexScripts';
import { normalizeTavernGenerationConfig, TavernGenerationConfig } from './tavernGeneration';
import {
  commitTavernRepositoryBatch,
  deleteTavernArchiveRecord,
  deleteTavernSessionRecord,
  loadTavernArchiveRecord,
  loadTavernSessionRecord,
  saveTavernArchiveRecord,
  saveTavernSessionRecord,
} from './tavernChatRepository';
import {
  hydrateLargeTavernStorage,
  isLargeTavernStorageHydrated,
  readLargeTavernValue,
  removeLargeTavernValue,
  TAVERN_LARGE_STORAGE_HYDRATED_EVENT,
  writeLargeTavernValue,
  writeLargeTavernValueAsync,
} from './tavernLargeStorage';
import { emitTavernSyncMutation, type TavernSyncOrigin } from './tavernSyncEvents';

/**
 * 单条聊天会话或存档列表超过 150K 字符（~300KB UTF-16）时，不再镜像写入 localStorage，
 * 优先落盘到 IndexedDB 并释放旧的 localStorage 副本，防止超长剧情挤爆浏览器 5MB 配额。
 */
const TAVERN_LOCAL_SESSION_MIRROR_MAX_CHARS = 150_000;

export const TAVERN_CARDS_CHANGED_EVENT = 'ycy:tavern-cards-changed';

import { HIDDEN_TAVERN_PRESET_CARD_IDS, PRESET_TAVERN_CARDS } from './presetCards';
export { PRESET_TAVERN_CARDS };

const isHiddenTavernPreset = (card: TavernCharacterCard) =>
  card.source === 'preset' && HIDDEN_TAVERN_PRESET_CARD_IDS.has(card.id);

export const RETIRED_TAVERN_PRESET_CARD_IDS = new Set([
  'tavern_fallen_angel_academy',
  'tavern_femboy_system',
  'tavern_marcus_trainer',
  'tavern_tyrant_marcus',
  'tavern_demonic_caibu',
  'tavern_jack_spade_king',
]);


const DZMM_CARD_CHAT_BASE_URL = 'https://api.sillytraven.dev/api/xiaoshuoai/ext/v2';
const DZMM_DEFAULT_MODEL = 'nalang-max-0826-16k';

export const DEFAULT_TAVERN_MODEL_CONFIG: TavernModelConfig = {
  provider: 'system',
  apiKey: '',
  baseUrl: 'https://api.siliconflow.cn/v1',
  model: 'deepseek-ai/DeepSeek-V3.2',
  userName: '旅人',
  rememberApiKey: false,
};

export const DEFAULT_TAVERN_IMAGE_MODEL_CONFIG: TavernImageModelConfig = {
  provider: 'system',
  apiKey: '',
  baseUrl: 'https://api.siliconflow.cn/v1',
  model: 'Kwai-Kolors/Kolors',
  imageSize: DEFAULT_SILICONFLOW_IMAGE_SIZE,
  numInferenceSteps: DEFAULT_SILICONFLOW_IMAGE_STEPS,
  negativePrompt: '',
  localSdBackend: LOCAL_SD_DEFAULT_BACKEND,
  sdSampler: LOCAL_SD_DEFAULT_SAMPLER,
  sdScheduler: 'karras',
  sdCfgScale: LOCAL_SD_DEFAULT_CFG_SCALE,
  sdWidth: LOCAL_SD_DEFAULT_WIDTH,
  sdHeight: LOCAL_SD_DEFAULT_HEIGHT,
  rememberApiKey: false,
};

export const VOLCENGINE_PLAN_IMAGE_BASE_URL = 'https://ark.cn-beijing.volces.com/api/plan/v3';
// Seedream is the official model ID. The former extra "d" made Plan reject it.
export const VOLCENGINE_PLAN_IMAGE_MODEL = 'doubao-seedream-5.0-flash';

export const getTavernImageCredentialScope = (
  config: Pick<TavernImageModelConfig, 'provider' | 'baseUrl'>,
): string | null => {
  if (config.provider === 'system') return 'system';
  if (config.provider === 'siliconflow') return 'siliconflow';
  if (config.provider === 'volcengine_plan') return 'volcengine_plan';
  const baseUrl = config.provider === 'local_sd'
    ? parseLocalNetworkApiBaseUrl(config.baseUrl)
    : parseApiBaseUrl(config.baseUrl);
  if (config.provider === 'local_sd') return baseUrl ? `local_sd:${new URL(baseUrl).origin.toLowerCase()}` : null;
  return baseUrl ? new URL(baseUrl).origin.toLowerCase() : null;
};

export const getTavernCredentialScope = (
  config: Pick<TavernModelConfig, 'provider' | 'baseUrl'>,
): string | null => {
  if (config.provider === 'system') return 'system';
  const baseUrl = config.provider === 'dzmm'
    ? DZMM_CARD_CHAT_BASE_URL
    : parseCustomModelApiBaseUrl(config.baseUrl);
  if (!baseUrl) return null;
  return new URL(baseUrl).origin.toLowerCase();
};

export type TavernStoredMessage = TavernSession['messages'][number] & {
  isSeseBoosted?: boolean;
  persistentRegexContentKey?: string;
  persistentRegexRuleKeys?: string[];
  flashImage?: {
    url: string;
    // Original data is kept in memory for saving, but intentionally omitted from localStorage.
    downloadUrl?: string;
    caption: string;
    isBurned: boolean;
    kind?: 'flash' | 'generated' | 'ai';
  };
};

export const normalizeCandidateReplies = (value: unknown, fallback: string, preferredIndex: unknown) => {
  if (!Array.isArray(value)) return undefined;
  const entries: { text: string; sourceIndex?: number }[] = [];
  const indexes = new Map<string, number>();
  // Filter and deduplicate the complete candidate slot, not just its text.
  for (const [sourceIndex, item] of value.slice(0, 250).entries()) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const text = item.slice(0, 200_000);
    const found = indexes.get(text);
    if (found !== undefined) {
      if (text === fallback && sourceIndex === preferredIndex) entries[found].sourceIndex = sourceIndex;
      continue;
    }
    indexes.set(text, entries.length);
    entries.push({ text, sourceIndex });
  }
  if (!entries.length) return undefined;
  const selected = indexes.get(fallback);
  const limited = entries.slice(0, 25);
  if (selected === undefined || selected >= limited.length) {
    limited.unshift(selected === undefined ? { text: fallback } : entries[selected]);
    limited.length = Math.min(limited.length, 25);
  }
  if (limited.length < 2) return undefined;
  return {
    texts: limited.map(entry => entry.text),
    sourceIndexes: limited.map(entry => entry.sourceIndex),
    activeIndex: limited.findIndex(entry => entry.text === fallback),
  };
};

export const normalizeTavernGroupScene = (value: unknown, hostCardId: string, availableCardIds: string[]): TavernGroupScene => {
  const safeHostCardId = safeTavernId(hostCardId) || availableCardIds[0] || 'tavern_host';
  const validIds = new Set(availableCardIds.map(safeTavernId).filter((id): id is string => Boolean(id)));
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<TavernGroupScene>
    : {};
  const participantIds = Array.isArray(raw.participantIds)
    ? raw.participantIds.map(safeTavernId).filter((id): id is string => Boolean(id && validIds.has(id)))
    : [];
  return {
    hostCardId: safeHostCardId,
    participantIds: [...new Set([safeHostCardId, ...participantIds])].slice(0, 4),
  };
};

export type TavernChatArchiveWriteFailure = 'archive_full' | 'invalid_original' | 'write_failed' | 'scope_changed';

export interface TavernChatArchive {
  id: string;
  cardId: string;
  title: string;
  kind: 'save' | 'branch' | 'auto' | 'checkpoint';
  createdAt: number;
  updatedAt: number;
  /** ST 1.16 置顶常用会话存档/分支，在列表顶部优先展示 */
  pinned?: boolean;
  /** Wave 50: 剧情存档自定义标签（如 主线 / 糖 / 刀 / 待续，最多 8 个） */
  tags?: string[];
  parentArchiveId?: string;
  sourceMessageId?: string;
  messages: TavernStoredMessage[];
  /** Full-fidelity branch and recovery copy; still bounded by the live session limits. */
  messageStorage?: 'full';
  /** 保存当时的分支剧情摘要。不含硬件状态，回档不得据此重放设备动作。 */
  branchMemory?: ArchiveBranchMemory;
}

export const MAX_TAVERN_CHAT_ARCHIVES = 40;

// Content budgets protect localStorage without discarding a conversation merely
// because it crossed an arbitrary message count.
const MAX_TAVERN_MESSAGE_SCAN_COUNT = 20_000;
const MAX_TAVERN_SESSION_EDIT_HISTORY_CHARS = 1_500_000;
const MAX_TAVERN_SESSION_LOCAL_IMAGE_CHARS = 1_500_000;
const MAX_TAVERN_ARCHIVE_CONTENT_CHARS = 750_000;

export interface TavernChatArchiveImportResult {
  imported: number;
  skipped: number;
  total: number;
}

const safeTavernId = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^[a-zA-Z0-9_-]{1,160}$/.test(trimmed) ? trimmed : null;
};

const tavernSessionUpdatedKey = (cardId: string) => `ycy_tavern_session_updated_${cardId}`;
const tavernArchiveLibraryUpdatedKey = (cardId: string) => `ycy_tavern_archive_library_updated_${cardId}`;
const tavernSessionDeletedKey = (cardId: string) => `ycy_tavern_session_deleted_${cardId}`;

const getLocalTavernSessionUpdatedAt = (cardId: string): number => {
  try {
    const value = Number(localStorage.getItem(tavernSessionUpdatedKey(cardId)));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
};

const getLocalTavernSessionDeletedAt = (cardId: string): number => {
  try {
    const value = Number(localStorage.getItem(tavernSessionDeletedKey(cardId)));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
};

const clearLocalTavernSessionDeleted = (cardId: string) => {
  try {
    localStorage.removeItem(tavernSessionDeletedKey(cardId));
  } catch {}
};

const getLocalTavernArchiveUpdatedAt = (cardId: string): number => {
  try {
    const value = Number(localStorage.getItem(tavernArchiveLibraryUpdatedKey(cardId)));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
};

export const normalizeAvatar = (value: unknown): string => {
  if (typeof value !== 'string') return '🎴';
  const avatar = value.trim();
  if (!avatar || avatar.toLowerCase() === 'none' || avatar.startsWith('blob:')) return '🎴';
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(avatar)) {
    return avatar.length <= 300_000 ? avatar : '🎴';
  }
  try {
    const url = new URL(avatar);
    if (url.protocol === 'https:' && avatar.length <= 2048) return avatar;
  } catch {}
  if (/^[a-z][a-z0-9+.-]*:/i.test(avatar)) return '🎴';
  return avatar.slice(0, 32) || '🎴';
};

const normalizeImageList = (value: unknown, maxItems = 8): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const images = [...new Set(value.map(normalizeAvatar).filter((item) => /^(?:https:|data:image\/)/i.test(item)))].slice(0, maxItems);
  return images.length > 0 ? images : undefined;
};

export const normalizeAttachedImages = (value: unknown, maxItems = 4, maxDataUrlChars = 800_000): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const images = [...new Set(value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => {
      if (/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(item)) {
        return item.length <= maxDataUrlChars;
      }
      try {
        const url = new URL(item);
        return (url.protocol === 'https:' || url.protocol === 'http:') && item.length <= 2048;
      } catch {
        return false;
      }
    }))].slice(0, maxItems);
  return images.length > 0 ? images : undefined;
};

const normalizeTextList = (value: unknown, maxItems: number, maxLength: number): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const items = [...new Set(value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean))]
    .slice(0, maxItems);
  return items.length > 0 ? items : undefined;
};

const normalizeVoiceSettings = (value: unknown): TavernVoiceSettings | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const enabled = raw.enabled === true || raw.enable === true;
  const voiceId = typeof raw.voiceId === 'string' ? raw.voiceId.trim().slice(0, 200)
    : typeof raw.voice_id === 'string' ? raw.voice_id.trim().slice(0, 200) : '';
  const voiceName = typeof raw.voiceName === 'string' ? raw.voiceName.trim().slice(0, 100)
    : typeof raw.voice_name === 'string' ? raw.voice_name.trim().slice(0, 100) : '';
  const profileId = typeof raw.profileId === 'string' ? raw.profileId.trim().slice(0, 100)
    : typeof raw.profile_id === 'string' ? raw.profile_id.trim().slice(0, 100) : '';
  const requestedEngine = raw.engine === 'siliconflow' || raw.engine === 'volcengine_tts'
    ? raw.engine
    : raw.provider === 'siliconflow' || raw.provider === 'volcengine_tts'
      ? raw.provider
      : undefined;
  const engine = requestedEngine || inferTavernVoiceEngine(voiceId);
  const speed = Number(raw.speed);
  const pitch = Number(raw.pitch);
  const gain = Number(raw.gain);
  if (!enabled && !voiceId && !voiceName && !profileId && !Number.isFinite(speed) && !Number.isFinite(pitch) && !Number.isFinite(gain)) return undefined;
  return {
    enabled,
    engine,
    voiceId: voiceId || undefined,
    voiceName: voiceName || undefined,
    profileId: profileId || undefined,
    speed: Number.isFinite(speed) ? Math.min(2, Math.max(0.5, speed)) : undefined,
    pitch: Number.isFinite(pitch) ? Math.min(2, Math.max(0.5, pitch)) : undefined,
    gain: Number.isFinite(gain) ? Math.min(10, Math.max(-10, gain)) : undefined,
  };
};

export const normalizeTavernModelConfig = (value: unknown): TavernModelConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<TavernModelConfig>
    : {};
  const requestedProvider: TavernModelConfig['provider'] = ['system', 'dzmm', 'custom'].includes(String(raw.provider))
    ? raw.provider as TavernModelConfig['provider']
    : 'system';
  const isLegacyUnverifiedDzmm = raw.baseUrl === 'https://api.dzmm.ai/v1';
  const configuredBaseUrl = parseCustomModelApiBaseUrl(raw.baseUrl);
  // A damaged custom endpoint must not silently fall back to a different host while retaining its key.
  const provider: TavernModelConfig['provider'] = isLegacyUnverifiedDzmm
    || (requestedProvider === 'custom' && !configuredBaseUrl)
    ? 'system'
    : requestedProvider;
  const rememberApiKey = provider !== 'system' && raw.rememberApiKey === true && !isLegacyUnverifiedDzmm;
  const defaultModel = provider === 'dzmm' ? DZMM_DEFAULT_MODEL : DEFAULT_TAVERN_MODEL_CONFIG.model;

  const protocol = provider === 'custom' ? normalizeProtocol(raw.protocol) : 'openai';
  const activeProfileId = typeof raw.activeProfileId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.activeProfileId.trim())
    ? raw.activeProfileId.trim()
    : undefined;
  const fallbackProfileId = typeof raw.fallbackProfileId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.fallbackProfileId.trim()) && raw.fallbackProfileId.trim() !== activeProfileId
    ? raw.fallbackProfileId.trim()
    : undefined;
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

  return {
    provider,
    ...(provider === 'custom' ? { protocol } : {}),
    ...(activeProfileId ? { activeProfileId } : {}),
    ...(fallbackProfileId ? { fallbackProfileId } : {}),
    apiKey: rememberApiKey && typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 1000) : '',
    baseUrl: provider === 'dzmm'
      ? DZMM_CARD_CHAT_BASE_URL
      : isLegacyUnverifiedDzmm ? DEFAULT_TAVERN_MODEL_CONFIG.baseUrl : configuredBaseUrl || DEFAULT_TAVERN_MODEL_CONFIG.baseUrl,
    model: isLegacyUnverifiedDzmm
      ? defaultModel
      : typeof raw.model === 'string' && raw.model.trim()
        ? raw.model.trim().slice(0, 200)
        : defaultModel,
    userName: typeof raw.userName === 'string' && raw.userName.trim()
      ? raw.userName.trim().slice(0, 40)
      : DEFAULT_TAVERN_MODEL_CONFIG.userName,
    rememberApiKey,
    ...(reasoningEffort ? { reasoningEffort } : {}),
    ...(raw.verbosity === 'auto' || raw.verbosity === 'low' || raw.verbosity === 'medium' || raw.verbosity === 'high' ? { verbosity: raw.verbosity } : {}),
    ...(raw.requestImageResolution === 'auto' || raw.requestImageResolution === 'low' || raw.requestImageResolution === 'high' ? { requestImageResolution: raw.requestImageResolution } : {}),
    ...(thinkingBudget !== undefined ? { thinkingBudget } : {}),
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
    ...(raw.requestImageAspectRatio === '1:1' || raw.requestImageAspectRatio === '16:9' || raw.requestImageAspectRatio === '9:16' || raw.requestImageAspectRatio === '4:3' || raw.requestImageAspectRatio === '3:4'
      ? { requestImageAspectRatio: raw.requestImageAspectRatio }
      : {}),
    ...(raw.enableLogprobs === true ? { enableLogprobs: true } : {}),
    ...(raw.enableToolCalling === true ? { enableToolCalling: true } : {}),
    ...(Number.isFinite(Number(raw.toolRecursionLimit)) && Number(raw.toolRecursionLimit) >= 1
      ? { toolRecursionLimit: Math.min(10, Math.max(1, Math.round(Number(raw.toolRecursionLimit)))) }
      : {}),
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
    ...(Number.isFinite(Number(raw.topNSigma)) && Number(raw.topNSigma) > 0 && Number(raw.topNSigma) <= 5 ? { topNSigma: Math.round(Number(raw.topNSigma) * 100) / 100 } : {}),
    ...(Number.isFinite(Number(raw.typicalP)) && Number(raw.typicalP) > 0 && Number(raw.typicalP) < 1 ? { typicalP: Math.round(Number(raw.typicalP) * 1000) / 1000 } : {}),
    ...(Number.isFinite(Number(raw.topA)) && Number(raw.topA) > 0 && Number(raw.topA) <= 1 ? { topA: Math.round(Number(raw.topA) * 1000) / 1000 } : {}),
    ...(Number.isFinite(Number(raw.tfsZ)) && Number(raw.tfsZ) > 0 && Number(raw.tfsZ) < 1 ? { tfsZ: Math.round(Number(raw.tfsZ) * 1000) / 1000 } : {}),
    ...(Number.isFinite(Number(raw.smoothingFactor)) && Number(raw.smoothingFactor) > 0 && Number(raw.smoothingFactor) <= 2 ? { smoothingFactor: Math.round(Number(raw.smoothingFactor) * 100) / 100 } : {}),
    ...(raw.mirostatMode === 1 || raw.mirostatMode === 2 ? { mirostatMode: raw.mirostatMode } : {}),
    ...(Number.isFinite(Number(raw.mirostatTau)) && Number(raw.mirostatTau) > 0 && Number(raw.mirostatTau) <= 10 ? { mirostatTau: Math.round(Number(raw.mirostatTau) * 100) / 100 } : {}),
    ...(Number.isFinite(Number(raw.mirostatEta)) && Number(raw.mirostatEta) > 0 && Number(raw.mirostatEta) <= 1 ? { mirostatEta: Math.round(Number(raw.mirostatEta) * 1000) / 1000 } : {}),
    ...(raw.banEosToken === true ? { banEosToken: true } : {}),
    ...(dynamicTemperature ? { dynamicTemperature: true } : {}),
    ...(minTemp !== undefined ? { minTemp } : {}),
    ...(maxTemp !== undefined ? { maxTemp } : {}),
    ...(cfgScale !== undefined && cfgScale > 1 ? { cfgScale } : {}),
    ...(negativePrompt ? { negativePrompt } : {}),
    ...(instructTemplate ? { instructTemplate } : {}),
    ...(customHeaders ? { customHeaders } : {}),
    ...(customBody ? { customBody } : {}),
  };
};

export const normalizeTavernImageModelConfig = (value: unknown): TavernImageModelConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<TavernImageModelConfig>
    : {};
  const requestedProvider: TavernImageModelConfig['provider'] = raw.provider === 'custom'
    ? 'custom'
    : raw.provider === 'siliconflow'
      ? 'siliconflow'
    : raw.provider === 'volcengine_plan'
      ? 'volcengine_plan'
    : raw.provider === 'local_sd'
      ? 'local_sd'
      : 'system';
  const configuredBaseUrl = requestedProvider === 'local_sd'
    ? parseLocalNetworkApiBaseUrl(raw.baseUrl)
    : parseApiBaseUrl(raw.baseUrl);
  const provider: TavernImageModelConfig['provider'] = (requestedProvider === 'custom' || requestedProvider === 'local_sd') && !configuredBaseUrl
    ? 'system'
    : requestedProvider;
  const hasDedicatedKey = provider === 'custom' || provider === 'siliconflow';
  const rememberApiKey = hasDedicatedKey && raw.rememberApiKey === true;
  return {
    provider,
    apiKey: hasDedicatedKey && rememberApiKey && typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 1000) : '',
    baseUrl: provider === 'siliconflow'
      ? SILICONFLOW_IMAGE_BASE_URL
      : provider === 'volcengine_plan'
      ? VOLCENGINE_PLAN_IMAGE_BASE_URL
      : provider === 'local_sd'
      ? configuredBaseUrl || LOCAL_SD_DEFAULT_BASE_URL
      : configuredBaseUrl || DEFAULT_TAVERN_IMAGE_MODEL_CONFIG.baseUrl,
    model: provider === 'siliconflow'
      ? isSiliconflowImageModel(raw.model) ? raw.model : DEFAULT_SILICONFLOW_IMAGE_MODEL
      : provider === 'volcengine_plan'
      ? VOLCENGINE_PLAN_IMAGE_MODEL
      : provider === 'local_sd'
      ? typeof raw.model === 'string' ? raw.model.trim().slice(0, 200) : ''
      : typeof raw.model === 'string' && raw.model.trim()
      ? raw.model.trim().slice(0, 200)
      : DEFAULT_TAVERN_IMAGE_MODEL_CONFIG.model,
    imageSize: normalizeSiliconflowImageSize(raw.imageSize),
    numInferenceSteps: provider === 'local_sd'
      ? normalizeLocalSdSteps(raw.numInferenceSteps)
      : normalizeSiliconflowImageSteps(raw.numInferenceSteps),
    seed: normalizeSiliconflowImageSeed(raw.seed),
    negativePrompt: normalizeSiliconflowNegativePrompt(raw.negativePrompt),
    localSdBackend: normalizeLocalSdBackend(raw.localSdBackend),
    sdSampler: normalizeLocalSdSampler(raw.sdSampler),
    sdScheduler: normalizeLocalSdScheduler(raw.sdScheduler),
    sdCfgScale: normalizeLocalSdCfgScale(raw.sdCfgScale),
    sdWidth: normalizeLocalSdDimension(raw.sdWidth, LOCAL_SD_DEFAULT_WIDTH),
    sdHeight: normalizeLocalSdDimension(raw.sdHeight, LOCAL_SD_DEFAULT_HEIGHT),
    rememberApiKey,
  };
};

export const MAX_TAVERN_VIDEO_WALLPAPER_BYTES = 4_000_000;
export const isTavernVideoWallpaperMime = (mime: string): boolean => /^video\/(mp4|webm|ogg)$/i.test(mime);

export const normalizeSceneWallpaper = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^data:image\//i.test(trimmed)) {
    return trimmed.length <= 600_000 ? trimmed : undefined;
  }
  if (/^data:video\//i.test(trimmed)) {
    if (trimmed.length > 32 + 4 * Math.ceil(MAX_TAVERN_VIDEO_WALLPAPER_BYTES / 3)) return undefined;
    const match = /^data:(video\/(?:mp4|webm|ogg));base64,([a-z0-9+/]+={0,2})$/i.exec(trimmed);
    if (!match || match[2].length % 4 !== 0) return undefined;
    const data = match[2];
    const bytes = data.length * 3 / 4 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
    return bytes <= MAX_TAVERN_VIDEO_WALLPAPER_BYTES ? trimmed : undefined;
  }
  if (trimmed.length <= 2048) {
    try {
      const url = new URL(trimmed);
      if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return trimmed;
    } catch {}
  }
  return undefined;
};

export const normalizeSceneWallpaperFit = (value: unknown): 'cover' | 'contain' | undefined =>
  value === 'cover' || value === 'contain' ? value : undefined;

export const normalizeSceneWallpaperBlur = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(16, Math.max(0, Math.round(value))) : undefined;

export const normalizeSceneWallpaperOverlay = (value: unknown): number | undefined => {
  const num = Number(value);
  if (!Number.isFinite(num)) return undefined;
  return Math.max(0.2, Math.min(0.9, Math.round(num * 100) / 100));
};

export const normalizeExpressions = (value: unknown): TavernCharacterExpressions | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const result: TavernCharacterExpressions = {};
  let count = 0;
  for (const key of TAVERN_EMOTION_KEYS) {
    const val = raw[key];
    if (typeof val === 'string' && val.trim()) {
      const trimmed = val.trim();
      if (trimmed.startsWith('data:image/') && trimmed.length <= 400_000) {
        result[key] = trimmed;
        count++;
      } else if ((trimmed.startsWith('https://') || trimmed.startsWith('http://')) && trimmed.length <= 2048) {
        result[key] = trimmed;
        count++;
      }
    }
  }
  return count > 0 ? result : undefined;
};

export const normalizeTavernCard = (value: unknown): TavernCharacterCard | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const card = value as Partial<TavernCharacterCard>;
  const id = safeTavernId(card.id);
  if (!id || typeof card.name !== 'string') return null;
  const sources: TavernCharacterCard['source'][] = ['preset', 'imported_png', 'imported_json', 'dzmm_cloud', 'ai_generated'];
  const worldBookEntries = Array.isArray(card.worldBookEntries)
    ? card.worldBookEntries.slice(0, 500).map((entry, index) => {
        if (!entry || typeof entry.content !== 'string') return null;
        const constant = entry.constant === true;
        const keywords = Array.isArray(entry.keywords)
          ? entry.keywords.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 120)).filter(Boolean).slice(0, 40)
          : [];
        const hasSpecialActivation = (
          entry.vectorized === true
          || (Array.isArray(entry.decorators) && entry.decorators.some((d) => /^@@(?:activate|fallback|additional_keys)\b/i.test(String(d || '').trim())))
          || /(?:^|\n)\s*@@(?:activate|fallback|additional_keys)\b/i.test(entry.content)
        );
        if ((!constant && !hasSpecialActivation && keywords.length === 0) || !entry.content.trim()) return null;
        const secondaryKeywords = Array.isArray(entry.secondaryKeywords)
          ? entry.secondaryKeywords.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 120)).filter(Boolean).slice(0, 40)
          : [];
        const VALID_POSITIONS = new Set(['before_char', 'after_char', 'before_an', 'after_an', 'in_chat', 'before_em', 'after_em', 'outlet']);
        const position = typeof entry.position === 'string' && entry.position !== 'before_char' && VALID_POSITIONS.has(entry.position)
          ? entry.position as NonNullable<TavernCharacterCard['worldBookEntries']>[number]['position']
          : undefined;
        const selectiveLogic = entry.selectiveLogic === 'and_all' || entry.selectiveLogic === 'not_any' || entry.selectiveLogic === 'not_all'
          ? entry.selectiveLogic
          : undefined;
        const role = entry.role === 'user' || entry.role === 'assistant' ? entry.role : undefined;
        const outletName = typeof entry.outletName === 'string' && entry.outletName.trim() ? entry.outletName.trim().slice(0, 80) : undefined;
        const group = typeof entry.group === 'string' && entry.group.trim() ? entry.group.trim().slice(0, 120) : undefined;
        const delayUntilRecursion = entry.delayUntilRecursion === true
          ? true
          : (Number.isFinite(Number(entry.delayUntilRecursion)) && Number(entry.delayUntilRecursion) >= 1
            ? Math.min(10, Math.round(Number(entry.delayUntilRecursion)))
            : undefined);
        const scanDepth = Number.isFinite(Number(entry.scanDepth)) && Number(entry.scanDepth) >= 1
          ? Math.min(40, Math.round(Number(entry.scanDepth)))
          : undefined;
        const groupWeight = Number.isFinite(Number(entry.groupWeight)) && Number(entry.groupWeight) >= 1
          ? Math.min(1000, Math.round(Number(entry.groupWeight)))
          : undefined;
        const triggers = Array.isArray(entry.triggers)
          ? entry.triggers.filter((t): t is 'normal' | 'continue' | 'regenerate' | 'swipe' | 'impersonate' | 'quiet' =>
              t === 'normal' || t === 'continue' || t === 'regenerate' || t === 'swipe' || t === 'impersonate' || t === 'quiet')
          : undefined;
        const cleanFilterArr = (arr: unknown) => (
          Array.isArray(arr)
            ? arr.filter((s): s is string => typeof s === 'string' && Boolean(s.trim())).map((s) => s.trim()).slice(0, 40)
            : []
        );
        const rawCf = entry.characterFilter && typeof entry.characterFilter === 'object' ? entry.characterFilter : null;
        const cfNames = rawCf ? cleanFilterArr(rawCf.names) : [];
        const cfTags = rawCf ? cleanFilterArr(rawCf.tags) : [];
        const cfReqNames = rawCf ? cleanFilterArr(rawCf.requiredNames) : [];
        const cfReqTags = rawCf ? cleanFilterArr(rawCf.requiredTags) : [];
        const cfExcNames = rawCf ? cleanFilterArr(rawCf.excludedNames) : [];
        const cfExcTags = rawCf ? cleanFilterArr(rawCf.excludedTags) : [];
        const characterFilter = rawCf && (cfNames.length || cfTags.length || cfReqNames.length || cfReqTags.length || cfExcNames.length || cfExcTags.length)
          ? {
              ...(rawCf.isExclude === true ? { isExclude: true } : {}),
              ...(cfNames.length ? { names: cfNames } : {}),
              ...(cfTags.length ? { tags: cfTags } : {}),
              ...(cfReqNames.length ? { requiredNames: cfReqNames } : {}),
              ...(cfReqTags.length ? { requiredTags: cfReqTags } : {}),
              ...(cfExcNames.length ? { excludedNames: cfExcNames } : {}),
              ...(cfExcTags.length ? { excludedTags: cfExcTags } : {}),
            }
          : undefined;
        const rawPf = entry.personaFilter && typeof entry.personaFilter === 'object' ? entry.personaFilter : null;
        const pfNames = rawPf ? cleanFilterArr(rawPf.names) : [];
        const pfReqNames = rawPf ? cleanFilterArr(rawPf.requiredNames) : [];
        const pfExcNames = rawPf ? cleanFilterArr(rawPf.excludedNames) : [];
        const personaFilter = rawPf && (pfNames.length || pfReqNames.length || pfExcNames.length)
          ? {
              ...(rawPf.isExclude === true ? { isExclude: true } : {}),
              ...(pfNames.length ? { names: pfNames } : {}),
              ...(pfReqNames.length ? { requiredNames: pfReqNames } : {}),
              ...(pfExcNames.length ? { excludedNames: pfExcNames } : {}),
            }
          : undefined;
        const decorators = Array.isArray(entry.decorators)
          ? entry.decorators.filter((d): d is string => typeof d === 'string' && d.trim().startsWith('@@')).slice(0, 16)
          : undefined;
        return {
          id: typeof entry.id === 'string' ? entry.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100) || `cardbook_${index}` : `cardbook_${index}`,
          ...(typeof entry.name === 'string' && entry.name.trim() ? { name: entry.name.trim().slice(0, 100) } : {}),
          keywords,
          ...(secondaryKeywords.length > 0 ? { secondaryKeywords } : {}),
          content: entry.content.trim().slice(0, 12_000),
          ...(constant ? { constant: true } : {}),
          ...(typeof entry.caseSensitive === 'boolean' ? { caseSensitive: entry.caseSensitive } : {}),
          ...(Number.isFinite(Number(entry.order)) ? { order: Math.min(9999, Math.max(0, Math.round(Number(entry.order)))) } : {}),
          ...(position ? { position } : {}),
          ...(outletName ? { outletName } : {}),
          ...(Number.isFinite(Number(entry.depth)) ? { depth: Math.min(20, Math.max(0, Math.round(Number(entry.depth)))) } : {}),
          ...(role ? { role } : {}),
          ...(selectiveLogic ? { selectiveLogic } : {}),
          ...(typeof entry.matchWholeWords === 'boolean' ? { matchWholeWords: entry.matchWholeWords } : {}),
          ...(entry.useRegex === true ? { useRegex: true } : {}),
          ...(Number.isFinite(Number(entry.probability)) && Number(entry.probability) >= 0 && Number(entry.probability) < 100 ? { probability: Math.round(Number(entry.probability)) } : {}),
          ...(entry.useProbability === false ? { useProbability: false } : {}),
          ...(Number.isFinite(Number(entry.sticky)) && Number(entry.sticky) > 0 ? { sticky: Math.min(50, Math.round(Number(entry.sticky))) } : {}),
          ...(Number.isFinite(Number(entry.cooldown)) && Number(entry.cooldown) > 0 ? { cooldown: Math.min(50, Math.round(Number(entry.cooldown))) } : {}),
          ...(Number.isFinite(Number(entry.delay)) && Number(entry.delay) > 0 ? { delay: Math.min(200, Math.round(Number(entry.delay))) } : {}),
          ...(entry.vectorized === true ? { vectorized: true } : {}),
          ...(entry.excludeRecursion === true ? { excludeRecursion: true } : {}),
          ...(entry.preventRecursion === true ? { preventRecursion: true } : {}),
          ...(delayUntilRecursion !== undefined ? { delayUntilRecursion } : {}),
          ...(scanDepth !== undefined ? { scanDepth } : {}),
          ...(group ? { group } : {}),
          ...(entry.groupOverride === true ? { groupOverride: true } : {}),
          ...(groupWeight !== undefined && groupWeight !== 100 ? { groupWeight } : {}),
          ...(typeof entry.useGroupScoring === 'boolean' ? { useGroupScoring: entry.useGroupScoring } : {}),
          ...(entry.ignoreBudget === true ? { ignoreBudget: true } : {}),
          ...(triggers && triggers.length > 0 ? { triggers } : {}),
          ...(characterFilter ? { characterFilter } : {}),
          ...(personaFilter ? { personaFilter } : {}),
          ...(entry.matchPersonaDescription === true ? { matchPersonaDescription: true } : {}),
          ...(entry.matchCharacterDescription === true ? { matchCharacterDescription: true } : {}),
          ...(entry.matchCharacterPersonality === true ? { matchCharacterPersonality: true } : {}),
          ...(entry.matchCharacterDepthPrompt === true ? { matchCharacterDepthPrompt: true } : {}),
          ...(entry.matchScenario === true ? { matchScenario: true } : {}),
          ...(entry.matchCreatorNotes === true ? { matchCreatorNotes: true } : {}),
          ...(decorators && decorators.length > 0 ? { decorators } : {}),
          ...(entry.vectorized === true ? { vectorized: true } : {}),
          ...(typeof entry.automationId === 'string' && entry.automationId.trim()
            ? { automationId: entry.automationId.trim().slice(0, 80) }
            : {}),
          enabled: entry.enabled !== false,
        };
      }).filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    : undefined;
  const depthPromptRaw = card.depthPrompt && typeof card.depthPrompt === 'object' ? card.depthPrompt : undefined;
  const depthPrompt = depthPromptRaw && typeof depthPromptRaw.prompt === 'string' && depthPromptRaw.prompt.trim()
    ? {
        prompt: depthPromptRaw.prompt.trim().slice(0, 12_000),
        depth: Number.isFinite(Number(depthPromptRaw.depth)) ? Math.min(20, Math.max(0, Math.round(Number(depthPromptRaw.depth)))) : 4,
        role: (depthPromptRaw.role === 'user' || depthPromptRaw.role === 'assistant' ? depthPromptRaw.role : 'system') as 'system' | 'user' | 'assistant',
      }
    : undefined;
  const linkedWorldbookId = safeTavernId(card.linkedWorldbookId) || undefined;
  const worldBookName = typeof card.worldBookName === 'string' && card.worldBookName.trim() ? card.worldBookName.trim().slice(0, 100) : undefined;
  const worldBookScanDepth = Number.isFinite(Number(card.worldBookScanDepth)) && Number(card.worldBookScanDepth) >= 1
    ? Math.min(40, Math.max(1, Math.round(Number(card.worldBookScanDepth))))
    : undefined;
  const worldBookTokenBudget = Number.isFinite(Number(card.worldBookTokenBudget)) && Number(card.worldBookTokenBudget) >= 128
    ? Math.min(8_192, Math.max(128, Math.round(Number(card.worldBookTokenBudget))))
    : undefined;
  const regexScripts = Array.isArray(card.regexScripts)
    ? importStRegexScripts(card.regexScripts, id)
    : undefined;
  const pixelTavernPresets = Array.isArray(card.pixelTavernPresets)
    ? card.pixelTavernPresets
        .filter((p): p is NonNullable<TavernCharacterCard['pixelTavernPresets']>[number] => Boolean(p && typeof p === 'object' && typeof p.name === 'string' && p.name.trim()))
        .slice(0, 8)
        .map((p) => ({
          name: p.name.trim().slice(0, 80),
          ...(typeof p.model === 'string' && p.model.trim() ? { model: p.model.trim().slice(0, 80) } : {}),
          ...(Number.isFinite(Number(p.temperature)) ? { temperature: Math.min(2, Math.max(0, Number(p.temperature))) } : {}),
          ...(Number.isFinite(Number(p.topP)) ? { topP: Math.min(1, Math.max(0.05, Number(p.topP))) } : {}),
          ...(Number.isFinite(Number(p.maxTokens)) ? { maxTokens: Math.min(8_192, Math.max(128, Math.round(Number(p.maxTokens)))) } : {}),
          ...(Number.isFinite(Number(p.frequencyPenalty)) ? { frequencyPenalty: Math.min(2, Math.max(0, Number(p.frequencyPenalty))) } : {}),
          ...(Number.isFinite(Number(p.presencePenalty)) ? { presencePenalty: Math.min(2, Math.max(0, Number(p.presencePenalty))) } : {}),
          ...(typeof p.systemPrompt === 'string' && p.systemPrompt.trim() ? { systemPrompt: p.systemPrompt.trim().slice(0, 20_000) } : {}),
          ...(typeof p.postHistoryInstructions === 'string' && p.postHistoryInstructions.trim() ? { postHistoryInstructions: p.postHistoryInstructions.trim().slice(0, 20_000) } : {}),
          ...(Array.isArray(p.prompts)
            ? {
                prompts: p.prompts
                  .filter((item) => item && typeof item === 'object' && typeof item.content === 'string' && item.content.trim())
                  .slice(0, 30)
                  .map((item) => ({
                    ...(typeof item.identifier === 'string' && item.identifier.trim() ? { identifier: item.identifier.trim().slice(0, 64) } : {}),
                    ...(typeof item.name === 'string' && item.name.trim() ? { name: item.name.trim().slice(0, 80) } : {}),
                    role: (item.role === 'user' || item.role === 'assistant' ? item.role : 'system') as 'system' | 'user' | 'assistant',
                    content: item.content.trim().slice(0, 12_000),
                    enabled: item.enabled !== false,
                  })),
              }
            : {}),
        }))
    : undefined;
  const tags = normalizeTextList(card.tags, 30, 40);
  const preferredProfileId = safeTavernId(card.preferredProfileId);
  const preferredPresetId = safeTavernId(card.preferredPresetId);
  const lastChattedAt = Number(card.lastChattedAt);
  const ratingRaw = Number(card.rating);
  const rating = Number.isFinite(ratingRaw) && ratingRaw >= 1 && ratingRaw <= 5 ? Math.round(ratingRaw) : undefined;
  const createdAtRaw = Number(card.createdAt);
  const createdAt = Number.isFinite(createdAtRaw) && createdAtRaw > 0 ? Math.round(createdAtRaw) : undefined;
  const rpgTwists = Array.isArray(card.rpgTwists)
    ? card.rpgTwists
        .filter((t): t is { id?: string; text: string } => Boolean(t && typeof t === 'object' && typeof t.text === 'string' && t.text.trim()))
        .slice(0, 30)
        .map((t) => ({
          ...(typeof t.id === 'string' && t.id.trim() ? { id: t.id.trim().slice(0, 64) } : {}),
          text: t.text.trim().slice(0, 500),
        }))
    : undefined;
  const ALLOWED_V3_ASSET_RE = /^data:(?:image|audio|video|font|text|application\/(?:octet-stream|json))\//i;
  const isAllowedV3AssetUri = (raw: string): boolean => {
    if (ALLOWED_V3_ASSET_RE.test(raw)) return raw.length <= 1_200_000;
    if (!/^https:\/\//i.test(raw) || raw.length > 2_048 || /[\u0000-\u001f\s]/.test(raw)) return false;
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();
      if (!host || host === 'localhost' || host.endsWith('.local') || host.includes(':') || /^(?:127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)) {
        return false;
      }
      return !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  };
  const v3Assets = card.v3Assets && typeof card.v3Assets === 'object' && !Array.isArray(card.v3Assets)
    ? Object.fromEntries(
        Object.entries(card.v3Assets as Record<string, unknown>)
          .filter(([k, v]) => typeof k === 'string' && k.trim() && typeof v === 'string' && isAllowedV3AssetUri(v.trim()))
          .slice(0, 32)
          .map(([k, v]) => [k.trim().slice(0, 120), (v as string).trim()]),
      )
    : undefined;
  const v3AssetKeySet = v3Assets ? new Set(Object.keys(v3Assets)) : null;
  const v3AssetTypes = card.v3AssetTypes && typeof card.v3AssetTypes === 'object' && !Array.isArray(card.v3AssetTypes) && v3AssetKeySet
    ? Object.fromEntries(
        Object.entries(card.v3AssetTypes as Record<string, unknown>)
          .filter(([k, v]) => typeof k === 'string' && v3AssetKeySet.has(k.trim().slice(0, 120)) && typeof v === 'string' && v.trim())
          .slice(0, 32)
          .map(([k, v]) => [k.trim().slice(0, 120), (v as string).trim().slice(0, 64)]),
      )
    : undefined;
  const ccv3CreationDate = Number.isFinite(Number(card.ccv3CreationDate)) && Number(card.ccv3CreationDate) > 0
    ? Math.round(Number(card.ccv3CreationDate))
    : undefined;
  const ccv3ModificationDate = Number.isFinite(Number(card.ccv3ModificationDate)) && Number(card.ccv3ModificationDate) > 0
    ? Math.round(Number(card.ccv3ModificationDate))
    : undefined;
  const ccv3Sources = normalizeTextList(card.ccv3Sources, 20, 500);
  const creatorNotesMultilingual = card.creatorNotesMultilingual && typeof card.creatorNotesMultilingual === 'object' && !Array.isArray(card.creatorNotesMultilingual)
    ? Object.fromEntries(
        Object.entries(card.creatorNotesMultilingual as Record<string, unknown>)
          .filter(([k, v]) => typeof k === 'string' && /^[a-zA-Z0-9_-]{2,24}$/.test(k.trim()) && typeof v === 'string' && v.trim())
          .slice(0, 20)
          .map(([k, v]) => [k.trim(), (v as string).slice(0, 16_000)]),
      )
    : undefined;
  const primaryWorldName = typeof card.primaryWorldName === 'string' && card.primaryWorldName.trim()
    ? card.primaryWorldName.trim().slice(0, 120)
    : undefined;
  return {
    id,
    name: card.name.trim().slice(0, 100) || '未命名酒馆角色',
    ...(typeof card.nickname === 'string' && card.nickname.trim() ? { nickname: card.nickname.trim().slice(0, 80) } : {}),
    avatar: normalizeAvatar(card.avatar),
    tag: typeof card.tag === 'string' ? card.tag.slice(0, 120) : '酒馆角色',
    ...(tags ? { tags } : {}),
    ...(card.pinned === true ? { pinned: true } : {}),
    ...(rating !== undefined ? { rating } : {}),
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(Number.isFinite(lastChattedAt) && lastChattedAt > 0 ? { lastChattedAt: Math.round(lastChattedAt) } : {}),
    ...(rpgTwists && rpgTwists.length > 0 ? { rpgTwists } : {}),
    ...(regexScripts && regexScripts.length > 0 ? { regexScripts } : {}),
    ...(pixelTavernPresets && pixelTavernPresets.length > 0 ? { pixelTavernPresets } : {}),
    description: typeof card.description === 'string' ? card.description.slice(0, 32_000) : '',
    personality: typeof card.personality === 'string' ? card.personality.slice(0, 12_000) : '',
    scenario: typeof card.scenario === 'string' ? card.scenario.slice(0, 12_000) : '',
    firstMessage: typeof card.firstMessage === 'string' ? card.firstMessage.slice(0, 40_000) : '你好，旅人。',
    mesExamples: typeof card.mesExamples === 'string' ? card.mesExamples.slice(0, 32_000) : undefined,
    systemPromptAddon: typeof card.systemPromptAddon === 'string' ? card.systemPromptAddon.slice(0, 32_000) : undefined,
    postHistoryInstructions: typeof card.postHistoryInstructions === 'string' ? card.postHistoryInstructions.slice(0, 32_000) : undefined,
    alternateGreetings: Array.isArray(card.alternateGreetings) ? card.alternateGreetings.filter((item): item is string => typeof item === 'string').map((item) => item.slice(0, 40_000)).slice(0, 30) : undefined,
    groupOnlyGreetings: Array.isArray(card.groupOnlyGreetings) && card.groupOnlyGreetings.length > 0
      ? card.groupOnlyGreetings.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map((item) => item.slice(0, 40_000)).slice(0, 20)
      : undefined,
    creatorNotes: typeof card.creatorNotes === 'string' ? card.creatorNotes.slice(0, 16_000) : undefined,
    introduction: typeof card.introduction === 'string' ? card.introduction.slice(0, 32_000) : undefined,
    detailedDescription: typeof card.detailedDescription === 'string' ? card.detailedDescription.slice(0, 32_000) : undefined,
    suggestedReplies: normalizeTextList(card.suggestedReplies, 12, 500),
    galleryImages: normalizeImageList(card.galleryImages),
    voiceSettings: normalizeVoiceSettings(card.voiceSettings),
    sceneWallpaper: normalizeSceneWallpaper(card.sceneWallpaper),
    ...(card.sceneWallpaperLocked === true ? { sceneWallpaperLocked: true } : {}),
    ...(preferredProfileId ? { preferredProfileId } : {}),
    ...(preferredPresetId ? { preferredPresetId } : {}),
    sceneWallpaperOverlay: normalizeSceneWallpaperOverlay(card.sceneWallpaperOverlay),
    sceneWallpaperFit: normalizeSceneWallpaperFit(card.sceneWallpaperFit),
    sceneWallpaperBlur: normalizeSceneWallpaperBlur(card.sceneWallpaperBlur),
    expressions: normalizeExpressions(card.expressions),
    ...(v3Assets && Object.keys(v3Assets).length > 0 ? { v3Assets } : {}),
    ...(v3AssetTypes && Object.keys(v3AssetTypes).length > 0 ? { v3AssetTypes } : {}),
    ...(ccv3CreationDate !== undefined ? { ccv3CreationDate } : {}),
    ...(ccv3ModificationDate !== undefined ? { ccv3ModificationDate } : {}),
    ...(ccv3Sources && ccv3Sources.length > 0 ? { ccv3Sources } : {}),
    ...(creatorNotesMultilingual && Object.keys(creatorNotesMultilingual).length > 0 ? { creatorNotesMultilingual } : {}),
    ...(primaryWorldName ? { primaryWorldName } : {}),
    dzmmPublishMeta: card.dzmmPublishMeta && typeof card.dzmmPublishMeta === 'object'
      ? {
          visibility: ['private', 'unlisted', 'public'].includes(String(card.dzmmPublishMeta.visibility))
            ? card.dzmmPublishMeta.visibility : undefined,
          category: typeof card.dzmmPublishMeta.category === 'string' ? card.dzmmPublishMeta.category.trim().slice(0, 100) || undefined : undefined,
        }
      : undefined,
    worldBookEntries: worldBookEntries?.length ? worldBookEntries : undefined,
    ...(worldBookName ? { worldBookName } : {}),
    ...(worldBookScanDepth ? { worldBookScanDepth } : {}),
    ...(worldBookTokenBudget ? { worldBookTokenBudget } : {}),
    ...(card.worldBookRecursiveScan !== undefined ? { worldBookRecursiveScan: card.worldBookRecursiveScan === true } : {}),
    ...(linkedWorldbookId ? { linkedWorldbookId } : {}),
    ...(depthPrompt ? { depthPrompt } : {}),
    hardwareEnchanted: card.hardwareEnchanted === true,
    creator: card.creator === 'DZMM 官方精选'
      ? '幻触内置示例'
      : typeof card.creator === 'string' ? card.creator.slice(0, 100) : undefined,
    ...(typeof card.characterVersion === 'string' && card.characterVersion.trim()
      ? { characterVersion: card.characterVersion.trim().slice(0, 64) }
      : {}),
    ...(Number.isFinite(Number(card.talkativeness)) && Number(card.talkativeness) >= 0 && Number(card.talkativeness) <= 1
      ? { talkativeness: Math.round(Number(card.talkativeness) * 100) / 100 }
      : {}),
    source: sources.includes(card.source as TavernCharacterCard['source'])
      ? card.source as TavernCharacterCard['source']
      : 'imported_json',
  };
};

export const normalizeFlashImage = (value: unknown): TavernStoredMessage['flashImage'] => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const flash = value as Record<string, unknown>;
  if (typeof flash.url !== 'string' || typeof flash.caption !== 'string') return undefined;
  const isLocalGeneratedImage = /^data:image\/(?:png|jpe?g|webp);base64,/i.test(flash.url)
    && flash.url.length <= 700_000;
  if (!isLocalGeneratedImage) {
    try {
      const url = new URL(flash.url);
      if (url.protocol !== 'https:' || flash.url.length > 2048) return undefined;
    } catch {
      return undefined;
    }
  }
  return {
    url: flash.url,
    caption: flash.caption.slice(0, 500),
    isBurned: flash.isBurned === true,
    kind: flash.kind === 'generated' ? 'generated' : flash.kind === 'ai' ? 'ai' : 'flash',
  };
};

export const normalizeTavernThinkingDurationMs = (value: unknown): number | undefined => (
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.max(1, Math.min(3_600_000, Math.round(value))) : undefined
);

export const normalizeMessageUsage = (value: unknown): TavernMessageUsage | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const nonNegInt = (v: unknown, max = 10_000_000): number | undefined => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : undefined;
  };
  const promptTokens = nonNegInt(raw.promptTokens);
  const completionTokens = nonNegInt(raw.completionTokens);
  const totalTokens = nonNegInt(raw.totalTokens);
  const cachedTokens = nonNegInt(raw.cachedTokens);
  const cacheCreationTokens = nonNegInt(raw.cacheCreationTokens);
  const reasoningTokens = nonNegInt(raw.reasoningTokens);
  const latencyMs = nonNegInt(raw.latencyMs, 3_600_000);
  const rawTps = Number(raw.tokensPerSec);
  const tokensPerSec = Number.isFinite(rawTps) && rawTps > 0 ? Math.min(10_000, Math.round(rawTps * 10) / 10) : undefined;
  const model = typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim().slice(0, 120) : undefined;
  const finishReason = (
    raw.finishReason === 'stop'
    || raw.finishReason === 'length'
    || raw.finishReason === 'content_filter'
    || raw.finishReason === 'tool_calls'
  ) ? raw.finishReason : undefined;
  if (
    promptTokens === undefined
    && completionTokens === undefined
    && totalTokens === undefined
    && cachedTokens === undefined
    && cacheCreationTokens === undefined
    && reasoningTokens === undefined
    && model === undefined
    && latencyMs === undefined
    && tokensPerSec === undefined
    && finishReason === undefined
  ) {
    return undefined;
  }
  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
    ...(cacheCreationTokens !== undefined ? { cacheCreationTokens } : {}),
    ...(cachedTokens !== undefined ? { cachedTokens } : {}),
    ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
    ...(latencyMs !== undefined ? { latencyMs } : {}),
    ...(tokensPerSec !== undefined ? { tokensPerSec } : {}),
    ...(model ? { model } : {}),
    ...(finishReason ? { finishReason } : {}),
  };
};

export const normalizeTavernAudioLabels = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  // A merged message can contain more labels than the live composer permits at once.
  const labels = value.slice(0, MAX_TAVERN_MESSAGE_AUDIO_LABELS).filter((label): label is string => typeof label === 'string')
    .map((label) => label.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200))
    .filter(Boolean);
  return labels.length > 0 ? labels : undefined;
};

/** A caption belongs to the image at the same index; an uncaptioned image still has a slot. */
export const normalizeTavernImageCaptions = (value: unknown, max = 8): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const captions = Array.from(value.slice(0, max), (item) => typeof item === 'string' ? item.trim().slice(0, 1200) : '');
  return captions.some(Boolean) ? captions : undefined;
};

export const normalizeTavernMessages = (value: unknown): TavernStoredMessage[] => {
  if (!Array.isArray(value)) return [];
  const messages: TavernStoredMessage[] = [];
  const usedIds = new Set<string>();
  let remainingContent = MAX_TAVERN_SESSION_CONTENT_CHARS;
  let remainingEditHistory = MAX_TAVERN_SESSION_EDIT_HISTORY_CHARS;
  let remainingLocalImageBytes = MAX_TAVERN_SESSION_LOCAL_IMAGE_CHARS;
  const firstScannedIndex = Math.max(0, value.length - MAX_TAVERN_MESSAGE_SCAN_COUNT);

  for (let index = value.length - 1; index >= firstScannedIndex && remainingContent > 0; index--) {
    const item = value[index];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const message = item as Record<string, unknown>;
    if (!['user', 'assistant', 'system'].includes(String(message.role))) continue;
    const isAssistantRole = message.role === 'assistant';
    const attachedImages = normalizeAttachedImages(message.images, maxTavernMessageImages(message.role), isAssistantRole ? 3_000_000 : 800_000);
    const hasImages = Boolean(attachedImages && attachedImages.length > 0);
    const audioLabels = normalizeTavernAudioLabels(message.audioLabels);
    const persistentRegexRuleKeys = normalizePersistentRegexRuleKeys(message.persistentRegexRuleKeys);
    const rawContent = typeof message.content === 'string' ? message.content : '';
    const content = rawContent.slice(0, Math.min(MAX_TAVERN_MESSAGE_CONTENT_CHARS, remainingContent)) || (hasImages ? '（发送了图片）' : audioLabels ? '（发送了音频）' : '');
    if (!content && !hasImages) continue;
    remainingContent -= content.length;
    const rawId = typeof message.id === 'string' ? message.id.trim().slice(0, MAX_TAVERN_MESSAGE_ID_CHARS) : '';
    let id = rawId || `msg-recovered-${index}`;
    while (usedIds.has(id)) id = `msg-recovered-${index}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    usedIds.add(id);
    const timestamp = Number(message.timestamp);
    const toolCalls = Array.isArray(message.toolCalls) ? message.toolCalls.slice(0, 50) : undefined;
    let safeToolCalls: unknown[] | undefined;
    if (toolCalls) {
      try {
        const serialized = JSON.stringify(toolCalls);
        if (serialized.length <= 100_000) safeToolCalls = JSON.parse(serialized);
      } catch {}
    }
    let flashImage = normalizeFlashImage(message.flashImage);
    if (flashImage?.url.startsWith('data:')) {
      if (flashImage.url.length > remainingLocalImageBytes) {
        flashImage = undefined;
      } else {
        remainingLocalImageBytes -= flashImage.url.length;
      }
    }
    let safeImages: string[] | undefined;
    if (attachedImages && attachedImages.length > 0) {
      const allowed: string[] = [];
      for (const img of attachedImages) {
        if (img.startsWith('data:')) {
          if (img.length <= remainingLocalImageBytes) {
            allowed.push(img);
            remainingLocalImageBytes -= img.length;
          }
        } else {
          allowed.push(img);
        }
      }
      if (allowed.length > 0) safeImages = allowed;
    }
    const thinking = typeof message.thinking === 'string' && message.thinking.trim()
      ? message.thinking.trim().slice(0, 40_000)
      : undefined;
    const translatedContent = typeof message.translatedContent === 'string' && message.translatedContent.trim()
      ? message.translatedContent.trim().slice(0, 200_000)
      : undefined;
    const translatedThinking = typeof message.translatedThinking === 'string' && message.translatedThinking.trim()
      ? message.translatedThinking.trim().slice(0, 40_000)
      : undefined;
    const citations = Array.isArray(message.citations)
      ? message.citations
          .filter((c: any) => c && typeof c.url === 'string' && /^https?:\/\//i.test(c.url))
          .slice(0, 12)
          .map((c: any) => ({
            title: typeof c.title === 'string' && c.title.trim() ? c.title.trim().slice(0, 200) : String(c.url).slice(0, 200),
            url: String(c.url).trim().slice(0, 500),
          }))
      : undefined;
    const logprobs = Array.isArray(message.logprobs)
      ? message.logprobs
          .filter((lp: any) => lp && typeof lp.token === 'string' && Number.isFinite(Number(lp.logprob)))
          .slice(0, 400)
          .map((lp: any) => ({
            token: String(lp.token).slice(0, 80),
            logprob: Number(lp.logprob),
            ...(Array.isArray(lp.topLogprobs)
              ? {
                  topLogprobs: lp.topLogprobs
                    .filter((t: any) => t && typeof t.token === 'string' && Number.isFinite(Number(t.logprob)))
                    .slice(0, 5)
                    .map((t: any) => ({ token: String(t.token).slice(0, 80), logprob: Number(t.logprob) })),
                }
              : {}),
          }))
      : undefined;
    const normalizeAnthropicThinkingBlocks = (raw: unknown): Array<Record<string, unknown>> | undefined => {
      if (!Array.isArray(raw) || raw.length === 0) return undefined;
      const out: Array<Record<string, unknown>> = [];
      let totalChars = 0;
      for (const item of raw) {
        if (out.length >= 16 || !item || typeof item !== 'object' || Array.isArray(item)) continue;
        const rec = item as Record<string, unknown>;
        if (rec.type === 'thinking' && typeof rec.thinking === 'string') {
          const thinkingText = rec.thinking.slice(0, 40_000);
          const signature = typeof rec.signature === 'string' ? rec.signature.slice(0, 20_000) : undefined;
          totalChars += thinkingText.length + (signature?.length || 0);
          if (totalChars > 180_000) break;
          out.push({
            type: 'thinking',
            thinking: thinkingText,
            ...(signature ? { signature } : {}),
          });
        } else if (rec.type === 'redacted_thinking' && typeof rec.data === 'string' && rec.data.length <= 60_000) {
          totalChars += rec.data.length;
          if (totalChars > 180_000) break;
          out.push({ type: 'redacted_thinking', data: rec.data });
        }
      }
      return out.length > 0 ? out : undefined;
    };
    const normalizeReasoningDetails = (raw: unknown): Array<Record<string, unknown>> | undefined => {
      if (!Array.isArray(raw) || raw.length === 0) return undefined;
      const out: Array<Record<string, unknown>> = [];
      let totalBytes = 0;
      for (const item of raw) {
        if (out.length >= 20 || !item || typeof item !== 'object' || Array.isArray(item)) continue;
        try {
          const serialized = JSON.stringify(item);
          if (!serialized || totalBytes + serialized.length > 180_000) continue;
          const clean = JSON.parse(serialized);
          if (clean && typeof clean === 'object' && !Array.isArray(clean)) {
            delete clean.__proto__;
            delete clean.constructor;
            delete clean.prototype;
            out.push(clean);
            totalBytes += serialized.length;
          }
        } catch {}
      }
      return out.length > 0 ? out : undefined;
    };
    const imageCaptions = normalizeTavernImageCaptions(message.imageCaptions);
    const usage = normalizeMessageUsage(message.usage);
    const anthropicThinkingBlocks = normalizeAnthropicThinkingBlocks((message as any).anthropicThinkingBlocks);
    const reasoningDetails = normalizeReasoningDetails((message as any).reasoningDetails);
    const candidates = normalizeCandidateReplies(message.candidateReplies, content, message.activeCandidateIndex);
    const candidateReplies = candidates?.texts;
    const activeCandidateIndex = candidates?.activeIndex;
    let swipeInfo: TavernStoredMessage['swipeInfo'];
    if (Array.isArray(message.swipeInfo) && candidates) {
      const slots: unknown[] = message.swipeInfo;
      const normalizedSwipes = candidates.sourceIndexes.map((index) => {
        const rawMeta = index === undefined ? undefined : slots[index];
        if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return undefined;
        const m = rawMeta as Record<string, unknown>;
        const metaThinking = typeof m.thinking === 'string' && m.thinking.trim() ? m.thinking.trim().slice(0, 40_000) : undefined;
        const metaUsage = normalizeMessageUsage(m.usage);
        const metaThinkingDuration = normalizeTavernThinkingDurationMs(m.thinkingDurationMs);
        const metaEmotion = TAVERN_EMOTION_KEYS.includes(m.emotion as TavernEmotionKey) ? (m.emotion as TavernEmotionKey) : undefined;
        const metaTs = Number(m.timestamp);
        const metaModel = typeof m.model === 'string' && m.model.trim() ? m.model.trim().slice(0, 120) : undefined;
        const metaPinned = m.pinned === true;
        const metaImages = normalizeAttachedImages(m.images, 4, 3_000_000);
        const metaSpeaker = safeTavernId(m.speakerCardId);
        const metaAnthropicThinking = normalizeAnthropicThinkingBlocks(m.anthropicThinkingBlocks);
        const metaReasoningDetails = normalizeReasoningDetails(m.reasoningDetails);
        if (!metaThinking && !metaThinkingDuration && !metaUsage && !metaEmotion && !Number.isFinite(metaTs) && !metaModel && !metaPinned && !metaImages && !metaSpeaker && !metaAnthropicThinking && !metaReasoningDetails) return undefined;
        return {
          ...(metaThinking ? { thinking: metaThinking } : {}),
          ...(metaThinkingDuration !== undefined ? { thinkingDurationMs: metaThinkingDuration } : {}),
          ...(metaSpeaker ? { speakerCardId: metaSpeaker } : {}),
          ...(metaUsage ? { usage: metaUsage } : {}),
          ...(metaEmotion ? { emotion: metaEmotion } : {}),
          ...(Number.isFinite(metaTs) && metaTs > 0 ? { timestamp: metaTs } : {}),
          ...(metaModel ? { model: metaModel } : {}),
          ...(metaPinned ? { pinned: true } : {}),
          ...(metaImages ? { images: metaImages } : {}),
          ...(metaAnthropicThinking ? { anthropicThinkingBlocks: metaAnthropicThinking } : {}),
          ...(metaReasoningDetails ? { reasoningDetails: metaReasoningDetails } : {}),
        };
      });
      if (normalizedSwipes.some(Boolean)) swipeInfo = normalizedSwipes;
    }
    const editHistory = normalizeMessageEditHistory(message.editHistory, remainingEditHistory);
    if (editHistory) remainingEditHistory -= editHistory.reduce((total, item) => total + item.content.length, 0);
    const thinkingDurationMs = normalizeTavernThinkingDurationMs(message.thinkingDurationMs)
      ?? (activeCandidateIndex === undefined ? undefined : swipeInfo?.[activeCandidateIndex]?.thinkingDurationMs);
    const resolvedAnthropicThinking = anthropicThinkingBlocks
      ?? (activeCandidateIndex === undefined ? undefined : swipeInfo?.[activeCandidateIndex]?.anthropicThinkingBlocks);
    const resolvedReasoningDetails = reasoningDetails
      ?? (activeCandidateIndex === undefined ? undefined : swipeInfo?.[activeCandidateIndex]?.reasoningDetails);
    messages.push({
      id,
      role: message.role as TavernStoredMessage['role'],
      content,
      timestamp: Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : Date.now(),
      isOOC: message.isOOC === true || undefined,
      hiddenFromAi: message.hiddenFromAi === true || undefined,
      ...(typeof message.persistentRegexContentKey === 'string' && /^\d+:[a-z0-9]{1,7}$/.test(message.persistentRegexContentKey) ? { persistentRegexContentKey: message.persistentRegexContentKey } : {}),
      thinking,
      usage,
      ...(resolvedAnthropicThinking ? { anthropicThinkingBlocks: resolvedAnthropicThinking } : {}),
      ...(resolvedReasoningDetails ? { reasoningDetails: resolvedReasoningDetails } : {}),
      ...(editHistory ? { editHistory } : {}),
      ...(translatedContent ? { translatedContent } : {}),
      ...(translatedThinking ? { translatedThinking } : {}),
      ...(citations && citations.length > 0 ? { citations } : {}),
      ...(logprobs && logprobs.length > 0 ? { logprobs } : {}),
      ...(imageCaptions && imageCaptions.length > 0 ? { imageCaptions } : {}),
      toolCalls: safeToolCalls,
      isSeseBoosted: message.isSeseBoosted === true || undefined,
      flashImage,
      speakerCardId: safeTavernId(message.speakerCardId) || undefined,
      ...(typeof message.speakerName === 'string' && message.speakerName.trim() ? { speakerName: message.speakerName.trim().slice(0, 60) } : {}),
      ...(typeof message.privateNote === 'string' && message.privateNote.trim() ? { privateNote: message.privateNote.trim().slice(0, 500) } : {}),
      ...(message.pinnedToContext === true ? { pinnedToContext: true } : {}),
      ...(thinkingDurationMs !== undefined ? { thinkingDurationMs } : {}),
      candidateReplies,
      activeCandidateIndex,
      ...(swipeInfo ? { swipeInfo } : {}),
      images: safeImages,
      ...(audioLabels ? { audioLabels } : {}),
      ...(persistentRegexRuleKeys ? { persistentRegexRuleKeys } : {}),
      emotion: TAVERN_EMOTION_KEYS.includes(message.emotion as TavernEmotionKey)
        ? (message.emotion as TavernEmotionKey)
        : undefined,
    });
  }

  return messages.reverse();
};

/** Compare user-visible data against what the normalizer can really store, before a destructive edit. */
export const tavernMessagesFitStorage = (
  messages: readonly (Omit<TavernStoredMessage, 'timestamp'> & { timestamp?: number })[],
  normalized = normalizeTavernMessages(messages),
): boolean => {
  const sameList = (a?: readonly string[], b?: readonly string[]) => (a?.length ?? 0) === (b?.length ?? 0)
    && (!a?.length || a.every((value, i) => value === b?.[i]));
  return normalized.length === messages.length && messages.every((source, index) => {
    const saved = normalized[index];
    if (source.id !== saved.id || source.role !== saved.role || (source.content && source.content !== saved.content)) return false;
    if (!sameList(source.images, saved.images) || !sameList(source.audioLabels, saved.audioLabels)
      || !sameList(source.imageCaptions, saved.imageCaptions)) return false;
    const isSingleSelfSwipe = Array.isArray(source.candidateReplies)
      && source.candidateReplies.length === 1
      && source.candidateReplies[0] === source.content
      && saved.candidateReplies === undefined;
    if (!isSingleSelfSwipe && !sameList(source.candidateReplies, saved.candidateReplies)) return false;
    if (source.editHistory?.length && (source.editHistory.length !== saved.editHistory?.length
      || source.editHistory.some((entry, index) => entry.content !== saved.editHistory?.[index]?.content
        || entry.editedAt !== saved.editHistory?.[index]?.editedAt))) return false;
    if (source.thinking?.trim() && source.thinking.trim() !== saved.thinking) return false;
    if (source.translatedContent?.trim() && source.translatedContent.trim() !== saved.translatedContent) return false;
    if (source.translatedThinking?.trim() && source.translatedThinking.trim() !== saved.translatedThinking) return false;
    if (source.flashImage && (!saved.flashImage || saved.flashImage.url !== source.flashImage.url
      || saved.flashImage.caption !== source.flashImage.caption || Boolean(saved.flashImage.isBurned) !== Boolean(source.flashImage.isBurned))) return false;
    if (isSingleSelfSwipe) return true;
    return !source.swipeInfo?.some((slot, i) => slot && (
      !sameList(slot.images, saved.swipeInfo?.[i]?.images)
      || (slot.thinking?.trim() && slot.thinking.trim() !== saved.swipeInfo?.[i]?.thinking)
      || (slot.pinned && !saved.swipeInfo?.[i]?.pinned)
    ));
  });
};

const normalizeArchiveMessages = (value: unknown): TavernStoredMessage[] => {
  const normalized = normalizeTavernMessages(value);
  let remainingContent = MAX_TAVERN_ARCHIVE_CONTENT_CHARS;
  const result: TavernStoredMessage[] = [];
  for (let index = normalized.length - 1; index >= 0; index -= 1) {
    if (remainingContent <= 0) break;
    const message = normalized[index];
    const content = message.content.slice(0, Math.min(30_000, remainingContent));
    remainingContent -= content.length;
    result.push({
      ...message,
      content,
      // Base64 scene cards and heavy session images remain in the live session but are omitted from archives to protect storage quota.
      flashImage: message.flashImage?.url.startsWith('data:') ? undefined : message.flashImage,
      images: message.images?.filter((img) => !img.startsWith('data:')),
    });
  }
  return result.reverse();
};

export const normalizeTavernChatArchiveTags = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().replace(/^#+/, '').trim().slice(0, 16);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 8) break;
  }
  return out;
};

export const normalizeTavernChatArchives = (value: unknown, cardId: string): TavernChatArchive[] => {
  const safeCardId = safeTavernId(cardId);
  if (!safeCardId || !Array.isArray(value)) return [];
  const usedIds = new Set<string>();
  return value.slice(0, MAX_TAVERN_CHAT_ARCHIVES).flatMap((candidate, index): TavernChatArchive[] => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const raw = candidate as Record<string, unknown>;
    const rawId = safeTavernId(raw.id);
    const id = rawId && !usedIds.has(rawId) ? rawId : `archive_recovered_${index}`;
    if (usedIds.has(id)) return [];
    usedIds.add(id);
    const messageStorage = raw.messageStorage === 'full' ? 'full' : undefined;
    const messages = messageStorage ? normalizeTavernMessages(raw.messages) : normalizeArchiveMessages(raw.messages);
    if (messages.length === 0) return [];
    const createdAt = Number(raw.createdAt);
    const safeCreatedAt = Number.isFinite(createdAt) && createdAt >= 0 ? createdAt : Date.now();
    const updatedAt = Number(raw.updatedAt);
    const tags = normalizeTavernChatArchiveTags(raw.tags);
    return [{
      id,
      cardId: safeCardId,
      title: typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 80)
        : `对话存档 ${index + 1}`,
      kind: raw.kind === 'branch' || raw.kind === 'auto' || raw.kind === 'checkpoint' ? raw.kind : 'save',
      createdAt: safeCreatedAt,
      updatedAt: Number.isFinite(updatedAt) && updatedAt >= 0 ? updatedAt : safeCreatedAt,
      ...(raw.pinned === true ? { pinned: true } : {}),
      ...(tags.length > 0 ? { tags } : {}),
      parentArchiveId: safeTavernId(raw.parentArchiveId) || undefined,
      sourceMessageId: safeTavernId(raw.sourceMessageId) || undefined,
      branchMemory: normalizeArchiveBranchMemory(raw.branchMemory),
      ...(messageStorage ? { messageStorage } : {}),
      messages,
    }];
  });
};

export const TAVERN_CARD_RECENTS_KEY = 'ycy_tavern_card_recents_v1';

const readCardRecentsMap = (): Record<string, number> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TAVERN_CARD_RECENTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const n = Number(v);
      if (k && Number.isFinite(n) && n > 0) out[k] = Math.round(n);
    }
    return out;
  } catch {
    return {};
  }
};

const writeCardRecentTimestamp = (cardId: string, ts: number): void => {
  if (typeof localStorage === 'undefined' || !cardId) return;
  try {
    const current = readCardRecentsMap();
    current[cardId] = Math.round(ts);
    const entries = Object.entries(current);
    const trimmed = entries.length > 300
      ? Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, 300))
      : current;
    localStorage.setItem(TAVERN_CARD_RECENTS_KEY, JSON.stringify(trimmed));
  } catch {}
};

export class TavernStore {
  private static instance: TavernStore;

  private cards: TavernCharacterCard[] = [];
  private hiddenPresetCards: TavernCharacterCard[] = [];
  private activeCardId: string = PRESET_TAVERN_CARDS[0].id;
  private transientTavernApiKey = '';
  private transientTavernImageApiKey = '';
  private tavernModelConfig: TavernModelConfig = { ...DEFAULT_TAVERN_MODEL_CONFIG };
  private tavernImageModelConfig: TavernImageModelConfig = { ...DEFAULT_TAVERN_IMAGE_MODEL_CONFIG };
  private playerProfile: TavernPlayerProfile = { identity: '', presets: [] };
  private cardsHydrated = typeof indexedDB === 'undefined';
  private pendingCardUpserts = new Map<string, TavernCharacterCard>();
  private targetedCardWrites: Promise<void> = Promise.resolve();
  private cardLibraryWriteEpoch = 0;
  private pendingCardPatches = new Map<string, Partial<TavernCharacterCard>>();
  private pendingCardDeletes = new Set<string>();
  private archiveGeneration = new Map<string, number>();
  private deletedArchiveOwners = new Set<string>();
  private archiveMutations = new Map<string, Promise<unknown>>();
  private sessionMirrorOwners = new Map<string, symbol>();
  private sessionMemoryCache = new Map<string, TavernStoredMessage[]>();
  /** Wave 73: 单调会话/存档时间戳水位，防止快速连写或大对象卸载镜像后被 IDB updatedAt 守卫误拒 */
  private lastSessionMonotonicAt = new Map<string, number>();
  private lastArchiveMonotonicAt = new Map<string, number>();

  private nextMonotonicSessionAt(cardId: string): number {
    const floor = Math.max(
      this.lastSessionMonotonicAt.get(cardId) || 0,
      getLocalTavernSessionUpdatedAt(cardId),
      getLocalTavernSessionDeletedAt(cardId),
    );
    const next = Math.max(Date.now(), floor + 1);
    this.lastSessionMonotonicAt.set(cardId, next);
    return next;
  }

  private nextMonotonicArchiveAt(cardId: string): number {
    const floor = Math.max(
      this.lastArchiveMonotonicAt.get(cardId) || 0,
      getLocalTavernArchiveUpdatedAt(cardId),
    );
    const next = Math.max(Date.now(), floor + 1);
    this.lastArchiveMonotonicAt.set(cardId, next);
    return next;
  }
  /** 引用+尾指征级去重：仅在同一数组未发生长度/尾部变更且上次保存未失败时复用 Promise，杜绝失败吞错与原地变更丢写 */
  private lastSavedSessionRef = new Map<string, {
    ref: unknown;
    length: number;
    tailId: string;
    tailContentLen: number;
    promise: Promise<boolean>;
  }>();

  private archiveWriteGuard(cardId: string): () => boolean {
    const version = this.archiveGeneration.get(cardId) ?? 0;
    return () => !this.deletedArchiveOwners.has(cardId)
      && version === (this.archiveGeneration.get(cardId) ?? 0);
  }

  // Queue the complete read/modify/write, not just the final IndexedDB put.
  private updateArchives<T>(cardId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.archiveMutations.get(cardId);
    const next = previous ? previous.then(operation, operation) : Promise.resolve().then(operation);
    this.archiveMutations.set(cardId, next);
    const release = () => { if (this.archiveMutations.get(cardId) === next) this.archiveMutations.delete(cardId); };
    void next.then(release, release);
    return next;
  }

  private hydrationPromise: Promise<boolean> | null = null;

  private constructor() {
    this.load();
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      // Wave 58: 监听跨标签页大容量存储重水合事件，同步刷新 TavernStore 内存卡库，避免多标签页用旧快照覆盖新卡
      window.addEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, (event: Event) => {
        if (!this.cardsHydrated) return;
        const keys = (event as CustomEvent<{ keys?: string[] }>)?.detail?.keys;
        if (Array.isArray(keys) && keys.length > 0 && !keys.includes('ycy_tavern_cards')) return;
        const rawCards = readLargeTavernValue('ycy_tavern_cards');
        if (rawCards === null) return;
        this.loadCardsFromRaw(rawCards);
        if (!this.cards.some((card) => card.id === this.activeCardId)) {
          this.activeCardId = this.cards[0]?.id || PRESET_TAVERN_CARDS[0].id;
        }
        this.emitCardsChanged();
      });
    }
    if (typeof indexedDB !== 'undefined') {
      void this.hydrateLargeData();
    }
  }

  static getInstance(): TavernStore {
    if (!TavernStore.instance) {
      TavernStore.instance = new TavernStore();
    }
    return TavernStore.instance;
  }

  getCompleteCardIds(): string[] | null {
    return this.cardsHydrated ? [...this.cards, ...this.hiddenPresetCards].map((card) => card.id) : null;
  }

  private emitCardsChanged() {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent(TAVERN_CARDS_CHANGED_EVENT));
      } catch {}
    }
  }

  private loadCardsFromRaw(savedCards: string | null): boolean {
    this.cards = PRESET_TAVERN_CARDS.map((card) => ({ ...card }));
    this.hiddenPresetCards = [];
    let purgedRetired = false;
    try {
      if (savedCards) {
        const parsed = JSON.parse(savedCards);
        if (Array.isArray(parsed)) {
          const uniqueCards = new Map<string, TavernCharacterCard>();
          const hiddenCards = new Map<string, TavernCharacterCard>();
          for (const value of parsed.slice(0, 200 + HIDDEN_TAVERN_PRESET_CARD_IDS.size)) {
            const card = normalizeTavernCard(value);
            if (card) {
              if (RETIRED_TAVERN_PRESET_CARD_IDS.has(card.id)) {
                purgedRetired = true;
                continue;
              }
              if (isHiddenTavernPreset(card)) {
                if (!hiddenCards.has(card.id)) hiddenCards.set(card.id, card);
                continue;
              }
              if (uniqueCards.size < 200 && !uniqueCards.has(card.id)) uniqueCards.set(card.id, card);
            }
          }
          this.hiddenPresetCards = [...hiddenCards.values()];
          if (uniqueCards.size || hiddenCards.size) {
            const missingPresets = hiddenCards.size
              ? PRESET_TAVERN_CARDS.filter((card) => !uniqueCards.has(card.id))
              : [];
            this.cards = [...missingPresets.map((card) => ({ ...card })), ...uniqueCards.values()];
          }
        }
      }
    } catch {}
    const recents = readCardRecentsMap();
    for (const card of this.cards) {
      const recentTs = recents[card.id];
      if (recentTs && (!card.lastChattedAt || recentTs > card.lastChattedAt)) {
        card.lastChattedAt = recentTs;
      }
    }
    return purgedRetired;
  }

  private load() {
    const purgedRetired = this.loadCardsFromRaw(readLargeTavernValue('ycy_tavern_cards'));

    try {
      const savedActive = localStorage.getItem('ycy_tavern_active_id');
      const selected = this.cards.find((card) => card.id === savedActive);
      const replacement = savedActive && HIDDEN_TAVERN_PRESET_CARD_IDS.has(savedActive)
        ? this.cards.find((card) => card.id === PRESET_TAVERN_CARDS[0].id)
        : undefined;
      this.activeCardId = (selected || replacement || this.cards[0]).id;
    } catch {
      this.activeCardId = this.cards[0].id;
    }

    try {
      const savedDzmm = localStorage.getItem('ycy_dzmm_config');
      if (savedDzmm) this.tavernModelConfig = normalizeTavernModelConfig(JSON.parse(savedDzmm));
    } catch {
      this.tavernModelConfig = { ...DEFAULT_TAVERN_MODEL_CONFIG };
    }

    try {
      const savedImageConfig = localStorage.getItem('ycy_tavern_image_config');
      if (savedImageConfig) this.tavernImageModelConfig = normalizeTavernImageModelConfig(JSON.parse(savedImageConfig));
    } catch {
      this.tavernImageModelConfig = { ...DEFAULT_TAVERN_IMAGE_MODEL_CONFIG };
    }

    try {
      const savedPlayerProfile = localStorage.getItem('ycy_tavern_player_profile');
      if (savedPlayerProfile) this.playerProfile = normalizeTavernPlayerProfile(JSON.parse(savedPlayerProfile));
    } catch {
      this.playerProfile = { identity: '', presets: [] };
    }

    if (purgedRetired && this.cardsHydrated) this.saveCards();
  }

  /**
   * 异步从 IndexedDB 回填大容量卡片/世界书/插件数据，避免 localStorage 5MB 配额限制导致大卡丢失。
   * 若在回填完成前用户已导入或修改了角色卡，自动合并后再落盘，绝不覆盖历史导入卡片。
   */
  async hydrateLargeData(): Promise<boolean> {
    if (this.cardsHydrated) return false;
    if (this.hydrationPromise) return this.hydrationPromise;

    const run = async (): Promise<boolean> => {
      try {
        const { hydratedKeys } = await hydrateLargeTavernStorage();
        if (!isLargeTavernStorageHydrated()) {
          // IndexedDB 读失败时严禁将 cardsHydrated 置为 true，避免空/旧卡片列表覆写离线大数据
          return false;
        }
        const hadPending = this.pendingCardUpserts.size > 0 || this.pendingCardPatches.size > 0 || this.pendingCardDeletes.size > 0;
        let changed = false;

        if (hydratedKeys.includes('ycy_tavern_cards')) {
          const rawIdbCards = readLargeTavernValue('ycy_tavern_cards');
          if (rawIdbCards) {
            this.loadCardsFromRaw(rawIdbCards);
            changed = true;
          }
        }

        // 重放在 IndexedDB 回填完成前发生的增删改操作，防止竞态丢卡或用未回填默认卡覆盖真实大卡
        if (this.pendingCardDeletes.size > 0) {
          this.cards = this.cards.filter((c) => !this.pendingCardDeletes.has(c.id));
          this.pendingCardDeletes.clear();
          changed = true;
        }
        if (this.pendingCardPatches.size > 0) {
          for (const [cardId, patch] of this.pendingCardPatches.entries()) {
            const idx = this.cards.findIndex((item) => item.id === cardId);
            if (idx >= 0) {
              this.cards[idx] = { ...this.cards[idx], ...patch };
              changed = true;
            }
          }
          this.pendingCardPatches.clear();
        }
        if (this.pendingCardUpserts.size > 0) {
          for (const card of this.pendingCardUpserts.values()) {
            this.cards = [card, ...this.cards.filter((item) => item.id !== card.id)];
          }
          this.pendingCardUpserts.clear();
          changed = true;
        }
        if (this.cards.length === 0) {
          this.cards = PRESET_TAVERN_CARDS.map((card) => ({ ...card }));
          changed = true;
        }

        this.cardsHydrated = true;

        try {
          const savedActive = localStorage.getItem('ycy_tavern_active_id');
          const selected = this.cards.find((card) => card.id === savedActive);
          if (selected) this.activeCardId = selected.id;
          else if (!this.cards.some((card) => card.id === this.activeCardId)) {
            this.activeCardId = this.cards[0]?.id || PRESET_TAVERN_CARDS[0].id;
          }
        } catch {}

        if (hadPending) {
          await this.saveCardsAsync();
        }
        if (changed) {
          this.emitCardsChanged();
        }
        return changed;
      } catch {
        // IDB 回填抛出异常时保持 cardsHydrated=false 与挂起变更，绝不覆盖未水合的大卡数据
        return false;
      } finally {
        this.hydrationPromise = null;
      }
    };

    this.hydrationPromise = run();
    return this.hydrationPromise;
  }

  private saveMeta() {
    try {
      localStorage.setItem('ycy_tavern_active_id', this.activeCardId);
      // 沿用旧键名读取现有用户数据；内容现已明确为 App 本地酒馆兼容模型配置。
      localStorage.setItem('ycy_dzmm_config', JSON.stringify(this.tavernModelConfig));
      localStorage.setItem('ycy_tavern_image_config', JSON.stringify(this.tavernImageModelConfig));
      localStorage.setItem('ycy_tavern_player_profile', JSON.stringify(this.playerProfile));
    } catch {}
  }

  private saveCards(requireLocalCommit = false): boolean {
    if (!this.cardsHydrated) {
      // 未完成 IndexedDB 回填前绝不能把未完整的内存卡片覆盖写入 IndexedDB
      return true;
    }
    try {
      this.cardLibraryWriteEpoch += 1;
      return writeLargeTavernValue('ycy_tavern_cards', JSON.stringify([...this.cards, ...this.hiddenPresetCards]), { requireLocalCommit }).persisted;
    } catch {
      return false;
    }
  }

  async saveCardsAsync(visibleCards?: readonly TavernCharacterCard[]): Promise<boolean> {
    if (!this.cardsHydrated) {
      await this.hydrateLargeData();
    }
    if (!this.cardsHydrated) return false;
    try {
      this.cardLibraryWriteEpoch += 1;
      const res = await writeLargeTavernValueAsync('ycy_tavern_cards', JSON.stringify([...(visibleCards ?? this.cards), ...this.hiddenPresetCards]));
      return res.persisted;
    } catch {
      return false;
    }
  }

  save() {
    if (this.cardsHydrated) {
      this.saveCards();
    }
    this.saveMeta();
  }

  hasHydratedCards(): boolean { return this.cardsHydrated; }

  getCards(): TavernCharacterCard[] {
    return this.cards.map((card) => ({ ...card }));
  }

  getPlayerProfile(): TavernPlayerProfile {
    return {
      identity: this.playerProfile.identity,
      presets: this.playerProfile.presets.map((preset) => ({ ...preset })),
    };
  }

  private commitPlayerProfile(value: unknown): boolean {
    const next = normalizeTavernPlayerProfile(value);
    try {
      localStorage.setItem('ycy_tavern_player_profile', JSON.stringify(next));
      this.playerProfile = next;
      emitTavernSyncMutation('presets', 'all', 'upsert');
      return true;
    } catch {
      return false;
    }
  }

  setPlayerIdentity(identity: unknown): boolean {
    return this.commitPlayerProfile({ ...this.playerProfile, identity });
  }

  upsertPlayerPreset(value: Partial<TavernPlayerPreset>): TavernPlayerPreset | null {
    const existing = this.playerProfile.presets.find((preset) => preset.id === value.id);
    const now = Date.now();
    const normalized = normalizeTavernPlayerPreset({
      ...existing,
      ...value,
      id: existing?.id || createTavernPlayerPresetId(),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
    if (!normalized) return null;
    if (!existing && this.playerProfile.presets.length >= MAX_TAVERN_PLAYER_PRESETS) return null;
    const next = existing
      ? this.playerProfile.presets.map((preset) => preset.id === normalized.id ? normalized : preset)
      : [normalized, ...this.playerProfile.presets];
    if (!this.commitPlayerProfile({ ...this.playerProfile, presets: next })) return null;
    return { ...normalized };
  }

  togglePlayerPreset(id: string): boolean | null {
    const preset = this.playerProfile.presets.find((item) => item.id === id);
    if (!preset) return null;
    const enabled = !preset.enabled;
    const next = this.playerProfile.presets.map((item) => item.id === id
      ? { ...item, enabled, updatedAt: Date.now() }
      : item);
    return this.commitPlayerProfile({ ...this.playerProfile, presets: next }) ? enabled : null;
  }

  deletePlayerPreset(id: string): boolean {
    const next = this.playerProfile.presets.filter((preset) => preset.id !== id);
    if (next.length === this.playerProfile.presets.length) return false;
    return this.commitPlayerProfile({ ...this.playerProfile, presets: next });
  }

  importPlayerProfile(value: unknown): {
    accepted: number;
    added: number;
    updated: number;
    skipped: number;
    identityImported: boolean;
    persisted: boolean;
  } {
    const candidate = Array.isArray(value)
      ? { identity: this.playerProfile.identity, presets: value }
      : value && typeof value === 'object' && !Array.isArray(value) && ('presets' in value || 'identity' in value)
        ? value
        : { identity: this.playerProfile.identity, presets: [value] };
    const identityImported = Boolean(
      value && typeof value === 'object' && !Array.isArray(value)
      && Object.prototype.hasOwnProperty.call(value, 'identity'),
    );
    const imported = normalizeTavernPlayerProfile(candidate);
    const merged = new Map(this.playerProfile.presets.map((preset) => [preset.id, preset]));
    let added = 0;
    let updated = 0;
    let skipped = 0;
    imported.presets.forEach((preset) => {
      if (merged.has(preset.id)) {
        merged.set(preset.id, preset);
        updated += 1;
      } else if (merged.size < MAX_TAVERN_PLAYER_PRESETS) {
        merged.set(preset.id, preset);
        added += 1;
      } else {
        skipped += 1;
      }
    });
    const persisted = this.commitPlayerProfile({
      identity: identityImported ? imported.identity : this.playerProfile.identity,
      presets: [...merged.values()],
    });
    return {
      accepted: imported.presets.length,
      added: persisted ? added : 0,
      updated: persisted ? updated : 0,
      skipped,
      identityImported,
      persisted,
    };
  }

  getActiveCard(): TavernCharacterCard {
    return this.cards.find((c) => c.id === this.activeCardId) || this.cards[0] || PRESET_TAVERN_CARDS[0];
  }

  setActiveCard(id: string) {
    if (!this.cards.some((card) => card.id === id)) return;
    this.activeCardId = id;
    this.saveMeta();
    this.emitCardsChanged();
  }

  addCard(card: TavernCharacterCard) {
    const normalized = normalizeTavernCard(card);
    if (!normalized || isHiddenTavernPreset(normalized)) return;
    this.deletedArchiveOwners.delete(normalized.id);
    this.cards = [normalized, ...this.cards.filter((item) => item.id !== normalized.id)];
    this.activeCardId = normalized.id;
    if (!this.cardsHydrated) {
      this.pendingCardDeletes.delete(normalized.id);
      this.pendingCardUpserts.set(normalized.id, normalized);
    } else {
      this.saveCards();
    }
    this.saveMeta();
    this.emitCardsChanged();
    emitTavernSyncMutation('card', normalized.id, 'upsert');
  }

  /**
   * 可等待持久化版本：先确保 IndexedDB 历史卡片已回填，再把新卡落盘到 IndexedDB 后返回，彻底杜绝重启丢卡。
   */
  async addCardAsync(card: TavernCharacterCard): Promise<boolean> {
    const normalized = normalizeTavernCard(card);
    if (!normalized || isHiddenTavernPreset(normalized)) return false;
    if (!this.cardsHydrated) {
      await this.hydrateLargeData();
    }
    if (!this.cardsHydrated) return false;
    const prevCards = this.cards;
    const prevActiveId = this.activeCardId;
    this.deletedArchiveOwners.delete(normalized.id);
    this.cards = [normalized, ...this.cards.filter((item) => item.id !== normalized.id)];
    this.activeCardId = normalized.id;
    const saved = await this.saveCardsAsync();
    if (!saved) {
      this.cards = prevCards;
      this.activeCardId = prevActiveId;
      return false;
    }
    this.saveMeta();
    this.emitCardsChanged();
    emitTavernSyncMutation('card', normalized.id, 'upsert');
    return true;
  }

  /**
   * 远端加密同步恢复专用：静默合入角色卡，不强行切走当前正在聊天的 activeCardId。
   */
  async upsertCardFromSyncAsync(card: TavernCharacterCard): Promise<boolean> {
    const normalized = normalizeTavernCard(card);
    if (!normalized || isHiddenTavernPreset(normalized)) return false;
    if (!this.cardsHydrated) {
      await this.hydrateLargeData();
    }
    if (!this.cardsHydrated) return false;
    const prevCards = this.cards;
    const existingIndex = this.cards.findIndex((item) => item.id === normalized.id);
    if (existingIndex >= 0) {
      const next = [...this.cards];
      next[existingIndex] = normalized;
      this.cards = next;
    } else {
      this.cards = [normalized, ...this.cards];
    }
    const saved = await this.saveCardsAsync();
    if (!saved) {
      this.cards = prevCards;
      return false;
    }
    this.deletedArchiveOwners.delete(normalized.id);
    this.emitCardsChanged();
    return true;
  }

  /**
   * 原地更新角色卡（如关联/解绑世界书），不切换 activeCardId 也不重排卡片顺序。
   */
  async updateCardInPlaceAsync(card: TavernCharacterCard): Promise<boolean> {
    const saved = await this.upsertCardFromSyncAsync(card);
    if (saved) {
      emitTavernSyncMutation('card', card.id, 'upsert');
    }
    return saved;
  }

  /** Serialize field-level writes and resolve the latest card only when the write starts. */
  patchCardInPlaceAsync(id: string, patch: Partial<Omit<TavernCharacterCard, 'id'>> | ((card: TavernCharacterCard) => Partial<Omit<TavernCharacterCard, 'id'>>)): Promise<boolean> {
    const write = this.targetedCardWrites.then(async () => {
      if (!this.cardsHydrated) await this.hydrateLargeData();
      if (!this.cardsHydrated) return false;
      const current = this.cards.find((card) => card.id === id);
      if (!current) return false;
      const fields = typeof patch === 'function' ? patch({ ...current }) : patch;
      const next = normalizeTavernCard({ ...current, ...fields, id });
      if (!next) return false;
      this.cards = this.cards.map((card) => card === current ? next : card);
      if (!await this.saveCardsAsync()) {
        this.cards = this.cards.map((card) => card === next ? current : card);
        return false;
      }
      this.emitCardsChanged();
      emitTavernSyncMutation('card', id, 'upsert');
      return true;
    });
    this.targetedCardWrites = write.then(() => undefined, () => undefined);
    return write.catch(() => false);
  }

  deleteCard(id: string): boolean {
    if (!this.cardsHydrated || this.cards.length <= 1 || !this.cards.some((card) => card.id === id)) return false;
    const previous = this.cards;
    this.cards = previous.filter((card) => card.id !== id);
    if (!this.saveCards(true)) {
      this.cards = previous;
      return false;
    }
    return this.finalizeCardDeletion(id);
  }

  /** Allow IDB-only card libraries, without purging any related data on an unconfirmed write. */
  deleteCardAsync(id: string): Promise<boolean> {
    const write = this.targetedCardWrites.then(async () => {
      if (!this.cardsHydrated) await this.hydrateLargeData();
      if (!this.cardsHydrated) return false;
      let stagedWriteSucceeded = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (this.cards.length <= 1 || !this.cards.some((card) => card.id === id)) break;
        const before = JSON.stringify(this.cards);
        const expectedEpoch = this.cardLibraryWriteEpoch + 1;
        const remaining = this.cards.filter((card) => card.id !== id);
        const saved = await this.saveCardsAsync(remaining).catch(() => false);
        if (!saved) break;
        stagedWriteSucceeded = true;
        // Another edit may have written a newer library while this transaction awaited IDB.
        if (expectedEpoch !== this.cardLibraryWriteEpoch || before !== JSON.stringify(this.cards)) continue;
        this.cards = remaining;
        return this.finalizeCardDeletion(id);
      }
      // Only the staged copy changed. On contention, restore the latest live library, including this card.
      if (stagedWriteSucceeded) await this.saveCardsAsync().catch(() => false);
      return false;
    });
    this.targetedCardWrites = write.then(() => undefined, () => undefined);
    return write;
  }

  private finalizeCardDeletion(id: string): boolean {
    this.deletedArchiveOwners.add(id);
    this.archiveGeneration.set(id, (this.archiveGeneration.get(id) ?? 0) + 1);
    if (this.activeCardId === id && this.cards.length > 0) this.activeCardId = this.cards[0].id;
    this.clearSession(id);
    try {
      const safeCardId = safeTavernId(id);
      if (safeCardId) {
        localStorage.removeItem(`ycy_tavern_memory_${safeCardId}`);
        clearBranchLibrary(safeCardId);
        localStorage.removeItem(`ycy_tavern_author_note_${safeCardId}`);
        // 已停用的好感状态栏。只在用户删除这张卡时清掉它自己的记录，读档和聊天都不再使用。
        localStorage.removeItem(`ycy_tavern_stats_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_draft_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_bookmarks_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_group_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_group_opts_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_notepad_v1_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_objectives_v1_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_scene_tracker_v1_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_explicit_reset_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_scene_audio_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_rpg_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_rpg_slots_${safeCardId}`);
        localStorage.removeItem(`ycy_rpg_unlocked_endings_${safeCardId}`);
        localStorage.removeItem(`ycy_tavern_chat_worldbooks_${safeCardId}`);
        removeLargeTavernValue(`ycy_tavern_auto_backups_${safeCardId}`);
        removeLargeTavernValue(`ycy_tavern_immersive_group_${safeCardId}`);
        // 清理大存储/全局映射表中归属于该卡的立绘差分、换装、皮肤、覆盖与草稿，防止删卡后孤立残留
        const pruneLargeMapKey = (storageKey: string) => {
          try {
            const raw = readLargeTavernValue(storageKey);
            if (!raw) return;
            const map = JSON.parse(raw);
            if (map && typeof map === 'object' && !Array.isArray(map) && Object.prototype.hasOwnProperty.call(map, safeCardId)) {
              delete map[safeCardId];
              writeLargeTavernValue(storageKey, JSON.stringify(map));
            }
          } catch {}
        };
        pruneLargeMapKey('ycy_tavern_custom_expressions_v1');
        pruneLargeMapKey('ycy_tavern_costumes_v1');
        const pruneSmallMapKey = (storageKey: string, subField?: string) => {
          try {
            const raw = localStorage.getItem(storageKey);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
            const target = subField ? parsed[subField] : parsed;
            if (!target || typeof target !== 'object' || Array.isArray(target)) return;
            let changed = false;
            if (Object.prototype.hasOwnProperty.call(target, safeCardId)) {
              delete target[safeCardId];
              changed = true;
            }
            if (
              storageKey === 'ycy_tavern_input_drafts_v1'
              || storageKey === 'ycy_tavern_chat_sysprompt_v1'
              || storageKey === 'ycy_tavern_chat_field_overrides_v1'
              || storageKey === 'ycy_tavern_chat_example_overrides_v1'
            ) {
              const prefix = `${safeCardId}::`;
              for (const k of Object.keys(target)) {
                if (k.startsWith(prefix)) {
                  delete target[k];
                  changed = true;
                }
              }
            }
            if (changed) localStorage.setItem(storageKey, JSON.stringify(parsed));
          } catch {}
        };
        pruneSmallMapKey('ycy_tavern_card_themes_v1');
        pruneSmallMapKey('ycy_tavern_card_overrides_v1');
        pruneSmallMapKey('ycy_tavern_input_drafts_v1');
        pruneSmallMapKey('ycy_tavern_custom_tts_v1', 'voiceMap');
        pruneSmallMapKey('ycy_tavern_text_blip_v1', 'perCardPitch');
        const WORKSHOP_PER_CARD_MAP_KEYS = [
          'ycy_tavern_arc_beats_v1',
          'ycy_tavern_char_stats_v1',
          'ycy_tavern_clue_board_v1',
          'ycy_tavern_contracts_ledger_v1',
          'ycy_tavern_factions_v1',
          'ycy_tavern_group_chat_settings_v1',
          'ycy_tavern_group_relations_v1',
          'ycy_tavern_milestones_v1',
          'ycy_tavern_narrative_style_v1',
          'ycy_tavern_output_blueprint_v1',
          'ycy_tavern_persona_overlay_v1',
          'ycy_tavern_plot_oracle_v1',
          'ycy_tavern_psych_profile_v1',
          'ycy_tavern_speech_style_v1',
          'ycy_tavern_status_effects_v1',
          'ycy_tavern_wardrobe_v1',
          'ycy_tavern_word_ban_v1',
          'ycy_tavern_world_clock_v1',
          'ycy_tavern_chapters_v1',
          'ycy_tavern_chat_sysprompt_v1',
          'ycy_tavern_chat_field_overrides_v1',
          'ycy_tavern_chat_example_overrides_v1',
          'ycy_tavern_card_auto_pins_v1',
          'ycy_tavern_alt_descriptions_v1',
          'ycy_tavern_card_revisions_v1',
          'ycy_tavern_card_image_prompts_v1',
          'ycy_tavern_wallpaper_filters_v1',
          'ycy_tavern_waifu_mode_v1',
          'ycy_tavern_input_history_v1',
          'ycy_tavern_chat_persona_lock_v1',
          'ycy_tavern_inventory_v1',
          'ycy_tavern_location_map_v1',
          'ycy_tavern_inworld_msgs_v1',
          'ycy_tavern_story_choices_v1',
          'ycy_tavern_dice_tray_v1',
          'ycy_tavern_card_recents_v1',
        ];
        for (const mapKey of WORKSHOP_PER_CARD_MAP_KEYS) {
          pruneSmallMapKey(mapKey);
        }
        // Wave 68: 清理按数组保存的置顶会话与卡内正则静音名单残留 ID
        for (const listKey of ['ycy_tavern_pinned_chats_v1', 'ycy_tavern_scoped_regex_muted_cards_v1']) {
          try {
            const raw = localStorage.getItem(listKey);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.includes(safeCardId)) {
              localStorage.setItem(listKey, JSON.stringify(parsed.filter((item) => item !== safeCardId)));
            }
          } catch {}
        }
        unbindOrRemoveWorldbooksForCard(safeCardId);
        void import('./tavernVectorMemory')
          .then((mod) => mod.clearTavernVectorIndex(safeCardId))
          .catch(() => {});
      }
    } catch {}
    const safeCardId = safeTavernId(id);
    if (safeCardId) void this.updateArchives(safeCardId, async () => {
      try {
        localStorage.removeItem(`ycy_tavern_archives_${safeCardId}`);
        localStorage.removeItem(tavernArchiveLibraryUpdatedKey(safeCardId));
      } catch {}
      return deleteTavernArchiveRecord(safeCardId);
    });
    this.saveMeta();
    this.emitCardsChanged();
    if (safeCardId) {
      emitTavernSyncMutation('card', safeCardId, 'delete');
      emitTavernSyncMutation('session', safeCardId, 'delete');
      emitTavernSyncMutation('archive', safeCardId, 'delete');
    }
    return true;
  }

  private recordPendingCardPatch(id: string, patch: Partial<TavernCharacterCard>) {
    const existingUpsert = this.pendingCardUpserts.get(id);
    if (existingUpsert) {
      this.pendingCardUpserts.set(id, { ...existingUpsert, ...patch });
      return;
    }
    const prev = this.pendingCardPatches.get(id) || {};
    this.pendingCardPatches.set(id, { ...prev, ...patch });
  }

  toggleCardEnchant(id: string) {
    const c = this.cards.find((card) => card.id === id);
    if (c) {
      c.hardwareEnchanted = !c.hardwareEnchanted;
      if (!this.cardsHydrated) this.recordPendingCardPatch(c.id, { hardwareEnchanted: c.hardwareEnchanted });
      else this.saveCards();
      this.emitCardsChanged();
      emitTavernSyncMutation('card', c.id, 'upsert');
    }
  }

  toggleCardPinned(id: string): boolean {
    const c = this.cards.find((card) => card.id === id);
    if (!c) return false;
    c.pinned = !c.pinned;
    if (!this.cardsHydrated) this.recordPendingCardPatch(c.id, { pinned: c.pinned });
    else this.saveCards();
    this.emitCardsChanged();
    emitTavernSyncMutation('card', c.id, 'upsert');
    return Boolean(c.pinned);
  }

  touchCardLastChatted(id: string) {
    const c = this.cards.find((card) => card.id === id);
    if (c) {
      const now = Date.now();
      c.lastChattedAt = now;
      // Wave 54: 仅写入轻量时间戳侧表（<4 KB），不再每条回复全量序列化整库角色卡或触发 NAS 多 MB 角色卡重传
      writeCardRecentTimestamp(c.id, now);
    }
  }

  updateCardVisuals(cardId: string, visuals: {
    sceneWallpaper?: string | null;
    sceneWallpaperOverlay?: number | null;
    expressions?: TavernCharacterExpressions | null;
  }): TavernCharacterCard | null {
    const cardIndex = this.cards.findIndex((card) => card.id === cardId);
    if (cardIndex === -1) return null;
    const current = this.cards[cardIndex];
    const visualPatch: Partial<TavernCharacterCard> = {
      sceneWallpaper: visuals.sceneWallpaper === null
        ? undefined
        : (visuals.sceneWallpaper !== undefined ? normalizeSceneWallpaper(visuals.sceneWallpaper) : current.sceneWallpaper),
      sceneWallpaperOverlay: visuals.sceneWallpaperOverlay === null
        ? undefined
        : (visuals.sceneWallpaperOverlay !== undefined ? normalizeSceneWallpaperOverlay(visuals.sceneWallpaperOverlay) : current.sceneWallpaperOverlay),
      expressions: visuals.expressions === null
        ? undefined
        : (visuals.expressions !== undefined ? normalizeExpressions(visuals.expressions) : current.expressions),
    };
    const next: TavernCharacterCard = {
      ...current,
      ...visualPatch,
    };
    this.cards[cardIndex] = next;
    if (!this.cardsHydrated) this.recordPendingCardPatch(next.id, visualPatch);
    else this.saveCards();
    this.emitCardsChanged();
    emitTavernSyncMutation('card', next.id, 'upsert');
    return { ...next };
  }

  getTavernModelConfig(): TavernModelConfig {
    return {
      ...this.tavernModelConfig,
      apiKey: this.transientTavernApiKey || this.tavernModelConfig.apiKey,
    };
  }

  setTavernModelConfig(config: Partial<TavernModelConfig>) {
    const current = this.getTavernModelConfig();
    const merged = { ...current, ...config };
    const provider = ['system', 'dzmm', 'custom'].includes(String(merged.provider))
      ? merged.provider as TavernModelConfig['provider']
      : 'system';
    if (provider === 'custom' && !parseCustomModelApiBaseUrl(merged.baseUrl)) {
      throw new Error('兼容 API 地址无效：只支持 http 或 https，且不能包含账号密码、查询串或片段');
    }
    const nextScope = getTavernCredentialScope({ ...merged, provider });
    const scopeChanged = getTavernCredentialScope(current) !== nextScope;
    const hasExplicitApiKey = Object.prototype.hasOwnProperty.call(config, 'apiKey')
      && typeof config.apiKey === 'string';
    const suppliedApiKey = String(hasExplicitApiKey ? config.apiKey : current.apiKey).trim().slice(0, 1000);
    // A form commonly submits the previous key together with a newly edited URL.
    // Treat that unchanged value as inherited, not as consent to send it to another origin.
    const incomingApiKey = scopeChanged && (!hasExplicitApiKey || suppliedApiKey === current.apiKey)
      ? ''
      : suppliedApiKey;
    if (provider === 'dzmm' && !incomingApiKey) {
      throw new Error('请先从 DZMM 官网 API 页面获取个人 API Token');
    }
    const next = normalizeTavernModelConfig({
      ...merged,
      provider,
      apiKey: incomingApiKey,
      baseUrl: provider === 'dzmm' ? DZMM_CARD_CHAT_BASE_URL : merged.baseUrl,
      model: provider === 'dzmm' ? String(merged.model || DZMM_DEFAULT_MODEL) : merged.model,
      rememberApiKey: provider !== 'system' && merged.rememberApiKey === true,
    });
    this.transientTavernApiKey = provider === 'system' ? '' : incomingApiKey;
    this.tavernModelConfig = next;
    this.saveMeta();
  }

  getTavernImageModelConfig(): TavernImageModelConfig {
    return {
      ...this.tavernImageModelConfig,
      apiKey: this.transientTavernImageApiKey || this.tavernImageModelConfig.apiKey,
    };
  }

  setTavernImageModelConfig(config: Partial<TavernImageModelConfig>) {
    const current = this.getTavernImageModelConfig();
    const merged = { ...current, ...config };
    const provider: TavernImageModelConfig['provider'] = merged.provider === 'custom'
      ? 'custom'
      : merged.provider === 'siliconflow'
        ? 'siliconflow'
      : merged.provider === 'volcengine_plan'
        ? 'volcengine_plan'
      : merged.provider === 'local_sd'
        ? 'local_sd'
        : 'system';
    if (provider === 'custom' && !parseApiBaseUrl(merged.baseUrl)) {
      throw new Error('生图 API 地址无效，必须使用 HTTPS（仅本机 localhost 可使用 HTTP）');
    }
    if (provider === 'local_sd' && !parseLocalNetworkApiBaseUrl(merged.baseUrl)) {
      throw new Error('本地 SD 地址无效，请填写 localhost 或局域网地址，例如 http://192.168.1.100:7860');
    }
    const scopeChanged = getTavernImageCredentialScope(current)
      !== getTavernImageCredentialScope({ ...merged, provider });
    const hasExplicitApiKey = Object.prototype.hasOwnProperty.call(config, 'apiKey')
      && typeof config.apiKey === 'string';
    const suppliedApiKey = String(hasExplicitApiKey ? config.apiKey : current.apiKey).trim().slice(0, 1000);
    const incomingApiKey = scopeChanged && (!hasExplicitApiKey || suppliedApiKey === current.apiKey)
      ? ''
      : suppliedApiKey;
    const hasDedicatedKey = provider === 'custom' || provider === 'siliconflow';
    const next = normalizeTavernImageModelConfig({
      ...merged,
      provider,
      apiKey: hasDedicatedKey ? incomingApiKey : '',
      baseUrl: provider === 'siliconflow'
        ? SILICONFLOW_IMAGE_BASE_URL
        : provider === 'volcengine_plan' ? VOLCENGINE_PLAN_IMAGE_BASE_URL
        : provider === 'local_sd' ? parseLocalNetworkApiBaseUrl(merged.baseUrl) || LOCAL_SD_DEFAULT_BASE_URL
        : merged.baseUrl,
      model: provider === 'siliconflow'
        ? isSiliconflowImageModel(merged.model) ? merged.model : DEFAULT_SILICONFLOW_IMAGE_MODEL
        : provider === 'volcengine_plan' ? VOLCENGINE_PLAN_IMAGE_MODEL
        : provider === 'local_sd' ? String(merged.model || '').trim().slice(0, 200)
        : merged.model,
      rememberApiKey: hasDedicatedKey && merged.rememberApiKey === true,
    });
    this.transientTavernImageApiKey = hasDedicatedKey ? incomingApiKey : '';
    this.tavernImageModelConfig = next;
    this.saveMeta();
  }

  private getLocalSessionMirror(safeCardId: string): TavernStoredMessage[] | null {
    try {
      const deletedAt = getLocalTavernSessionDeletedAt(safeCardId);
      const updatedAt = getLocalTavernSessionUpdatedAt(safeCardId);
      const saved = localStorage.getItem(`ycy_tavern_chat_${safeCardId}`);
      if (saved) {
        const raw: unknown = JSON.parse(saved);
        const messages = normalizeTavernMessages(raw);
        if ((messages.length > 0 || (Array.isArray(raw) && raw.length === 0)) && (!deletedAt || updatedAt > deletedAt)) {
          if (deletedAt) clearLocalTavernSessionDeleted(safeCardId);
          return messages;
        }
      }
    } catch {}
    return null;
  }

  getSession(cardId: string): TavernStoredMessage[] | null {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return null;
    const mirror = this.getLocalSessionMirror(safeCardId);
    if (mirror !== null) {
      this.sessionMemoryCache.set(safeCardId, mirror);
      return mirror;
    }
    try {
      const deletedAt = getLocalTavernSessionDeletedAt(safeCardId);
      if (!deletedAt && localStorage.getItem(`ycy_tavern_session_idb_${safeCardId}`) === '1') {
        const cached = this.sessionMemoryCache.get(safeCardId);
        if (cached) return cached;
      }
    } catch {}
    return null;
  }

  async getSessionAsync(cardId: string): Promise<TavernStoredMessage[] | null> {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return null;
    const record = await loadTavernSessionRecord(safeCardId);
    // IndexedDB can yield for several frames. Read the mirror only after that wait.
    const legacyMessages = this.getLocalSessionMirror(safeCardId);
    const localUpdatedAt = getLocalTavernSessionUpdatedAt(safeCardId);
    const deletedAt = getLocalTavernSessionDeletedAt(safeCardId);
    if (record) {
      const messages = normalizeTavernMessages(record.messages);
      const recordIsNewerThanDeletion = !deletedAt || record.updatedAt > deletedAt;
      if ((messages.length > 0 || record.messages.length === 0) && recordIsNewerThanDeletion && (!legacyMessages || record.updatedAt >= localUpdatedAt)) {
        if (deletedAt) clearLocalTavernSessionDeleted(safeCardId);
        this.sessionMemoryCache.set(safeCardId, messages);
        try { localStorage.setItem(`ycy_tavern_session_idb_${safeCardId}`, '1'); } catch {}
        return messages;
      }
    }
    if ( !deletedAt && legacyMessages ) {
      this.sessionMemoryCache.set(safeCardId, legacyMessages);
    }
    // A read must not enqueue an old snapshot (or deletion) behind a newer save.
    return deletedAt ? null : legacyMessages;
  }

  getMemory(cardId: string): TavernMemoryState {
    try {
      const safeCardId = safeTavernId(cardId);
      if (!safeCardId) return normalizeTavernMemoryState(undefined);
      return normalizeTavernMemoryState(JSON.parse(localStorage.getItem(`ycy_tavern_memory_${safeCardId}`) || '{}'));
    } catch {
      return normalizeTavernMemoryState(undefined);
    }
  }

  saveMemory(cardId: string, value: unknown): TavernMemoryState | null {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return null;
    const memory = normalizeTavernMemoryState(value);
    try {
      localStorage.setItem(`ycy_tavern_memory_${safeCardId}`, JSON.stringify(memory));
      emitTavernSyncMutation('session', safeCardId, 'upsert');
      return memory;
    } catch {
      return null;
    }
  }

  clearMemory(cardId: string): boolean {
    try {
      const safeCardId = safeTavernId(cardId);
      if (!safeCardId) return false;
      localStorage.removeItem(`ycy_tavern_memory_${safeCardId}`);
      emitTavernSyncMutation('session', safeCardId, 'upsert');
      return true;
    } catch {
      return false;
    }
  }

  getAuthorNote(cardId: string): TavernAuthorNoteState {
    try {
      const safeCardId = safeTavernId(cardId);
      if (!safeCardId) return normalizeTavernAuthorNote(undefined);
      return normalizeTavernAuthorNote(JSON.parse(localStorage.getItem(`ycy_tavern_author_note_${safeCardId}`) || '{}'));
    } catch {
      return normalizeTavernAuthorNote(undefined);
    }
  }

  saveAuthorNote(cardId: string, value: unknown): TavernAuthorNoteState | null {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return null;
    const note = normalizeTavernAuthorNote({
      ...(value && typeof value === 'object' && !Array.isArray(value) ? value : {}),
      updatedAt: Date.now(),
    });
    try {
      localStorage.setItem(`ycy_tavern_author_note_${safeCardId}`, JSON.stringify(note));
      emitTavernSyncMutation('session', safeCardId, 'upsert');
      return note;
    } catch {
      return null;
    }
  }

  clearAuthorNote(cardId: string): boolean {
    try {
      const safeCardId = safeTavernId(cardId);
      if (!safeCardId) return false;
      localStorage.removeItem(`ycy_tavern_author_note_${safeCardId}`);
      emitTavernSyncMutation('session', safeCardId, 'upsert');
      return true;
    } catch {
      return false;
    }
  }

  getGenerationConfig(): TavernGenerationConfig {
    try {
      return normalizeTavernGenerationConfig(JSON.parse(localStorage.getItem('ycy_tavern_generation_config') || '{}'));
    } catch {
      return normalizeTavernGenerationConfig(undefined);
    }
  }

  /**
   * 获取指定角色卡实际生效的生成与上下文配置：
   * 若该角色卡在「长期记忆与上下文」中单独设置了上下文上限或历史条数，则优先使用角色专属值，否则跟随全局配置。
   */
  getEffectiveGenerationConfig(cardId?: string): TavernGenerationConfig {
    const base = this.getGenerationConfig();
    if (!cardId) return base;
    return resolveCardGenerationConfig(base, this.getMemory(cardId));
  }

  saveGenerationConfig(value: unknown): TavernGenerationConfig | null {
    const config = normalizeTavernGenerationConfig(value);
    try {
      localStorage.setItem('ycy_tavern_generation_config', JSON.stringify(config));
      emitTavernSyncMutation('presets', 'all', 'upsert');
      return config;
    } catch {
      return null;
    }
  }

  getGroupScene(hostCardId: string): TavernGroupScene {
    const safeHostCardId = safeTavernId(hostCardId) || this.activeCardId;
    try {
      const raw = JSON.parse(localStorage.getItem(`ycy_tavern_group_${safeHostCardId}`) || '{}');
      return normalizeTavernGroupScene(raw, safeHostCardId, this.cards.map((card) => card.id));
    } catch {
      return normalizeTavernGroupScene({}, safeHostCardId, this.cards.map((card) => card.id));
    }
  }

  saveGroupScene(hostCardId: string, participantIds: unknown) {
    const safeHostCardId = safeTavernId(hostCardId);
    if (!safeHostCardId) return;
    const group = normalizeTavernGroupScene({ participantIds }, safeHostCardId, this.cards.map((card) => card.id));
    try {
      localStorage.setItem(`ycy_tavern_group_${safeHostCardId}`, JSON.stringify(group));
      emitTavernSyncMutation('session', safeHostCardId, 'upsert');
    } catch {}
  }

  private writeSessionMirror(cardId: string, serialized: string, timestamp?: number): boolean {
    const key = tavernSessionUpdatedKey(cardId);
    const resolvedTs = typeof timestamp === 'number' && Number.isFinite(timestamp)
      ? timestamp
      : this.nextMonotonicSessionAt(cardId);
    let previousTime: string | null = null;
    let wroteTime = false;
    try {
      // Reserve the small metadata entry before overwriting the previous conversation.
      previousTime = localStorage.getItem(key);
      localStorage.setItem(key, String(resolvedTs));
      wroteTime = true;
      localStorage.setItem(`ycy_tavern_chat_${cardId}`, serialized);
    } catch {
      if (wroteTime) {
        try {
          if (previousTime === null) localStorage.removeItem(key);
          else localStorage.setItem(key, previousTime);
        } catch {}
      }
      return false;
    }
    // The previous IDB marker is stale only once the newer local mirror exists.
    try { localStorage.removeItem(`ycy_tavern_session_idb_${cardId}`); } catch {}
    clearLocalTavernSessionDeleted(cardId);
    return true;
  }

  saveSession(cardId: string, messages: unknown): boolean {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return false;
    this.sessionMirrorOwners.delete(safeCardId);
    this.lastSavedSessionRef.delete(safeCardId);
    const normalized = normalizeTavernMessages(messages);
    const saved = this.writeSessionMirror(safeCardId, JSON.stringify(normalized));
    if (saved) {
      this.sessionMemoryCache.set(safeCardId, normalized);
      emitTavernSyncMutation('session', safeCardId, 'upsert');
    }
    return saved;
  }

  async saveSessionAsync(cardId: string, messages: unknown, origin: TavernSyncOrigin = 'local'): Promise<boolean> {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return false;
    const tailMsg = Array.isArray(messages) && messages.length > 0 ? messages[messages.length - 1] as any : null;
    const tailId = typeof tailMsg?.id === 'string' ? tailMsg.id : '';
    const tailContentLen = typeof tailMsg?.content === 'string' ? tailMsg.content.length : 0;
    if (Array.isArray(messages)) {
      const prev = this.lastSavedSessionRef.get(safeCardId);
      if (prev && prev.ref === messages && prev.length === messages.length && prev.tailId === tailId && prev.tailContentLen === tailContentLen) {
        return prev.promise;
      }
    }
    const normalized = normalizeTavernMessages(messages);
    // [] is an explicit empty chat (for example after /del), not an invalid payload.
    if (normalized.length === 0 && !(Array.isArray(messages) && messages.length === 0)) return false;
    const serialized = JSON.stringify(normalized);
    const serializedByteSize = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(serialized).byteLength
      : serialized.length * 2;
    const owner = Symbol(safeCardId);
    this.sessionMirrorOwners.set(safeCardId, owner);
    const isCurrent = () => this.sessionMirrorOwners.get(safeCardId) === owner;
    const previousMirrorAt = getLocalTavernSessionUpdatedAt(safeCardId);
    const finishRepositorySave = (removeMirror: boolean) => {
      if (!isCurrent() || getLocalTavernSessionUpdatedAt(safeCardId) !== previousMirrorAt) return;
      clearLocalTavernSessionDeleted(safeCardId);
      // 若需卸载本地镜像，先删旧的大体积 ycy_tavern_chat_* 腾出配额，再写极小的 idb 标记，防止满配额时标记写入失败
      if (removeMirror) {
        try {
          localStorage.removeItem(`ycy_tavern_chat_${safeCardId}`);
          localStorage.removeItem(tavernSessionUpdatedKey(safeCardId));
        } catch {}
      }
      try { localStorage.setItem(`ycy_tavern_session_idb_${safeCardId}`, '1'); } catch {}
    };
    const saveRequestedAt = this.nextMonotonicSessionAt(safeCardId);
    const savePromise = (async (): Promise<boolean> => {
      try {
        if (typeof indexedDB !== 'undefined' && serialized.length > TAVERN_LOCAL_SESSION_MIRROR_MAX_CHARS) {
          const repositorySaved = await saveTavernSessionRecord(safeCardId, normalized, serializedByteSize, saveRequestedAt);
          if (!isCurrent()) return repositorySaved;
          if (repositorySaved) {
            this.sessionMemoryCache.set(safeCardId, normalized);
            finishRepositorySave(true);
            emitTavernSyncMutation('session', safeCardId, 'upsert', origin);
            return true;
          }
        }
        const localSaved = this.writeSessionMirror(safeCardId, serialized, saveRequestedAt);
        if (localSaved) this.sessionMemoryCache.set(safeCardId, normalized);
        const repositorySaved = await saveTavernSessionRecord(safeCardId, normalized, serializedByteSize, saveRequestedAt);
        if (!isCurrent()) return localSaved || repositorySaved;
        if (repositorySaved && !localSaved) {
          this.sessionMemoryCache.set(safeCardId, normalized);
          finishRepositorySave(true);
        } else if (repositorySaved) {
          try { localStorage.setItem(`ycy_tavern_session_idb_${safeCardId}`, '1'); } catch {}
        }
        const ok = localSaved || repositorySaved;
        if (ok) emitTavernSyncMutation('session', safeCardId, 'upsert', origin);
        return ok;
      } finally {
        if (isCurrent()) this.sessionMirrorOwners.delete(safeCardId);
      }
    })();
    if (Array.isArray(messages)) {
      const entry = { ref: messages, length: messages.length, tailId, tailContentLen, promise: savePromise };
      this.lastSavedSessionRef.set(safeCardId, entry);
      void savePromise.then((ok) => {
        if (!ok && this.lastSavedSessionRef.get(safeCardId) === entry) {
          this.lastSavedSessionRef.delete(safeCardId);
        }
      }, () => {
        if (this.lastSavedSessionRef.get(safeCardId) === entry) {
          this.lastSavedSessionRef.delete(safeCardId);
        }
      });
    }
    return savePromise;
  }

  hasPendingSessionWrite(cardId: string): boolean {
    return this.sessionMirrorOwners.has(cardId);
  }

  async commitConversationSnapshot(
    cardId: string, messages: unknown, library: TavernBranchLibrary, isCurrent: () => boolean,
  ): Promise<boolean> {
    const id = safeTavernId(cardId);
    if (!id || !isCurrent() || this.deletedArchiveOwners.has(id)) return false;
    const normalized = normalizeTavernMessages(messages);
    if (!Array.isArray(messages) || !tavernMessagesFitStorage(messages, normalized)) return false;
    const owner = Symbol(id);
    this.sessionMirrorOwners.set(id, owner);
    this.lastSavedSessionRef.delete(id);
    const current = () => this.sessionMirrorOwners.get(id) === owner && isCurrent();
    const sessionKey = `ycy_tavern_chat_${id}`;
    const branchKey = `ycy_tavern_branch_library_${id}`;
    const memoryKey = `ycy_tavern_memory_${id}`;
    const markerKey = `ycy_tavern_session_idb_${id}`;
    const tsKey = tavernSessionUpdatedKey(id);
    const deletedKey = tavernSessionDeletedKey(id);
    const timestamp = this.nextMonotonicSessionAt(id);
    const stamped = stampBranchLibrary(id, library);
    const text = JSON.stringify(normalized);
    const branch = JSON.stringify(stamped);
    const memory = JSON.stringify(projectBranchMemory(library));
    try {
      const databaseSaved = typeof indexedDB !== 'undefined' && await commitTavernRepositoryBatch([
        { kind: 'session', record: { cardId: id, messages: normalized, version: 1, updatedAt: timestamp } },
        { kind: 'branch', record: { cardId: id, library: stamped, revision: stamped._storageRevision } },
      ], current);
      if (!databaseSaved) {
        if (!current()) return false;
        // No await between writes or rollback: a failed fallback leaves the previous pair intact.
        const updates: [string, string | null][] = [[branchKey, branch], [memoryKey, memory], [sessionKey, text],
          [tsKey, String(timestamp)], [markerKey, null], [deletedKey, null]];
        const applied: [string, string | null][] = [];
        try {
          for (const [key, value] of updates) {
            const old = localStorage.getItem(key);
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
            applied.push([key, old]);
          }
        } catch {
          for (const [key, old] of applied.reverse()) {
            try { if (old === null) localStorage.removeItem(key); else localStorage.setItem(key, old); } catch {}
          }
          return false;
        }
      } else if (this.sessionMirrorOwners.get(id) === owner) {
        try {
          localStorage.removeItem(sessionKey);
          localStorage.removeItem(tsKey);
          localStorage.setItem(markerKey, '1');
          localStorage.removeItem(deletedKey);
        } catch {}
        // Wave 58: 遵循 40KB localStorage 阈值，超大分支库不再回写 localStorage，交由 IDB + memoryBranchCache 权威托管
        if (branch.length <= BRANCH_LOCAL_MIRROR_MAX_CHARS) {
          try { localStorage.setItem(branchKey, branch); } catch { try { localStorage.removeItem(branchKey); } catch {} }
        } else {
          try { localStorage.removeItem(branchKey); } catch {}
        }
        try { localStorage.setItem(memoryKey, memory); } catch { try { localStorage.removeItem(memoryKey); } catch {} }
      }
      if (this.sessionMirrorOwners.get(id) === owner) {
        this.sessionMemoryCache.set(id, normalized);
        syncBranchMemoryCache(id, stamped);
      }
      emitTavernSyncMutation('session', id, 'upsert');
      return true;
    } finally {
      if (this.sessionMirrorOwners.get(id) === owner) this.sessionMirrorOwners.delete(id);
    }
  }

  clearSession(cardId: string) {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return;
    this.sessionMirrorOwners.delete(safeCardId);
    this.sessionMemoryCache.delete(safeCardId);
    this.lastSavedSessionRef.delete(safeCardId);
    const deletedAt = Date.now();
    try {
      localStorage.setItem(tavernSessionDeletedKey(safeCardId), String(deletedAt));
      localStorage.removeItem(`ycy_tavern_chat_${safeCardId}`);
      localStorage.removeItem(tavernSessionUpdatedKey(safeCardId));
      localStorage.removeItem(`ycy_tavern_session_idb_${safeCardId}`);
      localStorage.removeItem(`ycy_tavern_draft_${safeCardId}`);
    } catch {}
    // 注意：手机端清空当前聊天会话绝不自动删除 NAS 远端备份，避免误清聊天时连带清掉远端存档。
    void deleteTavernSessionRecord(safeCardId).then((deleted) => {
      if (!deleted) return;
      try {
        if (Number(localStorage.getItem(tavernSessionDeletedKey(safeCardId))) === deletedAt) {
          localStorage.removeItem(tavernSessionDeletedKey(safeCardId));
        }
      } catch {}
    });
  }

  getChatArchives(cardId: string): TavernChatArchive[] {
    try {
      const safeCardId = safeTavernId(cardId);
      if (!safeCardId || this.deletedArchiveOwners.has(safeCardId)) return [];
      const parsed: unknown = JSON.parse(localStorage.getItem(`ycy_tavern_archives_${safeCardId}`) || '[]');
      return normalizeTavernChatArchives(parsed, safeCardId);
    } catch {
      return [];
    }
  }

  private saveChatArchivesLocal(cardId: string, archives: TavernChatArchive[], timestamp?: number): boolean {
    const resolvedTs = typeof timestamp === 'number' && Number.isFinite(timestamp)
      ? timestamp
      : this.nextMonotonicArchiveAt(cardId);
    try {
      localStorage.setItem(`ycy_tavern_archives_${cardId}`, JSON.stringify(archives));
      localStorage.setItem(tavernArchiveLibraryUpdatedKey(cardId), String(resolvedTs));
      return true;
    } catch {
      return false;
    }
  }

  private async persistChatArchivesAsync(safeCardId: string, archives: TavernChatArchive[], origin: TavernSyncOrigin = 'local'): Promise<boolean> {
    const serialized = JSON.stringify(archives);
    const saveRequestedAt = this.nextMonotonicArchiveAt(safeCardId);
    if (typeof indexedDB !== 'undefined' && serialized.length > TAVERN_LOCAL_SESSION_MIRROR_MAX_CHARS) {
      const repositorySaved = await saveTavernArchiveRecord(safeCardId, archives, saveRequestedAt);
      if (repositorySaved) {
        try {
          localStorage.removeItem(`ycy_tavern_archives_${safeCardId}`);
          localStorage.removeItem(tavernArchiveLibraryUpdatedKey(safeCardId));
        } catch {}
        emitTavernSyncMutation('archive', safeCardId, 'upsert', origin);
        return true;
      }
    }
    const localSaved = this.saveChatArchivesLocal(safeCardId, archives, saveRequestedAt);
    const repositorySaved = await saveTavernArchiveRecord(safeCardId, archives, saveRequestedAt);
    if (repositorySaved && !localSaved) {
      try {
        localStorage.removeItem(`ycy_tavern_archives_${safeCardId}`);
        localStorage.removeItem(tavernArchiveLibraryUpdatedKey(safeCardId));
      } catch {}
    }
    const ok = localSaved || repositorySaved;
    if (ok) emitTavernSyncMutation('archive', safeCardId, 'upsert', origin);
    return ok;
  }

  /**
   * 远端加密同步恢复专用：直接写入完整存档列表（经过标准化裁剪与上限保护）。
   */
  async replaceChatArchivesFromSyncAsync(cardId: string, archives: unknown): Promise<boolean> {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return false;
    const normalized = normalizeTavernChatArchives(archives, safeCardId).slice(0, MAX_TAVERN_CHAT_ARCHIVES);
    const stillCurrent = this.archiveWriteGuard(safeCardId);
    return this.updateArchives(safeCardId, async () => stillCurrent() && this.persistChatArchivesAsync(safeCardId, normalized, 'remote'));
  }

  async mergeChatArchivesFromSyncAsync(cardId: string, input: unknown[]): Promise<{ imported: number; skippedFull: number; matchesRemote: boolean }> {
    const id = safeTavernId(cardId);
    if (!id) throw new Error('存档所属角色 ID 无效');
    const stillCurrent = this.archiveWriteGuard(id);
    return this.updateArchives(id, async () => {
      const current = await this.getChatArchivesAsync(id);
      if (!stillCurrent()) throw new Error('角色或存档已变化，取消合并');
      const seen = new Set(current.map((archive) => archive.id));
      const incoming = input.flatMap((candidate) => {
        if (!candidate || typeof candidate !== 'object') return [];
        const rawId = safeTavernId((candidate as { id?: unknown }).id);
        if (!rawId || seen.has(rawId)) return [];
        const [archive] = normalizeTavernChatArchives([candidate], id);
        if (!archive) return [];
        seen.add(rawId);
        return [archive];
      });
      const accepted = incoming.slice(0, Math.max(0, MAX_TAVERN_CHAT_ARCHIVES - current.length));
      if (accepted.length && !await this.persistChatArchivesAsync(id, [...current, ...accepted], 'remote')) {
        throw new Error('合并存档未能落盘');
      }
      return { imported: accepted.length, skippedFull: incoming.length - accepted.length,
        matchesRemote: current.length === 0 && accepted.length === input.length };
    });
  }

  async getChatArchivesAsync(cardId: string): Promise<TavernChatArchive[]> {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return [];
    const record = await loadTavernArchiveRecord(safeCardId);
    if (this.deletedArchiveOwners.has(safeCardId)) return [];
    const localArchives = this.getChatArchives(safeCardId);
    const localUpdatedAt = getLocalTavernArchiveUpdatedAt(safeCardId);
    if (record) {
      const archives = normalizeTavernChatArchives(record.archives, safeCardId);
      if (record.updatedAt >= localUpdatedAt) return archives;
    }
    return localArchives;
  }

  private createChatArchive(
    cardId: string,
    messages: unknown,
    kind: TavernChatArchive['kind'],
    title?: string,
    metadata?: Pick<TavernChatArchive, 'parentArchiveId' | 'sourceMessageId' | 'branchMemory' | 'tags'>,
    preserveFullMessages = false,
  ): TavernChatArchive | null {
    const safeMessages = preserveFullMessages ? normalizeTavernMessages(messages) : normalizeArchiveMessages(messages);
    if (preserveFullMessages && (!Array.isArray(messages) || !tavernMessagesFitStorage(messages, safeMessages))) return null;
    if (safeMessages.length === 0) return null;
    const idSuffix = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
    const now = Date.now();
    const tags = normalizeTavernChatArchiveTags(metadata?.tags);
    return {
      id: `archive_${idSuffix}`.slice(0, 160),
      cardId,
      title: String(title || (kind === 'branch' ? '对话分支起点' : kind === 'auto' ? '新对话前自动存档' : '手动存档')).trim().slice(0, 80),
      kind,
      createdAt: now,
      updatedAt: now,
      parentArchiveId: safeTavernId(metadata?.parentArchiveId) || undefined,
      sourceMessageId: safeTavernId(metadata?.sourceMessageId) || undefined,
      branchMemory: normalizeArchiveBranchMemory(metadata?.branchMemory),
      ...(tags.length > 0 ? { tags } : {}),
      ...(preserveFullMessages ? { messageStorage: 'full' as const } : {}),
      messages: safeMessages,
    };
  }

  saveChatArchive(
    cardId: string,
    messages: unknown,
    kind: TavernChatArchive['kind'] = 'save',
    title?: string,
    metadata?: Pick<TavernChatArchive, 'parentArchiveId' | 'sourceMessageId' | 'branchMemory' | 'tags'>,
  ): TavernChatArchive | null {
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return null;
    const archive = this.createChatArchive(safeCardId, messages, kind, title, metadata);
    if (!archive) return null;
    const archives = [archive, ...this.getChatArchives(safeCardId)].slice(0, MAX_TAVERN_CHAT_ARCHIVES);
    const ts = this.nextMonotonicArchiveAt(safeCardId);
    this.saveChatArchivesLocal(safeCardId, archives, ts);
    void saveTavernArchiveRecord(safeCardId, archives, ts);
    return archive;
  }

  private pickEvictableArchiveIndex(existing: readonly TavernChatArchive[]): number {
    // Wave 73: 优先保护置顶存档（pinned === true）；仅当全部槽位均已置顶时才兜底淘汰最旧项
    for (const allowPinned of [false, true] as const) {
      for (const kind of ['auto', 'branch', 'checkpoint', 'save'] as const) {
        for (let i = existing.length - 1; i >= 0; i -= 1) {
          if (existing[i].kind === kind && (allowPinned || !existing[i].pinned)) return i;
        }
      }
    }
    return existing.length - 1;
  }

  async saveChatArchiveAsync(
    cardId: string,
    messages: unknown,
    kind: TavernChatArchive['kind'] = 'save',
    title?: string,
    metadata?: Pick<TavernChatArchive, 'parentArchiveId' | 'sourceMessageId' | 'branchMemory' | 'tags'>,
    options?: { preserveExisting?: boolean; preserveFullMessages?: boolean; onFailure?: (reason: TavernChatArchiveWriteFailure) => void },
  ): Promise<TavernChatArchive | null> {
    const fail = (reason: TavernChatArchiveWriteFailure) => { options?.onFailure?.(reason); return null; };
    const safeCardId = safeTavernId(cardId);
    if (!safeCardId) return fail('scope_changed');
    const archive = this.createChatArchive(safeCardId, messages, kind, title, metadata, options?.preserveFullMessages);
    if (!archive) return fail('invalid_original');
    const stillCurrent = this.archiveWriteGuard(safeCardId);
    return this.updateArchives(safeCardId, async () => {
      if (!stillCurrent()) return fail('scope_changed');
      const existing = [...(await this.getChatArchivesAsync(safeCardId))];
      if (!stillCurrent()) return fail('scope_changed');
      if (options?.preserveExisting && existing.length >= MAX_TAVERN_CHAT_ARCHIVES) return fail('archive_full');
      while (existing.length >= MAX_TAVERN_CHAT_ARCHIVES) {
        const dropIdx = this.pickEvictableArchiveIndex(existing);
        if (dropIdx < 0) break;
        existing.splice(dropIdx, 1);
      }
      const candidateList = [archive, ...existing];
      if (await this.persistChatArchivesAsync(safeCardId, candidateList)) return archive;
      if (options?.preserveExisting) return fail('write_failed');
      // 极端情况（如单卡存档含大量图片触顶配额）：再尝试最多淘汰 3 条最旧非手动存档以保障原线保存成功
      for (let retry = 0; retry < 3 && existing.length > 0; retry += 1) {
        const dropIdx = this.pickEvictableArchiveIndex(existing);
        if (dropIdx < 0 || existing[dropIdx].kind === 'save') break;
        existing.splice(dropIdx, 1);
        if (await this.persistChatArchivesAsync(safeCardId, [archive, ...existing])) return archive;
      }
      return fail('write_failed');
    });
  }

  deleteChatArchive(cardId: string, archiveId: string): boolean {
    try {
      const safeCardId = safeTavernId(cardId);
      const safeArchiveId = safeTavernId(archiveId);
      if (!safeCardId || !safeArchiveId) return false;
      const current = this.getChatArchives(safeCardId);
      const next = current.filter((archive) => archive.id !== safeArchiveId);
      if (next.length === current.length) return false;
      this.saveChatArchivesLocal(safeCardId, next);
      void saveTavernArchiveRecord(safeCardId, next);
      return true;
    } catch {
      return false;
    }
  }

  async deleteChatArchiveAsync(cardId: string, archiveId: string): Promise<boolean> {
    const safeCardId = safeTavernId(cardId);
    const safeArchiveId = safeTavernId(archiveId);
    if (!safeCardId || !safeArchiveId) return false;
    const stillCurrent = this.archiveWriteGuard(safeCardId);
    return this.updateArchives(safeCardId, async () => {
      const current = await this.getChatArchivesAsync(safeCardId);
      if (!stillCurrent()) return false;
      const next = current.filter((archive) => archive.id !== safeArchiveId);
      if (next.length === current.length) return false;
      return await this.persistChatArchivesAsync(safeCardId, next);
    });
  }

  renameChatArchive(cardId: string, archiveId: string, title: string): TavernChatArchive | null {
    try {
      const safeCardId = safeTavernId(cardId);
      const safeArchiveId = safeTavernId(archiveId);
      const safeTitle = String(title || '').trim().slice(0, 80);
      if (!safeCardId || !safeArchiveId || !safeTitle) return null;
      const current = this.getChatArchives(safeCardId);
      const target = current.find((archive) => archive.id === safeArchiveId);
      if (!target) return null;
      const renamed = { ...target, title: safeTitle, updatedAt: Date.now() };
      const next = current.map((archive) => archive.id === safeArchiveId ? renamed : archive);
      this.saveChatArchivesLocal(safeCardId, next);
      void saveTavernArchiveRecord(safeCardId, next);
      return renamed;
    } catch {
      return null;
    }
  }

  async renameChatArchiveAsync(cardId: string, archiveId: string, title: string): Promise<TavernChatArchive | null> {
    const safeCardId = safeTavernId(cardId);
    const safeArchiveId = safeTavernId(archiveId);
    const safeTitle = String(title || '').trim().slice(0, 80);
    if (!safeCardId || !safeArchiveId || !safeTitle) return null;
    const stillCurrent = this.archiveWriteGuard(safeCardId);
    return this.updateArchives(safeCardId, async () => {
      const current = await this.getChatArchivesAsync(safeCardId);
      if (!stillCurrent()) return null;
      const target = current.find((archive) => archive.id === safeArchiveId);
      if (!target) return null;
      const renamed = { ...target, title: safeTitle, updatedAt: Date.now() };
      const next = current.map((archive) => archive.id === safeArchiveId ? renamed : archive);
      return await this.persistChatArchivesAsync(safeCardId, next) ? renamed : null;
    });
  }

  async toggleChatArchivePinnedAsync(cardId: string, archiveId: string, pinned?: boolean): Promise<TavernChatArchive | null> {
    const safeCardId = safeTavernId(cardId);
    const safeArchiveId = safeTavernId(archiveId);
    if (!safeCardId || !safeArchiveId) return null;
    const stillCurrent = this.archiveWriteGuard(safeCardId);
    return this.updateArchives(safeCardId, async () => {
      const current = await this.getChatArchivesAsync(safeCardId);
      if (!stillCurrent()) return null;
      const target = current.find((archive) => archive.id === safeArchiveId);
      if (!target) return null;
      const nextPinned = typeof pinned === 'boolean' ? pinned : !target.pinned;
      const updated: TavernChatArchive = nextPinned
        ? { ...target, pinned: true }
        : (() => {
            const { pinned: _removed, ...rest } = target;
            return rest;
          })();
      const next = current
        .map((archive) => (archive.id === safeArchiveId ? updated : archive))
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
      return await this.persistChatArchivesAsync(safeCardId, next) ? updated : null;
    });
  }

  async updateChatArchiveTagsAsync(cardId: string, archiveId: string, tags: string[] | { tag: string; action: 'add' | 'remove' }): Promise<TavernChatArchive | null> {
    const safeCardId = safeTavernId(cardId);
    const safeArchiveId = safeTavernId(archiveId);
    if (!safeCardId || !safeArchiveId) return null;
    const stillCurrent = this.archiveWriteGuard(safeCardId);
    return this.updateArchives(safeCardId, async () => {
      const current = await this.getChatArchivesAsync(safeCardId);
      if (!stillCurrent()) return null;
      const target = current.find((archive) => archive.id === safeArchiveId);
      if (!target) return null;
      // UI sends a delta; compute it against the latest saved tags inside the queue.
      const currentTags = normalizeTavernChatArchiveTags(target.tags);
      const tag = Array.isArray(tags) ? undefined : normalizeTavernChatArchiveTags([tags.tag])[0];
      if (!Array.isArray(tags) && !tag) return null;
      const same = (item: string) => item.toLowerCase() === tag?.toLowerCase();
      if (!Array.isArray(tags) && tags.action === 'add' && currentTags.length >= 8 && !currentTags.some(same)) return null;
      const safeTags = Array.isArray(tags) ? normalizeTavernChatArchiveTags(tags) :
        tags.action === 'add' ? normalizeTavernChatArchiveTags([...currentTags, tag]) : currentTags.filter((item) => !same(item));
      const updated: TavernChatArchive = safeTags.length > 0
        ? { ...target, tags: safeTags, updatedAt: Date.now() }
        : (() => {
            const { tags: _removed, ...rest } = target;
            return { ...rest, updatedAt: Date.now() };
          })();
      const next = current.map((archive) => (archive.id === safeArchiveId ? updated : archive));
      return await this.persistChatArchivesAsync(safeCardId, next) ? updated : null;
    });
  }

  private prepareChatArchiveImport(
    cardId: string,
    candidates: unknown[],
    current: TavernChatArchive[],
  ): { next: TavernChatArchive[]; result: TavernChatArchiveImportResult } {
    const normalized = normalizeTavernChatArchives(candidates, cardId);
    const usedIds = new Set(current.map((archive) => archive.id));
    const idMap = new Map<string, string>();
    const incoming = normalized.map((archive) => {
      let id = archive.id;
      if (usedIds.has(id)) {
        const suffix = typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, '')
          : `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
        id = `archive_${suffix}`.slice(0, 160);
      }
      usedIds.add(id);
      idMap.set(archive.id, id);
      return { ...archive, id, cardId, updatedAt: Date.now() };
    }).map((archive) => ({
      ...archive,
      parentArchiveId: archive.parentArchiveId
        ? idMap.get(archive.parentArchiveId) || archive.parentArchiveId
        : undefined,
    }));
    const availableSlots = Math.max(0, MAX_TAVERN_CHAT_ARCHIVES - current.length);
    const accepted = incoming.slice(0, availableSlots);
    return {
      next: [...accepted, ...current].slice(0, MAX_TAVERN_CHAT_ARCHIVES),
      result: {
        imported: accepted.length,
        skipped: candidates.length - accepted.length,
        total: candidates.length,
      },
    };
  }

  importChatArchives(cardId: string, value: unknown): TavernChatArchiveImportResult {
    const safeCardId = safeTavernId(cardId);
    const candidates = Array.isArray(value) ? value : [];
    if (!safeCardId) return { imported: 0, skipped: candidates.length, total: candidates.length };
    const current = this.getChatArchives(safeCardId);
    const prepared = this.prepareChatArchiveImport(safeCardId, candidates, current);
    this.saveChatArchivesLocal(safeCardId, prepared.next);
    void saveTavernArchiveRecord(safeCardId, prepared.next);
    return prepared.result;
  }

  async importChatArchivesAsync(cardId: string, value: unknown): Promise<TavernChatArchiveImportResult> {
    const safeCardId = safeTavernId(cardId);
    const candidates = Array.isArray(value) ? value : [];
    if (!safeCardId) return { imported: 0, skipped: candidates.length, total: candidates.length };
    const stillCurrent = this.archiveWriteGuard(safeCardId);
    return this.updateArchives(safeCardId, async () => {
      const current = await this.getChatArchivesAsync(safeCardId);
      if (!stillCurrent()) return { imported: 0, skipped: candidates.length, total: candidates.length };
      const prepared = this.prepareChatArchiveImport(safeCardId, candidates, current);
      return await this.persistChatArchivesAsync(safeCardId, prepared.next)
        ? prepared.result
        : { imported: 0, skipped: candidates.length, total: candidates.length };
    });
  }
}

const CHAT_WORLDBOOKS_PREFIX = 'ycy_tavern_chat_worldbooks_';

/** 读取当前会话独立绑定的世界书 ID 列表（对齐 ST 1.19 `chat_metadata.world_info`） */
export const loadChatWorldbookIds = (cardId: string): string[] => {
  const safeId = safeTavernId(cardId);
  if (!safeId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${CHAT_WORLDBOOKS_PREFIX}${safeId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map((item) => safeTavernId(item)).filter((v): v is string => Boolean(v)))].slice(0, 12);
  } catch {
    return [];
  }
};

/** 保存当前会话独立绑定的世界书 ID 列表 */
export const saveChatWorldbookIds = (cardId: string, worldbookIds: string[]): string[] => {
  const safeId = safeTavernId(cardId);
  if (!safeId) return [];
  const next = [...new Set(worldbookIds.map((item) => safeTavernId(item)).filter((v): v is string => Boolean(v)))].slice(0, 12);
  if (typeof localStorage !== 'undefined') {
    try {
      if (next.length === 0) localStorage.removeItem(`${CHAT_WORLDBOOKS_PREFIX}${safeId}`);
      else localStorage.setItem(`${CHAT_WORLDBOOKS_PREFIX}${safeId}`, JSON.stringify(next));
      emitTavernSyncMutation('session', safeId, 'upsert');
    } catch {}
  }
  return next;
};

/**
 * ST 1.19 `tags.js` 全局标签管理：跨全部角色卡重命名/合并或删除指定标签（自动去重并同步 `card.tag` 摘要）。
 */
export const renameOrMergeTavernCardTag = (
  cards: readonly TavernCharacterCard[],
  rawFromTag: string,
  rawToTag = '',
): { cards: TavernCharacterCard[]; affectedCount: number; updatedCards: TavernCharacterCard[] } => {
  const from = String(rawFromTag || '').trim();
  const to = String(rawToTag || '').trim().slice(0, 24);
  if (!from || from === to) {
    return { cards: [...cards], affectedCount: 0, updatedCards: [] };
  }
  const fromLower = from.toLowerCase();
  const updatedCards: TavernCharacterCard[] = [];
  const nextCards = cards.map((card) => {
    const existingList = [
      ...(card.tags || []),
      ...String(card.tag || '').split('/').map((s) => s.trim()),
    ].filter(Boolean);
    const hasMatch = existingList.some((t) => t.toLowerCase() === fromLower);
    if (!hasMatch) return card;

    const dedup = new Map<string, string>();
    for (const t of existingList) {
      const candidate = t.toLowerCase() === fromLower ? to : t;
      if (!candidate) continue;
      const key = candidate.toLowerCase();
      if (!dedup.has(key)) dedup.set(key, candidate);
    }
    const nextTags = [...dedup.values()].slice(0, 20);
    const nextTagStr = nextTags.slice(0, 3).join(' / ') || '自定义';
    const nextCard: TavernCharacterCard = {
      ...card,
      tag: nextTagStr,
      tags: nextTags,
    };
    updatedCards.push(nextCard);
    return nextCard;
  });
  return {
    cards: nextCards,
    affectedCount: updatedCards.length,
    updatedCards,
  };
};
