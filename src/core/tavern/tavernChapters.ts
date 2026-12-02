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

const makeSessionKey = (cardId?: string | null, sessionId?: string | null): string => {
  const c = String(cardId || '').trim();
  if (!c || !/^[a-zA-Z0-9_-]{1,120}$/.test(c)) return '';
  const s = String(sessionId || 'main').trim() || 'main';
  return /^[a-zA-Z0-9_-]{1,120}$/.test(s) ? `${c}::${s}` : `${c}::main`;
};

const readStore = (): ChapterStore => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(TAVERN_CHAPTERS_STORAGE_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: ChapterStore = {};
    let count = 0;
    for (const [k, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (count >= MAX_SESSIONS_STORED) break;
      if (!Array.isArray(list)) continue;
      const clean: TavernChapterMark[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Partial<TavernChapterMark>;
        const messageId = String(obj.messageId || '').trim().slice(0, 120);
        const title = String(obj.title || '').trim().slice(0, 60);
        if (!messageId || !title) continue;
        clean.push({
          messageId,
          title,
          createdAt: Number.isFinite(Number(obj.createdAt)) ? Number(obj.createdAt) : Date.now(),
        });
        if (clean.length >= MAX_CHAPTERS_PER_SESSION) break;
      }
      if (clean.length > 0) {
        out[k] = clean;
        count += 1;
      }
    }
    return out;
  } catch {
    return {};
  }
};

const writeStore = (store: ChapterStore): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(TAVERN_CHAPTERS_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
};

export const loadChatChapterMarks = (
  cardId?: string | null,
  sessionId?: string | null,
): TavernChapterMark[] => {
  const key = makeSessionKey(cardId, sessionId);
  if (!key) return [];
  return readStore()[key] || [];
};

export const setChatChapterMark = (
  cardId: string,
  sessionId: string | null | undefined,
  messageId: string,
  title: string,
): TavernChapterMark[] => {
  const key = makeSessionKey(cardId, sessionId);
  const safeMsgId = String(messageId || '').trim().slice(0, 120);
  if (!key || !safeMsgId) return [];
  const store = readStore();
  const current = store[key] || [];
  const cleanTitle = String(title || '').trim().slice(0, 60);
  const filtered = current.filter((m) => m.messageId !== safeMsgId);
  const next = cleanTitle
    ? [...filtered, { messageId: safeMsgId, title: cleanTitle, createdAt: Date.now() }].slice(-MAX_CHAPTERS_PER_SESSION)
    : filtered;
  if (next.length > 0) store[key] = next;
  else delete store[key];
  writeStore(store);
  return next;
};

export const removeChatChapterMark = (
  cardId: string,
  sessionId: string | null | undefined,
  messageId: string,
): TavernChapterMark[] => setChatChapterMark(cardId, sessionId, messageId, '');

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
