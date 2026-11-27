/**
 * ST Narrator POV, Reply Length & Prose Style Lock (Wave 22)
 *
 * 解决长对话中 AI 视角漂移（你/我/他混用）、字数失控、越俎代庖替玩家行动（Godmoding）与文风跑偏问题。
 * 通过结构化契约按 @D1 注入，支持 /pov 1|2|3|off 与 /style-lock 快捷控制。
 */

export const TAVERN_NARRATIVE_STYLE_STORAGE_KEY = 'ycy_tavern_narrative_style_v1';

export type NarrativePovMode = 'auto' | 'second_you' | 'third_limited' | 'first_char' | 'omniscient';
export type NarrativeLengthMode = 'auto' | 'concise' | 'standard' | 'epic';
export type NarrativeBalanceMode = 'balanced' | 'dialogue_heavy' | 'descriptive_heavy';
export type NarrativeTonePreset = 'none' | 'cinematic_noir' | 'light_novel' | 'classical_elegant' | 'japanese_mono' | 'fast_drama' | 'eldritch_eerie';

export interface TavernNarrativeStyleState {
  enabled: boolean;
  pov: NarrativePovMode;
  lengthMode: NarrativeLengthMode;
  balanceMode: NarrativeBalanceMode;
  tonePreset: NarrativeTonePreset;
  antiGodmoding: boolean;
  useCornerQuotes: boolean;
  pureNovelProse: boolean;
  updatedAt: number;
}

export const NARRATIVE_POV_OPTIONS: Array<{ key: NarrativePovMode; label: string; rule: string }> = [
  { key: 'auto', label: '跟随原设', rule: '' },
  { key: 'second_you', label: '第二人称「你」', rule: '全程采用第二人称称呼玩家为“你”，以角色视角与“你”互动。' },
  { key: 'third_limited', label: '第三人称限知', rule: '全程采用第三人称小说体，仅聚焦当前角色的所见所感，不随意跳入他人内心。' },
  { key: 'first_char', label: '第一人称「我」', rule: '全程以角色第一人称“我”自述内心、动作与对白，增强代入感。' },
  { key: 'omniscient', label: '全知电影镜头', rule: '采用电影分镜般的第三人称全知视角，兼顾空间构图与多方微表情。' },
];

export const NARRATIVE_LENGTH_OPTIONS: Array<{ key: NarrativeLengthMode; label: string; rule: string }> = [
  { key: 'auto', label: '自由篇幅', rule: '' },
  { key: 'concise', label: '精炼短平快 (120–260字)', rule: '单次回复控制在 120–260 中文字左右，言简意赅、节奏明快。' },
  { key: 'standard', label: '标准小说段 (350–650字)', rule: '单次回复保持在 350–650 中文字，兼顾情绪铺垫与剧情推进。' },
  { key: 'epic', label: '厚重长篇 (800–1300字)', rule: '单次回复展开至 800–1300 中文字，充分刻画环境层次、心理暗流与细节质感。' },
];

export const NARRATIVE_TONE_OPTIONS: Array<{ key: NarrativeTonePreset; label: string; rule: string }> = [
  { key: 'none', label: '原卡默认文风', rule: '' },
  { key: 'cinematic_noir', label: '🎬 冷峻电影感', rule: '文风克制冷静、重光影构图与留白潜台词，减少直白情绪宣泄。' },
  { key: 'light_novel', label: '✨ 轻小说灵动', rule: '文风轻快生动、对白机敏有梗，动作反应富有画面感与青春气息。' },
  { key: 'classical_elegant', label: '📜 古典雅致', rule: '遣词典雅含蓄、韵律凝练，避免突兀的现代网络热词。' },
  { key: 'japanese_mono', label: '🌸 日式物哀细腻', rule: '注重季节感、细微声响与克制温柔的心理波动，留白余韵悠长。' },
  { key: 'fast_drama', label: '⚡ 美剧强冲突', rule: '高密度信息交锋与反转张力，每段结尾保留钩子或悬念。' },
  { key: 'eldritch_eerie', label: '🕯️ 诡谲悬疑压抑', rule: '强化未知不安感、异常感官细节与微妙违和，营造克苏鲁式心理压迫。' },
];

