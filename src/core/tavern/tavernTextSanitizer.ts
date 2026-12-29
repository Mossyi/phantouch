/**
 * Tavern Text Sanitizer & Deduplication Engine
 * 针对现代大模型（DeepSeek-R1、豆包/火山引擎 Ark、Claude 思考模式、OpenAI 代理等）
 * 彻底过滤各类思考标签、未闭合泄露标签（如 </think_never_used_UUID>）、多重尖括号（<<think>）、
 * 内部硬件指令、多重状态标签，并消除大模型在局部生成或无缝续写中的循环重复内容。
 */

import { shieldNonThinkingCode } from './tavernCodeShield';
import { composeImmersiveEnvelope, immersiveBodyText, splitImmersiveReply } from './immersiveEnvelope';

// Wave 54: 内联极简 RPG 标签剥离正则，解除 tavern-text-core / ai-client 对 tavern-rpg-legacy 的静态依赖
const RPG_BLOCK_REGEX = /<!--\s*RPG\b[\s\S]*?-->/gi;
const RPG_UNCLOSED_REGEX = /<!--\s*RPG\b[\s\S]*$/i;
const RPG_ALT_BLOCK_REGEX = /<\s*RPG\s*>[\s\S]*?<\/\s*RPG\s*>/gi;
const STREAMING_PARTIAL_RPG_COMMENT = /<!?-{0,2}\s*(?:R(?:P(?:G)?)?)?$/i;
const stripRpgTags = (text: string, isStreaming = false): string => {
  if (!text) return '';
  let result = text.replace(RPG_BLOCK_REGEX, '').replace(RPG_ALT_BLOCK_REGEX, '').replace(RPG_UNCLOSED_REGEX, '');
  if (isStreaming) result = result.replace(STREAMING_PARTIAL_RPG_COMMENT, '');
  return result;
};

// 匹配成对的思考/推理块（支持多重尖括号，如 <<think>...</think>>、Claude/Gemini <thinking>/<thought>、豆包 <seed:think>、HTML实体 &lt;think&gt;，以及特殊模型令牌）
// 严格要求标签名边界，避免误杀 <thoughts>/<thinker> 或 ```thinkphp 代码块；使用内层优先循环处理同名嵌套块防泄露
const THINK_TAG_ALT = 'thinking|think|thought|reasoning|lsp_thinking|seed:think';
const THINK_INNERMOST_BLOCK_REGEX = /<+(thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?=\s|>)[^>]*>(?:(?!<+\1(?:_never_used_[a-zA-Z0-9_-]*)?(?=\s|>))[\s\S])*?(?:<+\/+\s*\1(?:_never_used_[a-zA-Z0-9_-]*)?\s*>+|<+\/+\s*\1_never_used_[a-zA-Z0-9_-]*)/gi;
const ESCAPED_THINK_BLOCK_REGEX = /&lt;+(thinking|think|thought|reasoning|lsp_thinking|seed:think)(?=\s|&gt;)[^&]*&gt;[\s\S]*?&lt;+\/+\s*\1\s*&gt;/gi;
const BRACKET_THINK_BLOCK_REGEX = /\[(?:THINKING|THINK|thought|reasoning)\][\s\S]*?\[\/(?:THINKING|THINK|thought|reasoning)\]/gi;
const SPECIAL_TOKEN_THINK_REGEX = /(?:<\|(?:begin_of_thought|thought|thinking)\|?>[\s\S]*?<\|(?:end_of_thought|thought|thinking)\|?>|<\|channel>thought\s*[\s\S]*?<channel\|>|(?:<\|start\|>assistant)?<\|channel\|>analysis<\|message\|>[\s\S]*?(?:<\|start\|>assistant)?<\|channel\|>final<\|message\|>)/gi;
const MARKDOWN_THINK_REGEX = /```(?:thinking|think|thought|reasoning)(?=[ \t]*\r?\n)[\s\S]*?```/gi;

// 流式传输、网络截断或模型耗尽 Token 时，出现于任何位置尚未闭合的思考块（彻底切除其后所有泄漏内容）
const UNCLOSED_THINK_ANYWHERE_REGEX = /(?:<+(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?=\s|>)[^>]*>|&lt;+(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?=\s|&gt;)[^&]*&gt;|<\|(?:begin_of_thought|thought|thinking)\|?>|<\|channel>thought(?:\s|$)|(?:<\|start\|>assistant)?<\|channel\|>analysis<\|message\|>|\[(?:THINKING|THINK|thought|reasoning)\]|```(?:thinking|think|thought|reasoning)(?=[ \t]*\r?\n))[\s\S]*$/i;

// 流式传输中从首部开始尚未闭合的思考块，或模型异常截断时从头到尾未闭合的纯思考内容
const STREAMING_UNCLOSED_THINK_START = /^\s*(?:<+(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?=\s|>)[^>]*>|&lt;+(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?=\s|&gt;)[^&]*&gt;|<\|(?:begin_of_thought|thought|thinking)\|?>|<\|channel>thought(?:\s|$)|(?:<\|start\|>assistant)?<\|channel\|>analysis<\|message\|>|\[(?:THINKING|THINK|thought|reasoning)\]|```(?:thinking|think|thought|reasoning)(?=[ \t]*\r?\n))[\s\S]*$/i;

// 匹配任何形式的孤立、残留或未闭合 think/thinking/thought/reasoning/seed:think/Gemma4/Harmony 标签（严格标签名边界，不误杀 <thoughts>）
const DANGLING_THINK_TAG_REGEX = /(?:<+\/?\s*(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)_never_used_[a-zA-Z0-9_-]*>*|<+\/?\s*(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?=\s|>)[^>]*>+|&lt;+\/?\s*(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?=\s|&gt;)[^&]*&gt;+|<\|(?:begin_of_thought|end_of_thought|thought|thinking|im_start|im_end)\|?>*|<\|channel>thought|<channel\|>|(?:<\|start\|>assistant)?<\|channel\|>(?:analysis|final)<\|message\|>)/gi;
const DANGLING_BRACKET_THINK_REGEX = /\[\/?(?:THINKING|THINK|thought|reasoning)\]/gi;
const BARE_THINK_NEVER_USED_REGEX = /\bthink_never_used_[a-zA-Z0-9_-]+\b/gi;

// 流式传输尾部正在输出、尚未补全的思考标签碎片（如 <、<<、<<think、</seed:think 等）
const STREAMING_PARTIAL_TAG_END = /(?:<+\/?\s*(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?:\s[^>]*)?>?|&lt;+\/?\s*(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:\s[^&]*)?&gt;?|\s*<+|\s*&lt;+)$/i;

const STREAMING_MODEL_CONTROL_TOKENS = [
  '<|channel>thought', '<channel|>',
  '<|start|>assistant<|channel|>analysis<|message|>',
  '<|start|>assistant<|channel|>final<|message|>',
  '<|channel|>analysis<|message|>', '<|channel|>final<|message|>',
  '<|begin_of_thought|>', '<|end_of_thought|>',
];
const trimPartialModelControlTail = (text: string): string => {
  const start = Math.max(0, text.length - 64);
  const tail = text.slice(start).toLowerCase();
  // The text is already code-shielded; a genuine literal reappears as soon as it
  // stops matching a control prefix, or when the stream completes.
  for (let index = tail.indexOf('<'); index !== -1; index = tail.indexOf('<', index + 1)) {
    const suffix = tail.slice(index);
    if (STREAMING_MODEL_CONTROL_TOKENS.some((token) => token.startsWith(suffix))) {
      return text.slice(0, start + index);
    }
  }
  return text;
};


/**
 * 在思考标签提取/剥离前临时屏蔽非思考类的 Markdown 代码块（如 ```xml\n<think>...</think>\n```）与行内代码（`<think>`），
 * 防止教学示例或代码片段中的 `<think>` 被误删或误抽入思维链抽屉。
 */
