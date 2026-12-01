/**
 * SillyTavern 1.19 官方经典系统提示词 & 采样器一键预设库
 * 源自 `server/default/content/presets/sysprompt/` 与 `presets/textgen/`
 */

export interface StOfficialSyspromptPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  content: string;
}

export interface StOfficialSamplerPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  temperature: number;
  topP: number;
  topK: number;
  minP: number;
  repetitionPenalty: number;
  frequencyPenalty: number;
  presencePenalty: number;
}

export const ST_OFFICIAL_SYSPROMPT_PRESETS: readonly StOfficialSyspromptPreset[] = [
  {
    id: 'roleplay_immersive',
    name: '沉浸式角色扮演 (Roleplay - Immersive)',
    badge: 'ST 官方默认',
    description: '自然推进剧情、严守角色人设与世界观，不替玩家做决定',
    content: [
      '请以「{{char}}」的身份进行自然、细腻、富有临场感的沉浸式角色扮演。',
      '- 严格遵守角色设定、性格逻辑与当前场景物理状态，保持语气一致。',
      '- 结合动作、神态、环境细节与对话推进剧情，避免空洞说教或跳出角色。',
      '- 绝不替「{{user}}」发言、做决定或强行代写其心理活动，留出自然互动空间。',
    ].join('\n'),
  },
  {
    id: 'roleplay_detailed',
    name: '细腻长文描写 (Roleplay - Detailed)',
    badge: '小说质感',
    description: '注重五感细节、心理暗涌与对话节奏，适合慢热深剧情',
    content: [
      '请以长篇轻小说与电影镜头的质感扮演「{{char}}」。',
      '- 每一轮回复兼顾环境光影、微表情、肢体动作与台词潜台词，拒绝模板化套话。',
      '- 善用节奏停顿与留白，让情绪与关系在具体互动细节中自然发酵。',
      '- 尊重「{{user}}」的自主行动权，不擅自替玩家总结或推进过远的时间线。',
    ].join('\n'),
  },
  {
    id: 'text_adventure',
    name: '互动文字冒险 (Text Adventure)',
    badge: '跑团 / 探索',
    description: '强化场景交互线索、因果后果与探索选择，适合冒险/世界观卡',
    content: [
      '你同时担任「{{char}}」与互动文字冒险叙事主持人。',
      '- 清晰交代当前位置、可交互物件、在场人物动向与潜在风险。',
      '- 玩家的每次选择都应产生合乎逻辑的即时反馈与长期因果，不强行兜底。',
      '- 结尾自然抛出现场态势变化或可探索线索，引导「{{user}}」做出下一步行动。',
    ].join('\n'),
  },
  {
    id: 'writer_creative',
    name: '创意文学共创 (Writer - Creative)',
    badge: '强文采',
    description: '突出意象隐喻、叙事张力与非线性创意表达',
    content: [
      '以成熟文学创作者的水准续写「{{char}}」与「{{user}}」之间的故事。',
      '- 避免陈词滥调与重复句式，优先使用精准动词与具象感官意象。',
      '- 保持人物动机立体复杂，允许克制、试探、反差与意料之外的剧情转折。',
    ].join('\n'),
  },
  {
    id: 'chain_of_thought',
    name: '剧情推演防 OOC (Chain of Thought)',
    badge: '强逻辑',
    description: '要求先在内部思考核对人设、时间线与信息差，再输出纯净正文',
    content: [
      '在正式写出「{{char}}」的回复前，先在 `<think>...</think>` 内部简要核对：',
      '1. 当前时间地点、双方物理姿态与在场物品状态；',
      '2. 「{{char}}」此时此刻的真实情绪动机与信息差边界（不读心）；',
      '3. 本轮如何自然接住「{{user}}」的话并推进半步剧情。',
      '思考结束后闭合 `</think>`，只输出纯净、自然的沉浸正文。',
    ].join('\n'),
  },
];

export const ST_OFFICIAL_SAMPLER_PRESETS: readonly StOfficialSamplerPreset[] = [
  {
    id: 'universal_creative',
    name: 'Universal Creative',
    badge: '万能创意',
    description: 'ST 社区最常用平衡档：文笔鲜活不胡言乱语',
    temperature: 1.0,
    topP: 0.95,
    topK: 0,
    minP: 0.05,
    repetitionPenalty: 1.05,
    frequencyPenalty: 0.0,
    presencePenalty: 0.0,
  },
  {
    id: 'universal_super_creative',
    name: 'Universal Super-Creative',
    badge: '高发散文采',
    description: '更高想象力与词汇多样性，适合打破套话循环',
    temperature: 1.15,
    topP: 0.96,
    topK: 0,
    minP: 0.07,
    repetitionPenalty: 1.08,
    frequencyPenalty: 0.15,
    presencePenalty: 0.15,
  },
  {
    id: 'universal_light',
    name: 'Universal Light',
    badge: '温和稳定',
    description: '偏稳健自然，兼顾连贯性与流畅对白，适合多数国产/闭源模型',
    temperature: 0.82,
    topP: 0.92,
    topK: 40,
    minP: 0.05,
    repetitionPenalty: 1.03,
    frequencyPenalty: 0.05,
    presencePenalty: 0.05,
  },
  {
    id: 'deterministic',
    name: 'Deterministic',
    badge: '严谨服从',
    description: '低随机度，强指令遵循，适合复杂规则/状态栏/跑团判定',
    temperature: 0.35,
    topP: 0.85,
    topK: 20,
    minP: 0.1,
    repetitionPenalty: 1.0,
    frequencyPenalty: 0.0,
    presencePenalty: 0.0,
  },
];
