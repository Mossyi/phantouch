import { LLMClient } from '../ai/llmClient';
import { LLMConfig } from '../../types';
import { TavernModelConfig } from './tavernTypes';

export const TAVERN_CAPTION_CONFIG_KEY = 'ycy_tavern_caption_config_v1';

export type TavernCaptionPresetId = 'objective' | 'literary' | 'ocr' | 'custom';

export interface TavernImageCaptionConfig {
  preset: TavernCaptionPresetId;
  prompt: string;
  /** ST 1.19 `extensions/caption: template`（支持 {{caption}}、{{user}}、{{char}}） */
  template: string;
  /** ST 1.19 `extensions/caption: refine_mode`（发图或补配识图后弹出可编辑确认框，微调细节再写入上下文） */
  refineMode?: boolean;
}

export const TAVERN_CAPTION_PRESETS: Record<Exclude<TavernCaptionPresetId, 'custom'>, { label: string; prompt: string }> = {
  objective: {
    label: '客观详述（默认）',
    prompt: '请用简洁客观的中文描述这张图片的关键画面、人物神态、服装、场景与文字信息（120字以内），不要脑补画面外的内容。',
  },
  literary: {
    label: '二次元 / 轻小说氛围',
    prompt: '请用富有画面感的中文轻小说笔触描写这张图片的人物神态、衣着细节、光影构图与情绪氛围（150字以内），忠实于画面所见。',
  },
  ocr: {
    label: '文字 / 截图提取优先',
    prompt: '请优先准确提取这张图片中的全部可见文字、聊天截图或界面信息，再简述配图内容（200字以内）。',
  },
};

export const DEFAULT_TAVERN_CAPTION_CONFIG: TavernImageCaptionConfig = {
  preset: 'objective',
  prompt: TAVERN_CAPTION_PRESETS.objective.prompt,
  template: '[图片描述：{{caption}}]',
  refineMode: false,
};

export const normalizeTavernImageCaptionConfig = (value: unknown): TavernImageCaptionConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<TavernImageCaptionConfig>
    : {};
  const preset: TavernCaptionPresetId = (
    raw.preset === 'literary' || raw.preset === 'ocr' || raw.preset === 'custom' ? raw.preset : 'objective'
  );
  const rawPrompt = typeof raw.prompt === 'string' && raw.prompt.trim()
    ? raw.prompt.trim().slice(0, 800)
    : (preset === 'custom' ? DEFAULT_TAVERN_CAPTION_CONFIG.prompt : TAVERN_CAPTION_PRESETS[preset].prompt);
  let template = typeof raw.template === 'string' && raw.template.trim()
    ? raw.template.trim().slice(0, 240)
    : DEFAULT_TAVERN_CAPTION_CONFIG.template;
  if (!/\{\{\s*caption\s*\}\}/i.test(template)) {
    template = `${template} {{caption}}`;
  }
  return { preset, prompt: rawPrompt, template, refineMode: raw.refineMode === true };
};

export const loadTavernImageCaptionConfig = (): TavernImageCaptionConfig => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_CAPTION_CONFIG };
  try {
    return normalizeTavernImageCaptionConfig(JSON.parse(localStorage.getItem(TAVERN_CAPTION_CONFIG_KEY) || '{}'));
  } catch {
    return { ...DEFAULT_TAVERN_CAPTION_CONFIG };
  }
};

const mergeCaptionConfigOverride = (
  base: TavernImageCaptionConfig,
  override?: Partial<TavernImageCaptionConfig>,
): TavernImageCaptionConfig => {
  if (!override) return base;
  const switchingPresetWithoutPrompt = Boolean(
    override.preset
    && override.preset !== 'custom'
    && override.preset !== base.preset
    && override.prompt === undefined,
  );
  return normalizeTavernImageCaptionConfig({
    ...base,
    ...override,
    ...(switchingPresetWithoutPrompt ? { prompt: TAVERN_CAPTION_PRESETS[override.preset as Exclude<TavernCaptionPresetId, 'custom'>].prompt } : {}),
  });
};

export const saveTavernImageCaptionConfig = (value: Partial<TavernImageCaptionConfig>): TavernImageCaptionConfig => {
  const normalized = mergeCaptionConfigOverride(loadTavernImageCaptionConfig(), value);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_CAPTION_CONFIG_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
};

/**
 * ST 1.19 `extensions/caption`: 展开识图提示词模板中的 `{{char}}` / `{{user}}` 宏，
 * 允许用户编写角色视角或自定义风格的识图指令。
 */
