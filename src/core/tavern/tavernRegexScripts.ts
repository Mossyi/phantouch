import { expandTavernMacros, type TavernMacroContext } from './tavernMacros';

import { emitTavernSyncMutation, isSuppressingSyncEcho } from './tavernSyncEvents';
import { readParsedLargeTavernValue, writeLargeTavernValue } from './tavernLargeStorage';
import { isTavernExtensionSubsystemPaused } from './tavernExtensionMaster';

export const TAVERN_ST_REGEX_STORAGE_KEY = 'ycy_tavern_st_regex_scripts_v1';
export const TAVERN_SCOPED_REGEX_MUTED_KEY = 'ycy_tavern_scoped_regex_muted_cards_v1';
export const MAX_ST_REGEX_SCRIPTS = 60;
export const MAX_ST_REGEX_INPUT = 300_000;
export const MAX_ST_REGEX_REPLACE_LENGTH = 120_000;

/**
 * 对齐 SillyTavern / 像素酒馆 Regex Extension (`regex_scripts`) 的数据结构：
 * placement: 1=USER_INPUT, 2=AI_OUTPUT, 3=SLASH_COMMAND, 5=WORLD_INFO
 * substituteRegex: 0=NONE, 1=RAW, 2=ESCAPED
 */
export interface SillyTavernRegexScript {
  id: string;
  scriptName: string;
  findRegex: string;
  replaceString: string;
  trimStrings: string[];
  placement: number[];
  disabled: boolean;
  markdownOnly: boolean;
  promptOnly: boolean;
  runOnEdit?: boolean;
  substituteRegex?: 0 | 1 | 2;
  minDepth?: number | null;
  maxDepth?: number | null;
  /** 可选绑定角色卡 ID（来自角色卡 extensions.regex_scripts） */
  cardId?: string;
}

