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
  return { preset, prompt: rawPrompt, template };
};

export const loadTavernImageCaptionConfig = (): TavernImageCaptionConfig => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_CAPTION_CONFIG };
  try {
    return normalizeTavernImageCaptionConfig(JSON.parse(localStorage.getItem(TAVERN_CAPTION_CONFIG_KEY) || '{}'));
  } catch {
    return { ...DEFAULT_TAVERN_CAPTION_CONFIG };
  }
};

export const saveTavernImageCaptionConfig = (value: Partial<TavernImageCaptionConfig>): TavernImageCaptionConfig => {
  const normalized = normalizeTavernImageCaptionConfig(value);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_CAPTION_CONFIG_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
};

/**
 * ST 1.19 `extensions/caption` 自动识图描述：
 * 将用户上传的图片转为紧凑文本描述，存入消息 `imageCaptions`，
 * 让纯文本聊天模型或超长历史（图片已被剥离节省流量时）依然保留画面记忆。
 */
export const generateTavernImageCaption = async (
  imageDataUrl: string,
  config: LLMConfig,
  tavernModelConfig?: TavernModelConfig,
  signal?: AbortSignal,
  captionConfigOverride?: Partial<TavernImageCaptionConfig>,
): Promise<string> => {
  if (!imageDataUrl || !/^data:image\/|^https?:\/\//i.test(imageDataUrl)) return '';
  const capCfg = captionConfigOverride
    ? normalizeTavernImageCaptionConfig({ ...loadTavernImageCaptionConfig(), ...captionConfigOverride })
    : loadTavernImageCaptionConfig();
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
        content: capCfg.prompt,
        timestamp: Date.now(),
        images: [imageDataUrl],
      },
    ],
    [],
    '你是一个精准的图像描述助手，仅输出画面本身可见的描述。',
    signal,
    undefined,
    { forceCustomSystemPrompt: true },
  );
  return res.reply.replace(/\s+/g, ' ').trim().slice(0, 500);
};

export const formatImageCaptionsForContext = (
  captions?: string[],
  context?: { user?: string; char?: string; templateOverride?: string },
): string => {
  if (!Array.isArray(captions) || captions.length === 0) return '';
  const clean = captions.map((c) => c.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  const tpl = context?.templateOverride?.trim() || loadTavernImageCaptionConfig().template;
  const user = context?.user?.trim() || '玩家';
  const char = context?.char?.trim() || '角色';
  return clean.map((c, idx) => {
    const rendered = tpl
      .replace(/\{\{\s*user\s*\}\}/gi, user)
      .replace(/\{\{\s*char\s*\}\}/gi, char)
      .replace(/\{\{\s*caption\s*\}\}/gi, c);
    return clean.length > 1 && rendered === `[图片描述：${c}]` ? `[附图${idx + 1}描述：${c}]` : rendered;
  }).join('\n');
};
