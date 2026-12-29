const TAVERN_CHAT_DATABASE = 'ycy_tavern_chat_repository';
const TAVERN_CHAT_DATABASE_VERSION = 4;
const TAVERN_SESSION_STORE = 'sessions';
const TAVERN_ARCHIVE_STORE = 'archives';
const TAVERN_BRANCH_STORE = 'branchLibraries';
const TAVERN_KV_BLOB_STORE = 'kvBlobs';

export interface TavernKvBlobRecord {
  key: string;
  value: string;
  updatedAt: number;
  byteSize: number;
}

export interface TavernStorageStats {
  localStorageBytes: number;
  localStorageKeys: number;
  indexedDbBytes: number;
  sessionCount: number;
  archiveCount: number;
  branchCount: number;
  blobCount: number;
  blobs: Array<{ key: string; bytes: number; updatedAt: number }>;
}

export interface TavernBranchRecord {
  cardId: string;
  library: unknown;
  revision: number;
  byteSize?: number;
}

export interface TavernSessionRecord {
  cardId: string;
  messages: unknown[];
  updatedAt: number;
  version: 1;
  byteSize?: number;
}

export interface TavernArchiveRecord {
  cardId: string;
  archives: unknown[];
  updatedAt: number;
  version: 1;
  byteSize?: number;
}

let databasePromise: Promise<IDBDatabase | null> | null = null;
let databaseIndexedDbRef: IDBFactory | null = null;
let lastOpenSyncFailed = false;
const sessionWriteQueues = new Map<string, Promise<boolean>>();
const archiveWriteQueues = new Map<string, Promise<boolean>>();
const branchWriteQueues = new Map<string, Promise<boolean>>();
const kvBlobWriteQueues = new Map<string, Promise<boolean>>();

const openTavernChatDatabase = (): Promise<IDBDatabase | null> => {
  const currentIdb = typeof indexedDB !== 'undefined' ? indexedDB : null;
  if (databasePromise && databaseIndexedDbRef === currentIdb) return databasePromise;
  databasePromise = null;
  databaseIndexedDbRef = currentIdb;
  lastOpenSyncFailed = false;
  databasePromise = new Promise((resolve) => {
    if (!currentIdb) {
      lastOpenSyncFailed = true;
      resolve(null);
      return;
    }
    try {
      const request = currentIdb.open(TAVERN_CHAT_DATABASE, TAVERN_CHAT_DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(TAVERN_SESSION_STORE)) {
          database.createObjectStore(TAVERN_SESSION_STORE, { keyPath: 'cardId' });
        }
        if (!database.objectStoreNames.contains(TAVERN_ARCHIVE_STORE)) {
          database.createObjectStore(TAVERN_ARCHIVE_STORE, { keyPath: 'cardId' });
        }
        if (!database.objectStoreNames.contains(TAVERN_BRANCH_STORE)) {
          database.createObjectStore(TAVERN_BRANCH_STORE, { keyPath: 'cardId' });
        }
        if (!database.objectStoreNames.contains(TAVERN_KV_BLOB_STORE)) {
          database.createObjectStore(TAVERN_KV_BLOB_STORE, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); databasePromise = null; };
        db.onclose = () => { databasePromise = null; };
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      lastOpenSyncFailed = true;
      resolve(null);
    }
  });
  const opening = databasePromise;
  void opening.then((database) => { if (!database && databasePromise === opening) databasePromise = null; });
  return opening;
};

/** 同步探活 IndexedDB 是否可发起事务（若浏览器隐私模式/受限 WebView 同步抛错则立即返回 false） */
export const canInitiateTavernIdbWrite = (): boolean => {
  if (typeof indexedDB === 'undefined') return false;
  void openTavernChatDatabase();
  return !lastOpenSyncFailed;
};

const waitForSessionWrites = async (cardId: string) => {
  const pending = sessionWriteQueues.get(cardId);
  if (pending) await pending.catch(() => false);
};

