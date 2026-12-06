import { immersiveHistoryText } from './immersiveEnvelope';
import type { TavernCharacterCard } from './tavernTypes';

/**
 * 酒馆「最近对话 & 置顶会话」快速续聊引擎（源自 ST 1.19 `welcome-screen.js`）：
 * - 跨角色卡汇总有聊天记录的会话并按「置顶优先 → 最近活跃时间降序」排列
 * - 支持一键置顶/取消置顶常用剧情，持久化至 localStorage
 */

export const TAVERN_PINNED_CHATS_KEY = 'ycy_tavern_pinned_chats_v1';
export const MAX_PINNED_TAVERN_CHATS = 20;

export interface TavernRecentChatItem {
  cardId: string;
  cardName: string;
  avatar: string;
  tag: string;
  lastMessagePreview: string;
  lastMessageRole: 'user' | 'assistant' | 'system';
  messageCount: number;
  lastTimestamp: number;
  pinned: boolean;
}

export const loadPinnedTavernChatCardIds = (): string[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_PINNED_CHATS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim()))]
      .slice(0, MAX_PINNED_TAVERN_CHATS);
  } catch {
    return [];
  }
};

export const savePinnedTavernChatCardIds = (ids: readonly string[]): boolean => {
  const clean = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  if (clean.length > MAX_PINNED_TAVERN_CHATS || typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(TAVERN_PINNED_CHATS_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
};

export const prunePinnedTavernChats = (validIds: readonly string[]): string[] => {
  const current = loadPinnedTavernChatCardIds();
  const valid = new Set(validIds);
  const next = current.filter((id) => valid.has(id));
  if (next.length !== current.length) savePinnedTavernChatCardIds(next);
  return next;
};

export const togglePinnedTavernChatCard = (cardId: string, validIds?: readonly string[]): {
  pinned: boolean; pinnedIds: string[]; error?: string;
} => {
  const cleanId = String(cardId || '').trim();
  const current = validIds ? prunePinnedTavernChats(validIds) : loadPinnedTavernChatCardIds();
  const exists = current.includes(cleanId);
  if (!cleanId || (validIds && !validIds.includes(cleanId))) return { pinned: false, pinnedIds: current, error: '该角色已不存在' };
  if (!exists && current.length >= MAX_PINNED_TAVERN_CHATS) {
    return { pinned: false, pinnedIds: current, error: '最多置顶 20 个会话，请先取消其中一个' };
  }
  const next = exists ? current.filter((id) => id !== cleanId) : [cleanId, ...current];
  if (!savePinnedTavernChatCardIds(next)) return { pinned: exists, pinnedIds: current, error: '会话置顶保存失败' };
  return { pinned: !exists, pinnedIds: next };
};

export const formatRelativeChatTime = (timestamp: number, now = Date.now()): string => {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '刚刚';
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} 天前`;
  const d = new Date(timestamp);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export const buildRecentTavernChatsAsync = async (
  cards: readonly TavernCharacterCard[],
  getSessionAsync: (cardId: string) => Promise<Array<{ role?: string; content?: string; timestamp?: number }> | null>,
  options: {
    pinnedIds?: readonly string[];
    maxItems?: number;
    includeSingleGreetingIfPinned?: boolean;
  } = {},
): Promise<TavernRecentChatItem[]> => {
  const pinnedSet = new Set(options.pinnedIds ?? loadPinnedTavernChatCardIds());
  const maxItems = Math.min(40, Math.max(1, options.maxItems ?? 16));
  const includeSingleIfPinned = options.includeSingleGreetingIfPinned !== false;

  const items: TavernRecentChatItem[] = [];
  for (const card of cards) {
    let msgs: Array<{ role?: string; content?: string; timestamp?: number }> = [];
    try {
      msgs = (await getSessionAsync(card.id)) || [];
    } catch {
      msgs = [];
    }
    const pinned = pinnedSet.has(card.id);
    // 默认展示至少有 2 条消息（已实际开聊）或被用户置顶的会话
    const hasConversation = msgs.length >= 2 || (msgs.length === 1 && msgs[0]?.role === 'user');
    if (!hasConversation && !(pinned && includeSingleIfPinned)) continue;

    const lastMsg = msgs[msgs.length - 1];
    const rawPreview = lastMsg?.content
      ? (lastMsg.role === 'assistant' ? immersiveHistoryText(lastMsg.content) : lastMsg.content)
      : (card.firstMessage || '');
    const cleanPreview = rawPreview.replace(/\s+/g, ' ').trim().slice(0, 90) || '点击继续对话…';
    // Pasting or merging archived messages can put an older timestamp at the visible tail.
    let lastTimestamp = Number.isFinite(card.lastChattedAt) ? Math.max(0, card.lastChattedAt!) : 0;
    for (const message of msgs) {
      const timestamp = Number(message?.timestamp);
      if (Number.isFinite(timestamp) && timestamp > lastTimestamp) lastTimestamp = timestamp;
    }
    const lastRole: 'user' | 'assistant' | 'system' =
      lastMsg?.role === 'user' || lastMsg?.role === 'system' ? lastMsg.role : 'assistant';

    items.push({
      cardId: card.id,
      cardName: card.nickname || card.name,
      avatar: card.avatar,
      tag: card.tag || '',
      lastMessagePreview: cleanPreview,
      lastMessageRole: lastRole,
      messageCount: msgs.length,
      lastTimestamp,
      pinned,
    });
  }

  return items
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.lastTimestamp - a.lastTimestamp;
    })
    .slice(0, maxItems);
};
