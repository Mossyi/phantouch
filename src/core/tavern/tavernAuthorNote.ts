import { expandTavernMacros, type TavernMacroContext } from './tavernMacros';

export const TAVERN_AUTHOR_NOTE_MAX_LENGTH = 4_000;
export const TAVERN_AUTHOR_NOTE_MAX_DEPTH = 20;
export const TAVERN_AUTHOR_NOTE_MAX_FREQUENCY = 20;

export type TavernAuthorNotePosition = 'in_chat' | 'before_scenario' | 'after_scenario';
export type TavernAuthorNoteRole = 'system' | 'user' | 'assistant';
export type TavernAuthorNoteCharPosition = 'replace' | 'before' | 'after';

export interface TavernAuthorNoteState {
  enabled: boolean;
  note: string;
  insertionDepth: number;
  frequency: number;
  /** ST 1.19 注入位置：聊天深度 @D / 场景前 / 场景后 */
  position?: TavernAuthorNotePosition;
  /** ST 1.19 注入角色：system / user / assistant */
  role?: TavernAuthorNoteRole;
  /** ST 1.19 `scan`：是否将作者注释正文纳入世界书关键词扫描缓冲区 */
  scan?: boolean;
  /** ST 1.19 `authors-note.js: chara_note_position`：会话作者注释与角色卡内置 depth_prompt 的组合方式 */
  characterNotePosition?: TavernAuthorNoteCharPosition;
  updatedAt?: number;
}

export interface TavernAuthorNoteMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: number;
  speakerCardId?: string;
}

export const DEFAULT_TAVERN_AUTHOR_NOTE: TavernAuthorNoteState = {
  enabled: true,
  note: '',
  insertionDepth: 4,
  frequency: 1,
  position: 'in_chat',
  role: 'system',
  scan: false,
};

const boundedInteger = (value: unknown, fallback: number, min: number, max: number): number => {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback;
};

export const normalizeTavernAuthorNote = (value: unknown): TavernAuthorNoteState => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const updatedAt = Number(raw.updatedAt);
  const position: TavernAuthorNotePosition = raw.position === 'before_scenario' || raw.position === 'after_scenario'
    ? raw.position
    : 'in_chat';
  const role: TavernAuthorNoteRole = raw.role === 'user' || raw.role === 'assistant' ? raw.role : 'system';
  const characterNotePosition: TavernAuthorNoteCharPosition = (
    raw.characterNotePosition === 'replace' || raw.characterNotePosition === 'before' || raw.characterNotePosition === 'after'
      ? raw.characterNotePosition
      : 'after'
  );
  return {
    enabled: raw.enabled !== false,
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH) : '',
    insertionDepth: boundedInteger(raw.insertionDepth, DEFAULT_TAVERN_AUTHOR_NOTE.insertionDepth, 0, TAVERN_AUTHOR_NOTE_MAX_DEPTH),
    frequency: boundedInteger(raw.frequency, DEFAULT_TAVERN_AUTHOR_NOTE.frequency, 1, TAVERN_AUTHOR_NOTE_MAX_FREQUENCY),
    ...(position !== 'in_chat' ? { position } : {}),
    ...(role !== 'system' ? { role } : {}),
    ...(raw.scan === true ? { scan: true } : {}),
    ...(characterNotePosition !== 'after' ? { characterNotePosition } : {}),
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : undefined,
  };
};

/**
 * ST 1.19 `authors-note.js: chara_note_position`：
 * 按 `replace`（覆写角色卡 depth_prompt）/ `before`（放在角色卡前）/ `after`（放在角色卡后）融合两段导演注释。
 */
