/**
 * 角色卡 URL 一键导入（支持公网 HTTPS PNG V2/V3、JSON、.charx / .byaf / ZIP 角色卡直链）
 *
 * 安全防护：
 * 1. 复用 `validateSafePublicHttpsUrl` 严禁内网/本机/非 HTTPS/带凭据 URL，并复核重定向后最终 URL；
 * 2. 强制 20 秒超时与 15 MB 体积封顶，防 OOM 与慢连接拖死；
 * 3. 通过文件魔数（PNG / ZIP / JSON）自动识别格式，拒绝 HTML/SVG 误解析；
 * 4. 安卓原生环境走 `CapacitorHttp.get` 自动穿透 CORS，Web 端走 `fetch`（`credentials: 'omit'`）。
 */

import { Capacitor } from '@capacitor/core';
import { TavernCardParser } from './tavernCardParser';
import { hasZipCentralDirectory, MAX_PNG_CARD_BYTES } from './zipAndPngUtils';
import type { TavernCharacterCard } from './tavernTypes';
import { capacitorSafePublicHttpsGet, validateSafePublicHttpsUrl } from './tavernWebScraper';

export const MAX_CARD_URL_IMPORT_BYTES = 15 * 1024 * 1024;
const CARD_URL_IMPORT_TIMEOUT_MS = 20_000;

export type DetectedCardBinaryFormat = 'png' | 'webp' | 'zip' | 'json' | null;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const hasPrefix = (bytes: Uint8Array, prefix: readonly number[]): boolean => {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
};

/**
 * 通过文件魔数 + Content-Type 准确判断远端下载的角色卡容器格式。
 */
export const detectCardFormatFromBytes = (
  bytes: Uint8Array,
  contentType = '',
  url = '',
): DetectedCardBinaryFormat => {
  if (!bytes || bytes.length === 0) return null;
  if (hasPrefix(bytes, PNG_MAGIC)) return 'png';
  // WebP (RIFF....WEBP)
  if (
    bytes.length >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'webp';
  }
  // ZIP (PK\x03\x04) covers .charx / .byaf / .zip
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
    return 'zip';
  }
  // Skip optional UTF-8 BOM + ASCII whitespace to check JSON start
  let idx = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) idx = 3;
  while (idx < bytes.length && idx < 64 && (bytes[idx] === 0x20 || bytes[idx] === 0x09 || bytes[idx] === 0x0a || bytes[idx] === 0x0d)) {
    idx += 1;
  }
  const firstByte = bytes[idx];
  if (firstByte === 0x7b /* { */ || firstByte === 0x5b /* [ */) return 'json';
  const lowerCt = contentType.toLowerCase();
  if (lowerCt.includes('application/json') || /\.json(?:$|\?)/i.test(url)) return 'json';
  return null;
};

const base64ToUint8Array = (base64: string): Uint8Array => {
  const clean = base64.replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const binary = atob(clean);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }
  // Node test runtime fallback
  return new Uint8Array(Buffer.from(clean, 'base64'));
};

const readResponseBytesWithCap = async (response: Response, maxBytes: number, controller: AbortController): Promise<Uint8Array> => {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    controller.abort();
    throw new Error(`角色卡文件超过 ${Math.round(maxBytes / (1024 * 1024))} MB 安全上限`);
  }
  if (!response.body) throw new Error('当前环境无法按流安全读取角色卡，请下载文件后再导入');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        controller.abort();
        void reader.cancel().catch(() => undefined);
        throw new Error(`角色卡文件超过 ${Math.round(maxBytes / (1024 * 1024))} MB 安全上限`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
};

const fileNameFromUrl = (url: string, fallbackExt: string): string => {
  try {
    const tail = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '');
    if (tail && tail.length <= 120) return tail;
  } catch {}
  return `remote-card.${fallbackExt}`;
};

/**
 * 将已下载的字节流按魔数分派至对应角色卡解析器（PNG / CHARX / BYAF / ZIP / JSON）。
 */
