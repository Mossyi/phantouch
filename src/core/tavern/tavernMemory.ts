import { stripThinkingArtifacts } from './tavernTextSanitizer';
import { immersiveHistoryText } from './immersiveEnvelope';
import type { TavernGenerationConfig } from './tavernGeneration';
import {
  resolveMemorySummaryStyleInstruction,
  type TavernMemorySummaryStyleId,
} from './tavernMemorySummaryStyles';

export const TAVERN_MEMORY_SUMMARY_MAX_LENGTH = 8_000;
export const TAVERN_MEMORY_PINNED_MAX_LENGTH = 4_000;
export const TAVERN_MEMORY_AUTO_MIN_MESSAGES = 6;
export const TAVERN_MEMORY_AUTO_MAX_MESSAGES = 40;
export const MAX_TAVERN_EPISODIC_CHUNKS = 32;

export interface TavernEpisodicChunk {
  id: string;
  chapterTitle: string;
  summary: string;
  keywords: string[];
  pinned?: boolean;
  rangeLabel?: string;
  createdAt: number;
}

export interface TavernMemoryState {
  enabled: boolean;
  autoSummarize: boolean;
  autoEveryMessages: number;
  pinnedMemory: string;
  summary: string;
  previousSummary: string;
  summarizedThroughMessageId?: string;
  updatedAt?: number;
  /** false 表示摘要已失效，仍保留原文但不再注入。缺省视为有效，兼容旧存档。 */
  summaryValid?: boolean;
  summaryFingerprint?: string;
  staleSummary?: string;
  unplacedSummary?: string;
  sessionId?: string;
  recallEnabled?: boolean;
  blockedMessageIds?: string[];
  /** RisuAI HypaMemory v3 章节分卷记忆 */
  episodicChunks?: TavernEpisodicChunk[];
  /** ST 1.19 `extensions/memory` 摘要注入位置：默认系统提示词 / 提示词前 / 聊天内 @D 深度 */
  injectionPosition?: 'in_prompt' | 'before_prompt' | 'in_chat';
  /** 当 injectionPosition === 'in_chat' 时的深度（0..20，默认 2） */
  injectionDepth?: number;
  /** 当 injectionPosition === 'in_chat' 时的消息角色 */
  injectionRole?: 'system' | 'user' | 'assistant';
  /** ST 1.19 `extensions/memory` 自定义摘要总结提示词（留空使用内置标准剧情总结模板） */
  customSummaryPrompt?: string;
  /** 角色卡专属上下文窗口上限（4,096..1,048,576 Tokens；缺省时跟随全局设置） */
  contextWindowTokens?: number;
  /** 角色卡专属最大携带历史消息条数（20..2,000 条；缺省时跟随全局设置） */
  historyMessages?: number;
  /** ST 1.19 `extensions/memory: memoryFrozen`：锁定当前摘要，防止自动总结覆写用户手动精修的剧情笔记 */
  memoryFrozen?: boolean;
  /** ST 1.19 `extensions/memory: scan`：允许长期记忆摘要参与世界书关键词扫描，自动唤醒旧人物/地名设定 */
  scanSummaryForWorldInfo?: boolean;
  /** ST 1.19 `extensions/memory: SkipWIAN`：总结时跳过世界书与作者注释背景，防止把世界观误总结为刚发生的剧情 */
  skipWorldInfoAndNoteInSummary?: boolean;
  /** ST 1.19 `extensions/memory: promptForceWords`：按新增对话字数阈值自动触发总结（0=关闭，500..20000 字） */
  promptForceWords?: number;
  /** Wave 46: ST `extensions/memory: template` 自定义摘要注入包装模板（含 `{{summary}}` 占位符） */
  summaryTemplate?: string;
  /** Wave 46: ST `extensions/memory: overrideResponseLength` 摘要生成独立最大输出 Token 上限（0=跟随全局，128..8192） */
  overrideResponseLength?: number;
}

