import { evaluateTavernDiceRoll } from './tavernDice';
import {
  loadGlobalTavernVariables,
  resolveNestedVariablePath,
  saveGlobalTavernVariables,
} from './tavernVariables';

export interface TavernMacroContext {
  char?: string;
  /** Wave 60: 角色卡原始名称（当设置了 CCv3 nickname 时，{{char}} 为昵称，{{original_char}} 为原名） */
  originalChar?: string;
  user?: string;
  date?: Date;
  /** Wave 50: 是否允许展开手机真实时间相关宏（`false` 时 `{{time}}`/`{{date}}`/`{{weekday}}`/`{{time_UTC}}`/`{{datetimeformat}}`/`{{idle_duration}}` 全部返回空串） */
  allowDeviceTime?: boolean;
  persona?: string;
  description?: string;
  personality?: string;
  scenario?: string;
  charPrompt?: string;
  charInstruction?: string;
  charDepthPrompt?: string;
  charCreatorNotes?: string;
  charFirstMessage?: string;
  /** Wave 61: ST 1.17+ `{{charFirstMessage::N}}` / `{{greeting::N}}` 备用开场白列表 */
  alternateGreetings?: string[];
  charVersion?: string;
  /** Wave 61: ST `{{source}}` API 渠道名、`{{personaName}}` 激活人设名、`{{wiBefore}}`/`{{wiAfter}}` 世界书内容 */
  source?: string;
  personaName?: string;
  wiBefore?: string;
  wiAfter?: string;
  /** Wave 62: ST `{{summary}}` 长期记忆摘要、`{{bias}}` 起手偏置、`{{arg::k}}` 脚本命名参数 */
  summary?: string;
  bias?: string;
  args?: Record<string, string>;
  mesExamples?: string;
  /** Wave 59: ST 独立原始示例对话（保留 <START> 原始文本，不与格式化后的 mesExamples 混用） */
  mesExamplesRaw?: string;
  systemPrompt?: string;
  /** Wave 45: ST `{{authorsNote}}` 与 `{{chatName}}` 宏上下文 */
  authorsNote?: string;
  chatName?: string;
  input?: string;
  lastGenerationType?: string;
  maxPrompt?: number;
  maxContext?: number;
  maxResponse?: number;
  firstIncludedMessageId?: number;
  firstDisplayedMessageId?: number;
  installedExtensions?: string[];
  lastMessage?: string;
  lastUserMessage?: string;
  lastCharMessage?: string;
  lastMessageTimestamp?: number;
  /** Wave 71: 对话首条消息时间戳（供 {{chatStartDate}} / {{chatStartTime}} 使用） */
  chatStartTimestamp?: number;
  lastMessageId?: number;
  /** Wave 71: ST Macros 2.0 最新用户/角色消息楼层索引（0 起，无对应消息时返回空串） */
  lastUserMessageId?: number;
  lastCharMessageId?: number;
  /** Wave 49: ST 1.17–1.19 `{{chatLength}}` / `{{messageCount}}` 有效楼层总数与 `{{activeWorldbooks}}` 激活世界书名列表 */
  chatLength?: number;
  activeWorldbooks?: string[];
  currentSwipeId?: number;
  lastSwipeId?: number;
  /** ST 1.19 `{{banned}}`：预设/会话禁词列表 */
  bannedWords?: string[];
  /** ST staging 表情状态宏：`{{defaultExpression}}` / `{{lastExpression}}` / `{{availableExpressions}}` */
  defaultExpression?: string;
  lastExpression?: string;
  availableExpressions?: string[];
  group?: string[];
  groupNotMuted?: string[];
  /** Wave 69: ST 1.20 `{{isGroup}}` / `{{charTags}}` / `{{lastReasoning}}` */
  isGroup?: boolean;
  charTags?: string[];
  lastReasoning?: string;
  model?: string;
  /** Wave 68: ST 1.20 `{{api}}` 当前生效 API 协议名（默认回退 source） */
  api?: string;
  isMobile?: boolean;
  /** 确定性随机种子（用于 ST 1.19 `{{pick::...}}` 保持 Prompt Cache 稳定） */
  pickSeed?: string;
  /** 世界书 `position === 'outlet'` 输出槽位映射（供 `{{outlet::name}}` 渲染） */
  outlets?: Record<string, string>;
  variables?: Record<string, string>;
  readOnly?: boolean;
  globalVariables?: Record<string, string>;
  original?: string;
  v3Assets?: Record<string, string>;
  onVariableChange?: (key: string, value: string | null) => void;
  onGlobalVariableChange?: (key: string, value: string | null) => void;
}

/** Preview mutating macros against an isolated snapshot, never the real save callbacks. */
export const previewTavernMacros = (expression: string, context: TavernMacroContext): string =>
  expandTavernMacros(expression, {
    ...context,
    variables: { ...context.variables },
    globalVariables: { ...(context.globalVariables ?? loadGlobalTavernVariables()) },
    onVariableChange: undefined,
    onGlobalVariableChange: undefined,
  });


const fnv1aHash32 = (input: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

const WEEKDAY_NAMES_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const WEEKDAY_NAMES_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad2 = (value: number): string => (value < 10 ? `0${value}` : `${value}`);

const formatOrdinalDay = (day: number): string => {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  const mod10 = day % 10;
  if (mod10 === 1) return `${day}st`;
  if (mod10 === 2) return `${day}nd`;
  if (mod10 === 3) return `${day}rd`;
  return `${day}th`;
};

const formatDateTimeSt = (date: Date, pattern: string): string => {
  const yr = date.getFullYear();
  const mo = date.getMonth();
  const dy = date.getDate();
  const wk = date.getDay();
  const h24 = date.getHours();
  const h12 = h24 % 12 || 12;
  const mi = date.getMinutes();
  const sc = date.getSeconds();
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const tokens: Record<string, string> = {
    YYYY: String(yr),
    YY: String(yr).slice(-2),
    MMMM: MONTH_NAMES_EN[mo] || '',
    MMM: (MONTH_NAMES_EN[mo] || '').slice(0, 3),
    MM: pad2(mo + 1),
    M: String(mo + 1),
    dddd: WEEKDAY_NAMES_EN[wk] || '',
    ddd: (WEEKDAY_NAMES_EN[wk] || '').slice(0, 3),
    Do: formatOrdinalDay(dy),
    DD: pad2(dy),
    D: String(dy),
    HH: pad2(h24),
    H: String(h24),
    hh: pad2(h12),
    h: String(h12),
    mm: pad2(mi),
    m: String(mi),
    ss: pad2(sc),
    s: String(sc),
    A: ampm,
    a: ampm.toLowerCase(),
  };
  // Moment.js 兼容：方括号 [...] 内的字面量不参与日期 token 替换（如 [at] / [Date:]）
  return pattern
    .slice(0, 120)
    .replace(/\[([^\]]*)\]|(YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|Do|DD|D|HH|H|hh|h|mm|m|ss|s|A|a)/g, (_m, literal: string | undefined, tok: string | undefined) => {
      if (literal !== undefined) return literal;
      return tok ? (tokens[tok] ?? tok) : _m;
    });
};

const formatTimeDiffSt = (rawA: string, rawB: string): string => {
  const parseTs = (s: string): number => {
    const trimmed = s.trim();
    if (/^\d{10,13}$/.test(trimmed)) {
      const n = Number(trimmed);
      return trimmed.length === 10 ? n * 1000 : n;
    }
    const hmMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (hmMatch) {
      const h = Number(hmMatch[1]);
      const m = Number(hmMatch[2]);
      const sec = hmMatch[3] ? Number(hmMatch[3]) : 0;
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59 && sec >= 0 && sec <= 59) {
        return Date.UTC(2000, 0, 1, h, m, sec);
      }
    }
    return Date.parse(trimmed);
  };
  const a = parseTs(rawA);
  const b = parseTs(rawB);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return '';
  const diffSec = Math.max(0, Math.floor(Math.abs(a - b) / 1000));
  if (diffSec < 60) return `${diffSec}秒`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时${diffMin % 60 ? `${diffMin % 60}分钟` : ''}`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay}天${diffHour % 24 ? `${diffHour % 24}小时` : ''}`;
};

const formatIdleDuration = (now: Date, lastTs?: number): string => {
  if (!lastTs || !Number.isFinite(lastTs) || lastTs <= 0) return '刚刚';
  const diffSec = Math.max(0, Math.floor((now.getTime() - lastTs) / 1000));
  if (diffSec < 60) return `${diffSec}秒`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时${diffMin % 60 ? `${diffMin % 60}分钟` : ''}`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay}天${diffHour % 24 ? `${diffHour % 24}小时` : ''}`;
};

const isTruthyCbs = (raw: string): boolean => {
  const v = raw.trim().toLowerCase();
  return Boolean(v) && v !== '0' && v !== 'false' && v !== 'null' && v !== 'undefined' && v !== 'nan';
};

/**
 * 零 eval 的安全算术与逻辑表达式求值器，用于 RisuAI `{{? 表达式}}` 与 `{{#if ...}}`。
 * 仅允许数字、加减乘除取模、比较运算符与逻辑运算符。
 */
export const evaluateSafeCbsExpression = (expr: string): string => {
  const src = String(expr || '').trim().slice(0, 300);
  if (!src) return '0';
  type Tok = { type: 'num' | 'op' | 'lparen' | 'rparen'; val: string };
  const tokens: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j += 1;
      tokens.push({ type: 'num', val: src.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === '(') { tokens.push({ type: 'lparen', val: '(' }); i += 1; continue; }
    if (ch === ')') { tokens.push({ type: 'rparen', val: ')' }); i += 1; continue; }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', val: two });
      i += 2;
      continue;
    }
    if ('+-*/%><!'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i += 1;
      continue;
    }
    return '';
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseOr = (): number => {
    let left = parseAnd();
    while (peek()?.type === 'op' && peek()?.val === '||') {
      consume();
      const right = parseAnd();
      left = left || right ? 1 : 0;
    }
    return left;
  };
  const parseAnd = (): number => {
    let left = parseEq();
    while (peek()?.type === 'op' && peek()?.val === '&&') {
      consume();
      const right = parseEq();
      left = left && right ? 1 : 0;
    }
    return left;
  };
  const parseEq = (): number => {
    let left = parseRel();
    while (peek()?.type === 'op' && (peek()?.val === '==' || peek()?.val === '!=')) {
      const op = consume().val;
      const right = parseRel();
      left = op === '==' ? (left === right ? 1 : 0) : (left !== right ? 1 : 0);
    }
    return left;
  };
  const parseRel = (): number => {
    let left = parseAdd();
    while (peek()?.type === 'op' && ['>', '<', '>=', '<='].includes(peek()!.val)) {
      const op = consume().val;
      const right = parseAdd();
      if (op === '>') left = left > right ? 1 : 0;
      else if (op === '<') left = left < right ? 1 : 0;
      else if (op === '>=') left = left >= right ? 1 : 0;
      else left = left <= right ? 1 : 0;
    }
    return left;
  };
  const parseAdd = (): number => {
    let left = parseMul();
    while (peek()?.type === 'op' && (peek()?.val === '+' || peek()?.val === '-')) {
      const op = consume().val;
      const right = parseMul();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  const parseMul = (): number => {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek()?.val === '*' || peek()?.val === '/' || peek()?.val === '%')) {
      const op = consume().val;
      const right = parseUnary();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? 0 : left / right;
      else left = right === 0 ? 0 : left % right;
    }
    return left;
  };
  const parseUnary = (): number => {
    if (peek()?.type === 'op' && peek()?.val === '+') { consume(); return +parseUnary(); }
    if (peek()?.type === 'op' && peek()?.val === '-') { consume(); return -parseUnary(); }
    if (peek()?.type === 'op' && peek()?.val === '!') { consume(); return parseUnary() ? 0 : 1; }
    if (peek()?.type === 'lparen') {
      consume();
      const val = parseOr();
      if (peek()?.type === 'rparen') consume();
      return val;
    }
    const tok = consume();
    if (!tok || tok.type !== 'num') return 0;
    const n = Number(tok.val);
    return Number.isFinite(n) ? n : 0;
  };

  try {
    const val = parseOr();
    if (!Number.isFinite(val)) return '0';
    return Number.isInteger(val) ? String(val) : String(Math.round(val * 10000) / 10000);
  } catch {
    return '0';
  }
};

