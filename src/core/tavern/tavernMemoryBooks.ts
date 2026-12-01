import { immersiveHistoryText } from './immersiveEnvelope';
import { stripThinkingArtifacts } from './tavernTextSanitizer';
import type { TavernCharacterCard } from './tavernTypes';
import {
  createTavernWorldbook,
  createTavernWorldbookEntry,
  loadTavernWorldbooks,
  MAX_TAVERN_WORLDBOOKS,
  MAX_TAVERN_WORLDBOOK_ENTRIES,
  saveTavernWorldbooks,
  type TavernWorldbook,
  type TavernWorldbookEntry,
} from './tavernWorldbooks';

export type MemoryBookEntryCategory = 'character' | 'event' | 'location' | 'item' | 'relationship' | 'lore';

export interface MemoryBookProposal {
  id: string;
  action: 'add' | 'update';
  targetEntryId?: string;
  name: string;
  keywords: string[];
  content: string;
  category: MemoryBookEntryCategory;
  reason?: string;
}

const VALID_CATEGORIES = new Set<MemoryBookEntryCategory>([
  'character',
  'event',
  'location',
  'item',
  'relationship',
  'lore',
]);

export const MEMORY_BOOK_CATEGORY_LABELS: Record<MemoryBookEntryCategory, string> = {
  character: '人物档案',
  event: '关键事件',
  location: '地点场景',
  item: '重要道具',
  relationship: '关系变化',
  lore: '世界设定',
};

export const buildMemoryBookExtractionPrompt = (
  card: Pick<TavernCharacterCard, 'id' | 'name'>,
  recentMessages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>,
  existingEntries: ReadonlyArray<Pick<TavernWorldbookEntry, 'id' | 'name' | 'keywords' | 'content'>>,
  options?: { userName?: string; maxProposals?: number },
): { systemPrompt: string; userPrompt: string } => {
  const userName = options?.userName?.trim() || '玩家';
  const maxProposals = Math.min(6, Math.max(1, options?.maxProposals ?? 4));
  const transcript = recentMessages
    .filter((m) => !m.hiddenFromAi && m.role !== 'system' && m.content.trim())
    .slice(-18)
    .map((m, idx) => {
      const speaker = m.role === 'user' ? userName : card.name;
      const body = (m.role === 'assistant' ? immersiveHistoryText(m.content) : m.content)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600);
      return `[#${idx + 1}] ${speaker}：${body}`;
    })
    .join('\n');

  const existingSummary = existingEntries.length > 0
    ? existingEntries
        .slice(0, 30)
        .map((e) => `- id="${e.id}" | 名称="${e.name}" | 关键词=[${e.keywords.slice(0, 6).join(', ')}] | 摘要="${e.content.replace(/\s+/g, ' ').slice(0, 120)}"`)
        .join('\n')
    : '（当前尚无已收录的记忆书词条）';

  const systemPrompt = [
    '你是 AI 角色扮演记忆书（Memory Book / World Info）编纂官。',
    '请从【近期剧情】中提炼值得长期记住、且在后续对话中被提及关键词时应自动唤起的结构化世界书词条（如新登场 NPC、重要约定/事件、关键地点、重要物品、角色关系转折）。',
    '若某条事实是对【已有记忆书词条】的重大更新，请设 action="update" 并填写对应的 targetEntryId；若是新设定，请设 action="add"。',
    `最多输出 ${maxProposals} 条最有价值的建议；不要记录毫无长期价值的日常寒暄。`,
    '严格只输出纯 JSON，不要附加任何解释或 Markdown 外围文本，格式如下：',
    '{"proposals":[{"action":"add","name":"条目名","category":"event","keywords":["关键词1","关键词2"],"content":"简洁客观的第三人称设定/事件记录（50-220字）","reason":"提炼理由"}]}',
  ].join('\n');

  const userPrompt = [
    `【当前主角】${card.name}（玩家：${userName}）`,
    `【已有记忆书词条】\n${existingSummary}`,
    `【近期剧情】\n${transcript || '（暂无对话内容）'}`,
    '请输出提炼后的 JSON：',
  ].join('\n\n');

  return { systemPrompt, userPrompt };
};

