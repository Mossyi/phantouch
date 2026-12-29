/**
 * 零依赖安全 ZIP 解析器（支持 Stored + Deflate）与标准 PNG tEXt / iTXt 编解码器。
 * 用于 .charx (Character Card V3)、PNG iTXt 角色卡导入、标准 ST PNG 角色卡导出及 ST 插件 .zip 包导入。
 */

const MAX_ZIP_ENTRIES = 300;
const MAX_ZIP_ENTRY_BYTES = 10_000_000;
const MAX_ZIP_TOTAL_BYTES = 30_000_000;

const readUint16LE = (view: DataView, offset: number): number => view.getUint16(offset, true);
const readUint32LE = (view: DataView, offset: number): number => view.getUint32(offset, true);

const inflateBytes = async (compressed: Uint8Array, format: 'deflate-raw' | 'deflate', maxBytes: number): Promise<Uint8Array> => {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前环境不支持浏览器原生解压流（DecompressionStream）');
  }
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  const safeCopy = new Uint8Array(compressed.byteLength);
  safeCopy.set(compressed);
  let writeError: unknown = null;
  const writePromise = writer.write(safeCopy)
    .then(() => writer.close())
    .catch((err) => { writeError = err; });
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error('压缩文件解压后超出安全大小限制');
      }
      chunks.push(value);
    }
    await writePromise;
    if (writeError) throw writeError;
  } catch (error) {
    await writer.abort(error).catch(() => undefined);
    await writePromise;
    throw error;
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
};

const sanitizeZipPath = (rawName: string): string | null => {
  const normalized = rawName.replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!normalized || normalized.startsWith('/') || normalized.includes('..') || normalized.endsWith('/')) {
    return null;
  }
  return normalized.slice(0, 300);
};

/**
 * 对齐 SillyTavern `src/charx.js` 的 `findZipStart`：
 * 查找首个 ZIP Local File Header (`PK\x03\x04`) 偏移，兼容带 JPEG/PNG 封面头的 polyglot/SFX `.charx` 容器。
 */
export const findZipStartOffset = (bytes: Uint8Array): number => {
  for (let i = 0; i <= bytes.byteLength - 4; i += 1) {
    if (
      bytes[i] === 0x50
      && bytes[i + 1] === 0x4b
      && bytes[i + 2] === 0x03
      && bytes[i + 3] === 0x04
    ) {
      return i;
    }
  }
  return 0;
};

/** A bounded container hint; parseZipEntries still validates the actual directory. */
export const hasZipCentralDirectory = (bytes: Uint8Array): boolean => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = bytes.byteLength - 22; at >= Math.max(0, bytes.byteLength - 65_557); at--) {
    if (readUint32LE(view, at) !== 0x06054b50 || at + 22 + readUint16LE(view, at + 20) !== bytes.byteLength) continue;
    const size = readUint32LE(view, at + 12);
    const count = readUint16LE(view, at + 10);
    if (count > 0 && count <= MAX_ZIP_ENTRIES && size >= 46 && at >= size && readUint32LE(view, at - size) === 0x02014b50) return true;
  }
  return false;
};

