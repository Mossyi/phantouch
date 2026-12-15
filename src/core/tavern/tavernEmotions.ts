import { TavernCharacterCard, TavernEmotionKey } from './tavernTypes';
import { resolveCardActiveExpressions } from './tavernCostumes';
import { readLargeTavernValue, writeLargeTavernValue } from './tavernLargeStorage';

export interface TavernEmotionMeta {
  key: TavernEmotionKey;
  label: string;
  icon: string;
  description: string;
  themeColor: string;
}

export const CANONICAL_TAVERN_EMOTIONS: TavernEmotionMeta[] = [
  { key: 'neutral', label: '平静 / 默认', icon: '😐', description: '日常交代剧情与从容对谈', themeColor: 'text-slate-300' },
  { key: 'smile', label: '微笑 / 愉悦', icon: '😊', description: '心情舒畅、感到安心与欢喜', themeColor: 'text-emerald-400' },
  { key: 'blush', label: '害羞 / 脸红', icon: '😳', description: '娇羞避嫌、被调戏时轻咬下唇', themeColor: 'text-pink-400' },
  { key: 'aroused', label: '动情 / 沉沦', icon: '🥵', description: '快感失神、身体发软与呼吸急促', themeColor: 'text-rose-400' },
  { key: 'angry', label: '薄怒 / 严厉', icon: '😠', description: '傲娇气恼、严厉审视与不满抗议', themeColor: 'text-amber-500' },
  { key: 'sad', label: '委屈 / 泪光', icon: '🥺', description: '难过抽泣、心生愧疚与楚楚可怜', themeColor: 'text-sky-400' },
  { key: 'shocked', label: '震惊 / 错愕', icon: '😲', description: '心事被戳穿、突如其来的意外刺激', themeColor: 'text-purple-400' },
  { key: 'smug', label: '戏谑 / 坏笑', icon: '😏', description: '占了上风、狡黠挑弄与胜券在握', themeColor: 'text-violet-400' },
];

export const CANONICAL_TAVERN_EMOTION_MAP: Record<TavernEmotionKey, TavernEmotionMeta> = Object.fromEntries(
  CANONICAL_TAVERN_EMOTIONS.map((meta) => [meta.key, meta]),
) as Record<TavernEmotionKey, TavernEmotionMeta>;

export const TAVERN_EMOTION_KEYS: TavernEmotionKey[] = [
  'neutral',
  'smile',
  'blush',
  'aroused',
  'angry',
  'sad',
  'shocked',
  'smug',
];

const EMOTION_SYNONYM_MAP: Record<string, TavernEmotionKey> = {
  neutral: 'neutral',
  default: 'neutral',
  calm: 'neutral',
  smile: 'smile',
  happy: 'smile',
  joy: 'smile',
  pleased: 'smile',
  blush: 'blush',
  shy: 'blush',
  embarrassed: 'blush',
  aroused: 'aroused',
  horny: 'aroused',
  ecstasy: 'aroused',
  pleasure: 'aroused',
  angry: 'angry',
  rage: 'angry',
  annoyed: 'angry',
  sad: 'sad',
  cry: 'sad',
  crying: 'sad',
  sorrow: 'sad',
  shocked: 'shocked',
  surprised: 'shocked',
  astonished: 'shocked',
  smug: 'smug',
  tease: 'smug',
  teasing: 'smug',
  playful: 'smug',
  平静: 'neutral',
  默认: 'neutral',
  微笑: 'smile',
  开心: 'smile',
  愉悦: 'smile',
  害羞: 'blush',
  脸红: 'blush',
  动情: 'aroused',
  沉沦: 'aroused',
  生气: 'angry',
  愤怒: 'angry',
  薄怒: 'angry',
  难过: 'sad',
  委屈: 'sad',
  悲伤: 'sad',
  震惊: 'shocked',
  惊讶: 'shocked',
  错愕: 'shocked',
  戏谑: 'smug',
  得意: 'smug',
  坏笑: 'smug',
};

