import { parseLocalNetworkApiBaseUrl } from '../apiBaseUrl';
import { readParsedLargeTavernValue, readLargeTavernValueAsync, writeLargeTavernValue, writeLargeTavernValueAsync } from './tavernLargeStorage';
import {
  computeHybridVectorScore,
  cosineSimilarity,
  embedTextsWithCache,
  fetchOpenAIEmbeddings,
  fetchRerankScores,
  loadTavernVectorConfig,
  pruneNamespaceVectorsAsync,
  type TavernVectorConfig,
} from './tavernVectorMemory';

export const TAVERN_DATA_BANK_KEY = 'ycy_tavern_data_bank_v1';
export const MAX_DATA_BANK_DOCS = 24;
export const MAX_DATA_BANK_CHUNKS_PER_DOC = 160;
export const MAX_DATA_BANK_DOC_CHARS = 120_000;
const MAX_DATA_BANK_BACKUP_CHUNK_CHARS = 2_000;

export interface TavernDataBankChunk {
  id: string;
  index: number;
  text: string;
  tokens: string[];
}

export type TavernDataBankScope = 'global' | 'character' | 'chat';

export interface TavernDataBankDoc {
  id: string;
  title: string;
  enabled: boolean;
  /** 作用域：global（全局）/ character（指定角色）/ chat（仅当前聊天分支） */
  scope?: TavernDataBankScope;
  /** 绑定的角色卡 ID 列表，空数组代表全局生效 */
  boundCardIds: string[];
  /** 当 scope === 'chat' 时绑定的会话分支键（形如 `${cardId}_${sessionId}`） */
  boundSessionKey?: string;
  chunkSize: number;
  overlap: number;
  /** Wave 46: ST `extensions/vectors: force_chunk_delimiter` 强制分块分隔符 */
  forceChunkDelimiter?: string;
  chunks: TavernDataBankChunk[];
  createdAt: number;
  updatedAt: number;
}

// Stored keys join the persisted card ID (160) and branch ID (80) with one separator.
const MAX_DATA_BANK_SESSION_KEY_CHARS = 241;
const normalizeDataBankSessionKey = (value: unknown): string | undefined => {
  const clean = typeof value === 'string' ? value.trim() : '';
  return clean && clean.length <= MAX_DATA_BANK_SESSION_KEY_CHARS ? clean : undefined;
};

export const resolveDataBankDocScope = (doc: Pick<TavernDataBankDoc, 'scope' | 'boundCardIds' | 'boundSessionKey'>): TavernDataBankScope => {
  if (doc.scope === 'chat') return 'chat';
  if (doc.boundSessionKey?.trim() && doc.scope !== 'global' && doc.scope !== 'character') return 'chat';
  if (doc.scope === 'character' || (doc.boundCardIds && doc.boundCardIds.length > 0)) return 'character';
  return 'global';
};

export const matchesDataBankDocContext = (
  doc: Pick<TavernDataBankDoc, 'scope' | 'boundCardIds' | 'boundSessionKey'>,
  cardId?: string,
  sessionKey?: string,
  extraCardIds?: readonly string[],
): boolean => {
  const scope = resolveDataBankDocScope(doc);
  if (scope === 'global') return true;
  const targetIds = [
    ...(cardId ? [cardId] : []),
    ...((extraCardIds || []).filter(Boolean)),
  ];
  const cardMatches = Boolean(
    targetIds.length > 0 && doc.boundCardIds?.some((id) => targetIds.includes(id)),
  );
  if (scope === 'chat') {
    return Boolean(sessionKey && normalizeDataBankSessionKey(doc.boundSessionKey) === sessionKey
      && (!doc.boundCardIds?.length || cardMatches));
  }
  return cardMatches;
};

export const isDataBankDocActiveForContext = (
  doc: TavernDataBankDoc,
  cardId?: string,
  sessionKey?: string,
  extraCardIds?: readonly string[],
): boolean => (
  doc.enabled && matchesDataBankDocContext(doc, cardId, sessionKey, extraCardIds)
);

const tokenizeText = (input: string): string[] => {
  const lower = String(input || '').toLowerCase();
  const words = lower.match(/[a-z0-9_]{2,24}|[\u4e00-\u9fff]{2,6}/g) || [];
  const bigrams: string[] = [];
  const cjkOnly = lower.replace(/[^\u4e00-\u9fff]/g, '');
  for (let i = 0; i + 1 < cjkOnly.length && bigrams.length < 180; i += 1) {
    bigrams.push(cjkOnly.slice(i, i + 2));
  }
  return [...new Set([...words, ...bigrams])].slice(0, 240);
};

