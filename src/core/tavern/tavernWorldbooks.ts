import { estimateTavernTokenCount } from './tavernMemory';
import { expandTavernMacros, type TavernMacroContext } from './tavernMacros';
import { readParsedLargeTavernValue, readParsedLargeTavernValueReadonly, writeLargeTavernValue } from './tavernLargeStorage';
import { isSuppressingSyncEcho, runWithoutSyncEcho } from './tavernSyncEvents';
import { immersiveHistoryText } from './immersiveEnvelope';
import { applyStRegexScripts, hasNestedQuantifierRisk, type SillyTavernRegexScript } from './tavernRegexScripts';

export const TAVERN_WORLDBOOK_STORAGE_KEY = 'ycy_tavern_worldbooks';
export const TAVERN_WORLDBOOKS_CHANGED_EVENT = 'ycy:tavern-worldbooks-changed';
export const MAX_TAVERN_WORLDBOOKS = 50;
export const MAX_TAVERN_WORLDBOOK_ENTRIES = 500;
export const MAX_TAVERN_WORLDBOOK_CONTEXT_LENGTH = 48_000;
export const DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET = 8_192;

export type TavernWorldbookPosition =
  | 'before_char'
  | 'after_char'
  | 'before_an'
  | 'after_an'
  | 'in_chat'
  | 'before_em'
  | 'after_em'
  | 'outlet';
export type TavernWorldbookSelectiveLogic = 'and_any' | 'and_all' | 'not_any' | 'not_all';
export type TavernWorldbookRole = 'system' | 'user' | 'assistant';
export type TavernWorldbookTrigger = 'normal' | 'continue' | 'regenerate' | 'swipe' | 'impersonate' | 'quiet';

export interface TavernWorldbookCharacterFilter {
  isExclude?: boolean;
  /** ST 1.20 `one_of`（或旧版 `names`）：任一命中 */
  names?: string[];
  tags?: string[];
  /** ST 1.20 `required`：必须全部命中（AND 语义） */
  requiredNames?: string[];
  requiredTags?: string[];
  /** ST 1.20 `excluded`：显式排除（NOT 语义，可与 one_of / required 同时使用） */
  excludedNames?: string[];
  excludedTags?: string[];
}

export interface TavernWorldbookPersonaFilter {
  isExclude?: boolean;
  /** ST 1.20 `one_of`：任一命中当前玩家人设名/ID */
  names?: string[];
  /** ST 1.20 `required`：必须命中当前玩家人设 */
  requiredNames?: string[];
  /** ST 1.20 `excluded`：命中任一则排除 */
  excludedNames?: string[];
}

export interface TavernWorldbookScanData {
  personaDescription?: string;
  /** ST 1.20 当前生效的玩家人设名（供 personaFilter 匹配） */
  personaName?: string;
  /** ST 1.20 当前生效的玩家人设 ID */
  personaId?: string;
  /** ST 1.20 当前激活的全部玩家人设名列表（多马甲共存时完整参与匹配） */
  personaNames?: string[];
  characterDescription?: string;
  characterPersonality?: string;
  characterDepthPrompt?: string;
  scenario?: string;
  creatorNotes?: string;
  characterName?: string;
  characterTags?: string[];
  trigger?: TavernWorldbookTrigger;
  /** CCv3 `@@is_greeting N` 当前使用的开场白索引（0=首条开场白，1+=备用开场白） */
  greetingIndex?: number;
}

export interface TavernWorldbookDroppedMatch {
  bookId: string;
  bookName: string;
  entryId?: string;
  entryName: string;
  reason: 'token_budget' | 'total_limit';
}

export interface TavernWorldbookEntry {
  id: string;
  name: string;
  keywords: string[];
  secondaryKeywords: string[];
  content: string;
  enabled: boolean;
  /** SillyTavern 蓝灯常驻条目：为 true 时无需命中关键词每轮自动注入 */
  constant?: boolean;
  priority: number;
  /** ST 1.19 显式排序权重 Order（供批量重排与导入导出对齐） */
  order?: number;
  /** ST 三态大小写开关：null = 跟随全局，true = 强制区分，false = 强制不区分 */
  caseSensitive: boolean | null;
  /** 注入位置：角色卡前 / 角色卡后 / AN前后 / 聊天历史深度 @D / 范例前后 / Outlet 宏插槽 */
  position?: TavernWorldbookPosition;
  /** 仅当 position === 'outlet' 时生效，对应 ST 1.19 `{{outlet::name}}` */
  outletName?: string;
  /** 仅当 position === 'in_chat' 时生效（0..20） */
  depth?: number;
  /** 仅当 position === 'in_chat' 时生效 */
  role?: TavernWorldbookRole;
  /** 次关键词逻辑（对齐 SillyTavern selectiveLogic） */
  selectiveLogic?: TavernWorldbookSelectiveLogic;
  /** ST 三态整词匹配：null/undefined = 跟随全局，true = 强制开启，false = 强制关闭 */
  matchWholeWords?: boolean | null;
  /** 关键词启用正则匹配（支持 `/pattern/flags`） */
  useRegex?: boolean;
  /** 概率触发（0-100，默认 100） */
  probability?: number;
  /** ST 独立概率开关（false 时暂时忽略概率但无损保留原百分比值） */
  useProbability?: boolean;
  /** 粘性回合数：命中后持续生效 N 轮 */
  sticky?: number;
  /** 冷却回合数：结束后冷却 N 轮不再触发 */
  cooldown?: number;
  /** 延迟消息数：对话达到 N 条消息后才允许触发 */
  delay?: number;
  /** 排除递归扫描（不会被其他条目正文递归触发） */
  excludeRecursion?: boolean;
  /** 阻止进一步递归（本条目正文不再级联触发其他条目，对应 ST prevent_recursion） */
  preventRecursion?: boolean;
  /** 延迟到递归轮次触发（true = 第1层递归，或 1..3 指定层级） */
  delayUntilRecursion?: boolean | number;
  /** 单条目独立扫描深度（1..40），覆盖世界书全局 scanDepth */
  scanDepth?: number;
  /** ST 1.19 互斥分组（逗号分隔，同组内每轮仅命中 1 条） */
  group?: string;
  groupOverride?: boolean;
  groupWeight?: number;
  /** ST 三态互斥分组关键词打分：null/undefined = 跟随全局，true = 强制启用，false = 强制关闭 */
  useGroupScoring?: boolean | null;
  /** ST 1.19 忽略单书 Token 预算（核心设定/状态栏规则永不被挤掉） */
  ignoreBudget?: boolean;
  /** ST 1.19 触发场景白名单 */
  triggers?: TavernWorldbookTrigger[];
  /** ST 1.19/1.20 条目级角色过滤（支持三态 one_of / required / excluded） */
  characterFilter?: TavernWorldbookCharacterFilter;
  /** ST 1.20 条目级玩家人设过滤（支持三态 one_of / required / excluded） */
  personaFilter?: TavernWorldbookPersonaFilter;
  /** ST 1.19 扩展扫描源开关 */
  matchPersonaDescription?: boolean;
  matchCharacterDescription?: boolean;
  matchCharacterPersonality?: boolean;
  matchCharacterDepthPrompt?: boolean;
  matchScenario?: boolean;
  matchCreatorNotes?: boolean;
  /** CCv3 装饰器（@@activate / @@dont_activate） */
  decorators?: string[];
  /** ST 1.19 向量语义激活（无需字面关键词，语义相似度达标即触发） */
  vectorized?: boolean;
  /** ST 1.19 自动化脚本触发 ID */
  automationId?: string;
}

export type TavernWorldbookInsertionStrategy = 'even' | 'character_first' | 'global_first';

export interface TavernWorldbook {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  /** 绑定的角色卡 ID 列表；为空或未设置表示全局生效 */
  boundCardIds?: string[];
  /** 是否允许递归扫描（A 条目触发后其正文继续触发 B 条目，最多 3 层） */
  recursiveScan?: boolean;
  scanDepth: number;
  tokenBudget: number;
  /** ST 1.19 最小激活条目数（不足时自动加深扫描直至 minActivationsDepthMax） */
  minActivations?: number;
  minActivationsDepthMax?: number;
  /** ST 1.19 插入优先策略（均衡 / 角色书优先 / 全局书优先） */
  insertionStrategy?: TavernWorldbookInsertionStrategy;
  entries: TavernWorldbookEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface TavernWorldbookMatch {
  bookId: string;
  bookName: string;
  entry: TavernWorldbookEntry;
  /** 触发来源（常驻 / 关键词 / 向量语义 / 粘性续期 / 兜底） */
  triggerSource?: 'constant' | 'keyword' | 'vector' | 'sticky' | 'fallback';
}

export interface TavernWorldbookDepthEntry {
  id: string;
  depth: number;
  role: TavernWorldbookRole;
  order: number;
  content: string;
}

export interface TavernWorldbookMatchOptions {
  cardId?: string;
  /** Wave 51: 群聊中其他非静音参演成员的角色卡 ID（自动纳入各自绑定的世界书） */
  participantCardIds?: string[];
  /** ST 1.19 `chat_metadata.world_info`：当前会话独立绑定的世界书 ID 列表 */
  chatBoundWorldbookIds?: string[];
  /** ST 1.19 `persona.lorebook`：当前玩家人设绑定的世界书 ID 列表 */
  personaBoundWorldbookIds?: string[];
  /** ST 1.19 全局最小激活条目数与最大兜底深度 */
  minActivations?: number;
  minActivationsDepthMax?: number;
  /** ST 1.19 插入策略 */
  insertionStrategy?: TavernWorldbookInsertionStrategy;
  /** ST 1.19 `world_info_max_recursion_steps`：递归扫描最大层数（1..5，默认 3） */
  maxRecursionSteps?: number;
  /** ST 1.19 `world_info_case_sensitive`：全局默认区分大小写 */
  defaultCaseSensitive?: boolean;
  /** ST 1.19 `world_info_match_whole_words`：全局默认整词匹配 */
  defaultMatchWholeWords?: boolean;
  /** Wave 43: ST `world_info_recursive` 全局默认开启递归扫描 */
  defaultRecursiveScan?: boolean;
  /** Wave 60: ST `world_info_use_group_scoring` 全局默认启用互斥分组关键词打分 */
  defaultUseGroupScoring?: boolean;
  /** Wave 60: ST `prioritize_inclusion` 优先按互斥分组顺序/得分保护命中条目 */
  prioritizeInclusion?: boolean;
  /** 外部真实向量检索命中的条目键（`${bookId}::${entryId}`） */
  vectorMatchedEntryKeys?: Set<string>;
  /** 向量语义激活阈值（默认 0.20） */
  vectorThreshold?: number;
  /** 固定随机数源（用于确定性单元测试） */
  rng?: () => number;
  /** 当前会话唯一键（用于粘性 sticky 与冷却 cooldown 计数） */
  sessionKey?: string;
  /** 是否更新 sticky/cooldown 运行状态（预览试跑时设为 false） */
  commitTimingState?: boolean;
  /** 可选宏上下文（用于展开关键词中的 {{user}} / {{char}}） */
  macroContext?: TavernMacroContext;
  /** ST 1.19 扩展扫描数据（玩家人设、角色描述/性格/场景/注释、角色过滤、触发场景） */
  scanData?: TavernWorldbookScanData;
  /** ST 1.19 WORLD_INFO (placement=5) 正则脚本列表 */
  worldInfoRegexScripts?: SillyTavernRegexScript[];
  /** ST 1.19 `world_info_include_names`：扫描消息时连带说话人名称（如 `清寒: ...`） */
  includeNames?: boolean;
  /** ST 1.19 额外纳入扫描缓冲区的文本（例如 Author's Note `scan: true` 或 `/inject scan=true`） */
  extraScanTexts?: string[];
  /** ST 1.19 动态百分比预算上限（如 contextPercent=25 表示不超过上下文窗口的 25%） */
  contextPercent?: number;
  contextWindowTokens?: number;
  /** ST 1.19 `world_info_budget_cap`：跨全部世界书合计的总 Token 预算封顶（0 或未设置表示不额外封顶） */
  globalTokenCap?: number;
  /** ST 1.19 预设 `wi_format` 包装模板（含 `{0}` 占位符，如 `[World Info:\n{0}]`） */
  wiFormat?: string;
  /** Wave 59: 允许 `wiFormat` 同步包裹 `@D` (`in_chat`) 与 `outlet` 词条（默认 false 保持 ST 默认仅包裹常规槽位） */
  wiFormatWrapAll?: boolean;
}

interface EntryTimingState {
  stickyUntilTurn?: number;
  cooldownUntilTurn?: number;
  activatedAtTurn?: number;
}

const WORLDBOOK_TIMING_STORAGE_KEY = 'ycy_tavern_wi_timing_v1';
const MAX_PERSISTED_TIMING_SESSIONS = 60;
const runtimeTimingStore = new Map<string, Map<string, EntryTimingState>>();
let timingHydrated = false;

const hydrateTimingStoreOnce = () => {
  if (timingHydrated) return;
  timingHydrated = true;
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(WORLDBOOK_TIMING_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    for (const [sessKey, entriesObj] of Object.entries(parsed as Record<string, unknown>).slice(-MAX_PERSISTED_TIMING_SESSIONS)) {
      if (!entriesObj || typeof entriesObj !== 'object' || Array.isArray(entriesObj)) continue;
      const map = new Map<string, EntryTimingState>();
      for (const [entryKey, val] of Object.entries(entriesObj as Record<string, unknown>)) {
        if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
        const v = val as Record<string, unknown>;
        const stickyUntilTurn = Number.isInteger(v.stickyUntilTurn) ? Number(v.stickyUntilTurn) : undefined;
        const cooldownUntilTurn = Number.isInteger(v.cooldownUntilTurn) ? Number(v.cooldownUntilTurn) : undefined;
        const activatedAtTurn = Number.isInteger(v.activatedAtTurn) ? Number(v.activatedAtTurn) : undefined;
        if (stickyUntilTurn !== undefined || cooldownUntilTurn !== undefined) {
          map.set(entryKey, {
            ...(stickyUntilTurn !== undefined ? { stickyUntilTurn } : {}),
            ...(cooldownUntilTurn !== undefined ? { cooldownUntilTurn } : {}),
            ...(activatedAtTurn !== undefined ? { activatedAtTurn } : {}),
          });
        }
      }
      if (map.size > 0) runtimeTimingStore.set(sessKey, map);
    }
  } catch {}
};

const persistTimingStore = () => {
  if (typeof localStorage === 'undefined') return;
  try {
    while (runtimeTimingStore.size > MAX_PERSISTED_TIMING_SESSIONS) {
      const oldest = runtimeTimingStore.keys().next().value;
      if (oldest !== undefined) runtimeTimingStore.delete(oldest);
      else break;
    }
    const serialized: Record<string, Record<string, EntryTimingState>> = {};
    for (const [sessKey, map] of runtimeTimingStore.entries()) {
      if (map.size > 0) serialized[sessKey] = Object.fromEntries(map.entries());
    }
    localStorage.setItem(WORLDBOOK_TIMING_STORAGE_KEY, JSON.stringify(serialized));
  } catch {}
};

export const resetWorldbookTimingState = (sessionKey?: string) => {
  hydrateTimingStoreOnce();
  if (sessionKey) runtimeTimingStore.delete(sessionKey);
  else runtimeTimingStore.clear();
  persistTimingStore();
};

export type TavernWorldbookTimedEffectType = 'sticky' | 'cooldown' | 'delay';

export interface TavernWorldbookTimedEffectStatus {
  key: string;
  bookId: string;
  bookName: string;
  entryId: string;
  entryName: string;
  effect: TavernWorldbookTimedEffectType;
  remainingTurns: number;
  untilTurn: number;
}

/**
 * ST 1.19.1 `world-info.js: WorldInfoTimedEffects` 运行时时序状态检视器：
 * 列出当前会话所有正处于粘性生效（sticky）、冷却锁定（cooldown）或楼层延迟未解锁（delay）的世界书词条。
 */
export const inspectWorldbookTimedEffects = (
  sessionKey: string,
  turnCount: number,
  messageCount: number,
  books: readonly TavernWorldbook[],
): TavernWorldbookTimedEffectStatus[] => {
  hydrateTimingStoreOnce();
  const sessionStates = runtimeTimingStore.get(sessionKey);
  const results: TavernWorldbookTimedEffectStatus[] = [];

  for (const book of books) {
    if (!book.enabled) continue;
    for (const entry of book.entries) {
      if (!entry.enabled) continue;
      const key = `${book.id}::${entry.id}`;
      const state = sessionStates?.get(key);
      if (state) {
        const isStale = state.activatedAtTurn !== undefined && state.activatedAtTurn > turnCount;
        if (!isStale) {
          if (state.stickyUntilTurn !== undefined && turnCount <= state.stickyUntilTurn) {
            results.push({
              key,
              bookId: book.id,
              bookName: book.name,
              entryId: entry.id,
              entryName: entry.name || entry.keywords[0] || entry.id,
              effect: 'sticky',
              remainingTurns: Math.max(1, state.stickyUntilTurn - turnCount + 1),
              untilTurn: state.stickyUntilTurn,
            });
            continue;
          }
          if (state.cooldownUntilTurn !== undefined && turnCount <= state.cooldownUntilTurn) {
            results.push({
              key,
              bookId: book.id,
              bookName: book.name,
              entryId: entry.id,
              entryName: entry.name || entry.keywords[0] || entry.id,
              effect: 'cooldown',
              remainingTurns: Math.max(1, state.cooldownUntilTurn - turnCount + 1),
              untilTurn: state.cooldownUntilTurn,
            });
            continue;
          }
        }
      }
      if (entry.delay && entry.delay > 0 && messageCount < entry.delay) {
        results.push({
          key,
          bookId: book.id,
          bookName: book.name,
          entryId: entry.id,
          entryName: entry.name || entry.keywords[0] || entry.id,
          effect: 'delay',
          remainingTurns: entry.delay - messageCount,
          untilTurn: entry.delay,
        });
      }
    }
  }
  return results;
};

export const clearSingleWorldbookTimedEffect = (
  sessionKey: string,
  bookId: string,
  entryId: string,
): boolean => {
  hydrateTimingStoreOnce();
  const sessionStates = runtimeTimingStore.get(sessionKey);
  if (!sessionStates) return false;
  const key = `${bookId}::${entryId}`;
  const deleted = sessionStates.delete(key);
  if (deleted) {
    if (sessionStates.size === 0) runtimeTimingStore.delete(sessionKey);
    persistTimingStore();
  }
  return deleted;
};

const findTimedWorldbookEntryByQuery = (
  books: readonly TavernWorldbook[],
  query: string,
): { book: TavernWorldbook; entry: TavernWorldbookEntry } | null => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  for (const book of books) {
    for (const entry of book.entries) {
      if (
        entry.id.toLowerCase() === q
        || (entry.name && entry.name.toLowerCase().includes(q))
        || entry.keywords.some((k) => k.toLowerCase() === q)
      ) {
        return { book, entry };
      }
    }
  }
  return null;
};

export const getWorldbookTimedEffectTurns = (
  sessionKey: string,
  entryQuery: string,
  effect: TavernWorldbookTimedEffectType,
  turnCount: number,
  messageCount: number,
  books: readonly TavernWorldbook[],
): { found: boolean; entryName?: string; remainingTurns: number } => {
  const hit = findTimedWorldbookEntryByQuery(books, entryQuery);
  if (!hit) return { found: false, remainingTurns: 0 };
  hydrateTimingStoreOnce();
  const key = `${hit.book.id}::${hit.entry.id}`;
  const state = runtimeTimingStore.get(sessionKey)?.get(key);
  const name = hit.entry.name || hit.entry.keywords[0] || hit.entry.id;
  if (effect === 'delay') {
    const rem = hit.entry.delay && messageCount < hit.entry.delay ? hit.entry.delay - messageCount : 0;
    return { found: true, entryName: name, remainingTurns: rem };
  }
  if (!state || (state.activatedAtTurn !== undefined && state.activatedAtTurn > turnCount)) {
    return { found: true, entryName: name, remainingTurns: 0 };
  }
  if (effect === 'sticky') {
    const rem = state.stickyUntilTurn !== undefined && turnCount <= state.stickyUntilTurn
      ? state.stickyUntilTurn - turnCount + 1
      : 0;
    return { found: true, entryName: name, remainingTurns: rem };
  }
  const rem = state.cooldownUntilTurn !== undefined && turnCount <= state.cooldownUntilTurn
    ? state.cooldownUntilTurn - turnCount + 1
    : 0;
  return { found: true, entryName: name, remainingTurns: rem };
};

export const setWorldbookTimedEffectTurns = (
  sessionKey: string,
  entryQuery: string,
  effect: 'sticky' | 'cooldown',
  turns: number,
  turnCount: number,
  books: readonly TavernWorldbook[],
): { ok: boolean; entryName?: string; remainingTurns: number } => {
  const hit = findTimedWorldbookEntryByQuery(books, entryQuery);
  if (!hit) return { ok: false, remainingTurns: 0 };
  hydrateTimingStoreOnce();
  const key = `${hit.book.id}::${hit.entry.id}`;
  const safeTurns = Math.max(0, Math.min(200, Math.round(Number(turns) || 0)));
  let sessionStates = runtimeTimingStore.get(sessionKey);
  if (!sessionStates) {
    sessionStates = new Map<string, EntryTimingState>();
    runtimeTimingStore.set(sessionKey, sessionStates);
  }
  const prev = sessionStates.get(key) || { activatedAtTurn: turnCount };
  const next: EntryTimingState = { ...prev, activatedAtTurn: turnCount };
  if (effect === 'sticky') {
    if (safeTurns <= 0) delete next.stickyUntilTurn;
    else next.stickyUntilTurn = turnCount + safeTurns - 1;
  } else {
    if (safeTurns <= 0) delete next.cooldownUntilTurn;
    else next.cooldownUntilTurn = turnCount + safeTurns - 1;
  }
  if (next.stickyUntilTurn === undefined && next.cooldownUntilTurn === undefined) {
    sessionStates.delete(key);
  } else {
    sessionStates.set(key, next);
  }
  persistTimingStore();
  return { ok: true, entryName: hit.entry.name || hit.entry.keywords[0] || hit.entry.id, remainingTurns: safeTurns };
};

const cleanText = (value: unknown, maxLength: number): string => (
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
);

const clampInteger = (value: unknown, minimum: number, maximum: number, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, Math.round(parsed))) : fallback;
};

const safeId = (value: unknown, fallback: string): string => {
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(Math.trunc(value)) : value;
  const id = cleanText(raw, 160);
  return /^[a-zA-Z0-9_-]{1,160}$/.test(id) ? id : fallback;
};

const REGEX_KEYWORD_RE = /^\s*\/[\s\S]+\/[gimsuydv]{0,8}\s*$/;

const splitKeywordToken = (item: string): string[] => {
  const trimmed = item.trim();
  if (!trimmed) return [];
  // 正则关键词（如 /sword{1,3}/i 或 /a,b/）不得按逗号/分号切碎
  if (REGEX_KEYWORD_RE.test(trimmed)) return [trimmed];
  return trimmed.split(/[,，;；\n]+/);
};

const uniqueStrings = (value: unknown, maximum = 40): string[] => {
  const source = Array.isArray(value)
    ? value.flatMap((item) => (typeof item === 'string' ? splitKeywordToken(item) : []))
    : typeof value === 'string' ? splitKeywordToken(value) : [];
  return [...new Set(source
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 160))
    .filter(Boolean))].slice(0, maximum);
};

