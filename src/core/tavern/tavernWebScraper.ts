/**
 * 网页链接抓正文入 Data Bank（对标 SillyTavern `scrapers.js` + 移动端 CapacitorHttp CORS 穿透）
 *
 * 安全防护：
 * 1. 仅允许公网 `https://` URL，严禁凭据、控制字符、内网/回环/链路本地/IPv6-ULA/IPv4-mapped-IPv6/数字 IP 绕过；
 * 2. 重定向后再次复核最终 `response.url` 防止 DNS/302 SSRF；
 * 3. `credentials: 'omit'` + `referrerPolicy: 'no-referrer'` + 15 秒超时 + 2 MB 体积封顶；
 * 4. 正文抽取彻底剥离 `<script>`/`<style>`/`<iframe>`/`<svg>`/`<nav>`/`<footer>` 与 HTML 实体，只落盘纯文本。
 */

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { isPrivateNetworkHost } from '../apiBaseUrl';

export const MAX_WEB_SCRAPE_BYTES = 2 * 1024 * 1024;
export const MAX_WEB_SCRAPE_TEXT_CHARS = 120_000;
const WEB_SCRAPE_TIMEOUT_MS = 15_000;

const isObfuscatedNumericHost = (hostname: string): boolean => {
  const bare = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!bare) return true;
  if (bare === '0.0.0.0' || bare === '::' || bare === '0:0:0:0:0:0:0:0') return true;
  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (bare.startsWith('::ffff:') || bare.startsWith('0:0:0:0:0:ffff:')) return true;
  // Single integer / hex / octal IPv4 tricks e.g. 2130706433, 0x7f000001, 0177.0.0.1
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(bare)) return true;
  if (/^0\d+\./.test(bare) || /\.0\d+/.test(bare)) return true;
  return false;
};

/**
 * 校验公网安全 HTTPS URL（用于网页抓正文与角色卡 URL 导入共享 SSRF 防线）。
 */
export const validateSafePublicHttpsUrl = (rawUrl: string): URL => {
  if (typeof rawUrl !== 'string') throw new Error('请输入有效的 HTTPS 链接');
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    throw new Error('链接格式无效或包含非法字符');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('链接格式无效，请填写完整的 https:// 地址');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('为保障安全，仅支持 https:// 公网链接');
  }
  if (parsed.username || parsed.password) {
    throw new Error('链接不允许包含账号或密码凭据');
  }
  if (isPrivateNetworkHost(parsed.hostname) || isObfuscatedNumericHost(parsed.hostname)) {
    throw new Error('禁止访问内网、本机或局域网地址');
  }
  parsed.hash = '';
  return parsed;
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  copy: '©',
};

const decodeHtmlEntities = (text: string): string => text.replace(
  /&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z]{2,10});/g,
  (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? full;
  },
);

const fallbackTitleFromUrl = (sourceUrl?: string): string => {
  if (!sourceUrl) return '网页抓取资料';
  try {
    const parsed = new URL(sourceUrl);
    const tail = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '').trim();
    const cleanTail = tail.replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[-_]+/g, ' ').trim();
    return cleanTail ? `${cleanTail} · ${parsed.hostname}` : parsed.hostname;
  } catch {
    return '网页抓取资料';
  }
};

export interface ExtractedWebArticle {
  title: string;
  text: string;
  charCount: number;
  truncated?: boolean;
}

/**
 * 从 HTML 或纯文本中提取干净可读的正文与标题。
 */