const stripNestedXmlThinkBlocks = (input: string): string => {
  const openOnlyRe = /<+(thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?=\s|>)[^>]*>/gi;
  const closeOnlyRe = /<+\/+\s*(thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?\s*>+|<+\/+\s*(thinking|think|thought|reasoning|lsp_thinking|seed:think)_never_used_[a-zA-Z0-9_-]*/gi;
  const combinedRe = new RegExp(`(?:${openOnlyRe.source})|(?:${closeOnlyRe.source})`, 'gi');
  const tokens: Array<{ kind: 'open' | 'close'; tag: string; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = combinedRe.exec(input)) !== null) {
    const openTag = m[1]?.toLowerCase();
    const closeTag = (m[2] || m[3])?.toLowerCase();
    if (openTag) {
      tokens.push({ kind: 'open', tag: openTag, start: m.index, end: m.index + m[0].length });
    } else if (closeTag) {
      tokens.push({ kind: 'close', tag: closeTag, start: m.index, end: m.index + m[0].length });
    }
  }
  if (tokens.length === 0) return input;

  // 统计每个标签剩余的闭合次数，用于区分“真正嵌套成对”与“模型误写重复开标签后仅闭合一次”
  const remainingCloses = new Map<string, number>();
  for (const tok of tokens) {
    if (tok.kind === 'close') {
      remainingCloses.set(tok.tag, (remainingCloses.get(tok.tag) || 0) + 1);
    }
  }

  const stack: Array<{ tag: string; start: number }> = [];
  const removals: Array<[number, number]> = [];
  for (const tok of tokens) {
    if (tok.kind === 'open') {
      stack.push({ tag: tok.tag, start: tok.start });
    } else {
      const leftAfterThis = Math.max(0, (remainingCloses.get(tok.tag) || 1) - 1);
      remainingCloses.set(tok.tag, leftAfterThis);
      let matchIdx = -1;
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tok.tag) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx < 0) continue;
      // 若后续已无同类闭合标签，合并弹出栈内所有未闭合的同类开标签，防止残留开标签把后续正文吞空
      let popFrom = matchIdx;
      if (leftAfterThis === 0) {
        for (let i = 0; i <= matchIdx; i += 1) {
          if (stack[i].tag === tok.tag) {
            popFrom = i;
            break;
          }
        }
      }
      const start = stack[popFrom].start;
      stack.splice(popFrom);
      if (stack.length === 0) {
        removals.push([start, tok.end]);
      }
    }
  }
  if (removals.length === 0) return input;
  let out = '';
  let cursor = 0;
  for (const [start, end] of removals) {
    if (start > cursor) out += input.slice(cursor, start);
    if (end > cursor) cursor = end;
  }
  if (cursor < input.length) out += input.slice(cursor);
  return out;
};

/** 扫描同名可嵌套 XML 思考块（提取最外层完整思维链正文，兼容重复开标签仅闭合一次的容错语义） */
const extractNestedXmlThinkBlocks = (input: string): string[] => {
  const results: string[] = [];
  const openOnlyRe = /<+(thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?=\s|>)[^>]*>/gi;
  const closeOnlyRe = /<+\/+\s*(thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?\s*>+|<+\/+\s*(thinking|think|thought|reasoning|lsp_thinking|seed:think)_never_used_[a-zA-Z0-9_-]*/gi;
  const combinedRe = new RegExp(`(?:${openOnlyRe.source})|(?:${closeOnlyRe.source})`, 'gi');
  const tokens: Array<{ kind: 'open' | 'close'; tag: string; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = combinedRe.exec(input)) !== null) {
    const openTag = m[1]?.toLowerCase();
    const closeTag = (m[2] || m[3])?.toLowerCase();
    if (openTag) {
      tokens.push({ kind: 'open', tag: openTag, start: m.index, end: m.index + m[0].length });
    } else if (closeTag) {
      tokens.push({ kind: 'close', tag: closeTag, start: m.index, end: m.index + m[0].length });
    }
  }
  if (tokens.length === 0) return results;

  const remainingCloses = new Map<string, number>();
  for (const tok of tokens) {
    if (tok.kind === 'close') {
      remainingCloses.set(tok.tag, (remainingCloses.get(tok.tag) || 0) + 1);
    }
  }

  const stack: Array<{ tag: string; bodyStart: number }> = [];
  for (const tok of tokens) {
    if (tok.kind === 'open') {
      stack.push({ tag: tok.tag, bodyStart: tok.end });
    } else {
      const leftAfterThis = Math.max(0, (remainingCloses.get(tok.tag) || 1) - 1);
      remainingCloses.set(tok.tag, leftAfterThis);
      let matchIdx = -1;
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tok.tag) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx < 0) continue;
      let popFrom = matchIdx;
      if (leftAfterThis === 0) {
        for (let i = 0; i <= matchIdx; i += 1) {
          if (stack[i].tag === tok.tag) {
            popFrom = i;
            break;
          }
        }
      }
      // 重复开标签合并闭合时取最内层同类开标签之后的正文，避免把多余的 `<think>` 残留进提取结果
      const bodyStart = stack[matchIdx].bodyStart;
      stack.splice(popFrom);
      if (stack.length === 0) {
        const inner = input.slice(bodyStart, tok.start).trim();
        if (inner) results.push(inner);
      }
    }
  }
  return results;
};
void THINK_TAG_ALT;

// 硬件与内部状态标记
const HARDWARE_MARKER_REGEX = /\[\[YCY_HW:[\s\S]*?\]\]/g;
const STREAMING_HARDWARE_MARKER_REGEX = /\[\[YCY_HW:[^\]]*$/;
const STATUS_BLOCK_REGEX = /(?:<!--\s*STATUS(?:_UPDATE)?[\s\S]*?-->|\[\s*STATUS(?:_UPDATE)?[\s\S]*?\]|<\s*STATUS(?:_UPDATE)?\s*>[\s\S]*?<\/\s*STATUS(?:_UPDATE)?\s*>)/gi;
const UNCLOSED_STATUS_BLOCK_REGEX = /<!--\s*STATUS(?:_UPDATE)?[\s\S]*?(?:-->|(?=\n\n)|$)/gi;
const STREAMING_STATUS_REGEX = /(?:<!--\s*STATUS(?:_UPDATE)?:[^>]*$|\[\s*STATUS(?:_UPDATE)?:[^\]]*$|<\s*STATUS(?:_UPDATE)?(?:\s[^>]*)?$)/i;

// 保护结构化块（社区角色卡状态栏、MVU 变量更新块、选项块、折叠摘要、代码块、样式/脚本/SVG/表格与 Markdown 表格），
// 防止正文防复读算法把多行结构块拆成双换行或误删不同角色状态栏里的相同属性行。
const DEDUP_PROTECTED_BLOCK_REGEX = /(?:<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>[\s\S]*?<\s*\/\s*(?:StatusBlock|status_block|status_panel|char_status)\s*>|<\s*status[1-9]\b[^>]*>[\s\S]*?<\s*\/\s*status[1-9]\s*>|<\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch|options|choices|details)\b[^>]*>[\s\S]*?<\s*\/\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch|options|choices|details)\s*>|```[a-zA-Z0-9_-]*[ \t]*\r?\n[\s\S]*?\r?\n[ \t]*```[ \t]*|<\s*(?:style|script|svg|table)\b[^>]*>[\s\S]*?<\s*\/\s*(?:style|script|svg|table)\s*>|^[ \t]*\|.+\|[ \t]*\r?\n[ \t]*\|[ \t:|-]+\|[ \t]*(?:\r?\n[ \t]*\|.+\|[ \t]*)*)/gim;
const DEDUP_PLACEHOLDER_RE = /\uE000YCYPROT(\d+)\uE001/g;
const DEDUP_PLACEHOLDER_TEST_RE = /\uE000YCYPROT\d+\uE001/;

