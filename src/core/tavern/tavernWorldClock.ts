import { readCachedJsonRecord, writeCachedJsonRecord } from './tavernLazyStoreCache';
/**
 * ST-TimeTracker / RP-Calendar / World-Clock (Wave 21)
 *
 * 为角色扮演会话提供结构化故事世界时钟、日历模式（现代公历 / 奇幻纪元 / 天数计数）、
 * 自动时段推导（黎明~深夜）、定时事件倒计时（到期提醒），以及 @D2 系统提示词注入。
 */

export const TAVERN_WORLD_CLOCK_STORAGE_KEY = 'ycy_tavern_world_clock_v1';

export type WorldClockCalendarMode = 'gregorian' | 'fantasy' | 'day_counter';

export interface WorldClockScheduledEvent {
  id: string;
  title: string;
  /** 目标绝对分钟数（与 clock.totalMinutes 同一时间轴） */
  targetTotalMinutes: number;
  note?: string;
  completed?: boolean;
}

export interface TavernWorldClockState {
  enabled: boolean;
  calendarMode: WorldClockCalendarMode;
  eraName: string;
  /** 基准年份（gregorian 如 2026，fantasy 如 314） */
  baseYear: number;
  /** 基准月（1..12） */
  baseMonth: number;
  /** 基准日（1..30/31） */
  baseDay: number;
  /** 自基准日 00:00 起经过的总分钟数（可正可负，默认 540 = 09:00） */
  totalMinutes: number;
  /** 每次玩家发消息自动推进的分钟数（0 表示关闭自动推进） */
  autoTickMinutes: number;
  weather: string;
  season: string;
  lunarPhase: string;
  injectDepth: number;
  events: WorldClockScheduledEvent[];
  updatedAt: number;
}

export interface WorldClockDisplaySnapshot {
  dateLabel: string;
  timeLabel: string;
  dayNumber: number;
  hour: number;
  minute: number;
  periodLabel: string;
  weekdayLabel: string;
  fullLabel: string;
  dueEvents: Array<WorldClockScheduledEvent & { deltaMinutes: number; statusLabel: string }>;
  upcomingEvents: Array<WorldClockScheduledEvent & { deltaMinutes: number; statusLabel: string }>;
}

const WEEKDAYS_ZH = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export const createDefaultWorldClockState = (): TavernWorldClockState => ({
  enabled: false,
  calendarMode: 'gregorian',
  eraName: '星历',
  baseYear: 2026,
  baseMonth: 10,
  baseDay: 1,
  totalMinutes: 9 * 60, // Day 1, 09:00
  autoTickMinutes: 5,
  weather: '晴朗微风',
  season: '秋',
  lunarPhase: '',
  injectDepth: 2,
  events: [],
  updatedAt: Date.now(),
});

export const deriveDayPeriodLabel = (hour: number): string => {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 4 && h < 6) return '黎明';
  if (h >= 6 && h < 9) return '清晨';
  if (h >= 9 && h < 12) return '上午';
  if (h >= 12 && h < 14) return '正午';
  if (h >= 14 && h < 17) return '午后';
  if (h >= 17 && h < 19) return '黄昏';
  if (h >= 19 && h < 23) return '夜晚';
  return '深夜';
};

