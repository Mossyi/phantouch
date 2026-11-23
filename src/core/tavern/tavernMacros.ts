import { evaluateTavernDiceRoll } from './tavernSlashCommands';
import {
  loadGlobalTavernVariables,
  resolveNestedVariablePath,
  saveGlobalTavernVariables,
} from './tavernVariables';

export interface TavernMacroContext {
  char?: string;
  user?: string;
  date?: Date;
  persona?: string;
  description?: string;
  personality?: string;
  scenario?: string;
  charPrompt?: string;
  charInstruction?: string;
  charDepthPrompt?: string;
  charCreatorNotes?: string;
  charFirstMessage?: string;
  charVersion?: string;
  mesExamples?: string;
  systemPrompt?: string;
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
  lastMessageId?: number;
  currentSwipeId?: number;
  lastSwipeId?: number;
  /** ST 1.19 `{{banned}}`：预设/会话禁词列表 */
  bannedWords?: string[];
  group?: string[];
  groupNotMuted?: string[];
  model?: string;
  isMobile?: boolean;
  /** 确定性随机种子（用于 ST 1.19 `{{pick::...}}` 保持 Prompt Cache 稳定） */
  pickSeed?: string;
  /** 世界书 `position === 'outlet'` 输出槽位映射（供 `{{outlet::name}}` 渲染） */
  outlets?: Record<string, string>;
  variables?: Record<string, string>;
  globalVariables?: Record<string, string>;
  original?: string;
  v3Assets?: Record<string, string>;
  onVariableChange?: (key: string, value: string | null) => void;
  onGlobalVariableChange?: (key: string, value: string | null) => void;
}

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
  return pattern.slice(0, 120).replace(/YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D|HH|H|hh|h|mm|m|ss|s|A|a/g, (tok) => tokens[tok] ?? tok);
};

