import {
  deleteTavernKvBlob,
  listTavernKvBlobs,
  loadTavernKvBlob,
  saveTavernKvBlob,
} from './tavernChatRepository';

export const LARGE_TAVERN_STORAGE_KEYS = [
  'ycy_tavern_cards',
  'ycy_tavern_st_extensions_v1',
  'ycy_tavern_worldbooks',
  'ycy_tavern_immersive_templates',
  'ycy_tavern_data_bank_v1',
] as const;

export type LargeTavernStorageKey = (typeof LARGE_TAVERN_STORAGE_KEYS)[number];

export const TAVERN_LARGE_STORAGE_HYDRATED_EVENT = 'ycy:tavern-storage-hydrated';

/**
 * 单键超过 200K 字符（~400KB UTF-16）时不再镜像写入 localStorage，完全交由 IndexedDB 承接。
 * 这样可避免角色卡/世界书/插件挤爆浏览器 5MB localStorage 配额，导致其他轻量配置保存失败。
 */
export const LOCAL_STORAGE_MIRROR_MAX_CHARS = 200_000;

const hydratedCache = new Map<string, string>();
const lastMirroredLocalValue = new Map<string, string>();
const blobUpdatedAtCache = new Map<string, number>();
let hydratedCompleted = false;
let activeHydrationPromise: Promise<{ hydratedKeys: string[]; migratedKeys: string[] }> | null = null;

const tsKeyFor = (key: string) => `${key}__idb_ts`;

export const resetLargeTavernStorageCache = () => {
  hydratedCache.clear();
  lastMirroredLocalValue.clear();
  blobUpdatedAtCache.clear();
  hydratedCompleted = false;
  activeHydrationPromise = null;
};

export const isLargeTavernStorageHydrated = (): boolean => hydratedCompleted;

export const readLargeTavernValue = (key: string): string | null => {
  let localRaw: string | null = null;
  if (typeof localStorage !== 'undefined') {
    try {
      localRaw = localStorage.getItem(key);
    } catch {}
  }

  const cached = hydratedCache.get(key);
  if (cached !== undefined) {
    // 若外部（如恢复备份或单元测试）直接覆盖了 localStorage，尊重最新外部写入
    if (localRaw !== null && localRaw !== lastMirroredLocalValue.get(key)) {
      hydratedCache.set(key, localRaw);
      lastMirroredLocalValue.set(key, localRaw);
      return localRaw;
    }
    return cached;
  }

  return localRaw;
};

const mirrorToLocalStorageSafely = (key: string, serialized: string, now: number): { localSaved: boolean; offloadedToIdb: boolean } => {
  if (typeof localStorage === 'undefined') {
    return { localSaved: true, offloadedToIdb: false };
  }
  if (serialized.length <= LOCAL_STORAGE_MIRROR_MAX_CHARS) {
    try {
      localStorage.setItem(key, serialized);
      lastMirroredLocalValue.set(key, serialized);
      try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
      return { localSaved: true, offloadedToIdb: false };
    } catch {
      // localStorage 触发 QuotaExceededError：释放该键占用，完全交由 IndexedDB 承接
      lastMirroredLocalValue.delete(key);
      try { localStorage.removeItem(key); } catch {}
      try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
      return { localSaved: false, offloadedToIdb: true };
    }
  }
  lastMirroredLocalValue.delete(key);
  try { localStorage.removeItem(key); } catch {}
  try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
  return { localSaved: false, offloadedToIdb: true };
};

export const writeLargeTavernValue = (key: string, serialized: string): { persisted: boolean; offloadedToIdb: boolean } => {
  const now = Date.now();
  hydratedCache.set(key, serialized);
  blobUpdatedAtCache.set(key, now);

  const hasIdb = typeof indexedDB !== 'undefined';
  if (hasIdb) {
    void saveTavernKvBlob(key, serialized, now);
  }

  const { localSaved, offloadedToIdb } = mirrorToLocalStorageSafely(key, serialized, now);
  return {
    persisted: localSaved || hasIdb,
    offloadedToIdb: offloadedToIdb && hasIdb,
  };
};

/**
 * 异步可等待版本：确保数据真正落盘到 IndexedDB 后再返回，适合导入角色卡、保存群聊成员等关键写入。
 */
export const writeLargeTavernValueAsync = async (
  key: string,
  serialized: string,
): Promise<{ persisted: boolean; offloadedToIdb: boolean }> => {
  const now = Date.now();
  hydratedCache.set(key, serialized);
  blobUpdatedAtCache.set(key, now);

  const hasIdb = typeof indexedDB !== 'undefined';
  let idbSaved = false;
  if (hasIdb) {
    idbSaved = await saveTavernKvBlob(key, serialized, now);
  }

  const { localSaved, offloadedToIdb } = mirrorToLocalStorageSafely(key, serialized, now);
  return {
    persisted: idbSaved || localSaved,
    offloadedToIdb: offloadedToIdb && idbSaved,
  };
};