export const renderTavernCaptionPrompt = (
  rawPrompt: string,
  context?: { user?: string; char?: string },
): string => {
  const prompt = String(rawPrompt || '').trim() || DEFAULT_TAVERN_CAPTION_CONFIG.prompt;
  const user = context?.user?.trim() || '玩家';
  const char = context?.char?.trim() || '角色';
  return prompt.replace(/\{\{\s*(user|char)\s*\}\}/gi, (_m, key: string) => (
    key.toLowerCase() === 'user' ? user : char
  ));
};

/**
 * ST 1.19 `extensions/caption` 自动识图描述：
 * 将用户上传的图片转为紧凑文本描述，存入消息 `imageCaptions`，
 * 让纯文本聊天模型或超长历史（图片已被剥离节省流量时）依然保留画面记忆。
 */
const isPrivateOrLocalHostname = (hostname: string): boolean => {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
};

export const generateTavernImageCaption = async (
  imageDataUrl: string,
  config: LLMConfig,
  tavernModelConfig?: TavernModelConfig,
  signal?: AbortSignal,
  captionConfigOverride?: Partial<TavernImageCaptionConfig>,
  macroContext?: { user?: string; char?: string },
): Promise<string> => {
  if (signal?.aborted) return '';
  if (typeof imageDataUrl !== 'string') return '';
  const trimmedUrl = imageDataUrl.trim();
  let normalizedImageUrl = '';
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(trimmedUrl)) {
    const commaIdx = trimmedUrl.indexOf(',');
    const b64 = commaIdx >= 0 ? trimmedUrl.slice(commaIdx + 1).trim() : '';
    if (!b64 || trimmedUrl.length > 18_000_000) return '';
    // 统一 data:image/... 前缀为小写，避免上游大小写敏感校验丢弃图片
    normalizedImageUrl = `${trimmedUrl.slice(0, commaIdx + 1).toLowerCase()}${b64}`;
  } else {
    try {
      const parsed = new URL(trimmedUrl);
      if (
        parsed.protocol !== 'https:'
        || parsed.username
        || parsed.password
        || isPrivateOrLocalHostname(parsed.hostname)
        || trimmedUrl.length > 4096
      ) {
        return '';
      }
      normalizedImageUrl = parsed.toString();
    } catch {
      return '';
    }
  }
  const capCfg = mergeCaptionConfigOverride(loadTavernImageCaptionConfig(), captionConfigOverride);
  const renderedPrompt = renderTavernCaptionPrompt(capCfg.prompt, macroContext);
  const client = new LLMClient(config, {
    hardwareToolsEnabled: false,
    generation: {
      topP: 0.7,
      maxTokens: 260,
      historyMessages: 2,
      protocol: tavernModelConfig?.protocol,
      customHeaders: tavernModelConfig?.customHeaders,
      excludeBodyParams: tavernModelConfig?.excludeBodyParams,
    },
  });
  const res = await client.sendMessage(
    [
      {
        id: 'caption_req',
        role: 'user',
        content: renderedPrompt,
        timestamp: Date.now(),
        images: [normalizedImageUrl],
      },
    ],
    [],
    '你是一个精准的图像描述助手，仅输出画面本身可见的描述。',
    signal,
    undefined,
    { forceCustomSystemPrompt: true },
  );
  return String(res?.reply || '').replace(/\s+/g, ' ').trim().slice(0, 500);
};

export const formatImageCaptionsForContext = (
  captions?: string[],
  context?: { user?: string; char?: string; templateOverride?: string },
): string => {
  if (!Array.isArray(captions) || captions.length === 0) return '';
  const clean = captions
    .filter((c): c is string => typeof c === 'string')
    .map((c) => c.trim())
    .filter(Boolean);
  if (clean.length === 0) return '';
  let tpl = typeof context?.templateOverride === 'string' && context.templateOverride.trim()
    ? context.templateOverride.trim().slice(0, 240)
    : loadTavernImageCaptionConfig().template;
  if (!/\{\{\s*caption\s*\}\}/i.test(tpl)) {
    tpl = `${tpl} {{caption}}`;
  }
  const user = context?.user?.trim() || '玩家';
  const char = context?.char?.trim() || '角色';
  return clean.map((c, idx) => {
    // 单遍函数式替换，彻底杜绝 $& / $$ 损坏与 user/char 中嵌套 {{caption}} 串扰
    const rendered = tpl.replace(/\{\{\s*(user|char|caption)\s*\}\}/gi, (_m, key: string) => {
      const k = key.toLowerCase();
      if (k === 'user') return user;
      if (k === 'char') return char;
      return c;
    });
    return clean.length > 1 && rendered === `[图片描述：${c}]` ? `[附图${idx + 1}描述：${c}]` : rendered;
  }).join('\n');
};
