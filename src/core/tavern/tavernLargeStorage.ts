import {
  canInitiateTavernIdbWrite,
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
  'ycy_tavern_st_regex_scripts_v1',
  'ycy_tavern_quick_replies_v1',
  'ycy_tavern_bg_library_v1',
  'ycy_tavern_costumes_v1',
  'ycy_tavern_custom_expressions_v1',
  'ycy_tavern_ai_matches',
  'ycy_match_favorites_v1',
  'ycy_match_custom_profiles_v1',
  'ycy_match_branches_v1',
  'ycy_match_moments_v1',
  'ycy_match_groups_v1',
  'ycy_match_letters_v1',
  'ycy_match_templates_v1',
  'ycy_match_daily_quests_v1',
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
      if (k.endsWith('__idb_ts')) continue;
      const isLargeKey = (LARGE_TAVERN_STORAGE_KEYS as readonly string[]).includes(k)
        || k.startsWith('ycy_tavern_auto_backups_');
      const isOffloadedSession = k.startsWith('ycy_tavern_chat_')
        && localStorage.getItem(`ycy_tavern_session_idb_${k.slice('ycy_tavern_chat_'.length)}`) === '1';
      if (!isLargeKey && !isOffloadedSession) continue;
      const val = localStorage.getItem(k);
      if (!val || val.length <= 20_000) continue;
      // 仅当该键的完全相同值已被确认持久化到 IndexedDB 时才清理 localStorage 镜像，绝不丢数据
      if (isOffloadedSession || confirmedIdbValues.get(k) === val) {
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
const confirmedIdbValues = new Map<string, string>();
const keyMutationEpoch = new Map<string, number>();
const parsedSnapshotCache = new Map<string, { raw: string | null; value: unknown }>();
const pendingWritePromises = new Map<string, Promise<{ persisted: boolean; offloadedToIdb: boolean }>>();
let hydratedCompleted = false;
let storageGeneration = 0;
let mutationSerial = 0;
let activeHydrationPromise: Promise<{ hydratedKeys: string[]; migratedKeys: string[] }> | null = null;

const tsKeyFor = (key: string) => `${key}__idb_ts`;
const bumpMutationEpoch = (key: string): number => {
  const next = ++mutationSerial;
  keyMutationEpoch.set(key, next);
  return next;
};

export const resetLargeTavernStorageCache = () => {
  storageGeneration++;
  hydratedCache.clear();
  lastMirroredLocalValue.clear();
  blobUpdatedAtCache.clear();
  confirmedIdbValues.clear();
  keyMutationEpoch.clear();
  parsedSnapshotCache.clear();
  pendingWritePromises.clear();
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
    // 若外部（如恢复备份或单元测试）直接覆盖了 localStorage，尊重最新外部写入并同步时间戳/IDB
    if (localRaw !== null && localRaw !== cached && localRaw !== lastMirroredLocalValue.get(key)) {
      const now = Date.now();
      const epoch = bumpMutationEpoch(key);
      hydratedCache.set(key, localRaw);
      lastMirroredLocalValue.set(key, localRaw);
      blobUpdatedAtCache.set(key, now);
      if (typeof localStorage !== 'undefined') {
        try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
      }
      if (typeof indexedDB !== 'undefined') {
        void saveTavernKvBlob(key, localRaw, now).then((ok) => {
          if (ok && keyMutationEpoch.get(key) === epoch) confirmedIdbValues.set(key, localRaw);
        }).catch(() => {});
      }
      return localRaw;
    }
    return cached;
  }

  return localRaw;
};

const cloneParsedSnapshot = <T>(value: T): T => {
  if (value === null || typeof value !== 'object') return value;
  try {
    if (typeof structuredClone === 'function') {
      return structuredClone(value);
    }
  } catch {}
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
};

/**
 * 基于原始序列化字符串引用一致性的热解析缓存：
 * 当大仓库原文未变时跳过重复 JSON.parse 与递归 schema 归一化，并返回防污染快照副本。
 */
export const readParsedLargeTavernValue = <T>(
  key: string,
  parser: (raw: string | null) => T,
): T => {
  const raw = readLargeTavernValue(key);
  const hit = parsedSnapshotCache.get(key);
  if (hit && hit.raw === raw) {
    return cloneParsedSnapshot(hit.value as T);
  }
  const parsed = parser(raw);
  parsedSnapshotCache.set(key, { raw, value: parsed });
  return cloneParsedSnapshot(parsed);
};

/**
 * 只读免深拷贝的热解析缓存：适用于自动补全、词条扫描、宏上下文等只读热路径，
 * 避免每轮按键/每条消息对数 MB 世界书执行 `structuredClone`。调用方禁止就地修改返回对象。
 */
export const readParsedLargeTavernValueReadonly = <T>(
  key: string,
  parser: (raw: string | null) => T,
): Readonly<T> => {
  const raw = readLargeTavernValue(key);
  const hit = parsedSnapshotCache.get(key);
  if (hit && hit.raw === raw) {
    return hit.value as Readonly<T>;
  }
  const parsed = parser(raw);
  parsedSnapshotCache.set(key, { raw, value: parsed });
  return parsed as Readonly<T>;
};

export const waitForLargeTavernWriteAsync = async (
  key: string,
): Promise<{ persisted: boolean; offloadedToIdb: boolean } | null> => {
  const pending = pendingWritePromises.get(key);
  if (!pending) return null;
  return pending;
};

const mirrorToLocalStorageSafely = (
  key: string,
  serialized: string,
  now: number,
  hasIdb = typeof indexedDB !== 'undefined',
  deferLocalEviction = false,
): { localSaved: boolean; offloadedToIdb: boolean } => {
  if (typeof localStorage === 'undefined') {
    return { localSaved: false, offloadedToIdb: hasIdb };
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
      // localStorage 触发 QuotaExceededError：先回收其他大键镜像，仅在 IDB 已确认或允许立删时释放本键占用
      reclaimLocalStorageMirrors();
      if (!deferLocalEviction) {
        lastMirroredLocalValue.delete(key);
        try { localStorage.removeItem(key); } catch {}
        try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
      } else {
        try {
          const existingLocal = localStorage.getItem(key);
          if (existingLocal !== null) lastMirroredLocalValue.set(key, existingLocal);
        } catch {}
      }
      return { localSaved: false, offloadedToIdb: true };
    }
  }
  if (!hasIdb) {
    try {
      localStorage.setItem(key, serialized);
      lastMirroredLocalValue.set(key, serialized);
      try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
      return { localSaved: true, offloadedToIdb: false };
    } catch {
      return { localSaved: false, offloadedToIdb: false };
    }
  }
  if (!deferLocalEviction) {
    lastMirroredLocalValue.delete(key);
    try { localStorage.removeItem(key); } catch {}
    try { localStorage.setItem(tsKeyFor(key), String(now)); } catch {}
  } else {
    try {
      const existingLocal = localStorage.getItem(key);
      if (existingLocal !== null) lastMirroredLocalValue.set(key, existingLocal);
    } catch {}
  }
  return { localSaved: false, offloadedToIdb: true };
};

