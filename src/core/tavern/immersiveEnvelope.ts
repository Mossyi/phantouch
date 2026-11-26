/** Pure wire-format helpers shared by rendering, history, memory and speech. */
import { IMMERSIVE_PLAYER_KEYS } from './immersivePlayerStatus';

export const IMMERSIVE_START = '<<<YCY_IMMERSIVE>>>';
export const IMMERSIVE_END = '<<<END_YCY_IMMERSIVE>>>';

export interface ImmersiveEnvelope {
  body: string;
  record: Record<string, unknown> | null;
  hasMarkup: boolean;
}

const START_MARKER_SOURCE = '<{1,4}\\s*YCY[_\\s-]*IMMERSIVE(?!\\s*[_\\s-]*END\\b)\\s*>{0,4}';
const END_MARKER_AT_REGEX = /^<{1,4}\s*(?:END[_\s-]*YCY[_\s-]*IMMERSIVE|YCY[_\s-]*IMMERSIVE[_\s-]*END|\/\s*YCY[_\s-]*IMMERSIVE)\s*>{0,4}/i;
const PARTIAL_END_PREFIXES = [
  '<<<END_YCY_IMMERSIVE>>>',
  '<<<YCY_IMMERSIVE_END>>>',
  '<<</YCY_IMMERSIVE>>>',
  '<<END_YCY_IMMERSIVE>>',
  '<</YCY_IMMERSIVE>>',
  '</YCY_IMMERSIVE>',
];

const IMMERSIVE_KNOWN_KEYS = new Set([
  'date', 'weekday', 'season', 'clock', 'time', 'place',
  'affection', 'desire', 'lust', 'outfit', 'mood', 'inner',
  'physical', 'playerState', 'groupTitle', 'groupTime',
  'group', 'sketch', 'moves', 'presetDetails', 'status',
  ...IMMERSIVE_PLAYER_KEYS,
]);

const IMMERSIVE_SIGNATURE_KEYS = new Set([
  'affection', 'desire', 'lust', 'playerState',
  'groupTitle', 'groupTime', 'moves', 'sketch',
  'inner', 'outfit', 'presetDetails',
  ...IMMERSIVE_PLAYER_KEYS,
]);

const isPlainObject = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

const partialStart = (text: string): number => {
  const triple = text.lastIndexOf('<<<');
  if (triple >= 0) {
    const tail = text.slice(triple).replace(/\s/g, '').toUpperCase();
    if (tail.length >= 3 && IMMERSIVE_START.startsWith(tail)) return triple;
  }
  const double = text.lastIndexOf('<<');
  if (double >= 0) {
    const tail = text.slice(double).replace(/\s/g, '').toUpperCase();
    if (tail.length >= 3 && '<<YCY_IMMERSIVE>>'.startsWith(tail)) return double;
  }
  return -1;
};

const isPartialEndTail = (rawTail: string): boolean => {
  const tail = rawTail.replace(/\s/g, '').toUpperCase();
  if (!tail) return true;
  if (/^<{1,4}$/.test(tail)) return true;
  return PARTIAL_END_PREFIXES.some((marker) => marker.startsWith(tail));
};

const endOutsideString = (text: string, start: number): { index: number; length: number } | null => {
  let quoted = false;
  let escaped = false;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (escaped) { escaped = false; continue; }
    if (quoted && char === '\\') { escaped = true; continue; }
    if (char === '"') quoted = !quoted;
    if (!quoted && char === '<') {
      const match = END_MARKER_AT_REGEX.exec(text.slice(index, index + 64));
      if (match) return { index, length: match[0].length };
    }
  }
  return null;
};

/**
 * 容错修复大模型常见 JSON 小瑕疵（不破坏合法字符串）：
 * - 字符串字面量内未转义的原始换行 / 回车 / 制表符（如多行 sketch）
 * - 尾逗号（如 `"moves":["a",],}`）
 * - 块外单行/多行注释
 */
