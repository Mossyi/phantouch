import {
  applyConnectionProfileToConfig,
  loadTavernConnectionProfiles,
  type TavernConnectionProfile,
} from './tavernConnectionProfiles';
import type { TavernCustomTtsConfig } from './tavernCustomTts';
import type { TavernJailbreakConfig } from './tavernJailbreak';
import type { TavernModelConfig } from './tavernTypes';

export const TAVERN_CARD_OVERRIDES_KEY = 'ycy_tavern_card_overrides_v1';

export interface TavernCardOverride {
  /** 单聊时自动生效的连接方案 ID（为空则跟随全局） */
  profileId?: string;
  /** 单聊时自动生效的破甲/编排预设 ID（为空则跟随全局） */
  presetId?: string;
  /** 角色专属自定义 TTS 音色 / Reference ID（Fish Audio / ElevenLabs / OpenAI 兼容） */
  customTtsVoiceId?: string;
  /** 角色专属 GPT-SoVITS 参考音频路径 */
  customTtsRefAudioPath?: string;
  /** 角色专属 GPT-SoVITS 参考台词 */
  customTtsPromptText?: string;
  /** ST 1.19 `cfg-scale.js` 角色级独立 CFG 引导强度覆盖（0.5..5.0，为空则跟随全局通道） */
  cfgScale?: number;
  /** ST 1.19 `cfg-scale.js` 角色级独立负向提示词覆盖（为空则跟随全局通道） */
  negativePrompt?: string;
}

export type TavernCardOverrideMap = Record<string, TavernCardOverride>;

const sanitizeId = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return /^[a-zA-Z0-9_-]{1,120}$/.test(trimmed) ? trimmed : undefined;
};

export const normalizeTavernCardOverride = (value: unknown): TavernCardOverride | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const profileId = sanitizeId(raw.profileId);
  const presetId = sanitizeId(raw.presetId);
  const customTtsVoiceId = typeof raw.customTtsVoiceId === 'string' && raw.customTtsVoiceId.trim()
    ? raw.customTtsVoiceId.trim().slice(0, 160)
    : undefined;
  const customTtsRefAudioPath = typeof raw.customTtsRefAudioPath === 'string' && raw.customTtsRefAudioPath.trim()
    ? raw.customTtsRefAudioPath.trim().slice(0, 300)
    : undefined;
  const customTtsPromptText = typeof raw.customTtsPromptText === 'string' && raw.customTtsPromptText.trim()
    ? raw.customTtsPromptText.trim().slice(0, 500)
    : undefined;
  const rawCfg = Number(raw.cfgScale);
  const cfgScale = raw.cfgScale !== undefined && raw.cfgScale !== '' && raw.cfgScale !== null && Number.isFinite(rawCfg) && rawCfg > 0
    ? Math.round(Math.min(5, Math.max(0.5, rawCfg)) * 100) / 100
    : undefined;
  const negativePrompt = typeof raw.negativePrompt === 'string' && raw.negativePrompt.trim()
    ? raw.negativePrompt.trim().slice(0, 1_000)
    : undefined;
  if (!profileId && !presetId && !customTtsVoiceId && !customTtsRefAudioPath && !customTtsPromptText && cfgScale === undefined && !negativePrompt) {
    return null;
  }
  return {
    ...(profileId ? { profileId } : {}),
    ...(presetId ? { presetId } : {}),
    ...(customTtsVoiceId ? { customTtsVoiceId } : {}),
    ...(customTtsRefAudioPath ? { customTtsRefAudioPath } : {}),
    ...(customTtsPromptText ? { customTtsPromptText } : {}),
    ...(cfgScale !== undefined ? { cfgScale } : {}),
    ...(negativePrompt ? { negativePrompt } : {}),
  };
};

