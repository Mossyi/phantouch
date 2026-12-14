import React, { useEffect, useMemo, useRef, useState } from 'react';
import { highlightMessage } from '../../core/tavern/messageFinder';
import { sanitizeTavernVisibleContent } from '../../core/tavern/tavernTextSanitizer';
import { isRemoteExternalMediaUrl } from '../../core/tavern/tavernExternalMedia';

export type NarrativeTokenType = 'action' | 'dialogue' | 'thought' | 'bracket' | 'normal';

export interface NarrativeToken {
  type: NarrativeTokenType;
  text: string;
}

/**
 * 匹配角色扮演中常见的叙事标记：
 * 1. 肢体动作：*动作*、**动作**、***动作***、_动作_、__动作__、＊全角星号动作＊、~波浪号动作~、～全角波浪号动作～
 * 2. 对话台词：“双引号台词”、"英文双引号"、「日式角引号」、『日式双角引号』、‘单引号’、'英文单引号'（允许中英文引号互闭）
 * 3. 心理神态：全角中文括号（神态心理）、半角英文括号(内心独白)（排除 Markdown 链接 URL 如 ](...)，支持中英混用括号）
 * 4. 场景状态：全角黑括号【状态系统】、半角方括号[系统提示]（排除 Markdown 链接文本如 [...](url)）
 */
const OPEN_QUOTES = '“"”「『‘\'‹«';
const CLOSE_QUOTES = '”"“」』’\'›»';

const ACTION_PART = [
  `\\*{1,3}[\\s\\S]{1,1500}?\\*{1,3}`,
  `(?<![A-Za-z0-9])_{1,2}[^_\\n]{1,1500}?_{1,2}(?![A-Za-z0-9])`,
  `＊{1,3}[\\s\\S]{1,1500}?＊{1,3}`,
  `~{1,2}[^~\\n]{1,400}?~{1,2}`,
  `～{1,2}[^～\\n]{1,400}?～{1,2}`,
].join('|');
const DIALOGUE_PART = `[${OPEN_QUOTES}](?:[^${CLOSE_QUOTES}\\n]|\\n(?!\\n)){1,2000}[${CLOSE_QUOTES}]`;
const THOUGHT_PART = `(?<!\\])[（\\(](?:[^）\\)\\n]|\\n(?!\\n)){1,1000}[）\\)]`;
const BRACKET_PART = `[【\\[](?:[^】\\]\\n]|\\n(?!\\n)){1,1000}[】\\]](?!\\()`;

const NARRATIVE_REGEX = new RegExp(`(${ACTION_PART}|${DIALOGUE_PART}|${THOUGHT_PART}|${BRACKET_PART})`, 'g');

export function classifyToken(text: string): NarrativeTokenType {
  if (!text) return 'normal';
  const first = text[0];
  const last = text[text.length - 1];

  if (['*', '_', '＊', '~', '～'].includes(first) && first === last) {
    // 排除仅有一个 ~ 的情况（例如 "交给我吧~" 末尾语气波浪号）
    if ((first === '~' || first === '～') && text.length <= 2) return 'normal';
    return 'action';
  }
  if (OPEN_QUOTES.includes(first)) {
    return 'dialogue';
  }
  if (['（', '('].includes(first) && ['）', ')'].includes(last)) {
    return 'thought';
  }
  if (['【', '['].includes(first) && ['】', ']'].includes(last)) {
    return 'bracket';
  }
  return 'normal';
}

/**
 * 递归分解动作块内嵌套的完整台词（“...”）或心理神态（（...）），
 * 防止整句被外部星号吞噬导致台词丢失颜色
 */
