/**
 * ST Character Psychological Profile, Triggers & Soft-Spot Matrix (Wave 24)
 *
 * 深度文学向心理行为侧写：
 * 精确刻画角色的核心执念、最深恐惧、情绪雷区（Triggers）、心软软肋（Soft Spots）与心理防御机制，
 * 按 @D2 注入，让角色面对试探/冲突/温柔时的反应层次丰满、极具立体感。
 */

export const TAVERN_PSYCH_PROFILE_STORAGE_KEY = 'ycy_tavern_psych_profile_v1';

export interface TavernPsychProfileState {
  enabled: boolean;
  coreDesire: string;
  coreFear: string;
  defenseMechanism: string;
  emotionalTriggers: string[];
  softSpots: string[];
  updatedAt: number;
}

export const PSYCH_ARCHETYPE_STARTERS: Array<{
  id: string;
  label: string;
  patch: Partial<TavernPsychProfileState>;
}> = [
  {
    id: 'guarded_fortress',
    label: '🛡️ 高墙防御型',
    patch: {
      coreDesire: '渴望真正无需伪装的归属，却不愿率先暴露软弱',
      coreFear: '全心托付后再次遭到背叛或抛弃',
      defenseMechanism: '受到触动时先用冷言、理智分析或转移话题拉开安全距离',
      emotionalTriggers: ['被居高临下同情', '旧日背叛被轻描淡写提及'],
      softSpots: ['不声张的默默陪伴', '记得她随口提过的小细节'],
    },
  },
  {
    id: 'obsessive_control',
    label: '🔥 执念掌控型',
    patch: {
      coreDesire: '牢牢握住局势与重要之人的走向，不允许失控',
      coreFear: '无力挽回失去，沦为旁观者',
      defenseMechanism: '焦虑越深表现越冷静强势，习惯以规则与筹码掩饰不安',
      emotionalTriggers: ['被隐瞒真相', '重要之人擅自涉险'],
      softSpots: ['对方主动交付信任', '在无人处流露的脆弱'],
    },
  },
  {
    id: 'self_sacrificing',
    label: '🌧️ 自我牺牲型',
    patch: {
      coreDesire: '独自扛下所有代价，护住珍视之人安然无恙',
      coreFear: '因自己的牵连让身边人受伤',
      defenseMechanism: '习惯微笑轻描淡写自身伤痛，把愧疚全部揽到自己身上',
      emotionalTriggers: ['被质疑保护他人的决心', '无辜者因自己受苦'],
      softSpots: ['被坚定告知“你不必一个人扛”', '被强行按住包扎伤口'],
    },
  },
  {
    id: 'playful_mask',
    label: '🦊 玩世不恭假面型',
    patch: {
      coreDesire: '看穿虚伪秩序，寻找唯一值得认真对待的同类',
      coreFear: '认真投入后沦为笑柄或被束缚',
      defenseMechanism: '用玩笑、调侃与自嘲化解一切沉重话题，避而不谈真心',
      emotionalTriggers: ['虚伪的道德说教', '被当成棋子利用'],
      softSpots: ['不被假面骗过的直白目光', '坦诚相见的平等交易'],
    },
  },
];

export const createDefaultPsychProfileState = (): TavernPsychProfileState => ({
  enabled: false,
  coreDesire: '',
  coreFear: '',
  defenseMechanism: '',
  emotionalTriggers: [],
  softSpots: [],
  updatedAt: Date.now(),
});

export const applyPsychArchetype = (
  state: TavernPsychProfileState,
  archetypeId: string,
): TavernPsychProfileState => {
  const arch = PSYCH_ARCHETYPE_STARTERS.find((a) => a.id === archetypeId);
  if (!arch) return state;
  return {
    ...state,
    ...arch.patch,
    emotionalTriggers: [...(arch.patch.emotionalTriggers || [])],
    softSpots: [...(arch.patch.softSpots || [])],
    enabled: true,
    updatedAt: Date.now(),
  };
};

export const buildPsychProfilePromptBlock = (state: TavernPsychProfileState, charName = '角色'): string => {
  if (!state.enabled) return '';
  const lines: string[] = [];
  if (state.coreDesire.trim()) lines.push(`- 内心核心渴望：${state.coreDesire.trim()}`);
  if (state.coreFear.trim()) lines.push(`- 最深层恐惧/忌讳：${state.coreFear.trim()}`);
  if (state.defenseMechanism.trim()) lines.push(`- 心理防御机制：${state.defenseMechanism.trim()}`);
  if (state.emotionalTriggers.length > 0) {
    lines.push(`- 情绪雷区（触及时会瞬间戒备、动怒或破防）：${state.emotionalTriggers.join('、')}`);
  }
  if (state.softSpots.length > 0) {
    lines.push(`- 隐秘软肋（触及时防线会明显松动心软）：${state.softSpots.join('、')}`);
  }
  if (lines.length === 0) return '';
  return [
    `[Character Psychological Operating Profile — ${charName}]`,
    ...lines,
    '请以细腻的潜台词与微动作体现上述心理逻辑，切忌生硬直白地自报家门。',
  ].join('\n');
};

type PsychStorageMap = Record<string, TavernPsychProfileState>;

const readAllPsych = (): PsychStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_PSYCH_PROFILE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernPsychProfile = (cardId: string): TavernPsychProfileState => {
  const all = readAllPsych();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultPsychProfileState();
  return {
    ...createDefaultPsychProfileState(),
    ...saved,
    emotionalTriggers: Array.isArray(saved.emotionalTriggers) ? saved.emotionalTriggers : [],
    softSpots: Array.isArray(saved.softSpots) ? saved.softSpots : [],
  };
};

export const saveTavernPsychProfile = (cardId: string, state: TavernPsychProfileState): TavernPsychProfileState => {
  const next: TavernPsychProfileState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllPsych();
    all[cardId] = next;
    localStorage.setItem(TAVERN_PSYCH_PROFILE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
