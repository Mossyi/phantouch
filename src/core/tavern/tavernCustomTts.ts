import { Capacitor } from '@capacitor/core';
import { parseCustomModelApiBaseUrl, parseLocalNetworkApiBaseUrl } from '../apiBaseUrl';
import { sanitizeApiKeyForHeader } from '../apiKeyPool';
import { stripCustomHiddenTags, stripThinkingArtifacts } from './tavernTextSanitizer';

export const TAVERN_CUSTOM_TTS_STORAGE_KEY = 'ycy_tavern_custom_tts_v1';

export type TavernCustomTtsProvider =
  | 'off'
  | 'openai'
  | 'gpt_sovits'
  | 'fish_audio'
  | 'elevenlabs'
  | 'minimax'
  | 'gemini_tts'
  | 'cosyvoice';

export interface TavernCustomTtsConfig {
  provider: TavernCustomTtsProvider;
  baseUrl: string;
  apiKey: string;
  rememberApiKey: boolean;
  model: string;
  voiceId: string;
  speed: number;
  /** MiniMax Group ID（仅 minimax 需要，部分新版接口可留空） */
  groupId?: string;
  /** GPT-SoVITS / CosyVoice 参考音频路径（服务端路径，如 `ref/char.wav`） */
  refAudioPath?: string;
  /** GPT-SoVITS / CosyVoice 参考音频对应台词 */
  promptText?: string;
  /** GPT-SoVITS 语种（如 `zh`、`ja`、`en`、`auto`） */
  textLang?: 'zh' | 'ja' | 'en' | 'auto';
  /** 是否开启流式分句边生成边播（对内置 TTS 与自定义 TTS 均生效） */
  streamingSpeech: boolean;
  /** ST 1.19 `extensions/tts: voiceMap` 群聊/多角色声线映射（cardId 或角色名 -> Voice ID） */
  voiceMap?: Record<string, string>;
}

export const DEFAULT_TAVERN_CUSTOM_TTS_CONFIG: TavernCustomTtsConfig = {
  provider: 'off',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  rememberApiKey: false,
  model: 'tts-1',
  voiceId: 'alloy',
  speed: 1.0,
  refAudioPath: '',
  promptText: '',
  textLang: 'zh',
  streamingSpeech: false,
};

export const TAVERN_CUSTOM_TTS_PROVIDER_META: Record<
  TavernCustomTtsProvider,
  { label: string; defaultUrl: string; defaultModel: string; defaultVoice: string; hint: string }
> = {
  off: {
    label: '使用 App 默认语音（硅基 / 火山 / 原生）',
    defaultUrl: 'https://api.openai.com/v1',
    defaultModel: 'tts-1',
    defaultVoice: 'alloy',
    hint: '沿用系统语音设置与角色卡音色配置，也可在下方单独开启「流式分句边生成边播」。',
  },
  openai: {
    label: 'OpenAI 兼容 TTS (/v1/audio/speech)',
    defaultUrl: 'https://api.openai.com/v1',
    defaultModel: 'tts-1',
    defaultVoice: 'alloy',
    hint: '兼容 OpenAI、OneAPI、Kokoro-FastAPI、Edge-TTS 反代、硅基流动自定义音色等标准 /audio/speech 接口。',
  },
  gpt_sovits: {
    label: 'GPT-SoVITS (本地 / 局域网 / 云端 /tts)',
    defaultUrl: 'http://127.0.0.1:9880',
    defaultModel: 'gpt-sovits-v2',
    defaultVoice: 'default',
    hint: '直连 GPT-SoVITS api_v2.py (/tts)，支持配置参考音频路径 ref_audio_path 与参考文本 prompt_text。',
  },
  fish_audio: {
    label: 'Fish Audio (/v1/tts)',
    defaultUrl: 'https://api.fish.audio/v1',
    defaultModel: 'speech-1.6',
    defaultVoice: '',
    hint: '在音色 ID 填写 Fish Audio 的 reference_id（32 位模型 ID），生成高拟真角色语音。',
  },
  elevenlabs: {
    label: 'ElevenLabs (/v1/text-to-speech)',
    defaultUrl: 'https://api.elevenlabs.io/v1',
    defaultModel: 'eleven_multilingual_v2',
    defaultVoice: '21m00Tcm4TlvDq8ikWAM',
    hint: '使用 xi-api-key 鉴权，在音色 ID 填写 ElevenLabs Voice ID。',
  },
  minimax: {
    label: 'MiniMax T2A v2（高情感中文配音）',
    defaultUrl: 'https://api.minimax.chat/v1',
    defaultModel: 'speech-02-hd',
    defaultVoice: 'female-shaonv',
    hint: '中文情感表现极佳；填写 API Key 与音色 ID（如 female-shaonv / male-qn-qingse / presenter_female），旧版账号可填 GroupId。',
  },
  gemini_tts: {
    label: 'Google Gemini 原生语音 (Gemini TTS)',
    defaultUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash-preview-tts',
    defaultVoice: 'Kore',
    hint: '调用 Gemini 原生多模态音频输出（音色如 Kore / Puck / Aoede / Zephyr / Fenrir），自动将 PCM 封装为可播放 WAV。',
  },
  cosyvoice: {
    label: 'CosyVoice（本地 / 局域网 / 开源语音）',
    defaultUrl: 'http://127.0.0.1:9880',
    defaultModel: 'CosyVoice2-0.5B',
    defaultVoice: '中文女',
    hint: '兼容 CosyVoice OpenAI/FastAPI 服务，支持预设音色或零样本参考台词克隆。',
  },
};

