/**
 * ST `BetterSimTracker` / `CharacterStats`：
 * 按角色卡独立持久化的数值化关系与 RPG 属性进度条面板，支持模板一键初始化、历史变更回滚、@D 深度注入与 AI 自动增量同步。
 */

export const TAVERN_CHARACTER_STATS_STORAGE_KEY = 'ycy_tavern_char_stats_v1';
export const MAX_CHARACTER_STATS_PER_CARD = 12;
export const MAX_CHARACTER_STAT_HISTORY = 24;

export type TavernStatColor = 'pink' | 'emerald' | 'sky' | 'amber' | 'violet' | 'rose';

export interface TavernCharacterStatItem {
  id: string;
  name: string;
  value: number;
  min: number;
  max: number;
  color: TavernStatColor;
  note?: string;
}

export interface TavernCharacterStatLog {
  id: string;
  statId: string;
  statName: string;
  previousValue: number;
  newValue: number;
  delta: number;
  reason: string;
  timestamp: number;
}

export interface TavernCharacterStatsState {
  enabled: boolean;
  injectDepth: number;
  stats: TavernCharacterStatItem[];
  history: TavernCharacterStatLog[];
  updatedAt?: number;
}

export const DEFAULT_TAVERN_CHARACTER_STATS: TavernCharacterStatsState = {
  enabled: false,
  injectDepth: 2,
  stats: [],
  history: [],
};

export interface CharacterStatsTemplate {
  id: string;
  label: string;
  description: string;
  stats: Array<Omit<TavernCharacterStatItem, 'id'>>;
}

export const BUILT_IN_CHARACTER_STATS_TEMPLATES: readonly CharacterStatsTemplate[] = [
  {
    id: 'stats_tpl_romance',
    label: '💕 情感关系面板',
    description: '信任度、亲密度、防备心与情绪波动四维追踪',
    stats: [
      { name: '信任度', value: 40, min: 0, max: 100, color: 'emerald' },
      { name: '亲密度', value: 25, min: 0, max: 100, color: 'pink' },
      { name: '防备心', value: 60, min: 0, max: 100, color: 'amber' },
      { name: '情绪稳定', value: 75, min: 0, max: 100, color: 'sky' },
    ],
  },
  {
    id: 'stats_tpl_rpg',
    label: '⚔️ 冒险 RPG 面板',
    description: '生命 HP、魔力 MP、体力 SP 与理智 SAN 值',
    stats: [
      { name: '生命 HP', value: 100, min: 0, max: 100, color: 'rose' },
      { name: '魔力 MP', value: 60, min: 0, max: 100, color: 'sky' },
      { name: '体力 SP', value: 80, min: 0, max: 100, color: 'emerald' },
      { name: '理智 SAN', value: 90, min: 0, max: 100, color: 'violet' },
    ],
  },
  {
    id: 'stats_tpl_mystery',
    label: '🕵️ 悬疑推理面板',
    description: '线索进度、盟友信任、嫌疑值与暴露风险',
    stats: [
      { name: '线索进度', value: 10, min: 0, max: 100, color: 'sky' },
      { name: '盟友信任', value: 50, min: 0, max: 100, color: 'emerald' },
      { name: '嫌疑值', value: 20, min: 0, max: 100, color: 'amber' },
      { name: '暴露风险', value: 15, min: 0, max: 100, color: 'rose' },
    ],
  },
];

const clamp = (val: number, min: number, max: number): number => Math.min(max, Math.max(min, val));

const validColor = (c: unknown): TavernStatColor => (
  c === 'pink' || c === 'emerald' || c === 'sky' || c === 'amber' || c === 'violet' || c === 'rose'
    ? c
    : 'pink'
);

