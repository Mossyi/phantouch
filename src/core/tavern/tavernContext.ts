import { estimateTavernTokenCount } from './tavernMemory';
import { normalizeTavernGenerationConfig } from './tavernGeneration';

export const estimateTavernTokens = estimateTavernTokenCount;

export interface TavernContextMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  pinnedToContext?: boolean;
}

export interface TavernContextWindowResult<T extends TavernContextMessage> {
  messages: T[];
  totalMessages: number;
  includedMessages: number;
  droppedMessages: number;
  truncatedMessages: number;
  promptTokens: number;
  historyTokens: number;
  estimatedInputTokens: number;
  inputBudgetTokens: number;
  contextWindowTokens: number;
  reservedOutputTokens: number;
  runtimeReserveTokens: number;
  promptOverflowTokens: number;
  hardOverflow: boolean;
}

export interface TavernContextWindowInput<T extends TavernContextMessage> {
  messages: T[];
  systemPrompt: string;
  estimatedSystemPromptTokens?: number;
  generation: unknown;
  runtimeReserveTokens?: number;
}

const MESSAGE_OVERHEAD_TOKENS = 6;
const CONTEXT_SAFETY_RESERVE_TOKENS = 128;
const messageMediaTokens = (message: { images?: unknown[]; audios?: unknown[] }) =>
  (Array.isArray(message.images) ? message.images.length * 128 : 0)
  + (Array.isArray(message.audios) ? message.audios.length * 256 : 0);

const boundedInteger = (value: unknown, fallback: number, minimum: number, maximum: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, Math.round(parsed))) : fallback;
};

const safeSliceHead = (source: string, length: number): string => {
  if (length <= 0) return '';
  if (length >= source.length) return source;
  let end = length;
  const code = source.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return source.slice(0, Math.max(0, end));
};

const safeSliceTail = (source: string, length: number): string => {
  if (length <= 0) return '';
  if (length >= source.length) return source;
  let start = source.length - length;
  const code = source.charCodeAt(start);
  if (code >= 0xdc00 && code <= 0xdfff) start += 1;
  return source.slice(Math.min(source.length, start));
};

const truncateTextToTokenBudget = (value: string, tokenBudget: number): string => {
  const source = String(value || '');
  if (!source || tokenBudget <= 0) return '';
  if (estimateTavernTokenCount(source) <= tokenBudget) return source;
  const marker = '\n…【中间内容因上下文预算已省略】…\n';
  const markerTokens = estimateTavernTokenCount(marker);
  let low = 1;
  let high = source.length;
  let best = '';
  while (low <= high) {
    const keptCharacters = Math.floor((low + high) / 2);
    const headLength = Math.ceil(keptCharacters * 0.6);
    const tailLength = Math.max(0, keptCharacters - headLength);
    const useMarker = tailLength > 0 && tokenBudget >= markerTokens + 16;
    const candidate = tailLength > 0
      ? `${safeSliceHead(source, headLength)}${useMarker ? marker : ''}${safeSliceTail(source, tailLength)}`
      : safeSliceHead(source, headLength);
    if (estimateTavernTokenCount(candidate) <= tokenBudget) {
      best = candidate;
      low = keptCharacters + 1;
    } else {
      high = keptCharacters - 1;
    }
  }
  return best;
};

const isContextMessageEligible = (message: TavernContextMessage | null | undefined): boolean => {
  const extra = message as (TavernContextMessage & { hiddenFromAi?: boolean; images?: unknown[]; audios?: unknown[] }) | null | undefined;
  return Boolean(extra && !extra.hiddenFromAi && ['user', 'assistant', 'system'].includes(extra.role)
    && typeof extra.content === 'string' && (extra.content.trim() || extra.images?.length || extra.audios?.length));
};

