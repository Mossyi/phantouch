export type TavernVariableMap = Record<string, string>;

export const MAX_TAVERN_VARIABLES = 128;
export const MAX_TAVERN_VARIABLE_VALUE_LENGTH = 24_000;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const isSafeSegment = (segment: string): boolean => Boolean(segment) && !FORBIDDEN_KEYS.has(segment);

export const normalizeTavernVariables = (value: unknown): TavernVariableMap => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: TavernVariableMap = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (count >= MAX_TAVERN_VARIABLES) break;
    const key = String(rawKey || '').trim().slice(0, 80);
    if (!key || FORBIDDEN_KEYS.has(key)) continue;
    const strVal = typeof rawVal === 'string'
      ? rawVal
      : (typeof rawVal === 'number' || typeof rawVal === 'boolean' ? String(rawVal) : JSON.stringify(rawVal));
    if (typeof strVal !== 'string') continue;
    out[key] = strVal.slice(0, MAX_TAVERN_VARIABLE_VALUE_LENGTH);
    count += 1;
  }
  return out;
};

export const mergeTavernVariables = (
  current: TavernVariableMap,
  patch: Record<string, unknown>,
): TavernVariableMap => {
  const next: TavernVariableMap = { ...normalizeTavernVariables(current) };
  for (const [rawKey, rawVal] of Object.entries(patch || {})) {
    const key = String(rawKey || '').trim().slice(0, 80);
    if (!key || FORBIDDEN_KEYS.has(key)) continue;
    if (rawVal === null || rawVal === undefined) {
      delete next[key];
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(next, key) && Object.keys(next).length >= MAX_TAVERN_VARIABLES) {
      continue;
    }
    const strVal = typeof rawVal === 'string'
      ? rawVal
      : (typeof rawVal === 'number' || typeof rawVal === 'boolean' ? String(rawVal) : JSON.stringify(rawVal));
    if (typeof strVal === 'string') {
      next[key] = strVal.slice(0, MAX_TAVERN_VARIABLE_VALUE_LENGTH);
    }
  }
  return next;
};

/**
 * 递归解包 MVU 常见的 `[value, "描述"]` 二元包装（仅当数组长度为 2 且第 2 项为字符串说明、第 1 项为标量/对象时）。
 */
const unwrapMvuTuple = (value: unknown, depth = 0): unknown => {
  if (depth > 16) return value;
  if (Array.isArray(value)) {
    if (
      value.length === 2
      && typeof value[1] === 'string'
      && (typeof value[0] === 'string' || typeof value[0] === 'number' || typeof value[0] === 'boolean' || value[0] === null)
    ) {
      return value[0];
    }
    return value.map((item) => unwrapMvuTuple(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!isSafeSegment(k) || k === '$meta') continue;
      out[k] = unwrapMvuTuple(v, depth + 1);
    }
    return out;
  }
  return value;
};

const tryParseJsonValue = (raw: string): unknown => {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
    || (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  return undefined;
};

/**
 * 将 `TavernVariableMap` 中以 JSON 字符串存储的 `stat_data` / `display_data` 等嵌套结构还原为原生 JS 对象，
 * 供前端沙盒 `TavernHelper.getVariables()` / `PixelTavernPlugin.getVariables()` 直接按 `vars.stat_data.xxx` 访问。
 */
export const hydrateVariablesForSandbox = (
  variables: TavernVariableMap,
  userName?: string,
): Record<string, unknown> => {
  const normalized = normalizeTavernVariables(variables);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(normalized)) {
    const parsed = tryParseJsonValue(v);
    out[k] = parsed !== undefined ? parsed : v;
  }
  // 像素酒馆/MVU 卡片常用 `stat_data['{{user}}']` 或 `stat_data[userName]` 读取主角状态，自动双向镜像避免键名错位
  const safeUser = typeof userName === 'string' && userName.trim() && isSafeSegment(userName.trim())
    ? userName.trim()
    : '';
  if (safeUser) {
    for (const rootKey of ['stat_data', 'display_data']) {
      const container = out[rootKey];
      if (!container || typeof container !== 'object' || Array.isArray(container)) continue;
      const obj = container as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(obj, '{{user}}') && !Object.prototype.hasOwnProperty.call(obj, safeUser)) {
        obj[safeUser] = obj['{{user}}'];
      } else if (Object.prototype.hasOwnProperty.call(obj, safeUser) && !Object.prototype.hasOwnProperty.call(obj, '{{user}}')) {
        obj['{{user}}'] = obj[safeUser];
      }
    }
  }
  return out;
};

/**
 * 支持点路径（如 `stat_data.林梦瑶.好感度`）或斜杠路径（如 `/stat_data/好感度`）解析嵌套变量值，
 * 供 `{{get_message_variable::...}}` 与 `{{getvar::...}}` 宏读取 MVU 变量。
 */