const createId = (prefix: string): string => {
  const suffix = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${suffix}`.slice(0, 160);
};

const mapPositionValue = (candidate: unknown): TavernWorldbookPosition | null => {
  if (candidate === 'before_char' || candidate === 0 || candidate === '0') return 'before_char';
  if (candidate === 'after_char' || candidate === 1 || candidate === '1') return 'after_char';
  if (candidate === 'before_an' || candidate === 'an_top' || candidate === 2 || candidate === '2') return 'before_an';
  if (candidate === 'after_an' || candidate === 'an_bottom' || candidate === 3 || candidate === '3') return 'after_an';
  if (candidate === 'in_chat' || candidate === 'at_depth' || candidate === 4 || candidate === '4') return 'in_chat';
  if (candidate === 'before_em' || candidate === 'em_top' || candidate === 5 || candidate === '5') return 'before_em';
  if (candidate === 'after_em' || candidate === 'em_bottom' || candidate === 6 || candidate === '6') return 'after_em';
  if (candidate === 'outlet' || candidate === 7 || candidate === '7') return 'outlet';
  return null;
};

const VALID_WB_TRIGGERS = new Set<TavernWorldbookTrigger>(['normal', 'continue', 'regenerate', 'swipe', 'impersonate', 'quiet']);

const parseWorldbookTriggers = (value: unknown): TavernWorldbookTrigger[] | undefined => {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const out: TavernWorldbookTrigger[] = [];
  for (const item of value) {
    const raw = String(item || '').trim().toLowerCase();
    const mapped = raw === 'swipe' ? 'regenerate' : raw;
    if (VALID_WB_TRIGGERS.has(mapped as TavernWorldbookTrigger) && !out.includes(mapped as TavernWorldbookTrigger)) {
      out.push(mapped as TavernWorldbookTrigger);
    }
  }
  return out.length > 0 ? out : undefined;
};

const parseCharacterFilter = (value: unknown): TavernWorldbookCharacterFilter | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  // 兼容 ST 1.20 PR #5666 统一三态结构 { one_of, required, excluded } 与旧版 { isExclude, names, tags }
  const oneOfObj = raw.one_of && typeof raw.one_of === 'object' && !Array.isArray(raw.one_of) ? raw.one_of as Record<string, unknown> : null;
  const reqObj = raw.required && typeof raw.required === 'object' && !Array.isArray(raw.required) ? raw.required as Record<string, unknown> : null;
  const excObj = raw.excluded && typeof raw.excluded === 'object' && !Array.isArray(raw.excluded) ? raw.excluded as Record<string, unknown> : null;
  const names = uniqueStrings(raw.names ?? oneOfObj?.names ?? oneOfObj?.characters, 40);
  const tags = uniqueStrings(raw.tags ?? oneOfObj?.tags, 40);
  const requiredNames = uniqueStrings(raw.requiredNames ?? reqObj?.names ?? reqObj?.characters, 40);
  const requiredTags = uniqueStrings(raw.requiredTags ?? reqObj?.tags, 40);
  const excludedNames = uniqueStrings(raw.excludedNames ?? excObj?.names ?? excObj?.characters, 40);
  const excludedTags = uniqueStrings(raw.excludedTags ?? excObj?.tags, 40);
  if (
    names.length === 0
    && tags.length === 0
    && requiredNames.length === 0
    && requiredTags.length === 0
    && excludedNames.length === 0
    && excludedTags.length === 0
  ) {
    return undefined;
  }
  return {
    ...(raw.isExclude === true ? { isExclude: true } : {}),
    ...(names.length > 0 ? { names } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(requiredNames.length > 0 ? { requiredNames } : {}),
    ...(requiredTags.length > 0 ? { requiredTags } : {}),
    ...(excludedNames.length > 0 ? { excludedNames } : {}),
    ...(excludedTags.length > 0 ? { excludedTags } : {}),
  };
};

const parsePersonaFilter = (value: unknown): TavernWorldbookPersonaFilter | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const oneOf = Array.isArray(raw.one_of) ? raw.one_of : (raw.one_of && typeof raw.one_of === 'object' ? (raw.one_of as Record<string, unknown>).names ?? (raw.one_of as Record<string, unknown>).personas : undefined);
  const req = Array.isArray(raw.required) ? raw.required : (raw.required && typeof raw.required === 'object' ? (raw.required as Record<string, unknown>).names ?? (raw.required as Record<string, unknown>).personas : undefined);
  const exc = Array.isArray(raw.excluded) ? raw.excluded : (raw.excluded && typeof raw.excluded === 'object' ? (raw.excluded as Record<string, unknown>).names ?? (raw.excluded as Record<string, unknown>).personas : undefined);
  const names = uniqueStrings(raw.names ?? raw.personas ?? oneOf, 40);
  const requiredNames = uniqueStrings(raw.requiredNames ?? req, 40);
  const excludedNames = uniqueStrings(raw.excludedNames ?? exc, 40);
  if (names.length === 0 && requiredNames.length === 0 && excludedNames.length === 0) return undefined;
  return {
    ...(raw.isExclude === true ? { isExclude: true } : {}),
    ...(names.length > 0 ? { names } : {}),
    ...(requiredNames.length > 0 ? { requiredNames } : {}),
    ...(excludedNames.length > 0 ? { excludedNames } : {}),
  };
};

const parseTriStateBoolean = (...candidates: unknown[]): boolean | null => {
  for (const candidate of candidates) {
    if (candidate === true) return true;
    if (candidate === false) return false;
  }
  return null;
};

export interface ParsedWorldbookDecorators {
  decorators: string[];
  body: string;
  forceActivate: boolean;
  dontActivate: boolean;
  depth?: number;
  role?: TavernWorldbookRole;
  scanDepth?: number;
  activateOnlyAfter?: number;
  activateOnlyEvery?: number;
  keepActivateAfterMatch?: boolean;
  dontActivateAfterMatch?: boolean;
  reverseDepth?: number;
  isGreeting?: number;
  useRegexOverride?: boolean;
  caseSensitiveOverride?: boolean;
  matchWholeWordsOverride?: boolean;
  position?: TavernWorldbookPosition;
  additionalKeys: string[];
  excludeKeys: string[];
  ignoreOnMaxContext: boolean;
  fallback: boolean;
}

const KNOWN_DECORATOR_LINE_RE = /^@@@(activate|dont_activate|depth|reverse_depth|role|scan_depth|activate_only_after|activate_only_every|keep_activate_after_match|dont_activate_after_match|is_greeting|position|inject_at|use_regex|case_sensitive|match_whole_words|additional_keys|exclude_keys|ignore_on_max_context|fallback)(?:\s+(.*))?$|^@@(activate|dont_activate|depth|reverse_depth|role|scan_depth|activate_only_after|activate_only_every|keep_activate_after_match|dont_activate_after_match|is_greeting|position|inject_at|use_regex|case_sensitive|match_whole_words|additional_keys|exclude_keys|ignore_on_max_context|fallback)(?:\s+(.*))?$/i;
const ANY_DECORATOR_LINE_RE = /^@@@[a-zA-Z0-9_-]+(?:\s+.*)?$|^@@[a-zA-Z0-9_-]+(?:\s+.*)?$/;

export const parseWorldbookDecorators = (
  rawContent: string,
  explicitDecorators?: unknown,
): ParsedWorldbookDecorators => {
  const found: string[] = [];
  const rawEntries: Array<{ name: string; arg: string; isFallbackAt: boolean }> = [];
  let lastPrimaryMatched = true;

  const pushDecorator = (line: string): boolean => {
    const trimmed = line.trim();
    const isTriple = trimmed.startsWith('@@@');
    const m = trimmed.match(KNOWN_DECORATOR_LINE_RE);
    if (m) {
      const name = (m[1] || m[3] || '').toLowerCase();
      const arg = (m[2] ?? m[4] ?? '').trim();
      const prefix = isTriple ? '@@@' : '@@';
      const token = arg ? `${prefix}${name} ${arg}` : `${prefix}${name}`;
      if (!found.includes(token.slice(0, 120))) found.push(token.slice(0, 120));
      if (!isTriple) {
        rawEntries.push({ name, arg, isFallbackAt: false });
        lastPrimaryMatched = true;
      } else if (!lastPrimaryMatched) {
        // CCv3 `@@@` 仅在前一条 `@@` 装饰器未被宿主识别时作为回退执行
        rawEntries.push({ name, arg, isFallbackAt: true });
        lastPrimaryMatched = true;
      }
      return true;
    }
    if (ANY_DECORATOR_LINE_RE.test(trimmed)) {
      // CCv3 规范：所有未知 `@@` / `@@@` 装饰器行都必须剥离，禁止泄露进 LLM 提示词或阻断下方装饰器
      if (!isTriple) lastPrimaryMatched = false;
      const clean = trimmed.slice(0, 120);
      if (!found.includes(clean)) found.push(clean);
      return true;
    }
    return false;
  };

  if (Array.isArray(explicitDecorators)) {
    for (const d of explicitDecorators) {
      if (typeof d === 'string' && d.trim().startsWith('@@')) {
        pushDecorator(d);
      }
    }
  }

  const lines = String(rawContent || '').split(/\r?\n/);
  let startIdx = 0;
  while (startIdx < lines.length) {
    const trimmed = lines[startIdx].trim();
    if (pushDecorator(trimmed)) {
      startIdx += 1;
      continue;
    }
    break;
  }

  let forceActivate = false;
  let dontActivate = false;
  let depth: number | undefined;
  let reverseDepth: number | undefined;
  let role: TavernWorldbookRole | undefined;
  let scanDepth: number | undefined;
  let activateOnlyAfter: number | undefined;
  let activateOnlyEvery: number | undefined;
  let keepActivateAfterMatch = false;
  let dontActivateAfterMatch = false;
  let isGreeting: number | undefined;
  let useRegexOverride: boolean | undefined;
  let caseSensitiveOverride: boolean | undefined;
  let matchWholeWordsOverride: boolean | undefined;
  let position: TavernWorldbookPosition | undefined;
  const additionalKeys: string[] = [];
  const excludeKeys: string[] = [];
  let ignoreOnMaxContext = false;
  let fallback = false;

  const parseOptionalDecoBool = (arg: string): boolean => {
    const low = arg.trim().toLowerCase();
    return low !== 'false' && low !== '0' && low !== 'no' && low !== 'off';
  };

  for (const { name, arg } of rawEntries) {
    if (name === 'activate') forceActivate = true;
    else if (name === 'dont_activate') dontActivate = true;
    else if (name === 'ignore_on_max_context') ignoreOnMaxContext = true;
    else if (name === 'fallback') fallback = true;
    else if (name === 'keep_activate_after_match') keepActivateAfterMatch = true;
    else if (name === 'dont_activate_after_match') dontActivateAfterMatch = true;
    else if (name === 'use_regex') useRegexOverride = parseOptionalDecoBool(arg);
    else if (name === 'case_sensitive') caseSensitiveOverride = parseOptionalDecoBool(arg);
    else if (name === 'match_whole_words') matchWholeWordsOverride = parseOptionalDecoBool(arg);
    else if (name === 'depth' || name === 'inject_at') {
      const n = Number(arg);
      if (Number.isFinite(n)) depth = Math.min(20, Math.max(0, Math.round(n)));
    } else if (name === 'reverse_depth') {
      const n = Number(arg);
      if (Number.isFinite(n) && n >= 0) reverseDepth = Math.min(500, Math.round(n));
    } else if (name === 'is_greeting') {
      const n = Number(arg);
      if (Number.isFinite(n) && n >= 0) isGreeting = Math.round(n);
    } else if (name === 'role') {
      const r = arg.toLowerCase();
      if (r === 'system' || r === 'user' || r === 'assistant') role = r;
    } else if (name === 'scan_depth') {
      const n = Number(arg);
      if (Number.isFinite(n) && n > 0) scanDepth = Math.min(100, Math.max(1, Math.round(n)));
    } else if (name === 'activate_only_after') {
      const n = Number(arg);
      if (Number.isFinite(n) && n >= 0) activateOnlyAfter = Math.min(1000, Math.round(n));
    } else if (name === 'activate_only_every') {
      const n = Number(arg);
      if (Number.isFinite(n) && n >= 1) activateOnlyEvery = Math.min(500, Math.round(n));
    } else if (name === 'position') {
      const mapped = mapPositionValue(arg.toLowerCase());
      if (mapped) position = mapped;
    } else if (name === 'additional_keys' && arg) {
      splitKeywordToken(arg).map((s) => s.trim()).filter(Boolean).forEach((k) => {
        if (!additionalKeys.includes(k)) additionalKeys.push(k);
      });
    } else if (name === 'exclude_keys' && arg) {
      splitKeywordToken(arg).map((s) => s.trim()).filter(Boolean).forEach((k) => {
        if (!excludeKeys.includes(k)) excludeKeys.push(k);
      });
    }
  }

  return {
    decorators: found,
    body: startIdx > 0 ? lines.slice(startIdx).join('\n').trim() : rawContent,
    forceActivate,
    dontActivate,
    depth,
    reverseDepth,
    role,
    scanDepth,
    activateOnlyAfter,
    activateOnlyEvery,
    keepActivateAfterMatch,
    dontActivateAfterMatch,
    isGreeting,
    useRegexOverride,
    caseSensitiveOverride,
    matchWholeWordsOverride,
    position,
    additionalKeys,
    excludeKeys,
    ignoreOnMaxContext,
    fallback,
  };
};

const extractDecoratorsFromContent = (rawContent: string, explicitDecorators?: unknown): { decorators: string[]; body: string } => {
  const parsed = parseWorldbookDecorators(rawContent, explicitDecorators);
  return { decorators: parsed.decorators, body: parsed.body };
};

const parsePosition = (rawPos: unknown, extPos?: unknown): TavernWorldbookPosition => {
  // Character Card V2/V3 规范里顶层 position 只能写 before_char/after_char，
  // 真实的 SillyTavern 7 档位 (0..6，含 @D=4、AN 前后=2/3、EM 前后=5/6) 存在 extensions.position 里，因此优先读取 extPos。
  const fromExt = extPos !== undefined && extPos !== null && extPos !== '' ? mapPositionValue(extPos) : null;
  if (fromExt) return fromExt;
  const fromRaw = mapPositionValue(rawPos);
  if (fromRaw) return fromRaw;
  return 'after_char';
};

const parseRole = (rawRole: unknown): TavernWorldbookRole => {
  if (rawRole === 'user' || rawRole === 1 || rawRole === '1') return 'user';
  if (rawRole === 'assistant' || rawRole === 2 || rawRole === '2') return 'assistant';
  return 'system';
};

// 对齐 SillyTavern 官方枚举：0 = AND_ANY, 1 = NOT_ALL, 2 = NOT_ANY, 3 = AND_ALL
const parseSelectiveLogic = (rawLogic: unknown): TavernWorldbookSelectiveLogic => {
  if (rawLogic === 'and_all' || rawLogic === 3 || rawLogic === '3') return 'and_all';
  if (rawLogic === 'not_all' || rawLogic === 1 || rawLogic === '1') return 'not_all';
  if (rawLogic === 'not_any' || rawLogic === 2 || rawLogic === '2') return 'not_any';
  return 'and_any';
};

export const createTavernWorldbook = (name = '新世界书'): TavernWorldbook => {
  const now = Date.now();
  return {
    id: createId('worldbook'),
    name: cleanText(name, 100) || '新世界书',
    description: '',
    enabled: true,
    recursiveScan: true,
    scanDepth: 8,
    tokenBudget: DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
    entries: [],
    createdAt: now,
    updatedAt: now,
  };
};

export const createTavernWorldbookEntry = (): TavernWorldbookEntry => ({
  id: createId('worldentry'),
  name: '',
  keywords: [],
  secondaryKeywords: [],
  content: '',
  enabled: true,
  constant: false,
  priority: 5,
  caseSensitive: null,
  position: 'after_char',
  depth: 0,
  role: 'system',
  selectiveLogic: 'and_any',
  matchWholeWords: null,
  useRegex: false,
  probability: 100,
  useProbability: true,
  sticky: 0,
  cooldown: 0,
  delay: 0,
});

export const normalizeTavernWorldbookEntry = (
  value: unknown,
  index = 0,
): TavernWorldbookEntry | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const ext = raw.extensions && typeof raw.extensions === 'object' && !Array.isArray(raw.extensions)
    ? raw.extensions as Record<string, unknown>
    : {};
  const constant = raw.constant === true;
  const vectorized = raw.vectorized === true || ext.vectorized === true;
  const automationId = cleanText(raw.automationId ?? raw.automation_id ?? ext.automation_id, 80);
  const keywords = uniqueStrings(raw.keywords ?? raw.keys ?? raw.key);
  const rawContentStr = cleanText(raw.content, 12_000);
  const { decorators } = extractDecoratorsFromContent(rawContentStr, raw.decorators ?? ext.decorators);
  const parsedDecoForNorm = parseWorldbookDecorators(rawContentStr, decorators);
  const hasSelfTriggerDecorator = parsedDecoForNorm.forceActivate || parsedDecoForNorm.fallback || parsedDecoForNorm.additionalKeys.length > 0;
  if ((!constant && !vectorized && !hasSelfTriggerDecorator && keywords.length === 0) || !rawContentStr) return null;
  const position = parsePosition(raw.position, ext.position);
  const outletName = cleanText(raw.outletName ?? ext.outletName ?? raw.outlet_name ?? ext.outlet_name, 80);
  const depth = clampInteger(ext.depth ?? raw.depth, 0, 20, 0);
  const role = parseRole(ext.role ?? raw.role);
  const selectiveLogic = parseSelectiveLogic(ext.selectiveLogic ?? raw.selectiveLogic);
  const useProbability = raw.useProbability === false || ext.useProbability === false ? false : true;
  // Wave 59: 保留原始 probability 百分比，避免导入 useProbability: false 时永久丢失原设定
  const probability = clampInteger(ext.probability ?? raw.probability, 0, 100, 100);
  const sticky = clampInteger(ext.sticky ?? raw.sticky, 0, 50, 0);
  const cooldown = clampInteger(ext.cooldown ?? raw.cooldown, 0, 50, 0);
  const delay = clampInteger(ext.delay ?? raw.delay, 0, 200, 0);
  const caseSensitive = parseTriStateBoolean(raw.caseSensitive, raw.case_sensitive, ext.case_sensitive);
  const matchWholeWords = parseTriStateBoolean(raw.matchWholeWords, raw.match_whole_words, ext.match_whole_words);
  const useRegex = raw.useRegex === true || raw.use_regex === true;
  const excludeRecursion = raw.excludeRecursion === true || raw.exclude_recursion === true || ext.exclude_recursion === true;
  const preventRecursion = raw.preventRecursion === true || raw.prevent_recursion === true || ext.prevent_recursion === true;
  const rawDelayRec = ext.delay_until_recursion ?? raw.delayUntilRecursion ?? raw.delay_until_recursion;
  const delayUntilRecursion: boolean | number | undefined = rawDelayRec === true
    ? true
    : (Number.isFinite(Number(rawDelayRec)) && Number(rawDelayRec) >= 1 ? Math.min(10, Math.round(Number(rawDelayRec))) : undefined);
  const rawEntryScanDepth = ext.scan_depth ?? raw.scanDepth ?? raw.scan_depth;
  const entryScanDepth = rawEntryScanDepth !== null && rawEntryScanDepth !== undefined && rawEntryScanDepth !== '' && Number.isFinite(Number(rawEntryScanDepth)) && Number(rawEntryScanDepth) >= 1
    ? Math.min(40, Math.round(Number(rawEntryScanDepth)))
    : undefined;
  const group = cleanText(raw.group ?? ext.group, 120);
  const groupOverride = raw.groupOverride === true || raw.group_override === true || ext.group_override === true;
  const rawGroupWeight = ext.group_weight ?? raw.groupWeight ?? raw.group_weight;
  const groupWeight = rawGroupWeight !== undefined && rawGroupWeight !== null && rawGroupWeight !== '' && Number.isFinite(Number(rawGroupWeight))
    ? Math.min(1000, Math.max(1, Math.round(Number(rawGroupWeight))))
    : undefined;
  const useGroupScoring = parseTriStateBoolean(raw.useGroupScoring, raw.use_group_scoring, ext.use_group_scoring);
  const ignoreBudget = raw.ignoreBudget === true || raw.ignore_budget === true || ext.ignore_budget === true;
  const triggers = parseWorldbookTriggers(ext.triggers ?? raw.triggers);
  const characterFilter = parseCharacterFilter(ext.characterFilter ?? raw.characterFilter);
  const personaFilter = parsePersonaFilter(ext.personaFilter ?? raw.personaFilter);
  const matchPersonaDescription = raw.matchPersonaDescription === true || ext.match_persona_description === true;
  const matchCharacterDescription = raw.matchCharacterDescription === true || ext.match_character_description === true;
  const matchCharacterPersonality = raw.matchCharacterPersonality === true || ext.match_character_personality === true;
  const matchCharacterDepthPrompt = raw.matchCharacterDepthPrompt === true || ext.match_character_depth_prompt === true;
  const matchScenario = raw.matchScenario === true || ext.match_scenario === true;
  const matchCreatorNotes = raw.matchCreatorNotes === true || ext.match_creator_notes === true;

  return {
    id: safeId(raw.id ?? raw.uid, `worldentry_${index}`),
    name: cleanText(raw.comment ?? raw.name, 100),
    keywords,
    secondaryKeywords: uniqueStrings(raw.secondaryKeywords ?? raw.secondary_keys ?? raw.keysecondary),
    content: rawContentStr,
    enabled: raw.enabled !== false && raw.disable !== true,
    ...(constant ? { constant: true } : {}),
    priority: clampInteger(raw.priority ?? raw.order ?? raw.insertion_order, 0, 9_999, 100),
    caseSensitive,
    ...(position !== 'after_char' ? { position } : {}),
    ...(position === 'outlet' && outletName ? { outletName } : {}),
    ...(position === 'in_chat' ? { depth, role } : {}),
    ...(selectiveLogic !== 'and_any' ? { selectiveLogic } : {}),
    ...(matchWholeWords !== null ? { matchWholeWords } : {}),
    ...(useRegex ? { useRegex: true } : {}),
    ...(probability < 100 ? { probability } : {}),
    ...(!useProbability ? { useProbability: false } : {}),
    ...(sticky > 0 ? { sticky } : {}),
    ...(cooldown > 0 ? { cooldown } : {}),
    ...(delay > 0 ? { delay } : {}),
    ...(excludeRecursion ? { excludeRecursion: true } : {}),
    ...(preventRecursion ? { preventRecursion: true } : {}),
    ...(delayUntilRecursion !== undefined ? { delayUntilRecursion } : {}),
    ...(entryScanDepth !== undefined ? { scanDepth: entryScanDepth } : {}),
    ...(group ? { group } : {}),
    ...(groupOverride ? { groupOverride: true } : {}),
    ...(groupWeight !== undefined && groupWeight !== 100 ? { groupWeight } : {}),
    ...(useGroupScoring !== null ? { useGroupScoring } : {}),
    ...(ignoreBudget ? { ignoreBudget: true } : {}),
    ...(triggers ? { triggers } : {}),
    ...(characterFilter ? { characterFilter } : {}),
    ...(personaFilter ? { personaFilter } : {}),
    ...(matchPersonaDescription ? { matchPersonaDescription: true } : {}),
    ...(matchCharacterDescription ? { matchCharacterDescription: true } : {}),
    ...(matchCharacterPersonality ? { matchCharacterPersonality: true } : {}),
    ...(matchCharacterDepthPrompt ? { matchCharacterDepthPrompt: true } : {}),
    ...(matchScenario ? { matchScenario: true } : {}),
    ...(matchCreatorNotes ? { matchCreatorNotes: true } : {}),
    ...(decorators.length > 0 ? { decorators } : {}),
    ...(vectorized ? { vectorized: true } : {}),
    ...(automationId ? { automationId } : {}),
    ...(Number.isFinite(Number(raw.order)) ? { order: Math.min(99_999, Math.max(0, Math.round(Number(raw.order)))) } : {}),
  };
};

const entryArray = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  return Object.values(value as Record<string, unknown>);
};

export const normalizeTavernWorldbook = (value: unknown, index = 0): TavernWorldbook | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const rawEntries = entryArray(raw.entries ?? raw.character_book ?? raw.worldbook);
  const entries: TavernWorldbookEntry[] = [];
  const seenEntryIds = new Set<string>();
  rawEntries.forEach((candidate, entryIndex) => {
    if (entries.length >= MAX_TAVERN_WORLDBOOK_ENTRIES) return;
    const entry = normalizeTavernWorldbookEntry(candidate, entryIndex);
    if (entry && !seenEntryIds.has(entry.id)) {
      seenEntryIds.add(entry.id);
      entries.push(entry);
    }
  });
  const now = Date.now();
  const createdAt = clampInteger(raw.createdAt, 1, Number.MAX_SAFE_INTEGER, now);
  const boundCardIds = Array.isArray(raw.boundCardIds)
    ? [...new Set(raw.boundCardIds.filter((item): item is string => typeof item === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(item.trim())).map((item) => item.trim()))].slice(0, 50)
    : undefined;
  const recursiveScan = raw.recursiveScan === true || raw.recursive_scanning === true;
  const minActivations = clampInteger(raw.minActivations ?? raw.min_activations, 0, 50, 0);
  const minActivationsDepthMax = clampInteger(raw.minActivationsDepthMax ?? raw.min_activations_depth_max, 0, 100, 0);
  const rawStrategy = String(raw.insertionStrategy ?? raw.insertion_strategy ?? '').trim();
  const insertionStrategy: TavernWorldbookInsertionStrategy | undefined = (
    rawStrategy === 'character_first' || rawStrategy === 'global_first' || rawStrategy === 'even'
      ? rawStrategy
      : undefined
  );
  return {
    id: safeId(raw.id, `worldbook_${index}_${now.toString(36)}`),
    name: cleanText(raw.name, 100) || `世界书 ${index + 1}`,
    description: cleanText(raw.description, 500),
    enabled: raw.enabled !== false,
    ...(boundCardIds && boundCardIds.length > 0 ? { boundCardIds } : {}),
    recursiveScan,
    scanDepth: clampInteger(raw.scanDepth ?? raw.scan_depth, 1, 40, 8),
    tokenBudget: clampInteger(raw.tokenBudget ?? raw.token_budget, 128, 8_192, DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET),
    ...(minActivations > 0 ? { minActivations } : {}),
    ...(minActivationsDepthMax > 0 ? { minActivationsDepthMax } : {}),
    ...(insertionStrategy && insertionStrategy !== 'even' ? { insertionStrategy } : {}),
    entries,
    createdAt,
    updatedAt: clampInteger(raw.updatedAt, createdAt, Number.MAX_SAFE_INTEGER, createdAt),
  };
};

const normalizedWorldbooksSet = new WeakSet<readonly TavernWorldbook[]>();

export const normalizeTavernWorldbooks = (value: unknown): TavernWorldbook[] => {
  const rawBooks = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as Record<string, unknown>).books)
      ? (value as Record<string, unknown>).books as unknown[]
      : [];
  const books: TavernWorldbook[] = [];
  const seenBookIds = new Set<string>();
  rawBooks.forEach((candidate, index) => {
    if (books.length >= MAX_TAVERN_WORLDBOOKS) return;
    const book = normalizeTavernWorldbook(candidate, index);
    if (book && !seenBookIds.has(book.id)) {
      seenBookIds.add(book.id);
      books.push(book);
    }
  });
  normalizedWorldbooksSet.add(books);
  return books;
};

const ensureNormalizedWorldbooks = (value: unknown): readonly TavernWorldbook[] => (
  Array.isArray(value) && normalizedWorldbooksSet.has(value as readonly TavernWorldbook[])
    ? (value as readonly TavernWorldbook[])
    : normalizeTavernWorldbooks(value)
);

const parseWorldbooksFromRaw = (raw: string | null): TavernWorldbook[] => {
  try {
    return normalizeTavernWorldbooks(JSON.parse(raw || '[]'));
  } catch {
    return [];
  }
};

export const loadTavernWorldbooks = (): TavernWorldbook[] =>
  readParsedLargeTavernValue(TAVERN_WORLDBOOK_STORAGE_KEY, parseWorldbooksFromRaw);

/** 只读免深拷贝版本：仅供补全、词条扫描、只读统计等高频热路径使用，调用方禁止修改返回数组或条目 */
export const loadTavernWorldbooksReadonly = (): readonly TavernWorldbook[] =>
  readParsedLargeTavernValueReadonly(TAVERN_WORLDBOOK_STORAGE_KEY, parseWorldbooksFromRaw);

export const saveTavernWorldbooks = (books: unknown): boolean => {
  try {
    const suppressEcho = isSuppressingSyncEcho();
    const dispatchChanged = () => {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        const fire = () => window.dispatchEvent(new CustomEvent(TAVERN_WORLDBOOKS_CHANGED_EVENT));
        if (suppressEcho) runWithoutSyncEcho(fire);
        else fire();
      }
    };
    const res = writeLargeTavernValue(
      TAVERN_WORLDBOOK_STORAGE_KEY,
      JSON.stringify(normalizeTavernWorldbooks(books)),
    );
    const accepted = res.persisted || res.offloadedToIdb;
    if (res.persisted) {
      dispatchChanged();
    } else if (res.offloadedToIdb) {
      // Wave 55: 大体积直写 IDB 已先暂存缓存，立即广播供 UI/聊天页同步，并在 IDB 落盘完成或失败回滚后再补一次校准
      dispatchChanged();
      void res.completion.then(() => {
        dispatchChanged();
      });
    } else {
      void res.completion.then(({ persisted: asyncPersisted }) => {
        if (asyncPersisted) dispatchChanged();
      });
    }
    return accepted;
  } catch {
    return false;
  }
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const hasUnsafeWorldbookRegex = (pattern: string): boolean => hasNestedQuantifierRisk(pattern);

const MAX_WORLDBOOK_REGEX_CACHE = 1000;
const worldbookRegexCache = new Map<string, RegExp | null>();
const wholeWordRegexCache = new Map<string, RegExp>();

export const getWorldbookRegexCacheStats = (): { regexEntries: number; wholeWordEntries: number } => ({
  regexEntries: worldbookRegexCache.size,
  wholeWordEntries: wholeWordRegexCache.size,
});

const compileSafeWorldbookRegex = (keyword: string, caseSensitive: boolean): RegExp | null => {
  const cacheKey = `${caseSensitive ? '1' : '0'}:${keyword}`;
  if (worldbookRegexCache.has(cacheKey)) {
    const hit = worldbookRegexCache.get(cacheKey) ?? null;
    // LRU touch
    worldbookRegexCache.delete(cacheKey);
    worldbookRegexCache.set(cacheKey, hit);
    return hit;
  }
  let pattern = keyword;
  let flags = caseSensitive ? '' : 'i';
  const slashMatch = keyword.match(/^\/([\s\S]+)\/([dgimsuvy]{0,8})$/i);
  if (slashMatch) {
    pattern = slashMatch[1];
    flags = [...new Set(slashMatch[2].toLowerCase().replace(/[gy]/g, ''))].join('');
  }
  let compiled: RegExp | null = null;
  if (pattern && pattern.length <= 200 && !hasUnsafeWorldbookRegex(pattern)) {
    try {
      compiled = new RegExp(pattern, flags);
    } catch {
      compiled = null;
    }
  }
  if (worldbookRegexCache.size >= MAX_WORLDBOOK_REGEX_CACHE) {
    const oldest = worldbookRegexCache.keys().next().value;
    if (oldest !== undefined) worldbookRegexCache.delete(oldest);
  }
  worldbookRegexCache.set(cacheKey, compiled);
  return compiled;
};

const getCachedWholeWordRegex = (keyword: string, caseSensitive: boolean): RegExp => {
  const cacheKey = `${caseSensitive ? '1' : '0'}:${keyword}`;
  const existing = wholeWordRegexCache.get(cacheKey);
  if (existing) {
    wholeWordRegexCache.delete(cacheKey);
    wholeWordRegexCache.set(cacheKey, existing);
    return existing;
  }
  const startsAsciiWord = /^[a-zA-Z0-9_]/.test(keyword);
  const endsAsciiWord = /[a-zA-Z0-9_]$/.test(keyword);
  const prefix = startsAsciiWord ? '(?<![a-zA-Z0-9_])' : '';
  const suffix = endsAsciiWord ? '(?![a-zA-Z0-9_])' : '';
  const compiled = new RegExp(`${prefix}${escapeRegExp(keyword)}${suffix}`, caseSensitive ? '' : 'i');
  if (wholeWordRegexCache.size >= MAX_WORLDBOOK_REGEX_CACHE) {
    const oldest = wholeWordRegexCache.keys().next().value;
    if (oldest !== undefined) wholeWordRegexCache.delete(oldest);
  }
  wholeWordRegexCache.set(cacheKey, compiled);
  return compiled;
};

const expandKeyword = (keyword: string, macroContext?: TavernMacroContext): string => {
  if (!keyword) return '';
  if (!macroContext || !keyword.includes('{{')) return keyword;
  return expandTavernMacros(keyword, macroContext).trim();
};

const containsKeyword = (
  text: string,
  rawKeyword: string,
  entry: Pick<TavernWorldbookEntry, 'caseSensitive' | 'matchWholeWords' | 'useRegex'>,
  macroContext?: TavernMacroContext,
  textLower?: string,
): boolean => {
  const keyword = expandKeyword(rawKeyword, macroContext);
  if (!keyword) return false;
  const isCaseSensitive = entry.caseSensitive === true;
  if (entry.useRegex || (/^\/.+\/[a-z]*$/i.test(keyword) && keyword.length >= 3)) {
    const regex = compileSafeWorldbookRegex(keyword, isCaseSensitive);
    if (regex) return regex.test(text);
  }
  if (entry.matchWholeWords === true) {
    // 对齐 ST `world-info.js`：英文单词及英文多词短语（如 "silver sword"）使用 ASCII 词边界，
    // 中文/日文/韩文等非拉丁字符不强行套用 \b 以免误杀。
    const startsAsciiWord = /^[a-zA-Z0-9_]/.test(keyword);
    const endsAsciiWord = /[a-zA-Z0-9_]$/.test(keyword);
    if (startsAsciiWord || endsAsciiWord) {
      const regex = getCachedWholeWordRegex(keyword, isCaseSensitive);
      return regex.test(text);
    }
  }
  return isCaseSensitive
    ? text.includes(keyword)
    : (textLower ?? text.toLowerCase()).includes(keyword.toLowerCase());
};

const matchesSecondaryKeywords = (
  text: string,
  entry: TavernWorldbookEntry,
  macroContext?: TavernMacroContext,
  textLower?: string,
): boolean => {
  if (entry.secondaryKeywords.length === 0) return true;
  const logic: TavernWorldbookSelectiveLogic = entry.selectiveLogic || 'and_any';
  const hits = entry.secondaryKeywords.map((kw) => containsKeyword(text, kw, entry, macroContext, textLower));
  if (logic === 'and_all') return hits.every(Boolean);
  if (logic === 'not_any') return hits.every((hit) => !hit);
  if (logic === 'not_all') return !hits.every(Boolean);
  return hits.some(Boolean);
};

const messageContent = (value: unknown, includeNames = false, macroContext?: TavernMacroContext): string => {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const { content, role, name } = value as Record<string, unknown>;
  const body = role === 'assistant' && typeof content === 'string' ? immersiveHistoryText(content) : content;
  const cleaned = cleanText(body, 20_000);
  if (!includeNames || !cleaned) return cleaned;
  const speakerName = typeof name === 'string' && name.trim()
    ? name.trim()
    : (role === 'user' ? (macroContext?.user || '') : role === 'assistant' ? (macroContext?.char || '') : '');
  return speakerName ? `${speakerName}: ${cleaned}` : cleaned;
};

const matchesCharacterFilter = (
  entry: TavernWorldbookEntry,
  scanData?: TavernWorldbookScanData,
): boolean => {
  const filter = entry.characterFilter;
  if (!filter || !scanData) return true;
  const charName = (scanData.characterName || '').trim().toLocaleLowerCase();
  const charTags = (scanData.characterTags || []).map((t) => t.trim().toLocaleLowerCase());

  // ST 1.20 三态过滤：1) excluded（命中任一即排除）
  const excludedNames = (filter.excludedNames || []).map((n) => n.toLocaleLowerCase());
  const excludedTags = (filter.excludedTags || []).map((t) => t.toLocaleLowerCase());
  if ((charName && excludedNames.includes(charName)) || excludedTags.some((t) => charTags.includes(t))) {
    return false;
  }

  // 2) required（必须全部满足 AND 语义）
  const requiredNames = (filter.requiredNames || []).map((n) => n.toLocaleLowerCase());
  const requiredTags = (filter.requiredTags || []).map((t) => t.toLocaleLowerCase());
  if (requiredNames.length > 0 && (!charName || !requiredNames.includes(charName))) {
    return false;
  }
  if (requiredTags.length > 0 && !requiredTags.every((t) => charTags.includes(t))) {
    return false;
  }

  // 3) one_of / 旧版 isExclude（任一命中或反选排除）
  const names = (filter.names || []).map((n) => n.toLocaleLowerCase());
  const tags = (filter.tags || []).map((t) => t.toLocaleLowerCase());
  if (names.length === 0 && tags.length === 0) return true;
  const hitName = Boolean(charName && names.includes(charName));
  const hitTag = tags.some((t) => charTags.includes(t));
  const hit = hitName || hitTag;
  return filter.isExclude ? !hit : hit;
};

const matchesPersonaFilter = (
  entry: TavernWorldbookEntry,
  scanData?: TavernWorldbookScanData,
): boolean => {
  const filter = entry.personaFilter;
  if (!filter || !scanData) return true;
  const personaTokens = [scanData.personaName, scanData.personaId, ...(scanData.personaNames || [])]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().toLocaleLowerCase());

  const excluded = (filter.excludedNames || []).map((n) => n.toLocaleLowerCase());
  if (excluded.length > 0 && personaTokens.some((tok) => excluded.includes(tok))) {
    return false;
  }
  const required = (filter.requiredNames || []).map((n) => n.toLocaleLowerCase());
  if (required.length > 0 && !required.some((req) => personaTokens.includes(req))) {
    return false;
  }
  const names = (filter.names || []).map((n) => n.toLocaleLowerCase());
  if (names.length === 0) return true;
  const hit = names.some((n) => personaTokens.includes(n));
  return filter.isExclude ? !hit : hit;
};

const buildEntryExtraScanText = (
  entry: TavernWorldbookEntry,
  scanData?: TavernWorldbookScanData,
): string => {
  if (!scanData) return '';
  const parts: string[] = [];
  if (entry.matchPersonaDescription && scanData.personaDescription) parts.push(scanData.personaDescription);
  if (entry.matchCharacterDescription && scanData.characterDescription) parts.push(scanData.characterDescription);
  if (entry.matchCharacterPersonality && scanData.characterPersonality) parts.push(scanData.characterPersonality);
  if (entry.matchCharacterDepthPrompt && scanData.characterDepthPrompt) parts.push(scanData.characterDepthPrompt);
  if (entry.matchScenario && scanData.scenario) parts.push(scanData.scenario);
  if (entry.matchCreatorNotes && scanData.creatorNotes) parts.push(scanData.creatorNotes);
  return parts.join('\n');
};

const countKeywordScore = (
  text: string,
  entry: TavernWorldbookEntry,
  macroContext?: TavernMacroContext,
  textLower?: string,
): number => {
  let score = 0;
  for (const kw of entry.keywords) {
    if (containsKeyword(text, kw, entry, macroContext, textLower)) score += 1;
  }
  for (const kw of entry.secondaryKeywords) {
    if (containsKeyword(text, kw, entry, macroContext, textLower)) score += 1;
  }
  return score;
};

const resolveInclusionGroups = (
  candidates: Array<{ match: TavernWorldbookMatch; score: number }>,
  rng: () => number,
  defaultUseGroupScoring = false,
): TavernWorldbookMatch[] => {
  const grouped = new Map<string, number[]>();
  candidates.forEach((item, idx) => {
    const rawGroup = item.match.entry.group;
    if (!rawGroup) return;
    const names = rawGroup.split(/[,，]+/).map((g) => g.trim()).filter(Boolean);
    for (const name of names) {
      const list = grouped.get(name) || [];
      list.push(idx);
      grouped.set(name, list);
    }
  });
  if (grouped.size === 0) return candidates.map((c) => c.match);

  const droppedIndices = new Set<number>();
  for (const indices of grouped.values()) {
    const alive = indices.filter((idx) => !droppedIndices.has(idx));
    if (alive.length <= 1) continue;

    // 1. groupOverride 优先：按 priority 降序，其次 groupWeight 降序
    const overrides = alive.filter((idx) => candidates[idx].match.entry.groupOverride === true);
    let winner: number;
    const groupScoringEnabled = alive.some((idx) => {
      const entryFlag = candidates[idx].match.entry.useGroupScoring;
      return entryFlag === null || entryFlag === undefined ? defaultUseGroupScoring : entryFlag === true;
    });
    if (overrides.length > 0) {
      overrides.sort((a, b) => {
        const prioDiff = candidates[b].match.entry.priority - candidates[a].match.entry.priority;
        if (prioDiff !== 0) return prioDiff;
        return (candidates[b].match.entry.groupWeight ?? 100) - (candidates[a].match.entry.groupWeight ?? 100);
      });
      winner = overrides[0];
    } else if (groupScoringEnabled) {
      // 2. 关键词命中分（useGroupScoring）：高分胜出，同分按 groupWeight / priority
      const sorted = [...alive].sort((a, b) => {
        const scoreDiff = candidates[b].score - candidates[a].score;
        if (scoreDiff !== 0) return scoreDiff;
        const weightDiff = (candidates[b].match.entry.groupWeight ?? 100) - (candidates[a].match.entry.groupWeight ?? 100);
        if (weightDiff !== 0) return weightDiff;
        return candidates[b].match.entry.priority - candidates[a].match.entry.priority;
      });
      winner = sorted[0];
    } else {
      // 3. 按 groupWeight 加权随机抽选（对齐 ST 1.19 checkWorldInfoGroups）
      const totalWeight = alive.reduce((sum, idx) => sum + (candidates[idx].match.entry.groupWeight ?? 100), 0);
      let roll = rng() * totalWeight;
      winner = alive[alive.length - 1];
      for (const idx of alive) {
        roll -= candidates[idx].match.entry.groupWeight ?? 100;
        if (roll <= 0) {
          winner = idx;
          break;
        }
      }
    }
    for (const idx of alive) {
      if (idx !== winner) droppedIndices.add(idx);
    }
  }

  return candidates
    .filter((_c, idx) => !droppedIndices.has(idx))
    .map((c) => c.match);
};

/**
 * 轻量级中英双语语义余弦相似度（用于 ST 1.19 `vectorized: true` 世界书条目的离线零延迟兜底召回）：
 * 中文切 2-gram、英文按词根切词，计算归一化 TF 余弦相似度，无需额外依赖。
 */
const tokenizeWorldbookLexical = (text: string): { map: Map<string, number>; norm: number } => {
  const map = new Map<string, number>();
  const normText = text.toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ').trim();
  if (!normText) return { map, norm: 0 };
  for (const part of normText.split(/\s+/)) {
    if (!part) continue;
    if (/^[\u4e00-\u9fa5]+$/.test(part)) {
      if (part.length === 1) {
        map.set(part, (map.get(part) || 0) + 1);
      } else {
        for (let i = 0; i < part.length - 1; i += 1) {
          const bg = part.slice(i, i + 2);
          map.set(bg, (map.get(bg) || 0) + 1);
        }
      }
    } else if (part.length >= 2) {
      map.set(part, (map.get(part) || 0) + 1);
    }
  }
  let mag = 0;
  for (const count of map.values()) mag += count * count;
  return { map, norm: Math.sqrt(mag) };
};

const computeWorldbookLexicalCosineWithQuery = (
  queryTf: { map: Map<string, number>; norm: number },
  docText: string,
): number => {
  if (queryTf.norm === 0) return 0;
  const vb = tokenizeWorldbookLexical(docText);
  if (vb.norm === 0) return 0;
  let dot = 0;
  for (const [tok, count] of queryTf.map.entries()) {
    const other = vb.map.get(tok);
    if (other) dot += count * other;
  }
  return dot / (queryTf.norm * vb.norm);
};

export const computeWorldbookLexicalCosine = (a: string, b: string): number => {
  return computeWorldbookLexicalCosineWithQuery(tokenizeWorldbookLexical(a), b);
};

const computeWorldbookTurnCount = (messages: unknown[]): number => {
  const hasAssistantMsg = messages.some(
    (m) => Boolean(m && typeof m === 'object' && (m as { role?: unknown }).role === 'assistant'),
  );
  if (!hasAssistantMsg) return messages.length;
  const userTurns = messages.filter((m) => {
    if (!m || typeof m !== 'object') return true;
    const role = (m as { role?: unknown }).role;
    return role !== 'assistant' && role !== 'system';
  }).length;
  return Math.max(1, userTurns);
};

const evaluateWorldbookEligibility = (
  entry: TavernWorldbookEntry, messageCount: number, turnCount: number,
  scanData: TavernWorldbookScanData | undefined, rawTiming?: EntryTimingState,
) => {
  const decoration = parseWorldbookDecorators(entry.content, entry.decorators);
  const stale = rawTiming?.activatedAtTurn !== undefined && (
    turnCount < rawTiming.activatedAtTurn
    || (turnCount === rawTiming.activatedAtTurn && (scanData?.trigger === 'regenerate' || scanData?.trigger === 'swipe'))
  );
  const timing = stale ? undefined : rawTiming;
  const sticky = Boolean(
    (timing?.stickyUntilTurn && turnCount <= timing.stickyUntilTurn)
    || (decoration.keepActivateAfterMatch && timing?.activatedAtTurn !== undefined && turnCount >= timing.activatedAtTurn),
  );
  const cooldown = !sticky && Boolean(timing?.cooldownUntilTurn && turnCount <= timing.cooldownUntilTurn);
  const blockedByOnce = Boolean(
    decoration.dontActivateAfterMatch && timing?.activatedAtTurn !== undefined && turnCount > timing.activatedAtTurn,
  );
  const greetingBlocked = decoration.isGreeting !== undefined && (
    scanData?.greetingIndex !== undefined
      ? scanData.greetingIndex !== decoration.isGreeting
      : decoration.isGreeting > 0
  );
  const normalizedTrigger = scanData?.trigger === 'swipe' ? 'regenerate' : scanData?.trigger;
  const eligible = entry.enabled && !decoration.dontActivate && !cooldown && !blockedByOnce && !greetingBlocked
    && !(entry.delay && messageCount < entry.delay)
    && !(decoration.activateOnlyAfter !== undefined && messageCount < decoration.activateOnlyAfter)
    && !(decoration.activateOnlyEvery !== undefined && (messageCount <= 0 || messageCount % decoration.activateOnlyEvery !== 0))
    && !(entry.triggers?.length && normalizedTrigger && !entry.triggers.includes(normalizedTrigger))
    && matchesCharacterFilter(entry, scanData)
    && matchesPersonaFilter(entry, scanData);
  return { eligible, decoration, sticky, stale };
};

/** Read-only admission for dense retrieval. Chance and group selection remain in the matcher. */
export const buildWorldbookVectorEligibility = (messages: unknown[], options: TavernWorldbookMatchOptions) => {
  hydrateTimingStoreOnce();
  const turnCount = computeWorldbookTurnCount(messages);
  const states = options.sessionKey ? runtimeTimingStore.get(options.sessionKey) : undefined;
  return (bookId: string, raw: unknown): boolean => {
    const entry = normalizeTavernWorldbookEntry(raw);
    if (!entry) return false;
    const result = evaluateWorldbookEligibility(entry, messages.length, turnCount, options.scanData,
      states?.get(`${bookId}::${entry.id}`));
    const effectiveProb = entry.useProbability === false ? 100 : (entry.probability ?? 100);
    return Boolean(result.eligible && !result.decoration.fallback && !result.decoration.forceActivate
      && !entry.delayUntilRecursion && !result.sticky && effectiveProb > 0);
  };
};

const commitWorldbookTimingMatches = (
  sessionKey: string,
  matches: TavernWorldbookMatch[],
  turnCount: number,
  options: {
    staleTimingKeys?: Set<string>;
    stickyActiveKeys?: Set<string>;
  } = {},
): void => {
  hydrateTimingStoreOnce();
  let sessionStates = runtimeTimingStore.get(sessionKey) || null;
  let timingDirty = false;
  if (sessionStates && options.staleTimingKeys && options.staleTimingKeys.size > 0) {
    for (const staleKey of options.staleTimingKeys) {
      if (sessionStates.delete(staleKey)) timingDirty = true;
    }
  }
  for (const match of matches) {
    const key = `${match.bookId}::${match.entry.id}`;
    if (options.stickyActiveKeys?.has(key) || match.entry.constant) continue;
    const stickyTurns = match.entry.sticky || 0;
    const cooldownTurns = match.entry.cooldown || 0;
    const parsedDeco = parseWorldbookDecorators(match.entry.content, match.entry.decorators);
    const needsActivationRecord = stickyTurns > 0
      || cooldownTurns > 0
      || parsedDeco.keepActivateAfterMatch === true
      || parsedDeco.dontActivateAfterMatch === true;
    if (needsActivationRecord) {
      if (!sessionStates) {
        sessionStates = new Map<string, EntryTimingState>();
        runtimeTimingStore.set(sessionKey, sessionStates);
      }
      const prevTiming = sessionStates.get(key);
      // Wave 63: @@keep_activate_after_match 已在更早轮次永久激活时保留最初 activatedAtTurn，防后续轮次重抽/切 Swipe 误删永久激活态
      if (parsedDeco.keepActivateAfterMatch === true && prevTiming && typeof prevTiming.activatedAtTurn === 'number' && prevTiming.activatedAtTurn < turnCount) {
        continue;
      }
      const stickyEnd = stickyTurns > 0 ? turnCount + stickyTurns - 1 : turnCount;
      sessionStates.set(key, {
        activatedAtTurn: turnCount,
        ...(stickyTurns > 0 ? { stickyUntilTurn: stickyEnd } : {}),
        ...(cooldownTurns > 0 ? { cooldownUntilTurn: stickyEnd + cooldownTurns } : {}),
      });
      timingDirty = true;
    }
  }
  if (timingDirty) persistTimingStore();
};

export const matchTavernWorldbooks = (
  booksValue: unknown,
  messagesValue: unknown,
  options: TavernWorldbookMatchOptions = {},
): TavernWorldbookMatch[] => {
  hydrateTimingStoreOnce();
  const books = ensureNormalizedWorldbooks(booksValue);
  const messages = Array.isArray(messagesValue) ? messagesValue : [messagesValue];
  const messageCount = messages.length;
  const turnCount = computeWorldbookTurnCount(messages);
  const rng = options.rng || Math.random;
  const includeNames = options.includeNames === true;
  const globalExtraScan = (options.extraScanTexts || []).map((t) => String(t || '').trim()).filter(Boolean).join('\n');
  const chatBoundSet = new Set(options.chatBoundWorldbookIds || []);
  const personaBoundSet = new Set(options.personaBoundWorldbookIds || []);
  const vectorThreshold = typeof options.vectorThreshold === 'number' && Number.isFinite(options.vectorThreshold)
    ? Math.min(0.95, Math.max(0.05, options.vectorThreshold))
    : 0.18;
  const existingSessionStates = options.sessionKey
    ? (runtimeTimingStore.get(options.sessionKey) || null)
    : null;
  const staleTimingKeys = new Set<string>();

  const activeCardIds = new Set<string>([
    ...(options.cardId ? [options.cardId] : []),
    ...((options.participantCardIds || []).filter(Boolean)),
  ]);

  const activeBooks = books.filter((book) => {
    const explicitlyBound = chatBoundSet.has(book.id) || personaBoundSet.has(book.id);
    if (!book.enabled && !explicitlyBound) return false;
    if (explicitlyBound) return true;
    if (activeCardIds.size > 0 && book.boundCardIds && book.boundCardIds.length > 0 && !book.boundCardIds.some((id) => activeCardIds.has(id))) {
      return false;
    }
    return true;
  });

  type ScanCandidate = { match: TavernWorldbookMatch; score: number; isCharBound: boolean; wasStickyActive: boolean; verifyParents?: (keys: Set<string>) => boolean };
  const candidates: ScanCandidate[] = [];
  const matchedIds = new Set<string>();
  const failedProbIds = new Set<string>();

  const targetMinActivations = Math.max(
    options.minActivations ?? 0,
    ...activeBooks.map((b) => b.minActivations ?? 0),
  );
  const depthCap = Math.max(
    options.minActivationsDepthMax ?? 0,
    ...activeBooks.map((b) => b.minActivationsDepthMax ?? 0),
  );
  const maxMinActDepth = Math.min(messages.length || 1, depthCap > 0 ? depthCap : 40);
  const hasAnyRecursiveBook = options.defaultRecursiveScan === true || activeBooks.some((b) => b.recursiveScan === true);
  const maxGlobalPasses = hasAnyRecursiveBook
    ? 1 + Math.min(10, Math.max(1, Math.round(options.maxRecursionSteps ?? 3)))
    : 1;

  const runScanPass = (depthBonus: number) => {
    // 跨书递归：将 pass 与 recursionText 提升到 activeBooks 之上，支持 A 书条目正文触发 B 书递归，
    // 并在每轮递归后先对本轮新增候选做互斥分组裁决，避免落选条目污染下游递归扫描。
    let recursionText = '';
    const recursionSources: Array<{ key: string; body: string; pass: number }> = [];
    const depthScanTextCache = new Map<number, string>();
    const getBaseScanForDepth = (depth: number): string => {
      let cached = depthScanTextCache.get(depth);
      if (cached === undefined) {
        cached = messages.slice(-depth).map((m) => messageContent(m, includeNames, options.macroContext)).filter(Boolean).join('\n');
        depthScanTextCache.set(depth, cached);
      }
      return cached;
    };
    const bookMetaList = activeBooks.map((book) => {
      const isCharBound = Boolean(
        (activeCardIds.size > 0 && book.boundCardIds?.some((id) => activeCardIds.has(id)))
        || chatBoundSet.has(book.id)
        || personaBoundSet.has(book.id),
      );
      const rawBookDepth = book.scanDepth + depthBonus;
      const effectiveBookDepth = Math.min(
        messages.length || 1,
        depthBonus > 0 ? Math.min(maxMinActDepth, rawBookDepth) : rawBookDepth,
      );
      const baseScanText = getBaseScanForDepth(effectiveBookDepth);
      return { book, isCharBound, rawBookDepth, effectiveBookDepth, baseScanText };
    });

    for (let pass = 0; pass < maxGlobalPasses; pass += 1) {
      const passCandidates: ScanCandidate[] = [];
      const passScanCache = new Map<string, { text: string; lower: string; tf?: { map: Map<string, number>; norm: number } }>();
      const getEffectiveScanBundle = (entryDepth: number, entryBaseScan: string, extraScan: string) => {
        const cacheKey = `${entryDepth}\0${extraScan}`;
        let bundle = passScanCache.get(cacheKey);
        if (!bundle) {
          const text = [entryBaseScan, globalExtraScan, extraScan, recursionText].filter(Boolean).join('\n');
          bundle = { text, lower: text.toLowerCase() };
          passScanCache.set(cacheKey, bundle);
        }
        return bundle;
      };
      for (const { book, isCharBound, rawBookDepth, effectiveBookDepth, baseScanText } of bookMetaList) {
        if (pass > 0 && options.defaultRecursiveScan !== true && book.recursiveScan !== true) continue;
        for (const entry of book.entries) {
          const key = `${book.id}::${entry.id}`;
          if (!entry.enabled || matchedIds.has(key) || failedProbIds.has(key)) continue;
          if (pass > 0 && entry.excludeRecursion) continue;

          if (entry.delayUntilRecursion !== undefined && entry.delayUntilRecursion !== false) {
            const reqPass = entry.delayUntilRecursion === true ? 1 : Math.max(1, Number(entry.delayUntilRecursion) || 1);
            if (pass < reqPass) continue;
          }

          const qualification = evaluateWorldbookEligibility(entry, messageCount, turnCount, options.scanData, existingSessionStates?.get(key));
          const { decoration: parsedDeco, sticky: isStickyActive } = qualification;
          if (qualification.stale) staleTimingKeys.add(key);
          if (!qualification.eligible || parsedDeco.fallback) continue;
          const cleanBody = parsedDeco.body;
          const forceActivate = parsedDeco.forceActivate;

          const effectiveEntryScanDepth = parsedDeco.scanDepth ?? entry.scanDepth;
          const rawEntryDepth = effectiveEntryScanDepth ? effectiveEntryScanDepth + depthBonus : rawBookDepth;
          const entryDepth = effectiveEntryScanDepth
            ? Math.min(messages.length || 1, depthBonus > 0 ? Math.min(maxMinActDepth, rawEntryDepth) : rawEntryDepth)
            : effectiveBookDepth;
          const entryBaseScan = entryDepth !== effectiveBookDepth
            ? getBaseScanForDepth(entryDepth)
            : baseScanText;
          const extraScan = buildEntryExtraScanText(entry, options.scanData);
          const scanBundle = getEffectiveScanBundle(entryDepth, entryBaseScan, extraScan);
          const effectiveScanText = scanBundle.text;
          const effectiveScanLower = scanBundle.lower;

          const combinedKeywords = parsedDeco.additionalKeys.length > 0
            ? Array.from(new Set([...entry.keywords, ...parsedDeco.additionalKeys]))
            : entry.keywords;
          const resolvedCaseSensitive = parsedDeco.caseSensitiveOverride !== undefined
            ? parsedDeco.caseSensitiveOverride
            : (entry.caseSensitive === null || entry.caseSensitive === undefined
                ? Boolean(options.defaultCaseSensitive)
                : entry.caseSensitive);
          const resolvedMatchWholeWords = parsedDeco.matchWholeWordsOverride !== undefined
            ? parsedDeco.matchWholeWordsOverride
            : (entry.matchWholeWords === null || entry.matchWholeWords === undefined
                ? Boolean(options.defaultMatchWholeWords)
                : entry.matchWholeWords);
          const resolvedUseRegex = parsedDeco.useRegexOverride !== undefined
            ? parsedDeco.useRegexOverride
            : entry.useRegex;
          const effectiveMatchEntry = (
            resolvedCaseSensitive !== entry.caseSensitive
            || resolvedMatchWholeWords !== entry.matchWholeWords
            || resolvedUseRegex !== entry.useRegex
            || parsedDeco.additionalKeys.length > 0
          )
            ? {
                ...entry,
                keywords: combinedKeywords,
                caseSensitive: resolvedCaseSensitive,
                matchWholeWords: resolvedMatchWholeWords,
                useRegex: resolvedUseRegex,
              }
            : entry;
          const effectiveProb = entry.useProbability === false ? 100 : (entry.probability ?? 100);

          if (
            parsedDeco.excludeKeys.length > 0
            && effectiveScanText
            && parsedDeco.excludeKeys.some((ek) => containsKeyword(effectiveScanText, ek, effectiveMatchEntry, options.macroContext, effectiveScanLower))
          ) {
            continue;
          }

          let triggered = false;
          let hitScore = 0;
          let triggerSource: TavernWorldbookMatch['triggerSource'];
          if (entry.constant || forceActivate || isStickyActive) {
            triggered = true;
            hitScore = entry.constant || forceActivate ? 100 : 1;
            triggerSource = entry.constant || forceActivate ? 'constant' : 'sticky';
          } else if (entry.vectorized === true) {
            // ST 1.19 向量语义触发：若已执行外部稠密向量检索，严格尊重其召回结果（不再被离线 2-gram 覆盖）；未提供外部集合时才回退本地双语余弦
            const hasDenseResult = options.vectorMatchedEntryKeys !== undefined;
            const externallyMatched = Boolean(options.vectorMatchedEntryKeys?.has(key));
            if (externallyMatched) {
              if (effectiveProb >= 100 || rng() * 100 < effectiveProb) {
                triggered = true;
                hitScore = 50;
                triggerSource = 'vector';
              } else {
                failedProbIds.add(key);
              }
            } else if (!hasDenseResult && effectiveScanText) {
              if (!scanBundle.tf) scanBundle.tf = tokenizeWorldbookLexical(effectiveScanText);
              const docText = `${entry.name} ${entry.keywords.join(' ')} ${cleanBody.slice(0, 600)}`;
              const sim = computeWorldbookLexicalCosineWithQuery(scanBundle.tf, docText);
              if (sim >= vectorThreshold) {
                if (effectiveProb >= 100 || rng() * 100 < effectiveProb) {
                  triggered = true;
                  hitScore = Math.max(1, Math.round(sim * 100));
                  triggerSource = 'vector';
                } else {
                  failedProbIds.add(key);
                }
              }
            }
          } else if (effectiveScanText) {
            const primaryHit = combinedKeywords.some((keyword) => containsKeyword(effectiveScanText, keyword, effectiveMatchEntry, options.macroContext, effectiveScanLower));
            if (primaryHit && matchesSecondaryKeywords(effectiveScanText, effectiveMatchEntry, options.macroContext, effectiveScanLower)) {
              if (effectiveProb >= 100 || rng() * 100 < effectiveProb) {
                triggered = true;
                hitScore = countKeywordScore(effectiveScanText, effectiveMatchEntry, options.macroContext, effectiveScanLower);
                triggerSource = 'keyword';
              } else {
                failedProbIds.add(key);
              }
            } else if (options.vectorMatchedEntryKeys?.has(key)) {
              // ST 1.19 `enabled_for_all`：全局语义兜底——未命中字面关键词但命中稠密向量召回
              if (effectiveProb >= 100 || rng() * 100 < effectiveProb) {
                triggered = true;
                hitScore = 45;
                triggerSource = 'vector';
              } else {
                failedProbIds.add(key);
              }
            }
          } else if (options.vectorMatchedEntryKeys?.has(key)) {
            if (effectiveProb >= 100 || rng() * 100 < effectiveProb) {
              triggered = true;
              hitScore = 45;
              triggerSource = 'vector';
            } else {
              failedProbIds.add(key);
            }
          }

          if (!triggered) continue;
          matchedIds.add(key);
          const resolvedReverseDepth = parsedDeco.reverseDepth !== undefined
            ? Math.min(20, Math.max(0, messageCount - parsedDeco.reverseDepth))
            : undefined;
          const resolvedDecoDepth = parsedDeco.depth ?? resolvedReverseDepth;
          const resolvedEntry: TavernWorldbookEntry = {
            ...entry,
            ...(cleanBody !== entry.content ? { content: cleanBody } : {}),
            ...(parsedDeco.position ? { position: parsedDeco.position } : (resolvedDecoDepth !== undefined ? { position: 'in_chat' } : {})),
            ...(resolvedDecoDepth !== undefined ? { depth: resolvedDecoDepth } : {}),
            ...(parsedDeco.role ? { role: parsedDeco.role } : {}),
            ...(parsedDeco.ignoreOnMaxContext ? { ignoreBudget: false, decorators: Array.from(new Set([...(entry.decorators || []), '@@ignore_on_max_context'])) } : {}),
          };
          const parentSources = pass > 0 ? recursionSources.slice() : [];
          const baseText = [entryBaseScan, globalExtraScan, extraScan].filter(Boolean).join('\n');
          const readOnlyCtx = options.macroContext ? { ...options.macroContext, readOnly: true } : undefined;
          const verifyParents: ScanCandidate['verifyParents'] = parentSources.length ? (keys) => {
            const liveParents = parentSources.filter((parent) => keys.has(parent.key));
            if (entry.delayUntilRecursion && !liveParents.some((parent) =>
              parent.pass >= (entry.delayUntilRecursion === true ? 0 : Number(entry.delayUntilRecursion) - 1))) return false;
            if (liveParents.length === parentSources.length || triggerSource === 'constant' || triggerSource === 'sticky'
              || options.vectorMatchedEntryKeys?.has(key)) return true;
            const scanText = [baseText, ...liveParents.map((parent) => parent.body)].filter(Boolean).join('\n');
            if (entry.vectorized) return computeWorldbookLexicalCosine(scanText,`${entry.name} ${entry.keywords.join(' ')} ${cleanBody.slice(0, 600)}`) >= vectorThreshold;
            return combinedKeywords.some((keyword) => containsKeyword(scanText, keyword, effectiveMatchEntry, readOnlyCtx))
              && matchesSecondaryKeywords(scanText, effectiveMatchEntry, readOnlyCtx);
          } : undefined;
          passCandidates.push({
            verifyParents,
            match: {
              bookId: book.id,
              bookName: book.name,
              entry: resolvedEntry,
              ...(triggerSource ? { triggerSource } : {}),
            },
            score: hitScore,
            isCharBound,
            wasStickyActive: isStickyActive,
          });
        }
      }
      if (passCandidates.length === 0) break;
      const passWinners = resolveInclusionGroups(passCandidates, rng, options.defaultUseGroupScoring === true);
      const passWinnerKeys = new Set(passWinners.map((m) => `${m.bookId}::${m.entry.id}`));
      let newlyAddedText = '';
      for (const cand of passCandidates) {
        const key = `${cand.match.bookId}::${cand.match.entry.id}`;
        if (!passWinnerKeys.has(key)) continue;
        candidates.push(cand);
        // 保留防蓝灯总览递归雪崩守卫（!constant），同时对非蓝灯命中条喂入只读宏展开后的正文参与下游递归
        if (!cand.match.entry.constant && !cand.match.entry.preventRecursion) {
          const rawBody = cand.match.entry.content;
          const body = options.macroContext && rawBody.includes('{{')
            ? expandTavernMacros(rawBody, { ...options.macroContext, readOnly: true })
            : rawBody;
          recursionSources.push({ key, body, pass });
          newlyAddedText = newlyAddedText ? `${newlyAddedText}\n${body}` : body;
        }
      }
      if (!newlyAddedText) break;
      recursionText = recursionText ? `${recursionText}\n${newlyAddedText}` : newlyAddedText;
    }
  };

  runScanPass(0);

  // ST 1.19 `minActivations` + `minActivationsDepthMax` 兜底加深扫描（总深度受 maxMinActDepth 封顶，避免无效空转）
  if (targetMinActivations > 0 && candidates.length < targetMinActivations && messages.length > 0) {
    const minBaseDepth = activeBooks.reduce((minDepth, book) => {
      let d = Math.min(minDepth, book.scanDepth);
      for (const e of book.entries) {
        if (e.enabled && e.scanDepth) d = Math.min(d, e.scanDepth);
      }
      return d;
    }, maxMinActDepth);
    const maxBonus = Math.max(0, maxMinActDepth - minBaseDepth);
    for (let bonus = 2; bonus <= maxBonus && candidates.length < targetMinActivations; bonus += 2) {
      runScanPass(bonus);
    }
    if (maxBonus % 2 && candidates.length < targetMinActivations) runScanPass(maxBonus);
  }

  // 延迟执行 @@fallback 兜底条目：仅在所有正常与加深扫描均未命中任何条目时触发
  if (candidates.length === 0) {
    for (const book of activeBooks) {
      const isCharBound = Boolean(options.cardId && book.boundCardIds?.includes(options.cardId));
      const fallbackBaseScan = messages
        .slice(-Math.min(messages.length || 1, book.scanDepth))
        .map((m) => messageContent(m, includeNames, options.macroContext))
        .filter(Boolean)
        .join('\n');
      for (const entry of book.entries) {
        const key = `${book.id}::${entry.id}`;
        if (matchedIds.has(key) || failedProbIds.has(key)) continue;
        const qualification = evaluateWorldbookEligibility(entry, messageCount, turnCount, options.scanData, existingSessionStates?.get(key));
        const { decoration: parsedDeco, sticky: isStickyActive } = qualification;
        if (qualification.stale) staleTimingKeys.add(key);
        if (!qualification.eligible || !parsedDeco.fallback) continue;

        if (parsedDeco.excludeKeys.length > 0) {
          const extraScan = buildEntryExtraScanText(entry, options.scanData);
          const effectiveScanText = [fallbackBaseScan, globalExtraScan, extraScan].filter(Boolean).join('\n');
          const resolvedCaseSensitive = parsedDeco.caseSensitiveOverride !== undefined
            ? parsedDeco.caseSensitiveOverride
            : (entry.caseSensitive === null || entry.caseSensitive === undefined
                ? Boolean(options.defaultCaseSensitive)
                : entry.caseSensitive);
          const resolvedMatchWholeWords = parsedDeco.matchWholeWordsOverride !== undefined
            ? parsedDeco.matchWholeWordsOverride
            : (entry.matchWholeWords === null || entry.matchWholeWords === undefined
                ? Boolean(options.defaultMatchWholeWords)
                : entry.matchWholeWords);
          const resolvedUseRegex = parsedDeco.useRegexOverride !== undefined
            ? parsedDeco.useRegexOverride
            : entry.useRegex;
          const effectiveMatchEntry = (
            resolvedCaseSensitive !== entry.caseSensitive
            || resolvedMatchWholeWords !== entry.matchWholeWords
            || resolvedUseRegex !== entry.useRegex
          )
            ? {
                ...entry,
                caseSensitive: resolvedCaseSensitive,
                matchWholeWords: resolvedMatchWholeWords,
                useRegex: resolvedUseRegex,
              }
            : entry;
          if (effectiveScanText && parsedDeco.excludeKeys.some((ek) => containsKeyword(effectiveScanText, ek, effectiveMatchEntry, options.macroContext))) {
            continue;
          }
        }

        const prob = entry.useProbability === false ? 100 : (entry.probability ?? 100);
        if (!isStickyActive && prob < 100 && rng() * 100 >= prob) {
          failedProbIds.add(key);
          continue;
        }

        matchedIds.add(key);
        const resolvedFallbackDepth = parsedDeco.depth ?? (
          parsedDeco.reverseDepth !== undefined
            ? Math.min(20, Math.max(0, messageCount - parsedDeco.reverseDepth))
            : undefined
        );
        const resolvedEntry: TavernWorldbookEntry = {
          ...entry,
          ...(parsedDeco.body !== entry.content ? { content: parsedDeco.body } : {}),
          ...(parsedDeco.position ? { position: parsedDeco.position } : (resolvedFallbackDepth !== undefined ? { position: 'in_chat' } : {})),
          ...(resolvedFallbackDepth !== undefined ? { depth: resolvedFallbackDepth } : {}),
          ...(parsedDeco.role ? { role: parsedDeco.role } : {}),
          ...(parsedDeco.ignoreOnMaxContext ? { ignoreBudget: false, decorators: Array.from(new Set([...(entry.decorators || []), '@@ignore_on_max_context'])) } : {}),
        };
        candidates.push({
          match: { bookId: book.id, bookName: book.name, entry: resolvedEntry, triggerSource: 'fallback' },
          score: 1,
          isCharBound,
          wasStickyActive: isStickyActive,
        });
      }
    }
  }

  // 解析 ST 1.19 互斥分组（Inclusion Groups）
  const groupWinners = resolveInclusionGroups(candidates, rng, options.defaultUseGroupScoring === true);
  const matchKey = (match: TavernWorldbookMatch) => `${match.bookId}::${match.entry.id}`;
  const winningKeys = new Set(groupWinners.map(matchKey));
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of candidates) {
      const key = matchKey(candidate.match);
      if (winningKeys.has(key) && candidate.verifyParents && !candidate.verifyParents(winningKeys)) {
        winningKeys.delete(key);
        changed = true;
      }
    }
  }
  const resolvedMatches = groupWinners.filter((match) => winningKeys.has(matchKey(match)));
  const charBoundMap = new Map<string, boolean>();
  const stickyActiveKeys = new Set<string>();
  for (const c of candidates) {
    const k = `${c.match.bookId}::${c.match.entry.id}`;
    charBoundMap.set(k, c.isCharBound);
    if (c.wasStickyActive) stickyActiveKeys.add(k);
  }

  // 仅在最终胜出的条目上提交 sticky/cooldown 状态（覆盖 minActivations 激活，且不污染被互斥分组淘汰的条目）
  if (options.commitTimingState && options.sessionKey) {
    commitWorldbookTimingMatches(options.sessionKey, resolvedMatches, turnCount, {
      staleTimingKeys,
      stickyActiveKeys,
    });
  }
  const strategy: TavernWorldbookInsertionStrategy = options.insertionStrategy
    || activeBooks.find((b) => b.insertionStrategy && b.insertionStrategy !== 'even')?.insertionStrategy
    || 'even';

  // 蓝灯常驻（constant）与 ignoreBudget 核心规则/状态栏优先保护，其次遵循 prioritizeInclusion 与 insertionStrategy
  return resolvedMatches.sort((left, right) => {
    const ignoreDiff = Number(Boolean(right.entry.ignoreBudget)) - Number(Boolean(left.entry.ignoreBudget));
    if (ignoreDiff !== 0) return ignoreDiff;
    const constDiff = Number(Boolean(right.entry.constant)) - Number(Boolean(left.entry.constant));
    if (constDiff !== 0) return constDiff;
    if (options.prioritizeInclusion === true) {
      const leftInGroup = Number(Boolean(left.entry.group?.trim()));
      const rightInGroup = Number(Boolean(right.entry.group?.trim()));
      if (rightInGroup !== leftInGroup) return rightInGroup - leftInGroup;
    }
    if (strategy === 'character_first' || strategy === 'global_first') {
      const leftBound = Number(Boolean(charBoundMap.get(`${left.bookId}::${left.entry.id}`)));
      const rightBound = Number(Boolean(charBoundMap.get(`${right.bookId}::${right.entry.id}`)));
      const boundDiff = strategy === 'character_first' ? (rightBound - leftBound) : (leftBound - rightBound);
      if (boundDiff !== 0) return boundDiff;
    }
    return right.entry.priority - left.entry.priority;
  });
};

export const buildTavernWorldbookInjection = (
  booksValue: unknown,
  messagesValue: unknown,
  macroContext?: TavernMacroContext,
  options: TavernWorldbookMatchOptions = {},
): {
  topContext: string;
  beforeCharContext: string;
  afterCharContext: string;
  beforeAnContext: string;
  afterAnContext: string;
  beforeEmContext: string;
  afterEmContext: string;
  outletEntries: Record<string, string>;
  depthEntries: TavernWorldbookDepthEntry[];
  matches: TavernWorldbookMatch[];
  droppedMatches: TavernWorldbookDroppedMatch[];
  /** ST 1.19：本轮激活条目携带的 automationId 列表（自动触发匹配 Quick Reply） */
  automationIds: string[];
} => {
  const books = ensureNormalizedWorldbooks(booksValue);
  const messages = Array.isArray(messagesValue) ? messagesValue : [messagesValue];
  const turnCount = computeWorldbookTurnCount(messages);
  const effectiveMacroContext = options.macroContext ?? macroContext;
  // 延迟到预算裁剪后仅对实际入选条目提交 sticky/cooldown，避免被预算丢弃的条目误进入冷却或粘性
  const existingSessionStates = options.sessionKey
    ? (hydrateTimingStoreOnce(), runtimeTimingStore.get(options.sessionKey) || null)
    : null;
  const stickyActiveKeys = new Set<string>();
  const staleTimingKeys = new Set<string>();
  if (existingSessionStates) {
    for (const [key, rawTiming] of existingSessionStates.entries()) {
      const isStale = Boolean(
        rawTiming?.activatedAtTurn !== undefined
        && (
          turnCount < rawTiming.activatedAtTurn
          || (turnCount === rawTiming.activatedAtTurn && (options.scanData?.trigger === 'regenerate' || options.scanData?.trigger === 'swipe'))
        ),
      );
      if (isStale) staleTimingKeys.add(key);
      else if (rawTiming?.stickyUntilTurn && turnCount <= rawTiming.stickyUntilTurn) stickyActiveKeys.add(key);
    }
  }
  const matches = matchTavernWorldbooks(books, messagesValue, {
    ...options,
    commitTimingState: false,
    macroContext: effectiveMacroContext,
  });
  if (matches.length === 0) {
    if (options.commitTimingState && options.sessionKey && staleTimingKeys.size > 0) {
      commitWorldbookTimingMatches(options.sessionKey, [], turnCount, { staleTimingKeys });
    }
    return {
      topContext: '',
      beforeCharContext: '',
      afterCharContext: '',
      beforeAnContext: '',
      afterAnContext: '',
      beforeEmContext: '',
      afterEmContext: '',
      outletEntries: {},
      depthEntries: [],
      matches: [],
      droppedMatches: [],
      automationIds: [],
    };
  }
  const usedByBook = new Map<string, number>();
  type OrderedSection = { order: number; seq: number; text: string };
  const beforeSections: OrderedSection[] = [];
  const afterSections: OrderedSection[] = [];
  const beforeAnSections: OrderedSection[] = [];
  const afterAnSections: OrderedSection[] = [];
  const beforeEmSections: OrderedSection[] = [];
  const afterEmSections: OrderedSection[] = [];
  const outletBuckets: Record<string, OrderedSection[]> = Object.create(null);
  const depthEntries: TavernWorldbookDepthEntry[] = [];
  const acceptedMatches: TavernWorldbookMatch[] = [];
  const droppedMatches: TavernWorldbookDroppedMatch[] = [];
  const automationIdSet = new Set<string>();
  const explicitGlobalTokenCap = typeof options.globalTokenCap === 'number' && Number.isFinite(options.globalTokenCap) && options.globalTokenCap > 0
    ? Math.round(options.globalTokenCap) : Infinity;
  // Wave 74 (ST 1.20.2 对齐): contextPercent (budget_percent) 作为全部激活世界书共享的全局预算上限，避免 3 本书 × 25% 叠加成 75%
  const percentGlobalTokenCap = (
    typeof options.contextPercent === 'number'
    && options.contextPercent > 0
    && typeof options.contextWindowTokens === 'number'
    && options.contextWindowTokens >= 512
  )
    ? Math.max(128, Math.floor((options.contextWindowTokens * Math.min(100, options.contextPercent)) / 100))
    : Infinity;
  const globalTokenCap = Math.min(explicitGlobalTokenCap, percentGlobalTokenCap);
  let totalChars = 0;
  let budgetedTokens = 0;
  let sectionSeq = 0;
  const formattedBuckets = new Set<string>();
  const rawWiFormat = typeof options.wiFormat === 'string' ? options.wiFormat.trim() : '';
  const expandedWiFormat = rawWiFormat.includes('{0}') && effectiveMacroContext
    ? expandTavernMacros(rawWiFormat, { ...effectiveMacroContext, readOnly: true }) : rawWiFormat;
  const formatCopies = expandedWiFormat.match(/\{0\}/g)?.length || 0;

  const bookById = new Map(books.map((candidate) => [candidate.id, candidate]));
  for (const match of matches) {
    const book = bookById.get(match.bookId);
    if (!book) continue;
    const used = usedByBook.get(book.id) || 0;
    const entryTitle = match.entry.name || match.entry.keywords[0] || '常驻设定';
    const isOutlet = match.entry.position === 'outlet' && Boolean(match.entry.outletName);
    const heading = isOutlet ? '' : `【${book.name} · ${entryTitle}】\n`;
    const ignoreBookBudget = match.entry.ignoreBudget === true;
    const charsLeft = MAX_TAVERN_WORLDBOOK_CONTEXT_LENGTH - totalChars - 2;
    // Embedded cards without a smaller book budget retain their always-on core.
    // An explicit global cap and the final full-context gate still count it.
    const embeddedCore = match.entry.constant && book.id.startsWith('cardbook_')
      && book.tokenBudget === DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET && !options.contextPercent;
    const bookRemaining = (ignoreBookBudget || embeddedCore) ? Infinity : book.tokenBudget - used;
    const totalRemaining = ignoreBookBudget ? Infinity : globalTokenCap - budgetedTokens;
    const remaining = Math.min(bookRemaining, totalRemaining);
    const noteDrop = () => droppedMatches.push({
      bookId: book.id, bookName: book.name, entryId: match.entry.id, entryName: entryTitle,
      reason: charsLeft <= heading.length || totalRemaining <= bookRemaining ? 'total_limit' : 'token_budget',
    });
    const position = match.entry.position === 'in_chat' || isOutlet ? '' : (match.entry.position ?? 'after_char');
    const framed = Boolean(position && formatCopies);
    const extraFormat = framed && !formattedBuckets.has(position)
      ? estimateTavernTokenCount(expandedWiFormat.replace(/\{0\}/g, '')) : 0;
    const blockCost = (text: string) => estimateTavernTokenCount(heading + text + '\n\n') * (framed ? formatCopies : 1) + extraFormat;
    if (charsLeft <= heading.length || remaining <= blockCost('')) {
      noteDrop();
      continue;
    }
    const hasLiveMacroState = Boolean(
      effectiveMacroContext
      && !effectiveMacroContext.readOnly
      && (
        effectiveMacroContext.variables
        || effectiveMacroContext.globalVariables
        || effectiveMacroContext.onVariableChange
        || effectiveMacroContext.onGlobalVariableChange
      ),
    );
    const previewCtx: TavernMacroContext | undefined = effectiveMacroContext
      ? (hasLiveMacroState
          ? {
              ...effectiveMacroContext,
              variables: effectiveMacroContext.variables ? { ...effectiveMacroContext.variables } : undefined,
              globalVariables: effectiveMacroContext.globalVariables ? { ...effectiveMacroContext.globalVariables } : undefined,
              onVariableChange: undefined,
              onGlobalVariableChange: undefined,
            }
          : effectiveMacroContext)
      : undefined;
    const expandAndFilter = (ctx: TavernMacroContext | undefined): string => {
      let text = ctx ? expandTavernMacros(match.entry.content, ctx) : match.entry.content;
      if (options.worldInfoRegexScripts && options.worldInfoRegexScripts.length > 0) {
        text = applyStRegexScripts(text, options.worldInfoRegexScripts, {
          placement: 'world_info',
          mode: 'prompt',
          macroContext: ctx,
        });
      }
      return text;
    };
    let expanded = expandAndFilter(previewCtx);
    // Wave 66: 纯变量/逻辑型世界书词条（如 {{setvar::...}} / {{addvar::...}} 展开为空串）
    // 提交宏副作用并记录命中/automationId，但不发出空文本块，也不误报为预算截断丢弃
    if (!expanded.trim() && match.entry.content.includes('{{')) {
      if (hasLiveMacroState && effectiveMacroContext) {
        expandAndFilter(effectiveMacroContext);
      }
      if (match.entry.automationId?.trim()) automationIdSet.add(match.entry.automationId.trim());
      acceptedMatches.push(match);
      continue;
    }
    let body = expanded.slice(0, charsLeft - heading.length);
    const dropOnOverflow = Boolean(match.entry.decorators?.some((d) => /^@@ignore_on_max_context\b/i.test(d.trim())));
    if (dropOnOverflow && (body.length < expanded.length || blockCost(body) > remaining)) {
      noteDrop();
      continue;
    }
    if (blockCost(body) > remaining) {
      const points = Array.from(body);
      let lo = 0;
      let hi = points.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (blockCost(points.slice(0, mid).join('')) <= remaining) lo = mid;
        else hi = mid - 1;
      }
      body = points.slice(0, lo).join('');
    }
    if (!body.trim()) {
      noteDrop();
      continue;
    }
    // Wave 65/66: 仅确认本词条未被预算丢弃后，才用真实宏上下文（含 variables/globalVariables 与写回调）提交 {{setvar}}/{{addvar}} 副作用
    if (hasLiveMacroState && effectiveMacroContext) {
      expanded = expandAndFilter(effectiveMacroContext);
      body = expanded.slice(0, charsLeft - heading.length);
      if (blockCost(body) > remaining) {
        const points = Array.from(body);
        let lo = 0;
        let hi = points.length;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (blockCost(points.slice(0, mid).join('')) <= remaining) lo = mid;
          else hi = mid - 1;
        }
        body = points.slice(0, lo).join('');
      }
    }
    const block = heading + body;
    if (!ignoreBookBudget) {
      const cost = blockCost(body);
      if (!embeddedCore) usedByBook.set(book.id, used + cost);
      budgetedTokens += cost;
      if (framed) formattedBuckets.add(position);
    }
    totalChars += block.length + 2;
    if (match.entry.automationId?.trim()) automationIdSet.add(match.entry.automationId.trim());
    acceptedMatches.push(match);

    const orderVal = match.entry.priority;
    const seqVal = sectionSeq++;
    if (match.entry.position === 'outlet' && match.entry.outletName) {
      const key = match.entry.outletName.trim();
      outletBuckets[key] = outletBuckets[key] || [];
      outletBuckets[key].push({ order: orderVal, seq: seqVal, text: body });
    } else if (match.entry.position === 'in_chat') {
      depthEntries.push({
        id: `wb_d_${match.bookId}_${match.entry.id}`,
        depth: match.entry.depth ?? 0,
        role: match.entry.role || 'system',
        order: orderVal,
        content: block,
      });
    } else if (match.entry.position === 'before_char') {
      beforeSections.push({ order: orderVal, seq: seqVal, text: block });
    } else if (match.entry.position === 'before_an') {
      beforeAnSections.push({ order: orderVal, seq: seqVal, text: block });
    } else if (match.entry.position === 'after_an') {
      afterAnSections.push({ order: orderVal, seq: seqVal, text: block });
    } else if (match.entry.position === 'before_em') {
      beforeEmSections.push({ order: orderVal, seq: seqVal, text: block });
    } else if (match.entry.position === 'after_em') {
      afterEmSections.push({ order: orderVal, seq: seqVal, text: block });
    } else {
      afterSections.push({ order: orderVal, seq: seqVal, text: block });
    }
  }

  if (options.commitTimingState && options.sessionKey) {
    commitWorldbookTimingMatches(options.sessionKey, acceptedMatches, turnCount, {
      staleTimingKeys,
      stickyActiveKeys,
    });
  }

  const wrapWiFormat = (rawBlock: string): string => {
    const trimmed = rawBlock.trim();
    if (!trimmed) return '';
    if (!formatCopies) return trimmed.slice(0, MAX_TAVERN_WORLDBOOK_CONTEXT_LENGTH);
    return expandedWiFormat.replace(/\{0\}/g, () => trimmed).slice(0, MAX_TAVERN_WORLDBOOK_CONTEXT_LENGTH);
  };
  const joinByOrderAsc = (items: OrderedSection[]): string =>
    items
      .slice()
      .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.seq - b.seq))
      .map((item) => item.text)
      .join('\n\n');

  const outletEntries: Record<string, string> = Object.create(null);
  for (const [key, list] of Object.entries(outletBuckets)) {
    const joined = joinByOrderAsc(list).slice(0, MAX_TAVERN_WORLDBOOK_CONTEXT_LENGTH);
    outletEntries[key] = options.wiFormatWrapAll ? wrapWiFormat(joined) : joined;
  }
  if (options.wiFormatWrapAll && formatCopies) {
    for (const dEntry of depthEntries) {
      dEntry.content = wrapWiFormat(dEntry.content);
    }
  }

  const beforeCharContext = wrapWiFormat(joinByOrderAsc(beforeSections));
  const afterCharContext = wrapWiFormat(joinByOrderAsc(afterSections));
  const beforeAnContext = wrapWiFormat(joinByOrderAsc(beforeAnSections));
  const afterAnContext = wrapWiFormat(joinByOrderAsc(afterAnSections));
  const beforeEmContext = wrapWiFormat(joinByOrderAsc(beforeEmSections));
  const afterEmContext = wrapWiFormat(joinByOrderAsc(afterEmSections));
  const topContext = [
    beforeCharContext,
    afterCharContext,
    beforeEmContext,
    afterEmContext,
    beforeAnContext,
    afterAnContext,
  ].filter(Boolean).join('\n\n').slice(0, MAX_TAVERN_WORLDBOOK_CONTEXT_LENGTH);
  return {
    topContext,
    beforeCharContext,
    afterCharContext,
    beforeAnContext,
    afterAnContext,
    beforeEmContext,
    afterEmContext,
    outletEntries,
    depthEntries,
    matches: acceptedMatches,
    droppedMatches,
    automationIds: [...automationIdSet],
  };
};

export const buildTavernWorldbookContext = (
  booksValue: unknown,
  messagesValue: unknown,
  macroContext?: TavernMacroContext,
  options: TavernWorldbookMatchOptions = {},
): string => buildTavernWorldbookInjection(booksValue, messagesValue, macroContext, options).topContext;

export const importTavernWorldbooks = (value: unknown): TavernWorldbook[] => {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) {
    const books = normalizeTavernWorldbooks(value).filter((book) => book.entries.length > 0);
    if (books.length > 0) return books;
    const candidateBook = normalizeTavernWorldbook({ name: '导入条目世界书', entries: value }, 0);
    return candidateBook && candidateBook.entries.length > 0
      ? [{ ...candidateBook, id: createId('worldbook'), createdAt: Date.now(), updatedAt: Date.now() }]
      : [];
  }
  const raw = value as Record<string, unknown>;
  if (Array.isArray(raw.books)) return normalizeTavernWorldbooks(raw.books).filter((book) => book.entries.length > 0);
  if (Array.isArray(raw.worldbooks)) return normalizeTavernWorldbooks(raw.worldbooks).filter((book) => book.entries.length > 0);
  const nested = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
    ? raw.data as Record<string, unknown>
    : raw;
  const wrappedBook = [nested.character_book, nested.world_book, nested.worldbook, nested.lorebook]
    .find((candidate) => candidate
      && typeof candidate === 'object'
      && !Array.isArray(candidate)
      && 'entries' in (candidate as Record<string, unknown>));
  const rawBook = wrappedBook || nested;
  const normalized = normalizeTavernWorldbook(rawBook, 0);
  return normalized && normalized.entries.length > 0
    ? [{ ...normalized, id: createId('worldbook'), createdAt: Date.now(), updatedAt: Date.now() }]
    : [];
};

const exportPositionNumber = (position?: TavernWorldbookPosition): number => {
  switch (position) {
    case 'before_char': return 0;
    case 'before_an': return 2;
    case 'after_an': return 3;
    case 'in_chat': return 4;
    case 'before_em': return 5;
    case 'after_em': return 6;
    case 'outlet': return 7;
    default: return 1;
  }
};

const exportRoleNumber = (role?: TavernWorldbookRole): number => (
  role === 'user' ? 1 : role === 'assistant' ? 2 : 0
);

const exportSelectiveLogicNumber = (logic?: TavernWorldbookSelectiveLogic): number => (
  logic === 'not_all' ? 1 : logic === 'not_any' ? 2 : logic === 'and_all' ? 3 : 0
);

export const exportTavernWorldbook = (bookValue: unknown): Record<string, unknown> | null => {
  const book = normalizeTavernWorldbook(bookValue, 0);
  if (!book) return null;
  return {
    name: book.name,
    description: book.description,
    scan_depth: book.scanDepth,
    token_budget: book.tokenBudget,
    recursive_scanning: book.recursiveScan === true,
    ...(book.minActivations !== undefined ? { min_activations: book.minActivations } : {}),
    ...(book.minActivationsDepthMax !== undefined ? { min_activations_depth_max: book.minActivationsDepthMax } : {}),
    ...(book.insertionStrategy ? { insertion_strategy: book.insertionStrategy } : {}),
    ...(book.boundCardIds ? { boundCardIds: book.boundCardIds } : {}),
    extensions: {},
    entries: book.entries.map((entry, index) => ({
      uid: index,
      key: entry.keywords,
      keysecondary: entry.secondaryKeywords,
      comment: entry.name,
      content: entry.content,
      constant: Boolean(entry.constant),
      selective: entry.secondaryKeywords.length > 0,
      selectiveLogic: exportSelectiveLogicNumber(entry.selectiveLogic),
      order: entry.priority,
      position: exportPositionNumber(entry.position),
      depth: entry.depth ?? 0,
      role: exportRoleNumber(entry.role),
      probability: entry.probability ?? 100,
      useProbability: entry.useProbability !== undefined ? entry.useProbability : (entry.probability ?? 100) < 100,
      sticky: entry.sticky ?? 0,
      cooldown: entry.cooldown ?? 0,
      delay: entry.delay ?? 0,
      matchWholeWords: entry.matchWholeWords ?? null,
      useRegex: Boolean(entry.useRegex),
      excludeRecursion: Boolean(entry.excludeRecursion),
      preventRecursion: Boolean(entry.preventRecursion),
      ...(entry.outletName ? { outletName: entry.outletName } : {}),
      ...(entry.group ? { group: entry.group } : {}),
      ...(entry.groupOverride ? { groupOverride: true } : {}),
      ...(entry.groupWeight !== undefined ? { groupWeight: entry.groupWeight } : {}),
      ...(entry.useGroupScoring !== null && entry.useGroupScoring !== undefined ? { useGroupScoring: entry.useGroupScoring } : {}),
      ...(entry.ignoreBudget ? { ignoreBudget: true } : {}),
      ...(entry.delayUntilRecursion !== undefined ? { delayUntilRecursion: entry.delayUntilRecursion } : {}),
      ...(entry.scanDepth !== undefined ? { scanDepth: entry.scanDepth } : {}),
      ...(entry.triggers ? { triggers: entry.triggers } : {}),
      ...(entry.characterFilter ? { characterFilter: entry.characterFilter } : {}),
      ...(entry.personaFilter ? { personaFilter: entry.personaFilter } : {}),
      ...(entry.vectorized ? { vectorized: true } : {}),
      ...(entry.automationId ? { automationId: entry.automationId, automation_id: entry.automationId } : {}),
      ...(entry.matchPersonaDescription ? { matchPersonaDescription: true } : {}),
      ...(entry.matchCharacterDescription ? { matchCharacterDescription: true } : {}),
      ...(entry.matchCharacterPersonality ? { matchCharacterPersonality: true } : {}),
      ...(entry.matchCharacterDepthPrompt ? { matchCharacterDepthPrompt: true } : {}),
      ...(entry.matchScenario ? { matchScenario: true } : {}),
      ...(entry.matchCreatorNotes ? { matchCreatorNotes: true } : {}),
      disable: !entry.enabled,
      case_sensitive: entry.caseSensitive ?? null,
      extensions: {
        position: exportPositionNumber(entry.position),
        ...(entry.outletName ? { outletName: entry.outletName } : {}),
        depth: entry.depth ?? 0,
        role: exportRoleNumber(entry.role),
        selectiveLogic: exportSelectiveLogicNumber(entry.selectiveLogic),
        match_whole_words: entry.matchWholeWords ?? null,
        case_sensitive: entry.caseSensitive ?? null,
        probability: entry.probability ?? 100,
        useProbability: entry.useProbability !== undefined ? entry.useProbability : (entry.probability ?? 100) < 100,
        sticky: entry.sticky ?? 0,
        cooldown: entry.cooldown ?? 0,
        delay: entry.delay ?? 0,
        exclude_recursion: Boolean(entry.excludeRecursion),
        prevent_recursion: Boolean(entry.preventRecursion),
        ...(entry.delayUntilRecursion !== undefined ? { delay_until_recursion: entry.delayUntilRecursion } : {}),
        ...(entry.scanDepth !== undefined ? { scan_depth: entry.scanDepth } : {}),
        ...(entry.group ? { group: entry.group } : {}),
        ...(entry.groupOverride ? { group_override: true } : {}),
        ...(entry.groupWeight !== undefined ? { group_weight: entry.groupWeight } : {}),
        ...(entry.useGroupScoring !== null && entry.useGroupScoring !== undefined ? { use_group_scoring: entry.useGroupScoring } : {}),
        ...(entry.ignoreBudget ? { ignore_budget: true } : {}),
        ...(entry.triggers ? { triggers: entry.triggers } : {}),
        ...(entry.characterFilter ? { characterFilter: entry.characterFilter } : {}),
        ...(entry.personaFilter ? { personaFilter: entry.personaFilter } : {}),
        ...(entry.matchPersonaDescription ? { match_persona_description: true } : {}),
        ...(entry.matchCharacterDescription ? { match_character_description: true } : {}),
        ...(entry.matchCharacterPersonality ? { match_character_personality: true } : {}),
        ...(entry.matchCharacterDepthPrompt ? { match_character_depth_prompt: true } : {}),
        ...(entry.matchScenario ? { match_scenario: true } : {}),
        ...(entry.matchCreatorNotes ? { match_creator_notes: true } : {}),
        ...(entry.decorators && entry.decorators.length > 0 ? { decorators: entry.decorators } : {}),
      },
    })),
  };
};

export interface CardEmbeddedWorldbookSource {
  id: string;
  name: string;
  linkedWorldbookId?: string;
  worldBookName?: string;
  worldBookScanDepth?: number;
  worldBookTokenBudget?: number;
  worldBookRecursiveScan?: boolean;
  worldBookEntries?: Array<{
    id?: string;
    name?: string;
    keywords: string[];
    secondaryKeywords?: string[];
    content: string;
    enabled: boolean;
    constant?: boolean;
    caseSensitive?: boolean | null;
    order?: number;
    priority?: number;
    position?: TavernWorldbookPosition;
    outletName?: string;
    depth?: number;
    role?: TavernWorldbookRole;
    selectiveLogic?: TavernWorldbookSelectiveLogic;
    matchWholeWords?: boolean | null;
    useRegex?: boolean;
    probability?: number;
    useProbability?: boolean;
    sticky?: number;
    cooldown?: number;
    delay?: number;
    excludeRecursion?: boolean;
    preventRecursion?: boolean;
    delayUntilRecursion?: boolean | number;
    scanDepth?: number;
    group?: string;
    groupOverride?: boolean;
    groupWeight?: number;
    useGroupScoring?: boolean | null;
    ignoreBudget?: boolean;
    triggers?: TavernWorldbookTrigger[];
    characterFilter?: TavernWorldbookCharacterFilter;
    personaFilter?: TavernWorldbookPersonaFilter;
    matchPersonaDescription?: boolean;
    matchCharacterDescription?: boolean;
    matchCharacterPersonality?: boolean;
    matchCharacterDepthPrompt?: boolean;
    matchScenario?: boolean;
    matchCreatorNotes?: boolean;
    decorators?: string[];
    vectorized?: boolean;
    automationId?: string;
  }>;
}

/**
 * 将角色卡内置的 `character_book`（worldBookEntries）同步导入到「世界书管理器」，
 * 自动绑定 `boundCardIds: [card.id]`，支持在世界书页自由编辑/开关/搜索，同时杜绝重复导入或双份注入。
 */
export const syncCardEmbeddedWorldbook = (
  card: CardEmbeddedWorldbookSource,
): { book: TavernWorldbook | null; created: boolean; saved: boolean } => {
  if (!card.worldBookEntries?.length) {
    return { book: null, created: false, saved: false };
  }
  const existingBooks = loadTavernWorldbooks();
  const bookName = cleanText(card.worldBookName, 100) || `${cleanText(card.name, 70) || '角色'} · 世界书`;
  const existingIdx = existingBooks.findIndex((b) =>
    (card.linkedWorldbookId && b.id === card.linkedWorldbookId)
    || (b.boundCardIds?.length === 1 && b.boundCardIds[0] === card.id && b.name === bookName),
  );
  const now = Date.now();
  const targetId = existingIdx >= 0 ? existingBooks[existingIdx].id : createId('worldbook');
  const normalized = normalizeTavernWorldbook({
    id: targetId,
    name: bookName,
    description: `随角色卡「${card.name}」自动导入的专属世界书`,
    enabled: existingIdx >= 0 ? existingBooks[existingIdx].enabled : true,
    boundCardIds: [card.id],
    recursiveScan: card.worldBookRecursiveScan === true,
    scanDepth: card.worldBookScanDepth ?? 8,
    tokenBudget: card.worldBookTokenBudget ?? DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
    entries: card.worldBookEntries.map((e, idx) => ({
      id: e.id || `wb_${idx}`,
      name: e.name || e.keywords[0] || `条目 ${idx + 1}`,
      keywords: e.keywords,
      secondaryKeywords: e.secondaryKeywords || [],
      content: e.content,
      enabled: e.enabled !== false,
      constant: e.constant === true,
      priority: e.order ?? e.priority ?? 100,
      caseSensitive: e.caseSensitive === true ? true : e.caseSensitive === false ? false : null,
      position: e.position || 'before_char',
      ...(e.outletName ? { outletName: e.outletName } : {}),
      depth: e.depth ?? 0,
      role: e.role || 'system',
      selectiveLogic: e.selectiveLogic || 'and_any',
      matchWholeWords: e.matchWholeWords === true ? true : e.matchWholeWords === false ? false : null,
      useRegex: e.useRegex === true,
      probability: e.probability ?? 100,
      ...(e.useProbability === false ? { useProbability: false } : {}),
      sticky: e.sticky ?? 0,
      cooldown: e.cooldown ?? 0,
      delay: e.delay ?? 0,
      excludeRecursion: e.excludeRecursion === true,
      preventRecursion: e.preventRecursion === true,
      ...(e.delayUntilRecursion !== undefined ? { delayUntilRecursion: e.delayUntilRecursion } : {}),
      ...(e.scanDepth !== undefined ? { scanDepth: e.scanDepth } : {}),
      ...(e.group ? { group: e.group } : {}),
      ...(e.groupOverride ? { groupOverride: true } : {}),
      ...(e.groupWeight !== undefined ? { groupWeight: e.groupWeight } : {}),
      ...(e.useGroupScoring === true ? { useGroupScoring: true } : e.useGroupScoring === false ? { useGroupScoring: false } : {}),
      ...(e.ignoreBudget ? { ignoreBudget: true } : {}),
      ...(e.triggers ? { triggers: e.triggers } : {}),
      ...(e.characterFilter ? { characterFilter: e.characterFilter } : {}),
      ...(e.personaFilter ? { personaFilter: e.personaFilter } : {}),
      ...(e.matchPersonaDescription ? { matchPersonaDescription: true } : {}),
      ...(e.matchCharacterDescription ? { matchCharacterDescription: true } : {}),
      ...(e.matchCharacterPersonality ? { matchCharacterPersonality: true } : {}),
      ...(e.matchCharacterDepthPrompt ? { matchCharacterDepthPrompt: true } : {}),
      ...(e.matchScenario ? { matchScenario: true } : {}),
      ...(e.matchCreatorNotes ? { matchCreatorNotes: true } : {}),
      ...(e.decorators ? { decorators: e.decorators } : {}),
      ...(e.vectorized ? { vectorized: true } : {}),
      ...(e.automationId ? { automationId: e.automationId } : {}),
    })),
    createdAt: existingIdx >= 0 ? existingBooks[existingIdx].createdAt : now,
    updatedAt: now,
  }, 0);

  if (!normalized || normalized.entries.length === 0) {
    return { book: null, created: false, saved: false };
  }

  let nextBooks: TavernWorldbook[];
  if (existingIdx >= 0) {
    nextBooks = existingBooks.map((b, i) => (i === existingIdx ? normalized : b));
  } else {
    if (existingBooks.length >= MAX_TAVERN_WORLDBOOKS) {
      return { book: normalized, created: false, saved: false };
    }
    nextBooks = [normalized, ...existingBooks];
  }

  const saved = saveTavernWorldbooks(nextBooks);
  return { book: normalized, created: existingIdx < 0, saved };
};

/**
 * 批量导入外部世界书并可选绑定到指定角色卡（用于“导入角色卡时连带选中世界书 JSON”或 ZIP 角色包）。
 */
export const importAndBindWorldbooksToCard = (
  importedBooks: readonly TavernWorldbook[],
  cardId?: string,
): { added: TavernWorldbook[]; saved: boolean } => {
  if (!importedBooks.length) return { added: [], saved: false };
  const existing = loadTavernWorldbooks();
  const capacity = Math.max(0, MAX_TAVERN_WORLDBOOKS - existing.length);
  const toAdd = importedBooks.slice(0, capacity).map((book) => ({
    ...book,
    id: existing.some((item) => item.id === book.id) ? createId('worldbook') : book.id,
    ...(cardId ? { boundCardIds: [...new Set([...(book.boundCardIds || []), cardId])] } : {}),
    updatedAt: Date.now(),
  }));
  if (!toAdd.length) return { added: [], saved: false };
  const saved = saveTavernWorldbooks([...toAdd, ...existing]);
  return { added: toAdd, saved };
};

/**
 * 删除角色卡时同步解除或清理其专属绑定的世界书（若世界书还绑定了其他角色则仅解绑，不误删共享书）。
 */
export const unbindOrRemoveWorldbooksForCard = (cardId: string): boolean => {
  const existing = loadTavernWorldbooks();
  if (!existing.length) return false;
  let changed = false;
  const next: TavernWorldbook[] = [];
  for (const book of existing) {
    if (!book.boundCardIds?.includes(cardId)) {
      next.push(book);
      continue;
    }
    changed = true;
    const remaining = book.boundCardIds.filter((id) => id !== cardId);
    if (remaining.length > 0) {
      next.push({ ...book, boundCardIds: remaining, updatedAt: Date.now() });
    }
    // 若该世界书仅绑定了被删除的这张角色卡，则一并清理，避免残留垃圾书
  }
  return changed ? saveTavernWorldbooks(next) : false;
};

/** 打包导出全部世界书合集（可由 importTavernWorldbooks 无损批量导入恢复） */
export const exportAllTavernWorldbooksBundle = (books: readonly TavernWorldbook[]): string => JSON.stringify({
  format: 'yiciyuan_tavern_worldbooks_bundle_v1',
  exportedAt: new Date().toISOString(),
  worldbooks: normalizeTavernWorldbooks(books),
}, null, 2);

export type WorldbookImportConflictStrategy = 'merge_entries' | 'overwrite' | 'keep_both';

export interface WorldbookImportConflictItem {
  existingId: string;
  name: string;
  existingEntryCount: number;
  incomingEntryCount: number;
}

/**
 * ST 1.19 `world_import_dialog`：导入前扫描同名世界书冲突，供用户选择合并 / 覆盖 / 保留两份。
 */
export const analyzeWorldbookImportConflicts = (
  existing: readonly TavernWorldbook[],
  incoming: readonly TavernWorldbook[],
): { conflicts: WorldbookImportConflictItem[]; freshBooks: TavernWorldbook[] } => {
  const byName = new Map<string, TavernWorldbook>();
  for (const book of existing) {
    const key = book.name.trim().toLowerCase();
    if (key && !byName.has(key)) byName.set(key, book);
  }
  const conflicts: WorldbookImportConflictItem[] = [];
  const freshBooks: TavernWorldbook[] = [];
  for (const inc of incoming) {
    const key = inc.name.trim().toLowerCase();
    const hit = key ? byName.get(key) : undefined;
    if (hit) {
      conflicts.push({
        existingId: hit.id,
        name: inc.name,
        existingEntryCount: hit.entries.length,
        incomingEntryCount: inc.entries.length,
      });
    } else {
      freshBooks.push(inc);
    }
  }
  return { conflicts, freshBooks };
};

/**
 * 按选定冲突策略合并导入的世界书列表：
 * - `overwrite`：用新条目覆盖同名书（保留原书 ID 与角色卡绑定）；
 * - `merge_entries`：同名书按条目名称/关键词去重合并（更新同名条目并追加新条目）；
 * - `keep_both`：保留现有书，将导入书重命名为「书名 (导入)」并新增。
 */
export const applyWorldbookImportWithStrategy = (
  existing: readonly TavernWorldbook[],
  incoming: readonly TavernWorldbook[],
  strategy: WorldbookImportConflictStrategy,
): {
  books: TavernWorldbook[]; primarySelectedId: string; importedBookCount: number;
  totalIncomingEntries: number; skippedBookCount: number; skippedEntryCount: number;
} => {
  const now = Date.now();
  const nextBooks = existing.map((b) => ({ ...b, entries: [...b.entries] }));
  const byNameIdx = new Map<string, number>();
  nextBooks.forEach((b, idx) => {
    const key = b.name.trim().toLowerCase();
    if (key && !byNameIdx.has(key)) byNameIdx.set(key, idx);
  });


  const usedBookIds = new Set(nextBooks.map((book) => book.id));
  const uniqueImportId = (base: string, ids: Set<string>, ordinal: number): string => {
    for (let attempt = 0; ; attempt += 1) {
      const suffix = '_import_' + now.toString(36) + '_' + ordinal + '_' + attempt;
      const id = base.slice(0, 160 - suffix.length) + suffix;
      if (ids.has(id)) continue;
      ids.add(id);
      return id;
    }
  };

  const addedBooks: TavernWorldbook[] = [];
  let primarySelectedId = '';
  let importedBookCount = 0;
  let totalIncomingEntries = 0;
  let skippedBookCount = 0;
  let skippedEntryCount = 0;

  incoming.forEach((rawInc, idx) => {
    const key = rawInc.name.trim().toLowerCase();
    const matchIdx = key ? byNameIdx.get(key) : undefined;
    const rejectBook = () => { skippedBookCount += 1; skippedEntryCount += rawInc.entries.length; };
    if (rawInc.entries.length > MAX_TAVERN_WORLDBOOK_ENTRIES && (matchIdx === undefined || strategy !== 'merge_entries')) {
      rejectBook();
      return;
    }

    if (matchIdx !== undefined && strategy === 'overwrite') {
      const target = nextBooks[matchIdx];
      nextBooks[matchIdx] = {
        ...rawInc,
        id: target.id,
        boundCardIds: target.boundCardIds,
        createdAt: target.createdAt,
        updatedAt: now,
      };
      if (!primarySelectedId) primarySelectedId = target.id;
      importedBookCount += 1;
      totalIncomingEntries += rawInc.entries.length;
      return;
    }

    if (matchIdx !== undefined && strategy === 'merge_entries') {
      const target = nextBooks[matchIdx];
      const mergedEntries = [...target.entries];
      const entryKeyOf = (e: TavernWorldbookEntry): string => (
        e.name.trim().toLowerCase() || e.keywords.map((k) => k.trim().toLowerCase()).sort().join('|')
      );
      const idxByEntryKey = new Map<string, number>();
      const usedEntryIds = new Set(mergedEntries.map((entry) => entry.id));
      let accepted = 0;
      mergedEntries.forEach((e, eIdx) => {
        const ek = entryKeyOf(e);
        if (ek && !idxByEntryKey.has(ek)) idxByEntryKey.set(ek, eIdx);
      });
      for (const incEntry of rawInc.entries) {
        const ek = entryKeyOf(incEntry);
        const existingEntryIdx = ek ? idxByEntryKey.get(ek) : undefined;
        if (existingEntryIdx !== undefined) {
          mergedEntries[existingEntryIdx] = { ...incEntry, id: mergedEntries[existingEntryIdx].id };
          accepted += 1;
        } else if (mergedEntries.length < MAX_TAVERN_WORLDBOOK_ENTRIES) {
          const id = uniqueImportId(incEntry.id, usedEntryIds, mergedEntries.length);
          if (ek) idxByEntryKey.set(ek, mergedEntries.length);
          mergedEntries.push({ ...incEntry, id });
          accepted += 1;
        } else {
          skippedEntryCount += 1;
        }
      }
      if (!accepted) { skippedBookCount += 1; return; }
      totalIncomingEntries += accepted;
      nextBooks[matchIdx] = {
        ...target,
        entries: mergedEntries.slice(0, MAX_TAVERN_WORLDBOOK_ENTRIES),
        updatedAt: now,
      };
      if (!primarySelectedId) primarySelectedId = target.id;
      importedBookCount += 1;
      return;
    }

    // keep_both 或全新书
    if (nextBooks.length + addedBooks.length >= MAX_TAVERN_WORLDBOOKS) { rejectBook(); return; }
    const renamed = matchIdx !== undefined ? `${rawInc.name.slice(0, 50)} (导入)` : rawInc.name;
    const newId = uniqueImportId(rawInc.id, usedBookIds, idx);
    totalIncomingEntries += rawInc.entries.length;
    addedBooks.push({
      ...rawInc,
      id: newId,
      name: renamed,
      updatedAt: now,
    });
    if (!primarySelectedId) primarySelectedId = newId;
    importedBookCount += 1;
  });

  const combined = [...addedBooks, ...nextBooks].slice(0, MAX_TAVERN_WORLDBOOKS);
  return {
    books: combined,
    primarySelectedId: primarySelectedId || combined[0]?.id || '',
    importedBookCount,
    totalIncomingEntries,
    skippedBookCount,
    skippedEntryCount,
  };
};

export interface WorldbookBatchReplaceOptions {
  find: string;
  replace: string;
  useRegex?: boolean;
  caseSensitive?: boolean;
  scope?: 'all' | 'content' | 'keywords' | 'name';
}

export interface WorldbookBatchReplaceResult {
  book: TavernWorldbook;
  matchedEntries: number;
  replacementCount: number;
  error?: string;
}

/**
 * 世界书词条批量查找替换（支持正文 / 关键词 / 名称，支持正则与大小写控制）。
 */
export const batchReplaceWorldbookEntries = (
  book: TavernWorldbook,
  options: WorldbookBatchReplaceOptions,
): WorldbookBatchReplaceResult => {
  const find = String(options.find || '');
  if (!find) return { book, matchedEntries: 0, replacementCount: 0 };
  const replace = String(options.replace ?? '');
  const scope = options.scope || 'all';

  let pattern: RegExp;
  try {
    if (options.useRegex) {
      if (find.length > 200) {
        return { book, matchedEntries: 0, replacementCount: 0, error: '正则表达式不能超过 200 字符' };
      }
      if (hasUnsafeWorldbookRegex(find)) {
        return { book, matchedEntries: 0, replacementCount: 0, error: '该正则表达式存在回溯卡顿风险，已安全拦截' };
      }
      pattern = new RegExp(find, options.caseSensitive ? 'g' : 'gi');
    } else {
      const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      pattern = new RegExp(escaped, options.caseSensitive ? 'g' : 'gi');
    }
  } catch (e) {
    return { book, matchedEntries: 0, replacementCount: 0, error: e instanceof Error ? `正则语法错误：${e.message}` : '正则语法错误' };
  }

  let matchedEntries = 0;
  let replacementCount = 0;

  const replaceString = (src: string): { next: string; hits: number } => {
    if (!src) return { next: src, hits: 0 };
    let hits = 0;
    const next = src.replace(pattern, (...args) => {
      hits += 1;
      if (options.useRegex) {
        // 支持 $1..$9 捕获组与 $$ 字面量
        const fullMatch = String(args[0] ?? '');
        const captures = args.slice(1, -2);
        return replace.replace(/\$(\$|&|\d)/g, (_, tok) => {
          if (tok === '$') return '$';
          if (tok === '&') return fullMatch;
          const idx = Number(tok) - 1;
          return typeof captures[idx] === 'string' ? captures[idx] : '';
        });
      }
      return replace;
    });
    return { next, hits };
  };

  const nextEntries = book.entries.map((entry) => {
    let entryHits = 0;
    let nextName = entry.name;
    let nextContent = entry.content;
    let nextKeywords = entry.keywords;
    let nextSecondary = entry.secondaryKeywords;

    if (scope === 'all' || scope === 'name') {
      const r = replaceString(entry.name);
      if (r.hits > 0) {
        nextName = r.next.slice(0, 120);
        entryHits += r.hits;
      }
    }
    if (scope === 'all' || scope === 'content') {
      const r = replaceString(entry.content);
      if (r.hits > 0) {
        nextContent = r.next.slice(0, 12_000);
        entryHits += r.hits;
      }
    }
    if (scope === 'all' || scope === 'keywords') {
      let kwChanged = false;
      const mappedKw = entry.keywords.map((kw) => {
        const r = replaceString(kw);
        if (r.hits > 0) {
          kwChanged = true;
          entryHits += r.hits;
          return r.next.trim().slice(0, 120);
        }
        return kw;
      }).filter(Boolean);
      if (kwChanged) nextKeywords = [...new Set(mappedKw)];

      let secChanged = false;
      const mappedSec = entry.secondaryKeywords.map((kw) => {
        const r = replaceString(kw);
        if (r.hits > 0) {
          secChanged = true;
          entryHits += r.hits;
          return r.next.trim().slice(0, 120);
        }
        return kw;
      }).filter(Boolean);
      if (secChanged) nextSecondary = [...new Set(mappedSec)];
    }

    if (entryHits > 0) {
      matchedEntries += 1;
      replacementCount += entryHits;
      return {
        ...entry,
        name: nextName,
        content: nextContent,
        keywords: nextKeywords,
        secondaryKeywords: nextSecondary,
      };
    }
    return entry;
  });

  if (replacementCount === 0) {
    return { book, matchedEntries: 0, replacementCount: 0 };
  }
  return {
    book: { ...book, entries: nextEntries, updatedAt: Date.now() },
    matchedEntries,
    replacementCount,
  };
};

export interface TavernWorldbookSimulatedHit {
  bookId: string;
  bookName: string;
  entryId: string;
  entryName: string;
  matchedKeyword: string;
  position: TavernWorldbookPosition;
  depth?: number;
  order: number;
  constant: boolean;
  estimatedTokens: number;
  preview: string;
}

export interface TavernWorldbookSimulationReport {
  injected: TavernWorldbookSimulatedHit[];
  dropped: TavernWorldbookDroppedMatch[];
  totalEstimatedTokens: number;
  totalBooksScanned: number;
  totalEnabledEntries: number;
}

/**
 * ST 1.19 世界书实时触发模拟器（Dry-Run Tester）：
 * 纯只读沙盒推演，使用临时 sessionKey 并在结束时立即清理，绝不污染真实会话的 Sticky / Cooldown 计时状态。
 */
export const simulateTavernWorldbooks = (
  booksValue: unknown,
  sampleText: string,
  options?: {
    cardId?: string;
    characterName?: string;
    characterTags?: string[];
    personaName?: string;
    personaId?: string;
    personaNames?: string[];
    globalTokenCap?: number;
    macroContext?: TavernMacroContext;
    includeNames?: boolean;
    maxRecursionSteps?: number;
    defaultCaseSensitive?: boolean;
    defaultMatchWholeWords?: boolean;
    defaultRecursiveScan?: boolean;
    defaultUseGroupScoring?: boolean;
    prioritizeInclusion?: boolean;
    minActivations?: number;
    minActivationsDepthMax?: number;
    insertionStrategy?: TavernWorldbookInsertionStrategy;
    vectorThreshold?: number;
    wiFormat?: string;
    wiFormatWrapAll?: boolean;
  },
): TavernWorldbookSimulationReport => {
  const books = normalizeTavernWorldbooks(booksValue);
  const activeBooks = books.filter((b) => {
    const bound = b.boundCardIds || [];
    return b.enabled && (bound.length === 0 || (options?.cardId ? bound.includes(options.cardId) : true));
  });
  const totalEnabledEntries = activeBooks.reduce(
    (sum, b) => sum + b.entries.filter((e) => e.enabled && e.content.trim()).length,
    0,
  );
  const drySessionKey = `__wb_dryrun_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const messages = String(sampleText || '')
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((content, idx) => ({ role: idx % 2 === 0 ? 'user' : 'assistant', content }));
  const sampleLower = String(sampleText || '').toLowerCase();
  const hasScanContext = Boolean(options?.characterName || options?.characterTags?.length || options?.personaName || options?.personaId || options?.personaNames?.length);
  try {
    const result = buildTavernWorldbookInjection(
      activeBooks,
      messages.length > 0 ? messages : [{ role: 'user', content: '' }],
      options?.macroContext,
      {
        cardId: options?.cardId,
        globalTokenCap: options?.globalTokenCap,
        includeNames: options?.includeNames,
        maxRecursionSteps: options?.maxRecursionSteps,
        defaultCaseSensitive: options?.defaultCaseSensitive,
        defaultMatchWholeWords: options?.defaultMatchWholeWords,
        defaultRecursiveScan: options?.defaultRecursiveScan,
        defaultUseGroupScoring: options?.defaultUseGroupScoring,
        prioritizeInclusion: options?.prioritizeInclusion,
        minActivations: options?.minActivations,
        minActivationsDepthMax: options?.minActivationsDepthMax,
        insertionStrategy: options?.insertionStrategy,
        vectorThreshold: options?.vectorThreshold,
        wiFormat: options?.wiFormat,
        wiFormatWrapAll: options?.wiFormatWrapAll,
        sessionKey: drySessionKey,
        commitTimingState: false,
        ...(hasScanContext ? {
          scanData: {
            characterName: options?.characterName,
            characterTags: options?.characterTags,
            personaName: options?.personaName,
            personaId: options?.personaId,
            personaNames: options?.personaNames,
          },
        } : {}),
      },
    );
    const droppedById = new Set(result.droppedMatches.filter((d) => d.entryId).map((d) => `${d.bookId}::${d.entryId}`));
    const droppedByName = new Set(result.droppedMatches.filter((d) => !d.entryId).map((d) => `${d.bookId}::${d.entryName}`));
    const injected: TavernWorldbookSimulatedHit[] = result.matches
      .filter((m) => !droppedById.has(`${m.bookId}::${m.entry.id}`) && !droppedByName.has(`${m.bookId}::${m.entry.name || m.entry.keywords[0] || '常驻设定'}`))
      .map((m) => {
        const cleanContent = m.entry.content.trim();
        const estimatedTokens = Math.max(1, Math.ceil(cleanContent.length / 2.2));
        const hitKw = m.entry.constant
          ? '常驻'
          : (m.entry.keywords.find((kw) => kw && sampleLower.includes(kw.toLowerCase())) || m.entry.keywords[0] || '语义/递归');
        return {
          bookId: m.bookId,
          bookName: m.bookName,
          entryId: m.entry.id,
          entryName: m.entry.name || m.entry.keywords[0] || m.entry.id,
          matchedKeyword: hitKw,
          position: m.entry.position || 'after_char',
          depth: m.entry.depth,
          order: m.entry.priority ?? 100,
          constant: Boolean(m.entry.constant),
          estimatedTokens,
          preview: cleanContent.replace(/\s+/g, ' ').slice(0, 140),
        };
      });
    const totalEstimatedTokens = injected.reduce((sum, item) => sum + item.estimatedTokens, 0);
    return {
      injected,
      dropped: result.droppedMatches,
      totalEstimatedTokens,
      totalBooksScanned: activeBooks.length,
      totalEnabledEntries,
    };
  } finally {
    resetWorldbookTimingState(drySessionKey);
  }
};

