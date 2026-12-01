/**
 * ST 1.19 `backgrounds.js` 壁纸光影氛围滤镜（亮度 / 饱和度 / 电影暗角）、
 * 壁纸置顶收藏与文件夹分组，以及 `power-user.js: waifuMode` 伴聊悬浮立绘开关。
 */

export const TAVERN_WALLPAPER_FILTERS_KEY = 'ycy_tavern_wallpaper_filters_v1';
export const TAVERN_WAIFU_MODE_KEY = 'ycy_tavern_waifu_mode_v1';
export const TAVERN_WALLPAPER_FILTERS_EVENT = 'ycy:tavern-wallpaper-filters-changed';

export interface TavernWallpaperFilterConfig {
  /** 亮度百分比（40..150，默认 100） */
  brightness: number;
  /** 饱和度百分比（0..180，默认 100） */
  saturation: number;
  /** 电影暗角强度百分比（0..85，默认 0） */
  vignette: number;
  /** 置顶收藏的场景壁纸 ID 列表 */
  pinnedBgIds: string[];
  /** 自定义壁纸文件夹映射（bgId -> folderName） */
  bgFolders: Record<string, string>;
}

export const DEFAULT_TAVERN_WALLPAPER_FILTERS: TavernWallpaperFilterConfig = {
  brightness: 100,
  saturation: 100,
  vignette: 0,
  pinnedBgIds: [],
  bgFolders: {},
};

const clampNum = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export const normalizeTavernWallpaperFilters = (raw: unknown): TavernWallpaperFilterConfig => {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw as Partial<TavernWallpaperFilterConfig>
    : {};
  const pinnedBgIds = Array.isArray(obj.pinnedBgIds)
    ? Array.from(new Set(obj.pinnedBgIds.map((id) => String(id || '').trim()).filter(Boolean))).slice(0, 60)
    : [];
  const bgFolders: Record<string, string> = {};
  if (obj.bgFolders && typeof obj.bgFolders === 'object' && !Array.isArray(obj.bgFolders)) {
    for (const [k, v] of Object.entries(obj.bgFolders)) {
      const cleanKey = String(k || '').trim().slice(0, 80);
      const cleanVal = String(v || '').trim().slice(0, 24);
      if (cleanKey && cleanVal) bgFolders[cleanKey] = cleanVal;
    }
  }
  return {
    brightness: clampNum(obj.brightness, 40, 150, 100),
    saturation: clampNum(obj.saturation, 0, 180, 100),
    vignette: clampNum(obj.vignette, 0, 85, 0),
    pinnedBgIds,
    bgFolders,
  };
};

export const loadTavernWallpaperFilters = (): TavernWallpaperFilterConfig => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_WALLPAPER_FILTERS };
  try {
    return normalizeTavernWallpaperFilters(JSON.parse(localStorage.getItem(TAVERN_WALLPAPER_FILTERS_KEY) || '{}'));
  } catch {
    return { ...DEFAULT_TAVERN_WALLPAPER_FILTERS };
  }
};

export const saveTavernWallpaperFilters = (
  patch: Partial<TavernWallpaperFilterConfig>,
): TavernWallpaperFilterConfig => {
  const current = loadTavernWallpaperFilters();
  const next = normalizeTavernWallpaperFilters({ ...current, ...patch });
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_WALLPAPER_FILTERS_KEY, JSON.stringify(next));
    } catch {}
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TAVERN_WALLPAPER_FILTERS_EVENT, { detail: next }));
  }
  return next;
};

export const togglePinnedSceneBackground = (bgId: string): TavernWallpaperFilterConfig => {
  const cleanId = String(bgId || '').trim();
  const current = loadTavernWallpaperFilters();
  if (!cleanId) return current;
  const exists = current.pinnedBgIds.includes(cleanId);
  const pinnedBgIds = exists
    ? current.pinnedBgIds.filter((id) => id !== cleanId)
    : [cleanId, ...current.pinnedBgIds];
  return saveTavernWallpaperFilters({ pinnedBgIds });
};