export const resolveNestedVariablePath = (
  variables: Record<string, string>,
  rawPath: string,
  userName?: string,
  preserveRawContainer = false,
): string => {
  const path = String(rawPath || '').trim();
  if (!path) return '';
  if (Object.prototype.hasOwnProperty.call(variables, path)) {
    return variables[path];
  }

  const safeUser = typeof userName === 'string' && userName.trim() && isSafeSegment(userName.trim())
    ? userName.trim()
    : '';
  const segments = path.startsWith('/')
    ? path.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'))
    : path.split('.');
  if (segments.length === 0 || segments.some((s) => !isSafeSegment(s))) return '';

  const rootKey = segments[0];
  let current: unknown;
  if (Object.prototype.hasOwnProperty.call(variables, rootKey)) {
    const rawRoot = variables[rootKey];
    const parsed = tryParseJsonValue(rawRoot);
    current = parsed !== undefined ? parsed : rawRoot;
    for (let i = 1; i < segments.length; i += 1) {
      if (!current || typeof current !== 'object') return '';
      const seg = segments[i];
      if (Array.isArray(current)) {
        const idx = Number(seg);
        if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) return '';
        current = current[idx];
      } else {
        const obj = current as Record<string, unknown>;
        if (Object.prototype.hasOwnProperty.call(obj, seg)) {
          current = obj[seg];
        } else if (safeUser && seg === safeUser && Object.prototype.hasOwnProperty.call(obj, '{{user}}')) {
          current = obj['{{user}}'];
        } else if (seg === '{{user}}' && safeUser && Object.prototype.hasOwnProperty.call(obj, safeUser)) {
          current = obj[safeUser];
        } else {
          return '';
        }
      }
    }
  } else if (Object.prototype.hasOwnProperty.call(variables, 'stat_data')) {
    // 兼容省略 `stat_data.` 或 `/stat_data` 前缀的简写路径（如 {{get_message_variable::好感度}} 或 /好感度）
    const prefixedPath = path.startsWith('/') ? `/stat_data${path}` : `stat_data.${path}`;
    return resolveNestedVariablePath(variables, prefixedPath, userName, preserveRawContainer);
  } else {
    return '';
  }

  const unwrapped = preserveRawContainer ? current : unwrapMvuTuple(current);
  if (unwrapped === null || unwrapped === undefined) return '';
  if (typeof unwrapped === 'string') return unwrapped;
  if (typeof unwrapped === 'number' || typeof unwrapped === 'boolean') return String(unwrapped);
  try {
    return JSON.stringify(unwrapped);
  } catch {
    return '';
  }
};

/**
 * 从角色卡世界书条目中提取 MVU / 像素酒馆 `[InitVar]` 初始变量（按上游规范，即使 `[InitVar]` 条目处于关闭状态也会读取）。
 */
export const extractInitVarFromWorldbookEntries = (
  entries: ReadonlyArray<{ name?: string; keywords?: string[]; content?: string }> | undefined,
): TavernVariableMap => {
  if (!Array.isArray(entries) || entries.length === 0) return {};
  const initEntries = entries.filter((entry) => {
    const name = String(entry?.name || '');
    const keys = Array.isArray(entry?.keywords) ? entry.keywords.join(' ') : '';
    return /\[initvar\]/i.test(name) || /\[initvar\]/i.test(keys);
  });
  if (initEntries.length === 0) return {};

  let result: TavernVariableMap = {};
  for (const entry of initEntries) {
    const raw = String(entry.content || '').trim();
    if (!raw) continue;
    let jsonCandidate = raw;
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) jsonCandidate = fenceMatch[1].trim();
    const firstBrace = jsonCandidate.indexOf('{');
    const lastBrace = jsonCandidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      jsonCandidate = jsonCandidate.slice(firstBrace, lastBrace + 1);
    }
    try {
      const parsed = JSON.parse(jsonCandidate);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      const obj = parsed as Record<string, unknown>;
      const hasExplicitContainers = Object.prototype.hasOwnProperty.call(obj, 'stat_data')
        || Object.prototype.hasOwnProperty.call(obj, 'display_data');

      const patch: Record<string, unknown> = {};
      if (hasExplicitContainers) {
        if (obj.stat_data && typeof obj.stat_data === 'object') {
          patch.stat_data = JSON.stringify(obj.stat_data);
          patch.display_data = JSON.stringify(obj.display_data ?? unwrapMvuTuple(obj.stat_data));
        }
        for (const [k, v] of Object.entries(obj)) {
          if (k === 'stat_data' || k === 'display_data' || !isSafeSegment(k)) continue;
          const unwrapped = unwrapMvuTuple(v);
          patch[k] = typeof unwrapped === 'string' ? unwrapped : JSON.stringify(unwrapped);
        }
      } else {
        // 标准 MVU [InitVar] 根对象直接作为 stat_data，并生成去描述包装的 display_data 与顶层标量镜像
        patch.stat_data = JSON.stringify(obj);
        const unwrappedRoot = unwrapMvuTuple(obj);
        patch.display_data = JSON.stringify(unwrappedRoot);
        if (unwrappedRoot && typeof unwrappedRoot === 'object' && !Array.isArray(unwrappedRoot)) {
          for (const [k, v] of Object.entries(unwrappedRoot as Record<string, unknown>)) {
            if (!isSafeSegment(k) || k === 'stat_data' || k === 'display_data') continue;
            if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
              patch[k] = String(v);
            }
          }
        }
      }
      result = mergeTavernVariables(result, patch);
    } catch {
      // 非标准 JSON（如 YAML）安全忽略不阻断聊天
    }
  }
  return result;
};

