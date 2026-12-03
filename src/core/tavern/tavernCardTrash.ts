import type { TavernCharacterCard } from './tavernTypes';

export const TAVERN_CARD_TRASH_STORAGE_KEY = 'ycy_tavern_card_trash_v1';
export const MAX_TAVERN_TRASH_CARDS = 15;

export interface TavernTrashedCardEntry {
  trashId: string;
  deletedAt: number;
  card: TavernCharacterCard;
}

const cloneCardForTrash = (card: TavernCharacterCard, compactMedia = false): TavernCharacterCard => ({
  ...card,
  tags: card.tags ? [...card.tags] : undefined,
  alternateGreetings: card.alternateGreetings ? [...card.alternateGreetings] : undefined,
  groupOnlyGreetings: card.groupOnlyGreetings ? [...card.groupOnlyGreetings] : undefined,
  worldBookEntries: card.worldBookEntries ? card.worldBookEntries.map((e) => ({ ...e, keywords: [...e.keywords] })) : undefined,
  // 遇到 localStorage 配额紧张时仅裁剪大体积多媒体附件，保住全部角色正文设定
  ...(compactMedia
    ? {
        galleryImages: undefined,
        v3Assets: undefined,
        sceneWallpaper: card.sceneWallpaper && card.sceneWallpaper.length > 4_000 ? undefined : card.sceneWallpaper,
        avatar: card.avatar && card.avatar.length > 120_000 ? '🎭' : card.avatar,
      }
    : {}),
});

export const loadTavernCardTrash = (): TavernTrashedCardEntry[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TAVERN_CARD_TRASH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is TavernTrashedCardEntry => (
        Boolean(item && typeof item === 'object' && typeof item.trashId === 'string' && item.card && typeof item.card.id === 'string' && typeof item.card.name === 'string')
      ))
      .slice(0, MAX_TAVERN_TRASH_CARDS);
  } catch {
    return [];
  }
};

const persistTrash = (entries: TavernTrashedCardEntry[]): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(TAVERN_CARD_TRASH_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_TAVERN_TRASH_CARDS)));
    return true;
  } catch {
    // 尝试裁剪媒体字段再降级写入
    try {
      const compact = entries.slice(0, MAX_TAVERN_TRASH_CARDS).map((e) => ({
        ...e,
        card: cloneCardForTrash(e.card, true),
      }));
      localStorage.setItem(TAVERN_CARD_TRASH_STORAGE_KEY, JSON.stringify(compact));
      return true;
    } catch {
      return false;
    }
  }
};

export const pushCardToTavernTrash = (card: TavernCharacterCard): TavernTrashedCardEntry[] => {
  const existing = loadTavernCardTrash().filter((item) => item.card.id !== card.id);
  const entry: TavernTrashedCardEntry = {
    trashId: `trash_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    deletedAt: Date.now(),
    card: cloneCardForTrash(card, false),
  };
  const next = [entry, ...existing].slice(0, MAX_TAVERN_TRASH_CARDS);
  persistTrash(next);
  return next;
};

export const removeCardFromTavernTrash = (trashId: string): TavernTrashedCardEntry[] => {
  const next = loadTavernCardTrash().filter((item) => item.trashId !== trashId);
  persistTrash(next);
  return next;
};

export const clearTavernCardTrash = (): TavernTrashedCardEntry[] => {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(TAVERN_CARD_TRASH_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return [];
};
