import type { TavernCharacterCard } from './tavernTypes';
import type { TavernWorldbook } from './tavernWorldbooks';
import { TavernCardParser } from './tavernCardParser';

export type TavernDuplicateCardMergeMode = 'overwrite_keep_chat' | 'merge_assets_only' | 'save_as_copy';

const normalizeCardName = (name: string): string => (
  String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[\s·\-_()（）[\]【】]+/g, '')
);

/**
 * 检测导入的角色卡是否与本地已有角色卡重名或同 ID，防止误覆盖聊天记录或制造重复垃圾卡。
 */
export const findDuplicateTavernCard = (
  existingCards: readonly TavernCharacterCard[],
  incoming: Pick<TavernCharacterCard, 'id' | 'name'>,
): TavernCharacterCard | null => {
  const exactById = existingCards.find((c) => c.id === incoming.id);
  if (exactById) return exactById;
  const targetNorm = normalizeCardName(incoming.name);
  if (!targetNorm) return null;
  return existingCards.find((c) => normalizeCardName(c.name) === targetNorm) || null;
};

/**
 * ST 1.19 角色卡防重复导入三选一合并器：
 * - `overwrite_keep_chat`: 保留旧卡 ID（全部聊天记录、记忆、存档与绑定关系 100% 保留），用新卡设定与资产更新；
 * - `merge_assets_only`: 保留旧卡文字人设与调教内容，仅增量补齐立绘、图集、多开场白与 V3 资产；
 * - `save_as_copy`: 分配全新独立 ID 并附加 `(新导入)` 后缀作为独立副本保存。
 */
export const mergeDuplicateTavernCard = (
  existing: TavernCharacterCard,
  incoming: TavernCharacterCard,
  mode: TavernDuplicateCardMergeMode,
): TavernCharacterCard => {
  if (mode === 'save_as_copy') {
    const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    return {
      ...incoming,
      id: `tavern_copy_${suffix}`,
      name: `${incoming.name.slice(0, 68)} (新导入)`,
    };
  }

  const mergedExpressions = {
    ...(existing.expressions || {}),
    ...(incoming.expressions || {}),
  };
  const mergedGreetings = [...new Set([
    ...(existing.alternateGreetings || []),
    ...(incoming.alternateGreetings || []),
  ].filter(Boolean))].slice(0, 20);
  const mergedGallery = [...new Set([
    ...(existing.galleryImages || []),
    ...(incoming.galleryImages || []),
  ].filter(Boolean))].slice(0, 24);
  const mergedTags = [...new Set([
    ...(existing.tags || []),
    ...(incoming.tags || []),
  ].filter(Boolean))].slice(0, 20);

  const mergedV3Assets = {
    ...(existing.v3Assets || {}),
    ...(incoming.v3Assets || {}),
  };

  if (mode === 'merge_assets_only') {
    return {
      ...existing,
      ...(Object.keys(mergedExpressions).length > 0 ? { expressions: mergedExpressions } : {}),
      ...(mergedGreetings.length > 0 ? { alternateGreetings: mergedGreetings } : {}),
      ...(mergedGallery.length > 0 ? { galleryImages: mergedGallery } : {}),
      ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
      ...(Object.keys(mergedV3Assets).length > 0 ? { v3Assets: mergedV3Assets } : {}),
      ...(incoming.worldBookEntries?.length && !existing.worldBookEntries?.length
        ? { worldBookEntries: incoming.worldBookEntries, worldBookName: incoming.worldBookName }
        : {}),
    };
  }

  // overwrite_keep_chat: keep existing.id & pinned status so chat history, memory, and archives remain intact!
  return {
    ...incoming,
    id: existing.id,
    pinned: existing.pinned,
    ...(Object.keys(mergedExpressions).length > 0 ? { expressions: mergedExpressions } : {}),
    ...(mergedGallery.length > 0 ? { galleryImages: mergedGallery } : {}),
  };
};

/**
 * 零依赖标准 STORE ZIP 打包器：将多张选中的角色卡（自动同步最新关联外挂世界书）打包导出为单个 `.zip` 合集包。
 */
export const buildTavernCardsZipBundle = (
  cards: readonly TavernCharacterCard[],
  worldbooks?: readonly TavernWorldbook[],
): Uint8Array => {
  const enc = new TextEncoder();
  const usedNames = new Set<string>();
  const entries: Array<{ name: string; bytes: Uint8Array }> = [];
  const bookIdSet = new Set((worldbooks || []).map((b) => b.id));

  for (const card of cards) {
    const base = (card.name || card.id || 'character')
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 48) || 'character';
    let filename = `${base}.character.json`;
    let n = 2;
    while (usedNames.has(filename.toLowerCase())) {
      filename = `${base}_${n++}.character.json`;
    }
    usedNames.add(filename.toLowerCase());
    entries.push({
      name: filename,
      bytes: enc.encode(TavernCardParser.exportJsonCard(card, worldbooks)),
    });
  }

  entries.push({
    name: 'bundle_manifest.json',
    bytes: enc.encode(JSON.stringify({
      format: 'ycy_tavern_card_bundle_v1',
      exportedAt: new Date().toISOString(),
      count: cards.length,
      includesLinkedWorldbooks: Boolean(worldbooks && worldbooks.length > 0),
      cards: cards.map((c) => ({
        id: c.id,
        name: c.name,
        tags: c.tags || [],
        hasWorldbook: Boolean((c.worldBookEntries && c.worldBookEntries.length > 0) || (c.linkedWorldbookId && bookIdSet.has(c.linkedWorldbookId))),
      })),
    }, null, 2)),
  });

  // IEEE CRC-32 table
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[i] = c >>> 0;
  }
  const crc32 = (data: Uint8Array): number => {
    let c = 0xffffffff;
    for (let i = 0; i < data.length; i += 1) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const dataBytes = entry.bytes;
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);
    offset += local.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + 22);
  let pos = 0;
  for (const part of localParts) { out.set(part, pos); pos += part.length; }
  for (const part of centralParts) { out.set(part, pos); pos += part.length; }
  out.set(eocd, pos);
  return out;
};