const EMOTION_REGEX_MAP: Array<{ key: TavernEmotionKey; regex: RegExp }> = [
  // 动情沉沦优先级最高
  {
    key: 'aroused',
    regex: /(?:娇喘|急促喘息|身体发软|快感|眼神迷离|失神|沉沦|湿润|身体发烫|阵阵发麻|微电流涌过|呻吟|颤抖着|瘫软|潮红扩散|腿根打颤)/i,
  },
  // 害羞脸红
  {
    key: 'blush',
    regex: /(?:脸红|害羞|娇羞|羞耻|羞怯|绯红|咬唇|咬紧下唇|轻咬下唇|视线躲闪|耳尖泛红|耳根发红|双颊滚烫|脸颊发烫|两颊微红|别扭地移开|别过脸去|泛起红晕|红晕|羞得无地自容)/i,
  },
  // 震惊错愕
  {
    key: 'shocked',
    regex: /(?:震惊|错愕|瞪大|愣住|倒吸一口凉气|吃惊|慌乱|手足无措|惊呼|猝不及防|瞳孔地震)/i,
  },
  // 薄怒严厉
  {
    key: 'angry',
    regex: /(?:生气|瞪了|咬牙|薄怒|微怒|不满|冰冷地看着|冷哼|放肆|不知好歹|蹙起眉头|呵斥)/i,
  },
  // 委屈泪光
  {
    key: 'sad',
    regex: /(?:委屈|难过|抽泣|眼眶泛红|泪水|泪光|心痛|哽咽|自责|害怕被丢下|轻声呜咽|垂头丧气|黯然低头|失落地下头)/i,
  },
  // 戏谑坏笑
  {
    key: 'smug',
    regex: /(?:坏笑|嘴角上扬|玩味|轻蔑|戏谑|得意|狡黠|挑眉|自鸣得意|玩味地看着)/i,
  },
  // 微笑愉悦
  {
    key: 'smile',
    regex: /(?:微笑|轻笑|笑眯眯|笑意|温柔|欣慰|忍不住笑|展颜欢笑|笑意盈盈)/i,
  },
];

export interface EmotionDeductionResult {
  emotion: TavernEmotionKey;
  /** 若识别到角色自定义表情标签（如 shy / crying / combat），记录该自定义键名 */
  customExpressionTag?: string;
  cleanedReply: string;
  source: 'tag' | 'hardware' | 'regex' | 'fallback';
}

/**
 * 表情决策：
 * 1. 显式内嵌标签 [emotion:blush] 或 <emotion:blush>，即时捕获并从气泡正文中静默剥离
 * 2. 硬件脉冲进行中时用动情表情
 * 3. 正则与动作关键词启发式分析
 * 4. 缺省回退为 neutral
 * 好感/服从/快感/羞耻数值不再参与，避免已停用的状态栏继续改表情。
 */
export function deduceTavernEmotion(params: {
  reply?: string;
  text?: string;
  hardwareActive?: boolean;
  hasActivePulse?: boolean;
  fallbackEmotion?: TavernEmotionKey;
  cardId?: string;
}): EmotionDeductionResult {
  const rawReply = params.reply ?? params.text ?? '';
  const hardwareActive = params.hardwareActive ?? params.hasActivePulse ?? false;
  const fallback: TavernEmotionKey = params.fallbackEmotion && TAVERN_EMOTION_KEYS.includes(params.fallbackEmotion)
    ? params.fallbackEmotion
    : 'neutral';

  // 1. 显式内嵌标签捕获与清洗（扫描全部标签，支持标准英文/中文表情名及角色自定义差分标签）
  const tagRegex = /(?:<!--\s*EMOTION\s*[:：]\s*([a-zA-Z0-9\u4e00-\u9fff_-]+)\s*-->|\[\s*EMOTION\s*[:：]\s*([a-zA-Z0-9\u4e00-\u9fff_-]+)\s*\]|<\s*EMOTION\s*[:：]\s*([a-zA-Z0-9\u4e00-\u9fff_-]+)\s*>)/gi;
  const customMap = params.cardId ? loadCardCustomExpressions(params.cardId) : {};
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRegex.exec(rawReply)) !== null) {
    const rawKey = (tagMatch[1] || tagMatch[2] || tagMatch[3] || '').toLowerCase().trim();
    const mapped = EMOTION_SYNONYM_MAP[rawKey];
    const hasCustomTag = Boolean(rawKey && customMap[rawKey]?.length);
    if (mapped || hasCustomTag) {
      const cleanedReply = rawReply
        .replace(/(?:<!--\s*EMOTION\s*[:：]\s*[a-zA-Z0-9\u4e00-\u9fff_-]+\s*-->|\[\s*EMOTION\s*[:：]\s*[a-zA-Z0-9\u4e00-\u9fff_-]+\s*\]|<\s*EMOTION\s*[:：]\s*[a-zA-Z0-9\u4e00-\u9fff_-]+\s*>)/gi, '')
        .trim();
      return {
        emotion: mapped || fallback,
        ...(hasCustomTag ? { customExpressionTag: rawKey } : {}),
        cleanedReply,
        source: 'tag',
      };
    }
  }

  // 2. 硬件脉冲触发
  if (hardwareActive) {
    return {
      emotion: 'aroused',
      cleanedReply: rawReply,
      source: 'hardware',
    };
  }

  // 3. 正则语义与动作关键词启发式推导
  for (const { key, regex } of EMOTION_REGEX_MAP) {
    if (regex.test(rawReply)) {
      return { emotion: key, cleanedReply: rawReply, source: 'regex' };
    }
  }

  // 5. 缺省回退
  return {
    emotion: fallback,
    cleanedReply: rawReply,
    source: 'fallback',
  };
}

