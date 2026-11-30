/**
 * 移动端触控「快捷排版条」纯函数引擎（对标 SillyTavern `input-md-formatting.js` + 手机端触控体验增强）
 *
 * 支持：
 * - 包裹/反包裹智能切换（选中文字或光标正处于已包裹空标签内时二次点击自动撤销）；
 * - 无选区时将光标精准置于成对符号正中央，免去手机端手动删占位词的繁琐；
 * - 行首引用 `> ` 多行批量开关；
 * - 宏标记 `{{user}}` / `{{char}}` 一键插入。
 */

export type TavernQuickFormatMode = 'wrap' | 'line_prefix' | 'insert';

export interface TavernQuickFormatAction {
  id: string;
  label: string;
  title: string;
  mode: TavernQuickFormatMode;
  prefix: string;
  suffix?: string;
  toneClass: string;
}

export const TAVERN_QUICK_FORMAT_ACTIONS: readonly TavernQuickFormatAction[] = [
  {
    id: 'action',
    label: '*动作*',
    title: '动作/旁白斜体（支持再次点击取消包裹）',
    mode: 'wrap',
    prefix: '*',
    suffix: '*',
    toneClass: 'bg-pink-50 text-pink-700 border-pink-200/80 active:bg-pink-100',
  },
  {
    id: 'dialogue_corner',
    label: '「对白」',
    title: '轻小说直角引号对白',
    mode: 'wrap',
    prefix: '「',
    suffix: '」',
    toneClass: 'bg-rose-50 text-rose-700 border-rose-200/80 active:bg-rose-100',
  },
  {
    id: 'dialogue_cn',
    label: '“台词”',
    title: '中文双引号台词',
    mode: 'wrap',
    prefix: '“',
    suffix: '”',
    toneClass: 'bg-amber-50 text-amber-800 border-amber-200/80 active:bg-amber-100',
  },
  {
    id: 'thought',
    label: '（心理）',
    title: '内心独白括号',
    mode: 'wrap',
    prefix: '（',
    suffix: '）',
    toneClass: 'bg-violet-50 text-violet-700 border-violet-200/80 active:bg-violet-100',
  },
  {
    id: 'bold',
    label: '**强调**',
    title: 'Markdown 加粗强调',
    mode: 'wrap',
    prefix: '**',
    suffix: '**',
    toneClass: 'bg-slate-100 text-slate-800 border-slate-200 active:bg-slate-200 font-black',
  },
  {
    id: 'strike',
    label: '~~删除~~',
    title: 'Markdown 删除线',
    mode: 'wrap',
    prefix: '~~',
    suffix: '~~',
    toneClass: 'bg-slate-100 text-slate-500 border-slate-200 line-through active:bg-slate-200',
  },
  {
    id: 'quote',
    label: '> 引用',
    title: '切换当前行/选中行的 Markdown 引用前缀',
    mode: 'line_prefix',
    prefix: '> ',
    toneClass: 'bg-sky-50 text-sky-700 border-sky-200/80 active:bg-sky-100',
  },
  {
    id: 'ooc',
    label: '((OOC))',
    title: '场外导演指令 / Out Of Character',
    mode: 'wrap',
    prefix: '((OOC: ',
    suffix: '))',
    toneClass: 'bg-indigo-50 text-indigo-700 border-indigo-200/80 active:bg-indigo-100',
  },
  {
    id: 'macro_user',
    label: '{{user}}',
    title: '插入玩家角色名宏',
    mode: 'insert',
    prefix: '{{user}}',
    toneClass: 'bg-cyan-50 text-cyan-700 border-cyan-200/80 font-mono active:bg-cyan-100',
  },
  {
    id: 'macro_char',
    label: '{{char}}',
    title: '插入当前角色名宏',
    mode: 'insert',
    prefix: '{{char}}',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 font-mono active:bg-emerald-100',
  },
];

export interface QuickFormatResult {
  nextValue: string;
  nextSelectionStart: number;
  nextSelectionEnd: number;
  unwrapped: boolean;
}

