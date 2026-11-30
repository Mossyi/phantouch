/**
 * ST 1.19 Token 彩色切片可视化分词器（零外部依赖，适配中英日混排与移动端流畅渲染）
 *
 * 说明：
 * 模拟现代 BPE（tiktoken o200k_base / cl100k_base / DeepSeek / Claude）的子词切分视觉效果：
 * - 英文词组按前导空格 + 子词词干/后缀切分；
 * - 中文/日文表意文字按常见 1~2 字粒度切分；
 * - 数字按 1~3 位成组；
 * - 换行符单独标示为可视 `↵` 切片；
 * - 支持最大切片上限截断，确保大段设定在手机端也能 60fps 流畅渲染。
 */

export interface TavernTokenSlice {
  text: string;
  displayText: string;
  index: number;
  colorIndex: number;
  isNewline?: boolean;
}

export interface TavernTokenSlicePreview {
  slices: TavernTokenSlice[];
  totalSlices: number;
  truncated: boolean;
  charCount: number;
  cjkCount: number;
  latinWordCount: number;
}

export const TAVERN_TOKEN_SLICE_COLORS: readonly string[] = [
  'bg-pink-100/90 text-pink-900 border-pink-200/80',
  'bg-sky-100/90 text-sky-900 border-sky-200/80',
  'bg-amber-100/90 text-amber-900 border-amber-200/80',
  'bg-emerald-100/90 text-emerald-900 border-emerald-200/80',
  'bg-violet-100/90 text-violet-900 border-violet-200/80',
  'bg-cyan-100/90 text-cyan-900 border-cyan-200/80',
];

const CJK_CHAR_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const TOKEN_UNIT_RE = /\r\n|\n| ?[A-Za-z]+(?:'[A-Za-z]+)?| ?[0-9]{1,3}|[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]{1,2}|[ \t]+|./gu;

const splitLongLatinToken = (raw: string): string[] => {
  const leadingSpace = raw.startsWith(' ') ? ' ' : '';
  const body = leadingSpace ? raw.slice(1) : raw;
  if (body.length <= 7) return [raw];
  const parts: string[] = [];
  let offset = 0;
  while (offset < body.length) {
    const remaining = body.length - offset;
    const step = remaining > 8 ? 4 : remaining > 5 ? Math.ceil(remaining / 2) : remaining;
    const piece = body.slice(offset, offset + step);
    parts.push(offset === 0 ? `${leadingSpace}${piece}` : piece);
    offset += step;
  }
  return parts;
};

export const segmentTextForTokenPreview = (
  text: string,
  maxSlices = 400,
): TavernTokenSlicePreview => {
  const src = typeof text === 'string' ? text : '';
  if (!src) {
    return {
      slices: [],
      totalSlices: 0,
      truncated: false,
      charCount: 0,
      cjkCount: 0,
      latinWordCount: 0,
    };
  }

  const safeMax = Number.isFinite(maxSlices) ? maxSlices : 400;
  const limit = Math.max(1, Math.min(2000, Math.round(safeMax)));
  const slices: TavernTokenSlice[] = [];
  let totalSlices = 0;
  let cjkCount = 0;
  let latinWordCount = 0;

  for (const ch of src) {
    if (CJK_CHAR_RE.test(ch)) cjkCount += 1;
  }
  const latinWords = src.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g);
  latinWordCount = latinWords ? latinWords.length : 0;

  const rawUnits = src.match(TOKEN_UNIT_RE) || [];
  for (const unit of rawUnits) {
    const subTokens = /^ ?[A-Za-z]{8,}/.test(unit) ? splitLongLatinToken(unit) : [unit];
    for (const piece of subTokens) {
      const idx = totalSlices;
      totalSlices += 1;
      if (slices.length < limit) {
        const isNewline = piece === '\n' || piece === '\r\n';
        slices.push({
          text: piece,
          displayText: isNewline ? '↵' : piece.replace(/\t/g, '⇥'),
          index: idx,
          colorIndex: idx % TAVERN_TOKEN_SLICE_COLORS.length,
          ...(isNewline ? { isNewline: true } : {}),
        });
      }
    }
  }

  return {
    slices,
    totalSlices,
    truncated: totalSlices > limit,
    charCount: src.length,
    cjkCount,
    latinWordCount,
  };
};