export interface TavernWorldbookGlobalSearchHit {
  bookId: string;
  bookName: string;
  bookEnabled: boolean;
  entryId: string;
  entryName: string;
  entryEnabled: boolean;
  keywords: string[];
  preview: string;
}

/**
 * 跨全部世界书全局搜索（匹配书名、条目名、主/次关键词、内容与 Outlet 名称）。
 */
export const searchAcrossAllWorldbooks = (
  books: readonly TavernWorldbook[],
  rawQuery: string,
  limit = 60,
): TavernWorldbookGlobalSearchHit[] => {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return [];
  const hits: TavernWorldbookGlobalSearchHit[] = [];
  for (const book of books) {
    const bookNameMatch = book.name.toLowerCase().includes(q);
    for (const entry of book.entries) {
      if (hits.length >= limit) return hits;
      const hit = bookNameMatch
        || entry.name.toLowerCase().includes(q)
        || entry.keywords.some((k) => k.toLowerCase().includes(q))
        || entry.secondaryKeywords.some((k) => k.toLowerCase().includes(q))
        || entry.content.toLowerCase().includes(q)
        || Boolean(entry.outletName && entry.outletName.toLowerCase().includes(q));
      if (hit) {
        hits.push({
          bookId: book.id,
          bookName: book.name,
          bookEnabled: book.enabled,
          entryId: entry.id,
          entryName: entry.name || entry.keywords[0] || entry.id,
          entryEnabled: entry.enabled,
          keywords: entry.keywords,
          preview: entry.content.replace(/\s+/g, ' ').trim().slice(0, 140),
        });
      }
    }
  }
  return hits;
};

