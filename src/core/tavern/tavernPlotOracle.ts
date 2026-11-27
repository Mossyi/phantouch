/**
 * ST Mythic GME Fate Oracle & Plot Twist Deck (Wave 21)
 *
 * 零 Token 消耗的跑团/单人叙事神谕引擎：
 * 1) Mythic GME 风格「概率 × 混乱度 (Chaos Factor 1–9)」命运是非判定（大成功/是/否/大失败 + 对子触发随机突发事件）；
 * 2) 四大题材「动作 × 主题」灵感火花抽取器（现代都市 / 悬疑推理 / 奇幻冒险 / 恋爱情感）；
 * 3) 可一键将抽出的神谕/反转写入导演舞台指令（@D0）引导下一轮剧情。
 */

export const TAVERN_PLOT_ORACLE_STORAGE_KEY = 'ycy_tavern_plot_oracle_v1';

export type OracleOddsLevel =
  | 'almost_certain'
  | 'likely'
  | 'fifty_fifty'
  | 'unlikely'
  | 'almost_impossible';

export type OracleGenreKey = 'modern' | 'mystery' | 'fantasy' | 'romance';

export type OracleVerdict = 'exceptional_yes' | 'yes' | 'no' | 'exceptional_no';

export interface OracleHistoryEntry {
  id: string;
  kind: 'fate' | 'spark';
  timestamp: number;
  question?: string;
  odds?: OracleOddsLevel;
  chaosFactor: number;
  roll?: number;
  threshold?: number;
  verdict?: OracleVerdict;
  randomEventTriggered?: boolean;
  sparkGenre?: OracleGenreKey;
  sparkAction?: string;
  sparkSubject?: string;
  summary: string;
}

export interface TavernPlotOracleState {
  chaosFactor: number; // 1..9, default 5
  genre: OracleGenreKey;
  history: OracleHistoryEntry[];
  updatedAt: number;
}

export const ORACLE_ODDS_OPTIONS: Array<{ key: OracleOddsLevel; label: string; baseThreshold: number }> = [
  { key: 'almost_certain', label: '几乎必然', baseThreshold: 85 },
  { key: 'likely', label: '很可能', baseThreshold: 65 },
  { key: 'fifty_fifty', label: '五五开', baseThreshold: 50 },
  { key: 'unlikely', label: '不太可能', baseThreshold: 35 },
  { key: 'almost_impossible', label: '几乎不可能', baseThreshold: 15 },
];

export const ORACLE_GENRE_OPTIONS: Array<{ key: OracleGenreKey; label: string; emoji: string }> = [
  { key: 'modern', label: '现代都市', emoji: '🌆' },
  { key: 'mystery', label: '悬疑推理', emoji: '🕵️' },
  { key: 'fantasy', label: '奇幻冒险', emoji: '🗡️' },
  { key: 'romance', label: '恋爱情感', emoji: '💌' },
];

const SPARK_TABLES: Record<OracleGenreKey, { actions: string[]; subjects: string[] }> = {
  modern: {
    actions: ['截获', '偶遇', '违约', '掩盖', '追踪', '曝光', '托付', '逼近', '失联', '交易', '反悔', '试探'],
    subjects: ['加密手机', '旧日同窗', '停电的电梯', '未寄出的信', '监控盲区', '天台访客', '匿名转账', '雨夜出租车', '门禁记录', '破损合影', '深夜来电', '备用钥匙'],
  },
  mystery: {
    actions: ['伪造', '篡改', '揭穿', '诱导', '销毁', '模仿', '窃听', '反转', '嫁祸', '潜入', '破译', '隐瞒'],
    subjects: ['不在场证明', '缺失的日记页', '双重身份', '停摆的怀表', '反锁的书房', '陌生指纹', '遗嘱条款', '目击者证词', '暗格钥匙', '异常血迹', '匿名警告信', '录音杂音'],
  },
  fantasy: {
    actions: ['唤醒', '封印', '献祭', '背叛', '契约', '裂解', '预言', '吞噬', '守望', '夺回', '堕落', '降临'],
    subjects: ['失落圣遗物', '古老血脉', '裂缝深渊', '禁忌咒文', '月蚀祭坛', '流亡骑士', '龙息余烬', '星象预兆', '破碎王冠', '影之使者', '边境哨塔', '失控魔导器'],
  },
  romance: {
    actions: ['吃醋', '试探', '误会', '守护', '坦白', '克制', '失约', '挽留', '靠近', '躲避', '偏爱', '破防'],
    subjects: ['未说完的告白', '旧情敌现身', '共撑一把伞', '醉后真言', '意外的触碰', '深夜便利店', '藏起的礼物', '温柔的谎言', '同居新规', '突降暴雨', '熟悉的气息', '手机屏保'],
  },
};

export const VERDICT_LABELS: Record<OracleVerdict, string> = {
  exceptional_yes: '✨ 大成功·必然如此 (Exceptional Yes)',
  yes: '✅ 是 (Yes)',
  no: '❌ 否 (No)',
  exceptional_no: '💥 大失败·截然相反 (Exceptional No)',
};

export const createDefaultPlotOracleState = (): TavernPlotOracleState => ({
  chaosFactor: 5,
  genre: 'modern',
  history: [],
  updatedAt: Date.now(),
});

export const computeFateThreshold = (odds: OracleOddsLevel, chaosFactor: number): number => {
  const cf = Math.max(1, Math.min(9, Math.round(chaosFactor)));
  const entry = ORACLE_ODDS_OPTIONS.find((o) => o.key === odds) || ORACLE_ODDS_OPTIONS[2];
  // Chaos factor shifts YES likelihood by (CF - 5) * 6, clamped to [5, 95]
  return Math.max(5, Math.min(95, entry.baseThreshold + (cf - 5) * 6));
};

