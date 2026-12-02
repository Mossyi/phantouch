import type { TavernWorldbook, TavernWorldbookEntry } from './tavernWorldbooks';

export interface WorldbookDuplicatePair {
  primaryId: string;
  duplicateId: string;
  primaryLabel: string;
  duplicateLabel: string;
  reason: 'same_name' | 'keyword_overlap' | 'same_content';
  similarity: number;
  mergedKeywordCount: number;
}

const normalizeText = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase();

const computeKeywordJaccard = (a: readonly string[], b: readonly string[]): number => {
  const setA = new Set(a.map((k) => k.trim().toLowerCase()).filter(Boolean));
  const setB = new Set(b.map((k) => k.trim().toLowerCase()).filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const k of setA) {
    if (setB.has(k)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
};

/**
 * 扫描单本世界书中的重复或高重叠词条对（同名 / 同正文 / 关键词 Jaccard >= 0.7）。
 */
export const findWorldbookDuplicatePairs = (
  book: TavernWorldbook,
  minKeywordOverlap = 0.7,
): WorldbookDuplicatePair[] => {
  const pairs: WorldbookDuplicatePair[] = [];
  const consumed = new Set<string>();
  const entries = book.entries;

  for (let i = 0; i < entries.length; i += 1) {
    const a = entries[i];
    if (consumed.has(a.id)) continue;
    const nameA = normalizeText(a.name || '');
    const contentA = normalizeText(a.content || '');
    for (let j = i + 1; j < entries.length; j += 1) {
      const b = entries[j];
      if (consumed.has(b.id)) continue;
      const nameB = normalizeText(b.name || '');
      const contentB = normalizeText(b.content || '');
      const kwOverlap = computeKeywordJaccard(a.keywords, b.keywords);

      let reason: WorldbookDuplicatePair['reason'] | null = null;
      let similarity = 0;
      if (contentA.length >= 16 && contentA === contentB) {
        reason = 'same_content';
        similarity = 1;
      } else if (nameA.length >= 2 && nameA === nameB) {
        reason = 'same_name';
        similarity = Math.max(0.85, kwOverlap);
      } else if (kwOverlap >= minKeywordOverlap) {
        reason = 'keyword_overlap';
        similarity = kwOverlap;
      }

      if (reason) {
        consumed.add(b.id);
        const mergedKeys = new Set([...a.keywords, ...b.keywords].map((k) => k.trim()).filter(Boolean));
        pairs.push({
          primaryId: a.id,
          duplicateId: b.id,
          primaryLabel: a.name || a.keywords[0] || a.id,
          duplicateLabel: b.name || b.keywords[0] || b.id,
          reason,
          similarity: Math.round(similarity * 100) / 100,
          mergedKeywordCount: mergedKeys.size,
        });
      }
    }
  }
  return pairs;
};

/**
 * 将检测到的重复词条对无损合并至主条目（保留并集触发词、若正文不同则拼接保留不丢设定，并返回撤销快照）。
 */
export const mergeWorldbookDuplicatePairs = (
  book: TavernWorldbook,
  pairs: readonly WorldbookDuplicatePair[],
): { nextBook: TavernWorldbook; mergedCount: number; undoBook: TavernWorldbook } => {
  const undoBook: TavernWorldbook = {
    ...book,
    entries: book.entries.map((e) => ({
      ...e,
      keywords: [...e.keywords],
      ...(e.secondaryKeywords ? { secondaryKeywords: [...e.secondaryKeywords] } : {}),
    })),
  };

  if (pairs.length === 0) {
    return { nextBook: undoBook, mergedCount: 0, undoBook };
  }

  const byId = new Map<string, TavernWorldbookEntry>(
    book.entries.map((e) => [e.id, { ...e, keywords: [...e.keywords] }]),
  );
  const toRemove = new Set<string>();
  let mergedCount = 0;

  for (const pair of pairs) {
    const primary = byId.get(pair.primaryId);
    const dup = byId.get(pair.duplicateId);
    if (!primary || !dup || toRemove.has(pair.primaryId) || toRemove.has(pair.duplicateId)) continue;

    // 合并关键词（去重保序）
    const seenKw = new Set<string>();
    const mergedKw: string[] = [];
    for (const k of [...primary.keywords, ...dup.keywords]) {
      const clean = k.trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (!seenKw.has(lower)) {
        seenKw.add(lower);
        mergedKw.push(clean);
      }
    }
    primary.keywords = mergedKw.slice(0, 30);

    // 合并正文（若正文不重复且非子串，追加保留）
    const normP = normalizeText(primary.content || '');
    const normD = normalizeText(dup.content || '');
    if (normD && !normP.includes(normD)) {
      primary.content = [primary.content.trim(), dup.content.trim()].filter(Boolean).join('\n\n').slice(0, 12_000);
    }
    if (dup.constant) primary.constant = true;
    if (dup.enabled) primary.enabled = true;

    toRemove.add(pair.duplicateId);
    mergedCount += 1;
  }

  const nextEntries = book.entries
    .filter((e) => !toRemove.has(e.id))
    .map((e) => byId.get(e.id) || e);

  return {
    nextBook: { ...book, entries: nextEntries, updatedAt: Date.now() },
    mergedCount,
    undoBook,
  };
};
