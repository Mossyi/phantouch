/**
 * ST Core Story Milestones / Key Memory Polaroid Album (Wave 24)
 *
 * 定格剧情中最具纪念意义的转折瞬间与名场面，按 @D3 作为超精简“永不遗忘核心共同记忆”注入，
 * 让角色在数百楼之后依然能自然回忆起最初的雨夜、初次坦白或生死托付。
 */

export const TAVERN_MILESTONES_STORAGE_KEY = 'ycy_tavern_milestones_v1';

export interface TavernMilestoneEntry {
  id: string;
  title: string;
  summary: string;
  quoteExcerpt?: string;
  floorRef?: number;
  tag?: string;
  createdAt: number;
}

export interface TavernMilestonesState {
  enabled: boolean;
  milestones: TavernMilestoneEntry[];
  injectDepth: number;
  updatedAt: number;
}

export const createDefaultMilestonesState = (): TavernMilestonesState => ({
  enabled: true,
  milestones: [],
  injectDepth: 3,
  updatedAt: Date.now(),
});

export const addStoryMilestone = (
  state: TavernMilestonesState,
  title: string,
  summary: string,
  options?: { quoteExcerpt?: string; floorRef?: number; tag?: string },
): TavernMilestonesState => {
  const cleanTitle = String(title || '').trim().slice(0, 40);
  if (!cleanTitle) return state;
  const entry: TavernMilestoneEntry = {
    id: `ms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    summary: String(summary || '').trim().slice(0, 200) || cleanTitle,
    quoteExcerpt: options?.quoteExcerpt ? String(options.quoteExcerpt).trim().slice(0, 120) : undefined,
    floorRef: Number.isInteger(options?.floorRef) && (options!.floorRef as number) > 0 ? options!.floorRef : undefined,
    tag: options?.tag ? String(options.tag).trim().slice(0, 16) : undefined,
    createdAt: Date.now(),
  };
  return {
    ...state,
    enabled: true,
    milestones: [entry, ...state.milestones].slice(0, 40),
    updatedAt: Date.now(),
  };
};

export const buildMilestonesPromptBlock = (state: TavernMilestonesState): string => {
  if (!state.enabled || state.milestones.length === 0) return '';
  const lines = ['[Core Shared Memories & Milestones — Never Forget]'];
  for (const ms of state.milestones.slice(0, 8)) {
    const floorTag = ms.floorRef ? ` (#${ms.floorRef}楼)` : '';
    lines.push(`- 📸【${ms.title}】${floorTag}：${ms.summary}${ms.quoteExcerpt ? `（铭记台词：「${ms.quoteExcerpt}」）` : ''}`);
  }
  lines.push('以上是双方共同经历的重要记忆节点，在合适语境下可自然呼应与回望。');
  return lines.join('\n');
};

type MilestonesStorageMap = Record<string, TavernMilestonesState>;

const readAllMilestones = (): MilestonesStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_MILESTONES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernMilestones = (cardId: string): TavernMilestonesState => {
  const all = readAllMilestones();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultMilestonesState();
  return {
    ...createDefaultMilestonesState(),
    ...saved,
    milestones: Array.isArray(saved.milestones) ? saved.milestones : [],
  };
};

export const saveTavernMilestones = (cardId: string, state: TavernMilestonesState): TavernMilestonesState => {
  const next: TavernMilestonesState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllMilestones();
    all[cardId] = next;
    localStorage.setItem(TAVERN_MILESTONES_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