function splitNestedTokens(tokens: NarrativeToken[]): NarrativeToken[] {
  const result: NarrativeToken[] = [];
  const innerRegex = new RegExp(`(${DIALOGUE_PART}|${THOUGHT_PART}|${BRACKET_PART})`, 'g');

  for (const token of tokens) {
    if (token.type !== 'action' && token.type !== 'normal') {
      result.push(token);
      continue;
    }

    innerRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    let lastIdx = 0;
    let hasNested = false;

    while ((match = innerRegex.exec(token.text)) !== null) {
      hasNested = true;
      if (match.index > lastIdx) {
        const prefix = token.text.slice(lastIdx, match.index);
        if (prefix) {
          result.push({
            type: token.type,
            text: prefix,
          });
        }
      }

      const nestedText = match[0];
      let nestedType: NarrativeTokenType = 'normal';
      if (OPEN_QUOTES.includes(nestedText[0])) {
        nestedType = 'dialogue';
      } else if (['（', '('].includes(nestedText[0])) {
        nestedType = 'thought';
      } else if (['【', '['].includes(nestedText[0])) {
        nestedType = 'bracket';
      }
      result.push({
        type: nestedType,
        text: nestedText,
      });

      lastIdx = innerRegex.lastIndex;
    }

    if (hasNested) {
      if (lastIdx < token.text.length) {
        const suffix = token.text.slice(lastIdx);
        if (suffix) {
          result.push({
            type: token.type,
            text: suffix,
          });
        }
      }
    } else {
      result.push(token);
    }
  }

  return result;
}

/**
 * 将酒馆/伴侣对谈消息分词为不同动作类型：动作、心理神态、台词、场景状态与常规文本
 * 并智能支持流式打字中途尚未闭合的尾部标记即时着色
 */
export function parseNarrativeTokens(raw: string): NarrativeToken[] {
  if (!raw) return [];

  const tokens: NarrativeToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  NARRATIVE_REGEX.lastIndex = 0;
  while ((match = NARRATIVE_REGEX.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const interstitial = raw.slice(lastIndex, match.index);
      // 检查间隙中是否包含未闭合动作（如以 * 或 ＊ 开头但未闭合的短动作，防止动作在台词前丢失颜色）
      const unclosedActionMatch = /^(\s*)(\*{1,3}|＊{1,3}|_{1,2})([^*\n＊_]{1,400})$/s.exec(interstitial);
      if (unclosedActionMatch) {
        if (unclosedActionMatch[1]) {
          tokens.push({ type: 'normal', text: unclosedActionMatch[1] });
        }
        tokens.push({
          type: 'action',
          text: unclosedActionMatch[2] + unclosedActionMatch[3],
        });
      } else {
        tokens.push({
          type: 'normal',
          text: interstitial,
        });
      }
    }

    const matchedText = match[0];
    tokens.push({
      type: classifyToken(matchedText),
      text: matchedText,
    });

    lastIndex = NARRATIVE_REGEX.lastIndex;
  }

  if (lastIndex < raw.length) {
    const trailingText = raw.slice(lastIndex);
    // 检查末尾是否有正在流式打字输出、尚未闭合的动作/台词/心理标记
    const delimiterMatch = new RegExp(
      `^(.*?)(\\*{1,3}|(?<![A-Za-z0-9])_{1,2}|＊{1,3}|[${OPEN_QUOTES}]|[（\\(]|[【\\[])([^“”"「」『』‘’'‹«›»（\\(\\)）\\[\\]【】*_＊]*)$`,
      's',
    ).exec(trailingText);
    if (delimiterMatch) {
      const [, prefix, delim, rest] = delimiterMatch;
      if (prefix) {
        tokens.push({ type: 'normal', text: prefix });
      }
      let trailingType: NarrativeTokenType = 'normal';
      if (['*', '_', '＊'].some((c) => delim.startsWith(c))) {
        trailingType = 'action';
      } else if (OPEN_QUOTES.includes(delim)) {
        trailingType = 'dialogue';
      } else if (['（', '('].includes(delim)) {
        trailingType = 'thought';
      } else if (['【', '['].includes(delim)) {
        trailingType = 'bracket';
      }
      tokens.push({ type: trailingType, text: delim + rest });
    } else {
      tokens.push({
        type: 'normal',
        text: trailingText,
      });
    }
  }

  const splitTokens = splitNestedTokens(tokens);

  // 智能隐式台词增强：若整条回复没有使用显式引号包裹台词，但存在肢体动作或心理标记，
  // 说明模型采用了“动作+裸台词”的小说对白规范，自动将具有实质内容的非空段落识别为台词！
  const hasExplicitDialogue = splitTokens.some((t) => t.type === 'dialogue');
  const hasActionOrThought = splitTokens.some((t) => t.type === 'action' || t.type === 'thought');

  if (!hasExplicitDialogue && hasActionOrThought) {
    return splitTokens.map((t) => {
      if (t.type === 'normal' && t.text.trim().length > 0) {
        return { type: 'dialogue', text: t.text };
      }
      return t;
    });
  }

  return splitTokens;
}

