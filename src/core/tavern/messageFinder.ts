import { readPreference, writePreference } from '../ui/localPreferences';
import { immersiveBodyText, transformImmersiveBody } from './immersiveEnvelope';
export interface MessageBookmark { id: string; content: string; role: string; savedAt: number }
export const bookmarkKey = (cardId: string) => `ycy_tavern_bookmarks_${cardId}`;
export function loadMessageBookmarks(cardId: string): MessageBookmark[] {
  const value = readPreference<unknown>(bookmarkKey(cardId), []);
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter(item => item && typeof item.id === 'string' && item.id.length <= 160 && typeof item.content === 'string' && !seen.has(item.id) && (seen.add(item.id), true)).slice(0, 200).map(item => ({ id: item.id, content: item.content.slice(0, 12000), role: item.role === 'user' ? 'user' : 'assistant', savedAt: Number.isFinite(item.savedAt) ? item.savedAt : 0 }));
}
export function toggleMessageBookmark(cardId: string, message: { id: string; content: string; role: string }) {
  const current = loadMessageBookmarks(cardId);
  const exists = current.some(item => item.id === message.id);
  if (!exists && current.length >= 200) throw new Error('每个角色最多收藏 200 条消息，请先整理收藏');
  const displayContent = immersiveBodyText(message.content || '').slice(0, 12000);
  const next = exists ? current.filter(item => item.id !== message.id) : [{ id: message.id, content: displayContent, role: message.role, savedAt: Date.now() }, ...current];
  if (!writePreference(bookmarkKey(cardId), next)) throw new Error('收藏保存失败，请检查本地空间');
  return next;
}
export function findMessageIds(messages: Array<{ id: string; content: string }>, query: string): string[] {
  const needle = query.trim().slice(0, 100).toLowerCase();
  return needle ? messages.filter(m => immersiveBodyText(m.content || '').toLowerCase().includes(needle)).map(m => m.id) : [];
}
export function highlightMessage(text: string, query: string): Array<{ text: string; hit: boolean }> {
  const needle = query.trim().slice(0, 100).toLowerCase();
  if (!needle) return [{ text, hit: false }];
  const lower = text.toLowerCase(), parts: Array<{ text: string; hit: boolean }> = [];
  let start = 0, index = lower.indexOf(needle);
  while (index >= 0 && parts.length < 400) { if (index > start) parts.push({ text: text.slice(start, index), hit: false }); parts.push({ text: text.slice(index, index + needle.length), hit: true }); start = index + needle.length; index = lower.indexOf(needle, start); }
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
): { nextMessages: T[]; matchedMessages: number; totalReplacements: number } {
  const needle = findText.slice(0, 120);
  if (!needle) {
    return { nextMessages: [...messages], matchedMessages: 0, totalReplacements: 0 };
  }
  const replacement = replaceText.slice(0, 500);
  const scope = options.scope || 'all';
  const flags = options.caseSensitive ? 'g' : 'gi';
  const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);

  let matchedMessages = 0;
  let totalReplacements = 0;
  const nextMessages = messages.map((msg) => {
    if (scope === 'user' && msg.role !== 'user') return msg;
    if (scope === 'assistant' && msg.role !== 'assistant') return msg;
    const raw = msg.content || '';
    let count = 0;
    const updatedContent = transformImmersiveBody(raw, (body) => body.replace(re, () => {
      count += 1;
      return replacement;
    }));
    if (count === 0) return msg;
    matchedMessages += 1;
    totalReplacements += count;
    let nextCandidates = msg.candidateReplies;
    if (Array.isArray(msg.candidateReplies) && msg.candidateReplies.length > 0) {
      const activeIdx = typeof msg.activeCandidateIndex === 'number'
        ? msg.activeCandidateIndex
        : msg.candidateReplies.indexOf(raw);
      if (activeIdx >= 0 && activeIdx < msg.candidateReplies.length) {
        nextCandidates = msg.candidateReplies.map((cand, i) => (i === activeIdx ? updatedContent : cand));
      }
    }
    return {
      ...msg,
      content: updatedContent,
      translatedContent: undefined,
      ...(nextCandidates ? { candidateReplies: nextCandidates } : {}),
    };
  });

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
  messages.forEach((m, idx) => floorById.set(m.id, idx));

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
