/**
 * 聊天内「消息按段落拆分 / 相邻同角色合并」（Message Split & Merge）
 *
 * - 拆分：按空行（或无空行时按单换行）将过长回复拆为 2..6 条独立气泡，保留角色归属与首段附件；
 * - 合并：将当前气泡与紧邻的上一条同角色气泡无损合并，保留图片/音频/思维链。
 */

import type { TavernStoredMessage } from './tavernData';

export type SplittableMessage = Omit<TavernStoredMessage, 'timestamp'> & { timestamp?: number };

export const canSplitMessage = (msg?: Pick<SplittableMessage, 'content'> | null): boolean => {
  if (!msg?.content) return false;
  return splitTextIntoParagraphChunks(msg.content).length >= 2;
};

export const splitTextIntoParagraphChunks = (raw: string, maxChunks = 6): string[] => {
  const clean = String(raw || '').trim();
  if (!clean) return [];
  let parts = clean
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 2) {
    parts = clean
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (parts.length < 2) return [clean];
  if (parts.length <= maxChunks) return parts;
  const head = parts.slice(0, maxChunks - 1);
  const tail = parts.slice(maxChunks - 1).join('\n\n');
  return [...head, tail];
};

export const splitMessageByParagraphs = <T extends SplittableMessage>(
  messages: readonly T[],
  targetMsgId: string,
): { nextMessages: T[]; createdCount: number } | null => {
  const idx = messages.findIndex((m) => m.id === targetMsgId);
  if (idx < 0) return null;
  const target = messages[idx];
  const chunks = splitTextIntoParagraphChunks(target.content);
  if (chunks.length < 2) return null;

  const baseTs = typeof target.timestamp === 'number' && Number.isFinite(target.timestamp) ? target.timestamp : Date.now();
  const stamp = Date.now().toString(36);
  const replacements: T[] = chunks.map((chunk, i) => {
    if (i === 0) {
      return {
        ...target,
        content: chunk,
        candidateReplies: undefined,
        activeCandidateIndex: undefined,
        swipeInfo: undefined,
      };
    }
    return {
      ...target,
      id: `split_${stamp}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      content: chunk,
      timestamp: baseTs + i,
      images: undefined,
      audios: undefined,
      thinking: undefined,
      usage: undefined,
      logprobs: undefined,
      translatedContent: undefined,
      translatedThinking: undefined,
      candidateReplies: undefined,
      activeCandidateIndex: undefined,
      swipeInfo: undefined,
    };
  });

  const nextMessages = [
    ...messages.slice(0, idx),
    ...replacements,
    ...messages.slice(idx + 1),
  ];
  return { nextMessages, createdCount: replacements.length };
};

export const canMergeWithPrevious = <T extends SplittableMessage>(
  messages: readonly T[],
  targetMsgId: string,
): boolean => {
  const idx = messages.findIndex((m) => m.id === targetMsgId);
  if (idx <= 0) return false;
  const prev = messages[idx - 1];
  const curr = messages[idx];
  if (prev.role !== curr.role) return false;
  if (curr.role === 'assistant' && prev.speakerCardId && curr.speakerCardId && prev.speakerCardId !== curr.speakerCardId) {
    return false;
  }
  return true;
};

export const mergeMessageWithPrevious = <T extends SplittableMessage>(
  messages: readonly T[],
  targetMsgId: string,
): { nextMessages: T[]; mergedIntoId: string } | null => {
  if (!canMergeWithPrevious(messages, targetMsgId)) return null;
  const idx = messages.findIndex((m) => m.id === targetMsgId);
  const prev = messages[idx - 1];
  const curr = messages[idx];

  const mergedContent = [prev.content?.trim() || '', curr.content?.trim() || '']
    .filter(Boolean)
    .join('\n\n');
  const mergedImages = [
    ...(Array.isArray(prev.images) ? prev.images : []),
    ...(Array.isArray(curr.images) ? curr.images : []),
  ];
  const mergedThinking = [prev.thinking?.trim() || '', curr.thinking?.trim() || '']
    .filter(Boolean)
    .join('\n\n');

  const merged: T = {
    ...prev,
    content: mergedContent,
    ...(mergedImages.length > 0 ? { images: mergedImages } : {}),
    ...(mergedThinking ? { thinking: mergedThinking } : {}),
    candidateReplies: undefined,
    activeCandidateIndex: undefined,
    swipeInfo: undefined,
    translatedContent: undefined,
    translatedThinking: undefined,
  };

  const nextMessages = [
    ...messages.slice(0, idx - 1),
    merged,
    ...messages.slice(idx + 1),
  ];
  return { nextMessages, mergedIntoId: prev.id };
};

/**
 * 即时聊天「微信连发多气泡展示」纯视觉分段器：
 * 仅对不含 HTML 沙盒/围栏代码/Markdown 表格/状态栏的普通多段文本按空行拆分为 2..8 条视觉气泡；
 * 绝不修改底层聊天数组或发给模型的上下文。
 */
export const splitImMultiBubbleSegments = (raw: string, maxBubbles = 8): string[] => {
  const clean = String(raw || '').trim();
  if (!clean) return [];
  if (
    /```|~~~|<\/?(?:div|table|style|script|html|iframe|svg|StatusBlock|status_block|status[1-9]|details|form|section)\b/i.test(clean)
    || /^\s*\|.*\|\s*$/m.test(clean)
  ) {
    return [clean];
  }
  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length < 2) return [clean];
  if (paragraphs.length <= maxBubbles) return paragraphs;
  return [...paragraphs.slice(0, maxBubbles - 1), paragraphs.slice(maxBubbles - 1).join('\n\n')];
};
