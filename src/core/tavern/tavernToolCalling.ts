import { evaluateTavernDiceRoll } from './tavernSlashCommands';
import { buildTavernDataBankContext } from './tavernDataBank';
import { TavernVariableMap, mergeTavernVariables, resolveNestedVariablePath } from './tavernVariables';
import { TavernWorldbook, matchTavernWorldbooks } from './tavernWorldbooks';
import {
  buildTavernMcpOpenAiTools,
  executeCapturedTavernMcpTool,
  type TavernMcpRoute,
  isTavernMcpToolName,
  type TavernMcpServerConfig,
} from './tavernMcpClient';

export interface TavernToolTraceEntry {
  name: string;
  source: 'builtin' | 'mcp';
  args: Record<string, unknown>;
  success: boolean;
  summary: string;
  timestamp: number;
}

export interface TavernToolCallContext {
  cardId: string;
  charName: string;
  getVariables: () => TavernVariableMap;
  updateVariables: (patch: Record<string, string>) => void;
  worldbooks?: TavernWorldbook[];
  rng?: () => number;
  signal?: AbortSignal;
  mcpRoutes?: ReadonlyMap<string, TavernMcpRoute>;
  /** 可选：AI 主动生图工具回调（ST `stable-diffusion` function_tool 模式） */
  generateSceneImage?: (prompt: string, mode?: string) => Promise<{ ok: boolean; summary: string }>;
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
  {
    type: 'function',
    function: {
      name: 'list_worldbook_keys',
      description: 'List available worldbook/lorebook entry titles and trigger keywords for the active character so you can decide what lore to query with search_lore.',
      parameters: {
        type: 'object',
        properties: {
          filter: { type: 'string', description: 'Optional keyword filter to narrow down entry titles' },
        },
      },
    },
  },
];

export const TAVERN_IMAGE_GEN_TOOL: Record<string, unknown> = {
  type: 'function',
  function: {
    name: 'generate_scene_image',
    description: 'Generate an illustration/CG or character photo for the current story scene and attach it directly to your reply. Call only when a vivid visual moment, new location, outfit change, or selfie is requested or enhances the scene.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Detailed visual description of the scene/character to draw (English tags or clear Chinese description).' },
        mode: { type: 'string', enum: ['you', 'face', 'background', 'last', 'free_extend'], description: 'Framing mode: you (full body), face (close-up selfie), background (scenic bg), last (story CG), free_extend (custom).' },
      },
      required: ['prompt'],
    },
  },
};

export const getEffectiveTavernTools = (
  mcpServers?: readonly TavernMcpServerConfig[],
  options?: { enableImageTool?: boolean; mcpTools?: Array<Record<string, unknown>> },
): Array<Record<string, unknown>> => [
  ...TAVERN_BUILTIN_TOOLS,
  ...(options?.enableImageTool ? [TAVERN_IMAGE_GEN_TOOL] : []),
  ...(options?.mcpTools ?? buildTavernMcpOpenAiTools(mcpServers)),
];

