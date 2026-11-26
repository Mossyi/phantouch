import { estimateTavernTokenCount } from './tavernMemory';
import { normalizeTavernGenerationConfig } from './tavernGeneration';

export const estimateTavernTokens = estimateTavernTokenCount;

export interface TavernContextMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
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
}

export interface TavernContextWindowInput<T extends TavernContextMessage> {
  messages: T[];
  systemPrompt: string;
  generation: unknown;
  runtimeReserveTokens?: number;
}

const MESSAGE_OVERHEAD_TOKENS = 6;
const CONTEXT_SAFETY_RESERVE_TOKENS = 128;

const boundedInteger = (value: unknown, fallback: number, minimum: number, maximum: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, Math.round(parsed))) : fallback;
};

const truncateTextToTokenBudget = (value: string, tokenBudget: number): string => {
  const source = String(value || '');
  if (!source || tokenBudget <= 0) return '';
  if (estimateTavernTokenCount(source) <= tokenBudget) return source;
  const marker = '\n…【中间内容因上下文预算已省略】…\n';
  let low = 1;
  let high = source.length;
  let best = '';
  while (low <= high) {
    const keptCharacters = Math.floor((low + high) / 2);
    const headLength = Math.ceil(keptCharacters * 0.6);
    const tailLength = Math.max(0, keptCharacters - headLength);
    const useMarker = tailLength > 0 && tokenBudget > 20;
    const candidate = tailLength > 0
      ? `${source.slice(0, headLength)}${useMarker ? marker : ''}${source.slice(-tailLength)}`
      : source.slice(0, headLength);
    if (estimateTavernTokenCount(candidate) <= tokenBudget) {
      best = candidate;
      low = keptCharacters + 1;
    } else {
      high = keptCharacters - 1;
    }
  }
  return best || source.slice(0, Math.max(1, Math.min(source.length, tokenBudget)));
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
    256,
    contextWindowTokens - reservedOutputTokens - runtimeReserveTokens - CONTEXT_SAFETY_RESERVE_TOKENS,
  );
  const promptTokens = estimateTavernTokenCount(input.systemPrompt);
  const validMessages = Array.isArray(input.messages)
    ? input.messages.filter((message) => (
        message
        && !(message as any).hiddenFromAi
        && ['user', 'assistant', 'system'].includes(message.role)
        && typeof message.content === 'string'
        && (message.content.trim() || Boolean((message as any).images?.length) || Boolean((message as any).audios?.length))
      ))
    : [];
  // 按非 system 对话消息计 historyMessages，防止在 insertionDepth === historyMessages 时把末尾作者注释截断
  const source: T[] = [];
  let convCount = 0;
  for (let i = validMessages.length - 1; i >= 0; i -= 1) {
    const msg = validMessages[i];
    if (msg.role === 'system') {
      if (convCount <= generation.historyMessages) source.push(msg);
      continue;
    }
    if (convCount >= generation.historyMessages) break;
    source.push(msg);
    convCount += 1;
  }
  source.reverse();
  const selected = new Map<number, T>();
  let truncatedMessages = 0;

  let latestConversationIndex = -1;
  for (let index = source.length - 1; index >= 0; index -= 1) {
    if (source[index].role !== 'system' && !String((source[index] as { id?: unknown }).id || '').startsWith('author_note_')) {
      latestConversationIndex = index;
      break;
    }
  }
  const latestImageTokens = latestConversationIndex >= 0 && Array.isArray((source[latestConversationIndex] as any).images)
    ? ((source[latestConversationIndex] as any).images.length * 128)
    : 0;
  const latestActualTokens = latestConversationIndex >= 0
    ? estimateTavernTokenCount(source[latestConversationIndex].content) + latestImageTokens + MESSAGE_OVERHEAD_TOKENS
    : 0;
  const minLatestBudget = Math.max(256, latestImageTokens + MESSAGE_OVERHEAD_TOKENS + 32);
  let remainingHistoryTokens = Math.max(minLatestBudget, inputBudgetTokens - promptTokens);

  const includeMessage = (index: number, allowTruncation: boolean) => {
    if (selected.has(index) || remainingHistoryTokens <= MESSAGE_OVERHEAD_TOKENS) return;
    const message = source[index];
    const imageTokens = Array.isArray((message as any).images) ? ((message as any).images.length * 128) : 0;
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
      if (index === latestConversationIndex && imageTokens > 0) {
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
        Math.max(minLatestBudget, latestActualTokens),
        Math.max(minLatestBudget, Math.floor(remainingHistoryTokens * 0.6)),
      )
    : 0;
  const latestMessageReserve = Math.max(0, Math.min(desiredLatestReserve, remainingHistoryTokens));
  remainingHistoryTokens -= latestMessageReserve;
  for (let index = source.length - 1; index >= 0; index -= 1) {
    if (source[index].role === 'system') includeMessage(index, true);
  }
  remainingHistoryTokens += latestMessageReserve;
  if (latestConversationIndex >= 0) includeMessage(latestConversationIndex, true);
  // 严格从最新楼层连续向前装填（对齐 SillyTavern）：遇到首条超出剩余预算的历史消息立即停止，
  // 杜绝跳过长消息却塞入更早短消息导致的“时间线中间断片空洞”。
  for (let index = source.length - 1; index >= 0; index -= 1) {
    if (source[index].role === 'system' || index === latestConversationIndex) continue;
    includeMessage(index, false);
    if (!selected.has(index)) break;
  }

  const messages = [...selected.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, message]) => message);
  const historyTokens = messages.reduce(
    (total, message) => {
      const imgTokens = Array.isArray((message as any).images) ? ((message as any).images.length * 128) : 0;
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
  };
};
