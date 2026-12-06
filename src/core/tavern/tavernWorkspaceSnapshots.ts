import type { TavernGenerationConfig } from './tavernGeneration';
import type { TavernTranslationConfig } from './tavernTranslator';

export const TAVERN_WORKSPACE_SNAPSHOTS_KEY = 'ycy_tavern_workspace_snapshots_v1';
export const MAX_WORKSPACE_SNAPSHOTS = 16;

export interface TavernWorkspaceSnapshot {
  id: string;
  name: string;
  note?: string;
  savedAt: number;
  jailbreakEnabled: boolean;
  jailbreakActivePresetId?: string;
  generationConfig: Partial<TavernGenerationConfig>;
  translationConfig: TavernTranslationConfig;
}

export const normalizeWorkspaceSnapshots = (raw: unknown): TavernWorkspaceSnapshot[] => {
  if (!Array.isArray(raw)) return [];
  const out: TavernWorkspaceSnapshot[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, MAX_WORKSPACE_SNAPSHOTS)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 48) : '';
    if (!name) continue;
    const baseId = typeof rec.id === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(rec.id.trim())
      ? rec.id.trim()
      : `ws_${out.length + 1}`;
    let id = baseId;
    let n = 2;
    while (seen.has(id)) id = `${baseId.slice(0, 56)}_${n++}`;
    seen.add(id);
    const savedAt = Number(rec.savedAt);
    out.push({
      id,
      name,
      ...(typeof rec.note === 'string' && rec.note.trim() ? { note: rec.note.trim().slice(0, 120) } : {}),
      savedAt: Number.isFinite(savedAt) && savedAt > 0 ? savedAt : Date.now(),
      jailbreakEnabled: rec.jailbreakEnabled === true,
      ...(typeof rec.jailbreakActivePresetId === 'string' && rec.jailbreakActivePresetId.trim()
        ? { jailbreakActivePresetId: rec.jailbreakActivePresetId.trim().slice(0, 80) }
        : {}),
      generationConfig: rec.generationConfig && typeof rec.generationConfig === 'object' && !Array.isArray(rec.generationConfig)
        ? { ...(rec.generationConfig as Partial<TavernGenerationConfig>) }
        : {},
      translationConfig: rec.translationConfig && typeof rec.translationConfig === 'object' && !Array.isArray(rec.translationConfig)
        ? { ...(rec.translationConfig as TavernTranslationConfig) }
        : {
            enabled: false,
            translateInputTo: 'off',
            translateOutputTo: 'zh-CN',
            translateReasoning: false,
            displayMode: 'bilingual',
            autoSkipSameLanguage: true,
            useUtilityModel: true,
          },
    });
  }
  return out;
};

export const loadTavernWorkspaceSnapshots = (): TavernWorkspaceSnapshot[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TAVERN_WORKSPACE_SNAPSHOTS_KEY);
    return raw ? normalizeWorkspaceSnapshots(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
};

const persistWorkspaceSnapshots = (list: readonly TavernWorkspaceSnapshot[]): TavernWorkspaceSnapshot[] | null => {
  const normalized = normalizeWorkspaceSnapshots(list);
  if (typeof localStorage === 'undefined') return null;
  try {
    if (!normalized.length) localStorage.removeItem(TAVERN_WORKSPACE_SNAPSHOTS_KEY);
    else localStorage.setItem(TAVERN_WORKSPACE_SNAPSHOTS_KEY, JSON.stringify(normalized));
    return normalized;
  } catch { return null; }
};

export const saveTavernWorkspaceSnapshots = (list: readonly TavernWorkspaceSnapshot[]): TavernWorkspaceSnapshot[] =>
  persistWorkspaceSnapshots(list) ?? loadTavernWorkspaceSnapshots();

type WorkspaceSnapshotMutation = { ok: boolean; snapshots: TavernWorkspaceSnapshot[] };

