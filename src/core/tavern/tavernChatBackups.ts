import { immersiveHistoryText } from './immersiveEnvelope';
import { normalizeArchiveBranchMemory, type ArchiveBranchMemory } from './tavernBranchMemory';
import { estimateTavernTokenCount } from './tavernMemory';
import {
  hasUnhydratedIdbRecord,
  readLargeTavernValue,
  readLargeTavernValueAsync,
  writeLargeTavernValue,
  writeLargeTavernValueAsync,
} from './tavernLargeStorage';
import type { TavernStoredMessage } from './tavernData';
import type { TavernCharacterCard } from './tavernTypes';

export interface TavernAutoBackupSnapshot {
  id: string;
  cardId: string;
  /** Absent on legacy backups: safe to recover as a separate archive only. */
  sessionId?: string;
  branchMemory?: ArchiveBranchMemory;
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

const normalizeBackupSessionId = (value: unknown): string | undefined => (
  typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : undefined
);

export const canRestoreTavernAutoBackupInPlace = (
  backup: Pick<TavernAutoBackupSnapshot, 'cardId' | 'sessionId'>, cardId: string, sessionId?: string,
): boolean => backup.cardId === cardId && Boolean(sessionId) && backup.sessionId === sessionId;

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
      const sessionId = normalizeBackupSessionId(rec.sessionId);
      const branchMemory = normalizeArchiveBranchMemory(rec.branchMemory);
      valid.push({
        id: rec.id.trim(),
        cardId: expectedCardId,
        sessionId,
        ...(sessionId && branchMemory?.sessionId === sessionId ? { branchMemory } : {}),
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
        if (swipeInfo) {
          swipeInfo = swipeInfo.map((slot) => {
            if (!slot || typeof slot !== 'object') return slot;
            const slotImages = Array.isArray(slot.images)
              ? slot.images.filter((img): img is string => typeof img === 'string' && !img.startsWith('data:'))
              : undefined;
            const rawSlotThink = typeof slot.thinking === 'string' && slot.thinking ? slot.thinking : undefined;
            const slotThink = rawSlotThink
              ? rawSlotThink.slice(0, Math.min(12_000, Math.max(0, remaining)))
              : undefined;
            if (slotThink) remaining = Math.max(0, remaining - Math.min(slotThink.length, 4_000));
            return {
              ...slot,
              ...(slotImages !== undefined ? { images: slotImages } : {}),
              ...(rawSlotThink !== undefined ? { thinking: slotThink } : {}),
            };
          });
        }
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

export const loadTavernAutoBackupsAsync = async (cardId: string): Promise<TavernAutoBackupSnapshot[]> => {
  const key = safeKey(cardId);
  if (!key) return [];
  const wasCold = hasUnhydratedIdbRecord(key);
  const raw = await readLargeTavernValueAsync(key);
  if (raw === null && wasCold) throw new Error('Backup storage unavailable');
  return parseBackupSnapshots(raw, cardId);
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
const createBackupSnapshot = (
  cardId: string,
  reason: string,
  messages: TavernBackupMessageInput[],
  preserveFull = false,
  sessionId?: string,
): TavernAutoBackupSnapshot | null => {
  if (!safeKey(cardId) || !Array.isArray(messages) || messages.length === 0) return null;
  const compact = preserveFull
    ? messages.map((msg) => ({ ...msg, timestamp: Number.isFinite(msg.timestamp) ? msg.timestamp! : Date.now() }))
    : compactMessagesForBackup(messages);
  if (compact.length === 0) return null;
  const last = compact[compact.length - 1];
  return {
    id: `autobak_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    cardId,
    sessionId: normalizeBackupSessionId(sessionId),
    reason: String(reason || '自动备份').slice(0, 60),
    createdAt: Date.now(),
    messageCount: compact.length,
    preview: String(last?.content || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    messages: compact,
  };
};

const backupMutations = new Map<string, Promise<unknown>>();
const enqueueBackupMutation = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
  const previous = backupMutations.get(key) || Promise.resolve();
  const next = previous.then(fn, fn);
  backupMutations.set(key, next);
  const release = () => { if (backupMutations.get(key) === next) backupMutations.delete(key); };
  void next.then(release, release);
  return next;
};

/** Legacy synchronous local entry point. Cold or pending IDB writes must use the async API. */
export const saveTavernAutoBackup = (cardId: string, reason: string, messages: TavernBackupMessageInput[]): TavernAutoBackupSnapshot | null => {
  const key = safeKey(cardId);
  const snapshot = createBackupSnapshot(cardId, reason, messages);
  if (!snapshot || !key || backupMutations.has(key) || hasUnhydratedIdbRecord(key)) return null;
  const existing = loadTavernAutoBackups(cardId);
  const next = [snapshot, ...existing].slice(0, MAX_TAVERN_AUTO_BACKUPS);
  const res = writeLargeTavernValue(key, JSON.stringify(next));
  return (res.persisted || res.offloadedToIdb) ? snapshot : null;
};

export const saveTavernAutoBackupAsync = (
  cardId: string, reason: string, messages: TavernBackupMessageInput[], sessionId?: string, branchMemory?: ArchiveBranchMemory,
  protectBackupId?: string,
): Promise<TavernAutoBackupSnapshot | null> => {
  const key = safeKey(cardId);
  const snapshot = createBackupSnapshot(cardId, reason, messages, true, sessionId);
  if (!key || !snapshot) return Promise.resolve(null);
  if (branchMemory) {
    const memory = normalizeArchiveBranchMemory(branchMemory);
    if (!memory || memory.sessionId !== snapshot.sessionId) return Promise.resolve(null);
    snapshot.branchMemory = memory;
  }
  return enqueueBackupMutation(key, async () => {
    const wasCold = hasUnhydratedIdbRecord(key);
    const raw = await readLargeTavernValueAsync(key);
    if (wasCold && raw === null) return null;
    const existing = parseBackupSnapshots(raw, cardId);
    const protectedBackup = protectBackupId ? existing.find((item) => item.id === protectBackupId) : undefined;
    if (protectBackupId && !protectedBackup) return null;
    const next = [snapshot, ...existing].slice(0, MAX_TAVERN_AUTO_BACKUPS);
    // Creating the undo snapshot must not evict the one this restore operation depends on.
    if (protectedBackup && !next.includes(protectedBackup)) next[next.length - 1] = protectedBackup;
    const saved = await writeLargeTavernValueAsync(key, JSON.stringify(next));
    return saved.persisted ? snapshot : null;
  }).catch(() => null);
};

export const deleteTavernAutoBackup = (cardId: string, backupId: string): Promise<TavernAutoBackupSnapshot[] | null> => {
  const key = safeKey(cardId);
  if (!key) return Promise.resolve(null);
  return enqueueBackupMutation(key, async () => {
    const wasCold = hasUnhydratedIdbRecord(key);
    const raw = await readLargeTavernValueAsync(key);
    if (wasCold && raw === null) return null;
    const next = parseBackupSnapshots(raw, cardId).filter((b) => b.id !== backupId);
    const saved = await writeLargeTavernValueAsync(key, JSON.stringify(next));
    return saved.persisted ? next : null;
  }).catch(() => null);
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

// ============================================================
// ST `Auto-Title`：根据近期剧情自动拟定文学感章节/分支标题
// ============================================================

export const buildAutoChatTitlePrompt = (
  messages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>,
  charName: string,
): { systemPrompt: string; userPrompt: string } => {
  const snippet = messages
    .filter((m) => !m.hiddenFromAi && (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-10)
    .map((m) => `${m.role === 'user' ? '玩家' : charName}：${m.content.trim().slice(0, 260)}`)
    .join('\n');
  return {
    systemPrompt: '你是小说章节编辑。请根据对话情节拟定一个 6～14 字的中文章节标题（富有画面感，不带书名号、引号、序号或任何解释）。只输出标题本身。',
    userPrompt: `角色：${charName}\n近期剧情：\n${snippet || '（开篇相遇）'}\n\n章节标题：`,
  };
};

export const parseAutoChatTitleReply = (rawText: string): string => {
  const firstLine = String(rawText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || '';
  return firstLine
    .replace(/^(?:章节标题|标题|Title)\s*[:：]\s*/i, '')
    .replace(/^[《「『"'\s*#\-]+|[》」』"'\s*。！？!?]+$/g, '')
    .trim()
    .slice(0, 24);
};

// ============================================================
// ST `Qvink MessageSummarize` 分段剧情章回折叠压缩（范围摘要 + 可选对 AI 隐藏原文）
// ============================================================

const getVisibleChapterProse = (message: { role: string; content: string; hiddenFromAi?: boolean }): string => (
  !message.hiddenFromAi && (message.role === 'user' || message.role === 'assistant')
    ? immersiveHistoryText(message.content).trim() : ''
);

export const buildChapterCollapsePrompt = (
  messages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>,
  startFloor: number,
  endFloor: number,
  charName: string,
  userName: string,
): { systemPrompt: string; userPrompt: string; sourceCount: number } => {
  const safeStart = Math.max(1, Math.min(messages.length, Math.round(startFloor)));
  const safeEnd = Math.max(safeStart, Math.min(messages.length, Math.round(endFloor)));
  const lines = messages.slice(safeStart - 1, safeEnd).flatMap((message, index) => {
    const prose = getVisibleChapterProse(message);
    return prose ? ['#' + (safeStart + index) + ' ' + (message.role === 'user' ? userName : charName) + '：' + prose.slice(0, 500)] : [];
  });
  const transcript = lines.join('\n\n');
  return {
    sourceCount: lines.length,
    systemPrompt: [
      '你是严谨的剧情档案员。请将指定楼层区间的剧情浓缩为一段客观、紧凑的第三人称章回摘要（120～280字）。',
      '必须保留：关键地点变化、人物关系转折、重要约定/道具交接与未解伏笔；删除寒暄与重复描写。只输出摘要正文。',
    ].join('\n'),
    userPrompt: `请浓缩第 #${safeStart} 楼至 #${safeEnd} 楼的剧情：\n\n${transcript || '（该区间暂无有效对话）'}\n\n章回摘要：`,
  };
};

export const applyChapterCollapseToMessages = <T extends { id: string; role: 'user' | 'assistant' | 'system'; content: string; timestamp?: number; hiddenFromAi?: boolean; pinnedToContext?: boolean }>(
  messages: readonly T[],
  startFloor: number,
  endFloor: number,
  summaryText: string,
  hideOriginals: boolean,
): { messages: Array<T | { id: string; role: 'system'; content: string; timestamp: number; pinnedToContext: true }>; hiddenCount: number } => {
  const cleanSummary = String(summaryText || '').trim();
  if (!cleanSummary || messages.length === 0) {
    return { messages: [...messages], hiddenCount: 0 };
  }
  const safeStart = Math.max(1, Math.min(messages.length, Math.round(startFloor)));
  const safeEnd = Math.max(safeStart, Math.min(messages.length, Math.round(endFloor)));
  if (!messages.slice(safeStart - 1, safeEnd).some(getVisibleChapterProse)) return { messages: [...messages], hiddenCount: 0 };
  let hiddenCount = 0;
  const next: Array<T | { id: string; role: 'system'; content: string; timestamp: number; pinnedToContext: true }> = [];
  for (let i = 0; i < messages.length; i += 1) {
    const floor = i + 1;
    const msg = messages[i];
    if (hideOriginals && floor >= safeStart && floor <= safeEnd && !msg.pinnedToContext && getVisibleChapterProse(msg)) {
      next.push({ ...msg, hiddenFromAi: true });
      hiddenCount += 1;
    } else {
      next.push(msg);
    }
    if (floor === safeEnd) {
      next.push({
        id: `chapter_summary_${safeStart}_${safeEnd}_${Date.now().toString(36)}`,
        role: 'system',
        content: `【第 #${safeStart}–#${safeEnd} 幕章回摘要】\n${cleanSummary}`,
        timestamp: Date.now(),
        pinnedToContext: true,
      });
    }
  }
  return { messages: next, hiddenCount };
};

// ============================================================
// ST 剧情存档拼接合并（安全重编 ID + 自动去重首条重复开场白）
// ============================================================

const isDuplicateArchiveGreeting = <T extends { id: string; role: string; content: string; timestamp?: number }>(a: T, b: T): boolean => {
  if (a.role !== 'assistant' || b.role !== 'assistant' || a.id !== b.id || a.content.trim() !== b.content.trim()) return false;
  // Only suppress the exact same opening turn. A matching caption can still carry different media or other message data.
  const metadata = (msg: T) => Object.entries(msg)
    .filter(([key, value]) => key !== 'id' && key !== 'content' && key !== 'timestamp' && value !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return JSON.stringify(metadata(a)) === JSON.stringify(metadata(b));
};

export const spliceTavernChatMessages = <T extends { id: string; role: string; content: string; timestamp?: number }>(
  baseMessages: readonly T[],
  incomingMessages: readonly T[],
  mode: 'append' | 'prepend' = 'append',
): { messages: T[]; addedCount: number } => {
  if (!Array.isArray(incomingMessages) || incomingMessages.length === 0) {
    return { messages: [...baseMessages], addedCount: 0 };
  }
  let toMerge = [...incomingMessages];
  if (mode === 'append' && baseMessages.length > 0 && isDuplicateArchiveGreeting(baseMessages[0], toMerge[0])) {
    toMerge = toMerge.slice(1);
  }
  const stamp = Date.now().toString(36);
  const existingIds = new Set(baseMessages.map((m) => m.id));
  const reIded = toMerge.map((msg, idx) => {
    const nextId = existingIds.has(msg.id) ? `${msg.id}_m${stamp}_${idx}` : msg.id;
    existingIds.add(nextId);
    return { ...msg, id: nextId };
  });
  const combined = mode === 'prepend'
    ? [...reIded, ...baseMessages]
    : [...baseMessages, ...reIded];
  return { messages: combined, addedCount: reIded.length };
};

// ============================================================
// ST `ScenePulse` 分模型性能与 Prompt 缓存命中遥测剖析 (/perf)
// ============================================================

export interface ModelTelemetryRow {
  model: string;
  calls: number;
  avgLatencyMs: number;
  avgTokensPerSec: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalCachedTokens: number;
  cacheHitRatePct: number;
}

export interface ChatPerformanceTelemetryReport {
  measuredTurns: number;
  overallAvgLatencyMs: number;
  overallAvgTps: number;
  overallCacheHitRatePct: number;
  totalSavedCachedTokens: number;
  slowestFloor?: { floor: number; latencyMs: number; model: string };
  fastestFloor?: { floor: number; latencyMs: number; model: string };
  byModel: ModelTelemetryRow[];
}

export const computeChatPerformanceTelemetry = (
  messages: ReadonlyArray<{ role: string; usage?: TavernBackupMessageInput['usage'] }>,
): ChatPerformanceTelemetryReport => {
  const buckets = new Map<string, {
    calls: number;
    latencySum: number;
    latencyCount: number;
    tpsSum: number;
    tpsCount: number;
    promptTokens: number;
    completionTokens: number;
    cachedTokens: number;
  }>();

  let measuredTurns = 0;
  let totalLatency = 0;
  let totalLatencyCount = 0;
  let totalTps = 0;
  let totalTpsCount = 0;
  let totalPrompt = 0;
  let totalCached = 0;
  let slowestFloor: ChatPerformanceTelemetryReport['slowestFloor'];
  let fastestFloor: ChatPerformanceTelemetryReport['fastestFloor'];

  messages.forEach((msg, idx) => {
    if (msg.role !== 'assistant' || !msg.usage) return;
    const u = msg.usage;
    const hasMetric = Boolean(u.latencyMs || u.tokensPerSec || u.promptTokens || u.completionTokens || u.cachedTokens);
    if (!hasMetric) return;
    measuredTurns += 1;
    const model = (u.model || '默认模型').trim() || '默认模型';
    const b = buckets.get(model) || {
      calls: 0, latencySum: 0, latencyCount: 0, tpsSum: 0, tpsCount: 0,
      promptTokens: 0, completionTokens: 0, cachedTokens: 0,
    };
    b.calls += 1;
    if (typeof u.latencyMs === 'number' && Number.isFinite(u.latencyMs) && u.latencyMs > 0) {
      b.latencySum += u.latencyMs;
      b.latencyCount += 1;
      totalLatency += u.latencyMs;
      totalLatencyCount += 1;
      if (!slowestFloor || u.latencyMs > slowestFloor.latencyMs) {
        slowestFloor = { floor: idx + 1, latencyMs: Math.round(u.latencyMs), model };
      }
      if (!fastestFloor || u.latencyMs < fastestFloor.latencyMs) {
        fastestFloor = { floor: idx + 1, latencyMs: Math.round(u.latencyMs), model };
      }
    }
    if (typeof u.tokensPerSec === 'number' && Number.isFinite(u.tokensPerSec) && u.tokensPerSec > 0) {
      b.tpsSum += u.tokensPerSec;
      b.tpsCount += 1;
      totalTps += u.tokensPerSec;
      totalTpsCount += 1;
    }
    if (typeof u.promptTokens === 'number' && u.promptTokens > 0) {
      b.promptTokens += u.promptTokens;
      totalPrompt += u.promptTokens;
    }
    if (typeof u.completionTokens === 'number' && u.completionTokens > 0) {
      b.completionTokens += u.completionTokens;
    }
    if (typeof u.cachedTokens === 'number' && u.cachedTokens > 0) {
      b.cachedTokens += u.cachedTokens;
      totalCached += u.cachedTokens;
    }
    buckets.set(model, b);
  });

  const byModel: ModelTelemetryRow[] = [...buckets.entries()]
    .map(([model, b]) => ({
      model,
      calls: b.calls,
      avgLatencyMs: b.latencyCount > 0 ? Math.round(b.latencySum / b.latencyCount) : 0,
      avgTokensPerSec: b.tpsCount > 0 ? Math.round((b.tpsSum / b.tpsCount) * 10) / 10 : 0,
      totalPromptTokens: b.promptTokens,
      totalCompletionTokens: b.completionTokens,
      totalCachedTokens: b.cachedTokens,
      cacheHitRatePct: b.promptTokens > 0 ? Math.min(100, Math.round((b.cachedTokens / b.promptTokens) * 100)) : 0,
    }))
    .sort((a, b) => b.calls - a.calls);

  return {
    measuredTurns,
    overallAvgLatencyMs: totalLatencyCount > 0 ? Math.round(totalLatency / totalLatencyCount) : 0,
    overallAvgTps: totalTpsCount > 0 ? Math.round((totalTps / totalTpsCount) * 10) / 10 : 0,
    overallCacheHitRatePct: totalPrompt > 0 ? Math.min(100, Math.round((totalCached / totalPrompt) * 100)) : 0,
    totalSavedCachedTokens: totalCached,
    slowestFloor,
    fastestFloor,
    byModel,
  };
};

export const formatPerformanceTelemetrySummary = (report: ChatPerformanceTelemetryReport): string => {
  if (report.measuredTurns === 0) return '当前对话尚无带性能统计的 AI 回复记录';
  const parts = [
    `共 ${report.measuredTurns} 轮采样`,
    report.overallAvgLatencyMs > 0 ? `均耗时 ${(report.overallAvgLatencyMs / 1000).toFixed(1)}s` : '',
    report.overallAvgTps > 0 ? `均速 ${report.overallAvgTps} tok/s` : '',
    report.totalSavedCachedTokens > 0 ? `缓存命中 ${report.overallCacheHitRatePct}%（省 ${report.totalSavedCachedTokens.toLocaleString()} tok）` : '',
  ].filter(Boolean);
  return `⚡ 性能遥测：${parts.join(' · ')}`;
};

// ============================================================
// 区间楼层抽离为独立支线存档 (/extract-branch)
// ============================================================

export const extractFloorRangeMessages = <T extends { id: string }>(
  messages: readonly T[],
  startFloor: number,
  endFloor: number,
): { messages: T[]; startFloor: number; endFloor: number } => {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { messages: [], startFloor: 0, endFloor: 0 };
  }
  const safeStart = Math.max(1, Math.min(messages.length, Math.round(startFloor)));
  const safeEnd = Math.max(safeStart, Math.min(messages.length, Math.round(endFloor)));
  const stamp = Date.now().toString(36);
  const sliced = messages.slice(safeStart - 1, safeEnd).map((m, i) => ({
    ...m,
    id: `${m.id}_ext_${stamp}_${i}`,
  }));
  return { messages: sliced, startFloor: safeStart, endFloor: safeEnd };
};
