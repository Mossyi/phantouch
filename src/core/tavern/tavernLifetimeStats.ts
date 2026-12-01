/**
 * SillyTavern 1.19 `stats.js` 全酒馆跨角色生涯统计引擎（User Lifetime Stats）
 */

import type { TavernCharacterCard } from './tavernTypes';

export interface TavernLifetimeStatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: number;
  candidateReplies?: string[];
  thinkingDurationMs?: number;
}

export interface TavernCharacterLifetimeItem {
  cardId: string;
  name: string;
  avatar: string;
  userMessages: number;
  aiMessages: number;
  totalMessages: number;
  totalChars: number;
  swipes: number;
  thinkingMs: number;
  lastChattedAt: number;
}

export interface TavernLifetimeStatsReport {
  totalCards: number;
  chattedCards: number;
  firstInteractionAt: number | null;
  lastInteractionAt: number | null;
  activeDaysSpan: number;
  totalUserMessages: number;
  totalAiMessages: number;
  totalSwipes: number;
  totalUserChars: number;
  totalAiChars: number;
  totalThinkingMs: number;
  topCharacters: TavernCharacterLifetimeItem[];
}

export const computeTavernLifetimeStats = (
  cards: readonly TavernCharacterCard[],
  getMessagesForCard: (cardId: string) => readonly TavernLifetimeStatMessage[],
): TavernLifetimeStatsReport => {
  let chattedCards = 0;
  let firstInteractionAt: number | null = null;
  let lastInteractionAt: number | null = null;
  let totalUserMessages = 0;
  let totalAiMessages = 0;
  let totalSwipes = 0;
  let totalUserChars = 0;
  let totalAiChars = 0;
  let totalThinkingMs = 0;
  const perCard: TavernCharacterLifetimeItem[] = [];

  for (const card of cards) {
    const msgs = getMessagesForCard(card.id) || [];
    let userMessages = 0;
    let aiMessages = 0;
    let userChars = 0;
    let aiChars = 0;
    let swipes = 0;
    let thinkingMs = 0;
    let cardLastTs = Number(card.lastChattedAt) || 0;

    for (const msg of msgs) {
      if (!msg || (msg.role !== 'user' && msg.role !== 'assistant')) continue;
      const textLen = typeof msg.content === 'string' ? msg.content.trim().length : 0;
      const ts = typeof msg.timestamp === 'number' && Number.isFinite(msg.timestamp) && msg.timestamp > 0 ? msg.timestamp : 0;
      if (ts > 0) {
        if (firstInteractionAt === null || ts < firstInteractionAt) firstInteractionAt = ts;
        if (lastInteractionAt === null || ts > lastInteractionAt) lastInteractionAt = ts;
        if (ts > cardLastTs) cardLastTs = ts;
      }
      if (msg.role === 'user') {
        userMessages += 1;
        userChars += textLen;
      } else {
        aiMessages += 1;
        aiChars += textLen;
        if (Array.isArray(msg.candidateReplies) && msg.candidateReplies.length > 1) {
          swipes += msg.candidateReplies.length - 1;
        }
        if (typeof msg.thinkingDurationMs === 'number' && Number.isFinite(msg.thinkingDurationMs) && msg.thinkingDurationMs > 0) {
          thinkingMs += msg.thinkingDurationMs;
        }
      }
    }

    if (cardLastTs > 0) {
      if (firstInteractionAt === null || cardLastTs < firstInteractionAt) firstInteractionAt = cardLastTs;
      if (lastInteractionAt === null || cardLastTs > lastInteractionAt) lastInteractionAt = cardLastTs;
    }

    const totalForCard = userMessages + aiMessages;
    if (totalForCard > 0) {
      chattedCards += 1;
      totalUserMessages += userMessages;
      totalAiMessages += aiMessages;
      totalSwipes += swipes;
      totalUserChars += userChars;
      totalAiChars += aiChars;
      totalThinkingMs += thinkingMs;
      perCard.push({
        cardId: card.id,
        name: card.nickname || card.name || '未命名角色',
        avatar: card.avatar || '✨',
        userMessages,
        aiMessages,
        totalMessages: totalForCard,
        totalChars: userChars + aiChars,
        swipes,
        thinkingMs,
        lastChattedAt: cardLastTs,
      });
    }
  }

  perCard.sort((a, b) => (
    b.totalMessages - a.totalMessages
    || b.totalChars - a.totalChars
    || b.lastChattedAt - a.lastChattedAt
  ));

  const activeDaysSpan = (firstInteractionAt && lastInteractionAt && lastInteractionAt >= firstInteractionAt)
    ? Math.max(1, Math.ceil((lastInteractionAt - firstInteractionAt) / 86_400_000))
    : 0;

  return {
    totalCards: cards.length,
    chattedCards,
    firstInteractionAt,
    lastInteractionAt,
    activeDaysSpan,
    totalUserMessages,
    totalAiMessages,
    totalSwipes,
    totalUserChars,
    totalAiChars,
    totalThinkingMs,
    topCharacters: perCard.slice(0, 5),
  };
};
