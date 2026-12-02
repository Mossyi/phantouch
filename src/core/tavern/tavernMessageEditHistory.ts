export interface EditableMessageLike {
  content: string;
  candidateReplies?: string[];
  activeCandidateIndex?: number;
  editHistory?: Array<{ content: string; editedAt: number }>;
}

export const MAX_MESSAGE_EDIT_HISTORY = 5;
export const MAX_EDIT_SNAPSHOT_CHARS = 24_000;

export interface MessageEditSnapshot {
  content: string;
  editedAt: number;
}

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
  const existing = Array.isArray(msg.editHistory) ? msg.editHistory : [];
  const nextStack = [
    ...existing,
    { content: prevContent.slice(0, MAX_EDIT_SNAPSHOT_CHARS), editedAt: now },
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
  const activeIdx = msg.activeCandidateIndex ?? 0;
  const nextCandidates = Array.isArray(msg.candidateReplies) && msg.candidateReplies.length > 0
    ? msg.candidateReplies.map((c, idx) => (idx === activeIdx ? latest.content : c))
    : msg.candidateReplies;

  const nextMsg: T = {
    ...msg,
    content: latest.content,
    ...(nextCandidates ? { candidateReplies: nextCandidates } : {}),
    ...(remaining.length > 0 ? { editHistory: remaining } : { editHistory: undefined }),
  };
  return {
    nextMsg,
    restored: true,
    remainingCount: remaining.length,
  };
};
