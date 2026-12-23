import {normalizeMatchCompletedQuizzes,normalizeMatchQuizMeta,type MatchQuizMeta,type MatchQuizThemeId} from './matchQuizData';
import {normalizeMatchQuestReceipts} from './matchQuestState';
import {normalizeMatchAltOpeners} from './matchOpeners';
import {normalizeMatchBookmark} from './matchBookmarks';
import {normalizeMatchRecap,type MatchRecap} from './matchRecapModel';
import {canTranslateMatchMessage,normalizeMatchTranslation,normalizeMatchVoiceRate,normalizeMatchVoicePitch} from './matchPresentation';
import {normalizeMatchSecrets,type MatchSecretEntry} from './matchSecrets';
import {getMatchDateScript,normalizeMatchDate,stepMatchDate,type MatchDateState,type MatchDateAction} from './matchDates';
import {MATCH_GIFTS,MATCH_FATE_NAMES,normalizeMatchFate,normalizeMatchPromises,MAX_MATCH_PROMISES,type MatchPromise,type MatchPromiseAction,type MatchFate,normalizeMatchGift,normalizeMatchCallMeta,normalizeMatchMood,normalizeMatchRemark,normalizeMatchRoomTag,type MatchGift,type MatchCallMeta,type MatchRoomTag,type MatchMood} from './matchSocial';
export {inferMatchMood,estimateMatchVoiceSeconds} from './matchSocial';
import {buildReplyLengthNudge,normalizeReplyLengthTarget,type TavernReplyLengthTarget} from '../tavern/tavernReplyLength';
import type { ChatMessage, LLMConfig, ToolActionLog } from '../../types';
import type { LlmGenerationOptions } from '../ai/llmClient';
import { isLocalApiBaseUrl, isPrivateNetworkHost, parseLocalNetworkApiBaseUrl } from '../apiBaseUrl';
import { deleteTavernKvBlob, loadTavernKvBlob, saveTavernKvBlob } from '../tavern/tavernChatRepository';
import {
  loadTavernConnectionProfiles,
  type TavernConnectionProfile,
} from '../tavern/tavernConnectionProfiles';
import {
  resolveActiveTavernJailbreakPreset,
  type TavernJailbreakConfig,
  type TavernJailbreakTrigger,
} from '../tavern/tavernJailbreak';
import { stripThinkingArtifacts } from '../tavern/tavernTextSanitizer';
import { isAiDeviceTimeAllowed } from '../tavern/tavernGeneration';
import { readLargeTavernValueAsync, writeLargeTavernValueAsync } from '../tavern/tavernLargeStorage';
import type { TavernCharacterCard } from '../tavern/tavernTypes';
import {
  findMatchProfile,
  MATCH_STYLES,
  matchesMatchGroup,
  matchesMatchDiscoveryQuery,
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
    && matchesMatchDiscoveryQuery(profile, filters.nickname));
};

export const MAX_MATCH_MESSAGES = 600;
export const MAX_MATCH_USER_INPUT_LENGTH = 2000;
export const MATCH_HISTORY_LIMITS = [16, 24, 40, 60] as const;
export type MatchHistoryLimit = typeof MATCH_HISTORY_LIMITS[number];
const MAX_STORED_REPLY_LENGTH = 6000;
export const MAX_ROOM_MEMORIES = 30;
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
  historyMessages: MatchHistoryLimit;
  fontSize: 'small' | 'normal' | 'large';
  preferFavorites: boolean;
  replyLength?: TavernReplyLengthTarget;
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
  historyMessages: 24,
  fontSize: 'normal',
  preferFavorites: false,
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
    historyMessages: MATCH_HISTORY_LIMITS.find(n => n === raw.historyMessages) ?? 24,
    fontSize: raw.fontSize === 'small' || raw.fontSize === 'large' ? raw.fontSize : 'normal',
    preferFavorites: raw.preferFavorites === true,
    ...(raw.replyLength !== undefined ? {replyLength:normalizeReplyLengthTarget(raw.replyLength)} : {}),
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


const matchImageCache = new Map<string, string>();
const pendingMatchImages = new Map<string, Promise<string | null>>();
const deletingMatchImages = new Set<string>();
const cacheMatchImage = (id: string, value: string) => {
  matchImageCache.delete(id);
  matchImageCache.set(id, value);
  if (matchImageCache.size > 30) matchImageCache.delete(matchImageCache.keys().next().value!);
};

// Keep bulk image data out of the transcript.
export const saveMatchImage = async (id: string, data: string): Promise<boolean> => {
  if (!validImageMessageId(id) || !normalizeMatchImage(data)) return false;
  const key = MATCH_IMAGE_PREFIX + id;
  // Browser/Android clients must not consume localStorage quota for image bytes.
  if(typeof indexedDB==='undefined'&&typeof window!=='undefined')return false;
  const saved = typeof indexedDB !== 'undefined' ? await saveTavernKvBlob(key, data) : (() => {
    try { localStorage.setItem(key, data); return true; } catch { return false; }
  })();
  if (saved && !deletingMatchImages.has(id)) { pendingMatchImages.delete(id); cacheMatchImage(id, data); }
  return saved;
};

export const loadMatchImage = async (id: string): Promise<string | null> => {
  if (!validImageMessageId(id) || deletingMatchImages.has(id)) return null;
  const cached = matchImageCache.get(id);
  if (cached) { cacheMatchImage(id, cached); return cached; }
  const pending = pendingMatchImages.get(id);
  if (pending) return pending;
  const key = MATCH_IMAGE_PREFIX + id;
  const task = Promise.resolve().then(async () => {
    try {
      const record = typeof indexedDB !== 'undefined' ? await loadTavernKvBlob(key) : null;
      const value = normalizeMatchImage(record?.value ?? localStorage.getItem(key));
      if (pendingMatchImages.get(id) !== task) return null;
      if (value) cacheMatchImage(id, value);
      return value;
    } catch { return null; }
    finally { if (pendingMatchImages.get(id) === task) pendingMatchImages.delete(id); }
  });
  pendingMatchImages.set(id, task);
  return task;
};

