/**
 * 未发送输入草稿按角色/分支独立自动暂存恢复（Per-Card & Per-Session Draft Persistence）
 *
 * 切换角色卡或切故事分支时自动保留尚未发完的输入内容，切回后即时恢复，避免手机误触丢失长段 RP 文本。
 */

const TAVERN_INPUT_DRAFTS_KEY = 'ycy_tavern_input_drafts_v1';
const MAX_SAVED_DRAFTS = 80;
const MAX_DRAFT_CHARS = 12_000;

interface DraftEntry {
  text: string;
  updatedAt: number;
}

const makeDraftKey = (cardId?: string | null, sessionId?: string | null): string => {
  const c = String(cardId || '').trim();
  if (!c) return '';
  const s = String(sessionId || 'main').trim() || 'main';
  return `${c}::${s}`;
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
      if (!k || k.length > 200) continue;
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

const writeDraftMap = (map: Record<string, DraftEntry>): void => {
  if (typeof localStorage === 'undefined') return;
  const entries = Object.entries(map);
  if (entries.length > MAX_SAVED_DRAFTS) {
    entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    const trimmed = Object.fromEntries(entries.slice(0, MAX_SAVED_DRAFTS));
    try {
      localStorage.setItem(TAVERN_INPUT_DRAFTS_KEY, JSON.stringify(trimmed));
    } catch {}
    return;
  }
  try {
    localStorage.setItem(TAVERN_INPUT_DRAFTS_KEY, JSON.stringify(map));
  } catch {}
};

export const loadTavernInputDraft = (cardId?: string | null, sessionId?: string | null): string => {
  const key = makeDraftKey(cardId, sessionId);
  if (!key) return '';
  return readDraftMap()[key]?.text || '';
};

export const saveTavernInputDraft = (
  cardId?: string | null,
  sessionId?: string | null,
  text?: string,
): void => {
  const key = makeDraftKey(cardId, sessionId);
  if (!key) return;
  const map = readDraftMap();
  const clean = typeof text === 'string' ? text.slice(0, MAX_DRAFT_CHARS) : '';
  if (!clean.trim()) {
    if (key in map) {
      delete map[key];
      writeDraftMap(map);
    }
    return;
  }
  map[key] = { text: clean, updatedAt: Date.now() };
  writeDraftMap(map);
};

export const clearCardInputDrafts = (cardId?: string | null): void => {
  const c = String(cardId || '').trim();
  if (!c) return;
  const map = readDraftMap();
  const prefix = `${c}::`;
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