export const buildTavernContextWindow = <T extends TavernContextMessage>(
  input: TavernContextWindowInput<T>,
): TavernContextWindowResult<T> => {
  const generation = normalizeTavernGenerationConfig(input.generation);
  const contextWindowTokens = generation.contextWindowTokens;
  const maxReserveTokens = Math.max(8_192, Math.floor(contextWindowTokens * 0.6));
  const runtimeReserveTokens = boundedInteger(input.runtimeReserveTokens, 256, 0, maxReserveTokens);
  const reservedOutputTokens = generation.maxTokens;
  const inputBudgetTokens = Math.max(
    0,
    contextWindowTokens - reservedOutputTokens - runtimeReserveTokens - CONTEXT_SAFETY_RESERVE_TOKENS,
  );
  const promptTokens = Number.isFinite(input.estimatedSystemPromptTokens)
    ? Math.max(0, Math.round(input.estimatedSystemPromptTokens!)) : estimateTavernTokenCount(input.systemPrompt);
  const validMessages = Array.isArray(input.messages) ? input.messages.filter(isContextMessageEligible) : [];
  const isAuthorNoteMessage = (msg: { id?: unknown }): boolean =>
    String(msg?.id || '').startsWith('author_note_');
  const isPrioritizedInjectionMessage = (msg: T): boolean =>
    msg.role === 'system' || isAuthorNoteMessage(msg as { id?: unknown });

  // 按非 system/作者注释 对话消息计 historyMessages，同时收集超出滑窗但被用户“钉入上下文 (pinnedToContext)”的关键旧楼层
  const source: T[] = [];
  const olderPinned: T[] = [];
  let convCount = 0;
  for (let i = validMessages.length - 1; i >= 0; i -= 1) {
    const msg = validMessages[i];
    if (isPrioritizedInjectionMessage(msg)) {
      if (convCount < generation.historyMessages) source.push(msg);
      else if (msg.pinnedToContext && olderPinned.length < 12) olderPinned.push(msg);
      continue;
    }
    if (convCount >= generation.historyMessages) {
      if (msg.pinnedToContext === true && olderPinned.length < 12) {
        olderPinned.push(msg);
      }
      continue;
    }
    source.push(msg);
    convCount += 1;
  }
  olderPinned.reverse();
  source.reverse();
  if (olderPinned.length > 0) {
    source.unshift(...olderPinned);
  }
  const selected = new Map<number, T>();
  let truncatedMessages = 0;

  let latestConversationIndex = -1;
  for (let index = source.length - 1; index >= 0; index -= 1) {
    if (!isPrioritizedInjectionMessage(source[index])) {
      latestConversationIndex = index;
      break;
    }
  }
  const latestImageTokens = latestConversationIndex >= 0
    ? messageMediaTokens(source[latestConversationIndex] as T & { images?: unknown[]; audios?: unknown[] })
    : 0;
  const latestActualTokens = latestConversationIndex >= 0
    ? estimateTavernTokenCount(source[latestConversationIndex].content) + latestImageTokens + MESSAGE_OVERHEAD_TOKENS
    : 0;
  const minLatestBudget = Math.max(256, latestImageTokens + MESSAGE_OVERHEAD_TOKENS + 32);
  let remainingHistoryTokens = Math.max(0, inputBudgetTokens - promptTokens);

  const includeMessage = (index: number, allowTruncation: boolean) => {
    if (selected.has(index) || remainingHistoryTokens <= MESSAGE_OVERHEAD_TOKENS) return;
    const message = source[index];
    const imageTokens = messageMediaTokens(message as T & { images?: unknown[]; audios?: unknown[] });
    const contentTokens = estimateTavernTokenCount(message.content) + imageTokens;
    const fullTokens = contentTokens + MESSAGE_OVERHEAD_TOKENS;
    if (fullTokens <= remainingHistoryTokens) {
      selected.set(index, message);
      remainingHistoryTokens -= fullTokens;
      return;
    }
    if (!allowTruncation) return;
    const availableTextTokens = remainingHistoryTokens - MESSAGE_OVERHEAD_TOKENS - imageTokens;
    if (availableTextTokens <= 0) {
      if (index === latestConversationIndex && imageTokens > 0 && imageTokens + MESSAGE_OVERHEAD_TOKENS <= remainingHistoryTokens) {
        selected.set(index, { ...message, content: '' });
        remainingHistoryTokens = Math.max(0, remainingHistoryTokens - imageTokens - MESSAGE_OVERHEAD_TOKENS);
        if (message.content.trim()) truncatedMessages += 1;
      }
      return;
    }
    const truncated = message.content.trim()
      ? truncateTextToTokenBudget(message.content, availableTextTokens)
      : '';
    if (!truncated && imageTokens === 0) return;
    selected.set(index, { ...message, content: truncated });
    remainingHistoryTokens -= estimateTavernTokenCount(truncated) + imageTokens + MESSAGE_OVERHEAD_TOKENS;
    if (truncated !== message.content) truncatedMessages += 1;
  };

  const desiredLatestReserve = latestConversationIndex >= 0
    ? Math.min(
        latestActualTokens,
        Math.max(minLatestBudget, Math.floor(remainingHistoryTokens * 0.6)),
      )
    : 0;
  const latestMessageReserve = Math.max(0, Math.min(desiredLatestReserve, remainingHistoryTokens));
  remainingHistoryTokens -= latestMessageReserve;
  for (let index = source.length - 1; index >= 0; index -= 1) {
    if (isPrioritizedInjectionMessage(source[index])) includeMessage(index, true);
  }
  remainingHistoryTokens += latestMessageReserve;
  if (latestConversationIndex >= 0) includeMessage(latestConversationIndex, true);
  // 在最新消息之后，优先选择预算内的显式钉选楼层。
  for (let index = 0; index < source.length; index += 1) {
    if (index === latestConversationIndex || isPrioritizedInjectionMessage(source[index])) continue;
    if (source[index].pinnedToContext === true) {
      includeMessage(index, false);
    }
  }
  // 严格从最新楼层连续向前装填（对齐 SillyTavern）：遇到首条超出剩余预算的历史消息立即停止，
  // 杜绝跳过长消息却塞入更早短消息导致的“时间线中间断片空洞”。
  for (let index = source.length - 1; index >= 0; index -= 1) {
    if (isPrioritizedInjectionMessage(source[index]) || index === latestConversationIndex || selected.has(index)) continue;
    includeMessage(index, false);
    if (!selected.has(index)) break;
  }

  const messages = [...selected.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, message]) => message);
  const historyTokens = messages.reduce(
    (total, message) => {
      const imgTokens = messageMediaTokens(message as T & { images?: unknown[]; audios?: unknown[] });
      return total + estimateTavernTokenCount(message.content) + imgTokens + MESSAGE_OVERHEAD_TOKENS;
    },
    0,
  );
  return {
    messages,
    totalMessages: Array.isArray(input.messages) ? input.messages.length : 0,
    includedMessages: messages.length,
    droppedMessages: Math.max(0, (Array.isArray(input.messages) ? input.messages.length : 0) - messages.length),
    truncatedMessages,
    promptTokens,
    historyTokens,
    estimatedInputTokens: promptTokens + historyTokens + runtimeReserveTokens,
    inputBudgetTokens,
    contextWindowTokens,
    reservedOutputTokens,
    runtimeReserveTokens,
    promptOverflowTokens: Math.max(0, promptTokens - inputBudgetTokens),
    hardOverflow: promptTokens > inputBudgetTokens || (latestConversationIndex >= 0 && !selected.has(latestConversationIndex)),
  };
};

