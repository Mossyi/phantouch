import { estimateTavernTokenCount } from './tavernMemory';
import {
  hasUnhydratedIdbRecord,
  readLargeTavernValue,
  readLargeTavernValueAsync,
  removeLargeTavernValue,
  writeLargeTavernValue,
  writeLargeTavernValueAsync,
} from './tavernLargeStorage';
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
  /** ST 1.19 剧情高频词云统计 Top N */
  topKeywords?: Array<{ word: string; count: number }>;
}

const AUTO_BACKUP_PREFIX = 'ycy_tavern_auto_backups_';
export const MAX_TAVERN_AUTO_BACKUPS = 5;
const MAX_SINGLE_BACKUP_CHARS = 350_000;

const safeKey = (cardId: string): string => (
  /^[a-zA-Z0-9_-]{1,160}$/.test(cardId) ? `${AUTO_BACKUP_PREFIX}${cardId}` : ''
);

export type TavernBackupMessageInput = Omit<TavernStoredMessage, 'timestamp'> & { timestamp?: number };

const sanitizeBackupMessage = (raw: unknown): TavernStoredMessage | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== 'string' || !m.id.trim()) return null;
  if (m.role !== 'user' && m.role !== 'assistant' && m.role !== 'system') return null;
  if (typeof m.content !== 'string') return null;
  return {
    ...(m as unknown as TavernStoredMessage),
    timestamp: typeof m.timestamp === 'number' && Number.isFinite(m.timestamp) ? m.timestamp : Date.now(),
  };
};

const parseBackupSnapshots = (raw: string | null, expectedCardId: string): TavernAutoBackupSnapshot[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: TavernAutoBackupSnapshot[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.id !== 'string' || !rec.id.trim() || !Array.isArray(rec.messages)) continue;
      if (typeof rec.cardId === 'string' && rec.cardId && rec.cardId !== expectedCardId) continue;
      const messages = rec.messages.map(sanitizeBackupMessage).filter((m): m is TavernStoredMessage => Boolean(m));
      if (messages.length === 0) continue;
      valid.push({
        id: rec.id.trim(),
        cardId: expectedCardId,
        reason: typeof rec.reason === 'string' && rec.reason.trim() ? rec.reason.slice(0, 60) : '自动备份',
        createdAt: typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) ? rec.createdAt : Date.now(),
        messageCount: messages.length,
        preview: typeof rec.preview === 'string' ? rec.preview.slice(0, 80) : String(messages[messages.length - 1]?.content || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        messages,
      });
      if (valid.length >= MAX_TAVERN_AUTO_BACKUPS) break;
    }
    return valid;
  } catch {
    return [];
  }
};

const compactMessagesForBackup = (messages: TavernBackupMessageInput[]): TavernStoredMessage[] => {
  let remaining = MAX_SINGLE_BACKUP_CHARS;
  const kept: TavernStoredMessage[] = [];
  for (let i = messages.length - 1; i >= 0 && remaining > 0; i -= 1) {
    const m = messages[i];
    if (!m || typeof m !== 'object') continue;
    const rawContent = String(m.content || '');
    const content = rawContent.slice(0, Math.min(40_000, remaining));
    remaining -= content.length;

    const thinking = typeof m.thinking === 'string' && m.thinking
      ? m.thinking.slice(0, Math.min(12_000, Math.max(0, remaining)))
      : undefined;
    if (thinking) remaining = Math.max(0, remaining - Math.min(thinking.length, 4_000));

    let candidateReplies = Array.isArray(m.candidateReplies)
      ? m.candidateReplies.filter((c): c is string => typeof c === 'string')
      : undefined;
    let activeCandidateIndex = m.activeCandidateIndex;
    let swipeInfo = Array.isArray(m.swipeInfo) ? m.swipeInfo : undefined;
    if (candidateReplies && candidateReplies.length > 0) {
      const activeIdx = typeof activeCandidateIndex === 'number' && activeCandidateIndex >= 0 && activeCandidateIndex < candidateReplies.length
        ? activeCandidateIndex
        : 0;
      const totalSwipeChars = candidateReplies.reduce((s, c) => s + c.length, 0);
      if (totalSwipeChars > remaining + content.length) {
        // 预算紧张时仅保留当前生效内容，同步清空 swipeInfo 防止旧思维链撑爆备份或与 candidateReplies 失步
        candidateReplies = undefined;
        activeCandidateIndex = undefined;
        swipeInfo = undefined;
      } else if (content.length !== rawContent.length) {
        candidateReplies = candidateReplies.map((c, idx) => (idx === activeIdx ? content : c));
      }
      if (candidateReplies) {
        remaining = Math.max(0, remaining - Math.max(0, totalSwipeChars - content.length));
      }
    } else {
      swipeInfo = undefined;
    }

    const safeImages = Array.isArray(m.images)
      ? m.images.filter((img): img is string => typeof img === 'string' && !img.startsWith('data:'))
      : undefined;
    const rawFlash = m.flashImage;
    let safeFlash = rawFlash;
    if (rawFlash && typeof rawFlash === 'object') {
      if (typeof rawFlash.url !== 'string' || rawFlash.url.startsWith('data:')) {
        safeFlash = undefined;
      } else if (typeof rawFlash.downloadUrl === 'string' && rawFlash.downloadUrl.startsWith('data:')) {
        safeFlash = { ...rawFlash, downloadUrl: undefined };
      }
    }

    kept.push({
      ...m,
      content,
      ...(thinking !== undefined ? { thinking } : { thinking: undefined }),
      candidateReplies,
      activeCandidateIndex,
      swipeInfo,
      timestamp: typeof m.timestamp === 'number' && Number.isFinite(m.timestamp) ? m.timestamp : Date.now(),
      // 剥离大体积 Base64 图片与下载数据 URL 以保护配额，保留全部文本与思维链
      images: safeImages,
      flashImage: safeFlash,
    });
  }
  return kept.reverse();
};

