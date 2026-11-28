import { readCachedJsonRecord, writeCachedJsonRecord } from './tavernLazyStoreCache';
/**
 * ST Faction Reputation & World Tension Tracker (Wave 23)
 *
 * 宏观势力声望（-100 死敌 ~ +100 崇拜，自动推导 7 档关系阶梯）与全局局势紧张度追踪，
 * 按 @D3 注入世界政治/组织格局，适配奇幻王国、赛博公司、校园派系等宏大世界观 RP。
 */

export const TAVERN_FACTIONS_STORAGE_KEY = 'ycy_tavern_factions_v1';

export interface TavernFactionEntry {
  id: string;
  name: string;
  /** -100..+100 */
  reputation: number;
  stanceNote?: string;
}

export interface TavernFactionsState {
  enabled: boolean;
  /** 0..100 全局局势紧张/警戒度 */
  worldTension: number;
  tensionLabel: string;
  factions: TavernFactionEntry[];
  injectDepth: number;
  updatedAt: number;
}

export const deriveFactionStandingTier = (rep: number): { label: string; colorClass: string } => {
  if (rep <= -70) return { label: '💀 死敌', colorClass: 'bg-red-700 text-white' };
  if (rep <= -30) return { label: '⚔️ 敌对', colorClass: 'bg-rose-100 text-rose-800' };
  if (rep <= -10) return { label: '😒 冷淡', colorClass: 'bg-orange-100 text-orange-800' };
  if (rep < 15) return { label: '⚖️ 中立', colorClass: 'bg-slate-100 text-slate-700' };
  if (rep < 45) return { label: '🤝 友善', colorClass: 'bg-emerald-100 text-emerald-800' };
  if (rep < 75) return { label: '🛡️ 信赖', colorClass: 'bg-sky-100 text-sky-800' };
  return { label: '👑 崇拜', colorClass: 'bg-amber-400 text-amber-950' };
};

export const FACTION_STARTER_PACKS: Array<{
  id: string;
  label: string;
  tensionLabel: string;
  worldTension: number;
  factions: Array<Omit<TavernFactionEntry, 'id'>>;
}> = [
  {
    id: 'fantasy_realm',
    label: '⚔️ 奇幻王国势力',
    tensionLabel: '边境暗流警戒度',
    worldTension: 35,
    factions: [
      { name: '银翼骑士团', reputation: 20, stanceNote: '守序王室卫队，重视荣誉与契约' },
      { name: '星象法师塔', reputation: 5, stanceNote: '中立学术机构，对古代遗物高度敏感' },
      { name: '暗影商盟', reputation: -15, stanceNote: '掌控地下黑市与情报网络' },
    ],
  },
  {
    id: 'cyber_corps',
    label: '🌃 赛博巨企阵营',
    tensionLabel: '全域通缉/警戒等级',
    worldTension: 45,
    factions: [
      { name: '天穹重工集团', reputation: -25, stanceNote: '垄断安保与义体供应的巨企' },
      { name: '自由黑客公社', reputation: 30, stanceNote: '活跃在下城区的反监控同盟' },
      { name: '新港治安署', reputation: 0, stanceNote: '夹在巨企与市民间的执法机构' },
    ],
  },
  {
    id: 'academy_clubs',
    label: '🏫 校园派系声望',
    tensionLabel: '校园风波热度',
    worldTension: 20,
    factions: [
      { name: '学生会执行部', reputation: 10, stanceNote: '掌握社团预算与纪律审批' },
      { name: '新闻调查社', reputation: 15, stanceNote: '消息灵通，热衷挖掘校内八卦秘闻' },
      { name: '风纪委员会', reputation: -5, stanceNote: '严查越界行为' },
    ],
  },
];

export const createDefaultFactionsState = (): TavernFactionsState => ({
  enabled: false,
  worldTension: 25,
  tensionLabel: '局势紧张度',
  factions: [],
  injectDepth: 3,
  updatedAt: Date.now(),
});

export const applyFactionStarterPack = (
  state: TavernFactionsState,
  packId: string,
): TavernFactionsState => {
  const pack = FACTION_STARTER_PACKS.find((p) => p.id === packId);
  if (!pack) return state;
  const now = Date.now();
  return {
    ...state,
    enabled: true,
    worldTension: pack.worldTension,
    tensionLabel: pack.tensionLabel,
    factions: pack.factions.map((f, idx) => ({ ...f, id: `fac_${now}_${idx}` })),
    updatedAt: now,
  };
};

export const adjustFactionReputation = (
  state: TavernFactionsState,
  nameOrId: string,
  delta: number,
): { next: TavernFactionsState; matched?: TavernFactionEntry } => {
  const q = String(nameOrId || '').trim().toLowerCase();
  if (!q) return { next: state, matched: undefined };
  const safeDelta = Number.isFinite(delta) ? Math.round(delta) : 0;
  const targetIdx = (() => {
    const exactId = state.factions.findIndex((f) => f.id === nameOrId);
    if (exactId >= 0) return exactId;
    const exactName = state.factions.findIndex((f) => f.name.toLowerCase() === q);
    if (exactName >= 0) return exactName;
    return state.factions.findIndex((f) => f.name.toLowerCase().includes(q));
  })();
  if (targetIdx < 0) return { next: state, matched: undefined };
  let matched: TavernFactionEntry | undefined;
  const nextFactions = state.factions.map((f, idx) => {
    if (idx === targetIdx) {
      const baseRep = Number.isFinite(f.reputation) ? f.reputation : 0;
      matched = { ...f, reputation: Math.max(-100, Math.min(100, baseRep + safeDelta)) };
      return matched;
    }
    return f;
  });
  return {
    next: { ...state, enabled: true, factions: nextFactions, updatedAt: Date.now() },
    matched,
  };
};

export const buildFactionsPromptBlock = (state: TavernFactionsState): string => {
  if (!state.enabled || state.factions.length === 0) return '';
  const lines = [
    '[World Factions & Macro Standing]',
    `${state.tensionLabel || '局势紧张度'}：${state.worldTension}/100`,
  ];
  for (const f of state.factions.slice(0, 12)) {
    const tier = deriveFactionStandingTier(f.reputation);
    const sign = f.reputation > 0 ? `+${f.reputation}` : `${f.reputation}`;
    lines.push(`- ${f.name}：${tier.label} (${sign})${f.stanceNote ? ` — ${f.stanceNote}` : ''}`);
  }
  lines.push('请让各阵营成员的态度、情报开放度与环境戒备程度与上述声望和局势紧张度保持一致。');
  return lines.join('\n');
};

type FactionsStorageMap = Record<string, TavernFactionsState>;

const readAllFactions = (): FactionsStorageMap => {
  return readCachedJsonRecord(TAVERN_FACTIONS_STORAGE_KEY) as any;
};

export const loadTavernFactions = (cardId: string): TavernFactionsState => {
  const all = readAllFactions();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultFactionsState();
  return {
    ...createDefaultFactionsState(),
    ...saved,
    factions: Array.isArray(saved.factions) ? saved.factions : [],
    worldTension: Number.isFinite(saved.worldTension) ? Math.max(0, Math.min(100, Math.round(saved.worldTension))) : 25,
  };
};

export const saveTavernFactions = (cardId: string, state: TavernFactionsState): TavernFactionsState => {
  const next: TavernFactionsState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllFactions();
    all[cardId] = next;
    writeCachedJsonRecord(TAVERN_FACTIONS_STORAGE_KEY, all as Record<string, unknown>);
  } catch {
    // ignore
  }
  return next;
};
