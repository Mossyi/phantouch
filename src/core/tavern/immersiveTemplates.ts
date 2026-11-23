type SectionLabel = readonly [title: string, subtitle: string];
export const IMMERSIVE_TEMPLATE_CATEGORIES = ['调教与 BDSM', '修仙', '悬疑与危局', '黑暗', '其他'] as const;
export type ImmersiveTemplateCategory = typeof IMMERSIVE_TEMPLATE_CATEGORIES[number];

export const IMMERSIVE_GROUP_PLAY = {
  filter: '按人物查阅', reveal: '分段接收', search: '搜索对话', pin: '收藏来讯', compare: '对照发言',
} as const;
export const IMMERSIVE_SKETCH_PLAY = {
  pages: '逐条翻阅', mark: '标记片段', draw: '抽取片段', sequence: '还原顺序',
} as const;
export type ImmersiveGroupPlay = keyof typeof IMMERSIVE_GROUP_PLAY;
export type ImmersiveSketchPlay = keyof typeof IMMERSIVE_SKETCH_PLAY;

export interface ImmersiveTemplate {
  title: string;
  category: ImmersiveTemplateCategory;
  colors: readonly [background: string, surface: string, accent: string];
  group: SectionLabel;
  sketch: SectionLabel;
  memory: SectionLabel;
  moves: SectionLabel;
  groupPlay: ImmersiveGroupPlay;
  sketchPlay: ImmersiveSketchPlay;
}

/** Names and colors describe the interface only. Model requests never take a template ID. */
export const IMMERSIVE_TEMPLATES = {
  classic: {
    title: '经典酒红', category: '其他', colors: ['#17090f', '#43202b', '#e1bf80'],
    group: ['角色群聊', 'Group chat'], sketch: ['小剧场', 'Sketch'],
    memory: ['记忆区', 'Memory'], moves: ['下一步', 'Your move'],
    groupPlay: 'pin', sketchPlay: 'pages',
  },
  satin_etiquette: {
    title: '缎带礼仪', category: '调教与 BDSM', colors: ['#240f22', '#4e253f', '#f6b5dc'],
    group: ['礼仪私语', 'Parlor'], sketch: ['课间片段', 'Interlude'],
    memory: ['礼仪手记', 'Journal'], moves: ['回应选项', 'Choices'],
    groupPlay: 'reveal', sketchPlay: 'mark',
  },
  strict_protocol: {
    title: '规训档案', category: '调教与 BDSM', colors: ['#141522', '#30324b', '#c3c8fa'],
    group: ['会话频道', 'Channel'], sketch: ['场外记录', 'Log'],
    memory: ['个人档案', 'Archive'], moves: ['下一步回应', 'Reply'],
    groupPlay: 'search', sketchPlay: 'sequence',
  },
  velvet_contract: {
    title: '黑绒契约', category: '调教与 BDSM', colors: ['#180d1a', '#432343', '#e4b3ef'],
    group: ['密谈', 'Private talk'], sketch: ['幕间札记', 'Interlude'],
    memory: ['契约记录', 'Record'], moves: ['可选答复', 'Choices'],
    groupPlay: 'pin', sketchPlay: 'draw',
  },
  leather_silver: {
    title: '皮革与银', category: '调教与 BDSM', colors: ['#11161a', '#2c3740', '#c7dce8'],
    group: ['私密频道', 'Private channel'], sketch: ['侧幕', 'Aside'],
    memory: ['个人记录', 'Record'], moves: ['自选回应', 'Reply'],
    groupPlay: 'compare', sketchPlay: 'pages',
  },
  cultivation: {
    title: '修仙 · 青玉', category: '修仙', colors: ['#0b1c19', '#21453c', '#ddce9b'],
    group: ['传音', 'Transmission'], sketch: ['修真消息', 'Realm news'],
    memory: ['见闻录', 'Journal'], moves: ['可选行动', 'Your move'],
    groupPlay: 'filter', sketchPlay: 'pages',
  },
  cloud_sect: {
    title: '仙门云笺', category: '修仙', colors: ['#102029', '#294353', '#bce3e7'],
    group: ['同门传讯', 'Sect notes'], sketch: ['山门逸闻', 'Sect news'],
    memory: ['云笺手札', 'Journal'], moves: ['去留之选', 'Choices'],
    groupPlay: 'compare', sketchPlay: 'draw',
  },
  demon_lantern: {
    title: '魔道玄灯', category: '修仙', colors: ['#180d23', '#422658', '#e7b7ff'],
    group: ['秘音', 'Whispers'], sketch: ['幽域异闻', 'Realm news'],
    memory: ['玄灯残卷', 'Archive'], moves: ['择路', 'Choices'],
    groupPlay: 'reveal', sketchPlay: 'draw',
  },
  star_path: {
    title: '星河问道', category: '修仙', colors: ['#111b2e', '#253959', '#e3d6ad'],
    group: ['星河传音', 'Transmission'], sketch: ['天象消息', 'Sky feed'],
    memory: ['问道录', 'Chronicle'], moves: ['下一步路', 'Choices'],
    groupPlay: 'filter', sketchPlay: 'sequence',
  },
  captivity_mystery: {
    title: '绑架悬疑', category: '悬疑与危局', colors: ['#221519', '#4d2c30', '#f2c09e'],
    group: ['断续通讯', 'Broken signal'], sketch: ['外部线索', 'Outside view'],
    memory: ['处境记录', 'Case notes'], moves: ['应对选项', 'Choices'],
    groupPlay: 'reveal', sketchPlay: 'sequence',
  },
  locked_room: {
    title: '密室余音', category: '悬疑与危局', colors: ['#191e1d', '#343e38', '#d9e1ba'],
    group: ['门外声息', 'Voices'], sketch: ['暗处切片', 'Aside'],
    memory: ['线索簿', 'Evidence'], moves: ['观察选项', 'Choices'],
    groupPlay: 'search', sketchPlay: 'draw',
  },
  red_thread: {
    title: '红线案卷', category: '悬疑与危局', colors: ['#211a15', '#4a382c', '#f4c46e'],
    group: ['证词交换', 'Witness feed'], sketch: ['案外动静', 'Case feed'],
    memory: ['调查卷宗', 'Case file'], moves: ['追问选项', 'Choices'],
    groupPlay: 'compare', sketchPlay: 'sequence',
  },
  emergency_signal: {
    title: '夜半警讯', category: '悬疑与危局', colors: ['#191a24', '#40364b', '#ffb9bd'],
    group: ['应急频道', 'Signal'], sketch: ['现场快照', 'Dispatch'],
    memory: ['事件日志', 'Timeline'], moves: ['应对选项', 'Choices'],
    groupPlay: 'search', sketchPlay: 'mark',
  },
  gothic: {
    title: '暗黑哥特', category: '黑暗', colors: ['#160e1e', '#3a2b45', '#e4c7dd'],
    group: ['长廊耳语', 'Whispers'], sketch: ['钟楼异闻', 'Gazette'],
    memory: ['黑页手抄', 'Ledger'], moves: ['下一步', 'Choices'],
    groupPlay: 'compare', sketchPlay: 'mark',
  },
  obsidian: {
    title: '深渊黑曜', category: '黑暗', colors: ['#101014', '#292733', '#d2c4e0'],
    group: ['深处回声', 'Echoes'], sketch: ['阴影片段', 'Fragments'],
    memory: ['黑曜纪事', 'Chronicle'], moves: ['行动选项', 'Choices'],
    groupPlay: 'reveal', sketchPlay: 'pages',
  },
  blood_moon: {
    title: '血月夜幕', category: '黑暗', colors: ['#240c12', '#55202c', '#ff999d'],
    group: ['夜行者低语', 'Night talk'], sketch: ['血月异闻', 'Moon feed'],
    memory: ['夜幕笔记', 'Notes'], moves: ['选择去向', 'Choices'],
    groupPlay: 'pin', sketchPlay: 'sequence',
  },
  rehearsal_mirror: {
    title: '镜前复盘', category: '调教与 BDSM', colors: ['#23151e', '#4d3347', '#f3c7da'],
    group: ['引导与点评', 'Feedback'], sketch: ['复盘清单', 'Review'],
    memory: ['练习笔记', 'Journal'], moves: ['玩家回应', 'Reply'],
    groupPlay: 'filter', sketchPlay: 'mark',
  },
  boundaries: {
    title: '边界协议', category: '调教与 BDSM', colors: ['#122027', '#2b414c', '#acdedd'],
    group: ['确认对话', 'Check-in'], sketch: ['条目浏览', 'Review'],
    memory: ['边界笔记', 'Notes'], moves: ['确认与调整', 'Choices'],
    groupPlay: 'search', sketchPlay: 'pages',
  },
  sealing_wax: {
    title: '火漆指令', category: '调教与 BDSM', colors: ['#25170e', '#483222', '#f0cd8d'],
    group: ['密封来信', 'Letters'], sketch: ['随机拆封', 'Sealed note'],
    memory: ['来信记录', 'Journal'], moves: ['回信草稿', 'Reply'],
    groupPlay: 'filter', sketchPlay: 'draw',
  },
  slow_guidance: {
    title: '渐进引导', category: '调教与 BDSM', colors: ['#261c21', '#4b373a', '#efb995'],
    group: ['引导留言', 'Guidance'], sketch: ['阶段回顾', 'Review'],
    memory: ['进度札记', 'Logbook'], moves: ['调整节奏', 'Choices'],
    groupPlay: 'pin', sketchPlay: 'mark',
  },
} satisfies Record<string, ImmersiveTemplate>;