export const TAVERN_MEMORY_SUMMARY_PRESETS: Array<{ id: string; label: string; prompt: string }> = [
  {
    id: 'timeline',
    label: '标准剧情时间线',
    prompt: '只输出更新后的摘要正文，不要扮演角色，不要解释。按时间顺序保留：1. 称谓与长期约定；2. 关键事件与场景转折；3. 情感与关系演进；4. 玩家偏好与禁忌；5. 当前悬念与下一步承诺。控制在 3500 字以内。',
  },
  {
    id: 'romance',
    label: '细腻情感与关系',
    prompt: '只输出更新后的情感与关系档案，不要扮演角色。重点提炼：双方称呼变化、心动/冲突节点、彼此信任度与秘密、共同回忆、未说出口的心结与当下情绪状态。控制在 3000 字以内。',
  },
  {
    id: 'rpg',
    label: 'RPG 任务与道具清单',
    prompt: '只输出结构化冒险记录，不要扮演角色。分栏整理：【当前地点与时间】【进行中任务与目标】【持有关键道具与线索】【重要 NPC 与阵营关系】【近期战果与状态变化】。控制在 3000 字以内。',
  },
];

export interface TavernMemoryMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  speakerCardId?: string;
  hiddenFromAi?: boolean;
}

/** Error notices are local UI rows, not character replies. A successful swipe can reuse the same ID. */
export const isTavernGenerationNotice = (message: { id?: string; role: string; content: string }): boolean =>
  message.role === 'assistant' && /^(?:msg_err|scene_error)_/.test(message.id || '')
  && /^（(?:多人)?酒馆连接异常\s*[:：]/.test(message.content);

export const isTavernModelHistoryMessage = (message: { id?: string; role: string; content: string; hiddenFromAi?: boolean }): boolean =>
  !message.hiddenFromAi && !isTavernGenerationNotice(message);

/** For implicit continuation, never jump back across a more recent user turn. */
export const getLatestTavernContinuableAssistant = <T extends TavernMemoryMessage>(messages: readonly T[]): T | undefined => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === 'user') break;
    if (message.role === 'assistant' && isTavernModelHistoryMessage(message) && message.content.trim()) return message;
  }
  return undefined;
};

export const DEFAULT_TAVERN_MEMORY_STATE: TavernMemoryState = {
  enabled: true,
  autoSummarize: false,
  autoEveryMessages: 12,
  pinnedMemory: '',
  summary: '',
  previousSummary: '',
};

const cleanText = (value: unknown, maxLength: number): string => (
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
);