export const applyQuickFormatToInput = (
  value: string,
  selectionStart: number,
  selectionEnd: number,
  action: Pick<TavernQuickFormatAction, 'mode' | 'prefix' | 'suffix'>,
): QuickFormatResult => {
  const src = String(value ?? '');
  const start = Math.max(0, Math.min(src.length, Math.min(selectionStart, selectionEnd)));
  const end = Math.max(start, Math.min(src.length, Math.max(selectionStart, selectionEnd)));

  if (action.mode === 'insert') {
    const token = action.prefix || '';
    const nextValue = `${src.slice(0, start)}${token}${src.slice(end)}`;
    const cursor = start + token.length;
    return {
      nextValue,
      nextSelectionStart: cursor,
      nextSelectionEnd: cursor,
      unwrapped: false,
    };
  }

  if (action.mode === 'line_prefix') {
    const linePrefix = action.prefix || '> ';
    const lineStart = start === 0 ? 0 : src.lastIndexOf('\n', start - 1) + 1;
    const rawLineEnd = src.indexOf('\n', end);
    const lineEnd = rawLineEnd === -1 ? src.length : rawLineEnd;
    const block = src.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const nonEmptyLines = lines.filter((l) => l.length > 0);
    const allPrefixed = (nonEmptyLines.length > 0 ? nonEmptyLines : lines).every((l) => l.startsWith(linePrefix));

    const updatedLines = lines.map((line) => (
      allPrefixed
        ? (line.startsWith(linePrefix) ? line.slice(linePrefix.length) : line)
        : `${linePrefix}${line}`
    ));
    const replacement = updatedLines.join('\n');
    const nextValue = `${src.slice(0, lineStart)}${replacement}${src.slice(lineEnd)}`;
    const deltaFirst = allPrefixed ? -linePrefix.length : linePrefix.length;
    const nextStart = Math.max(lineStart, start + deltaFirst);
    const nextEnd = Math.max(nextStart, end + (replacement.length - block.length));
    return {
      nextValue,
      nextSelectionStart: nextStart,
      nextSelectionEnd: nextEnd,
      unwrapped: allPrefixed,
    };
  }

  const prefix = action.prefix || '';
  const suffix = action.suffix ?? prefix;
  const pLen = prefix.length;
  const sLen = suffix.length;

  // 1. 选区外部紧贴同符号：执行反包裹
  const hasSurrounding =
    start >= pLen
    && end + sLen <= src.length
    && src.slice(start - pLen, start) === prefix
    && src.slice(end, end + sLen) === suffix;

  if (hasSurrounding) {
    const inner = src.slice(start, end);
    const nextValue = `${src.slice(0, start - pLen)}${inner}${src.slice(end + sLen)}`;
    return {
      nextValue,
      nextSelectionStart: start - pLen,
      nextSelectionEnd: end - pLen,
      unwrapped: true,
    };
  }

  // 2. 选区内部首尾就是该符号：执行反包裹
  if (start !== end) {
    const selected = src.slice(start, end);
    if (selected.startsWith(prefix) && selected.endsWith(suffix) && selected.length >= pLen + sLen) {
      const inner = selected.slice(pLen, selected.length - sLen);
      const nextValue = `${src.slice(0, start)}${inner}${src.slice(end)}`;
      return {
        nextValue,
        nextSelectionStart: start,
        nextSelectionEnd: start + inner.length,
        unwrapped: true,
      };
    }

    // 保留尾随空格在符号之外，更贴合中英文混排手感
    let body = selected;
    let trailingSpace = '';
    if (body.endsWith(' ') && body.trim().length > 0) {
      trailingSpace = ' ';
      body = body.slice(0, -1);
    }
    const nextValue = `${src.slice(0, start)}${prefix}${body}${suffix}${trailingSpace}${src.slice(end)}`;
    return {
      nextValue,
      nextSelectionStart: start + pLen,
      nextSelectionEnd: start + pLen + body.length,
      unwrapped: false,
    };
  }

  // 3. 无选区：插入成对符号并将光标居中，手机端可直接打字
  const nextValue = `${src.slice(0, start)}${prefix}${suffix}${src.slice(end)}`;
  return {
    nextValue,
    nextSelectionStart: start + pLen,
    nextSelectionEnd: start + pLen,
    unwrapped: false,
  };
};

/** Ordinary chat text, including trailing parentheses, is never unwrapped. */
export const unwrapTavernOocMessage = (content: string, isOoc?: boolean): string =>
  isOoc ? (/^\(OOC:\s*([\s\S]*)\)$/.exec(content)?.[1] ?? content) : content;
