import {
  applyConnectionProfileToConfig,
  loadTavernConnectionProfiles,
  type TavernConnectionProfile,
} from './tavernConnectionProfiles';
import type { TavernModelConfig } from './tavernTypes';

export const MAX_API_KEY_POOL_SIZE = 20;

const poolRoundRobinIndex = new Map<string, number>();
const keyCooldownUntil = new Map<string, number>();

/**
 * 解析多 API Key 字符串（支持换行、英文/中文逗号、分号分隔），去重并限制上限。
 */
export const parseApiKeyPool = (rawKeyString?: string): string[] => {
  if (typeof rawKeyString !== 'string' || !rawKeyString.trim()) return [];
  const parts = rawKeyString
    .split(/[\r\n,，;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).slice(0, MAX_API_KEY_POOL_SIZE);
};

export const hasMultipleApiKeys = (rawKeyString?: string): boolean => parseApiKeyPool(rawKeyString).length > 1;

export const isRetryableKeyOrChannelError = (errorOrStatus: unknown): boolean => {
  if (typeof errorOrStatus === 'number') {
    return [401, 403, 408, 429, 500, 502, 503, 504, 529].includes(errorOrStatus);
  }
  if (!errorOrStatus) return false;
  const err = errorOrStatus as { name?: string; status?: number; message?: string; nonRetryable?: boolean };
  if (err.name === 'AbortError' || err.nonRetryable === true) return false;
  if (typeof err.status === 'number' && [401, 403, 408, 429, 500, 502, 503, 504, 529].includes(err.status)) {
    return true;
  }
  const msg = String(err.message || errorOrStatus || '').toLowerCase();
  if (/abort|cancel|取消|中断/.test(msg)) return false;
  return /\b(?:429|401|403|408|500|502|503|504|529)\b|rate\s*limit|too\s*many\s*requests|quota|overloaded|internal\s+server\s+error|temporarily\s+unavailable|timeout|timed\s*out|econnreset|network|fetch\s*failed|限流|超频|配额|超时|繁忙|不可用|超过\s*\d+\s*秒|网络请求未建立|网络连接/.test(msg);
};

const normalizeKeyCooldownPoolScope = (poolId: string): string => {
  const raw = String(poolId || '').trim();
  if (!raw) return 'default';
  // 去掉通道前缀（primary:/fallback:/aux:/summary:），保留协议/域名/provider，使主聊与后台任务共享同一把 Key 的限流冷却
  const withoutChannel = raw.replace(/^(?:primary|fallback|aux|summary|translate):/i, '');
  const urlMatch = withoutChannel.match(/^https?:\/\/[^/]+/i);
  if (urlMatch) return urlMatch[0].toLowerCase();
  return withoutChannel.split(':')[0].toLowerCase() || 'default';
};

const cooldownMapKey = (poolId: string, apiKey: string): string => `${normalizeKeyCooldownPoolScope(poolId)}::${apiKey}`;

export const parseRetryAfterMs = (headerValue: unknown, maxMs = 10_000): number | undefined => {
  if (typeof headerValue === 'number' && Number.isFinite(headerValue) && headerValue >= 0) {
    return Math.min(maxMs, Math.round(headerValue));
  }
  if (typeof headerValue !== 'string') return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.min(maxMs, Math.max(0, Math.round(Number(trimmed) * 1000)));
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.min(maxMs, Math.max(0, dateMs - Date.now()));
  }
  return undefined;
};

const sleepWithAbort = (ms: number, signal?: AbortSignal): Promise<void> => {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('请求已取消');
      abortErr.name = 'AbortError';
      reject(abortErr);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error('请求已取消');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
};

export const isTransientSingleKeyRetryError = (errorOrStatus: unknown): boolean => {
  if (!errorOrStatus) return false;
  const err = errorOrStatus as { name?: string; status?: number; message?: string; nonRetryable?: boolean; partialReply?: string };
  if (err.name === 'AbortError' || err.nonRetryable === true || Boolean(err.partialReply)) return false;
  if (typeof err.status === 'number') {
    if (err.status === 401 || err.status === 403 || err.status === 400 || err.status === 422) return false;
    return [408, 429, 500, 502, 503, 504, 529].includes(err.status);
  }
  const msg = String(err.message || errorOrStatus || '').toLowerCase();
  if (/\b(?:401|403|400|422)\b|abort|cancel|取消|中断|invalid.*key|unauthorized/.test(msg)) return false;
  return /\b(?:408|429|500|502|503|504|529)\b|rate\s*limit|too\s*many\s*requests|overloaded|internal\s+server\s+error|temporarily\s+unavailable|timeout|timed\s*out|econnreset|network|fetch\s*failed|限流|超频|超时|繁忙|不可用|超过\s*\d+\s*秒|网络请求未建立|网络连接/.test(msg);
};

