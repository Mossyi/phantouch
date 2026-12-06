import { draftKey, loadDraft } from '../ui/localPreferences';
import { MAX_TAVERN_MESSAGE_CONTENT_CHARS } from './tavernMessageAttachmentLimits';
import { TAVERN_SYNC_MUTATION_EVENT, type TavernSyncMutationDetail } from './tavernSyncEvents';

/**
 * 未发送输入草稿按角色/分支独立自动暂存恢复（Per-Card & Per-Session Draft Persistence）
 *
 * 切换角色卡或切故事分支时自动保留尚未发完的输入内容，切回后即时恢复，避免手机误触丢失长段 RP 文本。
 */

const TAVERN_INPUT_DRAFTS_KEY = 'ycy_tavern_input_drafts_v1';
const MAX_SAVED_DRAFTS = 80;
const MAX_DRAFT_CHARS = MAX_TAVERN_MESSAGE_CONTENT_CHARS;

const DRAFT_KEY = /^[a-zA-Z0-9_-]{1,160}::[a-zA-Z0-9_-]{1,80}$/;
const pendingDrafts = new Map<string, string>();
const discardPendingCardDrafts = (cardId: string) => {
  for (const key of pendingDrafts.keys()) if (key.startsWith(cardId + '::')) pendingDrafts.delete(key);
};
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener(TAVERN_SYNC_MUTATION_EVENT, (event) => {
    const detail = (event as CustomEvent<TavernSyncMutationDetail>).detail;
    if (detail?.kind === 'card' && detail.action === 'delete') discardPendingCardDrafts(detail.id);
  });
}

interface DraftEntry {
  text: string;
  updatedAt: number;
}

const makeDraftKey = (cardId?: string | null, sessionId?: string | null): string => {
  const c = String(cardId || '').trim();
  if (!c) return '';
  const s = String(sessionId || 'main').trim() || 'main';
  const key = `${c}::${s}`;
  return DRAFT_KEY.test(key) ? key : '';
};

const readDraftMap = (): Record<string, DraftEntry> | null => {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(TAVERN_INPUT_DRAFTS_KEY);
    if (raw === null) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const out: Record<string, DraftEntry> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!DRAFT_KEY.test(k)) continue;
      if (v && typeof v === 'object' && typeof (v as DraftEntry).text === 'string') {
        const text = (v as DraftEntry).text.slice(0, MAX_DRAFT_CHARS);
        if (text.trim()) {
          out[k] = {
            text,
            updatedAt: Number.isFinite(Number((v as DraftEntry).updatedAt)) ? Number((v as DraftEntry).updatedAt) : Date.now(),
          };
        }
      }
    }
    return out;
  } catch {
    return null;
  }
};

const writeDraftMap = (map: Record<string, DraftEntry>): boolean => {
  try {
    localStorage.setItem(TAVERN_INPUT_DRAFTS_KEY, JSON.stringify(map));
    return true;
  } catch { return false; }
};

export const loadTavernInputDraft = (cardId?: string | null, sessionId?: string | null): string => {
  const key = makeDraftKey(cardId, sessionId);
  if (!key) return '';
  return pendingDrafts.get(key) ?? readDraftMap()?.[key]?.text
    ?? (key.endsWith('::main') ? loadDraft(String(cardId).trim()) : '');
};

export const saveTavernInputDraft = (
  cardId?: string | null,
  sessionId?: string | null,
  text?: string,
): boolean => {
  const key = makeDraftKey(cardId, sessionId);
  if (!key) return false;
  const value = typeof text === 'string' ? text : '';
  const clean = value.trim() ? value : '';
  if (clean.length > MAX_DRAFT_CHARS) {
    pendingDrafts.set(key, clean);
    return false;
  }
  const map = readDraftMap();
  // Unsent text is not a cache. A full map may accept edits or deletions, never silently evict another draft.
  if (!map || (clean && !map[key] && Object.keys(map).length >= MAX_SAVED_DRAFTS)) {
    pendingDrafts.set(key, clean);
    return false;
  }
  const legacyKey = key.endsWith('::main') ? draftKey(String(cardId).trim()) : null;
  // The old main key is fallback only. Remove it before clearing the modern key so it cannot resurrect a draft.
  if (!clean && legacyKey) {
    try { localStorage.removeItem(legacyKey); }
    catch { pendingDrafts.set(key, ''); return false; }
  }
  const hadEntry = Boolean(map[key]);
  if (clean) map[key] = { text: clean, updatedAt: Date.now() };
  else delete map[key];
  const ok = !clean && !hadEntry ? true : writeDraftMap(map);
  if (ok) {
    pendingDrafts.delete(key);
    if (clean && legacyKey) {
      try { localStorage.removeItem(legacyKey); } catch { /* Durable modern value takes precedence. */ }
    }
  } else pendingDrafts.set(key, clean);
  return ok;
};

export const clearCardInputDrafts = (cardId?: string | null): void => {
  const c = String(cardId || '').trim();
  if (!c) return;
  const map = readDraftMap();
  const prefix = `${c}::`;
  discardPendingCardDrafts(c);
  if (!map) return;
  let changed = false;
  for (const k of Object.keys(map)) {
    if (k.startsWith(prefix)) {
      delete map[k];
      changed = true;
    }
  }
  if (changed) writeDraftMap(map);
};

export const clearTavernInputDraft = (cardId?: string | null, sessionId?: string | null): void => {
  saveTavernInputDraft(cardId, sessionId, '');
};

