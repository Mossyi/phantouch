import { MAX_TAVERN_MESSAGE_ID_CHARS } from './tavernMessageAttachmentLimits';

/**
 * 长篇剧情「📖 章节分隔横幅 + 可跳转章节目录」（Chat Chapter Dividers & TOC）
 *
 * 按 `cardId::sessionId` 持久化每个楼层的章节标题，不污染 LLM 上下文，
 * 在长对话聊天流中渲染章节横幅并提供 1 秒目录定位跳转。
 */

export const TAVERN_CHAPTERS_STORAGE_KEY = 'ycy_tavern_chapters_v1';
const MAX_CHAPTERS_PER_SESSION = 80;
const MAX_SESSIONS_STORED = 150;

export interface TavernChapterMark {
  messageId: string;
  title: string;
  createdAt: number;
}

export interface TavernChapterTocItem {
  chapterNumber: number;
  messageId: string;
  floorNumber: number;
  title: string;
  excerpt: string;
  createdAt: number;
}

type ChapterStore = Record<string, TavernChapterMark[]>;
type ChapterWriteResult = { ok: true; mark: TavernChapterMark | null } | { ok: false; error: string };

const SESSION_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,160}::[a-zA-Z0-9_-]{1,80}$/;
const makeSessionKey = (cardId?: string | null, sessionId?: string | null): string => {
  const card = String(cardId || '').trim();
  const branch = String(sessionId || 'main').trim() || 'main';
  const key = card + '::' + branch;
  return SESSION_KEY_PATTERN.test(key) ? key : '';
};

const normalizeMessageId = (value: unknown): string => {
  const id = typeof value === 'string' ? value.trim() : '';
  return id.length <= MAX_TAVERN_MESSAGE_ID_CHARS ? id : '';
};

const readStore = (): ChapterStore | null => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(TAVERN_CHAPTERS_STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const out: ChapterStore = Object.create(null);
    for (const [key, list] of Object.entries(parsed)) {
      if (!SESSION_KEY_PATTERN.test(key) || !Array.isArray(list)) continue;
      const clean = new Map<string, TavernChapterMark>();
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Partial<TavernChapterMark>;
        const messageId = normalizeMessageId(obj.messageId);
        const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 60) : '';
        if (!messageId || !title) continue;
        clean.set(messageId, {
          messageId, title,
          createdAt: Number.isFinite(Number(obj.createdAt)) ? Number(obj.createdAt) : Date.now(),
        });
      }
      if (clean.size) out[key] = [...clean.values()];
    }
    return out;
  } catch {
    return null;
  }
};

export const loadChatChapterMarks = (
  cardId?: string | null,
  sessionId?: string | null,
): TavernChapterMark[] => {
  const key = makeSessionKey(cardId, sessionId);
  return key ? readStore()?.[key] ?? [] : [];
};

export const setChatChapterMark = (
  cardId: string,
  sessionId: string | null | undefined,
  messageId: string,
  title: string,
): ChapterWriteResult => {
  const key = makeSessionKey(cardId, sessionId);
  const safeMsgId = normalizeMessageId(messageId);
  if (!key || !safeMsgId) return { ok: false, error: '会话或消息编号无效，未保存章节' };
  const store = readStore();
  if (!store) return { ok: false, error: '无法读取原有章节，未保存修改' };
  const current = store[key] ?? [];
  const cleanTitle = String(title || '').trim().slice(0, 60);
  const existing = current.find((mark) => mark.messageId === safeMsgId);
  if (cleanTitle && !existing) {
    if (current.length >= MAX_CHAPTERS_PER_SESSION) {
      return { ok: false, error: '该分支已达到章节上限（' + MAX_CHAPTERS_PER_SESSION + '），未新增章节' };
    }
    if (current.length === 0 && Object.keys(store).length >= MAX_SESSIONS_STORED) {
      return { ok: false, error: '已达到章节分支存储上限（' + MAX_SESSIONS_STORED + '），未新增章节' };
    }
  }
  const mark = cleanTitle ? { messageId: safeMsgId, title: cleanTitle, createdAt: existing?.createdAt ?? Date.now() } : null;
  if (!mark && !existing) return { ok: true, mark: null };
  const next = current.filter((item) => item !== existing);
  if (mark) next.push(mark);
  if (next.length > 0) store[key] = next;
  else delete store[key];
  try {
    localStorage.setItem(TAVERN_CHAPTERS_STORAGE_KEY, JSON.stringify(store));
    return { ok: true, mark };
  } catch {
    return { ok: false, error: '章节保存失败，请检查本地存储空间' };
  }
};

export const removeChatChapterMark = (
  cardId: string,
  sessionId: string | null | undefined,
  messageId: string,
): ChapterWriteResult => setChatChapterMark(cardId, sessionId, messageId, '');

export const buildChapterToc = (
  messages: ReadonlyArray<{ id: string; content: string }>,
  marks: readonly TavernChapterMark[],
): TavernChapterTocItem[] => {
  if (marks.length === 0 || messages.length === 0) return [];
  const markById = new Map<string, TavernChapterMark>();
  for (const m of marks) markById.set(m.messageId, m);

  const toc: TavernChapterTocItem[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    const mark = markById.get(msg.id);
    if (!mark) continue;
    toc.push({
      chapterNumber: toc.length + 1,
      messageId: msg.id,
      floorNumber: i + 1,
      title: mark.title,
      excerpt: String(msg.content || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      createdAt: mark.createdAt,
    });
  }
  return toc;
};