const repairJsonText = (input: string): string => {
  let out = '';
  let inString = false;
  let escaped = false;
  const len = input.length;

  for (let i = 0; i < len; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inString = false;
        continue;
      }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') {
        if (input[i + 1] === '\n') i += 1;
        out += '\\n';
        continue;
      }
      if (ch === '\t') { out += '\\t'; continue; }
      if (ch.charCodeAt(0) < 0x20) { out += ' '; continue; }
      out += ch;
      continue;
    }

    if (ch === '"') {
      out += ch;
      inString = true;
      continue;
    }
    if (ch === '/' && input[i + 1] === '/') {
      i += 2;
      while (i < len && input[i] !== '\n') i += 1;
      if (i < len) out += '\n';
      continue;
    }
    if (ch === '/' && input[i + 1] === '*') {
      i += 2;
      while (i < len - 1 && !(input[i] === '*' && input[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < len) {
        const next = input[j];
        if (next === ' ' || next === '\t' || next === '\r' || next === '\n') { j += 1; continue; }
        if (next === '/' && input[j + 1] === '/') {
          j += 2;
          while (j < len && input[j] !== '\n') j += 1;
          continue;
        }
        if (next === '/' && input[j + 1] === '*') {
          j += 2;
          while (j < len - 1 && !(input[j] === '*' && input[j + 1] === '/')) j += 1;
          j += 2;
          continue;
        }
        break;
      }
      if (j < len && (input[j] === '}' || input[j] === ']')) {
        continue;
      }
    }
    out += ch;
  }

  return out;
};

const parseImmersiveJsonBlock = (rawBlock: string): Record<string, unknown> | null => {
  if (!rawBlock || rawBlock.length > 80_000) return null;
  let candidate = rawBlock.trim();
  const fenced = candidate.match(/^`{3,}(?:jsonc?|json5|javascript|js|text|txt)?[ \t]*\r?\n?([\s\S]*?)\r?\n?[ \t]*`{3,}$/i);
  if (fenced) candidate = fenced[1].trim();
  // 允许仅有简短语言标签前缀（如 `json\n{...}` 或未闭合的开围栏），但绝不跳过正文或另一个起始标记去吞掉剧情文本
  candidate = candidate.replace(/^(?:`{3,}\s*)?(?:jsonc?|json5|javascript|js|text|txt)?[ \t]*:?[ \t]*\r?\n?(?=\{)/i, '').trim();
  candidate = candidate.replace(/\r?\n?[ \t]*`{3,}[ \t]*$/, '').trim();
  if (!candidate.startsWith('{') || !candidate.endsWith('}')) return null;

  try {
    const direct: unknown = JSON.parse(candidate);
    if (isPlainObject(direct)) return direct;
  } catch { /* Fall through to relaxed repair. */ }

  try {
    const repaired: unknown = JSON.parse(repairJsonText(candidate));
    if (isPlainObject(repaired)) return repaired;
  } catch { /* Malformed metadata must never hide readable prose. */ }
  return null;
};

const findBalancedJsonObject = (text: string, fromIndex: number): { start: number; end: number } | null => {
  let pos = fromIndex;
  while (pos < text.length && /\s/.test(text[pos])) pos += 1;
  // 允许起始标记后先出现 ```json 代码围栏
  const openFence = /^`{3,}(?:jsonc?|json5|javascript|js|text|txt)?[ \t]*\r?\n?/i.exec(text.slice(pos, pos + 40));
  if (openFence) {
    pos += openFence[0].length;
    while (pos < text.length && /\s/.test(text[pos])) pos += 1;
  }
  if (pos >= text.length || text[pos] !== '{') return null;

  let depth = 0;
  let quoted = false;
  let escaped = false;
  const limit = Math.min(text.length, pos + 80_000);
  for (let i = pos; i < limit; i++) {
    const ch = text[i];
    if (quoted) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === '{') { depth += 1; continue; }
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) return { start: pos, end: i + 1 };
    }
  }
  return null;
};

/** Keep prose on both sides of complete blocks, including legacy continuations. */
export const splitImmersiveReply = (raw: string): ImmersiveEnvelope => {
  const text = typeof raw === 'string' ? raw : '';
  const startPattern = new RegExp(START_MARKER_SOURCE, 'gi');
  const innerStartPattern = new RegExp(START_MARKER_SOURCE, 'i');
  const parts: string[] = [];
  let cursor = 0;
  let record: Record<string, unknown> | null = null;
  let hasMarkup = false;
  let match: RegExpExecArray | null;
  while ((match = startPattern.exec(text))) {
    hasMarkup = true;
    parts.push(text.slice(cursor, match.index));
    const contentStart = startPattern.lastIndex;
    const end = endOutsideString(text, contentStart);
    if (!end) {
      // 模型偶尔漏写结束标记或刚好在 } 后停下：仅当 JSON 对象本身括号闭合且合法时抢救，未闭合流式残片仍安全隐藏
      const balanced = findBalancedJsonObject(text, contentStart);
      if (balanced) {
        const parsed = parseImmersiveJsonBlock(text.slice(balanced.start, balanced.end));
        if (parsed) {
          record = parsed;
          let after = balanced.end;
          const closeFence = /^[ \t]*\r?\n?`{3,}[ \t]*/.exec(text.slice(after, after + 32));
          if (closeFence) after += closeFence[0].length;
          const trailing = text.slice(after);
          if (isPartialEndTail(trailing)) {
            cursor = text.length;
            break;
          }
          cursor = after;
          startPattern.lastIndex = cursor;
          continue;
        }
      }
      if (innerStartPattern.test(text.slice(contentStart))) {
        cursor = contentStart;
        startPattern.lastIndex = contentStart;
        continue;
      }
      cursor = text.length;
      break;
    }
    const block = text.slice(contentStart, end.index);
    const parsed = parseImmersiveJsonBlock(block);
    if (parsed) {
      record = parsed;
    } else {
      // 若正文或引用里先出现了一次孤立的起始标记，后方才是真正的数据块，不要吞掉中间正文与真正的数据块
      if (innerStartPattern.test(block)) {
        cursor = contentStart;
        startPattern.lastIndex = contentStart;
        continue;
      }
    }
    cursor = end.index + end.length;
    startPattern.lastIndex = cursor;
  }
  const rest = text.slice(cursor);
  const partial = partialStart(rest);
  if (partial >= 0) hasMarkup = true;
  parts.push(partial >= 0 ? rest.slice(0, partial) : rest);
  return { body: parts.map(part => part.trim()).filter(Boolean).join('\n\n'), record, hasMarkup };
};