export const exportTavernRepository = async (): Promise<{
  sessions: TavernSessionRecord[];
  archives: TavernArchiveRecord[];
  branchLibraries: TavernBranchRecord[];
  kvBlobs: TavernKvBlobRecord[];
}> => {
  await Promise.allSettled([
    ...sessionWriteQueues.values(),
    ...archiveWriteQueues.values(),
    ...branchWriteQueues.values(),
    ...kvBlobWriteQueues.values(),
  ]);
  const database = await openTavernChatDatabase();
  if (!database) throw new Error('聊天数据库暂不可用，请重试后再备份。');
  return new Promise((resolve, reject) => {
    const stores = [TAVERN_SESSION_STORE, TAVERN_ARCHIVE_STORE, TAVERN_BRANCH_STORE];
    const hasKvBlobs = database.objectStoreNames.contains(TAVERN_KV_BLOB_STORE);
    if (hasKvBlobs) stores.push(TAVERN_KV_BLOB_STORE);
    const tx = database.transaction(stores, 'readonly');
    const sessions = tx.objectStore(TAVERN_SESSION_STORE).getAll();
    const archives = tx.objectStore(TAVERN_ARCHIVE_STORE).getAll();
    const branchLibraries = tx.objectStore(TAVERN_BRANCH_STORE).getAll();
    const kvBlobs = hasKvBlobs ? tx.objectStore(TAVERN_KV_BLOB_STORE).getAll() : null;
    tx.oncomplete = () => resolve({
      sessions: sessions.result,
      archives: archives.result,
      branchLibraries: branchLibraries.result,
      kvBlobs: kvBlobs ? kvBlobs.result : [],
    });
    tx.onerror = () => reject(tx.error || new Error('读取聊天数据库失败'));
    tx.onabort = () => reject(new Error('读取聊天数据库已取消'));
  });
};

const enqueueSessionWrite = (cardId: string, operation: () => Promise<boolean>): Promise<boolean> => {
  const previous = sessionWriteQueues.get(cardId) || Promise.resolve(true);
  const next = previous.catch(() => false).then(operation).catch(() => false);
  sessionWriteQueues.set(cardId, next);
  void next.finally(() => {
    if (sessionWriteQueues.get(cardId) === next) sessionWriteQueues.delete(cardId);
  });
  return next;
};

const enqueueBranchWrite = (cardId: string, operation: () => Promise<boolean>): Promise<boolean> => {
  const previous = branchWriteQueues.get(cardId) || Promise.resolve(true);
  const next = previous.catch(() => false).then(operation).catch(() => false);
  branchWriteQueues.set(cardId, next);
  void next.finally(() => {
    if (branchWriteQueues.get(cardId) === next) branchWriteQueues.delete(cardId);
  });
  return next;
};

export const loadTavernBranchRecord = async (cardId: string): Promise<TavernBranchRecord | null> => {
  await branchWriteQueues.get(cardId);
  const database = await openTavernChatDatabase();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(TAVERN_BRANCH_STORE, 'readonly');
      const request = tx.objectStore(TAVERN_BRANCH_STORE).get(cardId);
      tx.oncomplete = () => {
        const record = request.result;
        resolve(record?.cardId === cardId && Number.isSafeInteger(record.revision) ? record : null);
      };
      tx.onerror = tx.onabort = () => resolve(null);
    } catch { resolve(null); }
  });
};

export const saveTavernBranchRecord = (record: TavernBranchRecord): Promise<boolean> => enqueueBranchWrite(record.cardId, async () => {
  const database = await openTavernChatDatabase();
  if (!database) return false;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(TAVERN_BRANCH_STORE, 'readwrite');
      const store = tx.objectStore(TAVERN_BRANCH_STORE);
      const read = store.get(record.cardId);
      let applied = false;
      // A delayed write from another view must not replace a newer saved setting.
      read.onsuccess = () => {
        if (!read.result || !Number.isSafeInteger(read.result.revision) || read.result.revision <= record.revision) {
          const sizedRecord: TavernBranchRecord = {
            ...record,
            byteSize: Number.isFinite(Number(record.byteSize))
              ? Number(record.byteSize)
              : estimateSerializedBytes(record.library),
          };
          store.put(sizedRecord);
          applied = true;
        }
      };
      tx.oncomplete = () => resolve(applied);
      tx.onerror = tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
});

