import { emitTavernSyncMutation } from './tavernSyncEvents';

export const TAVERN_QUICK_REPLIES_STORAGE_KEY = 'ycy_tavern_quick_replies_v1';
export const MAX_QUICK_REPLY_SETS = 12;
export const MAX_QUICK_REPLIES_PER_SET = 30;

export interface TavernQuickReplySubItem {
  id: string;
  label: string;
  message: string;
  title?: string;
  preventAutoExecute?: boolean;
}

export interface TavernQuickReplyItem {
  id: string;
  label: string;
  message: string;
  title?: string;
  /** true 时仅填入输入框不自动发送（对齐 SillyTavern preventAutoExecute） */
  preventAutoExecute?: boolean;
  isHidden?: boolean;
  /** ST 1.19 `QuickReply.js: contextList` 二级嵌套子菜单项（最多 16 条） */
  children?: TavernQuickReplySubItem[];
  /** ST 1.19 Quick Reply 自动生命周期钩子（支持隐形后台自动跑 STscript） */
  executeOnStartup?: boolean;
  executeOnUser?: boolean;
  executeOnAi?: boolean;
  executeOnChatChange?: boolean;
  /** ST 1.19 `QuickReply.js: executeOnNewChat`：重开全新对话时自动执行一次 */
  executeOnNewChat?: boolean;
  /** ST 1.19 世界书 automationId 联动标识（与世界书条目 automationId 匹配时自动执行） */
  automationId?: string;
}

export type TavernQuickReplyLifecycleTrigger = 'startup' | 'user' | 'ai' | 'chat_change' | 'new_chat';

export interface TavernQuickReplySet {
  id: string;
  name: string;
  enabled: boolean;
  boundCardIds?: string[];
  items: TavernQuickReplyItem[];
  updatedAt: number;
}

