const hasUnsafeBaseUrlChars = (raw: string): boolean => /[\u0000-\u001f\u007f\\?#]/.test(raw);

const canonicalBaseUrl = (url: URL): string => `${url.origin}${url.pathname.replace(/\/+$/, '')}`;

export const parseApiBaseUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const raw = value.trim().replace(/\/+$/, '');
  if (!raw || raw.length > 2048 || hasUnsafeBaseUrlChars(raw)) return null;
  try {
    const url = new URL(raw);
    const isLocalHttp = url.protocol === 'http:'
      && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase());
    if ((url.protocol !== 'https:' && !isLocalHttp) || url.username || url.password || url.search || url.hash) {
      return null;
    }
    return canonicalBaseUrl(url);
  } catch {
    return null;
  }
};

/** 自定义模型接口允许任意主机的 http 或 https。不用于更新下载、生图或硬件地址。 */
export const parseCustomModelApiBaseUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const raw = value.trim().replace(/\/+$/, '');
  if (!raw || raw.length > 2048 || hasUnsafeBaseUrlChars(raw)) return null;
  try {
    const url = new URL(raw);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname || url.username || url.password || url.search || url.hash) {
      return null;
    }
    return canonicalBaseUrl(url);
  } catch {
    return null;
  }
};

export const buildCustomModelChatUrl = (value: unknown): string | null => {
  const raw = parseCustomModelApiBaseUrl(value);
  if (!raw) return null;
  return /\/chat\/completions$/i.test(raw) ? raw : `${raw}/chat/completions`;
};

const isPrivateIpv4Host = (hostname: string): boolean => {
  const parts = hostname.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 0
    || parts[0] === 10
    || parts[0] === 127
    || (parts[0] === 169 && parts[1] === 254)
    || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    || (parts[0] === 192 && parts[1] === 168)
    || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127)
    || (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19))
    || parts[0] >= 224;
};

const isPrivateIpv6Host = (hostname: string): boolean => {
  const clean = hostname.split('%')[0];
  if (clean === '::1' || clean === '::' || clean === '0:0:0:0:0:0:0:1' || clean === '0:0:0:0:0:0:0:0') return true;
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(clean)) return true;
  if (/^fe[89ab][0-9a-f]:/i.test(clean)) return true;
  const v4MappedDotted = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(clean);
  if (v4MappedDotted) return isPrivateIpv4Host(v4MappedDotted[1]);
  const v4MappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(clean);
  if (v4MappedHex) {
    const hi = Number.parseInt(v4MappedHex[1], 16);
    const lo = Number.parseInt(v4MappedHex[2], 16);
    return isPrivateIpv4Host(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
  }
  return false;
};

export const isPrivateNetworkHost = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  const hostname = value.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  if (hostname.includes(':')) return isPrivateIpv6Host(hostname);
  if (isPrivateIpv4Host(hostname)) return true;
  return hostname.endsWith('.local') || hostname.endsWith('.lan') || hostname.endsWith('.internal') || !hostname.includes('.');
};

// Local model servers commonly use plain HTTP on a private LAN. Keep that
// exception separate so cloud API credentials can never be sent to HTTP hosts.
export const parseLocalNetworkApiBaseUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const raw = value.trim().replace(/\/+$/, '');
  if (!raw || raw.length > 2048 || hasUnsafeBaseUrlChars(raw)) return null;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol)
      || !isPrivateNetworkHost(url.hostname)
      || url.username
      || url.password
      || url.search
      || url.hash) {
      return null;
    }
    return canonicalBaseUrl(url);
  } catch {
    return null;
  }
};

export const isSiliconFlowApiBaseUrl = (value: unknown): boolean => {
  const parsed = parseApiBaseUrl(value);
  if (!parsed) return false;
  return new URL(parsed).hostname.toLowerCase() === 'api.siliconflow.cn';
};

export const isVolcengineArkApiBaseUrl = (value: unknown): boolean => {
  const parsed = parseApiBaseUrl(value);
  return Boolean(parsed && new URL(parsed).hostname.toLowerCase() === 'ark.cn-beijing.volces.com');
};

export const VOLCENGINE_ARK_PLAN_BASE_URL = 'https://ark.cn-beijing.volces.com/api/plan/v3';
export const VOLCENGINE_ARK_LEGACY_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

export const isVolcengineArkPlanApiBaseUrl = (value: unknown): boolean => {
  const parsed = parseApiBaseUrl(value);
  if (!parsed) return false;
  const url = new URL(parsed);
  return url.hostname.toLowerCase() === 'ark.cn-beijing.volces.com'
    && (url.pathname === '/api/plan/v3' || url.pathname.startsWith('/api/plan/v3/'));
};

export const isVolcengineArkLegacyApiBaseUrl = (value: unknown): boolean => {
  const parsed = parseApiBaseUrl(value);
  if (!parsed) return false;
  const url = new URL(parsed);
  return url.hostname.toLowerCase() === 'ark.cn-beijing.volces.com'
    && (url.pathname === '/api/v3' || url.pathname.startsWith('/api/v3/'));
};

export const isLocalApiBaseUrl = (value: unknown): boolean => {
  const parsed = parseApiBaseUrl(value);
  if (!parsed) return false;
  return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(parsed).hostname.toLowerCase());
};
