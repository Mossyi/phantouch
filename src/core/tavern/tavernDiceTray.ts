/**
 * ST `Extension-Dice` (`SillyTavern/Extension-Dice`)：
 * 可视化 D&D 多面骰盘引擎，支持 d4/d6/d8/d10/d12/d20/d100、修正值、D&D 5e 优势/劣势检定、大成功/大失败判定。
 */

export const TAVERN_DICE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
export type TavernDiceSides = typeof TAVERN_DICE_SIDES[number];
export type TavernDiceRollMode = 'normal' | 'advantage' | 'disadvantage';

export interface TavernDiceRollRequest {
  sides: number;
  count?: number;
  modifier?: number;
  mode?: TavernDiceRollMode;
  label?: string;
  rng?: () => number;
}

export interface TavernDiceRollRecord {
  id: string;
  sides: number;
  count: number;
  modifier: number;
  mode: TavernDiceRollMode;
  label: string;
  /** 全部投掷出的单颗骰面 */
  rolls: number[];
  /** 生效计入总分的骰面（优势/劣势时只取最高/最低） */
  keptRolls: number[];
  total: number;
  crit: 'nat_max' | 'nat_one' | null;
  timestamp: number;
}

export const rollTavernDiceTray = (req: TavernDiceRollRequest): TavernDiceRollRecord => {
  const sides = Math.min(1000, Math.max(2, Math.round(Number(req.sides) || 20)));
  const mode: TavernDiceRollMode = req.mode === 'advantage' || req.mode === 'disadvantage' ? req.mode : 'normal';
  const count = mode === 'normal'
    ? Math.min(20, Math.max(1, Math.round(Number(req.count) || 1)))
    : 2;
  const modifier = Number.isFinite(Number(req.modifier))
    ? Math.min(999, Math.max(-999, Math.round(Number(req.modifier))))
    : 0;
  const rng = req.rng || Math.random;
  const rollOne = () => Math.floor(Math.min(0.9999999, Math.max(0, rng())) * sides) + 1;

  const rolls = Array.from({ length: count }, () => rollOne());
  let keptRolls: number[];
  if (mode === 'advantage') {
    keptRolls = [Math.max(...rolls)];
  } else if (mode === 'disadvantage') {
    keptRolls = [Math.min(...rolls)];
  } else {
    keptRolls = [...rolls];
  }

  const sum = keptRolls.reduce((acc, n) => acc + n, 0);
  const total = sum + modifier;
  const singleEffective = keptRolls.length === 1 ? keptRolls[0] : null;
  const crit: TavernDiceRollRecord['crit'] = sides === 20 && singleEffective === 20
    ? 'nat_max'
    : (sides === 20 && singleEffective === 1 ? 'nat_one' : null);

  return {
    id: `dice_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    sides,
    count: mode === 'normal' ? count : 1,
    modifier,
    mode,
    label: String(req.label || '').trim().slice(0, 40),
    rolls,
    keptRolls,
    total,
    crit,
    timestamp: Date.now(),
  };
};

export const formatDiceRollForChat = (record: TavernDiceRollRecord): string => {
  const titlePart = record.label ? `【${record.label}】` : '';
  const modPart = record.modifier > 0 ? ` + ${record.modifier}` : (record.modifier < 0 ? ` - ${Math.abs(record.modifier)}` : '');
  const modePart = record.mode === 'advantage'
    ? `优势 [${record.rolls.join(', ')}] → 取 ${record.keptRolls[0]}`
    : record.mode === 'disadvantage'
      ? `劣势 [${record.rolls.join(', ')}] → 取 ${record.keptRolls[0]}`
      : `[${record.rolls.join(' + ')}]`;
  const critPart = record.crit === 'nat_max'
    ? ' 🎉大成功 (Nat 20)！'
    : record.crit === 'nat_one'
      ? ' 💀大失败 (Nat 1)！'
      : '';
  return `🎲 ${titlePart}${record.count}d${record.sides}（${modePart}）${modPart} = ${record.total}${critPart}`;
};