export const createDefaultNarrativeStyleState = (): TavernNarrativeStyleState => ({
  enabled: false,
  pov: 'auto',
  lengthMode: 'auto',
  balanceMode: 'balanced',
  tonePreset: 'none',
  antiGodmoding: true,
  useCornerQuotes: false,
  pureNovelProse: false,
  updatedAt: Date.now(),
});

export const applyPovCommandArg = (
  state: TavernNarrativeStyleState,
  rawArg: string,
): { next: TavernNarrativeStyleState; summary: string } | null => {
  const arg = String(rawArg || '').trim().toLowerCase();
  if (!arg) return null;
  if (arg === 'off' || arg === 'reset' || arg === '关闭') {
    const next: TavernNarrativeStyleState = { ...state, enabled: false, updatedAt: Date.now() };
    return { next, summary: '已关闭叙事视角与文风锁定' };
  }
  const map: Record<string, NarrativePovMode> = {
    '1': 'first_char', first: 'first_char', '第一人称': 'first_char',
    '2': 'second_you', second: 'second_you', '第二人称': 'second_you',
    '3': 'third_limited', third: 'third_limited', '第三人称': 'third_limited',
    omni: 'omniscient', '全知': 'omniscient',
  };
  const pov = map[arg];
  if (!pov) return null;
  const label = NARRATIVE_POV_OPTIONS.find((p) => p.key === pov)?.label || pov;
  const next: TavernNarrativeStyleState = { ...state, enabled: true, pov, updatedAt: Date.now() };
  return { next, summary: `🎭 已锁定叙事视角：${label}` };
};

export const buildNarrativeStylePromptBlock = (state: TavernNarrativeStyleState): string => {
  if (!state.enabled) return '';
  const rules: string[] = [];
  const povRule = NARRATIVE_POV_OPTIONS.find((p) => p.key === state.pov)?.rule;
  if (povRule) rules.push(`- 叙事视角：${povRule}`);
  const lenRule = NARRATIVE_LENGTH_OPTIONS.find((l) => l.key === state.lengthMode)?.rule;
  if (lenRule) rules.push(`- 目标篇幅：${lenRule}`);
  if (state.balanceMode === 'dialogue_heavy') {
    rules.push('- 描写配比：以高交互对白为主（对白占比 55%+），旁白精炼辅助。');
  } else if (state.balanceMode === 'descriptive_heavy') {
    rules.push('- 描写配比：侧重心理、动作与环境氛围渲染，对白克制点睛。');
  }
  const toneRule = NARRATIVE_TONE_OPTIONS.find((t) => t.key === state.tonePreset)?.rule;
  if (toneRule) rules.push(`- 文风基调：${toneRule}`);
  if (state.antiGodmoding) {
    rules.push('- 玩家主权（严禁越俎代庖）：绝对不要代替玩家做决定、代写玩家台词或强行判定玩家内心感受，留出互动回应空间。');
  }
  if (state.useCornerQuotes) {
    rules.push('- 标点规范：角色口语对白统一使用直角引号「」包裹。');
  }
  if (state.pureNovelProse) {
    rules.push('- 排版形式：使用纯小说自然段落，避免使用星号 *动作* 或剧本冒号格式。');
  }

  if (rules.length === 0) return '';
  return ['[Narrative POV & Prose Contract]', ...rules].join('\n');
};

type NarrativeStyleMap = Record<string, TavernNarrativeStyleState>;

const readAllStyles = (): NarrativeStyleMap => {
  try {
    const raw = localStorage.getItem(TAVERN_NARRATIVE_STYLE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernNarrativeStyle = (cardId: string): TavernNarrativeStyleState => {
  const all = readAllStyles();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultNarrativeStyleState();
  return { ...createDefaultNarrativeStyleState(), ...saved };
};

export const saveTavernNarrativeStyle = (cardId: string, state: TavernNarrativeStyleState): TavernNarrativeStyleState => {
  const next: TavernNarrativeStyleState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllStyles();
    all[cardId] = next;
    localStorage.setItem(TAVERN_NARRATIVE_STYLE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
