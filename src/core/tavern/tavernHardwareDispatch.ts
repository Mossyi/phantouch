export type TavernHardwareOrigin = 'sandbox' | 'preview' | 'manual' | 'live_chat' | 'auto_script';
export interface TavernHardwareScope {
  source: TavernHardwareOrigin;
  cardId: string;
  sessionId: string;
  isOOC: boolean;
  stopEpoch: number;
}

export const canDispatchTavernHardware = (origin: TavernHardwareScope, current: {
  cardId: string; sessionId: string; authorized: boolean; immersive: boolean; stopEpoch: number;
}, isStop = false): boolean =>
  (origin.source === 'manual' || origin.source === 'live_chat')
  && origin.cardId === current.cardId && origin.sessionId === current.sessionId
  && (isStop || (!origin.isOOC && current.authorized && !current.immersive && origin.stopEpoch === current.stopEpoch));

export const makeTavernHardwareTurn = () => {
  let stopped = false;
  let attempted = false;
  return {
    get stopped() { return stopped; },
    get allowNativeRetry() { return !stopped && !attempted; },
    stop() { stopped = true; },
    acquire(isStop: boolean) {
      if (isStop) { stopped = true; return true; }
      if (stopped) return false;
      attempted = true;
      return true;
    },
  };
};

// ── 会话级 AI 力度软限幅倍率（严格向下收紧：0.25 / 0.5 / 0.75 / 1.0，绝不突破物理硬上限） ──
export type TavernAiIntensityScale = 0.25 | 0.5 | 0.75 | 1;
const ALLOWED_SCALES: readonly TavernAiIntensityScale[] = [0.25, 0.5, 0.75, 1];
let currentAiIntensityScale: TavernAiIntensityScale = 1;
const scaleListeners = new Set<(scale: TavernAiIntensityScale) => void>();

export const getTavernAiIntensityScale = (): TavernAiIntensityScale => currentAiIntensityScale;

export const setTavernAiIntensityScale = (next: number): TavernAiIntensityScale => {
  const matched = ALLOWED_SCALES.reduce((best, cand) => (
    Math.abs(cand - next) < Math.abs(best - next) ? cand : best
  ), 1 as TavernAiIntensityScale);
  currentAiIntensityScale = matched;
  scaleListeners.forEach((cb) => {
    try { cb(matched); } catch {}
  });
  return matched;
};

export const subscribeTavernAiIntensityScale = (
  cb: (scale: TavernAiIntensityScale) => void,
): (() => void) => {
  scaleListeners.add(cb);
  cb(currentAiIntensityScale);
  return () => { scaleListeners.delete(cb); };
};

export const scaleAiHardwareIntensity = (raw: number, minWhenPositive = 1): number => {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const scaled = Math.round(raw * currentAiIntensityScale);
  return Math.max(minWhenPositive, scaled);
};

export interface HardwareSparklinePoint {
  id: string;
  label: string;
  value: number;
  ok: boolean;
  timestamp: number;
}

/**
 * 从酒馆硬件审计流水中提取最近 20 条动作的强度/活跃度趋势点（用于联调卡迷你柱状图）。
 */
export const extractAuditLogIntensityPoints = (
  logs: ReadonlyArray<{ id: string; label: string; summary: string; ok: boolean; timestamp: number; source: string }>,
  limit = 20,
): HardwareSparklinePoint[] => {
  const slice = logs.filter((l) => l.source !== 'emergency_stop').slice(0, Math.max(1, limit)).reverse();
  return slice.map((log) => {
    const combined = `${log.label} ${log.summary}`;
    const numMatch = combined.match(/(?:强度|档|A[:：]|B[:：]|strength\s*[=:]?\s*)(\d{1,3})/i)
      || combined.match(/(\d{1,3})\s*(?:档|%)/);
    const parsed = numMatch ? Number(numMatch[1]) : NaN;
    const value = Number.isFinite(parsed)
      ? Math.min(200, Math.max(0, parsed))
      : (log.ok ? 24 : 8);
    return {
      id: log.id,
      label: log.label,
      value,
      ok: log.ok,
      timestamp: log.timestamp,
    };
  });
};