let transientCustomTtsApiKey = '';
let transientCustomTtsScope: string | null = null;

const clampTtsSpeed = (raw: unknown): number => {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return 1.0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 1.0;
  return Math.min(2, Math.max(0.5, Math.round(n * 100) / 100));
};

const sanitizeBaseUrl = (rawUrl: unknown, provider: TavernCustomTtsProvider): string => {
  const fallback = TAVERN_CUSTOM_TTS_PROVIDER_META[provider]?.defaultUrl || DEFAULT_TAVERN_CUSTOM_TTS_CONFIG.baseUrl;
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return fallback;
  return parseLocalNetworkApiBaseUrl(rawUrl) || parseCustomModelApiBaseUrl(rawUrl) || fallback;
};

export const getCustomTtsCredentialScope = (
  config: Pick<TavernCustomTtsConfig, 'provider' | 'baseUrl'>,
): string | null => {
  if (config.provider === 'off') return 'off';
  const url = sanitizeBaseUrl(config.baseUrl, config.provider);
  try {
    return `${config.provider}:${new URL(url).origin.toLowerCase()}`;
  } catch {
    return null;
  }
};

export const normalizeTavernCustomTtsConfig = (value: unknown): TavernCustomTtsConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<TavernCustomTtsConfig>
    : {};
  const provider: TavernCustomTtsProvider = [
    'off', 'openai', 'gpt_sovits', 'fish_audio', 'elevenlabs', 'minimax', 'gemini_tts', 'cosyvoice',
  ].includes(String(raw.provider))
    ? raw.provider as TavernCustomTtsProvider
    : 'off';
  const meta = TAVERN_CUSTOM_TTS_PROVIDER_META[provider];
  const baseUrl = sanitizeBaseUrl(raw.baseUrl, provider);
  const rememberApiKey = provider !== 'off' && raw.rememberApiKey === true;
  const speed = clampTtsSpeed(raw.speed);
  const textLang: TavernCustomTtsConfig['textLang'] = ['zh', 'ja', 'en', 'auto'].includes(String(raw.textLang))
    ? raw.textLang as TavernCustomTtsConfig['textLang']
    : 'zh';
  const voiceMap: Record<string, string> = {};
  if (raw.voiceMap && typeof raw.voiceMap === 'object' && !Array.isArray(raw.voiceMap)) {
    for (const [k, v] of Object.entries(raw.voiceMap).slice(0, 120)) {
      const cleanKey = String(k || '').trim().slice(0, 120);
      const cleanVal = String(v || '').trim().slice(0, 160);
      if (cleanKey && cleanVal) voiceMap[cleanKey] = cleanVal;
    }
  }

  return {
    provider,
    baseUrl,
    apiKey: rememberApiKey && typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 1000) : '',
    rememberApiKey,
    model: typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim().slice(0, 120) : meta.defaultModel,
    voiceId: typeof raw.voiceId === 'string' ? raw.voiceId.trim().slice(0, 160) : meta.defaultVoice,
    speed,
    groupId: typeof raw.groupId === 'string' ? raw.groupId.trim().slice(0, 80) : '',
    refAudioPath: typeof raw.refAudioPath === 'string' ? raw.refAudioPath.trim().slice(0, 300) : '',
    promptText: typeof raw.promptText === 'string' ? raw.promptText.trim().slice(0, 500) : '',
    textLang,
    streamingSpeech: raw.streamingSpeech === true,
    ...(Object.keys(voiceMap).length > 0 ? { voiceMap } : {}),
  };
};

export const loadTavernCustomTtsConfig = (): TavernCustomTtsConfig => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_CUSTOM_TTS_CONFIG };
  try {
    const cfg = normalizeTavernCustomTtsConfig(JSON.parse(localStorage.getItem(TAVERN_CUSTOM_TTS_STORAGE_KEY) || '{}'));
    const scope = getCustomTtsCredentialScope(cfg);
    const scopedTransientKey = cfg.provider !== 'off' && scope && scope === transientCustomTtsScope
      ? transientCustomTtsApiKey
      : '';
    return {
      ...cfg,
      apiKey: scopedTransientKey || cfg.apiKey,
    };
  } catch {
    return { ...DEFAULT_TAVERN_CUSTOM_TTS_CONFIG };
  }
};