const createId = (prefix = 'st_regex'): string => {
  const suffix = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${suffix}`;
};

export const normalizeStRegexScript = (value: unknown, index = 0, cardId?: string): SillyTavernRegexScript | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const findRegex = typeof raw.findRegex === 'string' ? raw.findRegex.trim().slice(0, 2_000) : '';
  if (!findRegex) return null;
  const idRaw = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(raw.id.trim())
    ? raw.id.trim()
    : createId(`st_rx_${index}`);
  const placement = Array.isArray(raw.placement)
    ? [...new Set(raw.placement.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 10))]
    : [2];
  const trimStrings = Array.isArray(raw.trimStrings)
    ? raw.trimStrings.filter((s): s is string => typeof s === 'string' && s.length > 0).map((s) => s.slice(0, 200)).slice(0, 20)
    : [];
  const parseOptionalDepth = (value: unknown, allowNegativeOne: boolean): number | null => {
    if (value === null || value === undefined || typeof value === 'boolean') return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    const rounded = Math.round(n);
    if (allowNegativeOne) return Math.max(-1, rounded);
    // ST 约定 maxDepth < 0（如 -1）表示无深度上限
    return rounded < 0 ? null : rounded;
  };
  const minDepth = parseOptionalDepth(raw.minDepth, true);
  const maxDepth = parseOptionalDepth(raw.maxDepth, false);
  const subRaw = raw.substituteRegex === null || raw.substituteRegex === undefined || raw.substituteRegex === '' || typeof raw.substituteRegex === 'boolean'
    ? NaN
    : Number(raw.substituteRegex);
  const substituteRegex: 0 | 1 | 2 | undefined = subRaw === 1 || subRaw === 2 ? subRaw : (subRaw === 0 ? 0 : undefined);

  return {
    id: idRaw,
    scriptName: typeof raw.scriptName === 'string' && raw.scriptName.trim()
      ? raw.scriptName.trim().slice(0, 100)
      : `ST 正则脚本 ${index + 1}`,
    findRegex,
    replaceString: typeof raw.replaceString === 'string' ? raw.replaceString.slice(0, MAX_ST_REGEX_REPLACE_LENGTH) : '',
    trimStrings,
    placement: Array.isArray(raw.placement) ? placement : [2],
    disabled: raw.disabled === true,
    markdownOnly: raw.markdownOnly === true,
    promptOnly: raw.promptOnly === true,
    runOnEdit: raw.runOnEdit === true,
    ...(substituteRegex !== undefined ? { substituteRegex } : {}),
    minDepth,
    maxDepth,
    ...(cardId ? { cardId } : (typeof raw.cardId === 'string' && raw.cardId.trim() ? { cardId: raw.cardId.trim().slice(0, 160) } : {})),
  };
};

export const importStRegexScripts = (value: unknown, cardId?: string): SillyTavernRegexScript[] => {
  if (!value) return [];
  let list: unknown[] = [];
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === 'object') {
    const raw = value as Record<string, unknown>;
    if (Array.isArray(raw.regex_scripts)) list = raw.regex_scripts;
    else if (Array.isArray(raw.scripts)) list = raw.scripts;
    else if (raw.extensions && typeof raw.extensions === 'object' && Array.isArray((raw.extensions as Record<string, unknown>).regex_scripts)) {
      list = (raw.extensions as Record<string, unknown>).regex_scripts as unknown[];
    } else if (raw.data && typeof raw.data === 'object' && (raw.data as Record<string, unknown>).extensions && typeof (raw.data as Record<string, unknown>).extensions === 'object') {
      const ext = (raw.data as Record<string, unknown>).extensions as Record<string, unknown>;
      if (Array.isArray(ext.regex_scripts)) list = ext.regex_scripts;
    } else if (typeof raw.findRegex === 'string') {
      list = [raw];
    }
  }
  const seen = new Set<string>();
  const out: SillyTavernRegexScript[] = [];
  list.slice(0, MAX_ST_REGEX_SCRIPTS).forEach((item, index) => {
    const normalized = normalizeStRegexScript(item, index, cardId);
    if (!normalized) return;
    let id = normalized.id;
    let suffix = 2;
    while (seen.has(id)) { id = `${normalized.id.slice(0, 100)}_${suffix++}`; }
    seen.add(id);
    out.push(id === normalized.id ? normalized : { ...normalized, id });
  });
  return out;
};

export const loadGlobalStRegexScripts = (): SillyTavernRegexScript[] =>
  readParsedLargeTavernValue(TAVERN_ST_REGEX_STORAGE_KEY, (raw) => {
    try {
      return importStRegexScripts(JSON.parse(raw || '[]'));
    } catch {
      return [];
    }
  });

export const saveGlobalStRegexScripts = (scripts: SillyTavernRegexScript[]): boolean => {
  if (typeof localStorage === 'undefined' && typeof indexedDB === 'undefined') return true;
  try {
    const syncOrigin = isSuppressingSyncEcho() ? 'remote' : 'local';
    const res = writeLargeTavernValue(TAVERN_ST_REGEX_STORAGE_KEY, JSON.stringify(importStRegexScripts(scripts)));
    const accepted = res.persisted || res.offloadedToIdb;
    if (res.persisted) {
      emitTavernSyncMutation('presets', 'all', 'upsert', syncOrigin);
    } else {
      void res.completion.then(({ persisted: asyncPersisted }) => {
        if (asyncPersisted) emitTavernSyncMutation('presets', 'all', 'upsert', syncOrigin);
      });
    }
    return accepted;
  } catch {
    return false;
  }
};

/**
 * ST 1.19 `regex/engine.js: isScopedScriptsAllowed`：按角色卡一键静音/启用卡内自带正则脚本（不破坏原卡）。
 */
export const loadMutedScopedRegexCardIds = (): string[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(TAVERN_SCOPED_REGEX_MUTED_KEY) || '[]');
    return Array.isArray(parsed)
      ? [...new Set(parsed.filter((id): id is string => typeof id === 'string' && Boolean(id.trim())))]
      : [];
  } catch {
    return [];
  }
};

export const isCardScopedRegexMuted = (cardId: string): boolean => (
  Boolean(cardId && loadMutedScopedRegexCardIds().includes(cardId))
);

export const setCardScopedRegexMuted = (cardId: string, muted: boolean): boolean => {
  if (!cardId || typeof localStorage === 'undefined') return false;
  const current = loadMutedScopedRegexCardIds().filter((id) => id !== cardId);
  const next = muted ? [...current, cardId].slice(-200) : current;
  try {
    localStorage.setItem(TAVERN_SCOPED_REGEX_MUTED_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
};

const escapeRegexLiteral = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const COMPILED_ST_REGEX_CACHE = new Map<string, RegExp | null>();
const MAX_COMPILED_ST_REGEX_CACHE = 400;

const getCachedCompiledRegex = (source: string, flags: string): RegExp | null => {
  const key = `${flags}::${source}`;
  if (COMPILED_ST_REGEX_CACHE.has(key)) {
    const cached = COMPILED_ST_REGEX_CACHE.get(key) ?? null;
    COMPILED_ST_REGEX_CACHE.delete(key);
    COMPILED_ST_REGEX_CACHE.set(key, cached);
    if (cached) cached.lastIndex = 0;
    return cached;
  }
  let compiled: RegExp | null = null;
  if (!hasNestedQuantifierRisk(source)) {
    try {
      compiled = new RegExp(source, flags);
    } catch {
      compiled = null;
    }
  }
  if (COMPILED_ST_REGEX_CACHE.size >= MAX_COMPILED_ST_REGEX_CACHE) {
    const oldest = COMPILED_ST_REGEX_CACHE.keys().next().value;
    if (oldest !== undefined) COMPILED_ST_REGEX_CACHE.delete(oldest);
  }
  COMPILED_ST_REGEX_CACHE.set(key, compiled);
  return compiled;
};

/**
 * 线性扫描检测嵌套重复量词（如 `(a+)+`、`((a+))+`、`(a+){2,}`、`(a{1,5})+`），
 * 正确跳过转义字符与 `[...]` 字符类（避免误杀 `([a-z+])+` 等安全线性正则）。
 */
export const hasNestedQuantifierRisk = (source: string): boolean => {
  const stack: Array<{ hadInnerQuantifier: boolean; hasAlternation: boolean; contentStart: number }> = [];
  let inCharClass = false;
  let wildcardQuantifierCount = 0;
  let prevWasBroadWildcard = false;
  let charClassStart = -1;

  const isUnboundedOrMultiQuantifier = (str: string, pos: number): number => {
    const ch = str[pos];
    if (ch === '+' || ch === '*') return 1;
    if (ch === '{') {
      const m = str.slice(pos).match(/^\{(\d+)(?:,(\d*))?\}/);
      if (m) {
        const min = Number(m[1]);
        const hasComma = m[0].includes(',');
        const max = m[2] ? Number(m[2]) : (hasComma ? Infinity : min);
        if (max >= 2 || hasComma) return m[0].length;
      }
    }
    return 0;
  };

  const hasOverlappingAlternation = (groupBody: string): boolean => {
    // 跳过非捕获/前瞻/命名捕获前缀 `(?:...)` / `(?<name>...)`
    const body = groupBody.replace(/^\?(?::|=|!|<=|<!|<[^>]+>)/, '');
    const branches: string[] = [];
    let cur = '';
    let depth = 0;
    let inCls = false;
    for (let j = 0; j < body.length; j += 1) {
      const c = body[j];
      if (c === '\\') {
        cur += body.slice(j, j + 2);
        j += 1;
        continue;
      }
      if (inCls) {
        if (c === ']') inCls = false;
        cur += c;
        continue;
      }
      if (c === '[') {
        inCls = true;
        cur += c;
        continue;
      }
      if (c === '(') {
        depth += 1;
        cur += c;
        continue;
      }
      if (c === ')') {
        depth = Math.max(0, depth - 1);
        cur += c;
        continue;
      }
      if (c === '|' && depth === 0) {
        branches.push(cur);
        cur = '';
        continue;
      }
      cur += c;
    }
    branches.push(cur);
    if (branches.length < 2) return false;
    for (let a = 0; a < branches.length; a += 1) {
      const ba = branches[a];
      if (!ba) return true;
      // 含通配符 `.` / 宽字符类 / 否定字符类的重复分支极易重叠回溯（如 `(.|\n)+`）
      if (/(^|[^\\])\.|\\[sSwWdD]|\[\\s\\S\]|\[\^/.test(ba)) return true;
      for (let b = a + 1; b < branches.length; b += 1) {
        const bb = branches[b];
        if (!bb) return true;
        if (ba === bb || ba.startsWith(bb) || bb.startsWith(ba)) return true;
      }
    }
    return false;
  };

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\\') {
      const nextCh = source[i + 1] || '';
      // 拒绝带量词的反向引用（如 `(a+)\1+`）
      if (!inCharClass && nextCh >= '1' && nextCh <= '9') {
        if (isUnboundedOrMultiQuantifier(source, i + 2) > 0) return true;
      }
      prevWasBroadWildcard = !inCharClass && /[sSwWdD]/.test(nextCh);
      if (!inCharClass && !prevWasBroadWildcard) wildcardQuantifierCount = 0;
      i += 1;
      continue;
    }
    if (inCharClass) {
      if (ch === ']') {
        inCharClass = false;
        const clsBody = source.slice(charClassStart + 1, i);
        prevWasBroadWildcard = clsBody.startsWith('^') || /\\s\\S|\\S\\s|\\w\\W|\\d\\D/.test(clsBody);
        if (!prevWasBroadWildcard) wildcardQuantifierCount = 0;
      }
      continue;
    }
    if (ch === '[') {
      inCharClass = true;
      charClassStart = i;
      prevWasBroadWildcard = false;
      continue;
    }
    if (ch === '(') {
      stack.push({ hadInnerQuantifier: false, hasAlternation: false, contentStart: i + 1 });
      prevWasBroadWildcard = false;
      wildcardQuantifierCount = 0;
      continue;
    }
    if (ch === '|') {
      if (stack.length > 0) stack[stack.length - 1].hasAlternation = true;
      prevWasBroadWildcard = false;
      wildcardQuantifierCount = 0;
      continue;
    }
    if (ch === ')') {
      const frame = stack.pop();
      const hadInnerQuantifier = frame?.hadInnerQuantifier || false;
      const qLen = isUnboundedOrMultiQuantifier(source, i + 1);
      if (qLen > 0) {
        if (hadInnerQuantifier) return true;
        if (frame?.hasAlternation && hasOverlappingAlternation(source.slice(frame.contentStart, i))) {
          return true;
        }
        if (stack.length > 0) stack[stack.length - 1].hadInnerQuantifier = true;
        i += qLen;
      } else if (hadInnerQuantifier && stack.length > 0) {
        stack[stack.length - 1].hadInnerQuantifier = true;
      }
      prevWasBroadWildcard = false;
      wildcardQuantifierCount = 0;
      continue;
    }
    const qLen = isUnboundedOrMultiQuantifier(source, i);
    if (qLen > 0) {
      if (prevWasBroadWildcard && (source[i] === '*' || source[i] === '+')) {
        wildcardQuantifierCount += 1;
        if (wildcardQuantifierCount >= 3) return true;
      } else {
        wildcardQuantifierCount = 0;
      }
      if (stack.length > 0) stack[stack.length - 1].hadInnerQuantifier = true;
      prevWasBroadWildcard = false;
      i += qLen - 1;
      continue;
    }
    prevWasBroadWildcard = ch === '.';
    if (!prevWasBroadWildcard && ch !== '?') wildcardQuantifierCount = 0;
  }
  return false;
};

const expandRegexPatternMacros = (
  source: string,
  substituteRegex: 1 | 2,
  macroContext: TavernMacroContext,
): string => {
  if (substituteRegex === 1) {
    return expandTavernMacros(source, macroContext);
  }
  // substituteRegex === 2（转义模式）：按顶层平衡宏/条件块整体展开，并对展开结果执行正则字面量转义
  let out = '';
  let i = 0;
  while (i < source.length) {
    const openIdx = source.indexOf('{{', i);
    if (openIdx < 0) {
      out += source.slice(i);
      break;
    }
    out += source.slice(i, openIdx);
    const isIfOpen = /^\{\{(?:#if(?:_pure)?|if)(?=[\s}])/i.test(source.slice(openIdx));
    if (isIfOpen) {
      const ifScan = /\{\{(?:#if(?:_pure)?|if)(?=[\s}])|\{\{\/if\}\}/gi;
      ifScan.lastIndex = openIdx;
      let depth = 0;
      let endIdx = -1;
      let m: RegExpExecArray | null;
      while ((m = ifScan.exec(source)) !== null) {
        if (/^\{\{\/if\}\}$/i.test(m[0])) {
          depth -= 1;
          if (depth === 0) {
            endIdx = m.index + m[0].length;
            break;
          }
        } else {
          depth += 1;
        }
      }
      if (endIdx > openIdx) {
        out += escapeRegexLiteral(expandTavernMacros(source.slice(openIdx, endIdx), macroContext));
        i = endIdx;
        continue;
      }
    }
    let depth = 1;
    let cursor = openIdx + 2;
    let closeIdx = -1;
    while (cursor < source.length) {
      if (source[cursor] === '{' && source[cursor + 1] === '{') {
        depth += 1;
        cursor += 2;
      } else if (source[cursor] === '}' && source[cursor + 1] === '}') {
        depth -= 1;
        if (depth === 0) {
          closeIdx = cursor + 2;
          break;
        }
        cursor += 2;
      } else {
        cursor += 1;
      }
    }
    if (closeIdx < 0) {
      out += source.slice(openIdx);
      break;
    }
    out += escapeRegexLiteral(expandTavernMacros(source.slice(openIdx, closeIdx), macroContext));
    i = closeIdx;
  }
  return out;
};

const readOnlyRegexMacros = (ctx?: TavernMacroContext): TavernMacroContext | undefined => ctx
  ? { ...ctx, readOnly: true, onVariableChange: undefined, onGlobalVariableChange: undefined }
  : undefined;

const compileStRegex = (
  rawPattern: string,
  substituteRegex?: 0 | 1 | 2,
  macroContext?: TavernMacroContext,
): RegExp | null => {
  const trimmed = rawPattern.trim();
  if (!trimmed || trimmed.length > 2_000) return null;
  let source = trimmed;
  let flags = 'g';
  const slashMatch = trimmed.match(/^\/([\s\S]+)\/([dgimsuvy]{0,8})$/);
  if (slashMatch) {
    source = slashMatch[1];
    // 尊重显式 `/pattern/flags` 的标志位，不再强行追加 `g`，避免整段包装正则 `/([\s\S]*)/` 产生尾部空匹配双份渲染
    flags = slashMatch[2];
  }
  if (macroContext && (substituteRegex === 1 || substituteRegex === 2) && source.includes('{{')) {
    source = expandRegexPatternMacros(source, substituteRegex, readOnlyRegexMacros(macroContext)!);
  }
  if (!source || source.length > 2_000) return null;
  // Wave 53: 先查 LRU 缓存，仅缓存未命中时执行 ReDoS 嵌套量词扫描（命中零 AST 开销）
  return getCachedCompiledRegex(source, flags);
};

export type SillyTavernRegexPlacement = 'user_input' | 'ai_output' | 'slash_command' | 'world_info' | 'reasoning';

const REGEX_PLACEMENT_CODE: Record<SillyTavernRegexPlacement, number> = {
  user_input: 1,
  ai_output: 2,
  slash_command: 3,
  world_info: 5,
  reasoning: 6,
};

export const applyStRegexScripts = (
  input: string,
  scripts: SillyTavernRegexScript[],
  options: {
    placement: SillyTavernRegexPlacement;
    mode: 'display' | 'prompt' | 'all';
    depth?: number;
    macroContext?: TavernMacroContext;
    /** ST 1.19 `extensions/regex: isEdit`：为 true 时仅执行标记了 `runOnEdit: true` 的正则脚本 */
    isEdit?: boolean;
    /** 调试沙盒专用：忽略扩展总开关暂停状态 */
    ignoreMasterPause?: boolean;
    onScriptChanged?: (script: SillyTavernRegexScript) => void;
  },
): string => {
  if (typeof input !== 'string' || !input || !Array.isArray(scripts) || scripts.length === 0) {
    return typeof input === 'string' ? input : '';
  }
  if (!options.ignoreMasterPause && isTavernExtensionSubsystemPaused('regex')) {
    return input;
  }
  const placementCode = REGEX_PLACEMENT_CODE[options.placement] ?? 2;
  let text = input.slice(0, MAX_ST_REGEX_INPUT);

  for (const script of scripts) {
    if (!script || script.disabled) continue;
    if (!script.placement.includes(placementCode)) continue;
    if (options.isEdit && !script.runOnEdit) continue;
    if (options.mode === 'prompt' && script.markdownOnly && !script.promptOnly) continue;
    if (options.mode === 'display' && script.promptOnly && !script.markdownOnly) continue;
    if (typeof options.depth === 'number') {
      if (script.minDepth !== null && script.minDepth !== undefined && options.depth < script.minDepth) continue;
      if (script.maxDepth !== null && script.maxDepth !== undefined && options.depth > script.maxDepth) continue;
    }

    const regex = compileStRegex(script.findRegex, script.substituteRegex, options.macroContext);
    if (!regex) continue;

    try {
      let expandedTrimStrings: string[] | null = null;
      const applyTrimStrings = (raw: string): string => {
        if (!expandedTrimStrings) {
          const rawList = script.trimStrings || [];
          const hasMacroTrim = rawList.some((s) => s && s.includes('{{'));
          const trimCtx = hasMacroTrim ? readOnlyRegexMacros(options.macroContext) : undefined;
          expandedTrimStrings = rawList
            .map((trimStr) => (trimStr && trimCtx && trimStr.includes('{{')
              ? expandTavernMacros(trimStr, trimCtx)
              : trimStr))
            .filter(Boolean);
        }
        let out = raw;
        for (const trimStr of expandedTrimStrings) {
          out = out.split(trimStr).join('');
        }
        return out;
      };
      // 先判断 replaceString 中是否存在包裹 {{match}} 或反向引用的宏（如 {{lower::{{match}}}} / {{upper::$1}}）：
      // 若存在则逐次匹配先代换捕获组（并将捕获文本中的 `{{`/`}}` 屏蔽为无字母 PUA 字符防活宏注入）再展开宏，
      // 彻底杜绝 PUA 哨兵泄露；普通模板保持单次预展开以维持高性能。
      const hasMacroWrappingMatchRef = (tpl: string): boolean => {
        if (!tpl.includes('{{')) return false;
        let i = 0;
        while (i < tpl.length) {
          const open = tpl.indexOf('{{', i);
          if (open < 0) break;
          let depth = 0;
          let j = open;
          let close = -1;
          while (j < tpl.length) {
            if (tpl[j] === '{' && tpl[j + 1] === '{') {
              depth += 1;
              j += 2;
              continue;
            }
            if (tpl[j] === '}' && tpl[j + 1] === '}') {
              depth -= 1;
              if (depth === 0) {
                close = j;
                break;
              }
              j += 2;
              continue;
            }
            j += 1;
          }
          if (close < 0) break;
          const inner = tpl.slice(open + 2, close);
          i = close + 2;
          if (/^match$/i.test(inner.trim())) continue;
          if (/\{\{match\}\}|\$<[^>]+>|\$\d{1,2}|\$&/i.test(inner)) return true;
        }
        return false;
      };
      let macroContext: TavernMacroContext | undefined;
      let expandMacrosPerMatch = false;
      const expandedMacroSlots: string[] = [];
      let templateForMatch = script.replaceString;
      let prepared = false;
      const prepareReplacement = () => {
        if (prepared) return;
        prepared = true;
        macroContext = readOnlyRegexMacros(options.macroContext);
        expandMacrosPerMatch = Boolean(macroContext && hasMacroWrappingMatchRef(script.replaceString));
        if (expandMacrosPerMatch || !macroContext || !templateForMatch.includes('{{')) return;
        const MATCH_SENTINEL = '\uE002YCY_ST_MATCH\uE003';
        const refSlots: string[] = [];
        const shielded = templateForMatch
          .replace(/\{\{match\}\}/gi, MATCH_SENTINEL)
          .replace(/\$<[^>]+>|\$\d{1,2}|\$&|\$\$/g, (refTok) => {
            const idx = refSlots.push(refTok) - 1;
            return `\uE006YCY_REF${idx}\uE007`;
          });
        const expandedWhole = expandTavernMacros(shielded, macroContext);
        templateForMatch = expandedWhole
          .replace(/\{\{match\}\}/gi, (lit) => {
            const idx = expandedMacroSlots.push(lit) - 1;
            return `\uE004YCY_M${idx}\uE005`;
          })
          .replace(/\$/g, '$$$$')
          .replace(/\uE006YCY_REF(\d+)\uE007/gi, (_, idxStr) => refSlots[Number(idxStr)] ?? '')
          .replace(/\uE002YCY_ST_MATCH\uE003/gi, '{{match}}');
      };

      const shieldCapturedBraces = (val: string): string => (
        expandMacrosPerMatch && (val.includes('{{') || val.includes('}}'))
          ? val.replace(/\{\{/g, '\uE00E').replace(/\}\}/g, '\uE00F')
          : val
      );

      const before = text;
      text = text.replace(regex, (...args) => {
        prepareReplacement();
        const fullMatch = String(args[0] ?? '');
        const lastArg = args[args.length - 1];
        const hasNamedGroups = Boolean(lastArg && typeof lastArg === 'object' && !Array.isArray(lastArg));
        const namedGroups = hasNamedGroups ? (lastArg as Record<string, unknown>) : null;
        const positionalRaw = hasNamedGroups ? args.slice(1, -3) : args.slice(1, -2);
        const groups = positionalRaw.map((g) => (typeof g === 'string' ? applyTrimStrings(g) : ''));
        const trimmedMatch = applyTrimStrings(fullMatch);

        // 单遍函数式替换：对齐 SillyTavern `regex/engine.js`（$0/{{match}}/$&/$1..$99/$<name>/$$ + trimStrings）
        const replaced = templateForMatch.replace(
          /\{\{match\}\}|\$<([^>]+)>|\$(\d{1,2})|\$&|\$\$/gi,
          (token, namedKey?: string, numStr?: string) => {
            if (token === '$$') return '$';
            if (token === '$&' || token === '$0' || token.toLowerCase() === '{{match}}') return shieldCapturedBraces(trimmedMatch);
            if (namedKey !== undefined) {
              if (!hasNamedGroups) return token;
              const val = namedGroups && Object.prototype.hasOwnProperty.call(namedGroups, namedKey)
                ? namedGroups[namedKey]
                : undefined;
              return typeof val === 'string' ? shieldCapturedBraces(applyTrimStrings(val)) : '';
            }
            if (numStr !== undefined) {
              const idx = Number(numStr);
              if (idx >= 1 && idx <= groups.length) return shieldCapturedBraces(groups[idx - 1]);
              if (numStr.length === 2) {
                const first = Number(numStr[0]);
                if (first === 0) return `${shieldCapturedBraces(trimmedMatch)}${numStr[1]}`;
                if (first >= 1 && first <= groups.length) {
                  return `${shieldCapturedBraces(groups[first - 1])}${numStr[1]}`;
                }
              }
              return token;
            }
            return token;
          },
        );
        if (expandMacrosPerMatch && macroContext) {
          const expandedPerMatch = replaced.includes('{{')
            ? expandTavernMacros(replaced, macroContext)
            : replaced;
          return expandedPerMatch.replace(/\uE00E/g, '{{').replace(/\uE00F/g, '}}');
        }
        return expandedMacroSlots.length > 0
          ? replaced.replace(/\uE004YCY_M(\d+)\uE005/gi, (_, idx) => expandedMacroSlots[Number(idx)] ?? '')
          : replaced;
      });
      if (text.length > MAX_ST_REGEX_INPUT) text = text.slice(0, MAX_ST_REGEX_INPUT);
      if (text !== before) options.onScriptChanged?.(script);
    } catch {
      // 单条正则异常不得中断整条消息渲染
    }
  }
  return text;
};

export interface StRegexDebugStep {
  scriptId: string;
  scriptName: string;
  status: 'matched' | 'no_match' | 'skipped' | 'invalid';
  reason?: string;
  matchCount: number;
  before: string;
  after: string;
  sampleMatches: string[];
  /** 单条脚本执行耗时（毫秒） */
  durationMs: number;
  /** 替换前后字符数净变化 */
  charDelta: number;
  /** 单条耗时 >= 8ms 标记为慢正则 */
  isSlow?: boolean;
}

export interface StRegexDebugTrace {
  input: string;
  output: string;
  matchedScriptCount: number;
  totalDurationMs: number;
  slowScriptCount: number;
  steps: StRegexDebugStep[];
}

const nowMs = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
const roundMs = (ms: number): number => Math.round(Math.max(0, ms) * 100) / 100;

/**
 * ST 1.19 `extensions/regex/debugger.html` 实时分步调试器：
 * 按脚本顺序逐条执行，记录每条脚本是否跳过、编译失败、命中次数、样例捕获与替换前后快照。
 */
export const debugStRegexScripts = (
  input: string,
  scripts: readonly SillyTavernRegexScript[],
  options: {
    placement: SillyTavernRegexPlacement;
    mode: 'display' | 'prompt' | 'all';
    depth?: number;
    macroContext?: TavernMacroContext;
  },
): StRegexDebugTrace => {
  if (!input || !Array.isArray(scripts) || scripts.length === 0) {
    return { input: input || '', output: input || '', matchedScriptCount: 0, totalDurationMs: 0, slowScriptCount: 0, steps: [] };
  }
  const placementCode = REGEX_PLACEMENT_CODE[options.placement] ?? 2;
  let text = input.slice(0, MAX_ST_REGEX_INPUT);
  const steps: StRegexDebugStep[] = [];
  let matchedScriptCount = 0;
  let totalDurationMs = 0;
  let slowScriptCount = 0;

  for (const script of scripts) {
    if (!script) continue;
    if (script.disabled) {
      steps.push({ scriptId: script.id, scriptName: script.scriptName, status: 'skipped', reason: '已停用', matchCount: 0, before: text, after: text, sampleMatches: [], durationMs: 0, charDelta: 0 });
      continue;
    }
    if (!script.placement.includes(placementCode)) {
      steps.push({ scriptId: script.id, scriptName: script.scriptName, status: 'skipped', reason: '作用域不匹配', matchCount: 0, before: text, after: text, sampleMatches: [], durationMs: 0, charDelta: 0 });
      continue;
    }
    if (options.mode === 'prompt' && script.markdownOnly && !script.promptOnly) {
      steps.push({ scriptId: script.id, scriptName: script.scriptName, status: 'skipped', reason: '仅界面展示 (markdownOnly)', matchCount: 0, before: text, after: text, sampleMatches: [], durationMs: 0, charDelta: 0 });
      continue;
    }
    if (options.mode === 'display' && script.promptOnly && !script.markdownOnly) {
      steps.push({ scriptId: script.id, scriptName: script.scriptName, status: 'skipped', reason: '仅发给模型 (promptOnly)', matchCount: 0, before: text, after: text, sampleMatches: [], durationMs: 0, charDelta: 0 });
      continue;
    }
    if (typeof options.depth === 'number') {
      if (script.minDepth !== null && script.minDepth !== undefined && options.depth < script.minDepth) {
        steps.push({ scriptId: script.id, scriptName: script.scriptName, status: 'skipped', reason: `深度 ${options.depth} < minDepth ${script.minDepth}`, matchCount: 0, before: text, after: text, sampleMatches: [], durationMs: 0, charDelta: 0 });
        continue;
      }
      if (script.maxDepth !== null && script.maxDepth !== undefined && options.depth > script.maxDepth) {
        steps.push({ scriptId: script.id, scriptName: script.scriptName, status: 'skipped', reason: `深度 ${options.depth} > maxDepth ${script.maxDepth}`, matchCount: 0, before: text, after: text, sampleMatches: [], durationMs: 0, charDelta: 0 });
        continue;
      }
    }

    const t0 = nowMs();
    const regex = compileStRegex(script.findRegex, script.substituteRegex, options.macroContext);
    if (!regex) {
      steps.push({ scriptId: script.id, scriptName: script.scriptName, status: 'invalid', reason: '正则语法无效或含高危回溯', matchCount: 0, before: text, after: text, sampleMatches: [], durationMs: roundMs(nowMs() - t0), charDelta: 0 });
      continue;
    }

    const before = text;
    let matchCount = 0;
    const sampleMatches: string[] = [];
    try {
      const probeRe = new RegExp(regex.source, regex.flags);
      const probeMatches = before.match(probeRe);
      if (probeMatches) {
        if (probeRe.global) {
          matchCount = probeMatches.length;
          for (const m of probeMatches.slice(0, 4)) sampleMatches.push(m.slice(0, 120));
        } else {
          matchCount = 1;
          sampleMatches.push(String(probeMatches[0] || '').slice(0, 120));
        }
      }
      const after = applyStRegexScripts(before, [script], { ...options, ignoreMasterPause: true });
      const durationMs = roundMs(nowMs() - t0);
      totalDurationMs = roundMs(totalDurationMs + durationMs);
      const isSlow = durationMs >= 8;
      if (isSlow) slowScriptCount += 1;
      text = after;
      const changed = after !== before || matchCount > 0;
      if (changed) matchedScriptCount += 1;
      steps.push({
        scriptId: script.id,
        scriptName: script.scriptName,
        status: changed ? 'matched' : 'no_match',
        matchCount,
        before,
        after,
        sampleMatches,
        durationMs,
        charDelta: after.length - before.length,
        ...(isSlow ? { isSlow: true } : {}),
      });
    } catch {
      const durationMs = roundMs(nowMs() - t0);
      totalDurationMs = roundMs(totalDurationMs + durationMs);
      steps.push({ scriptId: script.id, scriptName: script.scriptName, status: 'invalid', reason: '执行异常', matchCount: 0, before, after: before, sampleMatches: [], durationMs, charDelta: 0 });
    }
  }

  return { input, output: text, matchedScriptCount, totalDurationMs, slowScriptCount, steps };
};

export interface StRegexLiveTestResult {
  ok: boolean;
  output: string;
  changed: boolean;
  matchCount: number;
  captures: Array<{ full: string; groups: string[]; index: number }>;
  error?: string;
}

/**
 * ST 1.19 `extensions/regex` 单脚本编辑器实时 Test Mode：
 * 即时返回编译校验、命中次数、完整捕获组 ($1..$n) 与替换后预览文本，无需先保存脚本。
 */
export const testStRegexScriptLive = (
  script: Pick<SillyTavernRegexScript, 'findRegex' | 'replaceString' | 'trimStrings' | 'substituteRegex' | 'placement' | 'markdownOnly' | 'promptOnly' | 'minDepth' | 'maxDepth'>,
  sampleInput: string,
  options?: {
    placement?: SillyTavernRegexPlacement;
    mode?: 'display' | 'prompt';
    depth?: number;
    macroContext?: TavernMacroContext;
  },
): StRegexLiveTestResult => {
  const input = String(sampleInput || '').slice(0, MAX_ST_REGEX_INPUT);
  const rawFind = String(script.findRegex || '').trim();
  if (!rawFind) {
    return { ok: false, output: input, changed: false, matchCount: 0, captures: [], error: '请输入查找正则表达式' };
  }
  const compiled = compileStRegex(rawFind, script.substituteRegex, options?.macroContext);
  if (!compiled) {
    return { ok: false, output: input, changed: false, matchCount: 0, captures: [], error: '正则语法无效或存在高危嵌套回溯风险' };
  }
  if (!input) {
    return { ok: true, output: '', changed: false, matchCount: 0, captures: [] };
  }

  const captures: Array<{ full: string; groups: string[]; index: number }> = [];
  let matchCount = 0;
  try {
    const probe = new RegExp(compiled.source, compiled.flags);
    if (probe.global) {
      let m: RegExpExecArray | null;
      let guard = 0;
      while ((m = probe.exec(input)) !== null && guard < 200) {
        guard += 1;
        matchCount += 1;
        if (captures.length < 6) {
          captures.push({
            full: String(m[0] || '').slice(0, 120),
            groups: m.slice(1).map((g) => String(g ?? '').slice(0, 80)),
            index: m.index,
          });
        }
        if (m[0].length === 0) probe.lastIndex += 1;
      }
    } else {
      const m = probe.exec(input);
      if (m) {
        matchCount = 1;
        captures.push({
          full: String(m[0] || '').slice(0, 120),
          groups: m.slice(1).map((g) => String(g ?? '').slice(0, 80)),
          index: m.index,
        });
      }
    }
  } catch {
    return { ok: false, output: input, changed: false, matchCount: 0, captures: [], error: '正则匹配执行异常' };
  }

  const tempScript: SillyTavernRegexScript = {
    id: '__live_test__',
    scriptName: 'Live Test',
    findRegex: rawFind,
    replaceString: script.replaceString || '',
    trimStrings: Array.isArray(script.trimStrings) ? script.trimStrings : [],
    placement: [1, 2, 3, 5, 6],
    disabled: false,
    markdownOnly: false,
    promptOnly: false,
    substituteRegex: script.substituteRegex,
  };
  const output = applyStRegexScripts(input, [tempScript], {
    placement: options?.placement || 'ai_output',
    mode: options?.mode || 'display',
    depth: options?.depth,
    macroContext: options?.macroContext,
    ignoreMasterPause: true,
  });

  return {
    ok: true,
    output,
    changed: output !== input,
    matchCount,
    captures,
  };
};

/**
 * 判断正则美化后的文本是否包含需要交由隔离沙盒 iframe 渲染的富 HTML/CSS/JS 前端卡片代码。
 */
export const detectRichHtmlCardMarkup = (text: string): boolean => {
  if (typeof text !== 'string' || text.length < 12) return false;
  return /<\s*(?:!doctype\s+html|html\b|style\b|script\b|div\s+[^>]*style=|table\b|section\s+[^>]*class=|article\s+[^>]*class=|svg\b|center\b[^>]*>\s*<\s*(?:div|img)\b)/i.test(text);
};

export type MixedMessageRenderSegment =
  | { kind: 'prose'; content: string }
  | { kind: 'sandbox_html'; html: string }
  | { kind: 'inline_image'; src: string; alt: string };

const SAFE_INLINE_IMG_WRAPPER_RE = /(?:<\s*center\b[^>]*>\s*)?(?:<\s*div\b[^>]*>\s*)?<\s*img\b[^>]*\bsrc\s*=\s*["']((?:https:\/\/|data:image\/(?:png|jpe?g|webp|gif);base64,)[^"']{4,400000})["'][^>]*\/?>\s*(?:<\s*\/\s*div\s*>\s*)?(?:<\s*\/\s*center\s*>)?/gi;

/**
 * 将正则处理后的消息拆分为「普通剧情正文」+「独立隔离的 HTML/JS 沙盒卡片」+「内联插图」。
 * 关键意义：像素酒馆 / SillyTavern 重度卡会在同一条消息内同时输出正文 + 选项HTML + 地图HTML + 状态栏HTML，
 * 拆成多个独立沙盒后既保留正文的动作/台词高亮排版，又彻底避免不同 HTML 脚本之间 `const` 同名变量冲突报错！
 */
export const splitMixedProseAndHtmlSandboxes = (text: string): MixedMessageRenderSegment[] => {
  if (typeof text !== 'string' || !text.trim()) return [];
  if (!detectRichHtmlCardMarkup(text)) {
    return [{ kind: 'prose', content: text }];
  }

  const segments: MixedMessageRenderSegment[] = [];
  // 匹配被 ```(html)? ... ``` 包裹的完整 HTML 卡片、裸 <!DOCTYPE html>...</html> / <html>...</html>、以及独立插图块
  const tokenRe = /(```(?:html|htm)?[ \t]*\r?\n\s*(?:<!doctype\s+html\b|<\s*html\b|<\s*(?:style|div|section|article|table|svg)\b)[\s\S]*?\r?\n[ \t]*```[ \t]*|<!doctype\s+html\b[\s\S]*?<\s*\/\s*html\s*>|<\s*html\b[^>]*>[\s\S]*?<\s*\/\s*html\s*>|<\s*center\b[^>]*>\s*(?:<\s*div\b[^>]*>\s*)?<\s*img\b[^>]*\bsrc\s*=\s*["'](?:https:\/\/|data:image\/)[^"']+["'][^>]*\/?>\s*(?:<\s*\/\s*div\s*>\s*)?<\s*\/\s*center\s*>)/gi;

  const pushRemainder = (chunk: string) => {
    const trimmed = chunk.trim();
    if (!trimmed) return;
    // 处理非 ``` 包裹、非 <html> 包裹的纯内联 HTML 美化块（例如 00001 的「13.开场界面」<div style="...">...</div>）
    if (detectRichHtmlCardMarkup(trimmed)) {
      const htmlStartMatch = trimmed.match(/<\s*(?:!doctype\s+html|html\b|style\b|script\b|div\s+[^>]*style=|table\b|section\s+[^>]*class=|article\s+[^>]*class=|svg\b)/i);
      if (htmlStartMatch && htmlStartMatch.index !== undefined) {
        const before = trimmed.slice(0, htmlStartMatch.index).trim();
        const htmlPart = trimmed.slice(htmlStartMatch.index).trim();
        if (before) segments.push({ kind: 'prose', content: before });
        if (htmlPart) segments.push({ kind: 'sandbox_html', html: htmlPart });
        return;
      }
      segments.push({ kind: 'sandbox_html', html: trimmed });
      return;
    }
    segments.push({ kind: 'prose', content: trimmed });
  };

  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      pushRemainder(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (/^```/.test(token)) {
      const inner = token
        .trim()
        .replace(/^```(?:html|htm)?[ \t]*\r?\n/i, '')
        .replace(/\r?\n[ \t]*```[ \t]*$/, '')
        .trim();
      if (inner) segments.push({ kind: 'sandbox_html', html: inner });
    } else if (/^<\s*center\b/i.test(token)) {
      SAFE_INLINE_IMG_WRAPPER_RE.lastIndex = 0;
      const imgMatch = SAFE_INLINE_IMG_WRAPPER_RE.exec(token);
      if (imgMatch?.[1]) {
        const altMatch = token.match(/\balt\s*=\s*["']([^"']{0,120})["']/i);
        segments.push({ kind: 'inline_image', src: imgMatch[1], alt: altMatch?.[1] || '剧情插图' });
      } else {
        segments.push({ kind: 'sandbox_html', html: token });
      }
    } else {
      segments.push({ kind: 'sandbox_html', html: token.trim() });
    }
    lastIdx = tokenRe.lastIndex;
  }

  if (lastIdx < text.length) {
    pushRemainder(text.slice(lastIdx));
  }

  return segments;
};

/**
 * ST 1.19 `extensions/regex` 标准 JSON 导出：支持单条或整库导出，并可被 SillyTavern 与本应用无损回环导入。
 */
export const exportStRegexScriptsJson = (scripts: readonly SillyTavernRegexScript[]): string => {
  const payload = scripts.map((s) => ({
    id: s.id,
    scriptName: s.scriptName,
    findRegex: s.findRegex,
    replaceString: s.replaceString,
    trimStrings: [...s.trimStrings],
    placement: [...s.placement],
    disabled: Boolean(s.disabled),
    markdownOnly: Boolean(s.markdownOnly),
    promptOnly: Boolean(s.promptOnly),
    runOnEdit: Boolean(s.runOnEdit),
    substituteRegex: s.substituteRegex ?? 0,
    minDepth: s.minDepth ?? null,
    maxDepth: s.maxDepth ?? null,
  }));
  return JSON.stringify(payload.length === 1 ? payload[0] : payload, null, 2);
};

// ============================================================
// ST 正则官方开箱套装（零正则门槛一键安装）
// ============================================================

export interface StRegexStarterPack {
  id: string;
  name: string;
  description: string;
  scripts: Array<Omit<SillyTavernRegexScript, 'id'>>;
}

export const BUILT_IN_ST_REGEX_PACKS: readonly StRegexStarterPack[] = [
  {
    id: 'st_regex_pack_cleanup',
    name: '🧹 AI 残留标签净化包',
    description: '隐藏残留的思考块与系统调试标签，保持剧情界面纯净',
    scripts: [
      {
        scriptName: '[官方] 隐藏残留思考标签',
        findRegex: '/<(?:thought|thinking|scratchpad)>([\\s\\S]*?)<\\/(?:thought|thinking|scratchpad)>/gi',
        replaceString: '',
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        substituteRegex: 0,
      },
      {
        scriptName: '[官方] 隐藏内部系统注记标签',
        findRegex: '/<(?:system_note|internal_memo|debug)>([\\s\\S]*?)<\\/(?:system_note|internal_memo|debug)>/gi',
        replaceString: '',
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        substituteRegex: 0,
      },
    ],
  },
  {
    id: 'st_regex_pack_chinese_prose',
    name: '✨ 中文小说排版美化包',
    description: '将英文省略号转为中文……并自动折叠多余连续空行',
    scripts: [
      {
        scriptName: '[官方] 规范中文省略号',
        findRegex: '/\\.{3,6}/g',
        replaceString: '……',
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        substituteRegex: 0,
      },
      {
        scriptName: '[官方] 折叠多余连续空行',
        findRegex: '/\\n{3,}/g',
        replaceString: '\n\n',
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        substituteRegex: 0,
      },
    ],
  },
  {
    id: 'st_regex_pack_ooc_strip',
    name: '🎭 戏外尾注净化包',
    description: '自动去除 AI 在回复末尾附带的 OOC 括号提醒与元叙述尾注',
    scripts: [
      {
        scriptName: '[官方] 隐藏末尾 OOC 括号尾注',
        findRegex: '/\\n*\\s*[（(]\\s*(?:OOC|注|提示|PS)[：:][\\s\\S]{1,220}[）)]\\s*$/gi',
        replaceString: '',
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        substituteRegex: 0,
      },
    ],
  },
];

export const installBuiltInStRegexPack = (
  existing: readonly SillyTavernRegexScript[],
  packId: string,
): { scripts: SillyTavernRegexScript[]; addedCount: number; packName: string } => {
  const pack = BUILT_IN_ST_REGEX_PACKS.find((p) => p.id === packId);
  if (!pack) return { scripts: [...existing], addedCount: 0, packName: '' };
  const existingNames = new Set(existing.map((s) => s.scriptName.trim().toLowerCase()));
  const next = [...existing];
  let addedCount = 0;
  for (let i = 0; i < pack.scripts.length; i += 1) {
    const item = pack.scripts[i];
    if (next.length >= MAX_ST_REGEX_SCRIPTS) break;
    if (existingNames.has(item.scriptName.trim().toLowerCase())) continue;
    existingNames.add(item.scriptName.trim().toLowerCase());
    next.push({
      ...item,
      id: `st_regex_pack_${pack.id}_${i}_${Date.now().toString(36)}`,
    });
    addedCount += 1;
  }
  return { scripts: next, addedCount, packName: pack.name };
};

// ============================================================
// ST 1.19 `extensions/regex/index.js`: 正则方案预设集 (Regex Presets)
// ============================================================

export const TAVERN_REGEX_PRESETS_KEY = 'ycy_tavern_regex_presets_v1';
export const MAX_TAVERN_REGEX_PRESETS = 30;

export interface TavernRegexPreset {
  id: string;
  name: string;
  enabledScriptIds: string[];
  updatedAt: number;
}

export const loadTavernRegexPresets = (): TavernRegexPreset[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_REGEX_PRESETS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: TavernRegexPreset[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
      const id = item.id.trim().slice(0, 80);
      const name = item.name.trim().slice(0, 60);
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      const rawEnabledIds: string[] = Array.isArray(item.enabledScriptIds)
        ? item.enabledScriptIds
            .filter((s: unknown): s is string => typeof s === 'string' && Boolean(s.trim()))
            .map((s: string) => s.trim().slice(0, 120))
        : [];
      const enabledScriptIds: string[] = [...new Set(rawEnabledIds)];
      out.push({
        id,
        name,
        enabledScriptIds,
        updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now(),
      });
      if (out.length >= MAX_TAVERN_REGEX_PRESETS) break;
    }
    return out;
  } catch {
    return [];
  }
};

export const TAVERN_REGEX_PRESETS_EVENT = 'ycy:tavern-regex-presets-changed';

export const saveTavernRegexPresets = (presets: TavernRegexPreset[]): boolean => {
  if (typeof localStorage === 'undefined') return true;
  try {
    localStorage.setItem(TAVERN_REGEX_PRESETS_KEY, JSON.stringify(presets.slice(0, MAX_TAVERN_REGEX_PRESETS)));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(TAVERN_REGEX_PRESETS_EVENT));
    }
    return true;
  } catch {
    return false;
  }
};

export const captureTavernRegexPreset = (
  name: string,
  scripts: readonly SillyTavernRegexScript[],
  existingId?: string,
): TavernRegexPreset => ({
  id: existingId && /^[a-zA-Z0-9_-]{1,80}$/.test(existingId)
    ? existingId
    : `rxp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  name: name.trim().slice(0, 60) || '未命名正则方案',
  enabledScriptIds: scripts.filter((s) => !s.disabled).map((s) => s.id),
  updatedAt: Date.now(),
});

