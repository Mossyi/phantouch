import { LLMClient } from '../../core/ai/llmClient';
import { buildTavernAuxiliaryLlmGenerationOptions } from '../../core/tavern/tavernConnectionProfiles';
import { getCardImagePrompt } from '../../core/tavern/tavernImageModes';
import type { LLMConfig } from '../../types';
import type {
  TavernCharacterCard,
  TavernEmotionKey,
  TavernImageModelConfig,
  TavernModelConfig,
} from '../../core/tavern/tavernTypes';

export type TavernAiSingleFieldKey =
  | 'name'
  | 'tag'
  | 'description'
  | 'personality'
  | 'scenario'
  | 'firstMessage'
  | 'mesExamples'
  | 'systemPromptAddon'
  | 'detailedDescription'
  | 'suggestedReplies'
  | 'lorebook';

export type TavernLlmBaseConfig = LLMConfig;

export const TAVERN_AI_FIELD_DISPLAY_NAMES: Record<TavernAiSingleFieldKey, string> = {
  name: '角色名',
  tag: '标签',
  description: '角色介绍',
  personality: '性格特点',
  scenario: '初始场景',
  firstMessage: '首条开场白',
  mesExamples: '对话范例',
  systemPromptAddon: '系统补充指令',
  detailedDescription: '详细描述',
  suggestedReplies: '建议回复',
  lorebook: '世界书条目',
};

const buildCharacterSummary = (card: TavernCharacterCard): string => {
  const parts: string[] = [];
  if (card.name.trim()) parts.push(`【角色名称】：${card.name.trim()}`);
  if (card.tag.trim()) parts.push(`【分类标签】：${card.tag.trim()}`);
  const intro = (card.introduction || card.description || '').trim();
  if (intro) parts.push(`【角色简介】：${intro}`);
  if (card.personality.trim()) parts.push(`【性格人设】：${card.personality.trim()}`);
  if (card.scenario.trim()) parts.push(`【初始场景】：${card.scenario.trim()}`);
  if (card.detailedDescription?.trim()) parts.push(`【详细设定】：${card.detailedDescription.trim()}`);
  if (card.firstMessage.trim()) parts.push(`【首条开场白】：${card.firstMessage.trim()}`);
  return parts.length > 0 ? `当前已有的人设背景信息如下：\n${parts.join('\n')}` : '（目前尚未填写其他设定，请自由发挥一位富有二次元魅力的人设）';
};

const executeAiCardCompletion = async (params: {
  tavernConfig: TavernModelConfig;
  llmConfig: TavernLlmBaseConfig;
  promptText: string;
  systemPromptText: string;
  writerId: string;
  writerName: string;
  writerDesc: string;
  signal?: AbortSignal;
}): Promise<string> => {
  const { tavernConfig, llmConfig, promptText, systemPromptText, writerId, writerName, writerDesc, signal } = params;
  if (tavernConfig.provider === 'dzmm') {
    const { DZMMApiClient } = await import('../../core/tavern/dzmmApiClient');
    const writerCard: TavernCharacterCard = {
      id: writerId,
      name: writerName,
      avatar: '🪄',
      tag: '设定辅助',
      description: writerDesc,
      personality: '文笔精炼生动，严格遵循输出要求。',
      scenario: '协助构思人设细节。',
      firstMessage: '准备就绪。',
      hardwareEnchanted: false,
      creator: '役次元',
      source: 'preset',
    };
    return await DZMMApiClient.chatWithCard({
      apiToken: tavernConfig.apiKey,
      model: tavernConfig.model,
      userName: tavernConfig.userName,
      card: writerCard,
      messages: [{ role: 'user', content: promptText }],
      systemPrompt: systemPromptText,
      signal,
    });
  }
  const useCustomModel = tavernConfig.provider === 'custom';
  const client = new LLMClient({
    ...(llmConfig as any),
    apiKey: useCustomModel ? tavernConfig.apiKey : llmConfig.apiKey,
    baseUrl: useCustomModel ? tavernConfig.baseUrl : llmConfig.baseUrl,
    model: useCustomModel ? tavernConfig.model : llmConfig.model,
    selectedPersonaId: 'custom',
  }, {
    hardwareToolsEnabled: false,
    generation: buildTavernAuxiliaryLlmGenerationOptions(tavernConfig),
  });
  const result = await client.sendMessage([{
    id: `${writerId}_${Date.now()}`,
    role: 'user',
    content: promptText,
    timestamp: Date.now(),
  }], [], systemPromptText, signal);
  return result.reply;
};

/**
 * Wave 72: 角色卡冷路径 AI 全卡生成运行时（按需动态加载，避免静态捆绑 LLMClient 与 CardWriter）。
 */