export const deleteTavernBranchRecord = (cardId: string): Promise<boolean> => enqueueBranchWrite(cardId, async () => {
  const database = await openTavernChatDatabase();
  if (!database) return false;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(TAVERN_BRANCH_STORE, 'readwrite');
      tx.objectStore(TAVERN_BRANCH_STORE).delete(cardId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
});

const writeSessionRecord = async (record: TavernSessionRecord): Promise<boolean> => {
  const database = await openTavernChatDatabase();
  if (!database) return false;
  return new Promise((resolve) => {
    try {
      let rejectedStale = false;
      const transaction = database.transaction(TAVERN_SESSION_STORE, 'readwrite');
      const store = transaction.objectStore(TAVERN_SESSION_STORE);
      // Wave 72 (ST 1.20.2 #6573): 事务内检查单调 updatedAt，拒绝晚到的旧快照覆写 IDB 中已落盘的新对话
      const getReq = store.get(record.cardId);
      getReq.onsuccess = () => {
        const existing = getReq.result as Partial<TavernSessionRecord> | undefined;
        if (existing && Number.isFinite(Number(existing.updatedAt)) && Number(existing.updatedAt) > record.updatedAt) {
          rejectedStale = true;
          return;
        }
        store.put(record);
      };
      transaction.oncomplete = () => resolve(!rejectedStale);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
};

export const loadTavernSessionRecord = async (cardId: string): Promise<TavernSessionRecord | null> => {
  await waitForSessionWrites(cardId);
  const database = await openTavernChatDatabase();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(TAVERN_SESSION_STORE, 'readonly');
      const request = transaction.objectStore(TAVERN_SESSION_STORE).get(cardId);
      request.onsuccess = () => {
        const value = request.result as Partial<TavernSessionRecord> | undefined;
        if (!value || value.cardId !== cardId || !Array.isArray(value.messages)) {
          resolve(null);
          return;
        }
        resolve({
          cardId,
          messages: value.messages,
          updatedAt: Number.isFinite(Number(value.updatedAt)) ? Number(value.updatedAt) : 0,
          version: 1,
        });
      };
      request.onerror = () => resolve(null);
      transaction.onerror = () => resolve(null);
      transaction.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

export const saveTavernSessionRecord = (
  cardId: string,
  messages: unknown[],
  precomputedByteSize?: number,
  requestedAt = Date.now(),
): Promise<boolean> => enqueueSessionWrite(cardId, () => writeSessionRecord({
  cardId,
  messages,
  updatedAt: Number.isFinite(requestedAt) ? requestedAt : Date.now(),
  version: 1,
  byteSize: typeof precomputedByteSize === 'number' && Number.isFinite(precomputedByteSize) && precomputedByteSize >= 0
    ? Math.round(precomputedByteSize)
    : estimateSerializedBytes(messages),
}));

export const deleteTavernSessionRecord = (cardId: string): Promise<boolean> => enqueueSessionWrite(cardId, async () => {
  const database = await openTavernChatDatabase();
  if (!database) return false;
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(TAVERN_SESSION_STORE, 'readwrite');
      transaction.objectStore(TAVERN_SESSION_STORE).delete(cardId);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
});

const waitForArchiveWrites = async (cardId: string) => {
  const pending = archiveWriteQueues.get(cardId);
  if (pending) await pending.catch(() => false);
};

const enqueueArchiveWrite = (cardId: string, operation: () => Promise<boolean>): Promise<boolean> => {
  const previous = archiveWriteQueues.get(cardId) || Promise.resolve(true);
  const next = previous.catch(() => false).then(operation).catch(() => false);
  archiveWriteQueues.set(cardId, next);
  void next.finally(() => {
    if (archiveWriteQueues.get(cardId) === next) archiveWriteQueues.delete(cardId);
  });
  return next;
};

const writeArchiveRecord = async (record: TavernArchiveRecord): Promise<boolean> => {
  const database = await openTavernChatDatabase();
  if (!database) return false;
  return new Promise((resolve) => {
    try {
      let rejectedStale = false;
      const transaction = database.transaction(TAVERN_ARCHIVE_STORE, 'readwrite');
      const store = transaction.objectStore(TAVERN_ARCHIVE_STORE);
      // Wave 72 (ST 1.20.2 #6573): 存档库同步执行单调 updatedAt 守卫，避免延迟写回覆写较新存档
      const getReq = store.get(record.cardId);
      getReq.onsuccess = () => {
        const existing = getReq.result as Partial<TavernArchiveRecord> | undefined;
        if (existing && Number.isFinite(Number(existing.updatedAt)) && Number(existing.updatedAt) > record.updatedAt) {
          rejectedStale = true;
          return;
        }
        store.put(record);
      };
      transaction.oncomplete = () => resolve(!rejectedStale);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
};

export const loadTavernArchiveRecord = async (cardId: string): Promise<TavernArchiveRecord | null> => {
  await waitForArchiveWrites(cardId);
  const database = await openTavernChatDatabase();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(TAVERN_ARCHIVE_STORE, 'readonly');
      const request = transaction.objectStore(TAVERN_ARCHIVE_STORE).get(cardId);
      request.onsuccess = () => {
        const value = request.result as Partial<TavernArchiveRecord> | undefined;
        if (!value || value.cardId !== cardId || !Array.isArray(value.archives)) {
          resolve(null);
          return;
        }
        resolve({
          cardId,
          archives: value.archives,
          updatedAt: Number.isFinite(Number(value.updatedAt)) ? Number(value.updatedAt) : 0,
          version: 1,
        });
      };
      request.onerror = () => resolve(null);
      transaction.onerror = () => resolve(null);
      transaction.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

export const saveTavernArchiveRecord = (
  cardId: string,
  archives: unknown[],
  requestedAt = Date.now(),
): Promise<boolean> => enqueueArchiveWrite(cardId, () => writeArchiveRecord({
  cardId,
  archives,
  updatedAt: Number.isFinite(requestedAt) ? requestedAt : Date.now(),
  version: 1,
  byteSize: estimateSerializedBytes(archives),
}));

export const deleteTavernArchiveRecord = (cardId: string): Promise<boolean> => enqueueArchiveWrite(cardId, async () => {
  const database = await openTavernChatDatabase();
  if (!database) return false;
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(TAVERN_ARCHIVE_STORE, 'readwrite');
      transaction.objectStore(TAVERN_ARCHIVE_STORE).delete(cardId);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
});

const enqueueKvBlobWrite = (key: string, operation: () => Promise<boolean>): Promise<boolean> => {
  const previous = kvBlobWriteQueues.get(key) || Promise.resolve(true);
  const next = previous.catch(() => false).then(operation).catch(() => false);
  kvBlobWriteQueues.set(key, next);
  void next.finally(() => {
    if (kvBlobWriteQueues.get(key) === next) kvBlobWriteQueues.delete(key);
  });
  return next;
};

export const saveTavernKvBlob = (key: string, value: string, updatedAt = Date.now()): Promise<boolean> => {
  const safeKey = String(key || '').trim();
  if (!safeKey || safeKey.length > 256) return Promise.resolve(false);
  const byteSize = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(value).byteLength : value.length * 2;
  return enqueueKvBlobWrite(safeKey, async () => {
    const database = await openTavernChatDatabase();
    if (!database || !database.objectStoreNames.contains(TAVERN_KV_BLOB_STORE)) return false;
    return new Promise((resolve) => {
      try {
        const tx = database.transaction(TAVERN_KV_BLOB_STORE, 'readwrite');
        tx.objectStore(TAVERN_KV_BLOB_STORE).put({
          key: safeKey,
          value,
          updatedAt,
          byteSize,
        } satisfies TavernKvBlobRecord);
        tx.oncomplete = () => resolve(true);
        tx.onerror = tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  });
};

export const loadTavernKvBlob = async (key: string): Promise<TavernKvBlobRecord | null> => {
  const safeKey = String(key || '').trim();
  if (!safeKey || safeKey.length > 256) return null;
  await kvBlobWriteQueues.get(safeKey)?.catch(() => false);
  const database = await openTavernChatDatabase();
  if (!database || !database.objectStoreNames.contains(TAVERN_KV_BLOB_STORE)) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(TAVERN_KV_BLOB_STORE, 'readonly');
      const request = tx.objectStore(TAVERN_KV_BLOB_STORE).get(safeKey);
      tx.oncomplete = () => {
        const record = request.result as Partial<TavernKvBlobRecord> | undefined;
        if (!record || record.key !== safeKey || typeof record.value !== 'string') {
          resolve(null);
          return;
        }
        resolve({
          key: safeKey,
          value: record.value,
          updatedAt: Number.isFinite(Number(record.updatedAt)) ? Number(record.updatedAt) : 0,
          byteSize: Number.isFinite(Number(record.byteSize)) ? Number(record.byteSize) : record.value.length * 2,
        });
      };
      tx.onerror = tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

export const deleteTavernKvBlob = (key: string): Promise<boolean> => {
  const safeKey = String(key || '').trim();
  if (!safeKey || safeKey.length > 256) return Promise.resolve(false);
  return enqueueKvBlobWrite(safeKey, async () => {
    const database = await openTavernChatDatabase();
    if (!database || !database.objectStoreNames.contains(TAVERN_KV_BLOB_STORE)) return false;
    return new Promise((resolve) => {
      try {
        const tx = database.transaction(TAVERN_KV_BLOB_STORE, 'readwrite');
        tx.objectStore(TAVERN_KV_BLOB_STORE).delete(safeKey);
        tx.oncomplete = () => resolve(true);
        tx.onerror = tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  });
};

export type TavernRepositoryWrite =
  | { kind: 'session'; record: TavernSessionRecord }
  | { kind: 'archive'; record: TavernArchiveRecord }
  | { kind: 'branch'; record: TavernBranchRecord }
  | { kind: 'blob'; record: TavernKvBlobRecord };

/** Atomically publish records and reserve their ordinary per-key write queues. */
export const commitTavernRepositoryBatch = (
  entries: readonly TavernRepositoryWrite[], stillCurrent: () => boolean = () => true,
): Promise<boolean> => {
  if (!entries.length) return Promise.resolve(true);
  const targets = entries.map((entry) => entry.kind === 'blob'
    ? { name: TAVERN_KV_BLOB_STORE, queue: kvBlobWriteQueues, key: entry.record.key }
    : { name: entry.kind === 'session' ? TAVERN_SESSION_STORE : entry.kind === 'archive' ? TAVERN_ARCHIVE_STORE : TAVERN_BRANCH_STORE,
        queue: entry.kind === 'session' ? sessionWriteQueues : entry.kind === 'archive' ? archiveWriteQueues : branchWriteQueues,
        key: entry.record.cardId });
  const previous = targets.map(({ queue, key }) => queue.get(key));
  const task = Promise.allSettled(previous).then(async () => {
    const db = await openTavernChatDatabase();
    if (!db || !stillCurrent()) return false;
    return new Promise<boolean>((resolve) => {
      let tx: IDBTransaction | undefined;
      try {
        tx = db.transaction([...new Set(targets.map(({ name }) => name))], 'readwrite');
        tx.oncomplete = () => resolve(true);
        tx.onabort = () => resolve(false);
        const transaction = tx;
        for (const [i, entry] of entries.entries()) {
          const { name, key } = targets[i];
          const store = transaction.objectStore(name);
          const previousRecord = store.get(key);
          previousRecord.onsuccess = () => {
            const prior = previousRecord.result;
            if (!stillCurrent()
              || (entry.kind === 'branch' && prior?.revision > entry.record.revision)
              || (entry.kind !== 'branch' && prior?.updatedAt > entry.record.updatedAt)) {
              transaction.abort();
              return;
            }
            try { store.put(entry.record); }
            catch { transaction.abort(); }
          };
        }
      } catch {
        try { tx?.abort(); } catch {}
        resolve(false);
      }
    });
  }).catch(() => false);
  for (const { queue, key } of targets) queue.set(key, task);
  void task.then(() => {
    for (const { queue, key } of targets) if (queue.get(key) === task) queue.delete(key);
  });
  return task;
};

export const listTavernKvBlobs = async (): Promise<TavernKvBlobRecord[] | null> => {
  await Promise.all([...kvBlobWriteQueues.values()].map((p) => p.catch(() => false)));
  const database = await openTavernChatDatabase();
  if (!database || !database.objectStoreNames.contains(TAVERN_KV_BLOB_STORE)) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(TAVERN_KV_BLOB_STORE, 'readonly');
      const request = tx.objectStore(TAVERN_KV_BLOB_STORE).getAll();
      tx.oncomplete = () => {
        const rows = Array.isArray(request.result) ? request.result : [];
        resolve(rows
          .filter((r): r is TavernKvBlobRecord => Boolean(r && typeof r.key === 'string' && typeof r.value === 'string'))
          .map((r) => ({
            key: r.key,
            value: r.value,
            updatedAt: Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
            byteSize: Number.isFinite(Number(r.byteSize)) ? Number(r.byteSize) : r.value.length * 2,
          })));
      };
      tx.onerror = tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

const estimateSerializedBytes = (value: unknown): number => {
  try {
    const str = typeof value === 'string' ? value : JSON.stringify(value);
    return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(str).byteLength : str.length * 2;
  } catch {
    return 0;
  }
};

export const getTavernStorageStats = async (): Promise<TavernStorageStats> => {
  let localStorageBytes = 0;
  let localStorageKeys = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key) continue;
        const val = localStorage.getItem(key) || '';
        localStorageKeys += 1;
        localStorageBytes += (key.length + val.length) * 2;
      }
    } catch {}
  }

  let indexedDbBytes = 0;
  let sessionCount = 0;
  let archiveCount = 0;
  let branchCount = 0;
  let blobs: Array<{ key: string; bytes: number; updatedAt: number }> = [];
  try {
    const repo = await exportTavernRepository();
    sessionCount = repo.sessions.length;
    archiveCount = repo.archives.length;
    branchCount = repo.branchLibraries.length;
    for (const s of repo.sessions) {
      indexedDbBytes += Number.isFinite(Number(s.byteSize)) ? Number(s.byteSize) : estimateSerializedBytes(s.messages);
    }
    for (const a of repo.archives) {
      indexedDbBytes += Number.isFinite(Number(a.byteSize)) ? Number(a.byteSize) : estimateSerializedBytes(a.archives);
    }
    for (const b of repo.branchLibraries) {
      indexedDbBytes += Number.isFinite(Number(b.byteSize)) ? Number(b.byteSize) : estimateSerializedBytes(b.library);
    }
    blobs = repo.kvBlobs.map((blob) => {
      const bytes = blob.byteSize || estimateSerializedBytes(blob.value);
      indexedDbBytes += bytes;
      return { key: blob.key, bytes, updatedAt: blob.updatedAt };
    });
  } catch {}

  return {
    localStorageBytes,
    localStorageKeys,
    indexedDbBytes,
    sessionCount,
    archiveCount,
    branchCount,
    blobCount: blobs.length,
    blobs,
  };
};

export interface TavernRepositoryCardMetaSummary {
  totalIndexedDbBytes: number;
  sessions: Array<{ cardId: string; bytes: number; updatedAt: number }>;
  archives: Array<{ cardId: string; bytes: number; updatedAt: number }>;
  branchLibraries: Array<{ cardId: string; bytes: number }>;
  kvBlobs: Array<{ key: string; bytes: number; updatedAt: number }>;
}

export const listTavernRepositoryCardMeta = async (): Promise<TavernRepositoryCardMetaSummary> => {
  const empty: TavernRepositoryCardMetaSummary = {
    totalIndexedDbBytes: 0,
    sessions: [],
    archives: [],
    branchLibraries: [],
    kvBlobs: [],
  };
  try {
    const repo = await exportTavernRepository();
    let total = 0;
    const sessions = repo.sessions.map((s) => {
      const bytes = Number.isFinite(Number(s.byteSize)) ? Number(s.byteSize) : estimateSerializedBytes(s.messages);
      total += bytes;
      return { cardId: s.cardId, bytes, updatedAt: s.updatedAt };
    });
    const archives = repo.archives.map((a) => {
      const bytes = Number.isFinite(Number(a.byteSize)) ? Number(a.byteSize) : estimateSerializedBytes(a.archives);
      total += bytes;
      return { cardId: a.cardId, bytes, updatedAt: a.updatedAt };
    });
    const branchLibraries = repo.branchLibraries.map((b) => {
      const bytes = Number.isFinite(Number(b.byteSize)) ? Number(b.byteSize) : estimateSerializedBytes(b.library);
      total += bytes;
      return { cardId: b.cardId, bytes };
    });
    const kvBlobs = repo.kvBlobs.map((blob) => {
      const bytes = blob.byteSize || estimateSerializedBytes(blob.value);
      total += bytes;
      return { key: blob.key, bytes, updatedAt: blob.updatedAt };
    });
    return { totalIndexedDbBytes: total, sessions, archives, branchLibraries, kvBlobs };
  } catch {
    return empty;
  }
};