/**
 * 从原始模型输出中提取被隐藏的思考过程（支持标准 `<think>`/`<thinking>`/`<thought>`/`<reasoning>`、
 * 预设自定义 `extraTags` 以及由 Assistant Prefill 打开的未闭合思考标签），用于消息卡片的折叠思考抽屉展示。
 */
export function extractThinkingArtifacts(
  raw: string,
  extraTags: string[] = [],
  prefill?: string,
  customDelimiter?: { prefix?: string; suffix?: string },
): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const { shielded, restore } = shieldNonThinkingCode(raw, false);
  let text = shielded;
  const unclosedPrefillTags = findUnclosedPrefillTags(prefill, extraTags);
  let unclosedPrefillOnly = false;
  if (unclosedPrefillTags.length > 0) {
    for (let i = unclosedPrefillTags.length - 1; i >= 0; i -= 1) {
      const tag = unclosedPrefillTags[i];
      const escapedTag = escapeRegexSimple(tag);
      const isDefaultThink = DEFAULT_PREFILL_HIDDEN_TAGS.includes(tag.toLowerCase());
      const openRegex = new RegExp(`^\\s*<+\\s*${escapedTag}(?:_never_used_[a-zA-Z0-9_-]*)?(?:\\s[^>]*)?>`, 'i');
      const closeRegex = isDefaultThink
        ? new RegExp(`<+\\s*/+\\s*${escapedTag}(?:_never_used_[a-zA-Z0-9_-]*)?\\s*>+|<+\\s*/+\\s*${escapedTag}_never_used_[a-zA-Z0-9_-]*`, 'i')
        : new RegExp(`<\\s*/\\s*${escapedTag}\\s*>`, 'i');
      if (!openRegex.test(text)) {
        if (closeRegex.test(text)) {
          text = `<${tag}>${text}`;
        } else {
          unclosedPrefillOnly = true;
        }
      }
    }
  }
  const chunks: string[] = [];
  if (unclosedPrefillOnly) {
    const val = restore(text).trim();
    if (val) chunks.push(val);
  }
  const collectMatches = (regex: RegExp, groupIndex = 1) => {
    const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
    const copy = new RegExp(regex.source, flags);
    let m: RegExpExecArray | null;
    while ((m = copy.exec(text)) !== null) {
      const val = restore(m[groupIndex] || '').trim();
      if (val) chunks.push(val);
    }
  };
  for (const xmlBlock of extractNestedXmlThinkBlocks(text)) {
    const val = restore(xmlBlock).trim();
    if (val) chunks.push(val);
  }
  collectMatches(/\[(?:THINKING|THINK|thought|reasoning)\]([\s\S]*?)\[\/(?:THINKING|THINK|thought|reasoning)\]/gi, 1);
  collectMatches(/<\|(?:begin_of_thought|thought|thinking)\|?>([\s\S]*?)<\|(?:end_of_thought|thought|thinking)\|?>/gi, 1);
  collectMatches(/<\|channel>thought\s*([\s\S]*?)<channel\|>/gi, 1);
  collectMatches(/(?:<\|start\|>assistant)?<\|channel\|>analysis<\|message\|>([\s\S]*?)(?:<\|start\|>assistant)?<\|channel\|>final<\|message\|>/gi, 1);
  collectMatches(/```(?:thinking|think|thought|reasoning)[ \t]*\r?\n([\s\S]*?)```/gi, 1);

  if (customDelimiter?.prefix && customDelimiter?.suffix) {
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pre = customDelimiter.prefix.trim();
    const suf = customDelimiter.suffix.trim();
    if (pre && suf && pre.length <= 80 && suf.length <= 80) {
      collectMatches(new RegExp(`${esc(pre)}([\\s\\S]*?)${esc(suf)}`, 'gi'), 1);
    }
  }

  const validExtra = [...new Set(
    extraTags
      .map((t) => String(t || '').trim())
      .filter((t) => SAFE_TAG_NAME_REGEX.test(t) && !DEFAULT_PREFILL_HIDDEN_TAGS.includes(t.toLowerCase())),
  )].slice(0, 16);
  for (const tag of validExtra) {
    const escTag = escapeRegexSimple(tag);
    collectMatches(new RegExp(`<\\s*${escTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\s*/\\s*${escTag}\\s*>`, 'gi'), 1);
  }
  return [...new Set(chunks)].join('\n\n').trim().slice(0, 40_000);
}

/**
 * ST 1.19 `reasoning.js`：将思维链按前缀/后缀包装后回传给推理模型上下文
 */
export function formatReasoningForPrompt(
  thinking: string,
  prefix = '<think>',
  suffix = '</think>',
): string {
  const clean = typeof thinking === 'string' ? thinking.trim() : '';
  if (!clean) return '';
  const safePrefix = (prefix || '<think>').trim().slice(0, 80);
  const safeSuffix = (suffix || '</think>').trim().slice(0, 80);
  return `${safePrefix}\n${clean}\n${safeSuffix}`;
}

/**
 * 彻底过滤思考标签与泄漏代码
 * @param raw 原始模型输出
 * @param isStreaming 是否处于流式生成中
 */