export const extractReadableTextFromHtml = (
  rawHtml: string,
  sourceUrl?: string,
): ExtractedWebArticle => {
  const input = typeof rawHtml === 'string' ? rawHtml.replace(/^\uFEFF/, '') : '';
  if (!input.trim()) {
    return { title: fallbackTitleFromUrl(sourceUrl), text: '', charCount: 0 };
  }

  const looksLikeHtml = /<(?:!doctype|html|head|body|article|main|div|p|h1|h2|section|script)\b/i.test(input);
  if (!looksLikeHtml) {
    const plain = input.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const cleanPlain = plain.slice(0, MAX_WEB_SCRAPE_TEXT_CHARS);
    const firstHeading = cleanPlain.match(/^#\s+(.{1,80})/m)?.[1]?.trim();
    return {
      title: (firstHeading || fallbackTitleFromUrl(sourceUrl)).slice(0, 80),
      text: cleanPlain,
      charCount: cleanPlain.length,
      ...(plain.length > cleanPlain.length ? { truncated: true } : {}),
    };
  }

  // 提取标题（og:title > <title> > <h1> > URL fallback）
  const ogTitle = input.match(/<meta[^>]+(?:property|name)=["'](?:og:title|twitter:title)["'][^>]+content=["']([^"']{1,200})["']/i)?.[1]
    || input.match(/<meta[^>]+content=["']([^"']{1,200})["'][^>]+(?:property|name)=["'](?:og:title|twitter:title)["']/i)?.[1];
  const titleTag = input.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const h1Tag = input.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, '');
  const title = decodeHtmlEntities(String(ogTitle || titleTag || h1Tag || ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || fallbackTitleFromUrl(sourceUrl);

  // 优先定位主体内容容器（<article> / <main>），若过短则回退至 <body>
  const stripNoise = (fragment: string): string => fragment
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|iframe|canvas|form|nav|footer|header|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<(?:br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|section|article|main|li|tr|blockquote|pre|h[1-6]|dt|dd)>/gi, '\n\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ');

  const normalizeText = (raw: string): string => decodeHtmlEntities(raw)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const articleMatch = input.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1];
  const mainMatch = input.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  const bodyMatch = input.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || input;

  let text = '';
  if (articleMatch) {
    const candidate = normalizeText(stripNoise(articleMatch));
    if (candidate.length >= 160) text = candidate;
  }
  if (!text && mainMatch) {
    const candidate = normalizeText(stripNoise(mainMatch));
    if (candidate.length >= 160) text = candidate;
  }
  if (!text) {
    text = normalizeText(stripNoise(bodyMatch));
  }

  const trimmed = text.slice(0, MAX_WEB_SCRAPE_TEXT_CHARS);
  return {
    title,
    text: trimmed,
    charCount: trimmed.length,
    ...(text.length > trimmed.length ? { truncated: true } : {}),
  };
};

export const readResponseUtf8WithCap = async (response: Response, maxBytes: number): Promise<string> => {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`网页体积超过 ${Math.round(maxBytes / (1024 * 1024))} MB 安全上限`);
  }
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      throw new Error(`网页体积超过 ${Math.round(maxBytes / (1024 * 1024))} MB 安全上限`);
    }
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error(`网页体积超过 ${Math.round(maxBytes / (1024 * 1024))} MB 安全上限`);
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    reader.releaseLock();
  }
};

export interface SafeNativeHttpGetResult {
  status: number;
  finalUrl: string;
  headers: Record<string, string>;
  data: unknown;
}

/**
 * 安卓原生安全公网 HTTPS GET：
 * - 开启 `disableRedirects: true` 并手动逐跳校验 `Location`，彻底杜绝跳转内网 SSRF；
 * - 严格仅接受 200..299，拒绝未跳转 3xx；
 * - 响应前/后双重检查 `AbortSignal`，预检 `content-length` 防 OOM。
 */
export const capacitorSafePublicHttpsGet = async (options: {
  url: string;
  headers?: Record<string, string>;
  timeoutMs: number;
  maxBytes: number;
  responseType: 'text' | 'json' | 'arraybuffer' | 'blob';
  requireLengthPreflight?: boolean;
  signal?: AbortSignal;
}, http: Pick<typeof CapacitorHttp, 'request' | 'get'> = CapacitorHttp): Promise<SafeNativeHttpGetResult> => {
  let currentUrl = validateSafePublicHttpsUrl(options.url).href;
  const maxHops = 5;
  for (let hop = 0; hop <= maxHops; hop += 1) {
    if (options.signal?.aborted) throw new DOMException('已取消请求', 'AbortError');
    const request = {
      url: currentUrl,
      headers: options.requireLengthPreflight ? { ...(options.headers || {}), 'Accept-Encoding': 'identity' } : options.headers || {},
      connectTimeout: options.timeoutMs,
      readTimeout: options.timeoutMs,
      disableRedirects: true,
    };
    const checkAbort = () => {
      if (options.signal?.aborted) throw new DOMException('已取消请求', 'AbortError');
    };
    const inspect = (res: { url?: string; status: number; headers?: Record<string, string> }) => {
      checkAbort();
      const headers = Object.fromEntries(Object.entries(res.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v ?? '')]));
      if (res.url && validateSafePublicHttpsUrl(res.url).href !== currentUrl) {
        throw new Error('原生下载返回了未经预检的跳转地址');
      }
      let nextUrl: string | undefined;
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        if (!headers.location || hop >= maxHops) throw new Error('重定向缺少可验证地址或超过安全上限');
        nextUrl = validateSafePublicHttpsUrl(new URL(headers.location, currentUrl).href).href;
      } else if (res.status < 200 || res.status >= 300) {
        throw new Error(`目标地址返回 HTTP ${res.status}`);
      }
      return { headers, nextUrl };
    };
    const checkLength = (headers: Record<string, string>, required: boolean) => {
      const raw = headers['content-length']?.trim() || '';
      if (!/^\d+$/.test(raw)) {
        if (required) throw new Error('服务器未提供可验证的文件大小，请下载到本地后导入');
      } else if (Number(raw) > options.maxBytes) {
        throw new Error(`响应体积超过 ${Math.round(options.maxBytes / (1024 * 1024))} MB 安全上限`);
      }
    };
    if (options.requireLengthPreflight) {
      const head = inspect(await http.request({ ...request, method: 'HEAD', responseType: 'text' }));
      if (head.nextUrl) { currentUrl = head.nextUrl; continue; }
      if (head.headers['content-encoding'] && head.headers['content-encoding'].toLowerCase() !== 'identity') throw new Error('文件大小无法安全预检，请下载到本地后导入');
      checkLength(head.headers, true);
    }
    checkAbort();
    const res = await http.get({ ...request, responseType: options.responseType });
    const { headers: normalizedHeaders, nextUrl } = inspect(res);
    if (nextUrl) { currentUrl = nextUrl; continue; }
    checkLength(normalizedHeaders, false);
    const finalUrl = currentUrl;
    return {
      status: res.status,
      finalUrl,
      headers: normalizedHeaders,
      data: res.data,
    };
  }
  throw new Error('重定向次数超过安全上限');
};