export interface TavernWorldbookConflict {
  kind: 'duplicate_keyword' | 'duplicate_name';
  token: string;
  locations: Array<{ bookId: string; bookName: string; entryId: string; entryName: string }>;
}

/**
 * 检测全部已启用世界书之间的重复条目名与重叠触发关键词，帮重度玩家快速排查多书冲突。
 */
export const detectWorldbookConflicts = (
  books: readonly TavernWorldbook[],
  maxResults = 40,
): TavernWorldbookConflict[] => {
  const kwMap = new Map<string, Array<{ bookId: string; bookName: string; entryId: string; entryName: string }>>();
  const nameMap = new Map<string, Array<{ bookId: string; bookName: string; entryId: string; entryName: string }>>();

  for (const book of books) {
    if (!book.enabled) continue;
    for (const entry of book.entries) {
      if (!entry.enabled) continue;
      const loc = {
        bookId: book.id,
        bookName: book.name,
        entryId: entry.id,
        entryName: entry.name || entry.keywords[0] || entry.id,
      };
      const normName = entry.name.trim().toLowerCase();
      if (normName.length >= 2) {
        const list = nameMap.get(normName) || [];
        list.push(loc);
        nameMap.set(normName, list);
      }
      if (!entry.constant) {
        for (const rawKw of entry.keywords) {
          const kw = rawKw.trim().toLowerCase();
          if (kw.length < 2) continue;
          const list = kwMap.get(kw) || [];
          if (!list.some((x) => x.bookId === book.id && x.entryId === entry.id)) {
            list.push(loc);
          }
          kwMap.set(kw, list);
        }
      }
    }
  }

  const conflicts: TavernWorldbookConflict[] = [];
  for (const [token, locations] of kwMap.entries()) {
    if (locations.length >= 2) {
      conflicts.push({ kind: 'duplicate_keyword', token, locations });
    }
  }
  for (const [token, locations] of nameMap.entries()) {
    if (locations.length >= 2) {
      conflicts.push({ kind: 'duplicate_name', token, locations });
    }
  }
  return conflicts
    .sort((a, b) => b.locations.length - a.locations.length)
    .slice(0, maxResults);
};

