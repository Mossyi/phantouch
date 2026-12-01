import { TAVERN_SYNC_MUTATION_EVENT, type TavernSyncMutationDetail } from './tavernSyncEvents';

/**
 * 未发送输入草稿按角色/分支独立自动暂存恢复（Per-Card & Per-Session Draft Persistence）
 *
 * 切换角色卡或切故事分支时自动保留尚未发完的输入内容，切回后即时恢复，避免手机误触丢失长段 RP 文本。
 */

const TAVERN_INPUT_DRAFTS_KEY = 'ycy_tavern_input_drafts_v1';
const MAX_SAVED_DRAFTS = 80;
const MAX_DRAFT_CHARS = 12_000;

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

const readDraftMap = (): Record<string, DraftEntry> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TAVERN_INPUT_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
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
    return {};
  }
};

const writeDraftMap = (map: Record<string, DraftEntry>, key?: string): boolean => {
  try {
    const entries = Object.entries(map).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    const kept = Object.fromEntries(entries.slice(0, MAX_SAVED_DRAFTS));
    if (key && map[key] && !kept[key]) return false;
    localStorage.setItem(TAVERN_INPUT_DRAFTS_KEY, JSON.stringify(kept));
    return true;
  } catch { return false; }
};

export const loadTavernInputDraft = (cardId?: string | null, sessionId?: string | null): string => {
  const key = makeDraftKey(cardId, sessionId);
  if (!key) return '';
  return pendingDrafts.get(key) ?? readDraftMap()[key]?.text ?? '';
};

export const saveTavernInputDraft = (
  cardId?: string | null,
  sessionId?: string | null,
  text?: string,
): boolean => {
  const key = makeDraftKey(cardId, sessionId);
  if (!key) return false;
  const map = readDraftMap();
  const value = typeof text === 'string' ? text.slice(0, MAX_DRAFT_CHARS) : '';
  const clean = value.trim() ? value : '';
  if (clean) map[key] = { text: clean, updatedAt: Date.now() };
  else delete map[key];
  const ok = writeDraftMap(map, key);
  if (ok) pendingDrafts.delete(key);
  else pendingDrafts.set(key, clean);
  return ok;
};

export const clearCardInputDrafts = (cardId?: string | null): void => {
  const c = String(cardId || '').trim();
  if (!c) return;
  const map = readDraftMap();
  const prefix = `${c}::`;
  discardPendingCardDrafts(c);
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
