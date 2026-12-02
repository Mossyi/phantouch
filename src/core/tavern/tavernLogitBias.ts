export const TAVERN_LOGIT_BIAS_META_KEY = 'ycy_tavern_logit_bias_meta_v1';
export const TAVERN_CUSTOM_LOGIT_BIAS_PRESETS_KEY = 'ycy_tavern_custom_logit_bias_presets_v1';

export interface TavernLogitBiasEntry {
  id: string;
  token: string;
  weight: number;
  note: string;
  enabled: boolean;
}

export interface TavernLogitBiasMetaRecord {
  note?: string;
  disabled?: boolean;
  weight?: number;
}

export interface TavernLogitBiasPreset {
  id: string;
  name: string;
  description: string;
  entries: Array<{ token: string; weight: number; note: string }>;
}

export const TAVERN_LOGIT_BIAS_PRESETS: readonly TavernLogitBiasPreset[] = [
  {
    id: 'anti_slop_cl100k',
    name: 'Anti-Slop 英文降套话',
    description: '轻度抑制 OpenAI/DeepSeek 常见英文 RP 复读词（cl100k/o200k Token ID）',
    entries: [
      { token: '55068', weight: -20, note: 'shivers（高频套话）' },
      { token: '46652', weight: -25, note: 'testament（高频套话）' },
      { token: '62559', weight: -25, note: 'tapestry（高频套话）' },
      { token: '37618', weight: -20, note: 'delve（AI 腔高频词）' },
      { token: '95424', weight: -18, note: 'camaraderie（套话）' },
    ],
  },
  {
    id: 'anti_ellipsis_noise',
    name: '抑制过多省略号与破折号',
    description: '减少模型过度堆叠 “...” 或 “——” 导致的节奏拖沓',
    entries: [
      { token: '1131', weight: -12, note: '...（英文省略号）' },
      { token: '2644', weight: -12, note: ' ...（带空格省略号）' },
      { token: '532', weight: -10, note: ' --（双连字符）' },
    ],
  },
  {
    id: 'clean_markdown_noise',
    name: '减少多余星号与分割线',
    description: '抑制无意义的 Markdown 粗体/横线刷屏',
    entries: [
      { token: '334', weight: -10, note: '**（粗体标记）' },
      { token: '12412', weight: -18, note: '---（横线分割）' },
    ],
  },
  {
    id: 'anti_cn_exclamation_cliche',
    name: '克制感叹号与高亢 AI 腔',
    description: '轻度抑制高频感叹号与模板化惊呼词，让中文叙事更沉稳克制',
    entries: [
      { token: '0', weight: -8, note: '!（英文感叹号）' },
      { token: '6447', weight: -10, note: '！（中文全角感叹号）' },
      { token: '5140', weight: -12, note: '!!（连续感叹号）' },
    ],
  },
];

export const clampLogitBiasWeight = (value: unknown, fallback = -20): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-100, Math.min(100, Math.round(n * 10) / 10));
};

export const normalizeLogitBiasMetaMap = (raw: unknown): Record<string, TavernLogitBiasMetaRecord> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, TavernLogitBiasMetaRecord> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, 64)) {
    const token = String(key || '').trim().slice(0, 80);
    if (!token || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const note = typeof item.note === 'string' ? item.note.trim().slice(0, 60) : '';
    const disabled = item.disabled === true;
    const weight = Number.isFinite(Number(item.weight)) ? clampLogitBiasWeight(item.weight) : undefined;
    if (note || disabled || weight !== undefined) {
      out[token] = {
        ...(note ? { note } : {}),
        ...(disabled ? { disabled: true } : {}),
        ...(weight !== undefined ? { weight } : {}),
      };
    }
  }
  return out;
};

export const loadLogitBiasMetaMap = (): Record<string, TavernLogitBiasMetaRecord> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TAVERN_LOGIT_BIAS_META_KEY);
    return raw ? normalizeLogitBiasMetaMap(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
};

export const saveLogitBiasMetaMap = (meta: Record<string, TavernLogitBiasMetaRecord>): Record<string, TavernLogitBiasMetaRecord> => {
  const normalized = normalizeLogitBiasMetaMap(meta);
  if (typeof localStorage !== 'undefined') {
    try {
      if (Object.keys(normalized).length === 0) {
        localStorage.removeItem(TAVERN_LOGIT_BIAS_META_KEY);
      } else {
        localStorage.setItem(TAVERN_LOGIT_BIAS_META_KEY, JSON.stringify(normalized));
      }
    } catch {}
  }
  return normalized;
};