const NARRATIVE_CACHE = new Map<string, NarrativeToken[]>();
const MAX_NARRATIVE_CACHE = 1000;

export function getCachedNarrativeTokens(text: string): NarrativeToken[] {
  const cached = NARRATIVE_CACHE.get(text);
  if (cached) return cached;
  const parsed = parseNarrativeTokens(text);
  if (NARRATIVE_CACHE.size >= MAX_NARRATIVE_CACHE) {
    const firstKey = NARRATIVE_CACHE.keys().next().value;
    if (firstKey !== undefined) NARRATIVE_CACHE.delete(firstKey);
  }
  NARRATIVE_CACHE.set(text, parsed);
  return parsed;
}

export interface TavernMessageContentProps {
  content: string;
  searchQuery?: string;
  enabled?: boolean;
  isUser?: boolean;
  isDark?: boolean;
  isStreaming?: boolean;
  onSelectOption?: (text: string) => void;
  forbidExternalMedia?: boolean;
  onAllowExternalMedia?: () => void;
  /** Wave 43: 超过 6 行的代码/JSON 块默认折叠并带展开/复制栏 */
  collapseCodeBlocks?: boolean;
  /** Wave 52: 点击 Markdown 内嵌图片时打开大图灯箱预览 */
  onPreviewImage?: (src: string) => void;
}

export interface StatusPanelSection {
  title: string;
  lines: Array<{ label?: string; value: string }>;
}

type RichBlock =
  | { kind: 'text'; value: string }
  | { kind: 'details'; summary: string; body: string }
  | { kind: 'statusblock'; sections: StatusPanelSection[] }
  | { kind: 'options'; items: string[] }
  | { kind: 'code'; lang: string; value: string }
  | { kind: 'hr' }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'image'; alt: string; src: string };

const SAFE_MARKDOWN_IMAGE_RE = /!\[([^\]]{0,120})\]\(((?:data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]{8,420000}|https:\/\/[^\s)]{4,1000}))\)/i;
const STATUS_BLOCK_TAG_RE = /<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>[\s\S]*?<\s*\/\s*(?:StatusBlock|status_block|status_panel|char_status)\s*>/i;
const STANDALONE_STATUS_TAG_RE = /<\s*status[1-9]\b[^>]*>[\s\S]*?<\s*\/\s*status[1-9]\s*>/i;
const OPTIONS_BLOCK_TAG_RE = /<\s*(?:options|choices)\b[^>]*>[\s\S]*?<\s*\/\s*(?:options|choices)\s*>/i;

/**
 * 仅用于前端展示层的轻量清理：
 * - 隐藏未被正则隐藏的 MVU 变量更新块 <UpdateVariable> / <JSONPatch>
 * - 隐藏因超过 maxDepth 或未启用正则而残留的 <StatusPlaceHolderImpl/> / <Map/> 占位符
 * - 拆包像素酒馆 / DeepSeek 官方提示词常用的 <content>...</content> 外壳
 * - 隐藏 HTML 注释 <!-- ... -->
 * 注意：绝不修改原始 msg.content，保证 MVU 解析与导出完整。
 */
export const cleanTavernDisplayMarkup = (raw: string, isStreaming = false): string => {
  if (!raw) return '';
  let text = raw
    .replace(/<\s*UpdateVariable\b[^>]*>[\s\S]*?<\s*\/\s*UpdateVariable\s*>/gi, '')
    .replace(/<\s*JSONPatch\b[^>]*>[\s\S]*?<\s*\/\s*JSONPatch\s*>/gi, '')
    .replace(/<\s*(?:StatusPlaceHolderImpl|Map)\b[^>]*\/?\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*\/?\s*content\b[^>]*>/gi, '');

  if (isStreaming) {
    text = text
      .replace(/<\s*UpdateVariable\b[^>]*>[\s\S]*$/gi, '')
      .replace(/<\s*JSONPatch\b[^>]*>[\s\S]*$/gi, '');
  }

  return text.replace(/\n{3,}/g, '\n\n').trim();
};

