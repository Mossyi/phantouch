import { stripThinkingArtifacts } from './tavernTextSanitizer';
import { immersiveHistoryText } from './immersiveEnvelope';

export const TAVERN_OBJECTIVES_PREFIX = 'ycy_tavern_objectives_v1_';
export const MAX_TAVERN_OBJECTIVES = 12;

export type TavernObjectiveStatus = 'active' | 'completed' | 'failed';

export interface TavernObjectiveItem {
  id: string;
  title: string;
  detail?: string;
  status: TavernObjectiveStatus;
  createdAt: number;
  completedAt?: number;
}

export interface TavernObjectivesState {
  enabled: boolean;
  /** 每轮回复后自动由辅助模型/主模型评估是否有目标达成 */
  autoCheck: boolean;
  /** 注入深度（默认 @D1，紧贴最新对话） */
  injectDepth: number;
  items: TavernObjectiveItem[];
}

export const DEFAULT_TAVERN_OBJECTIVES_STATE: TavernObjectivesState = {
  enabled: true,
  autoCheck: true,
  injectDepth: 1,
  items: [],
};

const createObjectiveId = (): string => {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `obj_${rand}`;
};

export const normalizeTavernObjectivesState = (value: unknown): TavernObjectivesState => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_TAVERN_OBJECTIVES_STATE, items: [] };
  }
  const raw = value as Record<string, unknown>;
  const depthNum = Number(raw.injectDepth);
  const injectDepth = Number.isFinite(depthNum) ? Math.min(10, Math.max(0, Math.round(depthNum))) : 1;
  const seen = new Set<string>();
  const items: TavernObjectiveItem[] = [];
  if (Array.isArray(raw.items)) {
    for (const entry of raw.items) {
      if (items.length >= MAX_TAVERN_OBJECTIVES) break;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const obj = entry as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 140) : '';
      if (!title) continue;
      const id = typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(obj.id.trim()) && !seen.has(obj.id.trim())
        ? obj.id.trim()
        : createObjectiveId();
      seen.add(id);
      const status: TavernObjectiveStatus = obj.status === 'completed' || obj.status === 'failed' ? obj.status : 'active';
      const detail = typeof obj.detail === 'string' && obj.detail.trim() ? obj.detail.trim().slice(0, 300) : undefined;
      const createdAt = Number.isFinite(Number(obj.createdAt)) && Number(obj.createdAt) > 0 ? Math.round(Number(obj.createdAt)) : Date.now();
      const completedAt = Number.isFinite(Number(obj.completedAt)) && Number(obj.completedAt) > 0 ? Math.round(Number(obj.completedAt)) : undefined;
      items.push({
        id,
        title,
        ...(detail ? { detail } : {}),
        status,
        createdAt,
        ...(completedAt ? { completedAt } : {}),
      });
    }
  }
  return {
    enabled: raw.enabled !== false,
    autoCheck: raw.autoCheck !== false,
    injectDepth,
    items,
  };
};

export const loadTavernObjectives = (cardId: string): TavernObjectivesState => {
  if (!cardId || typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_OBJECTIVES_STATE, items: [] };
  try {
    const raw = localStorage.getItem(`${TAVERN_OBJECTIVES_PREFIX}${cardId}`);
    return raw ? normalizeTavernObjectivesState(JSON.parse(raw)) : { ...DEFAULT_TAVERN_OBJECTIVES_STATE, items: [] };
  } catch {
    return { ...DEFAULT_TAVERN_OBJECTIVES_STATE, items: [] };
  }
};

export const saveTavernObjectives = (cardId: string, state: TavernObjectivesState): TavernObjectivesState => {
  const normalized = normalizeTavernObjectivesState(state);
  if (cardId && typeof localStorage !== 'undefined') {
    try {
      if (normalized.items.length === 0) {
        localStorage.removeItem(`${TAVERN_OBJECTIVES_PREFIX}${cardId}`);
      } else {
        localStorage.setItem(`${TAVERN_OBJECTIVES_PREFIX}${cardId}`, JSON.stringify(normalized));
      }
    } catch {}
  }
  return normalized;
};

export const addTavernObjective = (
  state: TavernObjectivesState,
  title: string,
  detail?: string,
): TavernObjectivesState => {
  const cleanTitle = title.trim().slice(0, 140);
  if (!cleanTitle || state.items.length >= MAX_TAVERN_OBJECTIVES) return state;
  const nextItem: TavernObjectiveItem = {
    id: createObjectiveId(),
    title: cleanTitle,
    ...(detail?.trim() ? { detail: detail.trim().slice(0, 300) } : {}),
    status: 'active',
    createdAt: Date.now(),
  };
  return {
    ...state,
    items: [...state.items, nextItem],
  };
};

/**
 * 构造注入聊天上下文的 `@D` 剧情目标条目（对标 ST Extension-Objective）。
 */