export const loadTavernAutoBackups = (cardId: string): TavernAutoBackupSnapshot[] => {
  const key = safeKey(cardId);
  if (!key) return [];
  return parseBackupSnapshots(readLargeTavernValue(key), cardId);
};

/**
 * 对齐 SillyTavern `chat-backups.js`：在清空对话、裁剪 `/cut`、批量删除或覆盖导入前，
 * 自动落盘滚动防误删快照（最多保留最近 5 份，优先 IndexedDB 1GB+ 存储）。
 */
export const saveTavernAutoBackup = (
  cardId: string,
  reason: string,
  messages: TavernBackupMessageInput[],
): TavernAutoBackupSnapshot | null => {
  const key = safeKey(cardId);
  if (!key || !Array.isArray(messages) || messages.length === 0) return null;
  const compact = compactMessagesForBackup(messages);
  if (compact.length === 0) return null;
  const last = compact[compact.length - 1];
  const snapshot: TavernAutoBackupSnapshot = {
    id: `autobak_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    cardId,
    reason: String(reason || '自动备份').slice(0, 60),
    createdAt: Date.now(),
    messageCount: compact.length,
    preview: String(last?.content || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    messages: compact,
  };
  if (hasUnhydratedIdbRecord(key)) {
    // 若 IndexedDB 尚未完成水合，异步读取旧快照再合并写入，绝不覆写抹掉旧备份
    void readLargeTavernValueAsync(key).then((raw) => {
      const merged = [snapshot, ...parseBackupSnapshots(raw, cardId)].slice(0, MAX_TAVERN_AUTO_BACKUPS);
      return writeLargeTavernValueAsync(key, JSON.stringify(merged));
    }).catch(() => {});
    return snapshot;
  }
  const existing = loadTavernAutoBackups(cardId);
  const next = [snapshot, ...existing].slice(0, MAX_TAVERN_AUTO_BACKUPS);
  if (typeof localStorage !== 'undefined' || typeof indexedDB !== 'undefined') {
    for (let limit = next.length; limit >= 1; limit -= 1) {
      const res = writeLargeTavernValue(key, JSON.stringify(next.slice(0, limit)));
      if (res.persisted) return snapshot;
    }
  }
  return null;
};

export const deleteTavernAutoBackup = (cardId: string, backupId: string): TavernAutoBackupSnapshot[] => {
  const key = safeKey(cardId);
  if (!key) return [];
  if (hasUnhydratedIdbRecord(key)) {
    void readLargeTavernValueAsync(key).then((raw) => {
      const remaining = parseBackupSnapshots(raw, cardId).filter((b) => b.id !== backupId);
      if (remaining.length === 0) removeLargeTavernValue(key);
      else void writeLargeTavernValueAsync(key, JSON.stringify(remaining));
    }).catch(() => {});
    return [];
  }
  const next = loadTavernAutoBackups(cardId).filter((b) => b.id !== backupId);
  if (next.length === 0) removeLargeTavernValue(key);
  else writeLargeTavernValue(key, JSON.stringify(next));
  return next;
};

const CHAT_KEYWORD_STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'you', 'your', 'from', 'have', 'was', 'are', 'but', 'not', 'they', 'his', 'her', 'she', 'him', 'what', 'when', 'where', 'there', 'their', 'about', 'into', 'like', 'just', 'over', 'then', 'than', 'only', 'also', 'very',
  '我们', '你们', '他们', '她们', '自己', '什么', '怎么', '为什么', '因为', '所以', '但是', '然后', '如果', '虽然', '已经', '还是', '没有', '不是', '一个', '一些', '这个', '那个', '这里', '那里', '这样', '那样', '可以', '不能', '应该', '时候', '现在', '刚才', '一下', '一点', '起来', '出来', '进去', '过去', '回来', '看着', '说道', '轻轻', '微微', '声音', '眼神', '目光', '语气', '嘴角', '眉头', '身体', '双手',
]);

/**
 * 统计当前对话的剧情高频关键词 Top N（过滤常见中英虚词与高频套词）。
 */
export const extractChatTopKeywords = (
  messages: readonly TavernBackupMessageInput[],
  limit = 12,
): Array<{ word: string; count: number }> => {
  const counts = new Map<string, number>();
  const safeLimit = Math.min(24, Math.max(4, Math.round(limit)));
  for (const msg of messages) {
    if (msg.role === 'system' || !msg.content) continue;
    const text = String(msg.content)
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .slice(0, 6_000);
    // 英文/数字词（至少 3 字符）
    const enTokens = text.toLowerCase().match(/[a-z][a-z0-9'-]{2,20}/g) || [];
    for (const w of enTokens) {
      if (CHAT_KEYWORD_STOPWORDS.has(w)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
    }
    // 中文 2~4 字词组（长句采用滑动双字窗口并跳过含助词的碎片，避免奇偶偏移漏词）
    const zhSegments = text.match(/[\u4e00-\u9fff]{2,}/g) || [];
    for (const seg of zhSegments) {
      if (seg.length <= 4) {
        if (!CHAT_KEYWORD_STOPWORDS.has(seg) && !/[的了在是着就都也很把被给和与吧吗呢啊呀哦]/.test(seg)) {
          counts.set(seg, (counts.get(seg) || 0) + 1);
        }
        continue;
      }
      for (let i = 0; i + 2 <= Math.min(seg.length, 48); i += 1) {
        const bi = seg.slice(i, i + 2);
        if (CHAT_KEYWORD_STOPWORDS.has(bi) || /[的了在是着就都也很把被给和与吧吗呢啊呀哦]/.test(bi)) continue;
        counts.set(bi, (counts.get(bi) || 0) + 1);
      }
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, safeLimit)
    .map(([word, count]) => ({ word, count }));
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
    const contentStr = typeof msg.content === 'string' ? msg.content : '';
    const len = contentStr.length;
    totalChars += len;
    const measuredCompletion = typeof msg.usage?.completionTokens === 'number'
      && Number.isFinite(msg.usage.completionTokens)
      && msg.usage.completionTokens > 0
      ? msg.usage.completionTokens
      : estimateTavernTokenCount(contentStr);
    estimatedTotalTokens += measuredCompletion;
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
      if (typeof msg.usage.promptTokens === 'number' && Number.isFinite(msg.usage.promptTokens) && msg.usage.promptTokens >= 0) {
        measuredPromptTokens += msg.usage.promptTokens;
      }
      if (typeof msg.usage.completionTokens === 'number' && Number.isFinite(msg.usage.completionTokens) && msg.usage.completionTokens >= 0) {
        measuredCompletionTokens += msg.usage.completionTokens;
      }
      if (typeof msg.usage.cachedTokens === 'number' && Number.isFinite(msg.usage.cachedTokens) && msg.usage.cachedTokens >= 0) {
        totalCachedTokens += msg.usage.cachedTokens;
      }
      if (typeof msg.usage.latencyMs === 'number' && Number.isFinite(msg.usage.latencyMs) && msg.usage.latencyMs > 0) {
        latencySum += msg.usage.latencyMs;
        latencyCount += 1;
      }
      if (typeof msg.usage.tokensPerSec === 'number' && Number.isFinite(msg.usage.tokensPerSec) && msg.usage.tokensPerSec > 0) {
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
    topKeywords: extractChatTopKeywords(messages, 12),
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
      const measuredCompletion = typeof msg.usage?.completionTokens === 'number'
        && Number.isFinite(msg.usage.completionTokens)
        && msg.usage.completionTokens > 0
        ? msg.usage.completionTokens
        : estimateTavernTokenCount(content);
      estimatedTotalTokens += measuredCompletion;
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