/**
 * ST 社区核心扩展 `InputHistory`：已发送消息与 `/slash` 命令输入历史回溯
 *
 * 支持桌面 `Alt+↑ / Alt+↓` 逐条回溯、移动端点击历史芯片速填，自动去重并按最近时间排序。
 */
export const TAVERN_INPUT_HISTORY_KEY = 'ycy_tavern_input_history_v1';
const MAX_INPUT_HISTORY_ITEMS = 80;
const MAX_INPUT_HISTORY_CHARS = 4_000;
const normalizeHistoryCardId = (id?: string | null): string | undefined => {
  const clean = String(id || '').trim();
  return /^[a-zA-Z0-9_-]{1,160}$/.test(clean) ? clean : undefined;
};

export interface TavernInputHistoryEntry {
  text: string;
  isCommand: boolean;
  cardId?: string;
  createdAt: number;
}

const readInputHistoryRaw = (): TavernInputHistoryEntry[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_INPUT_HISTORY_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const out: TavernInputHistoryEntry[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const text = typeof (item as TavernInputHistoryEntry).text === 'string'
        ? (item as TavernInputHistoryEntry).text.slice(0, MAX_INPUT_HISTORY_CHARS)
        : '';
      if (!text.trim()) continue;
      const rawCardId = (item as TavernInputHistoryEntry).cardId;
      const cardId = typeof rawCardId === 'string' ? normalizeHistoryCardId(rawCardId) : undefined;
      out.push({
        text,
        isCommand: text.trim().startsWith('/'),
        ...(cardId ? { cardId } : {}),
        createdAt: Number.isFinite(Number((item as TavernInputHistoryEntry).createdAt))
          ? Number((item as TavernInputHistoryEntry).createdAt)
          : Date.now(),
      });
    }
    return out.slice(0, MAX_INPUT_HISTORY_ITEMS);
  } catch {
    return [];
  }
};

const writeInputHistoryRaw = (entries: TavernInputHistoryEntry[]): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(TAVERN_INPUT_HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_INPUT_HISTORY_ITEMS)));
    return true;
  } catch {
    return false;
  }
};

export const recordTavernInputHistory = (
  text: string,
  cardId?: string | null,
): TavernInputHistoryEntry[] => {
  const clean = String(text || '').trim().slice(0, MAX_INPUT_HISTORY_CHARS);
  if (!clean) return readInputHistoryRaw();
  const safeCardId = normalizeHistoryCardId(cardId);
  const existing = readInputHistoryRaw().filter((item) => item.text !== clean);
  const next: TavernInputHistoryEntry[] = [
    {
      text: clean,
      isCommand: clean.startsWith('/'),
      ...(safeCardId ? { cardId: safeCardId } : {}),
      createdAt: Date.now(),
    },
    ...existing,
  ].slice(0, MAX_INPUT_HISTORY_ITEMS);
  writeInputHistoryRaw(next);
  return next;
};

export const loadTavernInputHistory = (options?: {
  cardId?: string | null;
  filter?: 'all' | 'commands' | 'messages';
  limit?: number;
}): TavernInputHistoryEntry[] => {
  let list = readInputHistoryRaw();
  const filter = options?.filter || 'all';
  if (filter === 'commands') list = list.filter((e) => e.isCommand);
  else if (filter === 'messages') list = list.filter((e) => !e.isCommand);
  const cardId = String(options?.cardId || '').trim();
  if (cardId) {
    // 当前角色卡与全局指令优先排前，保留其他卡记录便于复用
    list = [...list].sort((a, b) => {
      const aMatch = a.cardId === cardId || a.isCommand ? 1 : 0;
      const bMatch = b.cardId === cardId || b.isCommand ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return b.createdAt - a.createdAt;
    });
  }
  const limit = Math.max(1, Math.min(MAX_INPUT_HISTORY_ITEMS, options?.limit ?? 30));
  return list.slice(0, limit);
};

export const deleteTavernInputHistoryItem = (text: string): TavernInputHistoryEntry[] => {
  const next = readInputHistoryRaw().filter((item) => item.text !== text);
  writeInputHistoryRaw(next);
  return next;
};

export const clearTavernInputHistory = (cardId?: string | null): void => {
  const cleanCard = String(cardId || '').trim();
  if (!cleanCard) {
    writeInputHistoryRaw([]);
    return;
  }
  writeInputHistoryRaw(readInputHistoryRaw().filter((item) => item.cardId !== cleanCard));
};

export const stepInputHistoryCursor = (
  entries: readonly TavernInputHistoryEntry[],
  currentIndex: number,
  direction: 'prev' | 'next',
  savedLiveDraft: string,
  currentInput: string,
): { nextIndex: number; nextText: string; nextSavedDraft: string } => {
  if (entries.length === 0) {
    return { nextIndex: -1, nextText: currentInput, nextSavedDraft: savedLiveDraft };
  }
  if (direction === 'prev') {
    const nextSaved = currentIndex === -1 ? currentInput : savedLiveDraft;
    const nextIdx = Math.min(entries.length - 1, currentIndex + 1);
    return {
      nextIndex: nextIdx,
      nextText: entries[nextIdx]?.text ?? currentInput,
      nextSavedDraft: nextSaved,
    };
  }
  if (currentIndex <= 0) {
    return {
      nextIndex: -1,
      nextText: currentIndex === 0 ? savedLiveDraft : currentInput,
      nextSavedDraft: savedLiveDraft,
    };
  }
  const nextIdx = currentIndex - 1;
  return {
    nextIndex: nextIdx,
    nextText: entries[nextIdx]?.text ?? savedLiveDraft,
    nextSavedDraft: savedLiveDraft,
  };
};
