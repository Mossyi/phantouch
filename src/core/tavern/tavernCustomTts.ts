import { parseCustomModelApiBaseUrl, parseLocalNetworkApiBaseUrl } from '../apiBaseUrl';
import { sanitizeApiKeyForHeader } from '../apiKeyPool';
import { stripCustomHiddenTags, stripThinkingArtifacts } from './tavernTextSanitizer';

export const TAVERN_CUSTOM_TTS_STORAGE_KEY = 'ycy_tavern_custom_tts_v1';

export type TavernCustomTtsProvider = 'off' | 'openai' | 'gpt_sovits' | 'fish_audio' | 'elevenlabs';

export interface TavernCustomTtsConfig {
  provider: TavernCustomTtsProvider;
  baseUrl: string;
  apiKey: string;
  rememberApiKey: boolean;
  model: string;
  voiceId: string;
  speed: number;
  /** GPT-SoVITS 参考音频路径（服务端路径，如 `ref/char.wav`） */
  refAudioPath?: string;
  /** GPT-SoVITS 参考音频对应台词 */
  promptText?: string;
  /** GPT-SoVITS 语种（如 `zh`、`ja`、`en`、`auto`） */
  textLang?: 'zh' | 'ja' | 'en' | 'auto';
  /** 是否开启流式分句边生成边播（对内置 TTS 与自定义 TTS 均生效） */
  streamingSpeech: boolean;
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
  const provider: TavernCustomTtsProvider = ['off', 'openai', 'gpt_sovits', 'fish_audio', 'elevenlabs'].includes(String(raw.provider))
    ? raw.provider as TavernCustomTtsProvider
    : 'off';
  const meta = TAVERN_CUSTOM_TTS_PROVIDER_META[provider];
  const baseUrl = sanitizeBaseUrl(raw.baseUrl, provider);
  const rememberApiKey = provider !== 'off' && raw.rememberApiKey === true;
  const speed = clampTtsSpeed(raw.speed);
  const textLang: TavernCustomTtsConfig['textLang'] = ['zh', 'ja', 'en', 'auto'].includes(String(raw.textLang))
    ? raw.textLang as TavernCustomTtsConfig['textLang']
    : 'zh';

  return {
    provider,
    baseUrl,
    apiKey: rememberApiKey && typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 1000) : '',
    rememberApiKey,
    model: typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim().slice(0, 120) : meta.defaultModel,
    voiceId: typeof raw.voiceId === 'string' ? raw.voiceId.trim().slice(0, 160) : meta.defaultVoice,
    speed,
    refAudioPath: typeof raw.refAudioPath === 'string' ? raw.refAudioPath.trim().slice(0, 300) : '',
    promptText: typeof raw.promptText === 'string' ? raw.promptText.trim().slice(0, 500) : '',
    textLang,
    streamingSpeech: raw.streamingSpeech === true,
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

  throw new Error('未启用自定义 TTS 通道');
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

const MAX_CUSTOM_TTS_AUDIO_BYTES = 20 * 1024 * 1024;
const CUSTOM_TTS_PLAYBACK_TIMEOUT_MS = 180_000;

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
  let fetchTimeoutId: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;

  try {
    const req = buildCustomTtsRequest(cfg, cleanText);
    fetchTimeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 30_000);
    const resp = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      signal: controller.signal,
    });
    if (controller.signal.aborted) {
      if (timedOut) throw new Error('TTS 请求超过 30 秒超时');
      return false;
    }
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`TTS 请求失败 (${resp.status}): ${errText.slice(0, 160) || resp.statusText}`);
    }
    const contentLength = Number(resp.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_CUSTOM_TTS_AUDIO_BYTES) {
      throw new Error('TTS 音频体积超过 20 MB 安全上限');
    }
    const blob = await resp.blob();
    if (blob.size > MAX_CUSTOM_TTS_AUDIO_BYTES) {
      throw new Error('TTS 音频体积超过 20 MB 安全上限');
    }
    if (fetchTimeoutId !== null) {
      clearTimeout(fetchTimeoutId);
      fetchTimeoutId = null;
    }
    if (controller.signal.aborted) {
      if (timedOut) throw new Error('TTS 音频下载超过 30 秒超时');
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
    if (timedOut) {
      throw new Error('TTS 请求超过 30 秒超时');
    }
    if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return false;
    }
    throw err;
  } finally {
    if (fetchTimeoutId !== null) {
      clearTimeout(fetchTimeoutId);
      fetchTimeoutId = null;
    }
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

export class StreamingSpeechSentenceBuffer {
  private consumedCleanLength = 0;
  private minSentenceChars: number;

  constructor(minSentenceChars = 8) {
    this.minSentenceChars = Math.max(2, minSentenceChars);
  }

  reset() {
    this.consumedCleanLength = 0;
  }

  /**
   * 喂入当前累积的流式全文，返回本轮新闭合的可朗读句子数组。
   */
  push(cumulativeRawText: string): string[] {
    const cleaned = sanitizeStreamingSpeechSource(cumulativeRawText, true);
    if (cleaned.length <= this.consumedCleanLength) return [];
    const unread = cleaned.slice(this.consumedCleanLength);

    const emitted: string[] = [];
    let scanStart = 0;
    const boundaryRegex = /[。！？!?；;\n]+['"”’）)】\]]*/g;
    let match: RegExpExecArray | null;

    while ((match = boundaryRegex.exec(unread)) !== null) {
      const endIdx = match.index + match[0].length;
      const candidate = unread.slice(scanStart, endIdx).replace(/\s+/g, ' ').trim();
      if (candidate.length >= this.minSentenceChars) {
        emitted.push(candidate);
        scanStart = endIdx;
      }
    }

    if (scanStart > 0) {
      this.consumedCleanLength += scanStart;
    }
    return emitted;
  }

  /**
   * 流式生成结束时调用，吐出末尾尚未带句号的余留句子。
   */
  flush(finalRawText: string): string[] {
    const cleaned = sanitizeStreamingSpeechSource(finalRawText, false);
    if (cleaned.length <= this.consumedCleanLength) return [];
    const tail = cleaned.slice(this.consumedCleanLength).replace(/\s+/g, ' ').trim();
    this.consumedCleanLength = cleaned.length;
    return tail.length >= 2 ? [tail] : [];
  }
}