export const buildLogitBiasEntries = (
  activeMap: Record<string, number> | undefined,
  metaMap: Record<string, TavernLogitBiasMetaRecord> = {},
): TavernLogitBiasEntry[] => {
  const seen = new Set<string>();
  const entries: TavernLogitBiasEntry[] = [];

  if (activeMap && typeof activeMap === 'object') {
    for (const [rawTok, rawWeight] of Object.entries(activeMap)) {
      const token = String(rawTok || '').trim();
      if (!token || !Number.isFinite(Number(rawWeight)) || seen.has(token)) continue;
      seen.add(token);
      const meta = metaMap[token];
      entries.push({
        id: `lb_${token}`,
        token,
        weight: clampLogitBiasWeight(rawWeight),
        note: meta?.note || '',
        enabled: true,
      });
    }
  }

  // Also restore temporarily disabled rows stored in metaMap so users can toggle them back on without losing weights/notes
  for (const [token, meta] of Object.entries(metaMap)) {
    if (seen.has(token) || !meta?.disabled) continue;
    seen.add(token);
    entries.push({
      id: `lb_${token}`,
      token,
      weight: clampLogitBiasWeight(meta.weight ?? -20),
      note: meta.note || '',
      enabled: false,
    });
  }

  return entries.slice(0, 64);
};

export const compileLogitBiasEntries = (
  entries: readonly TavernLogitBiasEntry[],
): {
  activeMap: Record<string, number> | undefined;
  metaMap: Record<string, TavernLogitBiasMetaRecord>;
} => {
  const activeMap: Record<string, number> = {};
  const metaMap: Record<string, TavernLogitBiasMetaRecord> = {};

  for (const entry of entries.slice(0, 64)) {
    const token = String(entry.token || '').trim().slice(0, 80);
    if (!token) continue;
    const weight = clampLogitBiasWeight(entry.weight);
    const note = String(entry.note || '').trim().slice(0, 60);
    if (entry.enabled) {
      activeMap[token] = weight;
      if (note) metaMap[token] = { note };
    } else {
      metaMap[token] = {
        ...(note ? { note } : {}),
        disabled: true,
        weight,
      };
    }
  }

  return {
    activeMap: Object.keys(activeMap).length > 0 ? activeMap : undefined,
    metaMap,
  };
};

export const applyLogitBiasPreset = (
  current: readonly TavernLogitBiasEntry[],
  presetId: string,
  extraPresets: readonly TavernLogitBiasPreset[] = [],
  replaceAll = false,
): TavernLogitBiasEntry[] => {
  const preset = [...TAVERN_LOGIT_BIAS_PRESETS, ...extraPresets].find((p) => p.id === presetId);
  if (!preset) return [...current];
  const byToken = new Map<string, TavernLogitBiasEntry>();
  if (!replaceAll) {
    for (const item of current) {
      byToken.set(item.token, { ...item });
    }
  }
  for (const item of preset.entries) {
    byToken.set(item.token, {
      id: `lb_${item.token}`,
      token: item.token,
      weight: clampLogitBiasWeight(item.weight),
      note: item.note,
      enabled: true,
    });
  }
  return [...byToken.values()].slice(0, 64);
};

export const normalizeCustomLogitBiasPresets = (raw: unknown): TavernLogitBiasPreset[] => {
  if (!Array.isArray(raw)) return [];
  const out: TavernLogitBiasPreset[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 24)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 48) : '';
    const rawEntries = Array.isArray(rec.entries) ? rec.entries : [];
    const entries = rawEntries
      .slice(0, 64)
      .map((e) => {
        if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
        const eo = e as Record<string, unknown>;
        const token = String(eo.token ?? eo.text ?? '').trim().slice(0, 80);
        if (!token) return null;
        return {
          token,
          weight: clampLogitBiasWeight(eo.weight ?? eo.value ?? -20),
          note: typeof eo.note === 'string' ? eo.note.trim().slice(0, 60) : '',
        };
      })
      .filter((e): e is { token: string; weight: number; note: string } => Boolean(e));
    if (!name || entries.length === 0) continue;
    const baseId = typeof rec.id === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(rec.id.trim())
      ? rec.id.trim()
      : `lb_custom_${out.length + 1}`;
    let id = baseId;
    let n = 2;
    while (seen.has(id)) id = `${baseId.slice(0, 56)}_${n++}`;
    seen.add(id);
    out.push({
      id,
      name,
      description: typeof rec.description === 'string' ? rec.description.trim().slice(0, 120) : `自定义偏置方案（${entries.length} 条）`,
      entries,
    });
  }
  return out;
};

