import {
  applyConnectionProfileToConfig,
  loadTavernConnectionProfiles,
  type TavernConnectionProfile,
} from './tavernConnectionProfiles';
import type { TavernCustomTtsConfig } from './tavernCustomTts';
import type { TavernJailbreakConfig } from './tavernJailbreak';
import type { TavernCharacterCard, TavernModelConfig, TavernReasoningEffort } from './tavernTypes';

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
  /** Wave 69: 角色专属独立生成温度覆盖（0..2，留空跟随全局采样器） */
  temperature?: number;
  /** Wave 69: 角色专属最大输出 Token 覆盖（128..65536，留空跟随全局采样器） */
  maxTokens?: number;
  /** Wave 69: 角色专属思考/推理强度覆盖（留空跟随全局通道） */
  reasoningEffort?: TavernReasoningEffort;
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
  const rawTemp = Number(raw.temperature);
  const temperature = raw.temperature !== undefined && raw.temperature !== '' && raw.temperature !== null && Number.isFinite(rawTemp) && rawTemp >= 0
    ? Math.round(Math.min(2, Math.max(0, rawTemp)) * 100) / 100
    : undefined;
  const rawMaxTok = Number(raw.maxTokens);
  const maxTokens = raw.maxTokens !== undefined && raw.maxTokens !== '' && raw.maxTokens !== null && Number.isFinite(rawMaxTok) && rawMaxTok >= 128
    ? Math.min(65_536, Math.max(128, Math.round(rawMaxTok)))
    : undefined;
  const reasoningEffort: TavernReasoningEffort | undefined = (
    raw.reasoningEffort === 'none'
    || raw.reasoningEffort === 'minimal'
    || raw.reasoningEffort === 'low'
    || raw.reasoningEffort === 'medium'
    || raw.reasoningEffort === 'high'
    || raw.reasoningEffort === 'xhigh'
    || raw.reasoningEffort === 'max'
  ) ? raw.reasoningEffort : undefined;
  if (
    !profileId && !presetId && !customTtsVoiceId && !customTtsRefAudioPath && !customTtsPromptText
    && cfgScale === undefined && !negativePrompt
    && temperature === undefined && maxTokens === undefined && !reasoningEffort
  ) {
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
    ...(temperature !== undefined ? { temperature } : {}),
    ...(maxTokens !== undefined ? { maxTokens } : {}),
    ...(reasoningEffort ? { reasoningEffort } : {}),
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

export const replaceTavernCardOverridesMap = (
  overrides: TavernCardOverrideMap | null | undefined,
): boolean => {
  if (typeof localStorage === 'undefined') return false;
  const next: TavernCardOverrideMap = {};
  if (overrides && typeof overrides === 'object' && !Array.isArray(overrides)) {
    let count = 0;
    for (const [key, val] of Object.entries(overrides)) {
      if (count >= 200) break;
      const safeKey = sanitizeId(key);
      if (!safeKey) continue;
      const normalized = normalizeTavernCardOverride(val);
      if (!normalized) continue;
      next[safeKey] = normalized;
      count += 1;
    }
  }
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
type CardChatBinding = Pick<TavernCharacterCard, 'id' | 'preferredProfileId' | 'preferredPresetId'>;
type CardChatTarget = string | CardChatBinding;

export const resolveCardEffectiveModelConfig = (
  card: CardChatTarget,
  globalModelConfig: TavernModelConfig,
  options?: { override?: TavernCardOverride | null; profiles?: readonly TavernConnectionProfile[] },
): { config: TavernModelConfig; overriddenProfileName?: string; profile?: TavernConnectionProfile } => {
  const override = options?.override !== undefined ? options.override : getTavernCardOverride(typeof card === 'string' ? card : card.id);
  const preferredId = typeof card === 'string' ? undefined : card.preferredProfileId;
  if (!preferredId && !override?.profileId) return { config: globalModelConfig };
  const profiles = options?.profiles ?? loadTavernConnectionProfiles();
  const matched = profiles.find((p) => p.id === preferredId) ?? profiles.find((p) => p.id === override?.profileId);
  if (!matched) return { config: globalModelConfig };
  return { config: applyConnectionProfileToConfig(matched), overriddenProfileName: matched.name, profile: matched };
};

/** Effective preset selection never changes the user's global auto-match preference. */
export const resolveCardEffectiveJailbreakConfig = (
  card: CardChatTarget,
  globalJailbreakConfig: TavernJailbreakConfig,
  overrideArg?: TavernCardOverride | null,
  profile?: Pick<TavernConnectionProfile, 'boundPresetId'>,
): { config: TavernJailbreakConfig; overriddenPresetName?: string } => {
  const override = overrideArg !== undefined ? overrideArg : getTavernCardOverride(typeof card === 'string' ? card : card.id);
  const preferredId = typeof card === 'string' ? undefined : card.preferredPresetId;
  const presets = globalJailbreakConfig.presets;
  const matched = [preferredId, override?.presetId, profile?.boundPresetId]
    .map((id) => id ? presets.find((p) => p.id === id) : undefined).find(Boolean);
  if (!matched) return { config: globalJailbreakConfig };
  return { config: { ...globalJailbreakConfig, enabled: true, autoMatchByModel: false, activePresetId: matched.id }, overriddenPresetName: matched.name };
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

/**
 * ST 1.14 `Per-Chat System Prompt Override`（单会话独立系统提示词覆盖）
 *
 * 按 `cardId::sessionId` 独立存储，不修改全局预设、也不影响同角色其他剧情分支。
 */
export const TAVERN_CHAT_SYSPROMPT_KEY = 'ycy_tavern_chat_sysprompt_v1';
const MAX_CHAT_SYSPROMPT_CHARS = 8_000;
const MAX_CHAT_SYSPROMPT_ENTRIES = 120;

export interface TavernChatSysPromptOverride {
  text: string;
  /** replace = 覆写主系统提示词；append = 附加到当前系统提示词末尾 */
  mode: 'replace' | 'append';
  updatedAt: number;
}

const makeChatSysPromptKey = (cardId?: string | null, sessionId?: string | null): string => {
  const c = sanitizeId(cardId);
  if (!c) return '';
  const s = sanitizeId(sessionId) || 'main';
  return `${c}::${s}`;
};

const readChatSysPromptMap = (): Record<string, TavernChatSysPromptOverride> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_CHAT_SYSPROMPT_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, TavernChatSysPromptOverride> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!/^[a-zA-Z0-9_-]{1,120}::[a-zA-Z0-9_-]{1,120}$/.test(k)) continue;
      if (!v || typeof v !== 'object') continue;
      const obj = v as Partial<TavernChatSysPromptOverride>;
      const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, MAX_CHAT_SYSPROMPT_CHARS) : '';
      if (!text) continue;
      out[k] = {
        text,
        mode: obj.mode === 'replace' ? 'replace' : 'append',
        updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
};

const writeChatSysPromptMap = (map: Record<string, TavernChatSysPromptOverride>): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    const kept = Object.fromEntries(
      Object.entries(map)
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .slice(0, MAX_CHAT_SYSPROMPT_ENTRIES),
    );
    localStorage.setItem(TAVERN_CHAT_SYSPROMPT_KEY, JSON.stringify(kept));
    return true;
  } catch {
    return false;
  }
};

