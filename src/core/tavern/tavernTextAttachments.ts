import { estimateTavernTokenCount } from './tavernMemory';

export const MAX_TAVERN_TEXT_ATTACHMENTS = 3;
export const MAX_TAVERN_TEXT_ATTACHMENT_CHARS = 24_000;
export const MAX_TAVERN_TEXT_ATTACHMENT_BYTES = 1_500_000;

export interface TavernTextAttachment {
  id: string;
  name: string;
  content: string;
  charCount: number;
  estimatedTokens: number;
  truncated?: boolean;
}

const SUPPORTED_TEXT_EXT_RE = /\.(txt|md|markdown|json|jsonl|csv|tsv|yaml|yml|xml|log|ini|cfg|srt|vtt)$/i;

export const isSupportedTavernTextAttachment = (file: { name?: string; type?: string }): boolean => {
  const name = String(file.name || '').trim();
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('text/')) return true;
  if (type === 'application/json' || type === 'application/xml' || type === 'application/x-yaml') return true;
  return SUPPORTED_TEXT_EXT_RE.test(name);
};

export const createTavernTextAttachment = (
  rawName: string,
  rawContent: string,
): TavernTextAttachment | null => {
  const name = String(rawName || 'attachment.txt')
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .trim()
    .slice(0, 80) || 'attachment.txt';
  const cleaned = String(rawContent || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return null;
  const truncated = cleaned.length > MAX_TAVERN_TEXT_ATTACHMENT_CHARS;
  const content = truncated ? cleaned.slice(0, MAX_TAVERN_TEXT_ATTACHMENT_CHARS) : cleaned;
  return {
    id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    content,
    charCount: content.length,
    estimatedTokens: estimateTavernTokenCount(content),
    ...(truncated ? { truncated: true } : {}),
  };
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
