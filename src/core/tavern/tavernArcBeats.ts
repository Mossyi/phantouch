/**
 * ST Story Mode / Scene Pacing & Arc Beat Sheet Director (Wave 22)
 *
 * 面向未来剧情推进的「章节节拍表（Beat Sheet）」导演系统：
 * 内置 4 套经典叙事弧线模板（三幕剧 / 悬疑探案 / 慢热情感 / 副本冒险），
 * 仅将「当前激活节拍 + 下一步过渡提示」按 @D2 注入，防止 AI 过早跳过铺垫直奔结局。
 */

export const TAVERN_ARC_BEATS_STORAGE_KEY = 'ycy_tavern_arc_beats_v1';

export interface TavernStoryBeat {
  id: string;
  title: string;
  guidance: string;
  completed: boolean;
}

export interface TavernArcBeatsState {
  enabled: boolean;
  arcTitle: string;
  currentBeatIndex: number;
  beats: TavernStoryBeat[];
  injectDepth: number;
  updatedAt: number;
}

export const BUILT_IN_ARC_TEMPLATES: Array<{
  id: string;
  label: string;
  arcTitle: string;
  beats: Array<{ title: string; guidance: string }>;
}> = [
  {
    id: 'three_act',
    label: '🎬 三幕剧经典弧线',
    arcTitle: '三幕剧章节弧线',
    beats: [
      { title: '日常建立', guidance: '展现角色当下处境、人际张力与潜在渴望，埋下后续变局伏笔。' },
      { title: '激励事件', guidance: '打破平静的契机出现，迫使主角与角色不得不做出回应。' },
      { title: '冲突升级', guidance: '阻力与误解叠加，尝试解决问题的举动反而引发更大波澜。' },
      { title: '至暗时刻', guidance: '局势陷入低谷或信任危机，角色不得不直面内心最深的脆弱。' },
      { title: '高潮抉择', guidance: '关键摊牌或决定性行动爆发，前期伏笔集中引爆。' },
      { title: '余韵落幕', guidance: '尘埃落定后的情绪沉淀，呈现关系或命运的新常态。' },
    ],
  },
  {
    id: 'mystery_case',
    label: '🕵️ 悬疑探案节拍',
    arcTitle: '悬疑案件调查弧线',
    beats: [
      { title: '异常初现', guidance: '发现违和线索或突发事件，勾起强烈好奇与警觉。' },
      { title: '搜证受阻', guidance: '调查触及隐秘利益，证人闪烁其词或关键证据出现缺口。' },
      { title: '误导与反转', guidance: '看似顺理成章的推理被新细节推翻，真凶轮廓更加扑朔。' },
      { title: '真相逼近', guidance: '碎片线索拼出核心动机，危险随之悄然迫近。' },
      { title: '当面对峙', guidance: '揭穿谎言与真相博弈的紧张交锋。' },
    ],
  },
  {
    id: 'slowburn_romance',
    label: '💘 慢热情感升温',
    arcTitle: '慢热心动拉扯弧线',
    beats: [
      { title: '克制试探', guidance: '保持礼貌距离下的细微在意与眼神闪躲，绝不草率表白。' },
      { title: '并肩契机', guidance: '共同面对小风波或独处时刻，发现彼此不为人知的一面。' },
      { title: '微妙拉扯', guidance: '若有似无的占有欲、吃醋或保护欲浮现，言语却仍带矜持。' },
      { title: '防线松动', guidance: '在深夜或脆弱时刻卸下防备，流露超出寻常的偏爱。' },
      { title: '心意确认', guidance: '水到渠成的情感宣泄与双向奔赴。' },
    ],
  },
  {
    id: 'dungeon_expedition',
    label: '⚔️ 副本冒险推进',
    arcTitle: '险境探索弧线',
    beats: [
      { title: '战前整备', guidance: '明确任务目标、情报缺口与队伍分工。' },
      { title: '踏入险境', guidance: '呈现奇异生态、环境压迫感与初遇阻碍。' },
      { title: '意外变故', guidance: '遭遇伏击、机关或道德两难，消耗资源并考验默契。' },
      { title: '首领决战', guidance: '高燃协作对决，发挥此前伏笔与装备优势破局。' },
      { title: '战后归途', guidance: '盘点收获、疗伤复盘并引出下一章更大谜团。' },
    ],
  },
];

export const createDefaultArcBeatsState = (): TavernArcBeatsState => ({
  enabled: false,
  arcTitle: '当前剧情弧线',
  currentBeatIndex: 0,
  beats: [],
  injectDepth: 2,
  updatedAt: Date.now(),
});

export const applyArcTemplate = (
  state: TavernArcBeatsState,
  templateId: string,
): TavernArcBeatsState => {
  const tpl = BUILT_IN_ARC_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return state;
  const now = Date.now();
  return {
    ...state,
    enabled: true,
    arcTitle: tpl.arcTitle,
    currentBeatIndex: 0,
    beats: tpl.beats.map((b, idx) => ({
      id: `beat_${now}_${idx}`,
      title: b.title,
      guidance: b.guidance,
      completed: false,
    })),
    updatedAt: now,
  };
};

export const advanceToNextArcBeat = (state: TavernArcBeatsState): TavernArcBeatsState => {
  if (state.beats.length === 0) return state;
  const curIdx = Math.max(0, Math.min(state.beats.length - 1, state.currentBeatIndex));
  const nextBeats = state.beats.map((b, i) => (i === curIdx ? { ...b, completed: true } : b));
  const nextIdx = Math.min(state.beats.length - 1, curIdx + 1);
  return {
    ...state,
    beats: nextBeats,
    currentBeatIndex: nextIdx,
    updatedAt: Date.now(),
  };
};

export const buildArcBeatsPromptBlock = (state: TavernArcBeatsState): string => {
  if (!state.enabled || state.beats.length === 0) return '';
  const idx = Math.max(0, Math.min(state.beats.length - 1, state.currentBeatIndex));
  const cur = state.beats[idx];
  const next = state.beats[idx + 1];
  const lines = [
    `[Story Arc Beat Sheet — ${state.arcTitle || '当前章节'}]`,
    `当前所处节拍（${idx + 1}/${state.beats.length}）：【${cur.title}】`,
    `本节拍导演重点：${cur.guidance}`,
  ];
  if (next) {
    lines.push(`下一节拍预告：【${next.title}】（当前请专注于扎实展开【${cur.title}】，不要过早跳过铺垫直奔结局）`);
  } else {
    lines.push('当前已进入本弧线收束节拍，请注重情感余韵与伏笔呼应。');
  }
  return lines.join('\n');
};

type ArcBeatsStorageMap = Record<string, TavernArcBeatsState>;

const readAllArcBeats = (): ArcBeatsStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_ARC_BEATS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernArcBeats = (cardId: string): TavernArcBeatsState => {
  const all = readAllArcBeats();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultArcBeatsState();
  return {
    ...createDefaultArcBeatsState(),
    ...saved,
    beats: Array.isArray(saved.beats) ? saved.beats : [],
    currentBeatIndex: Number.isFinite(saved.currentBeatIndex) ? Math.max(0, Math.round(saved.currentBeatIndex)) : 0,
  };
};

export const saveTavernArcBeats = (cardId: string, state: TavernArcBeatsState): TavernArcBeatsState => {
  const next: TavernArcBeatsState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllArcBeats();
    all[cardId] = next;
    localStorage.setItem(TAVERN_ARC_BEATS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