export const loadChatSystemPromptOverride = (
  cardId?: string | null,
  sessionId?: string | null,
): TavernChatSysPromptOverride | null => {
  const key = makeChatSysPromptKey(cardId, sessionId);
  if (!key) return null;
  return readChatSysPromptMap()[key] || null;
};

export const saveChatSystemPromptOverride = (
  cardId?: string | null,
  sessionId?: string | null,
  override?: { text: string; mode?: 'replace' | 'append' } | null,
): TavernChatSysPromptOverride | null => {
  const key = makeChatSysPromptKey(cardId, sessionId);
  if (!key) return null;
  const map = readChatSysPromptMap();
  const cleanText = override?.text?.trim().slice(0, MAX_CHAT_SYSPROMPT_CHARS) || '';
  if (!cleanText) {
    delete map[key];
    writeChatSysPromptMap(map);
    return null;
  }
  const entry: TavernChatSysPromptOverride = {
    text: cleanText,
    mode: override?.mode === 'replace' ? 'replace' : 'append',
    updatedAt: Date.now(),
  };
  map[key] = entry;
  writeChatSysPromptMap(map);
  return entry;
};

export const clearCardChatSystemPromptOverrides = (cardId?: string | null): void => {
  const c = sanitizeId(cardId);
  if (!c) return;
  const map = readChatSysPromptMap();
  const prefix = `${c}::`;
  let changed = false;
  for (const key of Object.keys(map)) {
    if (key.startsWith(prefix)) {
      delete map[key];
      changed = true;
    }
  }
  if (changed) writeChatSysPromptMap(map);
};