/**
 * ST 1.19 `world-info.js`: 将当前筛选/选中的世界书词条子集导出为标准 SillyTavern World Info JSON。
 */
export const exportFilteredWorldbookSubset = (
  book: TavernWorldbook,
  entryIds: readonly string[],
): string => {
  const idSet = new Set(entryIds);
  const subset: TavernWorldbook = {
    ...book,
    name: `${book.name} (筛选子集 ${idSet.size}条)`,
    entries: book.entries.filter((e) => idSet.has(e.id)),
  };
  return JSON.stringify(exportTavernWorldbook(subset) || { entries: {} }, null, 2);
};

/**
 * ST 1.19 `/findwi` / `/getwi`：按条目名称或关键词在当前角色关联或指定名称的世界书中检索词条。
 */
export const findWorldbookEntryByQuery = (
  books: readonly TavernWorldbook[],
  query: string,
  options?: { cardId?: string; bookName?: string },
): { book: TavernWorldbook; entry: TavernWorldbookEntry } | null => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const targetBookName = String(options?.bookName || '').trim().toLowerCase();
  const candidates = books.filter((b) => {
    if (targetBookName) return b.name.trim().toLowerCase().includes(targetBookName);
    if (options?.cardId && b.boundCardIds && b.boundCardIds.length > 0) {
      return b.boundCardIds.includes(options.cardId);
    }
    return b.enabled;
  });
  const searchList = candidates.length > 0 ? candidates : books;
  for (const book of searchList) {
    const exact = book.entries.find((e) => (
      e.name.trim().toLowerCase() === q
      || e.keywords.some((k) => k.trim().toLowerCase() === q)
    ));
    if (exact) return { book, entry: exact };
  }
  for (const book of searchList) {
    const partial = book.entries.find((e) => (
      e.name.trim().toLowerCase().includes(q)
      || e.keywords.some((k) => k.trim().toLowerCase().includes(q))
    ));
    if (partial) return { book, entry: partial };
  }
  return null;
};