/** 检查是否为 d100 对子（11, 22, ..., 99）且个位数 <= chaosFactor */
export const isRandomEventDouble = (roll: number, chaosFactor: number): boolean => {
  if (roll < 11 || roll > 99) return false;
  const tens = Math.floor(roll / 10);
  const ones = roll % 10;
  return tens === ones && tens <= Math.max(1, Math.min(9, Math.round(chaosFactor)));
};

export const rollSparkTwist = (
  genre: OracleGenreKey,
  chaosFactor = 5,
  rng: () => number = Math.random,
): OracleHistoryEntry => {
  const table = SPARK_TABLES[genre] || SPARK_TABLES.modern;
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.min(0.999999, Math.max(0, rng())) * arr.length)];
  const sparkAction = pick(table.actions);
  const sparkSubject = pick(table.subjects);
  const genreMeta = ORACLE_GENRE_OPTIONS.find((g) => g.key === genre) || ORACLE_GENRE_OPTIONS[0];
  return {
    id: `ora_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'spark',
    timestamp: Date.now(),
    chaosFactor: Math.max(1, Math.min(9, Math.round(chaosFactor))),
    sparkGenre: genre,
    sparkAction,
    sparkSubject,
    summary: `🎴 灵感火花（${genreMeta.label}）：【${sparkAction}】×【${sparkSubject}】`,
  };
};

export const rollFateOracle = (
  question: string,
  odds: OracleOddsLevel,
  chaosFactor: number,
  genre: OracleGenreKey = 'modern',
  rng: () => number = Math.random,
): OracleHistoryEntry => {
  const cf = Math.max(1, Math.min(9, Math.round(chaosFactor)));
  const threshold = computeFateThreshold(odds, cf);
  const roll = Math.floor(Math.min(0.999999, Math.max(0, rng())) * 100) + 1;

  const exceptionalYesLimit = Math.max(1, Math.round(threshold * 0.2));
  const exceptionalNoStart = Math.min(100, 100 - Math.max(1, Math.round((100 - threshold) * 0.2)) + 1);

  let verdict: OracleVerdict;
  if (roll <= exceptionalYesLimit) verdict = 'exceptional_yes';
  else if (roll <= threshold) verdict = 'yes';
  else if (roll >= exceptionalNoStart) verdict = 'exceptional_no';
  else verdict = 'no';

  const randomEventTriggered = isRandomEventDouble(roll, cf);
  let sparkAction: string | undefined;
  let sparkSubject: string | undefined;
  if (randomEventTriggered) {
    const spark = rollSparkTwist(genre, cf, rng);
    sparkAction = spark.sparkAction;
    sparkSubject = spark.sparkSubject;
  }

  const cleanQ = String(question || '').trim() || '命运判定';
  const oddsLabel = (ORACLE_ODDS_OPTIONS.find((o) => o.key === odds) || ORACLE_ODDS_OPTIONS[2]).label;
  const eventNote = randomEventTriggered ? ` ⚡ 触发随机突发事件：【${sparkAction}】×【${sparkSubject}】` : '';

  return {
    id: `ora_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'fate',
    timestamp: Date.now(),
    question: cleanQ,
    odds,
    chaosFactor: cf,
    roll,
    threshold,
    verdict,
    randomEventTriggered,
    sparkGenre: randomEventTriggered ? genre : undefined,
    sparkAction,
    sparkSubject,
    summary: `🔮 神谕「${cleanQ}」（${oddsLabel} · 混乱度${cf} · 掷出 ${roll}/${threshold}）→ ${VERDICT_LABELS[verdict]}${eventNote}`,
  };
};

export const buildDirectorCueFromOracleEntry = (entry: OracleHistoryEntry): string => {
  if (entry.kind === 'spark') {
    return `请在接下来的剧情中自然融入这一灵感转折：【${entry.sparkAction}】与【${entry.sparkSubject}】，制造新鲜戏剧推进。`;
  }
  const base = `命运神谕已裁定「${entry.question}」的结果为：${entry.verdict ? VERDICT_LABELS[entry.verdict] : '已定'}。`;
  const twist = entry.randomEventTriggered && entry.sparkAction && entry.sparkSubject
    ? `同时意外触发突发事件：【${entry.sparkAction}】×【${entry.sparkSubject}】，请将其自然织入本轮剧情。`
    : '请顺应这一命运结果自然演绎。';
  return `${base}${twist}`;
};

type OracleStorageMap = Record<string, TavernPlotOracleState>;

const readAllOracles = (): OracleStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_PLOT_ORACLE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernPlotOracle = (cardId: string): TavernPlotOracleState => {
  const all = readAllOracles();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultPlotOracleState();
  return {
    chaosFactor: Number.isFinite(saved.chaosFactor) ? Math.max(1, Math.min(9, Math.round(saved.chaosFactor))) : 5,
    genre: saved.genre || 'modern',
    history: Array.isArray(saved.history) ? saved.history.slice(0, 40) : [],
    updatedAt: saved.updatedAt || Date.now(),
  };
};

export const saveTavernPlotOracle = (cardId: string, state: TavernPlotOracleState): TavernPlotOracleState => {
  const next: TavernPlotOracleState = {
    ...state,
    chaosFactor: Math.max(1, Math.min(9, Math.round(state.chaosFactor))),
    history: state.history.slice(0, 40),
    updatedAt: Date.now(),
  };
  try {
    const all = readAllOracles();
    all[cardId] = next;
    localStorage.setItem(TAVERN_PLOT_ORACLE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
