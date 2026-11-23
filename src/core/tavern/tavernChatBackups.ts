import { estimateTavernTokenCount } from './tavernMemory';
import type { TavernStoredMessage } from './tavernData';
import type { TavernCharacterCard } from './tavernTypes';

export interface TavernAutoBackupSnapshot {
  id: string;
  cardId: string;
  reason: string;
  createdAt: number;
  messageCount: number;
  preview: string;
  messages: TavernStoredMessage[];
}

export interface TavernChatStatsSummary {
  totalMessages: number;
  userMessages: number;
  assistantMessages: number;
  systemMessages: number;
  hiddenMessages: number;
  totalChars: number;
  userChars: number;
  assistantChars: number;
  estimatedTotalTokens: number;
  measuredPromptTokens: number;
  measuredCompletionTokens: number;
  totalCachedTokens: number;
  avgLatencyMs: number;
  avgTokensPerSec: number;
  speakerBreakdown: Array<{ id: string; name: string; count: number; chars: number }>;
}

const AUTO_BACKUP_PREFIX = 'ycy_tavern_auto_backups_';
export const MAX_TAVERN_AUTO_BACKUPS = 5;
const MAX_SINGLE_BACKUP_CHARS = 350_000;

const safeKey = (cardId: string): string => (
  /^[a-zA-Z0-9_-]{1,160}$/.test(cardId) ? `${AUTO_BACKUP_PREFIX}${cardId}` : ''
);

export type TavernBackupMessageInput = Omit<TavernStoredMessage, 'timestamp'> & { timestamp?: number };

const compactMessagesForBackup = (messages: TavernBackupMessageInput[]): TavernStoredMessage[] => {
  let remaining = MAX_SINGLE_BACKUP_CHARS;
  const kept: TavernStoredMessage[] = [];
  for (let i = messages.length - 1; i >= 0 && remaining > 0; i -= 1) {
    const m = messages[i];
    const content = String(m.content || '').slice(0, Math.min(40_000, remaining));
    remaining -= content.length;
    kept.push({
      ...m,
      content,
      timestamp: typeof m.timestamp === 'number' && Number.isFinite(m.timestamp) ? m.timestamp : Date.now(),
      // 剥离大体积 Base64 图片以保护配额，保留全部文本与思维链
      images: m.images?.filter((img) => !img.startsWith('data:')),
      flashImage: m.flashImage?.url.startsWith('data:') ? undefined : m.flashImage,
    });
  }
  return kept.reverse();
};

export const loadTavernAutoBackups = (cardId: string): TavernAutoBackupSnapshot[] => {
  const key = safeKey(cardId);
  if (!key || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is TavernAutoBackupSnapshot => Boolean(
        item && typeof item === 'object' && typeof item.id === 'string' && Array.isArray(item.messages),
      ))
      .slice(0, MAX_TAVERN_AUTO_BACKUPS);
  } catch {
    return [];
  }
};

/**
 * 对齐 SillyTavern `chat-backups.js`：在清空对话、裁剪 `/cut`、批量删除或覆盖导入前，
 * 自动落盘滚动防误删快照（最多保留最近 5 份）。
 */
