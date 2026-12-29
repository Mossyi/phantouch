import { createSseParser, LlmStreamInterrupted } from './sseParser';
import { sanitizeApiKeyForHeader } from '../apiKeyPool';
import { fetchTextStreamWithTimeout, fetchTextWithTimeout } from '../httpClient';
import { compileInstructPrompt, type InstructTemplateId } from './instructTemplates';

export { sanitizeApiKeyForHeader };

export type LlmApiProtocol = 'openai' | 'anthropic' | 'gemini' | 'text_completion';
export type LlmReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type LlmFinishReason = 'stop' | 'length' | 'content_filter' | 'tool_calls';

export const isClaude5SamplingLockedModel = (model?: string): boolean =>
  /claude-(?:opus-4-7|fable|opus-5|sonnet-5|haiku-5)/i.test(String(model || '').trim());

export const parseRetryAfterHeaderMs = (headers?: Headers | null): number | undefined => {
  const raw = headers?.get?.('retry-after')?.trim();
  if (!raw) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    return Math.min(10_000, Math.max(0, Math.round(Number(raw) * 1000)));
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.min(10_000, Math.max(0, dateMs - Date.now()));
  }
  return undefined;
};

export const normalizeLlmFinishReason = (raw: unknown): LlmFinishReason | undefined => {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!s) return undefined;
  if (s === 'length' || s === 'max_tokens' || s === 'max_output_tokens' || s === 'model_length' || s === 'model_context_window_exceeded') return 'length';
  if (
    s === 'content_filter'
    || s === 'safety'
    || s === 'recitation'
    || s === 'prohibited_content'
    || s === 'blocklist'
    || s === 'spii'
    || s === 'image_safety'
    || s === 'refusal'
  ) {
    return 'content_filter';
  }
  if (s === 'tool_calls' || s === 'tool_use' || s === 'function_call') return 'tool_calls';
  if (s === 'stop' || s === 'end_turn' || s === 'stop_sequence') return 'stop';
  return undefined;
};

/**
 * Wave 71 (ST 1.20.2 `#6526` / `24574d57` 对齐):
 * 当模型服务端提前中止回复（达到 Max Tokens 上限、触发安全过滤/版权拦截、或提示词被阻断）时，
 * 返回面向用户的清晰中文提示文案；若已开启自动续写则跳过长度截断提示避免重复打扰。
 */
export const describeEarlyStopWarning = (
  usage?: LlmUsageStats | null,
  options?: { maxTokens?: number; autoContinueEnabled?: boolean },
): string | null => {
  if (!usage) return null;
  const blocked = typeof usage.blockedPromptReason === 'string' ? usage.blockedPromptReason.trim().toUpperCase() : '';
  if (blocked) {
    return `模型服务端拦截了本次提示词（${blocked}），请调整措辞或切换安全过滤设置。`;
  }
  const rawUpper = typeof usage.rawFinishReason === 'string' ? usage.rawFinishReason.trim().toUpperCase() : '';
  if (
    usage.finishReason === 'length'
    || rawUpper === 'MAX_TOKENS'
    || rawUpper === 'MAX_OUTPUT_TOKENS'
    || rawUpper === 'MODEL_LENGTH'
    || rawUpper === 'LENGTH'
    || rawUpper === 'MODEL_CONTEXT_WINDOW_EXCEEDED'
  ) {
    if (options?.autoContinueEnabled) return null;
    const limit = typeof options?.maxTokens === 'number' && options.maxTokens > 0
      ? Math.round(options.maxTokens)
      : undefined;
    return limit
      ? `回复已达最大输出长度上限（${limit} tokens，含思考过程），可点击续写或调大 Max Tokens。`
      : '回复已达最大输出长度上限，可点击续写或调大 Max Tokens。';
  }
  if (rawUpper === 'RECITATION') {
    return '模型服务端因疑似版权文本背诵中止了本次回复（RECITATION）。';
  }
  if (
    usage.finishReason === 'content_filter'
    || rawUpper === 'CONTENT_FILTER'
    || rawUpper === 'SAFETY'
    || rawUpper === 'PROHIBITED_CONTENT'
    || rawUpper === 'BLOCKLIST'
    || rawUpper === 'SPII'
    || rawUpper === 'IMAGE_SAFETY'
    || rawUpper === 'REFUSAL'
  ) {
    return `模型内容安全过滤中止了本次回复（${rawUpper || 'CONTENT_FILTER'}）。`;
  }
  if (rawUpper === 'OTHER') {
    return '模型服务端因未指定原因提前中止了本次回复（OTHER）。';
  }
  return null;
};

export interface LlmTokenLogprob {
  token: string;
  logprob: number;
  topLogprobs?: Array<{ token: string; logprob: number }>;
}

export interface LlmWebCitation {
  title: string;
  url: string;
}

export interface LlmUsageStats {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  cachedTokens?: number;
  cacheCreationTokens?: number;
  /** Wave 62: 推理模型思考输出 Token 统计（Gemini thoughtsTokenCount / OpenAI reasoning_tokens） */
  reasoningTokens?: number;
  latencyMs?: number;
  tokensPerSec?: number;
  model?: string;
  /** 标准化结束原因（用于精准检测 max_tokens 截断与安全审查拦截） */
  finishReason?: LlmFinishReason;
  /** Wave 71 (ST #6526): 供应商原始结束原因（如 MAX_TOKENS / SAFETY / RECITATION / OTHER） */
  rawFinishReason?: string;
  /** Wave 71 (ST #6526): 提示词被供应商直接拦截的原因（如 Gemini promptFeedback.blockReason） */
  blockedPromptReason?: string;
}

export interface NativeToolDefinition {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

export interface NativeToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
  /** Wave 56: Gemini 2.5/3 思考模式回传 functionCall 所需的 thoughtSignature */
  thoughtSignature?: string;
}

export type AnthropicRawThinkingBlock =
  | { type: 'thinking'; thinking: string; signature?: string }
  | { type: 'redacted_thinking'; data: string };

/** Wave 74 (ST 1.20.2): 跨协议结构化输出 JSON Schema 配置 */
export interface LlmJsonSchemaConfig {
  name?: string;
  description?: string;
  schema: Record<string, unknown>;
  strict?: boolean;
}

export interface NativeAdapterCallParams {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: any[];
  temperature: number;
  topP?: number;
  topK?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  seed?: number;
  maxTokens: number;
  stop?: string[];
  reasoningEffort?: LlmReasoningEffort;
  thinkingBudget?: number;
  enablePromptCache?: boolean;
  /** ST 1.19 Claude Prompt Caching TTL（默认 5m，长停顿 RP 可选 1h） */
  promptCacheTtl?: '5m' | '1h';
  /** Wave 59: ST 可配置 Prompt 缓存滚动深度（0..10，默认 2） */
  cachingAtDepth?: number;
  /** ST 1.19 联网搜索开关（Gemini google_search / Anthropic web_search_20250305 / OpenRouter web plugin） */
  enableWebSearch?: boolean;
  /** Wave 69 (ST 1.20+): Gemini 2.5/3 原生 url_context 网页直读工具 */
  enableGeminiUrlContext?: boolean;
  /** Wave 69 (ST 1.20+): Gemini 多模态媒体分辨率档位（MEDIA_RESOLUTION_LOW / MEDIUM / HIGH） */
  geminiMediaResolution?: 'low' | 'medium' | 'high';
  /** ST 1.19 `openai.js: request_images`：请求原生多模态生图返回（Gemini responseModalities / OpenRouter modalities） */
  requestInlineImages?: boolean;
  /** Wave 70 (ST openai.js): Gemini 原生内联生图画幅比（imageConfig.aspectRatio） */
  requestImageAspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** Wave 74 (ST 1.20.2): 结构化输出 JSON Schema 约束 */
  jsonSchema?: LlmJsonSchemaConfig;
  /** ST 1.19 请求体参数排除黑名单（如对 o1/o3 或中转剔除 temperature / top_p / frequency_penalty） */
  excludeBodyParams?: string[];
  customHeaders?: Record<string, string>;
  customBody?: Record<string, unknown>;
  /** Wave 55: 原生 Anthropic / Gemini 协议工具声明（硬件工具 + MCP / 酒馆工具） */
  tools?: NativeToolDefinition[];
  signal?: AbortSignal;
  onTextDelta?: (fullText: string) => void;
  onReasoningDelta?: (fullReasoning: string) => void;
}

export interface NativeAdapterResult {
  content: string;
  thinking: string;
  usage?: LlmUsageStats;
  citations?: LlmWebCitation[];
  logprobs?: LlmTokenLogprob[];
  inlineImages?: string[];
  toolCalls?: NativeToolCall[];
  /** Wave 56: Anthropic 思考+工具联用回放所需的原始 thinking/redacted_thinking 块（含 signature） */
  anthropicThinkingBlocks?: AnthropicRawThinkingBlock[];
}

export interface CustomRequestMacroContext {
  charName?: string;
  userName?: string;
  model?: string;
}

/**
 * ST 1.19 `openai.js`: 对自定义请求头与自定义请求体递归执行 `{{char}}` / `{{user}}` / `{{model}}` 宏替换。
 * 有界深度（最多 6 层），绝不修改原对象。
 */
export const expandCustomRequestMacros = <T>(
  value: T,
  ctx?: CustomRequestMacroContext,
  depth = 0,
): T => {
  if (!ctx || depth > 6 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (!value.includes('{{')) return value;
    const replaced = value
      .replace(/\{\{\s*char\s*\}\}/gi, () => ctx.charName ?? '')
      .replace(/\{\{\s*user\s*\}\}/gi, () => ctx.userName ?? '')
      .replace(/\{\{\s*model\s*\}\}/gi, () => ctx.model ?? '');
    return replaced as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => expandCustomRequestMacros(item, ctx, depth + 1)) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = expandCustomRequestMacros(v, ctx, depth + 1);
    }
    return out as T;
  }
  return value;
};

const BLOCKED_CUSTOM_HEADER_NAMES = new Set([
  'host', 'content-length', 'transfer-encoding', 'connection', 'keep-alive', 'upgrade', 'cookie',
]);

/**
 * 展开自定义 HTTP Header 中的 `{{char}}`/`{{user}}`/`{{model}}` 宏，
 * 同时剥离 CR/LF/NUL 防止 CRLF 注入，并将超出 ISO-8859-1 的中文/Unicode 字符安全百分比编码，避免 `fetch()` 抛 TypeError。
 */
export const expandCustomRequestHeaders = (
  headers?: Record<string, string>,
  ctx?: CustomRequestMacroContext,
): Record<string, string> => {
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return {};
  const out: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = String(rawKey || '').trim();
    if (!key || !/^[A-Za-z0-9-]+$/.test(key)) continue;
    if (BLOCKED_CUSTOM_HEADER_NAMES.has(key.toLowerCase())) continue;
    if (typeof rawVal !== 'string') continue;
    const expanded = ctx ? expandCustomRequestMacros(rawVal, ctx) : rawVal;
    const clean = String(expanded)
      .replace(/[\r\n\0]+/g, ' ')
      .replace(/[^\u0020-\u007e]/g, (ch) => encodeURIComponent(ch))
      .trim()
      .slice(0, 1024);
    if (clean) out[key] = clean;
  }
  return out;
};

export const stripConflictingHeaders = (
  headers: Record<string, string> | undefined,
  blockedLowerNames: ReadonlyArray<string>,
): Record<string, string> => {
  if (!headers) return {};
  const blocked = new Set(blockedLowerNames.map((n) => n.toLowerCase()));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (blocked.has(k.toLowerCase())) continue;
    out[k] = v;
  }
  return out;
};

/** 从 OpenAI / OpenRouter 响应 message 或 delta 中提取联网引用（annotations / url_citation） */
export const extractOpenAiCitations = (rawObj: any): LlmWebCitation[] => {
  if (!rawObj || typeof rawObj !== 'object') return [];
  const annotations = Array.isArray(rawObj.annotations) ? rawObj.annotations : [];
  const out: LlmWebCitation[] = [];
  const seen = new Set<string>();
  for (const item of annotations) {
    if (!item || typeof item !== 'object') continue;
    const cit = item.url_citation && typeof item.url_citation === 'object' ? item.url_citation : item;
    const url = typeof cit.url === 'string' ? cit.url.trim() : '';
    if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    const title = typeof cit.title === 'string' && cit.title.trim() ? cit.title.trim() : url;
    out.push({ title, url });
    if (out.length >= 20) break;
  }
  return out;
};

const SAFE_INLINE_IMAGE_MIME_RE = /^image\/(?:png|jpe?g|webp|gif|avif)$/i;