export const markApiKeyPoolFailure = (poolId: string, apiKey: string, statusCode?: number, retryAfterMs?: number): void => {
  if (!apiKey) return;
  const baseCooldown = statusCode === 401 || statusCode === 403 ? 180_000 : 60_000;
  const cooldownMs = typeof retryAfterMs === 'number' && retryAfterMs > 0
    ? Math.max(retryAfterMs, Math.min(baseCooldown, 15_000))
    : baseCooldown;
  keyCooldownUntil.set(cooldownMapKey(poolId, apiKey), Date.now() + cooldownMs);
};

export const resetApiKeyPoolState = (): void => {
  poolRoundRobinIndex.clear();
  keyCooldownUntil.clear();
};

export interface ApiKeyPoolEntryStatus {
  index: number;
  masked: string;
  coolingDown: boolean;
  remainingSec: number;
}

export const maskApiKeyPreview = (key: string): string => {
  const clean = String(key || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
  return `${clean.slice(0, 5)}…${clean.slice(-4)}`;
};

export const inspectApiKeyPoolStatus = (
  poolId: string,
  rawKeyString?: string,
): ApiKeyPoolEntryStatus[] => {
  const keys = parseApiKeyPool(rawKeyString);
  const now = Date.now();
  return keys.map((key, index) => {
    const until = keyCooldownUntil.get(cooldownMapKey(poolId, key)) ?? 0;
    const remainingMs = Math.max(0, until - now);
    return {
      index,
      masked: maskApiKeyPreview(key),
      coolingDown: remainingMs > 0,
      remainingSec: Math.ceil(remainingMs / 1000),
    };
  });
};

/**
 * 按轮询从 Key 池中选取下一把可用 Key（自动跳过处于冷却期或本轮已失败的 Key）。
 */
export const pickNextApiKeyFromPool = (
  poolId: string,
  rawKeyString?: string,
  excludeKeys?: ReadonlySet<string>,
): { apiKey: string; index: number; total: number } => {
  const keys = parseApiKeyPool(rawKeyString);
  if (keys.length === 0) return { apiKey: '', index: 0, total: 0 };
  if (keys.length === 1) return { apiKey: keys[0], index: 0, total: 1 };

  const now = Date.now();
  const startIdx = (poolRoundRobinIndex.get(poolId) ?? 0) % keys.length;

  // 第一遍：跳过本轮已失败且跳过冷却期内的 Key
  for (let offset = 0; offset < keys.length; offset += 1) {
    const idx = (startIdx + offset) % keys.length;
    const candidate = keys[idx];
    if (excludeKeys?.has(candidate)) continue;
    const until = keyCooldownUntil.get(cooldownMapKey(poolId, candidate)) ?? 0;
    if (until <= now) {
      poolRoundRobinIndex.set(poolId, (idx + 1) % keys.length);
      return { apiKey: candidate, index: idx, total: keys.length };
    }
  }

  // 第二遍：所有未排除 Key 都在冷却中时，选冷却最早结束的一把
  let bestIdx = -1;
  let bestUntil = Infinity;
  for (let offset = 0; offset < keys.length; offset += 1) {
    const idx = (startIdx + offset) % keys.length;
    const candidate = keys[idx];
    if (excludeKeys?.has(candidate)) continue;
    const until = keyCooldownUntil.get(cooldownMapKey(poolId, candidate)) ?? 0;
    if (until < bestUntil) {
      bestUntil = until;
      bestIdx = idx;
    }
  }
  if (bestIdx >= 0) {
    poolRoundRobinIndex.set(poolId, (bestIdx + 1) % keys.length);
    return { apiKey: keys[bestIdx], index: bestIdx, total: keys.length };
  }
  return { apiKey: keys[startIdx], index: startIdx, total: keys.length };
};

export const resolveFallbackModelConfig = (
  primaryConfig: TavernModelConfig,
  profilesOverride?: readonly TavernConnectionProfile[],
): { config: TavernModelConfig; profileName: string } | null => {
  const fallbackId = primaryConfig.fallbackProfileId?.trim();
  if (!fallbackId) return null;
  if (primaryConfig.activeProfileId && primaryConfig.activeProfileId === fallbackId) return null;
  const profiles = profilesOverride ?? loadTavernConnectionProfiles();
  const matched = profiles.find((p) => p.id === fallbackId);
  if (!matched) return null;
  return {
    config: applyConnectionProfileToConfig(matched),
    profileName: matched.name,
  };
};

/**
 * 统一执行器：支持主力通道多 Key 自动轮询重试，全部失败后自动故障转移至备选兜底方案（Fallback Profile）。
 */
export const executeWithKeyPoolAndFallback = async <T>(params: {
  primaryConfig: TavernModelConfig;
  fallbackConfig?: { config: TavernModelConfig; profileName: string } | null;
  signal?: AbortSignal;
  onSwitchNotice?: (message: string) => void;
  /** Wave 52: 单 Key 遇到 429/502/503/529/网络波动时的退避重试次数（默认 2，测试可设为 0 或配 baseDelayMs=0） */
  singleKeyMaxRetries?: number;
  baseDelayMs?: number;
  run: (effectiveConfig: TavernModelConfig, attemptMeta: { channel: 'primary' | 'fallback'; keyIndex: number; keyTotal: number }) => Promise<T>;
}): Promise<T> => {
  const defaultSingleKeyRetries = params.fallbackConfig ? 0 : 2;
  const singleKeyRetries = Math.min(3, Math.max(0, Math.round(params.singleKeyMaxRetries ?? defaultSingleKeyRetries)));
  const baseDelayMs = typeof params.baseDelayMs === 'number' && Number.isFinite(params.baseDelayMs)
    ? Math.max(0, params.baseDelayMs)
    : 850;
  const runChannel = async (
    channelConfig: TavernModelConfig,
    channel: 'primary' | 'fallback',
  ): Promise<T> => {
    const poolId = `${channel}:${channelConfig.baseUrl || channelConfig.provider}:${channelConfig.model}`;
    const keys = parseApiKeyPool(channelConfig.apiKey);
    const isMultiKey = keys.length > 1;
    const maxAttempts = isMultiKey
      ? Math.max(1, Math.min(keys.length, 6))
      : 1 + singleKeyRetries;
    const triedKeys = new Set<string>();
    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (params.signal?.aborted) {
        const abortErr = new Error('请求已取消');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      const picked = keys.length > 0
        ? (isMultiKey
            ? pickNextApiKeyFromPool(poolId, channelConfig.apiKey, triedKeys)
            : { apiKey: keys[0], index: 0, total: 1 })
        : { apiKey: channelConfig.apiKey || '', index: 0, total: 1 };
      if (isMultiKey && picked.apiKey) triedKeys.add(picked.apiKey);

      const attemptConfig: TavernModelConfig = keys.length >= 1
        ? { ...channelConfig, apiKey: picked.apiKey }
        : channelConfig;

      try {
        return await params.run(attemptConfig, {
          channel,
          keyIndex: picked.index,
          keyTotal: picked.total,
        });
      } catch (err) {
        lastError = err;
        if (params.signal?.aborted) throw err;
        const canRetryThisChannel = isMultiKey
          ? isRetryableKeyOrChannelError(err)
          : isTransientSingleKeyRetryError(err);
        if (!canRetryThisChannel) {
          throw err;
        }
        const statusCode = typeof (err as any)?.status === 'number'
          ? (err as any).status
          : (() => {
              const m = String((err as any)?.message || '').match(/\((\d{3})\)/);
              return m ? Number(m[1]) : undefined;
            })();
        const retryAfterMs = parseRetryAfterMs((err as any)?.retryAfterMs);
        if (picked.apiKey) {
          markApiKeyPoolFailure(poolId, picked.apiKey, statusCode, retryAfterMs);
        }
        if (attempt + 1 < maxAttempts) {
          if (isMultiKey) {
            params.onSwitchNotice?.(`Key #${picked.index + 1}/${picked.total} 限流或异常，正在自动切换下一把 Key 重试…`);
            if (retryAfterMs && retryAfterMs <= 1500 && baseDelayMs > 0) {
              await sleepWithAbort(Math.min(retryAfterMs, 500), params.signal);
            }
          } else {
            const backoffMs = retryAfterMs !== undefined
              ? retryAfterMs
              : (baseDelayMs > 0 ? Math.min(8_000, Math.round(baseDelayMs * Math.pow(2, attempt) + Math.random() * 250)) : 0);
            params.onSwitchNotice?.(`接口限流或波动${statusCode ? ` (${statusCode})` : ''}，${backoffMs >= 1000 ? `${(backoffMs / 1000).toFixed(1)}s 后` : '即将'}自动重试 (${attempt + 1}/${singleKeyRetries})…`);
            await sleepWithAbort(backoffMs, params.signal);
          }
        }
      }
    }
    throw lastError;
  };

  try {
    return await runChannel(params.primaryConfig, 'primary');
  } catch (primaryErr) {
    if (params.signal?.aborted || !params.fallbackConfig || !isRetryableKeyOrChannelError(primaryErr)) {
      throw primaryErr;
    }
    if (params.fallbackConfig.config.provider === 'dzmm') {
      throw new Error('主力通道失败；当前不支持 DZMM 备选，请选择自定义模型方案');
    }
    params.onSwitchNotice?.(`主力通道故障，已自动切换备选兜底方案「${params.fallbackConfig.profileName}」继续生成…`);
    return runChannel(params.fallbackConfig.config, 'fallback');
  }
};
