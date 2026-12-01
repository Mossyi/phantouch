import React, { useState, useEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { OctagonAlert, Check, Minimize2, Zap } from 'lucide-react';
import { createPortal } from 'react-dom';
import { HapticEngine } from '../core/platform/hapticEngine';

export const FloatingEmergencyStop: React.FC<{ compact?: boolean; onExitFullscreen?: () => void }> = ({ compact = false, onExitFullscreen }) => {
  const { triggerEmergencyStop, activeTab, deviceState } = useAppStore();
  const [isPressed, setIsPressed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  
  const timer1Ref = useRef<NodeJS.Timeout>();
  const timer2Ref = useRef<NodeJS.Timeout>();
  const isExecutingRef = useRef(false);
  const [isStopping, setIsStopping] = useState(false);

  useEffect(() => {
    return () => {
      clearTimeout(timer1Ref.current);
      clearTimeout(timer2Ref.current);
    };
  }, []);

  // 顶栏始终具备吸顶急停按钮。在聊天/酒馆或硬件处于0功率待机时隐藏悬浮按钮，杜绝遮挡底部保存和操作按钮
  const isHardwareActive = Boolean(
    deviceState?.ems?.isShocking ||
    (deviceState?.ems?.strengthA ?? 0) > 0 ||
    (deviceState?.ems?.strengthB ?? 0) > 0 ||
    (deviceState?.toy?.motorA ?? 0) > 0 ||
    (deviceState?.toy?.motorB ?? 0) > 0 ||
    (deviceState?.toy?.motorC ?? 0) > 0 ||
    (deviceState?.enema?.waterPumpState ?? 0) > 0 ||
    (deviceState?.enema?.peristalticState ?? 0) > 0
  );

  const shouldShowButton = compact || (activeTab !== 'chat' && activeTab !== 'tavern' && (isHardwareActive || isStopping));

  if (!shouldShowButton && !toast) {
    return null;
  }

  const handleClick = async () => {
    if (isExecutingRef.current) return;
    isExecutingRef.current = true;
    HapticEngine.heavyShock();
    setIsStopping(true);
    setIsPressed(true);
    try {
      const msg = await triggerEmergencyStop();
      setToast(msg);
    } catch {
      setToast('急停指令失败，请立即使用设备物理急停');
    } finally {
      timer1Ref.current = setTimeout(() => {
        setIsPressed(false);
        setIsStopping(false);
        isExecutingRef.current = false;
      }, 500);
      timer2Ref.current = setTimeout(() => setToast(null), 3000);
    }
  };

  return createPortal(
    <>
      {compact && (
        <div data-tavern-fullscreen-pill="true" className="fixed right-2.5 top-[max(0.5rem,env(safe-area-inset-top,0px)+0.25rem)] z-[11000] flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/90 px-2.5 py-1 text-[10px] font-black text-white shadow-xl">
          <span className="flex items-center gap-1 font-mono text-pink-300" title="当前 EMS A/B 实时输出强度">
            <Zap className="h-3 w-3" />{deviceState?.ems?.strengthA ?? 0}/{deviceState?.ems?.strengthB ?? 0}
          </span>
          <button type="button" data-global-emergency-stop aria-label="沉浸全屏一键急停" onClick={handleClick}
            className="rounded-full bg-rose-600 px-2 py-1 text-white active:scale-95">急停</button>
          <button type="button" aria-label="退出沉浸全屏" onClick={onExitFullscreen}
            className="grid h-6 w-6 place-items-center rounded-full bg-white/15"><Minimize2 className="h-3 w-3" /></button>
        </div>
      )}
      {/* 悬浮右下急停按钮（仅在硬件活跃输出时唤醒） */}
      {shouldShowButton && !compact && (
        <div className="fixed bottom-[calc(5.25rem+clamp(0px,env(safe-area-inset-bottom,0px),1.75rem))] right-3.5 z-[11000] animate-in fade-in zoom-in-75 duration-200">
          <button
            data-global-emergency-stop
            onClick={handleClick}
            className={`relative group flex items-center justify-center w-12 h-12 rounded-full shadow-2xl transition-all duration-200 border-2 ${
              isPressed
                ? 'scale-90 bg-red-800 border-white ring-4 ring-red-500'
                : 'bg-gradient-to-tr from-red-600 via-rose-600 to-red-500 hover:scale-105 active:scale-95 border-red-300 ring-2 ring-red-500/40 shadow-red-600/60'
            }`}
            title="紧急急停：一键切断所有电击与马达"
          >
            <OctagonAlert className="w-6 h-6 text-white animate-pulse" />
            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-red-500"></span>
            </span>
          </button>
        </div>
      )}

      {/* 极速急停 Toast 提示 */}
      {toast && (
        <div className="liquid-glass fixed top-[calc(max(3.8rem,env(safe-area-inset-top,0px)+2.75rem))] left-1/2 -translate-x-1/2 z-[11000] border border-rose-300 text-rose-800 text-xs px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 animate-bounce font-bold">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}
    </>, document.body,
  );
};