const formatTimeDiffSt = (rawA: string, rawB: string): string => {
  const parseTs = (s: string): number => {
    const trimmed = s.trim();
    if (/^\d{10,13}$/.test(trimmed)) {
      const n = Number(trimmed);
      return trimmed.length === 10 ? n * 1000 : n;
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
export const expandTavernMacros = (
  template: unknown,
  context: TavernMacroContext = {},
): string => {
  if (typeof template !== 'string' || !template) return '';

  const charName = (context.char || '').trim() || 'AI';
  const userName = (context.user || '').trim() || '旅人';
  const now = context.date instanceof Date && !isNaN(context.date.getTime()) ? context.date : new Date();

  const timeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const isoTimeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  const dateStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const weekdayStr = WEEKDAY_NAMES_ZH[now.getDay()] || '星期日';

  let result = template;

  // 0. 注释与空操作宏直接剥离：{{//}}多行注释{{///}} / {{// ...}} / {{comment:...}} / {{noop}}
  result = result.replace(/\{\{\/\/\}\}[\s\S]*?\{\{\/\/\/\}\}/gi, '');
  result = result.replace(/\{\{(?:\/\/|comment:)[\s\S]*?\}\}/gi, '');
  result = result.replace(/\{\{noop\}\}/gi, '');

  // 1. 随机选项宏：{{random::a::b::c}} 或 {{random:a,b,c}}
  result = result.replace(
    /\{\{random(?:::|:)([^}]+)\}\}/gi,
    (_, choicesRaw: string) => {
      const choices = choicesRaw
        .split(/::|,/)
        .map((item) => item.trim())
        .filter(Boolean);
      if (choices.length === 0) return '';
      const chosen = choices[Math.floor(Math.random() * choices.length)];
      return chosen || '';
    },
  );

  // 1.5 确定性种子抽选宏（ST 1.19 `{{pick::a::b::c}}`，保持 Prompt Cache 命中稳定）
  let pickOccurrence = 0;
  result = result.replace(
    /\{\{pick(?:::|:)([^}]+)\}\}/gi,
    (_, choicesRaw: string) => {
      const choices = choicesRaw
        .split(/::|,/)
        .map((item) => item.trim())
        .filter(Boolean);
      if (choices.length === 0) return '';
      const seedStr = `${context.pickSeed ?? `${charName}::${userName}`}::${pickOccurrence++}::${choicesRaw}`;
      const idx = fnv1aHash32(seedStr) % choices.length;
      return choices[idx] || '';
    },
  );

  // 2. 掷骰宏：{{roll:1d20}} / {{roll::2d6+3}}
  result = result.replace(/\{\{roll(?:::|:)([^}]+)\}\}/gi, (full, expr: string) => {
    const rolled = evaluateTavernDiceRoll(expr);
    return rolled ? String(rolled.total) : full;
  });

  // 3. 基础角色、时间、群聊与环境宏（先于变量赋值与条件判断展开，确保 {{setvar::x::{{char}}}} 等嵌套可用）
  result = result.replace(/\{\{char\}\}/gi, () => charName);
  result = result.replace(/<(?:char|bot)>/gi, () => charName);
  result = result.replace(/\{\{user\}\}/gi, () => userName);
  result = result.replace(/<user>/gi, () => userName);
  result = result.replace(/\{\{time::UTC([+-]\d{1,2})\}\}/gi, (_m, rawOffset: string) => {
    const offset = Number.parseInt(rawOffset, 10);
    if (!Number.isFinite(offset) || offset < -12 || offset > 14) return timeStr;
    const shifted = new Date(now.getTime() + offset * 3_600_000);
    return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
  });
  result = result.replace(/\{\{time\}\}/gi, timeStr);
  result = result.replace(/\{\{isotime\}\}/gi, isoTimeStr);
  result = result.replace(/\{\{(?:date|isodate)\}\}/gi, dateStr);
  result = result.replace(/\{\{weekday\}\}/gi, weekdayStr);
  result = result.replace(/\{\{datetimeformat::([^}]{1,120})\}\}/gi, (_m, fmt: string) => formatDateTimeSt(now, fmt));
  result = result.replace(/\{\{timeDiff::((?:(?!::)[^{}]){1,80})::([^{}]{1,80})\}\}/gi, (_m, a: string, b: string) => formatTimeDiffSt(a, b));
  result = result.replace(/\{\{(?:idle_duration|idleDuration)\}\}/gi, () => formatIdleDuration(now, context.lastMessageTimestamp));

  if (context.persona !== undefined) result = result.replace(/\{\{persona\}\}/gi, () => context.persona || '');
  if (context.description !== undefined) result = result.replace(/\{\{(?:description|charDescription)\}\}/gi, () => context.description || '');
  if (context.personality !== undefined) result = result.replace(/\{\{(?:personality|charPersonality)\}\}/gi, () => context.personality || '');
  if (context.scenario !== undefined) result = result.replace(/\{\{(?:scenario|charScenario)\}\}/gi, () => context.scenario || '');
  if (context.charPrompt !== undefined) result = result.replace(/\{\{charPrompt\}\}/gi, () => context.charPrompt || '');
  if (context.charInstruction !== undefined) result = result.replace(/\{\{(?:charInstruction|charJailbreak)\}\}/gi, () => context.charInstruction || '');
  if (context.charDepthPrompt !== undefined) result = result.replace(/\{\{charDepthPrompt\}\}/gi, () => context.charDepthPrompt || '');
  if (context.charCreatorNotes !== undefined) result = result.replace(/\{\{(?:charCreatorNotes|creatorNotes)\}\}/gi, () => context.charCreatorNotes || '');
  if (context.charFirstMessage !== undefined) result = result.replace(/\{\{(?:charFirstMessage|greeting)\}\}/gi, () => context.charFirstMessage || '');
  if (context.charVersion !== undefined) result = result.replace(/\{\{(?:charVersion|char_version)\}\}/gi, () => context.charVersion || '');
  if (context.mesExamples !== undefined) result = result.replace(/\{\{(?:mesExamples|mesExamplesRaw)\}\}/gi, () => context.mesExamples || '');
  if (context.systemPrompt !== undefined) result = result.replace(/\{\{systemPrompt\}\}/gi, () => context.systemPrompt || '');
  if (context.input !== undefined) result = result.replace(/\{\{input\}\}/gi, () => context.input || '');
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
  if (context.lastMessage !== undefined) result = result.replace(/\{\{lastMessage\}\}/gi, () => context.lastMessage || '');
  if (context.lastUserMessage !== undefined) result = result.replace(/\{\{lastUserMessage\}\}/gi, () => context.lastUserMessage || '');
  if (context.lastCharMessage !== undefined) result = result.replace(/\{\{lastCharMessage\}\}/gi, () => context.lastCharMessage || '');
  if (context.lastMessageId !== undefined) {
    result = result.replace(/\{\{lastMessageId\}\}/gi, () => String(context.lastMessageId));
    result = result.replace(/\{\{allChatRange\}\}/gi, () => `0-${context.lastMessageId}`);
  }
  if (context.currentSwipeId !== undefined) result = result.replace(/\{\{currentSwipeId\}\}/gi, () => String(context.currentSwipeId));
  if (context.lastSwipeId !== undefined) {
    result = result.replace(/\{\{lastSwipeId\}\}/gi, () => String(context.lastSwipeId));
    result = result.replace(/\{\{swipeCount\}\}/gi, () => String(context.lastSwipeId));
  }
  result = result.replace(/\{\{banned\}\}/gi, () => (context.bannedWords && context.bannedWords.length > 0 ? context.bannedWords.join(', ') : ''));
  if (context.model !== undefined) result = result.replace(/\{\{model\}\}/gi, () => context.model || '');
  if (context.isMobile !== undefined) result = result.replace(/\{\{isMobile\}\}/gi, () => (context.isMobile ? 'true' : 'false'));
  result = result.replace(/\{\{version\}\}/gi, '1.19.1-ycy');
  result = result.replace(/\{\{hasExtension::([^}]{1,100})\}\}/gi, (_m, rawExt: string) => {
    const target = rawExt.trim().toLowerCase();
    if (!target) return 'false';
    const list = (context.installedExtensions || []).map((e) => e.toLowerCase());
    return list.some((e) => e === target || e.includes(target)) ? 'true' : 'false';
  });
  if (context.group !== undefined) {
    const groupNames = context.group.filter(Boolean);
    const notMuted = (context.groupNotMuted ?? groupNames).filter(Boolean);
    const notCharNames = groupNames.filter((n) => n !== charName);
    result = result.replace(/\{\{group\}\}/gi, () => groupNames.join(', '));
    result = result.replace(/\{\{groupNotMuted\}\}/gi, () => notMuted.join(', '));
    result = result.replace(/\{\{notChar\}\}/gi, () => (notCharNames.length > 0 ? notCharNames.join(', ') : userName));
    result = result.replace(/\{\{charIfNotGroup\}\}/gi, () => (groupNames.length > 1 ? groupNames.join(', ') : charName));
  } else {
    result = result.replace(/\{\{charIfNotGroup\}\}/gi, () => charName);
  }
  if (context.original !== undefined) result = result.replace(/\{\{original\}\}/gi, () => context.original || '');

  // 3.5 世界书 Outlet 输出宏（ST 1.19 `{{outlet::名称}}`）
  if (context.outlets) {
    const outlets = context.outlets;
    result = result.replace(/\{\{outlet::([^}]{1,100})\}\}/gi, (_m, rawName: string) => {
      const name = rawName.trim();
      if (!name) return '';
      if (Object.prototype.hasOwnProperty.call(outlets, name)) return outlets[name] || '';
      const ci = Object.entries(outlets).find(([k]) => k.toLowerCase() === name.toLowerCase());
      return ci ? (ci[1] || '') : '';
    });
  }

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

  const applyVarOps = (seg: string, vars: Record<string, string> | undefined, allowWrites: boolean): string => {
    const varMacroRe = /\{\{(setvar|addvar|incvar|decvar|deletevar|flushvar|hasvar|varexists|getvar|get_message_variable|get_var|getvarindex|setvarindex|getvarkey|setvarkey|setglobalvar|addglobalvar|incglobalvar|decglobalvar|deleteglobalvar|flushglobalvar|hasglobalvar|globalvarexists|getglobalvar|getglobalvarindex|setglobalvarindex|getglobalvarkey|setglobalvarkey)::([^{}]*)\}\}/gi;
    let out = seg;
    // 最多 3 轮以支持 {{setvar::a::{{getvar::b}}}} 等内层先求值的嵌套宏，同轮严格按从左到右顺序执行
    for (let pass = 0; pass < 3; pass += 1) {
      const next = out.replace(varMacroRe, (full, rawOp: string, rawArgs: string) => {
        const op = rawOp.toLowerCase();
        const isGlobal = op.includes('globalvar');
        const isWrite = op.startsWith('set') || op.startsWith('add') || op.startsWith('inc') || op.startsWith('dec') || op.startsWith('delete') || op.startsWith('flush');
        if (isWrite && !allowWrites) return full;
        if (!isGlobal && !vars) return full;

        const splitTwo = (): [string, string] | null => {
          const idx = rawArgs.indexOf('::');
          if (idx < 0) return null;
          return [rawArgs.slice(0, idx), rawArgs.slice(idx + 2)];
        };
        const splitThree = (): [string, string, string] | null => {
          const idx1 = rawArgs.indexOf('::');
          if (idx1 < 0) return null;
          const idx2 = rawArgs.indexOf('::', idx1 + 2);
          if (idx2 < 0) return null;
          return [rawArgs.slice(0, idx1), rawArgs.slice(idx1 + 2, idx2), rawArgs.slice(idx2 + 2)];
        };
        const parseJsonVal = (rawVal: string): unknown => {
          const t = rawVal.trim();
          if (t === 'true') return true;
          if (t === 'false') return false;
          if (t === 'null') return null;
          if (/^-?\d+(?:\.\d+)?$/.test(t)) return Number(t);
          return rawVal;
        };
        const stringifyJsonVal = (val: unknown): string => {
          if (val === undefined || val === null) return '';
          return typeof val === 'object' ? JSON.stringify(val) : String(val);
        };
        const readStructured = (store: Record<string, string>, varKey: string, subKey: string, isIndex: boolean): string => {
          const raw = store[varKey];
          if (typeof raw !== 'string' || !raw.trim()) return '';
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
        const writeStructured = (
          store: Record<string, string>,
          varKey: string,
          subKey: string,
          valRaw: string,
          isIndex: boolean,
          commit: (k: string, v: string) => void,
        ) => {
          let parsed: unknown;
          try {
            parsed = store[varKey] ? JSON.parse(store[varKey]) : (isIndex ? [] : {});
          } catch {
            parsed = isIndex ? [] : {};
          }
          if (isIndex) {
            const arr = Array.isArray(parsed) ? [...parsed] : [];
            const i = Number(subKey.trim());
            if (!Number.isInteger(i) || i < 0 || i > 500) return;
            arr[i] = parseJsonVal(valRaw);
            commit(varKey, JSON.stringify(arr).slice(0, 8_000));
          } else {
            const sk = safeVarKey(subKey);
            if (!sk) return;
            const obj: Record<string, unknown> = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              ? { ...(parsed as Record<string, unknown>) }
              : {};
            obj[sk] = parseJsonVal(valRaw);
            commit(varKey, JSON.stringify(obj).slice(0, 8_000));
          }
        };

        if (op === 'setvar') {
          const pair = splitTwo();
          if (!pair) return full;
          const key = safeVarKey(pair[0].slice(0, 80));
          if (key && vars) {
            const val = pair[1].slice(0, 4_000);
            vars[key] = val;
            context.onVariableChange?.(key, val);
          }
          return '';
        }
        if (op === 'addvar') {
          const pair = splitTwo();
          if (!pair) return full;
          const key = safeVarKey(pair[0].slice(0, 80));
          if (key && vars) {
            const curRaw = vars[key] ?? '';
            const deltaRaw = pair[1];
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
          const key = safeVarKey(rawArgs.slice(0, 80));
          if (!key || !vars) return '';
          const cur = Number(vars[key] || 0);
          const nextVal = String((Number.isFinite(cur) ? cur : 0) + (op === 'incvar' ? 1 : -1));
          vars[key] = nextVal;
          context.onVariableChange?.(key, nextVal);
          return nextVal;
        }
        if (op === 'deletevar' || op === 'flushvar') {
          const key = safeVarKey(rawArgs.slice(0, 80));
          if (key && vars) {
            delete vars[key];
            context.onVariableChange?.(key, null);
          }
          return '';
        }
        if (op === 'hasvar' || op === 'varexists') {
          const key = rawArgs.slice(0, 120).trim();
          return key && vars && (Object.prototype.hasOwnProperty.call(vars, key) || Boolean(resolveNestedVariablePath(vars, key, userName)))
            ? 'true'
            : 'false';
        }
        if (op === 'getvar' || op === 'get_message_variable' || op === 'get_var') {
          return vars ? resolveNestedVariablePath(vars, rawArgs.slice(0, 120), userName) : full;
        }
        if (op === 'getvarindex' || op === 'getvarkey') {
          const pair = splitTwo();
          if (!pair || !vars) return '';
          const key = safeVarKey(pair[0].slice(0, 80));
          return key ? readStructured(vars, key, pair[1], op === 'getvarindex') : '';
        }
        if (op === 'setvarindex' || op === 'setvarkey') {
          const triple = splitThree();
          if (!triple || !vars) return '';
          const key = safeVarKey(triple[0].slice(0, 80));
          if (key) {
            writeStructured(vars, key, triple[1], triple[2], op === 'setvarindex', (k, v) => {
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
          const key = safeVarKey(pair[0].slice(0, 80));
          if (key) commitGlobalVar(key, pair[1].slice(0, 4_000));
          return '';
        }
        if (op === 'addglobalvar') {
          const pair = splitTwo();
          if (!pair) return full;
          const key = safeVarKey(pair[0].slice(0, 80));
          if (key) {
            const gvars = ensureGlobalVars();
            const curRaw = gvars[key] ?? '';
            const deltaRaw = pair[1];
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
          const key = safeVarKey(rawArgs.slice(0, 80));
          if (!key) return '';
          const gvars = ensureGlobalVars();
          const cur = Number(gvars[key] || 0);
          const nextVal = String((Number.isFinite(cur) ? cur : 0) + (op === 'incglobalvar' ? 1 : -1));
          commitGlobalVar(key, nextVal);
          return nextVal;
        }
        if (op === 'deleteglobalvar' || op === 'flushglobalvar') {
          const key = safeVarKey(rawArgs.slice(0, 80));
          if (key) commitGlobalVar(key, null);
          return '';
        }
        if (op === 'hasglobalvar' || op === 'globalvarexists') {
          const gvars = ensureGlobalVars();
          const key = rawArgs.slice(0, 120).trim();
          return key && Object.prototype.hasOwnProperty.call(gvars, key) ? 'true' : 'false';
        }
        if (op === 'getglobalvar') {
          const gvars = ensureGlobalVars();
          const fromGlobal = resolveNestedVariablePath(gvars, rawArgs.slice(0, 120), userName);
          if (fromGlobal) return fromGlobal;
          return vars ? resolveNestedVariablePath(vars, rawArgs.slice(0, 120), userName) : '';
        }
        if (op === 'getglobalvarindex' || op === 'getglobalvarkey') {
          const pair = splitTwo();
          if (!pair) return '';
          const key = safeVarKey(pair[0].slice(0, 80));
          return key ? readStructured(ensureGlobalVars(), key, pair[1], op === 'getglobalvarindex') : '';
        }
        if (op === 'setglobalvarindex' || op === 'setglobalvarkey') {
          const triple = splitThree();
          if (!triple) return '';
          const key = safeVarKey(triple[0].slice(0, 80));
          if (key) {
            writeStructured(ensureGlobalVars(), key, triple[1], triple[2], op === 'setglobalvarindex', commitGlobalVar);
          }
          return '';
        }
        return full;
      });
      if (next === out) break;
      out = next;
    }
    // ST 1.19 Macro Engine 2.0 变量简写宏：`{{.localVar}}` 与 `{{$globalVar}}`
    out = out.replace(/\{\{([.$])([a-zA-Z0-9_.\u4e00-\u9fff-]{1,120})\}\}/g, (full, prefix: string, rawKey: string) => {
      if (prefix === '.') {
        return vars ? resolveNestedVariablePath(vars, rawKey, userName) : full;
      }
      const gvars = ensureGlobalVars();
      const fromGlobal = resolveNestedVariablePath(gvars, rawKey, userName);
      if (fromGlobal) return fromGlobal;
      return vars ? resolveNestedVariablePath(vars, rawKey, userName) : '';
    });
    return out;
  };

  const resolveSt119ConditionValue = (rawCond: string, vars: Record<string, string> | undefined): boolean => {
    let cond = rawCond.trim();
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

  // ST 1.19 Macro Engine 2.0 作用域条件块：`{{if condition}}then{{else}}other{{/if}}`
  const expandSt119Conditionals = (input: string, vars: Record<string, string> | undefined): string => {
    let out = input;
    for (let pass = 0; pass < 6; pass += 1) {
      const next = out.replace(
        /\{\{if\s+([^{}]+?)\}\}((?:(?!\{\{if\s)[\s\S])*?)\{\{\/if\}\}/gi,
        (_m, condRaw: string, body: string) => {
          const truthy = resolveSt119ConditionValue(condRaw, vars);
          const elseIdx = body.search(/\{\{else\}\}/i);
          const chosen = elseIdx >= 0
            ? (truthy ? body.slice(0, elseIdx) : body.slice(elseIdx + '{{else}}'.length))
            : (truthy ? body : '');
          return chosen.trim();
        },
      );
      if (next === out) break;
      out = next;
    }
    return out;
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

  const applyVarOpsOutsideIfBodies = (text: string, vars: Record<string, string> | undefined): string => {
    if (!/\{\{#?if\b/i.test(text)) {
      return applyVarOps(text, vars, true);
    }
    let out = '';
    let depth = 0;
    let cursor = 0;
    const tagRe = /\{\{(?:#if(?:_pure)?|if\s+)|\{\{\/if\}\}/gi;
    let match: RegExpExecArray | null;
    while ((match = tagRe.exec(text)) !== null) {
      const idx = match.index;
      if (/^\{\{\/if\}\}$/i.test(match[0])) {
        if (depth > 0) {
          depth -= 1;
          if (depth === 0) {
            out += text.slice(cursor, idx + match[0].length);
            cursor = idx + match[0].length;
          }
        }
        continue;
      }
      if (depth === 0) {
        out += applyVarOps(text.slice(cursor, idx), vars, true);
        const headerEnd = findIfOpenTagEnd(text, idx);
        if (headerEnd > idx) {
          // 仅对顶层 {{#if ...}} 的条件头执行只读变量替换，分支体留到条件折叠后再按顺序求值
          out += applyVarOps(text.slice(idx, headerEnd), vars, false);
          cursor = headerEnd;
          tagRe.lastIndex = headerEnd;
        } else {
          cursor = idx;
        }
      }
      depth += 1;
    }
    out += depth === 0 ? applyVarOps(text.slice(cursor), vars, true) : text.slice(cursor);
    return out;
  };

  const hasAnyVarMacros = Boolean(context.variables)
    || /\{\{(?:(?:set|add|inc|dec|has|delete|flush|get)globalvar(?:index|key)?|globalvarexists)::/i.test(result)
    || /\{\{[.$][a-zA-Z0-9_.\u4e00-\u9fff-]+\}\}/.test(result)
    || /\{\{if\s/i.test(result);
  if (hasAnyVarMacros) {
    for (let round = 0; round < 6; round += 1) {
      const prev = result;
      result = applyVarOpsOutsideIfBodies(result, context.variables);
      result = expandRisuConditionals(result);
      result = expandSt119Conditionals(result, context.variables);
      if (result === prev) break;
    }
    if (globalVarsDirty && globalVarsCache && !context.globalVariables) {
      saveGlobalTavernVariables(globalVarsCache);
    }
  } else {
    result = expandRisuConditionals(result);
    result = expandSt119Conditionals(result, context.variables);
  }

  // 7.5 文本工具宏 {{reverse::...}}
  result = result.replace(/\{\{reverse(?:::|:)([^}]{1,500})\}\}/gi, (_m, rawStr: string) => [...rawStr].reverse().join(''));

  // 7.6 .charx V3 内嵌图片宏 {{img::name}}
  if (context.v3Assets) {
    const assets = context.v3Assets;
    result = result.replace(/\{\{img::([^}]{1,120})\}\}/gi, (_m, rawName: string) => {
      const key = rawName.trim();
      const hit = assets[key]
        || Object.entries(assets).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1];
      return hit ? `![${key}](${hit})` : '';
    });
  }

  // 8. 空白排版宏（支持 {{newline::N}} / {{space::N}} / 作用域 {{trim}}...{{/trim}} / {{trim}}）
  result = result.replace(/\{\{newline(?:::(\d{1,2}))?\}\}/gi, (_m, n?: string) => '\n'.repeat(Math.min(10, Math.max(1, Number(n) || 1))));
  result = result.replace(/\{\{space(?:::(\d{1,2}))?\}\}/gi, (_m, n?: string) => ' '.repeat(Math.min(20, Math.max(1, Number(n) || 1))));
  result = result.replace(/\{\{trim\}\}([\s\S]*?)\{\{\/trim\}\}/gi, (_m, inner: string) => inner.trim());
  result = result.replace(/[ \t\r\n]*\{\{trim\}\}[ \t\r\n]*/gi, '');

  return result.slice(0, 100_000);
};