const splitDataBankText = (
  rawText: string,
  chunkSize = 500,
  overlap = 80,
  forceChunkDelimiter?: string,
): { chunks: TavernDataBankChunk[]; error?: string } => {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return { chunks: [], error: '文档内容为空' };
  if (text.length > MAX_DATA_BANK_DOC_CHARS) {
    return { chunks: [], error: '正文超过 ' + MAX_DATA_BANK_DOC_CHARS + ' 字符，未保存' };
  }
  const safeSize = Number.isFinite(chunkSize) ? Math.min(1_500, Math.max(180, Math.round(chunkSize))) : 500;
  const safeOverlap = Number.isFinite(overlap) ? Math.min(Math.floor(safeSize * 0.35), Math.max(0, Math.round(overlap))) : 80;
  const rawDelimiter = typeof forceChunkDelimiter === 'string' && forceChunkDelimiter.length > 0
    ? forceChunkDelimiter.replace(/\\n/g, '\n').replace(/\\t/g, '\t').slice(0, 40)
    : '';

  const chunks: TavernDataBankChunk[] = [];
  let index = 0;

  const pushSubChunks = (segment: string): boolean => {
    let cursor = 0;
    while (cursor < segment.length && chunks.length < MAX_DATA_BANK_CHUNKS_PER_DOC) {
      let end = Math.min(segment.length, cursor + safeSize);
      if (end < segment.length) {
        const newlineBreak = segment.lastIndexOf('\n', end);
        const periodBreak = Math.max(segment.lastIndexOf('。', end), segment.lastIndexOf('. ', end));
        const bestBreak = Math.max(newlineBreak, periodBreak);
        if (bestBreak > cursor + Math.floor(safeSize * 0.45)) {
          end = bestBreak + 1;
        }
      }
      const slice = segment.slice(cursor, end).trim();
      if (slice) {
        chunks.push({
          id: `chunk_${index}`,
          index,
          text: slice,
          tokens: tokenizeText(slice),
        });
        index += 1;
      }
      if (end >= segment.length) return true;
      const minStride = Math.max(1, Math.floor((end - cursor) * 0.5));
      cursor = Math.max(cursor + minStride, end - safeOverlap);
    }
    return cursor >= segment.length;
  };

  if (rawDelimiter) {
    const sections = text.split(rawDelimiter).map((s) => s.trim()).filter(Boolean);
    for (const sec of sections) {
      if (chunks.length >= MAX_DATA_BANK_CHUNKS_PER_DOC) {
        return { chunks: [], error: '正文需要超过 ' + MAX_DATA_BANK_CHUNKS_PER_DOC + ' 段，请拆分后重试，未保存' };
      }
      if (sec.length <= safeSize) {
        chunks.push({
          id: `chunk_${index}`,
          index,
          text: sec,
          tokens: tokenizeText(sec),
        });
        index += 1;
      } else if (!pushSubChunks(sec)) {
        return { chunks: [], error: '正文需要超过 ' + MAX_DATA_BANK_CHUNKS_PER_DOC + ' 段，请拆分后重试，未保存' };
      }
    }
    return { chunks };
  }

  if (pushSubChunks(text)) return { chunks };
  return { chunks: [], error: '正文需要超过 ' + MAX_DATA_BANK_CHUNKS_PER_DOC + ' 段，请拆分后重试，未保存' };
};

export const chunkDataBankText = (
  rawText: string,
  chunkSize = 500,
  overlap = 80,
  forceChunkDelimiter?: string,
): TavernDataBankChunk[] => splitDataBankText(rawText, chunkSize, overlap, forceChunkDelimiter).chunks;