// Destructive operations must not reuse the fuzzy lookup or its global fallback.
export const findWorldbookEntryForDeletion = (
  books: readonly TavernWorldbook[], query: string,
  options: { cardId: string; bookName?: string },
): { book: TavernWorldbook; entry: TavernWorldbookEntry } | null => {
  const key = query.trim().toLowerCase();
  const bookKey = options.bookName?.trim().toLowerCase();
  if (!key) return null;
  const matches = books.filter((book) =>
    (!book.boundCardIds?.length || book.boundCardIds.includes(options.cardId))
      && (bookKey ? book.id.toLowerCase() === bookKey || book.name.trim().toLowerCase() === bookKey : book.enabled),
  ).flatMap((book) => book.entries.map((entry) => ({ book, entry })));
  const ids = matches.filter(({ entry }) => entry.id.toLowerCase() === key);
  if (ids.length) return ids.length === 1 ? ids[0] : null;
  const names = matches.filter(({ entry }) => entry.name.trim().toLowerCase() === key);
  return names.length === 1 ? names[0] : null;
};

/**
 * ST 1.19 `/setwi`：更新指定世界书词条正文或启停状态（不原地修改入参）。
 */
export const updateWorldbookEntryContent = (
  books: readonly TavernWorldbook[],
  bookId: string,
  entryId: string,
  patch: { content?: string; enabled?: boolean },
): TavernWorldbook[] => books.map((b) => {
  if (b.id !== bookId) return b;
  return {
    ...b,
    updatedAt: Date.now(),
    entries: b.entries.map((e) => {
      if (e.id !== entryId) return e;
      return {
        ...e,
        ...(patch.content !== undefined ? { content: patch.content.slice(0, 12_000) } : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      };
    }),
  };
});

/**
 * ST 1.19 `/createwi`：从聊天指令或脚本快速写入一条新世界书词条。
 */
export const appendQuickWorldbookEntry = (
  books: readonly TavernWorldbook[],
  params: { bookName?: string; cardId?: string; name: string; keywords: string[]; content: string },
): { books: TavernWorldbook[]; bookName: string; entry: TavernWorldbookEntry } => {
  const nextBooks = books.map((b) => ({ ...b, entries: [...b.entries] }));
  const wantedBook = String(params.bookName || '').trim().toLowerCase();
  let targetIdx = wantedBook
    ? nextBooks.findIndex((b) => b.name.trim().toLowerCase().includes(wantedBook))
    : (params.cardId
        ? nextBooks.findIndex((b) => b.boundCardIds?.includes(params.cardId!))
        : nextBooks.findIndex((b) => b.enabled));
  if (targetIdx < 0) {
    const created = createTavernWorldbook(params.bookName?.trim() || '脚本动态世界书');
    if (params.cardId) created.boundCardIds = [params.cardId];
    nextBooks.push(created);
    targetIdx = nextBooks.length - 1;
  }
  const cleanKeywords = params.keywords.map((k) => k.trim()).filter(Boolean);
  const entry: TavernWorldbookEntry = {
    ...createTavernWorldbookEntry(),
    name: params.name.trim().slice(0, 100) || cleanKeywords[0] || '动态设定',
    keywords: cleanKeywords.length > 0 ? cleanKeywords.slice(0, 20) : [params.name.trim().slice(0, 40) || '设定'],
    content: params.content.trim().slice(0, 12_000),
    enabled: true,
  };
  nextBooks[targetIdx].entries.push(entry);
  nextBooks[targetIdx].updatedAt = Date.now();
  return { books: nextBooks, bookName: nextBooks[targetIdx].name, entry };
};

export interface WorldbookOrderReindexOptions {
  /** 起始排序权重（0..99999，默认 100） */
  start: number;
  /** 步长（1..1000，默认 10） */
  step: number;
  /** 递增或递减 */
  direction: 'asc' | 'desc';
  /** 排序基准：按当前顺序 / 按标题 / 按优先级 / 按现有 order */
  sortBy: 'current' | 'name' | 'priority' | 'order';
}

/**
 * ST 1.19.0 "Apply Current Sorting"：
 * 按用户指定基准与起始值/步长/方向，一键重新编号世界书全部条目的 `order` 与 `priority`，
 * 彻底告别手动逐条改数字，并做参数边界校验。
 */
export const applyWorldbookEntryOrderReindex = (
  entries: readonly TavernWorldbookEntry[],
  options: Partial<WorldbookOrderReindexOptions>,
): { entries: TavernWorldbookEntry[]; start: number; step: number; direction: 'asc' | 'desc' } => {
  const safeStart = Number.isFinite(Number(options.start))
    ? Math.min(99_999, Math.max(0, Math.round(Number(options.start))))
    : 100;
  const safeStep = Number.isFinite(Number(options.step))
    ? Math.min(1_000, Math.max(1, Math.round(Number(options.step))))
    : 10;
  const direction: 'asc' | 'desc' = options.direction === 'desc' ? 'desc' : 'asc';
  const sortBy = options.sortBy === 'name' || options.sortBy === 'priority' || options.sortBy === 'order'
    ? options.sortBy
    : 'current';

  const ordered = [...entries];
  if (sortBy === 'name') {
    ordered.sort((a, b) => (a.name || a.keywords[0] || '').localeCompare(b.name || b.keywords[0] || '', 'zh-Hans-CN'));
  } else if (sortBy === 'priority') {
    ordered.sort((a, b) => b.priority - a.priority);
  } else if (sortBy === 'order') {
    ordered.sort((a, b) => (a.order ?? a.priority) - (b.order ?? b.priority));
  }

  const count = ordered.length;
  const reindexed = ordered.map((entry, idx) => {
    const rawOrder = direction === 'asc'
      ? safeStart + idx * safeStep
      : Math.max(0, safeStart + (count - 1 - idx) * safeStep);
    const clampedOrder = Math.min(99_999, Math.max(0, rawOrder));
    return {
      ...entry,
      order: clampedOrder,
      priority: Math.min(9_999, Math.max(0, clampedOrder)),
    };
  });

  return { entries: reindexed, start: safeStart, step: safeStep, direction };
};

/**
 * ST 1.19.0 Smart Lorebook Rename：
 * 重命名世界书时同步扫描并统计关联角色卡、人设与聊天绑定，避免改名后脱钩。
 */
export const collectWorldbookRenameImpact = (
  book: Pick<TavernWorldbook, 'id' | 'name' | 'boundCardIds'> & {
    boundPersonaIds?: string[];
    boundChatIds?: string[];
  },
  cards: ReadonlyArray<{ id: string; name: string }>,
): { boundCardNames: string[]; boundPersonaCount: number; boundChatCount: number } => {
  const cardById = new Map(cards.map((c) => [c.id, c.name]));
  const boundCardNames = (book.boundCardIds || []).map((id) => cardById.get(id) || id);
  return {
    boundCardNames,
    boundPersonaCount: book.boundPersonaIds?.length || 0,
    boundChatCount: book.boundChatIds?.length || 0,
  };
};

// ============================================================
// ST `WorldInfo Recommender` (bmen25124): AI 从剧情提炼世界书词条
// ============================================================

export interface WorldbookRecommendedEntry {
  name: string;
  keywords: string[];
  content: string;
  constant?: boolean;
}

export const buildWorldbookRecommendPrompt = (
  messages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>,
  charName: string,
  userName: string,
  existingEntryNames: readonly string[] = [],
): { systemPrompt: string; userPrompt: string } => {
  const recent = messages
    .filter((m) => !m.hiddenFromAi && (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-16)
    .map((m) => `${m.role === 'user' ? userName : charName}：${m.content.trim().slice(0, 600)}`)
    .join('\n\n');
  const existingNote = existingEntryNames.length > 0
    ? `\n已存在的词条名（请避免重复）：${existingEntryNames.slice(0, 40).join('、')}`
    : '';
  const systemPrompt = [
    '你是 SillyTavern 世界书（Lorebook）架构师。',
    '请从对话中提炼 2～5 条值得长期沉淀的设定词条（如新登场人物、关键地点、组织势力、重要道具、契约/规则、伏笔约定）。',
    '只输出严格 JSON 数组，不要输出任何额外说明或 Markdown 以外文字。',
    '格式：[{"name":"词条标题","keywords":["关键词1","关键词2"],"content":"简洁客观的设定正文（40-180字）"}]',
  ].join('\n');
  const userPrompt = `近期对话记录：\n${recent || '（暂无对话）'}${existingNote}\n\n请提炼结构化世界书词条 JSON 数组：`;
  return { systemPrompt, userPrompt };
};

export const parseWorldbookRecommendedEntries = (rawText: string): WorldbookRecommendedEntry[] => {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return [];
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : cleaned).trim();
  const tryParse = (str: string): unknown => {
    try { return JSON.parse(str); } catch { return null; }
  };
  let parsed = tryParse(candidate);
  if (!parsed) {
    const start = candidate.indexOf('[');
    const end = candidate.lastIndexOf(']');
    if (start >= 0 && end > start) parsed = tryParse(candidate.slice(start, end + 1));
  }
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).entries)
        ? (parsed as Record<string, unknown>).entries as unknown[]
        : []);
  const out: WorldbookRecommendedEntry[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name || obj.title || obj.comment || '').trim().slice(0, 80);
    const content = String(obj.content || obj.entry || '').trim().slice(0, 4_000);
    if (!name || !content) continue;
    const rawKeys = Array.isArray(obj.keywords)
      ? obj.keywords
      : (Array.isArray(obj.key) ? obj.key : (typeof obj.keywords === 'string' ? obj.keywords.split(/[,，、]+/) : []));
    const keywords = [...new Set(rawKeys.map((k) => String(k || '').trim()).filter(Boolean))].slice(0, 12);
    if (keywords.length === 0) keywords.push(name);
    const dedup = name.toLowerCase();
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    out.push({
      name,
      keywords,
      content,
      ...(obj.constant === true ? { constant: true } : {}),
    });
    if (out.length >= 8) break;
  }
  return out;
};

