export type TavernReplyLengthTarget = 'off' | 'short' | 'medium' | 'long';

export interface TavernReplyLengthMeta {
  id: TavernReplyLengthTarget;
  label: string;
  shortLabel: string;
  hint: string;
  nudgeText: string;
}

export const TAVERN_REPLY_LENGTH_META: Record<TavernReplyLengthTarget, TavernReplyLengthMeta> = {
  off: {
    id: 'off',
    label: '默认不约束',
    shortLabel: '默认',
    hint: '遵循角色卡与预设原本的篇幅节奏',
    nudgeText: '',
  },
  short: {
    id: 'short',
    label: '短句快节奏（80–160 字）',
    shortLabel: '短句',
    hint: '适合现代日常、微信聊天与快速你来我往拌嘴',
    nudgeText: '[节奏提示：本轮请保持简练自然、贴近即时对话节奏，将回复控制在约 80～160 字以内，1～2 个短段即可。]',
  },
  medium: {
    id: 'medium',
    label: '标准中篇（250–450 字）',
    shortLabel: '中篇',
    hint: '平衡动作描写、神态细节与对话推进',
    nudgeText: '[节奏提示：本轮请保持适中篇幅，约 250～450 字，兼顾动作神态细节与清晰对话推进。]',
  },
  long: {
    id: 'long',
    label: '细腻长文（600–1000 字）',
    shortLabel: '长文',
    hint: '适合关键剧情高潮、心理铺陈与氛围渲染',
    nudgeText: '[节奏提示：本轮请展开细腻丰满的文学描写，包含感官氛围、微表情与内心波澜，篇幅约 600～1000 字。]',
  },
};

export const normalizeReplyLengthTarget = (value: unknown): TavernReplyLengthTarget => {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return v === 'short' || v === 'medium' || v === 'long' ? v : 'off';
};

export const buildReplyLengthNudge = (target: TavernReplyLengthTarget | undefined): string => {
  const mode = normalizeReplyLengthTarget(target);
  return TAVERN_REPLY_LENGTH_META[mode].nudgeText;
};