export interface TavernContextCutoffInfo {
  /** 首条仍在上下文窗口内的非隐藏消息 ID；若全部消息都在窗口内则为 null */
  firstIncludedMessageId: string | null;
  /** 已被上下文预算/历史条数上限截断的可见历史消息条数 */
  droppedCount: number;
  /** 仍在上下文窗口内的历史消息条数 */
  includedCount: number;
  /** 当前窗口内历史消息估算 Token 数 */
  historyTokens: number;
  /** 历史消息可用 Token 预算 */
  historyBudgetTokens: number;
}

/**
 * ST 1.19+ 上下文截断红线计算：
 * 与 `buildTavernContextWindow` 采用完全一致的连续倒序装填算法，
 * 算出当前聊天列表中「首条仍会发送给 AI 的消息 ID」与被截断条数，便于在聊天流中渲染清晰分界线。
 */
export const computeTavernContextCutoffMessageId = <T extends TavernContextMessage & { id: string }>(
  messages: readonly T[],
  generation: unknown,
  estimatedSystemPromptTokens = 1_200,
  runtimeReserveTokens = 256,
): TavernContextCutoffInfo => {
  const safeMessages = Array.isArray(messages) ? [...messages] : [];
  const visible = safeMessages.filter((msg) => isContextMessageEligible(msg) && msg.role !== 'system');
  const result = buildTavernContextWindow({
    messages: safeMessages, generation, systemPrompt: '', estimatedSystemPromptTokens, runtimeReserveTokens,
  });
  const included = new Set(result.messages.filter((msg) => msg.role !== 'system').map((msg) => msg.id));
  const droppedCount = visible.length - included.size;
  // A separately pinned old floor is not the start of the continuous recent tail.
  let tailStart = visible.length;
  while (tailStart > 0 && included.has(visible[tailStart - 1].id)) tailStart -= 1;
  return {
    firstIncludedMessageId: droppedCount > 0 && tailStart < visible.length ? visible[tailStart].id : null,
    droppedCount,
    includedCount: included.size,
    historyTokens: result.historyTokens,
    historyBudgetTokens: Math.max(0, result.inputBudgetTokens - result.promptTokens),
  };
};