const parseCardWithFormat = async (
  bytes: Uint8Array,
  options: { url?: string; contentType?: string } = {},
): Promise<{ card: TavernCharacterCard; format: NonNullable<DetectedCardBinaryFormat> }> => {
  if (bytes.byteLength > MAX_CARD_URL_IMPORT_BYTES) {
    throw new Error('角色卡文件超过 15 MB 安全上限');
  }
  const format = detectCardFormatFromBytes(bytes, options.contentType, options.url);
  if (!format) {
    const preview = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 160)).trim().toLowerCase();
    if (preview.startsWith('<!doctype') || preview.startsWith('<html') || preview.startsWith('<svg')) {
      throw new Error('该链接返回的是网页或 SVG，而非角色卡直链。请复制 PNG / JSON / CHARX 原文件直链地址。');
    }
    throw new Error('无法识别的角色卡格式：仅支持 PNG / WebP (V2/V3)、JSON、.charx 或 .byaf 直链');
  }

  if (format === 'json') {
    const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    const card = TavernCardParser.parseJsonCard(text);
    if (!card) throw new Error('JSON 解析失败：未检测到有效的 SillyTavern V2/V3 角色卡字段');
    return { card, format };
  }

  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  if (format === 'webp') {
    const card = await TavernCardParser.parseWebpCardFromBuffer(buf, fileNameFromUrl(options.url || '', 'webp'));
    if (!card) throw new Error('WebP 中未发现有效的 EXIF/XMP 角色卡元数据');
    return { card, format };
  }
  if (format === 'png') {
    if (bytes.byteLength <= MAX_PNG_CARD_BYTES) {
      const embeddedJson = await TavernCardParser.readEmbeddedCharacterJsonAsync(buf);
      if (embeddedJson) {
        const card = await TavernCardParser.parsePngCardFromBuffer(buf, fileNameFromUrl(options.url || '', 'png'), embeddedJson);
        if (card) return { card, format };
      }
    }
    if (!hasZipCentralDirectory(bytes)) {
      if (bytes.byteLength > MAX_PNG_CARD_BYTES) throw new Error('PNG 角色卡不能超过 10 MB');
      throw new Error('PNG 中未发现有效的 chara / ccv3 角色卡元数据（可能已被图床二次压缩剥离）');
    }
  }

  const charx = await TavernCardParser.parseCharxCard(buf);
  if (charx) return { card: charx, format: 'zip' };
  const byaf = await TavernCardParser.parseByafCard(buf);
  if (byaf) return { card: byaf, format: 'zip' };
  const bundle = await TavernCardParser.parseZipCardBundle(buf);
  if (bundle?.card) return { card: bundle.card, format: 'zip' };
  if (bundle?.cards?.[0]) return { card: bundle.cards[0], format: 'zip' };
  throw new Error('压缩包内未找到有效的 .charx / .byaf / PNG / JSON 角色卡');
};

export const parseCharacterCardFromBytes = async (
  bytes: Uint8Array, options: { url?: string; contentType?: string } = {},
): Promise<TavernCharacterCard> => (await parseCardWithFormat(bytes, options)).card;

export interface UrlCardImportResult {
  card: TavernCharacterCard;
  finalUrl: string;
  format: Exclude<DetectedCardBinaryFormat, null>;
  byteLength: number;
}

/**
 * 从公网 HTTPS 直链下载并解析角色卡。
 */
