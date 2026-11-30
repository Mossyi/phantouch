import React, { useEffect, useState } from 'react';
import { History, RefreshCw, ShieldAlert, Trash2, Zap } from 'lucide-react';
import { DeviceManager } from '../../core/deviceManager';
import { useAppStore } from '../../store/useAppStore';
import type { DeviceSystemState } from '../../types';
import {
  TAVERN_HARDWARE_AUDIT_SOURCE_LABELS,
  clearTavernHardwareAuditLogs,
  loadTavernHardwareAuditLogs,
  recordTavernHardwareAuditLog,
  subscribeTavernHardwareAuditLogs,
  type TavernHardwareAuditLogEntry,
} from '../../core/tavern/tavernHardwareAuditLog';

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
  const [auditLogs, setAuditLogs] = useState<TavernHardwareAuditLogEntry[]>(() => loadTavernHardwareAuditLogs());
  const [showAuditLogs, setShowAuditLogs] = useState(!compact);

  const refreshState = () => {
    setDevState(DeviceManager.getInstance().getState());
  };

  useEffect(() => {
    const manager = DeviceManager.getInstance();
    setDevState(manager.getState());
    const unsub = manager.subscribeState((nextState) => {
      setDevState(nextState);
    });
    const unsubLogs = subscribeTavernHardwareAuditLogs((nextLogs) => {
      setAuditLogs(nextLogs);
    });
    return () => {
      try { unsub(); } catch {}
      try { unsubLogs(); } catch {}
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
      const refused = /拒绝|锁|未接入|失败|上限/.test(res);
      recordTavernHardwareAuditLog({
        source: 'diag_pulse',
        tool: 'set_ems_strength',
        label: `⚡ ${channel} 通道 ${clampedStrength} 档 · 2s 试打`,
        summary: res,
        ok: !refused,
      });
      emitFeedback(`⚡ 已发 ${channel} 通道 ${clampedStrength} 档 · 2 秒安全微脉冲（${res}）`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '测试脉冲发送失败';
      recordTavernHardwareAuditLog({
        source: 'diag_pulse',
        tool: 'set_ems_strength',
        label: `⚡ ${channel} 通道 ${clampedStrength} 档 · 2s 试打`,
        summary: msg,
        ok: false,
      });
      emitFeedback(`⚠️ ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSoftStop = async () => {
    setBusy(true);
    try {
      const res = await DeviceManager.getInstance().emergencyStop(false);
      refreshState();
      recordTavernHardwareAuditLog({
        source: 'emergency_stop',
        tool: 'emergency_stop',
        label: '🛑 联调卡一键软急停',
        summary: res,
        ok: true,
      });
      emitFeedback(`🛑 已执行软急停并清零全部硬件输出（${res}）`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '急停执行异常';
      recordTavernHardwareAuditLog({
        source: 'emergency_stop',
        tool: 'emergency_stop',
        label: '🛑 联调卡一键软急停',
        summary: msg,
        ok: false,
      });
      emitFeedback(`⚠️ ${msg}`);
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

      {/* 酒馆硬件触发审计流水抽屉（源自 shock-tavern TavernHostView bridgeLogs） */}
      <div className="rounded-xl border border-pink-100 bg-white/85 px-2.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowAuditLogs((v) => !v)}
            className="flex items-center gap-1.5 text-[10px] font-black text-slate-700 hover:text-pink-700"
          >
            <History className="h-3.5 w-3.5 text-pink-500" />
            <span>硬件触发审计流水 ({auditLogs.length})</span>
            <span className="text-[9px] font-bold text-slate-400">{showAuditLogs ? '收起' : '展开'}</span>
          </button>
          {auditLogs.length > 0 && (
            <button
              type="button"
              onClick={() => clearTavernHardwareAuditLogs()}
              className="flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 text-[9px] font-bold text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3 w-3" />清空
            </button>
          )}
        </div>
        {showAuditLogs && (
          auditLogs.length === 0 ? (
            <p className="text-[9.5px] text-slate-400">
              暂无记录。在酒馆中由 AI 触发 &lt;shock&gt; / 工具调用 / 硬件世界书 / 斜杠命令或上方微脉冲试打后，将实时记录于此。
            </p>
          ) : (
            <div data-allow-scroll="true" className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className={`rounded-lg border px-2 py-1 text-[9.5px] ${
                    log.ok ? 'border-emerald-100 bg-emerald-50/45 text-slate-700' : 'border-rose-200 bg-rose-50/75 text-rose-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1">
                      <span className={`shrink-0 rounded px-1 py-0.2 text-[8px] font-black ${
                        log.ok ? 'bg-pink-100 text-pink-700' : 'bg-rose-200 text-rose-800'
                      }`}>
                        {TAVERN_HARDWARE_AUDIT_SOURCE_LABELS[log.source]}
                      </span>
                      <span className="truncate font-black">{log.label}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[8.5px] text-slate-400">
                      {new Date(log.timestamp).toLocaleTimeString('zh-CN', { hour12: false })}
                    </span>
                  </div>
                  {(log.summary || log.cardName) && (
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[8.5px] opacity-80">
                      <span className="truncate">{log.summary || (log.ok ? '执行成功' : '执行被拒')}</span>
                      {log.cardName && <span className="shrink-0 text-slate-400">@{log.cardName}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
};
