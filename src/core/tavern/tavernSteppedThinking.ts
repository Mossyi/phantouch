import { immersiveHistoryText } from './immersiveEnvelope';
import { stripThinkingArtifacts } from './tavernTextSanitizer';
import type { TavernDepthInjectedMessage } from './tavernJailbreak';

export const MAX_GUIDED_DIRECTIVE_LENGTH = 500;

/**
 * 构造一次性发送前导演指令（Pre-send Guided Directive）的 @D0 深度注入块。
 * 不会写入可见聊天历史，仅影响当前这一轮回复。
 */
export const buildGuidedDirectiveDepthEntry = (
  rawDirective?: string,
): TavernDepthInjectedMessage | null => {
  const clean = typeof rawDirective === 'string' ? rawDirective.trim().slice(0, MAX_GUIDED_DIRECTIVE_LENGTH) : '';
  if (!clean) return null;
  return {
    id: 'tavern_guided_directive',
    depth: 0,
    role: 'system',
    order: 980,
    content: [
      '【本轮一次性导演指引（幕后提示，请自然融入剧情，不要直接复述或提及本提示）】',
      clean,
    ].join('\n'),
  };
};

/**
 * 构造两步思考（Stepped Thinking）第 1 阶段提示词：
 * 先快速产出 3-4 条极简幕后剧情要点与防 OOC 核对，不写正式正文。
 */
export const buildSteppedThinkingOutlinePrompt = (params: {
  charName: string;
  userName: string;
  personality?: string;
  recentMessages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>;
  latestUserText: string;
  guidedDirective?: string;
  objectivesSummary?: string;
}): { systemPrompt: string; userPrompt: string } => {
  const transcript = params.recentMessages
    .filter((m) => !m.hiddenFromAi && m.role !== 'system' && m.content.trim())
    .slice(-6)
    .map((m) => `${m.role === 'user' ? params.userName : params.charName}：${(m.role === 'assistant' ? immersiveHistoryText(m.content) : m.content).replace(/\s+/g, ' ').slice(0, 350)}`)
    .join('\n');

  const systemPrompt = [
    '你是角色扮演双阶段写作（Stepped Thinking）的「第 1 步：幕后导演构思」。',
    '请用极简的 3-4 行条目规划下一轮回复的叙事骨架（人物心理动机、动作与环境细节、防 OOC/防抢话检查、推进节奏）。',
    '严格控制在 220 字以内，只输出要点，不要写正式对话正文。',
  ].join('\n');

  const userPrompt = [
    `【角色】${params.charName}${params.personality ? `（核心性格：${params.personality.slice(0, 180)}）` : ''}`,
    params.objectivesSummary ? `【当前剧情目标】\n${params.objectivesSummary.slice(0, 300)}` : '',
    params.guidedDirective ? `【本轮导演特别指令】${params.guidedDirective.slice(0, 300)}` : '',
    `【近期上下文】\n${transcript || '（开场首轮）'}`,
    `【玩家最新行动】${params.latestUserText.slice(0, 500)}`,
    '请输出 3-4 行幕后剧情构思要点：',
  ].filter(Boolean).join('\n\n');

  return { systemPrompt, userPrompt };
};

export const cleanSteppedThinkingOutline = (raw: string): string => (
  stripThinkingArtifacts(String(raw || ''), false)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 600)
);

export const buildSteppedThinkingDepthEntry = (
  rawOutline?: string,
): TavernDepthInjectedMessage | null => {
  const clean = cleanSteppedThinkingOutline(rawOutline || '');
  if (!clean) return null;
  return {
    id: 'tavern_stepped_thinking',
    depth: 0,
    role: 'system',
    order: 970,
    content: [
      '【本轮幕后剧情构思（Stepped Thinking 草稿，请据此展开高质量正文，勿暴露草稿结构）】',
      clean,
    ].join('\n'),
  };
};
