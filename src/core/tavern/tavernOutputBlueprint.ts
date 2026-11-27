/**
 * ST Response Structure Blueprint & Modular Output Formatter (Wave 24)
 *
 * 控制每轮 AI 回复的“结构骨架”（而非 POV 或字数）：
 * 一键切换纯粹小说正文、正文+隐藏内心独白、电影分镜体、正文+幕后伏笔钩子、正文+角色私密日记批注，
 * 并支持自定义附加尾部模块，按 @D1 稳定注入。
 */

export const TAVERN_OUTPUT_BLUEPRINT_STORAGE_KEY = 'ycy_tavern_output_blueprint_v1';

export type OutputBlueprintPresetId =
  | 'none'
  | 'pure_novel'
  | 'inner_thought_footer'
  | 'cinema_script'
  | 'cliffhanger_hook'
  | 'secret_diary_note'
  | 'custom';

export interface TavernOutputBlueprintState {
  enabled: boolean;
  presetId: OutputBlueprintPresetId;
  customInstruction: string;
  updatedAt: number;
}

export const OUTPUT_BLUEPRINT_PRESETS: Array<{
  id: Exclude<OutputBlueprintPresetId, 'none' | 'custom'>;
  label: string;
  description: string;
  rule: string;
}> = [
  {
    id: 'pure_novel',
    label: '📖 纯粹沉浸小说正文',
    description: '只输出自然连贯的小说正文，严禁附带任何状态栏、选项列表或 OOC 解释',
    rule: '仅输出纯粹流畅的小说剧情正文与对白，禁止在开头或结尾附加任何状态面板、行动选项、括号注释或系统总结。',
  },
  {
    id: 'inner_thought_footer',
    label: '💭 正文 + 角色隐藏心声',
    description: '正文结束后换行附 1–2 句「💭 心声：…」揭露角色未说出口的真实想法',
    rule: '先输出完整剧情正文；在正文末尾另起一行，用 `> 💭 心声：...` 格式附上 1–2 句角色此刻深藏心底、未向玩家表露的真实想法。',
  },
  {
    id: 'cinema_script',
    label: '🎬 电影分镜脚本体',
    description: '以【场景/光影】开篇，紧接紧凑镜头动作与高张力对白',
    rule: '每轮以一行简短电影场记（如 `【场景 · 光影/环境音】`）开篇，随后以极具镜头感的短段落交替推进动作与对白。',
  },
  {
    id: 'cliffhanger_hook',
    label: '🪝 章节正文 + 结尾悬念钩子',
    description: '保证每轮结尾落在一个可立即接戏的动作、反问或异常细节上',
    rule: '正文推进完毕后，结尾务必落在一个具体的悬念细节、未尽的动作或抛给玩家的互动问句上，切忌以平淡说教或总结性抒情收尾。',
  },
  {
    id: 'secret_diary_note',
    label: '📓 正文 + 角色私密日记批注',
    description: '文末附一行第一人称私密手记，增强情绪余韵与反差感',
    rule: '先输出完整剧情正文；文末空一行后附加 `— 📓 私密手记：...`（1–2 句角色事后写进日记里的克制真言）。',
  },
];

export const createDefaultOutputBlueprintState = (): TavernOutputBlueprintState => ({
  enabled: false,
  presetId: 'none',
  customInstruction: '',
  updatedAt: Date.now(),
});

export const buildOutputBlueprintPromptBlock = (state: TavernOutputBlueprintState): string => {
  if (!state.enabled || state.presetId === 'none') return '';
  let rule = '';
  if (state.presetId === 'custom') {
    rule = String(state.customInstruction || '').trim();
  } else {
    rule = OUTPUT_BLUEPRINT_PRESETS.find((p) => p.id === state.presetId)?.rule || '';
  }
  if (!rule) return '';
  return [
    '[Response Structure Blueprint]',
    `本轮回复结构规范：${rule}`,
  ].join('\n');
};

type BlueprintStorageMap = Record<string, TavernOutputBlueprintState>;

const readAllBlueprints = (): BlueprintStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_OUTPUT_BLUEPRINT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernOutputBlueprint = (cardId: string): TavernOutputBlueprintState => {
  const all = readAllBlueprints();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultOutputBlueprintState();
  return { ...createDefaultOutputBlueprintState(), ...saved };
};

export const saveTavernOutputBlueprint = (cardId: string, state: TavernOutputBlueprintState): TavernOutputBlueprintState => {
  const next: TavernOutputBlueprintState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllBlueprints();
    all[cardId] = next;
    localStorage.setItem(TAVERN_OUTPUT_BLUEPRINT_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