export const buildTavernObjectivesDepthEntry = (
  state: TavernObjectivesState,
): { id: string; depth: number; role: 'system'; order: number; content: string } | null => {
  if (!state.enabled) return null;
  const active = state.items.filter((item) => item.status === 'active');
  if (active.length === 0) return null;
  const recentDone = state.items.filter((item) => item.status === 'completed').slice(-3);
  const lines: string[] = [
    '【当前剧情推进目标（导演指引）】',
    '请自然地围绕下列阶段目标推进互动与叙事节奏，不要生硬复述或点破“目标清单”本身：',
    ...active.map((item, idx) => `${idx + 1}. [进行中] ${item.title}${item.detail ? `（${item.detail}）` : ''}`),
  ];
  if (recentDone.length > 0) {
    lines.push(`已完成参考：${recentDone.map((d) => d.title).join('；')}`);
  }
  return {
    id: 'tavern_story_objectives',
    depth: state.injectDepth,
    role: 'system',
    order: 360,
    content: lines.join('\n'),
  };
};

/**
 * 构造极简后台进度判别提示词，检查本轮对话是否已明确达成了某些活跃目标。
 */
export const buildObjectiveEvaluationPrompt = (
  activeItems: readonly TavernObjectiveItem[],
  recentMessages: ReadonlyArray<{ role: string; content: string }>,
  charName: string,
): { systemPrompt: string; userPrompt: string } => {
  const transcript = recentMessages
    .slice(-4)
    .map((m) => `${m.role === 'user' ? '玩家' : charName}：${(m.role === 'assistant' ? immersiveHistoryText(m.content) : m.content).slice(0, 800)}`)
    .join('\n');
  const listText = activeItems
    .map((item) => `- id="${item.id}": ${item.title}${item.detail ? `（${item.detail}）` : ''}`)
    .join('\n');
  return {
    systemPrompt: '你是剧情目标进度裁判。只判断哪些目标在【近期对话】中已经明确达成。严格只输出 JSON：{"completedIds":["..."]}，未达成则输出 {"completedIds":[]}。不要臆测未发生的剧情。',
    userPrompt: `【活跃目标列表】\n${listText}\n\n【近期对话】\n${transcript}\n\n请返回已明确达成的目标 id JSON：`,
  };
};

export const parseObjectiveEvaluationResult = (
  raw: string,
  activeItems: readonly TavernObjectiveItem[],
): string[] => {
  const validIds = new Set(activeItems.map((i) => i.id));
  if (validIds.size === 0 || typeof raw !== 'string') return [];
  const cleaned = stripThinkingArtifacts(raw, false).trim();
  const candidates = [
    cleaned,
    cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim(),
    cleaned.match(/\{[\s\S]*\}/)?.[0],
  ].filter(Boolean) as string[];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const arr = Array.isArray(parsed?.completedIds)
        ? parsed.completedIds
        : (Array.isArray(parsed) ? parsed : null);
      if (arr) {
        const matched = arr.filter((id: unknown): id is string => typeof id === 'string' && validIds.has(id));
        return Array.from(new Set<string>(matched));
      }
    } catch {}
  }
  return [];
};

export interface TavernObjectiveBreakdownStep {
  title: string;
  detail?: string;
}

/**
 * ST `extensions/objective` AI 自动任务树拆解提示词：
 * 将一个宏大剧情总目标拆解为 3–5 个顺序递进的阶段子目标。
 */
export const buildObjectiveBreakdownPrompt = (
  bigGoal: string,
  charName: string,
  scenario?: string,
): { systemPrompt: string; userPrompt: string } => ({
  systemPrompt: [
    '你是互动小说/角色扮演的剧情导演。请把用户给出的【总目标】拆解为 3 到 5 个循序渐进、可在对话中逐步达成的阶段子目标。',
    '严格只输出 JSON：{"steps":[{"title":"阶段标题(15字内)","detail":"达成标志与引导提示(40字内)"}]}。不要输出多余解释。',
  ].join('\n'),
  userPrompt: [
    `角色：${charName}`,
    scenario ? `背景摘要：${scenario.slice(0, 320)}` : '',
    `总目标：${bigGoal.trim().slice(0, 240)}`,
    '请输出 3-5 步递进阶段任务 JSON：',
  ].filter(Boolean).join('\n'),
});

export const parseObjectiveBreakdownResult = (raw: string): TavernObjectiveBreakdownStep[] => {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const cleaned = stripThinkingArtifacts(raw, false).trim();
  const candidates = [
    cleaned,
    cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim(),
    cleaned.match(/\{[\s\S]*\}/)?.[0],
    cleaned.match(/\[[\s\S]*\]/)?.[0],
  ].filter(Boolean) as string[];

  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      const arr = Array.isArray(parsed?.steps) ? parsed.steps : (Array.isArray(parsed) ? parsed : null);
      if (!arr) continue;
      const steps: TavernObjectiveBreakdownStep[] = [];
      for (const item of arr) {
        if (steps.length >= 6) break;
        if (typeof item === 'string' && item.trim()) {
          steps.push({ title: item.trim().slice(0, 140) });
        } else if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 140) : '';
          const detail = typeof obj.detail === 'string' ? obj.detail.trim().slice(0, 240) : undefined;
          if (title) steps.push({ title, ...(detail ? { detail } : {}) });
        }
      }
      if (steps.length > 0) return steps;
    } catch {}
  }
  return [];
};

export const appendObjectiveChainSteps = (
  state: TavernObjectivesState,
  steps: readonly TavernObjectiveBreakdownStep[],
): TavernObjectivesState => {
  let next = state;
  steps.forEach((step, idx) => {
    next = addTavernObjective(next, `[第${idx + 1}步] ${step.title}`, step.detail);
  });
  return next;
};
