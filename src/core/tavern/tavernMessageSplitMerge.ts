/**
 * 聊天内「消息按段落拆分 / 相邻同角色合并」（Message Split & Merge）
 *
 * - 拆分：按空行（或无空行时按单换行）将过长回复拆为 2..6 条独立气泡，保留角色归属与首段附件；
 * - 合并：将当前气泡与紧邻的上一条同角色气泡无损合并，保留图片/音频/思维链。
 */

import type { TavernStoredMessage } from './tavernData';
import { maxTavernMessageImages, MAX_TAVERN_MESSAGE_AUDIO_LABELS, MAX_TAVERN_MESSAGE_CONTENT_CHARS, MAX_TAVERN_MESSAGE_THINKING_CHARS } from './tavernMessageAttachmentLimits';
import { composeImmersiveEnvelope, splitImmersiveReply } from './immersiveEnvelope';

export type SplittableMessage = Omit<TavernStoredMessage, 'timestamp'> & { timestamp?: number; audios?: unknown[] };

export const canSplitMessage = (msg?: Pick<SplittableMessage, 'content'> | null): boolean => {
  if (!msg?.content) return false;
  const envelope = splitImmersiveReply(msg.content);
  return (!envelope.hasMarkup || Boolean(envelope.record)) && splitTextIntoParagraphChunks(envelope.body).length >= 2;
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
  const envelope = splitImmersiveReply(target.content);
  if (envelope.hasMarkup && !envelope.record) return null;
  const chunks = splitTextIntoParagraphChunks(envelope.body);
  if (chunks.length < 2) return null;

  const baseTs = typeof target.timestamp === 'number' && Number.isFinite(target.timestamp) ? target.timestamp : Date.now();
  const stamp = Date.now().toString(36);
  const replacements: T[] = chunks.map((chunk, i) => {
    const content = i === chunks.length - 1 && envelope.record ? composeImmersiveEnvelope(chunk, envelope.record) : chunk;
    if (i === 0) {
      return {
        ...target,
        content,
        translatedContent: undefined,
        translatedThinking: undefined,
        candidateReplies: undefined,
        activeCandidateIndex: undefined,
        swipeInfo: undefined,
      };
    }
    return {
      ...target,
      id: `split_${stamp}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      content,
      timestamp: baseTs + i,
      images: undefined,
      flashImage: undefined,
      imageCaptions: undefined,
      audios: undefined,
      audioLabels: undefined,
      thinking: undefined,
      thinkingDurationMs: undefined,
      usage: undefined,
      logprobs: undefined,
      translatedContent: undefined,
      translatedThinking: undefined,
      candidateReplies: undefined,
      activeCandidateIndex: undefined,
      swipeInfo: undefined,
      editHistory: undefined,
    };
  });

  const nextMessages = [
    ...messages.slice(0, idx),
    ...replacements,
    ...messages.slice(idx + 1),
  ];
  return { nextMessages, createdCount: replacements.length };
};

export const canMergeWithPreviousAt = <T extends SplittableMessage>(
  messages: readonly T[],
  idx: number,
): boolean => {
  if (idx <= 0 || idx >= messages.length) return false;
  const prev = messages[idx - 1];
  const curr = messages[idx];
  if (prev.role !== curr.role || Boolean(prev.hiddenFromAi) !== Boolean(curr.hiddenFromAi)) return false;
  if (curr.role === 'assistant' && prev.speakerCardId && curr.speakerCardId && prev.speakerCardId !== curr.speakerCardId) {
    return false;
  }
  return true;
};

export const canMergeWithPrevious = <T extends SplittableMessage>(
  messages: readonly T[],
  targetMsgId: string,
): boolean => {
  const idx = messages.findIndex((m) => m.id === targetMsgId);
  return canMergeWithPreviousAt(messages, idx);
};

export const getMergeAttachmentLimitViolation = <T extends SplittableMessage>(
  messages: readonly T[],
  targetMsgId: string,
): string | null => {
  const index = messages.findIndex((message) => message.id === targetMsgId);
  if (index <= 0) return null;
  const previous = messages[index - 1];
  const current = messages[index];
  const count = (value: unknown) => Array.isArray(value) ? value.length : 0;
  if (previous.flashImage && current.flashImage) return '最多 1 张场景图或闪图';
  const maxImages = maxTavernMessageImages(current.role);
  if (count(previous.images) + count(current.images) > maxImages) return '最多 ' + maxImages + ' 张图片';
  if (count(previous.audioLabels) + count(current.audioLabels) > MAX_TAVERN_MESSAGE_AUDIO_LABELS) return '最多 ' + MAX_TAVERN_MESSAGE_AUDIO_LABELS + ' 个音频标签';
  return null;
};

const joinMessageParts = (a?: string, b?: string) => [a?.trim() || '', b?.trim() || ''].filter(Boolean).join('\n\n');

export const getMergeTextLimitViolation = <T extends SplittableMessage>(messages: readonly T[], targetMsgId: string): string | null => {
  const index = messages.findIndex((message) => message.id === targetMsgId);
  if (index <= 0) return null;
  const previous = messages[index - 1];
  const current = messages[index];
  if (joinMessageParts(previous.content, current.content).length > MAX_TAVERN_MESSAGE_CONTENT_CHARS) return '正文';
  if (joinMessageParts(previous.thinking, current.thinking).length > MAX_TAVERN_MESSAGE_THINKING_CHARS) return '思考内容';
  return null;
};

export const mergeMessageWithPrevious = <T extends SplittableMessage>(
  messages: readonly T[],
  targetMsgId: string,
): { nextMessages: T[]; mergedIntoId: string } | null => {
  if (!canMergeWithPrevious(messages, targetMsgId) || getMergeAttachmentLimitViolation(messages, targetMsgId) || getMergeTextLimitViolation(messages, targetMsgId)) return null;
  const idx = messages.findIndex((m) => m.id === targetMsgId);
  const prev = messages[idx - 1];
  const curr = messages[idx];

  const mergedContent = joinMessageParts(prev.content, curr.content);
  const prevImages = Array.isArray(prev.images) ? prev.images : [];
  const currImages = Array.isArray(curr.images) ? curr.images : [];
  const mergedImages = [...prevImages, ...currImages];
  const prevCaptions = prevImages.map((_, i) => (Array.isArray(prev.imageCaptions) ? prev.imageCaptions[i] : '') || '');
  const currCaptions = currImages.map((_, i) => (Array.isArray(curr.imageCaptions) ? curr.imageCaptions[i] : '') || '');
  const mergedImageCaptions = [...prevCaptions, ...currCaptions];
  const hasAnyCaption = mergedImageCaptions.some((c) => Boolean(c.trim()));
  const mergedAudios = [...(prev.audios || []), ...(curr.audios || [])];
  const mergedThinking = joinMessageParts(prev.thinking, curr.thinking);

  const merged: T = {
    ...prev,
    content: mergedContent,
    ...(mergedImages.length > 0 ? { images: mergedImages } : {}),
    ...(mergedImages.length > 0 && hasAnyCaption ? { imageCaptions: mergedImageCaptions } : { imageCaptions: undefined }),
    ...(curr.flashImage && !prev.flashImage ? { flashImage: curr.flashImage } : {}),
    ...(mergedAudios.length > 0 ? { audios: mergedAudios } : {}),
    ...(prev.audioLabels?.length || curr.audioLabels?.length ? { audioLabels: [...(prev.audioLabels || []), ...(curr.audioLabels || [])] } : {}),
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
