/**
 * Galgame / 视觉小说风格打字机 Blip 轻音效引擎（纯 Web Audio API 零外部资源）
 *
 * 特性：
 * - 流式吐字时合成极柔和的短脉冲轻音（默认关闭，用户可一键开启）；
 * - 支持按角色独立设置音高（Hz）与音色波形（sine 柔和 / triangle 清脆 / soft_square 像素复古）；
 * - 内置 58ms 节流与音量柔和包络（防爆音、防高频刺耳），不依赖任何音频文件。
 */

export type TavernBlipWaveform = 'sine' | 'triangle' | 'square';

export interface TavernTextBlipConfig {
  enabled: boolean;
  volume: number; // 0.02..0.35
  basePitchHz: number; // 180..920
  waveform: TavernBlipWaveform;
  perCardPitch: Record<string, { pitchHz: number; waveform?: TavernBlipWaveform }>;
}

const TAVERN_TEXT_BLIP_KEY = 'ycy_tavern_text_blip_v1';

export const DEFAULT_TAVERN_TEXT_BLIP_CONFIG: TavernTextBlipConfig = {
  enabled: false,
  volume: 0.08,
  basePitchHz: 460,
  waveform: 'sine',
  perCardPitch: {},
};

const clampNum = (val: unknown, fallback: number, min: number, max: number): number => {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

export const normalizeTavernTextBlipConfig = (value: unknown): TavernTextBlipConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const waveform: TavernBlipWaveform = raw.waveform === 'triangle' || raw.waveform === 'square' ? raw.waveform : 'sine';
  const perCardPitch: TavernTextBlipConfig['perCardPitch'] = {};
  if (raw.perCardPitch && typeof raw.perCardPitch === 'object' && !Array.isArray(raw.perCardPitch)) {
    for (const [k, v] of Object.entries(raw.perCardPitch as Record<string, unknown>).slice(0, 100)) {
      if (!k || !v || typeof v !== 'object') continue;
      const entry = v as Record<string, unknown>;
      perCardPitch[k] = {
        pitchHz: Math.round(clampNum(entry.pitchHz, 460, 180, 920)),
        ...(entry.waveform === 'sine' || entry.waveform === 'triangle' || entry.waveform === 'square'
          ? { waveform: entry.waveform }
          : {}),
      };
    }
  }
  return {
    enabled: raw.enabled === true,
    volume: Math.round(clampNum(raw.volume, 0.08, 0.02, 0.3) * 100) / 100,
    basePitchHz: Math.round(clampNum(raw.basePitchHz, 460, 180, 920)),
    waveform,
    perCardPitch,
  };
};

let cachedBlipRaw: string | null = null;
let cachedBlipConfig: TavernTextBlipConfig | null = null;

export const loadTavernTextBlipConfig = (): TavernTextBlipConfig => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_TEXT_BLIP_CONFIG };
  try {
    const raw = localStorage.getItem(TAVERN_TEXT_BLIP_KEY);
    if (raw === cachedBlipRaw && cachedBlipConfig) return cachedBlipConfig;
    const normalized = normalizeTavernTextBlipConfig(JSON.parse(raw || '{}'));
    cachedBlipRaw = raw;
    cachedBlipConfig = normalized;
    return normalized;
  } catch {
    return { ...DEFAULT_TAVERN_TEXT_BLIP_CONFIG };
  }
};

export const saveTavernTextBlipConfig = (patch: Partial<TavernTextBlipConfig>): TavernTextBlipConfig => {
  const current = loadTavernTextBlipConfig();
  const next = normalizeTavernTextBlipConfig({ ...current, ...patch });
  if (typeof localStorage !== 'undefined') {
    try {
      const serialized = JSON.stringify(next);
      localStorage.setItem(TAVERN_TEXT_BLIP_KEY, serialized);
      cachedBlipRaw = serialized;
      cachedBlipConfig = next;
    } catch {}
  }
  return next;
};

/**
 * 为指定角色解析稳定的音高（若未单独配置，则基于 cardId 派生柔和的专属微调音高）。
 */
export const resolveCardBlipVoice = (
  config: TavernTextBlipConfig,
  cardId?: string,
): { pitchHz: number; waveform: TavernBlipWaveform } => {
  if (cardId && config.perCardPitch[cardId]) {
    const custom = config.perCardPitch[cardId];
    return {
      pitchHz: custom.pitchHz,
      waveform: custom.waveform || config.waveform,
    };
  }
  let hash = 0;
  const seed = String(cardId || 'default');
  for (let i = 0; i < seed.length; i += 1) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  const offset = (Math.abs(hash) % 90) - 45;
  return {
    pitchHz: Math.round(clampNum(config.basePitchHz + offset, config.basePitchHz, 180, 920)),
    waveform: config.waveform,
  };
};

let sharedBlipCtx: AudioContext | null = null;
let lastBlipAt = 0;

export const unlockTavernBlipAudio = (): void => {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    if (!sharedBlipCtx || sharedBlipCtx.state === 'closed') {
      sharedBlipCtx = new AudioCtx();
    }
    if ((sharedBlipCtx.state as string) !== 'running') {
      void sharedBlipCtx.resume().catch(() => {});
    }
  } catch {}
};

export const playTavernTextBlip = (options?: {
  cardId?: string;
  force?: boolean;
  configOverride?: TavernTextBlipConfig;
}): boolean => {
  const cfg = options?.configOverride || loadTavernTextBlipConfig();
  if (!cfg.enabled && !options?.force) return false;
  const now = Date.now();
  if (!options?.force && now - lastBlipAt < 58) return false;
  if (typeof window === 'undefined') return false;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    if (!sharedBlipCtx || sharedBlipCtx.state === 'closed') {
      sharedBlipCtx = new AudioCtx();
    }
    // 若 AudioContext 处于 suspended 或 iOS interrupted，只尝试异步 resume 并立即返回，绝不在冻结时钟上堆叠 OscillatorNode 防爆音与泄漏
    if ((sharedBlipCtx.state as string) !== 'running') {
      void sharedBlipCtx.resume().catch(() => {});
      if (!options?.force) return false;
    }
    const ctx = sharedBlipCtx;
    const { pitchHz, waveform } = resolveCardBlipVoice(cfg, options?.cardId);
    const jitter = (Math.random() - 0.5) * 32;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = waveform;
    osc.frequency.setValueAtTime(Math.max(150, pitchHz + jitter), t0);

    const peak = waveform === 'square' ? cfg.volume * 0.45 : cfg.volume;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peak), t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.032);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.036);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };
    lastBlipAt = now;
    return true;
  } catch {
    return false;
  }
};