export const saveTavernCustomTtsConfig = (value: Partial<TavernCustomTtsConfig>): TavernCustomTtsConfig => {
  const current = loadTavernCustomTtsConfig();
  const merged = { ...current, ...value };
  const nextScope = getCustomTtsCredentialScope(merged);
  const scopeChanged = getCustomTtsCredentialScope(current) !== nextScope;
  const hasExplicitKey = Object.prototype.hasOwnProperty.call(value, 'apiKey') && typeof value.apiKey === 'string';
  const suppliedKey = String(hasExplicitKey ? value.apiKey : current.apiKey).trim().slice(0, 1000);
  const incomingKey = scopeChanged && (!hasExplicitKey || suppliedKey === current.apiKey) ? '' : suppliedKey;

  const normalized = normalizeTavernCustomTtsConfig({
    ...merged,
    apiKey: incomingKey,
  });

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_CUSTOM_TTS_STORAGE_KEY, JSON.stringify({
        ...normalized,
        apiKey: normalized.rememberApiKey ? incomingKey : '',
      }));
    } catch {
      return current;
    }
  }
  transientCustomTtsApiKey = normalized.provider === 'off' ? '' : incomingKey;
  transientCustomTtsScope = normalized.provider === 'off' || !incomingKey ? null : getCustomTtsCredentialScope(normalized);
  return { ...normalized, apiKey: incomingKey };
};

export interface BuiltCustomTtsRequest {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  body: string;
}

export const buildCustomTtsRequest = (
  config: TavernCustomTtsConfig,
  rawText: string,
): BuiltCustomTtsRequest => {
  const text = String(rawText || '').trim().slice(0, 4_000);
  if (!text) throw new Error('朗读文本为空');
  const cleanBase = config.baseUrl.replace(/\/+$/, '');
  const key = sanitizeApiKeyForHeader(config.apiKey);
  const safeSpeed = clampTtsSpeed(config.speed);

  if (config.provider === 'openai') {
    const url = /\/audio\/speech$/i.test(cleanBase)
      ? cleanBase
      : (/\/v\d+$/i.test(cleanBase) ? `${cleanBase}/audio/speech` : `${cleanBase}/v1/audio/speech`);
    return {
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        model: config.model || 'tts-1',
        input: text,
        voice: config.voiceId || 'alloy',
        speed: safeSpeed,
        response_format: 'mp3',
      }),
    };
  }

  if (config.provider === 'gpt_sovits') {
    const url = /\/tts$/i.test(cleanBase) ? cleanBase : `${cleanBase}/tts`;
    return {
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        text,
        text_lang: config.textLang || 'zh',
        ref_audio_path: config.refAudioPath || '',
        prompt_text: config.promptText || '',
        prompt_lang: config.textLang === 'auto' ? 'zh' : (config.textLang || 'zh'),
        speed_factor: safeSpeed,
        media_type: 'wav',
      }),
    };
  }

  if (config.provider === 'fish_audio') {
    const url = /\/tts$/i.test(cleanBase)
      ? cleanBase
      : (/\/v\d+$/i.test(cleanBase) ? `${cleanBase}/tts` : `${cleanBase}/v1/tts`);
    return {
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        text,
        ...(config.voiceId ? { reference_id: config.voiceId } : {}),
        format: 'mp3',
        mp3_bitrate: 128,
      }),
    };
  }

  if (config.provider === 'elevenlabs') {
    const voiceId = encodeURIComponent(config.voiceId || '21m00Tcm4TlvDq8ikWAM');
    const url = /\/text-to-speech\//i.test(cleanBase)
      ? cleanBase
      : /\/text-to-speech$/i.test(cleanBase)
        ? `${cleanBase}/${voiceId}`
        : (/\/v\d+$/i.test(cleanBase)
          ? `${cleanBase}/text-to-speech/${voiceId}`
          : `${cleanBase}/v1/text-to-speech/${voiceId}`);
    return {
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
        ...(key ? { 'xi-api-key': key } : {}),
      },
      body: JSON.stringify({
        text,
        model_id: config.model || 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          speed: safeSpeed,
        },
      }),
    };
  }

  if (config.provider === 'minimax') {
    const base = /\/t2a_v2$/i.test(cleanBase)
      ? cleanBase
      : (/\/v\d+$/i.test(cleanBase) ? `${cleanBase}/t2a_v2` : `${cleanBase}/v1/t2a_v2`);
    const url = config.groupId ? `${base}?GroupId=${encodeURIComponent(config.groupId)}` : base;
    return {
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        model: config.model || 'speech-02-hd',
        text,
        stream: false,
        voice_setting: {
          voice_id: config.voiceId || 'female-shaonv',
          speed: safeSpeed,
          vol: 1.0,
          pitch: 0,
        },
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: 'mp3',
        },
      }),
    };
  }

  if (config.provider === 'gemini_tts') {
    const rawModel = String(config.model || 'gemini-2.5-flash-preview-tts').trim().replace(/^models\//i, '') || 'gemini-2.5-flash-preview-tts';
    const modelId = encodeURIComponent(rawModel);
    let url: string;
    if (/:generateContent$/i.test(cleanBase)) {
      url = cleanBase;
    } else if (/\/models$/i.test(cleanBase)) {
      url = `${cleanBase}/${modelId}:generateContent`;
    } else if (/\/v1(?:beta|alpha)?$/i.test(cleanBase)) {
      url = `${cleanBase}/models/${modelId}:generateContent`;
    } else {
      url = `${cleanBase}/v1beta/models/${modelId}:generateContent`;
    }
    return {
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { 'x-goog-api-key': key } : {}),
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: config.voiceId || 'Kore',
              },
            },
          },
        },
      }),
    };
  }

  if (config.provider === 'cosyvoice') {
    const url = /\/audio\/speech$/i.test(cleanBase) || /\/tts$/i.test(cleanBase)
      ? cleanBase
      : (/\/v\d+$/i.test(cleanBase) ? `${cleanBase}/audio/speech` : `${cleanBase}/v1/audio/speech`);
    return {
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        model: config.model || 'CosyVoice2-0.5B',
        input: text,
        voice: config.voiceId || '中文女',
        speed: safeSpeed,
        ...(config.promptText ? { prompt_text: config.promptText } : {}),
        ...(config.refAudioPath ? { ref_audio_path: config.refAudioPath } : {}),
        response_format: 'wav',
      }),
    };
  }

  throw new Error('未启用自定义 TTS 通道');
};

