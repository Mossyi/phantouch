import { formatHardwareStopReport, type HardwareStopDevice, type HardwareStopReport, type HardwareStopResult } from './hardwareStopState';
import { DeviceSystemState, ConnectionMode, SafetyConfig } from '../types';
import { YCYToyProtocol } from './protocol/toyProtocol';
import { YCYEnemaProtocol } from './protocol/enemaProtocol';
import { YCYEMSProtocol } from './protocol/emsProtocol';
import {
  CoyoteV2Protocol,
  CoyoteV3Protocol,
  CoyoteWaveformConverter,
  COYOTE_V2_UUIDS,
  COYOTE_V3_UUIDS,
} from './protocol/coyoteProtocol';
import { EMSWaveEngine } from './protocol/waveEngine';
import { TOY_PATTERNS } from './protocol/toyPatterns';
import { ENEMA_PATTERNS } from './protocol/enemaPatterns';
import { AchievementEngine } from './achievements/achievementEngine';
// Wave 57: BountyQuestEngine 按需在 EMS 实际输出时动态加载，使 App 主入口 index-*.js 彻底清零 tavern-rpg-legacy 静态依赖
import { BLEManager, BLECategory, EMSProtocolVersion } from './bluetooth/bleManager';
import { CivetProtocol, OpossumProtocol } from './protocol/dglabAccessoryProtocol';
import { DeviceSimulator } from './bluetooth/simulator';
import { YCYIMBridgeClient } from './bridge/ycyImClient';
import { DGLabSocketClient } from './bridge/dglabSocketClient';
import { clampOutputToLimit, normalizeFiniteRange, normalizeSafetyLimit, randomIntegerWithinLimits, resolveEnabledEmsCeiling } from './safetyLimits';
import { normalizeSiliconflowTtsModel, normalizeSiliconflowTtsVoice } from './voice/siliconflowTts';
import { resolveVolcenginePlanSttResource } from './voice/volcenginePlanSpeech';
import { parseApiBaseUrl, parseLocalNetworkApiBaseUrl } from './apiBaseUrl';

export type DeviceStateCallback = (state: DeviceSystemState) => void;
export type EmergencyStopCallback = () => void;

/**
 * 电击指令被拒绝的原因。用于把"用户以为在电、其实没有任何输出"这类静默失败变成可见提示。
 * - emergency_lock     全局急停锁处于锁存状态，一切输出被拒
 * - emergency_lock_restored  启动时发现上次会话残留的急停锁仍在生效
 * - no_usable_channel  目标通道的安全上限都是 0（没有任何可用通道）
 * - zero_strength      波形请求时强度为 0 且无法自动起振（最小强度下限也是 0）
 * - write_timeout      硬件写入超时（链路假死），本次输出已放弃
 * - electrode_off      役次元电击器回报该通道电极片未接入，设备不会放电
 */
export type EmsOutputRefusalReason =
  | 'emergency_lock'
  | 'emergency_lock_restored'
  | 'no_usable_channel'
  | 'zero_strength'
  | 'write_timeout'
  | 'electrode_off';

/**
 * 单次硬件写入超时。
 *
 * BLE / 中继链路假死时 `write()` 可能**永不 settle**，而硬件写入是一条 promise 链：
 * 一个不返回的写会让它后面所有指令（包括归零）永久排队，且用户侧没有任何报错 ——
 * 表现为"界面显示 40 档、设备毫无动静、连用滑块归零都没反应"。
 * 超时后放弃本次写入并让队列继续，是这里唯一能自愈的做法。
 */
export class HardwareWriteTimeoutError extends Error {
  public readonly channel: string;
  public readonly timeoutMs: number;
  constructor(channel: string, timeoutMs: number) {
    super(`硬件写入超时（${channel} 通道 ${timeoutMs}ms 未完成），已放弃本次写入以恢复队列`);
    this.name = 'HardwareWriteTimeoutError';
    this.channel = channel;
    this.timeoutMs = timeoutMs;
  }
}
export interface EmsOutputRefusal {
  reason: EmsOutputRefusalReason;
  message: string;
}
export type EmsOutputRefusalCallback = (refusal: EmsOutputRefusal) => void;
class HardwareWriteCancelled extends Error {
  constructor() { super('硬件写入已取消：操作失效、连接变更或急停锁定'); }
}

type HardwareWriteChannel = 'ems' | 'toy' | 'enema' | 'sensor' | 'bridge';

const TOY_PATTERN_ALIASES: Record<string, string> = {
  gentle_wave: 'gentle',
  breathe_pulse: 'breathe',
  warmup_crescendo: 'rollercoaster',
  milking_burst: 'climax_milking',
  turbo_milking: 'climax_milking',
  deep_pulse: 'pulse',
  intermittent_wave: 'wave',
  wild_surge: 'punishment_surge',
  staircase: 'mountain_climb',
  tease_burst: 'rapid_flicker',
};

const ENEMA_PATTERN_ALIASES: Record<string, string> = {
  medium_fill: 'slow_fill',
};

/**
 * 灌肠流程（含 loop 循环）的默认总时长上限。
 * `maxEnemaDurationSec` 只约束"单步"，loop 流程此前可以无限循环注水 ——
 * 无人看守时这是真实风险，所以这里再加一道总量闸门。
 */
const DEFAULT_ENEMA_PATTERN_MAX_TOTAL_SEC = 600;

/**
 * 全局设备与硬件通讯调度中枢
 */
export interface EmsWaveOptions {
  /**
   * 传 false 表示「调用方紧接着会自己设置强度」，请不要自动起振。
   * 用于"先选波形、再发强度包"的调用方（特训营 / 催眠 ASMR / 场景导演），
   * 否则会在真正强度生效前先按最小下限打出一帧多余脉冲。
   */
  autoStartStrength?: boolean;
}

export class DeviceManager {
  private static instance: DeviceManager | null = null;
  private stateCallbacks: DeviceStateCallback[] = [];
  private emergencyCallbacks: EmergencyStopCallback[] = [];

  private bleManagers: Record<BLECategory, BLEManager> = {
    ems: new BLEManager(),
    toy: new BLEManager(),
    enema: new BLEManager(),
    sensor: new BLEManager(),
  };
  private simulator: DeviceSimulator;
  private imClient: YCYIMBridgeClient;
  private dglabClient: DGLabSocketClient;
  private coyoteSeq: number = 0;
  private coyoteStreamTimer: any = null;
  private coyoteStreamStep: number = 0;
  private isCoyoteStreamingBusy: boolean = false;
  /**
   * DG-LAB 扫码模式的波形推流。郊狼只在 APP 波形队列里有数据时放电：
   * 只下发强度（控制滑块、AI 的 set_ems_strength、视觉惩罚等）设备毫无输出。
   * 这里与 BLE 推流一致，按通道每次补 1 秒波形，并把 APP 端缓冲控制在约 1.6 秒内，
   * 停止时配合 clear 指令即可立刻断流。
   */
  private dglabStreamTimer: ReturnType<typeof setInterval> | null = null;
  private dglabStreamStep: Record<'A' | 'B', number> = { A: 0, B: 0 };
  private dglabQueuedUntil: Record<'A' | 'B', number> = { A: 0, B: 0 };
  private isDglabStreamingBusy = false;
  private static readonly DGLAB_CHUNK_FRAMES = 10;
  /**
   * 负鼠震动控制器：B3 只设定通道强度，震动本身要靠每 100ms 一帧的 B0 脉冲数据维持，
   * 与郊狼一样需要推流。opossumCommand 记录最近一次下发的强度，用来识别迟到的旧 B3 回报。
   */
  private opossumStreamTimer: ReturnType<typeof setInterval> | null = null;
  private isOpossumStreamingBusy = false;
  private opossumCommand: { A: number; B: number; at: number } | null = null;
  private static readonly OPOSSUM_ECHO_WINDOW_MS = 400;
  private civetOrientation: 1 | 3 = 1;
  private static readonly DGLAB_REFILL_AHEAD_MS = 600;

  private currentMode: ConnectionMode = 'simulator';
  private safetyConfig: SafetyConfig = {
    maxEmsStrengthA: 200,
    maxEmsStrengthB: 200,
    minEmsStrength: 35,
    maxToyMotorARate: 20,
    maxToyMotorBRate: 2,
    maxToyMotorCRate: 20,
    minToyMotorRate: 1,
    minEnemaDurationSec: 1,
    maxEnemaDurationSec: 60,
    emergencyLock: false,
    vibrationFeedback: true,
    voiceFeedback: true,
    autoPlayVoice: true,
    handsFreeVoiceMode: false,
    sttEngine: 'browser',
    siliconflowSttApiKey: '',
    siliconflowSttModel: 'FunAudioLLM/SenseVoiceSmall',
    volcengineSttApiKey: '',
    volcengineSttAppId: '',
    volcengineSttAccessKey: '',
    volcengineSttResourceId: 'volc.bigasr.auc_turbo',
    openaiSttBaseUrl: 'https://api.openai.com/v1',
    openaiSttApiKey: '',
    openaiSttModel: 'gpt-4o-mini-transcribe',
    voiceCallTurnTiming: 'standard',
    ttsEngine: 'siliconflow',
    siliconflowTtsApiKey: '',
    siliconflowTtsModel: 'FunAudioLLM/CosyVoice2-0.5B',
    siliconflowTtsVoice: 'anna',
    voiceRate: 1.0,
    voicePitch: 1.0,
    voiceGain: 0,
  };

  private currentState: DeviceSystemState;
  private stateListeners: Set<DeviceStateCallback> = new Set();
  private emergencyStopListeners: Set<EmergencyStopCallback> = new Set();
  private outputRefusalListeners: Set<EmsOutputRefusalCallback> = new Set();
  private dglabQrUrlListeners: Set<(qrUrl: string) => void> = new Set();

  private activeToyPatternTimer: any = null;
  private activeEnemaPatternTimer: any = null;
  private activeEmsStopTimers: Record<'A' | 'B', ReturnType<typeof setTimeout> | null> = { A: null, B: null };
  private turboTimer: any = null;
  private enemaOperationTimers: Set<ReturnType<typeof setTimeout>> = new Set();
  private toyOperationGeneration = 0;
  private toyOutputEpoch = 0;
  private enemaOperationGeneration = 0;
  private enemaIdleWaiters = new Set<() => void>();
  private emsOperationGeneration = 0;
  private emsChannelGenerations: Record<'A' | 'B', number> = { A: 0, B: 0 };
  private emergencyStopGeneration = 0;
  private modeGeneration = 0;
  private scheduledOutputStopTimers: Partial<Record<'emsA' | 'emsB' | 'toy', ReturnType<typeof setTimeout>>> = {};
  private scheduledOutputGenerations: Record<'emsA' | 'emsB' | 'toy', number> = { emsA: 0, emsB: 0, toy: 0 };

  /**
   * 下调安全上限的瞬间，设备还没收到停止指令，仍会按旧上限回报输出。
   * 这里记录「下调前已被授权的输出强度」并开启一个短暂窗口，让看门狗能区分
   * 「停止指令送达前的残留上报」与「设备真的超限输出」：
   * 窗口内不超过旧授权值的回报被忽略；超过旧授权值的回报仍然立刻锁急停；
   * 窗口结束后恢复严格判定，避免放过真正卡住的设备。
   */
  private static readonly EMS_STALE_REPORT_GRACE_MS = 3000;
  private electrodeOffNotifiedAt: Record<'A' | 'B', number> = { A: 0, B: 0 };
  private emsStaleReportGraceUntil = 0;
  private emsStaleAuthorizedCeilingA = 0;
  private emsStaleAuthorizedCeilingB = 0;

  private hardwareWriteQueues: Record<HardwareWriteChannel, Promise<void>> = {
    ems: Promise.resolve(),
    toy: Promise.resolve(),
    enema: Promise.resolve(),
    sensor: Promise.resolve(),
    bridge: Promise.resolve(),
  };
  private hardwareWriteGenerations: Record<HardwareWriteChannel, number> = {
    ems: 0,
    toy: 0,
    enema: 0,
    sensor: 0,
    bridge: 0,
  };
  /** 单次硬件写入的超时；超时即放弃该次写入并恢复队列（见 HardwareWriteTimeoutError）。 */
  private hardwareWriteTimeoutMs = 6000;
  private inFlightHardwareWrites = new Map<Promise<void>, HardwareWriteChannel>();
  private lastEmergencyStopReport?: HardwareStopReport;
  private pendingEmergencyStop?: Promise<HardwareStopReport>;
  private unconfirmedStops = new Set<HardwareStopDevice>();
  private bridgeOpEpoch = Date.now();
  private coyoteLimitsReady = false;
  private coyoteLimitRevision = 0;
  private coyoteStopAck?: { seq: number; connection?: number; complete: () => void };

  getEmergencyStopEpoch(): number { return this.emergencyStopGeneration; }

  getLastEmergencyStopReport(): HardwareStopReport | undefined {
    return this.lastEmergencyStopReport ? structuredClone(this.lastEmergencyStopReport) : undefined;
  }

  private latchUnconfirmedStop() {
    if (this.safetyConfig.emergencyLock) return;
    this.safetyConfig = { ...this.safetyConfig, emergencyLock: true };
    this.suppressReentrantEmergencyStop = true;
    try { this.notifyEmergencyStop(); } finally { this.suppressReentrantEmergencyStop = false; }
  }

  private captureOutputLease(channel: HardwareWriteChannel, allowWhileLocked = false): () => boolean {
    const emergency = this.emergencyStopGeneration;
    const mode = this.modeGeneration;
    const ble = channel === 'bridge' ? undefined : this.bleManagers[channel];
    const connection = ble?.getConnectionGeneration?.();
    return () => emergency === this.emergencyStopGeneration && mode === this.modeGeneration
      && (!ble || connection === ble.getConnectionGeneration?.())
      && (allowWhileLocked || (!this.safetyConfig.emergencyLock && !this.pendingEmergencyStop));
  }

  private constructor() {
    this.simulator = new DeviceSimulator();
    this.imClient = new YCYIMBridgeClient();
    this.dglabClient = new DGLabSocketClient({
      onStatusChange: (status, detail) => {
        if (this.currentMode !== 'dglab') return;
        if (status === 'connected') {
          this.currentState.connectionStatus = 'connected';
          this.currentState.deviceName = 'DG-LAB 郊狼 App 互联中继';
          this.currentState.deviceId = this.dglabClient.getTargetId();
          this.currentState.lastHeartbeat = Date.now();
        } else if (status === 'waiting_pair') {
          this.stopDglabStreamLoop();
          this.clearEmsOperations();
          this.invalidateScheduledOutputStop('ems');
          this.currentState.ems.strengthA = 0;
          this.currentState.ems.strengthB = 0;
          this.currentState.ems.activeWaveA = null;
          this.currentState.ems.activeWaveB = null;
          this.currentState.ems.isShocking = false;
          this.currentState.connectionStatus = 'connecting';
          this.currentState.deviceName = detail || '等待 DG-LAB App 扫码绑定';
        } else if (status === 'disconnected') {
          this.stopDglabStreamLoop();
          this.clearEmsOperations();
          this.invalidateScheduledOutputStop('ems');
          this.currentState.ems.strengthA = 0;
          this.currentState.ems.strengthB = 0;
          this.currentState.ems.activeWaveA = null;
          this.currentState.ems.activeWaveB = null;
          this.currentState.ems.isShocking = false;
          this.currentState.connectionStatus = 'disconnected';
          this.currentState.deviceName = 'DG-LAB WebSocket 已断开';
        } else if (status === 'error') {
          this.stopDglabStreamLoop();
          this.clearEmsOperations();
          this.invalidateScheduledOutputStop('ems');
          this.currentState.ems.strengthA = 0;
          this.currentState.ems.strengthB = 0;
          this.currentState.ems.activeWaveA = null;
          this.currentState.ems.activeWaveB = null;
          this.currentState.ems.isShocking = false;
          this.currentState.connectionStatus = 'error';
          this.currentState.deviceName = detail || 'DG-LAB 连接异常';
        }
        this.notifyState();
      },
      onQrUrlUpdate: (qrUrl) => {
        if (this.currentMode !== 'dglab') return;
        this.dglabQrUrlListeners.forEach((cb) => {
          try { cb(qrUrl); } catch {}
        });
      },
      onStrengthUpdate: (strengthA, strengthB, limitA, limitB) => {
        if (this.currentMode !== 'dglab') return;
        const reportedA = typeof strengthA === 'number' && Number.isFinite(strengthA) ? strengthA : 0;
        const reportedB = typeof strengthB === 'number' && Number.isFinite(strengthB) ? strengthB : 0;
        if (this.safetyConfig.emergencyLock) {
          const nonStaleA = reportedA > 0 && !this.isEmsStaleReport('A', reportedA);
          const nonStaleB = reportedB > 0 && !this.isEmsStaleReport('B', reportedB);
          if (nonStaleA || nonStaleB) {
            void this.dglabClient.emergencyStop().catch(() => undefined);
          }
          this.currentState.ems.strengthA = 0;
          this.currentState.ems.strengthB = 0;
          this.currentState.ems.isShocking = false;
          if (typeof limitA === 'number' && Number.isFinite(limitA)) this.currentState.ems.limitA = limitA;
          if (typeof limitB === 'number' && Number.isFinite(limitB)) this.currentState.ems.limitB = limitB;
          this.currentState.lastHeartbeat = Date.now();
          this.notifyState();
          return;
        }
        // 安全限制：DG-Lab 回报也必须经过上限校验与急停锁逻辑
        if (typeof strengthA === 'number' && Number.isFinite(strengthA)) {
          if (strengthA > 0) {
            const overLimitA = strengthA > this.safetyConfig.maxEmsStrengthA;
            if (!(overLimitA && this.isEmsStaleReport('A', strengthA))) {
              this.currentState.ems.strengthA = Math.min(200, Math.round(strengthA));
              if (overLimitA && !this.safetyConfig.emergencyLock) {
                this.currentState.connectionStatus = 'error';
                void this.latchEmergencyStop();
                return;
              }
            }
          } else {
            this.currentState.ems.strengthA = 0;
          }
        }
        if (typeof strengthB === 'number' && Number.isFinite(strengthB)) {
          if (strengthB > 0) {
            const overLimitB = strengthB > this.safetyConfig.maxEmsStrengthB;
            if (!(overLimitB && this.isEmsStaleReport('B', strengthB))) {
              this.currentState.ems.strengthB = Math.min(200, Math.round(strengthB));
              if (overLimitB && !this.safetyConfig.emergencyLock) {
                this.currentState.connectionStatus = 'error';
                void this.latchEmergencyStop();
                return;
              }
            }
          } else {
            this.currentState.ems.strengthB = 0;
          }
        }
        if (typeof limitA === 'number' && Number.isFinite(limitA)) this.currentState.ems.limitA = limitA;
        if (typeof limitB === 'number' && Number.isFinite(limitB)) this.currentState.ems.limitB = limitB;
        this.currentState.ems.isShocking = this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0;
        this.currentState.lastHeartbeat = Date.now();
        this.notifyState();
      },
    });

    this.currentState = this.simulator.getState();

    // 订阅模拟器状态
    this.simulator.subscribe((simState) => {
      if (this.currentMode === 'simulator') {
        this.currentState.batteryLevel = simState.batteryLevel;
        this.currentState.lastHeartbeat = simState.lastHeartbeat;
        this.currentState.enema.pressureA = simState.enema.pressureA;
        this.currentState.enema.pressureB = simState.enema.pressureB;
        this.currentState.enema.battery = simState.enema.battery;
        this.notifyState();
      }
    });

    // 绑定多设备蓝牙监听
    Object.entries(this.bleManagers).forEach(([key, manager]) => {
      const category = key as BLECategory;
      manager.onNotify((bytes) => {
        this.handleBleNotify(bytes, category);
      });
      manager.onDisconnect(() => {
        // 先标记本设备已物理断开，再执行 emergencyStop，避免已断连设备被误判为「待确认停止」导致永久急停死锁
        this.currentState.devices[category].isConnected = false;
        this.currentState.devices[category].name = null;
        if (category === 'sensor') this.currentState.sensor = { pressureKpa: 0, isReporting: false, battery: 0 };
        if (category === 'toy') this.currentState.toy.protocol = undefined;
        // H1 修复：意外断连时清除所有后台定时器并重置硬件输出状态，并通知上层引擎中止
        void this.emergencyStop().catch(() => {});
        if (!this.suppressReentrantEmergencyStop) {
          this.suppressReentrantEmergencyStop = true;
          try {
            this.notifyEmergencyStop();
          } finally {
            this.suppressReentrantEmergencyStop = false;
          }
        }
        this.updateGlobalConnectionStatus();
        this.notifyState();
      });
    });
  }