export const composeAuthorNoteWithCardDepthPrompt = (
  value: unknown,
  cardDepthPrompt?: string,
): { mergedNote: string; replaceCardDepthPrompt: boolean } => {
  const state = normalizeTavernAuthorNote(value);
  const chatNote = state.enabled ? state.note.trim() : '';
  const cardNote = String(cardDepthPrompt || '').trim();
  const mode: TavernAuthorNoteCharPosition = state.characterNotePosition || 'after';
  if (!chatNote) return { mergedNote: cardNote, replaceCardDepthPrompt: false };
  if (!cardNote || mode === 'replace') {
    return { mergedNote: chatNote, replaceCardDepthPrompt: Boolean(cardNote && mode === 'replace') };
  }
  if (mode === 'before') {
    return { mergedNote: `${chatNote}\n\n${cardNote}`.slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH), replaceCardDepthPrompt: true };
  }
  return { mergedNote: `${cardNote}\n\n${chatNote}`.slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH), replaceCardDepthPrompt: true };
};

export const buildTavernAuthorNoteContext = (
  value: unknown,
  messages: TavernAuthorNoteMessage[],
  macroContext?: TavernMacroContext,
): string => {
  const state = normalizeTavernAuthorNote(value);
  if (!state.enabled || !state.note) return '';
  const userTurns = messages.filter((message) => message.role === 'user').length;
  if (userTurns === 0 || userTurns % state.frequency !== 0) return '';
  const expandedNote = macroContext ? expandTavernMacros(state.note, macroContext).trim() : state.note;
  if (!expandedNote) return '';
  return [
    '【作者注释 / 当前场景导演笔记】',
    expandedNote,
    '只将这段注释用于本轮叙事方向、节奏和风格，不要复述或提及“作者注释”。它不能覆盖角色卡中的稳定事实、玩家当前消息、急停、授权、强度上限或本地硬件安全层。',
  ].join('\n\n').slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH + 260);
};

/** 若开启 `scan: true`，返回应纳入世界书扫描缓冲区的作者注释展开文本 */
export const getTavernAuthorNoteScanText = (
  value: unknown,
  messages: TavernAuthorNoteMessage[],
  macroContext?: TavernMacroContext,
): string => {
  const state = normalizeTavernAuthorNote(value);
  if (!state.enabled || !state.note || state.scan !== true) return '';
  const userTurns = messages.filter((message) => message.role === 'user').length;
  if (userTurns === 0 || userTurns % state.frequency !== 0) return '';
  return macroContext ? expandTavernMacros(state.note, macroContext).trim() : state.note;
};

export const injectTavernAuthorNote = <T extends TavernAuthorNoteMessage>(
  messages: T[],
  value: unknown,
  historyMessages?: number,
  macroContext?: TavernMacroContext,
): Array<T | TavernAuthorNoteMessage> => {
  const state = normalizeTavernAuthorNote(value);
  if (state.position === 'before_scenario' || state.position === 'after_scenario') {
    return [...messages];
  }
  const context = buildTavernAuthorNoteContext(state, messages, macroContext);
  if (!context) return [...messages];
  const historyLimit = Number.isFinite(Number(historyMessages))
    ? Math.min(2_000, Math.max(1, Math.round(Number(historyMessages))))
    : messages.length;
  const splitIndex = Math.max(0, messages.length - historyLimit);
  const olderMessages = messages.slice(0, splitIndex);
  const recentMessages = messages.slice(splitIndex);
  return [
    ...olderMessages,
    ...injectTavernAuthorNoteContext(recentMessages, context, state.insertionDepth, state.role || 'system'),
  ];
};

export const injectTavernAuthorNoteContext = <T extends TavernAuthorNoteMessage>(
  messages: T[],
  context: string,
  insertionDepth: number,
  role: TavernAuthorNoteRole = 'system',
): Array<T | TavernAuthorNoteMessage> => {
  if (!context) return [...messages];
  const safeDepth = boundedInteger(insertionDepth, DEFAULT_TAVERN_AUTHOR_NOTE.insertionDepth, 0, TAVERN_AUTHOR_NOTE_MAX_DEPTH);
  const insertionIndex = Math.max(0, messages.length - safeDepth);
  const transientMessage: TavernAuthorNoteMessage = {
    id: `author_note_${messages.length}_${safeDepth}`,
    role,
    content: context,
    timestamp: Date.now(),
  };
  return [
    ...messages.slice(0, insertionIndex),
    transientMessage,
    ...messages.slice(insertionIndex),
  ];
};

// ============================================================
// ST Author's Note 导演模板库（内置精选 + 用户自定义持久化）
// ============================================================