export const parseMemoryBookProposals = (
  raw: string,
  existingEntries: ReadonlyArray<Pick<TavernWorldbookEntry, 'id' | 'name'>> = [],
): MemoryBookProposal[] => {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const cleaned = stripThinkingArtifacts(raw, false).trim();
  const candidates = [
    cleaned,
    cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim(),
    cleaned.match(/\{[\s\S]*\}/)?.[0],
    cleaned.match(/\[[\s\S]*\]/)?.[0],
  ].filter(Boolean) as string[];

  const validEntryIds = new Set(existingEntries.map((e) => e.id));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const list = Array.isArray(parsed?.proposals)
        ? parsed.proposals
        : (Array.isArray(parsed) ? parsed : null);
      if (!list) continue;
      const out: MemoryBookProposal[] = [];
      const seenNames = new Set<string>();
      for (let i = 0; i < list.length && out.length < 8; i += 1) {
        const item = list[i];
        if (!item || typeof item !== 'object') continue;
        const name = typeof item.name === 'string' ? item.name.trim().slice(0, 60) : '';
        const content = typeof item.content === 'string' ? item.content.trim().slice(0, 2_000) : '';
        if (!name || !content) continue;
        const normName = name.toLowerCase();
        if (seenNames.has(normName)) continue;
        seenNames.add(normName);

        const rawKeywords = Array.isArray(item.keywords)
          ? item.keywords
          : (typeof item.keywords === 'string' ? item.keywords.split(/[,，、;；]/) : [name]);
        const keywords: string[] = Array.from(new Set<string>(
          rawKeywords
            .filter((k: unknown): k is string => typeof k === 'string')
            .map((k: string) => k.trim().slice(0, 40))
            .filter(Boolean),
        )).slice(0, 10);
        if (keywords.length === 0) keywords.push(name);

        const targetEntryId = typeof item.targetEntryId === 'string' && validEntryIds.has(item.targetEntryId.trim())
          ? item.targetEntryId.trim()
          : undefined;
        const action: 'add' | 'update' = item.action === 'update' && targetEntryId ? 'update' : 'add';
        const rawCategory = typeof item.category === 'string' ? item.category.trim().toLowerCase() as MemoryBookEntryCategory : 'event';
        const category: MemoryBookEntryCategory = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'event';
        const reason = typeof item.reason === 'string' && item.reason.trim() ? item.reason.trim().slice(0, 140) : undefined;

        out.push({
          id: `mbp_${Date.now().toString(36)}_${i}`,
          action,
          ...(targetEntryId ? { targetEntryId } : {}),
          name,
          keywords,
          content,
          category,
          ...(reason ? { reason } : {}),
        });
      }
      if (out.length > 0) return out;
    } catch {
      // 尝试下一个 JSON 候选片段
    }
  }
  return [];
};

export const findCardMemoryBook = (
  cardId: string,
  books: readonly TavernWorldbook[] = loadTavernWorldbooks(),
): TavernWorldbook | null => {
  return books.find((b) => b.boundCardIds?.length === 1 && b.boundCardIds[0] === cardId && b.name.includes('记忆书')) || null;
};

export const applyMemoryBookProposalsToWorldbooks = (
  card: Pick<TavernCharacterCard, 'id' | 'name'>,
  proposals: readonly MemoryBookProposal[],
  options?: {
    targetBookId?: string;
    booksOverride?: TavernWorldbook[];
    persist?: boolean;
  },
): {
  books: TavernWorldbook[];
  bookId: string;
  bookName: string;
  addedCount: number;
  updatedCount: number;
  saved: boolean;
  error?: string;
} => {
  const sourceBooks = options?.booksOverride
    ? options.booksOverride.map((b) => ({ ...b, entries: b.entries.map((e) => ({ ...e })) }))
    : loadTavernWorldbooks();
  if (proposals.length === 0) {
    const existing = findCardMemoryBook(card.id, sourceBooks);
    return {
      books: sourceBooks,
      bookId: existing?.id || '',
      bookName: existing?.name || '',
      addedCount: 0,
      updatedCount: 0,
      saved: true,
    };
  }

  let targetBook = (options?.targetBookId ? sourceBooks.find((b) => b.id === options.targetBookId) : null)
    || findCardMemoryBook(card.id, sourceBooks);
  if (!targetBook && sourceBooks.length >= MAX_TAVERN_WORLDBOOKS) {
    return { books: sourceBooks, bookId: '', bookName: '', addedCount: 0, updatedCount: 0, saved: false, error: '世界书已满，未保存记忆书' };
  }
  if (!targetBook) {
    targetBook = createTavernWorldbook(`《${card.name}》· 记忆书`);
    targetBook.description = `由 AI 记忆书自动沉淀的 ${card.name} 长期剧情设定与事件库`;
    targetBook.boundCardIds = [card.id];
    sourceBooks.unshift(targetBook);
  } else {
    const bound = new Set(targetBook.boundCardIds || []);
    bound.add(card.id);
    targetBook.boundCardIds = [...bound];
  }

  let addedCount = 0;
  let updatedCount = 0;
  for (const prop of proposals) {
    if (prop.action === 'update' && prop.targetEntryId) {
      const idx = targetBook.entries.findIndex((e) => e.id === prop.targetEntryId);
      if (idx >= 0) {
        const prev = targetBook.entries[idx];
        const mergedKeywords = Array.from(new Set([...prev.keywords, ...prop.keywords])).slice(0, 16);
        targetBook.entries[idx] = {
          ...prev,
          name: prop.name || prev.name,
          keywords: mergedKeywords,
          content: prop.content,
          enabled: true,
        };
        updatedCount += 1;
        continue;
      }
    }
    if (targetBook.entries.length >= MAX_TAVERN_WORLDBOOK_ENTRIES) {
      return { books: options?.booksOverride ?? loadTavernWorldbooks(), bookId: targetBook.id, bookName: targetBook.name, addedCount: 0, updatedCount: 0, saved: false, error: '记忆书已满，未覆盖原条目' };
    }
    const baseEntry = createTavernWorldbookEntry();
    targetBook.entries.unshift({
      ...baseEntry,
      name: `[${MEMORY_BOOK_CATEGORY_LABELS[prop.category]}] ${prop.name}`.slice(0, 80),
      keywords: prop.keywords,
      content: prop.content,
      enabled: true,
      position: 'after_char',
      priority: 40,
      sticky: 2,
    });
    addedCount += 1;
  }
  targetBook.updatedAt = Date.now();

  const saved = options?.persist === false || saveTavernWorldbooks(sourceBooks);
  return {
    saved,
    books: sourceBooks,
    bookId: targetBook.id,
    bookName: targetBook.name,
    addedCount,
    updatedCount,
  };
};