  static getInstance(): DeviceManager {
    const g = typeof globalThis !== 'undefined' ? (globalThis as any) : (window as any);
    if (!g.__YCY_DEVICE_MANAGER__) {
      g.__YCY_DEVICE_MANAGER__ = new DeviceManager();
    }
    return g.__YCY_DEVICE_MANAGER__;
  }

  subscribeState(cb: DeviceStateCallback): () => void {
    this.stateListeners.add(cb);
    cb(this.getState());
    return () => this.stateListeners.delete(cb);
  }

  subscribeEmergencyStop(cb: EmergencyStopCallback): () => void {
    this.emergencyStopListeners.add(cb);
    return () => this.emergencyStopListeners.delete(cb);
  }

  /**
   * 订阅"电击指令被拒绝"事件。UI 用它把静默失败变成可见提示：
   * 拒绝路径返回的是字符串而不是抛异常，`void x.setEmsStrength(...).catch(...)` 这类
   * 调用方式永远收不到任何反馈，用户只会觉得"点了没反应"。
   */
  subscribeOutputRefusal(cb: EmsOutputRefusalCallback): () => void {
    this.outputRefusalListeners.add(cb);
    return () => {
      this.outputRefusalListeners.delete(cb);
    };
  }

  private reportOutputRefusal(reason: EmsOutputRefusalReason, message: string) {
    if (this.outputRefusalListeners.size === 0) return;
    const refusal: EmsOutputRefusal = { reason, message };
    this.outputRefusalListeners.forEach((cb) => {
      try {
        cb(refusal);
      } catch (error) {
        console.error('电击拒绝订阅回调执行失败:', error);
      }
    });
  }

  private notifyEmergencyStop() {
    this.emergencyStopListeners.forEach((cb) => {
      try {
        cb();
      } catch (error) {
        console.error('急停订阅回调执行失败:', error);
      }
    });
  }

  private notifyState() {
    const s = this.getState();
    this.stateListeners.forEach((cb) => {
      try {
        cb(s);
      } catch (error) {
        console.error('设备状态订阅回调执行失败:', error);
      }
    });
  }

  getState(): DeviceSystemState {
    return JSON.parse(JSON.stringify(this.currentState));
  }

  getSafetyConfig(): SafetyConfig {
    return { ...this.safetyConfig };
  }

  updateSafetyConfig(config: Partial<SafetyConfig>) {
    const wasEmergencyLocked = this.safetyConfig.emergencyLock;
    const previousMaxEnemaDuration = this.safetyConfig.maxEnemaDurationSec;
    const next = { ...this.safetyConfig, ...config };
    next.maxEmsStrengthA = normalizeSafetyLimit(next.maxEmsStrengthA, this.safetyConfig.maxEmsStrengthA, 200);
    next.maxEmsStrengthB = normalizeSafetyLimit(next.maxEmsStrengthB, this.safetyConfig.maxEmsStrengthB, 200);
    next.maxToyMotorARate = normalizeSafetyLimit(next.maxToyMotorARate, this.safetyConfig.maxToyMotorARate, 20);
    next.maxToyMotorBRate = normalizeSafetyLimit(next.maxToyMotorBRate, this.safetyConfig.maxToyMotorBRate, 20);
    next.maxToyMotorCRate = normalizeSafetyLimit(next.maxToyMotorCRate, this.safetyConfig.maxToyMotorCRate, 20);
    // 随机下限以"已启用的最强通道"为准。只贴一路电极片的用户会把另一路设为 0，
    // 若按两路最小值钳制，随机下限会被一并清零，所有随机电击玩法静默失效。
    const enabledEmsCeiling = resolveEnabledEmsCeiling(next.maxEmsStrengthA, next.maxEmsStrengthB, 200);
    next.minEmsStrength = normalizeSafetyLimit(next.minEmsStrength, this.safetyConfig.minEmsStrength, enabledEmsCeiling);
    const availableToyMaximum = Math.max(next.maxToyMotorARate, next.maxToyMotorBRate, next.maxToyMotorCRate);
    next.minToyMotorRate = normalizeSafetyLimit(next.minToyMotorRate, this.safetyConfig.minToyMotorRate, availableToyMaximum);
    next.maxEnemaDurationSec = normalizeSafetyLimit(next.maxEnemaDurationSec, this.safetyConfig.maxEnemaDurationSec, 60);
    next.minEnemaDurationSec = normalizeSafetyLimit(next.minEnemaDurationSec, this.safetyConfig.minEnemaDurationSec, next.maxEnemaDurationSec);
    next.voiceRate = normalizeFiniteRange(next.voiceRate, this.safetyConfig.voiceRate, 0.5, 2);
    next.voicePitch = normalizeFiniteRange(next.voicePitch, this.safetyConfig.voicePitch, 0.5, 2);
    next.voiceGain = normalizeFiniteRange(next.voiceGain, this.safetyConfig.voiceGain, -10, 10);
    next.emergencyLock = next.emergencyLock === true || (wasEmergencyLocked && Boolean(this.pendingEmergencyStop)) || this.unconfirmedStops.size > 0;
    next.vibrationFeedback = next.vibrationFeedback !== false;
    next.voiceFeedback = next.voiceFeedback !== false;
    next.autoPlayVoice = next.autoPlayVoice !== false;
    next.handsFreeVoiceMode = next.handsFreeVoiceMode === true;
    if (!['browser', 'siliconflow', 'volcengine', 'openai'].includes(next.sttEngine)) {
      next.sttEngine = this.safetyConfig.sttEngine;
    }
    next.siliconflowSttApiKey = String(next.siliconflowSttApiKey || '').trim().slice(0, 1000);
    next.siliconflowSttModel = ['FunAudioLLM/SenseVoiceSmall', 'TeleAI/TeleSpeechASR'].includes(String(next.siliconflowSttModel))
      ? String(next.siliconflowSttModel)
      : 'FunAudioLLM/SenseVoiceSmall';
    next.volcengineSttApiKey = String(next.volcengineSttApiKey || '').trim().slice(0, 1000);
    next.volcengineSttAppId = String(next.volcengineSttAppId || '').trim().slice(0, 200);
    next.volcengineSttAccessKey = String(next.volcengineSttAccessKey || '').trim().slice(0, 1000);
    next.volcengineSttResourceId = resolveVolcenginePlanSttResource(next.volcengineSttResourceId);
    // 只接受 HTTPS，或局域网内的 HTTP（本地 Whisper 服务）；非法地址回退上一次的有效值
    const sttBaseUrl = parseApiBaseUrl(next.openaiSttBaseUrl) ?? parseLocalNetworkApiBaseUrl(next.openaiSttBaseUrl);
    next.openaiSttBaseUrl = sttBaseUrl ?? (this.safetyConfig.openaiSttBaseUrl || 'https://api.openai.com/v1');
    next.openaiSttApiKey = String(next.openaiSttApiKey || '').trim().slice(0, 1000);
    next.openaiSttModel = String(next.openaiSttModel || '').trim().slice(0, 200) || 'gpt-4o-mini-transcribe';
    if (!['fast', 'standard', 'patient'].includes(String(next.voiceCallTurnTiming))) {
      next.voiceCallTurnTiming = 'standard';
    }
    if (!['siliconflow', 'volcengine_tts', 'edge_neural', 'browser_native'].includes(next.ttsEngine)) {
      next.ttsEngine = this.safetyConfig.ttsEngine;
    }
    if (next.siliconflowTtsModel !== undefined) {
      next.siliconflowTtsModel = normalizeSiliconflowTtsModel(next.siliconflowTtsModel);
    }
    if (next.siliconflowTtsApiKey !== undefined) {
      next.siliconflowTtsApiKey = String(next.siliconflowTtsApiKey).trim().slice(0, 1000);
    }
    if (next.siliconflowTtsVoice !== undefined) {
      next.siliconflowTtsVoice = normalizeSiliconflowTtsVoice(next.siliconflowTtsVoice);
    }
    if (next.volcengineTtsResourceId !== undefined) {
      next.volcengineTtsResourceId = String(next.volcengineTtsResourceId).trim().slice(0, 200) || 'seed-tts-2.0';
    }
    if (next.volcengineTtsVoice !== undefined) {
      next.volcengineTtsVoice = String(next.volcengineTtsVoice).trim().slice(0, 200) || 'zh_female_vv_uranus_bigtts';
    }
    const prevMaxA = this.safetyConfig.maxEmsStrengthA;
    const prevMaxB = this.safetyConfig.maxEmsStrengthB;
    this.safetyConfig = next;
    if (!wasEmergencyLocked && this.safetyConfig.emergencyLock) {
      const stopPromise = this.emergencyStop();
      if (!this.suppressReentrantEmergencyStop) {
        this.suppressReentrantEmergencyStop = true;
        try {
          this.notifyEmergencyStop();
        } finally {
          this.suppressReentrantEmergencyStop = false;
        }
      }
      void stopPromise;
      return;
    }

    const shouldSyncLimits =
      (next.maxEmsStrengthA !== prevMaxA || next.maxEmsStrengthB !== prevMaxB || (wasEmergencyLocked && !next.emergencyLock))
      && this.currentMode === 'ble'
      && this.bleManagers.ems.isConnected()
      && this.bleManagers.ems.getEmsProtocolVersion() === 'coyote_v3';
    const syncLimits = () => {
      if (!shouldSyncLimits || this.safetyConfig.emergencyLock) return;
      void this.syncCoyoteV3HardwareLimits().catch((error) => {
        if (!(error instanceof HardwareWriteCancelled)) void this.latchEmergencyStop();
      });
    };
    if (shouldSyncLimits) this.coyoteLimitsReady = false;

    const outputExceedsNewLimit = this.currentState.ems.strengthA > next.maxEmsStrengthA
      || this.currentState.ems.strengthB > next.maxEmsStrengthB
      || this.currentState.toy.motorA > next.maxToyMotorARate
      || this.currentState.toy.motorB > next.maxToyMotorBRate
      || this.currentState.toy.motorC > next.maxToyMotorCRate
      || (
        next.maxEnemaDurationSec < previousMaxEnemaDuration
        && (next.maxEnemaDurationSec === 0 || this.currentState.enema.activePattern !== null || this.currentState.enema.peristalticState !== 0 || this.currentState.enema.waterPumpState !== 0)
      );
    if (outputExceedsNewLimit) {
      // A lowered safety ceiling takes effect immediately. Stopping is safer
      // than briefly resending another channel's stale, now-over-limit value.
      // 先登记旧授权值并同步归零本地输出状态，再通知上层子系统，避免 stopActiveSubsystems 重入 updateSafetyConfig 引发同步死循环栈溢出。
      this.markEmsStaleReportGrace();
      const stopPromise = this.emergencyStop();
      if (!this.suppressReentrantEmergencyStop) {
        this.suppressReentrantEmergencyStop = true;
        try {
          this.notifyEmergencyStop();
        } finally {
          this.suppressReentrantEmergencyStop = false;
        }
      }
      void stopPromise.then(syncLimits);
    } else syncLimits();
  }

  getRandomEmsStrength(maxAllowed: number = 200): number {
    // 取已启用的最强通道：单通道用户（另一路上限为 0）不应因此完全取不到强度。
    // 上限为 0 的通道由 setEmsStrength 的按通道夹取保证不会被输出。
    const maximum = Math.min(
      normalizeSafetyLimit(maxAllowed, 0, 200),
      resolveEnabledEmsCeiling(this.safetyConfig.maxEmsStrengthA, this.safetyConfig.maxEmsStrengthB, 200),
    );
    return randomIntegerWithinLimits(this.safetyConfig.minEmsStrength, maximum, 200);
  }

  getRandomEmsStrengthInConfiguredRange(): number {
    const maximum = resolveEnabledEmsCeiling(
      this.safetyConfig.maxEmsStrengthA,
      this.safetyConfig.maxEmsStrengthB,
      200,
    );
    return randomIntegerWithinLimits(this.safetyConfig.minEmsStrength, maximum, 200);
  }

  getRandomToyMotorRate(channel: 'A' | 'B' | 'C', maxAllowed: number = 20): number {
    const channelMaximum = channel === 'A'
      ? this.safetyConfig.maxToyMotorARate
      : channel === 'B'
        ? this.safetyConfig.maxToyMotorBRate
        : this.safetyConfig.maxToyMotorCRate;
    const maximum = Math.min(normalizeSafetyLimit(maxAllowed, 0, 20), channelMaximum);
    return randomIntegerWithinLimits(this.safetyConfig.minToyMotorRate, maximum, 20);
  }

  getRandomEnemaDuration(maxAllowed: number = 60): number {
    const maximum = Math.min(
      normalizeSafetyLimit(maxAllowed, 0, 60),
      this.safetyConfig.maxEnemaDurationSec,
    );
    return randomIntegerWithinLimits(this.safetyConfig.minEnemaDurationSec, maximum, 60);
  }

  private enqueueHardwareWrite(
    channel: HardwareWriteChannel,
    write: (eligible: () => boolean) => Promise<void>,
    supersedePending: boolean = false,
    allowWhileLocked = false,
  ): Promise<void> {
    if (supersedePending) this.hardwareWriteGenerations[channel]++;
    const generation = this.hardwareWriteGenerations[channel];
    const lease = this.captureOutputLease(channel, allowWhileLocked);
    const eligible = () => lease() && generation === this.hardwareWriteGenerations[channel];
    const guardedWrite = async () => {
      if (!eligible()) throw new HardwareWriteCancelled();
      const raw = write(eligible);
      this.inFlightHardwareWrites.set(raw, channel);
      void raw.then(() => this.inFlightHardwareWrites.delete(raw), () => this.inFlightHardwareWrites.delete(raw));
      await this.withWriteTimeout(channel, raw, generation);
      if (!eligible()) throw new HardwareWriteCancelled();
    };
    const pending = this.hardwareWriteQueues[channel].then(guardedWrite, guardedWrite);
    // 队列必须无条件能继续。单次写入超时在真正开始执行时才启动，
    // 避免排在后面的指令因为等待前面写入而在队列中误超时。
    this.hardwareWriteQueues[channel] = pending.catch(() => undefined);
    return pending;
  }

  /** 调整单次硬件写入的超时（毫秒）。主要供测试与现场排障使用。 */
  setHardwareWriteTimeoutMs(ms: number) {
    this.hardwareWriteTimeoutMs = normalizeFiniteRange(ms, this.hardwareWriteTimeoutMs, 200, 60_000);
  }

