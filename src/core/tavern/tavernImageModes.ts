/**
 * ST 1.19 多模式伴聊画图引擎 + 画风预设库（对标 `extensions/stable-diffusion/index.js`）
 *
 * 支持：
 * - 6 种语义取景模式：角色全身照 (you) / 面部特写自拍 (face) / 当前场景背景 (background) /
 *   玩家视角 (me) / 最近一楼画面 (last) / 自由短词扩写 (free_extend)；
 * - 6 套精选画风预设（正面起手词 + 负向词一键切换）+ 用户自定义画风持久化；
 * - 交互式生图前 Prompt 预览精修（Interactive Mode）与 `/imagine` 命令解析。
 */

export type TavernImagineMode = 'you' | 'face' | 'background' | 'me' | 'last' | 'free_extend';

export interface TavernImagineModeMeta {
  id: TavernImagineMode;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
  promptPrefix: string;
}

export const TAVERN_IMAGINE_MODES: readonly TavernImagineModeMeta[] = [
  {
    id: 'you',
    label: '角色全身照 (You)',
    shortLabel: '全身照',
    icon: '🧍',
    description: '结合角色外貌、服饰与当前氛围绘制完整全身立绘',
    promptPrefix: 'full body portrait, solo character, detailed outfit and posture',
  },
  {
    id: 'face',
    label: '面部特写自拍 (Face)',
    shortLabel: '特写自拍',
    icon: '🤳',
    description: '聚焦角色神态、眼神、发饰与表情细节的近景特写',
    promptPrefix: 'close-up facial portrait, expressive eyes, shallow depth of field, soft rim lighting',
  },
  {
    id: 'background',
    label: '场景空镜壁纸 (BG)',
    shortLabel: '场景壁纸',
    icon: '🏞️',
    description: '纯环境与氛围空镜（无人物），生成后可一键设为聊天背景',
    promptPrefix: 'scenic environment background, no humans, atmospheric lighting, detailed architecture and weather',
  },
  {
    id: 'last',
    label: '最新一楼画面 (Last)',
    shortLabel: '最新画面',
    icon: '🎬',
    description: '将刚才发生的一幕剧情直接定格为 CG 插图',
    promptPrefix: 'cinematic story CG illustration, dynamic composition, vivid storytelling moment',
  },
  {
    id: 'me',
    label: '玩家视角 / 自我 (Me)',
    shortLabel: '玩家视角',
    icon: '👤',
    description: '以玩家人设形象或第一人称 POV 视角描绘当前瞬间',
    promptPrefix: 'first-person POV perspective, immersive visual novel CG',
  },
  {
    id: 'free_extend',
    label: '自由词扩写 (Free)',
    shortLabel: '自由词',
    icon: '✨',
    description: '输入任意中文/英文短词，结合角色与画风预设生成插图',
    promptPrefix: 'detailed illustration, expressive composition',
  },
];

export interface TavernImageStylePreset {
  id: string;
  name: string;
  badge: string;
  prefix: string;
  negative: string;
  builtIn?: boolean;
}

export const BUILTIN_TAVERN_IMAGE_STYLE_PRESETS: readonly TavernImageStylePreset[] = [
  {
    id: 'anime_rich',
    name: '日系厚涂插画',
    badge: '二次元精品',
    prefix: 'masterpiece, best quality, absurdres, detailed anime illustration, rich painterly shading, luminous eyes',
    negative: 'lowres, bad anatomy, bad hands, extra fingers, watermark, text, blurry, jpeg artifacts',
    builtIn: true,
  },
  {
    id: 'cinematic',
    name: '电影写实光影',
    badge: '胶片质感',
    prefix: 'cinematic film still, 35mm photography, volumetric lighting, realistic skin texture, shallow depth of field, bokeh',
    negative: 'cartoon, anime, 3d render, plastic skin, oversaturated, watermark, text, deformed hands',
    builtIn: true,
  },
  {
    id: 'cel_watercolor',
    name: '水彩赛璐璐',
    badge: '轻小说封面',
    prefix: 'delicate watercolor anime style, soft pastel palette, light novel cover art, airy lighting, clean lineart',
    negative: 'harsh shadows, muddy colors, lowres, bad anatomy, text, signature, cropped',
    builtIn: true,
  },
  {
    id: 'gothic_dark',
    name: '暗黑哥特华丽',
    badge: '冷艳氛围',
    prefix: 'dark gothic fantasy illustration, dramatic chiaroscuro lighting, velvet and lace details, crimson and obsidian accents',
    negative: 'bright neon, chibi, cartoon, lowres, bad anatomy, watermark, blurry',
    builtIn: true,
  },
  {
    id: 'pixel_art',
    name: '精致像素风',
    badge: '复古 RPG',
    prefix: 'high detail 16-bit pixel art illustration, vibrant retro JRPG cutscene, crisp pixel edges, dithering',
    negative: 'blurry, photorealistic, 3d render, smooth gradient, watermark, text',
    builtIn: true,
  },
  {
    id: 'none',
    name: '无画风附加',
    badge: '纯净提示词',
    prefix: '',
    negative: '',
    builtIn: true,
  },
];

