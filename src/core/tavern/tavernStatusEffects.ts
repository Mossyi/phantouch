import { readCachedJsonRecord, writeCachedJsonRecord } from './tavernLazyStoreCache';
/**
 * ST Timed Status Effects / Buffs & Conditions Tracker (Wave 23)
 *
 * 追踪角色/玩家身上的临时生理、心理或奇幻状态（Buff / Debuff / Condition），
 * 支持「剩余回合倒计时（每次发消息自动 -1，归零自动消退）」与 12 个一键预设状态芯片，按 @D2 注入。
 */

export const TAVERN_STATUS_EFFECTS_STORAGE_KEY = 'ycy_tavern_status_effects_v1';

export type StatusEffectCategory = 'physical' | 'mental' | 'special';

export interface TavernStatusEffectItem {
  id: string;
  name: string;
  target: 'char' | 'user' | 'both';
  category: StatusEffectCategory;
  effectNote: string;
  /** null = 持续直至手动解除；正整数 = 剩余回合数，每轮发送自动减 1 并归零移除 */
  remainingTurns: number | null;
}

export interface TavernStatusEffectsState {
  enabled: boolean;
  effects: TavernStatusEffectItem[];
  injectDepth: number;
  updatedAt: number;
}

export const BUILT_IN_STATUS_EFFECT_CHIPS: Array<Omit<TavernStatusEffectItem, 'id'>> = [
  { name: '🩹 轻伤渗血', target: 'char', category: 'physical', effectNote: '行动略受牵制，偶有痛楚反应', remainingTurns: 5 },
  { name: '🥱 极度疲惫', target: 'char', category: 'physical', effectNote: '眼皮沉重、反应变慢，渴望休息', remainingTurns: 4 },
  { name: '🍷 微醺上头', target: 'char', category: 'physical', effectNote: '双颊微热、防备心下降、言语更直率', remainingTurns: 4 },
  { name: '🤒 畏寒发烧', target: 'char', category: 'physical', effectNote: '体温偏高、呼吸微促、需要照料', remainingTurns: 6 },
  { name: '👁️ 高度警惕', target: 'char', category: 'mental', effectNote: '留意周围异响与对方措辞破绽', remainingTurns: 5 },
  { name: '💓 心神动摇', target: 'char', category: 'mental', effectNote: '表面强装镇定，呼吸与视线却容易暴露情绪', remainingTurns: 3 },
  { name: '⚡ 肾上腺素飙升', target: 'both', category: 'mental', effectNote: '感官敏锐、决断迅速、心跳剧烈', remainingTurns: 3 },
  { name: '😔 深陷愧疚', target: 'char', category: 'mental', effectNote: '回避直视并试图弥补过失', remainingTurns: 5 },
  { name: '🌫️ 隐匿潜行', target: 'both', category: 'special', effectNote: '压低呼吸与脚步，避免惊动外部目标', remainingTurns: 4 },
  { name: '🔮 魔力枯竭', target: 'char', category: 'special', effectNote: '无法施展高阶术法，精神虚弱', remainingTurns: 5 },
  { name: '🛡️ 祝福庇护', target: 'both', category: 'special', effectNote: '微弱暖意护体，抵御恐惧与寒意', remainingTurns: 6 },
  { name: '⛓️ 束缚受限', target: 'char', category: 'special', effectNote: '行动自由受限，需设法脱困或谈判', remainingTurns: null },
];

export const createDefaultStatusEffectsState = (): TavernStatusEffectsState => ({
  enabled: false,
  effects: [],
  injectDepth: 2,
  updatedAt: Date.now(),
});