export const readLargeTavernValueAsync = async (key: string): Promise<string | null> => {
  const syncVal = readLargeTavernValue(key);
  if (typeof indexedDB === 'undefined') return syncVal;
  const blob = await loadTavernKvBlob(key);
  if (!blob) return syncVal;
  const localTs = getLargeTavernUpdatedAt(key);
  if (!syncVal || blob.updatedAt >= localTs) {
    hydratedCache.set(key, blob.value);
    blobUpdatedAtCache.set(key, blob.updatedAt);
    return blob.value;
  }
  return syncVal;
};

export const removeLargeTavernValue = (key: string): void => {
  hydratedCache.delete(key);
  lastMirroredLocalValue.delete(key);
  blobUpdatedAtCache.delete(key);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(key);
      localStorage.removeItem(tsKeyFor(key));
    } catch {}
  }
  if (typeof indexedDB !== 'undefined') {
    void deleteTavernKvBlob(key);
  }
};

export const getLargeTavernUpdatedAt = (key: string): number => {
  const mem = blobUpdatedAtCache.get(key) || 0;
  let ls = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      const parsed = Number(localStorage.getItem(tsKeyFor(key)) || 0);
      if (Number.isFinite(parsed) && parsed > 0) ls = parsed;
    } catch {}
  }
  return Math.max(mem, ls);
};

/**
 * 启动或进入酒馆时执行：
 * 1. 从 IndexedDB 回填大容量数据（卡片/插件/世界书/剧情群聊设定）至内存热缓存；
 * 2. 若旧用户数据仅在 localStorage，自动平滑迁移至 IndexedDB；
 * 3. 若旧版 localStorage 残留超过 200K 字符的大数据且已安全存入 IndexedDB，主动释放 localStorage 空间防爆仓。
 */
export const hydrateLargeTavernStorage = async (): Promise<{ hydratedKeys: string[]; migratedKeys: string[] }> => {
  if (activeHydrationPromise) return activeHydrationPromise;

  const run = async (): Promise<{ hydratedKeys: string[]; migratedKeys: string[] }> => {
    const hydratedKeys: string[] = [];
    const migratedKeys: string[] = [];
    if (typeof indexedDB === 'undefined') {
      hydratedCompleted = true;
      return { hydratedKeys, migratedKeys };
    }

    const blobs = await listTavernKvBlobs();
    const blobMap = new Map(blobs.map((b) => [b.key, b]));
    const keysToProcess = new Set<string>([...LARGE_TAVERN_STORAGE_KEYS, ...blobMap.keys()]);

    for (const key of keysToProcess) {
      const blob = blobMap.get(key);
      let localRaw: string | null = null;
      let localTs = 0;
      if (typeof localStorage !== 'undefined') {
        try {
          localRaw = localStorage.getItem(key);
          const parsedTs = Number(localStorage.getItem(tsKeyFor(key)) || 0);
          if (Number.isFinite(parsedTs) && parsedTs > 0) localTs = parsedTs;
        } catch {}
      }

      if (blob && (!localRaw || blob.updatedAt >= localTs)) {
        const prev = hydratedCache.get(key);
        hydratedCache.set(key, blob.value);
        blobUpdatedAtCache.set(key, blob.updatedAt);
        // 若 localStorage 里残留了大体积副本，主动清理为轻量配置腾出配额
        if (localRaw && localRaw.length > LOCAL_STORAGE_MIRROR_MAX_CHARS && typeof localStorage !== 'undefined') {
          try {
            localStorage.removeItem(key);
            localStorage.setItem(tsKeyFor(key), String(blob.updatedAt));
            lastMirroredLocalValue.delete(key);
          } catch {}
        } else if (localRaw === blob.value) {
          lastMirroredLocalValue.set(key, blob.value);
        } else {
          lastMirroredLocalValue.delete(key);
        }
        if (prev !== blob.value) hydratedKeys.push(key);
      } else if (localRaw && (!blob || localTs > blob.updatedAt)) {
        // 平滑迁移旧版 localStorage 大数据到 IndexedDB
        const now = localTs || Date.now();
        hydratedCache.set(key, localRaw);
        blobUpdatedAtCache.set(key, now);
        const savedToIdb = await saveTavernKvBlob(key, localRaw, now);
        if (savedToIdb) {
          migratedKeys.push(key);
          if (localRaw.length > LOCAL_STORAGE_MIRROR_MAX_CHARS && typeof localStorage !== 'undefined') {
            try {
              localStorage.removeItem(key);
              localStorage.setItem(tsKeyFor(key), String(now));
              lastMirroredLocalValue.delete(key);
            } catch {}
          } else {
            lastMirroredLocalValue.set(key, localRaw);
          }
        }
      }
    }

    hydratedCompleted = true;

    if (hydratedKeys.length > 0 && typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, { detail: { keys: hydratedKeys } }));
      } catch {}
    }

    return { hydratedKeys, migratedKeys };
  };

  activeHydrationPromise = run().finally(() => {
    activeHydrationPromise = null;
  });
  return activeHydrationPromise;
};