/**
 * 解析群聊/单聊指定说话人的最终 Custom TTS 配置（按 Voice Map 映射角色专属音色）。
 */
export const resolveCustomTtsConfigForSpeaker = (
  config: TavernCustomTtsConfig,
  cardId?: string | null,
  speakerName?: string | null,
): TavernCustomTtsConfig => {
  const map = config.voiceMap;
  if (!map) return config;
  const trimmedName = speakerName ? speakerName.trim() : '';
  const byId = cardId && Object.prototype.hasOwnProperty.call(map, cardId) ? map[cardId] : '';
  const byName = trimmedName && Object.prototype.hasOwnProperty.call(map, trimmedName) ? map[trimmedName] : '';
  const mappedVoice = typeof byId === 'string' && byId.trim()
    ? byId.trim()
    : (typeof byName === 'string' && byName.trim() ? byName.trim() : '');
  if (!mappedVoice) return config;
  return { ...config, voiceId: mappedVoice };
};

export const wrapPcm16ToWavBlob = (pcmBytes: Uint8Array, sampleRate = 24000): Blob => {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.byteLength, true);
  const safePcm = new Uint8Array(pcmBytes.byteLength);
  safePcm.set(pcmBytes);
  return new Blob([header, safePcm], { type: 'audio/wav' });
};

const decodeBase64ToBytes = (rawB64: string): Uint8Array | null => {
  const cleaned = String(rawB64 || '').replace(/[\r\n\s]+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!cleaned) return null;
  try {
    const bin = typeof atob === 'function' ? atob(cleaned) : Buffer.from(cleaned, 'base64').toString('binary');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
};

const decodeHexOrBase64AudioBlob = (payload: any, provider: TavernCustomTtsProvider): Blob | null => {
  if (provider === 'minimax') {
    const hex = String(payload?.data?.audio || '').trim();
    if (hex.length > MAX_CUSTOM_TTS_AUDIO_BYTES * 2) throw new RangeError('TTS 编码音频超限');
    if (!hex || hex.length < 16 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i += 1) {
      out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return new Blob([out], { type: 'audio/mpeg' });
  }
  if (provider === 'gemini_tts') {
    const inline = payload?.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data)?.inlineData;
    const b64 = typeof inline?.data === 'string' ? inline.data : '';
    if (!b64) return null;
    if (b64.length > 4 * Math.ceil(MAX_CUSTOM_TTS_AUDIO_BYTES / 3)) throw new RangeError('TTS 编码音频超限');
    const bytes = decodeBase64ToBytes(b64);
    if (!bytes || bytes.byteLength === 0) return null;
    const mime = String(inline?.mimeType || '');
    if (/audio\/(?:mpeg|mp3|wav|ogg|webm)/i.test(mime)) {
      return new Blob([bytes.slice()], { type: mime });
    }
    const rateMatch = mime.match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
    return wrapPcm16ToWavBlob(bytes, sampleRate);
  }
  return null;
};

let activeCustomAudio: HTMLAudioElement | null = null;
let sharedCustomAudio: HTMLAudioElement | null = null;
let customAudioUnlocked = false;
let activeCustomObjectUrl: string | null = null;
let activeCustomAbort: AbortController | null = null;

/** 在用户点击发送/朗读手势内预先解锁可复用的自定义 TTS Audio 元素，防止移动端异步回复后被自动播放策略拦截 */
export const unlockCustomTtsAudio = () => {
  if (customAudioUnlocked || typeof Audio === 'undefined') return;
  try {
    const audio = sharedCustomAudio || new Audio();
    sharedCustomAudio = audio;
    if (activeCustomAudio === audio) return;
    audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
    audio.muted = true;
    audio.setAttribute('playsinline', '');
    const playResult = audio.play();
    if (playResult && typeof playResult.then === 'function') {
      void playResult.then(() => {
        customAudioUnlocked = true;
        if (activeCustomAudio !== audio) {
          try {
            audio.pause();
            audio.muted = false;
          } catch {}
        }
      }).catch(() => {
        if (activeCustomAudio !== audio) {
          try { audio.muted = false; } catch {}
        }
      });
    } else {
      customAudioUnlocked = true;
      audio.pause();
      audio.muted = false;
    }
  } catch {}
};

export const TAVERN_STOP_CUSTOM_TTS_EVENT = 'ycy:stop-custom-tts';

export const stopCustomTtsPlayback = () => {
  if (activeCustomAbort) {
    try { activeCustomAbort.abort(); } catch {}
    activeCustomAbort = null;
  }
  if (activeCustomAudio) {
    try {
      activeCustomAudio.onended = null;
      activeCustomAudio.onerror = null;
      activeCustomAudio.pause();
      activeCustomAudio.removeAttribute('src');
    } catch {}
    activeCustomAudio = null;
  }
  if (activeCustomObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try { URL.revokeObjectURL(activeCustomObjectUrl); } catch {}
    activeCustomObjectUrl = null;
  }
};

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener(TAVERN_STOP_CUSTOM_TTS_EVENT, () => {
    stopCustomTtsPlayback();
  });
}

