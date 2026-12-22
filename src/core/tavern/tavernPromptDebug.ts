import { estimateTavernTokens } from './tavernContext';
import { TavernCharacterCard } from './tavernTypes';

export const TAVERN_DEBUG_PROMPT_MAX_LENGTH = 30_000;
export const TAVERN_ITEMIZED_PROMPTS_STORAGE_KEY = 'ycy_tavern_itemized_prompts_v1';
const MAX_ITEMIZED_PROMPTS_PER_CARD = 20;
const MAX_ITEMIZED_CARDS = 20;

export const TAVERN_DEBUG_IMMUTABLE_BOUNDARY = [
  '【不可覆盖的调试边界】',
  '临时 Prompt 只能改变角色文本生成，不会启用新的硬件权限。',
  '不得改写或绕过 App 的急停、强度上限、世界书动作审核、用户授权和本地安全层。',
].join('\n');

export const sanitizeTavernDebugPrompt = (value: unknown): string => (
  typeof value === 'string' ? value.trim().slice(0, TAVERN_DEBUG_PROMPT_MAX_LENGTH) : ''
);

export const resolveTavernDebugSystemPrompt = (
  automaticPrompt: string,
  debugOverride?: unknown,
): { prompt: string; overridden: boolean } => {
  const automatic = typeof automaticPrompt === 'string' ? automaticPrompt.trim().slice(0, 80_000) : '';
  const override = sanitizeTavernDebugPrompt(debugOverride);
  if (!override) return { prompt: automatic, overridden: false };
  return {
    prompt: `${override}\n\n${TAVERN_DEBUG_IMMUTABLE_BOUNDARY}`,
    overridden: true,
  };
};

// ============================================================
// ST 1.19 `itemized-prompts.js` 逐条消息 Prompt 快照回溯库
// ============================================================

export interface TavernItemizedPromptRecord {
  messageId: string;
  sentAt: number;
  provider: string;
  protocol?: string;
  model: string;
  systemPrompt: string;
  messages: Array<{ role: string; content: string; cacheControl?: boolean }>;
  worldbookMatches?: string[];
  worldbookEntryTokens?: Array<{ name: string; tokens: number }>;
  droppedWorldbookMatches?: Array<{ bookName: string; entryName: string; reason: 'token_budget' | 'total_limit' }>;
  jailbreakPresetName?: string;
  appliedJailbreakEntries?: string[];
  assistantPrefill?: string;
  persisted?: boolean;
  actualUsage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    cachedTokens?: number;
    cacheCreationTokens?: number;
    latencyMs?: number;
    tokensPerSec?: number;
  };
}

const itemizedPromptMemory = new Map<string, Map<string, TavernItemizedPromptRecord>>();
let itemizedHydrated = false;
let itemizedPreviouslyPersisted = false;

export const clearItemizedPromptSnapshots = (): void => {
  itemizedPromptMemory.clear();
  itemizedHydrated = false;
  itemizedPreviouslyPersisted = false;
};

const hydrateItemizedOnce = () => {
  if (typeof localStorage !== 'undefined') {
    try {
      if (itemizedPreviouslyPersisted && localStorage.getItem(TAVERN_ITEMIZED_PROMPTS_STORAGE_KEY) === null) {
        // 存储已被 Data Maid 或外部清理，同步清空内存缓存避免下次写入时“僵尸复活”
        for (const [cardId, map] of itemizedPromptMemory) {
          for (const [messageId, item] of map) if (item.persisted !== false) map.delete(messageId);
          if (!map.size) itemizedPromptMemory.delete(cardId);
        }
        itemizedPreviouslyPersisted = false;
        itemizedHydrated = true;
        return;
      }
    } catch {}
  }
  if (itemizedHydrated) return;
  itemizedHydrated = true;
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(TAVERN_ITEMIZED_PROMPTS_STORAGE_KEY);
    if (!raw) return;
    itemizedPreviouslyPersisted = true;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    for (const [cardId, list] of Object.entries(parsed as Record<string, unknown>).slice(-MAX_ITEMIZED_CARDS)) {
      if (!Array.isArray(list)) continue;
      const map = new Map<string, TavernItemizedPromptRecord>();
      for (const item of list.slice(-MAX_ITEMIZED_PROMPTS_PER_CARD)) {
        if (item && typeof item === 'object' && typeof (item as any).messageId === 'string') {
          map.set((item as any).messageId, { ...(item as TavernItemizedPromptRecord), persisted: true });
        }
      }
      if (map.size > 0) itemizedPromptMemory.set(cardId, map);
    }
  } catch {}
};

const persistItemized = () => {
  if (typeof localStorage === 'undefined') return;
  try {
    while (itemizedPromptMemory.size > MAX_ITEMIZED_CARDS) {
      const oldest = itemizedPromptMemory.keys().next().value;
      if (oldest !== undefined) itemizedPromptMemory.delete(oldest);
      else break;
    }
    const out: Record<string, TavernItemizedPromptRecord[]> = {};
    for (const [cardId, map] of itemizedPromptMemory.entries()) {
      out[cardId] = [...map.values()].slice(-MAX_ITEMIZED_PROMPTS_PER_CARD).map((item) => ({ ...item, persisted: true }));
    }
    localStorage.setItem(TAVERN_ITEMIZED_PROMPTS_STORAGE_KEY, JSON.stringify(out));
    itemizedPreviouslyPersisted = true;
    for (const map of itemizedPromptMemory.values()) {
      for (const item of map.values()) item.persisted = true;
    }
  } catch {}
};