const UPDATE_BLOCK_REGEX = /<\s*(?:UpdateVariable|variable_update|mvu_update)\b[^>]*>([\s\S]*?)<\s*\/\s*(?:UpdateVariable|variable_update|mvu_update)\s*>/gi;
const JSON_PATCH_BLOCK_REGEX = /<\s*JSONPatch\b[^>]*>([\s\S]*?)<\s*\/\s*JSONPatch\s*>/gi;

const parseLiteralValue = (raw: string): unknown => {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith('{') && trimmed.endsWith('}'))
    || (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // fall through
    }
  }
  if (trimmed.startsWith('\'') && trimmed.endsWith('\'')) {
    return trimmed.slice(1, -1).replace(/\\'/g, '\'').replace(/\\n/g, '\n');
  }
  return trimmed;
};

const parseScalarLiteral = (raw: string): string => {
  const val = parseLiteralValue(raw);
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
};

/**
 * 平衡括号与引号的参数切分器：正确解析 `_.set('心情', '旧, 值', '新, 值')` 与 `_.set('背包', ['剑', '盾'])`。
 */
const parseBalancedCallArgs = (argText: string): string[] => {
  const args: string[] = [];
  let current = '';
  let quote: '"' | '\'' | '`' | null = null;
  let escape = false;
  let depth = 0;

  for (let i = 0; i < argText.length; i += 1) {
    const ch = argText[i];
    if (escape) {
      current += ch;
      escape = false;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === '\\') escape = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === '\'' || ch === '`') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') {
      depth += 1;
      current += ch;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      current += ch;
      continue;
    }
    if (ch === ',' && depth === 0) {
      args.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) args.push(current.trim());
  return args;
};

/**
 * 剥离引号外部的 JS 单行 `// ...` 与多行 `/* ... *\/` 注释，保留字符串字面量内的 URL（如 `https://...`）。
 */
const stripJsCommentsOutsideStrings = (src: string): string => {
  let out = '';
  let i = 0;
  let quote: '"' | '\'' | '`' | null = null;
  let escape = false;
  while (i < src.length) {
    const ch = src[i];
    if (escape) {
      out += ch;
      escape = false;
      i += 1;
      continue;
    }
    if (quote) {
      out += ch;
      if (ch === '\\') escape = true;
      else if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === '\'' || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
};

/**
 * 按源码出现顺序扫描文本中形如 `_.set(...)` / `_.add(...)` 的完整平衡括号调用，避免参数内带 `)` 或 `,` 提前截断，同时严格保持交错执行顺序。
 */
const extractBalancedHelperCalls = (
  body: string,
): { calls: Array<{ fn: 'set' | 'add'; args: string[] }>; remainder: string } => {
  const cleanBody = stripJsCommentsOutsideStrings(body);
  const calls: Array<{ fn: 'set' | 'add'; args: string[] }> = [];
  const spans: Array<[number, number]> = [];
  const prefixRe = /_\.(set|add)\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = prefixRe.exec(cleanBody)) !== null) {
    const fn = match[1] as 'set' | 'add';
    const startIdx = match.index + match[0].length;
    let i = startIdx;
    let depth = 1;
    let quote: '"' | '\'' | '`' | null = null;
    let escape = false;
    while (i < cleanBody.length && depth > 0) {
      const ch = cleanBody[i];
      if (escape) {
        escape = false;
      } else if (quote) {
        if (ch === '\\') escape = true;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === '\'' || ch === '`') {
        quote = ch;
      } else if (ch === '(') {
        depth += 1;
      } else if (ch === ')') {
        depth -= 1;
      }
      i += 1;
    }
    if (depth === 0) {
      const innerArgs = cleanBody.slice(startIdx, i - 1);
      calls.push({ fn, args: parseBalancedCallArgs(innerArgs) });
      spans.push([match.index, i]);
      prefixRe.lastIndex = i;
    }
  }
  if (spans.length === 0) return { calls, remainder: cleanBody };
  let remainder = '';
  let cursor = 0;
  for (const [s, e] of spans) {
    if (s > cursor) remainder += cleanBody.slice(cursor, s);
    cursor = Math.max(cursor, e);
  }
  if (cursor < cleanBody.length) remainder += cleanBody.slice(cursor);
  return { calls, remainder };
};