export const setSceneBackgroundFolder = (bgId: string, folder: string): TavernWallpaperFilterConfig => {
  const cleanId = String(bgId || '').trim();
  const current = loadTavernWallpaperFilters();
  if (!cleanId) return current;
  const nextFolders = { ...current.bgFolders };
  const cleanFolder = String(folder || '').trim().slice(0, 24);
  if (cleanFolder) nextFolders[cleanId] = cleanFolder;
  else delete nextFolders[cleanId];
  return saveTavernWallpaperFilters({ bgFolders: nextFolders });
};

export interface WallpaperVirtualFolderSummary {
  name: string;
  count: number;
  previewImageUrl?: string;
}

/**
 * ST 1.17 虚拟壁纸文件夹统计（优先使用用户显式归类的 bgFolders，未显式归类时可按 category 补充）。
 */
export const listWallpaperFolders = (
  bgFolders: Readonly<Record<string, string>>,
  backgrounds: ReadonlyArray<{ id: string; imageUrl: string; category?: string }>,
): WallpaperVirtualFolderSummary[] => {
  const map = new Map<string, WallpaperVirtualFolderSummary>();
  for (const bg of backgrounds) {
    const folder = (bgFolders[bg.id] || '').trim();
    if (!folder) continue;
    const existing = map.get(folder);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(folder, { name: folder, count: 1, previewImageUrl: bg.imageUrl });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
};

export const renameWallpaperFolder = (
  oldName: string,
  newName: string,
): TavernWallpaperFilterConfig => {
  const cleanOld = String(oldName || '').trim();
  const cleanNew = String(newName || '').trim().slice(0, 24);
  const current = loadTavernWallpaperFilters();
  if (!cleanOld || cleanOld === cleanNew) return current;
  const nextFolders: Record<string, string> = {};
  for (const [id, folder] of Object.entries(current.bgFolders)) {
    if (folder === cleanOld) {
      if (cleanNew) nextFolders[id] = cleanNew;
    } else {
      nextFolders[id] = folder;
    }
  }
  return saveTavernWallpaperFilters({ bgFolders: nextFolders });
};

export const pickRandomBackgroundInFolder = <T extends { id: string; imageUrl: string; category?: string; name?: string }>(
  folderName: string,
  backgrounds: readonly T[],
  bgFolders: Readonly<Record<string, string>>,
  currentImageUrl?: string,
  rng: () => number = Math.random,
): T | null => {
  const target = String(folderName || '').trim().toLowerCase();
  if (!target) return null;
  const candidates = backgrounds.filter((bg) => {
    const customFolder = (bgFolders[bg.id] || '').trim().toLowerCase();
    const cat = String(bg.category || '').trim().toLowerCase();
    return customFolder === target || (!customFolder && cat === target);
  });
  if (candidates.length === 0) return null;
  const pool = candidates.length > 1 && currentImageUrl
    ? candidates.filter((bg) => bg.imageUrl !== currentImageUrl)
    : candidates;
  const effective = pool.length > 0 ? pool : candidates;
  const idx = Math.floor(Math.min(0.9999999, Math.max(0, rng())) * effective.length);
  return effective[idx] || effective[0] || null;
};

export const buildWallpaperFilterCss = (
  blurPx: number,
  filters: Pick<TavernWallpaperFilterConfig, 'brightness' | 'saturation'>,
): string | undefined => {
  const parts: string[] = [];
  if (Number.isFinite(blurPx) && blurPx > 0) parts.push(`blur(${Math.min(16, Math.round(blurPx))}px)`);
  if (filters.brightness !== 100) parts.push(`brightness(${filters.brightness}%)`);
  if (filters.saturation !== 100) parts.push(`saturate(${filters.saturation}%)`);
  return parts.length > 0 ? parts.join(' ') : undefined;
};

export const buildWallpaperVignetteBackground = (vignettePct: number): string | undefined => {
  const v = clampNum(vignettePct, 0, 85, 0);
  if (v <= 0) return undefined;
  const alpha = Math.round((v / 100) * 100) / 100;
  return `radial-gradient(ellipse at center, rgba(2,6,23,0) 38%, rgba(2,6,23,${alpha}) 100%)`;
};

export const loadTavernWaifuMode = (): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(TAVERN_WAIFU_MODE_KEY) === '1';
  } catch {
    return false;
  }
};

export const saveTavernWaifuMode = (enabled: boolean): boolean => {
  const next = Boolean(enabled);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_WAIFU_MODE_KEY, next ? '1' : '0');
    } catch {}
  }
  return next;
};
