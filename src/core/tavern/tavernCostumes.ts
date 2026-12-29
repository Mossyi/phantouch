// Wave 57: zipAndPngUtils (18.2 KB) 仅在导入 ZIP 立绘包时动态加载，避免拉入 tavern-foundation 首开主块
import { readLargeTavernValue, TAVERN_LARGE_STORAGE_HYDRATED_EVENT, writeLargeTavernValue } from './tavernLargeStorage';
import type { TavernCharacterCard, TavernEmotionKey } from './tavernTypes';

export const TAVERN_COSTUMES_STORAGE_KEY = 'ycy_tavern_costumes_v1';
export const TAVERN_COSTUMES_CHANGED_EVENT = 'ycy:tavern-costumes-changed';
export const MAX_COSTUMES_PER_CARD = 12;
export const MAX_SPRITE_BYTES_PER_FILE = 1_600_000;

export interface TavernCostumeSet {
  name: string;
  sprites: Partial<Record<TavernEmotionKey, string>>;
  updatedAt: number;
}

export interface TavernCardCostumeState {
  activeCostume: string;
  costumes: Record<string, TavernCostumeSet>;
}

export type TavernCostumeStoreMap = Record<string, TavernCardCostumeState>;

const VALID_EMOTIONS = new Set<TavernEmotionKey>([
  'neutral',
  'smile',
  'blush',
  'aroused',
  'angry',
  'sad',
  'shocked',
  'smug',
]);

const FILENAME_EMOTION_ALIASES: Record<string, TavernEmotionKey> = {
  neutral: 'neutral',
  default: 'neutral',
  normal: 'neutral',
  calm: 'neutral',
  idle: 'neutral',
  平静: 'neutral',
  默认: 'neutral',
  smile: 'smile',
  happy: 'smile',
  joy: 'smile',
  laugh: 'smile',
  amusement: 'smile',
  excitement: 'smile',
  gratitude: 'smile',
  optimism: 'smile',
  relief: 'smile',
  微笑: 'smile',
  开心: 'smile',
  高兴: 'smile',
  blush: 'blush',
  shy: 'blush',
  embarrassed: 'blush',
  embarrassment: 'blush',
  nervous: 'blush',
  nervousness: 'blush',
  flustered: 'blush',
  害羞: 'blush',
  脸红: 'blush',
  aroused: 'aroused',
  love: 'aroused',
  desire: 'aroused',
  horny: 'aroused',
  ecstasy: 'aroused',
  lust: 'aroused',
  动情: 'aroused',
  沉沦: 'aroused',
  心动: 'aroused',
  angry: 'angry',
  anger: 'angry',
  annoyed: 'angry',
  annoyance: 'angry',
  mad: 'angry',
  rage: 'angry',
  disgust: 'angry',
  disapproval: 'angry',
  生气: 'angry',
  愤怒: 'angry',
  薄怒: 'angry',
  sad: 'sad',
  sadness: 'sad',
  cry: 'sad',
  crying: 'sad',
  grief: 'sad',
  disappointment: 'sad',
  remorse: 'sad',
  难过: 'sad',
  委屈: 'sad',
  悲伤: 'sad',
  shocked: 'shocked',
  surprise: 'shocked',
  surprised: 'shocked',
  fear: 'shocked',
  confusion: 'shocked',
  realization: 'shocked',
  震惊: 'shocked',
  惊讶: 'shocked',
  错愕: 'shocked',
  smug: 'smug',
  tease: 'smug',
  teasing: 'smug',
  pride: 'smug',
  curiosity: 'smug',
  wink: 'smug',
  playful: 'smug',
  戏谑: 'smug',
  坏笑: 'smug',
  得意: 'smug',
};

const IMAGE_EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

export const mapSpriteFilenameToEmotion = (filename: string): TavernEmotionKey | null => {
  const base = String(filename || '')
    .split('/')
    .pop()
    ?.replace(/\.[^.]+$/, '')
    .trim()
    .toLowerCase();
  if (!base) return null;
  if (FILENAME_EMOTION_ALIASES[base]) return FILENAME_EMOTION_ALIASES[base];
  // 支持 `char_happy_01`、`01-blush` 等带前后缀命名
  const tokens = base.split(/[\s_\-.()（）[\]]+/).filter(Boolean);
  for (const tok of tokens) {
    if (FILENAME_EMOTION_ALIASES[tok]) return FILENAME_EMOTION_ALIASES[tok];
  }
  return null;
};

const bytesToBase64 = (bytes: Uint8Array): string => {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
};

export interface ImportedSpritePackResult {
  costumes: Record<string, Partial<Record<TavernEmotionKey, string>>>;
  importedCount: number;
  skippedCount: number;
  costumeNames: string[];
}

/**
 * ST 1.19 `extensions/expressions` 批量 `.zip` 立绘包导入：
 * - 扁平压缩包（`happy.png`, `blush.webp`）归入 `defaultCostumeName`；
 * - 含子目录的压缩包（`睡衣/happy.png`, `晚礼服/blush.webp`）自动按目录名拆分为多套换装（Costumes）。
 */
