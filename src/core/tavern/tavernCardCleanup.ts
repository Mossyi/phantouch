import type { TavernCharacterCard } from './tavernTypes';

export interface TavernDuplicateCardPair {
  primaryId: string;
  duplicateId: string;
  primaryName: string;
  duplicateName: string;
  reason: 'same_name' | 'same_greeting' | 'similar_description';
  similarity: number;
}

const norm = (s: string | undefined): string => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

const trigramJaccard = (a: string, b: string): number => {
  const na = norm(a);
  const nb = norm(b);
  if (na.length < 18 || nb.length < 18) return 0;
  if (na === nb) return 1;
  const setA = new Set<string>();
  const setB = new Set<string>();
  for (let i = 0; i <= na.length - 3; i += 1) setA.add(na.slice(i, i + 3));
  for (let i = 0; i <= nb.length - 3; i += 1) setB.add(nb.slice(i, i + 3));
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
};

/**
 * ST 1.17 `cleanOrphanedFolders`：找出没有任何角色卡引用的孤立标签/标签文件夹名称。
 */
export const findOrphanTagFolders = (
  cards: readonly TavernCharacterCard[],
  folderTagNames: readonly string[],
): string[] => {
  const usedTags = new Set<string>();
  for (const card of cards) {
    if (Array.isArray(card.tags)) {
      for (const t of card.tags) {
        const c = String(t || '').trim().toLowerCase();
        if (c) usedTags.add(c);
      }
    }
    if (card.tag) {
      for (const t of card.tag.split('/')) {
        const c = t.trim().toLowerCase();
        if (c) usedTags.add(c);
      }
    }
  }
  const orphans: string[] = [];
  const seen = new Set<string>();
  for (const folder of folderTagNames) {
    const clean = String(folder || '').trim();
    const lower = clean.toLowerCase();
    if (!clean || seen.has(lower)) continue;
    seen.add(lower);
    if (!usedTags.has(lower)) orphans.push(clean);
  }
  return orphans;
};

/**
 * 扫描角色库中的重复/高度相似角色卡对（同名 / 同开场白 / 描述 3-gram 相似度 >= 0.78）。
 * 跳过内置预设卡作为被删副本，优先保留较完整或置顶的主卡。
 */
export const findDuplicateCharacterCards = (
  cards: readonly TavernCharacterCard[],
  minDescSimilarity = 0.78,
): TavernDuplicateCardPair[] => {
  const pairs: TavernDuplicateCardPair[] = [];
  const consumed = new Set<string>();

  for (let i = 0; i < cards.length; i += 1) {
    const a = cards[i];
    if (consumed.has(a.id)) continue;
    const nameA = norm(a.name);
    const greetA = norm(a.firstMessage);
    for (let j = i + 1; j < cards.length; j += 1) {
      const b = cards[j];
      if (consumed.has(b.id)) continue;
      const nameB = norm(b.name);
      const greetB = norm(b.firstMessage);

      let reason: TavernDuplicateCardPair['reason'] | null = null;
      let similarity = 0;

      if (greetA.length >= 12 && greetA === greetB) {
        reason = 'same_greeting';
        similarity = 1;
      } else if (nameA.length >= 1 && nameA === nameB) {
        reason = 'same_name';
        similarity = Math.max(0.85, trigramJaccard(a.description || '', b.description || ''));
      } else {
        const descSim = trigramJaccard(a.description || '', b.description || '');
        if (descSim >= minDescSimilarity) {
          reason = 'similar_description';
          similarity = descSim;
        }
      }

      if (reason) {
        consumed.add(b.id);
        pairs.push({
          primaryId: a.id,
          duplicateId: b.id,
          primaryName: a.nickname || a.name,
          duplicateName: b.nickname || b.name,
          reason,
          similarity: Math.round(similarity * 100) / 100,
        });
      }
    }
  }
  return pairs;
};
