import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, Zap } from 'lucide-react';
import { DeviceManager } from '../../core/deviceManager';
import { useAppStore } from '../../store/useAppStore';
import type { DeviceSystemState } from '../../types';

export interface TavernHardwareDiagCardProps {
  compact?: boolean;
  onStatusFeedback?: (msg: string) => void;
}

/**
 * 酒馆内「硬件联动联调卡」（对标 shock-tavern-bridge/settings.html）：
 * - 实时显示 EMS 电击 / 玩具马达 / 智能灌肠 蓝牙连接灯号、当前输出档位与安全上限；
 * - 支持在酒馆内直接选择通道并发送 2 秒安全低强度微脉冲（自动钳位到用户安全上限）；
 * - 提供一键软急停（调用 DeviceManager.emergencyStop），无需切离酒馆即可验证通路。
 */
export const TavernHardwareDiagCard: React.FC<TavernHardwareDiagCardProps> = ({
  compact = false,
  onStatusFeedback,
}) => {
  const safetyConfig = useAppStore((state) => state.safetyConfig);
  const [devState, setDevState] = useState<DeviceSystemState>(() => DeviceManager.getInstance().getState());
  const [channel, setChannel] = useState<'A' | 'B' | 'AB'>('AB');
  const [strength, setStrength] = useState<number>(10);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string>('');

  const refreshState = () => {
    setDevState(DeviceManager.getInstance().getState());
  };

  useEffect(() => {
    const manager = DeviceManager.getInstance();
    setDevState(manager.getState());
    const unsub = manager.subscribeState((nextState) => {
      setDevState(nextState);
    });
    return () => {
      try { unsub(); } catch {}
    };
  }, []);

  const maxCeilingA = Math.max(0, Math.min(200, safetyConfig.maxEmsStrengthA ?? 100));
  const maxCeilingB = Math.max(0, Math.min(200, safetyConfig.maxEmsStrengthB ?? 100));
  const activeCeiling = channel === 'A'
    ? maxCeilingA
    : channel === 'B'
      ? maxCeilingB
      : Math.max(maxCeilingA, maxCeilingB);
  const channelDisabled = activeCeiling <= 0;
  const safeMaxTest = channelDisabled ? 0 : Math.max(1, Math.min(60, activeCeiling));
  const clampedStrength = channelDisabled ? 0 : Math.max(1, Math.min(safeMaxTest, Math.round(Number(strength) || 1)));

  const emsOnline = Boolean(devState.devices?.ems?.isConnected || devState.connectionMode === 'simulator');
  const toyOnline = Boolean(devState.devices?.toy?.isConnected);
  const enemaOnline = Boolean(devState.devices?.enema?.isConnected);

  const emitFeedback = (msg: string) => {
    setFeedback(msg);
    onStatusFeedback?.(msg);
  };

  const handleTestPulse = async () => {
    if (busy) return;
    if (safetyConfig.emergencyLock) {
      emitFeedback('🛑 当前处于急停锁定状态，请先在设备页解除急停锁');
      return;
    }
    if (channelDisabled) {
      emitFeedback('🛑 所选通道当前安全上限为 0（已禁用输出），请先在设备页调高安全上限');
      return;
    }
    setBusy(true);
    try {
      const res = await DeviceManager.getInstance().setEmsStrength(channel, clampedStrength, 2);
      refreshState();
      emitFeedback(`⚡ 已发 ${channel} 通道 ${clampedStrength} 档 · 2 秒安全微脉冲（${res}）`);
    } catch (err) {
      emitFeedback(err instanceof Error ? `⚠️ ${err.message}` : '⚠️ 测试脉冲发送失败');
    } finally {
      setBusy(false);
    }
  };

  const handleSoftStop = async () => {
    setBusy(true);
    try {
      const res = await DeviceManager.getInstance().emergencyStop(false);
      refreshState();
      emitFeedback(`🛑 已执行软急停并清零全部硬件输出（${res}）`);
    } catch (err) {
      emitFeedback(err instanceof Error ? `⚠️ ${err.message}` : '⚠️ 急停执行异常');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-hardware-diag-card="true"
      className={`rounded-2xl border border-pink-200/90 bg-gradient-to-br from-pink-50/80 via-white to-rose-50/70 ${compact ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'} shadow-xs`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-pink-600" />
          <span className="text-[11px] font-black text-pink-900">🧪 硬件联动实时联调卡</span>
          {devState.connectionMode === 'simulator' && (
            <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-700">
              仿真模式
            </span>
          )}
          {safetyConfig.emergencyLock && (
            <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[8.5px] font-black text-white">
              急停已锁
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={refreshState}
          aria-label="刷新硬件状态"
          className="flex items-center gap-1 rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-slate-600 hover:bg-pink-50"
        >
          <RefreshCw className="h-3 w-3" />刷新
        </button>
      </div>

      {/* 三路硬件实时灯号 */}
      <div className="grid grid-cols-3 gap-1.5 text-[9.5px]">
        <div className={`rounded-xl border px-2 py-1.5 ${emsOnline ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-slate-200 bg-white/80 text-slate-500'}`}>
          <div className="flex items-center gap-1 font-black">
            <span className={`h-2 w-2 rounded-full ${emsOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
            <span>EMS 电击</span>
          </div>
          <div className="mt-0.5 font-mono text-[8.5px] opacity-85">
            A:{devState.ems.strengthA}/{maxCeilingA} · B:{devState.ems.strengthB}/{maxCeilingB}
          </div>
        </div>
        <div className={`rounded-xl border px-2 py-1.5 ${toyOnline ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-slate-200 bg-white/80 text-slate-500'}`}>
          <div className="flex items-center gap-1 font-black">
            <span className={`h-2 w-2 rounded-full ${toyOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
            <span>玩具马达</span>
          </div>
          <div className="mt-0.5 font-mono text-[8.5px] opacity-85">
            {devState.toy.motorA}/{devState.toy.motorB}/{devState.toy.motorC}
          </div>
        </div>
        <div className={`rounded-xl border px-2 py-1.5 ${enemaOnline ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-slate-200 bg-white/80 text-slate-500'}`}>
          <div className="flex items-center gap-1 font-black">
            <span className={`h-2 w-2 rounded-full ${enemaOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
            <span>智能灌肠</span>
          </div>
          <div className="mt-0.5 font-mono text-[8.5px] opacity-85">
            {enemaOnline ? (devState.enema.activePattern || '待机中') : '未连接'}
          </div>
        </div>
      </div>

      {/* 2 秒微脉冲联调 + 一键软急停 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          aria-label="测试脉冲通道"
          value={channel}
          onChange={(e) => setChannel(e.target.value as 'A' | 'B' | 'AB')}
          className="rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 outline-none"
        >
          <option value="AB">AB 双通</option>
          <option value="A">A 通道</option>
          <option value="B">B 通道</option>
        </select>
        <label className="flex items-center gap-1 rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600">
          <span>强度</span>
          <input
            type="number"
            min={channelDisabled ? 0 : 1}
            max={safeMaxTest}
            disabled={channelDisabled}
            value={channelDisabled ? 0 : clampedStrength}
            onChange={(e) => setStrength(Math.max(1, Math.min(Math.max(1, safeMaxTest), Number(e.target.value) || 1)))}
            className="w-10 bg-transparent text-center font-mono text-[10.5px] font-black text-pink-700 outline-none disabled:opacity-40"
          />
          <span className="text-[8.5px] text-slate-400">/{safeMaxTest}</span>
        </label>
        <button
          type="button"
          disabled={busy || channelDisabled || safetyConfig.emergencyLock}
          onClick={() => void handleTestPulse()}
          className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:from-pink-600 hover:to-rose-600 disabled:opacity-40 active:scale-95"
        >
          <Zap className="h-3.5 w-3.5" />
          {busy ? '下发中…' : '2 秒微脉冲试打'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSoftStop()}
          className="flex items-center justify-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-[10px] font-black text-rose-700 hover:bg-rose-100 disabled:opacity-40 active:scale-95"
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          软急停
        </button>
      </div>

      {feedback && (
        <p className="rounded-xl bg-white/90 px-2.5 py-1 text-[9.5px] font-bold text-pink-800 border border-pink-100">
          {feedback}
        </p>
      )}
    </div>
  );
};