export const normalizeDataBankDocs = (raw: unknown): TavernDataBankDoc[] => {
  if (!Array.isArray(raw)) return [];
  const out: TavernDataBankDoc[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < MAX_DATA_BANK_DOCS; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(obj.id.trim())
      ? obj.id.trim()
      : `db_${i}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const chunks = Array.isArray(obj.chunks)
      ? obj.chunks
          .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
          .slice(0, MAX_DATA_BANK_CHUNKS_PER_DOC)
          .map((c, idx) => {
            const text = typeof c.text === 'string' ? c.text.trim().slice(0, MAX_DATA_BANK_BACKUP_CHUNK_CHARS) : '';
            if (!text) return null;
            return {
              id: typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 40) : `chunk_${idx}`,
              index: Number.isFinite(Number(c.index)) ? Number(c.index) : idx,
              text,
              tokens: Array.isArray(c.tokens) && c.tokens.length > 0
                ? c.tokens.filter((t): t is string => typeof t === 'string').slice(0, 240)
                : tokenizeText(text),
            };
          })
          .filter((c): c is TavernDataBankChunk => c !== null)
      : [];
    if (chunks.length === 0) continue;
    const boundCardIds = Array.isArray(obj.boundCardIds)
      ? [...new Set(obj.boundCardIds.filter((cid): cid is string => typeof cid === 'string').map((cid) => cid.trim()).filter(Boolean))].slice(0, 50)
      : [];
    const boundSessionKey = normalizeDataBankSessionKey(obj.boundSessionKey);
    const rawScope = obj.scope === 'global' || obj.scope === 'character' || obj.scope === 'chat' ? obj.scope : undefined;
    const scope: TavernDataBankScope = rawScope === 'chat'
      ? 'chat'
      : rawScope === 'character' || boundCardIds.length > 0
        ? 'character'
        : (boundSessionKey ? 'chat' : 'global');
    out.push({
      id,
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 80) : `设定集 ${out.length + 1}`,
      enabled: obj.enabled !== false,
      scope,
      boundCardIds: scope === 'global' ? [] : boundCardIds,
      ...(scope === 'chat' && boundSessionKey ? { boundSessionKey } : {}),
      chunkSize: Number.isFinite(Number(obj.chunkSize)) ? Math.min(1_500, Math.max(180, Math.round(Number(obj.chunkSize)))) : 500,
      overlap: Number.isFinite(Number(obj.overlap)) ? Math.min(400, Math.max(0, Math.round(Number(obj.overlap)))) : 80,
      ...(typeof obj.forceChunkDelimiter === 'string' && obj.forceChunkDelimiter.length > 0 ? { forceChunkDelimiter: obj.forceChunkDelimiter.slice(0, 40) } : {}),
      chunks,
      createdAt: Number.isFinite(Number(obj.createdAt)) && Number(obj.createdAt) > 0 ? Math.round(Number(obj.createdAt)) : Date.now(),
      updatedAt: Number.isFinite(Number(obj.updatedAt)) && Number(obj.updatedAt) > 0 ? Math.round(Number(obj.updatedAt)) : Date.now(),
    });
  }
  return out;
};

export const loadTavernDataBankDocs = (): TavernDataBankDoc[] =>
  readParsedLargeTavernValue(TAVERN_DATA_BANK_KEY, (raw) => {
    try {
      return raw ? normalizeDataBankDocs(JSON.parse(raw)) : [];
    } catch {
      return [];
    }
  });

const pruneOrphanDataBankVectors = (docs: TavernDataBankDoc[]) => {
  const activeIds = new Set<string>();
  for (const doc of docs) {
    for (const chunk of doc.chunks) activeIds.add(`${doc.id}::${chunk.id}`);
  }
  void pruneNamespaceVectorsAsync('databank', activeIds).catch(() => {});
};

export const saveTavernDataBankDocs = (docs: TavernDataBankDoc[]): boolean => {
  if (docs.length > MAX_DATA_BANK_DOCS || docs.some((doc) => doc.chunks.length > MAX_DATA_BANK_CHUNKS_PER_DOC)) return false;
  const normalized = normalizeDataBankDocs(docs);
  const res = writeLargeTavernValue(TAVERN_DATA_BANK_KEY, JSON.stringify(normalized));
  const ok = res.persisted || res.offloadedToIdb;
  if (ok) pruneOrphanDataBankVectors(normalized);
  return ok;
};

let dataBankWriteQueue: Promise<unknown> = Promise.resolve();

/** Edition commands and the manager share one queue and only acknowledge durable writes. */
export const runTavernDataBankTransaction = <T>(operation: (docs: TavernDataBankDoc[]) => T | Promise<T>): Promise<T> => {
  const pending = dataBankWriteQueue.then(async () => {
    await readLargeTavernValueAsync(TAVERN_DATA_BANK_KEY);
    return operation(loadTavernDataBankDocs());
  });
  dataBankWriteQueue = pending.catch(() => undefined);
  return pending;
};

export const saveTavernDataBankDocsAsync = async (docs: TavernDataBankDoc[]): Promise<boolean> => {
  if (docs.length > MAX_DATA_BANK_DOCS || docs.some((doc) => doc.chunks.length > MAX_DATA_BANK_CHUNKS_PER_DOC)) return false;
  try {
    const normalized = normalizeDataBankDocs(docs);
    const ok = (await writeLargeTavernValueAsync(TAVERN_DATA_BANK_KEY, JSON.stringify(normalized))).persisted;
    if (ok) pruneOrphanDataBankVectors(normalized);
    return ok;
  } catch {
    return false;
  }
};

export const createTavernDataBankDocChecked = (
  title: string,
  rawText: string,
  options?: {
    scope?: TavernDataBankScope;
    boundCardIds?: string[];
    boundSessionKey?: string;
    chunkSize?: number;
    overlap?: number;
    forceChunkDelimiter?: string;
  },
): { doc: TavernDataBankDoc; error?: never } | { doc: null; error: string } => {
  const chunkSize = options?.chunkSize ?? 500;
  const overlap = options?.overlap ?? 80;
  let normalizedText = String(rawText || '');
  if (normalizedText.trim().length > MAX_DATA_BANK_DOC_CHARS) {
    return { doc: null, error: '正文超过 ' + MAX_DATA_BANK_DOC_CHARS + ' 字符，未保存' };
  }
  // 支持导入 JSON 设定集或小说数组，自动提取可读正文
  if (normalizedText.trim().startsWith('{') || normalizedText.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(normalizedText);
      const pieces: string[] = [];
      let limited = false;
      const walk = (node: unknown, depth = 0) => {
        if (depth > 5 || pieces.length >= 600) { limited = true; return; }
        if (typeof node === 'string' && node.trim().length > 4) {
          pieces.push(node.trim());
        } else if (Array.isArray(node)) {
          for (const item of node) walk(item, depth + 1);
        } else if (node && typeof node === 'object') {
          for (const val of Object.values(node as Record<string, unknown>)) walk(val, depth + 1);
        }
      };
      walk(parsed);
      if (limited) return { doc: null, error: 'JSON 结构或条目过多，无法完整提取，请拆分后重试' };
      if (pieces.length > 0) normalizedText = pieces.join('\n\n');
    } catch {
      // 普通文本继续分块
    }
  }
  const { chunks, error } = splitDataBankText(normalizedText, chunkSize, overlap, options?.forceChunkDelimiter);
  if (error) return { doc: null, error };
  const now = Date.now();
  const boundSessionKey = normalizeDataBankSessionKey(options?.boundSessionKey);
  if ((options?.scope === 'chat' || options?.boundSessionKey) && !boundSessionKey) {
    return { doc: null, error: '缺少有效的聊天分支绑定，未保存文档' };
  }
  const boundCardIds = options?.boundCardIds || [];
  const scope: TavernDataBankScope = options?.scope === 'chat' && boundSessionKey
    ? 'chat'
    : options?.scope === 'character' || boundCardIds.length > 0
      ? 'character'
      : (boundSessionKey ? 'chat' : 'global');
  return { doc: {
    id: `db_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: String(title || '').trim().slice(0, 80) || '未命名设定集',
    enabled: true,
    scope,
    boundCardIds: scope === 'global' ? [] : boundCardIds,
    ...(scope === 'chat' && boundSessionKey ? { boundSessionKey } : {}),
    chunkSize,
    overlap,
    ...(options?.forceChunkDelimiter ? { forceChunkDelimiter: options.forceChunkDelimiter.slice(0, 40) } : {}),
    chunks,
    createdAt: now,
    updatedAt: now,
  } };
};

