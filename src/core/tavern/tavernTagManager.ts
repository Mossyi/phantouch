import type { TavernCharacterCard } from './tavernTypes';

export const TAVERN_TAG_STYLES_KEY = 'ycy_tavern_tag_styles_v1';

export type TavernTagColorKey = 'pink' | 'rose' | 'violet' | 'sky' | 'emerald' | 'amber' | 'slate';

/** ST 1.19 `tags.js: folder_type`：none 普通标签 / open 默认展开的文件夹 / closed 默认折叠归档文件夹 */
export type TavernTagFolderType = 'none' | 'open' | 'closed';

export interface TavernTagStyle {
  color: TavernTagColorKey;
  icon?: string;
  folderType?: TavernTagFolderType;
}

export type TavernTagStyleMap = Record<string, TavernTagStyle>;

export const TAVERN_TAG_COLOR_CLASSES: Record<TavernTagColorKey, { chip: string; active: string; dot: string; label: string }> = {
  pink: { chip: 'border-pink-200 bg-pink-50 text-pink-700', active: 'border-pink-500 bg-pink-500 text-white', dot: 'bg-pink-500', label: '粉' },
  rose: { chip: 'border-rose-200 bg-rose-50 text-rose-700', active: 'border-rose-500 bg-rose-500 text-white', dot: 'bg-rose-500', label: '玫' },
  violet: { chip: 'border-violet-200 bg-violet-50 text-violet-700', active: 'border-violet-500 bg-violet-500 text-white', dot: 'bg-violet-500', label: '紫' },
  sky: { chip: 'border-sky-200 bg-sky-50 text-sky-700', active: 'border-sky-500 bg-sky-500 text-white', dot: 'bg-sky-500', label: '蓝' },
  emerald: { chip: 'border-emerald-200 bg-emerald-50 text-emerald-700', active: 'border-emerald-500 bg-emerald-500 text-white', dot: 'bg-emerald-500', label: '绿' },
  amber: { chip: 'border-amber-200 bg-amber-50 text-amber-800', active: 'border-amber-500 bg-amber-500 text-white', dot: 'bg-amber-500', label: '琥珀' },
  slate: { chip: 'border-slate-200 bg-slate-50 text-slate-700', active: 'border-slate-600 bg-slate-600 text-white', dot: 'bg-slate-500', label: '灰' },
};

const VALID_COLORS = new Set<TavernTagColorKey>(['pink', 'rose', 'violet', 'sky', 'emerald', 'amber', 'slate']);

