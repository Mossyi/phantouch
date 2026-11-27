/**
 * ST `SillyTavern-Repetition-Inspector` + `SloppySeconds` + `Rewrite` + `ace-draft-upgrader`
 * 1. AI 复读与中英文高频套话（AI Slop）体检雷达
 * 2. 单条 AI 回复无损润色 / 扩写 / 精简 / 电影化改写 Prompt 构造器
 * 3. 玩家输入草稿一键润色升级 Prompt 构造器
 */

export interface TavernSlopHit {
  phrase: string;
  count: number;
  category: 'cn_cliche' | 'en_cliche' | 'repeated_ngram';
}

export interface TavernSlopAuditReport {
  totalAiMessages: number;
  /** 0..100 文风健康分，越高越自然、套话越少 */
  healthScore: number;
  clicheHits: TavernSlopHit[];
  repeatedPhrases: TavernSlopHit[];
  /** 可一键写入作者注释的针对性防套话/防复读负向规则 */
  suggestedAntiSlopRule: string;
}

export const DEFAULT_CN_SLOP_PHRASES: readonly string[] = [
  '一丝不易察觉的',
  '眼中闪过一丝',
  '眼底闪过一丝',
  '空气仿佛凝固',
  '唇角微微上扬',
  '嘴角勾起一抹',
  '不由自主地',
  '声音低沉而沙哑',
  '心脏猛地漏跳一拍',
  '带着几分戏谑',
  '喉结轻轻滚动',
  '呼吸微微一滞',
  '仿佛要将你吞噬',
  '泛起一丝涟漪',
  '不知所措',
  '意味深长地',
];

export const DEFAULT_EN_SLOP_PHRASES: readonly string[] = [
  'shivers down',
  'a testament to',
  'couldn\'t help but',
  'a mix of',
  'delve into',
  'unspoken understanding',
  'tapestry of',
  'eyes gleaming with',
  'voice barely above a whisper',
  'a smirk tugged at',
  'send a jolt',
  'camaraderie',
];

const countOccurrences = (haystack: string, needle: string): number => {
  if (!needle) return 0;
  let idx = 0;
  let count = 0;
  while (true) {
    const found = haystack.indexOf(needle, idx);
    if (found < 0) break;
    count += 1;
    idx = found + needle.length;
  }
  return count;
};

/**
 * 扫描当前对话 AI 回复，统计中英文高频套话与跨回合重复短语，计算健康分并生成防套话约束规则。
 */
export const inspectChatSlopAndRepetition = (
  messages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>,
  maxRecentAiMessages = 24,
): TavernSlopAuditReport => {
  const aiTexts = messages
    .filter((m) => !m.hiddenFromAi && m.role === 'assistant' && typeof m.content === 'string' && m.content.trim().length > 0)
    .slice(-maxRecentAiMessages)
    .map((m) => m.content.trim());

  if (aiTexts.length === 0) {
    return {
      totalAiMessages: 0,
      healthScore: 100,
      clicheHits: [],
      repeatedPhrases: [],
      suggestedAntiSlopRule: '',
    };
  }

  const joined = aiTexts.join('\n');
  const joinedLower = joined.toLowerCase();
  const clicheHits: TavernSlopHit[] = [];

  for (const phrase of DEFAULT_CN_SLOP_PHRASES) {
    const count = countOccurrences(joined, phrase);
    if (count > 0) clicheHits.push({ phrase, count, category: 'cn_cliche' });
  }
  for (const phrase of DEFAULT_EN_SLOP_PHRASES) {
    const count = countOccurrences(joinedLower, phrase);
    if (count > 0) clicheHits.push({ phrase, count, category: 'en_cliche' });
  }
  clicheHits.sort((a, b) => b.count - a.count);

  // 跨回合微复读检测：统计出现在 >= 3 条不同 AI 消息中的 5~8 字中文子句
  const phraseDocFreq = new Map<string, number>();
  for (const text of aiTexts) {
    const seenInDoc = new Set<string>();
    const clauses = text.split(/[，。！？；：、\n「」『』""''（）()\s]+/).filter((c) => c.length >= 5);
    for (const clause of clauses) {
      // 提取长度为 6 的中文短语窗口
      if (/^[\u4e00-\u9fff]+$/.test(clause)) {
        const winLen = Math.min(6, clause.length);
        for (let i = 0; i <= clause.length - winLen; i += 2) {
          const seg = clause.slice(i, i + winLen);
          if (!seenInDoc.has(seg)) {
            seenInDoc.add(seg);
            phraseDocFreq.set(seg, (phraseDocFreq.get(seg) || 0) + 1);
          }
        }
      }
    }
  }

  const clicheSet = new Set(clicheHits.map((h) => h.phrase));
  const repeatedPhrases: TavernSlopHit[] = [...phraseDocFreq.entries()]
    .filter(([phrase, count]) => count >= Math.min(3, Math.max(2, Math.ceil(aiTexts.length * 0.25))) && !clicheSet.has(phrase))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([phrase, count]) => ({ phrase, count, category: 'repeated_ngram' }));

  const totalClicheCount = clicheHits.reduce((sum, h) => sum + h.count, 0);
  const totalRepCount = repeatedPhrases.reduce((sum, h) => sum + h.count, 0);
  const penalty = Math.min(75, Math.round(totalClicheCount * 5 + totalRepCount * 3));
  const healthScore = Math.max(15, 100 - penalty);

  const topBanList = [
    ...clicheHits.slice(0, 6).map((h) => `「${h.phrase}」`),
    ...repeatedPhrases.slice(0, 4).map((h) => `「${h.phrase}」`),
  ];
  const suggestedAntiSlopRule = topBanList.length > 0
    ? `严禁复用高频套话与复读句式（特别避免：${topBanList.join('、')}）；请改用具体动作、自然对话与新鲜感官细节描写。`
    : '保持描写新鲜克制，避免复用陈词滥调与模板化微表情描写。';

  return {
    totalAiMessages: aiTexts.length,
    healthScore,
    clicheHits: clicheHits.slice(0, 12),
    repeatedPhrases,
    suggestedAntiSlopRule,
  };
};

