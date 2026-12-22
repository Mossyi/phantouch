import { TavernCharacterCard, TavernPersonaInjectionPosition, TavernPlayerPreset, TavernPlayerProfile } from './tavernTypes';

export const TAVERN_CHAT_PERSONA_LOCK_KEY = 'ycy_tavern_chat_persona_lock_v1';
export const MAX_TAVERN_PLAYER_PRESETS = 20;
export const MAX_TAVERN_PLAYER_IDENTITY_LENGTH = 12_000;
export const MAX_TAVERN_PLAYER_PRESET_PROMPT_LENGTH = 8_000;
export const MAX_TAVERN_PLAYER_PROMPT_CONTEXT_LENGTH = 12_000;
const MAX_IDENTITY_CONTEXT_LENGTH = 4_000;
const MAX_SINGLE_PRESET_CONTEXT_LENGTH = 4_000;

export const TAVERN_PERSONA_POSITION_LABELS: Record<TavernPersonaInjectionPosition, string> = {
  in_prompt: '默认玩家设定区（系统提示词）',
  before_char: '角色描述之前（Before Char）',
  after_char: '角色描述之后（After Char）',
  before_an: '作者注释之前（Before AN）',
  after_an: '作者注释之后（After AN）',
  at_depth: '聊天内深度注入（@D）',
};

export const DEFAULT_TAVERN_PLAYER_PROFILE: TavernPlayerProfile = {
  identity: '',
  presets: [],
};

const cleanText = (value: unknown, maxLength: number): string => (
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
);

const cleanTimestamp = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

const createFallbackId = (index: number): string => `player_preset_${index}_${Date.now().toString(36)}`;

export const createTavernPlayerPresetId = (): string => {
  const suffix = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `player_preset_${suffix}`.slice(0, 160);
};

export const normalizeTavernPlayerPreset = (
  value: unknown,
  index = 0,
): TavernPlayerPreset | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const name = cleanText(raw.name, 80);
  const prompt = cleanText(raw.prompt, MAX_TAVERN_PLAYER_PRESET_PROMPT_LENGTH);
  if (!name || !prompt) return null;
  const rawId = cleanText(raw.id, 160);
  const now = Date.now();
  const createdAt = cleanTimestamp(raw.createdAt, now);
  const boundCardIds = Array.isArray(raw.boundCardIds)
    ? [...new Set(raw.boundCardIds.filter((s): s is string => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(s.trim())).map((s) => s.trim()))].slice(0, 50)
    : undefined;
  const boundTags = Array.isArray(raw.boundTags)
    ? [...new Set(raw.boundTags.filter((s): s is string => typeof s === 'string').map((s) => s.trim().slice(0, 40)).filter(Boolean))].slice(0, 30)
    : undefined;
  const boundWorldbookIds = Array.isArray(raw.boundWorldbookIds)
    ? [...new Set(raw.boundWorldbookIds.filter((s): s is string => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(s.trim())).map((s) => s.trim()))].slice(0, 12)
    : undefined;
  const rawPos = String(raw.position || '').trim();
  const position: TavernPersonaInjectionPosition | undefined = (
    rawPos === 'in_prompt' || rawPos === 'before_char' || rawPos === 'after_char' || rawPos === 'before_an' || rawPos === 'after_an' || rawPos === 'at_depth'
  )
    ? rawPos
    : undefined;
  const rawDepth = Number(raw.depth);
  const depth = Number.isFinite(rawDepth) ? Math.min(20, Math.max(0, Math.round(rawDepth))) : undefined;
  const rawRole = String(raw.role || '').trim();
  const role: 'system' | 'user' | 'assistant' | undefined = (
    rawRole === 'system' || rawRole === 'user' || rawRole === 'assistant'
  )
    ? rawRole
    : undefined;
  return {
    id: /^[a-zA-Z0-9_-]{1,160}$/.test(rawId) ? rawId : createFallbackId(index),
    name,
    description: cleanText(raw.description, 300),
    prompt,
    enabled: raw.enabled === true,
    ...(boundCardIds && boundCardIds.length > 0 ? { boundCardIds } : {}),
    ...(boundTags && boundTags.length > 0 ? { boundTags } : {}),
    ...(boundWorldbookIds && boundWorldbookIds.length > 0 ? { boundWorldbookIds } : {}),
    ...(position && position !== 'in_prompt' ? { position } : {}),
    ...(position === 'at_depth' && depth !== undefined ? { depth } : {}),
    ...(position === 'at_depth' && role && role !== 'system' ? { role } : {}),
    createdAt,
    updatedAt: Math.max(createdAt, cleanTimestamp(raw.updatedAt, createdAt)),
  };
};

