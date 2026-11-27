import { stripThinkingArtifacts } from './tavernTextSanitizer';
import type { TavernDepthInjectedMessage } from './tavernJailbreak';

export const TAVERN_TRACKER_STORAGE_PREFIX = 'ycy_tavern_scene_tracker_v1_';

export interface TavernSceneTrackerState {
  enabled: boolean;
  autoUpdate: boolean;
  injectDepth: number;
  time: string;
  location: string;
  weather: string;
  outfit: string;
  mood: string;
  relationship: string;
  inventory: string;
  notes: string;
  updatedAt: number;
}

export const DEFAULT_TAVERN_SCENE_TRACKER: TavernSceneTrackerState = {
  enabled: false,
  autoUpdate: false,
  injectDepth: 1,
  time: '',
  location: '',
  weather: '',
  outfit: '',
  mood: '',
  relationship: '',
  inventory: '',
  notes: '',
  updatedAt: 0,
};

const safeTrackerKey = (cardId: string): string => (
  /^[a-zA-Z0-9_-]{1,160}$/.test(cardId) ? `${TAVERN_TRACKER_STORAGE_PREFIX}${cardId}` : ''
);

const cleanField = (val: unknown, maxLen = 160): string => (
  typeof val === 'string' ? val.replace(/\r\n/g, '\n').trim().slice(0, maxLen) : ''
);

export const normalizeTavernSceneTracker = (raw: unknown): TavernSceneTrackerState => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_TAVERN_SCENE_TRACKER };
  }
  const obj = raw as Record<string, unknown>;
  const depthRaw = Number(obj.injectDepth);
  return {
    enabled: obj.enabled === true,
    autoUpdate: obj.autoUpdate === true,
    injectDepth: Number.isFinite(depthRaw) ? Math.min(8, Math.max(0, Math.round(depthRaw))) : 1,
    time: cleanField(obj.time, 80),
    location: cleanField(obj.location, 120),
    weather: cleanField(obj.weather, 80),
    outfit: cleanField(obj.outfit, 200),
    mood: cleanField(obj.mood, 120),
    relationship: cleanField(obj.relationship, 140),
    inventory: cleanField(obj.inventory, 200),
    notes: cleanField(obj.notes, 300),
    updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : 0,
  };
};

export const loadTavernSceneTracker = (cardId: string): TavernSceneTrackerState => {
  const key = safeTrackerKey(cardId);
  if (!key || typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_SCENE_TRACKER };
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalizeTavernSceneTracker(JSON.parse(raw)) : { ...DEFAULT_TAVERN_SCENE_TRACKER };
  } catch {
    return { ...DEFAULT_TAVERN_SCENE_TRACKER };
  }
};

export const saveTavernSceneTracker = (
  cardId: string,
  state: Partial<TavernSceneTrackerState>,
): TavernSceneTrackerState => {
  const current = loadTavernSceneTracker(cardId);
  const next = normalizeTavernSceneTracker({
    ...current,
    ...state,
    updatedAt: Date.now(),
  });
  const key = safeTrackerKey(cardId);
  if (key && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  }
  return next;
};

export const hasTrackerContent = (state: TavernSceneTrackerState): boolean => Boolean(
  state.time
  || state.location
  || state.weather
  || state.outfit
  || state.mood
  || state.relationship
  || state.inventory
  || state.notes,
);

/**
 * ST `SillyTavern-Tracker` 深度注入块：
 * 将当前时间、地点、天气、衣着、心情、关系与随身物品以紧凑结构注入到 `@D` 深度，防止长对话状态穿帮。
 */
export const buildTrackerDepthEntry = (
  state: TavernSceneTrackerState,
  charName: string,
): TavernDepthInjectedMessage | null => {
  if (!state.enabled || !hasTrackerContent(state)) return null;
  const lines: string[] = [];
  if (state.time) lines.push(`- 时间：${state.time}`);
  if (state.location) lines.push(`- 地点：${state.location}`);
  if (state.weather) lines.push(`- 天气/氛围：${state.weather}`);
  if (state.outfit) lines.push(`- ${charName}衣着外观：${state.outfit}`);
  if (state.mood) lines.push(`- ${charName}当前情绪：${state.mood}`);
  if (state.relationship) lines.push(`- 双方关系状态：${state.relationship}`);
  if (state.inventory) lines.push(`- 关键道具/随身物：${state.inventory}`);
  if (state.notes) lines.push(`- 补充状态备忘：${state.notes}`);
  if (lines.length === 0) return null;

  return {
    id: 'tavern_scene_tracker',
    depth: state.injectDepth,
    order: 95,
    role: 'system',
    content: `[当前场景状态追踪（请保持前后一致，勿无故穿帮）]\n${lines.join('\n')}`,
  };
};

export const buildTrackerUpdatePrompt = (
  current: TavernSceneTrackerState,
  recentMessages: ReadonlyArray<{ role: string; content: string }>,
  charName: string,
  userName = '旅人',
): { systemPrompt: string; userPrompt: string } => {
  const transcript = recentMessages
    .slice(-6)
    .map((m) => `${m.role === 'user' ? userName : charName}：${String(m.content || '').slice(0, 600)}`)
    .join('\n');

  return {
    systemPrompt: [
      '你是剧情状态追踪助手（SillyTavern Tracker）。请根据最近几轮对话更新当前场景状态。',
      '严格只输出 JSON 对象：{"time":"","location":"","weather":"","outfit":"","mood":"","relationship":"","inventory":"","notes":""}。',
      '未发生变化的字段请沿用旧值，不要编造对话中完全没提过的设定，每个字段尽量简洁（30字内）。',
    ].join('\n'),
    userPrompt: [
      `角色：${charName}，玩家：${userName}`,
      `旧状态：${JSON.stringify({
        time: current.time,
        location: current.location,
        weather: current.weather,
        outfit: current.outfit,
        mood: current.mood,
        relationship: current.relationship,
        inventory: current.inventory,
        notes: current.notes,
      })}`,
      `最近剧情：\n${transcript}`,
      '请输出更新后的状态 JSON：',
    ].join('\n\n'),
  };
};

export const parseTrackerUpdateJson = (
  raw: string,
  prev: TavernSceneTrackerState,
): TavernSceneTrackerState | null => {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const cleaned = stripThinkingArtifacts(raw, false).trim();
  const candidates = [
    cleaned,
    cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim(),
    cleaned.match(/\{[\s\S]*\}/)?.[0],
  ].filter(Boolean) as string[];

  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      const obj = parsed as Record<string, unknown>;
      return normalizeTavernSceneTracker({
        ...prev,
        enabled: true,
        ...(typeof obj.time === 'string' && obj.time.trim() ? { time: obj.time } : {}),
        ...(typeof obj.location === 'string' && obj.location.trim() ? { location: obj.location } : {}),
        ...(typeof obj.weather === 'string' && obj.weather.trim() ? { weather: obj.weather } : {}),
        ...(typeof obj.outfit === 'string' && obj.outfit.trim() ? { outfit: obj.outfit } : {}),
        ...(typeof obj.mood === 'string' && obj.mood.trim() ? { mood: obj.mood } : {}),
        ...(typeof obj.relationship === 'string' && obj.relationship.trim() ? { relationship: obj.relationship } : {}),
        ...(typeof obj.inventory === 'string' && obj.inventory.trim() ? { inventory: obj.inventory } : {}),
        ...(typeof obj.notes === 'string' && obj.notes.trim() ? { notes: obj.notes } : {}),
        updatedAt: Date.now(),
      });
    } catch {}
  }
  return null;
};
