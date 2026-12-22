import { expandTavernMacros, type TavernMacroContext } from './tavernMacros';
import type { TavernCharacterCard } from './tavernTypes';

export type TavernGroupActivationStrategy = 'natural' | 'list' | 'manual' | 'pooled';
export type TavernGroupGenerationMode = 'swap' | 'append' | 'append_disabled';

export interface TavernGroupChatSettings {
  activationStrategy: TavernGroupActivationStrategy;
  generationMode: TavernGroupGenerationMode;
  allowSelfResponses: boolean;
  /** ST 1.19 `group-chats.js` 群聊连续自动演戏间隔（秒，3..60，默认 6） */
  autoModeDelaySec?: number;
  /** 每位群成员的健谈度覆盖（0..1，默认取角色卡 talkativeness 或 0.5） */
  talkativenessByCard: Record<string, number>;
  /** pooled（公平池）模式下本轮已发言的成员 ID */
  pooledSpokenIds: string[];
  /** list（顺序轮流）模式下的游标索引 */
  listCursor: number;
  /** ST 1.19 `generation_mode_join_prefix`：拼接同伴角色卡时的前置模板（支持 {{char}} 等宏） */
  joinPrefix?: string;
  /** ST 1.19 `generation_mode_join_suffix`：拼接同伴角色卡时的后置模板 */
  joinSuffix?: string;
  /** ST 1.19 群聊独立公共场景/背景设定 */
  groupScenario?: string;
  /** Wave 47: ST `group-chats.js: scenario_override`——用群聊公共场景覆写每位成员独立的单人场景，防止多卡场景打架 */
  scenarioOverride?: boolean;
  /** ST 1.19 `group-chats.js: hideMutedSprites`：群聊 VN 舞台自动隐藏已静音成员立绘 */
  hideMutedSprites?: boolean;
  /** Wave 60: ST `group-chats.js: fav_only` 仅让标星收藏成员参与自动发言抽选 */
  favOnly?: boolean;
}

export const DEFAULT_TAVERN_GROUP_CHAT_SETTINGS: TavernGroupChatSettings = {
  activationStrategy: 'natural',
  generationMode: 'append',
  allowSelfResponses: false,
  autoModeDelaySec: 6,
  talkativenessByCard: {},
  pooledSpokenIds: [],
  listCursor: 0,
};

const GROUP_SETTINGS_STORAGE_KEY = 'ycy_tavern_group_chat_settings_v1';

const clampTalk = (v: unknown, fallback = 0.5): number => {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
};

export const normalizeTavernGroupChatSettings = (value: unknown): TavernGroupChatSettings => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const strat = String(raw.activationStrategy || '');
  const activationStrategy: TavernGroupActivationStrategy = (
    strat === 'list' || strat === 'manual' || strat === 'pooled' ? strat : 'natural'
  );
  const generationMode: TavernGroupGenerationMode = (
    raw.generationMode === 'swap'
      ? 'swap'
      : raw.generationMode === 'append_disabled'
        ? 'append_disabled'
        : 'append'
  );
  const talkativenessByCard: Record<string, number> = {};
  if (raw.talkativenessByCard && typeof raw.talkativenessByCard === 'object' && !Array.isArray(raw.talkativenessByCard)) {
    for (const [k, v] of Object.entries(raw.talkativenessByCard as Record<string, unknown>).slice(0, 32)) {
      if (k && /^[a-zA-Z0-9_-]{1,160}$/.test(k)) {
        talkativenessByCard[k] = clampTalk(v);
      }
    }
  }
  const pooledSpokenIds = Array.isArray(raw.pooledSpokenIds)
    ? [...new Set(raw.pooledSpokenIds.filter((x): x is string => typeof x === 'string' && Boolean(x.trim())))].slice(0, 32)
    : [];
  const listCursor = Number.isInteger(Number(raw.listCursor)) && Number(raw.listCursor) >= 0
    ? Number(raw.listCursor)
    : 0;
  const rawDelay = Number(raw.autoModeDelaySec);
  const autoModeDelaySec = Number.isFinite(rawDelay) && rawDelay > 0
    ? Math.min(60, Math.max(3, Math.round(rawDelay)))
    : 6;
  const joinPrefix = typeof raw.joinPrefix === 'string' && raw.joinPrefix.trim()
    ? raw.joinPrefix.slice(0, 200)
    : undefined;
  const joinSuffix = typeof raw.joinSuffix === 'string' && raw.joinSuffix.trim()
    ? raw.joinSuffix.slice(0, 200)
    : undefined;
  const groupScenario = typeof raw.groupScenario === 'string' && raw.groupScenario.trim()
    ? raw.groupScenario.trim().slice(0, 2_000)
    : undefined;
  return {
    activationStrategy,
    generationMode,
    allowSelfResponses: raw.allowSelfResponses === true,
    autoModeDelaySec,
    talkativenessByCard,
    pooledSpokenIds,
    listCursor,
    ...(joinPrefix ? { joinPrefix } : {}),
    ...(joinSuffix ? { joinSuffix } : {}),
    ...(groupScenario ? { groupScenario } : {}),
    ...(raw.scenarioOverride === true ? { scenarioOverride: true } : {}),
    ...(raw.hideMutedSprites === true ? { hideMutedSprites: true } : {}),
    ...(raw.favOnly === true || raw.fav_only === true ? { favOnly: true } : {}),
  };
};