export const fetchCharacterCardFromUrl = async (
  rawUrl: string,
  signal?: AbortSignal,
): Promise<UrlCardImportResult> => {
  const safeUrl = validateSafePublicHttpsUrl(rawUrl);
  let finalUrl = safeUrl.href;
  let contentType = '';
  let bytes: Uint8Array;

  if (typeof Capacitor !== 'undefined' && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform()) {
    const res = await capacitorSafePublicHttpsGet({
      url: safeUrl.href,
      headers: {
        Accept: 'image/png,image/webp,application/json,application/zip,application/octet-stream,*/*;q=0.5',
      },
      timeoutMs: CARD_URL_IMPORT_TIMEOUT_MS,
      maxBytes: MAX_CARD_URL_IMPORT_BYTES,
      responseType: 'arraybuffer',
      requireLengthPreflight: true,
      signal,
    });
    finalUrl = res.finalUrl;
    contentType = res.headers['content-type'] || '';
    if (typeof res.data === 'string') {
      // 先校验长度再解码，防止大响应 OOM；同时兼容安卓对 UTF-8 BOM JSON 返回原始字符串的情况
      if (res.data.length > Math.ceil(MAX_CARD_URL_IMPORT_BYTES * 1.45)) {
        throw new Error('角色卡文件超过 15 MB 安全上限');
      }
      const trimmedStr = res.data.replace(/^\uFEFF/, '').trimStart();
      if (contentType.toLowerCase().includes('application/json') || trimmedStr.startsWith('{') || trimmedStr.startsWith('[')) {
        bytes = new TextEncoder().encode(trimmedStr);
        contentType = contentType || 'application/json';
      } else {
        try {
          bytes = base64ToUint8Array(res.data);
        } catch {
          bytes = new TextEncoder().encode(res.data);
        }
      }
    } else if (res.data instanceof ArrayBuffer) {
      bytes = new Uint8Array(res.data);
    } else if (ArrayBuffer.isView(res.data)) {
      bytes = new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength);
    } else if (res.data && typeof res.data === 'object') {
      bytes = new TextEncoder().encode(JSON.stringify(res.data));
      contentType = contentType || 'application/json';
    } else {
      throw new Error('远端未返回有效角色卡数据');
    }
    if (bytes.byteLength > MAX_CARD_URL_IMPORT_BYTES) {
      throw new Error('角色卡文件超过 15 MB 安全上限');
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
    }, CARD_URL_IMPORT_TIMEOUT_MS);

    try {
      let response: Response;
      for (let hop = 0; ; hop++) {
        response = await fetch(finalUrl, {
          method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
          redirect: 'manual',
          headers: { Accept: 'image/png,image/webp,application/json,application/zip,application/octet-stream,*/*;q=0.5' },
          signal: controller.signal,
        });
        if (response.type === 'opaqueredirect' || response.redirected) {
          controller.abort();
          throw new Error('浏览器无法验证重定向，请使用原文件直链');
        }
        if (response.url && validateSafePublicHttpsUrl(response.url).href !== finalUrl) {
          controller.abort();
          throw new Error('响应地址与已验证地址不一致');
        }
        if (![301, 302, 303, 307, 308].includes(response.status)) break;
        const location = response.headers.get('location');
        void response.body?.cancel().catch(() => undefined);
        if (!location || hop >= 5) throw new Error('重定向缺少可验证地址或超过安全上限');
        finalUrl = validateSafePublicHttpsUrl(new URL(location, finalUrl).href).href;
      }
      if (!response.ok) throw new Error(`下载角色卡失败（HTTP ${response.status}）`);
      contentType = response.headers.get('content-type') || '';
      bytes = await readResponseBytesWithCap(response, MAX_CARD_URL_IMPORT_BYTES, controller);
    } catch (error) {
      if (controller.signal.aborted) {
        if (signal?.aborted) throw new DOMException('已取消导入', 'AbortError');
        if (timedOut) throw new Error('下载角色卡超时（20 秒），请检查链接或网络');
      }
      const msg = error instanceof Error ? error.message : '';
      if (/failed to fetch|networkerror|load failed/i.test(msg)) {
        throw new Error('浏览器跨域拦截了该角色卡链接（CORS）。请在安卓 App 内一键导入，或下载到本地后导入文件。');
      }
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  if (signal?.aborted) throw new DOMException('已取消导入', 'AbortError');
  const { card, format } = await parseCardWithFormat(bytes, { url: finalUrl, contentType });
  return {
    card,
    finalUrl,
    format,
    byteLength: bytes.byteLength,
  };
};
