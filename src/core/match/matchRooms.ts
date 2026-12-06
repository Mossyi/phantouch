import type { ChatMessage, LLMConfig, ToolActionLog } from '../../types';
import { LLMClient, type LlmGenerationOptions, type LlmSendRuntimeOptions } from '../ai/llmClient';
import { isLocalApiBaseUrl, isPrivateNetworkHost, parseLocalNetworkApiBaseUrl } from '../apiBaseUrl';
import { deleteTavernKvBlob, loadTavernKvBlob, saveTavernKvBlob } from '../tavern/tavernChatRepository';
import {
  loadTavernConnectionProfiles,
  type TavernConnectionProfile,
} from '../tavern/tavernConnectionProfiles';
import {
  compileTavernJailbreakPayload,
  loadTavernJailbreakConfig,
  processReplyWithJailbreakPreset,
  resolveActiveTavernJailbreakPreset,
  type TavernJailbreakConfig,
  type TavernJailbreakTrigger,
} from '../tavern/tavernJailbreak';
import { buildTavernPlayerPromptContext } from '../tavern/tavernPlayerPresets';
import { isAiDeviceTimeAllowed } from '../tavern/tavernGeneration';
import { parseTavernReplySuggestions } from '../tavern/tavernReplySuggestions';
import { stripThinkingArtifacts } from '../tavern/tavernTextSanitizer';
import { readLargeTavernValueAsync, writeLargeTavernValueAsync } from '../tavern/tavernLargeStorage';
import type { TavernCharacterCard } from '../tavern/tavernTypes';
import {
  MATCH_SCENE_STARTERS,
  findMatchProfile,
  matchesMatchGroup,
  matchesMatchNickname,
  type MatchGroupFilter,
  type MatchProfile,
  type MatchStyle,
} from './matchProfiles';

export const MATCH_ROOMS_KEY = 'ycy_tavern_ai_matches';
export const MATCH_FAVORITES_KEY = 'ycy_match_favorites_v1';
export const MATCH_SETTINGS_KEY = 'ycy_match_settings_v1';

export const MATCH_AGE_BANDS = [
  { id: '18-24', label: '18–24 岁', min: 18, max: 24 },
  { id: '25-29', label: '25–29 岁', min: 25, max: 29 },
  { id: '30-39', label: '30–39 岁', min: 30, max: 39 },
  { id: '40-50', label: '40–50 岁', min: 40, max: 50 },
] as const;
export type MatchAgeFilter = typeof MATCH_AGE_BANDS[number]['id'] | '不限';

interface MatchDiscoveryFilters {
  group: MatchGroupFilter;
  style: MatchStyle | '不限';
  age: MatchAgeFilter;
  nickname: string;
  onlyFavorites: boolean;
  favoriteIds: readonly string[];
}

export const filterMatchDiscovery = (
  profiles: readonly MatchProfile[], filters: MatchDiscoveryFilters,
): MatchProfile[] => {
  const band = MATCH_AGE_BANDS.find(item => item.id === filters.age);
  const favorites = new Set(filters.favoriteIds);
  return profiles.filter(profile =>
    matchesMatchGroup(profile, filters.group)
    && (filters.style === '不限' || filters.style === profile.style)
    && (!band || (profile.age >= band.min && profile.age <= band.max))
    && (!filters.onlyFavorites || favorites.has(profile.id))
    && matchesMatchNickname(profile, filters.nickname));
};

export const MAX_MATCH_MESSAGES = 600;
export const MAX_MATCH_USER_INPUT_LENGTH = 2000;
const MAX_HISTORY_MESSAGES = 24;
const MAX_STORED_REPLY_LENGTH = 6000;
const MAX_ROOM_MEMORIES = 30;
const MAX_SWIPES_PER_MESSAGE = 12;
const MATCH_IMAGE_PREFIX = 'ycy_match_image_v1:';
const MAX_IMAGE_SOURCE_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_URL_CHARS = 420_000;
export const MATCH_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export type MatchImageKind = 'upload' | 'generated';

export type MatchThemeMode = 'light' | 'dark';
export type MatchJailbreakMode = 'sync' | 'on' | 'off';
export type MatchRoomJailbreakOverride = 'inherit' | 'on' | 'off';
export type MatchNarrativeStyle = 'chat' | 'immersive';
export type MatchRoomNarrativeOverride = 'inherit' | 'chat' | 'immersive';
export type MatchRoomBubbleSplitOverride = 'inherit' | 'on' | 'off';

export interface MatchGlobalSettings {
  theme: MatchThemeMode;
  /** '' = 系统默认模型；'tavern' = 酒馆当前模型；其他 = 酒馆连接方案 ID */
  connectionProfileId: string;
  jailbreakMode: MatchJailbreakMode;
  useTavernPersona: boolean;
  userCallName: string;
  userProfile: string;
  narrativeStyle: MatchNarrativeStyle;
  splitMultiBubbles: boolean;
  autoPlayVoice: boolean;
}

export const DEFAULT_MATCH_GLOBAL_SETTINGS: MatchGlobalSettings = {
  theme: 'light',
  connectionProfileId: '',
  jailbreakMode: 'sync',
  useTavernPersona: true,
  userCallName: '',
  userProfile: '',
  narrativeStyle: 'chat',
  splitMultiBubbles: false,
  autoPlayVoice: false,
};

export const normalizeMatchGlobalSettings = (value: unknown): MatchGlobalSettings => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<MatchGlobalSettings>
    : {};
  return {
    theme: raw.theme === 'dark' ? 'dark' : 'light',
    connectionProfileId: typeof raw.connectionProfileId === 'string'
      ? raw.connectionProfileId.trim().slice(0, 80)
      : '',
    jailbreakMode: raw.jailbreakMode === 'on' || raw.jailbreakMode === 'off' ? raw.jailbreakMode : 'sync',
    useTavernPersona: raw.useTavernPersona !== false,
    userCallName: typeof raw.userCallName === 'string' ? raw.userCallName.trim().slice(0, 40) : '',
    userProfile: typeof raw.userProfile === 'string' ? raw.userProfile.trim().slice(0, 600) : '',
    narrativeStyle: raw.narrativeStyle === 'immersive' ? 'immersive' : 'chat',
    splitMultiBubbles: raw.splitMultiBubbles === true,
    autoPlayVoice: raw.autoPlayVoice === true,
  };
};

export const loadMatchSettings = (): MatchGlobalSettings => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_MATCH_GLOBAL_SETTINGS };
  try {
    const raw = localStorage.getItem(MATCH_SETTINGS_KEY);
    return raw ? normalizeMatchGlobalSettings(JSON.parse(raw)) : { ...DEFAULT_MATCH_GLOBAL_SETTINGS };
  } catch {
    return { ...DEFAULT_MATCH_GLOBAL_SETTINGS };
  }
};

export const saveMatchSettings = (settings: MatchGlobalSettings): MatchGlobalSettings => {
  const normalized = normalizeMatchGlobalSettings(settings);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(MATCH_SETTINGS_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
};

export const normalizeMatchImage = (data: unknown): string | null =>
  typeof data === 'string' && data.length <= MAX_IMAGE_URL_CHARS
    && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)
    ? data : null;

const validImageMessageId = (id: string) => /^[A-Za-z0-9_-]{1,80}$/.test(id);
const matchImageKind = (role: MatchMessage['role'], value: unknown): MatchImageKind | undefined =>
  (role === 'user' && value === 'upload') || (role === 'assistant' && value === 'generated') ? value : undefined;

// Keep bulk image data out of the text transcript, which is rewritten after every turn.
export const saveMatchImage = async (id: string, data: string): Promise<boolean> => {
  if (!validImageMessageId(id) || !normalizeMatchImage(data)) return false;
  const key = MATCH_IMAGE_PREFIX + id;
  if (typeof indexedDB !== 'undefined') return await saveTavernKvBlob(key, data);
  try { localStorage.setItem(key, data); return true; } catch { return false; }
};

export const loadMatchImage = async (id: string): Promise<string | null> => {
  if (!validImageMessageId(id)) return null;
  const key = MATCH_IMAGE_PREFIX + id;
  try {
    const record = typeof indexedDB !== 'undefined' ? await loadTavernKvBlob(key) : null;
    return normalizeMatchImage(record?.value ?? localStorage.getItem(key));
  } catch { return null; }
};

export const removeMatchImage = async (id: string): Promise<void> => {
  if (!validImageMessageId(id)) return;
  const key = MATCH_IMAGE_PREFIX + id;
  if (typeof indexedDB !== 'undefined') await deleteTavernKvBlob(key);
  try { localStorage.removeItem(key); } catch {}
};