export const commitRecommendedWorldbookEntries = (
  books: readonly TavernWorldbook[],
  targetBookId: string | null,
  selectedEntries: readonly WorldbookRecommendedEntry[],
  fallbackBookName: string,
  cardId?: string,
): { books: TavernWorldbook[]; bookName: string; addedCount: number } => {
  if (selectedEntries.length === 0) {
    return { books: [...books], bookName: '', addedCount: 0 };
  }
  const nextBooks = books.map((b) => ({ ...b, entries: [...b.entries] }));
  let idx = targetBookId ? nextBooks.findIndex((b) => b.id === targetBookId) : -1;
  if (idx < 0) {
    const created = createTavernWorldbook(fallbackBookName.trim() || 'AI 提炼设定集');
    if (cardId) created.boundCardIds = [cardId];
    nextBooks.push(created);
    idx = nextBooks.length - 1;
  }
  const target = nextBooks[idx];
  const existingNames = new Set(target.entries.map((e) => e.name.trim().toLowerCase()));
  let addedCount = 0;
  for (const rec of selectedEntries) {
    if (target.entries.length >= MAX_TAVERN_WORLDBOOK_ENTRIES) break;
    if (existingNames.has(rec.name.trim().toLowerCase())) continue;
    existingNames.add(rec.name.trim().toLowerCase());
    target.entries.push({
      ...createTavernWorldbookEntry(),
      name: rec.name,
      keywords: rec.keywords,
      content: rec.content,
      enabled: true,
      ...(rec.constant ? { constant: true } : {}),
    });
    addedCount += 1;
  }
  if (addedCount > 0) target.updatedAt = Date.now();
  return { books: nextBooks, bookName: target.name, addedCount };
};

/**
 * 世界书词条跨书复制 / 迁移（不修改原数组，自动生成新 ID 并检查上限）。
 */