const hasStrongImmersiveSchema = (record: Record<string, unknown>): boolean => {
  const merged = isPlainObject(record.status) ? { ...record, ...record.status } : record;
  let knownCount = 0;
  let signatureCount = 0;
  for (const key of Object.keys(merged)) {
    if (IMMERSIVE_KNOWN_KEYS.has(key)) knownCount += 1;
    if (IMMERSIVE_SIGNATURE_KEYS.has(key)) signatureCount += 1;
  }
  return knownCount >= 3 && signatureCount >= 1;
};

const HISTORY_STATUS_KEY_MAP: Record<string, string> = {
  ...Object.fromEntries(IMMERSIVE_PLAYER_KEYS.map(key => [key.toLowerCase(), key])),
  time: 'time', '时间': 'time',
  date: 'date', '日期': 'date',
  weekday: 'weekday', '星期': 'weekday',
  season: 'season', '季节': 'season',
  clock: 'clock', '时刻': 'clock', '时钟': 'clock',
  place: 'place', '地点': 'place', '位置': 'place',
  outfit: 'outfit', '穿着': 'outfit', '服装': 'outfit',
  mood: 'mood', '心情': 'mood', '情绪': 'mood',
  inner: 'inner', '内心': 'inner', '内心想法': 'inner', '心理': 'inner',
  physical: 'physical', '生理状态': 'physical', '身体状态': 'physical',
  playerstate: 'playerState', '你的状态': 'playerState', '玩家状态': 'playerState',
  '玩家身份': 'playerIdentity', '玩家位置': 'playerLocation', '玩家穿着': 'playerOutfit',
  '玩家随身物品': 'playerInventory', '玩家身体状况': 'playerCondition',
  affection: 'affection', '好感度': 'affection',
  desire: 'desire', '欲望值': 'desire', '欲望': 'desire',
};

