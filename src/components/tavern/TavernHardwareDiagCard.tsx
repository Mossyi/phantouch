import React, { useEffect, useRef, useState } from 'react';
import { Activity, History, RefreshCw, ShieldAlert, Trash2, Zap } from 'lucide-react';
import { DeviceManager } from '../../core/deviceManager';
import { HapticEngine } from '../../core/platform/hapticEngine';
import { useAppStore } from '../../store/useAppStore';
import type { DeviceSystemState } from '../../types';
import {
  TAVERN_HARDWARE_AUDIT_SOURCE_LABELS,
  clearTavernHardwareAuditLogs,
  loadTavernHardwareAuditLogs,
  recordTavernHardwareAuditLog,
  subscribeTavernHardwareAuditLogs,
  isTavernHardwareAuditPersisted,
  type TavernHardwareAuditLogEntry,
} from '../../core/tavern/tavernHardwareAuditLog';
import {
  extractAuditLogIntensityPoints,
  getTavernAiIntensityScale,
  setTavernAiIntensityScale,
  subscribeTavernAiIntensityScale,
  type TavernAiIntensityScale,
} from '../../core/tavern/tavernHardwareDispatch';
import {
  loadTavernHardwareTriggerRules,
  saveTavernHardwareTriggerRules,
  type TavernHardwareTriggerRule,
} from '../../core/tavern/tavernHardwareTriggerRules';
import type { TavernEmotionKey } from '../../core/tavern/tavernTypes';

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
  const pulseBusyRef = useRef(false);
  const [auditPersisted, setAuditPersisted] = useState(isTavernHardwareAuditPersisted);
  const [stopReport, setStopReport] = useState(() => DeviceManager.getInstance().getLastEmergencyStopReport());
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
      setStopReport(manager.getLastEmergencyStopReport());
    });
    const unsubLogs = subscribeTavernHardwareAuditLogs((nextLogs) => {
      setAuditLogs(nextLogs);
      setAuditPersisted(isTavernHardwareAuditPersisted());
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

  const isSocket = devState.connectionMode === 'dglab';
  const socketStopStatus = stopReport?.devices.dglab?.status;
  const socketStopUnconfirmed = socketStopStatus === 'sent_unconfirmed' || socketStopStatus === 'failed';
  const emsOnline = isSocket ? devState.connectionStatus === 'connected'
    : Boolean(devState.devices?.ems?.isConnected || devState.connectionMode === 'simulator');
  const toyOnline = Boolean(devState.devices?.toy?.isConnected);
  const enemaOnline = Boolean(devState.devices?.enema?.isConnected);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const toyPeak = Math.max(devState.toy.motorA || 0, devState.toy.motorB || 0, devState.toy.motorC || 0);

  // 实时双通道示波条（源自 shock-tavern WaveVisualizer.tsx；全通道归零时仅静绘待机基线，零空闲功耗）
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const sA = devState.ems.strengthA || 0;
    const sB = devState.ems.strengthB || 0;
    const waveA = devState.ems.activeWaveA;
    const waveB = devState.ems.activeWaveB;
    const isActive = sA > 0 || sB > 0 || toyPeak > 0;

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(50, Math.max(0, now - lastTs));
      lastTs = now;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(220, Math.floor(rect.width || 280));
      const h = 44;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#fff9fb';
      ctx.fillRect(0, 0, w, h);

      // 淡粉晶格网格
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < w; x += 18) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const midY = h / 2;
      const drawChannel = (val: number, maxVal: number, color: string, offsetPhase: number, waveName?: string | null) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = val > 0 ? 1.8 : 1;
        ctx.beginPath();
        const amp = val > 0 ? Math.min(midY - 3, Math.max(2.5, Math.sqrt(val / Math.max(1, maxVal)) * (midY - 3))) : 0;
        const freq = waveName ? 0.085 : 0.045;
        for (let x = 0; x < w; x += 2) {
          let y = midY;
          if (amp > 0) {
            if (waveName === 'heartbeat') {
              const beat = Math.exp(-Math.pow(((x + offsetPhase * 24) % 54) - 27, 2) / 16);
              y = midY - beat * amp * 1.35 + Math.sin(x * freq + phase + offsetPhase) * 2.5;
            } else {
              y = midY + Math.sin(x * freq + phase + offsetPhase) * amp * Math.cos(x * 0.015);
            }
          }
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };

      drawChannel(sA, 200, sA > 0 ? '#0284c7' : 'rgba(2,132,199,0.28)', 0, waveA);
      drawChannel(sB, 200, sB > 0 ? '#e11d48' : 'rgba(225,29,72,0.28)', 1.4, waveB);
      if (toyPeak > 0) {
        drawChannel(toyPeak, 20, '#9333ea', 2.7, devState.toy.activePattern);
      }
      ctx.restore();

      if (isActive) {
        phase += (dt > 0 ? dt / 16.666 : 1) * 0.22;
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [devState.ems.strengthA, devState.ems.strengthB, devState.ems.activeWaveA, devState.ems.activeWaveB, devState.toy.activePattern, toyPeak]);

  const emitFeedback = (msg: string) => {
    setFeedback(msg);
    onStatusFeedback?.(msg);
  };

  const QUICK_SHOCK_PRESETS: ReadonlyArray<{
    id: string;
    label: string;
    icon: string;
    ratio: number;
    durationSec: number;
    waveName?: string;
  }> = [
    { id: 'gentle_tap', label: '轻提醒', icon: '🔔', ratio: 0.15, durationSec: 2 },
    { id: 'heartbeat_rhythm', label: '心跳律动', icon: '💓', ratio: 0.25, durationSec: 3, waveName: 'heartbeat' },
    { id: 'tide_caress', label: '潮汐轻抚', icon: '🌊', ratio: 0.3, durationSec: 4, waveName: 'tide' },
    { id: 'soft_breathe', label: '柔和呼吸', icon: '✨', ratio: 0.25, durationSec: 4, waveName: 'breathe' },
  ];

  const [aiIntensityScale, setAiIntensityScaleState] = useState<TavernAiIntensityScale>(() => getTavernAiIntensityScale());
  useEffect(() => subscribeTavernAiIntensityScale(setAiIntensityScaleState), []);

  const handleQuickPreset = async (preset: (typeof QUICK_SHOCK_PRESETS)[number]) => {
    if (pulseBusyRef.current) return;
    if (safetyConfig.emergencyLock) {
      HapticEngine.heavyShock();
      emitFeedback('🛑 当前处于急停锁定状态，请先在设备页解除急停锁');
      return;
    }
    if (channelDisabled) {
      emitFeedback('🛑 所选通道当前安全上限为 0（已禁用输出），请先在设备页调高安全上限');
      return;
    }
    pulseBusyRef.current = true;
    setBusy(true);
    HapticEngine.pulse();
    try {
      const targetStrength = Math.max(1, Math.min(safeMaxTest, Math.round(safeMaxTest * preset.ratio * aiIntensityScale)));
      const manager = DeviceManager.getInstance();
      const res = preset.waveName
        ? await manager.sendEmsWave(channel, preset.waveName, preset.durationSec)
        : await manager.setEmsStrength(channel, targetStrength, preset.durationSec);
      refreshState();
      const refused = /拒绝|锁|未接入|未连接|失败|上限|中止|取消|未确认/.test(String(res || ''));
      recordTavernHardwareAuditLog({
        source: 'diag_pulse',
        tool: preset.waveName ? 'send_ems_wave' : 'set_ems_strength',
        label: `情景预设：${preset.label} (${channel})`,
        ok: !refused,
        summary: String(res || `已执行 ${preset.label} (${preset.durationSec}s)`),
      });
      emitFeedback(refused ? String(res) : `${preset.icon} ${preset.label}：${String(res || '已安全下发')}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '预设下发失败';
      recordTavernHardwareAuditLog({
        source: 'diag_pulse',
        tool: preset.waveName ? 'send_ems_wave' : 'set_ems_strength',
        label: `情景预设：${preset.label} (${channel})`,
        ok: false,
        summary: msg,
      });
      emitFeedback(`⚠️ ${preset.label} 失败：${msg}`);
    } finally {
      pulseBusyRef.current = false;
      setBusy(false);
    }
  };

  const handleTestPulse = async () => {
    if (pulseBusyRef.current) return;
    if (safetyConfig.emergencyLock) {
      emitFeedback('🛑 当前处于急停锁定状态，请先在设备页解除急停锁');
      return;
    }
    if (channelDisabled) {
      emitFeedback('🛑 所选通道当前安全上限为 0（已禁用输出），请先在设备页调高安全上限');
      return;
    }
    pulseBusyRef.current = true;
    setBusy(true);
    try {
      const res = await DeviceManager.getInstance().setEmsStrength(channel, clampedStrength, 2);
      refreshState();
      const refused = /拒绝|锁|未接入|未连接|失败|上限|中止|取消|未确认/.test(res);
      recordTavernHardwareAuditLog({
        source: 'diag_pulse',
        tool: 'set_ems_strength',
        label: `⚡ ${channel} 通道 ${clampedStrength} 档 · 2s 试打`,
        summary: res,
        ok: !refused,
      });
      emitFeedback(refused ? res : `⚡ 试打结果：${res}`);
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
      pulseBusyRef.current = false;
      setBusy(false);
    }
  };

  const handleSoftStop = async () => {
    try {
      const report = await DeviceManager.getInstance().emergencyStopDetailed(false);
      setStopReport(report);
      refreshState();
      recordTavernHardwareAuditLog({
        source: 'emergency_stop',
        tool: 'emergency_stop',
        label: '🛑 联调卡一键软急停',
        summary: report.summary,
        ok: report.ok,
      });
      emitFeedback(report.summary);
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

      {/* 实时硬件波形示波条 */}
      <div className="overflow-hidden rounded-xl border border-pink-100 bg-white/95" data-hardware-wave-visualizer="true">
        <div className="flex items-center justify-between border-b border-pink-50 px-2 py-0.5 text-[8.5px] font-bold text-slate-500">
          <span className="flex items-center gap-1 text-pink-700">
            <Activity className="h-2.5 w-2.5" />
            实时波形示波器
          </span>
          <span className="flex items-center gap-2 font-mono">
            <span className="text-sky-600">A:{devState.ems.strengthA}</span>
            <span className="text-rose-600">B:{devState.ems.strengthB}</span>
            {toyPeak > 0 && <span className="text-purple-600">马达:{toyPeak}</span>}
          </span>
        </div>
        <canvas ref={waveCanvasRef} className="block h-[44px] w-full" aria-label="实时硬件输出波形" />
      </div>

      {/* 三路硬件实时灯号 */}
      <div className="grid grid-cols-3 gap-1.5 text-[9.5px]">
        <div className={`rounded-xl border px-2 py-1.5 ${emsOnline ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-slate-200 bg-white/80 text-slate-500'}`}>
          <div className="flex items-center gap-1 font-black">
            <span className={`h-2 w-2 rounded-full ${emsOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
            <span>EMS 电击</span>
          </div>
          <div className="mt-0.5 font-mono text-[8.5px] opacity-85">
            {isSocket ? (socketStopUnconfirmed ? '停止待确认' : emsOnline ? '已配对' : '未配对') : null}
            {' '}A:{devState.ems.strengthA}/{maxCeilingA} · B:{devState.ems.strengthB}/{maxCeilingB}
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
          onClick={() => void handleSoftStop()}
          className="flex items-center justify-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-[10px] font-black text-rose-700 hover:bg-rose-100 disabled:opacity-40 active:scale-95"
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          软急停
        </button>
      </div>

      {/* Wave 33: 一键安全硬件情景预设快捷触发栏（严格受通道上限与急停锁保护） */}
      <div className="space-y-1" data-shock-quick-presets="true">
        <div className="flex items-center justify-between text-[9px] font-bold text-slate-500">
          <span>🎛️ 一键情景预设（按当前上限安全缩放 · 限时自动归零）</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {QUICK_SHOCK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={busy || channelDisabled || safetyConfig.emergencyLock}
              onClick={() => void handleQuickPreset(preset)}
              className="flex flex-col items-center justify-center rounded-xl border border-pink-200/80 bg-white/95 px-1.5 py-1.5 text-[9.5px] font-black text-slate-700 shadow-2xs transition hover:border-pink-400 hover:bg-pink-50 hover:text-pink-700 disabled:opacity-40 active:scale-95"
            >
              <span>{preset.icon} {preset.label}</span>
              <span className="mt-0.5 font-mono text-[8px] font-semibold text-slate-400">{preset.durationSec}s</span>
            </button>
          ))}
        </div>
      </div>

      {/* Wave 35: 会话级 AI 力度软限幅倍率 & 近 20 次触发强度趋势图 */}
      <div className="rounded-xl border border-indigo-100 bg-white/90 px-2.5 py-2 space-y-2" data-ai-intensity-scaler="true">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[9.5px] font-black text-slate-700">
            🛡️ 会话 AI 力度软限幅（仅向下收紧，不破硬件硬上限）
          </span>
          <div className="flex items-center gap-1">
            {([0.25, 0.5, 0.75, 1] as TavernAiIntensityScale[]).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => {
                  setTavernAiIntensityScale(ratio);
                  HapticEngine.light();
                  emitFeedback(`🛡️ 本次酒馆会话 AI 力度软倍率已设为 ${Math.round(ratio * 100)}%`);
                }}
                className={`rounded-lg px-2 py-0.5 font-mono text-[9px] font-black transition ${
                  aiIntensityScale === ratio
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'border border-indigo-100 bg-indigo-50/50 text-indigo-700 hover:bg-indigo-100'
                }`}
              >
                {Math.round(ratio * 100)}%
              </button>
            ))}
          </div>
        </div>
        {(() => {
          const points = extractAuditLogIntensityPoints(auditLogs, 20);
          if (points.length === 0) return null;
          const maxVal = Math.max(20, ...points.map((p) => p.value));
          return (
            <div className="space-y-1" data-hardware-sparkline="true">
              <div className="flex items-center justify-between text-[8.5px] font-bold text-slate-400">
                <span>📊 近 {points.length} 次触发强度趋势</span>
                <span className="font-mono">峰值 {Math.max(...points.map((p) => p.value))}</span>
              </div>
              <div className="flex h-10 items-end gap-1 rounded-lg bg-slate-950/90 px-2 py-1.5">
                {points.map((pt) => {
                  const pct = Math.max(12, Math.min(100, Math.round((pt.value / maxVal) * 100)));
                  return (
                    <div
                      key={pt.id}
                      title={`${pt.label} · 强度估算 ${pt.value}${pt.ok ? '' : '（被拒）'}`}
                      className={`flex-1 rounded-t-sm transition-all ${
                        pt.ok ? 'bg-gradient-to-t from-pink-500 to-rose-300' : 'bg-rose-700/75'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      {feedback && (
        <p className="rounded-xl bg-white/90 px-2.5 py-1 text-[9.5px] font-bold text-pink-800 border border-pink-100">
          {feedback}
        </p>
      )}

      {/* 可视化「剧情关键词 / 情绪 → 硬件微反馈」自动化规则卡 */}
      <HardwareTriggerRulesSection onStatusFeedback={onStatusFeedback} />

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
            {!auditPersisted && <span role="status">仅本次会话（未落盘）</span>}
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

const EMOTION_RULE_LABELS: Record<TavernEmotionKey, string> = {
  neutral: '平静',
  smile: '微笑',
  blush: '害羞脸红',
  aroused: '动情亲密',
  angry: '薄怒严厉',
  sad: '委屈难过',
  shocked: '震惊错愕',
  smug: '戏谑调侃',
};

const HardwareTriggerRulesSection: React.FC<{ onStatusFeedback?: (msg: string) => void }> = ({ onStatusFeedback }) => {
  const [open, setOpen] = useState(false);
  const [rules, setRules] = useState<TavernHardwareTriggerRule[]>(() => loadTavernHardwareTriggerRules());
  const [newName, setNewName] = useState('');
  const [newKeywords, setNewKeywords] = useState('');
  const [newIntensity, setNewIntensity] = useState(8);

  const commit = (next: TavernHardwareTriggerRule[], msg?: string) => {
    const saved = saveTavernHardwareTriggerRules(next);
    setRules(saved);
    if (msg) onStatusFeedback?.(msg);
  };

  const enabledCount = rules.filter((r) => r.enabled).length;

  return (
    <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 px-2.5 py-2 space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-[10px] font-black text-rose-800 hover:text-rose-950"
      >
        <span className="flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-rose-500" />
          <span>剧情关键词 / 情绪 → 硬件微反馈规则 ({enabledCount}/{rules.length} 启用)</span>
        </span>
        <span className="text-[9px] font-bold text-rose-500">{open ? '收起' : '展开配置'}</span>
      </button>
      {open && (
        <div className="space-y-2 pt-1">
          <p className="text-[9.5px] leading-relaxed text-slate-500">
            零脚本门槛：开启后当 AI 回复命中情绪或关键词时自动触发单次柔和反馈（单轮最多 1 条，受独立冷却、软衰减与急停硬锁保护）。
          </p>
          <div className="space-y-1.5">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className={`rounded-lg border px-2 py-1.5 text-[10px] ${
                  rule.enabled ? 'border-rose-300 bg-white' : 'border-slate-200/80 bg-white/60 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex min-w-0 flex-1 items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        commit(
                          rules.map((r) => (r.id === rule.id ? { ...r, enabled: checked } : r)),
                          checked ? `⚡ 已启用硬件联动规则「${rule.name}」` : `已暂停规则「${rule.name}」`,
                        );
                      }}
                      className="rounded accent-rose-500"
                    />
                    <span className="truncate font-bold text-slate-800">{rule.name}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => commit(rules.filter((r) => r.id !== rule.id), `已删除规则「${rule.name}」`)}
                    className="text-[9px] font-bold text-slate-400 hover:text-rose-600"
                  >
                    删
                  </button>
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5 text-[9px] text-slate-500">
                  <span>
                    {rule.matchType === 'emotion'
                      ? `情绪：${EMOTION_RULE_LABELS[rule.emotion || 'blush']}`
                      : `关键词：${rule.keywords.join(' / ') || '未填'}`}
                    {' · '}
                    {rule.action === 'ems_wave' ? `波形(${rule.waveName || 'breath'})` : rule.action === 'toy_motor' ? '跳蛋' : `电击(${rule.channel})`}
                    {' · '}
                    {rule.durationSec}s · 冷却 {rule.cooldownSec}s
                  </span>
                  <label className="flex items-center gap-1">
                    <span>强度</span>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={rule.intensity}
                      onChange={(e) => {
                        const nextVal = Math.min(40, Math.max(1, Math.round(Number(e.target.value) || 1)));
                        commit(rules.map((r) => (r.id === rule.id ? { ...r, intensity: nextVal } : r)));
                      }}
                      className="w-11 rounded border border-rose-200 bg-rose-50/40 px-1 py-0.5 text-center font-mono text-[9.5px] font-bold text-rose-700"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-dashed border-rose-200 bg-white/80 p-2 space-y-1.5">
            <div className="text-[9.5px] font-bold text-rose-700">+ 新增自定义关键词微反馈规则</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              <input
                type="text"
                maxLength={32}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="规则名（如：摸头奖励）"
                className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px]"
              />
              <input
                type="text"
                maxLength={80}
                value={newKeywords}
                onChange={(e) => setNewKeywords(e.target.value)}
                placeholder="关键词（逗号分隔）"
                className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px]"
              />
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={newIntensity}
                  onChange={(e) => setNewIntensity(Math.min(40, Math.max(1, Math.round(Number(e.target.value) || 8))))}
                  className="w-14 rounded border border-slate-200 bg-white px-1.5 py-1 text-center font-mono text-[10px]"
                  title="安全强度 (1-40)"
                />
                <button
                  type="button"
                  disabled={!newKeywords.trim()}
                  onClick={() => {
                    const kws = newKeywords.split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean);
                    if (kws.length === 0) return;
                    const created: TavernHardwareTriggerRule = {
                      id: `hw_rule_${Date.now().toString(36)}`,
                      name: newName.trim() || `暗号 · ${kws[0]}`,
                      enabled: true,
                      matchType: 'keyword',
                      keywords: kws,
                      action: 'ems_pulse',
                      channel: 'A',
                      intensity: newIntensity,
                      durationSec: 2,
                      cooldownSec: 30,
                    };
                    commit([created, ...rules], `已新增并启用规则「${created.name}」`);
                    setNewName('');
                    setNewKeywords('');
                  }}
                  className="flex-1 rounded bg-rose-500 px-2 py-1 text-[10px] font-black text-white hover:bg-rose-600 disabled:opacity-40"
                >
                  添加
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
