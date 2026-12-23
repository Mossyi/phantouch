import { emitTavernSyncMutation, isSuppressingSyncEcho } from './tavernSyncEvents';
import { readParsedLargeTavernValue, writeLargeTavernValue } from './tavernLargeStorage';
import { isTavernExtensionSubsystemPaused } from './tavernExtensionMaster';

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

export interface TavernQuickReplyContextRef {
  set: string;
  isChained?: boolean;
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
  /** ST 1.19/1.20 原生 `contextList: [{ set, isChained }]` 级联 Quick Reply 组引用 */
  contextSets?: TavernQuickReplyContextRef[];
  /** ST 1.19 Quick Reply 自动生命周期钩子（支持隐形后台自动跑 STscript） */
  executeOnStartup?: boolean;
  executeOnUser?: boolean;
  executeOnAi?: boolean;
  executeOnChatChange?: boolean;
  /** ST 1.19 `QuickReply.js: executeOnNewChat`：重开全新对话时自动执行一次 */
  executeOnNewChat?: boolean;
  /** ST 1.19 `QuickReply.js: executeOnGroupMemberDraft`：群聊成员草拟发言前触发 */
  executeOnGroupMemberDraft?: boolean;
  /** ST staging：正式发起模型生成前自动执行一次 */
  executeBeforeGeneration?: boolean;
  /** 按钮自定义配色 */
  color?: 'amber' | 'pink' | 'violet' | 'sky' | 'emerald' | 'rose';
  /** ST 1.19 世界书 automationId 联动标识（与世界书条目 automationId 匹配时自动执行） */
  automationId?: string;
}

export type TavernQuickReplyLifecycleTrigger = 'startup' | 'user' | 'ai' | 'before_gen' | 'chat_change' | 'new_chat' | 'group_member_draft';

export interface TavernQuickReplySet {
  id: string;
  name: string;
  enabled: boolean;
  boundCardIds?: string[];
  /** Wave 46: ST 会话分支级绑定（如 `${cardId}_${sessionId}`），仅在绑定分支生效 */
  boundSessionKeys?: string[];
  /** ST 1.19 `QuickReplySet.js`: 整组仅填入输入框不自动发送 */
  disableSend?: boolean;
  /** ST 1.19 `QuickReplySet.js`: 点击时将当前输入框草稿合并进快捷回复文本 */
  injectInput?: boolean;
  /** ST 1.19 `QuickReplySet.js`: 与 injectInput / disableSend 配合，为 true 时将快捷回复放在现有草稿前面 */
  placeBeforeInput?: boolean;
  items: TavernQuickReplyItem[];
  updatedAt: number;
}

export interface ResolvedTavernQuickReply extends TavernQuickReplyItem {
  setDisableSend?: boolean;
  setInjectInput?: boolean;
  setPlaceBeforeInput?: boolean;
}

export interface QuickReplyClickResolution {
  text: string;
  shouldSend: boolean;
}

/**
 * ST 1.19 `QuickReplySet.js` 点击行为解析：
 * 结合集合级 `disableSend` / `injectInput` / `placeBeforeInput` 与按钮级 `preventAutoExecute`，
 * 计算最终文本以及是否立即发送。
 */
export const resolveQuickReplyClick = (
  item: Pick<ResolvedTavernQuickReply, 'message' | 'preventAutoExecute' | 'setDisableSend' | 'setInjectInput' | 'setPlaceBeforeInput'>,
  currentInput = '',
): QuickReplyClickResolution => {
  const qrText = (item.message || '').trim();
  const draft = (currentInput || '').trim();
  if (!qrText) return { text: draft, shouldSend: false };
  let text = qrText;
  if (draft && (item.setInjectInput || item.setDisableSend)) {
    text = item.setPlaceBeforeInput ? `${qrText} ${draft}` : `${draft} ${qrText}`;
  }
  const shouldSend = !(item.preventAutoExecute === true || item.setDisableSend === true);
  return { text, shouldSend };
};