export const createTavernDataBankDoc = (...args: Parameters<typeof createTavernDataBankDocChecked>): TavernDataBankDoc | null =>
  createTavernDataBankDocChecked(...args).doc;

export const findExactDataBankDocForDeletion = (docs: readonly TavernDataBankDoc[], query: string): TavernDataBankDoc | undefined => {
  const key = query.trim();
  if (!key) return undefined;
  const idMatch = docs.find((doc) => doc.id === key);
  if (idMatch) return idMatch;
  const titles = docs.filter((doc) => doc.title.trim().toLowerCase() === key.toLowerCase());
  return titles.length === 1 ? titles[0] : undefined;
};

/**
 * ST 1.19 `extensions/attachments` 三层作用域迁移：在全局 / 角色 / 当前聊天分支间一键迁移文档。
 */
export const moveDataBankDocScope = (
  docs: readonly TavernDataBankDoc[],
  docId: string,
  targetScope: TavernDataBankScope,
  target: { cardId?: string; sessionKey?: string } = {},
): TavernDataBankDoc[] => {
  const now = Date.now();
  return docs.map((doc) => {
    if (doc.id !== docId) return doc;
    if (targetScope === 'global') {
      return { ...doc, scope: 'global', boundCardIds: [], boundSessionKey: undefined, updatedAt: now };
    }
    if (targetScope === 'chat') {
      const key = normalizeDataBankSessionKey(target.sessionKey);
      if (!key) return doc;
      return {
        ...doc,
        scope: 'chat',
        boundCardIds: target.cardId ? [target.cardId] : doc.boundCardIds,
        boundSessionKey: key,
        updatedAt: now,
      };
    }
    const nextCards = target.cardId ? [target.cardId] : doc.boundCardIds;
    if (!nextCards.length) return doc;
    return {
      ...doc,
      scope: 'character',
      boundCardIds: nextCards,
      boundSessionKey: undefined,
      updatedAt: now,
    };
  });
};