export const saveTavernAutoBackup = (
  cardId: string,
  reason: string,
  messages: TavernBackupMessageInput[],
): TavernAutoBackupSnapshot | null => {
  const key = safeKey(cardId);
  if (!key || !Array.isArray(messages) || messages.length === 0) return null;
  const compact = compactMessagesForBackup(messages);
  const last = compact[compact.length - 1];
  const snapshot: TavernAutoBackupSnapshot = {
    id: `autobak_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    cardId,
    reason: String(reason || '自动备份').slice(0, 60),
    createdAt: Date.now(),
    messageCount: messages.length,
    preview: String(last?.content || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    messages: compact,
  };
  const existing = loadTavernAutoBackups(cardId);
  const next = [snapshot, ...existing].slice(0, MAX_TAVERN_AUTO_BACKUPS);
  if (typeof localStorage !== 'undefined') {
    for (let limit = next.length; limit >= 1; limit -= 1) {
      try {
        localStorage.setItem(key, JSON.stringify(next.slice(0, limit)));
        return snapshot;
      } catch {
        // 配额紧张时逐步缩减历史快照份数，确保最新一次防误删备份写成功
      }
    }
  }
  return null;
};

export const deleteTavernAutoBackup = (cardId: string, backupId: string): TavernAutoBackupSnapshot[] => {
  const key = safeKey(cardId);
  if (!key) return [];
  const next = loadTavernAutoBackups(cardId).filter((b) => b.id !== backupId);
  if (typeof localStorage !== 'undefined') {
    try {
      if (next.length === 0) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  }
  return next;
};

/**
 * 对齐 SillyTavern `public/scripts/stats.js`：汇总当前对话统计指标（字数、Token、缓存省流、平均耗时、群聊发言占比）。
 */
export const computeTavernChatStats = (
  messages: TavernBackupMessageInput[],
  cards: Array<Pick<TavernCharacterCard, 'id' | 'name' | 'nickname'>>,
  userName = '旅人',
): TavernChatStatsSummary => {
  const cardNameMap = new Map(cards.map((c) => [c.id, c.nickname || c.name]));
  const defaultCharName = cards[0] ? (cards[0].nickname || cards[0].name) : '角色';
  let userMessages = 0;
  let assistantMessages = 0;
  let systemMessages = 0;
  let hiddenMessages = 0;
  let userChars = 0;
  let assistantChars = 0;
  let totalChars = 0;
  let estimatedTotalTokens = 0;
  let measuredPromptTokens = 0;
  let measuredCompletionTokens = 0;
  let totalCachedTokens = 0;
  let latencySum = 0;
  let latencyCount = 0;
  let tpsSum = 0;
  let tpsCount = 0;
  const speakerMap = new Map<string, { id: string; name: string; count: number; chars: number }>();

  for (const msg of messages) {
    const len = (msg.content || '').length;
    totalChars += len;
    estimatedTotalTokens += msg.usage?.completionTokens ?? estimateTavernTokenCount(msg.content || '');
    if (msg.hiddenFromAi) hiddenMessages += 1;

    if (msg.role === 'user') {
      userMessages += 1;
      userChars += len;
      const rec = speakerMap.get('__user__') || { id: '__user__', name: userName || '旅人', count: 0, chars: 0 };
      rec.count += 1;
      rec.chars += len;
      speakerMap.set('__user__', rec);
    } else if (msg.role === 'assistant') {
      assistantMessages += 1;
      assistantChars += len;
      const spId = msg.speakerCardId || cards[0]?.id || '__assistant__';
      const spName = cardNameMap.get(spId) || defaultCharName;
      const rec = speakerMap.get(spId) || { id: spId, name: spName, count: 0, chars: 0 };
      rec.count += 1;
      rec.chars += len;
      speakerMap.set(spId, rec);
    } else {
      systemMessages += 1;
    }

    if (msg.usage) {
      if (typeof msg.usage.promptTokens === 'number') measuredPromptTokens += msg.usage.promptTokens;
      if (typeof msg.usage.completionTokens === 'number') measuredCompletionTokens += msg.usage.completionTokens;
      if (typeof msg.usage.cachedTokens === 'number') totalCachedTokens += msg.usage.cachedTokens;
      if (typeof msg.usage.latencyMs === 'number' && msg.usage.latencyMs > 0) {
        latencySum += msg.usage.latencyMs;
        latencyCount += 1;
      }
      if (typeof msg.usage.tokensPerSec === 'number' && msg.usage.tokensPerSec > 0) {
        tpsSum += msg.usage.tokensPerSec;
        tpsCount += 1;
      }
    }
  }

  return {
    totalMessages: messages.length,
    userMessages,
    assistantMessages,
    systemMessages,
    hiddenMessages,
    totalChars,
    userChars,
    assistantChars,
    estimatedTotalTokens,
    measuredPromptTokens,
    measuredCompletionTokens,
    totalCachedTokens,
    avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
    avgTokensPerSec: tpsCount > 0 ? Math.round((tpsSum / tpsCount) * 10) / 10 : 0,
    speakerBreakdown: [...speakerMap.values()].sort((a, b) => b.count - a.count),
  };
};

export interface TavernGlobalStatsSummary {
  totalCards: number;
  activeChattedCards: number;
  totalMessages: number;
  userMessages: number;
  assistantMessages: number;
  totalChars: number;
  estimatedTotalTokens: number;
  topCharacters: Array<{
    id: string;
    name: string;
    messageCount: number;
    totalChars: number;
    lastChattedAt?: number;
  }>;
}

/**
 * ST 1.19 `stats.js` 全局跨角色统计汇总：遍历全部角色卡与会话记录，统计总对话数、总字数与常聊角色排行。
 */
export const computeGlobalTavernStats = (
  cards: ReadonlyArray<Pick<TavernCharacterCard, 'id' | 'name' | 'nickname' | 'lastChattedAt'>>,
  getSessionMessages: (cardId: string) => TavernBackupMessageInput[] | null | undefined,
): TavernGlobalStatsSummary => {
  let activeChattedCards = 0;
  let totalMessages = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let totalChars = 0;
  let estimatedTotalTokens = 0;
  const perCard: TavernGlobalStatsSummary['topCharacters'] = [];

  for (const card of cards) {
    const msgs = getSessionMessages(card.id) || [];
    if (msgs.length === 0) continue;
    let cardChars = 0;
    let hasUserTurn = false;
    for (const msg of msgs) {
      const content = String(msg.content || '');
      cardChars += content.length;
      estimatedTotalTokens += msg.usage?.completionTokens ?? estimateTavernTokenCount(content);
      if (msg.role === 'user') {
        userMessages += 1;
        hasUserTurn = true;
      } else if (msg.role === 'assistant') {
        assistantMessages += 1;
      }
    }
    totalMessages += msgs.length;
    totalChars += cardChars;
    if (hasUserTurn || msgs.length > 1) {
      activeChattedCards += 1;
      perCard.push({
        id: card.id,
        name: card.nickname || card.name,
        messageCount: msgs.length,
        totalChars: cardChars,
        lastChattedAt: card.lastChattedAt,
      });
    }
  }

  perCard.sort((a, b) => b.messageCount - a.messageCount || b.totalChars - a.totalChars);

  return {
    totalCards: cards.length,
    activeChattedCards,
    totalMessages,
    userMessages,
    assistantMessages,
    totalChars,
    estimatedTotalTokens,
    topCharacters: perCard.slice(0, 6),
  };
};

/** Read the persistent chat repository, not just the legacy localStorage cache. */
export const computeGlobalTavernStatsAsync = async (
  cards: Parameters<typeof computeGlobalTavernStats>[0],
  getSessionMessages: (cardId: string) => Promise<TavernBackupMessageInput[] | null | undefined>,
): Promise<TavernGlobalStatsSummary> => {
  const sessions = new Map<string, TavernBackupMessageInput[] | null | undefined>();
  // Bound parallel reads to avoid holding every IndexedDB transaction open at once.
  for (let i = 0; i < cards.length; i += 8) {
    await Promise.all(cards.slice(i, i + 8).map(async ({ id }) => {
      sessions.set(id, await getSessionMessages(id));
    }));
  }
  return computeGlobalTavernStats(cards, (id) => sessions.get(id));
};