export const loadTavernGroupChatSettings = (hostCardId: string): TavernGroupChatSettings => {
  if (typeof localStorage === 'undefined' || !hostCardId) return { ...DEFAULT_TAVERN_GROUP_CHAT_SETTINGS };
  try {
    const raw = localStorage.getItem(GROUP_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TAVERN_GROUP_CHAT_SETTINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_TAVERN_GROUP_CHAT_SETTINGS };
    return normalizeTavernGroupChatSettings((parsed as Record<string, unknown>)[hostCardId]);
  } catch {
    return { ...DEFAULT_TAVERN_GROUP_CHAT_SETTINGS };
  }
};

export const saveTavernGroupChatSettings = (hostCardId: string, settings: TavernGroupChatSettings): TavernGroupChatSettings => {
  const normalized = normalizeTavernGroupChatSettings(settings);
  if (typeof localStorage !== 'undefined' && hostCardId) {
    try {
      const raw = localStorage.getItem(GROUP_SETTINGS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const store: Record<string, TavernGroupChatSettings> = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed
        : {};
      store[hostCardId] = normalized;
      localStorage.setItem(GROUP_SETTINGS_STORAGE_KEY, JSON.stringify(store));
    } catch {}
  }
  return normalized;
};

export const getEffectiveTalkativeness = (
  card: Pick<TavernCharacterCard, 'id' | 'talkativeness'>,
  settings: TavernGroupChatSettings,
): number => {
  if (Object.prototype.hasOwnProperty.call(settings.talkativenessByCard, card.id)) {
    return clampTalk(settings.talkativenessByCard[card.id]);
  }
  return clampTalk(card.talkativeness, 0.5);
};

/**
 * 对齐 SillyTavern `public/scripts/group-chats.js` 群聊发言调度算法：
 * - `natural`：先检测最新消息中被 @ 或点名的角色（按出现顺序），未点名时按健谈度 `talkativeness` 概率掷骰，兜底至少选 1 位。
 * - `list`：严格按成员顺序轮流发言。
 * - `pooled`：公平池——尚未在本轮发言的成员优先，全部发言完一轮后重置池子。
 * - `manual`：仅响应显式点名或指定发言人，未点名时默认选首位未静音成员。
 */
export const selectNextGroupSpeakers = (params: {
  participants: TavernCharacterCard[];
  mutedIds: string[];
  settings: TavernGroupChatSettings;
  latestText: string;
  lastSpeakerCardId?: string;
  explicitSpeakerId?: string;
  maxSpeakers?: number;
  /** Wave 60: ST 严格手动模式（用户发言不自动回复，返回空列表；需显式点名/触发按钮） */
  manualStrict?: boolean;
  rng?: () => number;
}): {
  speakers: TavernCharacterCard[];
  nextSettings: TavernGroupChatSettings;
} => {
  const {
    participants,
    mutedIds,
    settings,
    latestText,
    lastSpeakerCardId,
    explicitSpeakerId,
    maxSpeakers = 2,
    manualStrict = false,
    rng = Math.random,
  } = params;
  const mutedSet = new Set(mutedIds);
  const unmutedAll = participants.filter((c) => !mutedSet.has(c.id));
  const favPool = settings.favOnly === true ? unmutedAll.filter((c) => c.pinned === true) : [];
  const eligibleAll = favPool.length > 0 ? favPool : unmutedAll;
  if (eligibleAll.length === 0) {
    return { speakers: [], nextSettings: settings };
  }

  if (explicitSpeakerId) {
    const picked = unmutedAll.find((c) => c.id === explicitSpeakerId);
    if (picked) return { speakers: [picked], nextSettings: settings };
  }

  const safeMaxSpeakers = Number.isFinite(maxSpeakers) ? Math.max(1, Math.floor(maxSpeakers)) : 1;
  const safeRng = (): number => {
    const r = rng();
    return Number.isFinite(r) ? Math.min(0.999999, Math.max(0, r)) : 0;
  };
  const eligible = (!settings.allowSelfResponses && lastSpeakerCardId && eligibleAll.length > 1)
    ? eligibleAll.filter((c) => c.id !== lastSpeakerCardId)
    : eligibleAll;

  if (settings.activationStrategy === 'manual') {
    if (manualStrict) {
      return { speakers: [], nextSettings: settings };
    }
    const mentioned = findMentionedParticipants(eligible, latestText);
    return {
      speakers: [mentioned[0] || eligible[0]],
      nextSettings: settings,
    };
  }

  if (settings.activationStrategy === 'list') {
    const rawCursor = Number.isInteger(settings.listCursor) && settings.listCursor >= 0 ? settings.listCursor : 0;
    let idx = rawCursor % eligibleAll.length;
    if (!settings.allowSelfResponses && eligibleAll.length > 1 && eligibleAll[idx].id === lastSpeakerCardId) {
      idx = (idx + 1) % eligibleAll.length;
    }
    const chosen = eligibleAll[idx];
    return {
      speakers: [chosen],
      nextSettings: { ...settings, listCursor: (idx + 1) % eligibleAll.length },
    };
  }

  if (settings.activationStrategy === 'pooled') {
    const spokenSet = new Set(settings.pooledSpokenIds);
    let remaining = eligible.filter((c) => !spokenSet.has(c.id));
    let nextSpoken = [...settings.pooledSpokenIds];
    if (remaining.length === 0) {
      // 全员已在本轮发言完毕，重置公平池
      remaining = eligible;
      nextSpoken = [];
    }
    const chosen = remaining[Math.floor(safeRng() * remaining.length)];
    nextSpoken.push(chosen.id);
    return {
      speakers: [chosen],
      nextSettings: { ...settings, pooledSpokenIds: nextSpoken },
    };
  }

  // natural 策略：优先在允许发言池 eligible 内按点名顺序触发（遵守 allowSelfResponses: false，防 Auto-Mode 自言自语死循环），否则按 talkativeness 概率抽选
  const mentioned = findMentionedParticipants(eligible, latestText);
  if (mentioned.length > 0) {
    return { speakers: mentioned.slice(0, safeMaxSpeakers), nextSettings: settings };
  }

  const rolled: TavernCharacterCard[] = [];
  for (const card of eligible) {
    const talk = getEffectiveTalkativeness(card, settings);
    if (talk > 0 && safeRng() <= talk) {
      rolled.push(card);
    }
  }
  if (rolled.length > 0) {
    if (rolled.length > safeMaxSpeakers) {
      // 随机洗牌避免靠前成员永久挤占名额、靠后成员长期饥饿
      for (let i = rolled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(safeRng() * (i + 1));
        [rolled[i], rolled[j]] = [rolled[j], rolled[i]];
      }
    }
    return { speakers: rolled.slice(0, safeMaxSpeakers), nextSettings: settings };
  }

  // 兜底：选健谈度最高或随机一位
  const sortedByTalk = [...eligible].sort(
    (a, b) => getEffectiveTalkativeness(b, settings) - getEffectiveTalkativeness(a, settings),
  );
  return { speakers: [sortedByTalk[0]], nextSettings: settings };
};

const escapeMentionRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findMentionedParticipants = (
  participants: TavernCharacterCard[],
  text: string,
): TavernCharacterCard[] => {
  const src = String(text || '').toLowerCase();
  if (!src.trim()) return [];
  const hits: Array<{ card: TavernCharacterCard; pos: number }> = [];
  for (const card of participants) {
    const names = [card.nickname, card.name].filter((n): n is string => Boolean(n && n.trim()));
    let bestPos = Number.POSITIVE_INFINITY;
    for (const rawName of names) {
      const needle = rawName.trim().toLowerCase();
      let idx = -1;
      if (/^[\x20-\x7e]+$/.test(needle)) {
        // 纯拉丁/ASCII 名称按词边界匹配，避免 "Al" 误命中 "all" / "Ai" 误命中 "wait"
        const m = new RegExp(`(?<![a-z0-9])${escapeMentionRegex(needle)}(?![a-z0-9])`, 'i').exec(src);
        idx = m ? m.index : -1;
      } else {
        idx = src.indexOf(needle);
      }
      if (idx >= 0 && idx < bestPos) bestPos = idx;
    }
    if (Number.isFinite(bestPos)) {
      hits.push({ card, pos: bestPos });
    }
  }
  return hits.sort((a, b) => a.pos - b.pos).map((h) => h.card);
};

/**
 * 对齐 ST `group-chats.js` `generation_mode === 'append'`（Join Character Cards）：
 * 将所有在场群成员的精简人设与场景拼合，并附带 `group_nudge_prompt`，让角色彼此真正了解在场同伴。
 */
export const buildGroupAppendContext = (params: {
  speaker: TavernCharacterCard;
  participants: TavernCharacterCard[];
  mutedIds?: string[];
  generationMode: TavernGroupGenerationMode;
  macroContext?: TavernMacroContext;
  groupNudgePrompt?: string;
  joinPrefix?: string;
  joinSuffix?: string;
  groupScenario?: string;
  scenarioOverride?: boolean;
}): string => {
  const {
    speaker,
    participants,
    mutedIds = [],
    generationMode,
    macroContext,
    groupNudgePrompt,
    joinPrefix,
    joinSuffix,
    groupScenario,
    scenarioOverride,
  } = params;
  const mutedSet = new Set(mutedIds);
  const includeMuted = generationMode === 'append_disabled';
  const others = participants.filter((c) => c.id !== speaker.id && (includeMuted || !mutedSet.has(c.id)));
  const baseGroupMacroCtx: TavernMacroContext = {
    group: participants.map((c) => c.nickname || c.name),
    groupNotMuted: participants.filter((c) => !mutedSet.has(c.id)).map((c) => c.nickname || c.name),
    ...macroContext,
  };
  const parts: string[] = [];

  // 若启用了 scenarioOverride，则该公共场景已直接覆写进主发言人卡的 scenario 槽位，此处不再重复拼接
  if (groupScenario?.trim() && !scenarioOverride) {
    const expandedScenario = expandTavernMacros(groupScenario.trim(), {
      ...baseGroupMacroCtx,
      char: speaker.nickname || speaker.name,
    }).trim();
    if (expandedScenario) {
      parts.push(`【群聊公共场景与背景】\n${expandedScenario}`);
    }
  }

  if ((generationMode === 'append' || generationMode === 'append_disabled') && others.length > 0) {
    const peerLines = others.map((peer) => {
      const label = peer.nickname || peer.name;
      const peerCtx: TavernMacroContext = { ...baseGroupMacroCtx, char: label, originalChar: peer.name };
      const desc = expandTavernMacros(peer.description || '', peerCtx).trim().slice(0, 8_000);
      const pers = expandTavernMacros(peer.personality || '', peerCtx).trim().slice(0, 4_000);
      const scen = !scenarioOverride ? expandTavernMacros(peer.scenario || '', peerCtx).trim().slice(0, 2_000) : '';
      const examples = expandTavernMacros(peer.mesExamples || '', peerCtx).trim().slice(0, 2_000);
      const sysAddon = expandTavernMacros(peer.systemPromptAddon || '', peerCtx).trim().slice(0, 2_000);
      const postHist = expandTavernMacros(peer.postHistoryInstructions || '', peerCtx).trim().slice(0, 1_000);
      const mutedTag = mutedSet.has(peer.id) ? '（当前禁言/暂未发言但在场）' : '';
      const prefix = joinPrefix ? expandTavernMacros(joinPrefix, peerCtx) : '';
      const suffix = joinSuffix ? expandTavernMacros(joinSuffix, peerCtx) : '';
      const sections = [
        pers ? `性格：${pers}` : '',
        desc ? `设定：${desc}` : '',
        scen ? `背景：${scen}` : '',
        examples ? `对话范例：\n${examples}` : '',
        sysAddon ? `附加指令：${sysAddon}` : '',
        postHist ? `后置指令：${postHist}` : '',
      ].filter(Boolean);
      const body = `【在场同伴：${label}${mutedTag}】\n${sections.join('\n')}`;
      return `${prefix}${body}${suffix}`.trim();
    });
    parts.push(`【当前群聊在场角色设定（供你了解同伴，严禁替他们发言）】\n${peerLines.join('\n\n')}`);
  }

  const nudgeRaw = groupNudgePrompt?.trim()
    || `[仅以 {{char}} 的视角和口吻回复下一段，不要替 {{user}} 或其他在场角色（{{notChar}}）代写台词或行动。]`;
  const expandedNudge = expandTavernMacros(nudgeRaw, {
    ...baseGroupMacroCtx,
    char: speaker.nickname || speaker.name,
  }).trim();
  if (expandedNudge) parts.push(expandedNudge);

  return parts.join('\n\n');
};

/**
 * Wave 47: ST `group-chats.js: scenario_override` 生效器。
 * 在多人模式下若开启 scenarioOverride 且填写了 groupScenario，则以群聊统一场景替换发言角色卡的单人 scenario，避免多卡背景设定冲突。
 */
export const applyGroupScenarioOverride = (
  speaker: TavernCharacterCard,
  settings: Pick<TavernGroupChatSettings, 'groupScenario' | 'scenarioOverride'>,
  participantCount: number,
): TavernCharacterCard => {
  if (participantCount <= 1 || !settings.scenarioOverride || !settings.groupScenario?.trim()) {
    return speaker;
  }
  return {
    ...speaker,
    scenario: settings.groupScenario.trim(),
  };
};

/**
 * ST 1.19 `group-chats.js` 成员顺序上移/下移（在 LIST 顺序轮流模式下决定发言顺序）。
 */
export const reorderGroupParticipants = (
  participantIds: readonly string[],
  targetId: string,
  direction: 'up' | 'down',
): string[] => {
  const list = [...participantIds];
  const idx = list.indexOf(targetId);
  if (idx < 0) return list;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= list.length) return list;
  [list[idx], list[swapIdx]] = [list[swapIdx], list[idx]];
  return list;
};