/**
 * ST 1.19 `extensions/expressions/index.js: DEFAULT_LLM_PROMPT`：
 * 构造超轻量单字情绪分类提示词，用于文言/含蓄/隐喻回复的精准差分立绘切换。
 */
export function buildLlmEmotionClassifyPrompt(
  replyText: string,
  availableKeys?: TavernEmotionKey[],
): { systemPrompt: string; userPrompt: string } {
  const validKeys = availableKeys && availableKeys.length > 0
    ? availableKeys.filter((k) => TAVERN_EMOTION_KEYS.includes(k))
    : TAVERN_EMOTION_KEYS;
  const labels = (validKeys.length > 0 ? validKeys : TAVERN_EMOTION_KEYS).join(', ');
  return {
    systemPrompt: `Classify the character's dominant emotion in the message. Reply with ONLY ONE label from this list: ${labels}. Do not explain or output punctuation.`,
    userPrompt: String(replyText || '').trim().slice(-1_200),
  };
}

/**
 * 解析 LLM 返回的情绪标签（支持英文同义词与中文标签，自动校验是否在可用差分范围内）。
 */
export function parseLlmEmotionLabel(
  raw: string,
  allowedKeys?: TavernEmotionKey[],
): TavernEmotionKey | null {
  const cleaned = String(raw || '')
    .replace(/<(think|thinking|thought|reasoning|analysis)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .trim()
    .toLowerCase();
  if (!cleaned) return null;
  const allowed = allowedKeys && allowedKeys.length > 0 ? new Set(allowedKeys) : null;
  const tokens = cleaned.split(/[\s,.;:!?'"`()\[\]{}\n，。！？：；“”‘’]+/).filter(Boolean);
  for (const tok of tokens) {
    const mapped = EMOTION_SYNONYM_MAP[tok];
    if (mapped && (!allowed || allowed.has(mapped))) {
      return mapped;
    }
  }
  for (const [alias, key] of Object.entries(EMOTION_SYNONYM_MAP)) {
    if (cleaned.includes(alias) && (!allowed || allowed.has(key))) {
      return key;
    }
  }
  return null;
}

/**
 * 解析当前角色卡应展示的表情立绘图片：
 * 优先匹配 card.expressions[emotion]
 * 若未配置，回退至 card.expressions.neutral
 * 若仍未配置，回退至 card.avatar，始终返回安全字符串（图片或Emoji）
 */
export function resolveActiveCardSprite(
  card: TavernCharacterCard | null | undefined,
  emotion: TavernEmotionKey = 'neutral',
): string {
  if (!card) return '';
  const merged = resolveCardActiveExpressions(card);

  // 1. 指定情绪立绘（优先当前激活换装 Costume）
  if (typeof merged[emotion] === 'string' && merged[emotion]!.trim()) {
    return merged[emotion]!.trim();
  }

  // 2. 默认平静立绘
  if (typeof merged.neutral === 'string' && merged.neutral!.trim()) {
    return merged.neutral!.trim();
  }

  // 3. 主头像（图片或Emoji）
  return card.avatar || '';
}

// ============================================================
// ST 1.19 `extensions/expressions`: 自定义表情标签 + 同表情多立绘轮换
// ============================================================

export const TAVERN_CUSTOM_EXPRESSIONS_KEY = 'ycy_tavern_custom_expressions_v1';
export type TavernCardCustomExpressionsMap = Record<string, string[]>;

const sanitizeExpressionTag = (raw: string): string => (
  String(raw || '').trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff_-]/g, '').slice(0, 32)
);

let cachedCustomExprRaw: string | null = null;
let cachedCustomExprStore: Record<string, TavernCardCustomExpressionsMap> = {};

const readAllCustomExpressionStores = (): Record<string, TavernCardCustomExpressionsMap> => {
  const raw = readLargeTavernValue(TAVERN_CUSTOM_EXPRESSIONS_KEY);
  if (!raw) {
    cachedCustomExprRaw = null;
    cachedCustomExprStore = {};
    return cachedCustomExprStore;
  }
  if (raw === cachedCustomExprRaw) return cachedCustomExprStore;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    cachedCustomExprRaw = raw;
    cachedCustomExprStore = parsed as Record<string, TavernCardCustomExpressionsMap>;
    return cachedCustomExprStore;
  } catch {
    return {};
  }
};