const createId = (prefix: string): string => {
  const suffix = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}_${suffix}`;
};

const normalizeQuickReplySubItems = (raw: unknown): TavernQuickReplySubItem[] | undefined => {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: TavernQuickReplySubItem[] = [];
  raw.slice(0, 16).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const obj = entry as Record<string, unknown>;
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 40) : '';
    const message = typeof obj.message === 'string' ? obj.message.trim().slice(0, 4_000) : '';
    if (!label || !message) return;
    const id = typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(obj.id.trim())
      ? obj.id.trim()
      : `qrsub_${idx}_${label.slice(0, 6).replace(/[^a-zA-Z0-9]/g, '') || idx}`;
    out.push({
      id,
      label,
      message,
      ...(typeof obj.title === 'string' && obj.title.trim() ? { title: obj.title.trim().slice(0, 120) } : {}),
      ...(obj.preventAutoExecute === true ? { preventAutoExecute: true } : {}),
    });
  });
  return out.length > 0 ? out : undefined;
};

export const normalizeQuickReplyItem = (value: unknown, index = 0): TavernQuickReplyItem | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 40) : '';
  const message = typeof raw.message === 'string' ? raw.message.trim().slice(0, 4_000) : '';
  const children = normalizeQuickReplySubItems(raw.children ?? raw.contextList);
  if (!label || (!message && (!children || children.length === 0))) return null;
  const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.id.trim())
    ? raw.id.trim()
    : `qr_${index}_${label.slice(0, 8).replace(/[^a-zA-Z0-9]/g, '') || index}`;
  const automationIdRaw = typeof raw.automationId === 'string'
    ? raw.automationId.trim()
    : (typeof raw.automation_id === 'string' ? raw.automation_id.trim() : '');
  return {
    id,
    label,
    message,
    ...(typeof raw.title === 'string' && raw.title.trim() ? { title: raw.title.trim().slice(0, 120) } : {}),
    ...(raw.preventAutoExecute === true ? { preventAutoExecute: true } : {}),
    ...(raw.isHidden === true || raw.invisible === true ? { isHidden: true } : {}),
    ...(children ? { children } : {}),
    ...(raw.executeOnStartup === true ? { executeOnStartup: true } : {}),
    ...(raw.executeOnUser === true ? { executeOnUser: true } : {}),
    ...(raw.executeOnAi === true ? { executeOnAi: true } : {}),
    ...(raw.executeOnChatChange === true ? { executeOnChatChange: true } : {}),
    ...(raw.executeOnNewChat === true ? { executeOnNewChat: true } : {}),
    ...(automationIdRaw ? { automationId: automationIdRaw.slice(0, 80) } : {}),
  };
};

export const normalizeQuickReplySet = (value: unknown, index = 0): TavernQuickReplySet | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const rawList = Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.qrList) ? raw.qrList : []);
  const items: TavernQuickReplyItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawList.length && items.length < MAX_QUICK_REPLIES_PER_SET; i += 1) {
    const item = normalizeQuickReplyItem(rawList[i], i);
    if (!item) continue;
    let id = item.id;
    let n = 2;
    while (seen.has(id)) id = `${item.id}_${n++}`;
    seen.add(id);
    items.push(id === item.id ? item : { ...item, id });
  }
  const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.id.trim())
    ? raw.id.trim()
    : createId(`qrset_${index}`);
  const boundCardIds = Array.isArray(raw.boundCardIds)
    ? [...new Set(raw.boundCardIds.filter((s): s is string => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(s.trim())).map((s) => s.trim()))].slice(0, 50)
    : undefined;
  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 60) : `快捷回复集 ${index + 1}`,
    enabled: raw.enabled !== false,
    ...(boundCardIds && boundCardIds.length > 0 ? { boundCardIds } : {}),
    items,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Math.round(Number(raw.updatedAt)) : Date.now(),
  };
};

export const importSillyTavernQuickReplyJson = (value: unknown): TavernQuickReplySet[] => {
  if (!value || typeof value !== 'object') return [];
  const list = Array.isArray(value) ? value : [value];
  const out: TavernQuickReplySet[] = [];
  for (let i = 0; i < list.length && out.length < MAX_QUICK_REPLY_SETS; i += 1) {
    const set = normalizeQuickReplySet(list[i], i);
    if (set && set.items.length > 0) {
      out.push({ ...set, id: createId('qrset'), updatedAt: Date.now() });
    }
  }
  return out;
};

export const loadTavernQuickReplySets = (): TavernQuickReplySet[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(TAVERN_QUICK_REPLIES_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .slice(0, MAX_QUICK_REPLY_SETS)
      .map((item, i) => normalizeQuickReplySet(item, i))
      .filter((item): item is TavernQuickReplySet => Boolean(item));
  } catch {
    return [];
  }
};

export const saveTavernQuickReplySets = (sets: TavernQuickReplySet[]): boolean => {
  if (typeof localStorage === 'undefined') return true;
  try {
    const normalized = sets
      .slice(0, MAX_QUICK_REPLY_SETS)
      .map((item, i) => normalizeQuickReplySet(item, i))
      .filter((item): item is TavernQuickReplySet => Boolean(item));
    localStorage.setItem(TAVERN_QUICK_REPLIES_STORAGE_KEY, JSON.stringify(normalized));
    emitTavernSyncMutation('presets', 'all', 'upsert');
    return true;
  } catch {
    return false;
  }
};

export const getActiveQuickRepliesForCard = (sets: TavernQuickReplySet[], cardId?: string): TavernQuickReplyItem[] => {
  const out: TavernQuickReplyItem[] = [];
  for (const set of sets) {
    if (!set.enabled) continue;
    if (cardId && set.boundCardIds && set.boundCardIds.length > 0 && !set.boundCardIds.includes(cardId)) continue;
    for (const item of set.items) {
      if (!item.isHidden) out.push(item);
    }
  }
  return out.slice(0, 40);
};

/** 收集匹配指定生命周期钩子（startup/user/ai/chat_change）的自动触发快捷脚本（含隐形脚本） */
export const getAutoQuickRepliesForTrigger = (
  sets: TavernQuickReplySet[],
  cardId: string | undefined,
  trigger: TavernQuickReplyLifecycleTrigger,
): TavernQuickReplyItem[] => {
  const out: TavernQuickReplyItem[] = [];
  for (const set of sets) {
    if (!set.enabled) continue;
    if (cardId && set.boundCardIds && set.boundCardIds.length > 0 && !set.boundCardIds.includes(cardId)) continue;
    for (const item of set.items) {
      const matched = (
        (trigger === 'startup' && item.executeOnStartup)
        || (trigger === 'user' && item.executeOnUser)
        || (trigger === 'ai' && item.executeOnAi)
        || (trigger === 'chat_change' && item.executeOnChatChange)
        || (trigger === 'new_chat' && item.executeOnNewChat)
      );
      if (matched && item.message.trim()) out.push(item);
    }
  }
  return out.slice(0, 8);
};

/** ST 1.19 世界书 `automationId` 联动：查找匹配激活世界书条目 automationId 的快捷回复脚本 */
export const getQuickRepliesByAutomationIds = (
  sets: TavernQuickReplySet[],
  cardId: string | undefined,
  automationIds: readonly string[],
): TavernQuickReplyItem[] => {
  const wanted = new Set(automationIds.map((s) => s.trim()).filter(Boolean));
  if (wanted.size === 0) return [];
  const out: TavernQuickReplyItem[] = [];
  const seen = new Set<string>();
  for (const set of sets) {
    if (!set.enabled) continue;
    if (cardId && set.boundCardIds && set.boundCardIds.length > 0 && !set.boundCardIds.includes(cardId)) continue;
    for (const item of set.items) {
      if (!item.message.trim() || seen.has(item.id)) continue;
      if (
        (item.automationId && wanted.has(item.automationId))
        || wanted.has(item.id)
        || wanted.has(item.label)
      ) {
        seen.add(item.id);
        out.push(item);
      }
    }
  }
  return out.slice(0, 8);
};

/**
 * ST 1.19 `extensions/quick-reply` 标准 v2 JSON 导出：可无损导入 SillyTavern 与本应用。
 */
export const exportSillyTavernQuickReplyJson = (set: TavernQuickReplySet): string => JSON.stringify({
  version: 2,
  name: set.name,
  disableSend: false,
  placeBeforeInput: false,
  injectInput: false,
  qrList: set.items.map((item, idx) => ({
    id: idx + 1,
    label: item.label,
    title: item.title || '',
    message: item.message,
    isHidden: Boolean(item.isHidden),
    executeOnStartup: Boolean(item.executeOnStartup),
    executeOnUser: Boolean(item.executeOnUser),
    executeOnAi: Boolean(item.executeOnAi),
    executeOnChatChange: Boolean(item.executeOnChatChange),
    executeOnNewChat: Boolean(item.executeOnNewChat),
    automationId: item.automationId || '',
    preventAutoExecute: Boolean(item.preventAutoExecute),
    ...(item.children && item.children.length > 0 ? { contextList: item.children } : {}),
  })),
}, null, 2);
