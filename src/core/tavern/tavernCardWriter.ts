import { TavernCardParser } from './tavernCardParser';
import { TavernCharacterCard } from './tavernTypes';
import { stripThinkingArtifacts } from './tavernTextSanitizer';

export const TAVERN_CARD_WRITER_SYSTEM_PROMPT = `你是一名专业的 SillyTavern Character Card V2 角色设计师。
根据用户需求创作一张可长期角色扮演的角色卡，只输出一个 JSON 对象，不要 Markdown、解释或代码围栏。
JSON 必须包含：name、avatar、tags、description、personality、scenario、firstMessage、mesExamples、systemPromptAddon、alternateGreetings、creatorNotes、worldBookEntries。
avatar 只用一个合适的 emoji；tags 是字符串数组；alternateGreetings 最多 3 条；worldBookEntries 最多 5 条，每条格式为 {"keywords":["关键词"],"content":"设定"}。
使用 {{user}} 和 {{char}} 占位符。角色应有稳定动机、鲜明说话方式、可延展场景和自然开场，不要声称已经控制、读取或操作任何真实硬件。`;

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';

const extractJsonObject = (response: string): unknown => {
  if (typeof response !== 'string' || !response.trim() || response.length > 500_000) return null;
  const trimmed = response.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return null;
    }
  }
};

export const buildTavernCardWriterRequest = (brief: string) => {
  const safeBrief = typeof brief === 'string' ? brief.trim().slice(0, 2_000) : '';
  if (!safeBrief) throw new Error('请先描述你想创建的角色');
  return `请根据以下需求创作完整角色卡：\n${safeBrief}`;
};

export const parseAIGeneratedTavernCard = (response: string): TavernCharacterCard | null => {
  const cleanResponse = stripThinkingArtifacts(response, false);
  const payload = extractJsonObject(cleanResponse);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const root = payload as Record<string, unknown>;
  const data = root.data && typeof root.data === 'object' && !Array.isArray(root.data)
    ? root.data as Record<string, unknown>
    : root;

  const requiredFields = [
    text(data.name),
    text(data.description),
    text(data.personality),
    text(data.scenario),
    text(data.firstMessage ?? data.first_mes),
  ];
  if (requiredFields.some((value) => !value)) return null;

  const tags = Array.isArray(data.tags)
    ? data.tags
    : text(data.tag).split('/').map((tag) => tag.trim()).filter(Boolean);
  const rawWorldBookEntries = Array.isArray(data.worldBookEntries) ? data.worldBookEntries : [];
  const worldBookEntries = rawWorldBookEntries.slice(0, 5).map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const item = entry as Record<string, unknown>;
    return {
      keys: Array.isArray(item.keywords) ? item.keywords : item.keys,
      content: item.content,
      enabled: true,
    };
  }).filter(Boolean);

  const parsed = TavernCardParser.parseJsonCard(JSON.stringify({
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: data.name,
      avatar: data.avatar,
      tags,
      description: data.description,
      personality: data.personality,
      scenario: data.scenario,
      first_mes: data.firstMessage ?? data.first_mes,
      mes_example: data.mesExamples ?? data.mes_example,
      system_prompt: data.systemPromptAddon ?? data.system_prompt,
      post_history_instructions: data.postHistoryInstructions ?? data.post_history_instructions,
      alternate_greetings: data.alternateGreetings ?? data.alternate_greetings,
      creator_notes: data.creatorNotes ?? data.creator_notes,
      creator: 'AI 角色卡工坊',
      character_book: worldBookEntries.length > 0 ? { entries: worldBookEntries } : undefined,
    },
  }));

  return parsed ? {
    ...parsed,
    hardwareEnchanted: false,
    creator: 'AI 角色卡工坊',
    source: 'ai_generated',
  } : null;
};

/**
 * ST `Greeting Tools` AI 灵感生成备用开场白提示词：
 * 保持角色人设、口吻与场景风格一致，根据用户给出的情境简述创作全新多段落开场白。
 */
export const buildAlternateGreetingPrompt = (
  card: Pick<TavernCharacterCard, 'name' | 'description' | 'personality' | 'scenario' | 'firstMessage'>,
  themeHint?: string,
): { systemPrompt: string; userPrompt: string } => ({
  systemPrompt: [
    '你是资深互动小说与 SillyTavern 角色卡编剧。',
    '请严格贴合给定角色的性格、语态与世界观，创作一条全新的【备用开场白 (Alternate Greeting)】。',
    '要求：',
    '1. 直接输出开场白正文（可使用 {{user}} 代表玩家），不要输出标题、JSON、解释或前后缀；',
    '2. 包含细腻的环境氛围描写、角色动作与一句自然的互动台词，字数 150–450 字；',
    '3. 与原主开场白明显区分情境，留出开放互动钩子。',
  ].join('\n'),
  userPrompt: [
    `角色名：${card.name}`,
    card.description ? `角色设定：${card.description.slice(0, 900)}` : '',
    card.personality ? `性格特点：${card.personality.slice(0, 400)}` : '',
    card.scenario ? `世界背景：${card.scenario.slice(0, 500)}` : '',
    card.firstMessage ? `原主开场白参考（请勿雷同）：${card.firstMessage.slice(0, 400)}` : '',
    themeHint?.trim() ? `本次新开场白指定情境/灵感：${themeHint.trim().slice(0, 240)}` : '请自由构思一个与原开场截然不同、富有戏剧张力的新相遇场景。',
  ].filter(Boolean).join('\n\n'),
});

export const parseAlternateGreetingReply = (raw: string): string => (
  stripThinkingArtifacts(String(raw || ''), false)
    .replace(/^```(?:markdown|md|txt)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
    .slice(0, 12_000)
);

/**
 * 角色卡一键派生变体卡（AU / 番外 / 平行线分支）：
 * 完整克隆原卡立绘、表情、内置世界书与设定，自动分配独立 ID 与变体标题，绝不污染原卡。
 */
export const forkTavernCardVariant = (
  source: TavernCharacterCard,
  suffix = '平行线变体',
): TavernCharacterCard => {
  const cleanSuffix = String(suffix || '副本').trim().slice(0, 24) || '副本';
  const nextId = `card_fork_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...source,
    id: nextId,
    name: `${source.name} · ${cleanSuffix}`.slice(0, 80),
    source: 'ai_generated',
    lastChattedAt: undefined,
    tags: source.tags ? [...source.tags] : undefined,
    alternateGreetings: source.alternateGreetings ? [...source.alternateGreetings] : undefined,
    groupOnlyGreetings: source.groupOnlyGreetings ? [...source.groupOnlyGreetings] : undefined,
    worldBookEntries: source.worldBookEntries
      ? source.worldBookEntries.map((e) => ({ ...e, keywords: [...(e.keywords || [])] }))
      : undefined,
    expressions: source.expressions ? { ...source.expressions } : undefined,
    regexScripts: source.regexScripts ? source.regexScripts.map((r) => ({ ...r })) : undefined,
  };
};
