/**
 * ST In-Universe Phone / Letters / Dispatches Inbox Simulator (Wave 24)
 *
 * 维护故事世界内的“虚拟手机短信 / 密信 / 突发快讯 / 未接来电”收件箱，
 * 按 @D2 将未读与近期世界内通讯注入上下文，让角色与玩家围绕外部来讯展开自然联动。
 */

export const TAVERN_INWORLD_MSGS_STORAGE_KEY = 'ycy_tavern_inworld_msgs_v1';

export type InWorldMessageChannel = 'sms' | 'letter' | 'news' | 'missed_call';

export interface TavernInWorldMessage {
  id: string;
  sender: string;
  channel: InWorldMessageChannel;
  body: string;
  unread: boolean;
  timestampLabel?: string;
  createdAt: number;
}

export interface TavernInWorldMessagesState {
  enabled: boolean;
  messages: TavernInWorldMessage[];
  injectDepth: number;
  updatedAt: number;
}

export const INWORLD_CHANNEL_META: Record<InWorldMessageChannel, { label: string; emoji: string }> = {
  sms: { label: '手机短信', emoji: '📱' },
  letter: { label: '密信/纸条', emoji: '✉️' },
  news: { label: '突发快讯', emoji: '📰' },
  missed_call: { label: '未接来电', emoji: '📞' },
};

export const createDefaultInWorldMessagesState = (): TavernInWorldMessagesState => ({
  enabled: false,
  messages: [],
  injectDepth: 2,
  updatedAt: Date.now(),
});

export const deliverInWorldMessage = (
  state: TavernInWorldMessagesState,
  sender: string,
  body: string,
  channel: InWorldMessageChannel = 'sms',
  timestampLabel = '',
): TavernInWorldMessagesState => {
  const cleanSender = String(sender || '').trim().slice(0, 28) || '未知号码';
  const cleanBody = String(body || '').trim().slice(0, 300);
  if (!cleanBody) return state;
  const msg: TavernInWorldMessage = {
    id: `iwm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    sender: cleanSender,
    channel,
    body: cleanBody,
    unread: true,
    timestampLabel: timestampLabel.trim().slice(0, 20) || undefined,
    createdAt: Date.now(),
  };
  return {
    ...state,
    enabled: true,
    messages: [msg, ...state.messages].slice(0, 40),
    updatedAt: Date.now(),
  };
};

export const toggleInWorldMessageRead = (
  state: TavernInWorldMessagesState,
  id: string,
): TavernInWorldMessagesState => ({
  ...state,
  messages: state.messages.map((m) => (m.id === id ? { ...m, unread: !m.unread } : m)),
  updatedAt: Date.now(),
});

export const parseQuickSmsCommand = (
  rawArg: string,
): { sender: string; body: string } | null => {
  const trimmed = String(rawArg || '').trim();
  if (!trimmed) return null;
  const sepIdx = trimmed.search(/[:：]/);
  if (sepIdx > 0) {
    const sender = trimmed.slice(0, sepIdx).trim();
    const body = trimmed.slice(sepIdx + 1).trim();
    if (sender && body) return { sender, body };
  }
  return { sender: '匿名来信', body: trimmed };
};

export const buildInWorldMessagesPromptBlock = (state: TavernInWorldMessagesState): string => {
  if (!state.enabled || state.messages.length === 0) return '';
  const unread = state.messages.filter((m) => m.unread);
  const recent = unread.length > 0 ? unread.slice(0, 5) : state.messages.slice(0, 3);
  const lines = [
    '[In-Universe Inbox & External Dispatches]',
    unread.length > 0
      ? `【当前有 ${unread.length} 条未读世界内来讯，可在剧情中自然提及或触发反应】`
      : '【近期世界内已读通讯记录】',
  ];
  for (const m of recent) {
    const ch = INWORLD_CHANNEL_META[m.channel] || INWORLD_CHANNEL_META.sms;
    lines.push(`- ${ch.emoji}[${ch.label}] 来自「${m.sender}」${m.timestampLabel ? ` (${m.timestampLabel})` : ''}：${m.body}`);
  }
  return lines.join('\n');
};

type InWorldStorageMap = Record<string, TavernInWorldMessagesState>;

const readAllInWorld = (): InWorldStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_INWORLD_MSGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernInWorldMessages = (cardId: string): TavernInWorldMessagesState => {
  const all = readAllInWorld();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultInWorldMessagesState();
  return {
    ...createDefaultInWorldMessagesState(),
    ...saved,
    messages: Array.isArray(saved.messages) ? saved.messages : [],
  };
};

export const saveTavernInWorldMessages = (cardId: string, state: TavernInWorldMessagesState): TavernInWorldMessagesState => {
  const next: TavernInWorldMessagesState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllInWorld();
    all[cardId] = next;
    localStorage.setItem(TAVERN_INWORLD_MSGS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