/**
 * 仅在沉浸模式激活回合使用的兜底抢救：
 * 1. 已包含可解析的标记块则原样返回；
 * 2. 若模型漏写 <<<YCY_IMMERSIVE>>> 标记但在末尾输出了带沉浸结构签名的 JSON 块，将其包装为标准标记块；
 * 3. 若模型误模仿历史投影输出了末尾【本轮剧情状态】键值块，提取结构化状态并避免原文泄露到气泡中。
 */
export const rescueImmersiveReply = (raw: string): string => {
  if (typeof raw !== 'string' || !raw.trim()) return raw || '';
  const initial = splitImmersiveReply(raw);
  if (initial.record) return raw;

  // 1. 抢救末尾围栏 JSON 块（仅检查最后一个闭合代码块，避免跨块误匹配）
  const trimmedEnd = raw.trimEnd();
  if (trimmedEnd.endsWith('```')) {
    const closeIdx = trimmedEnd.lastIndexOf('```');
    const openIdx = trimmedEnd.lastIndexOf('```', closeIdx - 1);
    if (openIdx >= 0) {
      const beforeOpen = trimmedEnd.slice(0, openIdx);
      if (!beforeOpen || /\r?\n[ \t]*$/.test(beforeOpen)) {
        const innerFence = trimmedEnd.slice(openIdx, closeIdx + 3);
        const parsed = parseImmersiveJsonBlock(innerFence);
        const prose = beforeOpen.trim();
        if (parsed && hasStrongImmersiveSchema(parsed) && (prose || typeof parsed.body === 'string')) {
          return composeImmersiveEnvelope(prose, parsed);
        }
      }
    }
  }

  // 2. 抢救末尾裸 JSON 对象（换行后以 { 开头并以 } 结尾）
  if (trimmedEnd.endsWith('}')) {
    const newlineBracePositions: number[] = [];
    const lineStartPattern = /\r?\n[ \t]*\{/g;
    let lineMatch: RegExpExecArray | null;
    while ((lineMatch = lineStartPattern.exec(trimmedEnd))) {
      newlineBracePositions.push(lineMatch.index + lineMatch[0].length - 1);
    }
    for (let idx = newlineBracePositions.length - 1; idx >= Math.max(0, newlineBracePositions.length - 6); idx -= 1) {
      const braceStart = newlineBracePositions[idx];
      const candidate = trimmedEnd.slice(braceStart);
      if (candidate.length > 80_000) continue;
      const parsed = parseImmersiveJsonBlock(candidate);
      if (!parsed || !hasStrongImmersiveSchema(parsed)) continue;
      const prose = trimmedEnd.slice(0, braceStart).trim();
      if (prose || typeof parsed.body === 'string') {
        return composeImmersiveEnvelope(prose, parsed);
      }
    }
  }

  // 3. 抢救模型模仿历史上下文输出的末尾【本轮剧情状态】块
  const historyStatusMatch = raw.match(/(?:\r?\n|^)[ \t]*【本轮(?:剧情状态|玩家状态|场景与玩家状态)】[ \t]*\r?\n([\s\S]{6,4000})$/);
  if (historyStatusMatch && historyStatusMatch.index !== undefined) {
    const prose = raw.slice(0, historyStatusMatch.index).trim();
    if (prose) {
      const record: Record<string, unknown> = {};
      let recognized = 0;
      for (const line of historyStatusMatch[1].split(/\r?\n/)) {
        const kv = line.match(/^\s*[-•*]?\s*([a-zA-Z\u4e00-\u9fff]+)(?:\s*[（(][^）)]{1,20}[）)])?\s*[:：]\s*(.+?)\s*$/);
        if (!kv) continue;
        const mapped = HISTORY_STATUS_KEY_MAP[kv[1].toLowerCase()] || HISTORY_STATUS_KEY_MAP[kv[1]];
        if (!mapped) continue;
        const val = kv[2].trim();
        if (!val) continue;
        if (mapped === 'affection' || mapped === 'desire') {
          const numMatch = val.match(/-?\d+(?:\.\d+)?/);
          if (numMatch) {
            record[mapped] = Number(numMatch[0]);
            recognized += 1;
          }
        } else {
          record[mapped] = val;
          recognized += 1;
        }
      }
      if (recognized >= 2) {
        return composeImmersiveEnvelope(prose, record);
      }
    }
  }

  return raw;
};