// ============================================================
// ST `Rewrite Extension` & `ProsePolisher` 单条消息无损改写
// ============================================================

export type TavernRewriteStyle = 'polish' | 'expand' | 'tighten' | 'vivid' | 'custom';

export const TAVERN_REWRITE_STYLE_PRESETS: ReadonlyArray<{
  id: TavernRewriteStyle;
  label: string;
  desc: string;
  instruction: string;
}> = [
  {
    id: 'polish',
    label: '🧹 去套话润色',
    desc: '清除 AI 常见八股文、陈词滥调与句式重复，文风更自然',
    instruction: '保留全部剧情事实、人物立场与对话核心，彻底清除 AI 常见的陈词滥调（如“眼中闪过一丝”“空气仿佛凝固”“不由自主地”）和重复句式，使行文自然流畅。',
  },
  {
    id: 'expand',
    label: '✨ 扩写感官细节',
    desc: '补充环境光影、肢体微动作与心理层次，放慢节奏',
    instruction: '在不改变原有剧情走向与结论的前提下，扩充约 40% 篇幅，增加具体的环境光影、声音质感、肢体细节与克制的心理描写。',
  },
  {
    id: 'tighten',
    label: '✂️ 精简提速',
    desc: '砍掉冗余水字与重复抒情，对话更利落紧凑',
    instruction: '保留关键情节与核心台词，删去冗余修辞、重复比喻与结尾说教式总结，精简约 35% 篇幅，让节奏更干脆利落。',
  },
  {
    id: 'vivid',
    label: '🎬 电影镜头感',
    desc: '强化画面构图、留白与潜台词张力',
    instruction: '将本段改写为富有电影镜头感与文学留白的描写，用动作和细节替代直白的心理总结，强化人物之间的张力。',
  },
];

export const buildMessageRewritePrompt = (
  originalContent: string,
  style: TavernRewriteStyle,
  charName: string,
  customInstruction?: string,
): { systemPrompt: string; userPrompt: string } => {
  const preset = TAVERN_REWRITE_STYLE_PRESETS.find((p) => p.id === style);
  const directive = style === 'custom' && customInstruction?.trim()
    ? customInstruction.trim()
    : (preset?.instruction || TAVERN_REWRITE_STYLE_PRESETS[0].instruction);

  return {
    systemPrompt: [
      `你是专业小说润色编辑，正在为角色「${charName}」的这段剧情回复进行精修改写。`,
      `改写要求：${directive}`,
      '严格约束：只输出改写后的正文，不要输出任何前言、解释、标题或代码块标记；禁止替玩家决定台词或行动。',
    ].join('\n'),
    userPrompt: `待改写原文：\n${originalContent.trim().slice(0, 8_000)}\n\n请输出改写后的正文：`,
  };
};

// ============================================================
// ST `ace-draft-upgrader` 玩家输入草稿一键润色升级
// ============================================================

export const buildDraftUpgradePrompt = (
  rawDraft: string,
  charName: string,
  userName: string,
  recentMessages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>,
): { systemPrompt: string; userPrompt: string } => {
  const contextSnippet = recentMessages
    .filter((m) => !m.hiddenFromAi && (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-4)
    .map((m) => `${m.role === 'user' ? userName : charName}：${m.content.trim().slice(0, 220)}`)
    .join('\n');

  return {
    systemPrompt: [
      `你是角色扮演文风润色助手。请将玩家「${userName}」的简短草稿扩展润色为自然、有画面感的角色扮演发言（动作 + 对话自然融合）。`,
      `严格约束：只写玩家「${userName}」自己的动作、神态与台词，绝不能替角色「${charName}」作出反应或台词；篇幅控制在 60～180 字；只输出润色后的发言文本，不加任何解释或引号包裹。`,
    ].join('\n'),
    userPrompt: `当前场景前情：\n${contextSnippet || '（刚开场）'}\n\n玩家原始草稿：\n${rawDraft.trim().slice(0, 1_000)}\n\n润色后的玩家发言：`,
  };
};