const reconcileLocalMirrorFromIdb = (key: string, value: string, updatedAt: number) => {
  if (typeof localStorage === 'undefined') return;
  if (value.length <= LOCAL_STORAGE_MIRROR_MAX_CHARS) {
    try {
      localStorage.setItem(key, value);
      localStorage.setItem(tsKeyFor(key), String(updatedAt));
      lastMirroredLocalValue.set(key, value);
      return;
    } catch {
      // localStorage 配额满时删掉旧副本，避免下次 readLargeTavernValue 误回退到陈旧的 localStorage 数据
    }
  }
  lastMirroredLocalValue.delete(key);
  try {
    localStorage.removeItem(key);
    localStorage.setItem(tsKeyFor(key), String(updatedAt));
  } catch {}
};

export const writeLargeTavernValue = (
  key: string, serialized: string, options?: { requireLocalCommit?: boolean },
): {
  persisted: boolean;
  offloadedToIdb: boolean;
  completion: Promise<{ persisted: boolean; offloadedToIdb: boolean }>;
} => {
  const now = Math.max(Date.now(), getLargeTavernUpdatedAt(key) + 1);
  const hasIdb = canInitiateTavernIdbWrite();
  // Wave 54 + 55 + 56: 大体积写入或 <40KB 遇配额满时在 IDB 可用且非 requireLocalCommit 时直写 IDB，
  // 并在乐观暂存 hydratedCache 前将旧 localStorage 镜像记入 lastMirroredLocalValue，防止紧随的同步读误回退覆盖新值。
  const shouldBypassSyncLocalWrite = hasIdb && !options?.requireLocalCommit && serialized.length > LOCAL_STORAGE_MIRROR_MAX_CHARS;
  let localSaved = false;
  if (!shouldBypassSyncLocalWrite) {
    localSaved = mirrorToLocalStorageSafely(key, serialized, now, false).localSaved;
    if (!localSaved && hasIdb && !options?.requireLocalCommit) {
      reclaimLocalStorageMirrors();
      localSaved = mirrorToLocalStorageSafely(key, serialized, now, false).localSaved;
    }
  }
  // A rejected destructive transaction must not write its rejected snapshot to IDB later.
  if (options?.requireLocalCommit && !localSaved) {
    return { persisted: false, offloadedToIdb: false, completion: Promise.resolve({ persisted: false, offloadedToIdb: false }) };
  }
  const offloadingToIdb = !localSaved && hasIdb && !options?.requireLocalCommit;
  const epoch = bumpMutationEpoch(key);
  const hadPrevCached = hydratedCache.has(key);
  const prevCached = hydratedCache.get(key);
  const hadPrevTs = blobUpdatedAtCache.has(key);
  const prevTs = blobUpdatedAtCache.get(key);
  const hadPrevMirrored = lastMirroredLocalValue.has(key);
  const prevMirrored = lastMirroredLocalValue.get(key);
  if (localSaved || offloadingToIdb) {
    if (offloadingToIdb && typeof localStorage !== 'undefined') {
      try {
        const existingLocal = localStorage.getItem(key);
        if (existingLocal !== null) lastMirroredLocalValue.set(key, existingLocal);
      } catch {}
    }
    hydratedCache.set(key, serialized);
    blobUpdatedAtCache.set(key, now);
    parsedSnapshotCache.delete(key);
  }
  const completion = (hasIdb ? saveTavernKvBlob(key, serialized, now) : Promise.resolve(false)).then((idbSaved) => {
    if (keyMutationEpoch.get(key) === epoch) {
      if (idbSaved) {
        confirmedIdbValues.set(key, serialized);
        hydratedCache.set(key, serialized);
        blobUpdatedAtCache.set(key, now);
        if (!localSaved || serialized.length > LOCAL_STORAGE_MIRROR_MAX_CHARS) reconcileLocalMirrorFromIdb(key, serialized, now);
      } else if (!localSaved && offloadingToIdb) {
        // IDB 落盘失败且无 localStorage 副本：回滚乐观暂存，防止脏缓存滞留内存
        if (hadPrevCached && prevCached !== undefined) hydratedCache.set(key, prevCached);
        else hydratedCache.delete(key);
        if (hadPrevTs && prevTs !== undefined) blobUpdatedAtCache.set(key, prevTs);
        else blobUpdatedAtCache.delete(key);
        if (hadPrevMirrored && prevMirrored !== undefined) lastMirroredLocalValue.set(key, prevMirrored);
        else lastMirroredLocalValue.delete(key);
        parsedSnapshotCache.delete(key);
      }
      if (pendingWritePromises.get(key) === completion) {
        pendingWritePromises.delete(key);
      }
    }
    return { persisted: localSaved || idbSaved, offloadedToIdb: idbSaved && (!localSaved || serialized.length > LOCAL_STORAGE_MIRROR_MAX_CHARS) };
  });
  pendingWritePromises.set(key, completion);
  return { persisted: localSaved, offloadedToIdb: offloadingToIdb, completion };
};

