import type { TavernEmotionKey, TavernMessageUsage, TavernSwipeMeta } from './tavernTypes';

export interface SwipeGalleryMessageLike {
  id: string;
  content: string;
  thinking?: string;
  emotion?: TavernEmotionKey;
  usage?: TavernMessageUsage;
  candidateReplies?: string[];
  activeCandidateIndex?: number;
  swipeInfo?: Array<TavernSwipeMeta | undefined>;
}

export interface TavernSwipeGalleryItem {
  index: number;
  content: string;
  snippet: string;
  charCount: number;
  estTokens: number;
  isActive: boolean;
  isPinned: boolean;
  hasThinking: boolean;
  thinkingPreview: string;
  emotion?: TavernEmotionKey;
  modelName?: string;
  timestamp?: number;
}

const estimateCompactTokens = (text: string): number => {
  const s = String(text || '');
  if (!s) return 0;
  let cjk = 0;
  for (let i = 0; i < s.length; i += 1) {
    if (s.charCodeAt(i) >= 0x4e00 && s.charCodeAt(i) <= 0x9fff) cjk += 1;
  }
  return Math.max(1, Math.round(cjk * 0.72 + (s.length - cjk) * 0.28));
};

export const buildSwipeGalleryItems = (msg: SwipeGalleryMessageLike | null | undefined): TavernSwipeGalleryItem[] => {
  if (!msg) return [];
  const replies = Array.isArray(msg.candidateReplies) && msg.candidateReplies.length > 0
    ? msg.candidateReplies
    : [msg.content || ''];
  const activeIdx = Math.max(0, Math.min(replies.length - 1, msg.activeCandidateIndex ?? 0));
  const infos = Array.isArray(msg.swipeInfo) ? msg.swipeInfo : [];

  return replies.map((raw, index) => {
    const content = String(raw || '');
    const meta: TavernSwipeMeta | undefined = infos[index];
    const thinking = (index === activeIdx ? (meta?.thinking ?? msg.thinking) : meta?.thinking) || '';
    const emotion = (index === activeIdx ? (meta?.emotion ?? msg.emotion) : meta?.emotion);
    const modelName = (index === activeIdx ? (meta?.usage?.model ?? msg.usage?.model) : meta?.usage?.model);
    const compact = content.replace(/\s+/g, ' ').trim();
    return {
      index,
      content,
      snippet: compact.length > 160 ? `${compact.slice(0, 160)}…` : (compact || '（空内容）'),
      charCount: content.length,
      estTokens: estimateCompactTokens(content),
      isActive: index === activeIdx,
      isPinned: Boolean(meta?.pinned),
      hasThinking: thinking.trim().length > 0,
      thinkingPreview: thinking.replace(/\s+/g, ' ').trim().slice(0, 100),
      ...(emotion ? { emotion } : {}),
      ...(modelName ? { modelName } : {}),
      ...(meta?.timestamp ? { timestamp: meta.timestamp } : {}),
    };
  });
};

export const filterSwipeGalleryItems = (
  items: readonly TavernSwipeGalleryItem[],
  query: string,
  pinnedOnly = false,
): TavernSwipeGalleryItem[] => {
  const q = String(query || '').trim().toLowerCase();
  return items.filter((item) => {
    if (pinnedOnly && !item.isPinned) return false;
    if (!q) return true;
    return (
      item.content.toLowerCase().includes(q)
      || item.thinkingPreview.toLowerCase().includes(q)
      || (item.modelName || '').toLowerCase().includes(q)
      || `#${item.index + 1}`.includes(q)
    );
  });
};

/**
 * 清理某条消息中所有「未置顶且非当前激活」的 Swipe 候选回复，释放存储空间。
 * 保留当前激活项与全部已置顶项，并原子重映射 `activeCandidateIndex` 与 `swipeInfo`。
 */
export const pruneUnpinnedSwipes = <T extends SwipeGalleryMessageLike>(
  messages: readonly T[],
  msgId: string,
): { nextMessages: T[]; removedCount: number; keptCount: number } => {
  let removedCount = 0;
  let keptCount = 0;
  const nextMessages = messages.map((msg) => {
    if (msg.id !== msgId) return msg;
    const replies = Array.isArray(msg.candidateReplies) ? msg.candidateReplies : [];
    if (replies.length <= 1) {
      keptCount = Math.max(1, replies.length);
      return msg;
    }
    const activeIdx = Math.max(0, Math.min(replies.length - 1, msg.activeCandidateIndex ?? 0));
    const infos = Array.isArray(msg.swipeInfo) ? msg.swipeInfo : [];
    const nextReplies: string[] = [];
    const nextInfos: Array<TavernSwipeMeta | undefined> = [];
    let nextActiveIdx = 0;

    replies.forEach((reply, idx) => {
      const keep = idx === activeIdx || Boolean(infos[idx]?.pinned);
      if (keep) {
        if (idx === activeIdx) nextActiveIdx = nextReplies.length;
        nextReplies.push(reply);
        nextInfos.push(infos[idx]);
      } else {
        removedCount += 1;
      }
    });

    keptCount = nextReplies.length;
    if (removedCount === 0) return msg;

    return {
      ...msg,
      content: nextReplies[nextActiveIdx] ?? msg.content,
      candidateReplies: nextReplies,
      activeCandidateIndex: nextActiveIdx,
      swipeInfo: nextInfos,
    };
  });

  return { nextMessages, removedCount, keptCount };
};

/**
 * 安全删除指定索引的单条 Swipe（至少保留 1 条候选，绝不清空整条消息）。
 */
export const deleteSingleSwipeAt = <T extends SwipeGalleryMessageLike>(
  messages: readonly T[],
  msgId: string,
  swipeIndex: number,
): { nextMessages: T[]; deleted: boolean; nextActiveIndex: number } => {
  let deleted = false;
  let nextActiveIndex = 0;
  const nextMessages = messages.map((msg) => {
    if (msg.id !== msgId) return msg;
    const replies = Array.isArray(msg.candidateReplies) ? msg.candidateReplies : [];
    if (replies.length <= 1 || swipeIndex < 0 || swipeIndex >= replies.length) return msg;
    const infos = Array.isArray(msg.swipeInfo) ? [...msg.swipeInfo] : replies.map(() => undefined);
    const prevActive = Math.max(0, Math.min(replies.length - 1, msg.activeCandidateIndex ?? 0));

    const nextReplies = replies.filter((_, idx) => idx !== swipeIndex);
    const nextInfos = infos.filter((_, idx) => idx !== swipeIndex);
    const newActive = swipeIndex < prevActive
      ? prevActive - 1
      : Math.min(prevActive, nextReplies.length - 1);
    const activeMeta = nextInfos[newActive];

    deleted = true;
    nextActiveIndex = newActive;

    return {
      ...msg,
      content: nextReplies[newActive] ?? msg.content,
      candidateReplies: nextReplies,
      activeCandidateIndex: newActive,
      swipeInfo: nextInfos,
      ...(activeMeta?.thinking !== undefined ? { thinking: activeMeta.thinking } : {}),
      ...(activeMeta?.emotion !== undefined ? { emotion: activeMeta.emotion } : {}),
      ...(activeMeta?.usage !== undefined ? { usage: activeMeta.usage } : {}),
    };
  });

  return { nextMessages, deleted, nextActiveIndex };
};