export const applyTavernRegexPresetToScripts = (
  scripts: readonly SillyTavernRegexScript[],
  preset: TavernRegexPreset,
): SillyTavernRegexScript[] => {
  const enabledSet = new Set(preset.enabledScriptIds);
  return scripts.map((s) => ({
    ...s,
    disabled: !enabledSet.has(s.id),
  }));
};

export const applyTavernRegexPresetById = (presetId: string): { presetName: string; enabledCount: number; scripts: SillyTavernRegexScript[] } | null => {
  const presets = loadTavernRegexPresets();
  const target = presets.find((p) => p.id === presetId);
  if (!target) return null;
  const current = loadGlobalStRegexScripts();
  const next = applyTavernRegexPresetToScripts(current, target);
  if (!saveGlobalStRegexScripts(next)) return null;
  return {
    presetName: target.name,
    enabledCount: next.filter((s) => !s.disabled).length,
    scripts: next,
  };
};

/**
 * Wave 46: ST `extensions/regex` 破坏性持久化正则（!markdownOnly && !promptOnly）落盘管线。
 * 仅作用于未勾选「仅前端显示」且未勾选「仅发给模型」的常规正则脚本，在发送用户消息与收到 AI 新回复时落盘生效。
 */
export const getTavernPersistentRegexContentKey = (text: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return text.length + ':' + (hash >>> 0).toString(36);
};