export const normalizeTavernPlayerProfile = (value: unknown): TavernPlayerProfile => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_TAVERN_PLAYER_PROFILE, presets: [] };
  }
  const raw = value as Record<string, unknown>;
  const presets = Array.isArray(raw.presets) ? raw.presets : [];
  const unique = new Map<string, TavernPlayerPreset>();
  presets.forEach((candidate, index) => {
    if (unique.size >= MAX_TAVERN_PLAYER_PRESETS) return;
    const preset = normalizeTavernPlayerPreset(candidate, index);
    if (preset && !unique.has(preset.id)) unique.set(preset.id, preset);
  });
  return {
    identity: cleanText(raw.identity, MAX_TAVERN_PLAYER_IDENTITY_LENGTH),
    presets: [...unique.values()],
  };
};

/**
 * Wave 47: 评估人设预设的绑定命中等级（2 = 精准单卡绑定，1 = 角色标签绑定，0 = 全局通用，-1 = 不命中）。
 */
export const getPersonaPresetMatchScore = (
  preset: Pick<TavernPlayerPreset, 'enabled' | 'boundCardIds' | 'boundTags'>,
  activeCardId?: string,
  activeCardTags?: readonly string[],
): number => {
  if (!preset.enabled) return -1;
  const hasCardBindings = Boolean(preset.boundCardIds && preset.boundCardIds.length > 0);
  const hasTagBindings = Boolean(preset.boundTags && preset.boundTags.length > 0);
  if (!hasCardBindings && !hasTagBindings) return 0;
  if (hasCardBindings && activeCardId && preset.boundCardIds!.includes(activeCardId)) return 2;
  if (hasTagBindings && activeCardTags && activeCardTags.length > 0) {
    const tagSet = new Set(activeCardTags.map((t) => t.trim().toLowerCase()).filter(Boolean));
    if (preset.boundTags!.some((t) => tagSet.has(t.trim().toLowerCase()))) return 1;
  }
  return -1;
};

export const buildTavernPlayerPromptContext = (
  profile: TavernPlayerProfile,
  activeCardId?: string,
  sessionKey?: string,
  activeCardTags?: readonly string[],
): string => {
  const safeProfile = normalizeTavernPlayerProfile(profile);
  const lockedId = sessionKey ? getChatLockedPersonaId(sessionKey) : null;
  const lockedPreset = lockedId ? safeProfile.presets.find((p) => p.id === lockedId) : undefined;
  const enabledPresets = lockedPreset
    ? [lockedPreset]
    : safeProfile.presets
        .filter((preset) => getPersonaPresetMatchScore(preset, activeCardId, activeCardTags) >= 0)
        .sort((a, b) => (
          getPersonaPresetMatchScore(b, activeCardId, activeCardTags)
          - getPersonaPresetMatchScore(a, activeCardId, activeCardTags)
        ));
  const suffix = '以上内容用于描述玩家身份与偏好。请保持角色自身设定，并在不替玩家擅自发言、行动或决定的前提下自然参考。';
  const contentBudget = MAX_TAVERN_PLAYER_PROMPT_CONTEXT_LENGTH - suffix.length - 4;
  const sections: string[] = [];
  if (safeProfile.identity) {
    const identity = safeProfile.identity.length > MAX_IDENTITY_CONTEXT_LENGTH
      ? `${safeProfile.identity.slice(0, MAX_IDENTITY_CONTEXT_LENGTH - 7)}\n[身份已截断]`
      : safeProfile.identity;
    sections.push(`【玩家身份设定】\n${identity}`);
  }
  if (enabledPresets.length > 0) {
    const presetBlocks: string[] = [];
    for (const preset of enabledPresets) {
      const prompt = preset.prompt.length > MAX_SINGLE_PRESET_CONTEXT_LENGTH
        ? `${preset.prompt.slice(0, MAX_SINGLE_PRESET_CONTEXT_LENGTH - 7)}\n[预设已截断]`
        : preset.prompt;
      const block = [
        `预设：${preset.name}`,
        preset.description ? `用途：${preset.description}` : '',
        prompt,
      ].filter(Boolean).join('\n');
      const candidate = `【已启用的玩家预设】\n${[...presetBlocks, block].join('\n\n')}`;
      const combined = [...sections, candidate].join('\n\n');
      if (combined.length > contentBudget) break;
      presetBlocks.push(block);
    }
    if (presetBlocks.length > 0) sections.push(`【已启用的玩家预设】\n${presetBlocks.join('\n\n')}`);
  }
  if (sections.length === 0) return '';
  return `${sections.join('\n\n').slice(0, contentBudget)}\n\n${suffix}`;
};

