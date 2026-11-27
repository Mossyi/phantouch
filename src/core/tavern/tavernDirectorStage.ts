/**
 * ST Director Stage-Direction / OOC Ephemeral Cue Bar (Wave 21)
 *
 * 允许玩家在发送下一条消息前装载一条「一次性导演舞台指令」（或设为常驻场景指令），
 * 以 @D0 [OOC Director Stage Direction] 注入下一轮生成并在发送后自动卸载，
 * 实现精准掌控节奏、氛围、视角与反转而不污染正文与永久人设。
 */

export interface DirectorStageCuePreset {
  id: string;
  label: string;
  emoji: string;
  instruction: string;
}

export interface DirectorStageCueState {
  instruction: string;
  /** true = 持续生效直到手动清除；false = 仅作用于下一轮回复，发送后自动清空 */
  sticky: boolean;
  presetId?: string;
}

export const BUILT_IN_DIRECTOR_STAGE_PRESETS: DirectorStageCuePreset[] = [
  {
    id: 'escalate_tension',
    label: '拉升冲突张力',
    emoji: '⚡',
    instruction: '本轮明显拉升情感与戏剧张力，让角色的隐秘动机或矛盾浮出水面，避免平淡过渡。',
  },
  {
    id: 'slow_cinematic',
    label: '放慢细腻描写',
    emoji: '🕯️',
    instruction: '本轮放慢节奏，重点刻画微表情、呼吸停顿、光影声响与细腻的心理暗流，暂不急于跳场。',
  },
  {
    id: 'inner_monologue',
    label: '内心独白特写',
    emoji: '💭',
    instruction: '深入呈现角色此刻未说出口的真实想法与纠结，形成「言不由衷」的层次感。',
  },
  {
    id: 'plot_twist',
    label: '触发意外反转',
    emoji: '🌀',
    instruction: '在合理伏笔内引入一个令人意外的小反转、突发状况或第三方变量，打破当前僵局。',
  },
  {
    id: 'lighthearted_banter',
    label: '轻松吐槽互动',
    emoji: '✨',
    instruction: '语气转向机智幽默、俏皮斗嘴或温馨松弛的日常互动，缓解沉重氛围。',
  },
  {
    id: 'strict_in_character',
    label: '严守原设防OOC',
    emoji: '🛡️',
    instruction: '严格锚定角色核心性格、口癖与立场边界，绝不无条件顺从玩家，保持鲜明主体性。',
  },
  {
    id: 'concise_punchy',
    label: '精炼短平快',
    emoji: '✂️',
    instruction: '保持回复紧凑干练（约 150–280 字），以高信息量对白和利落动作推进，杜绝冗长铺垫。',
  },
  {
    id: 'sensory_atmosphere',
    label: '五感氛围沉浸',
    emoji: '🌧️',
    instruction: '强化温度、气味、质感与背景环境音的五感描写，让当前空间具有电影级临场感。',
  },
];

export const createEmptyDirectorStageCue = (): DirectorStageCueState => ({
  instruction: '',
  sticky: false,
});

export const buildDirectorStagePromptBlock = (cue: DirectorStageCueState | null | undefined): string => {
  const text = String(cue?.instruction || '').trim();
  if (!text) return '';
  return [
    '[OOC Director Stage Direction — Next Turn Only]',
    `导演舞台提示：${text}`,
    '请在自然融入剧情与角色口吻的前提下执行上述导演提示，切勿在正文中直接复述或提及“导演/OOC/指令”。',
  ].join('\n');
};

export const parseDirectorStageCommand = (
  rawArg: string,
): { action: 'clear' } | { action: 'set'; instruction: string; sticky: boolean } | { action: 'open' } => {
  const trimmed = String(rawArg || '').trim();
  if (!trimmed) return { action: 'open' };
  const lower = trimmed.toLowerCase();
  if (lower === 'clear' || lower === 'off' || lower === 'reset' || trimmed === '清除' || trimmed === '关闭') {
    return { action: 'clear' };
  }
  const stickyMatch = trimmed.match(/^(?:--sticky|sticky=true|常驻)\s+(.+)$/i);
  if (stickyMatch) {
    return { action: 'set', instruction: stickyMatch[1].trim(), sticky: true };
  }
  return { action: 'set', instruction: trimmed, sticky: false };
};
