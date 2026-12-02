export interface TavernInlineQrButton {
  label: string;
  target: string;
}

const MAX_INLINE_QR_BUTTONS = 12;

/**
 * 安全解析 AI 正文内嵌的社区互动按钮标记：
 * - `[QR: 名称]` 或 `[QR: 显示名 | 目标脚本名]`
 * - `<qr-btn>名称</qr-btn>` 或 `<qr-btn target="目标名">显示名</qr-btn>`
 * 严格纯文本解析，不执行任何 HTML/JS。
 */
export const extractInlineQrButtons = (text: string): TavernInlineQrButton[] => {
  if (!text) return [];
  const out: TavernInlineQrButton[] = [];
  const seen = new Set<string>();

  const pushButton = (rawLabel: string, rawTarget?: string) => {
    if (out.length >= MAX_INLINE_QR_BUTTONS) return;
    const label = rawLabel.replace(/[\r\n<>]+/g, ' ').trim().slice(0, 48);
    const target = (rawTarget || rawLabel).replace(/[\r\n<>]+/g, ' ').trim().slice(0, 64);
    if (!label || !target) return;
    const key = `${label.toLowerCase()}::${target.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ label, target });
  };

  // 1. [QR: ...] 语法
  const bracketRe = /\[\s*QR\s*:\s*([^\]\r\n]{1,120})\]/gi;
  let m: RegExpExecArray | null;
  while ((m = bracketRe.exec(text)) !== null) {
    const inner = m[1].trim();
    const pipeIdx = inner.indexOf('|');
    if (pipeIdx >= 0) {
      pushButton(inner.slice(0, pipeIdx), inner.slice(pipeIdx + 1));
    } else {
      pushButton(inner, inner);
    }
  }

  // 2. <qr-btn [target="..."]>...</qr-btn> 语法
  const tagRe = /<\s*qr-btn(?:\s+[^>]*?(?:target|qr)\s*=\s*["']([^"'\r\n]{1,64})["'][^>]*)?\s*>([^<\r\n]{1,64})<\s*\/\s*qr-btn\s*>/gi;
  while ((m = tagRe.exec(text)) !== null) {
    pushButton(m[2], m[1] || m[2]);
  }

  return out;
};

/**
 * 在展示正文前剥离已提取为交互胶囊的 `[QR: ...]` / `<qr-btn>` 原生标记，避免重复显示。
 */
export const stripInlineQrButtonTokens = (text: string): string => {
  if (!text) return text;
  return text
    .replace(/\[\s*QR\s*:\s*[^\]\r\n]{1,120}\]/gi, '')
    .replace(/<\s*qr-btn(?:\s+[^>]*)?\s*>[^<\r\n]{1,64}<\s*\/\s*qr-btn\s*>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};
