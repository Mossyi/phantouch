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

const persistTrash = (entries: TavernTrashedCardEntry[], allowCompaction = false): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(TAVERN_CARD_TRASH_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_TAVERN_TRASH_CARDS)));
    return true;
  } catch {
    if (!allowCompaction) return false;
    // Legacy helper may compact; the UI transaction never silently drops media.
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
  return persistTrash(next, true) ? next : loadTavernCardTrash();
};

// Reserve a complete copy before running the destructive operation. A full
// trash bin must not silently evict an older recovery copy to make space.
type CardTrashMoveResult = { ok: boolean; entries: TavernTrashedCardEntry[]; reason?: 'full' | 'write' | 'delete' };

const reserveCardInTrash = (card: TavernCharacterCard): CardTrashMoveResult => {
  const previous = loadTavernCardTrash();
  const existing = previous.filter((item) => item.card.id !== card.id);
  if (existing.length >= MAX_TAVERN_TRASH_CARDS) return { ok: false, entries: previous, reason: 'full' };
  const entry = { trashId: 'trash_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
    deletedAt: Date.now(), card: cloneCardForTrash(card) };
  const next = [entry, ...existing];
  if (!persistTrash(next)) return { ok: false, entries: previous, reason: 'write' };
  return { ok: true, entries: next };
};

const cancelTrashReservation = (trashId: string, previousEntry?: TavernTrashedCardEntry): CardTrashMoveResult => {
  const entries = loadTavernCardTrash();
  const index = entries.findIndex((entry) => entry.trashId === trashId);
  if (index >= 0) {
    entries.splice(index, 1, ...(previousEntry ? [previousEntry] : []));
    persistTrash(entries);
  }
  return { ok: false, entries: loadTavernCardTrash(), reason: 'delete' };
};

export const moveCardToTavernTrash = (card: TavernCharacterCard, removeOriginal: () => boolean): CardTrashMoveResult => {
  const previousEntry = loadTavernCardTrash().find((item) => item.card.id === card.id);
  const reserved = reserveCardInTrash(card);
  if (!reserved.ok) return reserved;
  return removeOriginal() ? reserved : cancelTrashReservation(reserved.entries[0].trashId, previousEntry);
};

export const moveCardToTavernTrashAsync = async (
  card: TavernCharacterCard, removeOriginal: () => Promise<boolean>,
): Promise<CardTrashMoveResult> => {
  const previousEntry = loadTavernCardTrash().find((item) => item.card.id === card.id);
  const reserved = reserveCardInTrash(card);
  if (!reserved.ok) return reserved;
  const deleted = await Promise.resolve().then(removeOriginal).catch(() => false);
  return deleted
    ? { ok: true, entries: loadTavernCardTrash() }
    : cancelTrashReservation(reserved.entries[0].trashId, previousEntry);
};

export const restoreCardFromTavernTrash = async (
  trashId: string, restore: (card: TavernCharacterCard) => Promise<boolean>,
): Promise<{ ok: boolean; removed: boolean; entries: TavernTrashedCardEntry[] }> => {
  const entry = loadTavernCardTrash().find((item) => item.trashId === trashId);
  if (!entry || !await restore(entry.card).catch(() => false)) {
    return { ok: false, removed: false, entries: loadTavernCardTrash() };
  }
  const remaining = removeCardFromTavernTrash(trashId);
  return { ok: true, removed: !remaining.some((item) => item.trashId === trashId), entries: remaining };
};

export const removeCardFromTavernTrash = (trashId: string): TavernTrashedCardEntry[] => {
  const next = loadTavernCardTrash().filter((item) => item.trashId !== trashId);
  return persistTrash(next) ? next : loadTavernCardTrash();
};

export const clearTavernCardTrash = (): TavernTrashedCardEntry[] => {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(TAVERN_CARD_TRASH_STORAGE_KEY);
    } catch {
      return loadTavernCardTrash();
    }
  }
  return [];
};