export const getDataBankDocFullText = (doc: TavernDataBankDoc): string => (
  doc.chunks.map((c) => c.text).join('\n\n')
);

export const exportTavernDataBankBackupJson = (docs: readonly TavernDataBankDoc[]): string => JSON.stringify({
  format: 'ycy_tavern_data_bank_v1',
  exportedAt: new Date().toISOString(),
  count: docs.length,
  docs: normalizeDataBankDocs(docs),
}, null, 2);

export const parseTavernDataBankBackupJson = (
  rawText: string,
): { docs: TavernDataBankDoc[]; error?: string } => {
  try {
    const parsed = JSON.parse(String(rawText || '')) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : (parsed && typeof parsed === 'object' && Array.isArray((parsed as { docs?: unknown }).docs))
        ? (parsed as { docs: unknown[] }).docs
        : null;
    if (!list) return { docs: [], error: '不是有效的 Data Bank 备份 JSON（缺少 docs 数组）' };
    if (list.length > MAX_DATA_BANK_DOCS) {
      return { docs: [], error: '备份文档数超过 ' + MAX_DATA_BANK_DOCS + '，请拆分后导入' };
    }
    for (const [index, item] of list.entries()) {
      const doc = item && typeof item === 'object' && !Array.isArray(item) ? item as Record<string, unknown> : null;
      const label = doc && typeof doc.title === 'string' && doc.title.trim() ? '「' + doc.title.trim().slice(0, 80) + '」' : '第 ' + (index + 1) + ' 份文档';
      if (!doc || !Array.isArray(doc.chunks) || !doc.chunks.length) return { docs: [], error: label + '缺少有效分段，未导入' };
      if (doc.chunks.length > MAX_DATA_BANK_CHUNKS_PER_DOC) {
        return { docs: [], error: label + '超过 ' + MAX_DATA_BANK_CHUNKS_PER_DOC + ' 段，请拆分后导入' };
      }
      for (const [position, chunk] of doc.chunks.entries()) {
        const text = chunk && typeof chunk === 'object' && !Array.isArray(chunk) && typeof chunk.text === 'string' ? chunk.text.trim() : '';
        const prefix = label + '第 ' + (position + 1) + ' 段';
        if (!text) return { docs: [], error: prefix + '没有有效正文，未导入' };
        if (text.length > MAX_DATA_BANK_BACKUP_CHUNK_CHARS) {
          return { docs: [], error: prefix + '超过 ' + MAX_DATA_BANK_BACKUP_CHUNK_CHARS + ' 字符，请拆分后导入' };
        }
      }
    }
    const docs = normalizeDataBankDocs(list);
    if (docs.length !== list.length) return { docs: [], error: '备份包含重复文档 ID，未导入' };
    if (docs.length === 0) return { docs: [], error: '备份文件中未找到有效知识库文档片段' };
    return { docs };
  } catch {
    return { docs: [], error: 'JSON 格式解析失败，请确认选择了正确的知识库备份文件' };
  }
};

export const mergeTavernDataBankDocs = (
  existing: readonly TavernDataBankDoc[],
  incoming: readonly TavernDataBankDoc[],
): { docs: TavernDataBankDoc[]; added: number; skipped: number } => {
  const next = [...existing];
  const existingIds = new Set(existing.map((d) => d.id));
  const signature = (d: TavernDataBankDoc) => JSON.stringify([
    d.title.trim().toLowerCase(), d.scope ?? 'global', [...(d.boundCardIds ?? [])].sort(), d.boundSessionKey ?? '',
    d.enabled, d.chunks.map((c) => c.text),
  ]);
  const existingSigs = new Set(existing.map(signature));
  let added = 0;
  let skipped = 0;
  for (const doc of incoming) {
    if (next.length >= MAX_DATA_BANK_DOCS) {
      skipped += 1;
      continue;
    }
    const sig = signature(doc);
    if (existingSigs.has(sig)) {
      skipped += 1;
      continue;
    }
    let id = doc.id;
    for (let i = 2; existingIds.has(id); i += 1) id = doc.id.slice(0, 68) + '_import_' + i;
    existingIds.add(id);
    existingSigs.add(sig);
    next.unshift(id === doc.id ? doc : { ...doc, id });
    added += 1;
  }
  return { docs: next.slice(0, MAX_DATA_BANK_DOCS), added, skipped };
};

