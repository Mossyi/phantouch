const CODE_SHIELD_OPEN = '\uE002YCYCODE';
const CODE_SHIELD_CLOSE = '\uE003';
const SHIELD_THINK_CLOSE_RE = /<+\/+\s*(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?:\s*>+|\b)/i;
const SHIELD_THINK_OPEN_RE = /<+(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?=\s|>)/i;
export const shieldNonThinkingCode = (raw: string, isStreaming = false): { shielded: string; restore: (s: string) => string } => {
  if (!raw.includes('`')) return { shielded: raw, restore: (s) => s };
  const slots: string[] = [];
  const stash = (full: string) => {
    // 若代码片段跨过了未配对的 `</think>` 闭合标签（例如思考块内部有未闭合反引号并与正文反引号错配），禁止屏蔽以免吞掉思考闭合标签
    if (SHIELD_THINK_CLOSE_RE.test(full) && !SHIELD_THINK_OPEN_RE.test(full)) {
      return full;
    }
    const idx = slots.push(full) - 1;
    return `${CODE_SHIELD_OPEN}${idx}${CODE_SHIELD_CLOSE}`;
  };
  let out = raw.replace(/```(?!(?:thinking|think|thought|reasoning)(?=[ \t]*\r?\n))[^\r\n]*\r?\n[\s\S]*?```/gi, stash);
  if (isStreaming) {
    out = out.replace(/```(?!(?:thinking|think|thought|reasoning)(?=[ \t]*\r?\n))[^\r\n]*\r?\n[\s\S]*$/i, stash);
  }
  out = out.replace(/`[^`\r\n]+`/g, stash);
  if (slots.length === 0) return { shielded: raw, restore: (s) => s };
  return {
    shielded: out,
    restore: (s: string) => s.replace(/\uE002YCYCODE(\d+)\uE003/g, (_, i) => slots[Number(i)] ?? ''),
  };
};