export const parseZipEntries = async (buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> => {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.byteLength < 22) throw new Error('无效的 ZIP 压缩包');

  // 从末尾向前查找 End of Central Directory (0x06054b50)
  const searchStart = Math.max(0, bytes.byteLength - 65_557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= searchStart; i -= 1) {
    if (readUint32LE(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('无法定位 ZIP 中央目录（文件可能损坏）');

  const totalEntries = readUint16LE(view, eocdOffset + 10);
  const cdSize = readUint32LE(view, eocdOffset + 12);
  const rawCdOffset = readUint32LE(view, eocdOffset + 16);
  if (totalEntries > MAX_ZIP_ENTRIES) throw new Error(`ZIP 包含过多文件（上限 ${MAX_ZIP_ENTRIES} 个）`);

  // 兼容 polyglot/SFX .charx（前置 JPEG/PNG 后直接拼接标准 ZIP，导致内部偏移相对 PK\x03\x04 起点）
  let baseOffset = 0;
  let cdOffset = rawCdOffset;
  const cdValidAtZero = cdOffset + cdSize <= bytes.byteLength
    && (totalEntries === 0 || (cdOffset + 4 <= bytes.byteLength && readUint32LE(view, cdOffset) === 0x02014b50));
  if (!cdValidAtZero) {
    const zipStart = findZipStartOffset(bytes);
    if (
      zipStart > 0
      && zipStart + rawCdOffset + cdSize <= bytes.byteLength
      && (totalEntries === 0 || (zipStart + rawCdOffset + 4 <= bytes.byteLength && readUint32LE(view, zipStart + rawCdOffset) === 0x02014b50))
    ) {
      baseOffset = zipStart;
      cdOffset = zipStart + rawCdOffset;
    } else if (eocdOffset >= cdSize && (totalEntries === 0 || (eocdOffset - cdSize + 4 <= bytes.byteLength && readUint32LE(view, eocdOffset - cdSize) === 0x02014b50))) {
      const derivedBase = (eocdOffset - cdSize) - rawCdOffset;
      if (derivedBase >= 0) {
        baseOffset = derivedBase;
        cdOffset = eocdOffset - cdSize;
      }
    }
  }
  if (cdOffset + cdSize > bytes.byteLength) throw new Error('ZIP 中央目录越界');

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const result = new Map<string, Uint8Array>();
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries && cursor + 46 <= cdOffset + cdSize; i += 1) {
    if (readUint32LE(view, cursor) !== 0x02014b50) break;
    const method = readUint16LE(view, cursor + 10);
    const compressedSize = readUint32LE(view, cursor + 20);
    const uncompressedSize = readUint32LE(view, cursor + 24);
    const nameLen = readUint16LE(view, cursor + 28);
    const extraLen = readUint16LE(view, cursor + 30);
    const commentLen = readUint16LE(view, cursor + 32);
    const rawLocalHeaderOffset = readUint32LE(view, cursor + 42);
    const rawName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    const safePath = sanitizeZipPath(rawName);
    if (!safePath) continue;
    if (uncompressedSize > MAX_ZIP_ENTRY_BYTES || compressedSize > MAX_ZIP_ENTRY_BYTES) continue;
    const localHeaderOffset = baseOffset + rawLocalHeaderOffset;
    if (localHeaderOffset + 30 > bytes.byteLength) continue;
    if (readUint32LE(view, localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = readUint16LE(view, localHeaderOffset + 26);
    const localExtraLen = readUint16LE(view, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) continue;

    const slice = bytes.subarray(dataStart, dataEnd);
    let fileBytes: Uint8Array;
    if (method === 0) {
      fileBytes = new Uint8Array(slice);
    } else if (method === 8) {
      fileBytes = await inflateBytes(slice, 'deflate-raw', MAX_ZIP_ENTRY_BYTES);
    } else {
      continue;
    }

    totalUncompressed += fileBytes.byteLength;
    if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) {
      throw new Error('压缩包总解压体积超出安全上限（30 MB）');
    }
    result.set(safePath, fileBytes);
  }

  return result;
};

export const MAX_PNG_CARD_BYTES = 10 * 1024 * 1024;
const MAX_PNG_CARD_TEXT_BYTES = 8_000_000;
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export const isPngBytes = (bytes: Uint8Array): boolean => (
  bytes.byteLength >= 8 && PNG_SIGNATURE.every((b, idx) => bytes[idx] === b)
);

/**
 * 读取 PNG 中所有 `tEXt` 与 `iTXt`（含未压缩与 zlib 压缩）的 `chara` / `ccv3` 块。
 */
export const extractPngCardTextChunks = async (
  buffer: ArrayBuffer,
): Promise<Partial<Record<'chara' | 'ccv3', string>>> => {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (!isPngBytes(bytes)) return {};

  const latin1 = new TextDecoder('latin1');
  const utf8 = new TextDecoder('utf-8', { fatal: false });
  const found: Partial<Record<'chara' | 'ccv3', string>> = {};
  let offset = 8;

  while (offset + 12 <= bytes.byteLength) {
    const length = view.getUint32(offset, false);
    const type = latin1.decode(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.byteLength) break;

    if (type === 'tEXt' && length > 0 && length <= MAX_PNG_CARD_TEXT_BYTES) {
      const chunk = bytes.subarray(dataStart, dataEnd);
      const nul = chunk.indexOf(0);
      if (nul > 0) {
        const keyword = latin1.decode(chunk.subarray(0, nul)).toLowerCase();
        if (keyword === 'chara' || keyword === 'ccv3') {
          const payloadBytes = chunk.subarray(nul + 1);
          let firstNonWs = 0;
          while (firstNonWs < payloadBytes.length && (payloadBytes[firstNonWs] === 0x20 || payloadBytes[firstNonWs] === 0x09 || payloadBytes[firstNonWs] === 0x0a || payloadBytes[firstNonWs] === 0x0d)) {
            firstNonWs += 1;
          }
          // 原始未 Base64 的 UTF-8 JSON 直接按 UTF-8 解码，避免 Latin-1 造成中文乱码
          found[keyword] = payloadBytes[firstNonWs] === 0x7b
            ? utf8.decode(payloadBytes)
            : latin1.decode(payloadBytes);
        }
      }
    } else if (type === 'zTXt' && length > 0 && length <= MAX_PNG_CARD_TEXT_BYTES) {
      const chunk = bytes.subarray(dataStart, dataEnd);
      const nul = chunk.indexOf(0);
      if (nul > 0 && nul + 2 < chunk.length && chunk[nul + 1] === 0) {
        const keyword = latin1.decode(chunk.subarray(0, nul)).toLowerCase();
        if (keyword === 'chara' || keyword === 'ccv3') {
          try {
            const inflated = await inflateBytes(chunk.subarray(nul + 2), 'deflate', 8_000_000);
            found[keyword] = utf8.decode(inflated);
          } catch { /* ignore damaged zTXt */ }
        }
      }
    } else if (type === 'iTXt' && length > 0 && length <= MAX_PNG_CARD_TEXT_BYTES) {
      const chunk = bytes.subarray(dataStart, dataEnd);
      const nul1 = chunk.indexOf(0);
      if (nul1 > 0 && nul1 + 3 < chunk.length) {
        const keyword = latin1.decode(chunk.subarray(0, nul1)).toLowerCase();
        if (keyword === 'chara' || keyword === 'ccv3') {
          const compressionFlag = chunk[nul1 + 1];
          const nul2 = chunk.indexOf(0, nul1 + 3); // language tag end
          const nul3 = nul2 >= 0 ? chunk.indexOf(0, nul2 + 1) : -1; // translated keyword end
          if (nul3 >= 0) {
            const payloadBytes = chunk.subarray(nul3 + 1);
            if (compressionFlag === 1) {
              try {
                const inflated = await inflateBytes(payloadBytes, 'deflate', 8_000_000);
                found[keyword] = utf8.decode(inflated);
              } catch { /* ignore damaged compressed iTXt */ }
            } else {
              found[keyword] = utf8.decode(payloadBytes);
            }
          }
        }
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  return found;
};

// 标准 IEEE CRC32 表（用于生成合规 PNG tEXt 块）
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};

const encodeBase64Utf8 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
};

const createPngTextChunk = (keyword: string, base64Text: string): Uint8Array => {
  const typeBytes = new TextEncoder().encode('tEXt');
  const keyBytes = new TextEncoder().encode(keyword);
  const valBytes = new TextEncoder().encode(base64Text);
  const dataLen = keyBytes.length + 1 + valBytes.length;
  const chunk = new Uint8Array(12 + dataLen);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, dataLen, false);
  chunk.set(typeBytes, 4);
  chunk.set(keyBytes, 8);
  chunk[8 + keyBytes.length] = 0;
  chunk.set(valBytes, 9 + keyBytes.length);
  const checksum = crc32(chunk.subarray(4, 8 + dataLen));
  view.setUint32(8 + dataLen, checksum, false);
  return chunk;
};

/**
 * 将角色卡 V2 (`chara`) 与 V3 (`ccv3`) JSON 元数据写入标准 PNG 字节流，兼容 SillyTavern 直接导入。
 */
export const embedCardMetadataIntoPng = (
  pngBytes: Uint8Array,
  v2Json: Record<string, unknown>,
  v3Json: Record<string, unknown>,
): Uint8Array => {
  if (!isPngBytes(pngBytes)) {
    throw new Error('源图像不是有效的 PNG 文件');
  }
  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  const latin1 = new TextDecoder('latin1');
  const keptChunks: Uint8Array[] = [pngBytes.subarray(0, 8)];
  let iendChunk: Uint8Array | null = null;
  let offset = 8;

  while (offset + 12 <= pngBytes.byteLength) {
    const length = view.getUint32(offset, false);
    const type = latin1.decode(pngBytes.subarray(offset + 4, offset + 8));
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > pngBytes.byteLength) break;
    const rawChunk = pngBytes.subarray(offset, chunkEnd);

    if (type === 'IEND') {
      iendChunk = rawChunk;
      break;
    }
    if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
      const data = pngBytes.subarray(offset + 8, offset + 8 + length);
      const nul = data.indexOf(0);
      const kw = nul > 0 ? latin1.decode(data.subarray(0, nul)).toLowerCase() : '';
      if (kw === 'chara' || kw === 'ccv3') {
        offset = chunkEnd;
        continue;
      }
    }
    keptChunks.push(rawChunk);
    offset = chunkEnd;
  }

  const v2 = JSON.stringify(v2Json);
  const v3 = JSON.stringify(v3Json);
  const encodedLength = (value: string) => 4 * Math.ceil(new TextEncoder().encode(value).length / 3);
  const sizes = [encodedLength(v2) + 6, encodedLength(v3) + 5];
  const overhead = keptChunks.reduce((n, chunk) => n + chunk.byteLength, 36);
  if (sizes.some((n) => n > MAX_PNG_CARD_TEXT_BYTES) || overhead + sizes[0] + sizes[1] > MAX_PNG_CARD_BYTES) {
    throw new Error('PNG 角色卡超过可导入的 10 MB 或元数据上限，请改用 JSON 或 .charx 导出。');
  }
  const charaChunk = createPngTextChunk('chara', encodeBase64Utf8(v2));
  const ccv3Chunk = createPngTextChunk('ccv3', encodeBase64Utf8(v3));
  const finalIend = iendChunk || new Uint8Array([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  const allParts = [...keptChunks, charaChunk, ccv3Chunk, finalIend];
  const totalLen = allParts.reduce((sum, part) => sum + part.byteLength, 0);
  if (totalLen > MAX_PNG_CARD_BYTES) throw new Error('PNG 角色卡超过 10 MB，请改用 JSON 或 .charx 导出。');
  const output = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of allParts) {
    output.set(part, pos);
    pos += part.byteLength;
  }
  return output;
};

/**
 * 零依赖标准 ZIP 打包器（Stored 无压缩模式 + 标准 CRC32 + EOCD），用于导出 `.charx` V3 角色卡。
 */
export const buildZipBytes = (entries: Array<{ path: string; data: Uint8Array }>): Uint8Array => {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  let count = 0;

  for (const entry of entries.slice(0, MAX_ZIP_ENTRIES)) {
    const safePath = sanitizeZipPath(entry.path);
    if (!safePath || entry.data.byteLength > MAX_ZIP_ENTRY_BYTES) continue;
    const nameBytes = encoder.encode(safePath);
    const data = entry.data;
    const sum = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Stored
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.byteLength, true);
    lv.setUint32(22, data.byteLength, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.byteLength, true);
    cv.setUint32(24, data.byteLength, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, data);
    centralParts.push(centralHeader);
    offset += localHeader.byteLength + data.byteLength;
    count += 1;
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const cp of centralParts) centralSize += cp.byteLength;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralOffset, true);

  const total = centralOffset + centralSize + eocd.byteLength;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of localParts) { out.set(part, pos); pos += part.byteLength; }
  for (const part of centralParts) { out.set(part, pos); pos += part.byteLength; }
  out.set(eocd, pos);
  return out;
};

