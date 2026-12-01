/**
 * 酒馆「硬件触发审计流水」与「沉浸全屏模式」轻状态桥（源自 shock-tavern TavernHostView.tsx）：
 * - 审计流水：环状缓存最近 80 条酒馆硬件触发（<shock> 标签 / Function Calling / 硬件世界书 / 斜杠命令 / 联调脉冲 / 急停）
 * - 沉浸全屏：跨 App / TavernView / TavernChatTab 同步隐藏外围导航与顶栏，保留极简悬浮安全胶囊
 */

export const TAVERN_HARDWARE_AUDIT_LOG_KEY = 'ycy_tavern_hw_audit_v1';
export const TAVERN_FULLSCREEN_CHANGED_EVENT = 'ycy:tavern-fullscreen-changed';
export const MAX_HARDWARE_AUDIT_LOGS = 80;

export type TavernHardwareAuditSource =
  | 'shock_tag'
  | 'tool_call'
  | 'hardware_lorebook'
  | 'slash_cmd'
  | 'diag_pulse'
  | 'emergency_stop';

export interface TavernHardwareAuditLogEntry {
  id: string;
  timestamp: number;
  source: TavernHardwareAuditSource;
  tool: string;
  label: string;
  summary: string;
  ok: boolean;
  cardName?: string;
}

export const TAVERN_HARDWARE_AUDIT_SOURCE_LABELS: Record<TavernHardwareAuditSource, string> = {
  shock_tag: '<shock> 标签',
  tool_call: 'AI 工具',
  hardware_lorebook: '硬件世界书',
  slash_cmd: '斜杠命令',
  diag_pulse: '联调测试',
  emergency_stop: '安全急停',
};

const auditListeners = new Set<(logs: TavernHardwareAuditLogEntry[]) => void>();
const actionToastListeners = new Set<(entry: TavernHardwareAuditLogEntry) => void>();
let cachedLogs: TavernHardwareAuditLogEntry[] | null = null;
let auditPersisted = true;
export const isTavernHardwareAuditPersisted = () => auditPersisted;

const normalizeLogs = (raw: unknown): TavernHardwareAuditLogEntry[] => {
  if (!Array.isArray(raw)) return [];
  const out: TavernHardwareAuditLogEntry[] = [];
  for (const item of raw) {
    if (out.length >= MAX_HARDWARE_AUDIT_LOGS) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const source = obj.source;
    const safeSource: TavernHardwareAuditSource =
      source === 'shock_tag' || source === 'tool_call' || source === 'hardware_lorebook'
      || source === 'slash_cmd' || source === 'diag_pulse' || source === 'emergency_stop'
        ? source
        : 'tool_call';
    const timestamp = Number.isFinite(Number(obj.timestamp)) && Number(obj.timestamp) > 0
      ? Math.round(Number(obj.timestamp))
      : Date.now();
    out.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 60) : `hwa_${timestamp}_${out.length}`,
      timestamp,
      source: safeSource,
      tool: typeof obj.tool === 'string' ? obj.tool.trim().slice(0, 48) : 'hardware',
      label: typeof obj.label === 'string' ? obj.label.trim().slice(0, 80) : '硬件动作',
      summary: typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 200) : '',
      ok: obj.ok !== false,
      ...(typeof obj.cardName === 'string' && obj.cardName.trim() ? { cardName: obj.cardName.trim().slice(0, 48) } : {}),
    });
  }
  return out;
};

export const loadTavernHardwareAuditLogs = (): TavernHardwareAuditLogEntry[] => {
  if (cachedLogs) return cachedLogs;
  if (typeof localStorage === 'undefined') {
    cachedLogs = [];
    return cachedLogs;
  }
  try {
    const raw = localStorage.getItem(TAVERN_HARDWARE_AUDIT_LOG_KEY);
    cachedLogs = raw ? normalizeLogs(JSON.parse(raw)) : [];
  } catch {
    cachedLogs = [];
  }
  return cachedLogs;
};

const persistAuditLogs = (logs: TavernHardwareAuditLogEntry[]) => {
  cachedLogs = logs;
  auditPersisted = false;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_HARDWARE_AUDIT_LOG_KEY, JSON.stringify(logs));
      auditPersisted = true;
    } catch {
      // Keep the in-memory audit and expose that persistence failed.
    }
  }
  auditListeners.forEach((cb) => {
    try {
      cb(logs);
    } catch {
      // ignore listener errors
    }
  });
};

export const recordTavernHardwareAuditLog = (input: {
  source: TavernHardwareAuditSource;
  tool: string;
  label: string;
  summary: string;
  ok: boolean;
  cardName?: string;
}): TavernHardwareAuditLogEntry => {
  const now = Date.now();
  const entry: TavernHardwareAuditLogEntry = {
    id: `hwa_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    source: input.source,
    tool: String(input.tool || 'hardware').trim().slice(0, 48),
    label: String(input.label || '硬件动作').trim().slice(0, 80),
    summary: String(input.summary || '').trim().slice(0, 200),
    ok: Boolean(input.ok),
    ...(input.cardName?.trim() ? { cardName: input.cardName.trim().slice(0, 48) } : {}),
  };
  const next = [entry, ...loadTavernHardwareAuditLogs()].slice(0, MAX_HARDWARE_AUDIT_LOGS);
  persistAuditLogs(next);
  actionToastListeners.forEach((cb) => {
    try {
      cb(entry);
    } catch {
      // ignore toast listener errors
    }
  });
  return entry;
};

/**
 * 订阅实时硬件执行回执事件（仅供 ShockActionToast 胶囊实时弹出，不重放历史日志）。
 */
export const subscribeTavernHardwareActionToast = (
  cb: (entry: TavernHardwareAuditLogEntry) => void,
): (() => void) => {
  actionToastListeners.add(cb);
  return () => {
    actionToastListeners.delete(cb);
  };
};

export const clearTavernHardwareAuditLogs = (): void => {
  persistAuditLogs([]);
};

export const subscribeTavernHardwareAuditLogs = (
  cb: (logs: TavernHardwareAuditLogEntry[]) => void,
): (() => void) => {
  auditListeners.add(cb);
  cb(loadTavernHardwareAuditLogs());
  return () => {
    auditListeners.delete(cb);
  };
};

// ── 酒馆沉浸全屏状态桥（App / TavernView / TavernChatTab 共享） ──
let fullscreenActive = false;

export const isTavernFullscreenActive = (): boolean => fullscreenActive;

export const setTavernFullscreenActive = (active: boolean): void => {
  const next = Boolean(active);
  if (fullscreenActive === next) return;
  fullscreenActive = next;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TAVERN_FULLSCREEN_CHANGED_EVENT, { detail: { active: next } }));
  }
};