export const removeMatchImage = async (id: string): Promise<void> => {
  if (!validImageMessageId(id)) return;
  if (deletingMatchImages.has(id)) return;
  deletingMatchImages.add(id);
  matchImageCache.delete(id);
  pendingMatchImages.delete(id);
  const key = MATCH_IMAGE_PREFIX + id;
  try {
    try { localStorage.removeItem(key); } catch {}
    if (typeof indexedDB !== 'undefined') await deleteTavernKvBlob(key);
  } finally { deletingMatchImages.delete(id); }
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
  } catch (error) {
    if (signal.aborted) throw new DOMException('已取消生图', 'AbortError');
    throw new Error('图片未生成：' + describeMatchError(error, [image.apiKey || '', config.apiKey || '']));
  }
  let blob: Blob;
  try { blob = await fetchMatchGeneratedImage(result, signal); }
  catch (error) {
    if (signal.aborted) throw new DOMException('已取消生图', 'AbortError');
    throw new Error('图片已生成，但无法保存：' + describeMatchError(error, [image.apiKey || '', config.apiKey || '']));
  }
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
  quotedText?: string;
  starred?: boolean;
  voiceMode?:true;
  gift?:MatchGift;
  fateMeta?:MatchFate;
  innerThought?:string;
  translation?:string;
  bookmark?:string;
  bookmarkOnly?:true;
  quizMeta?:MatchQuizMeta;
  callMeta?:MatchCallMeta;
  reaction?: MatchReaction;
  replyGroupId?: string;
  swipeToolCalls?: (ToolActionLog[] | null)[];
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
  remarkName?:string;
  tag?:MatchRoomTag;
  moodOverride?:MatchMood;
  userProfile?: string;
  customSceneNote?: string;
  narrativeStyle?: MatchRoomNarrativeOverride;
  jailbreakMode?: MatchRoomJailbreakOverride;
  hardwareEnabled?: boolean;
  connectionProfileId?: string;
  voiceId?: string;
  voiceRate?:number;
  voicePitch?:number;
  defaultVoiceReply?:boolean;
  splitMultiBubbles?: MatchRoomBubbleSplitOverride;
  wallpaperPreset?: MatchWallpaper;
  wallpaperDim?: number;
  wallpaperImageId?: string;
  ambientSound?: MatchAmbientSound;
  ambientVolume?: number;
  replyLength?: TavernReplyLengthTarget;
  bubbleTheme?: MatchBubbleTheme;
}

export interface MatchRoom {
  profileId: string;
  messages: MatchMessage[];
  hasStarted?:true;
  dailyQuestRewards?:string[];
  completedQuizIds?:readonly MatchQuizThemeId[];
  pinned: boolean;
  memories?: MatchRoomMemoryItem[];
  lastSummarizedCount?: number;
  textMessageCount?: number;
  summarizeRetryAt?: number;
  unread?: boolean;
  settings?: MatchRoomSettings;
  draft?: string;
  affinity?: number;
  milestones?: MatchMilestone[];
  callCount?: number;
  callTotalSec?: number;
  promises?:MatchPromise[];
  secrets?:MatchSecretEntry[];
  activeDate?:MatchDateState;
  dateRecap?:string;
  recap?:MatchRecap;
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
  extra?: Partial<Pick<MatchMessage, 'aiImageContext' | 'toolCalls' | 'swipes' | 'swipeIndex' | 'quotedText' | 'replyGroupId' | 'voiceMode' | 'gift' | 'callMeta' | 'fateMeta'>>,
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
    ...normalizeMatchMessageMeta({role,imageKind:validKind,voiceMode:extra?.voiceMode,gift:extra?.gift,callMeta:extra?.callMeta,fateMeta:extra?.fateMeta}),
    ...(validKind ? { imageKind: validKind } : {}),
    ...(aiImageContext ? { aiImageContext } : {}),
    ...(toolCalls ? { toolCalls } : {}),
    ...(role === 'assistant' && extra?.replyGroupId ? { replyGroupId: extra.replyGroupId } : {}),
    ...(role === 'user' && extra?.quotedText ? { quotedText: extra.quotedText.slice(0, 240) } : {}),
  };
};


export const matchTextIncludes = (value: string, query: string): boolean =>
  value.toLowerCase().includes(query.trim().toLowerCase());

const isMatchSummaryText = (m: MatchMessage): boolean => !m.callMeta && !m.bookmarkOnly && m.imageKind !== 'generated' && Boolean(m.content.trim());
export const formatMatchPromptMessage = (message: MatchMessage, isLatest: boolean): string => {
  const fate=normalizeMatchFate(message.fateMeta);
  const body = fate ? "【已确定的本轮道具结果，请尊重结果接戏】"+MATCH_FATE_NAMES[fate.kind]+"："+fate.result+(fate.prompt?"；规则或赌注："+fate.prompt:"") : message.content || (message.imageKind === 'upload' ? (isLatest ? '看看这张图。' : '（之前发过一张图片）') : '');
  return message.quotedText ? '【引用】' + message.quotedText + '\n' + body : body;
};

export const matchTextCount = (room: MatchRoom): number =>
  room.textMessageCount ?? room.messages.filter(isMatchSummaryText).length;

export const matchSummaryDueAt = (room: MatchRoom): number =>
  Math.max(22, room.summarizeRetryAt ?? ((room.lastSummarizedCount ?? 0) + 20));

export const mergeMatchMemories = (
  memories: readonly MatchRoomMemoryItem[], facts: readonly string[], now = Date.now(),
): { memories: MatchRoomMemoryItem[]; added: number } => {
  const seen = new Set(memories.map(item => item.text));
  const added = facts.flatMap((fact, index): MatchRoomMemoryItem[] => {
    const text = fact.trim().slice(0, 300);
    if (!text || seen.has(text)) return [];
    seen.add(text);
    return [{ id: 'mem_auto_' + now + '_' + index, text, source: 'auto', createdAt: now }];
  });
  const manual = memories.filter(item => item.source === 'manual');
  const spare = Math.max(0, MAX_ROOM_MEMORIES - manual.length);
  const auto = [...memories.filter(item => item.source === 'auto'), ...added].sort((a, b) => a.createdAt - b.createdAt);
  const selected = spare ? auto.slice(-spare) : [];
  return { memories: [...manual, ...selected], added: selected.filter(item => added.includes(item)).length };
};

export const applyMatchMemorySummary = (room: MatchRoom, count: number, facts: readonly string[] | null) => {
  if (facts === null) return { room: { ...room, summarizeRetryAt: count + 6 }, added: 0 };
  const result = mergeMatchMemories(room.memories ?? [], facts);
  return { room: { ...room, memories: result.memories, lastSummarizedCount: count, summarizeRetryAt: undefined }, added: result.added };
};

export const mergeMatchAssistantBubbles = (messages: readonly ChatMessage[]): ChatMessage[] => {
  const out: ChatMessage[] = [];
  for (const message of messages) {
    const previous = out.at(-1);
    if (previous?.role === 'assistant' && message.role === 'assistant' && !previous.images?.length && !message.images?.length) {
      out[out.length - 1] = { ...message, content: [previous.content, message.content].filter(Boolean).join('\n\n') };
    } else out.push(message);
  }
  return out;
};

export const buildMatchRelationshipContext = (room: MatchRoom): string =>
  '【相处阶段：' + getMatchAffinityStage(room.affinity).label + '】按已有经历和对方反馈自然推进，不因阶段跳过相互了解；具体场景以剧情备注为准。';

export const buildMatchAuxiliaryContext = (profile: MatchProfile, room: MatchRoom, limit: number): string => {
  const recent = room.messages.filter(m => !m.bookmarkOnly && !m.callMeta && (m.imageKind === 'generated' ? Boolean(m.aiImageContext) : Boolean(m.content.trim())))
    .slice(-limit).map(m => (m.role === 'user' ? '对方' : profile.name) + '：' + m.content.slice(0, 180)
      + (m.imageKind === 'generated' && m.aiImageContext ? '（自己发过的照片：' + m.aiImageContext.slice(0, 160) + '）' : ''));
  return [buildMatchRelationshipContext(room),
    room.settings?.customSceneNote && '【剧情备注】' + room.settings.customSceneNote,
    room.memories?.length ? '【长期记忆】\n' + room.memories.slice(-8).map(m => '- ' + m.text).join('\n') : '',
    ...recent,
  ].filter(Boolean).join('\n');
};

