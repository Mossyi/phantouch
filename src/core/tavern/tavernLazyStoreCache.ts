/**
 * 高频酒馆模块 localStorage 内存索引缓存 (Wave 25 性能优化)
 *
 * 解决切换角色卡时同步反序列化 20+ 个工坊模块 JSON 带来的卡顿：
 * - 按 `Storage` 实例（WeakMap）隔离，天然兼容浏览器多标签与测试中的 mock localStorage；
 * - 命中时比对原始字符串引用/内容（raw === cached.raw），0 次多余 JSON.parse；
 * - 写入时直通更新缓存，保证读写绝对强一致。
 */

interface CachedEntry {
  raw: string | null;
  parsed: Record<string, unknown>;
}

const storageCacheMap = new WeakMap<Storage, Map<string, CachedEntry>>();

const getBucket = (storage: Storage): Map<string, CachedEntry> => {
  let bucket = storageCacheMap.get(storage);
  if (!bucket) {
    bucket = new Map<string, CachedEntry>();
    storageCacheMap.set(storage, bucket);
  }
  return bucket;
};

export const readCachedJsonRecord = <T extends Record<string, unknown> = Record<string, unknown>>(
  storageKey: string,
): T => {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return {} as T;
    const raw = localStorage.getItem(storageKey);
    const bucket = getBucket(localStorage);
    const existing = bucket.get(storageKey);
    if (existing && existing.raw === raw) {
      return { ...existing.parsed } as T;
    }
    if (!raw) {
      const empty: Record<string, unknown> = {};
      bucket.set(storageKey, { raw: null, parsed: empty });
      return {} as T;
    }
    const parsed = JSON.parse(raw);
    const safeObj: Record<string, unknown> = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
    bucket.set(storageKey, { raw, parsed: safeObj });
    return { ...safeObj } as T;
  } catch {
    return {} as T;
  }
};

export const writeCachedJsonRecord = (
  storageKey: string,
  record: Record<string, unknown>,
): void => {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    const serialized = JSON.stringify(record);
    localStorage.setItem(storageKey, serialized);
    getBucket(localStorage).set(storageKey, { raw: serialized, parsed: { ...record } });
  } catch {
    // ignore quota error
  }
};

export const invalidateCachedJsonRecord = (storageKey?: string): void => {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    const bucket = storageCacheMap.get(localStorage);
    if (!bucket) return;
    if (storageKey) bucket.delete(storageKey);
    else bucket.clear();
  } catch {
    // ignore
  }
};