/**
 * 异步可等待版本：确保数据真正落盘到 IndexedDB 后再返回，适合导入角色卡、保存群聊成员等关键写入。
 */
export const writeLargeTavernValueAsync = async (
  key: string,
  serialized: string,
): Promise<{ persisted: boolean; offloadedToIdb: boolean }> => {
  const now = Math.max(Date.now(), getLargeTavernUpdatedAt(key) + 1);
  const epoch = bumpMutationEpoch(key);
  const hasIdb = typeof indexedDB !== 'undefined';
  let idbSaved = false;
  if (hasIdb) {
    idbSaved = await saveTavernKvBlob(key, serialized, now);
  }
  if (keyMutationEpoch.get(key) !== epoch) {
    // 异步落盘期间已有更新的写/删操作，不再用旧快照覆写 localStorage 或内存缓存
    return { persisted: idbSaved, offloadedToIdb: idbSaved };
  }
  if (idbSaved) {
    confirmedIdbValues.set(key, serialized);
  }
  const { localSaved, offloadedToIdb } = mirrorToLocalStorageSafely(key, serialized, now, idbSaved);
  if (idbSaved || localSaved) {
    hydratedCache.set(key, serialized);
    blobUpdatedAtCache.set(key, now);
    parsedSnapshotCache.delete(key);
  }
  return {
    persisted: idbSaved || localSaved,
    offloadedToIdb: offloadedToIdb && idbSaved,
  };
};

