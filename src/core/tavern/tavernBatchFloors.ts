import type { TavernSession } from './tavernTypes';

type ChatMsg = TavernSession['messages'][number];

/**
 * 将当前已勾选楼层的最前一条到最后一条之间的所有楼层一次性连选。
 */
export const expandFloorSelectionRange = (
  messages: readonly ChatMsg[],
  selectedIds: readonly string[],
): string[] => {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const chosen = new Set(selectedIds);
  if (chosen.size < 2) return [...chosen];
  let firstIdx = -1;
  let lastIdx = -1;
  messages.forEach((m, idx) => {
    if (chosen.has(m.id)) {
      if (firstIdx === -1) firstIdx = idx;
      lastIdx = idx;
    }
  });
  if (firstIdx < 0 || lastIdx <= firstIdx) return [...chosen];
  return messages.slice(firstIdx, lastIdx + 1).map((m) => m.id);
};

export const applyBatchHideFloors = (
  messages: readonly ChatMsg[],
  selectedIds: readonly string[],
  hidden: boolean,
): { nextMessages: ChatMsg[]; changedCount: number } => {
  const chosen = new Set(selectedIds);
  if (chosen.size === 0) return { nextMessages: [...messages], changedCount: 0 };
  let changedCount = 0;
  const nextMessages = messages.map((msg) => {
    if (!chosen.has(msg.id)) return msg;
    const current = Boolean(msg.hiddenFromAi);
    if (current === hidden) return msg;
    changedCount += 1;
    if (hidden) {
      return { ...msg, hiddenFromAi: true };
    }
    const { hiddenFromAi: _removed, ...rest } = msg;
    return rest as ChatMsg;
  });
  return { nextMessages, changedCount };
};

export const applyBatchDeleteFloors = (
  messages: readonly ChatMsg[],
  selectedIds: readonly string[],
  preserveAtLeastOne = true,
): { nextMessages: ChatMsg[]; deletedCount: number; blockedAll: boolean } => {
  const chosen = new Set(selectedIds);
  if (chosen.size === 0 || messages.length === 0) {
    return { nextMessages: [...messages], deletedCount: 0, blockedAll: false };
  }
  const remaining = messages.filter((msg) => !chosen.has(msg.id));
  if (preserveAtLeastOne && remaining.length === 0) {
    return { nextMessages: [...messages], deletedCount: 0, blockedAll: true };
  }
  return {
    nextMessages: remaining,
    deletedCount: messages.length - remaining.length,
    blockedAll: false,
  };
};

export const exportSelectedFloorsText = (
  messages: readonly ChatMsg[],
  selectedIds: readonly string[],
  opts: { charName: string; userName: string; format: 'txt' | 'md' },
): string => {
  const chosen = new Set(selectedIds);
  const picked = messages.filter((msg) => chosen.has(msg.id));
  if (picked.length === 0) return '';
  const charLabel = opts.charName.trim() || '角色';
  const userLabel = opts.userName.trim() || '旅人';

  if (opts.format === 'md') {
    const header = `# ${charLabel} · 精选剧情摘录（共 ${picked.length} 楼）\n`;
    const body = picked.map((msg, i) => {
      const floorNo = messages.findIndex((m) => m.id === msg.id) + 1;
      const speaker = msg.role === 'user'
        ? userLabel
        : msg.role === 'system'
          ? '系统'
          : (msg.speakerName || charLabel);
      const hiddenBadge = msg.hiddenFromAi ? ' *(已对 AI 隐藏)*' : '';
      return `### #${floorNo || i + 1} ${speaker}${hiddenBadge}\n\n${msg.content.trim()}`;
    }).join('\n\n---\n\n');
    return `${header}\n${body}\n`;
  }

  return picked.map((msg, i) => {
    const floorNo = messages.findIndex((m) => m.id === msg.id) + 1;
    const speaker = msg.role === 'user'
      ? userLabel
      : msg.role === 'system'
        ? '系统'
        : (msg.speakerName || charLabel);
    return `[#${floorNo || i + 1}] ${speaker}:\n${msg.content.trim()}`;
  }).join('\n\n========================================\n\n');
};