  getHardwareWriteTimeoutMs(): number {
    return this.hardwareWriteTimeoutMs;
  }

  private withWriteTimeout(
    channel: HardwareWriteChannel,
    pending: Promise<void>,
    generation: number,
  ): Promise<void> {
    const timeoutMs = this.hardwareWriteTimeoutMs;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        // 作废本通道后续排队中的旧写入，避免它们在同一时间窗里补发过时指令。
        if (generation === this.hardwareWriteGenerations[channel]) {
          this.hardwareWriteGenerations[channel]++;
        }
        reject(new HardwareWriteTimeoutError(channel, timeoutMs));
      }, timeoutMs);
    });
    return Promise.race([pending, timeout]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  private sendPacketWithTimeout(promise: Promise<void>, timeoutMs: number = Math.max(50, Math.min(2500, this.hardwareWriteTimeoutMs))): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`BLE 停止写入超时 (${timeoutMs}ms)`));
      }, timeoutMs);
    });
    return Promise.race([promise, timeout]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  /**
   * 绕过写队列直发 EMS 停止包。写队列被卡住时，急停必须仍然有效，
   * 所以这里直接调用 BLEManager，不经 enqueueHardwareWrite，并带硬超时防止半死链路卡死急停。
   */
  private async sendDirectEmsStop(): Promise<void> {
    if (this.currentMode !== 'ble' || !this.bleManagers.ems.isConnected()) return;
    const ver = this.bleManagers.ems.getEmsProtocolVersion();
    const packet = ver === 'coyote_v2'
      ? CoyoteV2Protocol.buildStopPacket()
      : ver === 'coyote_v3'
        ? CoyoteV3Protocol.buildStopPacket(this.nextCoyoteSeq())
        : ver === 'v1'
          ? YCYEMSProtocol.buildV1StopPacket()
          : YCYEMSProtocol.buildStopPacket();
    await this.sendPacketWithTimeout(this.bleManagers.ems.sendPacket(packet));
  }

  /**
   * EMS 写入超时不是取消：撤销后续写权限，并锁存至设备确认或人工处置。
   */
  private async handleEmsWriteTimeout(error: HardwareWriteTimeoutError): Promise<never> {
    this.currentState.ems.strengthA = 0;
    this.currentState.ems.strengthB = 0;
    this.currentState.ems.isShocking = false;
    this.stopCoyoteStreamLoop();
    this.notifyState();
    this.reportOutputRefusal('write_timeout', error.message);
    // A timeout is not cancellation. Preserve the lock until the transport can prove the stop.
    await this.latchEmergencyStop();
    throw error;
  }

  private invalidateQueuedHardwareWrites(): void {
    (Object.keys(this.hardwareWriteGenerations) as HardwareWriteChannel[]).forEach((channel) => {
      this.hardwareWriteGenerations[channel]++;
      this.hardwareWriteQueues[channel] = Promise.resolve();
    });
  }

  /**
   * 记录下调上限前已被授权的 EMS 输出强度，并开启残留上报豁免窗口。
   */
  private markEmsStaleReportGrace() {
    this.emsStaleAuthorizedCeilingA = Math.max(this.emsStaleAuthorizedCeilingA, this.currentState.ems.strengthA);
    this.emsStaleAuthorizedCeilingB = Math.max(this.emsStaleAuthorizedCeilingB, this.currentState.ems.strengthB);
    this.emsStaleReportGraceUntil = Date.now() + DeviceManager.EMS_STALE_REPORT_GRACE_MS;
  }

  /**
   * 判断某次 EMS 强度回报是否属于「停止指令送达前的残留上报」。
   * 仅在下调上限后的短窗口内、且数值不超过旧授权值时为真；
   * 超过旧授权值（设备真的跑飞）或窗口已过，都按正常超限处理。
   */
  private isEmsStaleReport(channel: 'A' | 'B', reportedStrength: number): boolean {
    if (Date.now() >= this.emsStaleReportGraceUntil) {
      if (this.emsStaleReportGraceUntil !== 0) {
        this.emsStaleReportGraceUntil = 0;
        this.emsStaleAuthorizedCeilingA = 0;
        this.emsStaleAuthorizedCeilingB = 0;
      }
      return false;
    }
    const authorized = channel === 'A' ? this.emsStaleAuthorizedCeilingA : this.emsStaleAuthorizedCeilingB;
    return reportedStrength <= authorized;
  }

  private suppressReentrantEmergencyStop = false;

  async latchEmergencyStop(recordAchievement: boolean = false): Promise<string> {
    if (!this.safetyConfig.emergencyLock) {
      this.safetyConfig = { ...this.safetyConfig, emergencyLock: true };
    }
    this.suppressReentrantEmergencyStop = true;
    try {
      this.notifyEmergencyStop();
    } finally {
      this.suppressReentrantEmergencyStop = false;
    }
    return await this.emergencyStop(recordAchievement);
  }

  private clearToyOperations() {
    this.toyOperationGeneration++;
    if (this.activeToyPatternTimer) clearTimeout(this.activeToyPatternTimer);
    if (this.turboTimer) clearTimeout(this.turboTimer);
    this.activeToyPatternTimer = null;
    this.turboTimer = null;
  }

  private async syncCoyoteV3HardwareLimits(): Promise<void> {
    if (this.currentMode !== 'ble' || !this.bleManagers.ems.isConnected()) return;
    if (this.bleManagers.ems.getEmsProtocolVersion() !== 'coyote_v3') return;
    const revision = ++this.coyoteLimitRevision;
    this.coyoteLimitsReady = false;
    const limitA = Math.max(0, Math.min(200, Math.floor(this.safetyConfig.maxEmsStrengthA)));
    const limitB = Math.max(0, Math.min(200, Math.floor(this.safetyConfig.maxEmsStrengthB)));
    const packet = CoyoteV3Protocol.buildBFPacket(limitA, limitB, 128, 128, 128, 128);
    await this.enqueueHardwareWrite('ems', (eligible) => this.bleManagers.ems.sendPacket(packet, undefined, undefined, eligible, true));
    if (revision === this.coyoteLimitRevision) this.coyoteLimitsReady = true;
  }

  private clearEmsOperations(channel: 'A' | 'B' | 'AB' = 'AB') {
    this.emsOperationGeneration++;
    const channels: Array<'A' | 'B'> = channel === 'AB' ? ['A', 'B'] : [channel];
    for (const ch of channels) {
      this.emsChannelGenerations[ch]++;
      if (this.activeEmsStopTimers[ch]) {
        clearTimeout(this.activeEmsStopTimers[ch]!);
        this.activeEmsStopTimers[ch] = null;
      }
    }
  }

  private invalidateScheduledOutputStop(outputType: 'ems' | 'toy', channel: 'A' | 'B' | 'AB' = 'AB') {
    const keys: Array<'emsA' | 'emsB' | 'toy'> = outputType === 'toy'
      ? ['toy']
      : (channel === 'A' ? ['emsA'] : channel === 'B' ? ['emsB'] : ['emsA', 'emsB']);
    for (const key of keys) {
      const timer = this.scheduledOutputStopTimers[key];
      if (timer) clearTimeout(timer);
      delete this.scheduledOutputStopTimers[key];
      this.scheduledOutputGenerations[key]++;
    }
  }

  scheduleOutputStop(outputType: 'ems' | 'toy', durationSec: number, channel: 'A' | 'B' | 'AB' = 'AB'): void {
    this.assertFiniteNumber(durationSec, '定时停止时长');
    const boundedDuration = Math.max(1, Math.min(3600, Math.round(durationSec)));
    this.invalidateScheduledOutputStop(outputType, channel);
    const keys: Array<{ key: 'emsA' | 'emsB' | 'toy'; stopCh?: 'A' | 'B' }> = outputType === 'toy'
      ? [{ key: 'toy' }]
      : (channel === 'A' ? [{ key: 'emsA', stopCh: 'A' }] : channel === 'B' ? [{ key: 'emsB', stopCh: 'B' }] : [{ key: 'emsA', stopCh: 'A' }, { key: 'emsB', stopCh: 'B' }]);
    for (const entry of keys) {
      const generation = this.scheduledOutputGenerations[entry.key];
      this.scheduledOutputStopTimers[entry.key] = setTimeout(() => {
        if (generation !== this.scheduledOutputGenerations[entry.key]) return;
        delete this.scheduledOutputStopTimers[entry.key];
        const stopPromise = entry.stopCh
          ? this.setEmsStrength(entry.stopCh, 0)
          : this.stopToy();
        void stopPromise.catch((error) => {
          console.warn(`${entry.key} 定时停止失败:`, error);
          void this.latchEmergencyStop();
        });
      }, boundedDuration * 1000);
    }
  }

  private clearEnemaOperations() {
    this.enemaOperationGeneration++;
    if (this.activeEnemaPatternTimer) clearTimeout(this.activeEnemaPatternTimer);
    this.activeEnemaPatternTimer = null;
    this.enemaOperationTimers.forEach((timer) => clearTimeout(timer));
    this.enemaOperationTimers.clear();
  }

  private scheduleEnemaOperation(callback: () => void, delayMs: number) {
    const timer = setTimeout(() => {
      this.enemaOperationTimers.delete(timer);
      callback();
    }, delayMs);
    this.enemaOperationTimers.add(timer);
  }

  private assertFiniteNumber(value: number, label: string): number {
    if (!Number.isFinite(value)) throw new Error(`${label}必须是有效数字`);
    return value;
  }

  private getWaveModeIndex(waveName: string | null): number {
    if (!waveName) return 1;
    const index = EMSWaveEngine.getAllWaves().findIndex((wave) => wave.id === waveName);
    return index < 0 ? 1 : (index % 16) + 1;
  }

  async connectBridge(connectCode: string, bridgeUrl: string = 'http://localhost:3001'): Promise<void> {
    const parsed = YCYIMBridgeClient.parseConnectCode(connectCode);
    if (!parsed) throw new Error('连接码格式错误，应为“UID Token”');
    if (this.currentMode !== 'bridge') await this.switchMode('bridge');
    const modeGen = this.modeGeneration;

    this.currentState.connectionStatus = 'connecting';
    this.notifyState();
    try {
      this.imClient.setBridgeUrl(bridgeUrl);
      const loggedIn = await this.imClient.loginBridge(parsed.rawUserId, parsed.token);
      if (modeGen !== this.modeGeneration || this.currentMode !== 'bridge') return;
      if (!loggedIn) throw new Error('API Bridge 登录失败，请确认本地服务已启动且连接码有效');
      const status = await this.imClient.getStatus();
      if (modeGen !== this.modeGeneration || this.currentMode !== 'bridge') return;
      if (!status.isReady) throw new Error('API Bridge 已响应，但腾讯 IM 尚未就绪');

      this.currentMode = 'bridge';
      this.currentState.connectionMode = 'bridge';
      this.currentState.connectionStatus = 'connected';
      this.currentState.deviceName = '役次元官方 API Bridge';
      this.currentState.deviceId = String(status.config?.uid || parsed.uid);
      this.currentState.lastHeartbeat = Date.now();
      this.notifyState();

      try {
        const wsUrl = new URL(this.imClient.getBridgeUrl());
        wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:';
        await this.imClient.connectWebSocket(wsUrl.toString(), (message) => {
          if (this.currentMode !== 'bridge' || modeGen !== this.modeGeneration) return;
          if (message?.type === 'heartbeat') {
            this.currentState.lastHeartbeat = Date.now();
            this.currentState.connectionStatus = message.data?.isReady === false ? 'error' : 'connected';
            this.notifyState();
          } else if (message?.type === 'status' && message.data) {
            this.currentState.connectionStatus = message.data.isReady === false ? 'error' : 'connected';
            this.notifyState();
          }
        });
      } catch {
        // HTTP API 已可用时，WebSocket 仅作为可选的实时状态通道。
      }
    } catch (error) {
      if (modeGen === this.modeGeneration && this.currentMode === 'bridge') {
        this.currentState.connectionStatus = 'error';
        this.notifyState();
      }
      throw error;
    }
  }

  async connectDGLabSocket(wsUrl: string = 'ws://127.0.0.1:5678'): Promise<string> {
    if (this.currentMode !== 'dglab') await this.switchMode('dglab');
    const modeGen = this.modeGeneration;
    this.currentState.connectionMode = 'dglab';
    this.currentState.connectionStatus = 'connecting';
    this.currentState.deviceName = '正在连接 DG-LAB 服务器...';
    this.notifyState();
    try {
      const qrUrl = await this.dglabClient.connect(wsUrl);
      if (modeGen !== this.modeGeneration || this.currentMode !== 'dglab') {
        this.dglabClient.disconnect();
        throw new Error('连接模式已切换，已取消 DG-LAB 连接');
      }
      this.currentState.lastHeartbeat = Date.now();
      this.notifyState();
      return qrUrl;
    } catch (err) {
      if (modeGen === this.modeGeneration && this.currentMode === 'dglab') {
        this.currentState.connectionStatus = 'error';
        this.notifyState();
      }
      throw err;
    }
  }

  subscribeDglabQrUrl(cb: (qrUrl: string) => void): () => void {
    this.dglabQrUrlListeners.add(cb);
    return () => {
      this.dglabQrUrlListeners.delete(cb);
    };
  }

  getDGLabClient(): DGLabSocketClient {
    return this.dglabClient;
  }

  private nextCoyoteSeq(): number {
    this.coyoteSeq = (this.coyoteSeq + 1) % 16;
    if (this.coyoteSeq === 0) this.coyoteSeq = 1;
    return this.coyoteSeq;
  }

  private startCoyoteStreamLoop() {
    if (this.coyoteStreamTimer) return;
    this.coyoteStreamTimer = setInterval(() => {
      void this.tickCoyoteStreamFrame();
    }, 100);
  }

  private stopCoyoteStreamLoop() {
    if (this.coyoteStreamTimer) {
      clearInterval(this.coyoteStreamTimer);
      this.coyoteStreamTimer = null;
    }
    this.coyoteStreamStep = 0;
    this.isCoyoteStreamingBusy = false;
  }

  private async tickCoyoteStreamFrame() {
    const eligibleStream = this.captureOutputLease('ems');
    if (!eligibleStream()) {
      this.stopCoyoteStreamLoop();
      return;
    }
    if (this.currentMode !== 'ble' || !this.bleManagers.ems.isConnected()) {
      this.stopCoyoteStreamLoop();
      return;
    }
    const ver = this.bleManagers.ems.getEmsProtocolVersion();
    if (ver !== 'coyote_v2' && ver !== 'coyote_v3') {
      this.stopCoyoteStreamLoop();
      return;
    }
    if (ver === 'coyote_v3' && !this.coyoteLimitsReady) return;
    const strA = this.currentState.ems.strengthA;
    const strB = this.currentState.ems.strengthB;
    if (strA <= 0 && strB <= 0) {
      this.stopCoyoteStreamLoop();
      return;
    }
    if (this.isCoyoteStreamingBusy) return;

    this.isCoyoteStreamingBusy = true;
    try {
      if (ver === 'coyote_v2') {
        const step = this.coyoteStreamStep++;
        const waveA = this.currentState.ems.activeWaveA || 'breathe';
        const waveB = this.currentState.ems.activeWaveB || 'breathe';

        if (strA > 0 && eligibleStream()) {
          const [x, y, z] = CoyoteWaveformConverter.getV2Step(waveA, step);
          const packetA = CoyoteV2Protocol.buildWavePacket(x, y, z);
          await this.enqueueHardwareWrite('ems', (eligible) =>
            this.bleManagers.ems.sendPacket(packetA, COYOTE_V2_UUIDS.SERVICE, COYOTE_V2_UUIDS.WAVE_A_CHAR, () => eligible() && eligibleStream())
          );
        }
        if (strB > 0 && eligibleStream()) {
          const [x, y, z] = CoyoteWaveformConverter.getV2Step(waveB, step);
          const packetB = CoyoteV2Protocol.buildWavePacket(x, y, z);
          await this.enqueueHardwareWrite('ems', (eligible) =>
            this.bleManagers.ems.sendPacket(packetB, COYOTE_V2_UUIDS.SERVICE, COYOTE_V2_UUIDS.WAVE_B_CHAR, () => eligible() && eligibleStream())
          );
        }
      } else if (ver === 'coyote_v3') {
        const step = this.coyoteStreamStep;
        this.coyoteStreamStep += 4;
        const waveA = this.currentState.ems.activeWaveA || 'breathe';
        const waveB = this.currentState.ems.activeWaveB || 'breathe';
        const sliceA = CoyoteWaveformConverter.getV3Slice(waveA, Math.floor(step / 4));
        const sliceB = CoyoteWaveformConverter.getV3Slice(waveB, Math.floor(step / 4));

        const packet = CoyoteV3Protocol.buildB0Packet({
          strengthA: strA,
          strengthB: strB,
          modeA: 3, // 绝对设置：每帧都重新确认强度值，丢包后也能自愈
          modeB: 3,
          // 序列号 0：推流帧不请求 B1 回报。官方协议要求带序列号改强度后须等对应 B1，
          // 每 100ms 一个新序列号会让迟到的旧 B1 把强度来回改写（见 handleBleNotify）。
          seq: 0,
          waveFreqA: strA > 0 ? sliceA.freq : [10, 10, 10, 10],
          waveIntensityA: strA > 0 ? sliceA.intensity : [0, 0, 0, 0],
          waveFreqB: strB > 0 ? sliceB.freq : [10, 10, 10, 10],
          waveIntensityB: strB > 0 ? sliceB.intensity : [0, 0, 0, 0],
        });
        await this.enqueueHardwareWrite('ems', (eligible) => this.bleManagers.ems.sendPacket(packet, undefined, undefined, eligible));
      }
    } catch (err) {
      console.warn('Coyote 波形流式推送异常:', err);
      if (err instanceof HardwareWriteTimeoutError) {
        void this.handleEmsWriteTimeout(err).catch(() => {});
      }
    } finally {
      this.isCoyoteStreamingBusy = false;
    }
  }

  private startDglabStreamLoop() {
    if (this.dglabStreamTimer) return;
    this.dglabStreamTimer = setInterval(() => {
      void this.tickDglabStream();
    }, 250);
  }

  private stopDglabStreamLoop() {
    if (this.dglabStreamTimer) {
      clearInterval(this.dglabStreamTimer);
      this.dglabStreamTimer = null;
    }
    this.resetDglabChannel('A');
    this.resetDglabChannel('B');
    this.isDglabStreamingBusy = false;
  }

  private resetDglabChannel(channel: 'A' | 'B') {
    this.dglabStreamStep[channel] = 0;
    this.dglabQueuedUntil[channel] = 0;
  }

  private async tickDglabStream() {
    if (this.safetyConfig.emergencyLock || this.currentMode !== 'dglab' || !this.dglabClient.isConnected()) {
      this.stopDglabStreamLoop();
      return;
    }
    if (this.currentState.ems.strengthA <= 0 && this.currentState.ems.strengthB <= 0) {
      this.stopDglabStreamLoop();
      return;
    }
    if (this.isDglabStreamingBusy) return;
    this.isDglabStreamingBusy = true;
    try {
      const now = Date.now();
      for (const channel of ['A', 'B'] as const) {
        const strength = channel === 'A' ? this.currentState.ems.strengthA : this.currentState.ems.strengthB;
        if (strength <= 0) continue;
        if (this.dglabQueuedUntil[channel] - now > DeviceManager.DGLAB_REFILL_AHEAD_MS) continue;
        const wave = (channel === 'A' ? this.currentState.ems.activeWaveA : this.currentState.ems.activeWaveB) || 'breathe';
        const start = this.dglabStreamStep[channel];
        const frames = Array.from(
          { length: DeviceManager.DGLAB_CHUNK_FRAMES },
          (_, offset) => CoyoteWaveformConverter.getDGLabFrame(wave, start + offset),
        );
        this.dglabStreamStep[channel] = start + DeviceManager.DGLAB_CHUNK_FRAMES;
        this.dglabQueuedUntil[channel] = Math.max(now, this.dglabQueuedUntil[channel]) + DeviceManager.DGLAB_CHUNK_FRAMES * 100;
        // time = 1：服务端只推送一次，避免同一块波形被每秒重复入队。
        await this.dglabClient.sendPulse(channel, frames, 1);
      }
    } catch (err) {
      console.warn('DG-LAB 波形推流异常:', err);
    } finally {
      this.isDglabStreamingBusy = false;
    }
  }

  private isOpossumConnected(): boolean {
    return this.currentMode === 'ble'
      && this.bleManagers.toy.isConnected()
      && this.bleManagers.toy.getToyProtocol() === 'opossum';
  }

  private startOpossumStreamLoop() {
    if (this.opossumStreamTimer) return;
    this.opossumStreamTimer = setInterval(() => {
      void this.tickOpossumStream();
    }, 100);
  }

  private stopOpossumStreamLoop() {
    if (this.opossumStreamTimer) {
      clearInterval(this.opossumStreamTimer);
      this.opossumStreamTimer = null;
    }
    this.isOpossumStreamingBusy = false;
  }

  private async tickOpossumStream() {
    if (this.safetyConfig.emergencyLock || !this.isOpossumConnected()) {
      this.stopOpossumStreamLoop();
      return;
    }
    const { motorA, motorB } = this.currentState.toy;
    if (motorA <= 0 && motorB <= 0) {
      this.stopOpossumStreamLoop();
      return;
    }
    if (this.isOpossumStreamingBusy) return;
    this.isOpossumStreamingBusy = true;
    try {
      // 通道强度由 B3 决定，脉冲数据保持满幅即为持续震动
      const full = [100, 100, 100, 100];
      const none = [0, 0, 0, 0];
      const packet = OpossumProtocol.buildPulsePacket(motorA > 0 ? full : none, motorB > 0 ? full : none);
      await this.enqueueHardwareWrite('toy', (eligible) => this.bleManagers.toy.sendPacket(packet, undefined, undefined, eligible));
    } catch (err) {
      console.warn('负鼠震动推流异常:', err);
    } finally {
      this.isOpossumStreamingBusy = false;
    }
  }

  /** 按当前玩具协议下发三路马达速率（负鼠只有 A/B 两路，C 忽略） */
  private async writeToyRates(a: number, b: number, c: number): Promise<void> {
    const toy = this.bleManagers.toy;
    if (toy.getToyProtocol() !== 'opossum') {
      await this.enqueueHardwareWrite('toy', (eligible) => toy.sendPacket(YCYToyProtocol.buildRatePacket(a, b, c), undefined, undefined, eligible), true, a <= 0 && b <= 0 && c <= 0);
      return;
    }
    const stopGen = this.emergencyStopGeneration;
    const intensityA = OpossumProtocol.rateToIntensity(a);
    const intensityB = OpossumProtocol.rateToIntensity(b);
    this.opossumCommand = { A: intensityA, B: intensityB, at: Date.now() };
    await this.enqueueHardwareWrite('toy', async (eligible) => {
      await toy.sendPacket(OpossumProtocol.buildIntensityPacket(intensityA, intensityB), undefined, undefined, eligible);
      if (eligible()) await this.sendOpossumDisplay(intensityA, intensityB, eligible);
    }, true, a <= 0 && b <= 0 && c <= 0);
    if (stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) return;
    if (a > 0 || b > 0) {
      this.startOpossumStreamLoop();
      void this.tickOpossumStream();
    } else {
      this.stopOpossumStreamLoop();
      await this.enqueueHardwareWrite('toy', (eligible) => toy.sendPacket(OpossumProtocol.buildPulsePacket([0, 0, 0, 0], [0, 0, 0, 0]), undefined, undefined, eligible), false, true);
    }
  }

  /**
   * B2 屏幕同步共 24 字节，超过默认 MTU 的单包上限（官方建议 Android 设 MTU 144）。
   * 它只影响屏幕显示，写入失败不能连带让强度指令失败、触发停机。
   */
  private async sendOpossumDisplay(intensityA: number, intensityB: number, eligible = () => true): Promise<void> {
    try {
      if (eligible()) await this.bleManagers.toy.sendPacket(OpossumProtocol.buildDisplayPacket(intensityA, intensityB), undefined, undefined, eligible);
    } catch (err) {
      console.warn('负鼠屏幕同步失败（不影响震动输出）:', err);
    }
  }

  private toyStopPacket(): Uint8Array {
    return this.bleManagers.toy.getToyProtocol() === 'opossum'
      ? OpossumProtocol.buildStopPacket()
      : YCYToyProtocol.buildRatePacket(0, 0, 0);
  }

  private handleToyNotify(bytes: Uint8Array) {
    const toy = this.bleManagers.toy;
    if (toy.getToyProtocol() !== 'opossum') {
      // 役次元玩具电量上报：0x35 0x13 0x01 电量 校验和
      if (
        bytes.length >= 5 && bytes[0] === 0x35 && bytes[1] === 0x13 && bytes[2] === 0x01
        && bytes[3] <= 100 && YCYToyProtocol.checksum(bytes.slice(0, 4)) === bytes[4]
      ) {
        this.currentState.batteryLevel = bytes[3];
        this.notifyState();
      }
      return;
    }

    const parsed = OpossumProtocol.parseNotifyPacket(bytes);
    if (parsed.type !== 'intensity') return;
    const command = this.opossumCommand;
    if (
      !this.safetyConfig.emergencyLock && command
      && Date.now() - command.at < DeviceManager.OPOSSUM_ECHO_WINDOW_MS
      && (parsed.intensityA !== command.A || parsed.intensityB !== command.B)
    ) {
      return; // 刚下发的新强度之前的旧回报
    }

    // 机身按键也会改强度：超过安全上限或处于急停锁时立刻压回
    const stopped = this.safetyConfig.emergencyLock || Boolean(this.pendingEmergencyStop);
    const maxA = stopped ? 0 : OpossumProtocol.rateToIntensity(this.safetyConfig.maxToyMotorARate);
    const maxB = stopped ? 0 : OpossumProtocol.rateToIntensity(this.safetyConfig.maxToyMotorBRate);
    const intensityA = Math.min(parsed.intensityA, maxA);
    const intensityB = Math.min(parsed.intensityB, maxB);
    const clamped = intensityA !== parsed.intensityA || intensityB !== parsed.intensityB;
    if (clamped) this.opossumCommand = { A: intensityA, B: intensityB, at: Date.now() };
    // 官方要求：收到 B3 回报后用 B2 同步屏幕显示
    void this.enqueueHardwareWrite('toy', async (eligible) => {
      if (clamped) await toy.sendPacket(OpossumProtocol.buildIntensityPacket(intensityA, intensityB), undefined, undefined, eligible);
      if (eligible()) await this.sendOpossumDisplay(intensityA, intensityB, eligible);
    }, false, intensityA === 0 && intensityB === 0).catch((err) => console.warn('负鼠显示同步失败:', err));

    this.currentState.toy.motorA = OpossumProtocol.intensityToRate(intensityA);
    this.currentState.toy.motorB = OpossumProtocol.intensityToRate(intensityB);
    this.currentState.toy.motorC = 0;
    if (this.currentState.toy.motorA > 0 || this.currentState.toy.motorB > 0) {
      this.startOpossumStreamLoop();
    }
    this.notifyState();
  }

  /** 灵猫：把当前压力读数归零（佩戴好后校准用） */
  async zeroPressureSensor(): Promise<void> {
    if (this.currentMode !== 'ble' || !this.bleManagers.sensor.isConnected()) {
      throw new Error('灵猫控射传感器尚未连接');
    }
    await this.enqueueHardwareWrite('sensor', () => this.bleManagers.sensor.sendPacket(CivetProtocol.buildZeroPressurePacket()));
  }

  /** 灵猫：翻转屏幕显示方向 */
  async flipPressureSensorDisplay(): Promise<void> {
    if (this.currentMode !== 'ble' || !this.bleManagers.sensor.isConnected()) {
      throw new Error('灵猫控射传感器尚未连接');
    }
    this.civetOrientation = this.civetOrientation === 1 ? 3 : 1;
    const orientation = this.civetOrientation;
    await this.enqueueHardwareWrite('sensor', () => this.bleManagers.sensor.sendPacket(CivetProtocol.buildDisplayOrientationPacket(orientation)));
  }

  setEmsProtocolVersion(version: EMSProtocolVersion) {
    if (this.bleManagers.ems.isConnected()) {
      const current = this.bleManagers.ems.getEmsProtocolVersion();
      const currentIsYcy = current === 'v1' || current === 'v2';
      const nextIsYcy = version === 'v1' || version === 'v2';
      if (currentIsYcy !== nextIsYcy || (!currentIsYcy && current !== version)) return;
    }
    this.bleManagers.ems.setEmsProtocolVersion(version);
  }

  getEmsProtocolVersion(): EMSProtocolVersion {
    return this.bleManagers.ems.getEmsProtocolVersion();
  }

  async triggerBridgeEvent(commandId: string): Promise<string> {
    const normalized = commandId.trim();
    if (!normalized || normalized.length > 128) throw new Error('事件 ID 不能为空且不能超过 128 个字符');
    if (this.safetyConfig.emergencyLock && normalized !== '_stop_all') {
      throw new Error('急停锁已激活，拒绝执行');
    }
    if (this.currentMode !== 'bridge' || this.currentState.connectionStatus !== 'connected') {
      throw new Error('API Bridge 尚未连接');
    }
    const opEpoch = ++this.bridgeOpEpoch;
    await this.enqueueHardwareWrite('bridge', async () => {
      const ok = await this.imClient.sendCommand(normalized, opEpoch);
      if (!ok) throw new Error(`Bridge 事件 ${normalized} 发送失败`);
    }, false, normalized === '_stop_all');
    return `已触发役次元事件 ID：${normalized}`;
  }

  /**
   * 触发手机物理震动 (Web Vibration API)
   */
  private triggerHapticFeedback(pattern: number | number[] = 50) {
    if (this.safetyConfig.vibrationFeedback && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {}
    }
  }

  // ================= 连接管理 =================

  async switchMode(mode: ConnectionMode): Promise<void> {
    this.modeGeneration++;
    await this.emergencyStop();
    if (this.currentMode === 'ble' && mode !== 'ble') await this.disconnectBle();
    if (this.currentMode === 'bridge' && mode !== 'bridge') this.imClient.disconnect();
    if (this.currentMode === 'dglab' && mode !== 'dglab') this.dglabClient.disconnect();
    this.currentMode = mode;
    this.currentState.connectionMode = mode;

    if (mode === 'simulator') {
      this.currentState = this.simulator.getState();
      this.currentState.connectionMode = 'simulator';
      this.currentState.connectionStatus = 'connected';
      this.notifyState();
    } else if (mode === 'ble') {
      this.currentState.connectionStatus = 'disconnected';
      this.currentState.deviceName = '等待选择硬件 BLE 设备';
      this.currentState.deviceId = null;
      this.currentState.batteryLevel = 0;
      this.currentState.lastHeartbeat = 0;
      this.currentState.enema.pressureA = 0;
      this.currentState.enema.pressureB = 0;
      this.currentState.enema.battery = 0;
      this.currentState.devices = {
        ems: { isConnected: false, name: null },
        toy: { isConnected: false, name: null },
        enema: { isConnected: false, name: null },
        sensor: { isConnected: false, name: null }
      };
      this.currentState.sensor = { pressureKpa: 0, isReporting: false, battery: 0 };
      this.notifyState();
    } else if (mode === 'bridge') {
      this.currentState.connectionStatus = 'disconnected';
      this.currentState.deviceName = '等待连接本地 API Bridge';
      this.currentState.deviceId = null;
      this.currentState.batteryLevel = 0;
      this.currentState.lastHeartbeat = 0;
      this.notifyState();
    } else if (mode === 'dglab') {
      this.currentState.connectionStatus = 'disconnected';
      this.currentState.deviceName = '等待连接 DG-LAB WebSocket 服务';
      this.currentState.deviceId = null;
      this.currentState.batteryLevel = 0;
      this.currentState.lastHeartbeat = 0;
      this.notifyState();
    }
  }

  updateGlobalConnectionStatus() {
    const isAnyConnected = Object.values(this.currentState.devices).some(d => d.isConnected);
    if (isAnyConnected) {
      this.currentState.connectionStatus = 'connected';
      const names = Object.values(this.currentState.devices).filter(d => d.isConnected && d.name).map(d => d.name);
      this.currentState.deviceName = names.length ? names.join(', ') : '已连接多个设备';
    } else {
      this.currentState.connectionStatus = 'disconnected';
      this.currentState.deviceName = '等待选择硬件 BLE 设备';
    }
  }

  async connectBle(category: BLECategory): Promise<void> {
    if (this.currentMode !== 'ble') await this.switchMode('ble');
    if (category === 'ems') this.coyoteLimitsReady = false;
    const modeGen = this.modeGeneration;
    try {
      this.currentState.connectionStatus = 'connecting';
      this.notifyState();

      const info = await this.bleManagers[category].scanAndConnect(category);
      if (modeGen !== this.modeGeneration || this.currentMode !== 'ble') {
        await this.bleManagers[category].disconnect().catch(() => {});
        return;
      }
      if (category === 'ems') {
        const ver = this.bleManagers.ems.getEmsProtocolVersion();
        const lowerName = (info.name || '').toLowerCase();
        if (ver === 'coyote_v3') {
          if (!info.name || info.name.includes('智能硬件') || lowerName.startsWith('47l')) {
            info.name = `郊狼 Coyote 3.0 (${info.name || '47L121000'})`;
          }
          // 同步用户真实安全上限到 Coyote V3 硬件软上限 (0xBF)，禁止停留在 200/200
          await this.syncCoyoteV3HardwareLimits();
        } else if (ver === 'coyote_v2') {
          if (!info.name || info.name.includes('智能硬件') || lowerName.includes('d-lab') || lowerName.includes('estim')) {
            info.name = `郊狼 Coyote 2.0 (${info.name || 'D-LAB'})`;
          }
        }
      } else if (category === 'enema') {
        const lowerName = (info.name || '').toLowerCase();
        const activeSvc = (this.bleManagers.enema.getActiveServiceUuid() || '').toLowerCase();
        const isV2 = activeSvc.includes('ff50') || lowerName.includes('2') || lowerName.includes('gcq2');
        if (!info.name || info.name.includes('智能硬件') || lowerName.includes('gcq') || lowerName.includes('enema')) {
          info.name = isV2 ? `役次元智能灌肠机 2.0 (${info.name || 'GCQ2'})` : `役次元智能灌肠机 1.0 (${info.name || 'GCQ'})`;
        }
        // 主动发送电量与工作状态查询包，确保连接后界面电量和压力立即同步刷新
        try {
          await this.enqueueHardwareWrite('enema', async () => {
            await this.bleManagers.enema.sendPacket(YCYEnemaProtocol.buildQueryBatteryPacket());
            await new Promise((r) => setTimeout(r, 60));
            await this.bleManagers.enema.sendPacket(YCYEnemaProtocol.buildQueryStatusPacket());
          });
        } catch (queryErr) {
          console.warn('灌肠机初始状态查询受限:', queryErr);
        }
      } else if (category === 'toy') {
        const protocol = this.bleManagers.toy.getToyProtocol();
        this.currentState.toy.protocol = protocol;
        if (protocol === 'opossum') {
          if (!info.name || info.name.startsWith('47L') || info.name.includes('智能硬件')) {
            info.name = `DG-LAB 负鼠震动控制器 (${info.name || '47L127000'})`;
          }
          // 连接主机后负鼠屏幕不会自行刷新：先归零强度并同步一次显示
          try {
            await this.enqueueHardwareWrite('toy', async () => {
              await this.bleManagers.toy.sendPacket(OpossumProtocol.buildStopPacket());
              await this.sendOpossumDisplay(0, 0);
            });
          } catch (initErr) {
            console.warn('负鼠初始化指令发送受限:', initErr);
          }
        }
      } else if (category === 'sensor') {
        if (!info.name || info.name.startsWith('47L') || info.name.includes('智能硬件')) {
          info.name = `DG-LAB 灵猫控射传感器 (${info.name || '47L124000'})`;
        }
        // 灵猫只有收到 50 指令后才会每 100ms 上报压力
        await this.enqueueHardwareWrite('sensor', () => this.bleManagers.sensor.sendPacket(CivetProtocol.buildReportingPacket(true)));
        this.currentState.sensor = { ...this.currentState.sensor, pressureKpa: 0, isReporting: true };
      }
      if (modeGen !== this.modeGeneration || this.currentMode !== 'ble') {
        await this.bleManagers[category].disconnect().catch(() => {});
        return;
      }
      this.currentMode = 'ble';
      this.currentState.connectionMode = 'ble';
      
      this.currentState.devices[category].isConnected = true;
      this.currentState.devices[category].name = info.name;
      
      this.updateGlobalConnectionStatus();
      this.currentState.deviceId = info.id;
      this.notifyState();
    } catch (e: any) {
      if (this.bleManagers[category].isConnected()) {
        await this.bleManagers[category].disconnect().catch(() => {});
      }
      if (modeGen === this.modeGeneration && this.currentMode === 'ble') {
        const hasOtherConnected = Object.values(this.currentState.devices).some((d) => d.isConnected);
        if (hasOtherConnected) {
          this.updateGlobalConnectionStatus();
        } else {
          this.currentState.connectionStatus = 'error';
        }
        this.notifyState();
      }
      throw e;
    }
  }

  async disconnectBle(category?: BLECategory) {
    const wasConnected = category
      ? this.currentState.devices[category].isConnected || this.bleManagers[category].isConnected()
      : Object.values(this.currentState.devices).some((d) => d.isConnected)
        || Object.values(this.bleManagers).some((m) => m.isConnected());
    await this.emergencyStop();
    if (wasConnected && !this.suppressReentrantEmergencyStop) {
      this.suppressReentrantEmergencyStop = true;
      try {
        this.notifyEmergencyStop();
      } finally {
        this.suppressReentrantEmergencyStop = false;
      }
    }
    if (category) {
      await this.bleManagers[category].disconnect();
      // H2 修复：BLEManager.disconnect() 会抑制 onDisconnect 事件，
      // 需手动更新设备连接状态，否则 UI 永久卡在"已连接"
      this.currentState.devices[category].isConnected = false;
      this.currentState.devices[category].name = null;
      if (category === 'sensor') this.currentState.sensor = { pressureKpa: 0, isReporting: false, battery: 0 };
      if (category === 'toy') this.currentState.toy.protocol = undefined;
    } else {
      await Promise.all(Object.values(this.bleManagers).map(m => m.disconnect()));
      for (const cat of ['ems', 'toy', 'enema', 'sensor'] as const) {
        this.currentState.devices[cat].isConnected = false;
        this.currentState.devices[cat].name = null;
      }
      this.currentState.sensor = { pressureKpa: 0, isReporting: false, battery: 0 };
      this.currentState.toy.protocol = undefined;
    }
    this.updateGlobalConnectionStatus();
    this.notifyState();
  }

  private handleBleNotify(bytes: Uint8Array, category: BLECategory) {
    if (category === 'ems') {
      const emsVer = this.bleManagers.ems.getEmsProtocolVersion();
      if (emsVer === 'coyote_v2') {
        if (bytes.length === 3) {
          const parsed = CoyoteV2Protocol.parseStrengthPacket(bytes);
          if (this.safetyConfig.emergencyLock) {
            const nonStaleA = parsed.strengthA > 0 && !this.isEmsStaleReport('A', parsed.strengthA);
            const nonStaleB = parsed.strengthB > 0 && !this.isEmsStaleReport('B', parsed.strengthB);
            if (nonStaleA || nonStaleB) {
              void this.sendDirectEmsStop().catch(() => undefined);
            }
            this.currentState.ems.strengthA = 0;
            this.currentState.ems.strengthB = 0;
            this.currentState.ems.isShocking = false;
            this.notifyState();
            return;
          }
          // 安全限制：V2 回报也必须经过上限校验与急停锁逻辑 (与 YCY 分支一致)
          if (parsed.strengthA > 0) {
            const overLimitA = parsed.strengthA > this.safetyConfig.maxEmsStrengthA;
            if (!(overLimitA && this.isEmsStaleReport('A', parsed.strengthA))) {
              this.currentState.ems.strengthA = Math.min(200, Math.round(parsed.strengthA));
              if (overLimitA && !this.safetyConfig.emergencyLock) {
                this.currentState.connectionStatus = 'error';
                void this.latchEmergencyStop();
                return;
              }
            }
          } else {
            this.currentState.ems.strengthA = 0;
          }
          if (parsed.strengthB > 0) {
            const overLimitB = parsed.strengthB > this.safetyConfig.maxEmsStrengthB;
            if (!(overLimitB && this.isEmsStaleReport('B', parsed.strengthB))) {
              this.currentState.ems.strengthB = Math.min(200, Math.round(parsed.strengthB));
              if (overLimitB && !this.safetyConfig.emergencyLock) {
                this.currentState.connectionStatus = 'error';
                void this.latchEmergencyStop();
                return;
              }
            }
          } else {
            this.currentState.ems.strengthB = 0;
          }
          this.currentState.ems.isShocking = this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0;
          this.notifyState();
          return;
        } else if (bytes.length === 1 && bytes[0] <= 100) {
          this.currentState.batteryLevel = bytes[0];
          this.notifyState();
          return;
        }
      } else if (emsVer === 'coyote_v3') {
        const parsed = CoyoteV3Protocol.parseNotifyPacket(bytes);
        if (parsed.type === 'strength') {
          const ack = this.coyoteStopAck;
          if (ack && parsed.seq === ack.seq && parsed.strengthA === 0 && parsed.strengthB === 0
            && ack.connection === this.bleManagers.ems.getConnectionGeneration?.()) ack.complete();
          if (this.safetyConfig.emergencyLock || this.pendingEmergencyStop) {
            const nonStaleA = (parsed.strengthA ?? 0) > 0 && !this.isEmsStaleReport('A', parsed.strengthA ?? 0);
            const nonStaleB = (parsed.strengthB ?? 0) > 0 && !this.isEmsStaleReport('B', parsed.strengthB ?? 0);
            if (nonStaleA || nonStaleB) {
              void this.sendDirectEmsStop().catch(() => undefined);
            }
            this.currentState.ems.strengthA = 0;
            this.currentState.ems.strengthB = 0;
            this.currentState.ems.isShocking = false;
            this.notifyState();
            return;
          }
          // 迟到的旧 B1（序列号非 0 且不是最近一次改强度指令）描述的是已被覆盖的强度。
          // 若照单全收，推流帧会把它重新发给设备，输出在新旧强度之间来回跳动，
          // 停止后立刻重新开始时还可能被旧的 0 回报整个关掉。这类回报只做超限检查，不回写状态。
          if (parsed.seq !== undefined && parsed.seq !== 0 && parsed.seq !== this.coyoteSeq) {
            const staleOverA = (parsed.strengthA ?? 0) > this.safetyConfig.maxEmsStrengthA
              && !this.isEmsStaleReport('A', parsed.strengthA ?? 0);
            const staleOverB = (parsed.strengthB ?? 0) > this.safetyConfig.maxEmsStrengthB
              && !this.isEmsStaleReport('B', parsed.strengthB ?? 0);
            if ((staleOverA || staleOverB) && !this.safetyConfig.emergencyLock) {
              this.currentState.connectionStatus = 'error';
              void this.latchEmergencyStop();
            }
            return;
          }
          // 安全限制：V3 回报也必须经过上限校验与急停锁逻辑 (与 YCY/V2 分支一致)
          if (parsed.strengthA !== undefined) {
            if (parsed.strengthA > 0) {
              const overLimitA = parsed.strengthA > this.safetyConfig.maxEmsStrengthA;
              if (!(overLimitA && this.isEmsStaleReport('A', parsed.strengthA))) {
                this.currentState.ems.strengthA = Math.min(200, Math.round(parsed.strengthA));
                if (overLimitA && !this.safetyConfig.emergencyLock) {
                  this.currentState.connectionStatus = 'error';
                  void this.latchEmergencyStop();
                  return;
                }
              }
            } else {
              this.currentState.ems.strengthA = 0;
            }
          }
          if (parsed.strengthB !== undefined) {
            if (parsed.strengthB > 0) {
              const overLimitB = parsed.strengthB > this.safetyConfig.maxEmsStrengthB;
              if (!(overLimitB && this.isEmsStaleReport('B', parsed.strengthB))) {
                this.currentState.ems.strengthB = Math.min(200, Math.round(parsed.strengthB));
                if (overLimitB && !this.safetyConfig.emergencyLock) {
                  this.currentState.connectionStatus = 'error';
                  void this.latchEmergencyStop();
                  return;
                }
              }
            } else {
              this.currentState.ems.strengthB = 0;
            }
          }
          this.currentState.ems.isShocking = this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0;
          this.notifyState();
          return;
        } else if (parsed.type === 'battery' && parsed.battery !== undefined) {
          this.currentState.batteryLevel = parsed.battery;
          this.notifyState();
          return;
        }
      }

      const result = YCYEMSProtocol.parseNotifyPacket(bytes);
      if ((result.type === 'channelA' || result.type === 'channelB') && result.data?.connection === 0x00) {
        const channel = result.type === 'channelA' ? 'A' : 'B';
        const commanded = channel === 'A' ? this.currentState.ems.strengthA : this.currentState.ems.strengthB;
        const now = Date.now();
        if (commanded > 0 && now - this.electrodeOffNotifiedAt[channel] > 10_000) {
          this.electrodeOffNotifiedAt[channel] = now;
          this.reportOutputRefusal('electrode_off', `通道 ${channel} 的电极片未接入或未贴合，设备不会放电`);
        }
      }
      if (result.type === 'channelA' && result.data) {
        const reportedStrength = result.data.strength;
        if (this.safetyConfig.emergencyLock) {
          if (result.data.isActive !== false && typeof reportedStrength === 'number' && Number.isFinite(reportedStrength) && reportedStrength > 0 && !this.isEmsStaleReport('A', reportedStrength)) {
            void this.sendDirectEmsStop().catch(() => undefined);
          }
          this.currentState.ems.strengthA = 0;
          this.currentState.ems.isShocking = false;
          this.notifyState();
          return;
        }
        if (result.data.isActive === false) {
          this.currentState.ems.strengthA = 0;
        } else if (typeof reportedStrength === 'number' && Number.isFinite(reportedStrength) && reportedStrength > 0) {
          const overLimit = reportedStrength > this.safetyConfig.maxEmsStrengthA;
          // 下调上限后的残留上报：输出已归零，既不回写显示状态也不锁急停
          if (!(overLimit && this.isEmsStaleReport('A', reportedStrength))) {
            this.currentState.ems.strengthA = Math.min(YCYEMSProtocol.MAX_STRENGTH, Math.round(reportedStrength));
            if (overLimit && !this.safetyConfig.emergencyLock) {
              this.currentState.connectionStatus = 'error';
              void this.latchEmergencyStop();
              return;
            }
          }
        }
      } else if (result.type === 'channelB' && result.data) {
        const reportedStrength = result.data.strength;
        if (this.safetyConfig.emergencyLock) {
          if (result.data.isActive !== false && typeof reportedStrength === 'number' && Number.isFinite(reportedStrength) && reportedStrength > 0 && !this.isEmsStaleReport('B', reportedStrength)) {
            void this.sendDirectEmsStop().catch(() => undefined);
          }
          this.currentState.ems.strengthB = 0;
          this.currentState.ems.isShocking = false;
          this.notifyState();
          return;
        }
        if (result.data.isActive === false) {
          this.currentState.ems.strengthB = 0;
        } else if (typeof reportedStrength === 'number' && Number.isFinite(reportedStrength) && reportedStrength > 0) {
          const overLimit = reportedStrength > this.safetyConfig.maxEmsStrengthB;
          if (!(overLimit && this.isEmsStaleReport('B', reportedStrength))) {
            this.currentState.ems.strengthB = Math.min(YCYEMSProtocol.MAX_STRENGTH, Math.round(reportedStrength));
            if (overLimit && !this.safetyConfig.emergencyLock) {
              this.currentState.connectionStatus = 'error';
              void this.latchEmergencyStop();
              return;
            }
          }
        }
      } else if (result.type === 'battery' && result.data) {
        this.currentState.batteryLevel = result.data.battery || 0;
      }
      this.currentState.ems.isShocking = this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0;
      this.notifyState();
      return;
    }
    if (category === 'sensor') {
      const parsed = CivetProtocol.parseNotifyPacket(bytes);
      if (parsed.type === 'pressure' && Number.isFinite(parsed.pressureKpa)) {
        this.currentState.sensor.pressureKpa = parsed.pressureKpa;
        this.notifyState();
      }
      return;
    }
    if (category === 'toy') {
      this.handleToyNotify(bytes);
      return;
    }
    if (category !== 'enema') return;
    const res = YCYEnemaProtocol.parseNotifyPacket(bytes);
    if (res.type === 'status' && res.data) {
      if (res.data.peristaltic === 0 && res.data.waterPump === 0) this.enemaIdleWaiters.forEach((check) => check());
      this.currentState.enema.peristalticState = res.data.peristaltic;
      this.currentState.enema.waterPumpState = res.data.waterPump;
      if (this.safetyConfig.emergencyLock && (res.data.peristaltic !== 0 || res.data.waterPump !== 0)) {
        this.currentState.enema.peristalticState = 0;
        this.currentState.enema.waterPumpState = 0;
        if (this.bleManagers.enema.isConnected()) {
          void this.bleManagers.enema.sendPacket(YCYEnemaProtocol.buildStopPacket()).catch(() => undefined);
        }
      }
    } else if (res.type === 'pressure' && res.data) {
      this.currentState.enema.pressureA = res.data.pressureA;
      this.currentState.enema.pressureB = res.data.pressureB;
    } else if (res.type === 'battery' && res.data) {
      this.currentState.enema.battery = res.data.battery;
      this.currentState.batteryLevel = res.data.battery;
    }
    this.notifyState();
  }

  // ================= EMS 电击控制 =================

  /**
   * @param durationSec 可选。大于 0 时会在该秒数后自动归零。
   *   AI 工具调用必须传它（模型不应拥有"无限期电击"的能力）；需要长期保持输出的
   *   功能（特训营 / 催眠 ASMR）传 0 表示"由调用方自己负责停止"。
   */
  async setEmsStrength(
    channel: 'A' | 'B' | 'AB',
    strength: number,
    durationSec?: number,
  ): Promise<string> {
    this.assertFiniteNumber(strength, '电击强度');
    /** null = 未指定时长（不自动停）；0 = 调用方显式声明自行管理；>0 = 到点自动归零 */
    let holdSeconds: number | null = null;
    if (durationSec !== undefined) {
      this.assertFiniteNumber(durationSec, '电击时长');
      holdSeconds = durationSec <= 0 ? 0 : Math.min(3600, Math.max(1, durationSec));
    }
    if ((this.safetyConfig.emergencyLock || this.pendingEmergencyStop) && strength > 0) {
      const message = '急停锁已激活，拒绝执行';
      this.reportOutputRefusal('emergency_lock', message);
      return message;
    }
    if (this.currentMode === 'bridge' && strength > 0) {
      throw new Error('API Bridge 不支持直接设置 EMS 强度，请使用已配置的事件 ID');
    }
    if (this.currentMode === 'ble' && strength > 0 && this.bleManagers.ems.getEmsProtocolVersion() === 'coyote_v3' && !this.coyoteLimitsReady) return '拒绝输出：Coyote V3 安全上限未同步';
    if (this.currentMode === 'ble' && strength > 0 && !this.bleManagers.ems.isConnected()) {
      throw new Error('EMS 蓝牙设备尚未连接');
    }
    if (this.currentMode === 'dglab' && strength > 0 && !this.dglabClient.isConnected()) {
      throw new Error('DG-LAB 郊狼 App 尚未扫码绑定');
    }
    this.invalidateScheduledOutputStop('ems', channel);
    const stopChannels: Array<'A' | 'B'> = channel === 'AB' ? ['A', 'B'] : [channel];
    for (const ch of stopChannels) {
      this.emsChannelGenerations[ch]++;
      if (this.activeEmsStopTimers[ch]) {
        clearTimeout(this.activeEmsStopTimers[ch]!);
        this.activeEmsStopTimers[ch] = null;
      }
    }
    const stopGen = this.emergencyStopGeneration;
    const channelOwners = { ...this.emsChannelGenerations };

    let valA = this.currentState.ems.strengthA;
    let valB = this.currentState.ems.strengthB;
    if (channel === 'A' || channel === 'AB') {
      valA = clampOutputToLimit(strength, this.safetyConfig.maxEmsStrengthA, 200);
    }
    if (channel === 'B' || channel === 'AB') {
      valB = clampOutputToLimit(strength, this.safetyConfig.maxEmsStrengthB, 200);
    }

    // 用户要了非零强度，但目标通道的安全上限全是 0 ⇒ 实际输出必然是 0。
    // 此前这里会照常回一句"强度设置为 A:0 B:0"（看起来成功），用户永远查不到原因。
    if (strength > 0) {
      const targeted = channel === 'A' ? valA : channel === 'B' ? valB : Math.max(valA, valB);
      if (targeted <= 0) {
        const message = `通道 ${channel} 的安全上限为 0，已拒绝放电（请先在硬件安全里把该通道上限调高）`;
        this.reportOutputRefusal('no_usable_channel', message);
        return message;
      }
    }

    // 1. 同步即时更新本地状态与仿真引擎 (0ms 极致响应)
    const wasShocking = this.currentState.ems.isShocking;
    if (channel === 'A' || channel === 'AB') this.currentState.ems.strengthA = valA;
    if (channel === 'B' || channel === 'AB') this.currentState.ems.strengthB = valB;
    if (strength <= 0) {
      if (channel === 'A' || channel === 'AB') this.currentState.ems.activeWaveA = null;
      if (channel === 'B' || channel === 'AB') this.currentState.ems.activeWaveB = null;
    }
    this.currentState.ems.isShocking = this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0;
    this.simulator.setEmsStrength(channel, channel === 'A' ? valA : channel === 'B' ? valB : Math.max(valA, valB));
    this.notifyState();

    // 2. 硬件下发 (若已连接真实 BLE / 郊狼 Socket 设备则异步写入协议包)
    if (this.currentMode === 'ble' && this.bleManagers.ems.isConnected()) {
      try {
        const strengthA = channel === 'A' || channel === 'AB' ? valA : this.currentState.ems.strengthA;
        const strengthB = channel === 'B' || channel === 'AB' ? valB : this.currentState.ems.strengthB;
        const ver = this.bleManagers.ems.getEmsProtocolVersion();
        if (ver === 'coyote_v2') {
          const packet = CoyoteV2Protocol.buildStrengthPacket(strengthA, strengthB);
          await this.enqueueHardwareWrite('ems', (eligible) => this.bleManagers.ems.sendPacket(packet, undefined, undefined, eligible), true, strengthA <= 0 && strengthB <= 0);
          if (strength > 0 && (stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock)) {
            return '急停已触发，已中止本次电击下发';
          }
          if (strengthA > 0 || strengthB > 0) {
            this.startCoyoteStreamLoop();
          } else {
            this.stopCoyoteStreamLoop();
          }
        } else if (ver === 'coyote_v3') {
          const packet = CoyoteV3Protocol.buildB0Packet({
            strengthA,
            strengthB,
            modeA: 3, // 绝对强度设定
            modeB: 3,
            seq: this.nextCoyoteSeq(),
          });
          await this.enqueueHardwareWrite('ems', (eligible) => this.bleManagers.ems.sendPacket(packet, undefined, undefined, eligible), true, strengthA <= 0 && strengthB <= 0);
          if (strength > 0 && (stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock)) {
            return '急停已触发，已中止本次电击下发';
          }
          if (strengthA > 0 || strengthB > 0) {
            this.startCoyoteStreamLoop();
            // V3 的强度包本身只携带"强度书签"，波形强度切片默认全 0；
            // 必须立刻补一帧真实波形，否则在流式循环下一次 tick 之前设备完全无输出，
            // 任何中途异常都会让用户彻底感觉不到电击。
            void this.tickCoyoteStreamFrame();
          } else {
            this.stopCoyoteStreamLoop();
            await this.enqueueHardwareWrite('ems', (eligible) => this.bleManagers.ems.sendPacket(CoyoteV3Protocol.buildStopPacket(this.nextCoyoteSeq()), undefined, undefined, eligible), true, true);
          }
        } else if (ver === 'v1') {
          await this.enqueueHardwareWrite('ems', async (eligible) => {
            if (channel === 'AB' && strengthA === strengthB) {
              await this.bleManagers.ems.sendPacket(YCYEMSProtocol.buildV1ChannelPacket(3, strengthA, this.getWaveModeIndex(this.currentState.ems.activeWaveA)), undefined, undefined, eligible);
            } else {
              if (eligible() && (channel === 'A' || channel === 'AB')) await this.bleManagers.ems.sendPacket(YCYEMSProtocol.buildV1ChannelPacket(1, strengthA, this.getWaveModeIndex(this.currentState.ems.activeWaveA)), undefined, undefined, eligible);
              if (eligible() && (channel === 'B' || channel === 'AB')) await this.bleManagers.ems.sendPacket(YCYEMSProtocol.buildV1ChannelPacket(2, strengthB, this.getWaveModeIndex(this.currentState.ems.activeWaveB)), undefined, undefined, eligible);
            }
          }, channel === 'AB', strengthA <= 0 && strengthB <= 0);
        } else {
          const packet = YCYEMSProtocol.buildFixedModePacket(
            strengthA,
            strengthB,
            this.getWaveModeIndex(this.currentState.ems.activeWaveA),
            this.getWaveModeIndex(this.currentState.ems.activeWaveB)
          );
          await this.enqueueHardwareWrite('ems', (eligible) => this.bleManagers.ems.sendPacket(packet, undefined, undefined, eligible), true, strengthA <= 0 && strengthB <= 0);
        }
      } catch (e) {
        if (e instanceof HardwareWriteCancelled) return e.message;
        if (e instanceof HardwareWriteTimeoutError) await this.handleEmsWriteTimeout(e);
        await this.latchEmergencyStop();
        throw new Error(`BLE EMS 数据下发失败: ${e instanceof Error ? e.message : String(e)}`);
      }
    } else if (this.currentMode === 'dglab' && this.dglabClient.isConnected()) {
      try {
        const eligible = this.captureOutputLease('ems', valA <= 0 && valB <= 0);
        if (eligible() && (channel === 'A' || channel === 'AB')) await this.dglabClient.setStrength(1, valA);
        if (eligible() && (channel === 'B' || channel === 'AB')) await this.dglabClient.setStrength(2, valB);
        if (valA <= 0 && (channel === 'A' || channel === 'AB')) {
          await this.dglabClient.clearWave(1);
          this.resetDglabChannel('A');
        }
        if (valB <= 0 && (channel === 'B' || channel === 'AB')) {
          await this.dglabClient.clearWave(2);
          this.resetDglabChannel('B');
        }
        if (strength > 0 && (stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock)) {
          return '急停已触发，已中止本次电击下发';
        }
        if (this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0) {
          this.startDglabStreamLoop();
          await this.tickDglabStream();
        } else {
          this.stopDglabStreamLoop();
        }
      } catch (e) {
        await this.latchEmergencyStop();
        throw new Error(`DG-LAB Socket 数据下发失败: ${e instanceof Error ? e.message : String(e)}`);
      }
    } else if (this.currentMode === 'bridge' && strength <= 0) {
      await this.triggerBridgeEvent('_stop_all');
    }

    if (strength > 0 && (stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock)) {
      return '急停已触发，已中止本次电击下发';
    }

    if (!wasShocking && this.currentState.ems.isShocking) {
      const appliedStrength = Math.max(this.currentState.ems.strengthA, this.currentState.ems.strengthB);
      const activeWave = this.currentState.ems.activeWaveA || this.currentState.ems.activeWaveB || undefined;
      AchievementEngine.getInstance().checkHardwareAction('ems_strength', undefined, appliedStrength);
      if (activeWave) AchievementEngine.getInstance().checkHardwareAction('ems_wave', activeWave);
      void import('./tavern/bountyQuestEngine')
        .then((mod) => mod.BountyQuestEngine.getInstance().incrementProgress('ems_endurance', 1, {
          strength: appliedStrength,
          wave: activeWave,
        }))
        .catch(() => {});
    }

    this.triggerHapticFeedback(valA > 50 || valB > 50 ? [80, 40, 80] : 60);
    // 带时长的指令：按通道独立到点自动归零，避免设置 A 通道覆盖/误停 B 通道的定时任务。
    const targetedOutputActive = channel === 'A'
      ? valA > 0
      : channel === 'B'
        ? valB > 0
        : (valA > 0 || valB > 0);
    if (holdSeconds !== null && holdSeconds > 0 && targetedOutputActive) {
      for (const target of stopChannels) {
        if (channelOwners[target] === this.emsChannelGenerations[target]) this.scheduleOutputStop('ems', holdSeconds, target);
      }
    }
    const holdNote = holdSeconds !== null && holdSeconds > 0
      ? `，${holdSeconds} 秒后自动归零`
      : '';
    return `电击通道 ${channel} 强度设置为 ${channel === 'AB' ? `A:${valA} B:${valB}` : (channel === 'A' ? valA : valB)}${holdNote}`;
  }

  async sendEmsWave(
    channel: 'A' | 'B' | 'AB',
    waveName: string,
    durationSec?: number,
    options: EmsWaveOptions = {},
  ): Promise<string> {
    if (this.safetyConfig.emergencyLock || this.pendingEmergencyStop) {
      const message = '急停锁已激活，拒绝执行';
      this.reportOutputRefusal('emergency_lock', message);
      return message;
    }
    if (this.currentMode === 'ble' && !this.bleManagers.ems.isConnected()) {
      throw new Error('EMS 蓝牙设备尚未连接');
    }
    if (this.currentMode === 'dglab' && !this.dglabClient.isConnected()) {
      throw new Error('DG-LAB 郊狼 App 尚未扫码绑定');
    }

    if (this.currentMode === 'ble' && this.bleManagers.ems.getEmsProtocolVersion() === 'coyote_v3' && !this.coyoteLimitsReady) {
      return '拒绝输出：Coyote V3 安全上限未同步';
    }
    if (this.currentMode === 'bridge' && (
      this.safetyConfig.maxEmsStrengthA <= 0 || this.safetyConfig.maxEmsStrengthB <= 0
    )) return '拒绝输出：Bridge 无法隔离已禁用的 EMS 通道';
    if (durationSec !== undefined) this.assertFiniteNumber(durationSec, '波形时长');
    const wave = EMSWaveEngine.getWave(waveName);
    if (!wave) return `未知波形: ${waveName}`;
    this.invalidateScheduledOutputStop('ems', channel);
    this.clearEmsOperations(channel);
    const emsGen = this.emsOperationGeneration;
    const stopGen = this.emergencyStopGeneration;
    const canonicalWaveId = wave.id;
    if (durationSec !== undefined) {
      this.assertFiniteNumber(durationSec, '波形时长');
      durationSec = Math.min(3600, Math.max(1, durationSec));
    }

    // 1. 同步更新本地状态与仿真
    if (channel === 'A' || channel === 'AB') this.currentState.ems.activeWaveA = canonicalWaveId;
    if (channel === 'B' || channel === 'AB') this.currentState.ems.activeWaveB = canonicalWaveId;
    this.currentState.ems.isShocking = this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0;
    this.simulator.sendEmsWave(channel, wave.name);
    this.notifyState();

    // 1.5 波形只决定"形状"，幅度来自强度寄存器：强度为 0 时郊狼一个包都不会写
    //     （V2/V3 分支都有 `if (strength > 0)` 守卫）。而模式工坊的波形按钮、
    //     悬浮窗锯齿波、AI 的 send_ems_wave、契约查岗与控射推进都只调波形不设强度，
    //     于是"注入了波形却毫无感觉"。这里按用户配置的随机下限自动起振兜底。
    let autoStartedStrength: number | null = null;
    if (this.currentMode !== 'bridge' && options.autoStartStrength !== false) {
      const targeted: Array<'A' | 'B'> = channel === 'A' ? ['A'] : channel === 'B' ? ['B'] : ['A', 'B'];
      const readStrength = (target: 'A' | 'B') => (
        target === 'A' ? this.currentState.ems.strengthA : this.currentState.ems.strengthB
      );
      const readLimit = (target: 'A' | 'B') => (
        target === 'A' ? this.safetyConfig.maxEmsStrengthA : this.safetyConfig.maxEmsStrengthB
      );
      const silentChannels = targeted.filter((target) => readStrength(target) <= 0 && readLimit(target) > 0);
      if (silentChannels.length > 0) {
        const configuredFloor = Math.round(normalizeSafetyLimit(this.safetyConfig.minEmsStrength, 0, 200));
        if (configuredFloor > 0) {
          for (const target of silentChannels) {
            await this.setEmsStrength(target, configuredFloor);
            if (emsGen !== this.emsOperationGeneration || stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) {
              return '电击波形已被新指令或急停中止';
            }
          }
          autoStartedStrength = Math.max(...silentChannels.map(readStrength));
        }
      }
      if (!targeted.some((target) => readStrength(target) > 0)) {
        const message = `通道 ${channel} 当前强度为 0 且无法自动起振，波形不会产生任何输出（请先设置强度，或把最小强度下限调高）`;
        this.reportOutputRefusal('zero_strength', message);
        return message;
      }
    }

    if (emsGen !== this.emsOperationGeneration || stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) {
      return '电击波形已被新指令或急停中止';
    }

    const chGenA = this.emsChannelGenerations.A;
    const chGenB = this.emsChannelGenerations.B;

    // 2. 硬件下发
    if (this.currentMode === 'ble') {
      try {
        const nextWaveA = channel === 'A' || channel === 'AB' ? canonicalWaveId : this.currentState.ems.activeWaveA;
        const nextWaveB = channel === 'B' || channel === 'AB' ? canonicalWaveId : this.currentState.ems.activeWaveB;
        const ver = this.bleManagers.ems.getEmsProtocolVersion();

        if (ver === 'coyote_v2') {
          this.coyoteStreamStep = 0;
          if (this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0) {
            this.startCoyoteStreamLoop();
            void this.tickCoyoteStreamFrame();
          }
        } else if (ver === 'coyote_v3') {
          this.coyoteStreamStep = 0;
          if (this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0) {
            this.startCoyoteStreamLoop();
            void this.tickCoyoteStreamFrame();
          }
        } else if (ver === 'v1') {
          await this.enqueueHardwareWrite('ems', async (eligible) => {
            if (eligible() && (channel === 'A' || channel === 'AB')) await this.bleManagers.ems.sendPacket(YCYEMSProtocol.buildV1ChannelPacket(1, this.currentState.ems.strengthA, this.getWaveModeIndex(nextWaveA)), undefined, undefined, eligible);
            if (eligible() && (channel === 'B' || channel === 'AB')) await this.bleManagers.ems.sendPacket(YCYEMSProtocol.buildV1ChannelPacket(2, this.currentState.ems.strengthB, this.getWaveModeIndex(nextWaveB)), undefined, undefined, eligible);
          }, true);
        } else {
          const packet = YCYEMSProtocol.buildFixedModePacket(
            this.currentState.ems.strengthA,
            this.currentState.ems.strengthB,
            this.getWaveModeIndex(nextWaveA),
            this.getWaveModeIndex(nextWaveB),
          );
          await this.enqueueHardwareWrite('ems', () => this.bleManagers.ems.sendPacket(packet), true);
        }
      } catch (e) {
        if (e instanceof HardwareWriteCancelled) return e.message;
        if (e instanceof HardwareWriteTimeoutError) await this.handleEmsWriteTimeout(e);
        await this.latchEmergencyStop();
        throw new Error(`BLE 波形下发失败: ${e instanceof Error ? e.message : String(e)}`);
      }
    } else if (this.currentMode === 'dglab') {
      // 校验通道安全上限：若目标通道上限为 0，拒绝输出
      const limitA = this.safetyConfig.maxEmsStrengthA;
      const limitB = this.safetyConfig.maxEmsStrengthB;
      if ((channel === 'A' && limitA <= 0) || (channel === 'B' && limitB <= 0) || (channel === 'AB' && limitA <= 0 && limitB <= 0)) {
        const message = channel === 'AB' ? '双通道安全上限均为 0，已拒绝放电' : `通道 ${channel} 安全上限为 0，已拒绝放电`;
        this.reportOutputRefusal('no_usable_channel', message);
        return message;
      }
      try {
        // 切换波形：清掉 APP 里尚未播放的旧波形，让新波形立即接上（推流循环负责持续补帧）。
        if (channel === 'A' || channel === 'AB') {
          await this.dglabClient.clearWave(1);
          this.resetDglabChannel('A');
        }
        if (channel === 'B' || channel === 'AB') {
          await this.dglabClient.clearWave(2);
          this.resetDglabChannel('B');
        }
        if (emsGen !== this.emsOperationGeneration || stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) {
          return '电击波形已被新指令或急停中止';
        }
        if (this.currentState.ems.strengthA > 0 || this.currentState.ems.strengthB > 0) {
          this.startDglabStreamLoop();
          await this.tickDglabStream();
        }
      } catch (error) {
        await this.latchEmergencyStop();
        throw new Error(`DG-LAB 波形下发失败: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else if (this.currentMode === 'bridge') {
      try {
        await this.triggerBridgeEvent(canonicalWaveId);
      } catch (error) {
        await this.latchEmergencyStop();
        throw error;
      }
    }

    if (emsGen !== this.emsOperationGeneration || stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) {
      return '电击波形已被新指令或急停中止';
    }

    this.triggerHapticFeedback([100, 30, 100, 30, 100]);
    if (this.currentState.ems.isShocking) {
      AchievementEngine.getInstance().checkHardwareAction('ems_wave', canonicalWaveId);
    }
    if (durationSec !== undefined) {
      const timerChannels: Array<'A' | 'B'> = channel === 'AB' ? ['A', 'B'] : [channel];
      for (const ch of timerChannels) {
        const expectedChGen = ch === 'A' ? chGenA : chGenB;
        if (expectedChGen !== this.emsChannelGenerations[ch]) continue;
        if (this.activeEmsStopTimers[ch]) {
          clearTimeout(this.activeEmsStopTimers[ch]!);
          this.activeEmsStopTimers[ch] = null;
        }
        this.activeEmsStopTimers[ch] = setTimeout(() => {
          this.activeEmsStopTimers[ch] = null;
          if (expectedChGen === this.emsChannelGenerations[ch] && stopGen === this.emergencyStopGeneration) {
            void this.setEmsStrength(ch, 0).catch((error) => {
              console.warn(`EMS 通道 ${ch} 定时停止失败:`, error);
              if (expectedChGen === this.emsChannelGenerations[ch]) void this.latchEmergencyStop();
            });
          }
        }, durationSec * 1000);
      }
    }
    const autoNote = autoStartedStrength !== null
      ? `；原本强度为 0，已自动按安全下限 ${autoStartedStrength} 起振`
      : '';
    return `通道 ${channel} 正在输出电击波形: ${wave.name}${durationSec ? `（${durationSec} 秒）` : ''}${autoNote}`;
  }

  // ================= 飞机杯 / 跳蛋 马达控制 =================

  public isOpossumToyConnected(): boolean {
    return this.isOpossumConnected();
  }

  async setToyMotor(
    motorA: number,
    motorB: number,
    motorC: number,
    options?: { preservePattern?: boolean },
  ): Promise<string> {
    this.assertFiniteNumber(motorA, '马达 A 速率');
    this.assertFiniteNumber(motorB, '马达 B 速率');
    this.assertFiniteNumber(motorC, '马达 C 速率');
    const isStopping = motorA <= 0 && motorB <= 0 && motorC <= 0;
    if ((this.safetyConfig.emergencyLock || this.pendingEmergencyStop) && !isStopping) return '急停锁已激活，拒绝执行';
    if (this.currentMode === 'bridge' && !isStopping) {
      throw new Error('API Bridge 不支持直接设置马达速率，请使用已配置的事件 ID');
    }
    if (this.currentMode === 'ble' && !isStopping && !this.bleManagers.toy.isConnected()) {
      throw new Error('玩具蓝牙设备尚未连接');
    }
    this.toyOutputEpoch++;
    this.invalidateScheduledOutputStop('toy');
    if (!options?.preservePattern) {
      this.clearToyOperations();
      this.currentState.toy.activePattern = null;
      this.currentState.toy.patternRemainingSec = 0;
      this.currentState.toy.isTurbo = false;
    }

    // 各通道独立速率截断
    const limitA = this.safetyConfig.maxToyMotorARate ?? 20;
    const limitB = this.safetyConfig.maxToyMotorBRate ?? 2;
    const limitC = this.safetyConfig.maxToyMotorCRate ?? 20;
    const a = Math.max(0, Math.min(limitA, Math.round(motorA)));
    const b = Math.max(0, Math.min(limitB, Math.round(motorB)));
    // 负鼠只有 A/B 两路震动，C 路不存在，状态里也不应显示在转
    const c = this.isOpossumConnected() ? 0 : Math.max(0, Math.min(limitC, Math.round(motorC)));

    // 1. 同步即时更新本地状态与仿真
    this.currentState.toy.motorA = a;
    this.currentState.toy.motorB = b;
    this.currentState.toy.motorC = c;
    this.simulator.setToyMotor(a, b, c);
    this.notifyState();

    // 2. 硬件下发
    if (this.currentMode === 'ble' && this.bleManagers.toy.isConnected()) {
      try {
        await this.writeToyRates(a, b, c);
      } catch (e) {
        if (e instanceof HardwareWriteCancelled) return e.message;
        const detail = e instanceof Error ? e.message : String(e);
        // 马达不是生命保障通道：先把本通道归零并确认停机指令真的送达。
        // 只有连停止指令都发不出去时才升级为全局急停锁，
        // 否则一次玩具写入抖动就会永久锁死整个 App 的全部输出。
        this.currentState.toy.motorA = 0;
        this.currentState.toy.motorB = 0;
        this.currentState.toy.motorC = 0;
        this.simulator.setToyMotor(0, 0, 0);
        this.notifyState();
        this.stopOpossumStreamLoop();
        try {
          await this.sendPacketWithTimeout(this.bleManagers.toy.sendPacket(this.toyStopPacket()));
        } catch {
          await this.latchEmergencyStop();
          throw new Error(`BLE 玩具马达下发失败且无法确认停机，已锁定全局急停: ${detail}`);
        }
        throw new Error(`BLE 玩具马达下发失败（已确认停机）: ${detail}`);
      }
    } else if (this.currentMode === 'bridge' && isStopping) {
      await this.triggerBridgeEvent('_stop_all');
    }

    if (a > 0 || b > 0 || c > 0) {
      this.triggerHapticFeedback(Math.max(a, b, c) * 10);
      AchievementEngine.getInstance().checkHardwareAction('toy_motor', undefined, Math.max(a, b, c));
    }

    return `马达速率已调整: A(主抽插):${a} B(吮吸):${b} C(旋转):${c}`;
  }

  async setTimedToyMotor(a: number, b: number, c: number, durationSec: number): Promise<string> {
    this.assertFiniteNumber(durationSec, '马达时长');
    const stopEpoch = this.emergencyStopGeneration;
    const expected = this.toyOutputEpoch + 1;
    const result = await this.setToyMotor(a, b, c);
    if (stopEpoch === this.emergencyStopGeneration && expected === this.toyOutputEpoch
      && !this.safetyConfig.emergencyLock && !/(拒绝|失败|取消|中止)/.test(result)
      && (this.currentState.toy.motorA > 0 || this.currentState.toy.motorB > 0 || this.currentState.toy.motorC > 0)) {
      this.scheduleOutputStop('toy', durationSec);
    }
    return result;
  }

  async playToyPattern(patternId: string, durationSec: number = 30): Promise<string> {
    if (this.safetyConfig.emergencyLock || this.pendingEmergencyStop) return '急停锁已激活，拒绝执行';

    const canonicalPatternId = TOY_PATTERN_ALIASES[patternId] || patternId;
    const pattern = TOY_PATTERNS[canonicalPatternId];
    if (!pattern) return `未找到律动模式: ${patternId}`;

    AchievementEngine.getInstance().checkHardwareAction('toy_pattern', canonicalPatternId);

    this.assertFiniteNumber(durationSec, '模式时长');
    durationSec = Math.min(3600, Math.max(1, durationSec));
    if (this.currentMode === 'ble' && !this.bleManagers.toy.isConnected()) {
      throw new Error('玩具蓝牙设备尚未连接');
    }
    this.clearToyOperations();
    const generation = this.toyOperationGeneration;

    this.currentState.toy.activePattern = pattern.name;
    this.currentState.toy.patternRemainingSec = durationSec;
    this.simulator.setToyPattern(pattern.name, durationSec);
    this.notifyState();

    if (this.currentMode === 'bridge') {
      try {
        await this.triggerBridgeEvent(canonicalPatternId);
      } catch (error) {
        this.currentState.toy.activePattern = null;
        this.currentState.toy.patternRemainingSec = 0;
        this.notifyState();
        await this.latchEmergencyStop();
        throw error;
      }
      this.activeToyPatternTimer = setTimeout(() => {
        if (generation === this.toyOperationGeneration) {
          void this.stopToy().catch((error) => {
            console.warn('Bridge 玩具模式定时停止失败:', error);
            if (generation === this.toyOperationGeneration) void this.latchEmergencyStop();
          });
        }
      }, durationSec * 1000);
      return `已通过 API Bridge 触发玩具事件【${canonicalPatternId}】（本地计时 ${durationSec} 秒）`;
    }

    // 启动按帧序列播放
    let stepIndex = 0;
    const startTime = Date.now();

    const runStep = async () => {
      if (generation !== this.toyOperationGeneration || this.safetyConfig.emergencyLock) return;
      const elapsedSec = (Date.now() - startTime) / 1000;
      const remain = Math.max(0, Math.round(durationSec - elapsedSec));
      this.currentState.toy.patternRemainingSec = remain;
      this.notifyState();

      if (elapsedSec >= durationSec) {
        await this.stopToy();
        return;
      }

      const seq = pattern.sequence;
      const [mA, mB, mC, dur] = seq[stepIndex % seq.length];
      await this.setToyMotor(mA, mB, mC, { preservePattern: true });
      if (generation !== this.toyOperationGeneration || this.safetyConfig.emergencyLock) return;
      stepIndex++;

      this.activeToyPatternTimer = setTimeout(() => {
        void runStep().catch((error) => {
          console.warn('玩具律动序列执行失败:', error);
          if (generation === this.toyOperationGeneration) void this.latchEmergencyStop();
        });
      }, dur * 1000);
    };

    try {
      await runStep();
    } catch (error) {
      if (generation === this.toyOperationGeneration) {
        this.clearToyOperations();
        this.currentState.toy.activePattern = null;
        this.currentState.toy.patternRemainingSec = 0;
        this.simulator.setToyPattern(null, 0);
        this.notifyState();
      }
      throw error;
    }
    return `正在播放律动模式【${pattern.name}】（预计 ${durationSec} 秒）`;
  }

  async triggerTurbo(durationSec: number = 5): Promise<string> {
    if (this.safetyConfig.emergencyLock || this.pendingEmergencyStop) return '急停锁已激活，拒绝执行';
    this.assertFiniteNumber(durationSec, 'Turbo 时长');
    if (this.currentMode === 'ble' && !this.bleManagers.toy.isConnected()) {
      throw new Error('玩具蓝牙设备尚未连接');
    }
    durationSec = Math.min(60, Math.max(1, durationSec));
    this.clearToyOperations();
    const generation = this.toyOperationGeneration;

    this.currentState.toy.isTurbo = true;
    this.simulator.setTurbo(true);
    this.notifyState();

    if (this.currentMode === 'bridge') {
      try {
        await this.triggerBridgeEvent('toy_turbo');
      } catch (error) {
        await this.latchEmergencyStop();
        throw error;
      }
      if (generation !== this.toyOperationGeneration || this.safetyConfig.emergencyLock) {
        return '超频冲刺已被中止';
      }
      this.turboTimer = setTimeout(() => {
        if (generation === this.toyOperationGeneration) {
          void this.stopToy().catch((error) => {
            console.warn('Bridge Turbo 定时停止失败:', error);
            if (generation === this.toyOperationGeneration) void this.latchEmergencyStop();
          });
        }
      }, durationSec * 1000);
      return `已通过 API Bridge 触发事件【toy_turbo】（本地计时 ${durationSec} 秒）`;
    }

    this.currentState.toy.isTurbo = true;
    this.simulator.setTurbo(true, {
      a: this.safetyConfig.maxToyMotorARate,
      b: this.safetyConfig.maxToyMotorBRate,
      c: this.safetyConfig.maxToyMotorCRate,
    });
    try {
      await this.setToyMotor(20, 20, 20, { preservePattern: true });
    } catch (error) {
      if (generation === this.toyOperationGeneration) {
        this.currentState.toy.isTurbo = false;
        this.simulator.setTurbo(false);
        this.notifyState();
      }
      throw error;
    }
    if (generation !== this.toyOperationGeneration || this.safetyConfig.emergencyLock) {
      return '超频冲刺已被中止';
    }
    this.triggerHapticFeedback([200, 50, 200, 50, 200]);

    this.turboTimer = setTimeout(() => {
      void (async () => {
        if (generation !== this.toyOperationGeneration || this.safetyConfig.emergencyLock) return;
        this.currentState.toy.isTurbo = false;
        this.simulator.setTurbo(false);
        await this.setToyMotor(4, 2, 2, { preservePattern: true });
        if (generation !== this.toyOperationGeneration) return;
        this.turboTimer = null;
        this.notifyState();
      })().catch((error) => {
        console.warn('Turbo 降速失败:', error);
        if (generation === this.toyOperationGeneration) void this.latchEmergencyStop();
      });
    }, durationSec * 1000);

    return `⚡【一键超频暴走】全马达拉满至 20 极速冲刺（持续 ${durationSec} 秒）！`;
  }

  async stopToy(): Promise<void> {
    this.invalidateScheduledOutputStop('toy');
    this.clearToyOperations();
    this.currentState.toy.activePattern = null;
    this.currentState.toy.patternRemainingSec = 0;
    this.currentState.toy.isTurbo = false;
    this.simulator.stopToy();
    this.notifyState();

    if (this.currentMode === 'bridge') {
      await this.triggerBridgeEvent('_stop_all');
    } else {
      await this.setToyMotor(0, 0, 0);
    }
  }

  // ================= 智能灌肠机控制 =================

  private async stopOldEnemaPump(eligible: () => boolean) {
    if (!eligible()) throw new HardwareWriteCancelled();
    const enema = this.bleManagers.enema;
    await enema.sendPacket(YCYEnemaProtocol.buildStopPacket(), undefined, undefined, eligible);
    if (!eligible()) throw new HardwareWriteCancelled();
    // A GATT write is not a pump acknowledgement. Wait for a fresh idle status.
    let release = () => {};
    const idle = new Promise<void>((resolve, reject) => {
      let finished = false;
      const finish = (error?: Error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        this.enemaIdleWaiters.delete(check);
        if (error) reject(error); else resolve();
      };
      const check = () => finish(eligible() ? undefined : new HardwareWriteCancelled());
      const timer = setTimeout(() => finish(new Error('旧水泵未确认停止，已取消作业切换')), 1000);
      release = () => finish();
      this.enemaIdleWaiters.add(check);
    });
    try {
      await Promise.all([idle, enema.sendPacket(YCYEnemaProtocol.buildQueryStatusPacket(), undefined, undefined, eligible)]);
    } finally { release(); }
  }

  async enemaFill(durationSec: number): Promise<string> {
    if (this.safetyConfig.emergencyLock || this.pendingEmergencyStop) return '急停锁已激活，拒绝执行';

    this.assertFiniteNumber(durationSec, '注水时长');
    if (this.currentMode === 'bridge') {
      throw new Error('API Bridge 不支持直接设置注水时长，请使用灌肠模式事件');
    }
    if (this.currentMode === 'ble' && !this.bleManagers.enema.isConnected()) {
      throw new Error('灌肠机蓝牙设备尚未连接');
    }
    const oldPumpRunning = this.currentState.enema.waterPumpState !== 0;
    this.clearEnemaOperations();
    const generation = this.enemaOperationGeneration;
    const stopGen = this.emergencyStopGeneration;
    const maxDuration = Math.floor(this.safetyConfig.maxEnemaDurationSec);
    if (maxDuration <= 0) return '灌肠机自动输出上限为 0，拒绝执行';
    const dur = Math.max(1, Math.min(maxDuration, Math.round(durationSec)));
    
    if (this.currentMode === 'ble' && oldPumpRunning) {
      try {
        await this.enqueueHardwareWrite('enema', this.stopOldEnemaPump.bind(this), true);
      } catch (error) {
        if (!(error instanceof HardwareWriteCancelled)) await this.latchEmergencyStop();
        throw error;
      }
      if (generation !== this.enemaOperationGeneration || stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) return '已取消作业切换';
    }

    // 1. 同步状态与仿真
    this.simulator.setEnemaPeristaltic(1);
    this.currentState.enema.peristalticState = 1;
    this.currentState.enema.waterPumpState = 0;
    this.notifyState();

    // 2. 硬件下发
    if (this.currentMode === 'ble') {
      try {
        const packet = YCYEnemaProtocol.buildPeristalticPacket(1, dur);
        await this.enqueueHardwareWrite('enema', (eligible) => this.bleManagers.enema.sendPacket(packet, undefined, undefined, eligible), true);
      } catch (e) {
        if (e instanceof HardwareWriteCancelled) return e.message;
        await this.latchEmergencyStop();
        throw new Error(`BLE 灌肠注水下发失败: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    if (generation !== this.enemaOperationGeneration || stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) {
      return '灌肠注水已被新指令或急停中止';
    }

    this.scheduleEnemaOperation(() => {
      if (generation === this.enemaOperationGeneration) {
        this.simulator.setEnemaPeristaltic(0);
        this.currentState.enema.peristalticState = 0;
        this.notifyState();
      }
    }, dur * 1000);

    this.triggerHapticFeedback([150, 50, 150]);
    AchievementEngine.getInstance().checkHardwareAction('enema_fill', undefined, dur);
    return `灌肠机启动蠕动泵正转注水（持续 ${dur} 秒）`;
  }

  async enemaDrain(durationSec: number): Promise<string> {
    if (this.safetyConfig.emergencyLock || this.pendingEmergencyStop) return '急停锁已激活，拒绝执行';

    this.assertFiniteNumber(durationSec, '排水时长');
    if (this.currentMode === 'bridge') {
      throw new Error('API Bridge 不支持直接设置排水时长，请使用灌肠模式事件');
    }
    if (this.currentMode === 'ble' && !this.bleManagers.enema.isConnected()) {
      throw new Error('灌肠机蓝牙设备尚未连接');
    }
    const oldPumpRunning = this.currentState.enema.waterPumpState !== 0;
    this.clearEnemaOperations();
    const generation = this.enemaOperationGeneration;
    const stopGen = this.emergencyStopGeneration;
    const maxDuration = Math.floor(this.safetyConfig.maxEnemaDurationSec);
    if (maxDuration <= 0) return '灌肠机自动输出上限为 0，拒绝执行';
    const dur = Math.max(1, Math.min(maxDuration, Math.round(durationSec)));

    if (this.currentMode === 'ble' && oldPumpRunning) {
      try {
        await this.enqueueHardwareWrite('enema', this.stopOldEnemaPump.bind(this), true);
      } catch (error) {
        if (!(error instanceof HardwareWriteCancelled)) await this.latchEmergencyStop();
        throw error;
      }
      if (generation !== this.enemaOperationGeneration || stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) return '已取消作业切换';
    }

    // 1. 同步状态与仿真
    this.simulator.setEnemaPeristaltic(2);
    this.simulator.setEnemaWaterPump(1);
    this.currentState.enema.peristalticState = 2;
    this.currentState.enema.waterPumpState = 1;
    this.notifyState();

    // 2. 硬件下发
    if (this.currentMode === 'ble') {
      try {
        const p1 = YCYEnemaProtocol.buildPeristalticPacket(2, dur);
        const p2 = YCYEnemaProtocol.buildWaterPumpPacket(1, dur);
        await this.enqueueHardwareWrite('enema', async (eligible) => {
          await this.bleManagers.enema.sendPacket(p1, undefined, undefined, eligible);
          if (eligible()) await this.bleManagers.enema.sendPacket(p2, undefined, undefined, eligible);
        }, true);
      } catch (e) {
        if (e instanceof HardwareWriteCancelled) return e.message;
        await this.latchEmergencyStop();
        throw new Error(`BLE 灌肠排水下发失败: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    if (generation !== this.enemaOperationGeneration || stopGen !== this.emergencyStopGeneration || this.safetyConfig.emergencyLock) {
      return '灌肠排水已被新指令或急停中止';
    }

    this.scheduleEnemaOperation(() => {
      if (generation === this.enemaOperationGeneration) {
        this.simulator.setEnemaPeristaltic(0);
        this.simulator.setEnemaWaterPump(0);
        this.currentState.enema.peristalticState = 0;
        this.currentState.enema.waterPumpState = 0;
        this.notifyState();
      }
    }, dur * 1000);

    this.triggerHapticFeedback([100, 30, 100]);
    AchievementEngine.getInstance().checkHardwareAction('enema_drain', undefined, dur);
    return `灌肠机启动反转抽水与排空泵（持续 ${dur} 秒）`;
  }

  async playEnemaPattern(
    patternId: string,
    maxTotalSec: number = DEFAULT_ENEMA_PATTERN_MAX_TOTAL_SEC,
  ): Promise<string> {
    if (this.safetyConfig.emergencyLock || this.pendingEmergencyStop) return '急停锁已激活，拒绝执行';
    if (this.safetyConfig.maxEnemaDurationSec <= 0) return '灌肠机自动输出上限为 0，拒绝执行';

    const canonicalPatternId = ENEMA_PATTERN_ALIASES[patternId] || patternId;
    const pattern = ENEMA_PATTERNS[canonicalPatternId];
    if (!pattern) return `未找到灌肠流程: ${patternId}`;
    if (this.currentMode === 'ble' && !this.bleManagers.enema.isConnected()) {
      throw new Error('灌肠机蓝牙设备尚未连接');
    }

    this.clearEnemaOperations();
    const generation = this.enemaOperationGeneration;

    this.assertFiniteNumber(maxTotalSec, '灌肠流程总时长');
    const totalLimitSec = Math.min(3600, Math.max(1, Math.round(maxTotalSec)));
    const startedAt = Date.now();

    this.currentState.enema.activePattern = pattern.name;
    this.currentState.enema.patternRemainingSec = totalLimitSec;
    this.simulator.setEnemaPattern(pattern.name);
    this.notifyState();

    // 绝对兜底：即使某一步卡住不再推进，也必须在上限到点时停机；停机失败立即锁死急停。
    this.scheduleEnemaOperation(() => {
      if (generation === this.enemaOperationGeneration) {
        void this.stopEnema().catch(() => {
          if (generation === this.enemaOperationGeneration) void this.latchEmergencyStop();
        });
      }
    }, totalLimitSec * 1000);

    if (this.currentMode === 'bridge') {
      try {
        await this.triggerBridgeEvent(canonicalPatternId);
      } catch (error) {
        await this.latchEmergencyStop();
        throw error;
      }
      return `已通过 API Bridge 触发灌肠事件【${canonicalPatternId}】`;
    }

    let stepIndex = 0;
    const runStep = async () => {
      if (generation !== this.enemaOperationGeneration || this.safetyConfig.emergencyLock) return;
      // 总时长闸门：loop 流程不再能无限循环。
      const elapsedSec = (Date.now() - startedAt) / 1000;
      if (elapsedSec >= totalLimitSec) {
        await this.stopEnema();
        return;
      }
      this.currentState.enema.patternRemainingSec = Math.max(0, Math.round(totalLimitSec - elapsedSec));
      const seq = pattern.sequence;
      if (stepIndex >= seq.length) {
        if (pattern.loop) stepIndex = 0;
        else {
          await this.stopEnema();
          return;
        }
      }

      const [dir, pump, configuredDuration] = seq[stepIndex];
      const isPumpRunning = dir !== 0 || pump !== 0;
      if (this.safetyConfig.maxEnemaDurationSec <= 0) { await this.stopEnema(); return; }
      const rawDur = isPumpRunning ? this.getRandomEnemaDuration(configuredDuration) : configuredDuration;
      if (isPumpRunning && rawDur <= 0) { await this.stopEnema(); return; }
      const remainingBeforeSendSec = Math.max(1, Math.floor(totalLimitSec - elapsedSec));
      const dur = Math.max(1, Math.min(rawDur, remainingBeforeSendSec));
      this.simulator.setEnemaPeristaltic(dir);
      this.simulator.setEnemaWaterPump(pump);
      this.currentState.enema.peristalticState = dir;
      this.currentState.enema.waterPumpState = pump;
      this.notifyState();

      if (this.currentMode === 'ble') {
        try {
          await this.enqueueHardwareWrite('enema', async (eligible) => {
            const maySend = () => eligible() && generation === this.enemaOperationGeneration && this.safetyConfig.maxEnemaDurationSec > 0;
            if (!maySend()) return;
            await this.bleManagers.enema.sendPacket(YCYEnemaProtocol.buildPeristalticPacket(dir, Math.round(dur)), undefined, undefined, maySend);
            if (maySend()) await this.bleManagers.enema.sendPacket(YCYEnemaProtocol.buildWaterPumpPacket(pump, Math.round(dur)), undefined, undefined, maySend);
          }, true);
        } catch (e) {
          if (e instanceof HardwareWriteCancelled) return;
          await this.latchEmergencyStop();
          throw new Error(`BLE 灌肠序列下发失败: ${e instanceof Error ? e.message : String(e)}`);
        }
      }

      if (generation !== this.enemaOperationGeneration || this.safetyConfig.emergencyLock) return;
      stepIndex++;
      // 单步也不得越过总预算，避免最后一步把总时长顶穿。
      const remainingSec = Math.max(1, totalLimitSec - (Date.now() - startedAt) / 1000);
      this.activeEnemaPatternTimer = setTimeout(() => {
        void runStep().catch((error) => {
          console.warn('灌肠流程执行失败:', error);
          if (generation === this.enemaOperationGeneration) void this.latchEmergencyStop();
        });
      }, Math.min(dur, remainingSec) * 1000);
    };

    await runStep();
    return `正在执行灌肠流程【${pattern.name}】（总时长上限 ${totalLimitSec} 秒${pattern.loop ? '，循环流程到点自动停止' : ''}）`;
  }

  async stopEnema(): Promise<void> {
    this.clearEnemaOperations();
    this.simulator.stopEnema();
    this.currentState.enema.peristalticState = 0;
    this.currentState.enema.waterPumpState = 0;
    this.currentState.enema.activePattern = null;
    this.currentState.enema.patternRemainingSec = 0;
    this.notifyState();

    if (this.currentMode === 'ble') {
      if (this.bleManagers.enema.isConnected()) {
        const packet = YCYEnemaProtocol.buildStopPacket();
        try {
          await this.enqueueHardwareWrite('enema', (eligible) => this.bleManagers.enema.sendPacket(packet, undefined, undefined, eligible), true, true);
        } catch (queueErr) {
          try {
            await this.sendPacketWithTimeout(this.bleManagers.enema.sendPacket(packet));
          } catch {
            await this.latchEmergencyStop();
            throw queueErr;
          }
        }
      }
    } else if (this.currentMode === 'bridge') {
      await this.triggerBridgeEvent('_stop_all');
    }
  }

  // ================= 全局一键紧急制动 (E-STOP) =================

  async emergencyStop(recordAchievement: boolean = false): Promise<string> {
    return (await this.emergencyStopDetailed(recordAchievement)).summary;
  }

  emergencyStopDetailed(recordAchievement = false): Promise<HardwareStopReport> {
    if (this.pendingEmergencyStop) return this.pendingEmergencyStop;
    if (this.suppressReentrantEmergencyStop) {
      return Promise.resolve(formatHardwareStopReport(this.emergencyStopGeneration, {}));
    }
    let settle!: (report: HardwareStopReport) => void;
    let reject!: (error: unknown) => void;
    const pending = new Promise<HardwareStopReport>((resolve, fail) => { settle = resolve; reject = fail; });
    this.pendingEmergencyStop = pending;
    void this.performEmergencyStop(recordAchievement).then(settle, reject);
    void pending.then(() => {
      if (this.pendingEmergencyStop === pending) this.pendingEmergencyStop = undefined;
    }, () => {
      if (this.pendingEmergencyStop === pending) this.pendingEmergencyStop = undefined;
    });
    return pending;
  }

  private async performEmergencyStop(recordAchievement: boolean): Promise<HardwareStopReport> {
    this.emergencyStopGeneration++;
    const stopGen = this.emergencyStopGeneration;
    const stoppedMode = this.currentMode;
    const runningWrites = [...this.inFlightHardwareWrites];
    this.invalidateQueuedHardwareWrites();
    this.stopCoyoteStreamLoop();
    this.stopDglabStreamLoop();
    this.stopOpossumStreamLoop();
    this.clearEmsOperations();
    this.clearToyOperations();
    this.clearEnemaOperations();
    this.invalidateScheduledOutputStop('ems');
    this.invalidateScheduledOutputStop('toy');
    const emsGen = this.emsOperationGeneration;
    const toyGen = this.toyOperationGeneration;
    const enemaGen = this.enemaOperationGeneration;

    // 先同步更新安全状态，避免等待 BLE/网络期间 UI 仍显示设备运行。
    this.currentState.ems.strengthA = 0;
    this.currentState.ems.strengthB = 0;
    this.currentState.ems.activeWaveA = null;
    this.currentState.ems.activeWaveB = null;
    this.currentState.ems.isShocking = false;
    this.currentState.toy.motorA = 0;
    this.currentState.toy.motorB = 0;
    this.currentState.toy.motorC = 0;
    this.currentState.toy.activePattern = null;
    this.currentState.toy.patternRemainingSec = 0;
    this.currentState.toy.isTurbo = false;

    this.currentState.enema.peristalticState = 0;
    this.currentState.enema.waterPumpState = 0;
    this.currentState.enema.activePattern = null;
    this.currentState.enema.patternRemainingSec = 0;
    this.notifyState();

    this.opossumCommand = this.isOpossumConnected() ? { A: 0, B: 0, at: Date.now() } : null;
    const devices: HardwareStopReport['devices'] = {};
    const expected = new Set<HardwareStopDevice>();
    const targetBle = (['ems', 'toy', 'enema'] as const).filter((kind) =>
      this.bleManagers[kind].isConnected() || (stoppedMode === 'ble' && this.currentState.devices?.[kind]?.isConnected),
    );
    targetBle.forEach((kind) => expected.add(kind));
    const wantsDglab = stoppedMode === 'dglab' || this.dglabClient.isConnected();
    const wantsBridge = stoppedMode === 'bridge';
    const bridgeReady = wantsBridge && (this.currentState.connectionStatus === 'connected' || this.unconfirmedStops.has('bridge'));
    if (this.dglabClient.isConnected()) expected.add('dglab');
    if (bridgeReady) expected.add('bridge');

    const stopPhysicalOutputs = async (only?: HardwareStopDevice) => {
      const attempts: Promise<void>[] = [];
      const track = (kind: HardwareStopDevice, operation: () => Promise<HardwareStopResult>) => {
        attempts.push((async () => {
          try { devices[kind] = await operation(); }
          catch (error) { devices[kind] = { status: 'failed', detail: error instanceof Error ? error.message : '停止下发异常' }; }
        })());
      };
      if (!only) {
        this.simulator.emergencyStop();
        if (stoppedMode === 'simulator') devices.simulator = { status: 'confirmed' };
      }
      if (wantsDglab && (!only || only === 'dglab')) track('dglab', () => this.dglabClient.emergencyStop());
      for (const kind of targetBle) {
        if (only && only !== kind) continue;
        track(kind, async () => {
          const ble = this.bleManagers[kind];
          if (!ble.isConnected()) return { status: 'disconnected' };
          let packet: Uint8Array;
          let expectsSeq: number | undefined;
          if (kind === 'ems') {
            const ver = this.bleManagers.ems.getEmsProtocolVersion();
            if (ver === 'coyote_v3') expectsSeq = this.nextCoyoteSeq();
            packet = ver === 'coyote_v2' ? CoyoteV2Protocol.buildStopPacket()
              : ver === 'coyote_v3' ? CoyoteV3Protocol.buildStopPacket(expectsSeq)
              : ver === 'v1' ? YCYEMSProtocol.buildV1StopPacket() : YCYEMSProtocol.buildStopPacket();
          } else packet = kind === 'toy' ? this.toyStopPacket() : YCYEnemaProtocol.buildStopPacket();
          const timeout = Math.max(50, Math.min(2500, this.hardwareWriteTimeoutMs));
          if (expectsSeq === undefined) return ble.sendStopPacket(packet, timeout);
          let complete!: (confirmed: boolean) => void;
          const ackPromise = new Promise<boolean>((resolve) => { complete = resolve; });
          const expectedAck = { seq: expectsSeq, connection: ble.getConnectionGeneration?.(), complete: () => complete(true) };
          this.coyoteStopAck = expectedAck;
          const timer = setTimeout(() => complete(false), timeout);
          try {
            const result = await ble.sendStopPacket(packet, timeout);
            return result.status === 'sent_unconfirmed' && await ackPromise ? { status: 'confirmed' } : result;
          } finally {
            clearTimeout(timer);
            if (this.coyoteStopAck === expectedAck) this.coyoteStopAck = undefined;
          }
        });
      }
      if (bridgeReady && (!only || only === 'bridge')) {
        const opEpoch = ++this.bridgeOpEpoch;
        track('bridge', () => this.imClient.sendEmergencyStop(opEpoch));
      } else if (!only && wantsBridge && !bridgeReady) {
        devices.bridge = { status: 'disconnected' };
      }
      await Promise.all(attempts);
    };

    const publish = () => {
      for (const [kind, result] of Object.entries(devices) as [HardwareStopDevice, HardwareStopResult][]) {
        if (result.status === 'confirmed') this.unconfirmedStops.delete(kind);
        else if (expected.has(kind) || result.status === 'failed' || result.status === 'sent_unconfirmed') this.unconfirmedStops.add(kind);
      }
      for (const kind of this.unconfirmedStops) devices[kind] ??= this.lastEmergencyStopReport?.devices[kind]
        ?? { status: 'sent_unconfirmed', detail: '之前的停止仍未确认' };
      const report = formatHardwareStopReport(stopGen, { ...devices });
      if (this.emergencyStopGeneration === stopGen) {
        this.lastEmergencyStopReport = report;
        if (this.unconfirmedStops.size) this.latchUnconfirmedStop();
        if (Object.values(devices).some((result) => result.status === 'failed')) this.currentState.connectionStatus = 'error';
        this.notifyState();
      }
      return report;
    };

    await stopPhysicalOutputs();
    for (const kind of expected) {
      if (devices[kind]?.status === 'confirmed'
        && runningWrites.some(([write, channel]) => channel === kind && this.inFlightHardwareWrites.has(write))) {
        devices[kind] = { status: 'sent_unconfirmed', detail: '先前写入仍未结束，等待再次确认停止' };
      }
    }
    const report = publish();
    // Retry a particular device when its outstanding writes drain; a stuck
    // transport must not prevent other devices from confirming their stops.
    for (const kind of expected) {
      const stale = runningWrites.filter(([, channel]) => channel === kind).map(([write]) => write);
      if (!stale.length) continue;
      void Promise.allSettled(stale).then(async () => {
        if (this.currentMode !== stoppedMode || this.emergencyStopGeneration !== stopGen
          || (kind === 'ems' && this.emsOperationGeneration !== emsGen)
          || (kind === 'toy' && this.toyOperationGeneration !== toyGen)
          || (kind === 'enema' && this.enemaOperationGeneration !== enemaGen)) return;
        await stopPhysicalOutputs(kind);
        if (this.emergencyStopGeneration === stopGen) publish();
      }).catch((error) => console.warn('急停补偿指令发送失败:', error));
    }

    this.triggerHapticFeedback([300, 100, 300]);
    if (recordAchievement && report.ok) AchievementEngine.getInstance().checkHardwareAction('stop');
    return report;
  }
}
