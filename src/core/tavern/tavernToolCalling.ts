import { evaluateTavernDiceRoll } from './tavernSlashCommands';
import { buildTavernDataBankContext } from './tavernDataBank';
import { TavernVariableMap, mergeTavernVariables, resolveNestedVariablePath } from './tavernVariables';
import { TavernWorldbook, matchTavernWorldbooks } from './tavernWorldbooks';

export interface TavernToolCallContext {
  cardId: string;
  charName: string;
  getVariables: () => TavernVariableMap;
  updateVariables: (patch: Record<string, string>) => void;
  worldbooks?: TavernWorldbook[];
  rng?: () => number;
}

/**
 * ST 1.19 `tool-calling.js` 原生酒馆纯文本安全工具清单：
 * 严禁暴露任何硬件控制能力，仅限 RPG 掷骰、会话变量读写与世界书/资料库检索。
 */
export const TAVERN_BUILTIN_TOOLS: Array<Record<string, unknown>> = [
  {
    type: 'function',
    function: {
      name: 'roll_dice',
      description: 'Roll RPG tabletop dice (e.g. "1d20+5", "3d6", "1d100") and return the deterministic outcome.',
      parameters: {
        type: 'object',
        properties: {
          expression: { type: 'string', description: 'Dice notation like 1d20, 2d6+3, 1d100' },
          reason: { type: 'string', description: 'Optional check reason (e.g. perception check)' },
        },
        required: ['expression'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_variable',
      description: 'Read a current chat story/RPG variable (e.g. hp, gold, affection, location).',
      parameters: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'Variable key name (leave empty to list all keys)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_variable',
      description: 'Update a chat story/RPG variable value (numbers or short strings).',
      parameters: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'Variable key name' },
          value: { type: 'string', description: 'New string or numeric value' },
        },
        required: ['key', 'value'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_lore',
      description: 'Search the character worldbook entries and Data Bank documents for specific lore, places, items, or history.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keywords or topic to search' },
        },
        required: ['query'],
      },
    },
  },
];

export const executeTavernBuiltInTool = async (
  name: string,
  args: Record<string, any>,
  ctx: TavernToolCallContext,
): Promise<{ success: boolean; summary: string }> => {
  switch (name) {
    case 'roll_dice': {
      const expr = typeof args.expression === 'string' && args.expression.trim() ? args.expression.trim() : '1d20';
      const rolled = evaluateTavernDiceRoll(expr, ctx.rng);
      if (!rolled) return { success: false, summary: `无效骰子表达式：${expr}` };
      const reason = typeof args.reason === 'string' && args.reason.trim() ? `（${args.reason.trim().slice(0, 60)}）` : '';
      return {
        success: true,
        summary: `掷骰 ${rolled.expression}${reason} = ${rolled.total}（明细：[${rolled.rolls.join(', ')}]${rolled.modifier ? (rolled.modifier > 0 ? ` + ${rolled.modifier}` : ` - ${Math.abs(rolled.modifier)}`) : ''}）`,
      };
    }

    case 'get_variable': {
      const vars = ctx.getVariables();
      const key = typeof args.key === 'string' ? args.key.trim() : '';
      if (!key) {
        const entries = Object.entries(vars).slice(0, 30);
        if (entries.length === 0) return { success: true, summary: '当前没有已设置的剧情变量。' };
        return { success: true, summary: entries.map(([k, v]) => `${k}=${v}`).join('; ') };
      }
      const hasDirect = Object.prototype.hasOwnProperty.call(vars, key);
      const val = hasDirect ? vars[key] : resolveNestedVariablePath(vars, key);
      return {
        success: true,
        summary: hasDirect || val !== '' ? `${key} = ${val}` : `变量 ${key} 尚未设置。`,
      };
    }

    case 'set_variable': {
      const key = typeof args.key === 'string' ? args.key.trim().slice(0, 64) : '';
      const value = args.value !== undefined && args.value !== null ? String(args.value).slice(0, 400) : '';
      if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return { success: false, summary: '变量名无效或受系统保护' };
      }
      const next = mergeTavernVariables(ctx.getVariables(), { [key]: value });
      if (!Object.prototype.hasOwnProperty.call(next, key)) {
        return { success: false, summary: `变量 ${key} 未能写入（可能已达变量数量上限）` };
      }
      ctx.updateVariables({ [key]: next[key] });
      return { success: true, summary: `已更新变量 ${key} = ${next[key]}` };
    }

    case 'search_lore': {
      const query = typeof args.query === 'string' ? args.query.trim().slice(0, 200) : '';
      if (!query) return { success: false, summary: '缺少检索关键词 query' };
      const parts: string[] = [];
      if (ctx.worldbooks && ctx.worldbooks.length > 0) {
        const wbMatches = matchTavernWorldbooks(ctx.worldbooks, [{ role: 'user', content: query }], {
          cardId: ctx.cardId,
        });
        for (const m of wbMatches.slice(0, 4)) {
          parts.push(`【世界书·${m.entry.name || m.entry.keywords[0] || '设定'}】${m.entry.content.slice(0, 360)}`);
        }
      }
      const db = buildTavernDataBankContext(query, ctx.cardId, 3);
      if (db.context) parts.push(db.context.slice(0, 1200));
      if (parts.length === 0) return { success: true, summary: `未在世界书或资料库中找到与「${query}」相关的条目。` };
      return { success: true, summary: parts.join('\n\n').slice(0, 2400) };
    }

    default:
      return { success: false, summary: `未知酒馆工具：${name}` };
  }
};