/**
 * Wave 71 (ST `character-card-parser.js` 对齐):
 * 从原生 WebP 角色卡（含动图 WebP）的 RIFF `EXIF`（TIFF `UserComment` 0x9286 / `ImageDescription` 0x010E）
 * 或 `XMP ` 元数据块中提取嵌入的 CCv2/CCv3 角色卡 JSON 或 Base64 载荷（零第三方依赖、严格越界防护）。
 */
export const extractWebpCardPayload = (input: ArrayBuffer | Uint8Array): string | null => {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 16 || bytes.byteLength > MAX_PNG_CARD_BYTES * 2) return null;
  // RIFF .... WEBP
  if (
    bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46
    || bytes[8] !== 0x57 || bytes[9] !== 0x45 || bytes[10] !== 0x42 || bytes[11] !== 0x50
  ) {
    return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoderUtf8 = new TextDecoder('utf-8', { fatal: false });

  const decodeUtf16 = (slice: Uint8Array, littleEndian: boolean): string => {
    const len = slice.byteLength - (slice.byteLength % 2);
    const chars: string[] = [];
    for (let i = 0; i < len; i += 2) {
      const code = littleEndian ? (slice[i] | (slice[i + 1] << 8)) : ((slice[i] << 8) | slice[i + 1]);
      if (code === 0) break;
      chars.push(String.fromCharCode(code));
    }
    return chars.join('');
  };

  const cleanTextPayload = (raw: string): string | null => {
    const trimmed = raw.replace(/^\uFEFF/, '').replace(/\u0000+$/g, '').trim();
    if (!trimmed || trimmed.includes('\u0000')) return null;
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed;
    if (/^[A-Za-z0-9+/=\r\n]{24,}$/.test(trimmed)) return trimmed.replace(/\s+/g, '');
    return null;
  };

  const decodeUserCommentBytes = (rawBytes: Uint8Array, tiffLittleEndian: boolean): string | null => {
    if (rawBytes.byteLength === 0) return null;
    if (rawBytes.byteLength >= 8) {
      const prefix = decoderUtf8.decode(rawBytes.subarray(0, 8));
      const body = rawBytes.subarray(8);
      if (prefix.startsWith('ASCII')) {
        return cleanTextPayload(decoderUtf8.decode(body));
      }
      if (prefix.startsWith('UNICODE')) {
        // Check UTF-16 BOM or heuristics (UTF-8 sometimes mistakenly stored under UNICODE\0)
        const asUtf8 = cleanTextPayload(decoderUtf8.decode(body));
        if (asUtf8) return asUtf8;
        if (body.byteLength >= 2 && body[0] === 0xff && body[1] === 0xfe) {
          return cleanTextPayload(decodeUtf16(body.subarray(2), true));
        }
        if (body.byteLength >= 2 && body[0] === 0xfe && body[1] === 0xff) {
          return cleanTextPayload(decodeUtf16(body.subarray(2), false));
        }
        return cleanTextPayload(decodeUtf16(body, tiffLittleEndian))
          || cleanTextPayload(decodeUtf16(body, !tiffLittleEndian));
      }
      if (rawBytes.subarray(0, 8).every((b) => b === 0)) {
        return cleanTextPayload(decoderUtf8.decode(body));
      }
    }
    return cleanTextPayload(decoderUtf8.decode(rawBytes));
  };

  const extractFromTiffExif = (exifBytes: Uint8Array): string | null => {
    let tiffStart = 0;
    if (
      exifBytes.byteLength >= 14
      && exifBytes[0] === 0x45 && exifBytes[1] === 0x78 && exifBytes[2] === 0x69
      && exifBytes[3] === 0x66 && exifBytes[4] === 0x00 && exifBytes[5] === 0x00
    ) {
      tiffStart = 6;
    }
    if (tiffStart + 8 > exifBytes.byteLength) return null;
    const b0 = exifBytes[tiffStart];
    const b1 = exifBytes[tiffStart + 1];
    const littleEndian = b0 === 0x49 && b1 === 0x49;
    const bigEndian = b0 === 0x4d && b1 === 0x4d;
    if (!littleEndian && !bigEndian) return null;

    const tv = new DataView(exifBytes.buffer, exifBytes.byteOffset + tiffStart, exifBytes.byteLength - tiffStart);
    if (tv.getUint16(2, littleEndian) !== 42) return null;
    const ifd0Offset = tv.getUint32(4, littleEndian);
    const maxLen = exifBytes.byteLength - tiffStart;

    const readIfd = (ifdOffset: number, depth = 0): string | null => {
      if (depth > 3 || ifdOffset < 8 || ifdOffset + 2 > maxLen) return null;
      const entryCount = tv.getUint16(ifdOffset, littleEndian);
      if (entryCount > 256) return null;
      let exifSubIfdOffset = 0;
      for (let i = 0; i < entryCount; i += 1) {
        const entryOff = ifdOffset + 2 + i * 12;
        if (entryOff + 12 > maxLen) break;
        const tag = tv.getUint16(entryOff, littleEndian);
        const type = tv.getUint16(entryOff + 2, littleEndian);
        const count = tv.getUint32(entryOff + 4, littleEndian);
        const valueOrOffset = tv.getUint32(entryOff + 8, littleEndian);

        if (tag === 0x8769) {
          exifSubIfdOffset = valueOrOffset;
          continue;
        }
        // UserComment (0x9286) or ImageDescription (0x010E)
        if ((tag === 0x9286 || tag === 0x010e) && (type === 1 || type === 2 || type === 7) && count > 0 && count <= MAX_PNG_CARD_BYTES) {
          const dataBytes = count <= 4
            ? exifBytes.subarray(tiffStart + entryOff + 8, tiffStart + entryOff + 8 + count)
            : (valueOrOffset + count <= maxLen
                ? exifBytes.subarray(tiffStart + valueOrOffset, tiffStart + valueOrOffset + count)
                : null);
          if (dataBytes) {
            const decoded = decodeUserCommentBytes(dataBytes, littleEndian);
            if (decoded) return decoded;
          }
        }
      }
      if (exifSubIfdOffset > 0) {
        const nested = readIfd(exifSubIfdOffset, depth + 1);
        if (nested) return nested;
      }
      return null;
    };

    return readIfd(ifd0Offset, 0);
  };

  let offset = 12;
  let chunkGuard = 0;
  while (offset + 8 <= bytes.byteLength && chunkGuard < 512) {
    chunkGuard += 1;
    const fourcc = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const chunkSize = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkSize;
    if (dataEnd > bytes.byteLength) break;

    if (fourcc === 'EXIF') {
      const exifPayload = bytes.subarray(dataStart, dataEnd);
      const fromTiff = extractFromTiffExif(exifPayload);
      if (fromTiff) return fromTiff;
      const directUtf8 = cleanTextPayload(decoderUtf8.decode(exifPayload));
      if (directUtf8) return directUtf8;
    } else if (fourcc === 'XMP ') {
      const xmpText = decoderUtf8.decode(bytes.subarray(dataStart, dataEnd));
      const directXmp = cleanTextPayload(xmpText);
      if (directXmp) return directXmp;
      const tagMatches = [
        ...xmpText.matchAll(/<(?:dc:description|rdf:li|st:chara|st:ccv3)[^>]*>([\s\S]*?)<\/(?:dc:description|rdf:li|st:chara|st:ccv3)>/gi),
      ];
      for (const m of tagMatches) {
        const inner = (m[1] || '')
          .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
          .replace(/&#x([0-9a-fA-F]{1,6});/g, (raw, hex) => {
            const cp = parseInt(hex, 16);
            return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : raw;
          })
          .replace(/&#(\d{1,7});/g, (raw, dec) => {
            const cp = parseInt(dec, 10);
            return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : raw;
          })
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&');
        const cleaned = cleanTextPayload(inner);
        if (cleaned) return cleaned;
      }
    }

    offset = dataEnd + (chunkSize % 2);
  }

  return null;
};