const MAX_CUSTOM_TTS_AUDIO_BYTES = 20 * 1024 * 1024;
const MAX_CUSTOM_TTS_JSON_BYTES = 28 * 1024 * 1024;

export async function readBoundedTavernTtsBody(response: Response, limit: number, controller: AbortController): Promise<Blob> {
  const rejectSize = () => {
    const error = new RangeError('TTS 响应超过 ' + Math.round(limit / (1024 * 1024)) + ' MB 安全上限');
    controller.abort(error);
    throw error;
  };
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > limit) rejectSize();
  const reader = response.body?.getReader();
  if (!reader) throw new Error('当前环境无法流式接收语音');
  const parts: ArrayBuffer[] = [];
  let received = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      received += value.byteLength;
      if (received > limit) rejectSize();
      parts.push(value.slice().buffer as ArrayBuffer);
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  return new Blob(parts, { type: response.headers.get('content-type') || '' });
}

const CUSTOM_TTS_PLAYBACK_TIMEOUT_MS = 180_000;
const MAX_CUSTOM_TTS_CACHE_ITEMS = 24;
const MAX_CUSTOM_TTS_CACHE_BYTES = 25 * 1024 * 1024;
const customTtsAudioCache = new Map<string, Blob>();
let customTtsCacheBytes = 0;
interface InFlightCustomTtsJob {
  promise: Promise<Blob>;
  controller: AbortController;
  activeWaiters: number;
}
const inFlightCustomTts = new Map<string, InFlightCustomTtsJob>();

const buildCustomTtsCacheKey = (cfg: TavernCustomTtsConfig, cleanText: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < cleanText.length; i += 1) {
    hash ^= cleanText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return [
    cfg.provider,
    cfg.baseUrl.trim().replace(/\/+$/, ''),
    cfg.model.trim(),
    cfg.voiceId.trim(),
    String(cfg.speed ?? 1),
    String(cfg.textLang || ''),
    String(cfg.refAudioPath || ''),
    String(cleanText.length),
    (hash >>> 0).toString(36),
  ].join('|');
};

const readCustomTtsCache = (key: string): Blob | null => {
  const hit = customTtsAudioCache.get(key);
  if (!hit) return null;
  customTtsAudioCache.delete(key);
  customTtsAudioCache.set(key, hit);
  return hit;
};

const writeCustomTtsCache = (key: string, blob: Blob): void => {
  if (!blob || blob.size <= 0 || blob.size > MAX_CUSTOM_TTS_CACHE_BYTES / 2) return;
  const existing = customTtsAudioCache.get(key);
  if (existing) {
    customTtsCacheBytes -= existing.size;
    customTtsAudioCache.delete(key);
  }
  customTtsAudioCache.set(key, blob);
  customTtsCacheBytes += blob.size;
  while (customTtsAudioCache.size > MAX_CUSTOM_TTS_CACHE_ITEMS || customTtsCacheBytes > MAX_CUSTOM_TTS_CACHE_BYTES) {
    const oldestKey = customTtsAudioCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    const oldest = customTtsAudioCache.get(oldestKey);
    customTtsAudioCache.delete(oldestKey);
    if (oldest) customTtsCacheBytes = Math.max(0, customTtsCacheBytes - oldest.size);
  }
};

export const clearCustomTtsCache = (): void => {
  customTtsAudioCache.clear();
  customTtsCacheBytes = 0;
};

export const getCustomTtsCacheStats = (): { count: number; bytes: number } => ({
  count: customTtsAudioCache.size,
  bytes: customTtsCacheBytes,
});

