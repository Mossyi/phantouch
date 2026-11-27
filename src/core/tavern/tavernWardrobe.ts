/**
 * ST Character Wardrobe & Outfit Preset Switcher (Wave 23)
 *
 * 结构化服装槽位与套装切换器（区别于图片立绘服装包）：
 * 精确追踪当前着装（上装/下装/外套/鞋袜/配饰/发型妆容）与实时衣着状态（整洁/淋湿/凌乱/破损），
 * 按 @D2 稳定注入，解决长对话 15 轮后 AI 忘记角色当前穿搭的痛点。
 */

export const TAVERN_WARDROBE_STORAGE_KEY = 'ycy_tavern_wardrobe_v1';

export interface TavernOutfitPreset {
  id: string;
  name: string;
  top: string;
  bottom: string;
  outerwear?: string;
  footwear?: string;
  accessories?: string;
  hairAndMakeup?: string;
}

export interface TavernWardrobeState {
  enabled: boolean;
  activeOutfitId: string;
  condition: string;
  outfits: TavernOutfitPreset[];
  injectDepth: number;
  updatedAt: number;
}

export const WARDROBE_CONDITION_CHIPS = [
  '✨ 整洁如新',
  '💧 被雨淋湿',
  '🌪️ 略显凌乱',
  '🩹 沾染尘土/微损',
  '🔥 沾有烟火气息',
  '🌸 残留淡淡香气',
];

export const BUILT_IN_OUTFIT_STARTERS: Array<Omit<TavernOutfitPreset, 'id'>> = [
  {
    name: '日常休闲',
    top: '米白色针织毛衣',
    bottom: '深蓝直筒长裤',
    outerwear: '驼色轻薄风衣',
    footwear: '低帮皮革短靴',
    accessories: '细银项链与腕表',
    hairAndMakeup: '自然披散长发，淡妆',
  },
  {
    name: '晚宴礼服',
    top: '暗红丝绒收腰长裙',
    bottom: '及踝鱼尾裙摆',
    outerwear: '黑色蕾丝披肩',
    footwear: '细带高跟鞋',
    accessories: '珍珠耳坠与手拿包',
    hairAndMakeup: '低盘挽发，红唇精致妆容',
  },
  {
    name: '雨夜行动',
    top: '黑色高领紧身打底',
    bottom: '深灰工装长裤',
    outerwear: '防水连帽长风衣',
    footwear: '防滑系带作战靴',
    accessories: '露指手套与银质挂坠',
    hairAndMakeup: '高马尾利落束起',
  },
  {
    name: '居家松弛',
    top: '宽松浅灰棉质卫衣',
    bottom: '软糯格子居家短裤',
    footwear: '毛绒棉拖',
    accessories: '黑框眼镜',
    hairAndMakeup: '随手夹起的丸子头，素颜',
  },
];

export const createDefaultWardrobeState = (): TavernWardrobeState => ({
  enabled: false,
  activeOutfitId: '',
  condition: '✨ 整洁如新',
  outfits: [],
  injectDepth: 2,
  updatedAt: Date.now(),
});

export const seedWardrobeStarters = (state: TavernWardrobeState): TavernWardrobeState => {
  const now = Date.now();
  const seeded: TavernOutfitPreset[] = BUILT_IN_OUTFIT_STARTERS.map((o, idx) => ({
    ...o,
    id: `outfit_${now}_${idx}`,
  }));
  return {
    ...state,
    enabled: true,
    outfits: seeded,
    activeOutfitId: seeded[0].id,
    updatedAt: now,
  };
};

export const upsertOutfitPreset = (
  state: TavernWardrobeState,
  preset: Omit<TavernOutfitPreset, 'id'> & { id?: string },
): TavernWardrobeState => {
  const name = String(preset.name || '').trim().slice(0, 28);
  if (!name) return state;
  const id = preset.id || `outfit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: TavernOutfitPreset = {
    id,
    name,
    top: String(preset.top || '').trim().slice(0, 60),
    bottom: String(preset.bottom || '').trim().slice(0, 60),
    outerwear: String(preset.outerwear || '').trim().slice(0, 60) || undefined,
    footwear: String(preset.footwear || '').trim().slice(0, 40) || undefined,
    accessories: String(preset.accessories || '').trim().slice(0, 60) || undefined,
    hairAndMakeup: String(preset.hairAndMakeup || '').trim().slice(0, 60) || undefined,
  };
  const exists = state.outfits.some((o) => o.id === id);
  const nextOutfits = exists
    ? state.outfits.map((o) => (o.id === id ? item : o))
    : [item, ...state.outfits].slice(0, 24);
  return {
    ...state,
    enabled: true,
    activeOutfitId: id,
    outfits: nextOutfits,
    updatedAt: Date.now(),
  };
};

export const applyOutfitCommandArg = (
  state: TavernWardrobeState,
  rawArg: string,
): { next: TavernWardrobeState; summary: string } | null => {
  const trimmed = String(rawArg || '').trim();
  if (!trimmed) return null;

  const condMatch = trimmed.match(/^(?:state|cond|状态)\s+(.+)$/i);
  if (condMatch) {
    const cond = condMatch[1].trim().slice(0, 40);
    const next: TavernWardrobeState = { ...state, enabled: true, condition: cond, updatedAt: Date.now() };
    return { next, summary: `👗 已更新衣着状态：${cond}` };
  }

  const q = trimmed.toLowerCase();
  const matched = state.outfits.find((o) => o.name.toLowerCase() === q)
    || state.outfits.find((o) => o.name.toLowerCase().includes(q));
  if (!matched) return null;
  const next: TavernWardrobeState = { ...state, enabled: true, activeOutfitId: matched.id, updatedAt: Date.now() };
  return { next, summary: `👗 已换装为【${matched.name}】` };
};

export const buildWardrobePromptBlock = (state: TavernWardrobeState, charName = '角色'): string => {
  if (!state.enabled || state.outfits.length === 0) return '';
  const active = state.outfits.find((o) => o.id === state.activeOutfitId) || state.outfits[0];
  if (!active) return '';
  const parts: string[] = [];
  if (active.top) parts.push(`上装：${active.top}`);
  if (active.bottom) parts.push(`下装：${active.bottom}`);
  if (active.outerwear) parts.push(`外套：${active.outerwear}`);
  if (active.footwear) parts.push(`鞋袜：${active.footwear}`);
  if (active.accessories) parts.push(`配饰：${active.accessories}`);
  if (active.hairAndMakeup) parts.push(`发型妆容：${active.hairAndMakeup}`);

  const lines = [
    `[Active Outfit & Appearance — ${charName}]`,
    `当前套装：${active.name}`,
    parts.length ? `着装细节：${parts.join(' ｜ ')}` : '',
    state.condition.trim() ? `衣着实时状态：${state.condition.trim()}` : '',
    '请保持外观、衣物材质与实时状态的前后连贯，不要在未换装的情况下写错衣着。',
  ].filter(Boolean);
  return lines.join('\n');
};

type WardrobeStorageMap = Record<string, TavernWardrobeState>;

const readAllWardrobes = (): WardrobeStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_WARDROBE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernWardrobe = (cardId: string): TavernWardrobeState => {
  const all = readAllWardrobes();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultWardrobeState();
  return {
    ...createDefaultWardrobeState(),
    ...saved,
    outfits: Array.isArray(saved.outfits) ? saved.outfits : [],
  };
};

export const saveTavernWardrobe = (cardId: string, state: TavernWardrobeState): TavernWardrobeState => {
  const next: TavernWardrobeState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllWardrobes();
    all[cardId] = next;
    localStorage.setItem(TAVERN_WARDROBE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