export const parseOptionBlockItems = (rawBlock: string): string[] => {
  const inner = rawBlock
    .replace(/^<\s*(?:options|choices)\b[^>]*>/i, '')
    .replace(/<\s*\/\s*(?:options|choices)\s*>$/i, '')
    .trim();
  if (!inner) return [];

  const tagged: string[] = [];
  const childRe = /<\s*(?:option|choice|item|li)\b[^>]*>([\s\S]*?)<\s*\/\s*(?:option|choice|item|li)\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = childRe.exec(inner)) !== null) {
    const cleaned = m[1].replace(/<[^>]*>/g, '').trim();
    if (cleaned) tagged.push(cleaned);
  }
  if (tagged.length > 0) return tagged.slice(0, 8);

  return inner
    .split(/\r?\n/)
    .map((line) => line
      .trim()
      .replace(/^(?:[-*•·]+|\d+[.)、]|[A-Da-d][.)、]|【\d+】|\[\d+\])\s*/, '')
      .replace(/<[^>]*>/g, '')
      .trim())
    .filter((line) => line.length >= 2 && line.length <= 240)
    .slice(0, 8);
};

const unwrapCodeFences = (raw: string): string => raw
  .trim()
  .replace(/^```[a-zA-Z0-9_-]*[ \t]*\r?\n/, '')
  .replace(/\r?\n[ \t]*```[ \t]*$/, '')
  .trim();

export const parseStatusBlockSections = (rawXml: string): StatusPanelSection[] => {
  const inner = rawXml
    .replace(/^<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>/i, '')
    .replace(/<\s*\/\s*(?:StatusBlock|status_block|status_panel|char_status)\s*>$/i, '')
    .trim();
  const subMatches: Array<{ tag: string; body: string }> = [];
  const subRe = /<\s*(status[1-9]|[a-zA-Z][a-zA-Z0-9_-]{0,24})\b[^>]*>([\s\S]*?)<\s*\/\s*\1\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = subRe.exec(inner)) !== null) {
    const cleanedBody = unwrapCodeFences(m[2]);
    if (cleanedBody) subMatches.push({ tag: m[1], body: cleanedBody });
  }
  const chunks = subMatches.length > 0
    ? subMatches
    : [{ tag: 'status', body: unwrapCodeFences(inner) }].filter((c) => Boolean(c.body));

  return chunks.map((chunk, idx) => {
    const rawLines = chunk.body.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    let title = idx === 0 && /^status1$/i.test(chunk.tag) ? '当前状态' : `状态栏 ${idx + 1}`;
    const lines: Array<{ label?: string; value: string }> = [];
    for (const rawLine of rawLines) {
      const line = rawLine.replace(/^[-*•·]+\s+/, '').trim();
      if (!line) continue;
      const headingMatch = /^#{1,4}\s+(.{1,24})$/.exec(line);
      if (headingMatch?.[1]?.trim() && lines.length === 0) {
        title = headingMatch[1].trim();
        continue;
      }
      const nameMatch = /^(?:姓名|名称|角色|人物)\s*[:：]\s*([^,，\n]{1,32})/.exec(line);
      if (nameMatch?.[1]?.trim() && !/^[?？]+$/.test(nameMatch[1].trim())) {
        title = nameMatch[1].trim();
      } else if (/^(?:\[[^\]]{1,24}\]|【[^】]{1,24}】)$/.test(line) && lines.length === 0) {
        title = line.slice(1, -1).trim();
        continue;
      }
      const kv = /^([^:：\n]{1,20})\s*[:：]\s*(.+)$/.exec(line);
      if (kv && !/^https?$/i.test(kv[1].trim())) {
        lines.push({ label: kv[1].trim(), value: kv[2].trim() });
      } else {
        lines.push({ value: line });
      }
    }
    return { title, lines };
  }).filter((sec) => sec.lines.length > 0);
};