/** 从 OpenAI / OpenRouter 响应 message 或 delta 中安全提取内联生图 URL/dataURL（最多 4 张，仅放行光栅图） */
export const extractOpenAiInlineImages = (rawObj: any): string[] => {
  if (!rawObj || typeof rawObj !== 'object') return [];
  const out: string[] = [];
  const pushUrl = (u: unknown) => {
    if (out.length >= 4 || typeof u !== 'string') return;
    const clean = u.trim();
    if (!clean) return;
    if (/^(?:data:image\/(?:png|jpe?g|webp|gif|avif);base64,|https?:\/\/)/i.test(clean) && !out.includes(clean)) {
      out.push(clean);
    }
  };
  if (Array.isArray(rawObj.images)) {
    for (const item of rawObj.images) {
      if (typeof item === 'string') pushUrl(item);
      else if (item && typeof item === 'object') {
        pushUrl(item.image_url?.url ?? item.url ?? (item.b64_json ? `data:image/png;base64,${item.b64_json}` : ''));
      }
    }
  }
  if (Array.isArray(rawObj.content)) {
    for (const part of rawObj.content) {
      if (part?.type === 'image_url') pushUrl(part.image_url?.url ?? part.image_url);
      else if (part?.type === 'output_image' && typeof part?.b64_json === 'string' && part.b64_json) {
        const mime = typeof part.mime_type === 'string' && SAFE_INLINE_IMAGE_MIME_RE.test(part.mime_type) ? part.mime_type : 'image/png';
        pushUrl(`data:${mime};base64,${part.b64_json}`);
      } else if (part?.type === 'image' && part?.source?.data) {
        const mime = typeof part.source.media_type === 'string' && SAFE_INLINE_IMAGE_MIME_RE.test(part.source.media_type) ? part.source.media_type : 'image/png';
        pushUrl(`data:${mime};base64,${part.source.data}`);
      }
    }
  }
  return out;
};

const PROTECTED_BODY_KEYS = new Set(['model', 'messages', 'contents', 'prompt', 'input', 'stream']);
const UNSAFE_PATH_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * ST 1.19 `custom-request.js` 参数排除黑名单：
 * 安全移除请求体（支持点分路径如 `provider.quantizations` 及 Gemini `generationConfig` 内）被指定剔除的参数，保留必需结构字段。
 */
export const applyExcludeBodyParams = <T extends Record<string, unknown>>(
  body: T,
  excludeBodyParams?: string[],
): T => {
  if (!Array.isArray(excludeBodyParams) || excludeBodyParams.length === 0) return body;
  const blocked = new Set(
    excludeBodyParams
      .map((s) => String(s || '').trim())
      .filter((s) => s.length > 0 && !PROTECTED_BODY_KEYS.has(s)),
  );
  if (blocked.size === 0) return body;
  const out: Record<string, unknown> = { ...body };
  for (const key of blocked) {
    if (key.includes('.')) {
      const parts = key.split('.').filter(Boolean);
      if (parts.length < 2 || parts.some((p) => UNSAFE_PATH_KEYS.has(p)) || PROTECTED_BODY_KEYS.has(parts[0])) continue;
      const rootVal = out[parts[0]];
      if (!rootVal || typeof rootVal !== 'object' || Array.isArray(rootVal)) continue;
      const clonedRoot: Record<string, unknown> = { ...(rootVal as Record<string, unknown>) };
      let cursor: Record<string, unknown> = clonedRoot;
      let valid = true;
      for (let i = 1; i < parts.length - 1; i += 1) {
        const next = cursor[parts[i]];
        if (!next || typeof next !== 'object' || Array.isArray(next)) {
          valid = false;
          break;
        }
        const clonedNext: Record<string, unknown> = { ...(next as Record<string, unknown>) };
        cursor[parts[i]] = clonedNext;
        cursor = clonedNext;
      }
      if (valid) {
        delete cursor[parts[parts.length - 1]];
        out[parts[0]] = clonedRoot;
      }
    } else {
      delete out[key];
    }
  }
  if (out.generationConfig && typeof out.generationConfig === 'object' && !Array.isArray(out.generationConfig)) {
    const gc: Record<string, unknown> = { ...(out.generationConfig as Record<string, unknown>) };
    for (const key of blocked) {
      if (!key.includes('.')) delete gc[key];
    }
    out.generationConfig = gc;
  }
  return out as T;
};

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v));

const setDottedPathDeep = (
  target: Record<string, unknown>,
  parts: string[],
  value: unknown,
  depth = 0,
): void => {
  if (depth > 8 || parts.length === 0) return;
  const [head, ...rest] = parts;
  if (!head || UNSAFE_PATH_KEYS.has(head)) return;
  if (rest.length === 0) {
    if (isPlainRecord(target[head]) && isPlainRecord(value)) {
      const merged: Record<string, unknown> = { ...(target[head] as Record<string, unknown>) };
      for (const [k, v] of Object.entries(value)) {
        if (UNSAFE_PATH_KEYS.has(k)) continue;
        const subParts = k.includes('.') ? k.split('.').filter(Boolean) : [k];
        setDottedPathDeep(merged, subParts, v, depth + 1);
      }
      target[head] = merged;
    } else {
      target[head] = value;
    }
    return;
  }
  const existing = isPlainRecord(target[head]) ? { ...(target[head] as Record<string, unknown>) } : {};
  setDottedPathDeep(existing, rest, value, depth + 1);
  target[head] = existing;
};

/**
 * ST 1.20 Additional Parameters：安全深合并 `customBody`，支持点分嵌套路径（如 `generationConfig.thinkingConfig.thinkingLevel`）与对象局部覆写。
 */
export const mergeCustomBodyOverrides = <T extends Record<string, unknown>>(
  base: T,
  overrides: Record<string, unknown> | undefined,
  protectedKeys: Iterable<string> = PROTECTED_BODY_KEYS,
): T => {
  if (!isPlainRecord(overrides)) return base;
  const blocked = new Set(protectedKeys);
  const out: Record<string, unknown> = { ...base };
  for (const [rawKey, value] of Object.entries(overrides)) {
    const key = rawKey.trim();
    if (!key || UNSAFE_PATH_KEYS.has(key)) continue;
    const parts = key.includes('.') ? key.split('.').filter(Boolean) : [key];
    if (parts.length === 0 || parts.some((p) => UNSAFE_PATH_KEYS.has(p))) continue;
    if (blocked.has(parts[0])) continue;
    if (PROTECTED_BODY_KEYS.has(parts[0])) continue;
    setDottedPathDeep(out, parts, value, 0);
  }
  return out as T;
};

const parseYamlScalar = (raw: string): unknown => {
  const s = raw.trim();
  if (!s) return '';
  if (s === 'true' || s === 'True' || s === 'TRUE') return true;
  if (s === 'false' || s === 'False' || s === 'FALSE') return false;
  if (s === 'null' || s === 'Null' || s === 'NULL' || s === '~') return null;
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      try {
        return JSON.parse(s);
      } catch {
        return s.slice(1, -1);
      }
    }
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if ((s.startsWith('[') && s.endsWith(']')) || (s.startsWith('{') && s.endsWith('}'))) {
    try {
      return JSON.parse(s);
    } catch {
      // fall through
    }
  }
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  return s;
};

/**
 * ST 1.20 Additional Parameters：同时兼容 JSON 与轻量 YAML（支持缩进嵌套对象、点分键名、`- item` 列表与 `#` 注释）。
 */
export const parseFlexibleJsonOrYamlObject = (rawText: string): Record<string, unknown> | null => {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return isPlainRecord(parsed) ? parsed : null;
  } catch {
    // Fallback to ST 1.20 YAML syntax
  }
  const lines = trimmed
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      let inSingle = false;
      let inDouble = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === "'" && !inDouble) inSingle = !inSingle;
        else if (ch === '"' && !inSingle && line[i - 1] !== '\\') inDouble = !inDouble;
        else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .filter((line) => line.trim().length > 0 && line.trim() !== '---' && line.trim() !== '...');
  if (lines.length === 0) return null;

  const root: Record<string, unknown> = {};
  const stack: Array<{ indent: number; target: Record<string, unknown> | unknown[]; parentObj?: Record<string, unknown>; parentKey?: string }> = [
    { indent: -1, target: root },
  ];
  let parsedAny = false;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const indent = rawLine.length - rawLine.trimStart().length;
    const content = rawLine.trim();
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    const top = stack[stack.length - 1];

    if (content.startsWith('- ') || content === '-') {
      const itemText = content === '-' ? '' : content.slice(2).trim();
      let arrTarget: unknown[];
      if (Array.isArray(top.target)) {
        arrTarget = top.target;
      } else if (top.parentObj && top.parentKey) {
        const cur = top.parentObj[top.parentKey];
        if (Array.isArray(cur)) {
          arrTarget = cur;
        } else {
          arrTarget = [];
          top.parentObj[top.parentKey] = arrTarget;
          top.target = arrTarget;
        }
      } else {
        return null;
      }
      arrTarget.push(parseYamlScalar(itemText));
      parsedAny = true;
      continue;
    }

    const colonIdx = content.indexOf(':');
    if (colonIdx <= 0) return null;
    let key = content.slice(0, colonIdx).trim();
    if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
      key = key.slice(1, -1);
    }
    if (!key || UNSAFE_PATH_KEYS.has(key)) continue;
    const rest = content.slice(colonIdx + 1).trim();
    if (!isPlainRecord(top.target)) return null;

    if (!rest) {
      const nextLine = lines[i + 1];
      const nextTrimmed = nextLine ? nextLine.trim() : '';
      const nextIndent = nextLine ? nextLine.length - nextLine.trimStart().length : -1;
      if (nextIndent > indent && (nextTrimmed.startsWith('- ') || nextTrimmed === '-')) {
        const arr: unknown[] = [];
        top.target[key] = arr;
        stack.push({ indent, target: arr, parentObj: top.target, parentKey: key });
      } else {
        const child: Record<string, unknown> = {};
        top.target[key] = child;
        stack.push({ indent, target: child, parentObj: top.target, parentKey: key });
      }
    } else {
      top.target[key] = parseYamlScalar(rest);
    }
    parsedAny = true;
  }

  return parsedAny ? root : null;
};