/**
 * ST 1.19 `bookmarks.js: convertSoloToGroupChat`：
 * 将单人聊天记录无损升级为多人剧场——为所有尚无发言人标记的旧助手消息补齐原主角色 `speakerCardId`，
 * 确保进入群聊后每一段旧剧情都准确显示原角色头像与归属。
 */
export const upgradeSoloMessagesForGroup = <T extends { role: string; speakerCardId?: string }>(
  messages: T[],
  hostCardId: string,
): { messages: T[]; upgradedCount: number } => {
  if (!hostCardId || !Array.isArray(messages) || messages.length === 0) {
    return { messages, upgradedCount: 0 };
  }
  let upgradedCount = 0;
  const next = messages.map((msg) => {
    if (msg.role === 'assistant' && !msg.speakerCardId) {
      upgradedCount += 1;
      return { ...msg, speakerCardId: hostCardId };
    }
    return msg;
  });
  return { messages: upgradedCount > 0 ? next : messages, upgradedCount };
};

export interface TavernGroupSceneTemplate {
  format: 'ycy_tavern_group_template_v1';
  exportedAt: string;
  hostName: string;
  memberNames: string[];
  settings: TavernGroupChatSettings;
}

/**
 * 导出多人酒馆群聊配置为可复用 JSON 模板（成员名列表、发言策略、公共场景与健谈度）。
 */