export const applyChatSystemPromptOverride = (
  baseSystemPrompt: string,
  override: TavernChatSysPromptOverride | null | undefined,
  options?: { charName?: string; userName?: string },
): string => {
  if (!override?.text?.trim()) return baseSystemPrompt;
  const expanded = override.text
    .replace(/\{\{char\}\}/gi, options?.charName?.trim() || '角色')
    .replace(/\{\{user\}\}/gi, options?.userName?.trim() || '用户')
    .trim();
  if (!expanded) return baseSystemPrompt;
  if (override.mode === 'replace') return expanded;
  const base = String(baseSystemPrompt || '').trim();
  return base ? `${base}\n\n[会话独立系统指令]\n${expanded}` : expanded;
};

// ─────────────────────────────────────────────────────────────────────────────
// Wave 43: ST 1.14+ 单会话示例对话覆写（Per-Chat Example Dialogue Override）
// ─────────────────────────────────────────────────────────────────────────────

const TAVERN_CHAT_EXAMPLE_OVERRIDE_KEY = 'ycy_tavern_chat_example_overrides_v1';
const MAX_CHAT_EXAMPLE_ENTRIES = 120;
const MAX_CHAT_EXAMPLE_CHARS = 8_000;

export type TavernChatExampleOverrideMode = 'append' | 'replace' | 'disable';

export interface TavernChatExampleOverride {
  mode: TavernChatExampleOverrideMode;
  text: string;
  updatedAt: number;
}

const readChatExampleMap = (): Record<string, TavernChatExampleOverride> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TAVERN_CHAT_EXAMPLE_OVERRIDE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, TavernChatExampleOverride> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const obj = v as Record<string, unknown>;
      const mode: TavernChatExampleOverrideMode =
        obj.mode === 'replace' || obj.mode === 'disable' ? obj.mode : 'append';
      const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, MAX_CHAT_EXAMPLE_CHARS) : '';
      if (mode !== 'disable' && !text) continue;
      out[k] = {
        mode,
        text,
        updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
};

const writeChatExampleMap = (map: Record<string, TavernChatExampleOverride>): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    const kept = Object.fromEntries(
      Object.entries(map)
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .slice(0, MAX_CHAT_EXAMPLE_ENTRIES),
    );
    localStorage.setItem(TAVERN_CHAT_EXAMPLE_OVERRIDE_KEY, JSON.stringify(kept));
    return true;
  } catch {
    return false;
  }
};

export const loadChatExampleOverride = (
  cardId?: string | null,
  sessionId?: string | null,
): TavernChatExampleOverride | null => {
  const key = makeChatSysPromptKey(cardId, sessionId);
  if (!key) return null;
  return readChatExampleMap()[key] || null;
};