export const normalizeTavernMemoryState = (value: unknown): TavernMemoryState => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const autoEvery = Number(raw.autoEveryMessages);
  const updatedAt = Number(raw.updatedAt);
  return {
    enabled: raw.enabled !== false,
    autoSummarize: raw.autoSummarize === true,
    autoEveryMessages: Number.isFinite(autoEvery)
      ? Math.min(TAVERN_MEMORY_AUTO_MAX_MESSAGES, Math.max(TAVERN_MEMORY_AUTO_MIN_MESSAGES, Math.round(autoEvery)))
      : DEFAULT_TAVERN_MEMORY_STATE.autoEveryMessages,
    pinnedMemory: cleanText(raw.pinnedMemory, TAVERN_MEMORY_PINNED_MAX_LENGTH),
    summary: cleanText(raw.summary, TAVERN_MEMORY_SUMMARY_MAX_LENGTH),
    previousSummary: cleanText(raw.previousSummary, TAVERN_MEMORY_SUMMARY_MAX_LENGTH),
    summarizedThroughMessageId: cleanText(raw.summarizedThroughMessageId, 200) || undefined,
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : undefined,
    summaryValid: raw.summaryValid === false ? false : undefined,
    summaryFingerprint: cleanText(raw.summaryFingerprint, 64) || undefined,
    staleSummary: cleanText(raw.staleSummary, TAVERN_MEMORY_SUMMARY_MAX_LENGTH),
    unplacedSummary: cleanText(raw.unplacedSummary, TAVERN_MEMORY_SUMMARY_MAX_LENGTH),
    sessionId: cleanText(raw.sessionId, 80) || undefined,
    recallEnabled: raw.recallEnabled === false ? false : undefined,
    blockedMessageIds: Array.isArray(raw.blockedMessageIds)
      ? [...new Set(raw.blockedMessageIds.filter((id): id is string => typeof id === 'string').map((id) => id.trim()).filter((id) => /^[a-zA-Z0-9_-]{1,160}$/.test(id)))].slice(0, 200)
      : [],
    episodicChunks: Array.isArray(raw.episodicChunks)
      ? raw.episodicChunks
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
          .slice(0, MAX_TAVERN_EPISODIC_CHUNKS)
          .map((item, idx) => ({
            id: cleanText(item.id, 80) || `ep_${idx}`,
            chapterTitle: cleanText(item.chapterTitle, 60) || `第 ${idx + 1} 卷`,
            summary: cleanText(item.summary, 1_500),
            keywords: Array.isArray(item.keywords)
              ? item.keywords.filter((k): k is string => typeof k === 'string').map((k) => k.trim().slice(0, 40)).filter(Boolean).slice(0, 40)
              : [],
            pinned: item.pinned === true,
            rangeLabel: cleanText(item.rangeLabel, 40) || undefined,
            createdAt: Number.isFinite(Number(item.createdAt)) && Number(item.createdAt) > 0 ? Math.round(Number(item.createdAt)) : Date.now(),
          }))
          .filter((item) => Boolean(item.summary))
      : [],
    ...(raw.injectionPosition === 'in_prompt' || raw.injectionPosition === 'before_prompt' || raw.injectionPosition === 'in_chat'
      ? { injectionPosition: raw.injectionPosition }
      : {}),
    ...(raw.injectionDepth !== undefined && raw.injectionDepth !== null && raw.injectionDepth !== '' && Number.isFinite(Number(raw.injectionDepth))
      ? { injectionDepth: Math.min(20, Math.max(0, Math.round(Number(raw.injectionDepth)))) }
      : {}),
    ...(raw.injectionRole === 'system' || raw.injectionRole === 'user' || raw.injectionRole === 'assistant'
      ? { injectionRole: raw.injectionRole }
      : {}),
    ...(cleanText(raw.customSummaryPrompt, 1_500)
      ? { customSummaryPrompt: cleanText(raw.customSummaryPrompt, 1_500) }
      : {}),
    ...(raw.contextWindowTokens !== undefined && raw.contextWindowTokens !== null && Number.isFinite(Number(raw.contextWindowTokens)) && Number(raw.contextWindowTokens) > 0
      ? { contextWindowTokens: Math.min(1_048_576, Math.max(4_096, Math.round(Number(raw.contextWindowTokens)))) }
      : {}),
    ...(raw.historyMessages !== undefined && raw.historyMessages !== null && Number.isFinite(Number(raw.historyMessages)) && Number(raw.historyMessages) > 0
      ? { historyMessages: Math.min(2_000, Math.max(20, Math.round(Number(raw.historyMessages)))) }
      : {}),
    ...(raw.memoryFrozen === true ? { memoryFrozen: true } : {}),
    ...(raw.scanSummaryForWorldInfo === true ? { scanSummaryForWorldInfo: true } : {}),
    ...(raw.skipWorldInfoAndNoteInSummary === false ? { skipWorldInfoAndNoteInSummary: false } : raw.skipWorldInfoAndNoteInSummary === true ? { skipWorldInfoAndNoteInSummary: true } : {}),
    ...(raw.promptForceWords !== undefined && raw.promptForceWords !== null && Number.isFinite(Number(raw.promptForceWords)) && Number(raw.promptForceWords) > 0
      ? { promptForceWords: Math.min(20_000, Math.max(500, Math.round(Number(raw.promptForceWords)))) }
      : {}),
    ...(cleanText(raw.summaryTemplate, 300)
      ? { summaryTemplate: cleanText(raw.summaryTemplate, 300) }
      : {}),
    ...(raw.overrideResponseLength !== undefined && raw.overrideResponseLength !== null && Number.isFinite(Number(raw.overrideResponseLength)) && Number(raw.overrideResponseLength) > 0
      ? { overrideResponseLength: Math.min(8_192, Math.max(128, Math.round(Number(raw.overrideResponseLength)))) }
      : {}),
  };
};