export const exportGroupSceneTemplateJson = (
  hostCard: Pick<TavernCharacterCard, 'id' | 'name'>,
  participants: ReadonlyArray<Pick<TavernCharacterCard, 'id' | 'name'>>,
  settings: TavernGroupChatSettings,
): string => {
  const payload: TavernGroupSceneTemplate = {
    format: 'ycy_tavern_group_template_v1',
    exportedAt: new Date().toISOString(),
    hostName: hostCard.name,
    memberNames: participants.map((c) => c.name),
    settings: normalizeTavernGroupChatSettings(settings),
  };
  return JSON.stringify(payload, null, 2);
};

/**
 * 解析群聊模板 JSON 并按名称自动匹配本地可用角色卡 ID。
 */
export const parseGroupSceneTemplateJson = (
  rawJson: string,
  availableCards: ReadonlyArray<Pick<TavernCharacterCard, 'id' | 'name' | 'nickname'>>,
  hostCardId: string,
): { participantIds: string[]; matchedNames: string[]; missingNames: string[]; settings: TavernGroupChatSettings } | null => {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    const memberNames = Array.isArray(obj.memberNames)
      ? obj.memberNames.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).map((n) => n.trim())
      : [];
    const matchedIds: string[] = [hostCardId];
    const matchedNames: string[] = [];
    const missingNames: string[] = [];
    for (const name of memberNames) {
      const lower = name.toLowerCase();
      const card = availableCards.find((c) => c.name.toLowerCase() === lower || c.nickname?.toLowerCase() === lower);
      if (card) {
        if (!matchedIds.includes(card.id) && matchedIds.length < 8) {
          matchedIds.push(card.id);
        }
        matchedNames.push(card.name);
      } else {
        missingNames.push(name);
      }
    }
    return {
      participantIds: matchedIds,
      matchedNames,
      missingNames,
      settings: normalizeTavernGroupChatSettings(obj.settings),
    };
  } catch {
    return null;
  }
};