export const readLargeTavernValueAsync = async (key: string): Promise<string | null> => {
  const epochBefore = keyMutationEpoch.get(key) || 0;
  const generation = storageGeneration;
  const syncVal = readLargeTavernValue(key);
  if (typeof indexedDB === 'undefined') return syncVal;
  const blob = await loadTavernKvBlob(key);
  if (storageGeneration !== generation || (keyMutationEpoch.get(key) || 0) !== epochBefore) {
    // 等待 IDB 期间发生了新的写/删，直接返回当前最新缓存
    return readLargeTavernValue(key);
  }
  if (!blob) return syncVal;
  const localTs = getLargeTavernUpdatedAt(key);
  if (!syncVal || blob.updatedAt >= localTs) {
    hydratedCache.set(key, blob.value);
    blobUpdatedAtCache.set(key, blob.updatedAt);
    confirmedIdbValues.set(key, blob.value);
    reconcileLocalMirrorFromIdb(key, blob.value, blob.updatedAt);
    return blob.value;
  }
  return syncVal;
};

export const removeLargeTavernValue = (key: string): void => {
  bumpMutationEpoch(key);
  hydratedCache.delete(key);
  parsedSnapshotCache.delete(key);
  lastMirroredLocalValue.delete(key);
  blobUpdatedAtCache.delete(key);
  confirmedIdbValues.delete(key);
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
 * 3. 若旧版 localStorage 残留超过 40K 字符的大数据且已安全存入 IndexedDB，主动释放 localStorage 空间防爆仓。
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
    const generation = storageGeneration;
    const initialEpochs = new Map(keyMutationEpoch);
    const blobs = await listTavernKvBlobs();
    if (blobs === null || storageGeneration !== generation) {
      // IndexedDB 暂不可用或事务失败时绝不能标记 hydratedCompleted=true，防止空列表覆写离线大数据
      return { hydratedKeys, migratedKeys };
    }
    const blobMap = new Map(blobs.map((b) => [b.key, b]));
    const keysToProcess = new Set<string>([...LARGE_TAVERN_STORAGE_KEYS, ...blobMap.keys()]);
    // 一并自动迁移旧版 localStorage 中的滚动防误删自动备份（排除 __idb_ts 元数据键），释放 5MB localStorage 空间
    if (typeof localStorage !== 'undefined') {
      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && k.startsWith('ycy_tavern_auto_backups_') && !k.endsWith('__idb_ts')) {
            keysToProcess.add(k);
          }
        }
      } catch {}
    }

    for (const key of keysToProcess) {
      if (storageGeneration !== generation) return { hydratedKeys, migratedKeys };
      if (key.endsWith('__idb_ts')) continue;
      if ((keyMutationEpoch.get(key) || 0) !== (initialEpochs.get(key) || 0)) {
        // 水合期间有并发写/删，绝不用旧 IDB 快照回滚或复活已删键
        continue;
      }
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
      const effectiveLocalTs = Math.max(localTs, blobUpdatedAtCache.get(key) || 0);

      if (blob && blob.updatedAt >= effectiveLocalTs) {
        const prev = hydratedCache.get(key);
        hydratedCache.set(key, blob.value);
        blobUpdatedAtCache.set(key, blob.updatedAt);
        confirmedIdbValues.set(key, blob.value);
        reconcileLocalMirrorFromIdb(key, blob.value, blob.updatedAt);
        if (prev !== blob.value) hydratedKeys.push(key);
      } else if (localRaw && (!blob || effectiveLocalTs > blob.updatedAt)) {
        // 平滑迁移旧版 localStorage 大数据到 IndexedDB
        const now = effectiveLocalTs || Date.now();
        const preSaveEpoch = keyMutationEpoch.get(key) || 0;
        hydratedCache.set(key, localRaw);
        lastMirroredLocalValue.set(key, localRaw);
        blobUpdatedAtCache.set(key, now);
        const savedToIdb = await saveTavernKvBlob(key, localRaw, now);
        if (savedToIdb && (keyMutationEpoch.get(key) || 0) === preSaveEpoch) {
          confirmedIdbValues.set(key, localRaw);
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

    if (storageGeneration !== generation) return { hydratedKeys, migratedKeys };
    hydratedCompleted = true;

    if (hydratedKeys.length > 0 && typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, { detail: { keys: hydratedKeys } }));
      } catch {}
    }

    return { hydratedKeys, migratedKeys };
  };

  const pending = run().finally(() => {
    if (activeHydrationPromise === pending) activeHydrationPromise = null;
  });
  activeHydrationPromise = pending;
  return pending;
};