/** Final request gate: discard older dialogue before rejecting the required prompt and input. */
export function fitCompiledTavernRequest<T extends TavernContextMessage & { id?: string; images?: unknown[]; audios?: unknown[] }>(
  systemPrompt: string, messages: readonly T[], generation: unknown, runtimeReserveTokens = 0,
): { messages: T[]; estimatedTokens: number; hardOverflow: boolean } {
  const cfg = normalizeTavernGenerationConfig(generation);
  const budget = cfg.contextWindowTokens - cfg.maxTokens - CONTEXT_SAFETY_RESERVE_TOKENS - runtimeReserveTokens;
  const cost = (msg: T) => estimateTavernTokenCount(msg.content) + MESSAGE_OVERHEAD_TOKENS + messageMediaTokens(msg);
  const keep = [...messages];
  const isInjected = (msg: T) => /^(?:jb_|author_note_)/.test(String(msg.id || ''));
  const newest = [...messages].reverse();
  const latest = newest.find((msg) => msg.role === 'user' && !isInjected(msg));
  const latestTurn = newest.find((msg) => msg.role !== 'system' && !isInjected(msg));
  let estimatedTokens = estimateTavernTokenCount(systemPrompt) + keep.reduce((n, msg) => n + cost(msg), 0);
  for (let i = 0; i < keep.length && estimatedTokens > budget;) {
    const msg = keep[i];
    if (msg !== latest && msg !== latestTurn && msg.role !== 'system' && !isInjected(msg)) {
      estimatedTokens -= cost(msg);
      keep.splice(i, 1);
    } else i++;
  }
  // Do not trim a synthetic single-user payload: it contains required system text.
  if (estimatedTokens > budget && latest && latest === latestTurn && keep.includes(latest)) {
    const originalTokens = estimateTavernTokenCount(latest.content);
    const allowed = originalTokens - (estimatedTokens - budget);
    if (allowed >= Math.min(32, originalTokens)) {
      const text = truncateTextToTokenBudget(latest.content, allowed);
      if (text.trim() || messageMediaTokens(latest)) {
        const trimmed = { ...latest, content: text };
        keep[keep.indexOf(latest)] = trimmed;
        estimatedTokens += cost(trimmed) - cost(latest);
      }
    }
  }
  return { messages: keep, estimatedTokens, hardOverflow: estimatedTokens > budget };
}
