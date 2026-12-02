import type { TavernWorldbook } from './tavernWorldbooks';

export interface WorldbookBulkReplaceFields {
  name?: boolean;
  keywords?: boolean;
  content?: boolean;
}

export interface WorldbookBulkReplaceOptions {
  find: string;
  replace: string;
  useRegex?: boolean;
  caseSensitive?: boolean;
  fields?: WorldbookBulkReplaceFields;
  /** 仅作用于指定世界书 ID；留空则按 enabledBooksOnly 筛选全部世界书 */
  bookIds?: readonly string[];
  enabledBooksOnly?: boolean;
}

export interface WorldbookBulkReplaceEntryPreview {
  bookId: string;
  bookName: string;
  entryId: string;
  entryLabel: string;
  hits: number;
  beforeSnippet: string;
  afterSnippet: string;
}

export interface WorldbookBulkReplacePreviewResult {
  ok: boolean;
  error?: string;
  totalHits: number;
  matchedEntries: number;
  previews: WorldbookBulkReplaceEntryPreview[];
}

export interface WorldbookBulkReplaceApplyResult {
  ok: boolean;
  error?: string;
  nextBooks: TavernWorldbook[];
  changedEntries: number;
  totalReplacements: number;
  undoSnapshot: TavernWorldbook[];
}

const escapeRegExp = (str: string): string => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const compileBulkReplaceRegex = (
  find: string,
  useRegex: boolean,
  caseSensitive: boolean,
): { ok: true; regex: RegExp } | { ok: false; error: string } => {
  if (!find) return { ok: false, error: '请输入要查找的关键词或正则表达式' };
  if (find.length > 300) return { ok: false, error: '查找表达式过长（上限 300 字）' };
  const flags = caseSensitive ? 'g' : 'gi';
  if (!useRegex) {
    return { ok: true, regex: new RegExp(escapeRegExp(find), flags) };
  }
  // 极简防 ReDoS 嵌套量词拦截
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(find)) {
    return { ok: false, error: '检测到高风险嵌套量词正则，请简化表达式后再试' };
  }
  try {
    const regex = new RegExp(find, flags);
    if (regex.test('')) {
      return { ok: false, error: '正则表达式不能匹配空字符串' };
    }
    regex.lastIndex = 0;
    return { ok: true, regex };
  } catch (err) {
    return { ok: false, error: `正则语法错误：${err instanceof Error ? err.message : String(err)}` };
  }
};

const replaceWithCount = (
  source: string,
  regex: RegExp,
  replacement: string,
  useRegex: boolean,
): { next: string; hits: number } => {
  if (!source) return { next: source, hits: 0 };
  let hits = 0;
  regex.lastIndex = 0;
  const next = source.replace(regex, (...args) => {
    hits += 1;
    if (!useRegex) return replacement;
    const matchStr = String(args[0] ?? '');
    return replacement.replace(/\$(&|\$|[1-9])/g, (_, token: string) => {
      if (token === '$') return '$';
      if (token === '&') return matchStr;
      const idx = Number(token);
      return typeof args[idx] === 'string' ? args[idx] : '';
    });
  });
  return { next, hits };
};

const makeContextSnippet = (text: string, regex: RegExp): string => {
  regex.lastIndex = 0;
  const m = regex.exec(text);
  if (!m) return text.replace(/\s+/g, ' ').slice(0, 90);
  const start = Math.max(0, m.index - 24);
  const end = Math.min(text.length, m.index + m[0].length + 40);
  const slice = text.slice(start, end).replace(/\s+/g, ' ');
  return `${start > 0 ? '…' : ''}${slice}${end < text.length ? '…' : ''}`;
};

const isBookTargeted = (book: TavernWorldbook, options: WorldbookBulkReplaceOptions): boolean => {
  if (options.bookIds && options.bookIds.length > 0) {
    return options.bookIds.includes(book.id);
  }
  if (options.enabledBooksOnly) {
    return book.enabled;
  }
  return true;
};