export const addStatusEffectItem = (
  state: TavernStatusEffectsState,
  item: Omit<TavernStatusEffectItem, 'id'>,
): TavernStatusEffectsState => {
  const cleanName = String(item.name || '').trim().slice(0, 28);
  if (!cleanName) return state;
  const existingIdx = state.effects.findIndex((e) => e.name.toLowerCase() === cleanName.toLowerCase() && e.target === item.target);
  const nextItem: TavernStatusEffectItem = {
    ...item,
    id: existingIdx >= 0 ? state.effects[existingIdx].id : `eff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    effectNote: String(item.effectNote || '').trim().slice(0, 100),
    remainingTurns: item.remainingTurns === null
      ? null
      : (Number.isFinite(item.remainingTurns) ? Math.max(1, Math.min(99, Math.round(item.remainingTurns))) : null),
  };
  const nextEffects = existingIdx >= 0
    ? state.effects.map((e, i) => (i === existingIdx ? nextItem : e))
    : [nextItem, ...state.effects].slice(0, 20);
  return {
    ...state,
    enabled: true,
    effects: nextEffects,
    updatedAt: Date.now(),
  };
};

/** 每轮玩家发送后自动扣减有回合倒计时的状态，归零自动移除 */
export const tickStatusEffectsTurn = (
  state: TavernStatusEffectsState,
): { next: TavernStatusEffectsState; expiredNames: string[] } => {
  if (!state.enabled || state.effects.length === 0) return { next: state, expiredNames: [] };
  const expiredNames: string[] = [];
  const nextEffects: TavernStatusEffectItem[] = [];
  let changed = false;

  for (const eff of state.effects) {
    if (eff.remainingTurns === null || !Number.isFinite(eff.remainingTurns)) {
      nextEffects.push(eff.remainingTurns === null ? eff : { ...eff, remainingTurns: null });
      continue;
    }
    changed = true;
    const rem = eff.remainingTurns - 1;
    if (rem <= 0) {
      expiredNames.push(eff.name);
    } else {
      nextEffects.push({ ...eff, remainingTurns: rem });
    }
  }
  if (!changed) return { next: state, expiredNames: [] };
  return {
    next: { ...state, effects: nextEffects, updatedAt: Date.now() },
    expiredNames,
  };
};

export const buildStatusEffectsPromptBlock = (
  state: TavernStatusEffectsState,
  charName = '角色',
  userName = '玩家',
): string => {
  if (!state.enabled || state.effects.length === 0) return '';
  const targetLabel = (t: TavernStatusEffectItem['target']) => (
    t === 'char' ? charName : t === 'user' ? userName : `${charName}与${userName}`
  );
  const lines = ['[Active Status Effects & Temporary Conditions]'];
  for (const eff of state.effects.slice(0, 10)) {
    const turnTag = eff.remainingTurns === null ? '持续' : `剩余${eff.remainingTurns}轮`;
    lines.push(`- [${targetLabel(eff.target)}] ${eff.name}（${turnTag}）：${eff.effectNote || '请自然体现该状态影响'}`);
  }
  lines.push('请在肢体细节、呼吸语调与行动能力上自然体现上述生效中状态，不要凭空忽略。');
  return lines.join('\n');
};

type EffectsStorageMap = Record<string, TavernStatusEffectsState>;

const readAllEffects = (): EffectsStorageMap => {
  return readCachedJsonRecord(TAVERN_STATUS_EFFECTS_STORAGE_KEY) as any;
};

export const loadTavernStatusEffects = (cardId: string): TavernStatusEffectsState => {
  const all = readAllEffects();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultStatusEffectsState();
  return {
    ...createDefaultStatusEffectsState(),
    ...saved,
    effects: Array.isArray(saved.effects) ? saved.effects : [],
  };
};

export const saveTavernStatusEffects = (cardId: string, state: TavernStatusEffectsState): TavernStatusEffectsState => {
  const next: TavernStatusEffectsState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllEffects();
    all[cardId] = next;
    writeCachedJsonRecord(TAVERN_STATUS_EFFECTS_STORAGE_KEY, all as Record<string, unknown>);
  } catch {
    // ignore
  }
  return next;
};