export const findDataBankDocByQuery = (
  docs: readonly TavernDataBankDoc[],
  query: string,
): TavernDataBankDoc | null => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  return docs.find((d) => d.id.toLowerCase() === q || d.title.toLowerCase() === q)
    || docs.find((d) => d.title.toLowerCase().includes(q))
    || null;
};

export interface DataBankSearchHit {
  docId: string;
  docTitle: string;
  chunkId: string;
  text: string;
  score: number;
  matchType?: 'keyword' | 'vector' | 'hybrid';
}

export const queryTavernDataBank = (
  queryText: string,
  cardId?: string,
  options?: { topK?: number; minScore?: number; sessionKey?: string; extraCardIds?: readonly string[]; docsOverride?: TavernDataBankDoc[] },
): DataBankSearchHit[] => {
  const docs = (options?.docsOverride ?? loadTavernDataBankDocs()).filter(
    (doc) => isDataBankDocActiveForContext(doc, cardId, options?.sessionKey, options?.extraCardIds),
  );
  if (docs.length === 0) return [];
  const queryTokens = tokenizeText(queryText);
  if (queryTokens.length === 0) return [];
  const querySet = new Set(queryTokens);
  const topK = Math.min(8, Math.max(1, options?.topK ?? 3));
  const minScore = options?.minScore ?? 0.08;

  const hits: DataBankSearchHit[] = [];
  const minOverlap = querySet.size <= 1 ? 1 : 2;
  for (const doc of docs) {
    for (const chunk of doc.chunks) {
      if (chunk.tokens.length === 0) continue;
      let overlapCount = 0;
      for (const tok of chunk.tokens) {
        if (querySet.has(tok)) overlapCount += 1;
      }
      if (overlapCount < minOverlap) continue;
      // 长度饱和归一化打分（避免长对话拼接查询稀释核心词元得分）
      const denom = Math.sqrt(Math.min(48, querySet.size) * Math.max(8, Math.min(80, chunk.tokens.length)));
      const score = Math.round((overlapCount / denom) * 1000) / 1000;
      if (score >= minScore) {
        hits.push({
          docId: doc.id,
          docTitle: doc.title,
          chunkId: chunk.id,
          text: chunk.text,
          score,
        });
      }
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, topK);
};

export const buildTavernDataBankContext = (
  queryText: string,
  cardId?: string,
  topK = 3,
  sessionKey?: string,
  extraCardIds?: readonly string[],
): { context: string; hits: DataBankSearchHit[] } => {
  const hits = queryTavernDataBank(queryText, cardId, { topK, sessionKey, extraCardIds });
  if (hits.length === 0) return { context: '', hits: [] };
  const context = [
    '【知识库参考资料（Data Bank 检索）】',
    ...hits.map((h) => `[${h.docTitle}] ${h.text}`),
  ].join('\n\n').slice(0, 5_000);
  return { context, hits };
};

/**
 * ST 1.19 `extensions/vectors` Data Bank 混合语义向量检索：
 * 结合本地关键词匹配 + Embedding 余弦相似度，在配置向量模型时大幅提升长篇设定集与攻略召回准确度；
 * 未配置或向量请求异常时自动静默回退到本地关键词检索。
 */
export const queryTavernDataBankHybridAsync = async (
  queryText: string,
  cardId?: string,
  options?: {
    topK?: number;
    minScore?: number;
    sessionKey?: string;
    extraCardIds?: readonly string[];
    vectorConfig?: TavernVectorConfig;
    docsOverride?: TavernDataBankDoc[];
    embedder?: (texts: string[]) => Promise<number[][]>;
    signal?: AbortSignal;
  },
): Promise<DataBankSearchHit[]> => {
  const vCfg = options?.vectorConfig ?? loadTavernVectorConfig();
  const topK = Math.min(8, Math.max(1, options?.topK ?? vCfg.dataBankTopK ?? 3));
  const minScore = options?.minScore ?? vCfg.minScore ?? 0.28;
  const bm25Weight = typeof vCfg.hybridBm25Weight === 'number' && Number.isFinite(vCfg.hybridBm25Weight)
    ? Math.min(0.8, Math.max(0, vCfg.hybridBm25Weight))
    : 0.22;
  const allDocs = options?.docsOverride ?? loadTavernDataBankDocs();
  const docs = allDocs.filter(
    (doc) => isDataBankDocActiveForContext(doc, cardId, options?.sessionKey, options?.extraCardIds),
  );
  if (docs.length === 0 || !queryText.trim()) return [];

  const hasAuthOrLocal = Boolean(vCfg.apiKey.trim() || parseLocalNetworkApiBaseUrl(vCfg.baseUrl));
  const canEmbed = Boolean(options?.embedder || (vCfg.enabled && vCfg.baseUrl.trim() && hasAuthOrLocal));
  if (!canEmbed) {
    return queryTavernDataBank(queryText, cardId, { topK, sessionKey: options?.sessionKey, extraCardIds: options?.extraCardIds, docsOverride: options?.docsOverride }).map((h) => ({ ...h, matchType: 'keyword' }));
  }

  // 先做本地关键词打分 Map，并按「高关键词命中优先 + 跨文档轮询覆盖」挑选最多 240 块做向量化，避免长文档挤占全部名额
  const queryTokens = tokenizeText(queryText);
  const querySet = new Set(queryTokens);
  const byDoc: Array<Array<{ doc: TavernDataBankDoc; chunk: TavernDataBankChunk; kwScore: number; key: string }>> = [];
  const flatChunks: Array<{ doc: TavernDataBankDoc; chunk: TavernDataBankChunk; kwScore: number; key: string }> = [];
  for (const doc of docs) {
    const docBucket: Array<{ doc: TavernDataBankDoc; chunk: TavernDataBankChunk; kwScore: number; key: string }> = [];
    for (const chunk of doc.chunks) {
      let overlap = 0;
      if (querySet.size > 0 && chunk.tokens.length > 0) {
        for (const tok of chunk.tokens) {
          if (querySet.has(tok)) overlap += 1;
        }
      }
      const denom = Math.sqrt(Math.max(1, Math.min(48, querySet.size)) * Math.max(8, Math.min(80, chunk.tokens.length)));
      const kwScore = overlap > 0 ? Math.min(1, overlap / denom) : 0;
      const entry = { doc, chunk, kwScore, key: `${doc.id}::${chunk.id}` };
      docBucket.push(entry);
      flatChunks.push(entry);
    }
    if (docBucket.length > 0) byDoc.push(docBucket);
  }
  const capped: typeof flatChunks = [];
  const pickedKeys = new Set<string>();
  const topKwCandidates = flatChunks.filter((c) => c.kwScore > 0).sort((a, b) => b.kwScore - a.kwScore);
  for (const item of topKwCandidates) {
    if (capped.length >= 120) break;
    capped.push(item);
    pickedKeys.add(item.key);
  }
  let round = 0;
  while (capped.length < 240) {
    let added = false;
    for (const bucket of byDoc) {
      if (round < bucket.length) {
        const item = bucket[round];
        if (!pickedKeys.has(item.key)) {
          capped.push(item);
          pickedKeys.add(item.key);
          if (capped.length >= 240) break;
        }
        added = true;
      }
    }
    if (!added) break;
    round += 1;
  }
  if (capped.length === 0) return [];

  try {
    let queryVec: ArrayLike<number> | undefined;
    let chunkVecs: Array<ArrayLike<number> | null>;
    if (options?.embedder) {
      const allVecs = await options.embedder([queryText.slice(0, 2_000), ...capped.map((c) => c.chunk.text)]);
      queryVec = allVecs[0];
      chunkVecs = allVecs.slice(1).map((v) => (Array.isArray(v) && v.length > 0 ? v : null));
    } else {
      const localController = new AbortController();
      const onOuterAbort = () => localController.abort();
      if (options?.signal?.aborted) localController.abort();
      else options?.signal?.addEventListener('abort', onOuterAbort, { once: true });
      try {
        const [qVecs, cVecs] = await Promise.all([
          fetchOpenAIEmbeddings([queryText.slice(0, 2_000)], vCfg, localController.signal),
          embedTextsWithCache(
            'databank',
            capped.map((c) => ({ id: `${c.doc.id}::${c.chunk.id}`, text: c.chunk.text })),
            vCfg,
            localController.signal,
            { maxUncachedBatches: 2, deadlineMs: 12_000 },
          ),
        ]);
        queryVec = qVecs[0];
        chunkVecs = cVecs;
      } finally {
        localController.abort();
        options?.signal?.removeEventListener('abort', onOuterAbort);
      }
    }
    if (options?.signal?.aborted) return [];
    if (!queryVec || queryVec.length === 0) {
      return queryTavernDataBank(queryText, cardId, { topK, sessionKey: options?.sessionKey, extraCardIds: options?.extraCardIds, docsOverride: options?.docsOverride }).map((h) => ({ ...h, matchType: 'keyword' }));
    }

    const hits: DataBankSearchHit[] = [];
    for (let i = 0; i < capped.length; i += 1) {
      const entry = capped[i];
      const vec = chunkVecs[i];
      const rawSim = vec ? cosineSimilarity(queryVec, vec) : 0;
      const vecScore = Number.isFinite(rawSim) ? Math.max(0, rawSim) : 0;
      const hybridScore = Math.round(computeHybridVectorScore(vecScore, entry.kwScore, bm25Weight) * 1000) / 1000;
      if (hybridScore >= minScore || entry.kwScore >= 0.25) {
        const matchType: 'keyword' | 'vector' | 'hybrid' = (
          vecScore >= minScore && entry.kwScore >= 0.08
            ? 'hybrid'
            : vecScore >= minScore
              ? 'vector'
              : 'keyword'
        );
        hits.push({
          docId: entry.doc.id,
          docTitle: entry.doc.title,
          chunkId: entry.chunk.id,
          text: entry.chunk.text,
          score: Math.max(hybridScore, Math.round(entry.kwScore * 1000) / 1000),
          matchType,
        });
      }
    }
    const sorted = hits.sort((a, b) => b.score - a.score);
    const rerankPool = sorted.slice(0, Math.min(sorted.length, Math.max(topK * 3, 8)));
    const getEndpointOrigin = (rawUrl?: string): string => {
      try {
        return rawUrl ? new URL(rawUrl).origin.toLowerCase() : '';
      } catch {
        return '';
      }
    };
    const sameOriginAsEmbed = Boolean(
      vCfg.rerankBaseUrl?.trim()
      && vCfg.baseUrl?.trim()
      && getEndpointOrigin(vCfg.rerankBaseUrl) === getEndpointOrigin(vCfg.baseUrl),
    );
    const safeRerankApiKey = vCfg.rerankApiKey?.trim() || (sameOriginAsEmbed ? vCfg.apiKey.trim() : '');
    if (
      rerankPool.length > 1
      && vCfg.rerankEnabled === true
      && vCfg.rerankBaseUrl?.trim()
      && vCfg.rerankModel?.trim()
      && (safeRerankApiKey || parseLocalNetworkApiBaseUrl(vCfg.rerankBaseUrl))
    ) {
      try {
        const reranked = await fetchRerankScores(
          queryText,
          rerankPool.map((h) => `[${h.docTitle}] ${h.text}`),
          {
            baseUrl: vCfg.rerankBaseUrl,
            apiKey: safeRerankApiKey,
            model: vCfg.rerankModel,
            topN: topK,
          },
          options?.signal,
        );
        if (reranked.length > 0) {
          const reordered: DataBankSearchHit[] = [];
          const usedIdx = new Set<number>();
          for (const rr of reranked) {
            if (rr.index >= 0 && rr.index < rerankPool.length && !usedIdx.has(rr.index)) {
              usedIdx.add(rr.index);
              reordered.push({ ...rerankPool[rr.index], score: Math.round(rr.relevanceScore * 1000) / 1000 });
            }
          }
          if (reordered.length > 0) return reordered.slice(0, topK);
        }
      } catch {
        // Rerank 失败时平滑回退至混合排序结果
      }
    }
    return sorted.slice(0, topK);
  } catch {
    if (options?.signal?.aborted) return [];
    return queryTavernDataBank(queryText, cardId, { topK, sessionKey: options?.sessionKey, extraCardIds: options?.extraCardIds, docsOverride: options?.docsOverride }).map((h) => ({ ...h, matchType: 'keyword' }));
  }
};

export const buildTavernDataBankHybridContextAsync = async (
  queryText: string,
  cardId?: string,
  options?: {
    topK?: number;
    sessionKey?: string;
    extraCardIds?: readonly string[];
    vectorConfig?: TavernVectorConfig;
    docsOverride?: TavernDataBankDoc[];
    embedder?: (texts: string[]) => Promise<number[][]>;
    signal?: AbortSignal;
  },
): Promise<{ context: string; hits: DataBankSearchHit[] }> => {
  const hits = await queryTavernDataBankHybridAsync(queryText, cardId, options);
  if (hits.length === 0) return { context: '', hits: [] };
  const context = [
    '【知识库参考资料（Data Bank 混合检索）】',
    ...hits.map((h) => `[${h.docTitle}${h.matchType === 'hybrid' ? ' · 混合' : h.matchType === 'vector' ? ' · 语义' : ''}] ${h.text}`),
  ].join('\n\n').slice(0, 5_000);
  return { context, hits };
};