const MAX_PERSISTENT_REGEX_RULE_KEYS = 256;
export const getTavernPersistentRegexRuleKey = (script: SillyTavernRegexScript): string => (
  getTavernPersistentRegexContentKey(JSON.stringify([
    script.id, script.cardId, script.findRegex, script.replaceString, script.trimStrings,
    script.placement, script.substituteRegex, script.runOnEdit, script.minDepth, script.maxDepth,
  ]))
);

export const normalizePersistentRegexRuleKeys = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  return [...new Set(value.slice(0, MAX_PERSISTENT_REGEX_RULE_KEYS).filter(
    (key): key is string => typeof key === 'string' && /^\d{1,8}:[a-z0-9]{1,7}$/.test(key),
  ))];
};

export const getStRegexScriptsForStoredMessage = (
  scripts: SillyTavernRegexScript[],
  message: { content: string; persistentRegexContentKey?: string; persistentRegexRuleKeys?: readonly string[] },
): SillyTavernRegexScript[] => {
  if (message.persistentRegexContentKey !== getTavernPersistentRegexContentKey(message.content)) return scripts;
  const applied = message.persistentRegexRuleKeys && new Set(message.persistentRegexRuleKeys);
  return scripts.filter((script) => script.markdownOnly || script.promptOnly || (applied
    ? !applied.has(getTavernPersistentRegexRuleKey(script))
    // Older records only know that a depth-0 rule ran; later-depth rules could not have run.
    : (script.minDepth ?? 0) > 0));
};
export const applyPersistentStRegexOnCommit = (
  text: string,
  scripts: readonly SillyTavernRegexScript[],
  placement: 'user_input' | 'ai_output',
  macroContext?: TavernMacroContext,
  onScriptChanged?: (script: SillyTavernRegexScript) => void,
): string => {
  if (!text || !Array.isArray(scripts) || scripts.length === 0) return text;
  const persistentScripts = scripts.filter((s) => !s.disabled && !s.markdownOnly && !s.promptOnly);
  if (persistentScripts.length === 0) return text;
  return applyStRegexScripts(text, persistentScripts, {
    placement,
    mode: 'prompt',
    depth: 0,
    macroContext,
    onScriptChanged,
  });
};

