import { readLargeTavernValue, writeLargeTavernValue } from './tavernLargeStorage';

export const TAVERN_BACKGROUND_LIBRARY_KEY = 'ycy_tavern_bg_library_v1';
export const TAVERN_BACKGROUND_AUTO_SWITCH_KEY = 'ycy_tavern_bg_auto_switch_v1';
export const MAX_TAVERN_BACKGROUNDS = 40;

export interface TavernSceneBackground {
  id: string;
  name: string;
  category: string;
  imageUrl: string;
  /** 命中剧情关键词或沉浸模式 place 字段时自动切换 */
  keywords: string[];
  /** 可选绑定到特定角色卡；为空表示全局通用场景库 */
  cardId?: string;
  overlay?: number;
  /** 壁纸填充方式：cover（全屏裁切） / contain（完整留白） */
  fit?: 'cover' | 'contain';
  /** 背景毛玻璃模糊度（0..16 px，默认 2） */
  blur?: number;
  createdAt: number;
}

export const isVideoBackgroundUrl = (url: unknown): boolean => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^data:video\/(?:mp4|webm|ogg);base64,/i.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return /\.(?:mp4|webm|mov|m4v|ogv)$/i.test(parsed.pathname);
    } catch {
      return /\.(?:mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(trimmed);
    }
  }
  return false;
};

const createBgId = (): string => {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `bg_${rand}`;
};

const isSafeBackgroundUrl = (url: unknown): url is string => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return /^(?:https?:\/\/|data:(?:image\/(?:png|jpe?g|webp|gif)|video\/(?:mp4|webm|ogg));base64,)/i.test(trimmed)
    && trimmed.length <= 8_000_000;
};

export const normalizeTavernBackgrounds = (value: unknown): TavernSceneBackground[] => {
  if (!Array.isArray(value)) return [];
  const out: TavernSceneBackground[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (out.length >= MAX_TAVERN_BACKGROUNDS) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    if (!isSafeBackgroundUrl(raw.imageUrl)) continue;
    const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.id.trim()) && !seen.has(raw.id.trim())
      ? raw.id.trim()
      : createBgId();
    seen.add(id);
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 60) : `场景 ${out.length + 1}`;
    const category = typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 30) : '默认场景';
    const keywords = Array.isArray(raw.keywords)
      ? [...new Set(raw.keywords.filter((k): k is string => typeof k === 'string').map((k) => k.trim()).filter(Boolean))].slice(0, 20)
      : [];
    const cardId = typeof raw.cardId === 'string' && raw.cardId.trim() ? raw.cardId.trim().slice(0, 120) : undefined;
    const overlayNum = Number(raw.overlay);
    const overlay = Number.isFinite(overlayNum) ? Math.min(85, Math.max(0, Math.round(overlayNum))) : undefined;
    const fit: 'cover' | 'contain' | undefined = raw.fit === 'contain' ? 'contain' : (raw.fit === 'cover' ? 'cover' : undefined);
    const blurNum = Number(raw.blur);
    const blur = Number.isFinite(blurNum) ? Math.min(16, Math.max(0, Math.round(blurNum))) : undefined;
    const createdAt = Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Math.round(Number(raw.createdAt)) : Date.now();
    out.push({
      id,
      name,
      category,
      imageUrl: raw.imageUrl.trim(),
      keywords,
      ...(cardId ? { cardId } : {}),
      ...(overlay !== undefined ? { overlay } : {}),
      ...(fit ? { fit } : {}),
      ...(blur !== undefined ? { blur } : {}),
      createdAt,
    });
  }
  return out;
};

export const loadTavernBackgrounds = (): TavernSceneBackground[] => {
  try {
    const raw = readLargeTavernValue(TAVERN_BACKGROUND_LIBRARY_KEY);
    return raw ? normalizeTavernBackgrounds(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
};

export const saveTavernBackgrounds = (items: TavernSceneBackground[]): boolean => {
  const normalized = normalizeTavernBackgrounds(items);
  const res = writeLargeTavernValue(TAVERN_BACKGROUND_LIBRARY_KEY, JSON.stringify(normalized));
  return res.persisted || res.offloadedToIdb;
};

export const isAutoBackgroundSwitchEnabled = (): boolean => {
  if (typeof localStorage === 'undefined') return true;
  try {
    return localStorage.getItem(TAVERN_BACKGROUND_AUTO_SWITCH_KEY) !== 'false';
  } catch {
    return true;
  }
};

export const setAutoBackgroundSwitchEnabled = (enabled: boolean): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(TAVERN_BACKGROUND_AUTO_SWITCH_KEY, enabled ? 'true' : 'false');
  } catch {}
};

/**
 * 按当前剧情文本与沉浸模式 `place` 提示匹配最契合的场景背景：
 * - 角色专属场景优先于全局场景
 * - `place` 字段命中优先于正文关键词命中
 */
export const matchSceneBackgroundForText = (
  backgrounds: readonly TavernSceneBackground[],
  text: string,
  options?: { placeHint?: string; cardId?: string },
): TavernSceneBackground | null => {
  const eligible = backgrounds.filter(
    (bg) => bg.keywords.length > 0 && (!bg.cardId || !options?.cardId || bg.cardId === options.cardId),
  );
  if (eligible.length === 0) return null;
  const placeLower = (options?.placeHint || '').toLowerCase();
  const bodyLower = String(text || '').slice(-1_200).toLowerCase();

  let best: { bg: TavernSceneBackground; score: number } | null = null;
  for (const bg of eligible) {
    let score = 0;
    const isCardScoped = Boolean(options?.cardId && bg.cardId === options.cardId);
    for (const kw of bg.keywords) {
      const k = kw.toLowerCase();
      if (!k) continue;
      if (placeLower && placeLower.includes(k)) {
        score += 10 + Math.min(8, k.length);
      } else if (bodyLower && bodyLower.includes(k)) {
        score += 3 + Math.min(6, k.length);
      }
    }
    if (score > 0 && isCardScoped) score += 5;
    if (score > 0 && (!best || score > best.score)) {
      best = { bg, score };
    }
  }
  return best?.bg || null;
};
