/**
 * ST 1.19 `chats.js: converters` 风格的纯前端富文档文本提取器：
 * 支持 `.docx`（Word）、`.epub`（电子书）、`.html/.htm`（网页）、`.pdf`（便携文档）
 * 零后端依赖，提取后的纯文本可直接送入聊天附件或 Data Bank 知识库。
 */

export type RichDocumentKind = 'docx' | 'epub' | 'html' | 'pdf' | 'text';

export interface RichDocumentExtractResult {
  kind: RichDocumentKind;
  text: string;
  /** 提取元数据（如章节数、页数或降级提示） */
  meta?: string;
}

const RICH_DOC_EXT_MAP: Array<{ re: RegExp; kind: RichDocumentKind }> = [
  { re: /\.docx$/i, kind: 'docx' },
  { re: /\.epub$/i, kind: 'epub' },
  { re: /\.(?:html?|xhtml)$/i, kind: 'html' },
  { re: /\.pdf$/i, kind: 'pdf' },
];

export const detectRichDocumentKind = (file: { name?: string; type?: string }): RichDocumentKind => {
  const name = String(file.name || '').trim();
  const type = String(file.type || '').toLowerCase();
  for (const item of RICH_DOC_EXT_MAP) {
    if (item.re.test(name)) return item.kind;
  }
  if (type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (type === 'application/epub+zip') return 'epub';
  if (type === 'text/html' || type === 'application/xhtml+xml') return 'html';
  if (type === 'application/pdf') return 'pdf';
  return 'text';
};

export const isRichDocumentFile = (file: { name?: string; type?: string }): boolean =>
  detectRichDocumentKind(file) !== 'text';

export const decodeXmlEntities = (raw: string): string =>
  String(raw || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/gi, '&');

const normalizeExtractedWhitespace = (raw: string): string =>
  String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * 纯前端提取 HTML / XHTML 文本（剥离 script/style/svg/head，保留标题与段落换行）。
 */
export const extractTextFromHtmlString = (html: string): string => {
  const withoutNoise = String(html || '')
    .replace(/<!doctype[^>]*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\s*(script|style|noscript|template|svg|head)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '\n')
    .replace(/<\s*(?:br|hr)\b[^>]*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*(?:p|div|section|article|main|header|footer|aside|li|tr|h[1-6]|blockquote|pre|dt|dd)\s*>/gi, '\n\n')
    .replace(/<\s*\/\s*(?:td|th)\s*>/gi, '\t')
    .replace(/<[^>]+>/g, '');
  return normalizeExtractedWhitespace(decodeXmlEntities(withoutNoise));
};

/**
 * 纯前端提取 DOCX `word/document.xml` 文本（保留段落、换行与表格制表符）。
 */
export const extractTextFromDocxXml = (xml: string): string => {
  const withBreaks = String(xml || '')
    .replace(/<w:tab\b[^>]*\/>/gi, '\t')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/gi, '\n')
    .replace(/<\/w:tc>/gi, '\t')
    .replace(/<\/w:(?:p|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return normalizeExtractedWhitespace(decodeXmlEntities(withBreaks));
};

import { parseZipEntries } from './zipAndPngUtils';

const decodeUtf8Bytes = (bytes: Uint8Array): string => new TextDecoder('utf-8', { fatal: false }).decode(bytes);

export const extractTextFromDocxBuffer = async (buffer: ArrayBuffer): Promise<RichDocumentExtractResult> => {
  const entries = await parseZipEntries(buffer);
  const docBytes = entries.get('word/document.xml');
  if (!docBytes) {
    throw new Error('无效的 .docx 文件（未找到 word/document.xml）');
  }
  const xml = decodeUtf8Bytes(docBytes);
  const parts: string[] = [extractTextFromDocxXml(xml)];
  // 可选附带脚注/尾注中的设定文字
  const extraPaths = Array.from(entries.keys())
    .filter((p) => /^word\/(?:footnotes|endnotes)\.xml$/i.test(p))
    .sort();
  for (const path of extraPaths) {
    const extraBytes = entries.get(path);
    if (!extraBytes) continue;
    const extraText = extractTextFromDocxXml(decodeUtf8Bytes(extraBytes));
    if (extraText) parts.push(extraText);
  }
  const text = normalizeExtractedWhitespace(parts.filter(Boolean).join('\n\n'));
  if (!text) {
    throw new Error('该 .docx 文件未包含可提取的正文文字');
  }
  return { kind: 'docx', text, meta: 'Word DOCX' };
};

const resolveRelativeZipPath = (baseDir: string, href: string): string => {
  const cleanHref = decodeURIComponent(href.split('#')[0].split('?')[0]).replace(/\\/g, '/');
  if (!baseDir) return cleanHref.replace(/^\/+/, '');
  const stack = baseDir.split('/').filter(Boolean);
  for (const seg of cleanHref.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') stack.pop();
    else stack.push(seg);
  }
  return stack.join('/');
};

export const extractTextFromEpubBuffer = async (buffer: ArrayBuffer): Promise<RichDocumentExtractResult> => {
  const entries = await parseZipEntries(buffer);
  const chapterPaths: string[] = [];

  const containerBytes = entries.get('META-INF/container.xml');
  if (containerBytes) {
    const containerXml = decodeUtf8Bytes(containerBytes);
    const opfMatch = containerXml.match(/full-path=["']([^"']+)["']/i);
    const opfPath = opfMatch?.[1]?.trim();
    const opfBytes = opfPath ? entries.get(opfPath) : undefined;
    if (opfPath && opfBytes) {
      const opfXml = decodeUtf8Bytes(opfBytes);
      const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
      const idToHref = new Map<string, string>();
      const itemRe = /<item\b([^>]+)>/gi;
      let m: RegExpExecArray | null;
      while ((m = itemRe.exec(opfXml)) !== null) {
        const attrs = m[1];
        const id = attrs.match(/\bid=["']([^"']+)["']/i)?.[1];
        const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
        const mediaType = attrs.match(/\bmedia-type=["']([^"']+)["']/i)?.[1] || '';
        if (id && href && (/html|xhtml|xml/i.test(mediaType) || /\.(?:xhtml|html?)$/i.test(href))) {
          idToHref.set(id, resolveRelativeZipPath(opfDir, href));
        }
      }
      const itemrefRe = /<itemref\b[^>]*\bidref=["']([^"']+)["'][^>]*>/gi;
      while ((m = itemrefRe.exec(opfXml)) !== null) {
        const resolved = idToHref.get(m[1]);
        if (resolved && !chapterPaths.includes(resolved)) {
          chapterPaths.push(resolved);
        }
      }
    }
  }

  // 若未解析出 spine，退化为扫描全部 xhtml/html 章节文件
  if (chapterPaths.length === 0) {
    const fallback = Array.from(entries.keys())
      .filter((p) => /\.(?:xhtml|html?)$/i.test(p) && !/^__MACOSX\//i.test(p))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    chapterPaths.push(...fallback);
  }

  const sections: string[] = [];
  let charTotal = 0;
  const maxScanChars = 360_000;
  for (const path of chapterPaths) {
    const entryBytes = entries.get(path);
    if (!entryBytes) continue;
    const html = decodeUtf8Bytes(entryBytes);
    const clean = extractTextFromHtmlString(html);
    if (!clean) continue;
    sections.push(clean);
    charTotal += clean.length;
    if (charTotal >= maxScanChars) break;
  }

  const text = normalizeExtractedWhitespace(sections.join('\n\n'));
  if (!text) {
    throw new Error('该 .epub 文件未包含可提取的文本章节');
  }
  return { kind: 'epub', text, meta: `EPUB · ${sections.length} 章` };
};

const inflatePdfStream = async (bytes: Uint8Array): Promise<Uint8Array | null> => {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      const writePromise = writer.write(bytes as unknown as BufferSource).then(() => writer.close());
      const reader = ds.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      const MAX_INFLATED = 6_000_000;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          total += value.byteLength;
          if (total > MAX_INFLATED) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
      }
      await writePromise.catch(() => {});
      if (total > 0) {
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return merged;
      }
    } catch {
      // try next format
    }
  }
  return null;
};