export const parseFlexibleExcludeList = (rawText: string): string[] => {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return [];
  const items: string[] = [];
  for (const line of trimmed.replace(/\r\n?/g, '\n').split('\n')) {
    const cleanLine = line.replace(/#.*$/, '').trim().replace(/^-\s+/, '');
    if (!cleanLine) continue;
    for (const part of cleanLine.split(/[,，\s]+/)) {
      const token = part.trim().replace(/^['"]|['"]$/g, '');
      if (token) items.push(token);
    }
  }
  return [...new Set(items)];
};

/** 解析 OpenAI 兼容接口返回的 logprobs.content（有界保留最多 400 token，每词最多 5 个候选） */
export const extractOpenAiLogprobs = (rawLogprobs: any): LlmTokenLogprob[] => {
  const items = Array.isArray(rawLogprobs?.content) ? rawLogprobs.content : [];
  const out: LlmTokenLogprob[] = [];
  for (const item of items) {
    if (out.length >= 400) break;
    if (!item || typeof item.token !== 'string') continue;
    const lp = Number(item.logprob);
    if (!Number.isFinite(lp)) continue;
    const topRaw = Array.isArray(item.top_logprobs) ? item.top_logprobs : [];
    const topLogprobs = topRaw
      .filter((t: any) => t && typeof t.token === 'string' && Number.isFinite(Number(t.logprob)))
      .slice(0, 5)
      .map((t: any) => ({ token: String(t.token), logprob: Number(t.logprob) }));
    out.push({
      token: item.token,
      logprob: lp,
      ...(topLogprobs.length > 0 ? { topLogprobs } : {}),
    });
  }
  return out;
};

export const buildAnthropicEndpointUrl = (baseUrl: string): string => {
  const clean = baseUrl.replace(/\/+$/, '');
  if (/\/messages$/i.test(clean)) return clean;
  if (/\/v\d+$/i.test(clean)) return `${clean}/messages`;
  return `${clean}/v1/messages`;
};

export const buildGeminiEndpointUrl = (baseUrl: string, model: string, stream: boolean): string => {
  const clean = baseUrl.replace(/\/+$/, '');
  const safeModel = encodeURIComponent(model.replace(/^models\//i, '').trim() || 'gemini-2.5-flash');
  const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
  if (/\/models$/i.test(clean)) return `${clean}/${safeModel}:${action}`;
  if (/\/v\d+(?:beta\d?)?$/i.test(clean)) return `${clean}/models/${safeModel}:${action}`;
  return `${clean}/v1beta/models/${safeModel}:${action}`;
};

const parseDataUrlImage = (url: string): { mimeType: string; data: string } | null => {
  const match = url.match(/^data:(image\/(?:png|jpe?g|webp|gif));base64,([\s\S]+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
    data: match[2],
  };
};

const parseToolArgsObject = (raw: unknown): Record<string, unknown> => {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {}
  }
  return {};
};

const sanitizeGeminiToolSchema = (schema: unknown, depth = 0): Record<string, unknown> => {
  if (depth > 8 || !schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return { type: 'object', properties: {} };
  }
  const src = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (typeof src.type === 'string') out.type = src.type;
  if (typeof src.description === 'string') out.description = src.description;
  if (Array.isArray(src.enum)) out.enum = src.enum.filter((v) => typeof v === 'string');
  if (Array.isArray(src.required)) out.required = src.required.filter((v) => typeof v === 'string');
  if (src.properties && typeof src.properties === 'object' && !Array.isArray(src.properties)) {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(src.properties as Record<string, unknown>)) {
      props[k] = sanitizeGeminiToolSchema(v, depth + 1);
    }
    out.properties = props;
  }
  if (src.items && typeof src.items === 'object' && !Array.isArray(src.items)) {
    out.items = sanitizeGeminiToolSchema(src.items, depth + 1);
  }
  if (!out.type) out.type = out.properties ? 'object' : 'string';
  return out;
};

export const buildAnthropicMessagesPayload = (params: NativeAdapterCallParams, stream: boolean): Record<string, unknown> => {
  const systemEntries: Array<{ text: string; cacheControl?: boolean }> = [];
  const rawTurns: Array<{ role: 'user' | 'assistant'; content: any[] }> = [];
  const useCache = params.enablePromptCache === true;
  const cacheControlObj: Record<string, string> = params.promptCacheTtl === '1h'
    ? { type: 'ephemeral', ttl: '1h' }
    : { type: 'ephemeral' };
  let cacheBreakpointsUsed = 0;
  const MAX_ANTHROPIC_CACHE_BREAKPOINTS = 4;

  const toAnthropicContentBlocks = (rawContent: unknown): any[] => {
    if (typeof rawContent === 'string') {
      return rawContent.trim() ? [{ type: 'text', text: rawContent }] : [];
    }
    if (!Array.isArray(rawContent)) return [];
    const blocks: any[] = [];
    for (const part of rawContent) {
      if (part?.type === 'text' && typeof part.text === 'string' && part.text) {
        blocks.push({ type: 'text', text: part.text });
      } else if (part?.type === 'image_url' || part?.image_url) {
        const url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url;
        if (typeof url === 'string') {
          const parsed = parseDataUrlImage(url);
          if (parsed) {
            blocks.push({
              type: 'image',
              source: { type: 'base64', media_type: parsed.mimeType, data: parsed.data },
            });
          } else if (/^https:\/\//i.test(url)) {
            blocks.push({
              type: 'image',
              source: { type: 'url', url },
            });
          }
        }
      } else if (part?.type === 'document' && part?.source) {
        blocks.push(part);
      } else if (part?.type === 'file' && typeof part?.file?.file_data === 'string') {
        const m = part.file.file_data.match(/^data:(application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i);
        if (m) {
          blocks.push({
            type: 'document',
            source: { type: 'base64', media_type: 'application/pdf', data: m[2].replace(/\s+/g, '') },
          });
        }
      }
    }
    return blocks;
  };
  const findLastCacheableAnthropicBlock = (list: any[]): any | null => {
    for (let k = list.length - 1; k >= 0; k -= 1) {
      const blk = list[k];
      if (!blk || typeof blk !== 'object') continue;
      if (blk.type === 'thinking' || blk.type === 'redacted_thinking') continue;
      return blk;
    }
    return null;
  };

  for (const msg of params.messages) {
    if (!msg || typeof msg !== 'object') continue;
    if (msg.role === 'system' || msg.role === 'developer') {
      const text = typeof msg.content === 'string' ? msg.content.trim() : '';
      if (!text) continue;
      // 仅前导 system 归入顶层 system 参数；对话中途（@D 深度注入/作者注释）转为 user 保持原位置且不破坏 Claude 前缀缓存
      if (rawTurns.length === 0) {
        systemEntries.push({ text, cacheControl: msg.cacheControl === true });
        continue;
      }
      const sysBlock: Record<string, unknown> = { type: 'text', text };
      if (useCache && msg.cacheControl === true && cacheBreakpointsUsed < MAX_ANTHROPIC_CACHE_BREAKPOINTS) {
        sysBlock.cache_control = { ...cacheControlObj };
        cacheBreakpointsUsed += 1;
      }
      const prev = rawTurns[rawTurns.length - 1];
      if (prev && prev.role === 'user') {
        prev.content.push(sysBlock);
      } else {
        rawTurns.push({ role: 'user', content: [sysBlock] });
      }
      continue;
    }
    if (msg.role === 'tool' && typeof msg.tool_call_id === 'string') {
      const resultBlock = {
        type: 'tool_result',
        tool_use_id: msg.tool_call_id,
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? ''),
      };
      const prev = rawTurns[rawTurns.length - 1];
      if (prev && prev.role === 'user') {
        prev.content.push(resultBlock);
      } else {
        rawTurns.push({ role: 'user', content: [resultBlock] });
      }
      continue;
    }
    const role: 'user' | 'assistant' = msg.role === 'assistant' ? 'assistant' : 'user';
    const thinkingBlocks = role === 'assistant' && Array.isArray(msg._anthropicThinkingBlocks)
      ? msg._anthropicThinkingBlocks.filter(
          (b: any) => b && (
            (b.type === 'thinking' && typeof b.thinking === 'string')
            || (b.type === 'redacted_thinking' && typeof b.data === 'string')
          ),
        )
      : [];
    const blocks = [...thinkingBlocks, ...toAnthropicContentBlocks(msg.content)];
    const rawMsgName = typeof msg.name === 'string' ? msg.name.trim() : '';
    if (rawMsgName) {
      const firstTextBlock = blocks.find((b) => b && b.type === 'text' && typeof b.text === 'string');
      if (firstTextBlock && !firstTextBlock.text.startsWith(`${rawMsgName}: `) && !firstTextBlock.text.startsWith(`${rawMsgName}：`)) {
        firstTextBlock.text = `${rawMsgName}: ${firstTextBlock.text}`;
      }
    }
    if (role === 'assistant' && Array.isArray(msg.tool_calls)) {
      for (const tc of msg.tool_calls) {
        const name = tc?.function?.name;
        if (typeof name !== 'string' || !name.trim()) continue;
        blocks.push({
          type: 'tool_use',
          id: typeof tc?.id === 'string' && tc.id ? tc.id : `toolu_${rawTurns.length}_${blocks.length}`,
          name: name.trim(),
          input: parseToolArgsObject(tc?.function?.arguments),
        });
      }
    }
    if (blocks.length === 0) continue;
    if (useCache && msg.cacheControl === true && cacheBreakpointsUsed < MAX_ANTHROPIC_CACHE_BREAKPOINTS) {
      const lastBlk = findLastCacheableAnthropicBlock(blocks);
      if (lastBlk && !lastBlk.cache_control) {
        lastBlk.cache_control = { ...cacheControlObj };
        cacheBreakpointsUsed += 1;
      }
    }
    const prev = rawTurns[rawTurns.length - 1];
    if (prev && prev.role === role) {
      prev.content.push(...blocks);
    } else {
      rawTurns.push({ role, content: blocks });
    }
  }

  if (rawTurns.length === 0 || rawTurns[0].role !== 'user') {
    rawTurns.unshift({ role: 'user', content: [{ type: 'text', text: '[Start conversation]' }] });
  }

  // 对齐 SillyTavern 1.19/1.20 `cachingAtDepthForClaude`：
  // 跳过末尾 Assistant Prefill，在 depth=0 与可配置的 cachingAtDepth（默认 2）放滚动断点，严守 Anthropic 最多 4 处 cache_control 上限
  const hasExplicitSystemBreakpoint = systemEntries.some((s) => s.cacheControl);
  const systemBlocks: Array<{ type: 'text'; text: string; cache_control?: Record<string, string> }> = [];
  if (systemEntries.length > 0) {
    if (useCache && hasExplicitSystemBreakpoint) {
      let acc: string[] = [];
      for (const s of systemEntries) {
        acc.push(s.text);
        if (s.cacheControl && cacheBreakpointsUsed < MAX_ANTHROPIC_CACHE_BREAKPOINTS) {
          systemBlocks.push({ type: 'text', text: acc.join('\n\n'), cache_control: { ...cacheControlObj } });
          cacheBreakpointsUsed += 1;
          acc = [];
        }
      }
      if (acc.length > 0) {
        const tail: { type: 'text'; text: string; cache_control?: Record<string, string> } = { type: 'text', text: acc.join('\n\n') };
        if (cacheBreakpointsUsed < MAX_ANTHROPIC_CACHE_BREAKPOINTS) {
          tail.cache_control = { ...cacheControlObj };
          cacheBreakpointsUsed += 1;
        }
        systemBlocks.push(tail);
      }
    } else {
      const joined = systemEntries.map((s) => s.text).join('\n\n').trim();
      if (joined) {
        const blk: { type: 'text'; text: string; cache_control?: Record<string, string> } = { type: 'text', text: joined };
        if (useCache && cacheBreakpointsUsed < MAX_ANTHROPIC_CACHE_BREAKPOINTS) {
          blk.cache_control = { ...cacheControlObj };
          cacheBreakpointsUsed += 1;
        }
        systemBlocks.push(blk);
      }
    }
  }
  const targetCacheDepth = typeof params.cachingAtDepth === 'number' && Number.isFinite(params.cachingAtDepth)
    ? Math.min(10, Math.max(0, Math.round(params.cachingAtDepth)))
    : 2;
  if (useCache && rawTurns.length >= 2 && cacheBreakpointsUsed < MAX_ANTHROPIC_CACHE_BREAKPOINTS) {
    let passedPrefill = false;
    let depth = 0;
    let prevRole = '';
    for (let i = rawTurns.length - 1; i >= 0; i -= 1) {
      const turn = rawTurns[i];
      if (!passedPrefill && turn.role === 'assistant') {
        continue;
      }
      passedPrefill = true;
      if (turn.role !== prevRole) {
        if ((depth === 0 || depth === targetCacheDepth) && cacheBreakpointsUsed < MAX_ANTHROPIC_CACHE_BREAKPOINTS) {
          const lastBlock = findLastCacheableAnthropicBlock(turn.content);
          if (lastBlock && !lastBlock.cache_control) {
            lastBlock.cache_control = { ...cacheControlObj };
            cacheBreakpointsUsed += 1;
          }
        }
        if (depth >= targetCacheDepth) break;
        depth += 1;
        prevRole = turn.role;
      }
    }
  }

  const rawThinkingBudget = typeof params.thinkingBudget === 'number' && params.thinkingBudget >= 1024
    ? Math.min(32_768, Math.round(params.thinkingBudget))
    : 0;
  // Wave 71: Claude Opus 4.7 强制仅支持 adaptive 思考，若沿用旧保存的 budget_tokens 会触发 HTTP 400
  const isOpus47 = /claude-opus-4-7/i.test(params.model || '');
  const thinkingBudget = isOpus47 ? 0 : rawThinkingBudget;
  const isAdaptiveClaude = /claude-(?:opus-4-[67]|sonnet-4-6|opus-5|sonnet-5|haiku-5|fable)/i.test(params.model || '');
  const isEffortSupportedClaude = /claude-(?:opus-4-[567]|sonnet-4-6|opus-5|sonnet-5|haiku-5|fable)/i.test(params.model || '');
  const isSamplingLockedClaude5 = isClaude5SamplingLockedModel(params.model);
  const useAdaptiveThinking = isAdaptiveClaude
    && (
      (thinkingBudget === 0 && Boolean(params.reasoningEffort && params.reasoningEffort !== 'none'))
      || (isOpus47 && rawThinkingBudget > 0 && params.reasoningEffort !== 'none')
    );
  const thinkingActive = thinkingBudget > 0 || useAdaptiveThinking;

  // ST 1.19–1.20 `fixThinkingPrefill`：Anthropic 开启思考模式及 Claude 4.6/4.7/5（含非思考模式）均拒绝末尾 Assistant Prefill。
  // 短预填安全转为末尾引导；长历史 assistant 回复（如续写/开场白后继续）保留原轮次并追加 user 续写指示，避免删掉或截断 600 字之外的正文。
  if ((thinkingActive || isAdaptiveClaude) && rawTurns.length > 0 && rawTurns[rawTurns.length - 1].role === 'assistant') {
    const lastTurn = rawTurns[rawTurns.length - 1];
    const lastText = lastTurn.content
      .filter((b: any) => b?.type === 'text' && typeof b.text === 'string')
      .map((b: any) => b.text)
      .join('')
      .trim();
    const looksLikeShortPrefill = lastText.length <= 240 && !/[。！？.!?]["”’）)]?$/.test(lastText);
    if (looksLikeShortPrefill) {
      rawTurns.pop();
      if (lastText) {
        const guidance = `[Begin your response naturally continuing from: ${lastText}]`;
        const prev = rawTurns[rawTurns.length - 1];
        if (prev && prev.role === 'user') {
          prev.content.push({ type: 'text', text: guidance });
        } else {
          rawTurns.push({ role: 'user', content: [{ type: 'text', text: guidance }] });
        }
      }
    } else {
      rawTurns.push({ role: 'user', content: [{ type: 'text', text: '[Continue seamlessly from your last sentence without repeating.]' }] });
    }
  }

  const effectiveMaxTokens = thinkingBudget > 0
    ? Math.max(params.maxTokens, thinkingBudget + 1024)
    : params.maxTokens;

  const systemJoined = systemEntries.map((s) => s.text).join('\n\n').trim();
  const existingTools = Array.isArray(params.customBody?.tools) ? [...(params.customBody!.tools as any[])] : [];
  if (Array.isArray(params.tools) && params.tools.length > 0) {
    const existingNames = new Set(existingTools.map((t: any) => String(t?.name || '')).filter(Boolean));
    for (const def of params.tools) {
      const fn = def?.function;
      if (!fn?.name || existingNames.has(fn.name)) continue;
      existingNames.add(fn.name);
      existingTools.push({
        name: fn.name,
        description: fn.description || '',
        input_schema: fn.parameters && typeof fn.parameters === 'object'
          ? fn.parameters
          : { type: 'object', properties: {} },
      });
    }
  }
  if (params.enableWebSearch && !existingTools.some((t: any) => String(t?.type || '').startsWith('web_search'))) {
    existingTools.push({ type: 'web_search_20250305', name: 'web_search', max_uses: 3 });
  }
  const adaptiveEffort = params.reasoningEffort === 'minimal'
    ? 'low'
    : params.reasoningEffort === 'xhigh'
      ? (isOpus47 ? 'xhigh' : 'max')
      : (params.reasoningEffort || (isOpus47 && rawThinkingBudget > 0 ? 'high' : undefined));
  const includeEffortOutputConfig = isEffortSupportedClaude && Boolean(adaptiveEffort && adaptiveEffort !== 'none');
  const anthropicOutputConfig: Record<string, unknown> = {
    ...(useAdaptiveThinking || includeEffortOutputConfig
      ? { effort: adaptiveEffort }
      : {}),
    ...(params.jsonSchema?.schema && typeof params.jsonSchema.schema === 'object'
      ? { format: { type: 'json_schema', schema: params.jsonSchema.schema } }
      : {}),
  };
  const safeAnthropicCustomBody = params.customBody && typeof params.customBody === 'object' && !Array.isArray(params.customBody)
    ? Object.fromEntries(
        Object.entries(params.customBody).filter(([k]) => !['model', 'messages', 'stream', 'tools'].includes(k)),
      )
    : undefined;
  const baseBody: Record<string, unknown> = {
    model: params.model,
    max_tokens: effectiveMaxTokens,
    stream,
    messages: rawTurns,
    ...(existingTools.length > 0 ? { tools: existingTools } : {}),
    ...(systemJoined
      ? {
          system: useCache
            ? systemBlocks
            : systemJoined,
        }
      : {}),
    ...(Object.keys(anthropicOutputConfig).length > 0 ? { output_config: anthropicOutputConfig } : {}),
    ...(thinkingBudget > 0
      ? {
          thinking: { type: 'enabled', budget_tokens: thinkingBudget },
        }
      : useAdaptiveThinking
        ? {
            thinking: isOpus47 ? { type: 'adaptive', display: 'summarized' } : { type: 'adaptive' },
          }
        : isSamplingLockedClaude5
          ? {}
          : {
              ...(!(params.excludeBodyParams || []).includes('temperature')
                ? { temperature: Math.min(1, Math.max(0, params.temperature)) }
                : {}),
              // ST 对齐：Claude 4.x/5.x 严禁 temperature 与 top_p 同时发送；当用户显式排除 temperature 或使用 Claude 3.x 时安全透传 top_p
              ...(typeof params.topP === 'number'
                && ((params.excludeBodyParams || []).includes('temperature') || /claude-3(?:-[57])?/i.test(params.model || ''))
                ? { top_p: Math.min(1, Math.max(0, params.topP)) }
                : {}),
              ...(typeof params.topK === 'number' ? { top_k: params.topK } : {}),
            }),
    // Wave 71: Anthropic 支持最多 8191 条 stop_sequences，解除误用 OpenAI 4 条上限，完整匹配酒馆 12+ 停止词预设
    ...(params.stop && params.stop.length > 0 ? { stop_sequences: params.stop.slice(0, 16) } : {}),
  };
  const body = mergeCustomBodyOverrides(baseBody, safeAnthropicCustomBody, ['model', 'messages', 'stream', 'tools']);

  return applyExcludeBodyParams(body, params.excludeBodyParams);
};

/**
 * 对齐 SillyTavern 1.19 `cachingAtDepthForOpenRouterClaude` + `cachingSystemPromptForOpenRouter`：
 * 当通过 OpenRouter 或 OpenAI 兼容中转调用 Claude 模型且开启 Prompt Caching 时，
 * 在首条 system 与历史 depth=0 / depth=2（跳过末尾 Assistant Prefill）自动挂载 `cache_control: { type: 'ephemeral' }`。
 */
export const applyOpenRouterClaudeCaching = (
  messages: any[],
  baseUrl: string,
  model: string,
  promptCacheTtl?: '5m' | '1h',
  cachingAtDepth?: number,
): { messages: any[]; applied: boolean } => {
  if (!Array.isArray(messages) || messages.length === 0) return { messages, applied: false };
  const isOpenRouter = /openrouter\.ai/i.test(baseUrl || '');
  const isClaudeModel = /claude/i.test(model || '');
  const isOpenRouterGemini = isOpenRouter && /gemini/i.test(model || '');
  if (!isClaudeModel && !isOpenRouterGemini) return { messages, applied: false };

  const cacheControl = isClaudeModel && promptCacheTtl === '1h'
    ? { type: 'ephemeral', ttl: '1h' }
    : { type: 'ephemeral' };

  const cloned = messages.map((msg) => {
    if (!msg || typeof msg !== 'object') return msg;
    if (Array.isArray(msg.content)) {
      return { ...msg, content: msg.content.map((part: any) => (part && typeof part === 'object' ? { ...part } : part)) };
    }
    return { ...msg };
  });

  const markMessageCacheControl = (msg: any): boolean => {
    if (!msg || typeof msg !== 'object') return false;
    if (typeof msg.content === 'string') {
      if (!msg.content.trim()) return false;
      msg.content = [{ type: 'text', text: msg.content, cache_control: { ...cacheControl } }];
      return true;
    }
    if (Array.isArray(msg.content) && msg.content.length > 0) {
      for (let j = msg.content.length - 1; j >= 0; j -= 1) {
        const part = msg.content[j];
        if (part && typeof part === 'object' && part.type === 'text') {
          if (part.cache_control) return false;
          part.cache_control = { ...cacheControl };
          return true;
        }
      }
    }
    return false;
  };

  let applied = false;
  let breakpointsUsed = 0;
  const MAX_BREAKPOINTS = 4;
  // 0. 显式 cacheControl 断点（来自 Prompt Manager 条目级 cacheBreakpoint）
  for (const m of cloned) {
    if (!m || typeof m !== 'object') continue;
    const explicit = m.cacheControl === true;
    if ('cacheControl' in m) delete m.cacheControl;
    if (explicit && breakpointsUsed < MAX_BREAKPOINTS && markMessageCacheControl(m)) {
      applied = true;
      breakpointsUsed += 1;
    }
  }
  // 1. 缓存首个 system 消息
  const firstSys = cloned.find((m) => m && (m.role === 'system' || m.role === 'developer'));
  if (firstSys && breakpointsUsed < MAX_BREAKPOINTS && markMessageCacheControl(firstSys)) {
    applied = true;
    breakpointsUsed += 1;
  }

  // 2. 双滚动历史断点（depth=0 与可配置的 cachingAtDepth，默认 2，跳过末尾 Assistant Prefill）
  const targetDepth = typeof cachingAtDepth === 'number' && Number.isFinite(cachingAtDepth)
    ? Math.min(10, Math.max(0, Math.round(cachingAtDepth)))
    : 2;
  let passedPrefill = false;
  let depth = 0;
  let prevRole = '';
  for (let i = cloned.length - 1; i >= 0 && breakpointsUsed < MAX_BREAKPOINTS; i -= 1) {
    const m = cloned[i];
    if (!m || m.role === 'system' || m.role === 'developer' || m.role === 'tool') continue;
    if (!passedPrefill && m.role === 'assistant') continue;
    passedPrefill = true;
    if (m.role !== prevRole) {
      if (depth === 0 || depth === targetDepth) {
        if (markMessageCacheControl(m)) {
          applied = true;
          breakpointsUsed += 1;
        }
      }
      if (depth >= targetDepth) break;
      depth += 1;
      prevRole = m.role;
    }
  }

  return { messages: cloned, applied };
};

export const buildGeminiGeneratePayload = (params: NativeAdapterCallParams): Record<string, unknown> => {
  const systemParts: string[] = [];
  const contents: Array<{ role: 'user' | 'model'; parts: any[] }> = [];

  const toGeminiParts = (rawContent: unknown): any[] => {
    if (typeof rawContent === 'string') {
      return rawContent.trim() ? [{ text: rawContent }] : [];
    }
    if (!Array.isArray(rawContent)) return [];
    const parts: any[] = [];
    for (const part of rawContent) {
      if (part?.type === 'text' && typeof part.text === 'string' && part.text) {
        parts.push({ text: part.text });
      } else if (part?.type === 'image_url' || part?.image_url) {
        const url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url;
        if (typeof url === 'string') {
          const parsed = parseDataUrlImage(url);
          if (parsed) {
            parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
          } else if (/^https:\/\//i.test(url.trim())) {
            const cleanUrl = url.trim();
            const extMatch = /\.([a-z0-9]{3,4})(?:[?#]|$)/i.exec(cleanUrl)?.[1]?.toLowerCase();
            const mimeType = extMatch === 'png'
              ? 'image/png'
              : extMatch === 'webp'
                ? 'image/webp'
                : extMatch === 'gif'
                  ? 'image/gif'
                  : 'image/jpeg';
            parts.push({ fileData: { mimeType, fileUri: cleanUrl } });
          }
        }
      } else if (part?.type === 'input_audio' && part?.input_audio?.data) {
        const mimeType = typeof part._mimeType === 'string' && part._mimeType.startsWith('audio/')
          ? part._mimeType
          : (part.input_audio.format === 'wav' ? 'audio/wav' : 'audio/mpeg');
        parts.push({ inlineData: { mimeType, data: String(part.input_audio.data) } });
      } else if (part?.type === 'file' && typeof part?.file?.file_data === 'string') {
        const m = part.file.file_data.match(/^data:(application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i);
        if (m) {
          parts.push({ inlineData: { mimeType: 'application/pdf', data: m[2].replace(/\s+/g, '') } });
        }
      } else if (part?.type === 'document' && part?.source?.type === 'base64' && part?.source?.media_type === 'application/pdf' && part?.source?.data) {
        parts.push({ inlineData: { mimeType: 'application/pdf', data: String(part.source.data) } });
      }
    }
    return parts;
  };

  const toolCallIdToName = new Map<string, string>();
  for (const msg of params.messages) {
    if (!msg || typeof msg !== 'object') continue;
    if (msg.role === 'system' || msg.role === 'developer') {
      const text = typeof msg.content === 'string' ? msg.content.trim() : '';
      if (!text) continue;
      // 仅前导 system 归入 systemInstruction；对话中 @D 深度注入保留在原位置
      if (contents.length === 0) {
        systemParts.push(text);
        continue;
      }
      const prev = contents[contents.length - 1];
      if (prev && prev.role === 'user') {
        prev.parts.push({ text });
      } else {
        contents.push({ role: 'user', parts: [{ text }] });
      }
      continue;
    }
    if (msg.role === 'tool' && typeof msg.tool_call_id === 'string') {
      const fnName = (typeof msg.name === 'string' && msg.name.trim())
        || toolCallIdToName.get(msg.tool_call_id)
        || 'tool';
      let responseObj: Record<string, unknown>;
      if (typeof msg.content === 'string') {
        try {
          const parsed = JSON.parse(msg.content);
          responseObj = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? parsed as Record<string, unknown>
            : { result: parsed };
        } catch {
          responseObj = { result: msg.content };
        }
      } else {
        responseObj = { result: msg.content ?? '' };
      }
      const part = {
        functionResponse: {
          ...(msg.tool_call_id && !msg.tool_call_id.startsWith('gemini_fc_') ? { id: msg.tool_call_id } : {}),
          name: fnName,
          response: responseObj,
        },
      };
      const prev = contents[contents.length - 1];
      if (prev && prev.role === 'user') {
        prev.parts.push(part);
      } else {
        contents.push({ role: 'user', parts: [part] });
      }
      continue;
    }
    const role: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';
    const parts = toGeminiParts(msg.content);
    const rawMsgName = typeof msg.name === 'string' ? msg.name.trim() : '';
    if (rawMsgName) {
      const firstTextPart = parts.find((p) => p && typeof p.text === 'string');
      if (firstTextPart && !firstTextPart.text.startsWith(`${rawMsgName}: `) && !firstTextPart.text.startsWith(`${rawMsgName}：`)) {
        firstTextPart.text = `${rawMsgName}: ${firstTextPart.text}`;
      }
    }
    if (role === 'model' && Array.isArray(msg.tool_calls)) {
      for (const tc of msg.tool_calls) {
        const name = tc?.function?.name;
        if (typeof name !== 'string' || !name.trim()) continue;
        if (typeof tc?.id === 'string' && tc.id) toolCallIdToName.set(tc.id, name.trim());
        parts.push({
          functionCall: {
            ...(typeof tc?.id === 'string' && tc.id && !tc.id.startsWith('gemini_fc_') ? { id: tc.id } : {}),
            name: name.trim(),
            args: parseToolArgsObject(tc?.function?.arguments),
          },
          ...(typeof tc?.thoughtSignature === 'string' && tc.thoughtSignature
            ? { thoughtSignature: tc.thoughtSignature }
            : {}),
        });
      }
    }
    if (parts.length === 0) continue;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  }

  if (contents.length === 0 || contents[0].role !== 'user') {
    contents.unshift({ role: 'user', parts: [{ text: '[Start conversation]' }] });
  }

  const isGemini3 = /gemini-(?:[3-9]|\d{2,})/i.test(params.model || '');
  const geminiThinkingBudget = !isGemini3 && typeof params.thinkingBudget === 'number' && params.thinkingBudget >= 0
    ? Math.min(24_576, Math.max(0, Math.round(params.thinkingBudget)))
    : undefined;
  const effectiveMaxOutputTokens = geminiThinkingBudget && geminiThinkingBudget > 0
    ? Math.max(params.maxTokens, Math.min(32_768, geminiThinkingBudget + 1024))
    : params.maxTokens;

  const generationConfig: Record<string, unknown> = {
    temperature: Math.min(2, Math.max(0, params.temperature)),
    ...(typeof params.topP === 'number' ? { topP: params.topP } : {}),
    ...(typeof params.topK === 'number' ? { topK: params.topK } : {}),
    ...(typeof params.presencePenalty === 'number' && Number.isFinite(params.presencePenalty) && params.presencePenalty !== 0
      ? { presencePenalty: Math.min(2, Math.max(-2, params.presencePenalty)) }
      : {}),
    ...(typeof params.frequencyPenalty === 'number' && Number.isFinite(params.frequencyPenalty) && params.frequencyPenalty !== 0
      ? { frequencyPenalty: Math.min(2, Math.max(-2, params.frequencyPenalty)) }
      : {}),
    ...(typeof params.seed === 'number' ? { seed: params.seed } : {}),
    maxOutputTokens: effectiveMaxOutputTokens,
    ...(params.stop && params.stop.length > 0 ? { stopSequences: params.stop.slice(0, 5) } : {}),
    ...(params.requestInlineImages === true ? { responseModalities: ['TEXT', 'IMAGE'] } : {}),
    ...(params.requestInlineImages === true && params.requestImageAspectRatio
      ? { imageConfig: { aspectRatio: params.requestImageAspectRatio } }
      : {}),
    ...(params.geminiMediaResolution === 'low'
      ? { mediaResolution: 'MEDIA_RESOLUTION_LOW' }
      : params.geminiMediaResolution === 'medium'
        ? { mediaResolution: 'MEDIA_RESOLUTION_MEDIUM' }
        : params.geminiMediaResolution === 'high'
          ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' }
          : {}),
    ...(params.jsonSchema?.schema && typeof params.jsonSchema.schema === 'object'
      ? {
          responseMimeType: 'application/json',
          responseSchema: sanitizeGeminiToolSchema(params.jsonSchema.schema),
        }
      : {}),
  };

  if (isGemini3 && params.reasoningEffort) {
    const isGemini3Pro = /gemini-(?:[3-9]|\d{2,})(?:\.\d+)?-pro/i.test(params.model || '');
    const isGemini31Pro = /gemini-(?:3\.[1-9]|[4-9]|\d{2,})(?:\.\d+)?-pro/i.test(params.model || '');
    if (params.reasoningEffort === 'none') {
      // Wave 73: Gemini 3 Flash 默认 HIGH 思考，显式关闭时发送 minimal（Pro 为 low）避免浪费思考 Token
      generationConfig.thinkingConfig = {
        thinkingLevel: isGemini3Pro ? 'low' : 'minimal',
      };
    } else {
      const normalizedEffort = (params.reasoningEffort === 'xhigh' || params.reasoningEffort === 'max')
        ? 'high'
        : params.reasoningEffort;
      const level = isGemini3Pro
        ? (normalizedEffort === 'minimal' ? 'low' : (normalizedEffort === 'medium' && !isGemini31Pro ? 'high' : normalizedEffort))
        : normalizedEffort;
      generationConfig.thinkingConfig = {
        thinkingLevel: level,
        includeThoughts: true,
      };
    }
  } else if (geminiThinkingBudget !== undefined) {
    generationConfig.thinkingConfig = {
      thinkingBudget: geminiThinkingBudget,
      ...(geminiThinkingBudget > 0 ? { includeThoughts: true } : {}),
    };
  }

  const systemJoined = systemParts.join('\n\n').trim();
  const isModernGemini = /gemini-(?:[2-9]|\d{2,}|exp|learnlm)/i.test(params.model);
  const safetyThreshold = isModernGemini ? 'OFF' : 'BLOCK_NONE';
  const defaultSafetySettings = [
    { category: 'HARM_CATEGORY_HARASSMENT', threshold: safetyThreshold },
    { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: safetyThreshold },
    { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: safetyThreshold },
    { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: safetyThreshold },
    { category: 'HARM_CATEGORY_CIVIC_INTEGRITY', threshold: safetyThreshold },
  ];
  const existingTools = Array.isArray(params.customBody?.tools) ? [...(params.customBody!.tools as any[])] : [];
  if (Array.isArray(params.tools) && params.tools.length > 0) {
    const declarations = params.tools
      .filter((def) => def?.function?.name)
      .map((def) => ({
        name: def.function.name,
        description: def.function.description || '',
        parameters: sanitizeGeminiToolSchema(def.function.parameters),
      }));
    if (declarations.length > 0) {
      existingTools.push({ functionDeclarations: declarations });
    }
  }
  const hasGeminiFunctionDeclarations = existingTools.some((t: any) => Array.isArray(t?.functionDeclarations) && t.functionDeclarations.length > 0);
  // Gemini v1beta 不支持 functionDeclarations 与 google_search / url_context 混用（否则直接 400）
  if (params.enableWebSearch && !hasGeminiFunctionDeclarations && !existingTools.some((t: any) => t?.google_search || t?.googleSearch)) {
    existingTools.push({ google_search: {} });
  }
  if (params.enableGeminiUrlContext && !hasGeminiFunctionDeclarations && !existingTools.some((t: any) => t?.url_context || t?.urlContext)) {
    existingTools.push({ url_context: {} });
  }
  const safeGeminiCustomBody = params.customBody && typeof params.customBody === 'object' && !Array.isArray(params.customBody)
    ? Object.fromEntries(
        Object.entries(params.customBody).filter(([k]) => !['contents', 'systemInstruction', 'tools'].includes(k)),
      )
    : undefined;
  const baseGeminiBody = {
    safetySettings: defaultSafetySettings,
    ...(existingTools.length > 0 ? { tools: existingTools } : {}),
    ...(systemJoined ? { systemInstruction: { parts: [{ text: systemJoined }] } } : {}),
    contents,
    generationConfig,
  };
  return applyExcludeBodyParams(
    mergeCustomBodyOverrides(baseGeminiBody, safeGeminiCustomBody, ['contents', 'systemInstruction', 'tools']),
    params.excludeBodyParams,
  );
};

/**
 * Wave 68 (ST staging 对齐):
 * Claude Sonnet 4 / 4.5 / 4.6 / Opus 4.6 / 5 在超长跑团上下文（估算输入 >= 180K Token）时
 * 自动附加 `context-1m-2025-08-07` Beta 头，避免被默认 200K 上限 HTTP 400 拦截。
 */
export const shouldEnableAnthropic1mContextBeta = (
  model?: string,
  messages?: NativeAdapterCallParams['messages'],
): boolean => {
  const m = (model || '').trim();
  if (!/claude-(?:sonnet-4(?:-[56])?|opus-4-[67]|opus-5|sonnet-5|fable)/i.test(m)) return false;
  if (!Array.isArray(messages) || messages.length === 0) return false;
  let totalChars = 0;
  for (const msg of messages) {
    if (!msg) continue;
    if (typeof msg.content === 'string') {
      totalChars += msg.content.length;
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part && typeof part === 'object' && typeof (part as any).text === 'string') {
          totalChars += (part as any).text.length;
        }
      }
    }
    if (totalChars >= 450_000) return true;
  }
  return false;
};

export const callOrStreamAnthropicAPI = async (params: NativeAdapterCallParams): Promise<NativeAdapterResult> => {
  const url = buildAnthropicEndpointUrl(params.baseUrl);
  const stream = Boolean(params.onTextDelta);
  const body = buildAnthropicMessagesPayload(params, stream);
  const betaFlags: string[] = [];
  if (params.enablePromptCache && params.promptCacheTtl === '1h') {
    betaFlags.push('extended-cache-ttl-2025-04-11');
  }
  if (body.thinking && Array.isArray(body.tools) && body.tools.length > 0) {
    betaFlags.push('interleaved-thinking-2025-05-14');
  }
  if (/claude-(?:opus-4-[567]|sonnet-4-6|opus-5|sonnet-5|haiku-5|fable)/i.test(params.model || '') && (params.reasoningEffort && params.reasoningEffort !== 'none' || (/claude-opus-4-7/i.test(params.model || '') && typeof params.thinkingBudget === 'number' && params.thinkingBudget >= 1024))) {
    betaFlags.push('effort-2025-11-24');
  }
  // Wave 74: output-128k-2025-02-19 仅限 Claude 3.7 Sonnet，避免对 Claude 4.x/5.x 代理触发 beta 400
  if (Number(body.max_tokens) > 8_192 && /claude-3-7/i.test(params.model || '')) {
    betaFlags.push('output-128k-2025-02-19');
  }
  if (shouldEnableAnthropic1mContextBeta(params.model, params.messages)) {
    betaFlags.push('context-1m-2025-08-07');
  }
  const existingBeta = params.customHeaders
    ? (Object.entries(params.customHeaders).find(([k]) => k.toLowerCase() === 'anthropic-beta')?.[1] || '')
    : '';
  const mergedBeta = [...new Set([...String(existingBeta).split(',').map((s) => s.trim()).filter(Boolean), ...betaFlags])].join(',');
  const cleanApiKey = sanitizeApiKeyForHeader(params.apiKey);
  const safeCustomHeaders = stripConflictingHeaders(
    params.customHeaders,
    [...(cleanApiKey ? ['x-api-key'] : []), ...(mergedBeta ? ['anthropic-beta'] : [])],
  );
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
    ...safeCustomHeaders,
    ...(cleanApiKey ? { 'x-api-key': cleanApiKey } : {}),
    ...(mergedBeta ? { 'anthropic-beta': mergedBeta } : {}),
  };
  const buildAnthropicFallbackAttempt = (
    status: number,
    errText: string,
    currentHeaders: Record<string, string>,
    currentBody: Record<string, unknown>,
  ): { nextHeaders: Record<string, string>; nextBody: Record<string, unknown> } | null => {
    if (status !== 400 && status !== 422) return null;
    const text = String(errText || '');
    if (
      currentBody.output_config
      && /output_config|\beffort\b|json_schema|format|extra_forbidden|unrecognized|unknown|unsupported|not permitted|invalid/i.test(text)
    ) {
      const nextBody = { ...currentBody };
      delete nextBody.output_config;
      const nextHeaders = { ...currentHeaders };
      if (nextHeaders['anthropic-beta']) {
        const remainingBeta = nextHeaders['anthropic-beta']
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s && s !== 'effort-2025-11-24')
          .join(',');
        if (remainingBeta) nextHeaders['anthropic-beta'] = remainingBeta;
        else delete nextHeaders['anthropic-beta'];
      }
      return { nextHeaders, nextBody };
    }
    if (
      betaFlags.length > 0
      && currentHeaders['anthropic-beta']
      && currentHeaders['anthropic-beta'] !== String(existingBeta).trim()
      && /anthropic-beta|\bbeta\b|unexpected value|invalid header|not supported|unsupported|unknown/i.test(text)
    ) {
      const nextHeaders = { ...currentHeaders };
      const trimmedExisting = String(existingBeta).trim();
      if (trimmedExisting) nextHeaders['anthropic-beta'] = trimmedExisting;
      else delete nextHeaders['anthropic-beta'];
      return { nextHeaders, nextBody: currentBody };
    }
    return null;
  };
  const parseOptNum = (v: unknown): number => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const collectAnthropicCitations = (rawList: unknown, target: LlmWebCitation[], seen: Set<string>) => {
    if (!Array.isArray(rawList)) return;
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const url = typeof (item as any).url === 'string' ? (item as any).url.trim() : '';
      if (!url || !/^https?:\/\//i.test(url) || seen.has(url) || target.length >= 20) continue;
      seen.add(url);
      const title = typeof (item as any).title === 'string' && (item as any).title.trim()
        ? (item as any).title.trim()
        : url;
      target.push({ title, url });
    }
  };
  const parseAnthropicJsonBody = (rawText: string): NativeAdapterResult => {
    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error('Claude 原生接口返回的不是有效 JSON');
    }
    const contentBlocks = Array.isArray(parsed?.content) ? parsed.content : [];
    const replyText = contentBlocks.filter((b: any) => b?.type === 'text' && typeof b.text === 'string').map((b: any) => b.text).join('');
    const thinkingText = contentBlocks.filter((b: any) => b?.type === 'thinking' && typeof b.thinking === 'string').map((b: any) => b.thinking).join('\n\n');
    const anthropicThinkingBlocks: AnthropicRawThinkingBlock[] = contentBlocks
      .filter((b: any) => (b?.type === 'thinking' && typeof b.thinking === 'string') || (b?.type === 'redacted_thinking' && typeof b.data === 'string'))
      .map((b: any) => (
        b.type === 'redacted_thinking'
          ? { type: 'redacted_thinking' as const, data: b.data }
          : { type: 'thinking' as const, thinking: b.thinking, ...(typeof b.signature === 'string' ? { signature: b.signature } : {}) }
      ));
    const toolCalls: NativeToolCall[] = contentBlocks
      .filter((b: any) => b?.type === 'tool_use' && typeof b.name === 'string' && b.name.trim())
      .map((b: any, idx: number) => ({
        id: typeof b.id === 'string' && b.id ? b.id : `anthropic_tu_${idx}`,
        type: 'function' as const,
        function: {
          name: b.name.trim(),
          arguments: JSON.stringify(b.input && typeof b.input === 'object' ? b.input : {}),
        },
      }));
    const citations: LlmWebCitation[] = [];
    const seenCit = new Set<string>();
    for (const b of contentBlocks) {
      if (b && Array.isArray(b.citations)) collectAnthropicCitations(b.citations, citations, seenCit);
    }
    const u = parsed?.usage;
    const rawInputTokens = parseOptNum(u?.input_tokens);
    const completionTokens = parseOptNum(u?.output_tokens);
    const cachedTokens = parseOptNum(u?.cache_read_input_tokens);
    const cacheCreationTokens = parseOptNum(u?.cache_creation_input_tokens);
    const totalInputTokens = Number.isFinite(rawInputTokens)
      ? rawInputTokens + (Number.isFinite(cachedTokens) && cachedTokens > 0 ? cachedTokens : 0) + (Number.isFinite(cacheCreationTokens) && cacheCreationTokens > 0 ? cacheCreationTokens : 0)
      : NaN;
    const rawStopReason = typeof parsed?.stop_reason === 'string' && parsed.stop_reason.trim() ? parsed.stop_reason.trim() : undefined;
    const finishReason = normalizeLlmFinishReason(rawStopReason);
    return {
      content: replyText,
      thinking: thinkingText,
      usage: (Number.isFinite(totalInputTokens) || Number.isFinite(completionTokens) || finishReason || rawStopReason) ? {
        ...(Number.isFinite(totalInputTokens) ? { promptTokens: totalInputTokens } : {}),
        ...(Number.isFinite(completionTokens) ? { completionTokens } : {}),
        ...(Number.isFinite(totalInputTokens) && Number.isFinite(completionTokens) ? { totalTokens: totalInputTokens + completionTokens } : {}),
        ...(Number.isFinite(cachedTokens) && cachedTokens > 0 ? { cachedTokens } : {}),
        ...(Number.isFinite(cacheCreationTokens) && cacheCreationTokens > 0 ? { cacheCreationTokens } : {}),
        ...(finishReason ? { finishReason } : {}),
        ...(rawStopReason ? { rawFinishReason: rawStopReason } : {}),
        model: params.model,
      } : undefined,
      ...(citations.length > 0 ? { citations } : {}),
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
      ...(anthropicThinkingBlocks.length > 0 ? { anthropicThinkingBlocks } : {}),
    };
  };

  if (!stream) {
    let activeHeaders = headers;
    let activeBody = body;
    let { response, text } = await fetchTextWithTimeout(
      url,
      { method: 'POST', headers: activeHeaders, body: JSON.stringify(activeBody), signal: params.signal },
      { timeoutMs: 60_000, maxBytes: 5_000_000, timeoutMessage: 'Claude 原生请求超过 60 秒' },
    );
    for (let retry = 0; retry < 2 && !response.ok; retry += 1) {
      const fallback = buildAnthropicFallbackAttempt(response.status, text, activeHeaders, activeBody);
      if (!fallback) break;
      activeHeaders = fallback.nextHeaders;
      activeBody = fallback.nextBody;
      ({ response, text } = await fetchTextWithTimeout(
        url,
        { method: 'POST', headers: activeHeaders, body: JSON.stringify(activeBody), signal: params.signal },
        { timeoutMs: 60_000, maxBytes: 5_000_000, timeoutMessage: 'Claude 原生请求超过 60 秒' },
      ));
    }
    if (!response.ok) {
      let detail = text.slice(0, 1000);
      try { detail = JSON.parse(text)?.error?.message || detail; } catch {}
      const err = new Error(`Claude 原生请求失败 (${response.status}): ${detail}`);
      (err as any).status = response.status;
      const retryAfterMs = parseRetryAfterHeaderMs(response.headers);
      if (retryAfterMs !== undefined) (err as any).retryAfterMs = retryAfterMs;
      throw err;
    }
    return parseAnthropicJsonBody(text);
  }

  let reply = '';
  let thinking = '';
  let rawInputTokens: number | undefined;
  let completionTokens: number | undefined;
  let cachedTokens: number | undefined;
  let cacheCreationTokens: number | undefined;
  let finishReason: LlmFinishReason | undefined;
  let rawFinishReason: string | undefined;
  let streamError = '';
  const streamCitations: LlmWebCitation[] = [];
  const seenStreamCit = new Set<string>();
  const streamToolBlocks = new Map<number, { id: string; name: string; inputJson: string }>();
  const streamThinkingBlocks = new Map<number, AnthropicRawThinkingBlock>();

  const consumeEvent = (data: string) => {
    if (!data || data === '[DONE]') return;
    try {
      const parsed = JSON.parse(data);
      if (parsed?.type === 'error') {
        const errMsg = parsed?.error?.message || parsed?.message || '流式响应中断';
        streamError = String(errMsg).slice(0, 1000);
      } else if (parsed?.type === 'message_start' && parsed?.message?.usage) {
        const u = parsed.message.usage;
        const inp = parseOptNum(u.input_tokens);
        const cr = parseOptNum(u.cache_read_input_tokens);
        const cc = parseOptNum(u.cache_creation_input_tokens);
        if (Number.isFinite(inp)) rawInputTokens = inp;
        if (Number.isFinite(cr) && cr > 0) cachedTokens = cr;
        if (Number.isFinite(cc) && cc > 0) cacheCreationTokens = cc;
      } else if (parsed?.type === 'content_block_start' && parsed?.content_block) {
        const idx = typeof parsed.index === 'number' ? parsed.index : streamToolBlocks.size + streamThinkingBlocks.size;
        const cb = parsed.content_block;
        if (cb.type === 'tool_use') {
          const initialInput = cb.input && typeof cb.input === 'object' && Object.keys(cb.input).length > 0
            ? JSON.stringify(cb.input)
            : '';
          streamToolBlocks.set(idx, {
            id: typeof cb.id === 'string' && cb.id ? cb.id : `anthropic_tu_${idx}`,
            name: typeof cb.name === 'string' ? cb.name.trim() : '',
            inputJson: initialInput,
          });
        } else if (cb.type === 'thinking') {
          streamThinkingBlocks.set(idx, {
            type: 'thinking',
            thinking: typeof cb.thinking === 'string' ? cb.thinking : '',
            ...(typeof cb.signature === 'string' && cb.signature ? { signature: cb.signature } : {}),
          });
        } else if (cb.type === 'redacted_thinking' && typeof cb.data === 'string') {
          streamThinkingBlocks.set(idx, { type: 'redacted_thinking', data: cb.data });
        }
      } else if (parsed?.type === 'content_block_delta' && parsed?.delta) {
        if (parsed.delta.type === 'text_delta' && typeof parsed.delta.text === 'string') {
          reply += parsed.delta.text;
          params.onTextDelta?.(reply);
        } else if (parsed.delta.type === 'thinking_delta' && typeof parsed.delta.thinking === 'string') {
          thinking += parsed.delta.thinking;
          const idx = typeof parsed.index === 'number' ? parsed.index : -1;
          const tSlot = idx >= 0 ? streamThinkingBlocks.get(idx) : undefined;
          if (tSlot && tSlot.type === 'thinking') tSlot.thinking += parsed.delta.thinking;
          params.onReasoningDelta?.(thinking);
        } else if (parsed.delta.type === 'signature_delta' && typeof parsed.delta.signature === 'string') {
          const idx = typeof parsed.index === 'number' ? parsed.index : -1;
          const tSlot = idx >= 0 ? streamThinkingBlocks.get(idx) : undefined;
          if (tSlot && tSlot.type === 'thinking') tSlot.signature = `${tSlot.signature || ''}${parsed.delta.signature}`;
        } else if (parsed.delta.type === 'input_json_delta' && typeof parsed.delta.partial_json === 'string') {
          const idx = typeof parsed.index === 'number' ? parsed.index : streamToolBlocks.size - 1;
          const slot = streamToolBlocks.get(idx);
          if (slot) slot.inputJson += parsed.delta.partial_json;
        } else if (parsed.delta.type === 'citations_delta' && parsed.delta.citation) {
          collectAnthropicCitations([parsed.delta.citation], streamCitations, seenStreamCit);
        }
      } else if (parsed?.type === 'message_delta') {
        if (parsed?.delta?.stop_reason) {
          rawFinishReason = String(parsed.delta.stop_reason).trim() || rawFinishReason;
          finishReason = normalizeLlmFinishReason(parsed.delta.stop_reason) ?? finishReason;
        }
        if (parsed?.usage) {
          const out = parseOptNum(parsed.usage.output_tokens);
          if (Number.isFinite(out)) completionTokens = out;
          const inp = parseOptNum(parsed.usage.input_tokens);
          if (Number.isFinite(inp)) rawInputTokens = inp;
          const cr = parseOptNum(parsed.usage.cache_read_input_tokens);
          if (Number.isFinite(cr) && cr > 0) cachedTokens = cr;
          const cc = parseOptNum(parsed.usage.cache_creation_input_tokens);
          if (Number.isFinite(cc) && cc > 0) cacheCreationTokens = cc;
        }
      }
    } catch { /* Ignore non-JSON SSE keepalive */ }
  };

  let sse = createSseParser(consumeEvent);

  const consumeChunk = (chunk: string) => sse.push(chunk);

  let activeStreamHeaders = headers;
  let activeStreamBody = body;
  let { response, text: responseText } = await fetchTextStreamWithTimeout(
    url,
    { method: 'POST', headers: activeStreamHeaders, body: JSON.stringify(activeStreamBody), signal: params.signal },
    consumeChunk,
    { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'Claude 原生流式请求超过 90 秒' },
  );
  sse.flush();
  for (let retry = 0; retry < 2 && !response.ok && !reply && streamToolBlocks.size === 0; retry += 1) {
    const fallback = buildAnthropicFallbackAttempt(response.status, responseText, activeStreamHeaders, activeStreamBody);
    if (!fallback) break;
    activeStreamHeaders = fallback.nextHeaders;
    activeStreamBody = fallback.nextBody;
    sse = createSseParser(consumeEvent);
    streamError = '';
    ({ response, text: responseText } = await fetchTextStreamWithTimeout(
      url,
      { method: 'POST', headers: activeStreamHeaders, body: JSON.stringify(activeStreamBody), signal: params.signal },
      consumeChunk,
      { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'Claude 原生流式请求超过 90 秒' },
    ));
    sse.flush();
  }
  const streamToolCalls: NativeToolCall[] = [...streamToolBlocks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, block]) => block)
    .filter((block) => Boolean(block.name))
    .map((block) => ({
      id: block.id,
      type: 'function' as const,
      function: {
        name: block.name,
        arguments: block.inputJson.trim() || '{}',
      },
    }));
  if (!response.ok && !reply && streamToolCalls.length === 0) {
    let detail = responseText.slice(0, 1000);
    try { detail = JSON.parse(responseText)?.error?.message || detail; } catch {}
    const err = new Error(`Claude 原生流式请求失败 (${response.status}): ${detail}`);
    (err as any).status = response.status;
    const retryAfterMs = parseRetryAfterHeaderMs(response.headers);
    if (retryAfterMs !== undefined) (err as any).retryAfterMs = retryAfterMs;
    throw err;
  }
  if (streamError) {
    throw new LlmStreamInterrupted(`Claude 原生流式请求失败: ${streamError}`, reply);
  }
  if (!reply && streamToolCalls.length === 0 && responseText.trim().startsWith('{')) {
    try {
      const fallback = parseAnthropicJsonBody(responseText);
      if (fallback.content) params.onTextDelta?.(fallback.content);
      return fallback;
    } catch { /* fall through */ }
  }
  const promptTokens = rawInputTokens !== undefined
    ? rawInputTokens + (cachedTokens || 0) + (cacheCreationTokens || 0)
    : undefined;
  const streamThinkingList: AnthropicRawThinkingBlock[] = [...streamThinkingBlocks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, block]) => block);
  return {
    content: reply,
    thinking: thinking.trim(),
    usage: (promptTokens !== undefined || completionTokens !== undefined || finishReason || rawFinishReason) ? {
      ...(promptTokens !== undefined ? { promptTokens } : {}),
      ...(completionTokens !== undefined ? { completionTokens } : {}),
      ...(promptTokens !== undefined && completionTokens !== undefined ? { totalTokens: promptTokens + completionTokens } : {}),
      ...(cachedTokens !== undefined && cachedTokens > 0 ? { cachedTokens } : {}),
      ...(cacheCreationTokens !== undefined && cacheCreationTokens > 0 ? { cacheCreationTokens } : {}),
      ...(finishReason ? { finishReason } : {}),
      ...(rawFinishReason ? { rawFinishReason } : {}),
      model: params.model,
    } : undefined,
    ...(streamCitations.length > 0 ? { citations: streamCitations } : {}),
    ...(streamToolCalls.length > 0 ? { toolCalls: streamToolCalls } : {}),
    ...(streamThinkingList.length > 0 ? { anthropicThinkingBlocks: streamThinkingList } : {}),
  };
};