export const previewWorldbookBulkReplace = (
  books: readonly TavernWorldbook[],
  options: WorldbookBulkReplaceOptions,
): WorldbookBulkReplacePreviewResult => {
  const useRegex = Boolean(options.useRegex);
  const compiled = compileBulkReplaceRegex(options.find, useRegex, Boolean(options.caseSensitive));
  if (!compiled.ok) {
    return { ok: false, error: compiled.error, totalHits: 0, matchedEntries: 0, previews: [] };
  }
  const fields = {
    name: options.fields?.name !== false,
    keywords: options.fields?.keywords !== false,
    content: options.fields?.content !== false,
  };
  const previews: WorldbookBulkReplaceEntryPreview[] = [];
  let totalHits = 0;
  let matchedEntries = 0;

  for (const book of books) {
    if (!isBookTargeted(book, options)) continue;
    for (const entry of book.entries) {
      let entryHits = 0;
      let beforeSnippet = '';
      let afterSnippet = '';

      if (fields.name && entry.name) {
        const res = replaceWithCount(entry.name, compiled.regex, options.replace, useRegex);
        if (res.hits > 0) {
          entryHits += res.hits;
          beforeSnippet = beforeSnippet || makeContextSnippet(entry.name, compiled.regex);
          afterSnippet = afterSnippet || res.next.replace(/\s+/g, ' ').slice(0, 90);
        }
      }
      if (fields.keywords) {
        for (const k of entry.keywords) {
          const res = replaceWithCount(k, compiled.regex, options.replace, useRegex);
          if (res.hits > 0) {
            entryHits += res.hits;
            beforeSnippet = beforeSnippet || `[词] ${k}`;
            afterSnippet = afterSnippet || `[词] ${res.next}`;
          }
        }
        if (Array.isArray(entry.secondaryKeywords)) {
          for (const k of entry.secondaryKeywords) {
            const res = replaceWithCount(k, compiled.regex, options.replace, useRegex);
            if (res.hits > 0) {
              entryHits += res.hits;
              beforeSnippet = beforeSnippet || `[次词] ${k}`;
              afterSnippet = afterSnippet || `[次词] ${res.next}`;
            }
          }
        }
      }
      if (fields.content && entry.content) {
        const res = replaceWithCount(entry.content, compiled.regex, options.replace, useRegex);
        if (res.hits > 0) {
          entryHits += res.hits;
          if (!beforeSnippet) {
            beforeSnippet = makeContextSnippet(entry.content, compiled.regex);
            const afterRes = replaceWithCount(beforeSnippet, compiled.regex, options.replace, useRegex);
            afterSnippet = afterRes.next;
          }
        }
      }

      if (entryHits > 0) {
        matchedEntries += 1;
        totalHits += entryHits;
        if (previews.length < 40) {
          previews.push({
            bookId: book.id,
            bookName: book.name,
            entryId: entry.id,
            entryLabel: entry.name || entry.keywords[0] || '未命名条目',
            hits: entryHits,
            beforeSnippet,
            afterSnippet,
          });
        }
      }
    }
  }

  return { ok: true, totalHits, matchedEntries, previews };
};

export const applyWorldbookBulkReplace = (
  books: readonly TavernWorldbook[],
  options: WorldbookBulkReplaceOptions,
): WorldbookBulkReplaceApplyResult => {
  const undoSnapshot: TavernWorldbook[] = books.map((book) => ({
    ...book,
    entries: book.entries.map((e) => ({
      ...e,
      keywords: [...e.keywords],
      ...(e.secondaryKeywords ? { secondaryKeywords: [...e.secondaryKeywords] } : {}),
    })),
  }));

  const useRegex = Boolean(options.useRegex);
  const compiled = compileBulkReplaceRegex(options.find, useRegex, Boolean(options.caseSensitive));
  if (!compiled.ok) {
    return {
      ok: false,
      error: compiled.error,
      nextBooks: undoSnapshot,
      changedEntries: 0,
      totalReplacements: 0,
      undoSnapshot,
    };
  }
  const fields = {
    name: options.fields?.name !== false,
    keywords: options.fields?.keywords !== false,
    content: options.fields?.content !== false,
  };
  let changedEntries = 0;
  let totalReplacements = 0;
  const now = Date.now();

  const nextBooks = books.map((book) => {
    if (!isBookTargeted(book, options)) return book;
    let bookDirty = false;
    const nextEntries = book.entries.map((entry) => {
      let entryHits = 0;
      let nextName = entry.name;
      let nextKeywords = entry.keywords;
      let nextSecondaryKeywords = entry.secondaryKeywords;
      let nextContent = entry.content;

      if (fields.name && entry.name) {
        const res = replaceWithCount(entry.name, compiled.regex, options.replace, useRegex);
        if (res.hits > 0) {
          nextName = res.next;
          entryHits += res.hits;
        }
      }
      if (fields.keywords) {
        nextKeywords = entry.keywords
          .map((k: string) => {
            const res = replaceWithCount(k, compiled.regex, options.replace, useRegex);
            entryHits += res.hits;
            return res.next.trim();
          })
          .filter(Boolean);
        if (Array.isArray(entry.secondaryKeywords)) {
          nextSecondaryKeywords = entry.secondaryKeywords
            .map((k: string) => {
              const res = replaceWithCount(k, compiled.regex, options.replace, useRegex);
              entryHits += res.hits;
              return res.next.trim();
            })
            .filter(Boolean);
        }
      }
      if (fields.content && entry.content) {
        const res = replaceWithCount(entry.content, compiled.regex, options.replace, useRegex);
        if (res.hits > 0) {
          nextContent = res.next;
          entryHits += res.hits;
        }
      }

      if (entryHits > 0) {
        bookDirty = true;
        changedEntries += 1;
        totalReplacements += entryHits;
        return {
          ...entry,
          name: nextName,
          keywords: nextKeywords,
          ...(nextSecondaryKeywords !== undefined ? { secondaryKeywords: nextSecondaryKeywords } : {}),
          content: nextContent,
        };
      }
      return entry;
    });

    if (!bookDirty) return book;
    return { ...book, entries: nextEntries, updatedAt: now };
  });

  return {
    ok: true,
    nextBooks,
    changedEntries,
    totalReplacements,
    undoSnapshot,
  };
};
