import { TavernStore, type TavernStoredMessage } from './tavernData';
import { immersiveBodyText } from './immersiveEnvelope';
import type { TavernCharacterCard } from './tavernTypes';

export interface TavernGlobalChatHit {
  cardId: string;
  cardName: string;
  cardAvatar: string;
  source: 'current' | 'archive';
  archiveId?: string;
  archiveTitle?: string;
  messageId: string;
  floorIndex: number;
  role: 'user' | 'assistant' | 'system';
  snippet: string;
  timestamp: number;
}

const buildContextSnippet = (text: string, firstNeedle: string, radius = 48): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  const idx = flat.toLowerCase().indexOf(firstNeedle.toLowerCase());
  if (idx < 0) return flat.slice(0, radius * 2);
  const start = Math.max(0, idx - radius);
  const end = Math.min(flat.length, idx + firstNeedle.length + radius);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
};

const scanMessagesForTerms = (
  messages: readonly TavernStoredMessage[],
  terms: readonly string[],
  meta: {
    card: Pick<TavernCharacterCard, 'id' | 'name' | 'nickname' | 'avatar'>;
    source: 'current' | 'archive';
    archiveId?: string;
    archiveTitle?: string;
  },
  out: TavernGlobalChatHit[],
  maxHits: number,
) => {
  for (let i = messages.length - 1; i >= 0 && out.length < maxHits; i -= 1) {
    const msg = messages[i];
    if (!msg?.content) continue;
    const plain = immersiveBodyText(msg.content);
    const lower = plain.toLowerCase();
    if (!terms.every((t) => lower.includes(t))) continue;
    out.push({
      cardId: meta.card.id,
      cardName: meta.card.nickname || meta.card.name,
      cardAvatar: meta.card.avatar || '🎭',
      source: meta.source,
      ...(meta.archiveId ? { archiveId: meta.archiveId, archiveTitle: meta.archiveTitle } : {}),
      messageId: msg.id,
      floorIndex: i,
      role: msg.role,
      snippet: buildContextSnippet(plain, terms[0]),
      timestamp: Number(msg.timestamp) || 0,
    });
  }
};

/**
 * 跨全部角色卡当前对话与分支存档的全文检索（支持空格分隔多关键词 AND 匹配）。
 */
export const searchAcrossAllTavernChats = async (
  rawQuery: string,
  options?: {
    cards?: readonly TavernCharacterCard[];
    includeArchives?: boolean;
    maxHits?: number;
    loadSession?: (cardId: string) => Promise<TavernStoredMessage[] | null>;
    loadArchives?: (cardId: string) => Promise<Array<{ id: string; title: string; messages: TavernStoredMessage[] }>>;
  },
): Promise<TavernGlobalChatHit[]> => {
  const terms = String(rawQuery || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
  if (terms.length === 0) return [];

  const store = TavernStore.getInstance();
  const cards = options?.cards || store.getCards();
  const maxHits = Math.min(120, Math.max(10, Math.round(options?.maxHits ?? 60)));
  const includeArchives = options?.includeArchives !== false;
  const loadSession = options?.loadSession || ((cid: string) => store.getSessionAsync(cid));
  const loadArchives = options?.loadArchives || ((cid: string) => store.getChatArchivesAsync(cid));

  const hits: TavernGlobalChatHit[] = [];
  for (const card of cards) {
    if (hits.length >= maxHits) break;
    try {
      const currentMsgs = await loadSession(card.id);
      if (currentMsgs && currentMsgs.length > 0) {
        scanMessagesForTerms(currentMsgs, terms, { card, source: 'current' }, hits, maxHits);
      }
      if (includeArchives && hits.length < maxHits) {
        const archives = await loadArchives(card.id);
        for (const arch of archives) {
          if (hits.length >= maxHits) break;
          if (arch.messages && arch.messages.length > 0) {
            scanMessagesForTerms(
              arch.messages,
              terms,
              { card, source: 'archive', archiveId: arch.id, archiveTitle: arch.title },
              hits,
              maxHits,
            );
          }
        }
      }
    } catch {
      // 单卡读取失败不中断跨卡检索
    }
  }

  return hits.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'current' ? -1 : 1;
    return b.timestamp - a.timestamp;
  });
};