export const appendMatchMessage = (room: MatchRoom, message: MatchMessage): MatchRoom => trackMatchMilestones(room, {
  ...room,
  ...(message.role==='user'?{hasStarted:true as const}:{}),
  messages: [...room.messages, message].slice(-MAX_MATCH_MESSAGES),
  textMessageCount: matchTextCount(room) + Number(isMatchSummaryText(message)),
}, message.timestamp);

export const createMatchRoom = (profile: MatchProfile): MatchRoom => ({
  milestones: [{kind:"first", at:Date.now()}],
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
  const target = room.messages.find(message => message.id === messageId);
  if (!target || target.bookmarkOnly || target.quizMeta || target.gift || target.fateMeta || target.callMeta) return room;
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
        return { ...message, content: bounded, innerThought:undefined, translation:undefined, swipes: nextSwipes, swipeIndex: idx };
      }
      return { ...message, content: bounded, innerThought:undefined, translation:undefined };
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
  if (remaining.length === room.messages.length) return { room, removedImageIds };
  const nextMessages = remaining.length > 0 ? remaining : [makeMatchMessage('assistant', profile.opener)];
  const removedText = room.messages.filter(item => item.id === messageId && isMatchSummaryText(item)).length;
  const count = remaining.length ? Math.max(remaining.filter(isMatchSummaryText).length, matchTextCount(room) - removedText) : nextMessages.length;
  const lastSummarized = room.lastSummarizedCount ?? 0;
  const resetSummary = count < lastSummarized || removedText > 0;
  return {
    room: {
      ...room, messages: nextMessages,
      textMessageCount: count,
      lastSummarizedCount: Math.min(lastSummarized, count),
      summarizeRetryAt: resetSummary ? undefined : room.summarizeRetryAt,
    },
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
    ? Math.min(room.lastSummarizedCount, kept.filter(isMatchSummaryText).length)
    : undefined;
  return {
    room: {
      ...room,
      messages: kept,
      textMessageCount: kept.filter(isMatchSummaryText).length,
      summarizeRetryAt: undefined,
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
  const wallpaper=room.settings?.wallpaperImageId;
  if(!keepMemories&&wallpaper&&!removedImageIds.includes(wallpaper))removedImageIds.push(wallpaper);
  return {
    room: {
      ...room,
      messages: [makeMatchMessage('assistant', profile.opener)],
      hasStarted:undefined,
      memories: keepMemories ? room.memories : [],
      lastSummarizedCount: 0,
      textMessageCount: undefined,
      summarizeRetryAt: undefined,
      unread: false,
      draft: '',
      affinity: 10,
      callCount: keepMemories ? room.callCount : undefined,
      callTotalSec: keepMemories ? room.callTotalSec : undefined,
      promises: keepMemories ? room.promises : [],
      secrets: keepMemories ? room.secrets : [],
      dateRecap: keepMemories ? room.dateRecap : undefined,
      recap:keepMemories?room.recap:undefined,
      activeDate:undefined,
      milestones: keepMemories ? room.milestones : [{kind:'first',at:Date.now()}],
      settings: keepMemories ? room.settings : normalizeRoomSettings({...room.settings,wallpaperImageId:undefined,wallpaperPreset:room.settings?.wallpaperPreset==='custom'?'default':room.settings?.wallpaperPreset}),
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
      const priorIndex = Math.min(existing.length - 1, Math.max(0, message.swipeIndex ?? existing.length - 1));
      const priorLogs = existing.map((_, index) => message.swipeToolCalls?.[index]
        ?? (!message.swipeToolCalls && index === priorIndex ? normalizeToolLogs(message.toolCalls) : undefined) ?? null);
      const nextLogs = normalizeToolLogs(toolCalls);
      const nextSwipes = [...existing, bounded].slice(-MAX_SWIPES_PER_MESSAGE);
      const swipeToolCalls = [...priorLogs, nextLogs ?? null].slice(-MAX_SWIPES_PER_MESSAGE);
      return {
        ...message,
        content: bounded,
        innerThought:undefined, translation:undefined,
        swipes: nextSwipes,
        swipeIndex: nextSwipes.length - 1,
        timestamp: Date.now(),
        swipeToolCalls,
        toolCalls: nextLogs,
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
      innerThought:nextIdx===current?message.innerThought:undefined,
      translation:nextIdx===current?message.translation:undefined,
      content: message.swipes[nextIdx],
      swipeToolCalls: message.swipes.map((_, index) => message.swipeToolCalls?.[index]
        ?? (!message.swipeToolCalls && index === current ? normalizeToolLogs(message.toolCalls) : undefined) ?? null),
      toolCalls: message.swipeToolCalls?.[nextIdx] ?? (nextIdx === current ? message.toolCalls : undefined),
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
  const ordered = value.filter(v => v?.source === 'manual').concat(value.filter(v => v?.source !== 'manual'));
  for (const item of ordered) {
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

export const normalizeRoomSettings = (value: unknown): MatchRoomSettings | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Partial<MatchRoomSettings>;
  const settings: MatchRoomSettings = {};
  if(typeof raw.defaultVoiceReply==="boolean")settings.defaultVoiceReply=raw.defaultVoiceReply;
  const remark=normalizeMatchRemark(raw.remarkName);if(remark)settings.remarkName=remark;
  const tag=normalizeMatchRoomTag(raw.tag);if(tag)settings.tag=tag;
  const mood=normalizeMatchMood(raw.moodOverride);if(mood)settings.moodOverride=mood;
  if(raw.ambientSound && MATCH_AMBIENT_SOUNDS.includes(raw.ambientSound))settings.ambientSound=raw.ambientSound;
  if(typeof raw.ambientVolume==="number"&&Number.isFinite(raw.ambientVolume))settings.ambientVolume=Math.max(0,Math.min(1,raw.ambientVolume));
  if(raw.replyLength!==undefined)settings.replyLength=normalizeReplyLengthTarget(raw.replyLength);
  if(raw.bubbleTheme && MATCH_BUBBLE_THEMES.includes(raw.bubbleTheme))settings.bubbleTheme=raw.bubbleTheme;
  const preset = MATCH_WALLPAPERS.find(item => item === raw.wallpaperPreset);
  if (preset === "custom" && typeof raw.wallpaperImageId === "string" && raw.wallpaperImageId.startsWith('match_bg_') && validImageMessageId(raw.wallpaperImageId)) {
    settings.wallpaperPreset = preset; settings.wallpaperImageId = raw.wallpaperImageId;
  } else if (preset) settings.wallpaperPreset = preset === "custom" ? "default" : preset;
  if (typeof raw.wallpaperDim === "number" && Number.isFinite(raw.wallpaperDim)) settings.wallpaperDim = Math.max(.15, Math.min(.75, raw.wallpaperDim));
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
  const voiceRate=normalizeMatchVoiceRate(raw.voiceRate),voicePitch=normalizeMatchVoicePitch(raw.voicePitch);
  if(voiceRate!==undefined)settings.voiceRate=voiceRate;
  if(voicePitch!==undefined)settings.voicePitch=voicePitch;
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

export const parseMatchRooms = (raw: string | null, custom: readonly MatchProfile[] = []): MatchRooms => {
  const rooms: MatchRooms = {};
  try {
    const value = JSON.parse(raw || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return rooms;
    for (const [id, data] of Object.entries(value)) {
      const profile = findMatchProfile(id, custom);
      const room = data as Partial<MatchRoom> | null;
      if ((!profile && !/^custom_[a-z0-9_-]{1,64}$/i.test(id)) || !room || !Array.isArray(room.messages)) continue;
      const messages = room.messages.slice(-MAX_MATCH_MESSAGES).filter(message =>
        message && (message.role === 'assistant' || message.role === 'user') && typeof message.id === 'string'
        && typeof message.content === 'string' && typeof message.timestamp === 'number' && Number.isFinite(message.timestamp)
        && (message.bookmarkOnly!==true||Boolean(normalizeMatchBookmark(message.bookmark))),
      ).map(message => {
        if(message.bookmarkOnly===true){
          return {id:message.id,role:'assistant' as const,content:'',timestamp:message.timestamp,bookmark:normalizeMatchBookmark(message.bookmark),bookmarkOnly:true as const};
        }
        const validKind = validImageMessageId(message.id) ? matchImageKind(message.role, message.imageKind) : undefined;
        const slots = message.role === 'assistant' && Array.isArray(message.swipes)
          ? message.swipes.map((text, index) => ({ text, index })).filter(({text}) => typeof text === 'string' && Boolean(text.trim())).slice(-MAX_SWIPES_PER_MESSAGE)
          : [];
        const swipes = slots.map(({text}) => truncateMatchText(text, MAX_STORED_REPLY_LENGTH));
        const sourceIndex = Number.isInteger(message.swipeIndex) ? message.swipeIndex : (message.swipes?.length ?? 0) - 1;
        const slotIndex = slots.findIndex(slot => slot.index === sourceIndex);
        const swipeIndex = slots.length ? (slotIndex < 0 ? slots.length - 1 : slotIndex) : undefined;
        const aiImageContext = message.role === 'assistant' && validKind === 'generated' && typeof message.aiImageContext === 'string' && message.aiImageContext.trim()
          ? message.aiImageContext.trim().slice(0, 300)
          : undefined;
        const swipeToolCalls = slots.length && Array.isArray(message.swipeToolCalls)
          ? slots.map(({index}) => normalizeToolLogs(message.swipeToolCalls?.[index]) ?? null) : undefined;
        const toolCalls = message.role === 'assistant'
          ? (swipeToolCalls && swipeIndex !== undefined ? swipeToolCalls[swipeIndex] ?? undefined : normalizeToolLogs(message.toolCalls)) : undefined;
        const translation=canTranslateMatchMessage({...message,imageKind:validKind,toolCalls})?normalizeMatchTranslation(message.translation):undefined;
        return {
          id: message.id,
          ...(translation?{translation}:{}),
          ...(message.role==='user'&&!validKind&&message.quizMeta?{quizMeta:normalizeMatchQuizMeta(message.quizMeta)}:{}),
          ...(normalizeMatchBookmark(message.bookmark)?{bookmark:normalizeMatchBookmark(message.bookmark)}:{}),
          role: message.role,
          content: truncateMatchText(message.content, message.role === 'assistant' ? MAX_STORED_REPLY_LENGTH : MAX_MATCH_USER_INPUT_LENGTH),
          timestamp: message.timestamp,
          ...normalizeMatchMessageMeta({...message,imageKind:validKind}),
          ...(canMatchInnerThought({...message,imageKind:validKind,toolCalls})&&normalizeMatchInnerThought(message.innerThought)?{innerThought:normalizeMatchInnerThought(message.innerThought)}:{}),
          ...(message.starred === true ? {starred:true} : {}),
          ...(MATCH_REACTIONS.includes(message.reaction as MatchReaction) ? {reaction:message.reaction} : {}),
          ...(validKind ? { imageKind: validKind } : {}),
          ...(aiImageContext ? { aiImageContext } : {}),
          ...(swipes.length > 0 ? { swipes, swipeIndex, ...(swipeToolCalls ? { swipeToolCalls } : {}) } : {}),
          ...(toolCalls ? { toolCalls } : {}),
          ...(message.role === 'assistant' && typeof message.replyGroupId === 'string' && validImageMessageId(message.replyGroupId) ? { replyGroupId: message.replyGroupId } : {}),
          ...(message.role === 'user' && typeof message.quotedText === 'string' ? { quotedText: message.quotedText.slice(0, 240) } : {}),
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
        ...(room.completedQuizIds?{completedQuizIds:normalizeMatchCompletedQuizzes(room.completedQuizIds)}:{}),
        ...(Array.isArray(room.dailyQuestRewards)?{dailyQuestRewards:normalizeMatchQuestReceipts(room.dailyQuestRewards)}:{}),
        ...(room.hasStarted===true||messages.some(m=>m.role==='user')?{hasStarted:true as const}:{}),
        pinned: room.pinned === true,
        milestones: normalizeMatchMilestones(room.milestones),
        ...(Array.isArray(room.promises)?{promises:normalizeMatchPromises(room.promises)}:{}),
        ...(Array.isArray(room.secrets)?{secrets:normalizeMatchSecrets(room.secrets)}:{}),
        ...(room.recap?{recap:normalizeMatchRecap(room.recap)}:{}),
        ...(room.activeDate?{activeDate:normalizeMatchDate(room.activeDate)}:{}),
        ...(typeof room.dateRecap==="string"&&room.dateRecap.trim()?{dateRecap:room.dateRecap.trim().slice(0,300)}:{}),
        ...(Number.isSafeInteger(room.callCount)&&room.callCount!>=0?{callCount:room.callCount}:{}),
        ...(Number.isSafeInteger(room.callTotalSec)&&room.callTotalSec!>=0?{callTotalSec:room.callTotalSec}:{}),
        ...(memories ? { memories } : {}),
        ...(lastSummarizedCount !== undefined ? { lastSummarizedCount } : {}),
        ...(settings ? { settings } : {}),
        ...(draft ? { draft } : {}),
        ...(room.unread === true ? { unread: true } : {}),
        ...(Number.isSafeInteger(room.textMessageCount) && room.textMessageCount! >= 0 ? { textMessageCount: room.textMessageCount } : {}),
        ...(Number.isSafeInteger(room.summarizeRetryAt) && room.summarizeRetryAt! > 0 ? { summarizeRetryAt: room.summarizeRetryAt } : {}),
        ...(affinity !== undefined ? { affinity } : {}),
      };
    }
  } catch {}
  return rooms;
};

let writes: Promise<unknown> = Promise.resolve();

export const loadMatchRooms = async (): Promise<MatchRooms> => {
  await writes;
  const [raw,custom] = await Promise.all([readLargeTavernValueAsync(MATCH_ROOMS_KEY),loadMatchCustomProfilesForLookup()]);
  return parseMatchRooms(raw,custom);
};

export const saveMatchRooms = (rooms: MatchRooms): Promise<boolean> => {
  const serialized = JSON.stringify(rooms);
  const saved = writes.then(async () => (await writeLargeTavernValueAsync(MATCH_ROOMS_KEY, serialized)).persisted);
  writes = saved.catch(() => false);
  return saved;
};

const validMatchFavoriteIds = (value: unknown, custom: readonly MatchProfile[]): string[] => Array.isArray(value)
  ? [...new Set(value.filter((id): id is string => typeof id === 'string' && (Boolean(findMatchProfile(id, custom)) || /^custom_[a-z0-9_-]{1,64}$/i.test(id))))]
  : [];

let favoriteWrites: Promise<unknown> = Promise.resolve();

export const loadMatchFavorites = async (): Promise<string[]> => {
  await favoriteWrites;
  const raw = await readLargeTavernValueAsync(MATCH_FAVORITES_KEY);
  if (!raw) return [];
  const custom = await loadMatchCustomProfilesForLookup();
  try { return validMatchFavoriteIds(JSON.parse(raw), custom); } catch { return []; }
};

export const saveMatchFavorites = (ids: readonly string[]): Promise<boolean> => {
  const snapshot = [...ids];
  const saved = favoriteWrites.then(async () => (await writeLargeTavernValueAsync(MATCH_FAVORITES_KEY, JSON.stringify(validMatchFavoriteIds(snapshot, await loadMatchCustomProfilesForLookup())))).persisted);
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
  weight?: (profile: MatchProfile) => number,
): MatchProfile[] => {
  const remaining = remainingMatchCandidates(profiles, seenIds);
  const known = new Set(knownIds);
  const pick = (pool: MatchProfile[], n: number) => weight
    ? pool.map(profile => ({ profile, order: -Math.log(Math.max(Number.MIN_VALUE, Math.random())) / Math.max(1, weight(profile)) }))
      .sort((a,b) => a.order - b.order).slice(0, n).map(item => item.profile)
    : pickMatchBatch(pool, [], n);
  const fresh = pick(remaining.filter(profile => !known.has(profile.id)), size);
  const deficit = size - fresh.length;
  return deficit > 0
    ? [...fresh, ...pick(remaining.filter(profile => known.has(profile.id)), deficit)]
    : fresh;
};

export const buildMatchPreference = (favorites: readonly string[], rooms: MatchRooms, customProfiles: readonly MatchProfile[] = []): ((profile: MatchProfile) => number) => {
  const styles = new Map<MatchStyle, number>();
  const groups = new Map<string, number>();
  const ids = new Set(favorites);
  for (const id of Object.keys(rooms)) if ((rooms[id].affinity ?? 0) >= 35) ids.add(id);
  for (const id of ids) {
    const profile = findMatchProfile(id, customProfiles);
    if (!profile) continue;
    const amount = (favorites.includes(id) ? 2 : 0) + (rooms[id]?.affinity ?? 0) / 40;
    const group = profile.presentation ?? profile.gender;
    styles.set(profile.style, (styles.get(profile.style) ?? 0) + amount);
    groups.set(group, (groups.get(group) ?? 0) + amount);
  }
  return profile => 1 + Math.min(8, (styles.get(profile.style) ?? 0) / 2 + (groups.get(profile.presentation ?? profile.gender) ?? 0) / 3);
};

export const isUntouchedMatchRoom = (room: MatchRoom, profile: MatchProfile, isFavorite: boolean): boolean =>
  !room.pinned && !isFavorite && !room.draft?.trim() && !room.memories?.length && !room.promises?.length && !room.secrets?.length && !room.activeDate && !room.dateRecap
    && room.messages.length === 1 && room.messages[0].role === 'assistant'
    && !room.settings && !room.recap && !room.callCount && !room.completedQuizIds?.length
    && !room.dailyQuestRewards?.length && (room.affinity ?? 10) === 10 && !room.hasStarted
    && !room.messages[0].imageKind && !room.messages[0].starred && !room.messages[0].bookmark && !room.messages[0].reaction
    && room.messages[0].content === profile.opener;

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
  Boolean(config.model?.trim() && config.baseUrl?.trim() && (config.apiKey?.trim() || isLocalApiBaseUrl(config.baseUrl) || parseLocalNetworkApiBaseUrl(config.baseUrl)));

export const describeMatchError = (error: unknown, secrets: readonly string[] = []): string => {
  let raw = error instanceof Error ? error.message : String(error || '');
  for (const secret of secrets) if (secret.trim()) raw = raw.split(secret.trim()).join('[已隐藏]');
  const trimmed = raw.replace(/https?:\/\/[^\s"'<>()]+/gi, '[地址已隐藏]')
    .replace(/\bbearer\s+[^\s"'&,}]+/gi, 'Bearer [已隐藏]')
    .replace(/((?:api[-_ ]?key|token|authorization)["']?\s*[=:]\s*["']?)[^\s"'&,}]+/gi, '$1[已隐藏]')
    .replace(/\b(?:sk|rk|pk)-[\w-]{8,}\b/gi, '[已隐藏]').trim();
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
    return '模型安全策略拦截了本次回复，请调整内容或检查通道设置。';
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
        ...(matched.thinkingBudget !== undefined ? { thinkingBudget: matched.thinkingBudget } : {}),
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
        isConfigured: matched.provider !== 'dzmm' && hasMatchModel(llmConfig),
      };
    }
    return { llmConfig: { ...baseConfig, model: '', apiKey: '' }, generationOptions: {}, modelLabel: '连接方案不存在', isConfigured: false };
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
          ...(tavernModel.thinkingBudget !== undefined ? { thinkingBudget: tavernModel.thinkingBudget } : {}),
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
          isConfigured: tavernModel.provider !== 'dzmm' && hasMatchModel(llmConfig),
        };
      }
    } catch {
      return { llmConfig: { ...baseConfig, model: '', apiKey: '' }, generationOptions: {}, modelLabel: '酒馆通道暂不可读', isConfigured: false };
    }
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

export const buildMatchMacroPrivacy = () => ({ allowDeviceTime: isAiDeviceTimeAllowed() });

export interface MatchReplyOptions {
  globalSettings?: MatchGlobalSettings;
  trigger?: Exclude<TavernJailbreakTrigger, 'group'>;
  onStream?: (partialText: string) => void;
  jailbreakConfig?: TavernJailbreakConfig;
  emergencyLocked?: boolean;
  getEmergencyLocked?: () => boolean;
  tavernPlayerContext?: string;
  connectionProfiles?: readonly TavernConnectionProfile[];
  overrideMessages?: readonly MatchMessage[];
  directorNote?: string;
  requireConfiguredModel?: boolean;
}

export interface MatchReplyResult {
  reply: string;
  toolCalls: ToolActionLog[];
  usedJailbreakPreset?: string;
  usedModel?: string;
}

export const buildMatchSystemParts = (
  profile: MatchProfile,
  thread: MatchRoom,
  globalSettings: MatchGlobalSettings,
  tavernPlayerContext: string,
  hasLatestUpload: boolean,
  trigger: Exclude<TavernJailbreakTrigger, 'group'>,
  directorNote?: string,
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
  const mergedUserProfile = roomSettings?.userProfile?.trim() || globalSettings.userProfile.trim();
  if (mergedUserProfile) {
    playerParts.push(`关于对方：${mergedUserProfile}`);
  }
  if (tavernPlayerContext.trim()) {
    playerParts.push(tavernPlayerContext.trim());
  }
  const playerProfileSlot = playerParts.join('\n');

  const memoryParts: string[] = [buildMatchRelationshipContext(thread)];
  const unlocked=normalizeMatchSecrets(thread.secrets);
  if(unlocked.length)memoryParts.push("【TA 曾向你敞开的秘密】\n"+unlocked.map(item=>"- "+item.text).join("\n"));
  const date=normalizeMatchDate(thread.activeDate),scene=date&&getMatchDateScript(date.scriptId)?.acts[date.act-1].scene;
  if(scene)memoryParts.push("【互动约会临时场景】"+scene);
  if(thread.dateRecap)memoryParts.push("【近期约会回忆】"+thread.dateRecap);
  const activePromises=normalizeMatchPromises(thread.promises).filter(item=>!item.done).sort((a,b)=>b.createdAt-a.createdAt).slice(0,3);
  if(activePromises.length)memoryParts.push("【你们尚未兑现的小约定】\n"+activePromises.map(item=>"- "+item.title.replace(/[\r\n]+/g," ")).join("\n"));
  const tempo=buildReplyLengthNudge(roomSettings?.replyLength??globalSettings.replyLength);
  if(tempo)memoryParts.push(tempo);
  const direction=normalizeMatchDirector(directorNote);
  if(direction)memoryParts.push('【仅本轮表演指导；不复述，不改变安全边界】'+direction);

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

export interface MatchSelfieSpec {
  imagePrompt: string;
  caption: string;
  aiImageContext: string;
}

export const generateMatchReplyRich: typeof import('./matchGeneration').generateMatchReplyRich = (...args) =>
  import('./matchGeneration').then(runtime => runtime.generateMatchReplyRich(...args));

export const generateMatchReply: typeof import('./matchGeneration').generateMatchReply = (...args) =>
  import('./matchGeneration').then(runtime => runtime.generateMatchReply(...args));

export const generateMatchReplySuggestions: typeof import('./matchGeneration').generateMatchReplySuggestions = (...args) =>
  import('./matchGeneration').then(runtime => runtime.generateMatchReplySuggestions(...args));

export const summarizeMatchRoomMemory: typeof import('./matchGeneration').summarizeMatchRoomMemory = (...args) =>
  import('./matchGeneration').then(runtime => runtime.summarizeMatchRoomMemory(...args));

export const generateMatchSelfieSpec: typeof import('./matchGeneration').generateMatchSelfieSpec = (...args) =>
  import('./matchGeneration').then(runtime => runtime.generateMatchSelfieSpec(...args));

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
    .filter(m => !m.bookmarkOnly && !m.callMeta && (m.imageKind !== 'generated' || !!m.aiImageContext) && (m.content.trim() || m.imageKind))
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


export const MATCH_REACTIONS = ['❤️','😂','😳','🔥','🥺','👍'] as const;
export type MatchReaction = typeof MATCH_REACTIONS[number];
export const MATCH_WALLPAPERS = ['default','rose','midnight','rainy','sunset','custom'] as const;
export type MatchWallpaper = typeof MATCH_WALLPAPERS[number];
export const MATCH_MILESTONE_NAMES = {
  quiz:'完成默契测试',
  first:'初次相遇', stage18:'渐入佳境', stage35:'升温暧昧', stage60:'心意相通', stage85:'深度羁绊',
  selfie:'收到第一张照片', gift:'第一次互赠心意', call:'首次语音连麦', promise:'兑现第一个约定', date:'完成第一次互动约会', text50:'聊满 50 句', text100:'聊满 100 句',
} as const;
type MilestoneKind = keyof typeof MATCH_MILESTONE_NAMES;
export interface MatchMilestone {kind: MilestoneKind; at:number}
export function normalizeMatchMilestones(value: unknown): MatchMilestone[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>(), items: MatchMilestone[] = [];
  for (const item of value) {
    if (!item || !Object.prototype.hasOwnProperty.call(MATCH_MILESTONE_NAMES, item.kind) || seen.has(item.kind) ||
        !Number.isFinite(item.at) || item.at < 0 || item.at > 8.64e15) continue;
    seen.add(item.kind);
    items.push({kind:item.kind,at:item.at});
    if (items.length === 24) break;
  }
  return items;
}
export function trackMatchMilestones(previous: MatchRoom, next: MatchRoom, at = Date.now(), event?: 'call'|'gift'|'promise'|'date'|'quiz'): MatchRoom {
  const items = normalizeMatchMilestones(next.milestones);
  const add = (kind: MilestoneKind, date = at) => { if (items.length < 24 && !items.some(item => item.kind === kind)) items.push({kind, at:date}); };
  add('first',next.messages[0]?.timestamp ?? at);
  for (const [n, kind] of [[18,'stage18'],[35,'stage35'],[60,'stage60'],[85,'stage85']] as const) {
    if ((previous.affinity ?? 10) < n && (next.affinity ?? 10) >= n) add(kind);
  }
  if (next.messages.at(-1)?.aiImageContext) add('selfie');
  if(next.messages.at(-1)?.gift)add('gift');
  if (matchTextCount(next) >= 50) add('text50');
  if (matchTextCount(next) >= 100) add('text100');
  if (event) add(event);
  return {...next,milestones:items};
}
export function matchReactionContext(messages: readonly MatchMessage[]): string {
  const reply = [...messages].reverse().find(message => !message.bookmarkOnly && message.role === 'assistant' && (!message.imageKind || !!message.aiImageContext));
  return reply?.reaction && MATCH_REACTIONS.includes(reply.reaction) ? '[用户刚对你的上一条消息点了 ' + reply.reaction + ' 回应]' : '';
}
export const MATCH_CUSTOM_PROFILES_KEY = 'ycy_match_custom_profiles_v1';
export const MAX_MATCH_CUSTOM_PROFILES = 30;
export const MATCH_CUSTOM_COLORS = ['#8b5874','#52689c','#207969','#975c37','#644ba0','#ad4656'] as const;
export const newMatchCustomId = () => 'custom_' + (globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,10)));
const matchStyleSamples: Record<MatchProfile['style'], MatchProfile['sampleReplies']> = {
  '强势':['直接说吧。','我先说我的想法，也想听听你怎么选。'],
  '试探':['你猜呢？','我本来想绕个弯，不过你好像一眼就看穿了。'],
  '有点坏':['你先别笑。','这话我可记下了，改天也拿来逗你一下。'],
  '直球':['我想听。','我不想猜来猜去，你愿意的话就告诉我。'],
  '慢热':['嗯，我在。','我打了又删，还是想慢慢听你说完。'],
  '想被调教':['可以慢一点吗？','我有点紧张，但还是想听听你怎么想。'],
};
export const normalizeMatchSampleReplies = (value:unknown, style:MatchProfile['style']):MatchProfile['sampleReplies']=>{
  const fallback=matchStyleSamples[MATCH_STYLES.find(item=>item===style)??'慢热'];
  const entries=Array.isArray(value)?value.slice(0,2):[];
  const clean=(i:number)=>typeof entries[i]==='string'&&entries[i].trim()?entries[i].trim().slice(0,240):fallback[i];
  return [clean(0),clean(1)];
};
const safeMatchColor=(value:unknown)=>typeof value==='string' && (/^#[\da-f]{6}$/i.test(value) || /^hsl\(\s*\d{1,3}(?:\.\d+)?(?:\s*,\s*|\s+)\d{1,3}(?:\.\d+)?%(?:\s*,\s*|\s+)\d{1,3}(?:\.\d+)?%\s*\)$/i.test(value))?value:MATCH_CUSTOM_COLORS[0];

export function normalizeMatchCustomProfile(value: unknown): MatchProfile | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<MatchProfile>;
  if (typeof item.id !== 'string' || !/^custom_[a-z0-9_-]{1,64}$/i.test(item.id) || findMatchProfile(item.id)) return null;
  const clean = (v: unknown, n: number) => typeof v === 'string' ? Array.from(v.trim()).slice(0,n).join('') : '';
  const name = clean(item.name,24), opener = clean(item.opener,300);
  if (!name || !opener || (item.gender !== '男' && item.gender !== '女') || !Number.isInteger(item.age) || item.age! < 18 || item.age! > 120) return null;
  const avatar = item.avatarImageId;
  const altOpeners=normalizeMatchAltOpeners(item.altOpeners,opener);
  const atlasLimits={illustrated:16,photo:16,'men-roster':16,'women-reference':40,'chat-roster':102} as const;
  const [sheet,cell]=Array.isArray(item.avatar)?item.avatar:[undefined,undefined];
  const builtInAtlas=item.avatarAtlas===true&&typeof sheet==='string'&&Object.prototype.hasOwnProperty.call(atlasLimits,sheet)
    &&typeof cell==='number'&&Number.isInteger(cell)&&cell>=0&&cell<atlasLimits[sheet as keyof typeof atlasLimits]
    ?[sheet,cell] as MatchProfile['avatar']:undefined;
  return {id:item.id,isCustom:true,name,opener,gender:item.presentation==='伪娘'?'女':item.gender,age:item.age!,
    ...(item.presentation === '伪娘' ? {presentation:'伪娘'} : {}),
    ...(typeof avatar === 'string' && avatar.startsWith('match_avatar_' + item.id + '_') && validImageMessageId(avatar) ? {avatarImageId:avatar} : {}),
    style:MATCH_STYLES.find(s => s === item.style) ?? '慢热', color:safeMatchColor(item.color), avatar:builtInAtlas??['illustrated',0],
    ...(builtInAtlas?{avatarAtlas:true as const}:{}),...(altOpeners.length?{altOpeners}:{}),
    scene:clean(item.scene,150) || '初次见面', voice:clean(item.voice,400) || '自然地用口语交流',
    sampleReplies:normalizeMatchSampleReplies(item.sampleReplies,item.style??'慢热')};
}
async function readMatchCustomProfiles(): Promise<MatchProfile[]> {
  const raw = await readLargeTavernValueAsync(MATCH_CUSTOM_PROFILES_KEY);
  if (!raw) return [];
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('自定义角色库格式异常');
  const result = new Map<string,MatchProfile>();
  for (const value of data) {
    const p = normalizeMatchCustomProfile(value);
    if (p && !result.has(p.id)) result.set(p.id,p);
    if (result.size === MAX_MATCH_CUSTOM_PROFILES) break;
  }
  return [...result.values()];
}
let customWrites: Promise<unknown> = Promise.resolve();
async function loadMatchCustomProfilesForLookup(): Promise<MatchProfile[]> {
  try {return await loadMatchCustomProfiles();} catch {return [];}
}
export async function loadMatchCustomProfiles(): Promise<MatchProfile[]> { await customWrites; return readMatchCustomProfiles(); }
export function changeMatchCustomProfile(id: string, value?: MatchProfile): Promise<MatchProfile[]> {
  const op = customWrites.then(async () => {
    const profiles = await readMatchCustomProfiles();
    const prior = profiles.find(p => p.id === id);
    const profile = value ? normalizeMatchCustomProfile(value) : null;
    if (value && (!profile || profile.id !== id)) throw new Error('请填写有效的角色资料');
    if (profile && !prior && profiles.length >= MAX_MATCH_CUSTOM_PROFILES) throw new Error('最多可保存 30 个自定义角色');
    const next = profile ? (prior ? profiles.map(p => p.id === id ? profile : p) : [...profiles,profile]) : profiles.filter(p => p.id !== id);
    if (!(await writeLargeTavernValueAsync(MATCH_CUSTOM_PROFILES_KEY, JSON.stringify(next))).persisted) throw new Error('自定义角色未能落盘');
    if (prior?.avatarImageId && prior.avatarImageId !== profile?.avatarImageId) await removeMatchImage(prior.avatarImageId).catch(() => undefined);
    return next;
  });
  customWrites = op.catch(() => undefined);
  return op;
}
export function matchLocalDay(now = new Date()): string { return [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-'); }
export function pickMatchDaily(profiles: readonly MatchProfile[], day: string, rotation = 0): MatchProfile | undefined {
  if (!profiles.length) return undefined;
  let seed = 2166136261;
  for (const char of day) seed = Math.imul(seed ^ char.charCodeAt(0),16777619);
  const sorted = [...profiles].sort((a,b) => a.id.localeCompare(b.id,'en'));
  return sorted[((seed >>> 0) + Math.max(0, Math.floor(rotation))) % sorted.length];
}
export const MATCH_REENGAGEMENT_TEXT = '（我们隔了一段时间再次联系，像平常聊天那样重新打个招呼。）';
export function pickMatchReengagement(rooms: MatchRooms, now = Date.now()): MatchRoom | undefined {
  return Object.values(rooms).filter(room => {
    const last = room.messages.at(-1);
    return !!last && now - last.timestamp >= 8*60*60*1000 && (room.pinned || (room.affinity ?? 10) >= 35);
  }).sort((a,b) => Number(b.pinned)-Number(a.pinned) || (b.affinity ?? 10)-(a.affinity ?? 10))[0];
}


export const MATCH_AMBIENT_SOUNDS = ['rain','sea','cafe','fireplace','night_forest','heartbeat'] as const;
export type MatchAmbientSound = typeof MATCH_AMBIENT_SOUNDS[number];
export const MATCH_BUBBLE_THEMES = ['default','rose','midnight','caramel','mist'] as const;
export type MatchBubbleTheme = typeof MATCH_BUBBLE_THEMES[number];

export function normalizeMatchDirector(note:unknown): string {
  return typeof note==='string'?Array.from(note.replace(/[\u0000-\u001f\u007f]+/g,' ').trim()).slice(0,160).join(''):'';
}
export function getMatchInteractionStats(room: MatchRoom) {
  const counts=new Map<MatchReaction,number>();
  let userChars=0,aiChars=0;
  for(const m of room.messages){
    const n=Array.from(m.content.trim()).length;
    if(m.role==='user')userChars+=n;else aiChars+=n;
    if(m.reaction)counts.set(m.reaction,(counts.get(m.reaction)??0)+1);
  }
  const favoriteReaction=[...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];
  return {messages:room.messages.length,userChars,aiChars,favoriteReaction,callCount:room.callCount??0,callTotalSec:room.callTotalSec??0};
}


export function formatMatchCallDuration(seconds:number) {
  const value=Number.isFinite(seconds)?Math.max(0,Math.floor(seconds)):0;
  return value>=60?Math.floor(value/60)+' 分 '+(value%60)+' 秒':value+' 秒';
}
export function matchKnownLocalDays(first:number|undefined, now = new Date()) {
  if(typeof first!=='number'||!Number.isFinite(first)||Math.abs(first)>8.64e15)return 1;
  const day=(d:Date)=>{const utc=new Date(0);utc.setUTCFullYear(d.getFullYear(),d.getMonth(),d.getDate());return utc.getTime()/86400000;};
  return Math.max(1,day(now)-day(new Date(first))+1)||1;
}


function normalizeMatchMessageMeta(message:Pick<MatchMessage,'role'|'imageKind'|'voiceMode'|'gift'|'callMeta'|'fateMeta'>):Partial<MatchMessage> {
 if(message.imageKind)return {};
 if(message.role==='user'){const gift=normalizeMatchGift(message.gift),fateMeta=normalizeMatchFate(message.fateMeta);return gift?{gift}:fateMeta?{fateMeta}:{};}
 const meta=normalizeMatchCallMeta(message.callMeta);
 return meta?{callMeta:meta}:message.voiceMode===true?{voiceMode:true}:{};
}
export function applyMatchGift(room:MatchRoom, giftValue:MatchGift) {
 const gift=normalizeMatchGift(giftValue);
 if(!gift)throw new Error('未知礼物');
 const info=MATCH_GIFTS.find(item=>item.id===gift.id)!;
 const message=makeMatchMessage('user', '送给你一份'+info.name+(gift.note?'。赠言：'+gift.note:''),undefined,{gift});
 return trackMatchMilestones(room,{...appendMatchMessage(room,message),affinity:Math.min(100,(room.affinity??10)+3),draft:room.draft},message.timestamp,'gift');
}


export function applyMatchPromiseAction(room:MatchRoom, action:MatchPromiseAction, at=Date.now()):MatchRoom {
 const current=normalizeMatchPromises(room.promises);
 if(action.kind==='edit'){
  const title=typeof action.title==='string'?Array.from(action.title.trim()).slice(0,120).join(''):'';
  if(!title)throw new Error('约定不能为空。');
  if(!current.some(item=>item.id===action.id))throw new Error('这条约定已不存在。');
  if(current.some(item=>item.id!==action.id&&item.title.normalize('NFKC').toLowerCase()===title.normalize('NFKC').toLowerCase()))throw new Error('已有同名约定。');
  return {...room,promises:current.map(item=>item.id===action.id?{...item,title}:item)};
 }
 if(action.kind==='remove')return {...room,promises:current.filter(item=>item.id!==action.id)};
 if(action.kind==='toggle'){
  const prior=current.find(item=>item.id===action.id);
  if(!prior)return room;
  const newReward=!prior.done&&prior.doneAt===undefined;
  const next={...room,promises:current.map(item=>item.id!==prior.id?item:{...item,done:!prior.done,doneAt:prior.doneAt??at}),
    ...(newReward?{affinity:Math.min(100,(room.affinity??10)+2)}:{})};
  return newReward?trackMatchMilestones(room,next,at,'promise'):next;
 }
 const adding=action.titles.slice(0,3).map((title,i)=>({id:globalThis.crypto?.randomUUID?.()??('pledge_'+at.toString(36)+'_'+i+'_'+Math.random().toString(36).slice(2,8)),title,done:false,createdAt:at}));
 if(current.length>=MAX_MATCH_PROMISES)throw new Error('房间已有 20 条约定，请先删去一条。');
 return {...room,promises:normalizeMatchPromises([...current,...adding])};
}
export function makeMatchFateMessage(value:MatchFate) {
 const fate=normalizeMatchFate(value);
 if(!fate)throw new Error('无效的道具结果。');
 return makeMatchMessage('user',MATCH_FATE_NAMES[fate.kind]+'：'+fate.result+(fate.prompt?' · '+fate.prompt:''),undefined,{fateMeta:fate});
}
export function searchAllMatchRooms(rooms:MatchRooms,profiles:readonly MatchProfile[],query:string,limit=30) {
 const normalize=(value:string)=>value.normalize('NFKC').toLowerCase();
 const tokens=normalize(query).trim().split(/\s+/).filter(Boolean).slice(0,12);
 if(!tokens.length||!Number.isFinite(limit)||limit<1)return [];
 const map=new Map(profiles.map(p=>[p.id,p]));
 const out:{profileId:string;messageId:string;profile:MatchProfile;displayName:string;excerpt:string;timestamp:number}[]=[];
 for(const room of Object.values(rooms)){
   const profile=map.get(room.profileId);if(!profile)continue;
   for(const item of room.messages){
     const norm=normalize(item.content);
     if(!tokens.every(token=>norm.includes(token)))continue;
     const offset=Math.max(0,Math.min(...tokens.map(t=>norm.indexOf(t)))-35),end=offset+200;
     out.push({profileId:profile.id,messageId:item.id,profile,displayName:room.settings?.remarkName||profile.name,
       excerpt:(offset?'…':'')+item.content.slice(offset,end)+(item.content.length>end?'…':''),timestamp:item.timestamp});
   }
 }
 return out.sort((a,b)=>b.timestamp-a.timestamp).slice(0,Math.min(100,Math.trunc(limit)));
}
export function summarizeMatchOverview(rooms:MatchRooms,profiles:readonly MatchProfile[]){
 const eligible=new Map(profiles.map(p=>[p.id,p]));
 let friends=0,messageCount=0,callTotalSec=0,fulfilled=0;
 let top:{profileId:string;name:string;affinity:number}|undefined;
 for(const room of Object.values(rooms)){
   const profile=eligible.get(room.profileId);if(!profile)continue;
   friends++;messageCount+=matchTextCount(room);callTotalSec+=room.callTotalSec??0;
   fulfilled+=normalizeMatchPromises(room.promises).filter(p=>p.done).length;
   const affinity=getMatchAffinityStage(room.affinity).score;
   if(!top||affinity>top.affinity)top={profileId:profile.id,name:room.settings?.remarkName||profile.name,affinity};
 }
 return {friends,messageCount,callTotalSec,fulfilled,top};
}


export function canMatchInnerThought(message:MatchMessage) {
 return message.role==='assistant'&&!message.imageKind&&!message.callMeta&&!message.toolCalls?.length&&!!message.content.trim();
}
export function normalizeMatchInnerThought(value:unknown):string|undefined{
 if(typeof value!=='string')return;
 const text=Array.from(value.replace(/[\u0000-\u001f\u007f]+/g,' ').trim()).slice(0,160).join('');
 return text||undefined;
}
export function applyMatchDateAction(room:MatchRoom,action:MatchDateAction,now=Date.now()){
 const transition=stepMatchDate(room.activeDate,action);
 let next:MatchRoom={...room,activeDate:transition.state};
 if(transition.complete&&transition.memory){
  const merged=mergeMatchMemories(room.memories??[],[transition.memory],now);
  next=trackMatchMilestones(room,{...next,memories:merged.memories,
    dateRecap:merged.memories.some(item=>item.text===transition.memory)?undefined:transition.memory,
    affinity:Math.min(100,(room.affinity??10)+4)},now,'date');
 }
 const before=normalizeMatchDate(room.activeDate);
 const actionText=transition.choice&&before&&transition.script
  ? '【互动约会：'+transition.script.title+'】'+transition.script.acts[before.act-1].scene+' 我选择：'+transition.choice
  :undefined;
 return {room:next,complete:transition.complete,actionText,ambient:transition.script?.ambient};
}
