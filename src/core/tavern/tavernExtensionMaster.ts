export const TAVERN_EXTENSION_MASTER_KEY = 'ycy_tavern_extensions_master_v1';
export const TAVERN_EXTENSION_MASTER_CHANGED_EVENT = 'ycy:tavern-extension-master-changed';

export type TavernExtensionSubsystem = 'regex' | 'quick_replies' | 'mcp' | 'plugins';

export interface TavernExtensionMasterState {
  /** ST 1.16 Extensions Master Toggle：全局安全暂停全部第三方扩展（保留各单条规则原本开关状态） */
  paused: boolean;
  pauseRegex: boolean;
  pauseQuickReplies: boolean;
  pauseMcp: boolean;
  pausePlugins: boolean;
  updatedAt: number;
}

export const DEFAULT_TAVERN_EXTENSION_MASTER_STATE: TavernExtensionMasterState = {
  paused: false,
  pauseRegex: true,
  pauseQuickReplies: true,
  pauseMcp: true,
  pausePlugins: true,
  updatedAt: 0,
};

export const normalizeTavernExtensionMasterState = (raw: unknown): TavernExtensionMasterState => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_TAVERN_EXTENSION_MASTER_STATE };
  }
  const obj = raw as Record<string, unknown>;
  return {
    paused: obj.paused === true,
    pauseRegex: obj.pauseRegex !== false,
    pauseQuickReplies: obj.pauseQuickReplies !== false,
    pauseMcp: obj.pauseMcp !== false,
    pausePlugins: obj.pausePlugins !== false,
    updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : 0,
  };
};

export const loadTavernExtensionMasterState = (): TavernExtensionMasterState => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_EXTENSION_MASTER_STATE };
  try {
    const raw = localStorage.getItem(TAVERN_EXTENSION_MASTER_KEY);
    return raw ? normalizeTavernExtensionMasterState(JSON.parse(raw)) : { ...DEFAULT_TAVERN_EXTENSION_MASTER_STATE };
  } catch {
    return { ...DEFAULT_TAVERN_EXTENSION_MASTER_STATE };
  }
};

export const saveTavernExtensionMasterState = (
  patch: Partial<TavernExtensionMasterState>,
): TavernExtensionMasterState => {
  const current = loadTavernExtensionMasterState();
  const next = normalizeTavernExtensionMasterState({
    ...current,
    ...patch,
    updatedAt: Date.now(),
  });
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_EXTENSION_MASTER_KEY, JSON.stringify(next));
    } catch {}
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(TAVERN_EXTENSION_MASTER_CHANGED_EVENT, { detail: next }));
    } catch {}
  }
  return next;
};

export const isTavernExtensionSubsystemPaused = (subsystem: TavernExtensionSubsystem): boolean => {
  const state = loadTavernExtensionMasterState();
  if (!state.paused) return false;
  switch (subsystem) {
    case 'regex':
      return state.pauseRegex;
    case 'quick_replies':
      return state.pauseQuickReplies;
    case 'mcp':
      return state.pauseMcp;
    case 'plugins':
      return state.pausePlugins;
    default:
      return true;
  }
};