/**
 * Web 端安全公网 HTTPS fetch：
 * - 开启 `redirect: 'manual'` 并逐跳校验 3xx `Location`（拒绝 `opaqueredirect` 与内网跳转 SSRF）；
 * - 强制 `credentials: 'omit'`、`referrerPolicy: 'no-referrer'`；
 * - Wave 68: 内置默认 15s 超时防慢站点/黑洞服务永久挂死，并与外部 `init.signal` 干净合并。
 */
export const fetchSafePublicHttpsWeb = async (
  rawUrl: string,
  init: Omit<RequestInit, 'redirect'> = {},
  maxRedirects = 4,
  timeoutMs = 15_000,
): Promise<{ response: Response; finalUrl: string }> => {
  let currentUrl = validateSafePublicHttpsUrl(rawUrl).href;
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('请求已取消', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const safeTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(60_000, Math.max(1_000, Math.round(timeoutMs))) : 15_000;
  const timer = setTimeout(() => controller.abort(), safeTimeout);
  try {
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const response = await fetch(currentUrl, {
        ...init,
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'manual',
      });
      if (response.type === 'opaqueredirect') {
        throw new Error('目标链接发生了不可校验的重定向，已拦截以防内网跳转');
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location || hop >= maxRedirects) {
          throw new Error('重定向缺少可验证地址或超过安全上限');
        }
        currentUrl = validateSafePublicHttpsUrl(new URL(location, currentUrl).href).href;
        continue;
      }
      if (response.url) {
        currentUrl = validateSafePublicHttpsUrl(response.url).href;
      }
      return { response, finalUrl: currentUrl };
    }
    throw new Error('重定向次数超过安全上限');
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
};

export interface FetchedWebPageForDataBank extends ExtractedWebArticle {
  finalUrl: string;
}

/**
 * 抓取公网 HTTPS 网页正文用于导入 Data Bank。
 * - 安卓 App 原生环境走 `CapacitorHttp.get` 自动绕过浏览器 CORS；
 * - 浏览器环境走 `fetch`，受目标站点 CORS 策略限制，失败时给出友好提示。
 */
export const fetchWebPageForDataBank = async (
  rawUrl: string,
  signal?: AbortSignal,
): Promise<FetchedWebPageForDataBank> => {
  const safeUrl = validateSafePublicHttpsUrl(rawUrl);

  let html = '';
  let finalUrl = safeUrl.href;

  if (typeof Capacitor !== 'undefined' && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform()) {
    const res = await capacitorSafePublicHttpsGet({
      url: safeUrl.href,
      headers: {
        Accept: 'text/html,text/plain,text/markdown,application/xhtml+xml;q=0.9,*/*;q=0.5',
      },
      timeoutMs: WEB_SCRAPE_TIMEOUT_MS,
      maxBytes: MAX_WEB_SCRAPE_BYTES,
      responseType: 'text',
      signal,
    });
    finalUrl = res.finalUrl;
    html = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    if (new TextEncoder().encode(html).byteLength > MAX_WEB_SCRAPE_BYTES) {
      throw new Error('网页体积超过 2 MB 安全上限');
    }
  } else {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener('abort', onAbort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, WEB_SCRAPE_TIMEOUT_MS);

    try {
      const { response, finalUrl: resolvedFinalUrl } = await fetchSafePublicHttpsWeb(safeUrl.href, {
        method: 'GET',
        mode: 'cors',
        headers: {
          Accept: 'text/html,text/plain,text/markdown,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
        signal: controller.signal,
      });
      finalUrl = resolvedFinalUrl;
      if (!response.ok) {
        throw new Error(`目标网页返回 HTTP ${response.status}`);
      }
      html = await readResponseUtf8WithCap(response, MAX_WEB_SCRAPE_BYTES);
    } catch (error) {
      if (controller.signal.aborted) {
        if (signal?.aborted) throw new DOMException('已取消抓取', 'AbortError');
        if (timedOut) throw new Error('抓取网页超时（15 秒），请检查网络或链接可用性');
      }
      const msg = error instanceof Error ? error.message : '';
      if (/failed to fetch|networkerror|load failed/i.test(msg)) {
        throw new Error('浏览器跨域拦截了该网页请求（CORS）。请在安卓 App 内抓取，或复制网页正文直接粘贴入库。');
      }
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  const extracted = extractReadableTextFromHtml(html, finalUrl);
  if (extracted.truncated) throw new Error(`网页正文超过 ${MAX_WEB_SCRAPE_TEXT_CHARS} 字符，未导入`);
  if (extracted.text.length < 20) {
    throw new Error('未能从该页面提取到有效正文（可能是纯动态渲染站点或需要登录）');
  }

  return {
    ...extracted,
    finalUrl,
  };
};