export function stripThinkingArtifacts(raw: string, isStreaming = false): string {
  if (typeof raw !== 'string' || !raw) return '';
  const { shielded, restore } = shieldNonThinkingCode(raw, isStreaming);
  let text = shielded;

  // 1. 移除已完成的闭合思考块（支持同名嵌套块、HTML 转义实体、特殊令牌与代码块）
  text = stripNestedXmlThinkBlocks(text);
  text = text.replace(ESCAPED_THINK_BLOCK_REGEX, '');
  text = text.replace(BRACKET_THINK_BLOCK_REGEX, '');
  text = text.replace(SPECIAL_TOKEN_THINK_REGEX, '');
  text = text.replace(MARKDOWN_THINK_REGEX, '');

    // 非流式下切除正文后半段未闭合的标准思考块（例如 max_tokens 截断导致尾部泄露），同时豁免非行首的代理残缺双尖括号（如 `前文<<think>后文`）以免误删后文
  const NON_STREAMING_UNCLOSED_THINK_TAIL_REGEX = /(?:(?<!<)<(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?:_never_used_[a-zA-Z0-9_-]*)?(?=\s|>)[^>]*>|(?<!&lt;)&lt;(?:thinking|think|thought|reasoning|lsp_thinking|seed:think)(?=\s|&gt;)[^&]*&gt;|<\|(?:begin_of_thought|thought|thinking)\|?>|<\|channel>thought(?:\s|$)|(?:<\|start\|>assistant)?<\|channel\|>analysis<\|message\|>|\[(?:THINKING|THINK|thought|reasoning)\]|```(?:thinking|think|thought|reasoning)(?=[ \t]*\r?\n))[\s\S]*$/i;

  // 2. 处理尚未闭合的思考块：
  // 流式中隐藏任何位置出现的未闭合思考内容；非流式下隐藏从首部开始的未闭合思考或中后部标准未闭合思考块（保留代理残缺双尖括号如 `前文<<think>后文` 的后文）
  if (isStreaming) {
    text = text.replace(UNCLOSED_THINK_ANYWHERE_REGEX, '');
    text = trimPartialModelControlTail(text).replace(STREAMING_PARTIAL_TAG_END, '');
  } else if (STREAMING_UNCLOSED_THINK_START.test(text)) {
    text = text.replace(STREAMING_UNCLOSED_THINK_START, '');
  } else {
    text = text.replace(NON_STREAMING_UNCLOSED_THINK_TAIL_REGEX, '');
  }

  // 3. 清理残留在正文内部或首尾的孤立 think 标签（如 </think_never_used_UUID> 或残留令牌）
  text = text.replace(DANGLING_THINK_TAG_REGEX, '');
  text = text.replace(DANGLING_BRACKET_THINK_REGEX, '');
  text = text.replace(BARE_THINK_NEVER_USED_REGEX, '');

  // 4. 还原被保护的非思考代码块与行内代码，并收敛首部空白与大段空行
  text = restore(text).replace(/^\s+/, '').replace(/\n{3,}/g, '\n\n');

  return text;
}

const DEFAULT_PREFILL_HIDDEN_TAGS = ['thinking', 'think', 'thought', 'reasoning', 'lsp_thinking', 'seed:think'];
const SAFE_TAG_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{0,20}(?::[a-zA-Z][a-zA-Z0-9_-]{0,20})?$/;

/**
 * 返回 Assistant Prefill 末尾所有尚未闭合的隐藏/思考 XML 标签栈（从外层到内层，例如 `['thinking', 'plan']`）。
 */
export function findUnclosedPrefillTags(prefill?: string, extraTags: string[] = []): string[] {
  if (typeof prefill !== 'string' || !prefill.trim()) return [];
  const candidateSet = new Set(
    [...DEFAULT_PREFILL_HIDDEN_TAGS, ...extraTags]
      .map((t) => String(t || '').trim().toLowerCase())
      .filter((t) => SAFE_TAG_NAME_REGEX.test(t)),
  );
  if (candidateSet.size === 0) return [];
  const stack: string[] = [];
  const tagRegex = /<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9_-]{0,20}(?::[a-zA-Z][a-zA-Z0-9_-]{0,20})?)(?:\s[^>]*)?>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(prefill)) !== null) {
    const isClose = match[1] === '/';
    const name = match[2].toLowerCase();
    if (!candidateSet.has(name)) continue;
    if (!isClose) {
      stack.push(name);
    } else {
      const idx = stack.lastIndexOf(name);
      if (idx >= 0) stack.splice(idx, 1);
    }
  }
  return stack;
}

/**
 * 检查 Assistant Prefill 末尾是否打开了一个尚未闭合的隐藏/思考 XML 标签（例如 `<thinking>\n` 或 `<cot>`）。
 */
export function findUnclosedPrefillTag(prefill?: string, extraTags: string[] = []): string | null {
  const stack = findUnclosedPrefillTags(prefill, extraTags);
  return stack.length > 0 ? stack[stack.length - 1] : null;
}

/**
 * 清理预设指定的自定义隐藏 XML 标签（如 thinking、cot、scratchpad、analysis）以及由 Assistant Prefill 打开的未闭合思考块。
 */
export function stripCustomHiddenTags(
  raw: string,
  extraTags: string[] = [],
  isStreaming = false,
  prefill?: string,
): string {
  if (typeof raw !== 'string' || !raw) return '';
  let text = raw;

  // 1. 处理由 Assistant Prefill 打开、在回复中闭合的单层或多层思考/隐藏块（如 `<thinking>\n<plan>\n`）
  const unclosedPrefillTags = findUnclosedPrefillTags(prefill, extraTags);
  if (unclosedPrefillTags.length > 0) {
    let stillInsidePrefillBlock = false;
    for (let i = unclosedPrefillTags.length - 1; i >= 0; i -= 1) {
      const tag = unclosedPrefillTags[i];
      const escTag = escapeRegexSimple(tag);
      const isDefaultThink = DEFAULT_PREFILL_HIDDEN_TAGS.includes(tag.toLowerCase());
      const openRegex = new RegExp(`^\\s*<+\\s*${escTag}(?:_never_used_[a-zA-Z0-9_-]*)?(?:\\s[^>]*)?>`, 'i');
      const closeRegex = isDefaultThink
        ? new RegExp(`<+\\s*/+\\s*${escTag}(?:_never_used_[a-zA-Z0-9_-]*)?\\s*>+|<+\\s*/+\\s*${escTag}_never_used_[a-zA-Z0-9_-]*`, 'i')
        : new RegExp(`<\\s*/\\s*${escTag}\\s*>`, 'i');
      if (!openRegex.test(text)) {
        if (closeRegex.test(text)) {
          text = `<${tag}>${text}`;
        } else {
          stillInsidePrefillBlock = true;
        }
      }
    }
    if (stillInsidePrefillBlock) {
      // 流式阶段正在输出预填打开的思考内容，外层尚未出现闭合标签前先隐藏防闪烁
      return '';
    }
  }

  // 2. 清理标准思考标签（含刚补全的 prefill 思考块）
  text = stripThinkingArtifacts(text, isStreaming);

  // 3. 清理用户预设自定义的隐藏 XML 标签（ReDoS 安全的白名单标签名，同时保护非思考代码块）
  const validExtra = [...new Set(
    extraTags
      .map((t) => String(t || '').trim())
      .filter((t) => SAFE_TAG_NAME_REGEX.test(t) && !DEFAULT_PREFILL_HIDDEN_TAGS.includes(t.toLowerCase())),
  )].slice(0, 16);

  if (validExtra.length > 0) {
    const { shielded, restore } = shieldNonThinkingCode(text, isStreaming);
    let extraText = shielded;
    for (const tag of validExtra) {
      const escTag = escapeRegexSimple(tag);
      const closedBlock = new RegExp(`<\\s*${escTag}(?:\\s[^>]*)?>[\\s\\S]*?<\\s*/\\s*${escTag}\\s*>`, 'gi');
      extraText = extraText.replace(closedBlock, '');
      const unclosedTail = new RegExp(`<\\s*${escTag}(?:\\s[^>]*)?>[\\s\\S]*$`, 'i');
      extraText = extraText.replace(unclosedTail, '');
      const danglingTag = new RegExp(`<\\s*/?\\s*${escTag}(?:\\s[^>]*)?>`, 'gi');
      extraText = extraText.replace(danglingTag, '');
    }

    if (isStreaming) {
      const partialTailMatch = extraText.match(/<\s*\/?\s*([a-zA-Z][a-zA-Z0-9_-]{0,20}(?::[a-zA-Z][a-zA-Z0-9_-]{0,20})?)[^>]*$/);
      if (partialTailMatch) {
        const prefix = partialTailMatch[1].toLowerCase();
        if (validExtra.some((t) => t.toLowerCase().startsWith(prefix))) {
          extraText = extraText.slice(0, partialTailMatch.index);
        }
      }
    }
    text = restore(extraText);
  }

  return text.replace(/^\s+/, '').replace(/\n{3,}/g, '\n\n');
}

/**
 * 过滤硬件标记和内部状态更新标签
 */
export function stripInternalControlTags(raw: string, isStreaming = false): string {
  if (typeof raw !== 'string' || !raw) return '';
  let text = raw;

  if (isStreaming) {
    text = text.replace(STREAMING_HARDWARE_MARKER_REGEX, '');
    text = text.replace(STREAMING_STATUS_REGEX, '');
    // 流式输出阶段隐藏正在生成的 MVU 变量更新块与 JSONPatch，防止原始指令闪现到气泡里
    text = text.replace(/<\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch)\b[^>]*>[\s\S]*?<\s*\/\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch)\s*>/gi, '');
    text = text.replace(/<\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch)\b[^>]*>[\s\S]*$/gi, '');
  }

  text = text.replace(HARDWARE_MARKER_REGEX, '');
  text = text.replace(STATUS_BLOCK_REGEX, '');
  text = text.replace(UNCLOSED_STATUS_BLOCK_REGEX, '');
  text = stripRpgTags(text, isStreaming);

  return text;
}

/**
 * 规范化文本用于高容错比较（移除中英文所有标点、引号、括号、星号、空白与语气符号）
 */
export function normalizeForComparison(s: string): string {
  if (typeof s !== 'string' || !s) return '';
  return s.replace(/[“"”'「」『』‘\(\)（）\[\]【】\*＊_~～\s。！？!?…、，,;；:：]/gu, '');
}

/**
 * 消除大模型在角色扮演中产生的循环重复语句、重复段落、标点差异复读与前置回显
 * @param raw 待处理文本
 * @param userPrompt 用户最新发送的消息正文（若提供，则智能剔除模型开头复读用户话语的毛病）
 */
export function deduplicateRepetitiveText(raw: string, userPrompt?: string): string {
  if (typeof raw !== 'string' || !raw) return '';
  const envelope = splitImmersiveReply(raw);
  if (envelope.hasMarkup) {
    const body = deduplicateRepetitiveText(envelope.body, userPrompt);
    return envelope.record ? composeImmersiveEnvelope(body, envelope.record) : body;
  }
  let text = raw;

  // 先用唯一占位符保护 <StatusBlock>/<details>/代码块/HTML表格/Markdown表格，避免去重与双换行破坏结构
  const protectedBlocks: string[] = [];
  text = text.replace(DEDUP_PROTECTED_BLOCK_REGEX, (block) => {
    const idx = protectedBlocks.length;
    protectedBlocks.push(block);
    return `\n\uE000YCYPROT${idx}\uE001\n`;
  });

  // 0. 前置回显抑制：如果 AI 回复开头复读了用户的最新输入（如 用户发 "*抱住你* 你好呀"，AI 开头也是 "*抱住你* 你好呀"）
  if (userPrompt && typeof userPrompt === 'string') {
    const cleanUser = userPrompt.trim();
    const normUser = normalizeForComparison(cleanUser);
    if (normUser.length >= 4) {
      const trimmed = text.trim();
      const firstParagraph = trimmed.split(/\n+/)[0].trim();
      if (!DEDUP_PLACEHOLDER_TEST_RE.test(firstParagraph)) {
        const normFirstPara = normalizeForComparison(firstParagraph);
        if (normFirstPara === normUser) {
          text = trimmed.slice(firstParagraph.length).replace(/^\s+/, '');
        } else if (normFirstPara.startsWith(normUser) && trimmed.startsWith(cleanUser)
          && /^[\s,，。.!?！？:：;；、—-]/u.test(trimmed.slice(cleanUser.length))) {
          text = trimmed.slice(cleanUser.length).replace(/^[\s,，。.!?！？:：;；、—-]+/u, '');
        }
      }
    }
  }

  // 1. 段落级去重：检查并消除单条消息内出现的完全重复或高度相似段落（跳过占位符与 HTML/标签行）
  const paragraphs = text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const seenParagraphs = new Set<string>();
  const dedupedParagraphs: string[] = [];

  for (const p of paragraphs) {
    const isStructuralLine = DEDUP_PLACEHOLDER_TEST_RE.test(p)
      || /^<[/!]?[a-zA-Z][^>]*>$/.test(p)
      || /^```/.test(p);
    if (isStructuralLine) {
      dedupedParagraphs.push(p);
      continue;
    }
    const normalized = normalizeForComparison(p);
    if (normalized.length >= 4 && seenParagraphs.has(normalized)) {
      continue; // 重复段落，跳过
    }
    if (normalized.length >= 4) {
      seenParagraphs.add(normalized);
    }
    dedupedParagraphs.push(p);
  }
  text = dedupedParagraphs.join('\n\n');

  // 2. 连续重复动作/神态短标签循环抑制（如 *喘息* *喘息* *喘息* 或 （脸红）（脸红）（脸红）限制为最多 2 次）
  text = text.replace(/((?:[\*＊_~～]{1,3}|[（(【\[])[^\s\*＊_()（）\[\]【】~～]{1,10}(?:[\*＊_~～]{1,3}|[）)\]】]))(?:\s*\1){2,}/gu, '$1 $1');

  // 3. 连续重复整句/长短语去重（长度在 4 到 120 字符之间紧邻或由空格换行分隔出现的重复）
  // 使用限定窗口避免 O(N²) 回溯。窗口重叠 120 字，跨过 500 字边界的重复仍能被看见。
  {
    const chunkSize = 500;
    const overlap = 120;
    const repeatPattern = /(.{4,120}?)(?:\s*\1)+/gu;
    const ranges: Array<[number, number, string]> = [];
    let pos = 0;
    while (pos < text.length) {
      const end = Math.min(pos + chunkSize, text.length);
      const chunk = text.slice(pos, end);
      const ownEnd = end < text.length ? pos + (chunkSize - overlap) : end;
      repeatPattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = repeatPattern.exec(chunk))) {
        const absStart = pos + match.index;
        if (absStart >= ownEnd) break;
        const group = match[1];
        const trimmed = group.trim();
        if (trimmed.length >= 4 && !/^[\s。！？…~,，.!?]+$/.test(trimmed)) {
          ranges.push([absStart, absStart + match[0].length, group]);
        }
        if (match.index === repeatPattern.lastIndex) repeatPattern.lastIndex += 1;
      }
      if (end >= text.length) break;
      pos = end - overlap;
    }
    let result = '';
    let cursor = 0;
    for (const [start, rangeEnd, group] of ranges) {
      if (start < cursor) continue;
      result += text.slice(cursor, start) + group;
      cursor = rangeEnd;
    }
    text = result + text.slice(cursor);
  }

  // 4. 标点差异/标点变异的相邻重复句子去重（例如：“你也是这么想的吧……你也是这么想的吧。”）
  const sentencePattern = /([^。！？!?\n]{4,80})([。！？!?…~]+(?:\s*))([^。！？!?\n]{4,80})([。！？!?…~]*)/gu;
  text = text.replace(sentencePattern, (fullMatch, s1, p1, s2, p2) => {
    if (DEDUP_PLACEHOLDER_TEST_RE.test(fullMatch)) return fullMatch;
    const n1 = normalizeForComparison(s1);
    const n2 = normalizeForComparison(s2);
    if (n1.length >= 4 && n2.length >= 4) {
      const isNearPrefixDup = Math.min(n1.length, n2.length) >= 6
        && Math.abs(n1.length - n2.length) <= 3
        && (n1.startsWith(n2) || n2.startsWith(n1));
      if (n1 === n2 || isNearPrefixDup) {
        const kept = n2.length > n1.length ? s2 : s1;
        return kept + (p2 || p1);
      }
    }
    return fullMatch;
  });

  // 5. 滑动窗口近邻句子循环抑制（防止两句交替死循环 A。B。A。B。）
  // 保留前导标点/换行，避免 filter(Boolean) 导致 (sentenceText, punctuation) 配对错位
  const rawParts = text.split(/([。！？!?\n]+)/);
  const sentencePairs: Array<{ sentenceText: string; punctuation: string }> = [];
  let pairStart = 0;
  if (rawParts.length > 1 && rawParts[0] === '') {
    sentencePairs.push({ sentenceText: '', punctuation: rawParts[1] });
    pairStart = 2;
  }
  for (let i = pairStart; i < rawParts.length; i += 2) {
    const sentenceText = rawParts[i] || '';
    const punctuation = rawParts[i + 1] || '';
    if (sentenceText || punctuation) {
      sentencePairs.push({ sentenceText, punctuation });
    }
  }
  if (sentencePairs.length >= 3) {
    const kept: string[] = [];
    const recentNorms: string[] = [];
    for (const { sentenceText, punctuation } of sentencePairs) {
      if (!sentenceText || DEDUP_PLACEHOLDER_TEST_RE.test(sentenceText)) {
        kept.push(sentenceText + punctuation);
        continue;
      }
      const norm = normalizeForComparison(sentenceText);
      if (norm.length >= 6 && recentNorms.slice(-3).includes(norm)) {
        continue;
      }
      if (norm.length >= 6) {
        recentNorms.push(norm);
        if (recentNorms.length > 5) recentNorms.shift();
      }
      kept.push(sentenceText + punctuation);
    }
    text = kept.join('');
  }

  // 6. 短疑问词/短句/语气词逗号停顿循环抑制（如连续 3 次及以上的 “主人，主人，主人，主人” 或 “快点……快点……快点……” 限制为最多 2 次）
  text = text.replace(/([^\s，,、。！？!?…~]{1,8}[，,、。！？!?…~]+)\s*(?:\1\s*){2,}/gu, '$1$1');

  // 还原受保护的结构化块（使用函数替换，避免正文中的 $1 / $& 被误解析）
  if (protectedBlocks.length > 0) {
    text = text.replace(DEDUP_PLACEHOLDER_RE, (_m, idxStr: string) => protectedBlocks[Number(idxStr)] ?? '');
  }

  return text;
}