/** 收集当前生效的玩家人设所绑定的全部世界书 ID（ST 1.19 `persona.lorebook`） */
export const getPersonaBoundWorldbookIds = (
  profile: TavernPlayerProfile,
  activeCardId?: string,
  sessionKey?: string,
  activeCardTags?: readonly string[],
): string[] => {
  const safeProfile = normalizeTavernPlayerProfile(profile);
  const lockedId = sessionKey ? getChatLockedPersonaId(sessionKey) : null;
  const lockedPreset = lockedId ? safeProfile.presets.find((p) => p.id === lockedId) : undefined;
  const activePresets = lockedPreset
    ? [lockedPreset]
    : safeProfile.presets.filter((preset) => getPersonaPresetMatchScore(preset, activeCardId, activeCardTags) >= 0);
  const ids = new Set<string>();
  for (const preset of activePresets) {
    if (preset.boundWorldbookIds) {
      for (const wbId of preset.boundWorldbookIds) ids.add(wbId);
    }
  }
  return [...ids];
};

/** 读取指定会话锁定的玩家人设 ID（ST 1.19 Lock Persona to Chat） */
export const getChatLockedPersonaId = (sessionKey: string): string | null => {
  if (!sessionKey || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(TAVERN_CHAT_PERSONA_LOCK_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const val = map && typeof map === 'object' ? map[sessionKey] : null;
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
};

/** 设置或解除当前会话的玩家人设锁定 */
export const setChatLockedPersonaId = (sessionKey: string, presetId: string | null): boolean => {
  if (!sessionKey || typeof localStorage === 'undefined') return false;
  try {
    let map: Record<string, string> = {};
    const raw = localStorage.getItem(TAVERN_CHAT_PERSONA_LOCK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) map = { ...parsed };
    }
    if (presetId && presetId.trim()) map[sessionKey] = presetId.trim();
    else delete map[sessionKey];
    const keys = Object.keys(map);
    if (keys.length > 100) {
      for (const k of keys.slice(0, keys.length - 100)) delete map[k];
    }
    localStorage.setItem(TAVERN_CHAT_PERSONA_LOCK_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
};

export interface TavernPersonaInjectionResult {
  inPromptContext: string;
  beforeCharContext: string;
  afterCharContext: string;
  beforeAnContext: string;
  afterAnContext: string;
  depthEntries: Array<{
    id: string;
    depth: number;
    role: 'system' | 'user' | 'assistant';
    order: number;
    content: string;
  }>;
  activePresets: TavernPlayerPreset[];
}

/**
 * ST 1.19 `personas.js` 位置化人设注入引擎：
 * - 若当前会话锁定了某个人设，则优先只激活该人设
 * - 否则按角色绑定/全局启用筛选，并按每个预设的 `position` 分流至 `in_prompt` / `before_char` / `after_char` / `before_an` / `at_depth`
 */
export const resolveTavernPlayerPromptInjections = (
  profile: TavernPlayerProfile,
  activeCardId?: string,
  sessionKey?: string,
  activeCardTags?: readonly string[],
): TavernPersonaInjectionResult => {
  const safeProfile = normalizeTavernPlayerProfile(profile);
  const lockedId = sessionKey ? getChatLockedPersonaId(sessionKey) : null;
  const lockedPreset = lockedId ? safeProfile.presets.find((p) => p.id === lockedId) : undefined;
  const activePresets = lockedPreset
    ? [lockedPreset]
    : safeProfile.presets
        .filter((preset) => getPersonaPresetMatchScore(preset, activeCardId, activeCardTags) >= 0)
        .sort((a, b) => (
          getPersonaPresetMatchScore(b, activeCardId, activeCardTags)
          - getPersonaPresetMatchScore(a, activeCardId, activeCardTags)
        ));

  const formatPreset = (preset: TavernPlayerPreset): string => {
    const prompt = preset.prompt.length > MAX_SINGLE_PRESET_CONTEXT_LENGTH
      ? `${preset.prompt.slice(0, MAX_SINGLE_PRESET_CONTEXT_LENGTH - 7)}\n[预设已截断]`
      : preset.prompt;
    return [
      `【玩家人设：${preset.name}】`,
      preset.description ? `用途：${preset.description}` : '',
      prompt,
    ].filter(Boolean).join('\n');
  };

  const inPromptPresets = activePresets.filter((p) => !p.position || p.position === 'in_prompt');
  const beforeCharBlocks = activePresets.filter((p) => p.position === 'before_char').map(formatPreset);
  const afterCharBlocks = activePresets.filter((p) => p.position === 'after_char').map(formatPreset);
  const beforeAnBlocks = activePresets.filter((p) => p.position === 'before_an').map(formatPreset);
  const afterAnBlocks = activePresets.filter((p) => p.position === 'after_an').map(formatPreset);
  const depthEntries = activePresets
    .filter((p) => p.position === 'at_depth')
    .map((p, idx) => ({
      id: `persona_depth_${p.id}`,
      depth: p.depth ?? 2,
      role: p.role ?? 'system',
      order: 500 + idx,
      content: formatPreset(p),
    }));

  const inPromptContext = buildTavernPlayerPromptContext(
    { identity: safeProfile.identity, presets: inPromptPresets },
    activeCardId,
    sessionKey,
    activeCardTags,
  );

  return {
    inPromptContext,
    beforeCharContext: beforeCharBlocks.join('\n\n').slice(0, MAX_TAVERN_PLAYER_PROMPT_CONTEXT_LENGTH),
    afterCharContext: afterCharBlocks.join('\n\n').slice(0, MAX_TAVERN_PLAYER_PROMPT_CONTEXT_LENGTH),
    beforeAnContext: beforeAnBlocks.join('\n\n').slice(0, MAX_TAVERN_PLAYER_PROMPT_CONTEXT_LENGTH),
    afterAnContext: afterAnBlocks.join('\n\n').slice(0, MAX_TAVERN_PLAYER_PROMPT_CONTEXT_LENGTH),
    depthEntries,
    activePresets,
  };
};

const swapCharUserMacros = (text: string): string => {
  if (!text) return '';
  const SENTINEL = '__YCY_SWAP_CHAR_MACRO__';
  return text
    .replace(/\{\{\s*char\s*\}\}/gi, SENTINEL)
    .replace(/\{\{\s*user\s*\}\}/gi, '{{char}}')
    .replace(new RegExp(SENTINEL, 'g'), '{{user}}');
};

/**
 * ST 1.19 `personas.js: convertCharacterToPersona`：
 * 将任意角色卡一键转换为玩家人设预设（自动互换正文中的 `{{char}}` 与 `{{user}}` 宏）。
 */
export const buildPersonaPresetFromCard = (
  card: Pick<TavernCharacterCard, 'name' | 'nickname' | 'description' | 'personality' | 'tag'>,
): Pick<TavernPlayerPreset, 'name' | 'description' | 'prompt' | 'enabled'> => {
  const displayName = (card.nickname || card.name || '玩家人设').trim().slice(0, 80);
  const sections = [
    card.description?.trim() ? swapCharUserMacros(card.description.trim()) : '',
    card.personality?.trim() ? `【性格特征】\n${swapCharUserMacros(card.personality.trim())}` : '',
  ].filter(Boolean);
  const prompt = (sections.join('\n\n') || `扮演 ${displayName}。`).slice(0, MAX_TAVERN_PLAYER_PRESET_PROMPT_LENGTH);
  return {
    name: displayName,
    description: `由角色卡「${card.name}」转换${card.tag ? ` · ${card.tag}` : ''}`.slice(0, 300),
    prompt,
    enabled: false,
  };
};