export const saveItemizedPromptSnapshot = (cardId: string, record: TavernItemizedPromptRecord): void => {
  if (!cardId || !record?.messageId) return;
  hydrateItemizedOnce();
  const compact: TavernItemizedPromptRecord = {
    ...record,
    persisted: false,
    systemPrompt: String(record.systemPrompt || '').slice(0, 36_000),
    messages: (record.messages || []).slice(-30).map((m) => ({
      role: String(m.role || 'user'),
      content: String(m.content || '').slice(0, 4_000),
      ...(m.cacheControl === true ? { cacheControl: true } : {}),
    })),
  };
  let map = itemizedPromptMemory.get(cardId);
  if (!map) {
    map = new Map();
    itemizedPromptMemory.set(cardId, map);
  }
  map.delete(compact.messageId);
  map.set(compact.messageId, compact);
  while (map.size > MAX_ITEMIZED_PROMPTS_PER_CARD) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
    else break;
  }
  persistItemized();
};

export const getItemizedPromptSnapshot = (cardId: string, messageId: string): TavernItemizedPromptRecord | null => {
  if (!cardId || !messageId) return null;
  hydrateItemizedOnce();
  return itemizedPromptMemory.get(cardId)?.get(messageId) ?? null;
};

// ============================================================
// ST 1.19 `extensions/token-counter` 角色卡与上下文 Token 构成分析仪
// ============================================================

export interface TavernTokenBreakdownItem {
  id: string;
  label: string;
  chars: number;
  tokens: number;
  percent: number;
  color: string;
}

export interface TavernTokenBreakdownReport {
  totalChars: number;
  totalTokens: number;
  contextWindowTokens: number;
  usageRatio: number;
  sections: TavernTokenBreakdownItem[];
}

export const analyzeTavernTokenBreakdown = (input: {
  card: TavernCharacterCard;
  playerPrompt?: string;
  memoryText?: string;
  authorNoteText?: string;
  worldbookText?: string;
  jailbreakText?: string;
  historyMessages?: Array<{ content: string; hiddenFromAi?: boolean }>;
  contextWindowTokens?: number;
}): TavernTokenBreakdownReport => {
  const card = input.card;
  const historyChars = (input.historyMessages || [])
    .filter((m) => !m.hiddenFromAi)
    .reduce((sum, m) => sum + (m.content || '').length, 0);
  const historyTokens = (input.historyMessages || [])
    .filter((m) => !m.hiddenFromAi)
    .reduce((sum, m) => sum + estimateTavernTokens(m.content || ''), 0);

  const rawRows: Array<{ id: string; label: string; text?: string; chars?: number; tokens?: number; color: string }> = [
    { id: 'description', label: '角色核心设定 (Description)', text: [card.description, card.firstMessage].filter(Boolean).join('\n'), color: '#ec4899' },
    { id: 'personality', label: '性格与场景 (Personality/Scenario)', text: [card.personality, card.scenario, card.systemPromptAddon, card.postHistoryInstructions].filter(Boolean).join('\n'), color: '#8b5cf6' },
    { id: 'mes_example', label: '对话示例 (mes_example)', text: card.mesExamples || '', color: '#06b6d4' },
    { id: 'worldbook', label: '常驻/激活世界书', text: input.worldbookText || '', color: '#10b981' },
    { id: 'player', label: '玩家人设与作者注释', text: [input.playerPrompt, input.authorNoteText].filter(Boolean).join('\n'), color: '#f59e0b' },
    { id: 'memory', label: '长期记忆摘要', text: input.memoryText || '', color: '#3b82f6' },
    { id: 'jailbreak', label: '破甲预设条目', text: input.jailbreakText || '', color: '#f43f5e' },
    { id: 'history', label: '当前聊天历史', chars: historyChars, tokens: historyTokens, color: '#64748b' },
  ];

  const calculated = rawRows.map((row) => {
    const chars = row.chars !== undefined ? row.chars : (row.text || '').length;
    const tokens = row.tokens !== undefined ? row.tokens : estimateTavernTokens(row.text || '');
    return { id: row.id, label: row.label, chars, tokens, color: row.color };
  });
  const totalChars = calculated.reduce((s, r) => s + r.chars, 0);
  const totalTokens = calculated.reduce((s, r) => s + r.tokens, 0);
  const contextWindowTokens = Math.max(4096, input.contextWindowTokens || 65_536);
  const sections: TavernTokenBreakdownItem[] = calculated.map((r) => ({
    ...r,
    percent: totalTokens > 0 ? Math.round((r.tokens / totalTokens) * 1000) / 10 : 0,
  }));

  return {
    totalChars,
    totalTokens,
    contextWindowTokens,
    usageRatio: Math.min(1, totalTokens / contextWindowTokens),
    sections,
  };
};
