/**
 * ST `Chat Transfer` 跨角色无损转档 / 换人续演引擎
 *
 * 将当前对话（全部或指定楼层区间）无损复制到另一张角色卡，可选自动重写角色名与发言人归属，
 * 并可连带迁移长期记忆摘要与会话变量，适合角色卡升级大改版或跨角色无缝接戏。
 */

import type { TavernCharacterCard } from './tavernTypes';
import type { TavernStoredMessage } from './tavernData';
import type { TavernVariableMap } from './tavernVariables';
import { transformImmersiveBody } from './immersiveEnvelope';
import { getActiveTavernSwipeIndex } from './tavernSwipeGallery';

export interface TavernChatTransferOptions {
  /** 1-based 起始楼层（缺省从第 1 楼开始） */
  startFloor?: number;
  /** 1-based 结束楼层（缺省到最后 1 楼） */
  endFloor?: number;
  /** 是否将正文与候选回复中的原角色名替换为目标角色名 */
  rewriteCharName?: boolean;
  /** 是否保留长期记忆摘要文本 */
  preserveMemory?: boolean;
  /** 是否保留会话变量 */
  preserveVariables?: boolean;
}

export type TavernChatTransferInputMessage = Omit<TavernStoredMessage, 'timestamp'> & { timestamp?: number };

export interface TavernChatTransferResult {
  messages: TavernStoredMessage[];
  memorySummary?: string;
  variables?: TavernVariableMap;
  stats: {
    messageCount: number;
    rewrittenMessages: number;
    totalChars: number;
  };
}

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const rewriteNameInText = (text: string, pattern: RegExp | undefined, toName: string): { text: string; changed: boolean } => {
  if (!text || !pattern || !toName) return { text, changed: false };
  // A single pass prevents newly inserted names from being matched again. The callback is literal.
  const out = text.replace(pattern, () => toName);
  return { text: out, changed: out !== text };
};

export const buildTransferredChatPayload = (params: {
  sourceCard: Pick<TavernCharacterCard, 'id' | 'name' | 'nickname'>;
  targetCard: Pick<TavernCharacterCard, 'id' | 'name' | 'nickname'>;
  messages: readonly TavernChatTransferInputMessage[];
  memorySummary?: string;
  variables?: TavernVariableMap;
  options?: TavernChatTransferOptions;
}): TavernChatTransferResult => {
  const { sourceCard, targetCard, messages, memorySummary, variables, options } = params;
  const total = messages.length;
  if (total === 0) {
    return {
      messages: [],
      stats: { messageCount: 0, rewrittenMessages: 0, totalChars: 0 },
    };
  }
  const startIdx = Math.max(0, Math.min(total - 1, Math.round(options?.startFloor ?? 1) - 1));
  const endIdx = Math.max(startIdx, Math.min(total - 1, Math.round(options?.endFloor ?? total) - 1));
  const sliced = messages.slice(startIdx, endIdx + 1);

  const shouldRewrite = options?.rewriteCharName !== false;
  const sourceNames = [...new Set([sourceCard.nickname, sourceCard.name].map((name) => name?.trim() || '').filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  const namePattern = shouldRewrite && sourceNames.length ? new RegExp(sourceNames.map(escapeRegex).join('|'), 'g') : undefined;
  const targetDisplayName = (targetCard.nickname || targetCard.name || '').trim();

  const stamp = Date.now().toString(36);
  let rewrittenMessages = 0;
  let totalChars = 0;

  const rewriteSafeContent = (raw: string): { text: string; changed: boolean } => {
    if (!namePattern || !targetDisplayName || !raw) return { text: raw, changed: false };
    let didChange = false;
    const text = transformImmersiveBody(raw, (body) => {
      const r = rewriteNameInText(body, namePattern, targetDisplayName);
      if (r.changed) didChange = true;
      return r.text;
    });
    return { text, changed: didChange };
  };

  const nextMessages: TavernStoredMessage[] = sliced.map((msg, idx) => {
    let changed = false;
    let content = msg.content || '';
    if (namePattern && targetDisplayName) {
      const r = rewriteSafeContent(content);
      content = r.text;
      if (r.changed) changed = true;
    }

    let candidateReplies: string[] | undefined;
    let nextActiveCandidateIndex: number | undefined = msg.activeCandidateIndex;
    let nextSwipeInfo = msg.swipeInfo
      ? msg.swipeInfo.map((slot) => slot?.speakerCardId === sourceCard.id
          ? { ...slot, speakerCardId: targetCard.id } : slot)
      : undefined;

    if (Array.isArray(msg.candidateReplies) && msg.candidateReplies.length > 0) {
      const prevActive = getActiveTavernSwipeIndex(msg);
      const dedupedReplies: string[] = [];
      const dedupedInfos: Array<NonNullable<typeof nextSwipeInfo>[number]> = [];
      const seen = new Map<string, number>();
      let mappedActive = 0;
      msg.candidateReplies.forEach((cand: string, i: number) => {
        const r = rewriteSafeContent(cand);
        if (r.changed) changed = true;
        const info = nextSwipeInfo?.[i];
        const existingPos = seen.get(r.text);
        if (existingPos === undefined) {
          const pos = dedupedReplies.length;
          seen.set(r.text, pos);
          dedupedReplies.push(r.text);
          dedupedInfos.push(info);
          if (i === prevActive) mappedActive = pos;
        } else {
          if (info?.pinned && dedupedInfos[existingPos] && !dedupedInfos[existingPos]?.pinned) {
            dedupedInfos[existingPos] = { ...dedupedInfos[existingPos], pinned: true };
          }
          if (i === prevActive) mappedActive = existingPos;
        }
      });
      if (dedupedReplies.length >= 2) {
        candidateReplies = dedupedReplies;
        nextActiveCandidateIndex = mappedActive;
        nextSwipeInfo = dedupedInfos.some(Boolean) ? dedupedInfos : undefined;
      } else {
        candidateReplies = undefined;
        nextActiveCandidateIndex = undefined;
        nextSwipeInfo = undefined;
      }
    }

    const isSourceSpeaker = msg.role === 'assistant'
      && (!msg.speakerCardId || msg.speakerCardId === sourceCard.id);

    if (changed) rewrittenMessages += 1;
    totalChars += content.length;

    return {
      ...msg,
      id: `xfer_${stamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      content,
      timestamp: typeof msg.timestamp === 'number' && Number.isFinite(msg.timestamp) ? msg.timestamp : Date.now(),
      candidateReplies,
      activeCandidateIndex: nextActiveCandidateIndex,
      swipeInfo: nextSwipeInfo,
      ...(content !== msg.content ? { translatedContent: undefined } : {}),
      ...(isSourceSpeaker
        ? {
            speakerCardId: targetCard.id,
            speakerName: targetDisplayName || targetCard.name,
          }
        : {}),
    };
  });

  let nextMemory: string | undefined;
  if (options?.preserveMemory !== false && memorySummary?.trim()) {
    nextMemory = rewriteNameInText(memorySummary, namePattern, targetDisplayName).text;
  }

  return {
    messages: nextMessages,
    ...(nextMemory ? { memorySummary: nextMemory } : {}),
    ...(options?.preserveVariables !== false && variables && Object.keys(variables).length > 0
      ? { variables: { ...variables } }
      : {}),
    stats: {
      messageCount: nextMessages.length,
      rewrittenMessages,
      totalChars,
    },
  };
};