/**
 * Wave 46: 按名称或 ID 切换命名正则方案（供 STscript `/regex-preset` 使用）。
 */
export const applyTavernRegexPresetByQuery = (
  query: string,
): { presetName: string; enabledCount: number } | null => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const presets = loadTavernRegexPresets();
  const matched = presets.find((p) => p.id.toLowerCase() === q || p.name.trim().toLowerCase() === q)
    || presets.find((p) => p.name.trim().toLowerCase().includes(q));
  if (!matched) return null;
  const applied = applyTavernRegexPresetById(matched.id);
  return applied ? { presetName: applied.presetName, enabledCount: applied.enabledCount } : null;
};

/**
 * Wave 49 (ST `extensions/regex`): 上移/下移单条 ST 正则脚本的执行顺序（正则链严格自上而下串行执行）。
 */
export const moveStRegexScript = (
  scripts: readonly SillyTavernRegexScript[],
  scriptId: string,
  direction: 'up' | 'down',
): { scripts: SillyTavernRegexScript[]; moved: boolean } => {
  const idx = scripts.findIndex((s) => s.id === scriptId);
  if (idx < 0) return { scripts: [...scripts], moved: false };
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= scripts.length) {
    return { scripts: [...scripts], moved: false };
  }
  const next = [...scripts];
  const [picked] = next.splice(idx, 1);
  next.splice(targetIdx, 0, picked);
  return { scripts: next, moved: true };
};

