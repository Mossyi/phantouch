import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Zap } from 'lucide-react';
import {
  subscribeTavernHardwareActionToast,
  TAVERN_HARDWARE_AUDIT_SOURCE_LABELS,
  type TavernHardwareAuditLogEntry,
} from '../../core/tavern/tavernHardwareAuditLog';
import { HapticEngine } from '../../core/platform/hapticEngine';

const TOAST_TTL_MS = 3200;

/**
 * 源自 Shock-Tavern `ShockActionToast.tsx`：
 * 订阅酒馆实时硬件执行回执（<shock> 标签 / AI 工具 / 硬件世界书 / 斜杠命令 / 联调测试），
 * 在安全区顶部弹出轻量胶囊通知（3.2 秒自动淡出，点击即闭），严格位于急停按钮（z-11000）与系统弹窗之下。
 */
export const ShockActionToast: React.FC = () => {
  const [entry, setEntry] = useState<TavernHardwareAuditLogEntry | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    const unsubscribe = subscribeTavernHardwareActionToast((next) => {
      if (next.source === 'emergency_stop') return;
      setEntry(next);
      if (next.ok) HapticEngine.pulse();
      else HapticEngine.heavyShock();
      clearTimer();
      timerRef.current = setTimeout(() => {
        setEntry(null);
        timerRef.current = null;
      }, TOAST_TTL_MS);
    });
    return () => {
      unsubscribe();
      clearTimer();
    };
  }, []);

  if (!entry || typeof document === 'undefined') return null;

  const sourceTag = TAVERN_HARDWARE_AUDIT_SOURCE_LABELS[entry.source] || '硬件联动';

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      data-shock-action-toast="true"
      onClick={() => setEntry(null)}
      className={`fixed left-1/2 top-[calc(max(3.6rem,env(safe-area-inset-top,0px)+2.7rem))] z-[85] flex max-w-[92vw] -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-[11px] font-bold shadow-lg backdrop-blur-xl transition-all animate-in fade-in slide-in-from-top-2 duration-150 ${
        entry.ok
          ? 'border-pink-300/80 bg-slate-900/92 text-pink-100'
          : 'border-rose-400/80 bg-rose-950/95 text-rose-100'
      }`}
    >
      {entry.ok ? (
        <Zap className="h-3.5 w-3.5 shrink-0 text-pink-400 animate-pulse" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
      )}
      <span className="shrink-0 rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-black text-white/90">
        {sourceTag}
      </span>
      <span className="truncate">{entry.summary || entry.label || entry.tool}</span>
    </div>,
    document.body,
  );
};

export default ShockActionToast;
