import { parseCustomModelApiBaseUrl, parseLocalNetworkApiBaseUrl } from '../apiBaseUrl';
import { sanitizeApiKeyForHeader } from '../apiKeyPool';
import { parseApiKeyPool } from './tavernKeyPool';

export type TavernApiBalanceProvider = 'openrouter' | 'deepseek' | 'siliconflow' | 'moonshot';

export interface TavernBalanceEndpointSpec {
  provider: TavernApiBalanceProvider;
  label: string;
  endpoint: string;
  fallbackEndpoint?: string;
}

export interface TavernApiBalanceResult {
  ok: boolean;
  provider?: TavernApiBalanceProvider;
  providerLabel?: string;
  summary: string;
  remainingText?: string;
  usedText?: string;
  currency?: string;
  error?: string;
}

const redactKeyFromError = (message: string, apiKey: string): string => {
  let out = String(message || '查询失败');
  if (apiKey && apiKey.length >= 6) {
    out = out.split(apiKey).join('[REDACTED]');
  }
  return out.replace(/sk-[a-zA-Z0-9_-]{8,}/g, 'sk-***').slice(0, 220);
};

export const detectTavernBalanceProvider = (baseUrl: string): TavernBalanceEndpointSpec | null => {
  const normalized = parseCustomModelApiBaseUrl(baseUrl) || parseLocalNetworkApiBaseUrl(baseUrl);
  if (!normalized) return null;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (host === 'openrouter.ai' || host.endsWith('.openrouter.ai')) {
    return {
      provider: 'openrouter',
      label: 'OpenRouter',
      endpoint: 'https://openrouter.ai/api/v1/credits',
      fallbackEndpoint: 'https://openrouter.ai/api/v1/auth/key',
    };
  }
  if (host === 'api.deepseek.com' || host.endsWith('.deepseek.com')) {
    return {
      provider: 'deepseek',
      label: 'DeepSeek',
      endpoint: `${parsed.origin}/user/balance`,
    };
  }
  if (host === 'api.siliconflow.cn' || host === 'api.siliconflow.com' || host.endsWith('.siliconflow.cn') || host.endsWith('.siliconflow.com')) {
    return {
      provider: 'siliconflow',
      label: '硅基流动 SiliconFlow',
      endpoint: `${parsed.origin}/v1/user/info`,
    };
  }
  if (host === 'api.moonshot.cn' || host === 'api.moonshot.ai' || host.endsWith('.moonshot.cn') || host.endsWith('.moonshot.ai')) {
    return {
      provider: 'moonshot',
      label: 'Moonshot Kimi',
      endpoint: `${parsed.origin}/v1/users/me/balance`,
    };
  }
  return null;
};

const toFiniteBalanceNumber = (value: unknown): number => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return Number.NaN;
  return Number(value);
};

const fmtAmount = (value: unknown, digits = 4): string | null => {
  const n = toFiniteBalanceNumber(value);
  if (!Number.isFinite(n)) return null;
  return n
    .toFixed(Math.abs(n) >= 100 ? 2 : digits)
    .replace(/(\.\d*?[1-9])0+$/, '$1')
    .replace(/\.0+$/, '');
};