const expandRisuConditionals = (input: string): string => {
  let out = input;
  // 1. 比较与逻辑函数宏
  for (let pass = 0; pass < 4; pass += 1) {
    const prev = out;
    out = out.replace(/\{\{equal::([^{}]*?)::([^{}]*?)\}\}/gi, (_m, a: string, b: string) => (a.trim() === b.trim() ? '1' : '0'));
    out = out.replace(/\{\{not_equal::([^{}]*?)::([^{}]*?)\}\}/gi, (_m, a: string, b: string) => (a.trim() !== b.trim() ? '1' : '0'));
    out = out.replace(/\{\{greater::([^{}]*?)::([^{}]*?)\}\}/gi, (_m, a: string, b: string) => (Number(a) > Number(b) ? '1' : '0'));
    out = out.replace(/\{\{greater_equal::([^{}]*?)::([^{}]*?)\}\}/gi, (_m, a: string, b: string) => (Number(a) >= Number(b) ? '1' : '0'));
    out = out.replace(/\{\{less::([^{}]*?)::([^{}]*?)\}\}/gi, (_m, a: string, b: string) => (Number(a) < Number(b) ? '1' : '0'));
    out = out.replace(/\{\{less_equal::([^{}]*?)::([^{}]*?)\}\}/gi, (_m, a: string, b: string) => (Number(a) <= Number(b) ? '1' : '0'));
    out = out.replace(/\{\{and::([^{}]*?)::([^{}]*?)\}\}/gi, (_m, a: string, b: string) => (isTruthyCbs(a) && isTruthyCbs(b) ? '1' : '0'));
    out = out.replace(/\{\{or::([^{}]*?)::([^{}]*?)\}\}/gi, (_m, a: string, b: string) => (isTruthyCbs(a) || isTruthyCbs(b) ? '1' : '0'));
    out = out.replace(/\{\{not::([^{}]*?)\}\}/gi, (_m, a: string) => (isTruthyCbs(a) ? '0' : '1'));
    out = out.replace(/\{\{\?\s*([^{}]+?)\s*\}\}/g, (_m, expr: string) => evaluateSafeCbsExpression(expr));
    if (out === prev) break;
  }

  // 2. {{#if cond}}...{{:else}}...{{/if}}（支持最深 6 层嵌套及空条件回落假分支）
  for (let pass = 0; pass < 6; pass += 1) {
    const next = out.replace(
      /\{\{#if(?:_pure)?(?:\s+([^{}]*?)|\s*)\}\}((?:(?!\{\{#if)[\s\S])*?)\{\{\/if\}\}/gi,
      (_m, condRaw: string | undefined, body: string) => {
        const condTrim = (condRaw || '').trim();
        const condResult = condTrim && /^[0-9.\s+\-*/%><=!&|()]+$/.test(condTrim)
          ? isTruthyCbs(evaluateSafeCbsExpression(condTrim))
          : isTruthyCbs(condTrim);
        const elseIdx = body.search(/\{\{:else\}\}/i);
        const trueBranch = elseIdx >= 0 ? body.slice(0, elseIdx) : body;
        const falseBranch = elseIdx >= 0 ? body.slice(elseIdx + '{{:else}}'.length) : '';
        return condResult ? trueBranch : falseBranch;
      },
    );
    if (next === out) break;
    out = next;
  }
  return out;
};

/**
 * 将酒馆通用宏变量动态转义为实际上下文，全面对齐 SillyTavern 高频宏与 RisuAI CBS 条件宏：
 * `{{char}}`、`{{user}}`、`{{time}}`、`{{date}}`、`{{weekday}}`、`{{random::a::b}}`、
 * `{{roll:1d20+3}}`、`{{// 注释}}`、`{{trim}}`、`{{newline}}`、`{{space}}`、
 * `{{lastMessage}}`、`{{lastUserMessage}}`、`{{lastCharMessage}}`、`{{idle_duration}}`、
 * `{{persona}}`、`{{description}}`、`{{personality}}`、`{{scenario}}`、`{{original}}`、`{{getvar::key}}`。
 */
const stripBalancedMacroComments = (input: string): string => {
  if (!input.includes('{{')) return input;
  let out = '';
  let i = 0;
  while (i < input.length) {
    const openIdx = input.indexOf('{{', i);
    if (openIdx < 0) {
      out += input.slice(i);
      break;
    }
    const tail = input.slice(openIdx + 2);
    if (tail.startsWith('//') || /^comment:/i.test(tail)) {
      out += input.slice(i, openIdx);
      let depth = 1;
      let cursor = openIdx + 2;
      let closeIdx = -1;
      while (cursor < input.length) {
        if (input[cursor] === '{' && input[cursor + 1] === '{') {
          depth += 1;
          cursor += 2;
        } else if (input[cursor] === '}' && input[cursor + 1] === '}') {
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
        // 未闭合注释保持原样，避免吞掉剩余模板
        out += input.slice(openIdx, openIdx + 2);
        i = openIdx + 2;
      } else {
        i = closeIdx;
      }
    } else {
      out += input.slice(i, openIdx + 2);
      i = openIdx + 2;
    }
  }
  return out;
};

const findBalancedMacroClose = (text: string, openIdx: number): number => {
  let macroDepth = 1;
  let singleBraceDepth = 0;
  let cursor = openIdx + 2;
  while (cursor < text.length) {
    if (text[cursor] === '{' && text[cursor + 1] === '{') {
      macroDepth += 1;
      cursor += 2;
    } else if (text[cursor] === '{') {
      singleBraceDepth += 1;
      cursor += 1;
    } else if (text[cursor] === '}' && singleBraceDepth > 0) {
      singleBraceDepth -= 1;
      cursor += 1;
    } else if (text[cursor] === '}' && text[cursor + 1] === '}') {
      macroDepth -= 1;
      if (macroDepth === 0) return cursor;
      cursor += 2;
    } else {
      cursor += 1;
    }
  }
  // 容错回退：若参数内存在未闭合的孤立 `{`，退回按双花括号平衡查找
  macroDepth = 1;
  cursor = openIdx + 2;
  while (cursor < text.length) {
    if (text[cursor] === '{' && text[cursor + 1] === '{') {
      macroDepth += 1;
      cursor += 2;
    } else if (text[cursor] === '}' && text[cursor + 1] === '}') {
      macroDepth -= 1;
      if (macroDepth === 0) return cursor;
      cursor += 2;
    } else {
      cursor += 1;
    }
  }
  return -1;
};

const MACRO_FAST_LEGACY_TAG_RE = /<(?:char|bot|user)>/i;

export const expandTavernMacros = (
  template: unknown,
  context: TavernMacroContext = {},
): string => {
  if (typeof template !== 'string' || !template) return '';
  if (!template.includes('{{') && !MACRO_FAST_LEGACY_TAG_RE.test(template)) return template;

  const charName = (context.char || '').trim() || 'AI';
  const originalCharName = (context.originalChar || '').trim() || charName;
  const userName = (context.user || '').trim() || '旅人';
  const now = context.date instanceof Date && !isNaN(context.date.getTime()) ? context.date : new Date();

  const timeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const isoTimeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  const dateStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const weekdayStr = WEEKDAY_NAMES_ZH[now.getDay()] || '星期日';

  let result = template;

  // Wave 60: ST Macros 2.0 反斜杠转义（\{{macro}} 保留字面 {{macro}} 不被求值；\\{{macro}} 保留字面 \ 并继续求值 {{macro}}）
  const escapedMacroSlots: string[] = [];
  if (result.includes('\\{{')) {
    let shielded = '';
    let pos = 0;
    while (pos < result.length) {
      const idx = result.indexOf('\\{{', pos);
      if (idx === -1) {
        shielded += result.slice(pos);
        break;
      }
      // 统计紧贴 {{ 前连续反斜杠数量
      let bsStart = idx;
      while (bsStart > pos && result[bsStart - 1] === '\\') bsStart -= 1;
      const bsCount = idx - bsStart + 1;
      shielded += result.slice(pos, bsStart);
      const literalSlashes = '\\'.repeat(Math.floor(bsCount / 2));
      if (bsCount % 2 === 0) {
        // 偶数个反斜杠：输出半数反斜杠并保留 {{ 参与宏求值
        if (literalSlashes) {
          const slotIdx = escapedMacroSlots.push(literalSlashes) - 1;
          shielded += `\uE00CYCY_ESC${slotIdx}\uE00D`;
        }
        pos = idx + 1;
      } else {
        // 奇数个反斜杠：跳过转义用反斜杠，连同配对的 {{...}} 原样保护（idx+1 即 {{ 起始位置）
        const closeEnd = findBalancedMacroClose(result, idx + 1);
        const literalMacro = closeEnd !== -1
          ? result.slice(idx + 1, closeEnd + 2)
          : '{{';
        const slotIdx = escapedMacroSlots.push(`${literalSlashes}${literalMacro}`) - 1;
        shielded += `\uE00CYCY_ESC${slotIdx}\uE00D`;
        pos = closeEnd !== -1 ? closeEnd + 2 : idx + 3;
      }
    }
    result = shielded;
  }
  const restoreEscapedMacros = (s: string): string => (
    escapedMacroSlots.length > 0
      ? s.replace(/\uE00CYCY_ESC(\d+)\uE00D/g, (_, idxStr) => escapedMacroSlots[Number(idxStr)] ?? '')
      : s
  );

  // 0. 注释与空操作宏直接剥离（平衡双花括号，统一由 stripBalancedMacroComments 处理 {{// ...}} / {{comment:...}} / {{comment::...}}，支持内部嵌套 {{char}}/{{setvar::...}} 不泄露残渣）
  result = result.replace(/\{\{\/\/\}\}[\s\S]*?\{\{\/\/\/\}\}/gi, '');
  result = stripBalancedMacroComments(result);
  result = result.replace(/\{\{noop\}\}/gi, '');

  // 对来自对话/用户输入的不可信内容宏做占位符隔离，避免消息正文中含 {{setvar::...}}/{{getvar::...}} 被二次当作活宏执行
  const shieldedChatSlots: string[] = [];
  const stashUntrustedChatText = (raw: string): string => {
    if (!raw || !raw.includes('{{')) return raw;
    const idx = shieldedChatSlots.push(raw) - 1;
    return `\uE008YCY_CHAT${idx}\uE009`;
  };
  const restoreUntrustedChatText = (s: string): string => (
    shieldedChatSlots.length > 0
      ? s.replace(/\uE008YCY_CHAT(\d+)\uE009/gi, (_, idxStr) => shieldedChatSlots[Number(idxStr)] ?? '')
      : s
  );

  // 1-2. 基础角色、时间、群聊与环境宏（先于变量赋值、条件判断、随机与掷骰展开，确保 {{setvar::x::{{char}}}} / {{random::{{getvar::a}}::b}} 等嵌套可用）
  result = result.replace(/\{\{(?:original_char|originalChar)\}\}/gi, () => originalCharName);
  result = result.replace(/\{\{char\}\}/gi, () => charName);
  result = result.replace(/<(?:char|bot)>/gi, () => charName);
  result = result.replace(/\{\{user\}\}/gi, () => userName);
  result = result.replace(/<user>/gi, () => userName);
  const allowDeviceTime = context.allowDeviceTime !== false;
  result = result.replace(/\{\{time::UTC([+-]\d{1,2})\}\}/gi, (_m, rawOffset: string) => {
    if (!allowDeviceTime) return '';
    const offset = Number.parseInt(rawOffset, 10);
    if (!Number.isFinite(offset) || offset < -12 || offset > 14) return timeStr;
    const shifted = new Date(now.getTime() + offset * 3_600_000);
    return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
  });
  result = result.replace(/\{\{time_UTC(?:::([+-]?\d{1,2}))?\}\}/gi, (_m, rawOffset?: string) => {
    if (!allowDeviceTime) return '';
    const offset = rawOffset ? Number.parseInt(rawOffset, 10) : 0;
    const safeOffset = Number.isFinite(offset) && offset >= -12 && offset <= 14 ? offset : 0;
    const shifted = new Date(now.getTime() + safeOffset * 3_600_000);
    return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
  });
  result = result.replace(/\{\{time\}\}/gi, () => (allowDeviceTime ? timeStr : ''));
  result = result.replace(/\{\{isotime\}\}/gi, () => (allowDeviceTime ? isoTimeStr : ''));
  result = result.replace(/\{\{(?:date|isodate)\}\}/gi, () => (allowDeviceTime ? dateStr : ''));
  result = result.replace(/\{\{weekday\}\}/gi, () => (allowDeviceTime ? weekdayStr : ''));
  result = result.replace(/\{\{epoch\}\}/gi, () => (allowDeviceTime ? String(Math.floor(now.getTime() / 1000)) : ''));
  result = result.replace(/\{\{chatStartDate\}\}/gi, () => {
    if (!allowDeviceTime || !context.chatStartTimestamp) return '';
    const d = new Date(context.chatStartTimestamp);
    return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  });
  result = result.replace(/\{\{chatStartTime\}\}/gi, () => {
    if (!allowDeviceTime || !context.chatStartTimestamp) return '';
    const d = new Date(context.chatStartTimestamp);
    return Number.isNaN(d.getTime()) ? '' : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  });
  result = result.replace(/\{\{lastMessageDate\}\}/gi, () => {
    if (!allowDeviceTime || !context.lastMessageTimestamp) return '';
    const d = new Date(context.lastMessageTimestamp);
    return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  });
  result = result.replace(/\{\{lastMessageTime\}\}/gi, () => {
    if (!allowDeviceTime || !context.lastMessageTimestamp) return '';
    const d = new Date(context.lastMessageTimestamp);
    return Number.isNaN(d.getTime()) ? '' : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  });
  result = result.replace(/\{\{datetimeformat::([^}]{1,120})\}\}/gi, (_m, fmt: string) => (allowDeviceTime ? formatDateTimeSt(now, fmt) : ''));
  result = result.replace(/\{\{timeDiff::((?:(?!::)[^{}]){1,80})::([^{}]{1,80})\}\}/gi, (_m, a: string, b: string) => formatTimeDiffSt(a, b));
  result = result.replace(/\{\{(?:idle_duration|idleDuration)\}\}/gi, () => (allowDeviceTime ? formatIdleDuration(now, context.lastMessageTimestamp) : ''));

  if (context.persona !== undefined) result = result.replace(/\{\{(?:persona|personaDescription)\}\}/gi, () => context.persona || '');
  if (context.description !== undefined) result = result.replace(/\{\{(?:description|charDescription)\}\}/gi, () => context.description || '');
  if (context.personality !== undefined) result = result.replace(/\{\{(?:personality|charPersonality)\}\}/gi, () => context.personality || '');
  if (context.scenario !== undefined) result = result.replace(/\{\{(?:scenario|charScenario)\}\}/gi, () => context.scenario || '');
  if (context.charPrompt !== undefined) result = result.replace(/\{\{charPrompt\}\}/gi, () => context.charPrompt || '');
  if (context.charInstruction !== undefined) result = result.replace(/\{\{(?:charInstruction|charJailbreak)\}\}/gi, () => context.charInstruction || '');
  if (context.charDepthPrompt !== undefined) result = result.replace(/\{\{charDepthPrompt\}\}/gi, () => context.charDepthPrompt || '');
  if (context.charCreatorNotes !== undefined) result = result.replace(/\{\{(?:charCreatorNotes|creatorNotes)\}\}/gi, () => context.charCreatorNotes || '');
  if (context.charFirstMessage !== undefined || (context.alternateGreetings && context.alternateGreetings.length > 0)) {
    result = result.replace(/\{\{(?:charFirstMessage|greeting)::(\d{1,3})\}\}/gi, (_m, rawIdx: string) => {
      const idx = Number.parseInt(rawIdx, 10);
      if (!Number.isFinite(idx) || idx < 0) return '';
      if (idx === 0) return context.charFirstMessage || '';
      return context.alternateGreetings?.[idx - 1] ?? '';
    });
    result = result.replace(/\{\{(?:charFirstMessage|greeting)\}\}/gi, () => context.charFirstMessage || '');
  }
  if (context.personaName !== undefined) result = result.replace(/\{\{personaName\}\}/gi, () => context.personaName || userName);
  if (context.source !== undefined) result = result.replace(/\{\{source\}\}/gi, () => context.source || '');
  if (context.wiBefore !== undefined) result = result.replace(/\{\{(?:wiBefore|loreBefore)\}\}/gi, () => context.wiBefore || '');
  if (context.wiAfter !== undefined) result = result.replace(/\{\{(?:wiAfter|loreAfter)\}\}/gi, () => context.wiAfter || '');
  if (context.summary !== undefined) result = result.replace(/\{\{summary\}\}/gi, () => context.summary || '');
  if (context.bias !== undefined) result = result.replace(/\{\{bias\}\}/gi, () => context.bias || '');
  if (context.charVersion !== undefined) result = result.replace(/\{\{(?:charVersion|char_version)\}\}/gi, () => context.charVersion || '');
  if (context.mesExamples !== undefined || context.mesExamplesRaw !== undefined) {
    result = result.replace(/\{\{mesExamplesRaw\}\}/gi, () => context.mesExamplesRaw ?? context.mesExamples ?? '');
    result = result.replace(/\{\{mesExamples\}\}/gi, () => context.mesExamples ?? context.mesExamplesRaw ?? '');
  }
  if (context.systemPrompt !== undefined) result = result.replace(/\{\{systemPrompt\}\}/gi, () => context.systemPrompt || '');
  if (context.authorsNote !== undefined) result = result.replace(/\{\{(?:authorsNote|authors_note)\}\}/gi, () => context.authorsNote || '');
  if (context.chatName !== undefined) result = result.replace(/\{\{chatName\}\}/gi, () => context.chatName || '');
  if (context.input !== undefined) result = result.replace(/\{\{input\}\}/gi, () => stashUntrustedChatText(context.input || ''));
  if (context.lastGenerationType !== undefined) result = result.replace(/\{\{lastGenerationType\}\}/gi, () => context.lastGenerationType || 'normal');
  if (context.maxPrompt !== undefined || context.maxContext !== undefined) {
    const maxCtx = String(context.maxPrompt ?? context.maxContext ?? 0);
    result = result.replace(/\{\{(?:maxPrompt|maxPromptTokens|maxContext|maxContextTokens)\}\}/gi, () => maxCtx);
  }
  if (context.maxResponse !== undefined) {
    const maxRes = String(context.maxResponse);
    result = result.replace(/\{\{(?:maxResponse|maxResponseTokens)\}\}/gi, () => maxRes);
  }
  if (context.firstIncludedMessageId !== undefined) {
    result = result.replace(/\{\{firstIncludedMessageId\}\}/gi, () => String(context.firstIncludedMessageId));
  }
  if (context.firstDisplayedMessageId !== undefined) {
    result = result.replace(/\{\{firstDisplayedMessageId\}\}/gi, () => String(context.firstDisplayedMessageId));
  }
  if (context.lastMessage !== undefined) result = result.replace(/\{\{lastMessage\}\}/gi, () => stashUntrustedChatText(context.lastMessage || ''));
  if (context.lastUserMessage !== undefined) result = result.replace(/\{\{lastUserMessage\}\}/gi, () => stashUntrustedChatText(context.lastUserMessage || ''));
  if (context.lastCharMessage !== undefined) result = result.replace(/\{\{lastCharMessage\}\}/gi, () => stashUntrustedChatText(context.lastCharMessage || ''));
  if (context.lastMessageId !== undefined) {
    result = result.replace(/\{\{lastMessageId\}\}/gi, () => String(context.lastMessageId));
    result = result.replace(/\{\{allChatRange\}\}/gi, () => `0-${context.lastMessageId}`);
  }
  if (context.lastUserMessageId !== undefined) {
    result = result.replace(/\{\{lastUserMessageId\}\}/gi, () => (context.lastUserMessageId! >= 0 ? String(context.lastUserMessageId) : ''));
  }
  if (context.lastCharMessageId !== undefined) {
    result = result.replace(/\{\{lastCharMessageId\}\}/gi, () => (context.lastCharMessageId! >= 0 ? String(context.lastCharMessageId) : ''));
  }
  if (context.chatLength !== undefined || context.lastMessageId !== undefined) {
    const msgTotal = context.chatLength !== undefined
      ? Math.max(0, Math.round(context.chatLength))
      : Math.max(0, Math.round((context.lastMessageId ?? 0) + 1));
    result = result.replace(/\{\{(?:chatLength|messageCount)\}\}/gi, () => String(msgTotal));
  }
  if (context.activeWorldbooks !== undefined) {
    const wbList = context.activeWorldbooks.filter(Boolean).join(', ');
    result = result.replace(/\{\{activeWorldbooks\}\}/gi, () => wbList);
  }
  if (context.currentSwipeId !== undefined) result = result.replace(/\{\{currentSwipeId\}\}/gi, () => String(context.currentSwipeId));
  if (context.lastSwipeId !== undefined) {
    result = result.replace(/\{\{lastSwipeId\}\}/gi, () => String(context.lastSwipeId));
    result = result.replace(/\{\{swipeCount\}\}/gi, () => String(context.lastSwipeId));
  }
  result = result.replace(/\{\{banned\}\}/gi, () => (context.bannedWords && context.bannedWords.length > 0 ? context.bannedWords.join(', ') : ''));
  result = result.replace(/\{\{defaultExpression\}\}/gi, () => context.defaultExpression || 'neutral');
  result = result.replace(/\{\{lastExpression\}\}/gi, () => context.lastExpression || context.defaultExpression || 'neutral');
  result = result.replace(/\{\{availableExpressions\}\}/gi, () => (
    context.availableExpressions && context.availableExpressions.length > 0
      ? context.availableExpressions.join(', ')
      : ''
  ));
  if (context.model !== undefined) result = result.replace(/\{\{model\}\}/gi, () => context.model || '');
  const resolvedApi = context.api ?? context.source;
  if (resolvedApi !== undefined) result = result.replace(/\{\{api\}\}/gi, () => resolvedApi || '');
  const resolvedIsGroup = context.isGroup !== undefined
    ? Boolean(context.isGroup)
    : Boolean(context.group && context.group.length > 1);
  result = result.replace(/\{\{isGroup\}\}/gi, () => (resolvedIsGroup ? 'true' : 'false'));
  if (context.charTags !== undefined) {
    result = result.replace(/\{\{charTags\}\}/gi, () => context.charTags!.filter(Boolean).join(', '));
  }
  if (context.lastMessageId !== undefined) {
    result = result.replace(/\{\{mesId\}\}/gi, () => String(context.lastMessageId));
  }
  if (context.lastReasoning !== undefined) {
    result = result.replace(/\{\{lastReasoning\}\}/gi, () => stashUntrustedChatText(context.lastReasoning || ''));
  }
  const resolvedIsMobile = context.isMobile !== undefined
    ? Boolean(context.isMobile)
    : (typeof window !== 'undefined' && typeof window.innerWidth === 'number' ? window.innerWidth <= 768 : false);
  result = result.replace(/\{\{isMobile\}\}/gi, () => (resolvedIsMobile ? 'true' : 'false'));
  result = result.replace(/\{\{version\}\}/gi, '1.20.1-ycy');
  const expandDynamicParamMacros = (input: string): string => {
    let text = input;
    text = text.replace(/\{\{datetimeformat::([^{}]{1,120})\}\}/gi, (_m, fmt: string) => (allowDeviceTime ? formatDateTimeSt(now, fmt) : ''));
    text = text.replace(/\{\{timeDiff::((?:(?!::)[^{}]){1,80})::([^{}]{1,80})\}\}/gi, (_m, a: string, b: string) => formatTimeDiffSt(a, b));
    text = text.replace(/\{\{hasExtension::([^{}]{1,100})\}\}/gi, (_m, rawExt: string) => {
      const target = rawExt.trim().toLowerCase();
      if (!target) return 'false';
      const list = (context.installedExtensions || []).map((e) => e.toLowerCase());
      return list.some((e) => e === target || e.includes(target)) ? 'true' : 'false';
    });
    if (context.args) {
      const argsMap = context.args;
      text = text.replace(/\{\{arg::([^{}]{1,100})\}\}/gi, (_m, rawName: string) => {
        const key = rawName.trim();
        if (!key) return '';
        if (Object.prototype.hasOwnProperty.call(argsMap, key)) return argsMap[key] ?? '';
        const ci = Object.entries(argsMap).find(([k]) => k.toLowerCase() === key.toLowerCase());
        return ci ? (ci[1] ?? '') : '';
      });
    }
    if (context.outlets) {
      const outlets = context.outlets;
      text = text.replace(/\{\{outlet::([^{}]{1,100})\}\}/gi, (_m, rawName: string) => {
        const name = rawName.trim();
        if (!name) return '';
        if (Object.prototype.hasOwnProperty.call(outlets, name)) return outlets[name] || '';
        const ci = Object.entries(outlets).find(([k]) => k.toLowerCase() === name.toLowerCase());
        return ci ? (ci[1] || '') : '';
      });
    }
    return text;
  };
  result = expandDynamicParamMacros(result);
  if (context.group !== undefined) {
    const groupNames = context.group.filter(Boolean);
    const notMuted = (context.groupNotMuted ?? groupNames).filter(Boolean);
    const notCharNames = groupNames.filter((n) => n !== charName);
    result = result.replace(/\{\{group\}\}/gi, () => (groupNames.length > 0 ? groupNames.join(', ') : charName));
    result = result.replace(/\{\{groupNotMuted\}\}/gi, () => (notMuted.length > 0 ? notMuted.join(', ') : charName));
    result = result.replace(/\{\{notChar\}\}/gi, () => (notCharNames.length > 0 ? notCharNames.join(', ') : userName));
    result = result.replace(/\{\{charIfNotGroup\}\}/gi, () => (groupNames.length > 1 ? groupNames.join(', ') : charName));
  } else {
    // ST 单聊兜底：防止 {{group}} / {{groupNotMuted}} / {{notChar}} 原样花括号泄露
    result = result.replace(/\{\{group\}\}/gi, () => charName);
    result = result.replace(/\{\{groupNotMuted\}\}/gi, () => charName);
    result = result.replace(/\{\{notChar\}\}/gi, () => userName);
    result = result.replace(/\{\{charIfNotGroup\}\}/gi, () => charName);
  }
  if (context.original !== undefined) result = result.replace(/\{\{original\}\}/gi, () => context.original || '');

  // 3.5 补跑一次动态参数宏（如 {{original}} 内部嵌套的 {{outlet::...}}）
  if (result.includes('{{')) {
    result = expandDynamicParamMacros(result);
  }

  // 3.6 二次展开角色字段 / {{original}} / {{outlet::...}} 内部嵌套的 {{char}} / {{user}} 占位符（shieldedChatSlots 仍保持隔离，不误伤用户聊天内容）
  result = result.replace(/\{\{char\}\}/gi, () => charName);
  result = result.replace(/<(?:char|bot)>/gi, () => charName);
  result = result.replace(/\{\{user\}\}/gi, () => userName);
  result = result.replace(/<user>/gi, () => userName);

  // 4. 变量读写与 RisuAI CBS 条件宏（完整支持局部 vars + 持久化 global vars + inc/dec/has/delete）：
  const safeVarKey = (rawKey: string): string => {
    const key = rawKey.trim();
    return key && key !== '__proto__' && key !== 'constructor' && key !== 'prototype' ? key : '';
  };

  let globalVarsCache: Record<string, string> | null = context.globalVariables
    ? context.globalVariables
    : null;
  const ensureGlobalVars = (): Record<string, string> => {
    if (!globalVarsCache) {
      globalVarsCache = loadGlobalTavernVariables();
    }
    return globalVarsCache;
  };
  let globalVarsDirty = false;
  const commitGlobalVar = (key: string, value: string | null) => {
    const gvars = ensureGlobalVars();
    if (value === null) delete gvars[key];
    else gvars[key] = value;
    globalVarsDirty = true;
    context.onGlobalVariableChange?.(key, value);
  };

  const readOwnString = (store: Record<string, string>, key: string): string => (
    Object.prototype.hasOwnProperty.call(store, key) && typeof store[key] === 'string'
      ? store[key]
      : ''
  );

  const VAR_OP_HEADER_RE = /^(setvar|addvar|incvar|decvar|deletevar|flushvar|hasvar|varexists|getvar|var|get_message_variable|get_var|getvarindex|setvarindex|getvarkey|setvarkey|setglobalvar|addglobalvar|incglobalvar|decglobalvar|deleteglobalvar|flushglobalvar|hasglobalvar|globalvarexists|getglobalvar|globalvar|getglobalvarindex|setglobalvarindex|getglobalvarkey|setglobalvarkey)::([\s\S]*)$/i;
  const SHORT_VAR_RE = /^([.$])([a-zA-Z0-9_.\u4e00-\u9fff-]{1,120})$/;
  // Wave 59: ST Macros 2.0 简写赋值与累加（{{.x = 1}} / {{$g = val}} / {{.x += 2}}）
  const SHORT_VAR_ASSIGN_RE = /^([.$])([a-zA-Z0-9_.\u4e00-\u9fff-]{1,120})\s*(\+=|=)\s*([\s\S]*)$/;

  const applyVarOps = (seg: string, vars: Record<string, string> | undefined, allowWrites: boolean, depth = 0): string => {
    if (!seg.includes('{{') || depth > 8) return seg;

    // ST 1.19 Macros 2.0 块级作用域变量赋值：
    // 支持 {{setvar::k}}多行内容{{/setvar}} / {{#setvar::k}}保留首尾空白{{/setvar}} / setglobalvar / addvar / addglobalvar
    if (/\{\{\s*#?\s*(?:setvar|setglobalvar|addvar|addglobalvar)::/i.test(seg)) {
      seg = seg.replace(
        /\{\{\s*(#?)\s*(setvar|setglobalvar|addvar|addglobalvar)::([^{}]+?)\}\}([\s\S]*?)\{\{\s*\/\s*\2\s*\}\}/gi,
        (full, hashFlag: string, rawOp: string, rawKey: string, rawBody: string) => {
          const op = rawOp.toLowerCase();
          const isGlobal = op.includes('globalvar');
          if (!allowWrites || context.readOnly) return context.readOnly ? '' : full;
          if (!isGlobal && !vars) return full;
          const expandedKey = restoreUntrustedChatText(rawKey.includes('{{') ? applyVarOps(rawKey, vars, allowWrites, depth + 1) : rawKey);
          const key = safeVarKey(expandedKey.slice(0, 80));
          if (!key) return '';
          let evaluatedBody = rawBody.includes('{{') ? applyVarOps(rawBody, vars, allowWrites, depth + 1) : rawBody;
          if (evaluatedBody.includes('{{')) {
            evaluatedBody = expandInlineUtilMacros(evaluatedBody);
            evaluatedBody = expandRisuConditionals(evaluatedBody);
          }
          const restoredBody = restoreUntrustedChatText(evaluatedBody);
          const finalVal = (hashFlag === '#' ? restoredBody : restoredBody.trim()).slice(0, 4_000);
          if (op === 'setvar' && vars) {
            vars[key] = finalVal;
            context.onVariableChange?.(key, finalVal);
          } else if (op === 'setglobalvar') {
            commitGlobalVar(key, finalVal);
          } else if (op === 'addvar' && vars) {
            const curRaw = readOwnString(vars, key);
            const curNum = curRaw.trim() === '' ? 0 : Number(curRaw.trim());
            const deltaNum = finalVal.trim() === '' ? NaN : Number(finalVal.trim());
            const nextVal = Number.isFinite(curNum) && Number.isFinite(deltaNum)
              ? String(curNum + deltaNum)
              : `${curRaw}${finalVal}`.slice(0, 4_000);
            vars[key] = nextVal;
            context.onVariableChange?.(key, nextVal);
          } else if (op === 'addglobalvar') {
            const gvars = ensureGlobalVars();
            const curRaw = readOwnString(gvars, key);
            const curNum = curRaw.trim() === '' ? 0 : Number(curRaw.trim());
            const deltaNum = finalVal.trim() === '' ? NaN : Number(finalVal.trim());
            const nextVal = Number.isFinite(curNum) && Number.isFinite(deltaNum)
              ? String(curNum + deltaNum)
              : `${curRaw}${finalVal}`.slice(0, 4_000);
            commitGlobalVar(key, nextVal);
          }
          return '';
        },
      );
    }

    let out = '';
    let cursor = 0;

    while (cursor < seg.length) {
      const openIdx = seg.indexOf('{{', cursor);
      if (openIdx < 0) {
        out += seg.slice(cursor);
        break;
      }
      out += seg.slice(cursor, openIdx);
      const closeIdx = findBalancedMacroClose(seg, openIdx);
      if (closeIdx < 0) {
        out += seg.slice(openIdx);
        break;
      }
      const full = seg.slice(openIdx, closeIdx + 2);
      const inner = seg.slice(openIdx + 2, closeIdx);
      cursor = closeIdx + 2;

      const shortMatch = inner.match(SHORT_VAR_RE);
      if (shortMatch) {
        const shortPrefix = shortMatch[1];
        const shortKey = shortMatch[2];
        if (shortPrefix === '.') {
          out += vars ? stashUntrustedChatText(resolveNestedVariablePath(vars, shortKey, userName)) : full;
        } else {
          const gvars = ensureGlobalVars();
          const fromGlobal = resolveNestedVariablePath(gvars, shortKey, userName);
          out += stashUntrustedChatText(fromGlobal || (vars ? resolveNestedVariablePath(vars, shortKey, userName) : ''));
        }
        continue;
      }

      const shortAssignMatch = inner.match(SHORT_VAR_ASSIGN_RE);
      if (shortAssignMatch) {
        const shortPrefix = shortAssignMatch[1];
        const rawAssignKey = shortAssignMatch[2];
        const assignOp = shortAssignMatch[3];
        const rawAssignVal = shortAssignMatch[4] ?? '';
        const isGlobal = shortPrefix === '$';
        if (!allowWrites || context.readOnly) {
          out += context.readOnly ? '' : full;
          continue;
        }
        if (!isGlobal && !vars) {
          out += full;
          continue;
        }
        const key = safeVarKey(rawAssignKey.slice(0, 80));
        if (!key) continue;
        let evaluatedVal = rawAssignVal.includes('{{') ? applyVarOps(rawAssignVal, vars, allowWrites, depth + 1) : rawAssignVal;
        if (evaluatedVal.includes('{{')) {
          evaluatedVal = expandInlineUtilMacros(evaluatedVal);
          evaluatedVal = expandRisuConditionals(evaluatedVal);
        }
        const finalVal = restoreUntrustedChatText(evaluatedVal).trim().slice(0, 4_000);
        if (assignOp === '=') {
          if (isGlobal) commitGlobalVar(key, finalVal);
          else if (vars) {
            vars[key] = finalVal;
            context.onVariableChange?.(key, finalVal);
          }
        } else {
          const store = isGlobal ? ensureGlobalVars() : vars!;
          const curRaw = readOwnString(store, key);
          const curNum = curRaw.trim() === '' ? 0 : Number(curRaw.trim());
          const deltaNum = finalVal.trim() === '' ? NaN : Number(finalVal.trim());
          const nextVal = Number.isFinite(curNum) && Number.isFinite(deltaNum)
            ? String(curNum + deltaNum)
            : `${curRaw}${finalVal}`.slice(0, 4_000);
          if (isGlobal) commitGlobalVar(key, nextVal);
          else if (vars) {
            vars[key] = nextVal;
            context.onVariableChange?.(key, nextVal);
          }
        }
        continue;
      }

      const opMatch = inner.match(VAR_OP_HEADER_RE);
      if (!opMatch) {
        const expandedInner = inner.includes('{{') ? applyVarOps(inner, vars, allowWrites, depth + 1) : inner;
        out += `{{${expandedInner}}}`;
        continue;
      }

      const op = opMatch[1].toLowerCase();
      const rawArgs = opMatch[2] ?? '';
      const isGlobal = op.includes('globalvar');
      const isWrite = op.startsWith('set') || op.startsWith('add') || op.startsWith('inc') || op.startsWith('dec') || op.startsWith('delete') || op.startsWith('flush');
      if (isWrite && (!allowWrites || context.readOnly)) {
        out += context.readOnly ? '' : full;
        continue;
      }
      if (!isGlobal && !vars) {
        out += full;
        continue;
      }
      let argsStr = rawArgs.includes('{{') ? applyVarOps(rawArgs, vars, allowWrites, depth + 1) : rawArgs;
      if (isWrite && argsStr.includes('{{')) {
        argsStr = expandInlineUtilMacros(argsStr);
        argsStr = expandRisuConditionals(argsStr);
        if (argsStr.includes('{{')) {
          argsStr = expandInlineUtilMacros(argsStr);
        }
      }

      const evalOp = (): string => {
        const splitTwo = (): [string, string] | null => {
          const idx = argsStr.indexOf('::');
          if (idx < 0) return null;
          return [argsStr.slice(0, idx), argsStr.slice(idx + 2)];
        };
        const splitThree = (): [string, string, string] | null => {
          const idx1 = argsStr.indexOf('::');
          if (idx1 < 0) return null;
          const idx2 = argsStr.indexOf('::', idx1 + 2);
          if (idx2 < 0) return null;
          return [argsStr.slice(0, idx1), argsStr.slice(idx1 + 2, idx2), argsStr.slice(idx2 + 2)];
        };
        const parseJsonVal = (rawVal: string): unknown => {
          const t = rawVal.trim();
          if (t === 'true') return true;
          if (t === 'false') return false;
          if (t === 'null') return null;
          if (/^-?\d+(?:\.\d+)?$/.test(t)) return Number(t);
          if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
            try { return JSON.parse(t); } catch {}
          }
          return rawVal;
        };
        const stringifyJsonVal = (val: unknown): string => {
          if (val === undefined || val === null) return '';
          return typeof val === 'object' ? JSON.stringify(val) : String(val);
        };
        const readStructuredFromRaw = (raw: string, subKey: string, isIndex: boolean): string => {
          if (!raw.trim()) return '';
          try {
            const parsed = JSON.parse(raw);
            if (isIndex && Array.isArray(parsed)) {
              const i = Number(subKey.trim());
              if (!Number.isInteger(i)) return '';
              const resolvedIdx = i < 0 ? parsed.length + i : i;
              return resolvedIdx >= 0 && resolvedIdx < parsed.length ? stringifyJsonVal(parsed[resolvedIdx]) : '';
            }
            if (!isIndex && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              const sk = safeVarKey(subKey);
              if (!sk || !Object.prototype.hasOwnProperty.call(parsed, sk)) return '';
              return stringifyJsonVal((parsed as Record<string, unknown>)[sk]);
            }
          } catch {}
          return '';
        };
        const readStructured = (store: Record<string, string>, varKey: string, subKey: string, isIndex: boolean): string => (
          readStructuredFromRaw(readOwnString(store, varKey), subKey, isIndex)
        );
        const writeStructured = (
          store: Record<string, string>,
          varKey: string,
          subKey: string,
          valRaw: string,
          isIndex: boolean,
          commit: (k: string, v: string) => void,
        ) => {
          let parsed: unknown;
          const existingRaw = readOwnString(store, varKey);
          try {
            parsed = existingRaw ? JSON.parse(existingRaw) : (isIndex ? [] : {});
          } catch {
            parsed = isIndex ? [] : {};
          }
          if (isIndex) {
            const arr = Array.isArray(parsed) ? [...parsed] : [];
            const i = Number(subKey.trim());
            if (!Number.isInteger(i) || i < 0 || i > 500) return;
            arr[i] = parseJsonVal(valRaw);
            const serialized = JSON.stringify(arr);
            if (serialized.length > 8_000) return;
            commit(varKey, serialized);
          } else {
            const sk = safeVarKey(subKey);
            if (!sk) return;
            const obj: Record<string, unknown> = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              ? { ...(parsed as Record<string, unknown>) }
              : {};
            obj[sk] = parseJsonVal(valRaw);
            const serialized = JSON.stringify(obj);
            if (serialized.length > 8_000) return;
            commit(varKey, serialized);
          }
        };

        if (op === 'setvar') {
          const pair = splitTwo();
          if (!pair) return full;
          const key = safeVarKey(restoreUntrustedChatText(pair[0]).slice(0, 80));
          if (key && vars) {
            const val = restoreUntrustedChatText(pair[1]).slice(0, 4_000);
            vars[key] = val;
            context.onVariableChange?.(key, val);
          }
          return '';
        }
        if (op === 'addvar') {
          const pair = splitTwo();
          if (!pair) return full;
          const key = safeVarKey(restoreUntrustedChatText(pair[0]).slice(0, 80));
          if (key && vars) {
            const curRaw = readOwnString(vars, key);
            const deltaRaw = restoreUntrustedChatText(pair[1]);
            const curTrim = curRaw.trim();
            const deltaTrim = deltaRaw.trim();
            const curNum = curTrim === '' ? 0 : Number(curTrim);
            const deltaNum = deltaTrim === '' ? NaN : Number(deltaTrim);
            const nextVal = Number.isFinite(curNum) && Number.isFinite(deltaNum)
              ? String(curNum + deltaNum)
              : `${curRaw}${deltaRaw}`.slice(0, 4_000);
            vars[key] = nextVal;
            context.onVariableChange?.(key, nextVal);
          }
          return '';
        }
        if (op === 'incvar' || op === 'decvar') {
          const key = safeVarKey(argsStr.slice(0, 80));
          if (!key || !vars) return '';
          const curRaw = readOwnString(vars, key);
          const cur = Number(curRaw || 0);
          const nextVal = String((Number.isFinite(cur) ? cur : 0) + (op === 'incvar' ? 1 : -1));
          vars[key] = nextVal;
          context.onVariableChange?.(key, nextVal);
          return nextVal;
        }
        if (op === 'deletevar' || op === 'flushvar') {
          const key = safeVarKey(argsStr.slice(0, 80));
          if (key && vars) {
            delete vars[key];
            context.onVariableChange?.(key, null);
          }
          return '';
        }
        if (op === 'hasvar' || op === 'varexists') {
          const key = argsStr.slice(0, 120).trim();
          return key && vars && (Object.prototype.hasOwnProperty.call(vars, key) || Boolean(resolveNestedVariablePath(vars, key, userName)))
            ? 'true'
            : 'false';
        }
        if (op === 'getvar' || op === 'var' || op === 'get_message_variable' || op === 'get_var') {
          const sepIdx = argsStr.indexOf('::');
          if (sepIdx !== -1) {
            const keyPart = restoreUntrustedChatText(argsStr.slice(0, sepIdx)).trim();
            const restPart = argsStr.slice(sepIdx + 2);
            const secondSep = restPart.indexOf('::');
            const arg2 = secondSep !== -1 ? restPart.slice(0, secondSep) : restPart;
            const arg3 = secondSep !== -1 ? restPart.slice(secondSep + 2) : undefined;
            if (!vars) return arg3 ?? arg2;
            const rawBaseVal = resolveNestedVariablePath(vars, keyPart.slice(0, 120), userName, true);
            const trimmedRawBase = rawBaseVal.trim();
            if (trimmedRawBase.startsWith('[') || trimmedRawBase.startsWith('{')) {
              const indexed = readStructuredFromRaw(trimmedRawBase, restoreUntrustedChatText(arg2), trimmedRawBase.startsWith('['));
              if (indexed) return stashUntrustedChatText(indexed);
              return arg3 !== undefined ? arg3 : '';
            }
            const baseVal = resolveNestedVariablePath(vars, keyPart.slice(0, 120), userName);
            if (baseVal) return stashUntrustedChatText(baseVal);
            return arg3 !== undefined ? arg3 : arg2;
          }
          return vars ? stashUntrustedChatText(resolveNestedVariablePath(vars, restoreUntrustedChatText(argsStr).slice(0, 120), userName)) : full;
        }
        if (op === 'getvarindex' || op === 'getvarkey') {
          const pair = splitTwo();
          if (!pair || !vars) return '';
          const key = safeVarKey(restoreUntrustedChatText(pair[0]).slice(0, 80));
          return key ? stashUntrustedChatText(readStructured(vars, key, restoreUntrustedChatText(pair[1]), op === 'getvarindex')) : '';
        }
        if (op === 'setvarindex' || op === 'setvarkey') {
          const triple = splitThree();
          if (!triple || !vars) return '';
          const key = safeVarKey(restoreUntrustedChatText(triple[0]).slice(0, 80));
          if (key) {
            writeStructured(vars, key, restoreUntrustedChatText(triple[1]), restoreUntrustedChatText(triple[2]), op === 'setvarindex', (k, v) => {
              vars[k] = v;
              context.onVariableChange?.(k, v);
            });
          }
          return '';
        }

        // 跨角色持久化全局变量宏（ST 1.19）
        if (op === 'setglobalvar') {
          const pair = splitTwo();
          if (!pair) return full;
          const key = safeVarKey(restoreUntrustedChatText(pair[0]).slice(0, 80));
          if (key) commitGlobalVar(key, restoreUntrustedChatText(pair[1]).slice(0, 4_000));
          return '';
        }
        if (op === 'addglobalvar') {
          const pair = splitTwo();
          if (!pair) return full;
          const key = safeVarKey(restoreUntrustedChatText(pair[0]).slice(0, 80));
          if (key) {
            const gvars = ensureGlobalVars();
            const curRaw = readOwnString(gvars, key);
            const deltaRaw = restoreUntrustedChatText(pair[1]);
            const curTrim = curRaw.trim();
            const deltaTrim = deltaRaw.trim();
            const curNum = curTrim === '' ? 0 : Number(curTrim);
            const deltaNum = deltaTrim === '' ? NaN : Number(deltaTrim);
            const nextVal = Number.isFinite(curNum) && Number.isFinite(deltaNum)
              ? String(curNum + deltaNum)
              : `${curRaw}${deltaRaw}`.slice(0, 4_000);
            commitGlobalVar(key, nextVal);
          }
          return '';
        }
        if (op === 'incglobalvar' || op === 'decglobalvar') {
          const key = safeVarKey(argsStr.slice(0, 80));
          if (!key) return '';
          const gvars = ensureGlobalVars();
          const curRaw = readOwnString(gvars, key);
          const cur = Number(curRaw || 0);
          const nextVal = String((Number.isFinite(cur) ? cur : 0) + (op === 'incglobalvar' ? 1 : -1));
          commitGlobalVar(key, nextVal);
          return nextVal;
        }
        if (op === 'deleteglobalvar' || op === 'flushglobalvar') {
          const key = safeVarKey(argsStr.slice(0, 80));
          if (key) commitGlobalVar(key, null);
          return '';
        }
        if (op === 'hasglobalvar' || op === 'globalvarexists') {
          const gvars = ensureGlobalVars();
          const key = argsStr.slice(0, 120).trim();
          return key && (
            Object.prototype.hasOwnProperty.call(gvars, key)
            || resolveNestedVariablePath(gvars, key, userName) !== ''
          ) ? 'true' : 'false';
        }
        if (op === 'getglobalvar' || op === 'globalvar') {
          const gvars = ensureGlobalVars();
          const sepIdx = argsStr.indexOf('::');
          if (sepIdx !== -1) {
            const keyPart = restoreUntrustedChatText(argsStr.slice(0, sepIdx)).trim();
            const restPart = argsStr.slice(sepIdx + 2);
            const secondSep = restPart.indexOf('::');
            const arg2 = secondSep !== -1 ? restPart.slice(0, secondSep) : restPart;
            const arg3 = secondSep !== -1 ? restPart.slice(secondSep + 2) : undefined;
            const rawBaseVal = resolveNestedVariablePath(gvars, keyPart.slice(0, 120), userName, true)
              || (vars ? resolveNestedVariablePath(vars, keyPart.slice(0, 120), userName, true) : '');
            const trimmedRawBase = rawBaseVal.trim();
            if (trimmedRawBase.startsWith('[') || trimmedRawBase.startsWith('{')) {
              const indexed = readStructuredFromRaw(trimmedRawBase, restoreUntrustedChatText(arg2), trimmedRawBase.startsWith('['));
              if (indexed) return stashUntrustedChatText(indexed);
              return arg3 !== undefined ? arg3 : '';
            }
            const baseVal = resolveNestedVariablePath(gvars, keyPart.slice(0, 120), userName)
              || (vars ? resolveNestedVariablePath(vars, keyPart.slice(0, 120), userName) : '');
            if (baseVal) return stashUntrustedChatText(baseVal);
            return arg3 !== undefined ? arg3 : arg2;
          }
          const cleanKey = restoreUntrustedChatText(argsStr).slice(0, 120);
          const fromGlobal = resolveNestedVariablePath(gvars, cleanKey, userName);
          if (fromGlobal) return stashUntrustedChatText(fromGlobal);
          return vars ? stashUntrustedChatText(resolveNestedVariablePath(vars, cleanKey, userName)) : '';
        }
        if (op === 'getglobalvarindex' || op === 'getglobalvarkey') {
          const pair = splitTwo();
          if (!pair) return '';
          const key = safeVarKey(restoreUntrustedChatText(pair[0]).slice(0, 80));
          return key ? stashUntrustedChatText(readStructured(ensureGlobalVars(), key, restoreUntrustedChatText(pair[1]), op === 'getglobalvarindex')) : '';
        }
        if (op === 'setglobalvarindex' || op === 'setglobalvarkey') {
          const triple = splitThree();
          if (!triple) return '';
          const key = safeVarKey(restoreUntrustedChatText(triple[0]).slice(0, 80));
          if (key) {
            writeStructured(ensureGlobalVars(), key, restoreUntrustedChatText(triple[1]), restoreUntrustedChatText(triple[2]), op === 'setglobalvarindex', commitGlobalVar);
          }
          return '';
        }
        return full;
      };

      out += evalOp();
    }
    return out;
  };

  const splitTopLevelLogical = (expr: string, op: '||' | '&&'): string[] => {
    const parts: string[] = [];
    let cur = '';
    let depth = 0;
    let quote: string | null = null;
    for (let i = 0; i < expr.length; i += 1) {
      const ch = expr[i];
      if (quote) {
        cur += ch;
        if (ch === '\\' && i + 1 < expr.length) { cur += expr[i + 1]; i += 1; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
      if (ch === '(') { depth += 1; cur += ch; continue; }
      if (ch === ')') { depth = Math.max(0, depth - 1); cur += ch; continue; }
      if (depth === 0 && expr.slice(i, i + 2) === op) {
        parts.push(cur.trim());
        cur = '';
        i += 1;
        continue;
      }
      cur += ch;
    }
    if (cur.trim() || parts.length > 0) parts.push(cur.trim());
    return parts;
  };

  const resolveSt119ConditionValue = (rawCond: string, vars: Record<string, string> | undefined): boolean => {
    let cond = rawCond.trim();
    if (!cond) return false;
    // Strip redundant outer balanced parentheses e.g. `(.a == "x" && .b > 1)`
    while (cond.startsWith('(') && cond.endsWith(')')) {
      let depth = 0;
      let balanced = true;
      let quote: string | null = null;
      for (let i = 0; i < cond.length - 1; i += 1) {
        const ch = cond[i];
        if (quote) { if (ch === quote && cond[i - 1] !== '\\') quote = null; continue; }
        if (ch === '"' || ch === "'") { quote = ch; continue; }
        if (ch === '(') depth += 1;
        else if (ch === ')') { depth -= 1; if (depth === 0) { balanced = false; break; } }
      }
      if (!balanced) break;
      cond = cond.slice(1, -1).trim();
    }
    // Wave 65: 顶层 `||` / `&&` 短路拆分，支持字符串比较与数值比较混合的复合条件（如 `.role == "mage" && .hp > 50`）
    const orParts = splitTopLevelLogical(cond, '||');
    if (orParts.length > 1) return orParts.some((part) => resolveSt119ConditionValue(part, vars));
    const andParts = splitTopLevelLogical(cond, '&&');
    if (andParts.length > 1) return andParts.every((part) => resolveSt119ConditionValue(part, vars));
    if (cond.startsWith('!') && !cond.startsWith('!=')) {
      return !resolveSt119ConditionValue(cond.slice(1), vars);
    }
    // 若包含比较或逻辑运算符（如 `.hp > 50`、`{{getvar::hp}} >= 10`、`.state == ready`、`.status == ""`），先展开变量引用再安全求值
    if (/(?:>=|<=|==|!=|&&|\|\||[><])/.test(cond)) {
      const varRefRe = /(^|[\s(!&|=<>+-])([.$])((?!\d+(?=$|[\s)&|=<>!+\-*/%]))[a-zA-Z0-9_.\u4e00-\u9fff-]{1,120})/g;
      const lookupCondVar = (prefix: string, k: string): string => (
        prefix === '.'
          ? (vars ? resolveNestedVariablePath(vars, k, userName) : '')
          : (resolveNestedVariablePath(ensureGlobalVars(), k, userName) || (vars ? resolveNestedVariablePath(vars, k, userName) : ''))
      );
      const simpleEqMatch = !/[&|<>]/.test(cond) ? cond.match(/^([\s\S]*?)\s*(==|!=)\s*([\s\S]*)$/) : null;
      if (simpleEqMatch) {
        const stripQ = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, '$2');
        const resolveEqOperand = (side: string) => {
          const trimmed = side.trim();
          const quoted = /^(['"])(.*)\1$/.test(trimmed);
          if (quoted) return { value: stripQ(trimmed), quoted: true };
          const replaced = trimmed.replace(varRefRe, (_m, lead: string, prefix: string, k: string) => `${lead}${lookupCondVar(prefix, k)}`);
          return { value: replaced.trim(), quoted: false };
        };
        const left = resolveEqOperand(simpleEqMatch[1]);
        const right = resolveEqOperand(simpleEqMatch[3]);
        const bothNumeric = !left.quoted && !right.quoted && left.value !== '' && right.value !== ''
          && /^-?\d+(?:\.\d+)?$/.test(left.value) && /^-?\d+(?:\.\d+)?$/.test(right.value);
        const eq = bothNumeric ? Number(left.value) === Number(right.value) : left.value === right.value;
        return simpleEqMatch[2] === '==' ? eq : !eq;
      }
      let resolvedExpr = cond.replace(varRefRe, (_m, lead: string, prefix: string, k: string) => {
        const val = lookupCondVar(prefix, k);
        return `${lead}${val === '' ? '0' : val}`;
      }).trim();
      if (/^(?:>=|<=|[><])/.test(resolvedExpr)) resolvedExpr = `0 ${resolvedExpr}`;
      if (/(?:>=|<=|[><])$/.test(resolvedExpr)) resolvedExpr = `${resolvedExpr} 0`;
      if (/^[0-9.\s+\-*/%><=!&|()]+$/.test(resolvedExpr)) {
        return isTruthyCbs(evaluateSafeCbsExpression(resolvedExpr));
      }
      const eqMatch = resolvedExpr.match(/^([\s\S]*?)\s*(==|!=)\s*([\s\S]*)$/);
      if (eqMatch) {
        const stripQ = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, '$2');
        const eq = stripQ(eqMatch[1]) === stripQ(eqMatch[3]);
        return eqMatch[2] === '==' ? eq : !eq;
      }
    }
    let inverted = false;
    if (cond.startsWith('!')) {
      inverted = true;
      cond = cond.slice(1).trim();
    }
    if (cond.startsWith('.') && cond.length > 1) {
      const k = cond.slice(1);
      cond = vars ? resolveNestedVariablePath(vars, k, userName) : '';
    } else if (cond.startsWith('$') && cond.length > 1) {
      const k = cond.slice(1);
      const gvars = ensureGlobalVars();
      cond = resolveNestedVariablePath(gvars, k, userName) || (vars ? resolveNestedVariablePath(vars, k, userName) : '');
    } else {
      const bareLookup: Record<string, string | undefined> = {
        char: charName,
        user: userName,
        persona: context.persona,
        description: context.description,
        chardescription: context.description,
        personality: context.personality,
        charpersonality: context.personality,
        scenario: context.scenario,
        charscenario: context.scenario,
        charprompt: context.charPrompt,
        charinstruction: context.charInstruction,
        charjailbreak: context.charInstruction,
        chardepthprompt: context.charDepthPrompt,
        charcreatornotes: context.charCreatorNotes,
        charfirstmessage: context.charFirstMessage,
        charversion: context.charVersion,
        mesexamples: context.mesExamples,
        systemprompt: context.systemPrompt,
        input: context.input,
        lastmessage: context.lastMessage,
        lastusermessage: context.lastUserMessage,
        lastcharmessage: context.lastCharMessage,
        original: context.original,
        model: context.model,
        group: context.group?.filter(Boolean).join(', '),
        ismobile: context.isMobile !== undefined ? (context.isMobile ? 'true' : 'false') : undefined,
      };
      const lower = cond.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(bareLookup, lower)) {
        cond = bareLookup[lower] ?? '';
      }
    }
    const lowerVal = cond.trim().toLowerCase();
    const isFalsy = !lowerVal || lowerVal === 'false' || lowerVal === '0' || lowerVal === 'off' || lowerVal === 'null' || lowerVal === 'undefined' || lowerVal === 'nan';
    return inverted ? isFalsy : !isFalsy;
  };

  const findIfOpenTagEnd = (text: string, startIdx: number): number => {
    let i = startIdx + 2;
    let braceDepth = 1;
    while (i < text.length) {
      if (text[i] === '{' && text[i + 1] === '{') {
        braceDepth += 1;
        i += 2;
      } else if (text[i] === '}' && text[i + 1] === '}') {
        braceDepth -= 1;
        i += 2;
        if (braceDepth === 0) return i;
      } else {
        i += 1;
      }
    }
    return -1;
  };

  /**
   * 统一由外向内（outside-in）扫描与求值 `{{#if ...}}`（RisuAI CBS）与 `{{if ...}}`（ST 1.19 Macro Engine 2.0），
   * 同步按从左到右源码顺序执行变量读写宏，彻底消除：
   * - 空条件 `{{if }}` 不匹配；
   * - 嵌套 `{{if}}` 内层条件先于外层 `{{setvar}}` 求值或死锁；
   * - `{{#if}}` 与 `{{if}}` 混排错配 `{{/if}}`；
   * - 未闭合 `{{if}}` 导致后续全部宏失效。
   */
  const deepConditionSlots: string[] = [];
  const conditionOpen = '\\{\\{(#if(?:_pure)?|if)(?:::|(?=[\\s}]))';
  const conditionOpenTestRe = new RegExp(conditionOpen, 'i');
  const evaluateMacroSegment = (text: string, vars: Record<string, string> | undefined, depth = 0): string => {
    if (!text) return '';
    if (depth > 12) return `\uE00AYCY_DEPTH${deepConditionSlots.push(text) - 1}\uE00B`;

    if (!conditionOpenTestRe.test(text)) {
      return expandRisuConditionals(applyVarOps(text, vars, true));
    }
    const openTagRe = new RegExp(conditionOpen, 'gi');

    let out = '';
    let cursor = 0;

    while (cursor < text.length) {
      openTagRe.lastIndex = cursor;
      let openMatch: RegExpExecArray | null = null;
      while ((openMatch = openTagRe.exec(text)) !== null) {
        if (openMatch[1]) break;
      }
      if (!openMatch) {
        out += expandRisuConditionals(applyVarOps(text.slice(cursor), vars, true));
        break;
      }

      const openStart = openMatch.index;
      if (openStart > cursor) {
        out += expandRisuConditionals(applyVarOps(text.slice(cursor, openStart), vars, true));
      }

      const headerEnd = findIfOpenTagEnd(text, openStart);
      if (headerEnd < 0) {
        // 未闭合开标签，保留字面文本并继续处理后续内容
        out += text.slice(openStart, openStart + openMatch[0].length);
        cursor = openStart + openMatch[0].length;
        continue;
      }

      const isRisuIf = openMatch[1].startsWith('#');
      // Wave 59: 在平衡嵌套深度下定位匹配的 `{{/if}}`、全部顶层 `{{elseif ...}}`/`{{elif ...}}`/`{{else if ...}}` 与 `{{else}}`/`{{:else}}`
      const branchTokRe = new RegExp(
        `${conditionOpen}|\\{\\{/if\\}\\}|\\{\\{:?else\\}\\}|(\\{\\{:?(?:else\\s+if|elseif|elif)(?:::|\\s+))`,
        'gi',
      );
      branchTokRe.lastIndex = headerEnd;
      let nestedDepth = 1;
      interface IfBranch {
        condRaw: string | null;
        bodyStart: number;
        bodyEnd: number;
      }
      const branches: IfBranch[] = [
        { condRaw: text.slice(openStart + openMatch[0].length, headerEnd - 2), bodyStart: headerEnd, bodyEnd: -1 },
      ];
      let hasElse = false;
      let closeStart = -1;
      let closeEnd = -1;
      let tok: RegExpExecArray | null;
      while ((tok = branchTokRe.exec(text)) !== null) {
        if (tok[1]) {
          const innerHeaderEnd = findIfOpenTagEnd(text, tok.index);
          nestedDepth += 1;
          if (innerHeaderEnd > tok.index) branchTokRe.lastIndex = innerHeaderEnd;
        } else if (/^\{\{\/if\}\}$/i.test(tok[0])) {
          nestedDepth -= 1;
          if (nestedDepth === 0) {
            closeStart = tok.index;
            closeEnd = tok.index + tok[0].length;
            branches[branches.length - 1].bodyEnd = closeStart;
            break;
          }
        } else if (nestedDepth === 1 && !hasElse) {
          if (tok[2]) {
            const isRisuBranch = tok[2].startsWith('{{:');
            if (isRisuIf ? isRisuBranch : !isRisuBranch) {
              const branchHeaderEnd = findIfOpenTagEnd(text, tok.index);
              if (branchHeaderEnd > tok.index) {
                branches[branches.length - 1].bodyEnd = tok.index;
                branches.push({
                  condRaw: text.slice(tok.index + tok[2].length, branchHeaderEnd - 2),
                  bodyStart: branchHeaderEnd,
                  bodyEnd: -1,
                });
                branchTokRe.lastIndex = branchHeaderEnd;
              }
            }
          } else {
            const isRisuElse = /^\{\{:else\}\}$/i.test(tok[0]);
            if (isRisuIf ? isRisuElse : !isRisuElse) {
              branches[branches.length - 1].bodyEnd = tok.index;
              branches.push({
                condRaw: null,
                bodyStart: tok.index + tok[0].length,
                bodyEnd: -1,
              });
              hasElse = true;
            }
          }
        }
      }

      if (closeStart < 0) {
        // 未闭合的 if 块：原样保留开标签，避免屏蔽其后的所有变量/宏
        out += text.slice(openStart, headerEnd);
        cursor = headerEnd;
        continue;
      }

      let chosenRaw = '';
      for (const branch of branches) {
        if (branch.condRaw === null) {
          chosenRaw = text.slice(branch.bodyStart, branch.bodyEnd);
          break;
        }
        // 仅对条件表达式做只读变量、内联工具宏（{{roll}}/{{pick}}/{{upper}} 等）与 CBS 表达式求值（不执行副作用写入）
        const evalCondStr = expandRisuConditionals(expandInlineUtilMacros(applyVarOps(branch.condRaw, vars, false))).trim();
        const truthy = isRisuIf
          ? (evalCondStr && /^[0-9.\s+\-*/%><=!&|()]+$/.test(evalCondStr)
              ? isTruthyCbs(evaluateSafeCbsExpression(evalCondStr))
              : isTruthyCbs(evalCondStr))
          : resolveSt119ConditionValue(evalCondStr, vars);
        if (truthy) {
          chosenRaw = text.slice(branch.bodyStart, branch.bodyEnd);
          break;
        }
      }
      const evaluatedChosen = evaluateMacroSegment(chosenRaw, vars, depth + 1);
      const dedentScopedBlock = (rawBlock: string): string => {
        if (!rawBlock.includes('\n')) return rawBlock;
        const stripped = rawBlock.replace(/^\r?\n/, '').replace(/\r?\n[ \t]*$/, '');
        const lines = stripped.split('\n');
        const indents = lines
          .filter((l) => l.trim().length > 0)
          .map((l) => (l.match(/^[ \t]*/) || [''])[0].length);
        const minIndent = indents.length > 0 ? Math.min(...indents) : 0;
        return minIndent > 0
          ? lines.map((l) => l.slice(minIndent)).join('\n')
          : stripped;
      };
      out += isRisuIf ? evaluatedChosen : dedentScopedBlock(evaluatedChosen);
      cursor = closeEnd;
    }

    return out;
  };

  // 7.2 随机选项 / 确定性抽选 / 掷骰 / 文本工具宏（支持多层由内而外嵌套，供变量写入与正文共用）
  const splitChoices = (raw: string, useDoubleColon: boolean): string[] => {
    if (useDoubleColon || raw.includes('::')) {
      return raw.split('::').map((item) => item.trim()).filter(Boolean);
    }
    const items: string[] = [];
    let cur = '';
    for (let i = 0; i < raw.length; i += 1) {
      if (raw[i] === '\\' && raw[i + 1] === ',') {
        cur += ',';
        i += 1;
        continue;
      }
      if (raw[i] === ',') {
        if (cur.trim()) items.push(cur.trim());
        cur = '';
        continue;
      }
      cur += raw[i];
    }
    if (cur.trim()) items.push(cur.trim());
    return items;
  };
  let pickOccurrence = 0;
  function expandInlineUtilMacros(input: string): string {
    let out = input;
    for (let utilPass = 0; utilPass < 3; utilPass += 1) {
      const prevUtil = out;
      out = out.replace(
        /\{\{random(::|:)([^{}]+)\}\}/gi,
        (_, sep: string, choicesRaw: string) => {
          const choices = splitChoices(choicesRaw, sep === '::');
          if (choices.length === 0) return '';
          const chosen = choices[Math.floor(Math.random() * choices.length)];
          return chosen || '';
        },
      );
      out = out.replace(
        /\{\{pick(::|:)([^{}]+)\}\}/gi,
        (_, sep: string, choicesRaw: string) => {
          const choices = splitChoices(choicesRaw, sep === '::');
          if (choices.length === 0) return '';
          const seedStr = `${context.pickSeed ?? `${charName}::${userName}`}::${pickOccurrence++}::${choicesRaw}`;
          const idx = fnv1aHash32(seedStr) % choices.length;
          return choices[idx] || '';
        },
      );
      out = out.replace(/\{\{roll(?:::|:)([^{}]+)\}\}/gi, (full, expr: string) => {
        const rolled = evaluateTavernDiceRoll(expr);
        return rolled ? String(rolled.total) : full;
      });
      const transformShielded = (raw: string, fn: (plain: string) => string): string => {
        const plain = restoreUntrustedChatText(raw);
        const transformed = fn(plain);
        return transformed.includes('{{') ? stashUntrustedChatText(transformed) : transformed;
      };
      const formatNumResult = (n: number): string => (
        Number.isFinite(n) ? (Number.isInteger(n) ? String(n) : String(Math.round(n * 10000) / 10000)) : '0'
      );
      out = out.replace(/\{\{reverse(?:::|:)([^{}]{1,500})\}\}/gi, (_m, rawStr: string) => (
        transformShielded(rawStr, (plain) => [...plain].reverse().join(''))
      ));
      out = out.replace(/\{\{upper(?:::|:)([^{}]{1,2000})\}\}/gi, (_m, rawStr: string) => (
        transformShielded(rawStr, (plain) => plain.toUpperCase())
      ));
      out = out.replace(/\{\{lower(?:::|:)([^{}]{1,2000})\}\}/gi, (_m, rawStr: string) => (
        transformShielded(rawStr, (plain) => plain.toLowerCase())
      ));
      out = out.replace(/\{\{trim(?:::|:)([^{}]{1,2000})\}\}/gi, (_m, rawStr: string) => (
        transformShielded(rawStr, (plain) => plain.trim())
      ));
      out = out.replace(/\{\{replace::([^{}]{1,2000})::([^{}]{1,200})::([^{}]{0,500})\}\}/gi, (_m, srcStr: string, findStr: string, repStr: string) => {
        const plainFind = restoreUntrustedChatText(findStr);
        const plainRep = restoreUntrustedChatText(repStr);
        return transformShielded(srcStr, (plain) => (plainFind ? plain.split(plainFind).join(plainRep) : plain));
      });
      out = out.replace(/\{\{(?:len|length)(?:::|:)([^{}]{0,4000})\}\}/gi, (_m, rawStr: string) => (
        String([...restoreUntrustedChatText(rawStr)].length)
      ));
      out = out.replace(/\{\{slice::([^{}]{0,4000}?)::(-?\d+)(?:::(-?\d+))?\}\}/gi, (_m, srcStr: string, startStr: string, endStr?: string) => (
        transformShielded(srcStr, (plain) => {
          const chars = [...plain];
          const s = Number(startStr);
          const e = endStr !== undefined ? Number(endStr) : undefined;
          return chars.slice(s, e).join('');
        })
      ));
      out = out.replace(/\{\{split::([^{}]{0,4000}?)(?:::([^{}]{0,60}))?\}\}/gi, (_m, srcStr: string, sepRaw?: string) => (
        transformShielded(srcStr, (plain) => {
          const sep = sepRaw !== undefined ? restoreUntrustedChatText(sepRaw) : ',';
          const parts = sep === '' ? [...plain] : plain.split(sep).map((s) => s.trim());
          return JSON.stringify(parts);
        })
      ));
      out = out.replace(/\{\{join::([^{}]{0,4000}?)(?:::([^{}]{0,60}))?\}\}/gi, (_m, srcStr: string, sepRaw?: string) => (
        transformShielded(srcStr, (plain) => {
          const sep = sepRaw !== undefined ? restoreUntrustedChatText(sepRaw) : ', ';
          try {
            const parsed = JSON.parse(plain);
            if (Array.isArray(parsed)) return parsed.map((x) => (x == null ? '' : String(x))).join(sep);
          } catch {}
          return plain.split(',').map((s) => s.trim()).filter(Boolean).join(sep);
        })
      ));
      out = out.replace(/\{\{calc(?:::|:)([^{}]{1,300})\}\}/gi, (_m, expr: string) => (
        evaluateSafeCbsExpression(restoreUntrustedChatText(expr))
      ));
      out = out.replace(/\{\{(add|sub|mul|div|min|max)::([^{}]{1,300})\}\}/gi, (_m, opRaw: string, argsRaw: string) => {
        const op = opRaw.toLowerCase();
        const nums = restoreUntrustedChatText(argsRaw)
          .split('::')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n));
        if (nums.length === 0) return '0';
        if (op === 'add') return formatNumResult(nums.reduce((a, b) => a + b, 0));
        if (op === 'sub') return formatNumResult(nums.slice(1).reduce((a, b) => a - b, nums[0]));
        if (op === 'mul') return formatNumResult(nums.reduce((a, b) => a * b, 1));
        if (op === 'div') return formatNumResult(nums.slice(1).reduce((a, b) => (b === 0 ? 0 : a / b), nums[0]));
        if (op === 'min') return formatNumResult(Math.min(...nums));
        return formatNumResult(Math.max(...nums));
      });
      out = out.replace(/\{\{(round|floor|ceil)(?:::|:)([^{}]{1,80})\}\}/gi, (_m, opRaw: string, numRaw: string) => {
        const n = Number(restoreUntrustedChatText(numRaw).trim());
        if (!Number.isFinite(n)) return '0';
        const op = opRaw.toLowerCase();
        if (op === 'floor') return String(Math.floor(n));
        if (op === 'ceil') return String(Math.ceil(n));
        return String(Math.round(n));
      });
      if (out === prevUtil || !out.includes('{{')) break;
    }
    return out;
  }

  // Macros 2.0 递归由内而外求值（有界最多 3 轮，支持 {{getvar::{{getvar::k}}}}、{{setvar::{{char}}_hp::{{? 10+5}}}} 等嵌套宏）
  for (let macroPass = 0; macroPass < 3; macroPass += 1) {
    const nextEval = evaluateMacroSegment(result, context.variables, 0);
    if (nextEval === result) break;
    result = nextEval;
    if (!result.includes('{{')) break;
  }
  if (globalVarsDirty && globalVarsCache && !context.globalVariables) {
    saveGlobalTavernVariables(globalVarsCache);
  }

  result = expandInlineUtilMacros(result);
  // Wave 59: 支持动态嵌套参数的 {{outlet::{{getvar::slot}}}} / {{datetimeformat::{{getvar::fmt}}}} / {{hasExtension::...}}
  if (result.includes('{{')) {
    const afterDyn = expandDynamicParamMacros(result);
    if (afterDyn !== result) {
      result = afterDyn;
      if (result.includes('{{')) {
        result = result.replace(/\{\{char\}\}/gi, () => charName);
        result = result.replace(/\{\{user\}\}/gi, () => userName);
        result = expandInlineUtilMacros(evaluateMacroSegment(result, context.variables, 0));
        if (globalVarsDirty && globalVarsCache && !context.globalVariables) {
          saveGlobalTavernVariables(globalVarsCache);
          globalVarsDirty = false;
        }
      }
    }
  }

  // 7.6 .charx V3 内嵌图片/资产宏 {{img::name}} & {{asset::name}}
  if (context.v3Assets) {
    const assets = context.v3Assets;
    result = result.replace(/\{\{(?:img|asset)::([^}]{1,120})\}\}/gi, (_m, rawName: string) => {
      const key = rawName.trim();
      const ownHit = Object.prototype.hasOwnProperty.call(assets, key) && typeof assets[key] === 'string'
        ? assets[key]
        : undefined;
      const hit = ownHit
        || Object.entries(assets).find(([k, v]) => typeof v === 'string' && k.toLowerCase() === key.toLowerCase())?.[1];
      return hit ? `![${key}](${hit})` : '';
    });
  }

  // 8. 空白排版宏（支持 {{newline::N}} / {{space::N}} / 作用域 {{trim}}...{{/trim}} / 独立 {{trim}}）
  result = result.replace(/\{\{newline(?:::(\d{1,2}))?\}\}/gi, (_m, n?: string) => '\n'.repeat(Math.min(10, Math.max(1, Number(n) || 1))));
  result = result.replace(/\{\{space(?:::(\d{1,2}))?\}\}/gi, (_m, n?: string) => ' '.repeat(Math.min(20, Math.max(1, Number(n) || 1))));
  result = result.replace(/\{\{trim\}\}((?:(?!\{\{trim\}\})[\s\S])*?)\{\{\/trim\}\}/gi, (_m, inner: string) => inner.trim());
  result = result.replace(/[ \t\r\n]*\{\{trim\}\}[ \t\r\n]*/gi, '');

  if (result.includes('{{')) {
    result = expandDynamicParamMacros(result);
  }

  return restoreEscapedMacros(
    restoreUntrustedChatText(result).replace(/\uE00AYCY_DEPTH(\d+)\uE00B/g, (_, i) => deepConditionSlots[Number(i)] ?? ''),
  ).slice(0, 100_000);
};

export type TavernMacroCategory =
  | 'names'
  | 'character'
  | 'chat'
  | 'variables'
  | 'random'
  | 'time'
  | 'logic'
  | 'format';

export interface TavernMacroCatalogEntry {
  id: string;
  category: TavernMacroCategory;
  syntax: string;
  insertText: string;
  label: string;
  description: string;
  sampleExpr: string;
}

export const TAVERN_MACRO_CATEGORY_LABELS: Record<TavernMacroCategory, string> = {
  names: '姓名与身份',
  character: '角色卡与人设',
  chat: '对话与楼层',
  variables: '变量读写',
  random: '随机与掷骰',
  time: '日期与时间',
  logic: '条件与算术',
  format: '排版与插槽',
};

/**
 * ST 1.19 `MacroBrowser.js` 可视化宏指令目录（供实时沙盒浏览器检索与一键插入）。
 */
export const TAVERN_MACRO_CATALOG: readonly TavernMacroCatalogEntry[] = [
  { id: 'char', category: 'names', syntax: '{{char}}', insertText: '{{char}}', label: '角色名称', description: '当前角色卡的昵称或角色名', sampleExpr: '{{char}}' },
  { id: 'original_char', category: 'names', syntax: '{{original_char}}', insertText: '{{original_char}}', label: '角色原名', description: '角色卡未覆写昵称时的原始名称', sampleExpr: '{{original_char}}' },
  { id: 'user', category: 'names', syntax: '{{user}}', insertText: '{{user}}', label: '玩家名称', description: '当前玩家的称呼/姓名', sampleExpr: '{{user}}' },
  { id: 'group', category: 'names', syntax: '{{group}}', insertText: '{{group}}', label: '群聊成员列表', description: '当前群聊场景内全部参与角色名', sampleExpr: '{{group}}' },
  { id: 'persona', category: 'character', syntax: '{{persona}}', insertText: '{{persona}}', label: '玩家人设', description: '当前生效的玩家人设简介', sampleExpr: '{{persona}}' },
  { id: 'description', category: 'character', syntax: '{{description}}', insertText: '{{description}}', label: '角色设定', description: '角色卡的 Description 描述段', sampleExpr: '{{description}}' },
  { id: 'personality', category: 'character', syntax: '{{personality}}', insertText: '{{personality}}', label: '角色性格', description: '角色卡的 Personality 性格摘要', sampleExpr: '{{personality}}' },
  { id: 'scenario', category: 'character', syntax: '{{scenario}}', insertText: '{{scenario}}', label: '当前场景', description: '角色卡的 Scenario 剧情背景', sampleExpr: '{{scenario}}' },
  { id: 'charPrompt', category: 'character', syntax: '{{charPrompt}}', insertText: '{{charPrompt}}', label: '卡内系统指令', description: '角色卡自带的 System Prompt', sampleExpr: '{{charPrompt}}' },
  { id: 'lastMessage', category: 'chat', syntax: '{{lastMessage}}', insertText: '{{lastMessage}}', label: '最新一条消息', description: '对话中最后一条消息正文', sampleExpr: '{{lastMessage}}' },
  { id: 'lastUserMessage', category: 'chat', syntax: '{{lastUserMessage}}', insertText: '{{lastUserMessage}}', label: '最新玩家发言', description: '玩家最后发送的一条消息正文', sampleExpr: '{{lastUserMessage}}' },
  { id: 'lastCharMessage', category: 'chat', syntax: '{{lastCharMessage}}', insertText: '{{lastCharMessage}}', label: '最新角色回复', description: '角色最后输出的一条回复正文', sampleExpr: '{{lastCharMessage}}' },
  { id: 'lastMessageId', category: 'chat', syntax: '{{lastMessageId}}', insertText: '{{lastMessageId}}', label: '最新楼层号', description: '当前会话最后一条消息索引（0 起）', sampleExpr: '{{lastMessageId}}' },
  { id: 'idle_duration', category: 'chat', syntax: '{{idle_duration}}', insertText: '{{idle_duration}}', label: '距上次发言时长', description: '距上一条消息经过的自然语言时长', sampleExpr: '{{idle_duration}}' },
  { id: 'getvar', category: 'variables', syntax: '{{getvar::键名}}', insertText: '{{getvar::}}', label: '读取会话变量', description: '读取当前对话分支内的局部变量值', sampleExpr: '{{getvar::mood}}' },
  { id: 'var_short', category: 'variables', syntax: '{{.键名}} / {{$全局键}}', insertText: '{{.}}', label: 'Macros 2.0 变量简写', description: '点号读取会话局部变量，美元符读取跨角色全局变量', sampleExpr: '{{setvar::hero::林}}角色：{{.hero}}' },
  { id: 'setvar_block', category: 'variables', syntax: '{{setvar::键名}}多行值{{/setvar}}', insertText: '{{setvar::note}}\n内容\n{{/setvar}}', label: '块级多行变量赋值', description: '支持多行模板赋值；加 # 前缀（{{#setvar::k}}）可保留首尾空白', sampleExpr: '{{setvar::tag}}  夜雨微凉  {{/setvar}}[{{.tag}}]' },
  { id: 'setvar', category: 'variables', syntax: '{{setvar::键名::值}}', insertText: '{{setvar::key::value}}', label: '设置会话变量', description: '写入会话局部变量（返回空串）', sampleExpr: '{{setvar::demo::ok}}{{getvar::demo}}' },
  { id: 'addvar', category: 'variables', syntax: '{{addvar::键名::增量}}', insertText: '{{addvar::score::1}}', label: '变量数值增减', description: '对数值型会话变量执行加减运算', sampleExpr: '{{setvar::hp::10}}{{addvar::hp::5}}{{getvar::hp}}' },
  { id: 'getglobalvar', category: 'variables', syntax: '{{getglobalvar::键名}}', insertText: '{{getglobalvar::}}', label: '读取全局变量', description: '跨角色卡共享的全局变量', sampleExpr: '{{getglobalvar::world_era}}' },
  { id: 'hasvar', category: 'variables', syntax: '{{hasvar::键名}}', insertText: '{{hasvar::}}', label: '变量是否存在', description: '判断局部变量是否已定义（true/false）', sampleExpr: '{{hasvar::mood}}' },
  { id: 'random', category: 'random', syntax: '{{random::A::B::C}}', insertText: '{{random::选项1::选项2}}', label: '随机抽取', description: '每次求值从候选列表中随机选一项', sampleExpr: '{{random::微雨::晴空::雾夜}}' },
  { id: 'pick', category: 'random', syntax: '{{pick::A::B::C}}', insertText: '{{pick::选项1::选项2}}', label: '稳定随机抽取', description: '按会话种子稳定抽选同一候选项', sampleExpr: '{{pick::红茶::咖啡::气泡水}}' },
  { id: 'roll', category: 'random', syntax: '{{roll::1d20+3}}', insertText: '{{roll::1d20}}', label: '跑团掷骰', description: '支持 NdM±K 标准跑团骰子表达式', sampleExpr: '{{roll::2d6+2}}' },
  { id: 'time', category: 'time', syntax: '{{time}}', insertText: '{{time}}', label: '当前时间', description: '本地当前时分（如 14:30）', sampleExpr: '{{time}}' },
  { id: 'date', category: 'time', syntax: '{{date}}', insertText: '{{date}}', label: '当前日期', description: '本地当前日期', sampleExpr: '{{date}}' },
  { id: 'weekday', category: 'time', syntax: '{{weekday}}', insertText: '{{weekday}}', label: '星期几', description: '本地当前星期名称', sampleExpr: '{{weekday}}' },
  { id: 'isodate', category: 'time', syntax: '{{isodate}}', insertText: '{{isodate}}', label: 'ISO 日期', description: 'YYYY-MM-DD 标准日期', sampleExpr: '{{isodate}}' },
  { id: 'isotime', category: 'time', syntax: '{{isotime}}', insertText: '{{isotime}}', label: 'ISO 时间', description: 'HH:mm 标准 24 小时时间', sampleExpr: '{{isotime}}' },
  { id: 'math', category: 'logic', syntax: '{{? 表达式}}', insertText: '{{? 1 + 2}}', label: '安全算术求值', description: '支持加减乘除括号与嵌套宏计算', sampleExpr: '{{? (12 + 8) * 2}}' },
  { id: 'if', category: 'logic', syntax: '{{if 条件}}真{{else}}假{{/if}}', insertText: '{{if {{getvar::flag}} == 1}}已开启{{else}}未开启{{/if}}', label: '条件分支', description: 'Macros 2.0 块级条件渲染（支持 == != > < >= <=）', sampleExpr: '{{if 5 > 3}}条件成立{{else}}不成立{{/if}}' },
  { id: 'outlet', category: 'format', syntax: '{{outlet::插槽名}}', insertText: '{{outlet::}}', label: '世界书 Outlet 插槽', description: '将指定 Outlet 名的世界书条目精准嵌入此处', sampleExpr: '{{outlet::rules}}' },
  { id: 'img', category: 'format', syntax: '{{img::资产名}}', insertText: '{{img::}}', label: 'V3 内嵌图片', description: '展开 .charx V3 卡内嵌图片资产为 Markdown', sampleExpr: '{{img::bg}}' },
  { id: 'newline', category: 'format', syntax: '{{newline::2}}', insertText: '{{newline}}', label: '插入换行', description: '插入 1~10 个换行符', sampleExpr: '第一行{{newline}}第二行' },
  { id: 'trim', category: 'format', syntax: '{{trim}}文本{{/trim}}', insertText: '{{trim}}', label: '裁剪多余空白', description: '去除块内或相邻两侧多余空白与换行（也支持 {{trim::文本}}）', sampleExpr: '{{trim}}  紧凑文本  {{/trim}}' },
  { id: 'str_transform', category: 'format', syntax: '{{upper::文本}} / {{lower::文本}} / {{replace::原文::旧::新}}', insertText: '{{upper::}}', label: '大小写与文本替换', description: 'Macros 2.0 内联字符串大小写转换、反转与字面替换', sampleExpr: '{{upper::hello}} / {{replace::abc::b::Z}}' },
  { id: 'comment', category: 'format', syntax: '{{// 注释内容}}', insertText: '{{// 备注}}', label: '隐藏注释', description: '仅作者可见，发送模型前自动剥离', sampleExpr: '可见正文{{// 这段不会发给模型}}' },
  { id: 'api', category: 'chat', syntax: '{{api}}', insertText: '{{api}}', label: '当前 API 协议', description: 'ST 1.20 返回当前生效的 API 协议渠道名（如 OpenAI / Anthropic / Gemini）', sampleExpr: '{{api}}' },
  { id: 'isGroup', category: 'chat', syntax: '{{isGroup}}', insertText: '{{isGroup}}', label: '是否群聊模式', description: 'ST 1.20 当前是否为多人剧场群聊（true / false）', sampleExpr: '{{isGroup}}' },
  { id: 'charTags', category: 'character', syntax: '{{charTags}}', insertText: '{{charTags}}', label: '角色卡标签', description: 'ST 1.20 当前角色卡的全部标签列表（逗号分隔）', sampleExpr: '{{charTags}}' },
  { id: 'mesId', category: 'chat', syntax: '{{mesId}}', insertText: '{{mesId}}', label: '最新消息 ID', description: 'ST 1.20 最新一条消息的楼层索引（{{lastMessageId}} 别名）', sampleExpr: '{{mesId}}' },
  { id: 'lastReasoning', category: 'chat', syntax: '{{lastReasoning}}', insertText: '{{lastReasoning}}', label: '最新思维链', description: 'ST 1.20 读取最新一条 AI 回复的思考过程正文', sampleExpr: '{{lastReasoning}}' },
  { id: 'lastUserMessageId', category: 'chat', syntax: '{{lastUserMessageId}}', insertText: '{{lastUserMessageId}}', label: '最新用户楼层号', description: 'ST 1.20 最新一条玩家消息的楼层索引（0 起）', sampleExpr: '{{lastUserMessageId}}' },
  { id: 'lastCharMessageId', category: 'chat', syntax: '{{lastCharMessageId}}', insertText: '{{lastCharMessageId}}', label: '最新角色楼层号', description: 'ST 1.20 最新一条角色回复的楼层索引（0 起）', sampleExpr: '{{lastCharMessageId}}' },
  { id: 'loreBefore', category: 'chat', syntax: '{{loreBefore}}', insertText: '{{loreBefore}}', label: '角色前世界书', description: 'ST Macros 2.0 角色定义前激活的世界书内容（wiBefore 别名）', sampleExpr: '{{loreBefore}}' },
  { id: 'loreAfter', category: 'chat', syntax: '{{loreAfter}}', insertText: '{{loreAfter}}', label: '角色后世界书', description: 'ST Macros 2.0 角色定义后激活的世界书内容（wiAfter 别名）', sampleExpr: '{{loreAfter}}' },
  { id: 'personaDescription', category: 'character', syntax: '{{personaDescription}}', insertText: '{{personaDescription}}', label: '玩家人设详情', description: 'ST Macros 2.0 玩家人设完整描述（persona 别名）', sampleExpr: '{{personaDescription}}' },
  { id: 'epoch', category: 'time', syntax: '{{epoch}}', insertText: '{{epoch}}', label: 'Unix 时间戳', description: 'ST Macros 2.0 当前秒级 Unix 时间戳（受设备时间开关控制）', sampleExpr: '{{epoch}}' },
  { id: 'chatStartDate', category: 'time', syntax: '{{chatStartDate}}', insertText: '{{chatStartDate}}', label: '会话开始日期', description: 'ST Macros 2.0 当前对话首条消息的日期（YYYY-MM-DD）', sampleExpr: '{{chatStartDate}}' },
  { id: 'chatStartTime', category: 'time', syntax: '{{chatStartTime}}', insertText: '{{chatStartTime}}', label: '会话开始时间', description: 'ST Macros 2.0 当前对话首条消息的时间（HH:mm）', sampleExpr: '{{chatStartTime}}' },
  { id: 'lastMessageDate', category: 'time', syntax: '{{lastMessageDate}}', insertText: '{{lastMessageDate}}', label: '末条消息日期', description: 'ST Macros 2.0 最近一条消息的日期（YYYY-MM-DD）', sampleExpr: '{{lastMessageDate}}' },
  { id: 'lastMessageTime', category: 'time', syntax: '{{lastMessageTime}}', insertText: '{{lastMessageTime}}', label: '末条消息时间', description: 'ST Macros 2.0 最近一条消息的时间（HH:mm）', sampleExpr: '{{lastMessageTime}}' },
];