const IMAGE_STYLE_SETTINGS_KEY = 'ycy_tavern_image_style_settings_v1';
export const TAVERN_CARD_IMAGE_PROMPTS_KEY = 'ycy_tavern_card_image_prompts_v1';
const MAX_STORED_CARD_IMAGE_PROMPTS = 200;

export interface TavernCardImagePrompt {
  /** 角色专属固定外貌/服饰/画风正面词（防跨轮画图“换头”） */
  positive: string;
  /** 角色专属画图负面词（叠加到当前画风负向词） */
  negative: string;
}

export interface TavernImageStyleSettings {
  activeStyleId: string;
  interactiveMode: boolean;
  /** ST 1.19 interactive_mode：自然语言对话触发生图（如“发张自拍”“画一张…”） */
  naturalChatTrigger?: boolean;
  customStyles: TavernImageStylePreset[];
}

export const DEFAULT_TAVERN_IMAGE_STYLE_SETTINGS: TavernImageStyleSettings = {
  activeStyleId: 'anime_rich',
  interactiveMode: false,
  naturalChatTrigger: false,
  customStyles: [],
};

export const loadTavernImageStyleSettings = (): TavernImageStyleSettings => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_IMAGE_STYLE_SETTINGS };
  try {
    const raw = JSON.parse(localStorage.getItem(IMAGE_STYLE_SETTINGS_KEY) || '{}');
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_TAVERN_IMAGE_STYLE_SETTINGS };
    const customStyles: TavernImageStylePreset[] = Array.isArray(raw.customStyles)
      ? raw.customStyles
          .filter((item: any) => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string')
          .slice(0, 20)
          .map((item: any) => ({
            id: String(item.id).slice(0, 60),
            name: String(item.name).trim().slice(0, 40) || '自定义画风',
            badge: String(item.badge || '自定义').slice(0, 20),
            prefix: String(item.prefix || '').slice(0, 600),
            negative: String(item.negative || '').slice(0, 600),
          }))
      : [];
    return {
      activeStyleId: typeof raw.activeStyleId === 'string' && raw.activeStyleId.trim()
        ? raw.activeStyleId.trim()
        : 'anime_rich',
      interactiveMode: raw.interactiveMode === true,
      naturalChatTrigger: raw.naturalChatTrigger === true,
      customStyles,
    };
  } catch {
    return { ...DEFAULT_TAVERN_IMAGE_STYLE_SETTINGS };
  }
};

export const saveTavernImageStyleSettings = (next: TavernImageStyleSettings): TavernImageStyleSettings => {
  const normalized: TavernImageStyleSettings = {
    activeStyleId: String(next.activeStyleId || 'anime_rich').slice(0, 60),
    interactiveMode: next.interactiveMode === true,
    naturalChatTrigger: next.naturalChatTrigger === true,
    customStyles: Array.isArray(next.customStyles) ? next.customStyles.slice(0, 20) : [],
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(IMAGE_STYLE_SETTINGS_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
};

const readCardImagePromptMap = (): Record<string, TavernCardImagePrompt> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_CARD_IMAGE_PROMPTS_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, TavernCardImagePrompt> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!k || k.length > 120 || !v || typeof v !== 'object') continue;
      const item = v as Partial<TavernCardImagePrompt>;
      const positive = typeof item.positive === 'string' ? item.positive.trim().slice(0, 600) : '';
      const negative = typeof item.negative === 'string' ? item.negative.trim().slice(0, 600) : '';
      if (positive || negative) out[k] = { positive, negative };
    }
    return out;
  } catch {
    return {};
  }
};

export const getCardImagePrompt = (cardId?: string | null): TavernCardImagePrompt => {
  if (!cardId) return { positive: '', negative: '' };
  return readCardImagePromptMap()[cardId] || { positive: '', negative: '' };
};

export const MAX_CARD_IMAGE_PROMPT_LENGTH = 600;