const IDB_TS_SUFFIX = '__idb_ts';

const dispatchLargeHydrated = (keys: string[]) => {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, { detail: { keys } }));
  } catch {}
};

/**
 * Wave 57: 跨标签页大对象缓存失效与重水合（监听 `localStorage` 的 `__idb_ts` 时间戳变化），
 * 防止另一标签页继续持有陈旧的 >40KB `hydratedCache` 并在后续编辑时静默覆盖新数据。
 */
export const handleCrossTabLargeStorageEvent = (e: Pick<StorageEvent, 'key' | 'newValue'>): Promise<boolean> => {
  const rawKey = e?.key;
  if (rawKey === null || rawKey === undefined) {
    // storage.clear()
    hydratedCache.clear();
    lastMirroredLocalValue.clear();
    blobUpdatedAtCache.clear();
    confirmedIdbValues.clear();
    parsedSnapshotCache.clear();
    dispatchLargeHydrated([]);
    return Promise.resolve(true);
  }
  if (!rawKey.endsWith(IDB_TS_SUFFIX)) return Promise.resolve(false);
  const baseKey = rawKey.slice(0, -IDB_TS_SUFFIX.length);
  if (!baseKey) return Promise.resolve(false);

  if (e.newValue === null) {
    hydratedCache.delete(baseKey);
    lastMirroredLocalValue.delete(baseKey);
    blobUpdatedAtCache.delete(baseKey);
    confirmedIdbValues.delete(baseKey);
    parsedSnapshotCache.delete(baseKey);
    dispatchLargeHydrated([baseKey]);
    return Promise.resolve(true);
  }

  const incomingTs = Number(e.newValue);
  const knownTs = blobUpdatedAtCache.get(baseKey) || 0;
  if (!Number.isFinite(incomingTs) || incomingTs <= knownTs) {
    return Promise.resolve(false);
  }

  const preEpoch = keyMutationEpoch.get(baseKey) || 0;
  return loadTavernKvBlob(baseKey).then((blob) => {
    if ((keyMutationEpoch.get(baseKey) || 0) !== preEpoch) return false;
    if (!blob) return false;
    const latestKnown = blobUpdatedAtCache.get(baseKey) || 0;
    if (blob.updatedAt < latestKnown && hydratedCache.get(baseKey) === blob.value) return false;
    hydratedCache.set(baseKey, blob.value);
    blobUpdatedAtCache.set(baseKey, Math.max(blob.updatedAt, incomingTs));
    confirmedIdbValues.set(baseKey, blob.value);
    parsedSnapshotCache.delete(baseKey);
    if (blob.value.length > LOCAL_STORAGE_MIRROR_MAX_CHARS) {
      lastMirroredLocalValue.delete(baseKey);
    } else {
      lastMirroredLocalValue.set(baseKey, blob.value);
    }
    dispatchLargeHydrated([baseKey]);
    return true;
  }).catch(() => false);
};

let crossTabListenerAttached = false;
const ensureCrossTabLargeStorageListener = () => {
  if (crossTabListenerAttached || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  crossTabListenerAttached = true;
  window.addEventListener('storage', (e) => {
    void handleCrossTabLargeStorageEvent(e);
  });
};
ensureCrossTabLargeStorageListener();
