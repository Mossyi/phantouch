export const TAVERN_LOGIT_BIAS_META_KEY = 'ycy_tavern_logit_bias_meta_v1';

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
): TavernLogitBiasEntry[] => {
  const preset = TAVERN_LOGIT_BIAS_PRESETS.find((p) => p.id === presetId);
  if (!preset) return [...current];
  const byToken = new Map<string, TavernLogitBiasEntry>();
  for (const item of current) {
    byToken.set(item.token, { ...item });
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
