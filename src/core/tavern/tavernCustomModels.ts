export const TAVERN_CUSTOM_MODELS_KEY = 'ycy_tavern_custom_models_v1';
export const MAX_TAVERN_CUSTOM_MODELS = 24;

export interface TavernCustomModelBookmark {
  id: string;
  label?: string;
  addedAt: number;
}

export const normalizeCustomModelBookmarks = (raw: unknown): TavernCustomModelBookmark[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TavernCustomModelBookmark[] = [];
  for (const item of raw) {
    if (out.length >= MAX_TAVERN_CUSTOM_MODELS) break;
    if (typeof item === 'string') {
      const id = item.trim().slice(0, 160);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, addedAt: Date.now() });
      continue;
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 160) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 40) : undefined;
    const addedAt = Number.isFinite(Number(obj.addedAt)) ? Number(obj.addedAt) : Date.now();
    out.push({ id, ...(label ? { label } : {}), addedAt });
  }
  return out;
};

export const loadCustomModelBookmarks = (): TavernCustomModelBookmark[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TAVERN_CUSTOM_MODELS_KEY);
    return raw ? normalizeCustomModelBookmarks(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
};

export const saveCustomModelBookmarks = (items: TavernCustomModelBookmark[]): TavernCustomModelBookmark[] => {
  const normalized = normalizeCustomModelBookmarks(items);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_CUSTOM_MODELS_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
};

export const upsertCustomModelBookmark = (id: string, label?: string): TavernCustomModelBookmark[] => {
  const cleanId = String(id || '').trim().slice(0, 160);
  if (!cleanId) return loadCustomModelBookmarks();
  const current = loadCustomModelBookmarks().filter((item) => item.id !== cleanId);
  return saveCustomModelBookmarks([
    { id: cleanId, ...(label?.trim() ? { label: label.trim().slice(0, 40) } : {}), addedAt: Date.now() },
    ...current,
  ]);
};

export const removeCustomModelBookmark = (id: string): TavernCustomModelBookmark[] => {
  const cleanId = String(id || '').trim();
  return saveCustomModelBookmarks(loadCustomModelBookmarks().filter((item) => item.id !== cleanId));
};