export const loadTavernCardOverridesMap = (): TavernCardOverrideMap => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_CARD_OVERRIDES_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: TavernCardOverrideMap = {};
    let count = 0;
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (count >= 200) break;
      const safeKey = sanitizeId(key);
      if (!safeKey) continue;
      const normalized = normalizeTavernCardOverride(val);
      if (!normalized) continue;
      out[safeKey] = normalized;
      count += 1;
    }
    return out;
  } catch {
    return {};
  }
};

export const getTavernCardOverride = (cardId: string): TavernCardOverride | null => {
  const safeId = sanitizeId(cardId);
  if (!safeId) return null;
  return loadTavernCardOverridesMap()[safeId] || null;
};

export const saveTavernCardOverride = (
  cardId: string,
  override: TavernCardOverride | null,
): boolean => {
  const safeId = sanitizeId(cardId);
  if (!safeId || typeof localStorage === 'undefined') return false;
  const current = loadTavernCardOverridesMap();
  const normalized = override ? normalizeTavernCardOverride(override) : null;
  const next: TavernCardOverrideMap = { ...current };
  if (normalized) next[safeId] = normalized;
  else delete next[safeId];
  try {
    localStorage.setItem(TAVERN_CARD_OVERRIDES_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
};

/**
 * 解析单聊角色卡实际生效的模型方案（不污染全局配置）。
 */
export const resolveCardEffectiveModelConfig = (
  cardId: string,
  globalModelConfig: TavernModelConfig,
  options?: {
    override?: TavernCardOverride | null;
    profiles?: readonly TavernConnectionProfile[];
  },
): { config: TavernModelConfig; overriddenProfileName?: string } => {
  const override = options?.override !== undefined ? options.override : getTavernCardOverride(cardId);
  if (!override?.profileId) return { config: globalModelConfig };
  const profiles = options?.profiles ?? loadTavernConnectionProfiles();
  const matched = profiles.find((p) => p.id === override.profileId);
  if (!matched) return { config: globalModelConfig };
  return {
    config: applyConnectionProfileToConfig(matched),
    overriddenProfileName: matched.name,
  };
};

/**
 * 解析单聊角色卡实际生效的破甲/编排预设配置（不污染全局配置）。
 */
export const resolveCardEffectiveJailbreakConfig = (
  cardId: string,
  globalJailbreakConfig: TavernJailbreakConfig,
  overrideArg?: TavernCardOverride | null,
): { config: TavernJailbreakConfig; overriddenPresetName?: string } => {
  const override = overrideArg !== undefined ? overrideArg : getTavernCardOverride(cardId);
  if (!override?.presetId) return { config: globalJailbreakConfig };
  const matched = globalJailbreakConfig.presets.find((p) => p.id === override.presetId);
  if (!matched) return { config: globalJailbreakConfig };
  return {
    config: {
      ...globalJailbreakConfig,
      enabled: true,
      autoMatchByModel: false,
      activePresetId: matched.id,
    },
    overriddenPresetName: matched.name,
  };
};

/**
 * 解析角色专属自定义 TTS 覆盖（音色 ID / GPT-SoVITS 参考音频与台词），保留全局渠道与鉴权。
 */
export const resolveCardEffectiveCustomTtsConfig = (
  cardId: string,
  globalCustomTts: TavernCustomTtsConfig,
  overrideArg?: TavernCardOverride | null,
): TavernCustomTtsConfig => {
  if (globalCustomTts.provider === 'off') return globalCustomTts;
  const override = overrideArg !== undefined ? overrideArg : getTavernCardOverride(cardId);
  if (!override) return globalCustomTts;
  if (!override.customTtsVoiceId && !override.customTtsRefAudioPath && !override.customTtsPromptText) {
    return globalCustomTts;
  }
  return {
    ...globalCustomTts,
    ...(override.customTtsVoiceId ? { voiceId: override.customTtsVoiceId } : {}),
    ...(override.customTtsRefAudioPath ? { refAudioPath: override.customTtsRefAudioPath } : {}),
    ...(override.customTtsPromptText ? { promptText: override.customTtsPromptText } : {}),
  };
};
