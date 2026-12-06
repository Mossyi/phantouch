import { immersiveBodyText } from './immersiveEnvelope';
import { shieldNonThinkingCode } from './tavernCodeShield';
import { sanitizeTavernVisibleContent, stripThinkingArtifacts } from './tavernTextSanitizer';
import type { TavernCharacterCard } from './tavernTypes';

export interface NovelExportMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: number;
  speakerCardId?: string;
  hiddenFromAi?: boolean;
}

export interface NovelExportOptions {
  format: 'txt' | 'md';
  userName?: string;
  includeTimestamps?: boolean;
  includeHidden?: boolean;
  selectedMessageIds?: ReadonlySet<string>;
  resolveSpeakerName?: (speakerCardId?: string) => string;
}

/**
 * 剥离剧情消息中的状态栏、MVU 变量更新块、思考链、选项块、沉浸 JSON 包裹与情绪标记，只留干净小说正文。
 */
export const cleanMessageForNovelExport = (rawContent: string): string => {
  const { shielded, restore } = shieldNonThinkingCode(rawContent);
  const base = immersiveBodyText(sanitizeTavernVisibleContent(stripThinkingArtifacts(shielded, false), false));
  const body = base
    .replace(/\[emotion\s*[:：]\s*[a-zA-Z\u4e00-\u9fff_-]{1,24}\]/gi, '')
    .replace(/<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>[\s\S]*?<\s*\/\s*(?:StatusBlock|status_block|status_panel|char_status)\s*>/gi, '')
    .replace(/<\s*status[1-9]\b[^>]*>[\s\S]*?<\s*\/\s*status[1-9]\s*>/gi, '')
    .replace(/<\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch|options|choices|details)\b[^>]*>[\s\S]*?<\s*\/\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch|options|choices|details)\s*>/gi, '')
    .replace(/<\s*(?:StatusPlaceHolderImpl|Map)\s*\/?>/gi, '')
    .replace(/<\s*\/?\s*(?:content|StatusBlock|status_block|status_panel|char_status|status[1-9]|UpdateVariable|JSONPatch|options|choices|option|choice|details|summary)\b[^>]*>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return restore(body);
};

const formatExportTime = (ts?: number): string => {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
};

export const exportTavernChatAsNovel = (
  card: Pick<TavernCharacterCard, 'id' | 'name' | 'scenario'>,
  messages: readonly NovelExportMessage[],
  options: NovelExportOptions,
): { filename: string; content: string; exportedCount: number } => {
  const userName = options.userName?.trim() || '你';
  const filtered = messages.filter((m) => {
    if (m.role === 'system') return false;
    if (!options.includeHidden && m.hiddenFromAi) return false;
    if (options.selectedMessageIds && !options.selectedMessageIds.has(m.id)) {
      return false;
    }
    return true;
  });

  const sections = filtered.map((msg) => ({ msg, body: cleanMessageForNovelExport(msg.content) })).filter(({ body }) => body);
  const blocks: string[] = [];
  const exportedAt = formatExportTime(Date.now());
  if (options.format === 'md') {
    blocks.push(`# 《${card.name}》剧情实录`);
    blocks.push(`> 导出时间：${exportedAt} · 共 ${sections.length} 节`);
    if (card.scenario?.trim()) {
      blocks.push(`> 故事背景：${card.scenario.trim().replace(/\s+/g, ' ').slice(0, 200)}`);
    }
    blocks.push('---');
  } else {
    blocks.push(`《${card.name}》剧情实录`);
    blocks.push(`导出时间：${exportedAt} · 共 ${sections.length} 节`);
    blocks.push('====================================');
  }

  for (const { msg, body } of sections) {
    const speaker = msg.role === 'user'
      ? userName
      : (options.resolveSpeakerName ? options.resolveSpeakerName(msg.speakerCardId) : card.name);
    const timeTag = options.includeTimestamps && msg.timestamp ? ` (${formatExportTime(msg.timestamp)})` : '';
    if (options.format === 'md') {
      blocks.push(`### ${speaker}${timeTag}\n\n${body}`);
    } else {
      blocks.push(`【${speaker}${timeTag}】\n${body}`);
    }
  }

  const safeCardName = card.name.replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 40) || 'tavern-story';
  const dateStamp = new Date().toISOString().slice(0, 10);
  const ext = options.format === 'md' ? 'md' : 'txt';
  return {
    filename: `${safeCardName}-纯享小说-${dateStamp}.${ext}`,
    content: blocks.join('\n\n') + '\n',
    exportedCount: sections.length,
  };
};
