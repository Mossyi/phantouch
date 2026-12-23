import type { TavernEmotionKey, TavernMessageUsage, TavernSwipeMeta } from './tavernTypes';

export interface SwipeGalleryMessageLike {
  id: string;
  content: string;
  thinking?: string;
  emotion?: TavernEmotionKey;
  usage?: TavernMessageUsage;
  images?: string[];
  speakerCardId?: string;
  thinkingDurationMs?: number;
  anthropicThinkingBlocks?: Array<Record<string, unknown>>;
  reasoningDetails?: unknown[];
  timestamp?: number;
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

    if (nextReplies.length < 2) {
      const survivingMeta = nextInfos[0];
      return {
        ...msg,
        content: nextReplies[0] ?? msg.content,
        candidateReplies: undefined,
        activeCandidateIndex: undefined,
        swipeInfo: undefined,
        ...(survivingMeta?.thinking !== undefined ? { thinking: survivingMeta.thinking } : {}),
        ...(survivingMeta?.thinkingDurationMs !== undefined ? { thinkingDurationMs: survivingMeta.thinkingDurationMs } : {}),
        ...(survivingMeta?.usage !== undefined ? { usage: survivingMeta.usage } : {}),
        ...(survivingMeta?.emotion !== undefined ? { emotion: survivingMeta.emotion } : {}),
        ...(survivingMeta?.images !== undefined ? { images: survivingMeta.images } : {}),
      };
    }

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

export const getActiveTavernSwipeIndex = (msg: Pick<SwipeGalleryMessageLike, 'candidateReplies' | 'content' | 'activeCandidateIndex'>): number => {
  const replies = msg.candidateReplies ?? [];
  if (replies.length === 0) return 0;
  const index = Number.isInteger(msg.activeCandidateIndex) ? msg.activeCandidateIndex! : replies.indexOf(msg.content);
  return Math.min(replies.length - 1, Math.max(0, index));
};

/** Project one candidate's text and metadata together. Never inherit another candidate's display artifacts. */
export const activateTavernSwipe = <T extends Omit<SwipeGalleryMessageLike, 'id'>>(msg: T, index: number): T => {
  const replies = msg.candidateReplies;
  if (!replies || !Number.isInteger(index) || index < 0 || index >= replies.length) return msg;
  const active = getActiveTavernSwipeIndex(msg);
  if (index === active) return msg;
  const swipeInfo = Array.from({ length: replies.length }, (_, i) => i === active ? {
    ...msg.swipeInfo?.[i],
    thinking: msg.thinking, thinkingDurationMs: msg.thinkingDurationMs, usage: msg.usage,
    emotion: msg.emotion, images: msg.images, speakerCardId: msg.speakerCardId,
    anthropicThinkingBlocks: msg.anthropicThinkingBlocks,
    reasoningDetails: msg.reasoningDetails,
    timestamp: msg.swipeInfo?.[i]?.timestamp ?? msg.timestamp,
  } : msg.swipeInfo?.[i]);
  const target = swipeInfo[index];
  return {
    ...msg,
    content: replies[index], activeCandidateIndex: index, swipeInfo,
    thinking: target?.thinking, thinkingDurationMs: target?.thinkingDurationMs, usage: target?.usage,
    emotion: target?.emotion, images: target?.images, speakerCardId: target?.speakerCardId ?? msg.speakerCardId,
    anthropicThinkingBlocks: target?.anthropicThinkingBlocks,
    reasoningDetails: target?.reasoningDetails,
    translatedContent: undefined, translatedThinking: undefined, imageCaptions: undefined,
    citations: undefined, logprobs: undefined, flashImage: undefined, toolCalls: undefined,
  };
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
    if (replies.length <= 1 || !Number.isInteger(swipeIndex) || swipeIndex < 0 || swipeIndex >= replies.length) return msg;
    const prevActive = getActiveTavernSwipeIndex(msg);
    const targetIndex = swipeIndex === prevActive
      ? (prevActive + 1 < replies.length ? prevActive + 1 : prevActive - 1)
      : prevActive;
    const projected = activateTavernSwipe(msg, targetIndex);
    const remaining = replies.filter((_, idx) => idx !== swipeIndex);
    const remainingInfo = replies.map((_, idx) => projected.swipeInfo?.[idx]).filter((_, idx) => idx !== swipeIndex);
    const newActive = targetIndex - (swipeIndex < targetIndex ? 1 : 0);
    deleted = true;
    nextActiveIndex = newActive;
    return { ...projected, candidateReplies: remaining, activeCandidateIndex: newActive, swipeInfo: remainingInfo };
  });

  return { nextMessages, deleted, nextActiveIndex };
};