export const normalizeTavernCharacterStats = (raw: unknown): TavernCharacterStatsState => {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const injectDepth = Number.isFinite(Number(obj.injectDepth))
    ? clamp(Math.round(Number(obj.injectDepth)), 0, 8)
    : 2;
  const rawStats = Array.isArray(obj.stats) ? obj.stats : [];
  const stats: TavernCharacterStatItem[] = rawStats
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .slice(0, MAX_CHARACTER_STATS_PER_CARD)
    .map((s, idx) => {
      const min = Number.isFinite(Number(s.min)) ? Math.round(Number(s.min)) : 0;
      const rawMax = Number.isFinite(Number(s.max)) ? Math.round(Number(s.max)) : 100;
      const max = Math.max(min + 1, rawMax);
      const val = Number.isFinite(Number(s.value)) ? clamp(Math.round(Number(s.value)), min, max) : min;
      return {
        id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 60) : `stat_${idx}`,
        name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 24) : `属性 ${idx + 1}`,
        value: val,
        min,
        max,
        color: validColor(s.color),
        ...(typeof s.note === 'string' && s.note.trim() ? { note: s.note.trim().slice(0, 80) } : {}),
      };
    });

  const rawHistory = Array.isArray(obj.history) ? obj.history : [];
  const history: TavernCharacterStatLog[] = rawHistory
    .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
    .slice(0, MAX_CHARACTER_STAT_HISTORY)
    .map((h, idx) => ({
      id: typeof h.id === 'string' && h.id.trim() ? h.id.trim().slice(0, 60) : `statlog_${idx}`,
      statId: typeof h.statId === 'string' ? h.statId : '',
      statName: typeof h.statName === 'string' ? h.statName.slice(0, 24) : '属性',
      previousValue: Number.isFinite(Number(h.previousValue)) ? Math.round(Number(h.previousValue)) : 0,
      newValue: Number.isFinite(Number(h.newValue)) ? Math.round(Number(h.newValue)) : 0,
      delta: Number.isFinite(Number(h.delta)) ? Math.round(Number(h.delta)) : 0,
      reason: typeof h.reason === 'string' ? h.reason.slice(0, 80) : '',
      timestamp: Number.isFinite(Number(h.timestamp)) ? Number(h.timestamp) : Date.now(),
    }));

  return {
    enabled: obj.enabled === true,
    injectDepth,
    stats,
    history,
    ...(typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? { updatedAt: obj.updatedAt } : {}),
  };
};

type StatsMap = Record<string, TavernCharacterStatsState>;

const readStatsMap = (): StatsMap => {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(TAVERN_CHARACTER_STATS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as StatsMap) : {};
  } catch {
    return {};
  }
};

export const loadTavernCharacterStats = (cardId: string): TavernCharacterStatsState => {
  if (!cardId) return { ...DEFAULT_TAVERN_CHARACTER_STATS };
  return normalizeTavernCharacterStats(readStatsMap()[cardId]);
};