export const saveCardImagePromptChecked = (
  cardId: string,
  patch: Partial<TavernCardImagePrompt>,
): { prompt: TavernCardImagePrompt; saved: boolean } => {
  const normalized: TavernCardImagePrompt = {
    positive: typeof patch.positive === 'string' ? patch.positive.trim().slice(0, MAX_CARD_IMAGE_PROMPT_LENGTH) : '',
    negative: typeof patch.negative === 'string' ? patch.negative.trim().slice(0, MAX_CARD_IMAGE_PROMPT_LENGTH) : '',
  };
  if (!cardId || typeof localStorage === 'undefined') return { prompt: normalized, saved: false };
  const map = readCardImagePromptMap();
  if (normalized.positive || normalized.negative) {
    map[cardId] = normalized;
    const keys = Object.keys(map);
    if (keys.length > MAX_STORED_CARD_IMAGE_PROMPTS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_STORED_CARD_IMAGE_PROMPTS)) {
        if (oldKey !== cardId) delete map[oldKey];
      }
    }
  } else {
    delete map[cardId];
  }
  try {
    localStorage.setItem(TAVERN_CARD_IMAGE_PROMPTS_KEY, JSON.stringify(map));
    return { prompt: normalized, saved: true };
  } catch {
    return { prompt: normalized, saved: false };
  }
};

export const saveCardImagePrompt = (...args: Parameters<typeof saveCardImagePromptChecked>): TavernCardImagePrompt =>
  saveCardImagePromptChecked(...args).prompt;

export const listAllTavernImageStylePresets = (
  settings?: TavernImageStyleSettings,
): TavernImageStylePreset[] => {
  const s = settings || loadTavernImageStyleSettings();
  return [...BUILTIN_TAVERN_IMAGE_STYLE_PRESETS, ...s.customStyles];
};

export const resolveActiveTavernImageStyle = (
  styleId?: string,
  settings?: TavernImageStyleSettings,
): TavernImageStylePreset => {
  const all = listAllTavernImageStylePresets(settings);
  const targetId = styleId || (settings || loadTavernImageStyleSettings()).activeStyleId;
  return all.find((p) => p.id === targetId) || BUILTIN_TAVERN_IMAGE_STYLE_PRESETS[0];
};

/**
 * 按取景模式、角色上下文与画风预设合成高质量最终生图 Prompt 与负向词。
 */
export const composeImaginePrompt = (params: {
  mode: TavernImagineMode;
  charName: string;
  cardId?: string;
  cardAppearancePrompt?: Partial<TavernCardImagePrompt> | null;
  charDescription?: string;
  scenario?: string;
  lastMessage?: string;
  userPersona?: string;
  freeSubject?: string;
  stylePreset?: TavernImageStylePreset | null;
}): { prompt: string; negativePrompt: string } => {
  const modeMeta = TAVERN_IMAGINE_MODES.find((m) => m.id === params.mode) || TAVERN_IMAGINE_MODES[3];
  const style = params.stylePreset ?? resolveActiveTavernImageStyle();
  const resolvedCardPrompt = params.cardAppearancePrompt !== undefined
    ? {
        positive: String(params.cardAppearancePrompt?.positive || '').trim().slice(0, 600),
        negative: String(params.cardAppearancePrompt?.negative || '').trim().slice(0, 600),
      }
    : (params.cardId ? getCardImagePrompt(params.cardId) : { positive: '', negative: '' });
  const cleanSnippet = (text?: string, max = 320) => String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

  const extraFree = cleanSnippet(params.freeSubject, 400);
  let core = '';
  switch (params.mode) {
    case 'you':
      core = [params.charName, cleanSnippet(params.charDescription, 360) || 'expressive anime character', extraFree].filter(Boolean).join(', ');
      break;
    case 'face':
      core = [`${params.charName} close-up face`, cleanSnippet(params.charDescription, 220), extraFree || cleanSnippet(params.lastMessage, 140)].filter(Boolean).join(', ');
      break;
    case 'background':
      core = [extraFree || cleanSnippet(params.scenario, 280) || cleanSnippet(params.lastMessage, 280) || 'atmospheric interior scene', 'no people'].filter(Boolean).join(', ');
      break;
    case 'me':
      core = [cleanSnippet(params.userPersona, 240) || 'protagonist POV', `facing ${params.charName}`, extraFree || cleanSnippet(params.lastMessage, 180)].filter(Boolean).join(', ');
      break;
    case 'free_extend':
      core = `${extraFree || cleanSnippet(params.lastMessage, 260)}, character reference: ${params.charName}`;
      break;
    case 'last':
    default:
      core = `${extraFree || cleanSnippet(params.lastMessage, 360) || cleanSnippet(params.scenario, 260)}, featuring ${params.charName}`;
      break;
  }

  const cardPos = params.mode === 'background' ? '' : resolvedCardPrompt.positive;
  const cardNeg = params.mode === 'background' ? '' : resolvedCardPrompt.negative;
  const prompt = [style.prefix, modeMeta.promptPrefix, cardPos, core].filter((s) => Boolean(s && s.trim())).join(', ').slice(0, 1_500);
  const negativePrompt = [
    style.negative,
    cardNeg,
    params.mode === 'background' ? 'person, character, portrait, face, crowd' : '',
  ].filter(Boolean).join(', ').slice(0, 800);

  return { prompt, negativePrompt };
};

