export type TavernMemorySummaryStyleId = 'chronicle' | 'facts' | 'relations' | 'compact' | 'custom';

export interface TavernMemorySummaryStylePreset {
  id: Exclude<TavernMemorySummaryStyleId, 'custom'>;
  label: string;
  badge: string;
  hint: string;
  instruction: string;
}

export const TAVERN_MEMORY_SUMMARY_STYLES: readonly TavernMemorySummaryStylePreset[] = [
  {
    id: 'chronicle',
    label: '编年史剧情体',
    badge: '📜 叙事',
    hint: '按时间线流畅串起关键剧情转折、地点与约定，适合长篇史诗与沉浸小说',
    instruction: '请按时间线以精炼流畅的编年史叙述方式总结以上剧情，重点保留关键事件转折、地点迁移、未完成的承诺与角色情感变化。',
  },
  {
    id: 'facts',
    label: '关键事实清单体',
    badge: '📋 条目',
    hint: '分点列出客观事实、物品得失、状态变化与重要线索，适合跑团与推理',
    instruction: '请用简洁的分点清单格式提炼以上剧情的核心事实：① 发生的关键事件；② 物品/资金/伤势或状态变动；③ 揭晓的线索与待解谜团；④ 角色间达成的约定。',
  },
  {
    id: 'relations',
    label: '人物关系与伏笔体',
    badge: '🕸️ 羁绊',
    hint: '聚焦角色心理态度演变、暗流冲突、秘密与伏笔，适合多角情感/权谋',
    instruction: '请聚焦人物关系与心理演变进行总结：明确记录各角色当前对玩家与彼此的态度变化、已暴露或仍隐瞒的秘密、重要伏笔以及尚未化解的冲突。',
  },
  {
    id: 'compact',
    label: '极简高压缩省流体',
    badge: '⚡ 省流',
    hint: '极致压缩 Token 占用，只保留不可或缺的硬核剧情锚点',
    instruction: '请极度精炼地压缩以上剧情（尽量控制在 180 字以内），去掉修饰与描写，只保留不可遗忘的硬性剧情事实、当前所在地点与当下正在做的事。',
  },
];

export const normalizeMemorySummaryStyle = (value: unknown): TavernMemorySummaryStyleId => (
  value === 'facts' || value === 'relations' || value === 'compact' || value === 'custom'
    ? value
    : 'chronicle'
);

export const resolveMemorySummaryStyleInstruction = (
  style?: TavernMemorySummaryStyleId,
  customPrompt?: string,
): string => {
  const normalized = normalizeMemorySummaryStyle(style);
  if (normalized === 'custom') {
    const clean = String(customPrompt || '').trim();
    if (clean) return clean.slice(0, 1200);
  }
  const found = TAVERN_MEMORY_SUMMARY_STYLES.find((p) => p.id === normalized) || TAVERN_MEMORY_SUMMARY_STYLES[0];
  return found.instruction;
};