export const formatClockDelta = (deltaMinutes: number): string => {
  const abs = Math.abs(Math.round(deltaMinutes));
  const days = Math.floor(abs / 1440);
  const hours = Math.floor((abs % 1440) / 60);
  const mins = abs % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}天`);
  if (hours > 0) parts.push(`${hours}小时`);
  if (mins > 0 || parts.length === 0) parts.push(`${mins}分钟`);
  return parts.join('');
};

export const computeWorldClockSnapshot = (state: TavernWorldClockState): WorldClockDisplaySnapshot => {
  const safeMinutes = Number.isFinite(state.totalMinutes) ? Math.round(state.totalMinutes) : 540;
  const dayOffset = Math.floor(safeMinutes / 1440);
  const minuteOfDay = ((safeMinutes % 1440) + 1440) % 1440;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const dayNumber = Math.max(1, dayOffset + 1);
  const timeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const periodLabel = deriveDayPeriodLabel(hour);

  let dateLabel = '';
  let weekdayLabel = WEEKDAYS_ZH[((dayOffset % 7) + 7) % 7];

  if (state.calendarMode === 'gregorian') {
    const dt = new Date(Date.UTC(state.baseYear || 2026, Math.max(0, (state.baseMonth || 1) - 1), state.baseDay || 1));
    dt.setUTCDate(dt.getUTCDate() + dayOffset);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    const jsDay = dt.getUTCDay(); // 0=Sun
    weekdayLabel = WEEKDAYS_ZH[(jsDay + 6) % 7];
    dateLabel = `${y}-${m}-${d} (${weekdayLabel})`;
  } else if (state.calendarMode === 'fantasy') {
    // 简化 12 月 × 30 日奇幻历法
    const baseTotalDays = ((state.baseYear || 1) - 1) * 360 + ((state.baseMonth || 1) - 1) * 30 + ((state.baseDay || 1) - 1) + dayOffset;
    const clamped = Math.max(0, baseTotalDays);
    const y = Math.floor(clamped / 360) + 1;
    const m = Math.floor((clamped % 360) / 30) + 1;
    const d = (clamped % 30) + 1;
    const era = (state.eraName || '星历').trim();
    dateLabel = `${era} ${y}年${m}月${d}日`;
  } else {
    dateLabel = `第 ${dayNumber} 天`;
  }

  const activeEvents = (Array.isArray(state.events) ? state.events : []).filter((e) => !e.completed);
  const dueEvents: Array<WorldClockScheduledEvent & { deltaMinutes: number; statusLabel: string }> = [];
  const upcomingEvents: Array<WorldClockScheduledEvent & { deltaMinutes: number; statusLabel: string }> = [];

  for (const ev of activeEvents) {
    const delta = ev.targetTotalMinutes - safeMinutes;
    if (delta <= 0) {
      dueEvents.push({
        ...ev,
        deltaMinutes: delta,
        statusLabel: delta === 0 ? '正值此刻！' : `已超时 ${formatClockDelta(delta)}`,
      });
    } else {
      upcomingEvents.push({
        ...ev,
        deltaMinutes: delta,
        statusLabel: `${formatClockDelta(delta)}后`,
      });
    }
  }
  dueEvents.sort((a, b) => a.deltaMinutes - b.deltaMinutes);
  upcomingEvents.sort((a, b) => a.deltaMinutes - b.deltaMinutes);

  const extraTags = [state.season, state.weather, state.lunarPhase].map((x) => x.trim()).filter(Boolean);
  const fullLabel = `${dateLabel} ${timeLabel} · ${periodLabel}${extraTags.length ? ` · ${extraTags.join(' / ')}` : ''}`;

  return {
    dateLabel,
    timeLabel,
    dayNumber,
    hour,
    minute,
    periodLabel,
    weekdayLabel,
    fullLabel,
    dueEvents,
    upcomingEvents,
  };
};

export const advanceWorldClock = (state: TavernWorldClockState, deltaMinutes: number): TavernWorldClockState => {
  const safeBase = Number.isFinite(state.totalMinutes) ? Math.max(0, Math.round(state.totalMinutes)) : 0;
  const safeDelta = Number.isFinite(deltaMinutes) ? Math.round(deltaMinutes) : 0;
  return {
    ...state,
    totalMinutes: Math.max(0, safeBase + safeDelta),
    updatedAt: Date.now(),
  };
};

export const jumpWorldClockToNextMorning = (state: TavernWorldClockState, morningHour = 7): TavernWorldClockState => {
  const safeMinutes = Number.isFinite(state.totalMinutes) ? Math.max(0, Math.round(state.totalMinutes)) : 0;
  const safeHour = Number.isFinite(morningHour) ? Math.max(0, Math.min(23, Math.round(morningHour))) : 7;
  const currentDay = Math.floor(safeMinutes / 1440);
  const nextDayStart = (currentDay + 1) * 1440 + safeHour * 60;
  return {
    ...state,
    totalMinutes: nextDayStart,
    updatedAt: Date.now(),
  };
};

/**
 * 解析斜杠命令参数，如 `+30m`、`+2h`、`+1d`、`-1h`、`21:30`、`morning`
 */
export const applyWorldClockCommandArg = (
  state: TavernWorldClockState,
  rawArg: string,
): { next: TavernWorldClockState; summary: string } | null => {
  const arg = String(rawArg || '').trim().toLowerCase();
  if (!arg) return null;

  if (arg === 'morning' || arg === 'nextday' || arg === '次日') {
    const next = jumpWorldClockToNextMorning({ ...state, enabled: true });
    const snap = computeWorldClockSnapshot(next);
    return { next, summary: `已推进至次日清晨：${snap.fullLabel}` };
  }

  const relMatch = arg.match(/^([+-]?\d+)\s*(m|min|mins|h|hr|hrs|d|day|days|分钟|分|小时|时|天)$/);
  if (relMatch) {
    const num = Number(relMatch[1]);
    const unit = relMatch[2];
    const mult = unit.startsWith('d') || unit === '天' ? 1440 : (unit.startsWith('h') || unit === '小时' || unit === '时' ? 60 : 1);
    const delta = num * mult;
    const next = advanceWorldClock({ ...state, enabled: true }, delta);
    const snap = computeWorldClockSnapshot(next);
    return { next, summary: `时钟${delta >= 0 ? '推进' : '回退'} ${formatClockDelta(delta)} → ${snap.fullLabel}` };
  }

  const timeMatch = arg.match(/^(\d{1,2}):(\d{2})$/);
  if (timeMatch) {
    const hh = Math.max(0, Math.min(23, Number(timeMatch[1])));
    const mm = Math.max(0, Math.min(59, Number(timeMatch[2])));
    const currentDay = Math.floor(Math.max(0, Math.round(state.totalMinutes)) / 1440);
    const next: TavernWorldClockState = {
      ...state,
      enabled: true,
      totalMinutes: currentDay * 1440 + hh * 60 + mm,
      updatedAt: Date.now(),
    };
    const snap = computeWorldClockSnapshot(next);
    return { next, summary: `已设定当日时刻 → ${snap.fullLabel}` };
  }

  return null;
};

export const addWorldClockScheduledEvent = (
  state: TavernWorldClockState,
  title: string,
  offsetMinutesFromNow: number,
  note = '',
): TavernWorldClockState => {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return state;
  const safeBase = Number.isFinite(state.totalMinutes) ? Math.max(0, Math.round(state.totalMinutes)) : 0;
  const safeOffset = Number.isFinite(offsetMinutesFromNow) ? Math.round(offsetMinutesFromNow) : 0;
  const ev: WorldClockScheduledEvent = {
    id: `wcev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: cleanTitle,
    targetTotalMinutes: Math.max(0, safeBase + safeOffset),
    note: note.trim() || undefined,
    completed: false,
  };
  return {
    ...state,
    events: [...state.events, ev].slice(-30),
    updatedAt: Date.now(),
  };
};