export const loadCardCustomExpressions = (cardId?: string | null): TavernCardCustomExpressionsMap => {
  if (!cardId) return {};
  const rawMap = readAllCustomExpressionStores()[cardId];
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
  const clean: TavernCardCustomExpressionsMap = {};
  for (const [tag, list] of Object.entries(rawMap).slice(0, 32)) {
    const safeTag = sanitizeExpressionTag(tag);
    if (!safeTag || !Array.isArray(list)) continue;
    const urls = [...new Set(list.filter((u): u is string => typeof u === 'string' && Boolean(u.trim())).map((u) => u.trim()))].slice(0, 8);
    if (urls.length > 0) clean[safeTag] = urls;
  }
  return clean;
};

export const saveCardCustomExpressions = (
  cardId: string,
  map: TavernCardCustomExpressionsMap,
): TavernCardCustomExpressionsMap => {
  const clean: TavernCardCustomExpressionsMap = {};
  for (const [tag, list] of Object.entries(map).slice(0, 32)) {
    const safeTag = sanitizeExpressionTag(tag);
    if (!safeTag || !Array.isArray(list)) continue;
    const urls = [...new Set(list.filter((u): u is string => typeof u === 'string' && Boolean(u.trim())).map((u) => u.trim()))].slice(0, 8);
    if (urls.length > 0) clean[safeTag] = urls;
  }
  if (cardId) {
    try {
      const all = { ...readAllCustomExpressionStores() };
      if (Object.keys(clean).length > 0) all[cardId] = clean;
      else delete all[cardId];
      const serialized = JSON.stringify(all);
      const res = writeLargeTavernValue(TAVERN_CUSTOM_EXPRESSIONS_KEY, serialized);
      if (res.persisted || res.offloadedToIdb) {
        cachedCustomExprRaw = serialized;
        cachedCustomExprStore = all;
      }
    } catch {}
  }
  return clean;
};

export const addCardCustomExpressionSprite = (
  cardId: string,
  tag: string,
  spriteUrl: string,
): TavernCardCustomExpressionsMap => {
  const safeTag = sanitizeExpressionTag(tag);
  const url = String(spriteUrl || '').trim();
  const current = loadCardCustomExpressions(cardId);
  if (!safeTag || !url) return current;
  const list = current[safeTag] ? [...current[safeTag]] : [];
  if (!list.includes(url)) list.push(url);
  return saveCardCustomExpressions(cardId, { ...current, [safeTag]: list.slice(0, 8) });
};

export const removeCardCustomExpressionSprite = (
  cardId: string,
  tag: string,
  index?: number,
): TavernCardCustomExpressionsMap => {
  const safeTag = sanitizeExpressionTag(tag);
  const current = { ...loadCardCustomExpressions(cardId) };
  if (!safeTag || !current[safeTag]) return current;
  if (index === undefined) {
    delete current[safeTag];
  } else {
    const next = current[safeTag].filter((_, i) => i !== index);
    if (next.length > 0) current[safeTag] = next;
    else delete current[safeTag];
  }
  return saveCardCustomExpressions(cardId, current);
};

export const listCardAvailableExpressionTags = (cardId?: string | null): string[] => {
  const customKeys = Object.keys(loadCardCustomExpressions(cardId));
  return [...new Set([...TAVERN_EMOTION_KEYS, ...customKeys])];
};

/**
 * 支持自定义标签与多图轮换的立绘解析器（同一表情绑定多张图时按 seed/轮次确定性轮换或随机抽取）。
 */
export const resolveCardSpriteWithVariants = (
  card: TavernCharacterCard | null | undefined,
  emotion: TavernEmotionKey = 'neutral',
  options?: { customTag?: string; seed?: number },
): string => {
  if (!card) return '';
  const customMap = loadCardCustomExpressions(card.id);
  const pickFrom = (list?: readonly string[]): string | null => {
    if (!list || list.length === 0) return null;
    const idx = typeof options?.seed === 'number' && Number.isFinite(options.seed)
      ? Math.abs(Math.round(options.seed)) % list.length
      : Math.floor(Math.random() * list.length);
    return list[idx] || list[0] || null;
  };
  if (options?.customTag) {
    const hit = pickFrom(customMap[sanitizeExpressionTag(options.customTag)]);
    if (hit) return hit;
  }
  const canonicalVariants = customMap[emotion];
  if (canonicalVariants && canonicalVariants.length > 0) {
    const explicitBase = resolveCardActiveExpressions(card)[emotion]?.trim() || '';
    const pool = explicitBase && !canonicalVariants.includes(explicitBase)
      ? [explicitBase, ...canonicalVariants]
      : canonicalVariants;
    const hit = pickFrom(pool);
    if (hit) return hit;
  }
  return resolveActiveCardSprite(card, emotion);
};
