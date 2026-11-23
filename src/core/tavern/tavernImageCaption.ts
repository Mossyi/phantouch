import { LLMClient } from '../ai/llmClient';
import { LLMConfig } from '../../types';
import { TavernModelConfig } from './tavernTypes';

const DEFAULT_CAPTION_PROMPT = '请用简洁客观的中文描述这张图片的关键画面、人物神态、服装、场景与文字信息（120字以内），不要脑补画面外的内容。';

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
): Promise<string> => {
  if (!imageDataUrl || !/^data:image\/|^https?:\/\//i.test(imageDataUrl)) return '';
  const client = new LLMClient(config, {
    hardwareToolsEnabled: false,
    generation: {
      topP: 0.7,
      maxTokens: 220,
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
        content: DEFAULT_CAPTION_PROMPT,
        timestamp: Date.now(),
        images: [imageDataUrl],
      },
    ],
    [],
    '你是一个精准的图像描述助手，仅输出画面本身可见的客观描述。',
    signal,
    undefined,
    { forceCustomSystemPrompt: true },
  );
  return res.reply.replace(/\s+/g, ' ').trim().slice(0, 500);
};

export const formatImageCaptionsForContext = (captions?: string[]): string => {
  if (!Array.isArray(captions) || captions.length === 0) return '';
  const clean = captions.map((c) => c.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  return clean.map((c, idx) => (clean.length > 1 ? `[附图${idx + 1}描述：${c}]` : `[图片描述：${c}]`)).join('\n');
};