export const parseTavernBalancePayload = (
  provider: TavernApiBalanceProvider,
  label: string,
  payload: unknown,
): TavernApiBalanceResult => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, provider, providerLabel: label, summary: `${label} 返回格式无法解析`, error: '返回数据非 JSON 对象' };
  }
  const root = payload as Record<string, unknown>;
  const data = root.data && typeof root.data === 'object' && !Array.isArray(root.data)
    ? root.data as Record<string, unknown>
    : root;

  if (provider === 'openrouter') {
    // /api/v1/credits -> { data: { total_credits, total_usage } }
    const totalCredits = toFiniteBalanceNumber(data.total_credits);
    const totalUsage = toFiniteBalanceNumber(data.total_usage);
    if (Number.isFinite(totalCredits) && Number.isFinite(totalUsage)) {
      const rem = Math.max(0, totalCredits - totalUsage);
      const remStr = `$${fmtAmount(rem, 4) ?? '0'}`;
      const usedStr = `$${fmtAmount(totalUsage, 4) ?? '0'}`;
      return {
        ok: true,
        provider,
        providerLabel: label,
        currency: 'USD',
        remainingText: remStr,
        usedText: usedStr,
        summary: `OpenRouter 余额 ${remStr}（已用 ${usedStr} / 总额 $${fmtAmount(totalCredits, 2) ?? '0'}）`,
      };
    }
    // /api/v1/auth/key -> { data: { limit, limit_remaining, usage, is_free_tier } }
    const limitRem = toFiniteBalanceNumber(data.limit_remaining);
    const usage = toFiniteBalanceNumber(data.usage);
    if (Number.isFinite(limitRem)) {
      const remStr = `$${fmtAmount(limitRem, 4) ?? '0'}`;
      const usedStr = Number.isFinite(usage) ? `$${fmtAmount(usage, 4) ?? '0'}` : undefined;
      return {
        ok: true,
        provider,
        providerLabel: label,
        currency: 'USD',
        remainingText: remStr,
        usedText: usedStr,
        summary: `OpenRouter Key 剩余额度 ${remStr}${usedStr ? `（已用 ${usedStr}）` : ''}`,
      };
    }
    if (Number.isFinite(usage)) {
      const usedStr = `$${fmtAmount(usage, 4) ?? '0'}`;
      return {
        ok: true,
        provider,
        providerLabel: label,
        currency: 'USD',
        usedText: usedStr,
        summary: `OpenRouter Key 无限额模式（累计已用 ${usedStr}）`,
      };
    }
  }

  if (provider === 'deepseek') {
    // { is_available: true, balance_infos: [{ currency: "CNY", total_balance: "12.34", granted_balance: "...", topped_up_balance: "..." }] }
    const infos = Array.isArray(root.balance_infos) ? root.balance_infos : [];
    const parts: string[] = [];
    for (const item of infos) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const cur = typeof row.currency === 'string' && row.currency ? row.currency : 'CNY';
      const total = fmtAmount(row.total_balance, 2);
      if (total !== null) {
        parts.push(`${cur === 'CNY' ? '¥' : cur === 'USD' ? '$' : `${cur} `}${total}`);
      }
    }
    if (parts.length > 0) {
      const avail = root.is_available === false ? '（余额不足）' : '';
      return {
        ok: true,
        provider,
        providerLabel: label,
        remainingText: parts.join(' / '),
        summary: `DeepSeek 余额 ${parts.join(' / ')}${avail}`,
      };
    }
  }

  if (provider === 'siliconflow') {
    // { code: 20000, status: true, data: { balance: "12.34", chargeBalance: "10.00", totalBalance: "22.34" } }
    const total = fmtAmount(data.totalBalance ?? data.balance, 4);
    const charge = fmtAmount(data.chargeBalance, 4);
    if (total !== null) {
      const remStr = `¥${total}`;
      return {
        ok: true,
        provider,
        providerLabel: label,
        currency: 'CNY',
        remainingText: remStr,
        summary: `硅基流动总余额 ${remStr}${charge !== null ? `（充值余额 ¥${charge}）` : ''}`,
      };
    }
  }

  if (provider === 'moonshot') {
    // { data: { available_balance: 18.5, voucher_balance: 5, cash_balance: 13.5 } }
    const avail = fmtAmount(data.available_balance, 4);
    if (avail !== null) {
      const remStr = `¥${avail}`;
      return {
        ok: true,
        provider,
        providerLabel: label,
        currency: 'CNY',
        remainingText: remStr,
        summary: `Moonshot 可用余额 ${remStr}`,
      };
    }
  }

  return {
    ok: false,
    provider,
    providerLabel: label,
    summary: `${label} 未返回可识别的余额字段`,
    error: '未找到余额字段',
  };
};

export const queryTavernApiBalance = async (
  baseUrl: string,
  apiKeyRaw: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<TavernApiBalanceResult> => {
  const spec = detectTavernBalanceProvider(baseUrl);
  if (!spec) {
    return {
      ok: false,
      summary: '当前接口暂不支持自动查余额（已支持 OpenRouter / DeepSeek / 硅基流动 / Moonshot）',
      error: '不支持的余额查询域名',
    };
  }
  const key = sanitizeApiKeyForHeader(parseApiKeyPool(apiKeyRaw)[0] || String(apiKeyRaw || ''));
  if (!key) {
    return {
      ok: false,
      provider: spec.provider,
      providerLabel: spec.label,
      summary: `请先填写 ${spec.label} API Key 再查询余额`,
      error: '缺少 API Key',
    };
  }

  const fetchFn = options?.fetchImpl || globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return { ok: false, provider: spec.provider, providerLabel: spec.label, summary: '当前运行环境不支持 fetch', error: 'missing fetch' };
  }

  const timeoutMs = Math.min(15_000, Math.max(2_000, Math.round(options?.timeoutMs ?? 8_000)));
  const tryEndpoint = async (url: string): Promise<TavernApiBalanceResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(url, {
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          ok: false,
          provider: spec.provider,
          providerLabel: spec.label,
          summary: `${spec.label} 余额查询失败（HTTP ${res.status}）`,
          error: `HTTP ${res.status}`,
        };
      }
      const json: unknown = await res.json();
      return parseTavernBalancePayload(spec.provider, spec.label, json);
    } catch (err) {
      const rawMsg = err instanceof Error ? (err.name === 'AbortError' ? '请求超时' : err.message) : '网络异常';
      const safeMsg = redactKeyFromError(rawMsg, key);
      return {
        ok: false,
        provider: spec.provider,
        providerLabel: spec.label,
        summary: `${spec.label} 余额查询失败：${safeMsg}`,
        error: safeMsg,
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const primary = await tryEndpoint(spec.endpoint);
  if (primary.ok || !spec.fallbackEndpoint) return primary;
  const fallback = await tryEndpoint(spec.fallbackEndpoint);
  return fallback.ok ? fallback : primary;
};
