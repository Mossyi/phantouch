import { estimateTavernTokenCount } from './tavernMemory';

export const MAX_TAVERN_TEXT_ATTACHMENTS = 3;
export const MAX_TAVERN_TEXT_ATTACHMENT_CHARS = 24_000;
export const MAX_TAVERN_TEXT_ATTACHMENT_BYTES = 1_500_000;
export const MAX_TAVERN_RICH_DOC_BYTES = 12_000_000;

export const TAVERN_ATTACHMENT_ACCEPT_ATTR =
  '.txt,.md,.markdown,.json,.jsonl,.csv,.tsv,.yaml,.yml,.xml,.log,.ini,.cfg,.srt,.vtt,.docx,.epub,.html,.htm,.pdf,text/*,application/json,application/pdf,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface TavernTextAttachment {
  id: string;
  name: string;
  content: string;
  charCount: number;
  estimatedTokens: number;
  truncated?: boolean;
  /** 富文档解析来源标签（如 Word DOCX / EPUB · 12 章 / PDF 文本提取） */
  sourceMeta?: string;
}

const RICH_DOC_EXT_RE = /\.(docx|epub|html|htm|xhtml|pdf)$/i;
const SUPPORTED_TEXT_EXT_RE = /\.(txt|md|markdown|json|jsonl|csv|tsv|yaml|yml|xml|log|ini|cfg|srt|vtt|docx|epub|html|htm|xhtml|pdf)$/i;

const isRichDocQuickCheck = (file: { name?: string; type?: string }): boolean => {
  const name = String(file.name || '').trim();
  const type = String(file.type || '').toLowerCase();
  if (
    type === 'application/pdf'
    || type === 'application/epub+zip'
    || type === 'text/html'
    || type === 'application/xhtml+xml'
    || type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return true;
  }
  return RICH_DOC_EXT_RE.test(name);
};

export const isSupportedTavernTextAttachment = (file: { name?: string; type?: string }): boolean => {
  const name = String(file.name || '').trim();
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('text/')) return true;
  if (type === 'application/json' || type === 'application/xml' || type === 'application/x-yaml') return true;
  if (isRichDocQuickCheck(file)) return true;
  return SUPPORTED_TEXT_EXT_RE.test(name);
};

export const createTavernTextAttachment = (
  rawName: string,
  rawContent: string,
  sourceMeta?: string,
): TavernTextAttachment | null => {
  const name = String(rawName || 'attachment.txt')
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .trim()
    .slice(0, 80) || 'attachment.txt';
  const cleaned = String(rawContent || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return null;
  const truncated = cleaned.length > MAX_TAVERN_TEXT_ATTACHMENT_CHARS;
  let content = truncated ? cleaned.slice(0, MAX_TAVERN_TEXT_ATTACHMENT_CHARS) : cleaned;
  if (truncated && /[\uD800-\uDBFF]$/.test(content)) content = content.slice(0, -1);
  return {
    id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    content,
    charCount: content.length,
    estimatedTokens: estimateTavernTokenCount(content),
    ...(truncated ? { truncated: true } : {}),
    ...(sourceMeta ? { sourceMeta } : {}),
  };
};

export const parseTavernAttachmentFile = async (file: File): Promise<TavernTextAttachment | null> => {
  const rich = isRichDocQuickCheck(file);
  const maxBytes = rich ? MAX_TAVERN_RICH_DOC_BYTES : MAX_TAVERN_TEXT_ATTACHMENT_BYTES;
  if (file.size > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new Error(`文件「${file.name}」超过 ${mb} MB 上限`);
  }
  if (!rich) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    return createTavernTextAttachment(file.name, new TextDecoder(encoding).decode(bytes));
  }
  const { extractRichDocumentText } = await import('./tavernRichDocParser');
  const extracted = await extractRichDocumentText(file);
  return createTavernTextAttachment(file.name, extracted.text, extracted.meta);
};

/**
 * ST 1.19 `extensions/attachments` 风格：将附加文档安全封装为 `<attached_file>` 区块并入发送正文。
 */
export const formatMessageWithTextAttachments = (
  userText: string,
  attachments: readonly TavernTextAttachment[],
): string => {
  const cleanUser = String(userText || '').trim();
  if (!attachments || attachments.length === 0) return cleanUser;
  const blocks = attachments
    .slice(0, MAX_TAVERN_TEXT_ATTACHMENTS)
    .map((att) => {
      const safeName = att.name.replace(/"/g, "'");
      const suffix = att.truncated ? '\n...(已按 24,000 字上限安全截断)' : '';
      return `<attached_file name="${safeName}">\n${att.content}${suffix}\n</attached_file>`;
    });
  return [cleanUser, ...blocks].filter(Boolean).join('\n\n');
};
