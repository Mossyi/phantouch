import { readPreference, writePreference } from '../ui/localPreferences';
import { immersiveBodyText, transformImmersiveBody } from './immersiveEnvelope';
import { MAX_TAVERN_MESSAGE_CONTENT_CHARS, MAX_TAVERN_MESSAGE_ID_CHARS, MAX_TAVERN_SESSION_CONTENT_CHARS } from './tavernMessageAttachmentLimits';

const validBookmarkId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= MAX_TAVERN_MESSAGE_ID_CHARS;
export interface MessageBookmark { id: string; content: string; role: string; savedAt: number }
export const bookmarkKey = (cardId: string) => `ycy_tavern_bookmarks_${cardId}`;
export function loadMessageBookmarks(cardId: string): MessageBookmark[] {
  const value = readPreference<unknown>(bookmarkKey(cardId), []);
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter(item => item && validBookmarkId(item.id) && typeof item.content === 'string' && !seen.has(item.id) && (seen.add(item.id), true)).slice(0, 200).map(item => ({ id: item.id, content: item.content.slice(0, 12000), role: item.role === 'user' ? 'user' : 'assistant', savedAt: Number.isFinite(item.savedAt) ? item.savedAt : 0 }));
}
export function toggleMessageBookmark(cardId: string, message: { id: string; content: string; role: string }) {
  if (!validBookmarkId(message.id)) throw new Error('消息编号无效，无法收藏');
  const current = loadMessageBookmarks(cardId);
  const exists = current.some(item => item.id === message.id);
  if (!exists && current.length >= 200) throw new Error('每个角色最多收藏 200 条消息，请先整理收藏');
  const displayContent = immersiveBodyText(message.content || '').slice(0, 12000);
  const next = exists ? current.filter(item => item.id !== message.id) : [{ id: message.id, content: displayContent, role: message.role, savedAt: Date.now() }, ...current];
  if (!writePreference(bookmarkKey(cardId), next)) throw new Error('收藏保存失败，请检查本地空间');
  return next;
}
const literalPattern = (needle: string, flags: string) => new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);

export function findMessageIds(messages: Array<{ id: string; content: string }>, query: string): string[] {
  const needle = query.trim().slice(0, 100);
  if (!needle) return [];
  const pattern = literalPattern(needle, 'iu');
  return messages.filter(m => pattern.test(immersiveBodyText(m.content || ''))).map(m => m.id);
}

export function highlightMessage(text: string, query: string): Array<{ text: string; hit: boolean }> {
  const needle = query.trim().slice(0, 100);
  if (!needle || !text) return [{ text, hit: false }];
  const parts: Array<{ text: string; hit: boolean }> = [];
  let start = 0;
  for (const match of text.matchAll(literalPattern(needle, 'giu'))) {
    if (parts.length >= 400) break;
    const index = match.index;
    if (index > start) parts.push({ text: text.slice(start, index), hit: false });
    parts.push({ text: match[0], hit: true });
    start = index + match[0].length;
  }
  if (start < text.length) parts.push({ text: text.slice(start), hit: false });
  return parts;
}

export interface ReplaceInMessagesOptions {
  caseSensitive?: boolean;
  scope?: 'all' | 'user' | 'assistant';
}

/**
 * 聊天历史批量查找替换：按作用域与大小写规则替换文本（同步更新当前激活的 candidateReplies 槽位），
 * 返回新消息数组与命中统计；不原地修改入参。
 */
export function replaceTextInTavernMessages<
  T extends { id: string; role: string; content: string; candidateReplies?: string[]; activeCandidateIndex?: number }