/**
 * 解析 `/imagine` 斜杠命令参数，支持：
 * `/imagine you`、`/imagine face`、`/imagine bg`、`/imagine last`、`/imagine me`、`/imagine 雨夜天台`
 */
export const parseImagineSlashArg = (rawArg: string): { mode: TavernImagineMode; freeSubject: string } => {
  const trimmed = String(rawArg || '').trim();
  if (!trimmed) return { mode: 'last', freeSubject: '' };
  const spaceIdx = trimmed.search(/\s+/);
  const firstToken = (spaceIdx >= 0 ? trimmed.slice(0, spaceIdx) : trimmed).toLowerCase();
  const rest = spaceIdx >= 0 ? trimmed.slice(spaceIdx).trim().slice(0, 400) : '';
  if (firstToken === 'you' || firstToken === 'char' || firstToken === '全身' || firstToken === '全身照') return { mode: 'you', freeSubject: rest };
  if (firstToken === 'face' || firstToken === 'selfie' || firstToken === '自拍' || firstToken === '特写') return { mode: 'face', freeSubject: rest };
  if (firstToken === 'bg' || firstToken === 'background' || firstToken === 'scene' || firstToken === '背景' || firstToken === '壁纸') return { mode: 'background', freeSubject: rest };
  if (firstToken === 'me' || firstToken === 'user' || firstToken === '玩家') return { mode: 'me', freeSubject: rest };
  if (firstToken === 'last' || firstToken === 'now' || firstToken === '最新') return { mode: 'last', freeSubject: rest };
  return { mode: 'free_extend', freeSubject: trimmed.slice(0, 400) };
};

/**
 * ST 1.19 `extensions/stable-diffusion: interactive_mode` 自然语言对话生图意图识别。
 * 仅在较短（<=80字）、非斜杠命令的用户口语请求时触发，避免误判长篇剧情描写。
 */
export const detectNaturalImagineIntent = (
  userText: string,
): { mode: TavernImagineMode; freeSubject: string } | null => {
  const trimmed = String(userText || '').trim();
  if (/^[「『“‘"']/.test(trimmed)) return null;
  if (/(?:别|不必|不许|不要|不用|无需|不需要|没必要|不用再|何必|干嘛|为什么要)[^，。！？!?;；]{0,16}(?:发|来|拍|给|画|生成|配|看)|\b(?:don['’]t|do not|no need to|why would you)\s+(?:send|show|take|draw|generate)\b/i.test(trimmed)) return null;
  if (!trimmed || trimmed.startsWith('/') || trimmed.length > 80) return null;

  if (/(?:发|来|拍|给我|看看).{0,6}(?:自拍|近照|特写|正脸照|照片看看)|(?:send|show|take)\s+(?:me\s+)?(?:a\s+)?(?:selfie|close[- ]?up)/i.test(trimmed)) {
    return { mode: 'face', freeSubject: '' };
  }
  if (/(?:发|来|拍|画|看看).{0,6}(?:全身照|立绘|今天穿搭|穿搭照|全身)|(?:send|show|draw)\s+(?:me\s+)?(?:a\s+)?(?:full[- ]?body|picture of you|photo of you)/i.test(trimmed)) {
    return { mode: 'you', freeSubject: '' };
  }
  if (/(?:画|发|来|看|生成).{0,6}(?:背景图|场景图|风景图|空镜|聊天壁纸|周围环境)|(?:draw|generate|show)\s+(?:the\s+)?(?:background|scenery|environment)/i.test(trimmed)) {
    return { mode: 'background', freeSubject: '' };
  }
  const freeMatch = trimmed.match(/(?:给我画|帮我画|画|生成|配|发|来)(?:一张|一幅|张|幅)(?:图片?|插图|cg|照片)?(?:[:：，,\s]*)(.*)$/i)
    || trimmed.match(/(?:给我画|帮我画)(?:图片?|插图|cg)?(?:[:：，,\s]*)(.*)$/i)
    || trimmed.match(/(?:send me a picture|draw a picture|generate an image)\s*(?:of\s+)?(.*)$/i);
  if (freeMatch) {
    const subject = String(freeMatch[1] || '')
      .replace(/^(?:的|关于|吧|好不好|可以吗|看看|呀|呢)+/, '')
      .replace(/[。！!？?~～]+$/, '')
      .trim()
      .slice(0, 200);
    if (subject.length >= 2) {
      return { mode: 'free_extend', freeSubject: subject };
    }
    return { mode: 'last', freeSubject: '' };
  }
  return null;
};