export const importSpritePackFromZip = async (
  arrayBuffer: ArrayBuffer,
  defaultCostumeName = '默认立绘',
): Promise<ImportedSpritePackResult> => {
  const { parseZipEntries } = await import('./zipAndPngUtils');
  const entries = await parseZipEntries(arrayBuffer);
  const costumes: Record<string, Partial<Record<TavernEmotionKey, string>>> = {};
  let importedCount = 0;
  let skippedCount = 0;

  const cleanDefault = String(defaultCostumeName || '默认立绘').trim().slice(0, 32) || '默认立绘';

  for (const [rawPath, bytes] of entries.entries()) {
    const cleanPath = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanPath || cleanPath.endsWith('/') || cleanPath.startsWith('__MACOSX/')) continue;
    const extMatch = cleanPath.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    const mime = IMAGE_EXT_MIME[ext];
    if (!mime) continue;
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_SPRITE_BYTES_PER_FILE) {
      skippedCount += 1;
      continue;
    }

    const parts = cleanPath.split('/').filter(Boolean);
    const filename = parts[parts.length - 1] || '';
    const emotion = mapSpriteFilenameToEmotion(filename);
    if (!emotion) {
      skippedCount += 1;
      continue;
    }

    const costumeName = parts.length >= 2
      ? parts[parts.length - 2].trim().slice(0, 32) || cleanDefault
      : cleanDefault;

    if (!costumes[costumeName]) {
      if (Object.keys(costumes).length >= MAX_COSTUMES_PER_CARD) {
        skippedCount += 1;
        continue;
      }
      costumes[costumeName] = {};
    }
    if (!costumes[costumeName][emotion]) {
      costumes[costumeName][emotion] = `data:${mime};base64,${bytesToBase64(bytes)}`;
      importedCount += 1;
    }
  }

  return {
    costumes,
    importedCount,
    skippedCount,
    costumeNames: Object.keys(costumes),
  };
};

const normalizeSprites = (raw: unknown): Partial<Record<TavernEmotionKey, string>> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Partial<Record<TavernEmotionKey, string>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_EMOTIONS.has(k as TavernEmotionKey)) continue;
    if (typeof v !== 'string' || !v.trim()) continue;
    const trimmed = v.trim();
    if (/^(?:data:image\/(?:png|jpeg|jpg|webp|gif);base64,|https?:\/\/)/i.test(trimmed)) {
      out[k as TavernEmotionKey] = trimmed;
    }
  }
  return out;
};

export const normalizeCostumeStoreMap = (raw: unknown): TavernCostumeStoreMap => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: TavernCostumeStoreMap = {};
  for (const [cardId, stateRaw] of Object.entries(raw as Record<string, unknown>).slice(0, 80)) {
    const cleanCardId = String(cardId || '').trim().slice(0, 160);
    if (!cleanCardId || !stateRaw || typeof stateRaw !== 'object' || Array.isArray(stateRaw)) continue;
    const st = stateRaw as Record<string, unknown>;
    const costumesRaw = st.costumes && typeof st.costumes === 'object' && !Array.isArray(st.costumes)
      ? st.costumes as Record<string, unknown>
      : {};
    const costumes: Record<string, TavernCostumeSet> = {};
    for (const [cName, setRaw] of Object.entries(costumesRaw).slice(0, MAX_COSTUMES_PER_CARD)) {
      const cleanName = String(cName || '').trim().slice(0, 32);
      if (!cleanName || !setRaw || typeof setRaw !== 'object' || Array.isArray(setRaw)) continue;
      const obj = setRaw as Record<string, unknown>;
      const sprites = normalizeSprites(obj.sprites);
      if (Object.keys(sprites).length === 0) continue;
      costumes[cleanName] = {
        name: cleanName,
        sprites,
        updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : Date.now(),
      };
    }
    const activeCostume = typeof st.activeCostume === 'string' && costumes[st.activeCostume.trim()]
      ? st.activeCostume.trim()
      : '';
    if (Object.keys(costumes).length > 0 || activeCostume) {
      out[cleanCardId] = { activeCostume, costumes };
    }
  }
  return out;
};

let cachedCostumeRaw: string | null | undefined = undefined;
let cachedCostumeMap: TavernCostumeStoreMap | null = null;
let costumeCacheListenerAttached = false;

const invalidateCostumeCache = () => {
  cachedCostumeRaw = undefined;
  cachedCostumeMap = null;
};

const ensureCostumeCacheListeners = () => {
  if (costumeCacheListenerAttached || typeof window === 'undefined') return;
  costumeCacheListenerAttached = true;
  window.addEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, invalidateCostumeCache);
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key === TAVERN_COSTUMES_STORAGE_KEY || e.key.startsWith(`${TAVERN_COSTUMES_STORAGE_KEY}__`)) {
      invalidateCostumeCache();
    }
  });
};