const decodePdfLiteralString = (raw: string): string => {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n') { bytes.push(10); i += 1; continue; }
      if (next === 'r') { bytes.push(13); i += 1; continue; }
      if (next === 't') { bytes.push(9); i += 1; continue; }
      if (next === 'b') { bytes.push(8); i += 1; continue; }
      if (next === 'f') { bytes.push(12); i += 1; continue; }
      if (next === '(' || next === ')' || next === '\\') { bytes.push(next.charCodeAt(0)); i += 1; continue; }
      if (next === '\r' || next === '\n') {
        i += 1;
        if (next === '\r' && raw[i + 1] === '\n') i += 1;
        continue;
      }
      if (/[0-7]/.test(next)) {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || next;
        bytes.push(parseInt(oct, 8) & 0xff);
        i += oct.length;
        continue;
      }
    }
    bytes.push(raw.charCodeAt(i) & 0xff);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
  } catch {
    return String.fromCharCode(...bytes);
  }
};

const decodePdfHexString = (hexRaw: string): string => {
  const clean = hexRaw.replace(/\s+/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  // 常见 CID/UTF-16BE 无 BOM 双字节中文十六进制启发式
  if (bytes.length >= 2 && bytes.length % 2 === 0) {
    let cjkCount = 0;
    let utf16Out = '';
    for (let i = 0; i < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3000 && code <= 0x303f) || (code >= 0x20 && code <= 0x7e)) {
        if (code >= 0x4e00 && code <= 0x9fff) cjkCount += 1;
        utf16Out += String.fromCharCode(code);
      }
    }
    if (cjkCount > 0 && utf16Out.length >= bytes.length / 4) return utf16Out;
  }
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
};