const hasRichMarkdownBlocks = (text: string): boolean => (
  STATUS_BLOCK_TAG_RE.test(text)
  || STANDALONE_STATUS_TAG_RE.test(text)
  || OPTIONS_BLOCK_TAG_RE.test(text)
  || /<\s*details\b[\s\S]*?<\s*\/\s*details\s*>/i.test(text)
  || /^```/m.test(text)
  || /^\s*(?:---|\*\*\*|___)\s*$/m.test(text)
  || /^\|.+\|[ \t]*\r?\n\|[ \t:|-]+\|/m.test(text)
  || SAFE_MARKDOWN_IMAGE_RE.test(text)
);

export const splitRichMarkdownBlocks = (text: string): RichBlock[] => {
  const blocks: RichBlock[] = [];
  const pattern = /(<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>[\s\S]*?<\s*\/\s*(?:StatusBlock|status_block|status_panel|char_status)\s*>|(?:<\s*status[1-9]\b[^>]*>[\s\S]*?<\s*\/\s*status[1-9]\s*>\s*)+|<\s*(?:options|choices)\b[^>]*>[\s\S]*?<\s*\/\s*(?:options|choices)\s*>|<\s*details\b[^>]*>[\s\S]*?<\s*\/\s*details\s*>|```[a-zA-Z0-9_-]*[ \t]*\r?\n[\s\S]*?\r?\n[ \t]*```[ \t]*)/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushPlainWithLines = (segment: string) => {
    if (!segment) return;
    const lines = segment.split(/\r?\n/);
    let buffer: string[] = [];
    const flushBuffer = () => {
      const joined = buffer.join('\n');
      if (joined) blocks.push({ kind: 'text', value: joined });
      buffer = [];
    };

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
        flushBuffer();
        blocks.push({ kind: 'hr' });
        continue;
      }
      const imgMatch = SAFE_MARKDOWN_IMAGE_RE.exec(line);
      if (imgMatch) {
        const before = line.slice(0, imgMatch.index).trim();
        const after = line.slice(imgMatch.index + imgMatch[0].length).trim();
        if (before) buffer.push(before);
        flushBuffer();
        blocks.push({ kind: 'image', alt: imgMatch[1] || '场景插图', src: imgMatch[2] });
        if (after) buffer.push(after);
        continue;
      }
      if (
        line.trim().startsWith('|')
        && line.trim().endsWith('|')
        && i + 1 < lines.length
        && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])
      ) {
        flushBuffer();
        const parseRow = (rowLine: string) => rowLine.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
        const headers = parseRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
          rows.push(parseRow(lines[i]));
          i += 1;
        }
        i -= 1;
        blocks.push({ kind: 'table', headers, rows });
        continue;
      }
      buffer.push(line);
    }
    flushBuffer();
  };

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushPlainWithLines(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('```')) {
      const trimmedToken = token.trim();
      const firstNewline = trimmedToken.indexOf('\n');
      const lang = trimmedToken.slice(3, firstNewline).trim();
      const codeBody = trimmedToken.slice(firstNewline + 1).replace(/\r?\n[ \t]*```[ \t]*$/, '');
      blocks.push({ kind: 'code', lang, value: codeBody });
    } else if (/^<\s*(?:StatusBlock|status_block|status_panel|char_status|status[1-9])\b/i.test(token)) {
      const sections = parseStatusBlockSections(token);
      if (sections.length > 0) {
        blocks.push({ kind: 'statusblock', sections });
      }
    } else if (/^<\s*(?:options|choices)\b/i.test(token)) {
      const items = parseOptionBlockItems(token);
      if (items.length > 0) {
        blocks.push({ kind: 'options', items });
      }
    } else {
      const summaryMatch = token.match(/<\s*summary\b[^>]*>([\s\S]*?)<\s*\/\s*summary\s*>/i);
      const summary = summaryMatch ? summaryMatch[1].replace(/<[^>]*>/g, '').trim() : '展开详情';
      const innerBody = token
        .replace(/^<\s*details\b[^>]*>/i, '')
        .replace(/<\s*\/\s*details\s*>$/i, '')
        .replace(/<\s*summary\b[^>]*>[\s\S]*?<\s*\/\s*summary\s*>/i, '')
        .trim();
      blocks.push({ kind: 'details', summary: summary || '展开详情', body: innerBody });
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    pushPlainWithLines(text.slice(lastIndex));
  }
  return blocks;
};

const InlineNarrativeRenderer: React.FC<{
  text: string;
  searchQuery: string;
  enabled: boolean;
  isUser: boolean;
  isDark: boolean;
  isStreaming: boolean;
}> = ({ text, searchQuery, enabled, isUser, isDark, isStreaming }) => {
  const tokens = useMemo(() => {
    if (!enabled || !text) return [];
    return isStreaming ? parseNarrativeTokens(text) : getCachedNarrativeTokens(text);
  }, [enabled, text, isStreaming]);

  if (!text) return null;

  if (!enabled) {
    return (
      <>
        {highlightMessage(text, searchQuery).map((part, index) => (
          part.hit ? (
            <mark key={index} className="bg-amber-200 text-slate-950 rounded-sm">
              {part.text}
            </mark>
          ) : (
            part.text
          )
        ))}
      </>
    );
  }

  return (
    <>
      {tokens.map((token, tokenIdx) => {
        const highlightedParts = highlightMessage(token.text, searchQuery);

        const renderedText = highlightedParts.map((part, partIdx) => (
          part.hit ? (
            <mark key={`${tokenIdx}_${partIdx}`} className="bg-amber-200 text-slate-950 rounded-sm">
              {part.text}
            </mark>
          ) : (
            part.text
          )
        ));

        if (token.type === 'action') {
          const actionClass = isUser
            ? 'tavern-narrative-italic italic font-medium text-sky-100'
            : isDark
            ? 'tavern-narrative-italic italic font-semibold text-sky-300 tracking-wide'
            : 'tavern-narrative-italic italic text-[#4a6f94]';
          return (
            <span key={tokenIdx} className={actionClass}>
              {renderedText}
            </span>
          );
        }

        if (token.type === 'thought') {
          const thoughtClass = isUser
            ? 'tavern-narrative-italic italic font-medium text-purple-200'
            : isDark
            ? 'tavern-narrative-italic italic font-semibold text-purple-300 tracking-wide'
            : 'tavern-narrative-italic italic text-[#7c55a8]';
          return (
            <span key={tokenIdx} className={thoughtClass}>
              {renderedText}
            </span>
          );
        }

        if (token.type === 'dialogue') {
          const dialogueClass = isUser
            ? 'tavern-dialogue-quote font-bold text-rose-200 tracking-wide'
            : isDark
            ? 'tavern-dialogue-quote font-bold text-rose-300 tracking-wide'
            : 'tavern-dialogue-quote font-semibold text-[#c0265f]';
          return (
            <span key={tokenIdx} className={dialogueClass}>
              {renderedText}
            </span>
          );
        }

        if (token.type === 'bracket') {
          const bracketClass = isUser
            ? 'font-mono font-medium text-emerald-200 text-[0.95em]'
            : isDark
            ? 'font-mono font-semibold text-emerald-400 text-[0.95em]'
            : 'font-medium text-[#2f7a62] text-[0.95em]';
          return (
            <span key={tokenIdx} className={bracketClass}>
              {renderedText}
            </span>
          );
        }

        const normalClass = isUser
          ? 'font-normal text-white'
          : isDark
          ? 'font-normal text-slate-200'
          : 'font-normal text-slate-800';
        return (
          <span key={tokenIdx} className={normalClass}>
            {renderedText}
          </span>
        );
      })}
    </>
  );
};

const copyCodeTextSafe = async (value: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
};

const CodeBlockCard: React.FC<{
  lang: string;
  value: string;
  collapsed: boolean;
}> = ({ lang, value, collapsed }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const lineCount = value.split('\n').length;

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void copyCodeTextSafe(value).then((ok) => {
      if (!ok) return;
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 1500);
    });
  };

  const copyBtn = (
    <button
      type="button"
      data-testid="tavern-code-copy-btn"
      onClick={handleCopy}
      className={`rounded-md border px-2 py-0.5 text-[9px] font-bold transition ${
        copied
          ? 'border-emerald-500/70 bg-emerald-600/90 text-white'
          : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
      }`}
    >
      {copied ? '✓ 已复制' : '复制'}
    </button>
  );

  if (collapsed) {
    return (
      <details
        data-tavern-collapsed-code="true"
        className="my-1.5 overflow-hidden rounded-xl border border-slate-700/70 bg-slate-900/95 text-slate-100"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 font-mono text-[10px] font-bold text-slate-300 hover:bg-slate-800/80">
          <span>💻 {lang || 'code'} · {lineCount} 行（点击展开）</span>
          {copyBtn}
        </summary>
        <pre className="overflow-x-auto border-t border-slate-800 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-100">
          <code>{value}</code>
        </pre>
      </details>
    );
  }

  return (
    <div
      data-tavern-code-block="true"
      className="my-1.5 overflow-hidden rounded-xl border border-slate-700/70 bg-slate-900/95 text-slate-100"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/60 px-3 py-1 font-mono text-[10px] font-bold text-slate-300">
        <span>{lang || 'code'} · {lineCount} 行</span>
        {copyBtn}
      </div>
      <pre className="overflow-x-auto p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-100">
        <code>{value}</code>
      </pre>
    </div>
  );
};

export const TavernMessageContent: React.FC<TavernMessageContentProps> = React.memo(({
  content,
  searchQuery = '',
  enabled = true,
  isUser = false,
  isDark = false,
  isStreaming = false,
  onSelectOption,
  forbidExternalMedia = false,
  onAllowExternalMedia,
  collapseCodeBlocks = false,
  onPreviewImage,
}) => {
  const sanitizedContent = useMemo(() => {
    const visible = sanitizeTavernVisibleContent(content, isStreaming);
    return isUser ? visible : cleanTavernDisplayMarkup(visible, isStreaming);
  }, [content, isStreaming, isUser]);

  const richBlocks = useMemo(
    () => (!isStreaming && sanitizedContent && hasRichMarkdownBlocks(sanitizedContent) ? splitRichMarkdownBlocks(sanitizedContent) : null),
    [sanitizedContent, isStreaming],
  );

  if (!sanitizedContent) return null;

  if (!richBlocks) {
    return (
      <InlineNarrativeRenderer
        text={sanitizedContent}
        searchQuery={searchQuery}
        enabled={enabled}
        isUser={isUser}
        isDark={isDark}
        isStreaming={isStreaming}
      />
    );
  }

  return (
    <span className="block space-y-2">
      {richBlocks.map((block, idx) => {
        if (block.kind === 'hr') {
          return <hr key={idx} className={`my-2 border-0 border-t ${isDark ? 'border-rose-200/25' : 'border-pink-200/80'}`} />;
        }
        if (block.kind === 'image') {
          if (forbidExternalMedia && isRemoteExternalMediaUrl(block.src)) {
            let hostLabel = '外部图片';
            try {
              hostLabel = new URL(block.src).hostname || hostLabel;
            } catch {}
            return (
              <div
                key={idx}
                className={`my-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                  isDark ? 'border-amber-300/30 bg-black/35 text-amber-100' : 'border-amber-200 bg-amber-50/80 text-amber-900'
                }`}
              >
                <span>🔒 已拦截外部图片（{hostLabel} · 防止追踪与 IP 泄露）</span>
                {onAllowExternalMedia && (
                  <button
                    type="button"
                    onClick={onAllowExternalMedia}
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                      isDark ? 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/30' : 'bg-white text-amber-800 border border-amber-300 hover:bg-amber-100'
                    }`}
                  >
                    信任本角色卡外链
                  </button>
                )}
              </div>
            );
          }
          return (
            <img
              key={idx}
              src={block.src}
              alt={block.alt}
              loading="lazy"
              onClick={onPreviewImage ? () => onPreviewImage(block.src) : undefined}
              className={`my-1.5 max-h-72 w-auto max-w-full rounded-xl border border-pink-200/50 object-contain shadow-sm ${
                onPreviewImage ? 'cursor-pointer hover:opacity-95 transition-opacity' : ''
              }`}
            />
          );
        }
        if (block.kind === 'code') {
          const lineCount = block.value.split('\n').length;
          return (
            <CodeBlockCard
              key={idx}
              lang={block.lang}
              value={block.value}
              collapsed={collapseCodeBlocks && lineCount > 6}
            />
          );
        }
        if (block.kind === 'table') {
          return (
            <div key={idx} className="overflow-x-auto rounded-xl border border-pink-200/70">
              <table className="w-full border-collapse text-[11px]">
                <thead className={isDark ? 'bg-white/10 text-rose-100' : 'bg-pink-50/80 text-slate-700'}>
                  <tr>
                    {block.headers.map((h, hi) => (
                      <th key={hi} className="border-b border-pink-200/60 px-2 py-1 text-left font-bold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, ri) => (
                    <tr key={ri} className={ri % 2 ? (isDark ? 'bg-white/5' : 'bg-slate-50/60') : ''}>
                      {row.map((cell, ci) => (
                        <td key={ci} className="border-t border-pink-100/60 px-2 py-1">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.kind === 'options') {
          return (
            <div
              key={idx}
              className={`rounded-2xl border p-2 space-y-1.5 ${isDark ? 'border-amber-300/25 bg-black/30' : 'border-pink-200/80 bg-pink-50/45'}`}
            >
              <div className={`text-[10px] font-black tracking-wide ${isDark ? 'text-amber-200/90' : 'text-pink-700'}`}>
                ✦ 剧情行动选项
              </div>
              <div className="flex flex-col gap-1.5">
                {block.items.map((item, oIdx) => (
                  <button
                    key={oIdx}
                    type="button"
                    disabled={!onSelectOption}
                    onClick={() => onSelectOption?.(item)}
                    className={`w-full rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-medium transition-all ${
                      isDark
                        ? 'border-rose-200/20 bg-white/5 text-rose-100 hover:border-amber-300/50 hover:bg-white/10'
                        : 'border-pink-200/80 bg-white/90 text-slate-700 hover:border-pink-400 hover:bg-pink-50/70 hover:text-pink-800 shadow-2xs'
                    } ${onSelectOption ? 'cursor-pointer active:scale-[0.99]' : 'cursor-default opacity-85'}`}
                  >
                    <span className={`mr-1.5 font-mono text-[10px] font-bold ${isDark ? 'text-amber-300' : 'text-pink-500'}`}>
                      {oIdx + 1}.
                    </span>
                    {item}
                  </button>
                ))}
              </div>
            </div>
          );
        }
        if (block.kind === 'statusblock') {
          return (
            <details
              key={idx}
              open
              className={`rounded-2xl border overflow-hidden ${isDark ? 'border-amber-300/25 bg-black/35 text-rose-100' : 'border-pink-200/90 bg-gradient-to-b from-pink-50/70 to-white/95 text-slate-700 shadow-xs'}`}
            >
              <summary className={`cursor-pointer select-none px-3 py-1.5 text-[11px] font-black flex items-center justify-between ${isDark ? 'bg-white/5 text-amber-200' : 'bg-pink-50/90 text-pink-700'}`}>
                <span>📋 角色状态面板（{block.sections.map((s) => s.title).join(' · ')}）</span>
              </summary>
              <div className={`grid gap-2 p-2.5 ${block.sections.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
                {block.sections.map((section, sIdx) => (
                  <div
                    key={sIdx}
                    className={`rounded-xl border p-2 space-y-1 text-[11px] ${isDark ? 'border-rose-200/15 bg-white/5' : 'border-pink-100 bg-white/90'}`}
                  >
                    <div className={`text-[10.5px] font-black pb-1 border-b ${isDark ? 'border-rose-200/15 text-amber-200' : 'border-pink-100 text-rose-600'}`}>
                      {section.title}
                    </div>
                    <div className="space-y-0.5 leading-relaxed">
                      {section.lines.map((line, lIdx) => (
                        <div key={lIdx} className="break-words">
                          {line.label ? (
                            <>
                              <span className={`font-bold ${isDark ? 'text-rose-200/80' : 'text-slate-500'}`}>{line.label}：</span>
                              <span className={isDark ? 'text-slate-100' : 'text-slate-800'}>{line.value}</span>
                            </>
                          ) : (
                            <span className={isDark ? 'text-rose-100/85' : 'text-slate-600'}>{line.value}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          );
        }
        if (block.kind === 'details') {
          return (
            <details key={idx} className={`rounded-xl border px-2.5 py-1.5 ${isDark ? 'border-rose-300/25 bg-black/25 text-rose-100' : 'border-pink-200/80 bg-pink-50/40 text-slate-700'}`}>
              <summary className="cursor-pointer select-none text-[11px] font-bold">{block.summary}</summary>
              <div className="mt-1.5 whitespace-pre-wrap border-t border-current/10 pt-1.5 text-[11px]">
                <InlineNarrativeRenderer
                  text={block.body}
                  searchQuery={searchQuery}
                  enabled={enabled}
                  isUser={isUser}
                  isDark={isDark}
                  isStreaming={false}
                />
              </div>
            </details>
          );
        }
        return (
          <span key={idx} className="block whitespace-pre-wrap">
            <InlineNarrativeRenderer
              text={block.value}
              searchQuery={searchQuery}
              enabled={enabled}
              isUser={isUser}
              isDark={isDark}
              isStreaming={false}
            />
          </span>
        );
      })}
    </span>
  );
});