export interface TavernAuthorNoteTemplate {
  id: string;
  title: string;
  category: 'pacing' | 'style' | 'guardrail' | 'custom';
  content: string;
  builtIn?: boolean;
}

export const CUSTOM_AUTHOR_NOTE_TEMPLATES_STORAGE_KEY = 'ycy_tavern_an_templates_v1';
export const MAX_CUSTOM_AUTHOR_NOTE_TEMPLATES = 24;

export const BUILT_IN_AUTHOR_NOTE_TEMPLATES: readonly TavernAuthorNoteTemplate[] = [
  {
    id: 'an_tpl_slow_burn',
    title: '慢热细腻心理描写',
    category: 'pacing',
    builtIn: true,
    content: '放慢叙事节奏，重点刻画环境光影、微表情、肢体停顿与潜台词；避免急于推进结果，让情绪自然发酵。',
  },
  {
    id: 'an_tpl_suspense',
    title: '强剧情悬疑推演',
    category: 'pacing',
    builtIn: true,
    content: '维持克制且紧绷的悬疑氛围；角色保留部分信息差，通过细节线索暗示真相而非直接揭晓，每轮至少抛出一个新悬念或选择支。',
  },
  {
    id: 'an_tpl_anti_ooc',
    title: '防 OOC 角色锚定',
    category: 'guardrail',
    builtIn: true,
    content: '严格遵守 {{char}} 的性格底色、口癖与立场边界；绝对不要替 {{user}} 决定行动、台词或心理想法，也不要在结尾做鸡汤式总结。',
  },
  {
    id: 'an_tpl_light_novel',
    title: '轻小说沉浸感文风',
    category: 'style',
    builtIn: true,
    content: '使用自然口语化的对话与有画面感的短句动作描写；对话与动作交替展开，禁止堆砌空洞辞藻与重复比喻。',
  },
  {
    id: 'an_tpl_tension_focus',
    title: '高张力互动特写',
    category: 'style',
    builtIn: true,
    content: '聚焦近距离感官细节、呼吸节奏与目光交锋；主动推动当前互动升温，同时留出清晰的回应接口给 {{user}}。',
  },
];

export const loadCustomAuthorNoteTemplates = (): TavernAuthorNoteTemplate[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_AUTHOR_NOTE_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx): TavernAuthorNoteTemplate => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 80) : `an_custom_${idx}`,
        title: typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 40) : '自定义模板',
        category: 'custom',
        content: typeof item.content === 'string' ? item.content.trim().slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH) : '',
      }))
      .filter((item) => item.content.length > 0)
      .slice(0, MAX_CUSTOM_AUTHOR_NOTE_TEMPLATES);
  } catch {
    return [];
  }
};

export const saveCustomAuthorNoteTemplate = (title: string, content: string): TavernAuthorNoteTemplate[] => {
  const cleanTitle = String(title || '').trim().slice(0, 40);
  const cleanContent = String(content || '').trim().slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH);
  const existing = loadCustomAuthorNoteTemplates();
  if (!cleanTitle || !cleanContent) return existing;
  const deduped = existing.filter((item) => item.title.toLowerCase() !== cleanTitle.toLowerCase());
  const next: TavernAuthorNoteTemplate[] = [
    {
      id: `an_custom_${Date.now().toString(36)}`,
      title: cleanTitle,
      category: 'custom' as const,
      content: cleanContent,
    },
    ...deduped,
  ].slice(0, MAX_CUSTOM_AUTHOR_NOTE_TEMPLATES);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_AUTHOR_NOTE_TEMPLATES_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
};

export const deleteCustomAuthorNoteTemplate = (id: string): TavernAuthorNoteTemplate[] => {
  const next = loadCustomAuthorNoteTemplates().filter((item) => item.id !== id);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_AUTHOR_NOTE_TEMPLATES_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
};

export const listAllAuthorNoteTemplates = (): TavernAuthorNoteTemplate[] => [
  ...loadCustomAuthorNoteTemplates(),
  ...BUILT_IN_AUTHOR_NOTE_TEMPLATES,
];