export const loadTavernCostumeStore = (): TavernCostumeStoreMap => {
  ensureCostumeCacheListeners();
  try {
    const raw = readLargeTavernValue(TAVERN_COSTUMES_STORAGE_KEY);
    if (cachedCostumeMap !== null && raw === cachedCostumeRaw) {
      return cachedCostumeMap;
    }
    const parsed = raw ? normalizeCostumeStoreMap(JSON.parse(raw)) : {};
    cachedCostumeRaw = raw;
    cachedCostumeMap = parsed;
    return parsed;
  } catch {
    return {};
  }
};

export const saveTavernCostumeStore = (map: TavernCostumeStoreMap): boolean => {
  const normalized = normalizeCostumeStoreMap(map);
  const serialized = JSON.stringify(normalized);
  const res = writeLargeTavernValue(TAVERN_COSTUMES_STORAGE_KEY, serialized);
  const ok = res.persisted || res.offloadedToIdb;
  if (ok) {
    cachedCostumeRaw = readLargeTavernValue(TAVERN_COSTUMES_STORAGE_KEY);
    cachedCostumeMap = normalized;
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent(TAVERN_COSTUMES_CHANGED_EVENT, { detail: normalized }));
      } catch {}
    }
  }
  return ok;
};

export const getCardCostumeState = (cardId: string): TavernCardCostumeState => {
  const store = loadTavernCostumeStore();
  return store[cardId] || { activeCostume: '', costumes: {} };
};

export const upsertCardCostume = (
  cardId: string,
  costumeName: string,
  sprites: Partial<Record<TavernEmotionKey, string>>,
  activate = false,
): TavernCardCostumeState => {
  const cleanName = String(costumeName || '').trim().slice(0, 32);
  const store = loadTavernCostumeStore();
  const prev = store[cardId] || { activeCostume: '', costumes: {} };
  if (!cleanName) return prev;
  const mergedSprites = {
    ...(prev.costumes[cleanName]?.sprites || {}),
    ...normalizeSprites(sprites),
  };
  if (Object.keys(mergedSprites).length === 0) return prev;
  const nextCostumes: Record<string, TavernCostumeSet> = {
    ...prev.costumes,
    [cleanName]: { name: cleanName, sprites: mergedSprites, updatedAt: Date.now() },
  };
  const nextState: TavernCardCostumeState = {
    activeCostume: activate ? cleanName : prev.activeCostume,
    costumes: nextCostumes,
  };
  store[cardId] = nextState;
  const normalizedStore = normalizeCostumeStoreMap(store);
  const saved = saveTavernCostumeStore(normalizedStore);
  return saved ? (normalizedStore[cardId] || prev) : prev;
};

export const setCardActiveCostume = (cardId: string, costumeName: string): { ok: boolean; activeCostume: string; message: string } => {
  const store = loadTavernCostumeStore();
  const prev = store[cardId] || { activeCostume: '', costumes: {} };
  const clean = String(costumeName || '').trim();
  if (!clean || /^(?:default|clear|reset|默认|还原)$/i.test(clean)) {
    store[cardId] = { ...prev, activeCostume: '' };
    saveTavernCostumeStore(store);
    return { ok: true, activeCostume: '', message: '已恢复角色默认立绘服装' };
  }
  const names = Object.keys(prev.costumes);
  const exact = names.find((n) => n.toLowerCase() === clean.toLowerCase())
    || names.find((n) => n.toLowerCase().includes(clean.toLowerCase()));
  if (!exact) {
    return {
      ok: false,
      activeCostume: prev.activeCostume,
      message: names.length > 0
        ? `未找到换装「${clean}」，可用套系：${names.join('、')}`
        : '当前角色尚未导入额外换装套系（可在角色卡编辑器导入 .zip 立绘包）',
    };
  }
  store[cardId] = { ...prev, activeCostume: exact };
  saveTavernCostumeStore(store);
  return { ok: true, activeCostume: exact, message: `已切换立绘服装为「${exact}」` };
};

export const deleteCardCostume = (cardId: string, costumeName: string): TavernCardCostumeState => {
  const store = loadTavernCostumeStore();
  const prev = store[cardId] || { activeCostume: '', costumes: {} };
  const nextCostumes = { ...prev.costumes };
  delete nextCostumes[costumeName];
  const nextState: TavernCardCostumeState = {
    activeCostume: prev.activeCostume === costumeName ? '' : prev.activeCostume,
    costumes: nextCostumes,
  };
  store[cardId] = nextState;
  saveTavernCostumeStore(store);
  return nextState;
};

/**
 * 合并角色当前激活换装（Costume）与默认立绘，返回生效的完整表情立绘映射。
 */
export const resolveCardActiveExpressions = (
  card: Pick<TavernCharacterCard, 'id' | 'expressions'>,
): Partial<Record<TavernEmotionKey, string>> => {
  const base = card.expressions || {};
  const state = getCardCostumeState(card.id);
  if (!state.activeCostume || !state.costumes[state.activeCostume]) return base;
  return {
    ...base,
    ...state.costumes[state.activeCostume].sprites,
  };
};