>(
  messages: readonly T[],
  findText: string,
  replaceText: string,
  options: ReplaceInMessagesOptions = {},
): { nextMessages: T[]; matchedMessages: number; totalReplacements: number; error?: string } {
  const unchanged = (error?: string) => ({ nextMessages: [...messages], matchedMessages: 0, totalReplacements: 0, error });
  const needle = findText.slice(0, 120);
  if (!needle) return unchanged();
  const replacement = replaceText.slice(0, 500);
  const scope = options.scope || 'all';
  const re = literalPattern(needle, options.caseSensitive ? 'gu' : 'giu');
  const tooLarge = '替换结果超过单条消息或会话的存储上限，原对话未改动';
  let sessionChars = messages.reduce((sum, msg) => sum + (msg.content?.length ?? 0), 0);
  let matchedMessages = 0;
  let totalReplacements = 0;
  const nextMessages: T[] = [];
  for (const msg of messages) {
    if (scope !== 'all' && msg.role !== scope) {
      nextMessages.push(msg);
      continue;
    }
    const raw = msg.content || '';
    let count = 0;
    let exceedsLimit = false;
    const updatedContent = transformImmersiveBody(raw, (body) => {
      let bodyLength = body.length;
      for (const match of body.matchAll(re)) {
        if (match[0] === replacement) continue;
        count += 1;
        bodyLength += replacement.length - match[0].length;
      }
      exceedsLimit = bodyLength > MAX_TAVERN_MESSAGE_CONTENT_CHARS
        || sessionChars - raw.length + bodyLength > MAX_TAVERN_SESSION_CONTENT_CHARS;
      return count && !exceedsLimit ? body.replace(re, () => replacement) : body;
    });
    if (!count || (updatedContent === raw && !exceedsLimit)) {
      nextMessages.push(msg);
      continue;
    }
    sessionChars += updatedContent.length - raw.length;
    if (exceedsLimit || updatedContent.length > MAX_TAVERN_MESSAGE_CONTENT_CHARS || sessionChars > MAX_TAVERN_SESSION_CONTENT_CHARS) {
      return unchanged(tooLarge);
    }
    let nextCandidates = msg.candidateReplies;
    if (Array.isArray(nextCandidates) && nextCandidates.length > 0) {
      const fallback = nextCandidates.indexOf(raw);
      const activeIdx = Number.isInteger(msg.activeCandidateIndex)
        ? Math.min(nextCandidates.length - 1, Math.max(0, msg.activeCandidateIndex!))
        : Math.max(0, fallback);
      if (nextCandidates.some((candidate, index) => index !== activeIdx && candidate === updatedContent)) {
        return unchanged('替换会使当前回复与另一条候选重复，原对话未改动');
      }
      nextCandidates = nextCandidates.map((candidate, index) => index === activeIdx ? updatedContent : candidate);
    }
    matchedMessages += 1;
    totalReplacements += count;
    nextMessages.push({
      ...msg,
      content: updatedContent,
      translatedContent: undefined,
      ...(nextCandidates ? { candidateReplies: nextCandidates } : {}),
    });
  }
  return { nextMessages, matchedMessages, totalReplacements };
}

/**
 * 将玩家收藏的高光消息导出为排版整洁的 Markdown 合集（含楼层定位与收藏时间）。
 */
export function exportBookmarksAsMarkdown(
  bookmarks: readonly MessageBookmark[],
  messages: ReadonlyArray<{ id: string }>,
  cardName: string,
): string {
  const safeTitle = String(cardName || '角色').trim();
  const lines: string[] = [
    `# ⭐ ${safeTitle} · 剧情高光收藏集`,
    '',
    `> 共收录 ${bookmarks.length} 条收藏片段 · 导出时间：${new Date().toLocaleString('zh-CN')}`,
    '',
  ];
  const floorById = new Map<string, number>();
  messages.forEach((m, idx) => floorById.set(m.id, idx + 1));

  bookmarks.forEach((b, idx) => {
    const floor = floorById.has(b.id) ? `#${floorById.get(b.id)}` : '历史快照';
    const speaker = b.role === 'user' ? '玩家' : safeTitle;
    const savedTime = b.savedAt > 0 ? new Date(b.savedAt).toLocaleString('zh-CN') : '';
    lines.push(`## ${idx + 1}. ${speaker}（${floor}${savedTime ? ` · ${savedTime}` : ''}）`);
    lines.push('');
    lines.push(b.content.trim());
    lines.push('');
    lines.push('---');
    lines.push('');
  });
  return lines.join('\n');
}