const deepCloneJson = <T>(val: T): T => JSON.parse(JSON.stringify(val));

const decodeJsonPointerSegment = (seg: string): string => seg.replace(/~1/g, '/').replace(/~0/g, '~');

const setNestedJsonPath = (root: Record<string, unknown>, segments: string[], value: unknown): boolean => {
  if (segments.length === 0 || segments.some((s) => !isSafeSegment(s))) return false;
  let cursor: Record<string, unknown> | unknown[] = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    const nextSeg = segments[i + 1];
    const nextIsArrayIdx = /^\d+$/.test(nextSeg);
    if (Array.isArray(cursor)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx > 500) return false;
      const existingNode = cursor[idx];
      if (!existingNode || typeof existingNode !== 'object') {
        cursor[idx] = nextIsArrayIdx ? [] : {};
      }
      cursor = cursor[idx] as Record<string, unknown> | unknown[];
    } else {
      const nextNode = cursor[seg];
      if (!nextNode || typeof nextNode !== 'object') {
        cursor[seg] = nextIsArrayIdx ? [] : {};
      } else if (Array.isArray(nextNode) && !nextIsArrayIdx) {
        // 若当前节点为数组而下一步不是数字索引，无法按对象属性深入，仅在非 MVU 数组容器时转对象
        cursor[seg] = {};
      }
      cursor = cursor[seg] as Record<string, unknown> | unknown[];
    }
  }
  const leaf = segments[segments.length - 1];
  if (Array.isArray(cursor)) {
    const idx = Number(leaf);
    if (!Number.isInteger(idx) || idx < 0 || idx > 500) return false;
    const existing = cursor[idx];
    if (
      Array.isArray(existing)
      && existing.length === 2
      && typeof existing[1] === 'string'
      && !Array.isArray(value)
      && (typeof value !== 'object' || value === null)
    ) {
      cursor[idx] = [value, existing[1]];
    } else {
      cursor[idx] = value;
    }
    return true;
  }
  const existing = cursor[leaf];
  // 保留 MVU [value, description] 描述包装（仅替换值槽）
  if (
    Array.isArray(existing)
    && existing.length === 2
    && typeof existing[1] === 'string'
    && !Array.isArray(value)
    && (typeof value !== 'object' || value === null)
  ) {
    cursor[leaf] = [value, existing[1]];
  } else {
    cursor[leaf] = value;
  }
  return true;
};

const getNestedJsonPath = (root: unknown, segments: string[]): unknown => {
  let cursor: unknown = root;
  for (const seg of segments) {
    if (!isSafeSegment(seg) || !cursor || typeof cursor !== 'object') return undefined;
    if (Array.isArray(cursor)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) return undefined;
      cursor = cursor[idx];
    } else {
      if (!Object.prototype.hasOwnProperty.call(cursor, seg)) return undefined;
      cursor = (cursor as Record<string, unknown>)[seg];
    }
  }
  return cursor;
};

/**
 * 原子应用 RFC 6901 JSON Patch（仅支持 `add` / `replace` / `remove` / `test`），对齐像素酒馆 MVU `<JSONPatch>` 协议。
 */
const applyRfc6901JsonPatch = (
  targetObj: Record<string, unknown>,
  ops: unknown[],
): { ok: boolean; nextObj: Record<string, unknown>; touchedPaths: string[] } => {
  const working = deepCloneJson(targetObj);
  const touched: string[] = [];

  for (const rawOp of ops) {
    if (!rawOp || typeof rawOp !== 'object' || Array.isArray(rawOp)) continue;
    const opObj = rawOp as Record<string, unknown>;
    const op = String(opObj.op || '').toLowerCase();
    const rawPath = typeof opObj.path === 'string' ? opObj.path : '';
    if (!rawPath.startsWith('/')) continue;
    const segments = rawPath.slice(1).split('/').map(decodeJsonPointerSegment);
    if (segments.length === 0 || segments.some((s) => !isSafeSegment(s))) continue;

    // 兼容同时传入 `/stat_data/xxx` 与省略前缀的 `/xxx`
    const effectiveSegments = segments[0] === 'stat_data' && segments.length > 1
      ? segments.slice(1)
      : segments;

    if (op === 'test') {
      const actual = unwrapMvuTuple(getNestedJsonPath(working, effectiveSegments));
      const expected = unwrapMvuTuple(opObj.value);
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        return { ok: false, nextObj: targetObj, touchedPaths: [] };
      }
      continue;
    }

    if (op === 'add' || op === 'replace') {
      const parentSegs = effectiveSegments.slice(0, -1);
      const leaf = effectiveSegments[effectiveSegments.length - 1];
      let parent: unknown = working;
      for (const seg of parentSegs) {
        if (!parent || typeof parent !== 'object') {
          parent = undefined;
          break;
        }
        if (Array.isArray(parent)) {
          const idx = Number(seg);
          parent = Number.isInteger(idx) && idx >= 0 && idx < parent.length ? parent[idx] : undefined;
        } else {
          const rec = parent as Record<string, unknown>;
          if (!rec[seg] || typeof rec[seg] !== 'object') {
            if (op === 'add') rec[seg] = {};
            else { parent = undefined; break; }
          }
          parent = rec[seg];
        }
      }
      if (!parent || typeof parent !== 'object') continue;
      if (Array.isArray(parent)) {
        if (leaf === '-') {
          if (op === 'add') parent.push(opObj.value);
        } else {
          const idx = Number(leaf);
          if (Number.isInteger(idx) && idx >= 0 && idx <= parent.length) {
            if (op === 'add') parent.splice(idx, 0, opObj.value);
            else if (idx < parent.length) parent[idx] = opObj.value;
          }
        }
      } else {
        setNestedJsonPath(parent as Record<string, unknown>, [leaf], opObj.value);
      }
      touched.push(effectiveSegments.join('.'));
      continue;
    }

    if (op === 'remove') {
      const parentSegs = effectiveSegments.slice(0, -1);
      const leaf = effectiveSegments[effectiveSegments.length - 1];
      const parent = parentSegs.length === 0 ? working : getNestedJsonPath(working, parentSegs);
      if (!parent || typeof parent !== 'object') continue;
      if (Array.isArray(parent)) {
        const idx = Number(leaf);
        if (Number.isInteger(idx) && idx >= 0 && idx < parent.length) {
          parent.splice(idx, 1);
          touched.push(effectiveSegments.join('.'));
        }
      } else if (Object.prototype.hasOwnProperty.call(parent, leaf)) {
        delete (parent as Record<string, unknown>)[leaf];
        touched.push(effectiveSegments.join('.'));
      }
    }
  }

  return { ok: true, nextObj: working, touchedPaths: touched };
};