export const callOrStreamGeminiAPI = async (params: NativeAdapterCallParams): Promise<NativeAdapterResult> => {
  const stream = Boolean(params.onTextDelta);
  const url = buildGeminiEndpointUrl(params.baseUrl, params.model, stream);
  const cleanApiKey = sanitizeApiKeyForHeader(params.apiKey);
  const safeCustomHeaders = stripConflictingHeaders(
    params.customHeaders,
    cleanApiKey ? ['x-goog-api-key'] : [],
  );
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...safeCustomHeaders,
    ...(cleanApiKey ? { 'x-goog-api-key': cleanApiKey } : {}),
  };
  const body = buildGeminiGeneratePayload(params);

  let geminiToolSeq = 0;
  const extractGeminiPayload = (parsed: any) => {
    let textPiece = '';
    let thoughtPiece = '';
    let sawImageSinceText = false;
    const inlineImages: string[] = [];
    const toolCalls: NativeToolCall[] = [];
    const candidates = Array.isArray(parsed?.candidates) ? parsed.candidates : [];
    const parts = Array.isArray(candidates[0]?.content?.parts) ? candidates[0].content.parts : [];
    for (const part of parts) {
      if (part?.thought === true) {
        if (typeof part?.text === 'string' && part.text) thoughtPiece += part.text;
        continue;
      }
      if (part?.functionCall && typeof part.functionCall.name === 'string' && part.functionCall.name.trim()) {
        geminiToolSeq += 1;
        toolCalls.push({
          id: typeof part.functionCall.id === 'string' && part.functionCall.id
            ? part.functionCall.id
            : `gemini_fc_${geminiToolSeq}`,
          type: 'function',
          function: {
            name: part.functionCall.name.trim(),
            arguments: JSON.stringify(
              part.functionCall.args && typeof part.functionCall.args === 'object' ? part.functionCall.args : {},
            ),
          },
          ...(typeof part.thoughtSignature === 'string' && part.thoughtSignature
            ? { thoughtSignature: part.thoughtSignature }
            : {}),
        });
        continue;
      }
      if (part?.inlineData?.data && typeof part.inlineData.data === 'string' && inlineImages.length < 4) {
        const mime = typeof part.inlineData.mimeType === 'string' ? part.inlineData.mimeType.trim() : '';
        if (SAFE_INLINE_IMAGE_MIME_RE.test(mime)) {
          inlineImages.push(`data:${mime};base64,${part.inlineData.data}`);
          if (textPiece) sawImageSinceText = true;
        }
        continue;
      }
      if (typeof part?.text !== 'string' || !part.text) continue;
      if (sawImageSinceText && textPiece && !/\s$/.test(textPiece) && !/^\s/.test(part.text)) {
        textPiece += '\n\n';
      }
      sawImageSinceText = false;
      textPiece += part.text;
    }
    const groundingChunks = Array.isArray(candidates[0]?.groundingMetadata?.groundingChunks)
      ? candidates[0].groundingMetadata.groundingChunks
      : [];
    const citations: LlmWebCitation[] = [];
    for (const chunk of groundingChunks) {
      const web = chunk?.web;
      if (web && typeof web.uri === 'string' && /^https?:\/\//i.test(web.uri)) {
        citations.push({
          title: typeof web.title === 'string' && web.title.trim() ? web.title.trim() : web.uri,
          url: web.uri.trim(),
        });
      }
    }
    const meta = parsed?.usageMetadata;
    const rawBlockReason = typeof parsed?.promptFeedback?.blockReason === 'string' && parsed.promptFeedback.blockReason.trim()
      ? parsed.promptFeedback.blockReason.trim()
      : undefined;
    const rawCandidateFinish = typeof candidates[0]?.finishReason === 'string' && candidates[0].finishReason.trim()
      ? candidates[0].finishReason.trim()
      : undefined;
    const candidateFinish = normalizeLlmFinishReason(rawCandidateFinish ?? rawBlockReason);
    const parseOptNum = (v: unknown): number | undefined => {
      if (v === null || v === undefined || v === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const promptTok = meta ? parseOptNum(meta.promptTokenCount) : undefined;
    const compTok = meta ? parseOptNum(meta.candidatesTokenCount) : undefined;
    const totalTok = meta ? parseOptNum(meta.totalTokenCount) : undefined;
    const cachedTok = meta ? parseOptNum(meta.cachedContentTokenCount) : undefined;
    const thoughtTok = meta ? parseOptNum(meta.thoughtsTokenCount) : undefined;
    const usage: LlmUsageStats | undefined = (meta || candidateFinish || rawCandidateFinish || rawBlockReason) ? {
      ...(promptTok !== undefined ? { promptTokens: promptTok } : {}),
      ...(compTok !== undefined ? { completionTokens: compTok } : {}),
      ...(totalTok !== undefined ? { totalTokens: totalTok } : {}),
      ...(cachedTok !== undefined && cachedTok > 0 ? { cachedTokens: cachedTok } : {}),
      ...(thoughtTok !== undefined && thoughtTok > 0 ? { reasoningTokens: thoughtTok } : {}),
      ...(candidateFinish ? { finishReason: candidateFinish } : {}),
      ...(rawCandidateFinish ? { rawFinishReason: rawCandidateFinish } : {}),
      ...(rawBlockReason ? { blockedPromptReason: rawBlockReason } : {}),
      model: params.model,
    } : undefined;
    return { textPiece, thoughtPiece, usage, citations, inlineImages, toolCalls };
  };

  const shouldRetryGeminiWithoutInlineImages = (status: number, errText: string): boolean => (
    params.requestInlineImages === true
    && (status === 400 || status === 422)
    && /responseModalit|modalit|IMAGE|multi-?modal/i.test(errText)
  );
  const shouldRetryGeminiWithoutJsonSchema = (status: number, errText: string): boolean => (
    Boolean(params.jsonSchema?.schema)
    && (status === 400 || status === 422)
    && /responseSchema|response_schema|responseMimeType|schema|structured/i.test(errText)
  );

  if (!stream) {
    let activeBody = body;
    let { response, text } = await fetchTextWithTimeout(
      url,
      { method: 'POST', headers, body: JSON.stringify(activeBody), signal: params.signal },
      { timeoutMs: 60_000, maxBytes: 5_000_000, timeoutMessage: 'Gemini 原生请求超过 60 秒' },
    );
    if (!response.ok && shouldRetryGeminiWithoutInlineImages(response.status, text)) {
      activeBody = buildGeminiGeneratePayload({ ...params, requestInlineImages: false });
      ({ response, text } = await fetchTextWithTimeout(
        url,
        { method: 'POST', headers, body: JSON.stringify(activeBody), signal: params.signal },
        { timeoutMs: 60_000, maxBytes: 5_000_000, timeoutMessage: 'Gemini 原生请求超过 60 秒' },
      ));
    }
    if (!response.ok && shouldRetryGeminiWithoutJsonSchema(response.status, text)) {
      activeBody = buildGeminiGeneratePayload({ ...params, jsonSchema: undefined });
      ({ response, text } = await fetchTextWithTimeout(
        url,
        { method: 'POST', headers, body: JSON.stringify(activeBody), signal: params.signal },
        { timeoutMs: 60_000, maxBytes: 5_000_000, timeoutMessage: 'Gemini 原生请求超过 60 秒' },
      ));
    }
    if (!response.ok) {
      let detail = text.slice(0, 1000);
      try { detail = JSON.parse(text)?.error?.message || detail; } catch {}
      const err = new Error(`Gemini 原生请求失败 (${response.status}): ${detail}`);
      (err as any).status = response.status;
      const retryAfterMs = parseRetryAfterHeaderMs(response.headers);
      if (retryAfterMs !== undefined) (err as any).retryAfterMs = retryAfterMs;
      throw err;
    }
    let parsedGemini: any;
    try {
      parsedGemini = JSON.parse(text);
    } catch {
      throw new Error('Gemini 原生接口返回的不是有效 JSON');
    }
    const extracted = extractGeminiPayload(parsedGemini);
    return {
      content: extracted.textPiece,
      thinking: extracted.thoughtPiece.trim(),
      usage: extracted.usage,
      ...(extracted.citations.length > 0 ? { citations: extracted.citations } : {}),
      ...(extracted.inlineImages.length > 0 ? { inlineImages: extracted.inlineImages } : {}),
      ...(extracted.toolCalls.length > 0 ? { toolCalls: extracted.toolCalls } : {}),
    };
  }

  let reply = '';
  let thinking = '';
  let latestUsage: LlmUsageStats | undefined;
  const collectedCitations: LlmWebCitation[] = [];
  const seenCitationUrls = new Set<string>();
  const collectedImages: string[] = [];
  const collectedToolCalls: NativeToolCall[] = [];

  let streamError = '';
  const consumeEvent = (data: string) => {
    if (!data || data === '[DONE]') return;
    try {
      const parsed = JSON.parse(data);
      if (parsed?.error) {
        const errObj = parsed.error;
        streamError = typeof errObj?.message === 'string'
          ? errObj.message.slice(0, 2000)
          : typeof errObj === 'string'
            ? errObj.slice(0, 2000)
            : JSON.stringify(errObj).slice(0, 2000);
        return;
      }
      const extracted = extractGeminiPayload(parsed);
      if (extracted.thoughtPiece) {
        thinking += extracted.thoughtPiece;
        params.onReasoningDelta?.(thinking);
      }
      if (extracted.textPiece) {
        reply += extracted.textPiece;
        params.onTextDelta?.(reply);
      }
      if (extracted.usage) latestUsage = { ...(latestUsage || {}), ...extracted.usage };
      for (const c of extracted.citations) {
        if (!seenCitationUrls.has(c.url)) {
          seenCitationUrls.add(c.url);
          collectedCitations.push(c);
        }
      }
      for (const img of extracted.inlineImages) {
        if (collectedImages.length < 4 && !collectedImages.includes(img)) {
          collectedImages.push(img);
        }
      }
      for (const tc of extracted.toolCalls) {
        collectedToolCalls.push(tc);
      }
    } catch { /* Ignore non-JSON chunk */ }
  };

  let sse = createSseParser(consumeEvent);

  const consumeChunk = (chunk: string) => sse.push(chunk);

  let activeStreamBody = body;
  let { response, text: responseText } = await fetchTextStreamWithTimeout(
    url,
    { method: 'POST', headers, body: JSON.stringify(activeStreamBody), signal: params.signal },
    consumeChunk,
    { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'Gemini 原生流式请求超过 90 秒' },
  );
  sse.flush();
  if (!response.ok && !reply && collectedImages.length === 0 && collectedToolCalls.length === 0 && shouldRetryGeminiWithoutInlineImages(response.status, responseText)) {
    sse = createSseParser(consumeEvent);
    streamError = '';
    activeStreamBody = buildGeminiGeneratePayload({ ...params, requestInlineImages: false });
    ({ response, text: responseText } = await fetchTextStreamWithTimeout(
      url,
      { method: 'POST', headers, body: JSON.stringify(activeStreamBody), signal: params.signal },
      consumeChunk,
      { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'Gemini 原生流式请求超过 90 秒' },
    ));
    sse.flush();
  }
  if (!response.ok && !reply && collectedImages.length === 0 && collectedToolCalls.length === 0 && shouldRetryGeminiWithoutJsonSchema(response.status, responseText)) {
    sse = createSseParser(consumeEvent);
    streamError = '';
    activeStreamBody = buildGeminiGeneratePayload({ ...params, jsonSchema: undefined });
    ({ response, text: responseText } = await fetchTextStreamWithTimeout(
      url,
      { method: 'POST', headers, body: JSON.stringify(activeStreamBody), signal: params.signal },
      consumeChunk,
      { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'Gemini 原生流式请求超过 90 秒' },
    ));
    sse.flush();
  }
  if (!response.ok && !reply && collectedImages.length === 0 && collectedToolCalls.length === 0) {
    let detail = responseText.slice(0, 1000);
    try { detail = JSON.parse(responseText)?.error?.message || detail; } catch {}
    const err = new Error(`Gemini 原生流式请求失败 (${response.status}): ${detail}`);
    (err as any).status = response.status;
    const retryAfterMs = parseRetryAfterHeaderMs(response.headers);
    if (retryAfterMs !== undefined) (err as any).retryAfterMs = retryAfterMs;
    throw err;
  }
  if (streamError) {
    throw new LlmStreamInterrupted(`Gemini 原生流式返回错误: ${streamError}`, reply, collectedImages.length > 0);
  }
  if (!reply && collectedImages.length === 0 && collectedToolCalls.length === 0 && responseText.trim().startsWith('{')) {
    try {
      const fallbackParsed = JSON.parse(responseText);
      const extracted = extractGeminiPayload(fallbackParsed);
      if (extracted.textPiece) params.onTextDelta?.(extracted.textPiece);
      return {
        content: extracted.textPiece,
        thinking: extracted.thoughtPiece.trim(),
        usage: extracted.usage,
        ...(extracted.citations.length > 0 ? { citations: extracted.citations } : {}),
        ...(extracted.inlineImages.length > 0 ? { inlineImages: extracted.inlineImages } : {}),
        ...(extracted.toolCalls.length > 0 ? { toolCalls: extracted.toolCalls } : {}),
      };
    } catch { /* fall through */ }
  }
  return {
    content: reply,
    thinking: thinking.trim(),
    usage: latestUsage,
    ...(collectedCitations.length > 0 ? { citations: collectedCitations } : {}),
    ...(collectedImages.length > 0 ? { inlineImages: collectedImages } : {}),
    ...(collectedToolCalls.length > 0 ? { toolCalls: collectedToolCalls } : {}),
  };
};

// ============================================================
// Classic Text Completion / KoboldCPP Native Adapter (ST 1.19)
// ============================================================

export const isKoboldNativeEndpoint = (baseUrl: string): boolean => {
  const clean = String(baseUrl || '').trim().toLowerCase();
  return /\/api\/(?:v1\/generate|extra\/generate)/.test(clean) || /:5001(?:\/|$)/.test(clean);
};

export const buildKoboldGenerateUrl = (baseUrl: string, stream: boolean): string => {
  const clean = baseUrl
    .replace(/\/+$/, '')
    .replace(/\/(?:v\d+|api\/(?:v1\/generate|extra\/generate(?:\/stream)?))$/i, '');
  return stream ? `${clean}/api/extra/generate/stream` : `${clean}/api/v1/generate`;
};

type KoboldAdapterParams = NativeAdapterCallParams & {
  assistantPrefill?: string;
  instructTemplate?: InstructTemplateId;
  minP?: number;
  repetitionPenalty?: number;
  dryMultiplier?: number;
  dryBase?: number;
  dryAllowedLength?: number;
  drySequenceBreakers?: string;
  xtcProbability?: number;
  xtcThreshold?: number;
  topNSigma?: number;
  typicalP?: number;
  topA?: number;
  tfsZ?: number;
  smoothingFactor?: number;
  mirostatMode?: 0 | 1 | 2;
  mirostatTau?: number;
  mirostatEta?: number;
  banEosToken?: boolean;
};

export const buildKoboldTextCompletionPayload = (
  params: KoboldAdapterParams,
): Record<string, unknown> => {
  const tpl: Exclude<InstructTemplateId, 'off'> = params.instructTemplate && params.instructTemplate !== 'off'
    ? params.instructTemplate
    : 'chatml';
  const compiled = compileInstructPrompt(tpl, params.messages, params.assistantPrefill);
  const stopSequence = [...new Set([...(params.stop || []), ...compiled.stop])].slice(0, 12);
  const parsedDryBreakers = params.drySequenceBreakers
    ? (() => {
        try {
          const parsed = JSON.parse(params.drySequenceBreakers);
          if (Array.isArray(parsed)) return parsed.map(String).slice(0, 16);
        } catch {}
        return params.drySequenceBreakers.split(/[,，]+/).map((s) => s.trim()).filter(Boolean).slice(0, 16);
      })()
    : undefined;
  const baseKoboldBody: Record<string, unknown> = {
    prompt: compiled.prompt,
    max_length: Math.min(4096, Math.max(64, Math.round(params.maxTokens || 512))),
    temperature: params.temperature,
    ...(params.topP !== undefined ? { top_p: params.topP } : {}),
    ...(params.topK !== undefined ? { top_k: params.topK } : {}),
    ...(params.minP !== undefined ? { min_p: params.minP } : {}),
    ...(params.repetitionPenalty !== undefined ? { rep_pen: params.repetitionPenalty } : {}),
    ...(params.seed !== undefined ? { sampler_seed: params.seed } : {}),
    ...(params.dryMultiplier ? {
      dry_multiplier: params.dryMultiplier,
      ...(params.dryBase ? { dry_base: params.dryBase } : {}),
      ...(params.dryAllowedLength ? { dry_allowed_length: params.dryAllowedLength } : {}),
      ...(parsedDryBreakers && parsedDryBreakers.length > 0 ? { dry_sequence_breakers: parsedDryBreakers } : {}),
    } : {}),
    ...(params.xtcProbability ? { xtc_probability: params.xtcProbability, ...(params.xtcThreshold !== undefined ? { xtc_threshold: params.xtcThreshold } : {}) } : {}),
    ...(typeof params.topNSigma === 'number' && params.topNSigma > 0 ? { nsigma: params.topNSigma } : {}),
    ...(typeof params.typicalP === 'number' && params.typicalP > 0 && params.typicalP < 1 ? { typical: params.typicalP } : {}),
    ...(typeof params.topA === 'number' && params.topA > 0 ? { top_a: params.topA } : {}),
    ...(typeof params.tfsZ === 'number' && params.tfsZ > 0 && params.tfsZ < 1 ? { tfs: params.tfsZ } : {}),
    ...(typeof params.smoothingFactor === 'number' && params.smoothingFactor > 0 ? { smoothing_factor: params.smoothingFactor } : {}),
    ...(params.mirostatMode === 1 || params.mirostatMode === 2 ? {
      mirostat: params.mirostatMode,
      ...(typeof params.mirostatTau === 'number' ? { mirostat_tau: params.mirostatTau } : {}),
      ...(typeof params.mirostatEta === 'number' ? { mirostat_eta: params.mirostatEta } : {}),
    } : {}),
    ...(params.banEosToken === true ? { ban_eos_token: true } : {}),
    ...(params.jsonSchema?.schema && typeof params.jsonSchema.schema === 'object' ? { json_schema: params.jsonSchema.schema } : {}),
    ...(stopSequence.length > 0 ? { stop_sequence: stopSequence } : {}),
  };
  return applyExcludeBodyParams(
    mergeCustomBodyOverrides(baseKoboldBody, params.customBody, ['prompt']),
    params.excludeBodyParams,
  );
};

export const callOrStreamKoboldAPI = async (
  params: KoboldAdapterParams,
  stream: boolean,
): Promise<NativeAdapterResult> => {
  const url = buildKoboldGenerateUrl(params.baseUrl, stream);
  const body = buildKoboldTextCompletionPayload(params);
  const cleanApiKey = sanitizeApiKeyForHeader(params.apiKey);
  const safeCustomHeaders = stripConflictingHeaders(
    params.customHeaders,
    cleanApiKey ? ['authorization'] : [],
  );
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...safeCustomHeaders,
    ...(cleanApiKey ? { Authorization: `Bearer ${cleanApiKey}` } : {}),
  };

  if (!stream) {
    let { response, text } = await fetchTextWithTimeout(
      url,
      { method: 'POST', headers, body: JSON.stringify(body), signal: params.signal },
      { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'KoboldCPP 文本补全请求超时' },
    );
    if (!response.ok && params.jsonSchema?.schema && (response.status === 400 || response.status === 422) && /json_schema|schema|grammar/i.test(text)) {
      const retryBody = buildKoboldTextCompletionPayload({ ...params, jsonSchema: undefined });
      ({ response, text } = await fetchTextWithTimeout(
        url,
        { method: 'POST', headers, body: JSON.stringify(retryBody), signal: params.signal },
        { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'KoboldCPP 文本补全请求超时' },
      ));
    }
    if (!response.ok) {
      throw new Error(`KoboldCPP 请求失败 (${response.status}): ${text.slice(0, 600)}`);
    }
    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('KoboldCPP 接口返回的不是有效 JSON');
    }
    const content = String(parsed?.results?.[0]?.text ?? parsed?.choices?.[0]?.text ?? '');
    return { content, thinking: '' };
  }

  let reply = '';
  const consumeEvent = (data: string) => {
    if (!data || data === '[DONE]') return;
    try {
      const json = JSON.parse(data);
      const piece = typeof json.token === 'string'
        ? json.token
        : (typeof json?.choices?.[0]?.text === 'string' ? json.choices[0].text : '');
      if (piece) {
        reply += piece;
        params.onTextDelta?.(reply);
      }
    } catch {}
  };
  let sse = createSseParser(consumeEvent);
  const consumeChunk = (chunk: string) => sse.push(chunk);
  let { response, text: responseText } = await fetchTextStreamWithTimeout(
    url,
    { method: 'POST', headers, body: JSON.stringify(body), signal: params.signal },
    consumeChunk,
    { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'KoboldCPP 流式请求超时' },
  );
  sse.flush();
  if (!response.ok && !reply && params.jsonSchema?.schema && (response.status === 400 || response.status === 422) && /json_schema|schema|grammar/i.test(responseText)) {
    sse = createSseParser(consumeEvent);
    const retryBody = buildKoboldTextCompletionPayload({ ...params, jsonSchema: undefined });
    ({ response, text: responseText } = await fetchTextStreamWithTimeout(
      url,
      { method: 'POST', headers, body: JSON.stringify(retryBody), signal: params.signal },
      consumeChunk,
      { timeoutMs: 90_000, maxBytes: 5_000_000, timeoutMessage: 'KoboldCPP 流式请求超时' },
    ));
    sse.flush();
  }
  if (!response.ok && !reply) {
    throw new Error(`KoboldCPP 流式请求失败 (${response.status}): ${responseText.slice(0, 600)}`);
  }
  if (!reply && responseText.trim().startsWith('{')) {
    try {
      const fallback = JSON.parse(responseText);
      const fallbackContent = String(fallback?.results?.[0]?.text ?? fallback?.choices?.[0]?.text ?? '');
      if (fallbackContent) {
        reply = fallbackContent;
        params.onTextDelta?.(reply);
      }
    } catch { /* fall through */ }
  }
  return { content: reply, thinking: '' };
};