export type BuiltinImmersiveTemplateId = keyof typeof IMMERSIVE_TEMPLATES;
export type CustomImmersiveTemplateId = `custom_${string}`;
export type ImmersiveTemplateId = BuiltinImmersiveTemplateId | CustomImmersiveTemplateId;
export type ImmersiveTemplateOverrides = Partial<Record<ImmersiveTemplateId, ImmersiveTemplate>>;
export const DEFAULT_IMMERSIVE_TEMPLATE = 'classic';
export const BUILTIN_IMMERSIVE_TEMPLATE_IDS = Object.keys(IMMERSIVE_TEMPLATES) as BuiltinImmersiveTemplateId[];

export const normalizeImmersiveTemplateId = (value: unknown): ImmersiveTemplateId | undefined => (
  typeof value === 'string' && (isBuiltinImmersiveTemplate(value) || /^custom_[a-z0-9]{8,36}$/.test(value))
    ? value as ImmersiveTemplateId : undefined
);

export const isBuiltinImmersiveTemplate = (value: string): value is BuiltinImmersiveTemplateId => (
  Object.prototype.hasOwnProperty.call(IMMERSIVE_TEMPLATES, value)
);

export const getImmersiveTemplate = (id: ImmersiveTemplateId, overrides: ImmersiveTemplateOverrides = {}): ImmersiveTemplate => (
  overrides[id] || (isBuiltinImmersiveTemplate(id) ? IMMERSIVE_TEMPLATES[id] : IMMERSIVE_TEMPLATES.classic)
);

export const immersiveTemplateColors = (template: ImmersiveTemplate) => {
  const [background, surface, accent] = template.colors;
  return {
    '--story-base': background,
    '--story-panel': surface,
    '--story-gold': accent,
    '--story-border': `${accent}55`,
  };
};