/**
 * Wave 49 (ST `extensions/regex`): 深拷贝克隆单条 ST 正则脚本（自动分配新 ID 并追加副本名，受上限保护）。
 */
export const duplicateStRegexScript = (
  scripts: readonly SillyTavernRegexScript[],
  scriptId: string,
): { scripts: SillyTavernRegexScript[]; duplicated: SillyTavernRegexScript | null; reason?: 'not-found' | 'limit' } => {
  const idx = scripts.findIndex((s) => s.id === scriptId);
  if (idx < 0) return { scripts: [...scripts], duplicated: null, reason: 'not-found' };
  if (scripts.length >= MAX_ST_REGEX_SCRIPTS) {
    return { scripts: [...scripts], duplicated: null, reason: 'limit' };
  }
  const src = scripts[idx];
  const baseName = src.scriptName.replace(/\s*\(副本(?:\s*\d+)?\)\s*$/, '').trim() || 'ST 正则脚本';
  const existing = new Set(scripts.map((s) => s.scriptName.trim()));
  let name = `${baseName} (副本)`;
  let n = 2;
  while (existing.has(name)) {
    name = `${baseName} (副本 ${n})`;
    n += 1;
  }
  const cloned: SillyTavernRegexScript = {
    ...src,
    id: `strx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    scriptName: name.slice(0, 80),
    placement: [...src.placement],
    trimStrings: [...(src.trimStrings || [])],
  };
  const next = [...scripts];
  next.splice(idx + 1, 0, cloned);
  return { scripts: next, duplicated: cloned };
};

/**
 * Wave 49 (ST `extensions/regex`): 导出单条 SillyTavern 兼容正则脚本 JSON 对象。
 */
export const exportSingleStRegexScriptJson = (script: SillyTavernRegexScript): string => JSON.stringify({
  id: script.id,
  scriptName: script.scriptName,
  findRegex: script.findRegex,
  replaceString: script.replaceString,
  trimStrings: [...(script.trimStrings || [])],
  placement: [...script.placement],
  disabled: Boolean(script.disabled),
  markdownOnly: Boolean(script.markdownOnly),
  promptOnly: Boolean(script.promptOnly),
  runOnEdit: Boolean(script.runOnEdit),
  substituteRegex: script.substituteRegex ?? 0,
  minDepth: script.minDepth ?? null,
  maxDepth: script.maxDepth ?? null,
}, null, 2);