export const runGenerateTavernCardRuntime = async (params: {
  brief: string;
  tavernConfig: TavernModelConfig;
  llmConfig: TavernLlmBaseConfig;
  signal: AbortSignal;
}): Promise<TavernCharacterCard | null> => {
  const {
    buildTavernCardWriterRequest,
    parseAIGeneratedTavernCard,
    TAVERN_CARD_WRITER_SYSTEM_PROMPT,
  } = await import('../../core/tavern/tavernCardWriter');
  const requestText = buildTavernCardWriterRequest(params.brief);
  const reply = await executeAiCardCompletion({
    tavernConfig: params.tavernConfig,
    llmConfig: params.llmConfig,
    promptText: requestText,
    systemPromptText: TAVERN_CARD_WRITER_SYSTEM_PROMPT,
    writerId: 'ai_card_writer',
    writerName: 'AI 角色卡工坊',
    writerDesc: '专业 SillyTavern Character Card V2 角色设计师。',
    signal: params.signal,
  });
  if (params.signal.aborted) return null;
  const card = parseAIGeneratedTavernCard(reply);
  if (!card) throw new Error('AI 返回的角色卡字段不完整，请重试或补充更具体的需求');
  return card;
};

/**
 * Wave 72: 角色卡编辑工坊单字段 AI 润色/生成运行时（按需动态加载）。
 */
export const runGenerateSingleCardFieldRuntime = async (params: {
  card: TavernCharacterCard;
  fieldKey: TavernAiSingleFieldKey;
  tavernConfig: TavernModelConfig;
  llmConfig: TavernLlmBaseConfig;
  signal: AbortSignal;
}): Promise<{ cleaned: string; displayName: string }> => {
  const { card, fieldKey } = params;
  const summary = buildCharacterSummary(card);
  const systemPrompt = '你是一位专业的二次元角色设定与剧情编剧大师，熟悉 SillyTavern 角色卡设定。请直接输出最终内容，严禁带有多余的问候、前言、解释或 Markdown 代码块标记（如 ```）。';
  let prompt = '';

  switch (fieldKey) {
    case 'name':
      prompt = `${summary}\n\n请为该角色起一个富有魅力、契合人设的精美名字（可包含中文译名或中英文名）。${card.name.trim() ? `用户当前草稿名字为【${card.name}】，可在此基础上美化润色。` : ''}\n只输出名字本身，不要任何引号、括号或多余说明。`;
      break;
    case 'tag':
      prompt = `${summary}\n\n请为该角色总结构思 2 到 4 个最核心的标签属性，使用英文正斜杠 / 分隔（例如：傲娇/机娘/青梅竹马）。只输出标签文本，不要多余说明。`;
      break;
    case 'description':
      prompt = `${summary}\n\n${card.description.trim() ? `用户已有草稿：【${card.description}】\n请在此基础上润色丰富` : '请为该角色编写'}一段引人入胜的角色卡简介（展示给用户，约100~200字），概括其身份定位、外貌特征与核心魅力。直接输出简介正文。`;
      break;
    case 'personality':
      prompt = `${summary}\n\n${card.personality.trim() ? `用户已有草稿：【${card.personality}】\n请在此基础上润色丰富` : '请为该角色详细设定'}性格特征、心理机制、待人处事方式与说话习惯风格（如傲娇、毒舌、粘人、理性等）。直接输出性格描写文本。`;
      break;
    case 'scenario':
      prompt = `${summary}\n\n${card.scenario.trim() ? `用户已有草稿：【${card.scenario}】\n请在此基础上润色丰富` : '请为该角色设计'}初次相遇或故事开端时的初始场景与背景设定（包括环境氛围、双方所处情境、事件契机）。直接输出场景文本。`;
      break;
    case 'firstMessage':
      prompt = `${summary}\n\n请为该角色创作极富代入感的首条开场白！动作和神态心理描写用星号包裹（如 *轻咬嘴唇，微微移开视线*），角色台词用中文双引号包裹。开场需要生动引出互动并给用户留下回复空间。直接输出开场白正文，不要加前缀。`;
      break;
    case 'mesExamples':
      prompt = `${summary}\n\n请为该角色编写一段代表性的对话范例，展示其性格与说话方式。严格按照 SillyTavern 标准范例格式：\n<START>\n{{user}}: （玩家的互动或发言）\n{{char}}: （角色的回应，包含动作描写与台词）\n直接输出范例文本，不要额外解释。`;
      break;
    case 'systemPromptAddon':
      prompt = `${summary}\n\n请为该角色编写系统补充指令（System Prompt Addon），规范 AI 在扮演该角色时的说话口吻、行为底线、特定称呼习惯与沉浸式要求。直接输出指令条目。`;
      break;
    case 'detailedDescription':
      prompt = `${summary}\n\n${card.detailedDescription?.trim() ? `用户已有草稿：【${card.detailedDescription}】\n请在此基础上丰富` : '请为该角色撰写'}详细背景档案（外貌身材、日常穿着、过往经历、隐秘爱好与弱点）。直接输出详细设定文本。`;
      break;
    case 'suggestedReplies':
      prompt = `${summary}\n\n${card.firstMessage ? `开场白：${card.firstMessage}\n` : ''}请为玩家构思 3 到 4 条接下来可以回复的内容（每行一条，玩家第一人称视角），涵盖不同互动态度。每行一条直接输出。`;
      break;
    case 'lorebook':
      prompt = `${summary}\n\n请为该角色构思一条扩充世界观的专属世界书条目。必须严格以 JSON 格式输出，包含 keywords 数组和 content 文本：\n{"keywords": ["关键词1", "关键词2"], "content": "条目详细剧情设定内容"}\n只输出合法的 JSON 代码，不要任何额外说明。`;
      break;
  }

  const reply = await executeAiCardCompletion({
    tavernConfig: params.tavernConfig,
    llmConfig: params.llmConfig,
    promptText: prompt,
    systemPromptText: systemPrompt,
    writerId: 'ai_field_writer',
    writerName: 'AI 设定助手',
    writerDesc: '专业 SillyTavern 角色人设精修助手。',
    signal: params.signal,
  });
  const cleaned = reply.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();
  return { cleaned, displayName: TAVERN_AI_FIELD_DISPLAY_NAMES[fieldKey] || fieldKey };
};