export const prepareMatchImage = async (file: Blob): Promise<string> => {
  if (!MATCH_IMAGE_ACCEPT.split(',').includes(file.type)) throw new Error('请选择 JPG、PNG 或 WebP 图片。');
  if (!file.size || file.size > MAX_IMAGE_SOURCE_BYTES) throw new Error('图片不能超过 12 MB。');
  const url = URL.createObjectURL(file);
  const image = new Image();
  const canvas = document.createElement('canvas');
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('图片打不开，请尝试其他图片。'));
      image.src = url;
    });
    if (image.naturalWidth * image.naturalHeight > 36_000_000) throw new Error('图片分辨率太大，请先缩小再试。');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('当前浏览器无法预处理图片。');
    for (const [edge, quality] of [[1200, .82], [1000, .74], [800, .65], [640, .55]]) {
      const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = normalizeMatchImage(canvas.toDataURL('image/jpeg', quality));
      if (data) return data;
    }
    throw new Error('图片压缩后仍太大，请换一张。');
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 1;
    canvas.height = 1;
  }
};

const fetchMatchGeneratedImage = async (result: string, signal: AbortSignal): Promise<Blob> => {
  const inline = /^data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(result);
  if (inline) {
    const normalizedMime = inline[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : inline[1].toLowerCase();
    const bytes = Uint8Array.from(atob(inline[2].replace(/\s+/g, '')), char => char.charCodeAt(0));
    return new Blob([bytes], { type: normalizedMime });
  }
  const url = new URL(result);
  if (url.protocol !== 'https:' || url.username || url.password || isPrivateNetworkHost(url.hostname)) {
    throw new Error('生图服务未返回可用图片。');
  }
  // Download only the image the selected provider returned. Do not forward its API key or cookies.
  const downloadController = new AbortController();
  let timedOut = false;
  const onCallerAbort = () => downloadController.abort();
  if (signal.aborted) downloadController.abort();
  else signal.addEventListener('abort', onCallerAbort, { once: true });
  const timeoutId = setTimeout(() => {
    timedOut = true;
    downloadController.abort();
  }, 60_000);
  try {
    const response = await fetch(url, { signal: downloadController.signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
    const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!response.ok || !response.body || !MATCH_IMAGE_ACCEPT.split(',').includes(type)) {
      throw new Error('生图服务返回的图片无法下载。');
    }
    const reader = response.body.getReader();
    const chunks: ArrayBuffer[] = [];
    let length = 0;
    try {
      for (;;) {
        const item = await reader.read();
        if (item.done) break;
        length += item.value.byteLength;
        if (length > MAX_IMAGE_SOURCE_BYTES) {
          await reader.cancel().catch(() => undefined);
          throw new Error('生成的图片超过 12 MB。');
        }
        const copy = new ArrayBuffer(item.value.byteLength);
        new Uint8Array(copy).set(item.value);
        chunks.push(copy);
      }
      return new Blob(chunks, { type });
    } finally { reader.releaseLock(); }
  } catch (error) {
    if (timedOut) throw new Error('下载生成图片超时，请稍后重试。');
    throw error;
  } finally {
    clearTimeout(timeoutId);
    signal.removeEventListener('abort', onCallerAbort);
  }
};

export const generateMatchImage = async (description: string, config: LLMConfig, signal: AbortSignal): Promise<string> => {
  const prompt = description.trim().slice(0, 600);
  if (!prompt) throw new Error('先写下想生成的画面。');
  const [{ TavernStore }, { generateTavernAiImage, resolveTavernImageApiKey }] = await Promise.all([
    import('../tavern/tavernData'), import('../tavern/tavernImageGenerator'),
  ]);
  const image = TavernStore.getInstance().getTavernImageModelConfig();
  if (signal.aborted) throw new Error('已取消生图。');
  let result: string;
  try {
    const apiKey = resolveTavernImageApiKey(image.provider, image.apiKey, config.baseUrl, config.apiKey);
    result = await generateTavernAiImage({
      ...image, provider: image.provider === 'local_sd' || image.provider === 'volcengine_plan' ? image.provider : undefined,
      baseUrl: image.provider === 'system' ? config.baseUrl : image.baseUrl, apiKey, prompt, signal,
    });
  } catch { throw new Error('图片未生成。请检查已配置的生图通道、模型和额度。'); }
  let blob: Blob;
  try { blob = await fetchMatchGeneratedImage(result, signal); }
  catch { throw new Error('图片已生成，但服务返回的图片无法保存。可换用支持 Base64 的生图通道。'); }
  if (signal.aborted) throw new Error('已取消生图。');
  return prepareMatchImage(blob);
};

export interface MatchMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  imageKind?: MatchImageKind;
  /** 仅由「AI 自动配图/自拍」写入的画面说明，用于让 AI 感知自己发过的图片；手动生图不写此字段 */
  aiImageContext?: string;
  /** AI 回复的多个重生成版本 */
  swipes?: string[];
  swipeIndex?: number;
  /** 本条回复触发的硬件动作日志 */
  toolCalls?: ToolActionLog[];
}

export interface MatchRoomMemoryItem {
  id: string;
  text: string;
  source: 'auto' | 'manual';
  createdAt: number;
}

export interface MatchRoomSettings {
  userCallName?: string;
  userProfile?: string;
  customSceneNote?: string;
  narrativeStyle?: MatchRoomNarrativeOverride;
  jailbreakMode?: MatchRoomJailbreakOverride;
  hardwareEnabled?: boolean;
  connectionProfileId?: string;
  voiceId?: string;
  splitMultiBubbles?: MatchRoomBubbleSplitOverride;
}

export interface MatchRoom {
  profileId: string;
  messages: MatchMessage[];
  pinned: boolean;
  memories?: MatchRoomMemoryItem[];
  lastSummarizedCount?: number;
  settings?: MatchRoomSettings;
  draft?: string;
  affinity?: number;
}

export type MatchRooms = Record<string, MatchRoom>;

export interface MatchMessageSegment {
  type: 'text' | 'attachment';
  content: string;
}

/**
 * 解析消息文本中的 `[附件：...]` 文字影像块，便于聊天界面渲染为拟真附件卡片。
 * 不修改原始消息正文，搜索与复制保持原样。
 */
export const parseMatchMessageSegments = (text: string): MatchMessageSegment[] => {
  if (!text || !text.includes('[附件：')) {
    return text ? [{ type: 'text', content: text }] : [];
  }
  const segments: MatchMessageSegment[] = [];
  const regex = /\[附件：([^\]]{2,600})\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const before = text.slice(lastIndex, match.index).trim();
      if (before) segments.push({ type: 'text', content: before });
    }
    const description = match[1].trim();
    if (description) segments.push({ type: 'attachment', content: description });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    const after = text.slice(lastIndex).trim();
    if (after) segments.push({ type: 'text', content: after });
  }
  return segments.length ? segments : [{ type: 'text', content: text }];
};

export const findMatchHistory = (
  messages: readonly MatchMessage[], query: string,
): MatchMessage[] => {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase();
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  return messages.filter(message => {
    if (!terms.length) return true;
    const label = message.imageKind === 'generated' ? ' 图片 AI 生成图片 生图' : message.imageKind === 'upload' ? ' 图片 上传图片' : '';
    const text = normalize(message.content + label);
    return terms.every(term => text.includes(term));
  }).reverse();
};

export const listMatchGallery = (messages: readonly MatchMessage[]): MatchMessage[] =>
  messages.filter(message => Boolean(message.imageKind)).reverse();

export const isAtMatchLatest = (scrollTop: number, clientHeight: number, scrollHeight: number): boolean =>
  scrollHeight - clientHeight - scrollTop <= 64;

