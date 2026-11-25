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
  'ycy_tavern_jailbreak_config_v1',
  'ycy_tavern_st_regex_v1',
  'ycy_tavern_quick_replies_v1',
] as const;

export type LargeTavernStorageKey = (typeof LARGE_TAVERN_STORAGE_KEYS)[number];

export const TAVERN_LARGE_STORAGE_HYDRATED_EVENT = 'ycy:tavern-storage-hydrated';

/**
 * 单键超过 40K 字符（~80KB UTF-16）时不再镜像写入 5MB 上限的 localStorage，完全交由 IndexedDB（1GB+ 磁盘配额）承接。
 * 这样可彻底杜绝破甲词/角色卡/世界书/备份挤爆 localStorage 导致“本地存储空间不足”。
 */
export const LOCAL_STORAGE_MIRROR_MAX_CHARS = 40_000;

let persistRequested = false;
const requestPersistentStorageQuota = () => {
  if (persistRequested) return;
  persistRequested = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {}
};

/**
 * 主动回收已在 IndexedDB 安全落盘的 localStorage 镜像键，为轻量配置腾出配额，防止 5MB 上限触发 QuotaExceededError。
 */
export const reclaimLocalStorageMirrors = (): number => {
  if (typeof localStorage === 'undefined' || typeof indexedDB === 'undefined') return 0;
  let freedChars = 0;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k) keys.push(k);
    }
    for (const k of keys) {
      const isLargeKey = (LARGE_TAVERN_STORAGE_KEYS as readonly string[]).includes(k)
        || k.startsWith('ycy_tavern_auto_backups_');
      const isOffloadedSession = k.startsWith('ycy_tavern_chat_')
        && localStorage.getItem(`ycy_tavern_session_idb_${k.slice('ycy_tavern_chat_'.length)}`) === '1';
      if (!isLargeKey && !isOffloadedSession) continue;
      const val = localStorage.getItem(k);
      if (!val || val.length <= 20_000) continue;
      // 仅当该键已被 IndexedDB 记录（或缓存持有）时才清理 localStorage 镜像，绝不丢数据
      if (isOffloadedSession || hydratedCache.has(k) || localStorage.getItem(tsKeyFor(k))) {
        freedChars += val.length;
        localStorage.removeItem(k);
        lastMirroredLocalValue.delete(k);
      }
    }
  } catch {}
  return freedChars;
};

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

/** 判断某键是否存在尚未水合的 IndexedDB 记录（防止水合完成前的读写覆写/误删已有 IDB 数据） */
export const hasUnhydratedIdbRecord = (key: string): boolean => {
  if (hydratedCompleted || hydratedCache.has(key)) return false;
  if (typeof indexedDB === 'undefined' || typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(key) === null && Boolean(localStorage.getItem(tsKeyFor(key)));
  } catch {
    return false;
  }
};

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

const mirrorToLocalStorageSafely = (key: string, serialized: string, now: number, hasIdb = typeof indexedDB !== 'undefined'): { localSaved: boolean; offloadedToIdb: boolean } => {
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
      if (!hasIdb) {
        // 无 IndexedDB 兜底时切勿删除旧 localStorage 数据，避免配额失败把原备份一并清空
        return { localSaved: false, offloadedToIdb: false };
      }
      // localStorage 触发 QuotaExceededError：回收其他大键镜像并释放本键占用，完全交由 IndexedDB 承接
      reclaimLocalStorageMirrors();
      lastMirroredLocalValue.delete(key);
      try { localStorage.removeItem(key); } catch {}
      try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
      return { localSaved: false, offloadedToIdb: true };
    }
  }
  if (!hasIdb) {
    try {
      localStorage.setItem(key, serialized);
      lastMirroredLocalValue.set(key, serialized);
      return { localSaved: true, offloadedToIdb: false };
    } catch {
      return { localSaved: false, offloadedToIdb: false };
    }
  }
  lastMirroredLocalValue.delete(key);
  try { localStorage.removeItem(key); } catch {}
  try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
  return { localSaved: false, offloadedToIdb: true };
};

export const writeLargeTavernValue = (key: string, serialized: string): { persisted: boolean; offloadedToIdb: boolean } => {
  const now = Date.now();
  const hasIdb = typeof indexedDB !== 'undefined';
  const { localSaved, offloadedToIdb } = mirrorToLocalStorageSafely(key, serialized, now, hasIdb);
  if (localSaved || hasIdb) {
    hydratedCache.set(key, serialized);
    blobUpdatedAtCache.set(key, now);
  }
  if (hasIdb) {
    void saveTavernKvBlob(key, serialized, now);
  }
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

    requestPersistentStorageQuota();
    const blobs = await listTavernKvBlobs();
    const blobMap = new Map(blobs.map((b) => [b.key, b]));
    const keysToProcess = new Set<string>([...LARGE_TAVERN_STORAGE_KEYS, ...blobMap.keys()]);
    // 一并自动迁移旧版 localStorage 中的滚动防误删自动备份，释放 5MB localStorage 空间
    if (typeof localStorage !== 'undefined') {
      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && k.startsWith('ycy_tavern_auto_backups_')) keysToProcess.add(k);
        }
      } catch {}
    }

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