export const tryUpsertTavernWorkspaceSnapshot = (
  list: readonly TavernWorkspaceSnapshot[],
  input: Omit<TavernWorkspaceSnapshot, 'id' | 'savedAt'>,
): WorkspaceSnapshotMutation => {
  const name = input.name.trim().slice(0, 48);
  if (!name) return { ok: false, snapshots: [...list] };
  const existingIdx = list.findIndex((s) => s.name.trim().toLowerCase() === name.toLowerCase());
  const nextItem: TavernWorkspaceSnapshot = {
    ...input,
    name,
    id: existingIdx >= 0 ? list[existingIdx].id : `ws_${Date.now().toString(36)}`,
    savedAt: Date.now(),
  };
  const next = existingIdx >= 0
    ? list.map((s, idx) => (idx === existingIdx ? nextItem : s))
    : [nextItem, ...list].slice(0, MAX_WORKSPACE_SNAPSHOTS);
  const saved = persistWorkspaceSnapshots(next);
  return saved ? { ok: true, snapshots: saved } : { ok: false, snapshots: [...list] };
};

export const upsertTavernWorkspaceSnapshot = (...args: Parameters<typeof tryUpsertTavernWorkspaceSnapshot>): TavernWorkspaceSnapshot[] =>
  tryUpsertTavernWorkspaceSnapshot(...args).snapshots;

export const tryDeleteTavernWorkspaceSnapshot = (
  list: readonly TavernWorkspaceSnapshot[], id: string,
): WorkspaceSnapshotMutation => {
  const next = list.filter((snapshot) => snapshot.id !== id);
  const saved = next.length < list.length ? persistWorkspaceSnapshots(next) : null;
  return saved ? { ok: true, snapshots: saved } : { ok: false, snapshots: [...list] };
};

export const deleteTavernWorkspaceSnapshot = (...args: Parameters<typeof tryDeleteTavernWorkspaceSnapshot>): TavernWorkspaceSnapshot[] =>
  tryDeleteTavernWorkspaceSnapshot(...args).snapshots;

export const exportWorkspaceSnapshotsJson = (list: readonly TavernWorkspaceSnapshot[]): string =>
  JSON.stringify({ version: 1, format: 'phantouch_workspace_snapshots', snapshots: list }, null, 2);

export const importWorkspaceSnapshotsJson = (
  current: readonly TavernWorkspaceSnapshot[],
  rawJson: string,
): { ok: boolean; snapshots: TavernWorkspaceSnapshot[]; importedCount: number; error?: string } => {
  try {
    const parsed = JSON.parse(rawJson);
    const rawList = Array.isArray(parsed)
      ? parsed
      : (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).snapshots)
        ? (parsed as Record<string, unknown>).snapshots
        : null);
    if (!rawList) return { ok: false, snapshots: [...current], importedCount: 0, error: '未找到有效的 snapshots 数组' };
    const incoming = normalizeWorkspaceSnapshots(rawList);
    if (incoming.length === 0) return { ok: false, snapshots: [...current], importedCount: 0, error: '没有可导入的有效快照' };
    const merged = [...current];
    let importedCount = 0;
    for (const item of incoming) {
      const idx = merged.findIndex((s) => s.name.trim().toLowerCase() === item.name.trim().toLowerCase());
      if (idx >= 0) merged[idx] = { ...item, id: merged[idx].id };
      else if (merged.length < MAX_WORKSPACE_SNAPSHOTS) merged.push(item);
      else continue;
      importedCount += 1;
    }
    if (importedCount === 0) return { ok: false, snapshots: [...current], importedCount: 0, error: '工作区快照容量已满，未导入新快照' };
    const saved = persistWorkspaceSnapshots(merged);
    if (!saved) return { ok: false, snapshots: [...current], importedCount: 0, error: '无法保存工作区快照，未导入' };
    return { ok: true, snapshots: saved, importedCount };
  } catch (err) {
    return { ok: false, snapshots: [...current], importedCount: 0, error: err instanceof Error ? err.message : 'JSON 解析失败' };
  }
};
