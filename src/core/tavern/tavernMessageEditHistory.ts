import { immersiveHistoryText } from './immersiveEnvelope';
import { isTavernGenerationNotice } from './tavernMemory';
import { activateTavernSwipe, getActiveTavernSwipeIndex, type SwipeGalleryMessageLike } from './tavernSwipeGallery';

export interface EditableMessageLike extends Omit<SwipeGalleryMessageLike, 'id'> {
  editHistory?: Array<{ content: string; editedAt: number }>;
}

export type TavernUserMessageEditRoute = 'retry' | 'retry_with_backup' | 'rewrite';

/** The last failed user turn can retry in place. A successful/later turn is always a rewrite. */
export const resolveTavernUserMessageEdit = (
  rows: ReadonlyArray<{ id: string; role: string; content: string; candidateReplies?: readonly string[] }>,
  index: number,
): TavernUserMessageEditRoute => {
  if (rows[index]?.role !== 'user') return 'rewrite';
  const tail = rows.slice(index + 1);
  if (tail.some((row) => row.role === 'user')) return 'rewrite';
  let lastAssistant: (typeof tail)[number] | undefined;
  for (let i = tail.length - 1; i >= 0; i--) {
    if (tail[i].role === 'assistant') { lastAssistant = tail[i]; break; }
  }
  if (lastAssistant && !isTavernGenerationNotice(lastAssistant)) {
    const partial = lastAssistant.id.startsWith('msg_partial_')
      && lastAssistant.content.trimEnd().endsWith('（⚠️ 以上内容在生成中断前已接收）');
    const stopped = lastAssistant.id.startsWith('msg_stopped_') && !lastAssistant.candidateReplies?.length;
    // The send finalizer can persist this fallback under a normal assistant ID, even inside an immersion envelope.
    // Keep the original snapshot when retrying it: there may still be earlier group replies or attached media.
    const emptyReply = /^(?:msg_|scene_reply_)/.test(lastAssistant.id) && !lastAssistant.candidateReplies?.length
      && immersiveHistoryText(lastAssistant.content).trim() === '（角色暂时没有说话。）';
    if (!partial && !stopped && !emptyReply) return 'rewrite';
  }
  return tail.some((row) => !isTavernGenerationNotice(row)) ? 'retry_with_backup' : 'retry';
};

export const MAX_MESSAGE_EDIT_HISTORY = 5;
export const MAX_EDIT_SNAPSHOT_CHARS = 24_000;

export interface MessageEditSnapshot {
  content: string;
  editedAt: number;
}

/** Keep the latest complete, valid snapshots; a partial prior version is not safe to undo to. */
export const normalizeMessageEditHistory = (value: unknown, maxChars = MAX_EDIT_SNAPSHOT_CHARS * MAX_MESSAGE_EDIT_HISTORY): MessageEditSnapshot[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const snapshots = value.slice(-MAX_MESSAGE_EDIT_HISTORY);
  const result: MessageEditSnapshot[] = [];
  let remaining = maxChars;
  for (let i = snapshots.length - 1; i >= 0; i--) {
    const item = snapshots[i];
    if (!item || typeof item.content !== 'string' || !Number.isFinite(item.editedAt) || item.editedAt < 0) continue;
    if (item.content.length > MAX_EDIT_SNAPSHOT_CHARS || item.content.length > remaining) break;
    result.unshift({ content: item.content, editedAt: item.editedAt });
    remaining -= item.content.length;
  }
  return result.length ? result : undefined;
};

/**
 * 在保存单楼气泡新内容前，将旧内容压入有界编辑撤销栈（最多保留近 5 版，单版上限 24,000 字）。
 * 若内容未发生实际变化，不重复压栈。
 */
export const recordMessageEditSnapshot = (
  msg: EditableMessageLike,
  nextContent: string,
  now = Date.now(),
): MessageEditSnapshot[] | undefined => {
  const prevContent = String(msg.content || '');
  if (prevContent === nextContent) return msg.editHistory;
  // Never persist a silently truncated snapshot; normalizeMessageEditHistory rejects >MAX_EDIT_SNAPSHOT_CHARS as unsafe to undo to.
  if (prevContent.length > MAX_EDIT_SNAPSHOT_CHARS) return msg.editHistory;
  const existing = Array.isArray(msg.editHistory) ? msg.editHistory : [];
  const nextStack = [
    ...existing,
    { content: prevContent, editedAt: now },
  ].slice(-MAX_MESSAGE_EDIT_HISTORY);
  return nextStack;
};

/**
 * 从单楼气泡编辑历史栈弹出最近一版并恢复正文（同步更新当前激活 Swipe 槽位内容）。
 */
export const undoMessageEditSnapshot = <T extends EditableMessageLike>(
  msg: T,
): { nextMsg: T; restored: boolean; remainingCount: number } => {
  const stack = Array.isArray(msg.editHistory) ? msg.editHistory : [];
  if (stack.length === 0) {
    return { nextMsg: msg, restored: false, remainingCount: 0 };
  }
  const latest = stack[stack.length - 1];
  const remaining = stack.slice(0, -1);
  const activeIdx = getActiveTavernSwipeIndex(msg);
  const existingIdx = msg.candidateReplies?.indexOf(latest.content) ?? -1;
  // A prior edit is usually still a swipe. Select that slot rather than creating duplicate text
  // with the newer edit's metadata (the persistence normalizer would then drop that newer swipe).
  const selected = existingIdx >= 0 ? activateTavernSwipe(msg, existingIdx) : msg;
  const replacesActive = existingIdx < 0 && Boolean(msg.candidateReplies?.length);
  const nextMsg: T = {
    ...selected,
    content: latest.content,
    translatedContent: undefined,
    translatedThinking: undefined,
    ...(replacesActive ? {
      candidateReplies: msg.candidateReplies!.map((content, index) => index === activeIdx ? latest.content : content),
      swipeInfo: msg.swipeInfo?.map((info, index) => index === activeIdx ? undefined : info),
      thinking: undefined, thinkingDurationMs: undefined, usage: undefined, emotion: undefined,
    } : {}),
    ...(remaining.length > 0 ? { editHistory: remaining } : { editHistory: undefined }),
  };
  return {
    nextMsg,
    restored: true,
    remainingCount: remaining.length,
  };
};