export const transferWorldbookEntryAcrossBooks = (
  books: readonly TavernWorldbook[],
  sourceBookId: string,
  entryId: string,
  targetBookId: string,
  mode: 'copy' | 'move' = 'copy',
): { books: TavernWorldbook[]; transferred: boolean; targetBookName: string; reason?: string } => {
  if (sourceBookId === targetBookId) {
    return { books: [...books], transferred: false, targetBookName: '', reason: '目标世界书与当前世界书相同' };
  }
  const source = books.find((b) => b.id === sourceBookId);
  const target = books.find((b) => b.id === targetBookId);
  if (!source || !target) {
    return { books: [...books], transferred: false, targetBookName: '', reason: '未找到源或目标世界书' };
  }
  const entry = source.entries.find((e) => e.id === entryId);
  if (!entry) {
    return { books: [...books], transferred: false, targetBookName: target.name, reason: '未找到指定词条' };
  }
  if (target.entries.length >= MAX_TAVERN_WORLDBOOK_ENTRIES) {
    return { books: [...books], transferred: false, targetBookName: target.name, reason: `目标世界书已达 ${MAX_TAVERN_WORLDBOOK_ENTRIES} 条上限` };
  }
  const cloned: TavernWorldbookEntry = {
    ...entry,
    id: `wb_e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    keywords: [...entry.keywords],
    secondaryKeywords: [...entry.secondaryKeywords],
  };
  const now = Date.now();
  const nextBooks = books.map((b) => {
    if (b.id === targetBookId) {
      return { ...b, entries: [...b.entries, cloned], updatedAt: now };
    }
    if (mode === 'move' && b.id === sourceBookId) {
      return { ...b, entries: b.entries.filter((e) => e.id !== entryId), updatedAt: now };
    }
    return b;
  });
  return { books: nextBooks, transferred: true, targetBookName: target.name };
};

// ============================================================
// ST `Lorebook Studio` & `Lorebook Manager`：关联触发图谱分析 + 文件夹分类提取
// ============================================================

export interface WorldbookRelationEdge {
  fromEntryId: string;
  fromName: string;
  toEntryId: string;
  toName: string;
  matchedKeyword: string;
}

export interface WorldbookRelationGraphReport {
  totalEnabled: number;
  edges: WorldbookRelationEdge[];
  cycles: Array<{ aName: string; bName: string }>;
  orphanNames: string[];
  hubEntries: Array<{ entryId: string; name: string; outDegree: number }>;
}

export const analyzeWorldbookRelationGraph = (
  book: Pick<TavernWorldbook, 'entries'>,
): WorldbookRelationGraphReport => {
  const enabled = (book.entries || []).filter((e) => e.enabled);
  const edges: WorldbookRelationEdge[] = [];
  const inDegree = new Map<string, number>();
  const outDegree = new Map<string, number>();
  const edgePairSet = new Set<string>();

  for (const from of enabled) {
    if (from.preventRecursion) continue;
    const contentLower = (from.content || '').toLowerCase();
    if (!contentLower) continue;
    for (const to of enabled) {
      if (to.id === from.id || to.constant || to.excludeRecursion) continue;
      const hitKw = (to.keywords || []).find((kw) => {
        const clean = kw.trim();
        return clean.length >= 2 && contentLower.includes(clean.toLowerCase());
      });
      if (hitKw) {
        edges.push({
          fromEntryId: from.id,
          fromName: from.name || from.keywords[0] || '词条',
          toEntryId: to.id,
          toName: to.name || to.keywords[0] || '词条',
          matchedKeyword: hitKw,
        });
        outDegree.set(from.id, (outDegree.get(from.id) || 0) + 1);
        inDegree.set(to.id, (inDegree.get(to.id) || 0) + 1);
        edgePairSet.add(`${from.id}->${to.id}`);
      }
    }
  }

  const cycles: Array<{ aName: string; bName: string }> = [];
  const seenCycle = new Set<string>();
  for (const edge of edges) {
    if (edgePairSet.has(`${edge.toEntryId}->${edge.fromEntryId}`)) {
      const pairKey = [edge.fromEntryId, edge.toEntryId].sort().join('::');
      if (!seenCycle.has(pairKey)) {
        seenCycle.add(pairKey);
        cycles.push({ aName: edge.fromName, bName: edge.toName });
      }
    }
  }

  const orphanNames = enabled
    .filter((e) => !e.constant && !inDegree.has(e.id) && !outDegree.has(e.id))
    .map((e) => e.name || e.keywords[0] || '未命名词条')
    .slice(0, 20);

  const hubEntries = enabled
    .map((e) => ({
      entryId: e.id,
      name: e.name || e.keywords[0] || '词条',
      outDegree: outDegree.get(e.id) || 0,
    }))
    .filter((h) => h.outDegree > 0)
    .sort((a, b) => b.outDegree - a.outDegree)
    .slice(0, 8);

  return {
    totalEnabled: enabled.length,
    edges: edges.slice(0, 40),
    cycles,
    orphanNames,
    hubEntries,
  };
};

/** 提取世界书条目的分类/文件夹名称（优先取 `group` 字段，其次识别 `[分类]` / `【分类】` 标题前缀） */
export const getWorldbookEntryFolderName = (entry: Pick<TavernWorldbookEntry, 'name' | 'group'>): string => {
  const g = (entry.group || '').split(/[,，]/)[0]?.trim();
  if (g) return g.slice(0, 20);
  const prefixMatch = (entry.name || '').trim().match(/^[\[【(（]([^\]】)）]{1,16})[\]】)）]/);
  if (prefixMatch?.[1]) return prefixMatch[1].trim();
  return '';
};

export const extractWorldbookEntryFolders = (
  entries: readonly TavernWorldbookEntry[],
): Array<{ name: string; count: number }> => {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const folder = getWorldbookEntryFolderName(entry);
    if (!folder) continue;
    counts.set(folder, (counts.get(folder) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-Hans-CN'))
    .slice(0, 12);
};

// ============================================================
// 世界书 Markdown / CSV 批量导入转换器 + 世界书全局健康体检
// ============================================================

const parseCsvLine = (line: string): string[] => {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
};

/**
 * 将 Obsidian/Notion Markdown 笔记（按 `##` / `###` 标题分段）或标准 CSV 表格一键转换为完整世界书。
 */
export const parseMarkdownOrCsvToWorldbook = (
  rawText: string,
  bookName = '批量导入设定集',
): { book: TavernWorldbook; format: 'markdown' | 'csv'; entryCount: number } => {
  const clean = String(rawText || '').replace(/^\uFEFF/, '').trim();
  const book = createTavernWorldbook(bookName.trim().slice(0, 60) || '批量导入设定集');
  if (!clean) return { book, format: 'markdown', entryCount: 0 };

  const lines = clean.split(/\r?\n/);
  const hasMdHeadings = lines.some((l) => /^#{1,3}\s+\S/.test(l.trim()));

  if (!hasMdHeadings && lines.length >= 2 && lines[0].includes(',')) {
    const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const nameIdx = Math.max(0, header.findIndex((h) => /^(?:name|title|名称|词条|标题)$/.test(h)));
    const kwIdx = header.findIndex((h) => /^(?:keywords?|keys?|关键词|触发词)$/.test(h));
    const contentIdx = header.findIndex((h) => /^(?:content|body|description|正文|内容|设定)$/.test(h));
    const groupIdx = header.findIndex((h) => /^(?:group|folder|category|分类|分组)$/.test(h));
    const constIdx = header.findIndex((h) => /^(?:constant|常驻|蓝灯)$/.test(h));
    const effectiveContentIdx = contentIdx >= 0 ? contentIdx : (kwIdx >= 0 ? Math.max(kwIdx + 1, 2) : 1);

    for (let i = 1; i < lines.length; i += 1) {
      const rawLine = lines[i].trim();
      if (!rawLine) continue;
      const cells = parseCsvLine(rawLine);
      const name = (cells[nameIdx] || '').trim().slice(0, 100);
      const content = (cells[effectiveContentIdx] || '').trim().slice(0, 12_000);
      if (!name && !content) continue;
      const rawKw = kwIdx >= 0 ? (cells[kwIdx] || '') : name;
      const keywords = rawKw.split(/[|,，;；、]+/).map((k) => k.trim()).filter(Boolean).slice(0, 20);
      const group = groupIdx >= 0 ? (cells[groupIdx] || '').trim().slice(0, 40) : '';
      const constantRaw = constIdx >= 0 ? (cells[constIdx] || '').trim().toLowerCase() : '';
      const constant = constantRaw === 'true' || constantRaw === '1' || constantRaw === 'yes' || constantRaw === '是';
      book.entries.push({
        ...createTavernWorldbookEntry(),
        name: name || keywords[0] || `词条 ${book.entries.length + 1}`,
        keywords: keywords.length > 0 ? keywords : [name || `词条${book.entries.length + 1}`],
        content: content || name,
        enabled: true,
        ...(constant ? { constant: true } : {}),
        ...(group ? { group } : {}),
      });
      if (book.entries.length >= MAX_TAVERN_WORLDBOOK_ENTRIES) break;
    }
    return { book, format: 'csv', entryCount: book.entries.length };
  }

  // Markdown 标题切分模式
  let currentTitle = '';
  let currentBody: string[] = [];
  const flushSection = () => {
    const bodyText = currentBody.join('\n').trim();
    if (!currentTitle || !bodyText) return;
    let constant = false;
    let group = '';
    const titleClean = currentTitle
      .replace(/[\[【](?:常驻|蓝灯)[\]】]/g, () => { constant = true; return ''; })
      .trim();
    const folderMatch = titleClean.match(/^[\[【]([^\]】]{1,16})[\]】]/);
    if (folderMatch?.[1]) group = folderMatch[1].trim();

    let keywords: string[] = [];
    const contentLines: string[] = [];
    for (const ln of bodyText.split('\n')) {
      const kwLine = ln.trim().match(/^(?:关键词|触发词|Keywords?|Keys?)\s*[:：]\s*(.+)$/i);
      if (kwLine && keywords.length === 0) {
        keywords = kwLine[1].split(/[,，、|;；]+/).map((k) => k.trim()).filter(Boolean).slice(0, 20);
      } else {
        contentLines.push(ln);
      }
    }
    const finalContent = contentLines.join('\n').trim();
    if (!finalContent) return;
    const strippedTitle = titleClean.replace(/^[\[【][^\]】]{1,16}[\]】]\s*/, '').trim() || titleClean;
    book.entries.push({
      ...createTavernWorldbookEntry(),
      name: titleClean.slice(0, 100),
      keywords: keywords.length > 0 ? keywords : [strippedTitle.slice(0, 40)],
      content: finalContent.slice(0, 12_000),
      enabled: true,
      ...(constant ? { constant: true } : {}),
      ...(group ? { group } : {}),
    });
  };

  for (const rawLine of lines) {
    const heading = rawLine.trim().match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      flushSection();
      currentTitle = heading[1].trim();
      currentBody = [];
    } else if (currentTitle) {
      currentBody.push(rawLine);
    }
  }
  flushSection();
  return { book, format: 'markdown', entryCount: book.entries.length };
};

export interface WorldbookHealthIssue {
  level: 'error' | 'warn' | 'tip';
  message: string;
}

export interface WorldbookHealthReport {
  score: number;
  constantTokens: number;
  keywordTokens: number;
  issues: WorldbookHealthIssue[];
}

export const auditWorldbookHealth = (book: Pick<TavernWorldbook, 'entries'>): WorldbookHealthReport => {
  const entries = book.entries || [];
  let constantTokens = 0;
  let keywordTokens = 0;
  const issues: WorldbookHealthIssue[] = [];
  let score = 100;
  let emptyCount = 0;
  let missingKwCount = 0;
  const kwOwners = new Map<string, number>();

  for (const e of entries) {
    if (!e.enabled) continue;
    const est = Math.ceil((e.content || '').length * 0.7);
    if (!e.content || !e.content.trim()) {
      emptyCount += 1;
      continue;
    }
    if (e.constant) {
      constantTokens += est;
    } else {
      keywordTokens += est;
      const kws = (e.keywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean);
      if (kws.length === 0) {
        missingKwCount += 1;
      } else {
        for (const k of new Set(kws)) {
          kwOwners.set(k, (kwOwners.get(k) || 0) + 1);
        }
      }
    }
  }

  if (missingKwCount > 0) {
    issues.push({ level: 'error', message: `${missingKwCount} 条绿灯触发词条缺少关键词，永远不会被激活` });
    score -= Math.min(30, missingKwCount * 10);
  }
  if (emptyCount > 0) {
    issues.push({ level: 'warn', message: `${emptyCount} 条已启用词条正文为空` });
    score -= Math.min(15, emptyCount * 5);
  }
  if (constantTokens > 2_500) {
    issues.push({ level: 'warn', message: `蓝灯常驻词条合计约 ${constantTokens.toLocaleString()} tok（建议 < 2000 tok），会长期挤占上下文` });
    score -= 15;
  }
  const dupKws = [...kwOwners.entries()].filter(([, c]) => c >= 3).map(([k]) => k).slice(0, 4);
  if (dupKws.length > 0) {
    issues.push({ level: 'tip', message: `高频重复关键词（≥3条共用）：${dupKws.join('、')}，建议配合互斥分组或优先级整理` });
    score -= 5;
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    constantTokens,
    keywordTokens,
    issues,
  };
};

/**
 * 将世界书导出为与 `parseMarkdownOrCsvToWorldbook` 100% 双向无损互通的 Markdown 笔记。
 */
export const exportWorldbookAsMarkdown = (book: Pick<TavernWorldbook, 'name' | 'entries'>): string => {
  const lines: string[] = [`# ${book.name || '世界书'}`, ''];
  for (const entry of book.entries || []) {
    const prefixParts: string[] = [];
    if (entry.group?.trim()) prefixParts.push(`[${entry.group.trim()}]`);
    if (entry.constant) prefixParts.push('[常驻]');
    const rawName = (entry.name || entry.keywords[0] || '未命名词条').trim();
    const headingName = prefixParts.length > 0 && !rawName.startsWith('[')
      ? `${prefixParts.join('')} ${rawName}`
      : (entry.constant && !rawName.includes('[常驻]') ? `[常驻] ${rawName}` : rawName);
    lines.push(`## ${headingName}`);
    if (entry.keywords && entry.keywords.length > 0) {
      lines.push(`关键词：${entry.keywords.join(', ')}`);
    }
    lines.push((entry.content || '').trim(), '');
  }
  return lines.join('\n').trim() + '\n';
};

const escapeCsvCell = (val: string): string => {
  const s = String(val || '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * 将世界书导出为标准 RFC-4180 CSV 表格（与 `parseMarkdownOrCsvToWorldbook` 双向互通）。
 */
export const exportWorldbookAsCsv = (book: Pick<TavernWorldbook, 'entries'>): string => {
  const rows: string[] = ['name,keywords,content,group,constant'];
  for (const entry of book.entries || []) {
    rows.push([
      escapeCsvCell(entry.name || entry.keywords[0] || ''),
      escapeCsvCell((entry.keywords || []).join('|')),
      escapeCsvCell(entry.content || ''),
      escapeCsvCell(entry.group || ''),
      entry.constant ? 'true' : 'false',
    ].join(','));
  }
  return rows.join('\n') + '\n';
};

export interface TavernWorldbookBatchPropertyPatch {
  position?: TavernWorldbookPosition;
  depth?: number;
  probability?: number;
  sticky?: number;
  cooldown?: number;
  delay?: number;
}

/**
 * 批量更新选中世界书条目的核心注入与时序属性（仅覆盖 patch 中显式指定的字段）。
 */
export const applyWorldbookBatchPropertyPatch = (
  entries: readonly TavernWorldbookEntry[],
  targetEntryIds: ReadonlySet<string>,
  patch: TavernWorldbookBatchPropertyPatch,
): { entries: TavernWorldbookEntry[]; updatedCount: number } => {
  if (targetEntryIds.size === 0) return { entries: [...entries], updatedCount: 0 };
  const hasAnyField =
    patch.position !== undefined
    || patch.depth !== undefined
    || patch.probability !== undefined
    || patch.sticky !== undefined
    || patch.cooldown !== undefined
    || patch.delay !== undefined;
  if (!hasAnyField) return { entries: [...entries], updatedCount: 0 };

  let updatedCount = 0;
  const nextEntries = entries.map((entry) => {
    if (!targetEntryIds.has(entry.id)) return entry;
    updatedCount += 1;
    const next: TavernWorldbookEntry = { ...entry };
    if (patch.position !== undefined) {
      next.position = patch.position === 'after_char' ? undefined : patch.position;
    }
    if (patch.depth !== undefined && Number.isFinite(patch.depth)) {
      next.depth = Math.min(999, Math.max(0, Math.round(patch.depth)));
    }
    if (patch.probability !== undefined && Number.isFinite(patch.probability)) {
      const clampedProb = Math.min(100, Math.max(0, Math.round(patch.probability)));
      next.probability = clampedProb >= 100 ? undefined : clampedProb;
    }
    if (patch.sticky !== undefined && Number.isFinite(patch.sticky)) {
      const val = Math.min(99, Math.max(0, Math.round(patch.sticky)));
      next.sticky = val > 0 ? val : undefined;
    }
    if (patch.cooldown !== undefined && Number.isFinite(patch.cooldown)) {
      const val = Math.min(99, Math.max(0, Math.round(patch.cooldown)));
      next.cooldown = val > 0 ? val : undefined;
    }
    if (patch.delay !== undefined && Number.isFinite(patch.delay)) {
      const val = Math.min(99, Math.max(0, Math.round(patch.delay)));
      next.delay = val > 0 ? val : undefined;
    }
    return next;
  });

  return { entries: nextEntries, updatedCount };
};

/**
 * Wave 47: ST 1.19.0「Apply Current Sorting」——按当前视图排序后的 ID 序列持久化重写每条词条的 order 数值。
 * 未出现在 orderedIds 中的其余词条自动按原顺序排在尾部，确保零遗漏；带起止值与步长合法性校验。
 */
export const applyWorldbookDisplayOrderToEntries = (
  allEntries: readonly TavernWorldbookEntry[],
  orderedIds: readonly string[],
  options?: {
    start?: number;
    step?: number;
    direction?: 'asc' | 'desc';
  },
): {
  entries: TavernWorldbookEntry[];
  start: number;
  step: number;
  direction: 'asc' | 'desc';
  preview: Array<{ id: string; name: string; oldOrder: number; newOrder: number }>;
} => {
  const start = Math.max(0, Math.min(99_999, Math.round(Number(options?.start ?? 100) || 0)));
  const step = Math.max(1, Math.min(1_000, Math.round(Number(options?.step ?? 10) || 1)));
  const direction: 'asc' | 'desc' = options?.direction === 'desc' ? 'desc' : 'asc';
  const byId = new Map<string, TavernWorldbookEntry>();
  for (const e of allEntries) byId.set(e.id, e);
  const seen = new Set<string>();
  const sequence: TavernWorldbookEntry[] = [];
  for (const id of orderedIds) {
    const found = byId.get(id);
    if (found && !seen.has(id)) {
      seen.add(id);
      sequence.push(found);
    }
  }
  for (const e of allEntries) {
    if (!seen.has(e.id)) {
      seen.add(e.id);
      sequence.push(e);
    }
  }
  const total = sequence.length;
  const preview: Array<{ id: string; name: string; oldOrder: number; newOrder: number }> = [];
  const nextEntries = sequence.map((entry, idx) => {
    const rank = direction === 'asc' ? idx : Math.max(0, total - 1 - idx);
    const newOrder = Math.min(999_999, start + rank * step);
    const oldOrder = typeof entry.priority === 'number' && Number.isFinite(entry.priority)
      ? entry.priority
      : (typeof entry.order === 'number' && Number.isFinite(entry.order) ? entry.order : 100);
    if (preview.length < 5) {
      preview.push({
        id: entry.id,
        name: entry.name || entry.keywords[0] || `条目 #${idx + 1}`,
        oldOrder,
        newOrder,
      });
    }
    return {
      ...entry,
      order: newOrder,
      priority: newOrder,
    };
  });
  return { entries: nextEntries, start, step, direction, preview };
};

/**
 * Wave 47: 批量跨书复制或迁移多条世界书词条。
 */
export const batchTransferWorldbookEntriesAcrossBooks = (
  books: readonly TavernWorldbook[],
  sourceBookId: string,
  entryIds: readonly string[],
  targetBookId: string,
  mode: 'copy' | 'move',
): {
  books: TavernWorldbook[];
  transferredCount: number;
  targetBookName?: string;
  reason?: string;
} => {
  if (!sourceBookId || !targetBookId || sourceBookId === targetBookId) {
    return { books: [...books], transferredCount: 0, reason: '源世界书与目标世界书不能相同' };
  }
  const idSet = new Set(entryIds.filter(Boolean));
  if (idSet.size === 0) {
    return { books: [...books], transferredCount: 0, reason: '请先选择要操作的词条' };
  }
  const srcBook = books.find((b) => b.id === sourceBookId);
  const dstBook = books.find((b) => b.id === targetBookId);
  if (!srcBook || !dstBook) {
    return { books: [...books], transferredCount: 0, reason: '未找到对应的世界书' };
  }
  const matched = srcBook.entries.filter((e) => idSet.has(e.id));
  if (matched.length === 0) {
    return { books: [...books], transferredCount: 0, reason: '源世界书中未找到目标词条' };
  }
  if (dstBook.entries.length + matched.length > MAX_TAVERN_WORLDBOOK_ENTRIES) {
    return { books: [...books], transferredCount: 0, targetBookName: dstBook.name, reason: '目标世界书容量不足，未移动或复制任何词条' };
  }
  const now = Date.now();
  const clonedEntries: TavernWorldbookEntry[] = matched.map((entry, idx) => ({
    ...entry,
    id: `wb_e_${now.toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    keywords: [...entry.keywords],
    secondaryKeywords: [...entry.secondaryKeywords],
    ...(entry.triggers ? { triggers: [...entry.triggers] } : {}),
    ...(entry.decorators ? { decorators: [...entry.decorators] } : {}),
    ...(entry.characterFilter
      ? {
          characterFilter: {
            ...entry.characterFilter,
            ...(entry.characterFilter.names ? { names: [...entry.characterFilter.names] } : {}),
            ...(entry.characterFilter.tags ? { tags: [...entry.characterFilter.tags] } : {}),
          },
        }
      : {}),
  }));
  const nextBooks = books.map((book) => {
    if (book.id === targetBookId) {
      return {
        ...book,
        entries: [...book.entries, ...clonedEntries],
        updatedAt: now,
      };
    }
    if (mode === 'move' && book.id === sourceBookId) {
      return {
        ...book,
        entries: book.entries.filter((e) => !idSet.has(e.id)),
        updatedAt: now,
      };
    }
    return book;
  });
  return {
    books: nextBooks,
    transferredCount: clonedEntries.length,
    targetBookName: dstBook.name,
  };
};

/**
 * Wave 49 (ST 1.17.0 `relink lorebooks across all characters`):
 * 将源世界书的所有角色绑定（`boundCardIds` 与角色卡 `linkedWorldbookId`）一键迁移/重绑到目标世界书。
 */
export const migrateWorldbookCardBindings = (
  books: readonly TavernWorldbook[],
  sourceBookId: string,
  targetBookId: string,
  allCards: ReadonlyArray<{ id: string; linkedWorldbookId?: string }>,
): {
  books: TavernWorldbook[];
  relinkedCardIds: string[];
  migratedBoundIds: string[];
  targetBookName?: string;
  reason?: string;
} => {
  if (!sourceBookId || !targetBookId || sourceBookId === targetBookId) {
    return { books: [...books], relinkedCardIds: [], migratedBoundIds: [], reason: '源世界书与目标世界书不能相同' };
  }
  const srcBook = books.find((b) => b.id === sourceBookId);
  const dstBook = books.find((b) => b.id === targetBookId);
  if (!srcBook || !dstBook) {
    return { books: [...books], relinkedCardIds: [], migratedBoundIds: [], reason: '未找到对应的世界书' };
  }
  const relinkedCardIds = allCards
    .filter((c) => c.linkedWorldbookId === sourceBookId)
    .map((c) => c.id);
  const srcBound = Array.isArray(srcBook.boundCardIds) ? srcBook.boundCardIds : [];
  const migratedBoundIds = [...new Set([...srcBound, ...relinkedCardIds])];
  if (migratedBoundIds.length === 0) {
    return { books: [...books], relinkedCardIds: [], migratedBoundIds: [], targetBookName: dstBook.name, reason: `《${srcBook.name}》尚未绑定任何角色卡` };
  }
  // An unbound destination is global already. Do not turn it into an exclusive book.
  const merged = dstBook.boundCardIds?.length ? [...new Set([...dstBook.boundCardIds, ...migratedBoundIds])] : undefined;
  if (merged && merged.length > 50) {
    return { books: [...books], relinkedCardIds: [], migratedBoundIds: [], reason: '目标世界书绑定已超 50 张上限，未迁移' };
  }
  const now = Date.now();
  const nextBooks = books.map((book) => {
    if (book.id === targetBookId) {
      return { ...book, boundCardIds: merged, updatedAt: now };
    }
    if (book.id === sourceBookId && srcBound.length > 0) {
      return { ...book, boundCardIds: undefined, enabled: false, updatedAt: now };
    }
    return book;
  });
  return {
    books: nextBooks,
    relinkedCardIds,
    migratedBoundIds,
    targetBookName: dstBook.name,
  };
};

/**
 * Wave 50 (ST `world-info.js`): 深拷贝克隆整本世界书（含全部条目重新分配 ID，解除原书角色卡独占绑定避免误冲突）。
 */
export const duplicateWorldbook = (
  books: readonly TavernWorldbook[],
  bookId: string,
): { books: TavernWorldbook[]; duplicated: TavernWorldbook | null; reason?: 'not-found' | 'limit' } => {
  const idx = books.findIndex((b) => b.id === bookId);
  if (idx < 0) return { books: [...books], duplicated: null, reason: 'not-found' };
  if (books.length >= MAX_TAVERN_WORLDBOOKS) {
    return { books: [...books], duplicated: null, reason: 'limit' };
  }
  const src = books[idx];
  const now = Date.now();
  const baseName = (src.name || '世界书').replace(/\s*\(副本(?:\s*\d+)?\)\s*$/, '').trim() || '世界书';
  const existing = new Set(books.map((b) => b.name.trim()));
  let name = `${baseName} (副本)`;
  let n = 2;
  while (existing.has(name)) {
    name = `${baseName} (副本 ${n})`;
    n += 1;
  }
  const cloned: TavernWorldbook = {
    ...src,
    id: `wb_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: name.slice(0, 60),
    boundCardIds: src.boundCardIds ? [...src.boundCardIds] : undefined,
    updatedAt: now,
    entries: src.entries.map((entry, i) => ({
      ...entry,
      id: `wb_e_${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      keywords: [...entry.keywords],
      secondaryKeywords: [...entry.secondaryKeywords],
      ...(entry.triggers ? { triggers: [...entry.triggers] } : {}),
      ...(entry.decorators ? { decorators: [...entry.decorators] } : {}),
      ...(entry.characterFilter
        ? {
            characterFilter: {
              ...entry.characterFilter,
              ...(entry.characterFilter.names ? { names: [...entry.characterFilter.names] } : {}),
              ...(entry.characterFilter.tags ? { tags: [...entry.characterFilter.tags] } : {}),
              ...(entry.characterFilter.requiredNames ? { requiredNames: [...entry.characterFilter.requiredNames] } : {}),
              ...(entry.characterFilter.requiredTags ? { requiredTags: [...entry.characterFilter.requiredTags] } : {}),
              ...(entry.characterFilter.excludedNames ? { excludedNames: [...entry.characterFilter.excludedNames] } : {}),
              ...(entry.characterFilter.excludedTags ? { excludedTags: [...entry.characterFilter.excludedTags] } : {}),
            },
          }
        : {}),
      ...(entry.personaFilter
        ? {
            personaFilter: {
              ...entry.personaFilter,
              ...(entry.personaFilter.names ? { names: [...entry.personaFilter.names] } : {}),
              ...(entry.personaFilter.requiredNames ? { requiredNames: [...entry.personaFilter.requiredNames] } : {}),
              ...(entry.personaFilter.excludedNames ? { excludedNames: [...entry.personaFilter.excludedNames] } : {}),
            },
          }
        : {}),
    })),
  };
  const next = [...books];
  next.splice(idx + 1, 0, cloned);
  return { books: next, duplicated: cloned };
};