const fetchCustomTtsBlobInternal = async (
  cfg: TavernCustomTtsConfig,
  cleanText: string,
  controller: AbortController,
  onTimeout: () => void,
): Promise<Blob> => {
  const req = buildCustomTtsRequest(cfg, cleanText);
  const isJsonAudioProvider = cfg.provider === 'minimax' || cfg.provider === 'gemini_tts';
  const native = Capacitor.isNativePlatform();
  const webFetch = (globalThis as typeof globalThis & { CapacitorWebFetch?: typeof fetch }).CapacitorWebFetch;
  const transport = native ? webFetch ?? globalThis.fetch : globalThis.fetch;
  const fetchTimeoutId = setTimeout(() => {
    onTimeout();
    controller.abort();
  }, 30_000);
  try {
    let resp: Response;
    try {
      resp = await transport.call(globalThis, req.url, {
        method: req.method, headers: req.headers, body: req.body,
        signal: controller.signal, credentials: 'omit', redirect: 'error',
      });
    } catch (error) {
      if (native && !controller.signal.aborted) throw new Error('无法流式连接自定义 TTS；请检查服务的 CORS 配置。');
      throw error;
    }
    if (!resp.ok) {
      const status = resp.status;
      void resp.body?.cancel().catch(() => {});
      throw new Error('TTS 请求失败 (' + status + ')');
    }
    const respCt = (resp.headers.get('content-type') || '').toLowerCase();
    const isJsonBody = isJsonAudioProvider && !respCt.startsWith('audio/');
    const raw = await readBoundedTavernTtsBody(resp, isJsonBody ? MAX_CUSTOM_TTS_JSON_BYTES : MAX_CUSTOM_TTS_AUDIO_BYTES, controller);
    let blob: Blob;
    if (isJsonBody) {
      const json = JSON.parse(await raw.text());
      const decoded = decodeHexOrBase64AudioBlob(json, cfg.provider);
      if (!decoded) throw new Error('TTS 合成失败：音频响应解析失败');
      blob = decoded;
    } else {
      blob = raw;
    }
    if (blob.size > MAX_CUSTOM_TTS_AUDIO_BYTES) {
      throw new Error('TTS 音频体积超过 20 MB 安全上限');
    }
    return blob;
  } finally {
    clearTimeout(fetchTimeoutId);
  }
};

export const synthesizeCustomTtsBlob = async (
  text: string,
  configOverride?: TavernCustomTtsConfig,
  externalSignal?: AbortSignal,
): Promise<Blob | null> => {
  const cfg = configOverride || loadTavernCustomTtsConfig();
  if (cfg.provider === 'off') return null;
  if (externalSignal?.aborted) return null;
  const cleanText = String(text || '').trim();
  if (!cleanText) return null;

  const cacheKey = buildCustomTtsCacheKey(cfg, cleanText);
  const cached = readCustomTtsCache(cacheKey);
  if (cached) return cached;

  const existing = inFlightCustomTts.get(cacheKey);
  if (existing) {
    existing.activeWaiters += 1;
    let released = false;
    const releaseWaiter = (shouldAbortIfLast: boolean) => {
      if (released) return;
      released = true;
      existing.activeWaiters = Math.max(0, existing.activeWaiters - 1);
      if (shouldAbortIfLast && existing.activeWaiters === 0) {
        existing.controller.abort();
      }
    };
    const onJoinerAbort = () => releaseWaiter(true);
    externalSignal?.addEventListener('abort', onJoinerAbort, { once: true });
    try {
      const blob = await existing.promise;
      return externalSignal?.aborted ? null : blob;
    } catch (err) {
      if (externalSignal?.aborted) return null;
      const isAbortErr = existing.controller.signal.aborted || (err instanceof Error && err.name === 'AbortError');
      if (!isAbortErr) throw err;
      // 共享请求因先驱预取取消而中断，且当前播放方仍存活：继续向下发起独立合成，避免静默吞音
    } finally {
      externalSignal?.removeEventListener('abort', onJoinerAbort);
      releaseWaiter(false);
    }
  }

  const controller = new AbortController();
  let timedOut = false;
  let ownerReleased = false;
  const entry: InFlightCustomTtsJob = {
    promise: Promise.resolve(new Blob()),
    controller,
    activeWaiters: 1,
  };
  const releaseOwner = (shouldAbortIfLast: boolean) => {
    if (ownerReleased) return;
    ownerReleased = true;
    entry.activeWaiters = Math.max(0, entry.activeWaiters - 1);
    if (shouldAbortIfLast && entry.activeWaiters === 0) {
      controller.abort();
    }
  };
  const onExternalAbort = () => releaseOwner(true);
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const job = fetchCustomTtsBlobInternal(cfg, cleanText, controller, () => { timedOut = true; })
    .then((blob) => {
      writeCustomTtsCache(cacheKey, blob);
      return blob;
    });
  entry.promise = job;
  inFlightCustomTts.set(cacheKey, entry);

  try {
    const blob = await job;
    if (externalSignal?.aborted) return null;
    if (controller.signal.aborted) {
      if (timedOut) throw new Error('TTS 音频下载超过 30 秒超时');
      return null;
    }
    return blob;
  } catch (err) {
    if (timedOut) throw new Error('TTS 请求超过 30 秒超时');
    if (err instanceof RangeError) throw err;
    if (externalSignal?.aborted || controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return null;
    }
    throw err;
  } finally {
    if (inFlightCustomTts.get(cacheKey) === entry) {
      inFlightCustomTts.delete(cacheKey);
    }
    externalSignal?.removeEventListener('abort', onExternalAbort);
    releaseOwner(false);
  }
};