export const loadTavernTagStyles = (): TavernTagStyleMap => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_TAG_STYLES_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: TavernTagStyleMap = {};
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      const tag = key.trim().slice(0, 40);
      if (!tag || !val || typeof val !== 'object' || Array.isArray(val)) continue;
      const obj = val as Record<string, unknown>;
      const color: TavernTagColorKey = typeof obj.color === 'string' && VALID_COLORS.has(obj.color as TavernTagColorKey)
        ? obj.color as TavernTagColorKey
        : 'pink';
      const icon = typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim().slice(0, 4) : undefined;
      const folderType: TavernTagFolderType | undefined =
        obj.folderType === 'open' || obj.folderType === 'closed' || obj.folderType === 'none'
          ? obj.folderType
          : undefined;
      out[tag] = {
        color,
        ...(icon ? { icon } : {}),
        ...(folderType && folderType !== 'none' ? { folderType } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
};

export const saveTavernTagStyle = (tag: string, style: TavernTagStyle | null): TavernTagStyleMap => {
  const cleanTag = tag.trim().slice(0, 40);
  const current = loadTavernTagStyles();
  if (!cleanTag) return current;
  const next = { ...current };
  if (!style) delete next[cleanTag];
  else {
    const folderType: TavernTagFolderType | undefined =
      style.folderType === 'open' || style.folderType === 'closed' ? style.folderType : undefined;
    next[cleanTag] = {
      color: VALID_COLORS.has(style.color) ? style.color : 'pink',
      ...(style.icon?.trim() ? { icon: style.icon.trim().slice(0, 4) } : {}),
      ...(folderType ? { folderType } : {}),
    };
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_TAG_STYLES_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
};

export const setTavernTagFolderType = (
  tag: string,
  folderType: TavernTagFolderType,
): TavernTagStyleMap => {
  const cleanTag = tag.trim().slice(0, 40);
  const current = loadTavernTagStyles();
  if (!cleanTag) return current;
  const existing = current[cleanTag];
  return saveTavernTagStyle(cleanTag, {
    color: existing?.color || 'pink',
    ...(existing?.icon ? { icon: existing.icon } : {}),
    folderType,
  });
};

export interface TavernTagFolderGroup<T> {
  tag: string;
  folderType: Exclude<TavernTagFolderType, 'none'>;
  style: TavernTagStyle;
  cards: T[];
}

/**
 * ST 1.19 `tags.js` 角色标签文件夹分组：
 * 拥有 `folderType === 'open' | 'closed'` 的标签会自动将命中角色收纳到文件夹中，
 * 每张角色卡优先归入第一个命中的文件夹标签，其余保留在 `ungroupedCards`。
 */
export const groupCardsIntoTagFolders = <T extends Pick<TavernCharacterCard, 'id' | 'tag' | 'tags'>>(
  cards: readonly T[],
  tagStyles: TavernTagStyleMap,
): { folders: TavernTagFolderGroup<T>[]; ungroupedCards: T[] } => {
  const folderEntries = Object.entries(tagStyles).filter(
    ([, st]) => st.folderType === 'open' || st.folderType === 'closed',
  );
  if (folderEntries.length === 0) {
    return { folders: [], ungroupedCards: [...cards] };
  }
  const bucketMap = new Map<string, TavernTagFolderGroup<T>>();
  for (const [tag, style] of folderEntries) {
    bucketMap.set(tag, {
      tag,
      folderType: style.folderType as 'open' | 'closed',
      style,
      cards: [],
    });
  }
  const ungroupedCards: T[] = [];
  for (const card of cards) {
    const tags = extractCardNormalizedTags(card);
    const matchedFolderTag = tags.find((t) => bucketMap.has(t));
    if (matchedFolderTag) {
      bucketMap.get(matchedFolderTag)!.cards.push(card);
    } else {
      ungroupedCards.push(card);
    }
  }
  const folders = Array.from(bucketMap.values()).filter((g) => g.cards.length > 0);
  return { folders, ungroupedCards };
};

export const extractCardNormalizedTags = (card: Pick<TavernCharacterCard, 'tag' | 'tags'>): string[] => {
  const fromArr = Array.isArray(card.tags) ? card.tags : [];
  const fromStr = typeof card.tag === 'string' ? card.tag.split(/[/,，]+/) : [];
  return Array.from(new Set([...fromArr, ...fromStr].map((t) => t.trim()).filter(Boolean)));
};

/**
 * ST `tags.js` 组合标签筛选：支持 AND 多标签必含 + NOT 多标签排除。
 */
export const filterCardsByTagRules = <T extends Pick<TavernCharacterCard, 'tag' | 'tags'>>(
  cards: readonly T[],
  includeTags: readonly string[],
  excludeTags: readonly string[],
): T[] => {
  const inc = includeTags.map((t) => t.trim()).filter(Boolean);
  const exc = excludeTags.map((t) => t.trim()).filter(Boolean);
  if (inc.length === 0 && exc.length === 0) return [...cards];
  return cards.filter((card) => {
    const tagSet = new Set(extractCardNormalizedTags(card));
    if (inc.some((t) => !tagSet.has(t))) return false;
    if (exc.some((t) => tagSet.has(t))) return false;
    return true;
  });
};

export const batchApplyTagToCards = (
  cards: readonly TavernCharacterCard[],
  selectedCardIds: ReadonlySet<string>,
  rawTag: string,
  mode: 'add' | 'remove',
): TavernCharacterCard[] => {
  const cleanTag = rawTag.trim().slice(0, 30);
  if (!cleanTag || selectedCardIds.size === 0) return [];
  const updated: TavernCharacterCard[] = [];
  for (const card of cards) {
    if (!selectedCardIds.has(card.id)) continue;
    const currentTags = extractCardNormalizedTags(card);
    const nextTags = mode === 'add'
      ? Array.from(new Set([...currentTags, cleanTag])).slice(0, 20)
      : currentTags.filter((t) => t !== cleanTag);
    if (nextTags.join('|') === currentTags.join('|')) continue;
    updated.push({
      ...card,
      tags: nextTags,
      tag: nextTags.slice(0, 3).join(' / ') || '自定义',
    });
  }
  return updated;
};