/**
 * Wave 72: 角色卡 8 槽位批量表情差分生图运行时（按需动态加载）。
 */
export const runBatchGenerateMissingExpressionsRuntime = async (params: {
  card: TavernCharacterCard;
  imageConfig: TavernImageModelConfig;
  llmConfig: TavernLlmBaseConfig;
  signal: AbortSignal;
  onProgress: (progress: { running: boolean; current: number; total: number; label: string }) => void;
  onSpriteGenerated: (emotion: TavernEmotionKey, url: string) => void;
}): Promise<{ missingCount: number; generatedCount: number }> => {
  const {
    buildExpressionSpritePrompt,
    getMissingExpressionEmotions,
    TAVERN_EXPRESSION_PACK_SPECS,
  } = await import('../../core/tavern/tavernExpressionPackGen');
  const missing = getMissingExpressionEmotions(params.card);
  if (missing.length === 0) return { missingCount: 0, generatedCount: 0 };

  const { imageConfig, llmConfig, card, signal } = params;
  const useCustomImageApi = imageConfig.provider === 'custom';
  const useVolcenginePlanImageApi = imageConfig.provider === 'volcengine_plan';
  const useLocalSdImageApi = imageConfig.provider === 'local_sd';
  const useDedicatedImageApi = useCustomImageApi || imageConfig.provider === 'siliconflow' || useLocalSdImageApi;
  const cardPrompt = getCardImagePrompt(card.id);
  const { generateTavernAiImage, resolveTavernImageApiKey } = await import('../../core/tavern/tavernImageGenerator');

  let generatedCount = 0;
  for (let idx = 0; idx < missing.length; idx += 1) {
    if (signal.aborted) break;
    const emotion = missing[idx];
    const spec = TAVERN_EXPRESSION_PACK_SPECS.find((s) => s.emotion === emotion);
    params.onProgress({
      running: true,
      current: idx + 1,
      total: missing.length,
      label: `${spec?.emoji || '🎨'} ${spec?.label || emotion}`,
    });
    const prompt = buildExpressionSpritePrompt(card, emotion, cardPrompt.positive);
    const mergedNegative = [imageConfig.negativePrompt, cardPrompt.negative]
      .filter((s) => Boolean(s && s.trim()))
      .join(', ') || undefined;
    const rawUrl = await generateTavernAiImage({
      baseUrl: useDedicatedImageApi || useVolcenginePlanImageApi ? imageConfig.baseUrl : llmConfig.baseUrl,
      apiKey: resolveTavernImageApiKey(imageConfig.provider, imageConfig.apiKey, llmConfig.baseUrl, llmConfig.apiKey),
      model: imageConfig.model,
      imageSize: imageConfig.imageSize,
      numInferenceSteps: imageConfig.numInferenceSteps,
      seed: imageConfig.seed,
      negativePrompt: mergedNegative,
      localSdBackend: imageConfig.localSdBackend,
      sdSampler: imageConfig.sdSampler,
      sdScheduler: imageConfig.sdScheduler,
      sdCfgScale: imageConfig.sdCfgScale,
      sdWidth: imageConfig.sdWidth,
      sdHeight: imageConfig.sdHeight,
      ...(useVolcenginePlanImageApi
        ? { provider: 'volcengine_plan' as const }
        : useLocalSdImageApi ? { provider: 'local_sd' as const } : {}),
      sourceImage: card.avatar.startsWith('data:image/') || card.avatar.startsWith('https://')
        ? card.avatar
        : undefined,
      prompt,
      signal,
    });
    if (signal.aborted) break;
    params.onSpriteGenerated(emotion, rawUrl);
    generatedCount += 1;
  }

  return { missingCount: missing.length, generatedCount };
};