export const saveChatExampleOverride = (
  cardId?: string | null,
  sessionId?: string | null,
  override?: { mode: TavernChatExampleOverrideMode; text?: string } | null,
): TavernChatExampleOverride | null => {
  const key = makeChatSysPromptKey(cardId, sessionId);
  if (!key) return null;
  const map = readChatExampleMap();
  if (!override) {
    delete map[key];
    writeChatExampleMap(map);
    return null;
  }
  const mode: TavernChatExampleOverrideMode =
    override.mode === 'replace' || override.mode === 'disable' ? override.mode : 'append';
  const cleanText = (override.text || '').trim().slice(0, MAX_CHAT_EXAMPLE_CHARS);
  if (mode !== 'disable' && !cleanText) {
    delete map[key];
    writeChatExampleMap(map);
    return null;
  }
  const entry: TavernChatExampleOverride = {
    mode,
    text: mode === 'disable' ? '' : cleanText,
    updatedAt: Date.now(),
  };
  map[key] = entry;
  writeChatExampleMap(map);
  return entry;
};

export const applyChatExampleOverride = (
  baseExampleMessages: string | undefined,
  override: TavernChatExampleOverride | null | undefined,
): string => {
  const base = String(baseExampleMessages || '').trim();
  if (!override) return base;
  if (override.mode === 'disable') return '';
  const extra = override.text.trim();
  if (!extra) return base;
  if (override.mode === 'replace') return extra;
  return base ? `${base}\n\n${extra}` : extra;
};

// ─────────────────────────────────────────────────────────────────────────────
// Wave 43: 角色卡专属「模型连接方案 + 破甲预设」自动联动绑定 (Auto-Pinning)
// ─────────────────────────────────────────────────────────────────────────────

const TAVERN_CARD_AUTO_PIN_KEY = 'ycy_tavern_card_auto_pins_v1';

export interface TavernCardAutoPinConfig {
  connectionProfileId?: string;
  jailbreakPresetId?: string;
  updatedAt: number;
}

export const loadAllCardAutoPins = (): Record<string, TavernCardAutoPinConfig> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TAVERN_CARD_AUTO_PIN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, TavernCardAutoPinConfig> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const obj = v as Record<string, unknown>;
      const connectionProfileId = typeof obj.connectionProfileId === 'string' && obj.connectionProfileId.trim()
        ? obj.connectionProfileId.trim().slice(0, 80)
        : undefined;
      const jailbreakPresetId = typeof obj.jailbreakPresetId === 'string' && obj.jailbreakPresetId.trim()
        ? obj.jailbreakPresetId.trim().slice(0, 80)
        : undefined;
      if (!connectionProfileId && !jailbreakPresetId) continue;
      out[k] = {
        ...(connectionProfileId ? { connectionProfileId } : {}),
        ...(jailbreakPresetId ? { jailbreakPresetId } : {}),
        updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
};

export const loadCardAutoPin = (cardId?: string | null): TavernCardAutoPinConfig | null => {
  const c = sanitizeId(cardId);
  if (!c) return null;
  return loadAllCardAutoPins()[c] || null;
};

export const saveCardAutoPin = (
  cardId?: string | null,
  patch?: { connectionProfileId?: string | null; jailbreakPresetId?: string | null } | null,
): TavernCardAutoPinConfig | null => {
  const c = sanitizeId(cardId);
  if (!c || typeof localStorage === 'undefined') return null;
  const map = loadAllCardAutoPins();
  const connectionProfileId = typeof patch?.connectionProfileId === 'string' && patch.connectionProfileId.trim()
    ? patch.connectionProfileId.trim().slice(0, 80)
    : undefined;
  const jailbreakPresetId = typeof patch?.jailbreakPresetId === 'string' && patch.jailbreakPresetId.trim()
    ? patch.jailbreakPresetId.trim().slice(0, 80)
    : undefined;
  if (!connectionProfileId && !jailbreakPresetId) {
    delete map[c];
    try { localStorage.setItem(TAVERN_CARD_AUTO_PIN_KEY, JSON.stringify(map)); } catch {}
    return null;
  }
  const next: TavernCardAutoPinConfig = {
    ...(connectionProfileId ? { connectionProfileId } : {}),
    ...(jailbreakPresetId ? { jailbreakPresetId } : {}),
    updatedAt: Date.now(),
  };
  map[c] = next;
  try { localStorage.setItem(TAVERN_CARD_AUTO_PIN_KEY, JSON.stringify(map)); } catch {}
  return next;
};