/** 后台预合成下一段自定义 TTS 音频写入 LRU 缓存，消除分段/双音色/群聊连播段间停顿。 */
export const prefetchCustomTts = (
  text: string,
  configOverride?: TavernCustomTtsConfig,
  externalSignal?: AbortSignal,
): Promise<boolean> =>
  synthesizeCustomTtsBlob(text, configOverride, externalSignal)
    .then((blob) => Boolean(blob))
    .catch(() => false);

export const speakWithCustomTts = async (
  text: string,
  configOverride?: TavernCustomTtsConfig,
  externalSignal?: AbortSignal,
  playbackRate?: number,
): Promise<boolean> => {
  const cfg = configOverride || loadTavernCustomTtsConfig();
  if (cfg.provider === 'off') return false;
  if (externalSignal?.aborted) return false;
  const cleanText = String(text || '').trim();
  if (!cleanText) return false;

  stopCustomTtsPlayback();
  const controller = new AbortController();
  activeCustomAbort = controller;
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const blob = await synthesizeCustomTtsBlob(cleanText, cfg, controller.signal);
    if (!blob || controller.signal.aborted) {
      return false;
    }
    if (typeof Audio === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return true;
    }
    const objUrl = URL.createObjectURL(blob);
    activeCustomObjectUrl = objUrl;
    const audio = sharedCustomAudio || new Audio();
    if (!sharedCustomAudio) sharedCustomAudio = audio;
    audio.muted = false;
    audio.setAttribute('playsinline', '');
    audio.src = objUrl;
    audio.load();
    if (typeof playbackRate === 'number' && Number.isFinite(playbackRate) && playbackRate > 0) {
      audio.playbackRate = Math.min(2, Math.max(0.5, playbackRate));
    } else {
      audio.playbackRate = 1;
    }
    activeCustomAudio = audio;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let playbackTimer: ReturnType<typeof setTimeout> | null = null;
      const cleanupPlayback = () => {
        if (playbackTimer !== null) {
          clearTimeout(playbackTimer);
          playbackTimer = null;
        }
        audio.onended = null;
        audio.onerror = null;
        controller.signal.removeEventListener('abort', onAbort);
      };
      const doneResolve = () => {
        if (settled) return;
        settled = true;
        cleanupPlayback();
        resolve();
      };
      const doneReject = (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanupPlayback();
        if (sharedCustomAudio === audio) {
          sharedCustomAudio = null;
          customAudioUnlocked = false;
        }
        reject(error);
      };
      const onAbort = () => {
        try { audio.pause(); } catch {}
        doneResolve();
      };
      if (controller.signal.aborted) {
        onAbort();
        return;
      }
      audio.onended = doneResolve;
      audio.onerror = () => doneReject(new Error('音频解码或播放失败'));
      controller.signal.addEventListener('abort', onAbort, { once: true });
      playbackTimer = setTimeout(() => {
        try { audio.pause(); } catch {}
        doneReject(new Error('TTS 音频播放超时'));
      }, CUSTOM_TTS_PLAYBACK_TIMEOUT_MS);
      void audio.play().catch(doneReject);
    });
    return !controller.signal.aborted;
  } catch (err) {
    if (err instanceof RangeError) throw err;
    if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return false;
    }
    throw err;
  } finally {
    externalSignal?.removeEventListener('abort', onExternalAbort);
    if (activeCustomAbort === controller) {
      stopCustomTtsPlayback();
    }
  }
};

// ============================================================
// 流式分句语音缓冲器（边生成边提取完整自然句，自动跳过思维链、状态栏与代码块）
// ============================================================