export const loadCustomLogitBiasPresets = (): TavernLogitBiasPreset[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TAVERN_CUSTOM_LOGIT_BIAS_PRESETS_KEY);
    return raw ? normalizeCustomLogitBiasPresets(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
};

export const saveCustomLogitBiasPresets = (presets: readonly TavernLogitBiasPreset[]): TavernLogitBiasPreset[] => {
  const normalized = normalizeCustomLogitBiasPresets(presets);
  if (typeof localStorage !== 'undefined') {
    try {
      if (normalized.length === 0) localStorage.removeItem(TAVERN_CUSTOM_LOGIT_BIAS_PRESETS_KEY);
      else localStorage.setItem(TAVERN_CUSTOM_LOGIT_BIAS_PRESETS_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
};

export const upsertCustomLogitBiasPreset = (
  presets: readonly TavernLogitBiasPreset[],
  name: string,
  entries: readonly TavernLogitBiasEntry[],
  description = '',
): TavernLogitBiasPreset[] => {
  const cleanName = name.trim().slice(0, 48);
  const enabledEntries = entries
    .filter((e) => e.enabled && e.token.trim())
    .map((e) => ({ token: e.token.trim().slice(0, 80), weight: clampLogitBiasWeight(e.weight), note: e.note.trim().slice(0, 60) }));
  if (!cleanName || enabledEntries.length === 0) return [...presets];
  const existingIdx = presets.findIndex((p) => p.name.trim().toLowerCase() === cleanName.toLowerCase());
  const nextPreset: TavernLogitBiasPreset = {
    id: existingIdx >= 0 ? presets[existingIdx].id : `lb_custom_${Date.now().toString(36)}`,
    name: cleanName,
    description: description.trim().slice(0, 120) || `自定义词元偏置（${enabledEntries.length} 条）`,
    entries: enabledEntries,
  };
  const next = existingIdx >= 0
    ? presets.map((p, i) => (i === existingIdx ? nextPreset : p))
    : [...presets, nextPreset].slice(-24);
  return saveCustomLogitBiasPresets(next);
};

export const deleteCustomLogitBiasPreset = (
  presets: readonly TavernLogitBiasPreset[],
  presetId: string,
): TavernLogitBiasPreset[] => saveCustomLogitBiasPresets(presets.filter((p) => p.id !== presetId));

export const exportLogitBiasPresetsJson = (presets: readonly TavernLogitBiasPreset[]): string =>
  JSON.stringify({ version: 1, format: 'phantouch_logit_bias_presets', presets }, null, 2);

export const importLogitBiasPresetsJson = (
  current: readonly TavernLogitBiasPreset[],
  rawJson: string,
): { ok: boolean; presets: TavernLogitBiasPreset[]; addedCount: number; error?: string } => {
  try {
    const parsed = JSON.parse(rawJson);
    const list = Array.isArray(parsed)
      ? parsed
      : (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).presets)
        ? (parsed as Record<string, unknown>).presets
        : null);
    if (!list) return { ok: false, presets: [...current], addedCount: 0, error: '未找到有效的 presets 数组' };
    const incoming = normalizeCustomLogitBiasPresets(list);
    if (incoming.length === 0) return { ok: false, presets: [...current], addedCount: 0, error: '没有可导入的有效偏置预设' };
    const merged = [...current];
    let addedCount = 0;
    for (const item of incoming) {
      const idx = merged.findIndex((p) => p.name.trim().toLowerCase() === item.name.trim().toLowerCase());
      if (idx >= 0) merged[idx] = { ...item, id: merged[idx].id };
      else merged.push(item);
      addedCount += 1;
    }
    return { ok: true, presets: saveCustomLogitBiasPresets(merged), addedCount };
  } catch (err) {
    return { ok: false, presets: [...current], addedCount: 0, error: err instanceof Error ? err.message : 'JSON 解析失败' };
  }
};