export const immersiveBodyText = (raw: string): string => {
  const split = splitImmersiveReply(raw);
  return split.hasMarkup ? split.body : raw;
};

export const composeImmersiveEnvelope = (body: string, record: Record<string, unknown>): string => {
  const cleanBody = body.trim();
  const block = `${IMMERSIVE_START}\n${JSON.stringify(record)}\n${IMMERSIVE_END}`;
  return cleanBody ? `${cleanBody}\n\n${block}` : block;
};

const TRUNCATED_STRING_KEYS = [
  'date', 'weekday', 'season', 'clock', 'time', 'place',
  'outfit', 'mood', 'inner', 'physical',
  'groupTitle', 'groupTime', 'sketch',
  ...IMMERSIVE_PLAYER_KEYS,
] as const;

/**
 * 抢救因 maxTokens 截断而未闭合的 `<<<YCY_IMMERSIVE>>>{...` JSON 块，
 * 提取出所有已经完整闭合的键值字段与干净正文，防止截断导致整轮退回普通气泡。
 */
export const rescueTruncatedImmersiveJson = (
  raw: string,
): { body: string; record: Record<string, unknown> } | null => {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  // 匹配最后一个起始标记，避免含历史完整沉浸块的续写消息在末尾截断时吞掉中间正文
  const startRe = new RegExp(START_MARKER_SOURCE, 'gi');
  let lastStartMatch: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = startRe.exec(raw)) !== null) {
    lastStartMatch = m;
  }
  if (!lastStartMatch || lastStartMatch.index === undefined) return null;

  const prefixText = raw.slice(0, lastStartMatch.index);
  const body = splitImmersiveReply(prefixText).body;
  const tail = raw.slice(lastStartMatch.index + lastStartMatch[0].length).trim();
  const braceIdx = tail.indexOf('{');
  if (braceIdx === -1) return null;
  const jsonSlice = tail.slice(braceIdx, braceIdx + 40_000);

  const record: Record<string, unknown> = {};
  let found = 0;

  for (const field of TRUNCATED_STRING_KEYS) {
    const pattern = new RegExp(`"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`);
    const m = pattern.exec(jsonSlice);
    if (m) {
      try {
        record[field] = JSON.parse(`"${m[1]}"`);
      } catch {
        record[field] = m[1].replace(/\\n/g, '\n');
      }
      found += 1;
    }
  }

  for (const numField of ['affection', 'desire', 'lust'] as const) {
    const pattern = new RegExp(`"${numField}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`);
    const m = pattern.exec(jsonSlice);
    if (m) {
      record[numField] = Number(m[1]);
      found += 1;
    }
  }

  const movesMatch = /"moves"\s*:\s*\[([^\]]*)\]/.exec(jsonSlice);
  if (movesMatch) {
    try {
      const parsedMoves = JSON.parse(`[${movesMatch[1]}]`);
      if (Array.isArray(parsedMoves)) {
        record.moves = parsedMoves;
        found += 1;
      }
    } catch {}
  }

  if (found === 0 && !body) return null;
  return { body, record };
};

export const transformImmersiveBody = (raw: string, transform: (body: string) => string): string => {
  const envelope = splitImmersiveReply(raw);
  if (!envelope.hasMarkup) return transform(raw);
  const body = transform(envelope.body);
  return envelope.record ? composeImmersiveEnvelope(body, envelope.record) : body;
};

/** Model history contains prose only. Display panels never become story facts. */
export const immersiveHistoryText = immersiveBodyText;