/**
 * 解析并应用模型回复中的 MVU / 变量更新指令（支持 `<UpdateVariable>`、`<JSONPatch>` RFC 6901、
 * `_.set(path, [old,] new)`、`_.add(path, delta)`、JSON 补丁、`{{setvar::k::v}}` / `{{addvar::k::n}}`），
 * 自动同步嵌套 `stat_data` / `display_data` 与顶层变量表，并返回清理掉更新块后的展示文本。
 */
export const applyMvuVariableUpdates = (
  rawReply: string,
  currentVariables: TavernVariableMap = {},
): {
  nextVariables: TavernVariableMap;
  changedKeys: string[];
  cleanedReply: string;
} => {
  if (typeof rawReply !== 'string' || !rawReply) {
    return { nextVariables: normalizeTavernVariables(currentVariables), changedKeys: [], cleanedReply: '' };
  }

  const next: TavernVariableMap = normalizeTavernVariables(currentVariables);
  const changed = new Set<string>();

  const loadStatData = (): Record<string, unknown> | null => {
    if (!Object.prototype.hasOwnProperty.call(next, 'stat_data')) return null;
    const parsed = tryParseJsonValue(next.stat_data);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  };

  const commitStatData = (statObj: Record<string, unknown>, touchedPaths: string[]): boolean => {
    const serialized = JSON.stringify(statObj);
    const unwrapped = unwrapMvuTuple(statObj);
    const displaySerialized = JSON.stringify(unwrapped);
    if (serialized.length <= MAX_TAVERN_VARIABLE_VALUE_LENGTH) {
      next.stat_data = serialized;
      changed.add('stat_data');
    } else if (displaySerialized.length <= MAX_TAVERN_VARIABLE_VALUE_LENGTH) {
      // 超限时退回到剥离描述后的紧凑结构，避免 stat_data 停在旧版而 display_data 写入新版导致下一回合状态回滚
      next.stat_data = displaySerialized;
      changed.add('stat_data');
    } else {
      // 两者均超限：中止写入以保持 stat_data / display_data / 顶层镜像完全一致
      return false;
    }
    if (displaySerialized.length <= MAX_TAVERN_VARIABLE_VALUE_LENGTH) {
      next.display_data = displaySerialized;
    }
    if (unwrapped && typeof unwrapped === 'object' && !Array.isArray(unwrapped)) {
      for (const path of touchedPaths) {
        const segs = path.split('.');
        const rootKey = segs[0];
        if (isSafeSegment(rootKey) && (segs.length === 1 || Object.prototype.hasOwnProperty.call(next, rootKey))) {
          const val = (unwrapped as Record<string, unknown>)[rootKey];
          if (val === undefined || val === null || typeof val === 'object') {
            delete next[rootKey];
            changed.add(rootKey);
          } else if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
            if (Object.prototype.hasOwnProperty.call(next, rootKey) || Object.keys(next).length < MAX_TAVERN_VARIABLES) {
              next[rootKey] = String(val).slice(0, MAX_TAVERN_VARIABLE_VALUE_LENGTH);
              changed.add(rootKey);
            }
          }
        }
        if (segs.length > 1) {
          changed.add(path);
        }
      }
    }
    return true;
  };

  const setKey = (rawKey: string, val: string, typedVal?: unknown) => {
    const key = rawKey.trim().slice(0, 80);
    if (!key || FORBIDDEN_KEYS.has(key)) return;
    // 若存在 MVU `stat_data` 容器且路径指向嵌套或 stat_data 字段，同步更新嵌套 JSON 树
    const statObj = loadStatData();
    if (statObj) {
      const segments = key.startsWith('stat_data.')
        ? key.slice('stat_data.'.length).split('.')
        : key.split('.');
      if (segments.length > 1 || key.startsWith('stat_data.') || Object.prototype.hasOwnProperty.call(statObj, segments[0])) {
        if (setNestedJsonPath(statObj, segments, typedVal !== undefined ? typedVal : parseLiteralValue(val))) {
          commitStatData(statObj, [segments.join('.')]);
          return;
        }
        if (key.startsWith('stat_data.') || segments.length > 1) return;
      }
    }
    if (!Object.prototype.hasOwnProperty.call(next, key) && Object.keys(next).length >= MAX_TAVERN_VARIABLES) return;
    next[key] = val.slice(0, MAX_TAVERN_VARIABLE_VALUE_LENGTH);
    changed.add(key);
  };

  const addKey = (rawKey: string, delta: number) => {
    const key = rawKey.trim().slice(0, 80);
    if (!key || FORBIDDEN_KEYS.has(key) || !Number.isFinite(delta)) return;
    const statObj = loadStatData();
    if (statObj) {
      const segments = key.startsWith('stat_data.')
        ? key.slice('stat_data.'.length).split('.')
        : key.split('.');
      if (segments.length > 1 || key.startsWith('stat_data.') || Object.prototype.hasOwnProperty.call(statObj, segments[0])) {
        const curRaw = unwrapMvuTuple(getNestedJsonPath(statObj, segments));
        const prevNum = Number(curRaw ?? 0);
        const computed = Math.round(((Number.isFinite(prevNum) ? prevNum : 0) + delta) * 1000) / 1000;
        if (setNestedJsonPath(statObj, segments, computed)) {
          commitStatData(statObj, [segments.join('.')]);
          return;
        }
        if (key.startsWith('stat_data.') || segments.length > 1) return;
      }
    }
    const prev = Number(Object.prototype.hasOwnProperty.call(next, key) ? next[key] : 0);
    const computed = Math.round(((Number.isFinite(prev) ? prev : 0) + delta) * 1000) / 1000;
    setKey(key, String(computed), computed);
  };

  const applyJsonPatchBody = (rawJsonPatchInner: string) => {
    const fenced = rawJsonPatchInner.trim().replace(/^`{3,}(?:json)?\s*/i, '').replace(/\s*`{3,}$/, '').trim();
    if (!fenced) return;
    try {
      const parsed = JSON.parse(fenced);
      const ops = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' ? [parsed] : []);
      if (ops.length === 0) return;
      const baseStat = loadStatData() || (() => {
        const fallback: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(next)) {
          if (k === 'stat_data' || k === 'display_data') continue;
          const p = tryParseJsonValue(v);
          fallback[k] = p !== undefined ? p : v;
        }
        return fallback;
      })();
      const patched = applyRfc6901JsonPatch(baseStat, ops);
      if (patched.ok && patched.touchedPaths.length > 0) {
        commitStatData(patched.nextObj, patched.touchedPaths);
      }
    } catch {
      // 无效 JSONPatch 安全跳过
    }
  };

  let cleaned = rawReply.replace(UPDATE_BLOCK_REGEX, (_full, inner: string) => {
    let body = String(inner || '').trim();
    if (!body) return '';

    // 0. 先处理嵌套在 <UpdateVariable> 内部的 <JSONPatch>...</JSONPatch> 并剥离 <Analysis>...</Analysis>
    body = body
      .replace(/<\s*Analysis\b[^>]*>[\s\S]*?<\s*\/\s*Analysis\s*>/gi, '')
      .replace(JSON_PATCH_BLOCK_REGEX, (_m, jpInner: string) => {
        applyJsonPatchBody(jpInner);
        return '';
      })
      .trim();
    if (!body) return '';

    // 1. 尝试整块 JSON 补丁（对象或 JSONPatch 数组）
    const fenced = body.replace(/^`{3,}(?:json|js|javascript)?\s*/i, '').replace(/\s*`{3,}$/, '').trim();
    if (fenced.startsWith('[') && fenced.endsWith(']')) {
      applyJsonPatchBody(fenced);
      return '';
    }
    if (fenced.startsWith('{') && fenced.endsWith('}')) {
      try {
        const parsed = JSON.parse(fenced);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [k, v] of Object.entries(parsed)) {
            if (v === null || v === undefined) {
              const delKey = k.trim().slice(0, 80);
              if (!delKey || FORBIDDEN_KEYS.has(delKey)) continue;
              if (Object.prototype.hasOwnProperty.call(next, delKey)) {
                delete next[delKey];
                changed.add(delKey);
              }
              const statObj = loadStatData();
              if (statObj) {
                const segs = delKey.startsWith('stat_data.')
                  ? delKey.slice('stat_data.'.length).split('.')
                  : delKey.split('.');
                if (segs.length > 0 && segs.every(isSafeSegment)) {
                  let cur: Record<string, unknown> = statObj;
                  let validParent = true;
                  for (let si = 0; si < segs.length - 1; si += 1) {
                    const child = cur[segs[si]];
                    if (!child || typeof child !== 'object' || Array.isArray(child)) {
                      validParent = false;
                      break;
                    }
                    cur = child as Record<string, unknown>;
                  }
                  const leaf = segs[segs.length - 1];
                  if (validParent && Object.prototype.hasOwnProperty.call(cur, leaf)) {
                    delete cur[leaf];
                    commitStatData(statObj, [segs.join('.')]);
                  }
                }
              }
            } else {
              setKey(k, typeof v === 'string' ? v : JSON.stringify(v), v);
            }
          }
          return '';
        }
      } catch { /* Fall through to line-by-line MVU commands */ }
    }

    // 2. 平衡括号按源码顺序解析 MVU `_.set('path', [old,] new)` 与 `_.add('path', delta)`
    const { calls: helperCalls, remainder: bodyWithoutHelpers } = extractBalancedHelperCalls(body);
    for (const call of helperCalls) {
      if (call.args.length < 2) continue;
      const pathKey = parseScalarLiteral(call.args[0]);
      if (call.fn === 'set') {
        // 兼容 3 参数 `_.set(path, oldVal, newVal)`（或 4 参数带原因说明）与 2 参数 `_.set(path, newVal)`
        const rawNewVal = call.args.length >= 3 ? call.args[2] : call.args[1];
        const typed = parseLiteralValue(rawNewVal);
        setKey(pathKey, parseScalarLiteral(rawNewVal), typed);
      } else {
        const delta = Number(parseLiteralValue(call.args[1]));
        if (Number.isFinite(delta)) addKey(pathKey, delta);
      }
    }

    // 3. 兼容简写 `key = value` 或 `key += 5`（已剥离匹配到的 _.set/_.add 片段，防止多行调用内的 `=` 被误解析）
    for (const line of bodyWithoutHelpers.split(/\r?\n/)) {
      const cleanLine = line.trim();
      if (!cleanLine || cleanLine.startsWith('_.')) continue;
      const addEq = cleanLine.match(/^([a-zA-Z0-9_.\u4e00-\u9fff]{1,60})\s*([+-])=\s*(-?\d+(?:\.\d+)?)\s*;?$/);
      if (addEq) {
        const sign = addEq[2] === '-' ? -1 : 1;
        addKey(addEq[1], sign * Number(addEq[3]));
        continue;
      }
      const assignEq = cleanLine.match(/^([a-zA-Z0-9_.\u4e00-\u9fff]{1,60})\s*=\s*(.+?)\s*;?$/);
      if (assignEq) {
        setKey(assignEq[1], parseScalarLiteral(assignEq[2]), parseLiteralValue(assignEq[2]));
      }
    }
    return '';
  });

  // 3.5 独立的 `<JSONPatch>...</JSONPatch>` 块
  cleaned = cleaned.replace(JSON_PATCH_BLOCK_REGEX, (_full, jpInner: string) => {
    applyJsonPatchBody(jpInner);
    return '';
  });

  // 4. 兼容回复正文中的 SillyTavern 宏写入 `{{setvar::k::v}}` / `{{addvar::k::n}}` / `{{setglobalvar}}` / `{{addglobalvar}}`（单遍按源码顺序执行，支持嵌套 JSON 花括号，全局变量写入全局存储）
  let globalVarsCache: TavernVariableMap | null = null;
  let globalVarsDirty = false;
  const ensureGlobalVars = (): TavernVariableMap => {
    if (!globalVarsCache) globalVarsCache = loadGlobalTavernVariables();
    return globalVarsCache;
  };
  const applyMacroVarWrites = (input: string): string => {
    const startRe = /\{\{(setvar|addvar|setglobalvar|addglobalvar)::([^:}]{1,80})::/gi;
    let out = '';
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = startRe.exec(input)) !== null) {
      const valStart = startRe.lastIndex;
      const limit = Math.min(input.length, valStart + 2000);
      let braceDepth = 0;
      let quote: '"' | null = null;
      let escape = false;
      let closeIdx = -1;
      let firstDoubleBrace = -1;
      for (let i = valStart; i < limit; i += 1) {
        const ch = input[i];
        if (firstDoubleBrace === -1 && ch === '}' && input[i + 1] === '}') {
          firstDoubleBrace = i;
        }
        if (quote) {
          if (escape) escape = false;
          else if (ch === '\\') escape = true;
          else if (ch === quote) quote = null;
          continue;
        }
        if (braceDepth > 0 && ch === '"') {
          quote = '"';
          continue;
        }
        if (ch === '{') {
          braceDepth += 1;
          continue;
        }
        if (ch === '}') {
          if (braceDepth === 0 && input[i + 1] === '}') {
            closeIdx = i;
            break;
          }
          if (braceDepth > 0) braceDepth -= 1;
        }
      }
      if (closeIdx === -1) closeIdx = firstDoubleBrace;
      if (closeIdx === -1) continue;

      out += input.slice(lastIndex, match.index);
      const op = match[1].toLowerCase();
      const k = match[2];
      const rawVal = input.slice(valStart, closeIdx);
      if (op === 'setvar') {
        setKey(k, rawVal);
      } else if (op === 'addvar') {
        const key = k.trim().slice(0, 80);
        if (key && !FORBIDDEN_KEYS.has(key)) {
          const deltaTrim = rawVal.trim();
          const delta = deltaTrim === '' ? NaN : Number(deltaTrim);
          let curRaw = Object.prototype.hasOwnProperty.call(next, key) ? next[key] : '';
          if (!Object.prototype.hasOwnProperty.call(next, key)) {
            const statObj = loadStatData();
            if (statObj) {
              const segs = key.startsWith('stat_data.') ? key.slice('stat_data.'.length).split('.') : key.split('.');
              const nestedVal = unwrapMvuTuple(getNestedJsonPath(statObj, segs));
              if (nestedVal !== undefined && nestedVal !== null) {
                curRaw = typeof nestedVal === 'string' ? nestedVal : String(nestedVal);
              }
            }
          }
          const curTrim = curRaw.trim();
          const curNum = curTrim === '' ? 0 : Number(curTrim);
          if (Number.isFinite(delta) && Number.isFinite(curNum)) {
            addKey(key, delta);
          } else {
            setKey(key, `${curRaw}${rawVal}`);
          }
        }
      } else {
        const key = k.trim().slice(0, 80);
        if (key && !FORBIDDEN_KEYS.has(key)) {
          const gvars = ensureGlobalVars();
          if (op === 'setglobalvar') {
            gvars[key] = rawVal.slice(0, MAX_TAVERN_VARIABLE_VALUE_LENGTH);
            globalVarsDirty = true;
          } else {
            const deltaTrim = rawVal.trim();
            const delta = deltaTrim === '' ? NaN : Number(deltaTrim);
            const curRaw = Object.prototype.hasOwnProperty.call(gvars, key) ? gvars[key] : '';
            const curTrim = curRaw.trim();
            const prev = curTrim === '' ? 0 : Number(curTrim);
            if (Number.isFinite(delta) && Number.isFinite(prev)) {
              const computed = Math.round((prev + delta) * 1000) / 1000;
              gvars[key] = String(computed);
            } else {
              gvars[key] = `${curRaw}${rawVal}`.slice(0, MAX_TAVERN_VARIABLE_VALUE_LENGTH);
            }
            globalVarsDirty = true;
          }
        }
      }
      lastIndex = closeIdx + 2;
      startRe.lastIndex = lastIndex;
    }
    out += input.slice(lastIndex);
    return out;
  };
  cleaned = applyMacroVarWrites(cleaned);
  if (globalVarsDirty && globalVarsCache) {
    saveGlobalTavernVariables(globalVarsCache);
  }

  return {
    nextVariables: next,
    changedKeys: [...changed],
    cleanedReply: cleaned.replace(/\n{3,}/g, '\n\n').trim(),
  };
};

