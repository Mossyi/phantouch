export interface TavernDiceRollResult {
  expression: string;
  count: number;
  sides: number;
  modifier: number;
  rolls: number[];
  total: number;
  formatted: string;
}

/**
 * 安全解析并掷出常见桌面 RPG 骰子表达式（如 `1d20`、`d100`、`2d6+3`、`3d8-2`）。
 * 严格限制数量 1~100 颗、面数 2~1000，杜绝恶意超大数据消耗。
 */
export const evaluateTavernDiceRoll = (
  rawExpr: string,
  rng: () => number = Math.random,
): TavernDiceRollResult | null => {
  const clean = String(rawExpr || '').trim().replace(/\s+/g, '');
  const match = clean.match(/^(\d{0,3})d(\d{1,4})([+-]\d{1,4})?$/i);
  if (!match) return null;
  const count = match[1] ? Number(match[1]) : 1;
  const sides = Number(match[2]);
  const modifier = match[3] ? Number(match[3]) : 0;
  if (!Number.isInteger(count) || count < 1 || count > 100) return null;
  if (!Number.isInteger(sides) || sides < 2 || sides > 1000) return null;
  if (!Number.isInteger(modifier) || Math.abs(modifier) > 9999) return null;

  const rolls: number[] = [];
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    const val = Math.floor(Math.min(0.9999999, Math.max(0, rng())) * sides) + 1;
    rolls.push(val);
    sum += val;
  }
  const total = sum + modifier;
  const modText = modifier > 0 ? `+${modifier}` : (modifier < 0 ? `${modifier}` : '');
  const expr = `${count}d${sides}${modText}`;
  const detail = rolls.length > 1 ? `[${rolls.join(' + ')}]${modText}` : `${rolls[0]}${modText}`;
  return {
    expression: expr,
    count,
    sides,
    modifier,
    rolls,
    total,
    formatted: `🎲 掷骰 ${expr} = ${total}（${detail}）`,
  };
};
