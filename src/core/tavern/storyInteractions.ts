export type StoryGameKind = 'memory' | 'timing' | 'order';
export const STORY_GAME_NAMES: Record<StoryGameKind, string> = { memory: '暗号记忆', timing: '时机挑战', order: '线索排序' };
export const STORY_SYMBOLS = ['月亮', '星星', '钥匙', '花朵'];

export interface StoryGameResult {
  id: string;
  kind: StoryGameKind;
  cue: string;
  success: boolean;
  score: number;
  errors: number;
  elapsedMs: number;
  createdAt: number;
  sourceMessageId: string;
  continuedMessageId?: string;
}
export interface StoryKeepsake {
  id: string;
  title: string;
  sourceMessageId: string;
  excerpt: string;
  createdAt: number;
}
export interface StoryPlayState { results: StoryGameResult[]; memories: StoryKeepsake[] }
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const number = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
// Match normalizeTavernMessages: imported conversations can use 200-character IDs.
const id = (value: unknown) => text(value, 200);
export const newStoryId = () => `story_${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(36).slice(2)}`}`;

export const normalizeStoryPlayState = (value: unknown): StoryPlayState => {
  const raw = value && typeof value === 'object' ? value as Partial<StoryPlayState> : {};
  const seen = new Set<string>();
  const results: StoryGameResult[] = [];
  for (const item of Array.isArray(raw.results) ? raw.results : []) {
    if (!item || !id(item.id) || seen.has(id(item.id)) || !['memory', 'timing', 'order'].includes(item.kind) || typeof item.success !== 'boolean' || !id(item.sourceMessageId)) continue;
    seen.add(id(item.id));
    results.push({ id: id(item.id), kind: item.kind, cue: text(item.cue, 240), success: item.success, score: number(item.score, 0, 100), errors: number(item.errors, 0, 99), elapsedMs: number(item.elapsedMs, 0, 3_600_000), createdAt: number(item.createdAt, 0, 9e15), sourceMessageId: id(item.sourceMessageId), ...(id(item.continuedMessageId) ? { continuedMessageId: id(item.continuedMessageId) } : {}) });
  }
  const memories: StoryKeepsake[] = [];
  seen.clear();
  for (const item of Array.isArray(raw.memories) ? raw.memories : []) {
    if (!item || !id(item.id) || seen.has(id(item.id)) || !text(item.title, 80) || !id(item.sourceMessageId) || !text(item.excerpt, 500)) continue;
    seen.add(id(item.id));
    memories.push({ id: id(item.id), title: text(item.title, 80), sourceMessageId: id(item.sourceMessageId), excerpt: text(item.excerpt, 500), createdAt: number(item.createdAt, 0, 9e15) });
  }
  return { results: results.slice(-30), memories: memories.slice(-30) };
};

/** 只保留当前分支确实存在的原文；回到继续剧情之前，可以再次使用当时的成绩。 */
export const reconcileStoryPlayState = (value: unknown, messageIds: Set<string>): StoryPlayState => {
  const state = normalizeStoryPlayState(value);
  return {
    results: state.results.filter(result => messageIds.has(result.sourceMessageId)).map(result => {
      if (!result.continuedMessageId || messageIds.has(result.continuedMessageId)) return result;
      const { continuedMessageId: _continued, ...pending } = result;
      return pending;
    }),
    memories: state.memories.filter(memory => messageIds.has(memory.sourceMessageId)),
  };
};
export const addStoryGameResult = (state: StoryPlayState, result: StoryGameResult): StoryPlayState => normalizeStoryPlayState({ ...state, results: [...state.results.filter(item => item.id !== result.id), result] });
export const markStoryGameContinued = (state: StoryPlayState, resultId: string, messageId: string): StoryPlayState => ({ ...state, results: state.results.map(item => item.id === resultId ? { ...item, continuedMessageId: messageId } : item) });
export const storyGameEventText = (result: StoryGameResult): string => [
  `【剧情互动结果：${STORY_GAME_NAMES[result.kind]}】`,
  result.cue ? `场景：${result.cue}` : '',
  `本地小游戏判定：${result.success ? '通过' : '未通过'}；得分 ${result.score}/100；失误 ${result.errors} 次；用时 ${(result.elapsedMs / 1000).toFixed(1)} 秒。`,
  '请承接当前故事，让角色根据以上实际成绩自然回应并推进剧情。保留成绩，不替玩家决定行动。',
].filter(Boolean).join('\n');

export const isStoryInteractionTurn = (history: Array<{ role: string; content: string }>): boolean => {
  const user = [...history].reverse().find(message => message.role === 'user');
  return Boolean(user && /^【剧情互动结果：(暗号记忆|时机挑战|线索排序)】/.test(user.content.trim()));
};

const PUZZLES = [
  { title: '一封雨夜邀请', clues: ['先收到写着地址的邀请函', '带着邀请函抵达车站', '检票后找到自己的座位', '所有乘客落座，列车出发'] },
  { title: '失而复得的钥匙', clues: ['发现柜台上的钥匙不见了', '查看记录，发现有人去过花园', '沿花园脚印找到一件外套', '从外套口袋取回钥匙'] },
  { title: '旧书店的委托', clues: ['店主交给你一份书目', '按书目在书架上找齐旧书', '将找到的书逐一装箱', '封好纸箱后交给来取书的人'] },
];
interface GameBase { id: string; kind: StoryGameKind; startedAt: number; errors: number; done: boolean; success: boolean }
export interface MemoryGame extends GameBase { kind: 'memory'; sequence: number[]; cursor: number; watching: boolean }
export interface TimingGame extends GameBase { kind: 'timing'; captures: number[]; target: [number, number]; readyAt: number }
export interface OrderGame extends GameBase { kind: 'order'; title: string; clues: string[]; options: number[]; order: number[] }
export type StoryGame = MemoryGame | TimingGame | OrderGame;
export type StoryGameAction = { type: 'symbol'; value: number } | { type: 'observed' | 'replay' | 'capture' | 'undo' | 'clear' | 'submit' } | { type: 'clue'; value: number };
const pick = (rng: () => number, size: number) => Math.max(0, Math.min(size - 1, Math.floor(rng() * size)));
export const createStoryGame = (kind: StoryGameKind, now: number, rng = Math.random): StoryGame => {
  const base = { id: newStoryId(), startedAt: now, errors: 0, done: false, success: false };
  if (kind === 'memory') return { ...base, kind, sequence: Array.from({ length: 5 }, () => pick(rng, 4)), cursor: 0, watching: true };
  if (kind === 'timing') {
    const lower = 35 + pick(rng, 26);
    return { ...base, kind, captures: [], target: [lower, lower + 22], readyAt: now };
  }
  const puzzle = PUZZLES[pick(rng, PUZZLES.length)];
  const options = [0, 1, 2, 3];
  for (let at = options.length - 1; at > 0; at--) { const other = pick(rng, at + 1); [options[at], options[other]] = [options[other], options[at]]; }
  if (options.every((value, at) => value === at)) options.push(options.shift()!);
  return { ...base, kind, title: puzzle.title, clues: [...puzzle.clues], options, order: [] };
};
export const storyTimingPosition = (startedAt: number, now: number): number => {
  const phase = Math.max(0, now - startedAt) % 2400 / 1200;
  return (phase <= 1 ? phase : 2 - phase) * 100;
};
export const advanceStoryGame = (state: StoryGame, action: StoryGameAction, now: number): StoryGame => {
  if (state.done) return state;
  if (state.kind === 'memory') {
    if (action.type === 'observed') return { ...state, watching: false };
    if (action.type === 'replay' && !state.watching) {
      const errors = state.errors + 1;
      return { ...state, errors, cursor: 0, watching: errors < 3, done: errors >= 3 };
    }
    if (action.type !== 'symbol' || state.watching || !Number.isInteger(action.value) || action.value < 0 || action.value > 3) return state;
    if (state.sequence[state.cursor] !== action.value) {
      const errors = state.errors + 1;
      return { ...state, errors, cursor: 0, watching: errors < 3, done: errors >= 3 };
    }
    const cursor = state.cursor + 1;
    return { ...state, cursor, success: cursor === state.sequence.length, done: cursor === state.sequence.length };
  }
  if (state.kind === 'timing') {
    if (action.type !== 'capture' || now < state.readyAt) return state;
    const position = storyTimingPosition(state.startedAt, now);
    const hit = position >= state.target[0] && position <= state.target[1];
    const captures = [...state.captures, position];
    const errors = state.errors + (hit ? 0 : 1);
    return { ...state, captures, errors, readyAt: now + 650, done: captures.length === 3, success: captures.length === 3 && errors <= 1 };
  }
  if (action.type === 'clue' && Number.isInteger(action.value) && action.value >= 0 && action.value < state.clues.length && !state.order.includes(action.value)) return { ...state, order: [...state.order, action.value] };
  if (action.type === 'undo') return { ...state, order: state.order.slice(0, -1) };
  if (action.type === 'clear') return { ...state, order: [] };
  if (action.type !== 'submit' || state.order.length !== state.clues.length) return state;
  if (state.order.every((value, at) => value === at)) return { ...state, done: true, success: true };
  const errors = state.errors + 1;
  return { ...state, errors, order: [], done: errors >= 3 };
};
export const finishStoryGame = (state: StoryGame, cue: string, sourceMessageId: string, now: number, createdAt = Date.now()): StoryGameResult | null => {
  if (!state.done || !sourceMessageId) return null;
  const score = state.kind === 'timing' ? Math.round((3 - state.errors) / 3 * 100) : Math.max(0, (state.success ? 100 : 40) - state.errors * 15);
  return normalizeStoryPlayState({ results: [{ id: state.id, kind: state.kind, cue, success: state.success, score, errors: state.errors, elapsedMs: Math.max(0, now - state.startedAt), createdAt, sourceMessageId }] }).results[0] || null;
};