/**
 * 将角色卡专属上下文上限与历史条数覆盖合入全局生成配置（缺省字段自动跟随全局）。
 */
export const resolveCardGenerationConfig = (
  base: TavernGenerationConfig,
  memory?: Pick<TavernMemoryState, 'contextWindowTokens' | 'historyMessages'> | null,
): TavernGenerationConfig => {
  if (!memory) return base;
  const ctxTokens = memory.contextWindowTokens !== undefined && Number.isFinite(Number(memory.contextWindowTokens)) && Number(memory.contextWindowTokens) > 0
    ? Math.min(1_048_576, Math.max(4_096, Math.round(Number(memory.contextWindowTokens))))
    : undefined;
  const histMsgs = memory.historyMessages !== undefined && Number.isFinite(Number(memory.historyMessages)) && Number(memory.historyMessages) > 0
    ? Math.min(2_000, Math.max(20, Math.round(Number(memory.historyMessages))))
    : undefined;
  if (ctxTokens === undefined && histMsgs === undefined) return base;
  return {
    ...base,
    ...(ctxTokens !== undefined ? { contextWindowTokens: ctxTokens } : {}),
    ...(histMsgs !== undefined ? { historyMessages: histMsgs } : {}),
  };
};

export const createEpisodicChunk = (
  summary: string,
  chapterTitle?: string,
  rangeLabel?: string,
): TavernEpisodicChunk | null => {
  const cleanSummary = cleanText(summary, 1_500);
  if (!cleanSummary) return null;
  const asciiWords = (cleanSummary.match(/[a-zA-Z0-9_-]{3,20}/g) || []).map((w) => w.toLowerCase());
  const cjkChars = cleanSummary.replace(/[^\u4e00-\u9fff]/g, '');
  const cjkBigrams: string[] = [];
  for (let i = 0; i + 1 < cjkChars.length && cjkBigrams.length < 32; i += 1) {
    cjkBigrams.push(cjkChars.slice(i, i + 2));
  }
  const words = [...new Set([...asciiWords, ...cjkBigrams])].slice(0, 40);
  return {
    id: `ep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    chapterTitle: cleanText(chapterTitle, 60) || `章节分卷`,
    summary: cleanSummary,
    keywords: words,
    pinned: false,
    rangeLabel: cleanText(rangeLabel, 40) || undefined,
    createdAt: Date.now(),
  };
};

export const selectRelevantEpisodicChunks = (
  chunks: TavernEpisodicChunk[] | undefined,
  queryText: string,
  maxChunks = 3,
): TavernEpisodicChunk[] => {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];
  const pinned = chunks.filter((c) => c.pinned);
  const queryLower = String(queryText || '').toLowerCase();
  const queryAscii = (queryLower.match(/[a-z0-9_-]{3,20}/g) || []);
  const queryCjk = queryLower.replace(/[^\u4e00-\u9fff]/g, '');
  const queryBigrams: string[] = [];
  for (let i = 0; i + 1 < queryCjk.length && queryBigrams.length < 48; i += 1) {
    queryBigrams.push(queryCjk.slice(i, i + 2));
  }
  const queryTerms = [...new Set([...queryAscii, ...queryBigrams])];
  const scored = chunks
    .filter((c) => !c.pinned)
    .map((chunk) => {
      let score = 0;
      const summaryLower = chunk.summary.toLowerCase();
      for (const kw of chunk.keywords) {
        if (kw && queryLower.includes(kw.toLowerCase())) score += 2;
      }
      for (const term of queryTerms) {
        if (term && summaryLower.includes(term)) score += 1;
      }
      if (chunk.chapterTitle && queryLower.includes(chunk.chapterTitle.toLowerCase())) score += 3;
      return { chunk, score };
    })
    .sort((a, b) => b.score - a.score || b.chunk.createdAt - a.chunk.createdAt);

  const selected: TavernEpisodicChunk[] = [...pinned.slice(0, maxChunks)];
  for (const item of scored) {
    if (selected.length >= maxChunks) break;
    if (item.score > 0 || selected.length === 0) selected.push(item.chunk);
  }
  return selected;
};

export const buildTavernMemoryContext = (value: unknown, recentQueryText = ''): string => {
  const state = normalizeTavernMemoryState(value);
  const summary = state.summaryValid === false ? '' : state.summary;
  const episodic = selectRelevantEpisodicChunks(state.episodicChunks, recentQueryText, 3);
  if (!state.enabled || (!state.pinnedMemory && !summary && episodic.length === 0)) return '';
  const episodicText = episodic.length > 0
    ? `过往章节分卷（HypaMemory 动态召回）：\n${episodic.map((ep) => `• [${ep.chapterTitle}${ep.pinned ? ' · 钉选' : ''}] ${ep.summary}`).join('\n')}`
    : '';
  const formattedSummary = summary
    ? (state.summaryTemplate && /\{\{summary\}\}/i.test(state.summaryTemplate)
        ? state.summaryTemplate.replace(/\{\{summary\}\}/gi, () => summary)
        : `当前分支剧情摘要：\n${summary}`)
    : '';
  return [
    '【酒馆长期记忆】',
    state.pinnedMemory ? `固定事实（玩家维护，跨分支保留）：\n${state.pinnedMemory}` : '',
    episodicText,
    formattedSummary,
    '这些内容只用于保持人物关系与剧情连续性。若与玩家当前消息冲突，以当前消息为准；不得把记忆中的设备描写当成当前硬件命令，也不得声称重放了历史动作。',
  ].filter(Boolean).join('\n\n').slice(0, TAVERN_MEMORY_PINNED_MAX_LENGTH + TAVERN_MEMORY_SUMMARY_MAX_LENGTH + 2_500);
};

const findSummaryStart = (messages: TavernMemoryMessage[], state: TavernMemoryState, maxScan = 200): number => {
  if (!state.summarizedThroughMessageId || state.summaryValid === false) return Math.max(0, messages.length - maxScan);
  const index = messages.findIndex((message) => message.id === state.summarizedThroughMessageId);
  return index >= 0 ? index + 1 : Math.max(0, messages.length - maxScan);
};

export const getTavernMemoryPendingMessages = (
  messages: TavernMemoryMessage[],
  value: unknown,
  maxMessages = 120,
): TavernMemoryMessage[] => {
  const state = normalizeTavernMemoryState(value);
  return messages
    .slice(findSummaryStart(messages, state, 200))
    .filter((message) => isTavernModelHistoryMessage(message) && (message.role === 'user' || message.role === 'assistant') && cleanText(message.content, 1).length > 0)
    .slice(0, Math.max(1, Math.min(200, Math.round(maxMessages))));
};

export const shouldAutoSummarizeTavernMemory = (
  messages: TavernMemoryMessage[],
  value: unknown,
): boolean => {
  const state = normalizeTavernMemoryState(value);
  if (!state.enabled || !state.autoSummarize || state.memoryFrozen) return false;
  const pending = getTavernMemoryPendingMessages(messages, state, 100);
  if (pending.length === 0) return false;
  if (pending.filter((message) => message.role === 'assistant').length >= state.autoEveryMessages) {
    return true;
  }
  if (state.promptForceWords && state.promptForceWords >= 500) {
    const pendingChars = pending.reduce((sum, m) => sum + cleanText(m.content, 8_000).length, 0);
    if (pendingChars >= state.promptForceWords) return true;
  }
  return false;
};

export const buildTavernMemorySummaryRequest = (
  characterName: string,
  messages: TavernMemoryMessage[],
  value: unknown,
  styleOptions?: {
    memorySummaryStyle?: TavernMemorySummaryStyleId;
    customMemorySummaryPrompt?: string;
  },
): { prompt: string; throughMessageId?: string; pendingCount: number } => {
  const state = normalizeTavernMemoryState(value);
  const pending = getTavernMemoryPendingMessages(messages, state, 100);
  const MAX_TRANSCRIPT_CHARS = 100_000;
  const included: TavernMemoryMessage[] = [];
  const transcriptParts: string[] = [];
  let totalChars = 0;
  for (const message of pending) {
    const speaker = message.role === 'user' ? '玩家' : characterName || '角色';
    const line = `${speaker}：${cleanText(message.role === 'assistant' ? immersiveHistoryText(message.content) : message.content, 4_000)}`;
    const nextSize = totalChars + (transcriptParts.length > 0 ? 2 : 0) + line.length;
    if (included.length > 0 && nextSize > MAX_TRANSCRIPT_CHARS) {
      break;
    }
    const safeLine = included.length === 0 && line.length > MAX_TRANSCRIPT_CHARS
      ? line.slice(0, MAX_TRANSCRIPT_CHARS)
      : line;
    transcriptParts.push(safeLine);
    included.push(message);
    totalChars += (transcriptParts.length > 1 ? 2 : 0) + safeLine.length;
  }
  const transcript = transcriptParts.join('\n\n');
  const hasGlobalStyleOverride = Boolean(
    styleOptions?.memorySummaryStyle
    && styleOptions.memorySummaryStyle !== 'chronicle'
    && (styleOptions.memorySummaryStyle !== 'custom' || Boolean(styleOptions.customMemorySummaryPrompt?.trim())),
  );
  const summaryInstruction = state.customSummaryPrompt
    ? `${state.customSummaryPrompt}\n不得把历史设备动作改写成当前命令。`
    : hasGlobalStyleOverride
      ? `${resolveMemorySummaryStyleInstruction(styleOptions?.memorySummaryStyle, styleOptions?.customMemorySummaryPrompt)}\n只输出更新后的摘要正文，不要扮演角色，不要解释。不得把历史设备动作改写成当前命令。控制在 3500 个中文字符以内。`
      : '只输出更新后的摘要正文，不要扮演角色，不要解释。必须系统性保留：\n1. 称谓习惯、长期约定与核心契约关系；\n2. 关键剧情脉络、已发生的大事件与重要场景转折；\n3. 角色情感与心境演进、彼此共享的秘密与羁绊；\n4. 玩家专属偏好、身体或心理禁忌与特殊习惯；\n5. 当前正在进行的事件、未解决的悬念与下一步承诺。\n删除无意义闲聊、临时重复琐碎措辞与已经失效的状态。不得把历史设备动作改写成当前命令。控制在 3500 个中文字符以内。';
  return {
    prompt: [
      `请更新角色「${cleanText(characterName, 100) || '当前角色'}」与玩家的长期剧情摘要。`,
      state.summary && state.summaryValid !== false ? `【上一版摘要】\n${state.summary}` : '【上一版摘要】\n暂无。',
      `【新增对话】\n${transcript || '暂无新增对话。'}`,
      summaryInstruction,
    ].join('\n\n'),
    throughMessageId: included.at(-1)?.id,
    pendingCount: included.length,
  };
};

export const applyTavernMemorySummary = (
  value: unknown,
  summary: unknown,
  throughMessageId?: unknown,
  originalSummary?: unknown,
  updatedAt = Date.now(),
  options?: { force?: boolean },
): TavernMemoryState => {
  const state = normalizeTavernMemoryState(value);
  if (state.memoryFrozen && !options?.force) return state;
  const nextSummary = cleanText(stripThinkingArtifacts(typeof summary === 'string' ? summary : '', false), TAVERN_MEMORY_SUMMARY_MAX_LENGTH);
  if (!nextSummary) return state;
  if (originalSummary !== undefined && state.summary !== originalSummary) return state;
  return normalizeTavernMemoryState({
    ...state,
    previousSummary: state.summary,
    summary: nextSummary,
    summarizedThroughMessageId: cleanText(throughMessageId, 200) || state.summarizedThroughMessageId,
    summaryFingerprint: undefined,
    summaryValid: undefined,
    staleSummary: '',
    updatedAt,
  });
};

export const rollbackTavernMemorySummary = (value: unknown): TavernMemoryState => {
  const state = normalizeTavernMemoryState(value);
  if (!state.previousSummary) return state;
  return normalizeTavernMemoryState({
    ...state,
    summary: state.previousSummary,
    previousSummary: state.summary,
    summarizedThroughMessageId: undefined,
    summaryFingerprint: undefined,
    summaryValid: undefined,
    staleSummary: '',
    updatedAt: Date.now(),
  });
};

/**
 * 校准版 BPE 风格混合分词估算器（对齐 o200k_base / DeepSeek / Claude 分词特征，零 WASM 体积开销）：
 * - 中日韩表意文字与假名/谚文按真实子词密度计量；
 * - 英文单词按词长与驼峰切分子词；
 * - 连续数字按 1~3 位/Token 切分；
 * - HTML/JSON/Markdown 符号与换行独立计量。
 */
const MAX_TOKEN_ESTIMATE_CACHE = 512;
const MAX_TOKEN_ESTIMATE_CACHE_CHARS = 32_768;
const tokenEstimateCache = new Map<string, number>();

export const clearTavernTokenEstimateCache = (): void => {
  tokenEstimateCache.clear();
};

export const estimateTavernTokenCount = (value: unknown): number => {
  const text = typeof value === 'string' ? value : '';
  if (!text) return 0;

  const canCache = text.length <= MAX_TOKEN_ESTIMATE_CACHE_CHARS;
  if (canCache) {
    const cached = tokenEstimateCache.get(text);
    if (cached !== undefined) {
      // LRU refresh
      tokenEstimateCache.delete(text);
      tokenEstimateCache.set(text, cached);
      return cached;
    }
  }

  let tokens = 0;
  const tokenPattern = /[\u3400-\u9fff\uf900-\ufaff]|[\u3040-\u30ff\uac00-\ud7af]|[\u3000-\u303f\uff00-\uffef]|[a-zA-Z]+|\d+|[^\s\da-zA-Z\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef\uac00-\ud7af]+|\n+/g;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(text)) !== null) {
    const seg = match[0];
    const code = seg.charCodeAt(0);

    // 1. CJK 汉字与全角标点
    if ((code >= 0x3400 && code <= 0x9fff) || (code >= 0xf900 && code <= 0xfaff)) {
      tokens += 1.05;
      continue;
    }
    if ((code >= 0x3000 && code <= 0x303f) || (code >= 0xff00 && code <= 0xffef)) {
      tokens += 1;
      continue;
    }
    // 2. 日文假名 / 韩文谚文
    if ((code >= 0x3040 && code <= 0x30ff) || (code >= 0xac00 && code <= 0xd7af)) {
      tokens += 1.1;
      continue;
    }
    // 3. 连续数字（BPE 通常每 1~3 位数字 1 个 token）
    if (code >= 0x30 && code <= 0x39) {
      tokens += Math.ceil(seg.length / 3);
      continue;
    }
    // 4. 英文单词（短词 1 token，长词或驼峰拆分子词）
    if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
      if (seg.length <= 4) {
        tokens += 1;
      } else {
        const camelParts = seg.split(/(?=[A-Z])/).filter(Boolean);
        if (camelParts.length > 1) {
          for (const part of camelParts) {
            tokens += part.length <= 4 ? 1 : Math.ceil(part.length / 4.2);
          }
        } else {
          tokens += Math.ceil(seg.length / 4.2);
        }
      }
      continue;
    }
    // 5. 连续换行
    if (code === 0x0a) {
      tokens += 1;
      continue;
    }
    // 6. 其他 ASCII 标点、HTML/JSON 符号或 Emoji
    tokens += Math.max(1, Math.ceil(seg.length / 2));
  }

  const finalCount = Math.max(1, Math.ceil(tokens));
  if (canCache) {
    if (tokenEstimateCache.size >= MAX_TOKEN_ESTIMATE_CACHE) {
      const oldest = tokenEstimateCache.keys().next().value as string | undefined;
      if (oldest !== undefined) tokenEstimateCache.delete(oldest);
    }
    tokenEstimateCache.set(text, finalCount);
  }
  return finalCount;
};

export interface SummarizedHidePlan {
  eligibleIds: string[];
  alreadyHiddenCount: number;
  estimatedSavedTokens: number;
  summarizedIndex: number;
}

/**
 * 智能上下文省流：计算已纳入长期记忆摘要的旧楼层（排除钉选与最近 keepRecent 个楼层），
 * 返回可安全标记为 `hiddenFromAi: true` 的楼层 ID 与预估每轮节省 Token 数。
 */
export const computeSummarizedHidePlan = (
  messages: ReadonlyArray<{ id: string; role: string; content: string; hiddenFromAi?: boolean; pinnedInContext?: boolean; pinnedToContext?: boolean }>,
  summarizedThroughMessageId?: string,
  keepRecentFloors = 4,
): SummarizedHidePlan => {
  if (!summarizedThroughMessageId || messages.length === 0) {
    return { eligibleIds: [], alreadyHiddenCount: 0, estimatedSavedTokens: 0, summarizedIndex: -1 };
  }
  const sumIdx = messages.findIndex((m) => m.id === summarizedThroughMessageId);
  if (sumIdx < 0) {
    return { eligibleIds: [], alreadyHiddenCount: 0, estimatedSavedTokens: 0, summarizedIndex: -1 };
  }
  const safeCutoff = Math.min(sumIdx, messages.length - 1 - Math.max(0, keepRecentFloors));
  if (safeCutoff < 0) {
    return { eligibleIds: [], alreadyHiddenCount: 0, estimatedSavedTokens: 0, summarizedIndex: sumIdx };
  }
  const eligibleIds: string[] = [];
  let alreadyHiddenCount = 0;
  let estimatedSavedTokens = 0;
  for (let i = 0; i <= safeCutoff; i += 1) {
    const m = messages[i];
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    if (m.pinnedToContext || m.pinnedInContext) continue;
    if (m.hiddenFromAi) {
      alreadyHiddenCount += 1;
      continue;
    }
    eligibleIds.push(m.id);
    estimatedSavedTokens += estimateTavernTokenCount(m.content);
  }
  return { eligibleIds, alreadyHiddenCount, estimatedSavedTokens, summarizedIndex: sumIdx };
};

export const applyHideSummarizedMessages = <T extends { id: string; hiddenFromAi?: boolean }>(
  messages: readonly T[],
  eligibleIds: readonly string[],
): { nextMessages: T[]; hiddenCount: number } => {
  if (eligibleIds.length === 0) return { nextMessages: [...messages], hiddenCount: 0 };
  const idSet = new Set(eligibleIds);
  let hiddenCount = 0;
  const nextMessages = messages.map((m) => {
    if (!idSet.has(m.id) || m.hiddenFromAi) return m;
    hiddenCount += 1;
    return { ...m, hiddenFromAi: true };
  });
  return { nextMessages, hiddenCount };
};

export const restoreHiddenSummarizedMessages = <T extends { id?: string; role?: string; hiddenFromAi?: boolean }>(
  messages: readonly T[],
): { nextMessages: T[]; restoredCount: number } => {
  let restoredCount = 0;
  const nextMessages = messages.map((m) => {
    if (!m.hiddenFromAi) return m;
    // Wave 72: 严格保护 /comment 私人批注（role=system 且 id=comment_*），严禁在“恢复全部可见”时意外泄露给 AI
    if (m.role === 'system' && typeof m.id === 'string' && m.id.startsWith('comment_')) return m;
    restoredCount += 1;
    return { ...m, hiddenFromAi: false };
  });
  return { nextMessages, restoredCount };
};