// ─────────────────────────────────────────────────────────────────────────────
// Wave 71: ST 1.20.2 (#6597) 单会话性格/场景/旁白显示名覆写（Per-Chat Field Overrides）
// ─────────────────────────────────────────────────────────────────────────────

export const TAVERN_CHAT_FIELD_OVERRIDES_KEY = 'ycy_tavern_chat_field_overrides_v1';
const MAX_CHAT_FIELD_OVERRIDE_ENTRIES = 120;
const MAX_CHAT_FIELD_OVERRIDE_CHARS = 8_000;

export interface TavernChatFieldOverrides {
  personality?: string;
  scenario?: string;
  sysName?: string;
  updatedAt: number;
}

const readChatFieldOverridesMap = (): Record<string, TavernChatFieldOverrides> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_CHAT_FIELD_OVERRIDES_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, TavernChatFieldOverrides> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!/^[a-zA-Z0-9_-]{1,120}::[a-zA-Z0-9_-]{1,120}$/.test(k)) continue;
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const obj = v as Partial<TavernChatFieldOverrides>;
      const personality = typeof obj.personality === 'string' && obj.personality.trim()
        ? obj.personality.trim().slice(0, MAX_CHAT_FIELD_OVERRIDE_CHARS)
        : undefined;
      const scenario = typeof obj.scenario === 'string' && obj.scenario.trim()
        ? obj.scenario.trim().slice(0, MAX_CHAT_FIELD_OVERRIDE_CHARS)
        : undefined;
      const sysName = typeof obj.sysName === 'string' && obj.sysName.trim()
        ? obj.sysName.trim().slice(0, 60)
        : undefined;
      if (!personality && !scenario && !sysName) continue;
      out[k] = {
        ...(personality ? { personality } : {}),
        ...(scenario ? { scenario } : {}),
        ...(sysName ? { sysName } : {}),
        updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
};

const writeChatFieldOverridesMap = (map: Record<string, TavernChatFieldOverrides>): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    const kept = Object.fromEntries(
      Object.entries(map)
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .slice(0, MAX_CHAT_FIELD_OVERRIDE_ENTRIES),
    );
    localStorage.setItem(TAVERN_CHAT_FIELD_OVERRIDES_KEY, JSON.stringify(kept));
    return true;
  } catch {
    return false;
  }
};

export const loadChatFieldOverrides = (
  cardId?: string | null,
  sessionId?: string | null,
): TavernChatFieldOverrides | null => {
  const key = makeChatSysPromptKey(cardId, sessionId);
  if (!key) return null;
  return readChatFieldOverridesMap()[key] || null;
};

export const saveChatFieldOverride = (
  cardId: string | null | undefined,
  sessionId: string | null | undefined,
  field: 'personality' | 'scenario' | 'sysName',
  value: string | null | undefined,
): TavernChatFieldOverrides | null => {
  const key = makeChatSysPromptKey(cardId, sessionId);
  if (!key) return null;
  const map = readChatFieldOverridesMap();
  const prev = map[key] || { updatedAt: Date.now() };
  const clean = typeof value === 'string'
    ? value.trim().slice(0, field === 'sysName' ? 60 : MAX_CHAT_FIELD_OVERRIDE_CHARS)
    : '';
  const next: TavernChatFieldOverrides = { ...prev, updatedAt: Date.now() };
  if (clean) next[field] = clean;
  else delete next[field];
  if (!next.personality && !next.scenario && !next.sysName) {
    delete map[key];
    writeChatFieldOverridesMap(map);
    return null;
  }
  map[key] = next;
  writeChatFieldOverridesMap(map);
  return next;
};