export const makeMatchMessage = (
  role: MatchMessage['role'],
  content: string,
  imageKind?: MatchImageKind,
  extra?: Partial<Pick<MatchMessage, 'aiImageContext' | 'toolCalls' | 'swipes' | 'swipeIndex'>>,
): MatchMessage => {
  const validKind = matchImageKind(role, imageKind);
  const aiImageContext = role === 'assistant' && validKind === 'generated' && typeof extra?.aiImageContext === 'string'
    ? extra.aiImageContext.trim().slice(0, 300)
    : undefined;
  const toolCalls = role === 'assistant' && Array.isArray(extra?.toolCalls) && extra.toolCalls.length > 0
    ? extra.toolCalls.slice(0, 12)
    : undefined;
  return {
    id: globalThis.crypto?.randomUUID?.() || `match_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    role,
    content,
    timestamp: Date.now(),
    ...(validKind ? { imageKind: validKind } : {}),
    ...(aiImageContext ? { aiImageContext } : {}),
    ...(toolCalls ? { toolCalls } : {}),
  };
};

export const appendMatchMessage = (room: MatchRoom, message: MatchMessage): MatchRoom => ({
  ...room,
  messages: [...room.messages, message].slice(-MAX_MATCH_MESSAGES),
});

export const createMatchRoom = (profile: MatchProfile): MatchRoom => ({
  profileId: profile.id,
  pinned: false,
  messages: [makeMatchMessage('assistant', profile.opener)],
  affinity: 10,
});

export const editMatchMessage = (
  room: MatchRoom,
  messageId: string,
  nextContent: string,
): MatchRoom => {
  const limit = MAX_STORED_REPLY_LENGTH;
  const trimmed = nextContent.trim();
  return {
    ...room,
    messages: room.messages.map(message => {
      if (message.id !== messageId) return message;
      const bounded = truncateMatchText(
        trimmed,
        message.role === 'assistant' ? limit : MAX_MATCH_USER_INPUT_LENGTH,
      );
      if (!bounded && !message.imageKind) return message;
      if (message.role === 'assistant' && Array.isArray(message.swipes) && message.swipes.length > 0) {
        const idx = Math.min(message.swipes.length - 1, Math.max(0, message.swipeIndex ?? message.swipes.length - 1));
        const nextSwipes = message.swipes.map((item, i) => (i === idx ? bounded : item));
        return { ...message, content: bounded, swipes: nextSwipes, swipeIndex: idx };
      }
      return { ...message, content: bounded };
    }),
  };
};

export const deleteMatchMessage = (
  room: MatchRoom,
  messageId: string,
  profile: MatchProfile,
): { room: MatchRoom; removedImageIds: string[] } => {
  const removedImageIds: string[] = [];
  const remaining = room.messages.filter(message => {
    if (message.id !== messageId) return true;
    if (message.imageKind) removedImageIds.push(message.id);
    return false;
  });
  const nextMessages = remaining.length > 0 ? remaining : [makeMatchMessage('assistant', profile.opener)];
  return {
    room: { ...room, messages: nextMessages },
    removedImageIds,
  };
};

export const rewindMatchRoomTo = (
  room: MatchRoom,
  messageId: string,
): { room: MatchRoom; removedImageIds: string[] } => {
  const index = room.messages.findIndex(message => message.id === messageId);
  if (index < 0 || index === room.messages.length - 1) {
    return { room, removedImageIds: [] };
  }
  const kept = room.messages.slice(0, index + 1);
  const dropped = room.messages.slice(index + 1);
  const removedImageIds = dropped.filter(m => Boolean(m.imageKind)).map(m => m.id);
  const nextSummarized = typeof room.lastSummarizedCount === 'number'
    ? Math.min(room.lastSummarizedCount, kept.length)
    : undefined;
  return {
    room: {
      ...room,
      messages: kept,
      ...(nextSummarized !== undefined ? { lastSummarizedCount: nextSummarized } : {}),
    },
    removedImageIds,
  };
};

export const resetMatchRoom = (
  room: MatchRoom,
  profile: MatchProfile,
  keepMemories = false,
): { room: MatchRoom; removedImageIds: string[] } => {
  const removedImageIds = room.messages.filter(m => Boolean(m.imageKind)).map(m => m.id);
  return {
    room: {
      ...room,
      messages: [makeMatchMessage('assistant', profile.opener)],
      memories: keepMemories ? room.memories : [],
      lastSummarizedCount: 0,
      draft: '',
      affinity: 10,
    },
    removedImageIds,
  };
};

export const recordMatchMessageSwipe = (
  room: MatchRoom,
  messageId: string,
  newReply: string,
  toolCalls?: ToolActionLog[],
): MatchRoom => {
  const bounded = truncateMatchText(newReply.trim(), MAX_STORED_REPLY_LENGTH);
  if (!bounded) return room;
  return {
    ...room,
    messages: room.messages.map(message => {
      if (message.id !== messageId || message.role !== 'assistant') return message;
      const existing = Array.isArray(message.swipes) && message.swipes.length > 0
        ? [...message.swipes]
        : (message.content ? [message.content] : []);
      const nextSwipes = [...existing, bounded].slice(-MAX_SWIPES_PER_MESSAGE);
      return {
        ...message,
        content: bounded,
        swipes: nextSwipes,
        swipeIndex: nextSwipes.length - 1,
        timestamp: Date.now(),
        ...(toolCalls && toolCalls.length > 0 ? { toolCalls: toolCalls.slice(0, 12) } : {}),
      };
    }),
  };
};

export const switchMatchMessageSwipe = (
  room: MatchRoom,
  messageId: string,
  delta: number,
): MatchRoom => ({
  ...room,
  messages: room.messages.map(message => {
    if (message.id !== messageId || !Array.isArray(message.swipes) || message.swipes.length <= 1) return message;
    const total = message.swipes.length;
    const current = Math.min(total - 1, Math.max(0, message.swipeIndex ?? total - 1));
    const nextIdx = (((current + delta) % total) + total) % total;
    return {
      ...message,
      swipeIndex: nextIdx,
      content: message.swipes[nextIdx],
    };
  }),
});

export const bumpMatchAffinity = (
  current: number | undefined,
  userText: string,
  style: MatchStyle,
): number => {
  const base = Number.isFinite(Number(current)) ? Math.max(0, Math.min(100, Number(current))) : 10;
  const len = Array.from(userText.trim()).length;
  const delta = style === '慢热'
    ? (len >= 18 ? 2 : 1)
    : (len >= 20 ? 3 : len >= 6 ? 2 : 1);
  return Math.min(100, base + delta);
};

export const getMatchAffinityStage = (affinity: number | undefined): { label: string; score: number } => {
  const score = Number.isFinite(Number(affinity)) ? Math.max(0, Math.min(100, Math.round(Number(affinity)))) : 10;
  if (score >= 85) return { label: '深度羁绊', score };
  if (score >= 60) return { label: '心意相通', score };
  if (score >= 35) return { label: '升温暧昧', score };
  if (score >= 18) return { label: '渐入佳境', score };
  return { label: '初次匹配', score };
};

export const splitMatchReplyBubbles = (text: string): string[] => {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const paragraphs = trimmed.split(/\n{2,}/).map(part => part.trim()).filter(Boolean);
  if (paragraphs.length >= 2 && paragraphs.length <= 4) return paragraphs;
  if (paragraphs.length > 4) {
    return [...paragraphs.slice(0, 3), paragraphs.slice(3).join('\n\n')];
  }
  const lines = trimmed.split('\n').map(line => line.trim()).filter(Boolean);
  if (lines.length >= 2 && lines.length <= 4 && trimmed.length >= 16) {
    return lines;
  }
  return [trimmed];
};

const normalizeRoomMemories = (value: unknown): MatchRoomMemoryItem[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const out: MatchRoomMemoryItem[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (out.length >= MAX_ROOM_MEMORIES) break;
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<MatchRoomMemoryItem>;
    const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 300) : '';
    if (!text || seen.has(text)) continue;
    seen.add(text);
    const id = typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 80)
      : `mem_${Date.now()}_${out.length}`;
    out.push({
      id,
      text,
      source: raw.source === 'manual' ? 'manual' : 'auto',
      createdAt: Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0
        ? Number(raw.createdAt)
        : Date.now(),
    });
  }
  return out.length > 0 ? out : undefined;
};

const normalizeRoomSettings = (value: unknown): MatchRoomSettings | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Partial<MatchRoomSettings>;
  const settings: MatchRoomSettings = {};
  if (typeof raw.userCallName === 'string' && raw.userCallName.trim()) {
    settings.userCallName = raw.userCallName.trim().slice(0, 40);
  }
  if (typeof raw.userProfile === 'string' && raw.userProfile.trim()) {
    settings.userProfile = raw.userProfile.trim().slice(0, 600);
  }
  if (typeof raw.customSceneNote === 'string' && raw.customSceneNote.trim()) {
    settings.customSceneNote = raw.customSceneNote.trim().slice(0, 600);
  }
  if (raw.narrativeStyle === 'chat' || raw.narrativeStyle === 'immersive') {
    settings.narrativeStyle = raw.narrativeStyle;
  }
  if (raw.jailbreakMode === 'on' || raw.jailbreakMode === 'off') {
    settings.jailbreakMode = raw.jailbreakMode;
  }
  if (raw.hardwareEnabled === true) {
    settings.hardwareEnabled = true;
  }
  if (typeof raw.connectionProfileId === 'string' && raw.connectionProfileId.trim()) {
    settings.connectionProfileId = raw.connectionProfileId.trim().slice(0, 80);
  }
  if (typeof raw.voiceId === 'string' && raw.voiceId.trim()) {
    settings.voiceId = raw.voiceId.trim().slice(0, 160);
  }
  if (raw.splitMultiBubbles === 'on' || raw.splitMultiBubbles === 'off') {
    settings.splitMultiBubbles = raw.splitMultiBubbles;
  }
  return Object.keys(settings).length > 0 ? settings : undefined;
};

const normalizeToolLogs = (value: unknown): ToolActionLog[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const logs = value
    .filter((item): item is ToolActionLog => Boolean(
      item && typeof item === 'object' && typeof (item as ToolActionLog).toolName === 'string',
    ))
    .slice(0, 12)
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 80) : `tool_${Date.now()}_${idx}`,
      toolName: String(item.toolName).slice(0, 64),
      args: item.args && typeof item.args === 'object' ? item.args : {},
      summary: typeof item.summary === 'string' ? item.summary.slice(0, 300) : '',
      timestamp: Number.isFinite(Number(item.timestamp)) ? Number(item.timestamp) : Date.now(),
      success: item.success !== false,
    }));
  return logs.length > 0 ? logs : undefined;
};

const parseMatchRooms = (raw: string | null): MatchRooms => {
  const rooms: MatchRooms = {};
  try {
    const value = JSON.parse(raw || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return rooms;
    for (const [id, data] of Object.entries(value)) {
      const profile = findMatchProfile(id);
      const room = data as Partial<MatchRoom> | null;
      if (!profile || !room || !Array.isArray(room.messages)) continue;
      const messages = room.messages.slice(-MAX_MATCH_MESSAGES).filter(message =>
        message && (message.role === 'assistant' || message.role === 'user') && typeof message.id === 'string'
        && typeof message.content === 'string' && typeof message.timestamp === 'number' && Number.isFinite(message.timestamp),
      ).map(message => {
        const validKind = validImageMessageId(message.id) ? matchImageKind(message.role, message.imageKind) : undefined;
        const swipes = message.role === 'assistant' && Array.isArray(message.swipes)
          ? message.swipes
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(-MAX_SWIPES_PER_MESSAGE)
              .map(s => truncateMatchText(s, MAX_STORED_REPLY_LENGTH))
          : undefined;
        const swipeIndex = swipes && swipes.length > 0
          ? Math.min(swipes.length - 1, Math.max(0, Number.isInteger(message.swipeIndex) ? Number(message.swipeIndex) : swipes.length - 1))
          : undefined;
        const aiImageContext = message.role === 'assistant' && validKind === 'generated' && typeof message.aiImageContext === 'string' && message.aiImageContext.trim()
          ? message.aiImageContext.trim().slice(0, 300)
          : undefined;
        const toolCalls = message.role === 'assistant' ? normalizeToolLogs(message.toolCalls) : undefined;
        return {
          id: message.id,
          role: message.role,
          content: truncateMatchText(message.content, message.role === 'assistant' ? MAX_STORED_REPLY_LENGTH : MAX_MATCH_USER_INPUT_LENGTH),
          timestamp: message.timestamp,
          ...(validKind ? { imageKind: validKind } : {}),
          ...(aiImageContext ? { aiImageContext } : {}),
          ...(swipes && swipes.length > 0 ? { swipes, swipeIndex } : {}),
          ...(toolCalls ? { toolCalls } : {}),
        };
      });
      if (!messages.length) continue;
      const memories = normalizeRoomMemories(room.memories);
      const settings = normalizeRoomSettings(room.settings);
      const draft = typeof room.draft === 'string' && room.draft ? room.draft.slice(0, MAX_MATCH_USER_INPUT_LENGTH) : undefined;
      const affinity = Number.isFinite(Number(room.affinity))
        ? Math.max(0, Math.min(100, Math.round(Number(room.affinity))))
        : undefined;
      const lastSummarizedCount = Number.isFinite(Number(room.lastSummarizedCount)) && Number(room.lastSummarizedCount) >= 0
        ? Math.round(Number(room.lastSummarizedCount))
        : undefined;
      rooms[id] = {
        profileId: id,
        messages,
        pinned: room.pinned === true,
        ...(memories ? { memories } : {}),
        ...(lastSummarizedCount !== undefined ? { lastSummarizedCount } : {}),
        ...(settings ? { settings } : {}),
        ...(draft ? { draft } : {}),
        ...(affinity !== undefined ? { affinity } : {}),
      };
    }
  } catch {}
  return rooms;
};

let writes: Promise<unknown> = Promise.resolve();

export const loadMatchRooms = async (): Promise<MatchRooms> => {
  await writes;
  return parseMatchRooms(await readLargeTavernValueAsync(MATCH_ROOMS_KEY));
};

export const saveMatchRooms = (rooms: MatchRooms): Promise<boolean> => {
  const serialized = JSON.stringify(rooms);
  const saved = writes.then(async () => (await writeLargeTavernValueAsync(MATCH_ROOMS_KEY, serialized)).persisted);
  writes = saved.catch(() => false);
  return saved;
};

const validMatchFavoriteIds = (value: unknown): string[] => Array.isArray(value)
  ? [...new Set(value.filter((id): id is string => typeof id === 'string' && Boolean(findMatchProfile(id))))]
  : [];

let favoriteWrites: Promise<unknown> = Promise.resolve();

export const loadMatchFavorites = async (): Promise<string[]> => {
  await favoriteWrites;
  const raw = await readLargeTavernValueAsync(MATCH_FAVORITES_KEY);
  if (!raw) return [];
  try { return validMatchFavoriteIds(JSON.parse(raw)); } catch { return []; }
};

export const saveMatchFavorites = (ids: readonly string[]): Promise<boolean> => {
  const serialized = JSON.stringify(validMatchFavoriteIds(ids));
  const saved = favoriteWrites.then(async () => (await writeLargeTavernValueAsync(MATCH_FAVORITES_KEY, serialized)).persisted);
  favoriteWrites = saved.catch(() => false);
  return saved;
};

export const pickMatchBatch = (
  profiles: readonly MatchProfile[], excluded: readonly string[], size = 3,
): MatchProfile[] => {
  const available = [...profiles];
  for (let index = available.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [available[index], available[swap]] = [available[swap], available[index]];
  }
  const fresh = available.filter(profile => !excluded.includes(profile.id));
  const previous = available.filter(profile => excluded.includes(profile.id));
  return [...fresh, ...previous].slice(0, size);
};

export const remainingMatchCandidates = (
  profiles: readonly MatchProfile[], seenIds: readonly string[],
): MatchProfile[] => {
  const seen = new Set(seenIds);
  return profiles.filter(profile => !seen.has(profile.id));
};

// Viewing a candidate consumes it for this round. Existing chats remain available,
// but after every unviewed profile without an existing chat.
export const pickMatchRound = (
  profiles: readonly MatchProfile[], seenIds: readonly string[], knownIds: readonly string[], size = 3,
): MatchProfile[] => {
  const remaining = remainingMatchCandidates(profiles, seenIds);
  const known = new Set(knownIds);
  const fresh = pickMatchBatch(remaining.filter(profile => !known.has(profile.id)), [], size);
  const deficit = size - fresh.length;
  return deficit > 0
    ? [...fresh, ...pickMatchBatch(remaining.filter(profile => known.has(profile.id)), [], deficit)]
    : fresh;
};

const truncateMatchText = (text: string, limit: number): string => {
  const chars = Array.from(text);
  return chars.length <= limit ? text : chars.slice(0, limit).join('');
};

export const formatMatchReply = (
  text: string,
  speakerName?: string,
  options?: { preserveActions?: boolean },
): string => {
  let spoken = stripThinkingArtifacts(text)
    .replace(/\r\n?/g, '\n')
    .replace(/<[^<>\n]*>/g, '')
    .trim();
  const label = /^([^：:\n]{1,12})[：:][ \t]*/.exec(spoken);
  if (label && [speakerName, 'AI', '助手', '回复'].includes(label[1].trim())) {
    spoken = spoken.slice(label[0].length).trimStart();
  }
  if (!options?.preserveActions) {
    spoken = spoken.replace(/^(?:(?:（[^）\n]*）|\([^)\n]*\)|\*[^*\n]+\*)[ \t]*)+/, '');
  }
  spoken = spoken
    .replace(/^[「『“"\s]+|[」』”"\s]+$/g, '')
    .replace(/我想管你(?=$|[，,。！？!?…\n])/g, '我想调教你')
    .replace(/想被你管(?=$|[，,。！？!?…\n])/g, '想被你调教')
    .trim();
  return truncateMatchText(spoken, MAX_STORED_REPLY_LENGTH);
};

export const hasMatchModel = (config: LLMConfig): boolean =>
  Boolean(config.model?.trim() && (config.apiKey?.trim() || isLocalApiBaseUrl(config.baseUrl) || parseLocalNetworkApiBaseUrl(config.baseUrl)));

export const describeMatchError = (error: unknown): string => {
  const raw = error instanceof Error ? error.message : String(error || '');
  const trimmed = raw.trim();
  if (!trimmed) return '这条回复没送达，请稍后重试。';
  if (/原图片已不可读取/.test(trimmed)) return trimmed;
  if (/401|403|unauthorized|invalid.*api.?key|incorrect api key/i.test(trimmed)) {
    return 'API Key 无效或权限不足，请检查模型设置或切换连接通道。';
  }
  if (/429|rate.?limit|quota|insufficient_quota|余额不足/i.test(trimmed)) {
    return '接口触发限流或额度不足，请稍后重试或切换模型通道。';
  }
  if (/prefill|must end with.*user|assistant.*last|last message.*user/i.test(trimmed)) {
    return '当前接口不支持末尾预填（Prefill），请在破甲面板关闭 Prefill 或切换「半严格」后处理。';
  }
  if (/content_filter|safety|policy|blocked|refus|harmful|违禁|敏感/i.test(trimmed)) {
    return '模型安全策略拦截了本次回复，建议开启「破甲」预设或微调措辞后重试。';
  }
  if (/image|vision|multimodal|unsupported.*content/i.test(trimmed)) {
    return '当前模型可能不支持看图，请换用支持视觉的模型或移除图片后重试。';
  }
  if (/timeout|timed out|abort|network|failed to fetch|ECONNREFUSED|ENOTFOUND/i.test(trimmed)) {
    return '网络连接超时或接口不可达，请检查接口地址与网络状态。';
  }
  return trimmed.slice(0, 160);
};

export interface ResolvedMatchLlmRuntime {
  llmConfig: LLMConfig;
  generationOptions: Partial<LlmGenerationOptions>;
  modelLabel: string;
  isConfigured: boolean;
}

export const resolveMatchLlmRuntime = async (
  baseConfig: LLMConfig,
  connectionProfileId?: string,
  explicitProfiles?: readonly TavernConnectionProfile[],
): Promise<ResolvedMatchLlmRuntime> => {
  const selectedId = (connectionProfileId || '').trim();
  if (selectedId && selectedId !== 'tavern') {
    const profiles = explicitProfiles ?? loadTavernConnectionProfiles();
    const matched = profiles.find(item => item.id === selectedId);
    if (matched) {
      const llmConfig: LLMConfig = {
        ...baseConfig,
        baseUrl: matched.baseUrl,
        apiKey: matched.apiKey,
        model: matched.model,
        selectedPersonaId: 'custom',
      };
      const generationOptions: Partial<LlmGenerationOptions> = {
        protocol: matched.provider === 'custom' ? matched.protocol : 'openai',
        ...(matched.reasoningEffort ? { reasoningEffort: matched.reasoningEffort } : {}),
        ...(matched.thinkingBudget ? { thinkingBudget: matched.thinkingBudget } : {}),
        ...(matched.enablePromptCache ? { enablePromptCache: true } : {}),
        ...(matched.topK !== undefined ? { topK: matched.topK } : {}),
        ...(matched.minP !== undefined ? { minP: matched.minP } : {}),
        ...(matched.repetitionPenalty !== undefined ? { repetitionPenalty: matched.repetitionPenalty } : {}),
        ...(matched.seed !== undefined ? { seed: matched.seed } : {}),
        ...(matched.logitBias ? { logitBias: matched.logitBias } : {}),
        ...(matched.dryMultiplier !== undefined ? { dryMultiplier: matched.dryMultiplier } : {}),
        ...(matched.dryBase !== undefined ? { dryBase: matched.dryBase } : {}),
        ...(matched.dryAllowedLength !== undefined ? { dryAllowedLength: matched.dryAllowedLength } : {}),
        ...(matched.xtcProbability !== undefined ? { xtcProbability: matched.xtcProbability } : {}),
        ...(matched.xtcThreshold !== undefined ? { xtcThreshold: matched.xtcThreshold } : {}),
        ...(matched.dynamicTemperature ? { dynamicTemperature: true } : {}),
        ...(matched.minTemp !== undefined ? { minTemp: matched.minTemp } : {}),
        ...(matched.maxTemp !== undefined ? { maxTemp: matched.maxTemp } : {}),
        ...(matched.cfgScale !== undefined ? { cfgScale: matched.cfgScale } : {}),
        ...(matched.negativePrompt ? { negativePrompt: matched.negativePrompt } : {}),
        ...(matched.instructTemplate ? { instructTemplate: matched.instructTemplate } : {}),
        ...(matched.customHeaders ? { customHeaders: matched.customHeaders } : {}),
        ...(matched.customBody ? { customBody: matched.customBody } : {}),
      };
      return {
        llmConfig,
        generationOptions,
        modelLabel: `${matched.name} (${matched.model})`,
        isConfigured: hasMatchModel(llmConfig),
      };
    }
  }

  if (selectedId === 'tavern') {
    try {
      const { TavernStore } = await import('../tavern/tavernData');
      const tavernModel = TavernStore.getInstance().getTavernModelConfig();
      if (tavernModel.provider !== 'system') {
        const llmConfig: LLMConfig = {
          ...baseConfig,
          baseUrl: tavernModel.baseUrl,
          apiKey: tavernModel.apiKey,
          model: tavernModel.model,
          selectedPersonaId: 'custom',
        };
        const generationOptions: Partial<LlmGenerationOptions> = {
          protocol: tavernModel.provider === 'custom' ? tavernModel.protocol : 'openai',
          ...(tavernModel.reasoningEffort ? { reasoningEffort: tavernModel.reasoningEffort } : {}),
          ...(tavernModel.thinkingBudget ? { thinkingBudget: tavernModel.thinkingBudget } : {}),
          ...(tavernModel.enablePromptCache ? { enablePromptCache: true } : {}),
          ...(tavernModel.topK !== undefined ? { topK: tavernModel.topK } : {}),
          ...(tavernModel.minP !== undefined ? { minP: tavernModel.minP } : {}),
          ...(tavernModel.repetitionPenalty !== undefined ? { repetitionPenalty: tavernModel.repetitionPenalty } : {}),
          ...(tavernModel.seed !== undefined ? { seed: tavernModel.seed } : {}),
          ...(tavernModel.logitBias ? { logitBias: tavernModel.logitBias } : {}),
          ...(tavernModel.dryMultiplier !== undefined ? { dryMultiplier: tavernModel.dryMultiplier } : {}),
          ...(tavernModel.dryBase !== undefined ? { dryBase: tavernModel.dryBase } : {}),
          ...(tavernModel.dryAllowedLength !== undefined ? { dryAllowedLength: tavernModel.dryAllowedLength } : {}),
          ...(tavernModel.xtcProbability !== undefined ? { xtcProbability: tavernModel.xtcProbability } : {}),
          ...(tavernModel.xtcThreshold !== undefined ? { xtcThreshold: tavernModel.xtcThreshold } : {}),
          ...(tavernModel.dynamicTemperature ? { dynamicTemperature: true } : {}),
          ...(tavernModel.minTemp !== undefined ? { minTemp: tavernModel.minTemp } : {}),
          ...(tavernModel.maxTemp !== undefined ? { maxTemp: tavernModel.maxTemp } : {}),
          ...(tavernModel.cfgScale !== undefined ? { cfgScale: tavernModel.cfgScale } : {}),
          ...(tavernModel.negativePrompt ? { negativePrompt: tavernModel.negativePrompt } : {}),
          ...(tavernModel.instructTemplate ? { instructTemplate: tavernModel.instructTemplate } : {}),
          ...(tavernModel.customHeaders ? { customHeaders: tavernModel.customHeaders } : {}),
          ...(tavernModel.customBody ? { customBody: tavernModel.customBody } : {}),
        };
        return {
          llmConfig,
          generationOptions,
          modelLabel: `酒馆通道 (${tavernModel.model})`,
          isConfigured: hasMatchModel(llmConfig),
        };
      }
    } catch {}
  }

  const fallbackConfig: LLMConfig = { ...baseConfig, selectedPersonaId: 'custom' };
  return {
    llmConfig: fallbackConfig,
    generationOptions: {},
    modelLabel: fallbackConfig.model ? `系统模型 (${fallbackConfig.model})` : '未配置模型',
    isConfigured: hasMatchModel(fallbackConfig),
  };
};

export const resolveEffectiveMatchJailbreak = (
  jbConfig: TavernJailbreakConfig,
  roomSettings?: MatchRoomSettings,
  globalSettings?: MatchGlobalSettings,
  currentModelId?: string,
): { enabled: boolean; effectiveConfig: TavernJailbreakConfig; presetName: string } => {
  const roomOverride = roomSettings?.jailbreakMode;
  const globalMode = globalSettings?.jailbreakMode ?? 'sync';
  let enabled = false;
  if (roomOverride === 'off') {
    enabled = false;
  } else if (roomOverride === 'on') {
    enabled = true;
  } else if (globalMode === 'off') {
    enabled = false;
  } else if (globalMode === 'on') {
    enabled = true;
  } else {
    // 'sync'：跟随破甲总开关及「同时作用于 AI 匹配 / 伴侣」同步开关（两者均默认为开时即生效）
    enabled = jbConfig.enabled === true && jbConfig.applyToCompanion !== false;
  }
  const effectiveConfig: TavernJailbreakConfig = { ...jbConfig, enabled };
  const resolved = resolveActiveTavernJailbreakPreset(effectiveConfig, currentModelId);
  return {
    enabled,
    effectiveConfig,
    presetName: resolved.preset?.name || '默认方案',
  };
};

export interface MatchReplyOptions {
  globalSettings?: MatchGlobalSettings;
  trigger?: Exclude<TavernJailbreakTrigger, 'group'>;
  onStream?: (partialText: string) => void;
  jailbreakConfig?: TavernJailbreakConfig;
  emergencyLocked?: boolean;
  tavernPlayerContext?: string;
  connectionProfiles?: readonly TavernConnectionProfile[];
  overrideMessages?: readonly MatchMessage[];
}

export interface MatchReplyResult {
  reply: string;
  toolCalls: ToolActionLog[];
  usedJailbreakPreset?: string;
  usedModel?: string;
}

const buildMatchSystemParts = (
  profile: MatchProfile,
  thread: MatchRoom,
  globalSettings: MatchGlobalSettings,
  tavernPlayerContext: string,
  hasLatestUpload: boolean,
  trigger: Exclude<TavernJailbreakTrigger, 'group'>,
): {
  systemPrompt: string;
  charCardSlot: string;
  playerProfileSlot: string;
  memorySlot: string;
  userName: string;
  narrativeStyle: MatchNarrativeStyle;
} => {
  const roomSettings = thread.settings;
  const narrativeStyle: MatchNarrativeStyle =
    roomSettings?.narrativeStyle === 'chat' || roomSettings?.narrativeStyle === 'immersive'
      ? roomSettings.narrativeStyle
      : globalSettings.narrativeStyle;
  const userName = roomSettings?.userCallName?.trim() || globalSettings.userCallName.trim() || '你';

  const charLines = [
    `你是虚构的成年匹配角色${profile.name}，${profile.age} 岁。当前聊天背景是「${profile.scene}」。`,
    ...(profile.presentation === '伪娘'
      ? ['你的角色是喜欢女装的成年男生，自称伪娘；保持人物自己的喜好和性格，不按穿衣风格推断主导或被动。']
      : []),
    `说话习惯：${profile.voice}`,
    `两种不同长度的语气示例：「${profile.sampleReplies[0]}」「${profile.sampleReplies[1]}」。它们只示范语气和节奏，回答时根据当前聊天重新组织，不复读示例。`,
    narrativeStyle === 'immersive'
      ? '你可以自然地把对话和简短的神态、动作描写（如用括号或星号）结合起来，增强面对面的临场感；同时保持真人私聊的流畅节奏，不写成刻板剧本。'
      : '像平时私聊一样接对方的话。随口答一句可以只打几个字，想解释、讲自己的事或认真回应时，可以自然地多说几句、换行。别每次都用同一种长度或都以问号结尾。',
    '记得前面说过的事。对方聊日常就接着聊日常，暧昧时可以直接表达自己的想法。遇到转话题或不感兴趣的回应，就顺着聊天往下走。',
    narrativeStyle === 'immersive'
      ? '只输出角色本轮的回复内容，避免角色名标题和客服式套话。你是虚构 AI，不交换现实联系或见面信息。'
      : '只输出要发送的聊天内容，避免舞台旁白、角色名标题和客服式套话。你是虚构 AI，不交换现实联系或见面信息。',
    ...(hasLatestUpload ? ['如果没有收到实际图片内容或提示模型不支持图片识别，要如实告诉用户，不要猜图。'] : []),
    ...(trigger === 'continue' ? ['对方正在等你继续往下说。请自然接续你上一句话的情绪或话题再发一条新消息，不要复读上一句。'] : []),
  ];

  const charCardSlot = charLines.join('\n');

  const playerParts: string[] = [];
  if (userName !== '你') {
    playerParts.push(`对方希望你称呼 TA 为「${userName}」。`);
  }
  const mergedUserProfile = [roomSettings?.userProfile?.trim(), globalSettings.userProfile.trim()]
    .filter(Boolean)
    .join('\n');
  if (mergedUserProfile) {
    playerParts.push(`关于对方：${mergedUserProfile}`);
  }
  if (tavernPlayerContext.trim()) {
    playerParts.push(tavernPlayerContext.trim());
  }
  const playerProfileSlot = playerParts.join('\n');

  const memoryParts: string[] = [];
  if (roomSettings?.customSceneNote?.trim()) {
    memoryParts.push(`【当前关系/剧情备注】\n${roomSettings.customSceneNote.trim()}`);
  }
  if (Array.isArray(thread.memories) && thread.memories.length > 0) {
    const bulletLines = thread.memories.slice(-MAX_ROOM_MEMORIES).map(item => `- ${item.text}`);
    memoryParts.push(`【你们之间已确认的长期记忆】\n${bulletLines.join('\n')}`);
  }
  const memorySlot = memoryParts.join('\n\n');

  const systemPrompt = [charCardSlot, playerProfileSlot, memorySlot].filter(Boolean).join('\n\n');
  return {
    systemPrompt,
    charCardSlot,
    playerProfileSlot,
    memorySlot,
    userName,
    narrativeStyle,
  };
};

export const generateMatchReplyRich = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: MatchReplyOptions,
): Promise<MatchReplyResult> => {
  const globalSettings = options?.globalSettings ?? loadMatchSettings();
  const trigger = options?.trigger ?? 'normal';
  const effectiveProfileId = thread.settings?.connectionProfileId || globalSettings.connectionProfileId;
  const runtime = await resolveMatchLlmRuntime(config, effectiveProfileId, options?.connectionProfiles);
  const sourceMessages = options?.overrideMessages ?? thread.messages;

  // 严格保留手动生图消息（无 aiImageContext）不传给聊天模型的隐私契约
  const history = sourceMessages
    .filter(message => message.imageKind !== 'generated' || Boolean(message.aiImageContext))
    .slice(-MAX_HISTORY_MESSAGES);
  const last = history.at(-1);

  if (!runtime.isConfigured) {
    if (last?.imageKind === 'upload') {
      return {
        reply: '当前是示例模式，我还看不了图片。连接支持看图的聊天模型后就可以发图给我。',
        toolCalls: [],
      };
    }
    const index = Math.max(
      0,
      sourceMessages.filter(message => message.role === 'assistant' && message.imageKind !== 'generated').length - 1,
    );
    const sample = profile.sampleReplies[index % profile.sampleReplies.length];
    return { reply: sample, toolCalls: [] };
  }

  let tavernPlayerContext = options?.tavernPlayerContext ?? '';
  if (!tavernPlayerContext && globalSettings.useTavernPersona) {
    try {
      const { TavernStore } = await import('../tavern/tavernData');
      const playerProfile = TavernStore.getInstance().getPlayerProfile();
      tavernPlayerContext = buildTavernPlayerPromptContext(playerProfile);
    } catch {}
  }

  const parts = buildMatchSystemParts(
    profile,
    thread,
    globalSettings,
    tavernPlayerContext,
    last?.imageKind === 'upload',
    trigger,
  );

  const image = last?.imageKind === 'upload' ? await loadMatchImage(last.id) : null;
  if (last?.imageKind === 'upload' && !image) throw new Error('原图片已不可读取，请重新发送。');

  const outgoingBase: ChatMessage[] = history.map(message => {
    if (message.imageKind === 'generated' && message.aiImageContext) {
      return {
        id: message.id,
        role: 'assistant',
        content: message.content
          ? `${message.content}\n（你随手发给对方一张照片：${message.aiImageContext}）`
          : `（你发给对方一张照片：${message.aiImageContext}）`,
        timestamp: message.timestamp,
      };
    }
    return {
      id: message.id,
      role: message.role,
      content: message.imageKind === 'upload'
        ? (message.content || (message.id === last?.id ? '看看这张图。' : '（之前发过一张图片）'))
        : message.content,
      timestamp: message.timestamp,
      // The LLM client only includes images on the last user turn as well.
      ...(image && message.id === last?.id ? { images: [image] } : {}),
    };
  });

  if (trigger === 'continue' && outgoingBase.at(-1)?.role === 'assistant') {
    outgoingBase.push({
      id: `match_continue_${Date.now()}`,
      role: 'user',
      content: '（继续往下说，再给我发一条）',
      timestamp: Date.now(),
    });
  }

  const jbConfig = options?.jailbreakConfig ?? loadTavernJailbreakConfig();
  const effectiveJb = resolveEffectiveMatchJailbreak(
    jbConfig,
    thread.settings,
    globalSettings,
    runtime.llmConfig.model,
  );

  // 硬件工具默认严格关闭；只有房间显式开启且未触发急停锁时才授予限时硬件控制能力
  const hardwareEnabled = Boolean(thread.settings?.hardwareEnabled && !options?.emergencyLocked);
  const preserveActions = parts.narrativeStyle === 'immersive';

  if (effectiveJb.enabled) {
    const lastUserMsg = [...outgoingBase].reverse().find(m => m.role === 'user')?.content || '';
    const lastCharMsg = [...outgoingBase].reverse().find(m => m.role === 'assistant')?.content || '';
    const compiled = compileTavernJailbreakPayload({
      systemPrompt: parts.systemPrompt,
      messages: outgoingBase.map(m => ({
        id: m.id,
        role: m.role,
        content: m.content,
        images: m.images,
        timestamp: m.timestamp,
      })),
      config: effectiveJb.effectiveConfig,
      macroContext: {
        char: profile.name,
        user: parts.userName,
        allowDeviceTime: isAiDeviceTimeAllowed(),
        description: `${profile.age}岁 · ${profile.presentation ?? profile.gender} · ${profile.style} · ${profile.voice}`,
        personality: profile.voice,
        scenario: profile.scene,
        lastMessage: outgoingBase.at(-1)?.content || '',
        lastUserMessage: lastUserMsg,
        lastCharMessage: lastCharMsg,
      },
      currentModelId: runtime.llmConfig.model,
      trigger,
      markerSlots: {
        char_card: parts.charCardSlot,
        player_profile: parts.playerProfileSlot || undefined,
        memory: parts.memorySlot || undefined,
      },
    });

    const activePreset = resolveActiveTavernJailbreakPreset(
      effectiveJb.effectiveConfig,
      runtime.llmConfig.model,
    ).preset;
    const samplers = activePreset?.importedSamplers;

    const effectiveMaxTokens = samplers?.maxTokens
      ? Math.min(4096, Math.max(256, Math.round(samplers.maxTokens)))
      : (preserveActions ? 1200 : 900);

    const effectiveConfig: LLMConfig = {
      ...runtime.llmConfig,
      ...(samplers?.temperature !== undefined ? { temperature: samplers.temperature } : {}),
    };

    const client = new LLMClient(effectiveConfig, {
      hardwareToolsEnabled: hardwareEnabled,
      generation: {
        ...runtime.generationOptions,
        maxTokens: effectiveMaxTokens,
        historyMessages: Math.max(MAX_HISTORY_MESSAGES, compiled.messages.length),
        ...(samplers?.topP !== undefined ? { topP: samplers.topP } : {}),
        ...(samplers?.frequencyPenalty !== undefined ? { frequencyPenalty: samplers.frequencyPenalty } : {}),
        ...(samplers?.presencePenalty !== undefined ? { presencePenalty: samplers.presencePenalty } : {}),
        ...(samplers?.topK !== undefined ? { topK: samplers.topK } : {}),
        ...(samplers?.minP !== undefined ? { minP: samplers.minP } : {}),
        ...(samplers?.repetitionPenalty !== undefined ? { repetitionPenalty: samplers.repetitionPenalty } : {}),
        ...(samplers?.seed !== undefined ? { seed: samplers.seed } : {}),
      },
    });

    const runtimeOptions: LlmSendRuntimeOptions = {
      forceCustomSystemPrompt: true,
      assistantPrefill: compiled.activePrefillText,
      hiddenOutputTags: compiled.stripTags,
      stop: compiled.stopStrings,
      historyMessages: Math.max(1, compiled.messages.length),
      singleUserMode: compiled.postProcessing === 'single_user',
    };

    const compiledMessages: ChatMessage[] = compiled.messages.map((m, idx) => ({
      id: m.id || `jb_m_${Date.now()}_${idx}`,
      role: m.role,
      content: m.content,
      images: m.images,
      timestamp: m.timestamp || Date.now(),
    }));

    const { reply, toolLogs } = await client.sendMessage(
      compiledMessages,
      [],
      compiled.systemPrompt,
      signal,
      options?.onStream
        ? (partialText) => {
            const processed = processReplyWithJailbreakPreset(partialText, compiled, true);
            const cleaned = formatMatchReply(processed, profile.name, { preserveActions });
            if (cleaned) options.onStream?.(cleaned);
          }
        : undefined,
      runtimeOptions,
    );

    const processedFinal = processReplyWithJailbreakPreset(reply, compiled, false);
    const message = formatMatchReply(processedFinal, profile.name, { preserveActions })
      || formatMatchReply(reply, profile.name, { preserveActions });
    if (!message) throw new Error('AI 没有返回可用的消息');
    return {
      reply: message,
      toolCalls: toolLogs,
      usedJailbreakPreset: compiled.activePresetName,
      usedModel: runtime.llmConfig.model,
    };
  }

  const client = new LLMClient(runtime.llmConfig, {
    hardwareToolsEnabled: hardwareEnabled,
    generation: {
      ...runtime.generationOptions,
      maxTokens: preserveActions ? 1000 : 720,
      historyMessages: MAX_HISTORY_MESSAGES,
    },
  });

  const { reply, toolLogs } = await client.sendMessage(
    outgoingBase,
    [],
    parts.systemPrompt,
    signal,
    options?.onStream
      ? (partialText) => {
          const cleaned = formatMatchReply(partialText, profile.name, { preserveActions });
          if (cleaned) options.onStream?.(cleaned);
        }
      : undefined,
  );
  const message = formatMatchReply(reply, profile.name, { preserveActions });
  if (!message) throw new Error('AI 没有返回可用的消息');
  return {
    reply: message,
    toolCalls: toolLogs,
    usedModel: runtime.llmConfig.model,
  };
};

export const generateMatchReply = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: MatchReplyOptions,
): Promise<string> => {
  const result = await generateMatchReplyRich(profile, thread, config, signal, options);
  return result.reply;
};

export const generateMatchReplySuggestions = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: Pick<MatchReplyOptions, 'globalSettings' | 'connectionProfiles'>,
): Promise<string[]> => {
  const globalSettings = options?.globalSettings ?? loadMatchSettings();
  const effectiveProfileId = thread.settings?.connectionProfileId || globalSettings.connectionProfileId;
  const runtime = await resolveMatchLlmRuntime(config, effectiveProfileId, options?.connectionProfiles);
  const starters = MATCH_SCENE_STARTERS[profile.style];
  if (!runtime.isConfigured) {
    return [...starters];
  }
  const recent = thread.messages
    .filter(m => m.imageKind !== 'generated' && m.content.trim())
    .slice(-8)
    .map(m => `${m.role === 'user' ? '我' : profile.name}：${m.content.slice(0, 180)}`)
    .join('\n');

  const prompt = [
    `你在帮用户构思与匹配对象「${profile.name}」（风格：${profile.style}，场景：${profile.scene}）的下一句私聊回复。`,
    '请根据最近对话，给出 3 条自然、口语化、可直接发出去的下一句回复（10–45 字，分别偏向：1.直球回应 2.暧昧拉扯 3.轻松调侃）。',
    '不要替对方说话，不要解释，不要生成设备指令。只输出 JSON 字符串数组，例如：["第一句","第二句","第三句"]。',
  ].join('\n');

  const client = new LLMClient(runtime.llmConfig, {
    hardwareToolsEnabled: false,
    generation: { ...runtime.generationOptions, maxTokens: 280, historyMessages: 4 },
  });
  try {
    const { reply } = await client.sendMessage(
      [{ id: `suggest_${Date.now()}`, role: 'user', content: recent || `开场：${profile.opener}`, timestamp: Date.now() }],
      [],
      prompt,
      signal,
    );
    const parsed = parseTavernReplySuggestions(reply).slice(0, 3);
    return parsed.length > 0 ? parsed : [...starters];
  } catch {
    if (signal.aborted) throw new Error('已取消生成建议');
    return [...starters];
  }
};

export const summarizeMatchRoomMemory = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: Pick<MatchReplyOptions, 'globalSettings' | 'connectionProfiles'>,
): Promise<string[]> => {
  const globalSettings = options?.globalSettings ?? loadMatchSettings();
  const effectiveProfileId = thread.settings?.connectionProfileId || globalSettings.connectionProfileId;
  const runtime = await resolveMatchLlmRuntime(config, effectiveProfileId, options?.connectionProfiles);

  const textMessages = thread.messages
    .filter(m => (m.imageKind !== 'generated' || Boolean(m.aiImageContext)) && m.content.trim())
    .slice(-36);
  if (textMessages.length < 3) return [];

  if (!runtime.isConfigured) {
    const userLines = textMessages.filter(m => m.role === 'user').slice(-3).map(m => m.content.slice(0, 40));
    return userLines.length > 0
      ? [`最近聊到：${userLines.join(' / ')}`]
      : [];
  }

  const transcript = textMessages
    .map(m => `${m.role === 'user' ? '用户' : profile.name}：${m.content.slice(0, 220)}`)
    .join('\n');

  const existingManual = (thread.memories || []).map(item => `- ${item.text}`).join('\n');
  const systemPrompt = [
    `请提炼用户与「${profile.name}」这段私聊中值得长期记住的关键事实（如称呼、喜好、约定、关系进展、禁忌或重要事件）。`,
    '输出 2 到 4 条极简要点（每条不超过 50 字），不要重复已有记忆，不要编造对话里没出现的内容。',
    '只输出 JSON 字符串数组，例如：["要点1","要点2"]。',
  ].join('\n');

  const client = new LLMClient(runtime.llmConfig, {
    hardwareToolsEnabled: false,
    generation: { ...runtime.generationOptions, maxTokens: 320, historyMessages: 4 },
  });
  const userContent = existingManual
    ? `【已有记忆】\n${existingManual}\n\n【近期对话】\n${transcript}`
    : `【近期对话】\n${transcript}`;

  const { reply } = await client.sendMessage(
    [{ id: `mem_sum_${Date.now()}`, role: 'user', content: userContent, timestamp: Date.now() }],
    [],
    systemPrompt,
    signal,
  );
  return parseTavernReplySuggestions(reply).slice(0, 4);
};

export interface MatchSelfieSpec {
  imagePrompt: string;
  caption: string;
  aiImageContext: string;
}

export const generateMatchSelfieSpec = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: Pick<MatchReplyOptions, 'globalSettings' | 'connectionProfiles'>,
): Promise<MatchSelfieSpec> => {
  const globalSettings = options?.globalSettings ?? loadMatchSettings();
  const effectiveProfileId = thread.settings?.connectionProfileId || globalSettings.connectionProfileId;
  const runtime = await resolveMatchLlmRuntime(config, effectiveProfileId, options?.connectionProfiles);

  const appearanceHint = profile.presentation === '伪娘'
    ? `东亚成年清秀女装男生（伪娘），${profile.age}岁，精致柔美妆容与日常穿搭`
    : profile.gender === '男'
      ? `东亚成年男性，${profile.age}岁，氛围感生活照`
      : `东亚成年女性，${profile.age}岁，氛围感生活照`;

  const fallbackPrompt = `${appearanceHint}，场景：${profile.scene}，手机自然随拍质感，柔和室内暖光，电影感构图，高清写实人像`;
  const fallback: MatchSelfieSpec = {
    imagePrompt: fallbackPrompt,
    caption: '刚随手拍了一张，给你看。',
    aiImageContext: `${profile.scene}里的随手自拍`,
  };

  if (!runtime.isConfigured) return fallback;

  const recent = thread.messages
    .filter(m => m.imageKind !== 'generated' && m.content.trim())
    .slice(-6)
    .map(m => `${m.role === 'user' ? '对方' : profile.name}：${m.content.slice(0, 140)}`)
    .join('\n');

  const systemPrompt = [
    `角色「${profile.name}」（${appearanceHint}，风格：${profile.style}，场景：${profile.scene}）准备给聊天对象随手发一张符合当前氛围的生活照/自拍。`,
    '请返回一个 JSON 对象，包含三个字段：',
    '- imagePrompt：60-140 字的中文生图画面描述（构图、光线、神态、环境细节，不含违禁词与水印文字）',
    '- caption：角色发图时顺口配的一句短消息（8-28字，符合其说话习惯）',
    '- aiImageContext：20 字以内的画面概括，用于后续聊天记忆',
    '只返回合法 JSON，不要解释。',
  ].join('\n');

  const client = new LLMClient(runtime.llmConfig, {
    hardwareToolsEnabled: false,
    generation: { ...runtime.generationOptions, maxTokens: 320, historyMessages: 4 },
  });
  try {
    const { reply } = await client.sendMessage(
      [{ id: `selfie_${Date.now()}`, role: 'user', content: recent || `场景：${profile.scene}`, timestamp: Date.now() }],
      [],
      systemPrompt,
      signal,
    );
    const cleaned = stripThinkingArtifacts(reply, false).trim();
    const jsonText = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim()
      || cleaned.match(/\{[\s\S]*\}/)?.[0]
      || cleaned;
    const parsed = JSON.parse(jsonText) as Partial<MatchSelfieSpec>;
    const imagePrompt = typeof parsed.imagePrompt === 'string' && parsed.imagePrompt.trim().length >= 8
      ? parsed.imagePrompt.trim().slice(0, 560)
      : fallback.imagePrompt;
    const caption = typeof parsed.caption === 'string' && parsed.caption.trim()
      ? formatMatchReply(parsed.caption, profile.name).slice(0, 120) || fallback.caption
      : fallback.caption;
    const aiImageContext = typeof parsed.aiImageContext === 'string' && parsed.aiImageContext.trim()
      ? parsed.aiImageContext.trim().slice(0, 160)
      : imagePrompt.slice(0, 80);
    return { imagePrompt, caption, aiImageContext };
  } catch {
    if (signal.aborted) throw new Error('已取消生图。');
    return fallback;
  }
};

export const buildTavernCardFromMatchProfile = (
  profile: MatchProfile,
  room: MatchRoom,
  avatarDataUrl?: string,
): TavernCharacterCard => {
  const memoryLines = (room.memories || []).map(item => `- ${item.text}`).join('\n');
  const noteBlock = room.settings?.customSceneNote?.trim()
    ? `\n\n【关系与剧情补充】\n${room.settings.customSceneNote.trim()}`
    : '';
  const memoryBlock = memoryLines ? `\n\n【匹配阶段已记住的事实】\n${memoryLines}` : '';
  const identityLine = profile.presentation === '伪娘'
    ? `${profile.name}，${profile.age}岁，喜欢女装的成年男生（伪娘），风格偏向「${profile.style}」。`
    : `${profile.name}，${profile.age}岁，成年${profile.gender}性角色，风格偏向「${profile.style}」。`;

  return {
    id: `match_card_${profile.id}`,
    name: profile.name,
    avatar: avatarDataUrl || (profile.gender === '男' ? '🧑' : '👩'),
    tag: `AI匹配·${profile.style}`,
    tags: ['AI匹配', profile.style, profile.presentation ?? profile.gender],
    description: `${identityLine}\n说话习惯：${profile.voice}${noteBlock}${memoryBlock}`,
    personality: `${profile.style}；${profile.voice}`,
    scenario: `从 AI 匹配结识，初遇场景为「${profile.scene}」。`,
    firstMessage: profile.opener,
    mesExamples: `<START>\n{{char}}: ${profile.sampleReplies[0]}\n<START>\n{{char}}: ${profile.sampleReplies[1]}`,
    hardwareEnchanted: Boolean(room.settings?.hardwareEnabled),
    source: 'ai_generated',
    creator: 'AI 匹配转存',
    lastChattedAt: Date.now(),
  };
};

export const exportMatchRoomToTavern = async (
  profile: MatchProfile,
  room: MatchRoom,
  avatarDataUrl?: string,
): Promise<{ card: TavernCharacterCard; saved: boolean }> => {
  const { TavernStore } = await import('../tavern/tavernData');
  const store = TavernStore.getInstance();
  const card = buildTavernCardFromMatchProfile(profile, room, avatarDataUrl);
  const cardSaved = await store.addCardAsync(card);
  if (!cardSaved) {
    throw new Error('角色卡保存失败，可能是本地存储空间不足');
  }
  const tavernMessages = room.messages
    .filter(m => m.content.trim() || m.imageKind)
    .map(m => ({
      id: `match_mig_${m.id}`,
      role: m.role,
      content: m.content || (m.imageKind === 'generated' ? '[AI 生成图片]' : '[图片]'),
      timestamp: m.timestamp,
      ...(m.toolCalls ? { toolCalls: m.toolCalls } : {}),
    }));
  if (tavernMessages.length > 0) {
    await store.saveSessionAsync(card.id, tavernMessages);
  }
  store.setActiveCard(card.id);
  return { card, saved: cardSaved };
};

export const formatMatchTranscriptExport = (profile: MatchProfile, room: MatchRoom): string => {
  const header = [
    `与 ${profile.name}（${profile.presentation ?? profile.gender} · ${profile.age}岁 · ${profile.style}）的聊天记录`,
    `场景：${profile.scene}`,
    `导出时间：${new Date().toLocaleString('zh-CN')}`,
    '----------------------------------------',
  ];
  const body = room.messages.map(message => {
    const time = new Date(message.timestamp).toLocaleString('zh-CN', { hour12: false });
    const sender = message.role === 'user' ? '我' : profile.name;
    const media = message.imageKind === 'generated'
      ? '[AI 生成图片]'
      : message.imageKind === 'upload'
        ? '[上传图片]'
        : '';
    const line = [media, message.content].filter(Boolean).join(' ');
    return `[${time}] ${sender}：${line}`;
  });
  return [...header, ...body].join('\n');
};