const sanitizeStreamingSpeechSource = (raw: string, isStreaming: boolean): string => {
  let text = String(raw || '');
  // 1. 剥离已闭合与（仅在流式中）未闭合的 <think> / <thinking> / <status> / <style> / <script> / <UpdateVariable> / <JSONPatch> / <options> / <details>
  text = stripThinkingArtifacts(text, isStreaming);
  text = stripCustomHiddenTags(text, ['status', 'style', 'script', 'UpdateVariable', 'variable_update', 'mvu_update', 'JSONPatch', 'options', 'choices', 'details'], isStreaming);
  // 1.5 剥离社区角色卡的已闭合与（流式中）未闭合 <StatusBlock> / <status1..9> / <status_panel> / <char_status>
  text = text.replace(/<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>[\s\S]*?<\s*\/\s*(?:StatusBlock|status_block|status_panel|char_status)\s*>/gi, ' ');
  text = text.replace(/<\s*status[1-9]\b[^>]*>[\s\S]*?<\s*\/\s*status[1-9]\s*>/gi, ' ');
  if (isStreaming) {
    text = text.replace(/<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>[\s\S]*$/gi, ' ');
    text = text.replace(/<\s*status[1-9]\b[^>]*>[\s\S]*$/gi, ' ');
  }
  text = text.replace(/<\s*(?:StatusPlaceHolderImpl|Map)\s*\/?>/gi, ' ');
  // 2. 剥离已闭合与（流式中）未闭合的 Markdown 代码块 ```...```
  text = text.replace(/```[\s\S]*?```/g, ' ');
  if (isStreaming) {
    text = text.replace(/```[\s\S]*$/g, ' ');
  }
  // 3. 剥离已闭合的 HTML 标签与（仅流式中）尾部残缺开/闭标签（避免误伤正常文本中的 `x<y`）
  text = text.replace(/<\/?[a-zA-Z][a-zA-Z0-9:_-]*(?:\s[^<>]*)?\/?>/g, ' ');
  if (isStreaming) {
    text = text.replace(/<\/?[a-zA-Z][a-zA-Z0-9:_-]*(?:\s[^<>]{0,120})?$/g, ' ');
  }
  // 4. 剥离 Markdown 粗体/星号动作包裹符号但保留文字
  text = text.replace(/[*_~`#]+/g, '');
  return text;
};

const SENTENCE_BOUNDARY_CHAR_RE = /[。！？!?；;\n]/;

const splitClosedSpeechSentences = (cleaned: string, minSentenceChars: number): { sentences: string[]; remainder: string } => {
  const sentences: string[] = [];
  let scanStart = 0;
  const boundaryRegex = /[。！？!?；;\n]+['"”’）)】\]]*/g;
  let match: RegExpExecArray | null;
  while ((match = boundaryRegex.exec(cleaned)) !== null) {
    const endIdx = match.index + match[0].length;
    const candidate = cleaned.slice(scanStart, endIdx).replace(/\s+/g, ' ').trim();
    if (candidate.length >= minSentenceChars) {
      sentences.push(candidate);
      scanStart = endIdx;
    }
  }
  const remainder = cleaned.slice(scanStart).replace(/\s+/g, ' ').trim();
  return { sentences, remainder };
};

export class StreamingSpeechSentenceBuffer {
  private emittedCount = 0;
  private emittedSet = new Set<string>();
  private lastScannedRawLen = 0;
  private minSentenceChars: number;

  constructor(minSentenceChars = 8) {
    this.minSentenceChars = Math.max(2, minSentenceChars);
  }

  reset() {
    this.emittedCount = 0;
    this.emittedSet.clear();
    this.lastScannedRawLen = 0;
  }

  /**
   * 喂入当前累积的流式全文，返回本轮新闭合的可朗读句子数组。
   * Wave 53: 改为标点/增量节流 + 已朗读句子序列去重，彻底消除多标签闭合引起的偏移游标漂移与 O(N²) 正则风暴。
   */
  push(cumulativeRawText: string): string[] {
    if (!cumulativeRawText) return [];
    const deltaSlice = cumulativeRawText.length > this.lastScannedRawLen
      ? cumulativeRawText.slice(this.lastScannedRawLen)
      : '';
    if (
      this.lastScannedRawLen > 0
      && deltaSlice.length < 48
      && !SENTENCE_BOUNDARY_CHAR_RE.test(deltaSlice)
    ) {
      return [];
    }
    this.lastScannedRawLen = cumulativeRawText.length;

    const cleaned = sanitizeStreamingSpeechSource(cumulativeRawText, true);
    const { sentences } = splitClosedSpeechSentences(cleaned, this.minSentenceChars);
    if (sentences.length <= this.emittedCount) return [];

    const newlyEmitted: string[] = [];
    for (let i = this.emittedCount; i < sentences.length; i += 1) {
      const sentence = sentences[i];
      if (!this.emittedSet.has(sentence)) {
        this.emittedSet.add(sentence);
        newlyEmitted.push(sentence);
      }
    }
    this.emittedCount = sentences.length;
    return newlyEmitted;
  }

  /**
   * 流式生成结束时调用，吐出末尾尚未带句号的余留句子。
   */
  flush(finalRawText: string): string[] {
    const cleaned = sanitizeStreamingSpeechSource(finalRawText, false);
    const { sentences, remainder } = splitClosedSpeechSentences(cleaned, this.minSentenceChars);
    const out: string[] = [];
    for (let i = this.emittedCount; i < sentences.length; i += 1) {
      const sentence = sentences[i];
      if (!this.emittedSet.has(sentence)) {
        this.emittedSet.add(sentence);
        out.push(sentence);
      }
    }
    this.emittedCount = sentences.length;
    if (remainder.length >= 2 && !this.emittedSet.has(remainder)) {
      this.emittedSet.add(remainder);
      out.push(remainder);
    }
    this.lastScannedRawLen = finalRawText.length;
    return out;
  }
}