export const saveTavernCharacterStats = (
  cardId: string,
  next: TavernCharacterStatsState,
): TavernCharacterStatsState => {
  const normalized = normalizeTavernCharacterStats({ ...next, updatedAt: Date.now() });
  if (!cardId) return normalized;
  try {
    if (typeof localStorage !== 'undefined') {
      const map = readStatsMap();
      map[cardId] = normalized;
      localStorage.setItem(TAVERN_CHARACTER_STATS_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {}
  return normalized;
};

export const applyCharacterStatsTemplate = (
  current: TavernCharacterStatsState,
  templateId: string,
): TavernCharacterStatsState => {
  const tpl = BUILT_IN_CHARACTER_STATS_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return current;
  return {
    ...current,
    enabled: true,
    stats: tpl.stats.map((s, idx) => ({
      ...s,
      id: `stat_${tpl.id}_${idx}_${Date.now().toString(36)}`,
    })),
    updatedAt: Date.now(),
  };
};

export const adjustCharacterStatValue = (
  state: TavernCharacterStatsState,
  statIdOrName: string,
  delta: number,
  reason = '手动调整',
): { state: TavernCharacterStatsState; changed: boolean; summary: string } => {
  const q = statIdOrName.trim().toLowerCase();
  const idx = state.stats.findIndex((s) => s.id === statIdOrName || s.name.toLowerCase() === q || s.name.toLowerCase().includes(q));
  if (idx < 0 || !Number.isFinite(delta) || delta === 0) {
    return { state, changed: false, summary: '' };
  }
  const target = state.stats[idx];
  const nextVal = clamp(Math.round(target.value + delta), target.min, target.max);
  const actualDelta = nextVal - target.value;
  if (actualDelta === 0) {
    return { state, changed: false, summary: `${target.name} 已达边界（${target.value}/${target.max}）` };
  }
  const nextStats = state.stats.map((s, i) => (i === idx ? { ...s, value: nextVal } : s));
  const log: TavernCharacterStatLog = {
    id: `statlog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    statId: target.id,
    statName: target.name,
    previousValue: target.value,
    newValue: nextVal,
    delta: actualDelta,
    reason: reason.trim().slice(0, 80) || '状态变动',
    timestamp: Date.now(),
  };
  const sign = actualDelta > 0 ? `+${actualDelta}` : String(actualDelta);
  return {
    state: {
      ...state,
      stats: nextStats,
      history: [log, ...state.history].slice(0, MAX_CHARACTER_STAT_HISTORY),
      updatedAt: Date.now(),
    },
    changed: true,
    summary: `${target.name} ${sign}（${target.value} → ${nextVal}/${target.max}）`,
  };
};

export const rollbackCharacterStatLog = (
  state: TavernCharacterStatsState,
  logId: string,
): TavernCharacterStatsState => {
  const log = state.history.find((h) => h.id === logId);
  if (!log) return state;
  const nextStats = state.stats.map((s) => (
    s.id === log.statId ? { ...s, value: clamp(log.previousValue, s.min, s.max) } : s
  ));
  return {
    ...state,
    stats: nextStats,
    history: state.history.filter((h) => h.id !== logId),
    updatedAt: Date.now(),
  };
};

export const buildCharacterStatsDepthEntry = (
  state: TavernCharacterStatsState | null | undefined,
  charName: string,
): { id: string; depth: number; role: 'system'; order: number; content: string } | null => {
  if (!state || !state.enabled || state.stats.length === 0) return null;
  const rows = state.stats.map((s) => {
    const pct = Math.round(((s.value - s.min) / Math.max(1, s.max - s.min)) * 100);
    return `- ${s.name}：${s.value}/${s.max}（${pct}%）${s.note ? ` · ${s.note}` : ''}`;
  });
  return {
    id: 'tavern_character_stats',
    depth: clamp(state.injectDepth, 0, 8),
    role: 'system',
    order: 22,
    content: [
      `【${charName} 当前关系与数值状态面板（BetterSimTracker）】`,
      ...rows,
      '请让角色的语气、警惕度、亲近感与行动决策自然契合上述当前数值，不要在正文中机械播报百分比数字。',
    ].join('\n'),
  };
};

export const buildCharacterStatsUpdatePrompt = (
  state: TavernCharacterStatsState,
  recentMessages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>,
  charName: string,
  userName: string,
): { systemPrompt: string; userPrompt: string } => {
  const snippet = recentMessages
    .filter((m) => !m.hiddenFromAi && (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-6)
    .map((m) => `${m.role === 'user' ? userName : charName}：${m.content.trim().slice(0, 360)}`)
    .join('\n\n');
  const currentList = state.stats.map((s) => `${s.name}: ${s.value}/${s.max}`).join('；');
  return {
    systemPrompt: [
      '你是严谨的角色数值裁判。请根据最近几轮互动，评估哪些属性需要小幅增减（单次幅度建议 -15 ~ +15，无明显变化可不输出）。',
      '只输出严格 JSON 数组，不要输出任何额外文字。格式：[{"name":"属性名","delta":5,"reason":"简短原因"}]',
    ].join('\n'),
    userPrompt: `当前属性：${currentList}\n\n最近对话：\n${snippet || '（无）'}\n\n输出数值变动 JSON 数组：`,
  };
};

export const parseAndApplyCharacterStatsDeltaJson = (
  rawText: string,
  state: TavernCharacterStatsState,
): { state: TavernCharacterStatsState; changes: string[] } => {
  const cleaned = String(rawText || '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : cleaned).trim();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('[');
    const end = candidate.lastIndexOf(']');
    if (start >= 0 && end > start) {
      try { parsed = JSON.parse(candidate.slice(start, end + 1)); } catch {}
    }
  }
  const list = Array.isArray(parsed) ? parsed : [];
  let nextState = state;
  const changes: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name || '').trim();
    const delta = Number(obj.delta);
    const reason = String(obj.reason || '剧情自动结算').trim();
    if (!name || !Number.isFinite(delta) || delta === 0) continue;
    const boundedDelta = clamp(Math.round(delta), -30, 30);
    const res = adjustCharacterStatValue(nextState, name, boundedDelta, reason);
    if (res.changed) {
      nextState = res.state;
      changes.push(res.summary);
    }
  }
  return { state: nextState, changes };
};