export const executeTavernBuiltInTool = async (
  name: string,
  args: Record<string, any>,
  ctx: TavernToolCallContext,
): Promise<{ success: boolean; summary: string }> => {
  if (isTavernMcpToolName(name)) {
    return executeCapturedTavernMcpTool(name, args, ctx.mcpRoutes ?? new Map(), ctx.signal);
  }
  const safeArgs: Record<string, any> = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  switch (name) {
    case 'roll_dice': {
      const expr = typeof safeArgs.expression === 'string' && safeArgs.expression.trim() ? safeArgs.expression.trim() : '1d20';
      const rolled = evaluateTavernDiceRoll(expr, ctx.rng);
      if (!rolled) return { success: false, summary: `无效骰子表达式：${expr}` };
      const reason = typeof safeArgs.reason === 'string' && safeArgs.reason.trim() ? `（${safeArgs.reason.trim().slice(0, 60)}）` : '';
      return {
        success: true,
        summary: `掷骰 ${rolled.expression}${reason} = ${rolled.total}（明细：[${rolled.rolls.join(', ')}]${rolled.modifier ? (rolled.modifier > 0 ? ` + ${rolled.modifier}` : ` - ${Math.abs(rolled.modifier)}`) : ''}）`,
      };
    }

    case 'get_variable': {
      const vars = ctx.getVariables();
      const key = typeof safeArgs.key === 'string' ? safeArgs.key.trim() : '';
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
      const key = typeof safeArgs.key === 'string' ? safeArgs.key.trim().slice(0, 64) : '';
      const value = safeArgs.value !== undefined && safeArgs.value !== null ? String(safeArgs.value).slice(0, 400) : '';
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
      const query = typeof safeArgs.query === 'string' ? safeArgs.query.trim().slice(0, 200) : '';
      if (!query) return { success: false, summary: '缺少检索关键词 query' };
      const parts: string[] = [];
      if (ctx.worldbooks && ctx.worldbooks.length > 0) {
        const wbMatches = matchTavernWorldbooks(ctx.worldbooks, [{ role: 'user', content: query }], {
          cardId: ctx.cardId,
        });
        // 优先返回真正通过关键词命中的非常驻条目，避免已被系统提示词注入的蓝灯常驻条目挤占全部搜索名额
        const keywordHits = wbMatches.filter((m) => !m.entry.constant);
        const queryLower = query.toLowerCase();
        const relevantConstants = wbMatches.filter((m) => (
          m.entry.constant
          && (
            (m.entry.name && m.entry.name.toLowerCase().includes(queryLower))
            || m.entry.content.toLowerCase().includes(queryLower)
            || m.entry.keywords.some((kw) => kw && queryLower.includes(kw.toLowerCase()))
          )
        ));
        const prioritized = [...keywordHits, ...relevantConstants];
        for (const m of prioritized.slice(0, 4)) {
          parts.push(`【世界书·${m.entry.name || m.entry.keywords[0] || '设定'}】${m.entry.content.slice(0, 360)}`);
        }
      }
      const db = buildTavernDataBankContext(query, ctx.cardId, 3);
      if (db.context) parts.push(db.context.slice(0, 1200));
      if (parts.length === 0) return { success: true, summary: `未在世界书或资料库中找到与「${query}」相关的条目。` };
      return { success: true, summary: parts.join('\n\n').slice(0, 2400) };
    }

    case 'list_worldbook_keys': {
      const filter = typeof safeArgs.filter === 'string' ? safeArgs.filter.trim().toLowerCase() : '';
      const books = (ctx.worldbooks || []).filter((b) => (
        b.enabled && (!b.boundCardIds || b.boundCardIds.length === 0 || b.boundCardIds.includes(ctx.cardId))
      ));
      const rows: string[] = [];
      for (const book of books) {
        for (const entry of book.entries) {
          if (!entry.enabled) continue;
          const title = (entry.name || entry.keywords[0] || '未命名条目').trim();
          const kws = entry.keywords.slice(0, 5).join(', ');
          if (filter && !title.toLowerCase().includes(filter) && !kws.toLowerCase().includes(filter)) continue;
          rows.push(`• ${title}${kws ? ` [${kws}]` : ''}`);
          if (rows.length >= 25) break;
        }
        if (rows.length >= 25) break;
      }
      if (rows.length === 0) {
        return { success: true, summary: filter ? `未找到包含「${filter}」的世界书条目目录。` : '当前角色没有绑定的可用世界书条目。' };
      }
      return { success: true, summary: `可用世界书目录（共 ${rows.length} 条）：\n${rows.join('\n')}` };
    }

    case 'generate_scene_image': {
      const prompt = typeof safeArgs.prompt === 'string' ? safeArgs.prompt.trim().slice(0, 1_000) : '';
      const rawMode = typeof safeArgs.mode === 'string' ? safeArgs.mode.trim() : '';
      const mode = ['you', 'face', 'background', 'last', 'me', 'free_extend'].includes(rawMode) ? rawMode : 'free_extend';
      if (!prompt) return { success: false, summary: '生图提示词为空' };
      if (!ctx.generateSceneImage) return { success: false, summary: '当前会话未启用 AI 主动生图通道' };
      try {
        const res = await ctx.generateSceneImage(prompt, mode);
        return { success: res.ok, summary: res.summary };
      } catch (err) {
        return { success: false, summary: err instanceof Error ? err.message : 'AI 生图执行失败' };
      }
    }

    default:
      return { success: false, summary: `未知酒馆工具：${name}` };
  }
};