export const buildWorldClockPromptBlock = (state: TavernWorldClockState): string => {
  if (!state.enabled) return '';
  const snap = computeWorldClockSnapshot(state);
  const lines = [
    '[World Clock & Chronology]',
    `当前故事时间：${snap.dateLabel} ${snap.timeLabel}（${snap.periodLabel}，第 ${snap.dayNumber} 天）`,
  ];
  const envParts: string[] = [];
  if (state.season.trim()) envParts.push(`季节：${state.season.trim()}`);
  if (state.weather.trim()) envParts.push(`天气：${state.weather.trim()}`);
  if (state.lunarPhase.trim()) envParts.push(`月相/天象：${state.lunarPhase.trim()}`);
  if (envParts.length) lines.push(`环境氛围：${envParts.join(' ｜ ')}`);

  if (snap.dueEvents.length > 0) {
    lines.push('【已到期定时事件 — 请在剧情中自然体现】');
    for (const ev of snap.dueEvents.slice(0, 4)) {
      lines.push(`- ⏰ ${ev.title}（${ev.statusLabel}${ev.note ? `：${ev.note}` : ''}）`);
    }
  }
  if (snap.upcomingEvents.length > 0) {
    lines.push('【即将到来的倒计时日程】');
    for (const ev of snap.upcomingEvents.slice(0, 4)) {
      lines.push(`- 🗓️ ${ev.title}（${ev.statusLabel}${ev.note ? `：${ev.note}` : ''}）`);
    }
  }
  lines.push('请严格保持光照、作息、季节天气与上述时间轴一致，避免出现违背当前时段的描写。');
  return lines.join('\n');
};

type WorldClockStorageMap = Record<string, TavernWorldClockState>;

const readAllWorldClocks = (): WorldClockStorageMap => {
  return readCachedJsonRecord(TAVERN_WORLD_CLOCK_STORAGE_KEY) as any;
};

export const loadTavernWorldClock = (cardId: string): TavernWorldClockState => {
  const all = readAllWorldClocks();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultWorldClockState();
  const base = createDefaultWorldClockState();
  return {
    ...base,
    ...saved,
    events: Array.isArray(saved.events) ? saved.events : [],
    injectDepth: Number.isFinite(saved.injectDepth) ? Math.max(0, Math.min(12, Math.round(saved.injectDepth))) : 2,
    autoTickMinutes: Number.isFinite(saved.autoTickMinutes) ? Math.max(0, Math.min(720, Math.round(saved.autoTickMinutes))) : 5,
  };
};

export const saveTavernWorldClock = (cardId: string, state: TavernWorldClockState): TavernWorldClockState => {
  const next: TavernWorldClockState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllWorldClocks();
    all[cardId] = next;
    writeCachedJsonRecord(TAVERN_WORLD_CLOCK_STORAGE_KEY, all as Record<string, unknown>);
  } catch {
    // ignore quota errors
  }
  return next;
};