/**
 * 综合安全过滤：用于酒馆聊天气泡渲染、流式展示与历史消息持久化
 */
export function sanitizeTavernVisibleContent(raw: string, isStreaming = false, userPrompt?: string): string {
  if (typeof raw !== 'string' || !raw) return '';
  // 先剥离思考标签，避免推理模型在 <thinking> 内提及 <<<YCY_IMMERSIVE>>> 时截走正文与真正的尾部剧情块
  const withoutThinking = stripThinkingArtifacts(raw, isStreaming);
  const envelope = splitImmersiveReply(withoutThinking);
  const cleaned = stripInternalControlTags(envelope.hasMarkup ? envelope.body : withoutThinking, isStreaming);
  if (isStreaming) return cleaned;
  const body = deduplicateRepetitiveText(cleaned, userPrompt).trim();
  return envelope.record ? composeImmersiveEnvelope(body, envelope.record) : body;
}

/** Only actual prose may be compared against the previous reply's prose. */
export function trimTavernReplyEcho(raw: string, previous: string, isContinue = false): string {
  const envelope = splitImmersiveReply(raw);
  let body = envelope.hasMarkup ? envelope.body : raw;
  const previousTail = normalizeForComparison(immersiveBodyText(previous).slice(-250));
  for (let attempt = 0; attempt < 5 && body; attempt++) {
    const clauses = body.split(/([。！？!?\n]+)/).filter(Boolean);
    const first = (clauses[0] || '') + (clauses[1] || '');
    const normalized = normalizeForComparison(first);
    if (normalized.length < 4 || !previousTail.includes(normalized)) break;
    body = body.slice(first.length).replace(/^[”"』」’'\s。！？!?…~]+/, '').trim();
  }
  if (!body) body = isContinue ? '（角色顺着上一句话继续凝望着你，等待你的回应。）' : '（角色凝视着你，等待你的下一步动作。）';
  return envelope.record ? composeImmersiveEnvelope(body, envelope.record) : body;
}

/**
 * 智能无缝合并续写内容（消除前缀/后缀重叠、标点变异、断句复读与整句回显）
 * @param previous 上一段未完内容
 * @param incoming 新续写的内容
 */
export function mergeContinuationContent(previous: string, incoming: string): string {
  const before = splitImmersiveReply(previous);
  const next = splitImmersiveReply(incoming);
  if (before.hasMarkup || next.hasMarkup) {
    const body = mergeContinuationContent(before.body, next.body);
    const record = next.record || before.record;
    return record ? composeImmersiveEnvelope(body, record) : body;
  }
  let p = sanitizeTavernVisibleContent(previous, false);
  let c = sanitizeTavernVisibleContent(incoming, false);
  if (!p) return c;
  if (!c) return p;

  // 1. 如果 incoming 完全被 previous 结尾窗口包含，直接忽略（避免长回复较早段落的短句误吞合法续写）
  if (p.endsWith(c) || (c.length >= 24 && p.slice(-Math.max(240, c.length * 2)).includes(c))) return p;

  // 2. 字符级精确重叠检测（从长到短，最小 4 字符）
  const maxOverlap = Math.min(p.length, c.length);
  for (let len = maxOverlap; len >= 4; len--) {
    if (p.slice(-len) === c.slice(0, len)) {
      return deduplicateRepetitiveText((p + c.slice(len)).trim());
    }
  }

  // 3. 语义子句级重叠检测：检查 incoming 开头的分句是否已经存在于 previous 末尾 200 字符内
  let safetyLoop = 0;
  while (c.length > 0 && safetyLoop < 5) {
    safetyLoop++;
    const inClauses = c.split(/([。！？!?\n]+)/).filter(Boolean);
    if (inClauses.length === 0) break;
    const firstClause = (inClauses[0] || '') + (inClauses[1] || '');
    const normFirstClause = normalizeForComparison(firstClause);

    if (normFirstClause.length >= 4) {
      const pTail = p.slice(-200);
      const normPTail = normalizeForComparison(pTail);
      if (normPTail.includes(normFirstClause)) {
        let matchedCount = 0;
        let cutPos = 0;
        for (let j = 0; j < c.length; j++) {
          const chNorm = normalizeForComparison(c[j]);
          if (chNorm) matchedCount += chNorm.length;
          if (matchedCount >= normFirstClause.length) {
            cutPos = j + 1;
            while (cutPos < c.length && /[”"』」’'\s。！？!?…~]/.test(c[cutPos])) {
              cutPos++;
            }
            break;
          }
        }
        if (cutPos > 0 && cutPos <= c.length) {
          c = c.slice(cutPos).trim();
          continue;
        }
      }
    }
    break;
  }

  if (!c) return p;

  // 4. 自然拼接：如果 previous 最后一个字符未结句（如汉字、字母、逗号），直接连接；否则换行连接
  const lastChar = p.slice(-1);
  if (/[，、；:：a-zA-Z0-9\u4e00-\u9fa5]/.test(lastChar)) {
    const boundary = previous.match(/\s+$/)?.[0] || incoming.match(/^\s+/)?.[0]
      || (/[a-zA-Z0-9]$/.test(p) && /^[a-zA-Z0-9]/.test(c) ? ' ' : '');
    return deduplicateRepetitiveText((p + boundary + c).trim());
  }
  return deduplicateRepetitiveText((p + '\n\n' + c).trim());
}

/**
 * 句子终结标点正则
 * 中英文中表明句子完整结束的标点符号：
 * 句号、感叹号、问号、省略号、波浪号、右引号、右括号、动作星号等
 */
const TERMINAL_PUNCTUATION_REGEX = /[。！？…~”」』）\)\*!?:：\.]$/;

/**
 * 检测 AI 回复是否由于 Token 耗尽在半途中被截断
 * @param text 待检测的消息正文
 */
export function isSentenceTruncated(text: string): boolean {
  if (typeof text !== 'string') return false;
  // 先净化掉任何泄露代码或控制标签，防止因尾部残留 think 标签误判截断
  const cleaned = sanitizeTavernVisibleContent(immersiveBodyText(text), false);
  const trimmed = cleaned.trim();
  // 极短内容或无内容的系统消息不视作截断
  if (trimmed.length < 5) return false;

  // 以完整终结标点结束的视作完整句子
  if (TERMINAL_PUNCTUATION_REGEX.test(trimmed)) {
    return false;
  }

  // 如果以逗号、连词、顿号、破折号或普通汉字英文字母结束，判定为可能截断
  return true;
}

/**
 * 对齐 SillyTavern `utils.js` `trimToEndSentence`：
 * 当模型因触顶 `max_tokens` 输出半句话时，自动修剪回上一个完整句尾（支持中英文终结标点与右引号/括号/动作星号），
 * 同时严格保护末尾结构化 HTML/代码块与短文本不被误删。
 */
export function trimToEndSentence(input: string): string {
  if (typeof input !== 'string' || !input.trim()) return input || '';
  const envelope = splitImmersiveReply(input);
  if (envelope.hasMarkup) {
    const trimmedBody = trimToEndSentence(envelope.body);
    return envelope.record ? composeImmersiveEnvelope(trimmedBody, envelope.record) : trimmedBody;
  }
  const text = input.trimEnd();
  if (text.length < 16) return text;
  // 已经以句尾标点、HTML 闭合标签或代码块结尾则直接保留
  if (TERMINAL_PUNCTUATION_REGEX.test(text) || /<\/[a-zA-Z][^>]*>\s*$/.test(text) || /```\s*$/.test(text)) {
    return text;
  }
  const closingTrail = new Set(['”', '"', '」', '』', '’', "'", '）', ')', '*', '＊', '】', ']']);
  const sentenceEnds = new Set(['。', '！', '？', '…', '!', '?', '.', '~', '～']);
  let cutIdx = -1;
  for (let i = text.length - 1; i >= 0; i -= 1) {
    const ch = text[i];
    if (!sentenceEnds.has(ch)) continue;
    // 跳过小数点（如 3.14）与常见英文缩写（如 Mr. / Dr. / Ms. / St.）
    if (ch === '.') {
      const prev = text[i - 1] || '';
      const next = text[i + 1] || '';
      if (/\d/.test(prev) && /\d/.test(next)) continue;
      const before = text.slice(Math.max(0, i - 4), i);
      if (/\b(?:Mr|Ms|Mrs|Dr|St|Jr|Sr|vs|etc)$/i.test(before)) continue;
    }
    let endPos = i + 1;
    while (endPos < text.length && (closingTrail.has(text[endPos]) || text[endPos] === '…' || text[endPos] === '.')) {
      endPos += 1;
    }
    cutIdx = endPos;
    break;
  }
  if (cutIdx <= 0) return text;
  const candidate = text.slice(0, cutIdx).trimEnd();
  if (candidate.length < Math.min(12, Math.floor(text.length * 0.25))) {
    return text;
  }
  return candidate;
}

/**
 * 构造无缝续写系统指导 Prompt
 * @param truncatedContent 被截断的上文
 */
export function buildContinuationInstruction(truncatedContent: string): string {
  const cleaned = sanitizeTavernVisibleContent(immersiveBodyText(truncatedContent), false);
  const safeSnippet = typeof cleaned === 'string'
    ? cleaned.trim().slice(-60).replace(/^[^\w\u4e00-\u9fa5]+/, '')
    : '';
  return [
    '【无缝续写严格指令】',
    '你上一轮的回复由于输出长度限制被强制截断了。',
    safeSnippet ? `上一段末尾中断处的文字是：【${safeSnippet}】。` : '',
    '要求：',
    '1. 必须直接紧接上述中断处的最后一个字继续往下写，严禁从头重新开始，严禁重复上述已写内容或已写动作！',
    '2. 严禁输出任何多余的前言、问候、客套或戏外说明（例如不得输出“好的”、“我继续”等）。',
    '3. 严禁输出任何思考标签（如 <think>、</think> 等）、内部代码或多余的状态标记。',
    '4. 保持角色身份、第一人称视角与当前场景张力，自然补全未说完的话或未完成的动作。',
  ].filter(Boolean).join('\n');
}


// ============================================================
// ST 1.19 `public/scripts/reasoning.js` 多模板思维链解析与历史批量提取
// ============================================================

export type TavernReasoningTemplateId =
  | 'auto'
  | 'think_xml'
  | 'think_xml_compact'
  | 'thinking_xml'
  | 'thought_xml'
  | 'gemma4'
  | 'openai_harmony'
  | 'bracket_thought'
  | 'thinking_process'
  | 'zh_bracket'
  | 'custom';

export interface TavernReasoningTemplate {
  id: TavernReasoningTemplateId;
  label: string;
  prefix: string;
  suffix: string;
}

export const TAVERN_REASONING_TEMPLATES: TavernReasoningTemplate[] = [
  { id: 'auto', label: '自动识别全部常见标签（推荐）', prefix: '', suffix: '' },
  { id: 'think_xml', label: 'DeepSeek / Qwen (<think>...</think>)', prefix: '<think>', suffix: '</think>' },
  { id: 'think_xml_compact', label: 'ST 1.20 紧凑无换行 (<think>...</think>)', prefix: '<think>', suffix: '</think>' },
  { id: 'thinking_xml', label: 'Claude (<thinking>...</thinking>)', prefix: '<thinking>', suffix: '</thinking>' },
  { id: 'thought_xml', label: 'Gemini (<thought>...</thought>)', prefix: '<thought>', suffix: '</thought>' },
  { id: 'gemma4', label: 'Gemma 4 (<|channel>thought...<channel|>)', prefix: '<|channel>thought', suffix: '<channel|>' },
  { id: 'openai_harmony', label: 'OpenAI Harmony (<|channel|>analysis → final)', prefix: '<|channel|>analysis<|message|>', suffix: '<|end|><|start|>assistant<|channel|>final<|message|>' },
  { id: 'bracket_thought', label: '方括号 ([Thought]...[/Thought])', prefix: '[Thought]', suffix: '[/Thought]' },
  { id: 'thinking_process', label: '纯文本段落 (Thinking Process: ...)', prefix: 'Thinking Process:', suffix: '\n\n' },
  { id: 'zh_bracket', label: '中文标签 ([思考]...[/思考])', prefix: '[思考]', suffix: '[/思考]' },
  { id: 'custom', label: '自定义起止分隔符', prefix: '', suffix: '' },
];

const escapeRegexSimple = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * ST 1.19 `reasoning.js: parseReasoningFromString`：
 * 按选定模板从正文开头或任意位置提取思维链段落，返回分离后的 `{ reasoning, content }`。
 */
export function parseReasoningByTemplate(
  raw: string,
  templateId: TavernReasoningTemplateId = 'auto',
  customPrefix?: string,
  customSuffix?: string,
): { reasoning: string; content: string } {
  const src = String(raw || '');
  if (!src.trim()) return { reasoning: '', content: src };

  const resolvePairs = (): Array<{ prefix: string; suffix: string }> => {
    if (templateId === 'custom' && customPrefix?.trim() && customSuffix?.trim()) {
      return [{ prefix: customPrefix.trim(), suffix: customSuffix.trim() }];
    }
    if (templateId !== 'auto' && templateId !== 'custom') {
      const tpl = TAVERN_REASONING_TEMPLATES.find((t) => t.id === templateId);
      if (tpl && tpl.prefix && tpl.suffix) return [{ prefix: tpl.prefix, suffix: tpl.suffix }];
    }
    const pairs: Array<{ prefix: string; suffix: string }> = [
      { prefix: '<think>', suffix: '</think>' },
      { prefix: '<thinking>', suffix: '</thinking>' },
      { prefix: '<thought>', suffix: '</thought>' },
      { prefix: '<reasoning>', suffix: '</reasoning>' },
      { prefix: '<seed:think>', suffix: '</seed:think>' },
      { prefix: '[Thought]', suffix: '[/Thought]' },
    ];
    if (customPrefix?.trim() && customSuffix?.trim()) {
      pairs.unshift({ prefix: customPrefix.trim(), suffix: customSuffix.trim() });
    }
    return pairs;
  };

  if (templateId === 'thinking_process') {
    const match = /^\s*(?:Thinking Process|Reasoning|思考过程)\s*[:：]\s*([\s\S]+?)\n{2,}([\s\S]+)$/i.exec(src);
    if (match) {
      return { reasoning: match[1].trim(), content: match[2].trim() };
    }
    return { reasoning: '', content: src };
  }

  const { shielded, restore } = shieldNonThinkingCode(src, false);
  let content = shielded;
  const extracted: string[] = [];
  for (const pair of resolvePairs()) {
    const re = new RegExp(`${escapeRegexSimple(pair.prefix)}([\\s\\S]*?)${escapeRegexSimple(pair.suffix)}`, 'gi');
    content = content.replace(re, (_, inner: string) => {
      const clean = restore(String(inner || '')).trim();
      if (clean) extracted.push(clean);
      return '';
    });
  }
  const reasoning = extracted.join('\n\n').trim();
  return {
    reasoning,
    content: reasoning ? restore(content).trim() : src,
  };
}

/**
 * ST 1.19 `reasoning.js: parseReasoningInSwipes`：
 * 批量扫描历史助手消息（含全部 Swipe 候选），把残留在正文里的思维链块自动提取进折叠思考区。
 */
export function extractReasoningFromHistoryMessages<
  T extends {
    role: string;
    content: string;
    thinking?: string;
    candidateReplies?: string[];
    activeCandidateIndex?: number;
    swipeInfo?: Array<{ thinking?: string } | undefined>;
  },
>(
  messages: readonly T[],
  templateId: TavernReasoningTemplateId = 'auto',
  customPrefix?: string,
  customSuffix?: string,
): { messages: T[]; extractedCount: number } {
  let extractedCount = 0;
  const next = messages.map((msg) => {
    if (msg.role !== 'assistant') return msg;
    let changed = false;
    let nextContent = msg.content;
    let nextThinking = msg.thinking;
    let nextCandidates = msg.candidateReplies;
    let nextSwipeInfo = msg.swipeInfo;

    const parsedMain = parseReasoningByTemplate(msg.content, templateId, customPrefix, customSuffix);
    if (parsedMain.reasoning && parsedMain.content) {
      nextContent = parsedMain.content;
      nextThinking = nextThinking ? `${nextThinking}\n\n${parsedMain.reasoning}` : parsedMain.reasoning;
      changed = true;
    }

    if (Array.isArray(msg.candidateReplies) && msg.candidateReplies.length > 0) {
      const mappedReplies = [...msg.candidateReplies];
      const mappedInfo = Array.from({ length: msg.candidateReplies.length }, (_, i) => (
        msg.swipeInfo?.[i] ? { ...msg.swipeInfo[i] } : undefined
      ));
      for (let i = 0; i < mappedReplies.length; i += 1) {
        const parsedSwipe = parseReasoningByTemplate(mappedReplies[i], templateId, customPrefix, customSuffix);
        if (parsedSwipe.reasoning && parsedSwipe.content) {
          mappedReplies[i] = parsedSwipe.content;
          const prevTh = typeof mappedInfo[i]?.thinking === 'string' ? mappedInfo[i]!.thinking : '';
          mappedInfo[i] = {
            ...(mappedInfo[i] || {}),
            thinking: prevTh ? `${prevTh}\n\n${parsedSwipe.reasoning}` : parsedSwipe.reasoning,
          };
          changed = true;
        }
      }
      if (changed) {
        nextCandidates = mappedReplies;
        nextSwipeInfo = mappedInfo;
      }
    }

    if (!changed) return msg;
    extractedCount += 1;
    return {
      ...msg,
      content: nextContent,
      ...(nextThinking ? { thinking: nextThinking } : {}),
      ...(nextCandidates ? { candidateReplies: nextCandidates } : {}),
      ...(nextSwipeInfo ? { swipeInfo: nextSwipeInfo } : {}),
    };
  });
  return { messages: extractedCount > 0 ? next : [...messages], extractedCount };
}

// ============================================================
// ST 1.19 `public/scripts/chats.js: decodeStyleTags`
// 轻量级角色卡内联 <style>/<custom-style> 安全作用域隔离清洗器
// ============================================================

const sanitizeCssDeclarations = (decls: string): string => (
  decls
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/[<>]/g, '')
    .split(';')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line || !line.includes(':')) return false;
      const lower = line.toLowerCase();
      if (
        lower.includes('\\')
        || /\burl\s*\(/i.test(lower)
        || /\bimage-set\s*\(/i.test(lower)
        || lower.includes('://')
        || /\bexpression\s*\(/i.test(lower)
        || lower.includes('javascript:')
        || /\bbehavior\s*:/i.test(lower)
        || lower.includes('-moz-binding')
        || lower.includes('@import')
        || /\bposition\s*:\s*fixed\b/i.test(lower)
        || /\b(?:clip-path|mask-image|-webkit-mask(?:-image)?|filter|cursor)\s*:[^;]*\burl\s*\(/i.test(lower)
        || /\b(?:behavior|binding)\s*:/i.test(lower)
      ) {
        return false;
      }
      return true;
    })
    .join('; ')
);

/**
 * ST v1.19.1 安全补丁对齐：清洗角色卡作者说明（creator_notes）中的 `<style>` / `<script>` / `<iframe>` / `on*=` 注入。
 */
export function sanitizeCreatorNotesText(raw: string): string {
  return String(raw || '')
    .replace(/<\s*(?:custom-)?style\b[^>]*>[\s\S]*?<\s*\/\s*(?:custom-)?style\s*>/gi, '')
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/<\s*iframe\b[^>]*>[\s\S]*?<\s*\/\s*iframe\s*>/gi, '')
    .replace(/<\s*\/?\s*(?:style|custom-style|script|iframe|object|embed|link|meta|base)\b[^>]*>/gi, '')
    .replace(/\son[a-z]{2,20}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:')
    .trim();
}

const prefixScopedSelectors = (rawSelectors: string, scopePrefix: string): string => (
  rawSelectors
    .replace(/[<>\\]/g, '')
    .split(',')
    .map((sel) => sel.trim())
    .filter(Boolean)
    .map((sel) => {
      if (/^(?:html|body|:root)\b/i.test(sel)) {
        return sel.replace(/^(?:html|body|:root)\b/i, scopePrefix);
      }
      if (sel.startsWith(scopePrefix)) return sel;
      return `${scopePrefix} ${sel}`;
    })
    .join(', ')
);

/**
 * 提取轻量消息里的 `<style>` / `<custom-style>`，剔除危险规则与外链 URL，
 * 并强制为每条选择器加上单气泡作用域前缀 `[data-tavern-msg-scope="..."]`，
 * 确保在不启动 iframe 时也能安全呈现角色卡局部排版与配色，且绝不污染宿主页面。
 */
export function extractScopedInlineStyles(
  raw: string,
  scopeId: string,
): { cleanedText: string; scopedCss: string } {
  const src = String(raw || '');
  if (!/<\s*(?:custom-)?style\b/i.test(src)) {
    return { cleanedText: src, scopedCss: '' };
  }
  const safeScope = String(scopeId || 'msg').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'msg';
  const scopePrefix = `[data-tavern-msg-scope="${safeScope}"]`;
  const cssBlocks: string[] = [];

  const cleanedText = src.replace(/<\s*(?:custom-)?style\b[^>]*>([\s\S]*?)<\s*\/\s*(?:custom-)?style\s*>/gi, (_, cssRaw: string) => {
    const cleaned = String(cssRaw || '')
      .replace(/<\s*\/?\s*style[^>]*>/gi, '')
      .replace(/@(?:import|charset|namespace|font-face)\b[^;]*;?/gi, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .slice(0, 8_000);
    const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = ruleRe.exec(cleaned)) !== null) {
      const selectors = prefixScopedSelectors(m[1], scopePrefix);
      const decls = sanitizeCssDeclarations(m[2]);
      if (selectors && decls) {
        cssBlocks.push(`${selectors} { ${decls}; }`);
      }
    }
    return '';
  });

  return {
    cleanedText: cleanedText.trim(),
    scopedCss: cssBlocks.join('\n').slice(0, 12_000),
  };
}

/**
 * Wave 49 (ST `power-user.js` Clean Copy):
 * 剥离思考块、社区状态栏/MVU/变量/样式/脚本/折叠面板等非叙事脏标签，输出适合存档或转写的纯净小说正文。
 */
export function extractCleanStoryCopy(raw: string): string {
  const src = String(raw || '');
  if (!src.trim()) return '';
  let text = stripThinkingArtifacts(src, false);
  // 移除思考块后，剥离社区状态栏、变量补丁、样式、脚本与折叠块
  text = text
    .replace(/<(custom-style|style|script|UpdateVariable|variable_update|mvu_update|JSONPatch|status_block|StatusBlock|status_panel|char_status|status[1-9]|status|options|choices|details|shock)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(?:custom-style|style|script|UpdateVariable|variable_update|mvu_update|JSONPatch|status_block|StatusBlock|status_panel|char_status|status[1-9]|status|options|choices|details|shock)\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<\s*(?:StatusPlaceHolderImpl|Map)\b[^>]*\/?\s*>/gi, '')
    .replace(/<\s*\/?\s*(?:content|summary)\b[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[(?:IMG|QR)\s*:[^\]]*\]/gi, '')
    .replace(/<qr-btn\b[^>]*>[\s\S]*?<\/qr-btn>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|section|article|blockquote|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}