const createId = (prefix: string): string => {
  const suffix = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}_${suffix}`;
};

const normalizeQuickReplySubItems = (raw: unknown): TavernQuickReplySubItem[] | undefined => {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: TavernQuickReplySubItem[] = [];
  const seen = new Set<string>();
  raw.slice(0, 16).forEach((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const obj = entry as Record<string, unknown>;
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 40) : '';
    const message = typeof obj.message === 'string' ? obj.message.trim().slice(0, 4_000) : '';
    if (!label || !message) return;
    const baseId = typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(obj.id.trim())
      ? obj.id.trim()
      : createId('qrsub');
    let id = baseId;
    let n = 2;
    while (seen.has(id)) id = `${baseId.slice(0, 70)}_${n++}`;
    seen.add(id);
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

const normalizeQuickReplyContextSets = (raw: unknown): TavernQuickReplyContextRef[] | undefined => {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: TavernQuickReplyContextRef[] = [];
  const seen = new Set<string>();
  raw.slice(0, 16).forEach((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const obj = entry as Record<string, unknown>;
    const setName = typeof obj.set === 'string' ? obj.set.trim().slice(0, 80) : '';
    if (!setName || seen.has(setName)) return;
    seen.add(setName);
    out.push({
      set: setName,
      ...(obj.isChained === true ? { isChained: true } : {}),
    });
  });
  return out.length > 0 ? out : undefined;
};

export const normalizeQuickReplyItem = (value: unknown, _index = 0): TavernQuickReplyItem | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 40) : '';
  const message = typeof raw.message === 'string' ? raw.message.trim().slice(0, 4_000) : '';
  const children = normalizeQuickReplySubItems(raw.children ?? raw.contextList);
  const contextSets = normalizeQuickReplyContextSets(raw.contextSets ?? raw.contextList);
  if (!label || (!message && (!children || children.length === 0) && (!contextSets || contextSets.length === 0))) return null;
  const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.id.trim())
    ? raw.id.trim()
    : createId('qr');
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
    ...(contextSets ? { contextSets } : {}),
    ...(raw.executeOnStartup === true ? { executeOnStartup: true } : {}),
    ...(raw.executeOnUser === true ? { executeOnUser: true } : {}),
    ...(raw.executeOnAi === true ? { executeOnAi: true } : {}),
    ...(raw.executeBeforeGeneration === true ? { executeBeforeGeneration: true } : {}),
    ...(typeof raw.color === 'string' && ['amber', 'pink', 'violet', 'sky', 'emerald', 'rose'].includes(raw.color) ? { color: raw.color as TavernQuickReplyItem['color'] } : {}),
    ...(raw.executeOnChatChange === true ? { executeOnChatChange: true } : {}),
    ...(raw.executeOnNewChat === true ? { executeOnNewChat: true } : {}),
    ...(raw.executeOnGroupMemberDraft === true ? { executeOnGroupMemberDraft: true } : {}),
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
    while (seen.has(id)) id = `${item.id.slice(0, 70)}_${n++}`;
    seen.add(id);
    items.push(id === item.id ? item : { ...item, id });
  }
  const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.id.trim())
    ? raw.id.trim()
    : createId(`qrset_${index}`);
  const boundCardIds = Array.isArray(raw.boundCardIds)
    ? [...new Set(raw.boundCardIds.filter((s): s is string => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(s.trim())).map((s) => s.trim()))].slice(0, 50)
    : undefined;
  const boundSessionKeys = Array.isArray(raw.boundSessionKeys)
    ? [...new Set(raw.boundSessionKeys.filter((s): s is string => typeof s === 'string' && Boolean(s.trim())).map((s) => s.trim().slice(0, 160)))].slice(0, 24)
    : undefined;
  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 60) : `快捷回复集 ${index + 1}`,
    enabled: raw.enabled !== false,
    ...(boundCardIds && boundCardIds.length > 0 ? { boundCardIds } : {}),
    ...(boundSessionKeys && boundSessionKeys.length > 0 ? { boundSessionKeys } : {}),
    ...(raw.disableSend === true || raw.nosend === true ? { disableSend: true } : {}),
    ...(raw.injectInput === true ? { injectInput: true } : {}),
    ...(raw.placeBeforeInput === true || raw.before === true ? { placeBeforeInput: true } : {}),
    items,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Math.round(Number(raw.updatedAt)) : Date.now(),
  };
};

const deduplicateQuickReplySets = (rawSets: unknown[]): TavernQuickReplySet[] => {
  const seen = new Set<string>();
  const out: TavernQuickReplySet[] = [];
  rawSets.slice(0, MAX_QUICK_REPLY_SETS).forEach((item, i) => {
    const set = normalizeQuickReplySet(item, i);
    if (!set) return;
    let id = set.id;
    let n = 2;
    while (seen.has(id)) id = `${set.id.slice(0, 70)}_${n++}`;
    seen.add(id);
    out.push(id === set.id ? set : { ...set, id });
  });
  return out;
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

export const loadTavernQuickReplySets = (): TavernQuickReplySet[] =>
  readParsedLargeTavernValue(TAVERN_QUICK_REPLIES_STORAGE_KEY, (raw) => {
    try {
      const parsed = JSON.parse(raw || '[]');
      if (!Array.isArray(parsed)) return [];
      return deduplicateQuickReplySets(parsed);
    } catch {
      return [];
    }
  });

export const saveTavernQuickReplySets = (sets: TavernQuickReplySet[]): boolean => {
  if (typeof localStorage === 'undefined' && typeof indexedDB === 'undefined') return true;
  try {
    const syncOrigin = isSuppressingSyncEcho() ? 'remote' : 'local';
    const normalized = deduplicateQuickReplySets(sets);
    const res = writeLargeTavernValue(TAVERN_QUICK_REPLIES_STORAGE_KEY, JSON.stringify(normalized));
    const accepted = res.persisted || res.offloadedToIdb;
    if (res.persisted) {
      emitTavernSyncMutation('presets', 'all', 'upsert', syncOrigin);
    } else {
      void res.completion.then(({ persisted: asyncPersisted }) => {
        if (asyncPersisted) emitTavernSyncMutation('presets', 'all', 'upsert', syncOrigin);
      });
    }
    return accepted;
  } catch {
    return false;
  }
};

export const isQuickReplySetActiveForContext = (
  set: TavernQuickReplySet,
  cardId?: string,
  sessionKey?: string,
): boolean => {
  if (!set.enabled) return false;
  if (set.boundSessionKeys && set.boundSessionKeys.length > 0) {
    if (!sessionKey || !set.boundSessionKeys.includes(sessionKey)) return false;
  }
  if (set.boundCardIds && set.boundCardIds.length > 0) {
    if (!cardId || !set.boundCardIds.includes(cardId)) return false;
  }
  return true;
};

/** Wave 46: ST `/qr-chat-set-on` & `/qr-chat-set-off` 绑定或解绑会话分支级 QR 集合 */
export const toggleChatScopedQuickReplySet = (
  sets: readonly TavernQuickReplySet[],
  setNameQuery: string,
  sessionKey: string,
  enable: boolean,
): { sets: TavernQuickReplySet[]; matchedName: string | null } => {
  const q = String(setNameQuery || '').trim().toLowerCase();
  const cleanSession = String(sessionKey || '').trim().slice(0, 160);
  if (!q || !cleanSession) return { sets: [...sets], matchedName: null };
  let matchedName: string | null = null;
  const nextSets = sets.map((s) => {
    if (matchedName) return s;
    const lower = s.name.trim().toLowerCase();
    if (lower !== q && !lower.includes(q)) return s;
    matchedName = s.name;
    const hadSessionBindings = Array.isArray(s.boundSessionKeys) && s.boundSessionKeys.length > 0;
    const existing = new Set(s.boundSessionKeys || []);
    if (enable) existing.add(cleanSession);
    else existing.delete(cleanSession);
    const nextKeys = [...existing].slice(0, 24);
    const nextEnabled = enable
      ? true
      : (hadSessionBindings && nextKeys.length === 0 ? false : s.enabled);
    return {
      ...s,
      enabled: nextEnabled,
      boundSessionKeys: nextKeys.length > 0 ? nextKeys : undefined,
      updatedAt: Date.now(),
    };
  });
  return { sets: nextSets, matchedName };
};

export const getActiveQuickRepliesForCard = (
  sets: TavernQuickReplySet[],
  cardId?: string,
  sessionKey?: string,
): ResolvedTavernQuickReply[] => {
  const out: ResolvedTavernQuickReply[] = [];
  for (const set of sets) {
    if (!isQuickReplySetActiveForContext(set, cardId, sessionKey)) continue;
    for (const item of set.items) {
      if (!item.isHidden) {
        out.push({
          ...item,
          ...(set.disableSend ? { setDisableSend: true } : {}),
          ...(set.injectInput ? { setInjectInput: true } : {}),
          ...(set.placeBeforeInput ? { setPlaceBeforeInput: true } : {}),
        });
      }
    }
  }
  return out.slice(0, 40);
};

/** 收集匹配指定生命周期钩子（startup/user/ai/chat_change/new_chat/group_member_draft）的自动触发快捷脚本（含隐形脚本） */
export const getAutoQuickRepliesForTrigger = (
  sets: TavernQuickReplySet[],
  cardId: string | undefined,
  trigger: TavernQuickReplyLifecycleTrigger,
  sessionKey?: string,
): TavernQuickReplyItem[] => {
  if (isTavernExtensionSubsystemPaused('quick_replies')) return [];
  const out: TavernQuickReplyItem[] = [];
  for (const set of sets) {
    if (!isQuickReplySetActiveForContext(set, cardId, sessionKey)) continue;
    for (const item of set.items) {
      const matched = (
        (trigger === 'startup' && item.executeOnStartup)
        || (trigger === 'user' && item.executeOnUser)
        || (trigger === 'ai' && item.executeOnAi)
        || (trigger === 'before_gen' && item.executeBeforeGeneration)
        || (trigger === 'chat_change' && item.executeOnChatChange)
        || (trigger === 'new_chat' && item.executeOnNewChat)
        || (trigger === 'group_member_draft' && item.executeOnGroupMemberDraft)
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
  sessionKey?: string,
): TavernQuickReplyItem[] => {
  if (isTavernExtensionSubsystemPaused('quick_replies')) return [];
  const wanted = new Set(automationIds.map((s) => s.trim()).filter(Boolean));
  if (wanted.size === 0) return [];
  const out: TavernQuickReplyItem[] = [];
  const seen = new Set<string>();
  for (const set of sets) {
    if (!isQuickReplySetActiveForContext(set, cardId, sessionKey)) continue;
    for (const item of set.items) {
      const dedupKey = `${set.id}::${item.id}`;
      if (!item.message.trim() || seen.has(dedupKey)) continue;
      if (
        (item.automationId && wanted.has(item.automationId))
        || wanted.has(item.id)
        || wanted.has(item.label)
      ) {
        seen.add(dedupKey);
        out.push(item);
      }
    }
  }
  return out.slice(0, 8);
};

/**
 * STscript `/run <目标>` 与 `/:<标签>` 解析器：
 * 支持 `集合名.按钮标签` 或单独 `按钮标签`（含 `isHidden: true` 后台隐藏子脚本）。
 */
export const findQuickReplyByTarget = (
  sets: readonly TavernQuickReplySet[],
  target: string,
  cardId?: string,
): { set: TavernQuickReplySet; item: TavernQuickReplyItem } | null => {
  const clean = String(target || '').trim();
  if (!clean) return null;
  const dotIdx = clean.indexOf('.');
  const wantedSetName = dotIdx > 0 ? clean.slice(0, dotIdx).trim().toLowerCase() : '';
  const wantedLabel = (dotIdx > 0 ? clean.slice(dotIdx + 1) : clean).trim().toLowerCase();
  if (!wantedLabel) return null;

  const eligibleSets = sets.filter((s) => {
    if (wantedSetName && s.name.trim().toLowerCase() !== wantedSetName) return false;
    if (!wantedSetName && !s.enabled) return false;
    if (s.boundCardIds && s.boundCardIds.length > 0 && cardId && !s.boundCardIds.includes(cardId)) return false;
    return true;
  });

  for (const set of eligibleSets) {
    const exact = set.items.find((it) => it.label.trim().toLowerCase() === wantedLabel);
    if (exact) return { set, item: exact };
  }
  for (const set of eligibleSets) {
    const partial = set.items.find((it) => it.label.trim().toLowerCase().includes(wantedLabel));
    if (partial) return { set, item: partial };
  }
  return null;
};

/**
 * STscript `/qr-create` 动态创建或更新快捷回复按钮（若目标集合不存在则自动创建）。
 */
export const createQuickReplyProgrammatically = (
  sets: readonly TavernQuickReplySet[],
  params: { setName?: string; label: string; message: string; cardId?: string },
): { sets: TavernQuickReplySet[]; setName: string; updated: boolean } => {
  const label = String(params.label || '').trim().slice(0, 40);
  const message = String(params.message || '').trim().slice(0, 4_000);
  const targetSetName = String(params.setName || '').trim().slice(0, 50) || '脚本快捷集';
  if (!label || !message) {
    return { sets: [...sets], setName: targetSetName, updated: false };
  }
  const nextSets = sets.map((s) => ({ ...s, items: [...s.items] }));
  let idx = nextSets.findIndex((s) => s.name.trim().toLowerCase() === targetSetName.toLowerCase());
  if (idx < 0) {
    if (nextSets.length >= MAX_QUICK_REPLY_SETS) {
      idx = nextSets.length - 1;
    } else {
      nextSets.push({
        id: createId('qrset'),
        name: targetSetName,
        enabled: true,
        ...(params.cardId ? { boundCardIds: [params.cardId] } : {}),
        items: [],
        updatedAt: Date.now(),
      });
      idx = nextSets.length - 1;
    }
  }
  const set = nextSets[idx];
  const existingIdx = set.items.findIndex((it) => it.label.trim().toLowerCase() === label.toLowerCase());
  if (existingIdx >= 0) {
    set.items[existingIdx] = { ...set.items[existingIdx], label, message };
    set.updatedAt = Date.now();
    return { sets: nextSets, setName: set.name, updated: true };
  }
  if (set.items.length < MAX_QUICK_REPLIES_PER_SET) {
    set.items.push({ id: createId('qr'), label, message });
    set.updatedAt = Date.now();
  }
  return { sets: nextSets, setName: set.name, updated: false };
};

/**
 * ST 1.19 `extensions/quick-reply` 标准 v2 JSON 导出：可无损导入 SillyTavern 与本应用。
 */
export interface ResolvedTavernQuickReplySubItem extends TavernQuickReplySubItem {
  /** 来自 ST `contextList` 级联引用集时标注所属集名与链式执行标志 */
  fromContextSet?: string;
  isChained?: boolean;
}

const looksLikeQrSlashScript = (text: string): boolean => /^\s*\/[a-z][a-z0-9_-]*(?:\s|$|\|)/i.test(text);

/**
 * Wave 63: 安全拼接 `isChained` 链式 Quick Reply：
 * - 父子均为 STscript 斜杠命令 → `parent | sub`
 * - 父为斜杠命令、子为普通文本 → `parent | /send sub`
 * - 父为普通文本、子为斜杠命令 → `/send parent | sub`
 * - 父子均为普通文本 → `parent\nsub`（避免输出字面 ` | ` 破坏剧情）
 */
export const composeChainedQuickReplyMessage = (
  parentMessage: string,
  subMessage: string,
  isChained?: boolean,
): string => {
  const sub = String(subMessage || '').trim();
  const parent = String(parentMessage || '').trim();
  if (!isChained || !parent) return sub;
  if (!sub) return parent;
  const parentIsSlash = looksLikeQrSlashScript(parent);
  const subIsSlash = looksLikeQrSlashScript(sub);
  if (parentIsSlash && subIsSlash) return `${parent} | ${sub}`;
  if (parentIsSlash && !subIsSlash) return `${parent} | /send ${sub}`;
  if (!parentIsSlash && subIsSlash) return `/send ${parent} | ${sub}`;
  return `${parent}\n${sub}`;
};

/**
 * Wave 62: 解析单个 Quick Reply 按钮的全部二级子菜单项（合并内联 `children` 与 ST 原生 `contextSets: [{ set, isChained }]` 引用集），
 * 内置防循环引用保护，确保导入的 ST 级联快捷回复在聊天栏完整弹出与链式执行。
 */
export const resolveQuickReplyContextSubItems = (
  item: TavernQuickReplyItem,
  allSets: readonly TavernQuickReplySet[],
  maxItems = 32,
): ResolvedTavernQuickReplySubItem[] => {
  const out: ResolvedTavernQuickReplySubItem[] = [];
  const seenIds = new Set<string>();
  for (const child of item.children || []) {
    if (!child?.label || !child?.message) continue;
    if (seenIds.has(child.id)) continue;
    seenIds.add(child.id);
    out.push({ ...child });
    if (out.length >= maxItems) return out;
  }
  if (!item.contextSets || item.contextSets.length === 0 || !Array.isArray(allSets) || allSets.length === 0) {
    return out;
  }
  const visitedSetNames = new Set<string>();
  for (const ref of item.contextSets) {
    const targetName = (ref.set || '').trim().toLowerCase();
    if (!targetName || visitedSetNames.has(targetName)) continue;
    visitedSetNames.add(targetName);
    const matchedSet = allSets.find((s) => s.name.trim().toLowerCase() === targetName);
    if (!matchedSet) continue;
    for (const sub of matchedSet.items) {
      if (!sub || sub.isHidden || !sub.label || !sub.message) continue;
      if (sub.id === item.id) continue;
      const syntheticId = `${matchedSet.id}::${sub.id}`;
      if (seenIds.has(syntheticId)) continue;
      seenIds.add(syntheticId);
      out.push({
        id: syntheticId,
        label: sub.label,
        message: sub.message,
        title: sub.title,
        preventAutoExecute: sub.preventAutoExecute || matchedSet.disableSend,
        fromContextSet: matchedSet.name,
        ...(ref.isChained ? { isChained: true } : {}),
      });
      if (out.length >= maxItems) return out;
    }
  }
  return out;
};

export const exportSillyTavernQuickReplyJson = (set: TavernQuickReplySet): string => JSON.stringify({
  version: 2,
  name: set.name,
  disableSend: Boolean(set.disableSend),
  nosend: Boolean(set.disableSend),
  placeBeforeInput: Boolean(set.placeBeforeInput),
  before: Boolean(set.placeBeforeInput),
  injectInput: Boolean(set.injectInput),
  qrList: set.items.map((item, idx) => ({
    id: idx + 1,
    label: item.label,
    title: item.title || '',
    message: item.message,
    isHidden: Boolean(item.isHidden),
    executeOnStartup: Boolean(item.executeOnStartup),
    executeOnUser: Boolean(item.executeOnUser),
    executeOnAi: Boolean(item.executeOnAi),
    executeBeforeGeneration: Boolean(item.executeBeforeGeneration),
    executeOnChatChange: Boolean(item.executeOnChatChange),
    executeOnNewChat: Boolean(item.executeOnNewChat),
    executeOnGroupMemberDraft: Boolean(item.executeOnGroupMemberDraft),
    automationId: item.automationId || '',
    preventAutoExecute: Boolean(item.preventAutoExecute),
    ...(item.contextSets && item.contextSets.length > 0
      ? { contextList: item.contextSets.map((ref) => ({ set: ref.set, isChained: Boolean(ref.isChained) })) }
      : item.children && item.children.length > 0
        ? { contextList: item.children }
        : {}),
  })),
}, null, 2);

// ============================================================
// Quick Replies 官方开箱套装（零脚本门槛一键安装）
// ============================================================

export interface QuickReplyStarterPack {
  id: string;
  name: string;
  description: string;
  items: Array<{ label: string; title: string; message: string; preventAutoExecute?: boolean }>;
}

export const BUILT_IN_QR_STARTER_PACKS: readonly QuickReplyStarterPack[] = [
  {
    id: 'qr_pack_rpg_story',
    name: '🎲 跑团与场景套件',
    description: '掷骰判定、AI 状态同步、时间轴导航与随机天气抽取',
    items: [
      { label: '🎲 检定 1d20', title: '投掷 20 面骰', message: '/roll 1d20' },
      { label: '🧭 同步状态', title: '让 AI 更新当前场景状态追踪卡', message: '/tracker auto' },
      { label: '📜 时间轴', title: '打开长对话楼层时间轴', message: '/timeline' },
      { label: '🌦️ 随机天气', title: '随机抽取环境氛围并弹出', message: '/random 细雨蒙蒙,薄雾微凉,晴朗微风,暮色降临,雪花轻落' },
    ],
  },
  {
    id: 'qr_pack_writing',
    name: '✍️ 写作与排版套件',
    description: '一键续写、气泡/文档/单消息排版切换、字数统计与宏速查',
    items: [
      { label: '✨ 续写', title: '无缝续写最后一条回复', message: '/continue' },
      { label: '📖 文档版', title: '切换为小说文档阅读排版', message: '/flat' },
      { label: '🎯 单消息聚焦', title: '仅专注最新一条回复', message: '/single' },
      { label: '💬 气泡版', title: '切回默认气泡排版', message: '/bubble' },
      { label: '📊 字数统计', title: '统计当前对话字数与词数', message: '/wordcount' },
    ],
  },
  {
    id: 'qr_pack_stage',
    name: '🎭 舞台与诊断套件',
    description: '查询可用立绘表情、角色档案、上下文截断线与宏列表',
    items: [
      { label: '😊 可用表情', title: '列出当前角色全部立绘表情', message: '/expression-list' },
      { label: '✂️ 截断红线', title: '查看当前上下文窗口剩余容量与截断位置', message: '/context-cutoff' },
      { label: '🪪 角色名片', title: '查看当前角色卡摘要', message: '/char-info' },
      { label: '🧪 宏速查', title: '列出常用 ST 内置宏', message: '/macros' },
    ],
  },
];

export const installBuiltInQuickReplyPack = (
  sets: readonly TavernQuickReplySet[],
  packId: string,
): { sets: TavernQuickReplySet[]; installed: boolean; packName: string; reason?: 'not-found' | 'duplicate' | 'limit' } => {
  const pack = BUILT_IN_QR_STARTER_PACKS.find((p) => p.id === packId);
  if (!pack) return { sets: [...sets], installed: false, packName: '', reason: 'not-found' };
  const exists = sets.some((s) => s.name.trim() === pack.name.trim());
  if (exists) {
    return { sets: [...sets], installed: false, packName: pack.name, reason: 'duplicate' };
  }
  if (sets.length >= MAX_QUICK_REPLY_SETS) {
    return { sets: [...sets], installed: false, packName: pack.name, reason: 'limit' };
  }
  const newSet: TavernQuickReplySet = {
    id: createId('qrset'),
    name: pack.name,
    enabled: true,
    items: pack.items.map((item) => ({
      id: createId('qr'),
      label: item.label,
      title: item.title,
      message: item.message,
      ...(item.preventAutoExecute ? { preventAutoExecute: true } : {}),
    })),
    updatedAt: Date.now(),
  };
  return {
    sets: [...sets, newSet],
    installed: true,
    packName: pack.name,
  };
};

/**
 * Wave 48 (ST `extensions/quick-reply`): 在快捷回复集内前移/后移单个按钮顺序。
 */
export const moveQuickReplyItem = (
  sets: readonly TavernQuickReplySet[],
  setId: string,
  itemId: string,
  direction: 'up' | 'down',
): { sets: TavernQuickReplySet[]; moved: boolean } => {
  let moved = false;
  const nextSets = sets.map((set) => {
    if (set.id !== setId) return set;
    const idx = set.items.findIndex((item) => item.id === itemId);
    if (idx < 0) return set;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= set.items.length) return set;
    const nextItems = [...set.items];
    const [picked] = nextItems.splice(idx, 1);
    nextItems.splice(targetIdx, 0, picked);
    moved = true;
    return {
      ...set,
      items: nextItems,
      updatedAt: Date.now(),
    };
  });
  return { sets: nextSets, moved };
};

/**
 * Wave 48 (ST `extensions/quick-reply`): 一键克隆整个快捷回复集（深拷贝按钮与二级子菜单，重新分配 ID）。
 */
export const duplicateQuickReplySet = (
  sets: readonly TavernQuickReplySet[],
  setId: string,
): { sets: TavernQuickReplySet[]; duplicated: TavernQuickReplySet | null; reason?: 'not-found' | 'limit' } => {
  const source = sets.find((s) => s.id === setId);
  if (!source) return { sets: [...sets], duplicated: null, reason: 'not-found' };
  if (sets.length >= MAX_QUICK_REPLY_SETS) {
    return { sets: [...sets], duplicated: null, reason: 'limit' };
  }
  const baseName = source.name.replace(/\s*\(副本(?:\s*\d+)?\)\s*$/, '').trim() || '快捷回复集';
  let candidateName = `${baseName} (副本)`;
  let suffix = 2;
  const existingNames = new Set(sets.map((s) => s.name.trim()));
  while (existingNames.has(candidateName)) {
    candidateName = `${baseName} (副本 ${suffix})`;
    suffix += 1;
  }
  const cloned: TavernQuickReplySet = {
    ...source,
    id: createId('qrset'),
    name: candidateName.slice(0, 40),
    boundCardIds: source.boundCardIds ? [...source.boundCardIds] : undefined,
    boundSessionKeys: source.boundSessionKeys ? [...source.boundSessionKeys] : undefined,
    items: source.items.map((item) => ({
      ...item,
      id: createId('qr'),
      children: item.children ? item.children.map((child) => ({ ...child })) : undefined,
    })),
    updatedAt: Date.now(),
  };
  const sourceIndex = sets.findIndex((s) => s.id === setId);
  const nextSets = [...sets];
  nextSets.splice(sourceIndex + 1, 0, cloned);
  return { sets: nextSets, duplicated: cloned };
};