const extractTextTokensFromPdfContentStream = (content: string): string => {
  const out: string[] = [];
  const btRe = /\bBT\b([\s\S]*?)\bET\b/g;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = btRe.exec(content)) !== null) {
    const block = blockMatch[1];
    const lineParts: string[] = [];
    // 提取括号字面量串 (...) Tj / TJ 与十六进制串 <...> Tj / TJ
    let i = 0;
    while (i < block.length) {
      const ch = block[i];
      if (ch === '(') {
        let depth = 1;
        let j = i + 1;
        while (j < block.length && depth > 0) {
          if (block[j] === '\\') {
            j += 2;
            continue;
          }
          if (block[j] === '(') depth += 1;
          else if (block[j] === ')') depth -= 1;
          j += 1;
        }
        const literal = block.slice(i + 1, Math.max(i + 1, j - 1));
        const decoded = decodePdfLiteralString(literal);
        if (decoded) lineParts.push(decoded);
        i = j;
        continue;
      }
      if (ch === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1);
        if (end > i + 1) {
          const hex = block.slice(i + 1, end);
          if (/^[0-9a-fA-F\s]+$/.test(hex)) {
            const decoded = decodePdfHexString(hex);
            if (decoded) lineParts.push(decoded);
          }
          i = end + 1;
          continue;
        }
      }
      i += 1;
    }
    const joined = lineParts.join('').replace(/\u0000/g, '').trim();
    if (joined) out.push(joined);
  }
  return out.join('\n');
};

/**
 * 纯前端轻量 PDF 文本流提取（支持未压缩与 FlateDecode 压缩流）。
 * 注：扫描版纯图片 PDF 或加密 PDF 会给出明确引导提示。
 */
export const extractTextFromPdfBuffer = async (buffer: ArrayBuffer): Promise<RichDocumentExtractResult> => {
  const bytes = new Uint8Array(buffer);
  const latin1 = new TextDecoder('latin1').decode(bytes);
  if (!latin1.includes('%PDF-')) {
    throw new Error('无效的 PDF 文件头');
  }
  if (/\/Encrypt\b/.test(latin1)) {
    throw new Error('该 PDF 已加密受保护，请先解除密码后再导入');
  }

  const pieces: string[] = [];
  // 先扫描未压缩的 BT...ET 块
  const direct = extractTextTokensFromPdfContentStream(latin1);
  if (direct) pieces.push(direct);

  // 再扫描 stream ... endstream 并对 FlateDecode 流解压提取
  const streamRe = /<<([\s\S]{0,600}?)>>\s*stream\r?\n/g;
  let m: RegExpExecArray | null;
  let inspectedStreams = 0;
  while ((m = streamRe.exec(latin1)) !== null && inspectedStreams < 180) {
    const dict = m[1];
    const startIdx = m.index + m[0].length;
    const endIdx = latin1.indexOf('endstream', startIdx);
    if (endIdx <= startIdx) break;
    inspectedStreams += 1;
    const isFlate = /\/FlateDecode\b/.test(dict);
    if (!isFlate) {
      streamRe.lastIndex = endIdx + 9;
      continue;
    }
    let sliceEnd = endIdx;
    while (sliceEnd > startIdx && (bytes[sliceEnd - 1] === 0x0a || bytes[sliceEnd - 1] === 0x0d)) {
      sliceEnd -= 1;
    }
    const inflated = await inflatePdfStream(bytes.subarray(startIdx, sliceEnd));
    if (inflated) {
      const contentStr = new TextDecoder('latin1').decode(inflated);
      if (contentStr.includes('BT') && contentStr.includes('ET')) {
        const extracted = extractTextTokensFromPdfContentStream(contentStr);
        if (extracted) pieces.push(extracted);
      }
    }
    streamRe.lastIndex = endIdx + 9;
  }

  const text = normalizeExtractedWhitespace(
    pieces
      .join('\n')
      // 过滤掉纯不可打印控制字符噪声
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ''),
  );

  if (text.length < 4) {
    throw new Error('未能从此 PDF 提取到可读文字（可能是扫描图片版或自定义字体映射 PDF，建议转存为 TXT / DOCX 后导入）');
  }
  return { kind: 'pdf', text, meta: 'PDF 文本提取' };
};

export const extractRichDocumentText = async (file: {
  name: string;
  type?: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
  text?: () => Promise<string>;
}): Promise<RichDocumentExtractResult> => {
  const kind = detectRichDocumentKind(file);
  if (kind === 'html') {
    const raw = typeof file.text === 'function'
      ? await file.text()
      : new TextDecoder('utf-8').decode(await file.arrayBuffer());
    const text = extractTextFromHtmlString(raw);
    if (!text) throw new Error('该 HTML 文件未包含可提取的正文文字');
    return { kind: 'html', text, meta: 'HTML 正文' };
  }
  if (kind === 'docx') {
    return extractTextFromDocxBuffer(await file.arrayBuffer());
  }
  if (kind === 'epub') {
    return extractTextFromEpubBuffer(await file.arrayBuffer());
  }
  if (kind === 'pdf') {
    return extractTextFromPdfBuffer(await file.arrayBuffer());
  }
  const raw = typeof file.text === 'function'
    ? await file.text()
    : new TextDecoder('utf-8').decode(await file.arrayBuffer());
  return { kind: 'text', text: normalizeExtractedWhitespace(raw) };
};