export const buildTavernVariablesContext = (variables: TavernVariableMap): string => {
  const entries = Object.entries(normalizeTavernVariables(variables));
  if (entries.length === 0) return '';
  // 若有 stat_data，优先以紧凑 JSON 展示给模型，同时跳过冗余的 display_data 避免双份占上下文
  const lines = entries
    .filter(([k]) => !(k === 'display_data' && Object.prototype.hasOwnProperty.call(variables, 'stat_data')))
    .slice(0, 64)
    .map(([k, v]) => `- ${k}: ${v.slice(0, k === 'stat_data' ? 6_000 : 300)}`);
  return `【当前会话持久变量】\n${lines.join('\n')}`;
};

export const TAVERN_GLOBAL_VARS_STORAGE_KEY = 'ycy_tavern_global_vars_v1';

export const loadGlobalTavernVariables = (): TavernVariableMap => {
  if (typeof localStorage === 'undefined') return {};
  try {
    return normalizeTavernVariables(JSON.parse(localStorage.getItem(TAVERN_GLOBAL_VARS_STORAGE_KEY) || '{}'));
  } catch {
    return {};
  }
};

export const saveGlobalTavernVariables = (variables: TavernVariableMap): TavernVariableMap => {
  const normalized = normalizeTavernVariables(variables);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_GLOBAL_VARS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
};
