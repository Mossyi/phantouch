import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { parseCustomModelApiBaseUrl } from '../apiBaseUrl';
import {
  decryptSyncPayload,
  encryptSyncPayload,
  isValidEncryptedEnvelope,
  normalizeSyncVaultId,
  sha256Hex,
  sha256HexAsync,
  signSyncRequest,
  type YcyEncryptedEnvelope,
} from './tavernSyncCrypto';
import {
  isSuppressingSyncEcho,
  runWithoutSyncEcho,
  runWithoutSyncEchoAsync,
  TAVERN_SYNC_MUTATION_EVENT,
  type TavernSyncItemKind,
  type TavernSyncMutationDetail,
} from './tavernSyncEvents';
import {
  loadChatWorldbookIds,
  saveChatWorldbookIds,
  TAVERN_CARDS_CHANGED_EVENT,
  TavernStore,
  type TavernChatArchive,
  type TavernStoredMessage,
} from './tavernData';
import type { TavernCharacterCard, TavernGroupScene, TavernPlayerProfile } from './tavernTypes';
import type { TavernMemoryState } from './tavernMemory';
import {
  archiveBranchSnapshot,
  loadBranchLibraryAsync,
  mergeImportedBranchLibrary,
  normalizeBranchLibrary,
  reconcileBranchLibrary,
  replaceActiveBranchMemory,
  saveBranchLibraryAsync,
  type TavernBranchLibrary,
} from './tavernBranchMemory';
import { saveTavernAutoBackupAsync } from './tavernChatBackups';
import type { TavernAuthorNoteState } from './tavernAuthorNote';
import type { TavernGenerationConfig } from './tavernGeneration';
import { waitForLargeTavernWriteAsync } from './tavernLargeStorage';
import {
  loadTavernWorldbooks,
  saveTavernWorldbooks,
  TAVERN_WORLDBOOK_STORAGE_KEY,
  TAVERN_WORLDBOOKS_CHANGED_EVENT,
  type TavernWorldbook,
} from './tavernWorldbooks';
import {
  loadTavernJailbreakConfig,
  trySaveTavernJailbreakConfig,
  TAVERN_JAILBREAK_EVENT,
  TAVERN_JAILBREAK_STORAGE_KEY,
  type TavernJailbreakConfig,
} from './tavernJailbreak';
import {
  loadTavernQuickReplySets,
  saveTavernQuickReplySets,
  TAVERN_QUICK_REPLIES_STORAGE_KEY,
  type TavernQuickReplySet,
} from './tavernQuickReplies';
import {
  loadGlobalStRegexScripts,
  saveGlobalStRegexScripts,
  TAVERN_ST_REGEX_STORAGE_KEY,
  type SillyTavernRegexScript,
} from './tavernRegexScripts';
import {
  loadTavernUtilityModelConfig,
  saveTavernUtilityModelConfig,
  type TavernUtilityModelConfig,
} from './tavernUtilityModel';
import {
  loadTavernCardOverridesMap,
  replaceTavernCardOverridesMap,
  saveTavernCardOverride,
  type TavernCardOverrideMap,
} from './tavernCardOverrides';
import {
  isAutoBackgroundSwitchEnabled,
  loadTavernBackgrounds,
  saveTavernBackgrounds,
  setAutoBackgroundSwitchEnabled,
  TAVERN_BACKGROUND_LIBRARY_KEY,
  type TavernSceneBackground,
} from './tavernBackgrounds';

export const TAVERN_NAS_SYNC_CONFIG_KEY = 'ycy_tavern_nas_sync_config_v1';
export const TAVERN_NAS_SYNC_STATE_KEY = 'ycy_tavern_nas_sync_state_v1';
export const TAVERN_NAS_SYNC_STATUS_EVENT = 'ycy:tavern-nas-sync-status';

export type TavernNasSyncMode = 'nas_server' | 'webdav';

export interface TavernNasSyncScope {
  syncCards: boolean;
  syncSessions: boolean;
  syncArchives: boolean;
  syncWorldbooks: boolean;
  syncPresets: boolean;
}

export interface TavernNasSyncConfig {
  enabled: boolean;
  mode: TavernNasSyncMode;
  endpointUrl: string;
  vaultId: string;
  passphrase: string;
  webdavUsername: string;
  webdavPassword: string;
  realtimeAutoSync: boolean;
  /** 默认关闭：手机端删除卡片或清空聊天时不自动删除 NAS 备份，防止误删 */
  allowRemoteDelete: boolean;
  debounceMs: number;
  scope: TavernNasSyncScope;
}

export interface TavernNasSyncState {
  lastSyncAt: number;
  lastStatus: 'idle' | 'syncing' | 'ok' | 'error';
  lastError: string;
  targetFingerprint: string;
  itemHashes: Record<string, string>;
  itemMessageCounts: Record<string, number>;
  lastProtectedCount: number;
  pendingKeys: string[];
  pendingDeletes: string[];
  remoteItemCount: number;
  remoteTotalBytes: number;
}

export interface TavernSyncHttpRequest {
  method: 'GET' | 'PUT' | 'DELETE' | 'MKCOL' | 'PROPFIND' | 'OPTIONS';
  url: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface TavernSyncHttpResponse {
  status: number;
  text: string;
}

export type TavernSyncHttpTransport = (req: TavernSyncHttpRequest) => Promise<TavernSyncHttpResponse>;

export interface TavernNasConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  itemCount?: number;
  totalBytes?: number;
  serverTime?: number;
}

export interface TavernNasPushResult {
  ok: boolean;
  uploaded: number;
  deleted: number;
  skipped: number;
  protectedCount: number;
  failed: number;
  errors: string[];
}

export interface TavernNasPullResult {
  ok: boolean;
  cardsRestored: number;
  sessionsRestored: number;
  conflictsPreserved: number;
  archivesRestored: number;
  archivesSkippedFull: number;
  worldbooksRestored: number;
  presetsRestored: number;
  skipped: number;
  failed: number;
  errors: string[];
}

export const areTavernMessagesPrefixOf = (
  localMessages: readonly TavernStoredMessage[] | null | undefined,
  remoteMessages: readonly TavernStoredMessage[] | null | undefined,
): boolean => {
  if (!localMessages || localMessages.length === 0) return true;
  if (!remoteMessages || remoteMessages.length < localMessages.length) return false;
  for (let i = 0; i < localMessages.length; i += 1) {
    const local = localMessages[i];
    const remote = remoteMessages[i];
    if (!local || !remote) return false;
    if (local.id && remote.id && local.id !== remote.id) return false;
    if (local.role !== remote.role) return false;
    if (String(local.content || '').trim() !== String(remote.content || '').trim()) return false;
  }
  return true;
};

interface RemoteManifestItem {
  kind: TavernSyncItemKind;
  id: string;
  contentHash: string;
  updatedAt: number;
  size: number;
  messageCount?: number;
  userMessageCount?: number;
  deleted?: boolean;
}

interface SyncedSessionPayload {
  cardId: string;
  messages: TavernStoredMessage[];
  memory: TavernMemoryState;
  branchLibrary?: TavernBranchLibrary;
  authorNote: TavernAuthorNoteState;
  groupScene: TavernGroupScene;
  chatWorldbookIds: string[];
  updatedAt: number;
}

interface SyncedArchivePayload {
  cardId: string;
  archives: TavernChatArchive[];
  updatedAt: number;
}

interface SyncedPresetsPayload {
  jailbreakConfig: TavernJailbreakConfig;
  quickReplySets: TavernQuickReplySet[];
  globalRegexScripts: SillyTavernRegexScript[];
  playerProfile: TavernPlayerProfile;
  generationConfig: TavernGenerationConfig;
  utilityModelConfig?: TavernUtilityModelConfig;
  cardOverrides?: TavernCardOverrideMap;
  sceneBackgrounds?: TavernSceneBackground[];
  autoBgSwitch?: boolean;
  dataBankDocs?: unknown[];
  globalVariables?: Record<string, string>;
  /** Wave 70: 补全群聊模板、作者注释模板与快捷菜单置顶工具三端云同步 */
  groupTemplates?: unknown[];
  authorNoteTemplates?: unknown[];
  quickMenuPins?: string[];
  /** Wave 71: 补齐剩余 8 项零密钥用户创作配置云同步 */
  reasoningTemplate?: Record<string, unknown>;
  regexPresets?: unknown[];
  phraseSnippets?: unknown[];
  chatPersonaLock?: Record<string, unknown>;
  chatSysprompt?: Record<string, unknown>;
  chatExampleOverrides?: Record<string, unknown>;
  chatFieldOverrides?: Record<string, unknown>;
  tagStyles?: Record<string, unknown>;
  cardThemes?: Record<string, unknown>;
  customLogitBiasPresets?: unknown[];
  updatedAt: number;
}

export const DEFAULT_TAVERN_NAS_SYNC_CONFIG: TavernNasSyncConfig = {
  enabled: false,
  mode: 'nas_server',
  endpointUrl: '',
  vaultId: 'default',
  passphrase: '',
  webdavUsername: '',
  webdavPassword: '',
  realtimeAutoSync: true,
  allowRemoteDelete: false,
  debounceMs: 3000,
  scope: {
    syncCards: true,
    syncSessions: true,
    syncArchives: true,
    syncWorldbooks: true,
    syncPresets: true,
  },
};

export const DEFAULT_TAVERN_NAS_SYNC_STATE: TavernNasSyncState = {
  lastSyncAt: 0,
  lastStatus: 'idle',
  lastError: '',
  targetFingerprint: '',
  itemHashes: {},
  itemMessageCounts: {},
  lastProtectedCount: 0,
  pendingKeys: [],
  pendingDeletes: [],
  remoteItemCount: 0,
  remoteTotalBytes: 0,
};

const SAFE_ITEM_KEY_RE = /^(card|session|archive|worldbooks|presets):([a-zA-Z0-9_-]{1,160})$/;

export const parseSyncItemKey = (key: string): { kind: TavernSyncItemKind; id: string } | null => {
  const match = SAFE_ITEM_KEY_RE.exec(key);
  if (!match) return null;
  return { kind: match[1] as TavernSyncItemKind, id: match[2] };
};

export const makeSyncItemKey = (kind: TavernSyncItemKind, id: string): string => `${kind}:${id}`;

export const normalizeNasEndpointUrl = (value: unknown, mode: TavernNasSyncMode = 'nas_server'): string => {
  if (typeof value !== 'string') return '';
  let raw = value.trim().replace(/\/+$/, '');
  if (!raw) return '';
  // 允许用户直接填局域网/Tailscale 地址（如 192.168.1.50:8788），自动补全 http://
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) && /^[a-zA-Z0-9.-]+(?::\d{1,5})?(?:\/.*)?$/.test(raw)) {
    raw = `http://${raw}`;
  }
  const parsed = parseCustomModelApiBaseUrl(raw);
  if (!parsed) return '';
  if (mode === 'nas_server') {
    return parsed.replace(/\/(?:admin|health)$/i, '');
  }
  return parsed;
};

export const normalizeTavernNasSyncConfig = (value: unknown): TavernNasSyncConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<TavernNasSyncConfig>
    : {};
  const rawScope = raw.scope && typeof raw.scope === 'object' && !Array.isArray(raw.scope)
    ? raw.scope as Partial<TavernNasSyncScope>
    : {};
  const mode: TavernNasSyncMode = raw.mode === 'webdav' ? 'webdav' : 'nas_server';
  const parsedEndpoint = normalizeNasEndpointUrl(raw.endpointUrl, mode);
  const debounce = Number(raw.debounceMs);

  return {
    enabled: raw.enabled === true,
    mode,
    endpointUrl: parsedEndpoint,
    vaultId: normalizeSyncVaultId(raw.vaultId),
    passphrase: typeof raw.passphrase === 'string' ? raw.passphrase.slice(0, 256) : '',
    webdavUsername: typeof raw.webdavUsername === 'string' ? raw.webdavUsername.trim().slice(0, 128) : '',
    webdavPassword: typeof raw.webdavPassword === 'string' ? raw.webdavPassword.slice(0, 256) : '',
    realtimeAutoSync: raw.realtimeAutoSync !== false,
    allowRemoteDelete: raw.allowRemoteDelete === true,
    debounceMs: Number.isFinite(debounce) ? Math.min(30_000, Math.max(1000, Math.round(debounce))) : 3000,
    scope: {
      syncCards: rawScope.syncCards !== false,
      syncSessions: rawScope.syncSessions !== false,
      syncArchives: rawScope.syncArchives !== false,
      syncWorldbooks: rawScope.syncWorldbooks !== false,
      syncPresets: rawScope.syncPresets !== false,
    },
  };
};

export const loadTavernNasSyncConfig = (): TavernNasSyncConfig => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_NAS_SYNC_CONFIG, scope: { ...DEFAULT_TAVERN_NAS_SYNC_CONFIG.scope } };
  try {
    const raw = localStorage.getItem(TAVERN_NAS_SYNC_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_TAVERN_NAS_SYNC_CONFIG, scope: { ...DEFAULT_TAVERN_NAS_SYNC_CONFIG.scope } };
    return normalizeTavernNasSyncConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_TAVERN_NAS_SYNC_CONFIG, scope: { ...DEFAULT_TAVERN_NAS_SYNC_CONFIG.scope } };
  }
};

export const saveTavernNasSyncConfig = (config: Partial<TavernNasSyncConfig>): TavernNasSyncConfig => {
  const current = loadTavernNasSyncConfig();
  const merged = normalizeTavernNasSyncConfig({
    ...current,
    ...config,
    scope: {
      ...current.scope,
      ...(config.scope || {}),
    },
  });
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_NAS_SYNC_CONFIG_KEY, JSON.stringify(merged));
    } catch {}
  }
  emitStatusChanged();
  return merged;
};

export const loadTavernNasSyncState = (): TavernNasSyncState => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_NAS_SYNC_STATE };
  try {
    const raw = localStorage.getItem(TAVERN_NAS_SYNC_STATE_KEY);
    if (!raw) return { ...DEFAULT_TAVERN_NAS_SYNC_STATE };
    const parsed = JSON.parse(raw) as Partial<TavernNasSyncState>;
    return {
      lastSyncAt: Number.isFinite(Number(parsed.lastSyncAt)) ? Number(parsed.lastSyncAt) : 0,
      lastStatus: parsed.lastStatus === 'ok' || parsed.lastStatus === 'error' || parsed.lastStatus === 'syncing'
        ? parsed.lastStatus
        : 'idle',
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError.slice(0, 400) : '',
      targetFingerprint: typeof parsed.targetFingerprint === 'string' ? parsed.targetFingerprint.slice(0, 128) : '',
      itemHashes: parsed.itemHashes && typeof parsed.itemHashes === 'object' && !Array.isArray(parsed.itemHashes)
        ? parsed.itemHashes as Record<string, string>
        : {},
      itemMessageCounts: parsed.itemMessageCounts && typeof parsed.itemMessageCounts === 'object' && !Array.isArray(parsed.itemMessageCounts)
        ? parsed.itemMessageCounts as Record<string, number>
        : {},
      lastProtectedCount: Number.isFinite(Number(parsed.lastProtectedCount)) ? Number(parsed.lastProtectedCount) : 0,
      pendingKeys: Array.isArray(parsed.pendingKeys)
        ? [...new Set(parsed.pendingKeys.filter((item): item is string => typeof item === 'string' && SAFE_ITEM_KEY_RE.test(item)))]
        : [],
      pendingDeletes: Array.isArray(parsed.pendingDeletes)
        ? [...new Set(parsed.pendingDeletes.filter((item): item is string => typeof item === 'string' && SAFE_ITEM_KEY_RE.test(item)))]
        : [],
      remoteItemCount: Number.isFinite(Number(parsed.remoteItemCount)) ? Number(parsed.remoteItemCount) : 0,
      remoteTotalBytes: Number.isFinite(Number(parsed.remoteTotalBytes)) ? Number(parsed.remoteTotalBytes) : 0,
    };
  } catch {
    return { ...DEFAULT_TAVERN_NAS_SYNC_STATE };
  }
};

const saveTavernNasSyncState = (patch: Partial<TavernNasSyncState>): TavernNasSyncState => {
  const next: TavernNasSyncState = {
    ...loadTavernNasSyncState(),
    ...patch,
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_NAS_SYNC_STATE_KEY, JSON.stringify(next));
    } catch {}
  }
  emitStatusChanged();
  return next;
};

let liveProgressText = '';

export const getTavernNasSyncProgress = (): string => liveProgressText;

const setLiveProgress = (text: string) => {
  if (liveProgressText === text) return;
  liveProgressText = text;
  emitStatusChanged();
};

const yieldToUi = (): Promise<void> => new Promise((resolve) => {
  setTimeout(resolve, 0);
});

const isTransientNetworkError = (error: unknown): boolean => {
  const msg = String(error instanceof Error ? error.message : error || '').toLowerCase();
  return msg.includes('unexpected end of stream')
    || msg.includes('connection reset')
    || msg.includes('econnreset')
    || msg.includes('broken pipe')
    || msg.includes('socket')
    || msg.includes('failed to fetch')
    || msg.includes('network')
    || msg.includes('timeout')
    || msg.includes('aborted')
    || msg.includes('eof');
};

const emitStatusChanged = () => {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(TAVERN_NAS_SYNC_STATUS_EVENT));
    } catch {}
  }
};

export const subscribeTavernNasSyncStatus = (listener: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(TAVERN_NAS_SYNC_STATUS_EVENT, listener);
  return () => window.removeEventListener(TAVERN_NAS_SYNC_STATUS_EVENT, listener);
};

let customTransport: TavernSyncHttpTransport | null = null;

export const setTavernSyncHttpTransport = (transport: TavernSyncHttpTransport | null) => {
  customTransport = transport;
};

const defaultHttpTransport: TavernSyncHttpTransport = async (req) => {
  const timeoutMs = req.timeoutMs ?? (req.method === 'PUT' ? 60_000 : 25_000);
  if (Capacitor.isNativePlatform()) {
    const nativeHeaders: Record<string, string> = {
      ...(req.headers || {}),
      // Android OkHttp 在 5G/DDNS 下复用空闲长连接容易触发 unexpected end of stream，大体积 PUT 显式使用独立短连接
      ...(req.method === 'PUT' ? { Connection: 'close' } : {}),
    };
    const response = await CapacitorHttp.request({
      method: req.method,
      url: req.url,
      headers: nativeHeaders,
      data: req.body,
      responseType: 'text',
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    });
    const text = typeof response.data === 'string'
      ? response.data
      : response.data !== undefined && response.data !== null
        ? JSON.stringify(response.data)
        : '';
    return { status: response.status, text };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'GET' || req.method === 'DELETE' || req.method === 'OPTIONS' ? undefined : req.body,
      signal: controller?.signal,
    });
    const text = await response.text();
    return { status: response.status, text };
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const performHttp = (req: TavernSyncHttpRequest): Promise<TavernSyncHttpResponse> => {
  return (customTransport || defaultHttpTransport)(req);
};

const assertValidSyncConfig = (config: TavernNasSyncConfig) => {
  if (!config.endpointUrl || !parseCustomModelApiBaseUrl(config.endpointUrl)) {
    throw new Error('请填写有效的 NAS 服务地址（如 http://192.168.1.50:8788）');
  }
  if (!config.passphrase || config.passphrase.length < 8) {
    throw new Error('请填写至少 8 位的端到端加密口令');
  }
};

const encodeBasicAuth = (username: string, password: string): string => {
  const raw = `${username}:${password}`;
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(raw);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return `Basic ${btoa(binary)}`;
  }
  return `Basic ${Buffer.from(raw, 'utf8').toString('base64')}`;
};

const buildWebdavHeaders = (config: TavernNasSyncConfig, extra?: Record<string, string>): Record<string, string> => {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (config.webdavUsername || config.webdavPassword) {
    headers.Authorization = encodeBasicAuth(config.webdavUsername, config.webdavPassword);
  }
  return headers;
};

const ensureWebdavDir = async (config: TavernNasSyncConfig, relativePath: string) => {
  const segments = relativePath.split('/').filter(Boolean);
  let acc = config.endpointUrl;
  for (const segment of segments) {
    acc = `${acc}/${encodeURIComponent(segment)}`;
    const res = await performHttp({
      method: 'MKCOL',
      url: `${acc}/`,
      headers: buildWebdavHeaders(config),
    });
    if (res.status >= 400 && res.status !== 405 && res.status !== 409) {
      throw new Error(`WebDAV 创建目录失败（HTTP ${res.status}）`);
    }
  }
};

const requestNasApi = async (
  config: TavernNasSyncConfig,
  method: 'GET' | 'PUT' | 'DELETE',
  apiPath: string,
  bodyObj?: unknown,
): Promise<{ status: number; json: Record<string, unknown> | null; text: string }> => {
  const body = bodyObj !== undefined ? JSON.stringify(bodyObj) : '';
  const maxAttempts = 3;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const signedHeaders = await signSyncRequest({
        method,
        path: apiPath,
        body,
        passphrase: config.passphrase,
        vaultId: config.vaultId,
      });
      const headers: Record<string, string> = {
        ...signedHeaders,
        ...(body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
      };
      const response = await performHttp({
        method,
        url: `${config.endpointUrl}${apiPath}`,
        headers,
        body: body || undefined,
      });
      let json: Record<string, unknown> | null = null;
      try {
        json = response.text ? JSON.parse(response.text) : null;
      } catch {
        json = null;
      }
      return { status: response.status, json, text: response.text };
    } catch (error) {
      lastError = error;
      if (attempt + 1 >= maxAttempts || !isTransientNetworkError(error)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 400 : 1200));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('网络请求失败');
};

const isKindEnabled = (scope: TavernNasSyncScope, kind: TavernSyncItemKind): boolean => {
  if (kind === 'card') return scope.syncCards;
  if (kind === 'session') return scope.syncSessions;
  if (kind === 'archive') return scope.syncArchives;
  if (kind === 'worldbooks') return scope.syncWorldbooks;
  if (kind === 'presets') return scope.syncPresets;
  return false;
};

const buildLocalItemPayload = async (
  kind: TavernSyncItemKind,
  id: string,
): Promise<{ payload: unknown; updatedAt: number } | null> => {
  const store = TavernStore.getInstance();
  await store.hydrateLargeData();

  if (kind === 'card') {
    const card = store.getCards().find((item) => item.id === id);
    if (!card) return null;
    return {
      payload: card,
      updatedAt: Number(card.lastChattedAt || Date.now()),
    };
  }

  if (kind === 'session') {
    const messages = await store.getSessionAsync(id);
    const memory = store.getMemory(id);
    const authorNote = store.getAuthorNote(id);
    const groupScene = store.getGroupScene(id);
    const chatWorldbookIds = loadChatWorldbookIds(id);
    const branchLibrary = await loadBranchLibraryAsync(id, memory, messages || []);
    const hasBranchData = Boolean(
      branchLibrary.pinnedMemory
      || branchLibrary.unplacedSummary
      || branchLibrary.sessions.some((s) => (
        Boolean(s.summary)
        || Boolean(s.immersiveStory)
        || Boolean(s.storyPlay)
        || (s.variables && Object.keys(s.variables).length > 0)
        || (s.episodicChunks && s.episodicChunks.length > 0)
      )),
    );
    if (!messages && !memory.summary && !hasBranchData && !authorNote.note && chatWorldbookIds.length === 0) {
      return null;
    }
    const payload: SyncedSessionPayload = {
      cardId: id,
      messages: messages || [],
      memory,
      ...(hasBranchData ? { branchLibrary } : {}),
      authorNote,
      groupScene,
      chatWorldbookIds,
      updatedAt: Date.now(),
    };
    return { payload, updatedAt: payload.updatedAt };
  }

  if (kind === 'archive') {
    const archives = await store.getChatArchivesAsync(id);
    if (archives.length === 0) return null;
    const latest = archives.reduce((max, item) => Math.max(max, Number(item.updatedAt || item.createdAt || 0)), 0);
    const payload: SyncedArchivePayload = {
      cardId: id,
      archives,
      updatedAt: latest || Date.now(),
    };
    return { payload, updatedAt: payload.updatedAt };
  }

  if (kind === 'worldbooks') {
    const books = loadTavernWorldbooks();
    return { payload: books, updatedAt: Date.now() };
  }

  if (kind === 'presets') {
    // 严格只含提示词/正则/快捷回复/玩家设定/采样参数，绝不含任何 API Key。
    const payload: SyncedPresetsPayload = {
      jailbreakConfig: loadTavernJailbreakConfig(),
      quickReplySets: loadTavernQuickReplySets(),
      globalRegexScripts: loadGlobalStRegexScripts(),
      playerProfile: store.getPlayerProfile(),
      generationConfig: store.getGenerationConfig(),
      utilityModelConfig: loadTavernUtilityModelConfig(),
      cardOverrides: loadTavernCardOverridesMap(),
      sceneBackgrounds: loadTavernBackgrounds(),
      autoBgSwitch: isAutoBackgroundSwitchEnabled(),
      dataBankDocs: await import('./tavernDataBank').then((m) => m.loadTavernDataBankDocs()).catch(() => []),
      globalVariables: await import('./tavernVariables').then((m) => m.loadGlobalTavernVariables()).catch(() => ({})),
      groupTemplates: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_group_template_v1') || '[]');
          return Array.isArray(parsed) ? parsed : [];
        } catch { return []; }
      })(),
      authorNoteTemplates: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_an_templates_v1') || '[]');
          return Array.isArray(parsed) ? parsed : [];
        } catch { return []; }
      })(),
      quickMenuPins: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_quick_menu_pins_v1') || '[]');
          return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
        } catch { return []; }
      })(),
      reasoningTemplate: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_reasoning_template_v1') || 'null');
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : undefined;
        } catch { return undefined; }
      })(),
      regexPresets: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_regex_presets_v1') || '[]');
          return Array.isArray(parsed) ? parsed : [];
        } catch { return []; }
      })(),
      phraseSnippets: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_phrase_snippets_v1') || '[]');
          return Array.isArray(parsed) ? parsed : [];
        } catch { return []; }
      })(),
      chatPersonaLock: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_chat_persona_lock_v1') || '{}');
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch { return {}; }
      })(),
      chatSysprompt: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_chat_sysprompt_v1') || '{}');
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch { return {}; }
      })(),
      chatExampleOverrides: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_chat_example_overrides_v1') || '{}');
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch { return {}; }
      })(),
      chatFieldOverrides: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_chat_field_overrides_v1') || '{}');
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch { return {}; }
      })(),
      tagStyles: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_tag_styles_v1') || '{}');
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch { return {}; }
      })(),
      cardThemes: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_card_themes_v1') || '{}');
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch { return {}; }
      })(),
      customLogitBiasPresets: (() => {
        try {
          const parsed = JSON.parse(localStorage.getItem('ycy_tavern_custom_logit_bias_presets_v1') || '[]');
          return Array.isArray(parsed) ? parsed : [];
        } catch { return []; }
      })(),
      updatedAt: Date.now(),
    };
    return { payload, updatedAt: payload.updatedAt };
  }

  return null;
};

const computeDeterministicHashAsync = async (kind: TavernSyncItemKind, payload: unknown): Promise<string> => {
  if (kind === 'card' && payload && typeof payload === 'object') {
    const { lastChattedAt: _ignored, ...rest } = payload as Record<string, unknown>;
    return sha256HexAsync(JSON.stringify(rest));
  }
  if (kind === 'session' && payload && typeof payload === 'object') {
    const { updatedAt: _ignored, ...rest } = payload as SyncedSessionPayload;
    return sha256HexAsync(JSON.stringify(rest));
  }
  if (kind === 'presets' && payload && typeof payload === 'object') {
    const { updatedAt: _ignored, ...rest } = payload as SyncedPresetsPayload;
    return sha256HexAsync(JSON.stringify(rest));
  }
  if (kind === 'archive' && payload && typeof payload === 'object') {
    const { updatedAt: _ignored, ...rest } = payload as SyncedArchivePayload;
    return sha256HexAsync(JSON.stringify(rest));
  }
  return sha256HexAsync(JSON.stringify(payload));
};

const collectAllLocalKeys = async (scope: TavernNasSyncScope): Promise<string[]> => {
  const store = TavernStore.getInstance();
  await store.hydrateLargeData();
  const cards = store.getCards();
  const keys: string[] = [];

  for (const card of cards) {
    if (scope.syncCards) keys.push(makeSyncItemKey('card', card.id));
    if (scope.syncSessions) keys.push(makeSyncItemKey('session', card.id));
    if (scope.syncArchives) keys.push(makeSyncItemKey('archive', card.id));
  }
  if (scope.syncWorldbooks) keys.push(makeSyncItemKey('worldbooks', 'all'));
  if (scope.syncPresets) keys.push(makeSyncItemKey('presets', 'all'));
  return keys;
};

const extractPayloadCounts = (
  kind: TavernSyncItemKind,
  payload: unknown,
): { messageCount?: number; userMessageCount?: number } => {
  if (kind === 'session' && payload && typeof payload === 'object') {
    const messages = Array.isArray((payload as SyncedSessionPayload).messages)
      ? (payload as SyncedSessionPayload).messages
      : [];
    const userMessageCount = messages.filter((m) => m && m.role === 'user').length;
    return { messageCount: messages.length, userMessageCount };
  }
  if (kind === 'archive' && payload && typeof payload === 'object') {
    const archives = Array.isArray((payload as SyncedArchivePayload).archives)
      ? (payload as SyncedArchivePayload).archives
      : [];
    return { messageCount: archives.length };
  }
  return {};
};

const shouldProtectExistingBackup = (
  kind: TavernSyncItemKind,
  counts: { messageCount?: number; userMessageCount?: number },
  previousCount: number,
  remoteMeta?: RemoteManifestItem,
): boolean => {
  const knownRemoteCount = Math.max(previousCount, Number(remoteMeta?.messageCount || 0));
  const knownRemoteUserCount = Number(remoteMeta?.userMessageCount || 0);
  const remoteExists = Boolean((remoteMeta && !remoteMeta.deleted) || previousCount > 0);

  if (kind === 'session') {
    const incomingCount = counts.messageCount ?? 0;
    const incomingUsers = counts.userMessageCount ?? 0;
    const incomingIsEmptyOrGreetingOnly = incomingCount === 0 || (incomingCount <= 1 && incomingUsers === 0);
    // 场景 1：手机端聊天记录变空或只剩开场白，绝不覆盖 NAS 上已存在的真实多轮对话备份！
    if (incomingIsEmptyOrGreetingOnly && (knownRemoteCount >= 2 || knownRemoteUserCount >= 1 || (remoteExists && Number(remoteMeta?.size || 0) > 2048))) {
      return true;
    }
    // 场景 2：手机端聊天记录突然锐减超过 50%（例如原 20 条突然只剩 2 条），自动保护不静默覆盖！
    if (knownRemoteCount >= 4 && incomingCount < Math.floor(knownRemoteCount * 0.5)) {
      return true;
    }
  }

  if (kind === 'archive') {
    const incomingArchiveCount = counts.messageCount ?? 0;
    if (knownRemoteCount > 0 && incomingArchiveCount === 0) {
      return true;
    }
  }

  return false;
};

const uploadSingleItem = async (
  config: TavernNasSyncConfig,
  kind: TavernSyncItemKind,
  id: string,
  payload: unknown,
  contentHash: string,
  updatedAt: number,
  counts: { messageCount?: number; userMessageCount?: number },
  webdavManifest?: Record<string, RemoteManifestItem>,
): Promise<{ protected: boolean }> => {
  const key = makeSyncItemKey(kind, id);
  if (config.mode === 'webdav' && webdavManifest && shouldProtectExistingBackup(kind, counts, 0, webdavManifest[key])) {
    return { protected: true };
  }

  const envelope = await encryptSyncPayload(payload, config.passphrase, config.vaultId);

  if (config.mode === 'nas_server') {
    const res = await requestNasApi(
      config,
      'PUT',
      `/api/v1/items/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
      {
        envelope,
        contentHash,
        updatedAt,
        ...(counts.messageCount !== undefined ? { messageCount: counts.messageCount } : {}),
        ...(counts.userMessageCount !== undefined ? { userMessageCount: counts.userMessageCount } : {}),
      },
    );
    if (res.status < 200 || res.status >= 300 || !res.json?.ok) {
      throw new Error(String(res.json?.error || `上传失败（HTTP ${res.status}）`));
    }
    return { protected: res.json?.protected === true };
  }

  // WebDAV encrypted mode
  const dirPath = `${config.vaultId}/items/${kind}`;
  await ensureWebdavDir(config, dirPath);
  const serialized = JSON.stringify(envelope);
  const res = await performHttp({
    method: 'PUT',
    url: `${config.endpointUrl}/${encodeURIComponent(config.vaultId)}/items/${encodeURIComponent(kind)}/${encodeURIComponent(id)}.ycyenc`,
    headers: buildWebdavHeaders(config, { 'Content-Type': 'application/json; charset=utf-8' }),
    body: serialized,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`WebDAV 上传失败（HTTP ${res.status}）`);
  }
  if (webdavManifest) {
    webdavManifest[key] = {
      kind,
      id,
      contentHash,
      updatedAt,
      size: serialized.length,
      ...(counts.messageCount !== undefined ? { messageCount: counts.messageCount } : {}),
      ...(counts.userMessageCount !== undefined ? { userMessageCount: counts.userMessageCount } : {}),
      deleted: false,
    };
  }
  return { protected: false };
};

const deleteSingleItem = async (
  config: TavernNasSyncConfig,
  kind: TavernSyncItemKind,
  id: string,
  webdavManifest?: Record<string, RemoteManifestItem>,
): Promise<void> => {
  if (config.mode === 'nas_server') {
    const res = await requestNasApi(
      config,
      'DELETE',
      `/api/v1/items/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
    );
    if (res.status < 200 || res.status >= 300) {
      throw new Error(String(res.json?.error || `删除失败（HTTP ${res.status}）`));
    }
    return;
  }

  const res = await performHttp({
    method: 'DELETE',
    url: `${config.endpointUrl}/${encodeURIComponent(config.vaultId)}/items/${encodeURIComponent(kind)}/${encodeURIComponent(id)}.ycyenc`,
    headers: buildWebdavHeaders(config),
  });
  if (res.status >= 400 && res.status !== 404) {
    throw new Error(`WebDAV 删除失败（HTTP ${res.status}）`);
  }
  if (webdavManifest) {
    webdavManifest[makeSyncItemKey(kind, id)] = {
      kind,
      id,
      contentHash: '',
      updatedAt: Date.now(),
      size: 0,
      deleted: true,
    };
  }
};

const fetchRemoteManifest = async (config: TavernNasSyncConfig): Promise<Record<string, RemoteManifestItem>> => {
  if (config.mode === 'nas_server') {
    const res = await requestNasApi(config, 'GET', '/api/v1/manifest');
    if (res.status < 200 || res.status >= 300 || !res.json?.ok) {
      throw new Error(String(res.json?.error || `拉取清单失败（HTTP ${res.status}）`));
    }
    const items = res.json.items;
    return items && typeof items === 'object' && !Array.isArray(items)
      ? items as Record<string, RemoteManifestItem>
      : {};
  }

  const res = await performHttp({
    method: 'GET',
    url: `${config.endpointUrl}/${encodeURIComponent(config.vaultId)}/manifest.ycyenc`,
    headers: buildWebdavHeaders(config),
  });
  if (res.status === 404) return {};
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`WebDAV 读取清单失败（HTTP ${res.status}）`);
  }
  return await decryptSyncPayload<Record<string, RemoteManifestItem>>(
    res.text,
    config.passphrase,
    config.vaultId,
  );
};

const saveWebdavManifest = async (
  config: TavernNasSyncConfig,
  manifest: Record<string, RemoteManifestItem>,
): Promise<void> => {
  await ensureWebdavDir(config, config.vaultId);
  const envelope = await encryptSyncPayload(manifest, config.passphrase, config.vaultId);
  const res = await performHttp({
    method: 'PUT',
    url: `${config.endpointUrl}/${encodeURIComponent(config.vaultId)}/manifest.ycyenc`,
    headers: buildWebdavHeaders(config, { 'Content-Type': 'application/json; charset=utf-8' }),
    body: JSON.stringify(envelope),
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`WebDAV 更新清单失败（HTTP ${res.status}）`);
  }
};

const fetchRemoteEnvelope = async (
  config: TavernNasSyncConfig,
  kind: TavernSyncItemKind,
  id: string,
): Promise<YcyEncryptedEnvelope | null> => {
  if (config.mode === 'nas_server') {
    const res = await requestNasApi(
      config,
      'GET',
      `/api/v1/items/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
    );
    if (res.status === 404) return null;
    if (res.status < 200 || res.status >= 300 || !res.json?.ok) {
      throw new Error(String(res.json?.error || `下载失败（HTTP ${res.status}）`));
    }
    return isValidEncryptedEnvelope(res.json.envelope) ? res.json.envelope : null;
  }

  const res = await performHttp({
    method: 'GET',
    url: `${config.endpointUrl}/${encodeURIComponent(config.vaultId)}/items/${encodeURIComponent(kind)}/${encodeURIComponent(id)}.ycyenc`,
    headers: buildWebdavHeaders(config),
  });
  if (res.status === 404) return null;
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`WebDAV 下载失败（HTTP ${res.status}）`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(res.text);
  } catch {
    throw new Error('WebDAV 返回了非 JSON 密文内容，请检查服务端路径或鉴权配置');
  }
  return isValidEncryptedEnvelope(parsed) ? parsed : null;
};

/**
 * 测试连接与口令鉴权是否通过。
 */
export const testNasSyncConnection = async (
  overrideConfig?: TavernNasSyncConfig,
): Promise<TavernNasConnectionTestResult> => {
  const config = overrideConfig ? normalizeTavernNasSyncConfig(overrideConfig) : loadTavernNasSyncConfig();
  const startedAt = Date.now();
  try {
    assertValidSyncConfig(config);
    if (config.mode === 'nas_server') {
      const res = await requestNasApi(config, 'GET', '/api/v1/ping');
      const latencyMs = Date.now() - startedAt;
      if (res.status < 200 || res.status >= 300 || !res.json?.ok) {
        return {
          ok: false,
          latencyMs,
          message: String(res.json?.error || `连接失败（HTTP ${res.status}）`),
        };
      }
      const itemCount = Number(res.json.itemCount || 0);
      const totalBytes = Number(res.json.totalBytes || 0);
      saveTavernNasSyncState({ remoteItemCount: itemCount, remoteTotalBytes: totalBytes, lastError: '' });
      return {
        ok: true,
        latencyMs,
        message: `连接成功（${latencyMs}ms）· 远端已存 ${itemCount} 项密文`,
        itemCount,
        totalBytes,
        serverTime: Number(res.json.serverTime || Date.now()),
      };
    }

    await ensureWebdavDir(config, config.vaultId);
    const manifest = await fetchRemoteManifest(config);
    const active = Object.values(manifest).filter((item) => !item.deleted);
    const totalBytes = active.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
    const latencyMs = Date.now() - startedAt;
    saveTavernNasSyncState({ remoteItemCount: active.length, remoteTotalBytes: totalBytes, lastError: '' });
    return {
      ok: true,
      latencyMs,
      message: `WebDAV 连接成功（${latencyMs}ms）· 远端已存 ${active.length} 项密文`,
      itemCount: active.length,
      totalBytes,
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: error instanceof Error ? error.message : '无法连接到 NAS 服务',
    };
  }
};

const computeTargetFingerprint = (config: TavernNasSyncConfig): string =>
  sha256Hex(`${config.mode}|${config.endpointUrl}|${config.vaultId}`);

const keyMutationVersions = new Map<string, number>();
let activePushPromise: Promise<TavernNasPushResult> | null = null;
let activePullPromise: Promise<TavernNasPullResult> | null = null;
let activePushIsFullScan = false;
let activePullMode: 'merge' | 'overwrite' | null = null;

/**
 * 增量加密推送至飞牛 NAS / WebDAV。
 * - `fullScan: true` 会先比对远端实际清单，扫描全部已启用的本地条目，只上传缺失或内容哈希发生变化的条目；
 * - `fullScan: false` 仅推送实时变更队列中的待同步条目。
 */
export const pushTavernDataToNas = async (options?: {
  fullScan?: boolean;
  configOverride?: TavernNasSyncConfig;
}): Promise<TavernNasPushResult> => {
  while (activePushPromise || activePullPromise) {
    if (activePullPromise) {
      await activePullPromise.catch(() => {});
      continue;
    }
    if (activePushPromise) {
      if (options?.fullScan && !activePushIsFullScan) {
        await activePushPromise.catch(() => {});
      } else {
        return activePushPromise;
      }
    }
  }

  const isFullScan = Boolean(options?.fullScan);
  activePushIsFullScan = isFullScan;

  const task = (async (): Promise<TavernNasPushResult> => {
    const config = options?.configOverride
      ? normalizeTavernNasSyncConfig(options.configOverride)
      : loadTavernNasSyncConfig();
    const result: TavernNasPushResult = {
      ok: true,
      uploaded: 0,
      deleted: 0,
      skipped: 0,
      protectedCount: 0,
      failed: 0,
      errors: [],
    };

    try {
      assertValidSyncConfig(config);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '同步配置无效';
      saveTavernNasSyncState({ lastStatus: 'error', lastError: msg });
      return { ...result, ok: false, failed: 1, errors: [msg] };
    }

    const state = loadTavernNasSyncState();
    const targetFingerprint = computeTargetFingerprint(config);
    const targetChanged = Boolean(state.targetFingerprint && state.targetFingerprint !== targetFingerprint);
    saveTavernNasSyncState({ lastStatus: 'syncing', lastError: '' });

    const nextHashes: Record<string, string> = targetChanged ? {} : { ...state.itemHashes };
    const nextMessageCounts: Record<string, number> = targetChanged ? {} : { ...state.itemMessageCounts };
    const processedKeyVersions = new Map<string, number>();
    const processedDeletes = new Map<string, number>();

    const mergePendingAfterPush = () => {
      const latest = loadTavernNasSyncState();
      const mergedPending = new Set<string>(latest.pendingKeys);
      for (const [doneKey, seenVer] of processedKeyVersions.entries()) {
        // 若上传期间该条目被用户再次修改，保留在队列中等待下一轮推送，绝不丢改动！
        if ((keyMutationVersions.get(doneKey) || 0) === seenVer) {
          mergedPending.delete(doneKey);
        }
      }
      const mergedDeletes = new Set<string>(latest.pendingDeletes);
      if (!config.allowRemoteDelete) {
        mergedDeletes.clear();
      } else {
        for (const [key, version] of processedDeletes) {
          if ((keyMutationVersions.get(key) || 0) === version) mergedDeletes.delete(key);
        }
      }
      return { mergedPending, mergedDeletes };
    };

    let webdavManifestPendingSave = false;

    try {
      const targetKeys = isFullScan
        ? [...new Set([...await collectAllLocalKeys(config.scope), ...state.pendingKeys])]
        : [...state.pendingKeys];

      let remoteManifest: Record<string, RemoteManifestItem> | undefined;
      if (targetKeys.length > 0 || state.pendingDeletes.length > 0) {
        setLiveProgress('正在比对 NAS 远端清单…');
        try {
          remoteManifest = await fetchRemoteManifest(config);
        } catch (manifestErr) {
          if (isFullScan || config.mode === 'webdav') throw manifestErr;
        }
      }
      const webdavManifest = config.mode === 'webdav' ? remoteManifest : undefined;

      for (let idx = 0; idx < targetKeys.length; idx += 1) {
        const key = targetKeys[idx];
        const seenVersion = keyMutationVersions.get(key) || 0;
        const parsed = parseSyncItemKey(key);
        if (!parsed || !isKindEnabled(config.scope, parsed.kind)) {
          processedKeyVersions.set(key, seenVersion);
          continue;
        }
        // 每处理 1 项主动让出主线程一帧，保证手机界面滑动与按钮响应完全流畅不卡顿
        await yieldToUi();
        setLiveProgress(`正在加密同步 ${idx + 1}/${targetKeys.length}…`);
        try {
          const built = await buildLocalItemPayload(parsed.kind, parsed.id);
          if (!built) {
            processedKeyVersions.set(key, seenVersion);
            result.skipped += 1;
            continue;
          }
          const counts = extractPayloadCounts(parsed.kind, built.payload);
          const previousCount = Number(nextMessageCounts[key] || 0);
          const remoteMeta = remoteManifest?.[key];

          // 本地防误清保护：若聊天记录或存档相比已同步版本或远端清单变空/大幅缩水，绝不覆盖 NAS 远端备份
          if (shouldProtectExistingBackup(parsed.kind, counts, previousCount, remoteMeta)) {
            processedKeyVersions.set(key, seenVersion);
            result.protectedCount += 1;
            continue;
          }

          const contentHash = await computeDeterministicHashAsync(parsed.kind, built.payload);
          const remoteMatchesHash = remoteManifest
            ? Boolean(remoteMeta && !remoteMeta.deleted && remoteMeta.contentHash === contentHash)
            : nextHashes[key] === contentHash;
          if (remoteMatchesHash) {
            nextHashes[key] = contentHash;
            if (counts.messageCount !== undefined) {
              nextMessageCounts[key] = Math.max(previousCount, counts.messageCount);
            }
            processedKeyVersions.set(key, seenVersion);
            result.skipped += 1;
            continue;
          }

          const uploadRes = await uploadSingleItem(
            config,
            parsed.kind,
            parsed.id,
            built.payload,
            contentHash,
            built.updatedAt,
            counts,
            webdavManifest,
          );
          if (uploadRes.protected) {
            processedKeyVersions.set(key, seenVersion);
            result.protectedCount += 1;
            continue;
          }
          nextHashes[key] = contentHash;
          if (counts.messageCount !== undefined) {
            nextMessageCounts[key] = Math.max(previousCount, counts.messageCount);
          }
          processedKeyVersions.set(key, seenVersion);
          result.uploaded += 1;
        } catch (error) {
          result.failed += 1;
          result.ok = false;
          result.errors.push(`${key}: ${error instanceof Error ? error.message : '上传失败'}`);
        }
      }

      if (config.allowRemoteDelete) {
        const latestDeletes = loadTavernNasSyncState().pendingDeletes;
        for (const delKey of latestDeletes) {
          if (!loadTavernNasSyncState().pendingDeletes.includes(delKey)) continue;
          const delVersionBefore = keyMutationVersions.get(delKey) || 0;
          const parsed = parseSyncItemKey(delKey);
          if (!parsed || !isKindEnabled(config.scope, parsed.kind)) {
            processedDeletes.set(delKey, delVersionBefore);
            continue;
          }
          try {
            await deleteSingleItem(config, parsed.kind, parsed.id, webdavManifest);
            delete nextHashes[delKey];
            delete nextMessageCounts[delKey];
            if ((keyMutationVersions.get(delKey) || 0) === delVersionBefore) {
              processedDeletes.set(delKey, delVersionBefore);
            }
            result.deleted += 1;
          } catch (error) {
            result.failed += 1;
            result.ok = false;
            result.errors.push(`delete ${delKey}: ${error instanceof Error ? error.message : '删除失败'}`);
          }
        }
      }

      if (config.mode === 'webdav' && webdavManifest && (result.uploaded > 0 || result.deleted > 0)) {
        webdavManifestPendingSave = true;
        await saveWebdavManifest(config, webdavManifest);
        webdavManifestPendingSave = false;
      }

      let remoteItemCount = state.remoteItemCount;
      let remoteTotalBytes = state.remoteTotalBytes;
      if (config.mode === 'nas_server' && (result.uploaded > 0 || result.deleted > 0 || isFullScan)) {
        try {
          const pingRes = await requestNasApi(config, 'GET', '/api/v1/ping');
          if (pingRes.status >= 200 && pingRes.status < 300 && pingRes.json?.ok) {
            remoteItemCount = Number(pingRes.json.itemCount || 0);
            remoteTotalBytes = Number(pingRes.json.totalBytes || 0);
          }
        } catch {}
      } else if (webdavManifest) {
        const active = Object.values(webdavManifest).filter((item) => !item.deleted);
        remoteItemCount = active.length;
        remoteTotalBytes = active.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
      }

      setLiveProgress('');
      const { mergedPending, mergedDeletes } = mergePendingAfterPush();
      saveTavernNasSyncState({
        lastSyncAt: result.failed === 0 ? Date.now() : state.lastSyncAt,
        lastStatus: result.failed === 0 ? 'ok' : 'error',
        lastError: result.errors[0] || '',
        targetFingerprint,
        itemHashes: nextHashes,
        itemMessageCounts: nextMessageCounts,
        lastProtectedCount: result.protectedCount,
        pendingKeys: [...mergedPending],
        pendingDeletes: [...mergedDeletes],
        remoteItemCount,
        remoteTotalBytes,
      });

      // 若本次上传期间又有新改动入队，自动预约下一轮防抖同步
      if (config.enabled && config.realtimeAutoSync && (mergedPending.size > 0 || mergedDeletes.size > 0) && result.failed === 0) {
        scheduleDebouncedSync(config.debounceMs);
      }
      return result;
    } catch (error) {
      const msg = error instanceof Error ? error.message : '同步失败';
      setLiveProgress('');
      if (webdavManifestPendingSave) {
        // WebDAV 清单保存失败时绝不清掉 pendingKeys 或提交 nextHashes，确保下次推送重试更新清单
        saveTavernNasSyncState({
          lastStatus: 'error',
          lastError: msg,
        });
      } else {
        const { mergedPending, mergedDeletes } = mergePendingAfterPush();
        saveTavernNasSyncState({
          lastStatus: 'error',
          lastError: msg,
          targetFingerprint,
          itemHashes: nextHashes,
          itemMessageCounts: nextMessageCounts,
          lastProtectedCount: result.protectedCount,
          pendingKeys: [...mergedPending],
          pendingDeletes: [...mergedDeletes],
        });
      }
      return { ...result, ok: false, failed: result.failed + 1, errors: [...result.errors, msg] };
    }
  })();

  activePushPromise = task;
  try {
    return await task;
  } finally {
    if (activePushPromise === task) {
      activePushPromise = null;
      activePushIsFullScan = false;
    }
  }
};

/**
 * 从飞牛 NAS / WebDAV 拉取密文并本地校验解密恢复。
 * - `mode: 'merge'`（推荐）：保留本机独有角色卡与存档，缺失项自动补回，聊天记录自动取更完整/更新版本；
 * - `mode: 'overwrite'`：以远端解密数据覆盖对应条目。
 */
export const pullTavernDataFromNas = async (
  mode: 'merge' | 'overwrite' = 'merge',
  overrideConfig?: TavernNasSyncConfig,
): Promise<TavernNasPullResult> => {
  while (activePushPromise || activePullPromise) {
    if (activePullPromise) {
      if ((mode === 'overwrite' && activePullMode !== 'overwrite') || overrideConfig) {
        await activePullPromise.catch(() => {});
        continue;
      }
      return activePullPromise;
    }
    if (activePushPromise) await activePushPromise.catch(() => {});
  }

  activePullMode = mode;
  const task = (async (): Promise<TavernNasPullResult> => {
  const config = overrideConfig ? normalizeTavernNasSyncConfig(overrideConfig) : loadTavernNasSyncConfig();
  const result: TavernNasPullResult = {
    ok: true,
    cardsRestored: 0,
    sessionsRestored: 0,
    conflictsPreserved: 0,
    archivesRestored: 0,
    archivesSkippedFull: 0,
    worldbooksRestored: 0,
    presetsRestored: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };

  try {
    assertValidSyncConfig(config);
    saveTavernNasSyncState({ lastStatus: 'syncing', lastError: '' });
    const manifest = await fetchRemoteManifest(config);
    const entries = Object.values(manifest).filter((item) => item && !item.deleted && isKindEnabled(config.scope, item.kind));

    // 先恢复角色卡，再恢复会话与存档，确保关联角色卡已就绪。
    const orderWeight: Record<TavernSyncItemKind, number> = {
      card: 0,
      worldbooks: 1,
      presets: 2,
      session: 3,
      archive: 4,
    };
    entries.sort((a, b) => (orderWeight[a.kind] ?? 9) - (orderWeight[b.kind] ?? 9));

    const store = TavernStore.getInstance();
    await store.hydrateLargeData();
    const state = loadTavernNasSyncState();
    const targetFingerprint = computeTargetFingerprint(config);
    const nextHashes: Record<string, string> = { ...state.itemHashes };
    const nextMessageCounts: Record<string, number> = { ...state.itemMessageCounts };
    const restoredKeys = new Set<string>();
    const applyVersions = new Map<string, number>();
    {
      for (let idx = 0; idx < entries.length; idx += 1) {
        const item = entries[idx];
        const key = makeSyncItemKey(item.kind, item.id);
        const blockedByDelete = () => mode === 'merge' && loadTavernNasSyncState().pendingDeletes.includes(key);
        if (blockedByDelete()) { result.skipped += 1; continue; }
        applyVersions.set(key, keyMutationVersions.get(key) || 0);
        await yieldToUi();
        setLiveProgress(`正在解密恢复 ${idx + 1}/${entries.length}…`);
        try {
          const envelope = await fetchRemoteEnvelope(config, item.kind, item.id);
          if (!envelope) {
            result.skipped += 1;
            continue;
          }
          const decrypted = await decryptSyncPayload<any>(envelope, config.passphrase, config.vaultId);
          if (blockedByDelete()) { result.skipped += 1; continue; }

          if (item.kind === 'card') {
            const remoteCard = decrypted as TavernCharacterCard;
            if (!remoteCard || typeof remoteCard !== 'object' || remoteCard.id !== item.id) {
              result.skipped += 1;
              continue;
            }
            const existing = store.getCards().find((c) => c.id === remoteCard.id);
            if (!existing || mode === 'overwrite' || Number(remoteCard.lastChattedAt || 0) > Number(existing.lastChattedAt || 0)) {
              if (!await store.upsertCardFromSyncAsync(remoteCard)) throw new Error('角色卡未能落盘');
              result.cardsRestored += 1;
              restoredKeys.add(key);
              nextHashes[key] = await computeDeterministicHashAsync('card', remoteCard);
            } else {
              result.skipped += 1;
            }
            continue;
          }

          if (item.kind === 'session') {
            const remoteSession = decrypted as SyncedSessionPayload;
            if (!remoteSession || !Array.isArray(remoteSession.messages)) {
              result.skipped += 1;
              continue;
            }
            const localMessages = await store.getSessionAsync(item.id);
            const localCount = localMessages?.length ?? 0;
            const remoteCount = remoteSession.messages.length;
            const remoteHash = await computeDeterministicHashAsync('session', remoteSession);
            const localLatestTs = localMessages && localMessages.length > 0
              ? Math.max(...localMessages.map((m: any) => Number(m?.timestamp || 0)))
              : 0;
            const remoteUpdatedAt = Number(item.updatedAt || 0);
            const equalLengthNewer = localCount === remoteCount
              && remoteCount > 0
              && nextHashes[key] !== remoteHash
              && remoteUpdatedAt > localLatestTs;
            const shouldApply = mode === 'overwrite'
              || localCount === 0
              || (localCount <= 1 && remoteCount > 1)
              || remoteCount > localCount
              || equalLengthNewer;
            if (blockedByDelete()) { result.skipped += 1; continue; }
            if (shouldApply) {
              const localBranch = await loadBranchLibraryAsync(item.id, store.getMemory(item.id), localMessages ?? []);
              if (
                localMessages
                && localMessages.length > 0
                && !areTavernMessagesPrefixOf(localMessages, remoteSession.messages)
              ) {
                try {
                  const localBranchSnapshot = archiveBranchSnapshot(localBranch, localMessages);
                  const savedBackup = await saveTavernAutoBackupAsync(
                    item.id,
                    '云同步冲突自动留存',
                    localMessages,
                    localBranch.activeSessionId,
                    localBranchSnapshot,
                  );
                  if (savedBackup) result.conflictsPreserved += 1;
                } catch {}
              }
              if (typeof localStorage !== 'undefined') {
                try { localStorage.removeItem(`ycy_tavern_explicit_reset_${item.id}`); } catch {}
              }
              if (!await store.saveSessionAsync(item.id, remoteSession.messages, 'remote')) throw new Error('会话未能落盘');
              const normalizedRemoteBranch = remoteSession.branchLibrary
                ? normalizeBranchLibrary(remoteSession.branchLibrary)
                : null;
              if (normalizedRemoteBranch) {
                const branchToSave = mode === 'merge'
                  ? mergeImportedBranchLibrary(normalizedRemoteBranch, localBranch)
                  : normalizedRemoteBranch;
                if (!await saveBranchLibraryAsync(item.id, reconcileBranchLibrary(branchToSave, remoteSession.messages), 'remote')) throw new Error('分支库未能落盘');
              }
              if (remoteSession.memory) {
                runWithoutSyncEcho(() => store.saveMemory(item.id, remoteSession.memory));
                if (!normalizedRemoteBranch) {
                  const existingBranch = await loadBranchLibraryAsync(item.id, remoteSession.memory, remoteSession.messages);
                  const updatedBranch = reconcileBranchLibrary(
                    replaceActiveBranchMemory(existingBranch, remoteSession.memory),
                    remoteSession.messages,
                  );
                  if (!await saveBranchLibraryAsync(item.id, updatedBranch, 'remote')) throw new Error('分支库未能落盘');
                }
              }
              if (remoteSession.authorNote) runWithoutSyncEcho(() => store.saveAuthorNote(item.id, remoteSession.authorNote));
              if (remoteSession.groupScene?.participantIds) {
                runWithoutSyncEcho(() => store.saveGroupScene(item.id, remoteSession.groupScene.participantIds));
              }
              if (Array.isArray(remoteSession.chatWorldbookIds)) {
                runWithoutSyncEcho(() => saveChatWorldbookIds(item.id, remoteSession.chatWorldbookIds));
              }
              result.sessionsRestored += 1;
              nextHashes[key] = await computeDeterministicHashAsync('session', remoteSession);
              restoredKeys.add(key);
              nextMessageCounts[key] = mode === 'overwrite'
                ? remoteSession.messages.length
                : Math.max(Number(nextMessageCounts[key] || 0), remoteSession.messages.length);
            } else {
              result.skipped += 1;
            }
            continue;
          }

          if (item.kind === 'archive') {
            const remoteArchivePayload = decrypted as SyncedArchivePayload;
            const remoteArchives = Array.isArray(remoteArchivePayload?.archives) ? remoteArchivePayload.archives : [];
            if (remoteArchives.length === 0) {
              result.skipped += 1;
              continue;
            }
            if (mode === 'overwrite') {
              if (!await store.replaceChatArchivesFromSyncAsync(item.id, remoteArchives)) throw new Error('存档未能落盘');
              result.archivesRestored += remoteArchives.length;
              restoredKeys.add(key);
              nextHashes[key] = await computeDeterministicHashAsync('archive', remoteArchivePayload);
              nextMessageCounts[key] = remoteArchives.length;
            } else {
              const merged = await store.mergeChatArchivesFromSyncAsync(item.id, remoteArchives);
              result.archivesRestored += merged.imported;
              result.archivesSkippedFull += merged.skippedFull;
              if (merged.imported > 0) {
                restoredKeys.add(key);
                if (merged.matchesRemote) nextHashes[key] = await computeDeterministicHashAsync('archive', remoteArchivePayload);
                nextMessageCounts[key] = Math.max(Number(nextMessageCounts[key] || 0), (await store.getChatArchivesAsync(item.id)).length);
              }
              else result.skipped += 1;
            }
            continue;
          }

          if (item.kind === 'worldbooks') {
            const remoteBooks = Array.isArray(decrypted) ? decrypted as TavernWorldbook[] : [];
            if (mode === 'overwrite') {
              const accepted = runWithoutSyncEcho(() => saveTavernWorldbooks(remoteBooks));
              const pending = await waitForLargeTavernWriteAsync(TAVERN_WORLDBOOK_STORAGE_KEY);
              const durable = accepted && (!pending || pending.persisted);
              if (!durable) {
                throw new Error('世界书本地落盘失败，未推进同步状态');
              }
              result.worldbooksRestored += remoteBooks.length;
              restoredKeys.add(key);
              nextHashes[key] = await computeDeterministicHashAsync('worldbooks', remoteBooks);
            } else {
              const localBooks = loadTavernWorldbooks();
              const byId = new Map(localBooks.map((book) => [book.id, book]));
              let changed = 0;
              for (const remoteBook of remoteBooks) {
                if (!remoteBook?.id) continue;
                const local = byId.get(remoteBook.id);
                if (!local || Number(remoteBook.updatedAt || 0) > Number(local.updatedAt || 0)) {
                  byId.set(remoteBook.id, remoteBook);
                  changed += 1;
                }
              }
              if (changed > 0) {
                const accepted = runWithoutSyncEcho(() => saveTavernWorldbooks([...byId.values()]));
                const pending = await waitForLargeTavernWriteAsync(TAVERN_WORLDBOOK_STORAGE_KEY);
                const durable = accepted && (!pending || pending.persisted);
                if (!durable) {
                  throw new Error('合并世界书本地落盘失败，未推进同步状态');
                }
                result.worldbooksRestored += changed;
                if (localBooks.length === 0) {
                  nextHashes[key] = await computeDeterministicHashAsync('worldbooks', remoteBooks);
                }
              } else {
                result.skipped += 1;
              }
            }
            continue;
          }

          if (item.kind === 'presets') {
            const remotePresets = decrypted as SyncedPresetsPayload;
            if (!remotePresets || typeof remotePresets !== 'object') {
              result.skipped += 1;
              continue;
            }
            const verifyLargeSave = async (accepted: boolean, storageKey: string, label: string) => {
              const pending = await waitForLargeTavernWriteAsync(storageKey);
              if (!accepted || (pending && !pending.persisted)) {
                throw new Error(`${label}本地落盘失败，未推进同步状态`);
              }
            };
            if (mode === 'overwrite') {
              if (remotePresets.jailbreakConfig) {
                const jbRes = runWithoutSyncEcho(() => trySaveTavernJailbreakConfig(remotePresets.jailbreakConfig));
                await verifyLargeSave(jbRes.persisted, TAVERN_JAILBREAK_STORAGE_KEY, '破甲配置');
              }
              if (Array.isArray(remotePresets.quickReplySets)) {
                const qrOk = runWithoutSyncEcho(() => saveTavernQuickReplySets(remotePresets.quickReplySets));
                await verifyLargeSave(qrOk, TAVERN_QUICK_REPLIES_STORAGE_KEY, '快捷回复');
              }
              if (Array.isArray(remotePresets.globalRegexScripts)) {
                const rxOk = runWithoutSyncEcho(() => saveGlobalStRegexScripts(remotePresets.globalRegexScripts));
                await verifyLargeSave(rxOk, TAVERN_ST_REGEX_STORAGE_KEY, '全局正则');
              }
              if (remotePresets.playerProfile) {
                runWithoutSyncEcho(() => store.importPlayerProfile(remotePresets.playerProfile));
              }
              if (remotePresets.generationConfig) {
                runWithoutSyncEcho(() => store.saveGenerationConfig(remotePresets.generationConfig));
              }
              if (remotePresets.utilityModelConfig) {
                const remoteUtilCfg = remotePresets.utilityModelConfig;
                runWithoutSyncEcho(() => saveTavernUtilityModelConfig(remoteUtilCfg));
              }
              if (remotePresets.cardOverrides && typeof remotePresets.cardOverrides === 'object') {
                const remoteOvMap = remotePresets.cardOverrides;
                runWithoutSyncEcho(() => replaceTavernCardOverridesMap(remoteOvMap));
              }
              if (Array.isArray(remotePresets.sceneBackgrounds)) {
                const remoteBgs = remotePresets.sceneBackgrounds;
                const bgOk = runWithoutSyncEcho(() => saveTavernBackgrounds(remoteBgs));
                await verifyLargeSave(bgOk, TAVERN_BACKGROUND_LIBRARY_KEY, '场景背景库');
              }
              if (typeof remotePresets.autoBgSwitch === 'boolean') {
                const remoteAutoBg = remotePresets.autoBgSwitch;
                runWithoutSyncEcho(() => setAutoBackgroundSwitchEnabled(remoteAutoBg));
              }
              if (Array.isArray(remotePresets.dataBankDocs)) {
                const dbMod = await import('./tavernDataBank');
                const dbOk = await runWithoutSyncEchoAsync(() => dbMod.saveTavernDataBankDocsAsync(remotePresets.dataBankDocs as any));
                if (!dbOk) throw new Error('Data Bank 资料库本地落盘失败，未推进同步状态');
              }
              if (remotePresets.globalVariables && typeof remotePresets.globalVariables === 'object' && !Array.isArray(remotePresets.globalVariables)) {
                const varMod = await import('./tavernVariables');
                runWithoutSyncEcho(() => varMod.saveGlobalTavernVariables(remotePresets.globalVariables!));
              }
              if (Array.isArray(remotePresets.groupTemplates)) {
                try {
                  localStorage.setItem('ycy_tavern_group_template_v1', JSON.stringify(remotePresets.groupTemplates.slice(0, 60)));
                } catch {}
              }
              if (Array.isArray(remotePresets.authorNoteTemplates)) {
                try {
                  localStorage.setItem('ycy_tavern_an_templates_v1', JSON.stringify(remotePresets.authorNoteTemplates.slice(0, 60)));
                } catch {}
              }
              if (Array.isArray(remotePresets.quickMenuPins)) {
                try {
                  const cleanPins = [...new Set(remotePresets.quickMenuPins.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))].slice(0, 24);
                  localStorage.setItem('ycy_tavern_quick_menu_pins_v1', JSON.stringify(cleanPins));
                } catch {}
              }
              if (remotePresets.reasoningTemplate && typeof remotePresets.reasoningTemplate === 'object' && !Array.isArray(remotePresets.reasoningTemplate)) {
                try { localStorage.setItem('ycy_tavern_reasoning_template_v1', JSON.stringify(remotePresets.reasoningTemplate)); } catch {}
              }
              if (Array.isArray(remotePresets.regexPresets)) {
                try { localStorage.setItem('ycy_tavern_regex_presets_v1', JSON.stringify(remotePresets.regexPresets.slice(0, 80))); } catch {}
              }
              if (Array.isArray(remotePresets.phraseSnippets)) {
                try { localStorage.setItem('ycy_tavern_phrase_snippets_v1', JSON.stringify(remotePresets.phraseSnippets.slice(0, 200))); } catch {}
              }
              if (remotePresets.chatPersonaLock && typeof remotePresets.chatPersonaLock === 'object' && !Array.isArray(remotePresets.chatPersonaLock)) {
                try { localStorage.setItem('ycy_tavern_chat_persona_lock_v1', JSON.stringify(remotePresets.chatPersonaLock)); } catch {}
              }
              if (remotePresets.chatSysprompt && typeof remotePresets.chatSysprompt === 'object' && !Array.isArray(remotePresets.chatSysprompt)) {
                try { localStorage.setItem('ycy_tavern_chat_sysprompt_v1', JSON.stringify(remotePresets.chatSysprompt)); } catch {}
              }
              if (remotePresets.chatExampleOverrides && typeof remotePresets.chatExampleOverrides === 'object' && !Array.isArray(remotePresets.chatExampleOverrides)) {
                try { localStorage.setItem('ycy_tavern_chat_example_overrides_v1', JSON.stringify(remotePresets.chatExampleOverrides)); } catch {}
              }
              if (remotePresets.chatFieldOverrides && typeof remotePresets.chatFieldOverrides === 'object' && !Array.isArray(remotePresets.chatFieldOverrides)) {
                try { localStorage.setItem('ycy_tavern_chat_field_overrides_v1', JSON.stringify(remotePresets.chatFieldOverrides)); } catch {}
              }
              if (remotePresets.tagStyles && typeof remotePresets.tagStyles === 'object' && !Array.isArray(remotePresets.tagStyles)) {
                try { localStorage.setItem('ycy_tavern_tag_styles_v1', JSON.stringify(remotePresets.tagStyles)); } catch {}
              }
              if (remotePresets.cardThemes && typeof remotePresets.cardThemes === 'object' && !Array.isArray(remotePresets.cardThemes)) {
                try { localStorage.setItem('ycy_tavern_card_themes_v1', JSON.stringify(remotePresets.cardThemes)); } catch {}
              }
              if (Array.isArray(remotePresets.customLogitBiasPresets)) {
                try { localStorage.setItem('ycy_tavern_custom_logit_bias_presets_v1', JSON.stringify(remotePresets.customLogitBiasPresets.slice(0, 60))); } catch {}
              }
            } else {
              const mergeItemsByUpdatedAt = <T extends { id: string; updatedAt?: number }>(
                localList: readonly T[],
                remoteList: readonly T[],
              ): { merged: T[]; changed: boolean } => {
                const merged = [...localList];
                const idxById = new Map(merged.map((item, idx) => [item.id, idx]));
                let changed = false;
                for (const r of remoteList) {
                  if (!r || typeof r.id !== 'string') continue;
                  const idx = idxById.get(r.id);
                  if (idx === undefined) {
                    idxById.set(r.id, merged.length);
                    merged.push(r);
                    changed = true;
                  } else if (typeof r.updatedAt === 'number' && r.updatedAt > (merged[idx].updatedAt || 0)) {
                    merged[idx] = r;
                    changed = true;
                  }
                }
                return { merged, changed };
              };
              if (remotePresets.jailbreakConfig) {
                const localJb = loadTavernJailbreakConfig();
                const { merged, changed } = mergeItemsByUpdatedAt(
                  localJb.presets,
                  (remotePresets.jailbreakConfig.presets || []).filter((p) => p && typeof p.id === 'string'),
                );
                if (changed) {
                  const jbRes = runWithoutSyncEcho(() => trySaveTavernJailbreakConfig({
                    ...localJb,
                    presets: merged,
                  }));
                  await verifyLargeSave(jbRes.persisted, TAVERN_JAILBREAK_STORAGE_KEY, '破甲配置');
                }
              }
              if (Array.isArray(remotePresets.quickReplySets)) {
                const localQr = loadTavernQuickReplySets();
                const { merged, changed } = mergeItemsByUpdatedAt(
                  localQr,
                  remotePresets.quickReplySets.filter((s) => s && typeof s.id === 'string'),
                );
                if (changed) {
                  const qrOk = runWithoutSyncEcho(() => saveTavernQuickReplySets(merged));
                  await verifyLargeSave(qrOk, TAVERN_QUICK_REPLIES_STORAGE_KEY, '快捷回复');
                }
              }
              if (Array.isArray(remotePresets.globalRegexScripts)) {
                const localRx = loadGlobalStRegexScripts();
                const { merged, changed } = mergeItemsByUpdatedAt(
                  localRx as Array<typeof localRx[number] & { updatedAt?: number }>,
                  remotePresets.globalRegexScripts.filter((s) => s && typeof s.id === 'string') as Array<typeof localRx[number] & { updatedAt?: number }>,
                );
                if (changed) {
                  const rxOk = runWithoutSyncEcho(() => saveGlobalStRegexScripts(merged));
                  await verifyLargeSave(rxOk, TAVERN_ST_REGEX_STORAGE_KEY, '全局正则');
                }
              }
              if (remotePresets.playerProfile) {
                const localProfile = store.getPlayerProfile();
                const existingIds = new Set((localProfile.presets || []).map((p) => p.id));
                const missingPlayerPresets = (remotePresets.playerProfile.presets || []).filter(
                  (p) => p && typeof p.id === 'string' && !existingIds.has(p.id),
                );
                const mergedIdentity = localProfile.identity?.trim()
                  ? localProfile.identity
                  : (remotePresets.playerProfile.identity || '');
                if (missingPlayerPresets.length > 0 || (!localProfile.identity?.trim() && mergedIdentity)) {
                  runWithoutSyncEcho(() => store.importPlayerProfile({
                    identity: mergedIdentity,
                    presets: [...(localProfile.presets || []), ...missingPlayerPresets],
                  }));
                }
              }
              if (remotePresets.cardOverrides && typeof remotePresets.cardOverrides === 'object') {
                const localOv = loadTavernCardOverridesMap();
                for (const [cid, ov] of Object.entries(remotePresets.cardOverrides)) {
                  if (!localOv[cid]) runWithoutSyncEcho(() => saveTavernCardOverride(cid, ov));
                }
              }
              if (Array.isArray(remotePresets.sceneBackgrounds) && remotePresets.sceneBackgrounds.length > 0) {
                const localBgs = loadTavernBackgrounds();
                const { merged, changed } = mergeItemsByUpdatedAt(
                  localBgs as Array<typeof localBgs[number] & { updatedAt?: number }>,
                  remotePresets.sceneBackgrounds.filter((b) => b && typeof b.id === 'string') as Array<typeof localBgs[number] & { updatedAt?: number }>,
                );
                if (changed) {
                  const bgOk = runWithoutSyncEcho(() => saveTavernBackgrounds(merged));
                  await verifyLargeSave(bgOk, TAVERN_BACKGROUND_LIBRARY_KEY, '场景背景库');
                }
              }
              if (Array.isArray(remotePresets.dataBankDocs) && remotePresets.dataBankDocs.length > 0) {
                const dbMod = await import('./tavernDataBank');
                const localDocs = dbMod.loadTavernDataBankDocs();
                const { merged, changed } = mergeItemsByUpdatedAt(
                  localDocs,
                  (remotePresets.dataBankDocs as any[]).filter((d) => d && typeof d.id === 'string'),
                );
                if (changed) {
                  const dbOk = await runWithoutSyncEchoAsync(() => dbMod.saveTavernDataBankDocsAsync(merged));
                  if (!dbOk) throw new Error('Data Bank 资料库合并落盘失败，未推进同步状态');
                }
              }
              if (remotePresets.globalVariables && typeof remotePresets.globalVariables === 'object' && !Array.isArray(remotePresets.globalVariables)) {
                const varMod = await import('./tavernVariables');
                const localGlobals = varMod.loadGlobalTavernVariables();
                let changed = false;
                const mergedGlobals = { ...localGlobals };
                for (const [vk, vv] of Object.entries(remotePresets.globalVariables)) {
                  if (typeof vv === 'string' && !(vk in mergedGlobals)) {
                    mergedGlobals[vk] = vv;
                    changed = true;
                  }
                }
                if (changed) runWithoutSyncEcho(() => varMod.saveGlobalTavernVariables(mergedGlobals));
              }
              if (Array.isArray(remotePresets.groupTemplates) && remotePresets.groupTemplates.length > 0) {
                try {
                  const localList = JSON.parse(localStorage.getItem('ycy_tavern_group_template_v1') || '[]');
                  const base = Array.isArray(localList) ? localList : [];
                  const seen = new Set(base.map((it: any) => String(it?.id || it?.name || '')));
                  const merged = [...base];
                  for (const r of remotePresets.groupTemplates as any[]) {
                    const k = String(r?.id || r?.name || '');
                    if (k && !seen.has(k)) { seen.add(k); merged.push(r); }
                  }
                  localStorage.setItem('ycy_tavern_group_template_v1', JSON.stringify(merged.slice(0, 60)));
                } catch {}
              }
              if (Array.isArray(remotePresets.authorNoteTemplates) && remotePresets.authorNoteTemplates.length > 0) {
                try {
                  const localList = JSON.parse(localStorage.getItem('ycy_tavern_an_templates_v1') || '[]');
                  const base = Array.isArray(localList) ? localList : [];
                  const seen = new Set(base.map((it: any) => String(it?.id || it?.title || '')));
                  const merged = [...base];
                  for (const r of remotePresets.authorNoteTemplates as any[]) {
                    const k = String(r?.id || r?.title || '');
                    if (k && !seen.has(k)) { seen.add(k); merged.push(r); }
                  }
                  localStorage.setItem('ycy_tavern_an_templates_v1', JSON.stringify(merged.slice(0, 60)));
                } catch {}
              }
              if (Array.isArray(remotePresets.quickMenuPins) && remotePresets.quickMenuPins.length > 0) {
                try {
                  const localList = JSON.parse(localStorage.getItem('ycy_tavern_quick_menu_pins_v1') || '[]');
                  const base = Array.isArray(localList) ? localList.filter((x: unknown): x is string => typeof x === 'string') : [];
                  const merged = [...new Set([...base, ...remotePresets.quickMenuPins.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)])].slice(0, 24);
                  localStorage.setItem('ycy_tavern_quick_menu_pins_v1', JSON.stringify(merged));
                } catch {}
              }
              if (remotePresets.reasoningTemplate && typeof remotePresets.reasoningTemplate === 'object' && !Array.isArray(remotePresets.reasoningTemplate)) {
                try {
                  if (!localStorage.getItem('ycy_tavern_reasoning_template_v1')) {
                    localStorage.setItem('ycy_tavern_reasoning_template_v1', JSON.stringify(remotePresets.reasoningTemplate));
                  }
                } catch {}
              }
              const mergeLocalArrayById = (storageKey: string, remoteArr: unknown[] | undefined, maxLen: number) => {
                if (!Array.isArray(remoteArr) || remoteArr.length === 0) return;
                try {
                  const localList = JSON.parse(localStorage.getItem(storageKey) || '[]');
                  const base = Array.isArray(localList) ? localList : [];
                  const seen = new Set(base.map((it: any) => String(it?.id || it?.name || it?.title || '')));
                  const merged = [...base];
                  for (const r of remoteArr as any[]) {
                    const k = String(r?.id || r?.name || r?.title || '');
                    if (k && !seen.has(k)) { seen.add(k); merged.push(r); }
                  }
                  localStorage.setItem(storageKey, JSON.stringify(merged.slice(0, maxLen)));
                } catch {}
              };
              const mergeLocalMapMissingKeys = (storageKey: string, remoteMap: Record<string, unknown> | undefined) => {
                if (!remoteMap || typeof remoteMap !== 'object' || Array.isArray(remoteMap)) return;
                try {
                  const localObj = JSON.parse(localStorage.getItem(storageKey) || '{}');
                  const merged = (localObj && typeof localObj === 'object' && !Array.isArray(localObj)) ? { ...localObj } : {};
                  let changed = false;
                  for (const [k, v] of Object.entries(remoteMap)) {
                    if (!(k in merged)) { merged[k] = v; changed = true; }
                  }
                  if (changed) localStorage.setItem(storageKey, JSON.stringify(merged));
                } catch {}
              };
              mergeLocalArrayById('ycy_tavern_regex_presets_v1', remotePresets.regexPresets, 80);
              mergeLocalArrayById('ycy_tavern_phrase_snippets_v1', remotePresets.phraseSnippets, 200);
              mergeLocalArrayById('ycy_tavern_custom_logit_bias_presets_v1', remotePresets.customLogitBiasPresets, 60);
              mergeLocalMapMissingKeys('ycy_tavern_chat_persona_lock_v1', remotePresets.chatPersonaLock);
              mergeLocalMapMissingKeys('ycy_tavern_chat_sysprompt_v1', remotePresets.chatSysprompt);
              mergeLocalMapMissingKeys('ycy_tavern_chat_example_overrides_v1', remotePresets.chatExampleOverrides);
              mergeLocalMapMissingKeys('ycy_tavern_chat_field_overrides_v1', remotePresets.chatFieldOverrides);
              mergeLocalMapMissingKeys('ycy_tavern_tag_styles_v1', remotePresets.tagStyles);
              mergeLocalMapMissingKeys('ycy_tavern_card_themes_v1', remotePresets.cardThemes);
            }
            result.presetsRestored += 1;
            restoredKeys.add(key);
            if (mode === 'overwrite') {
              nextHashes[key] = await computeDeterministicHashAsync('presets', remotePresets);
            }
          }
        } catch (error) {
          result.failed += 1;
          result.ok = false;
          result.errors.push(`${key}: ${error instanceof Error ? error.message : '解密或恢复失败'}`);
        }
      }
    }

    if ((result.sessionsRestored > 0 || result.archivesRestored > 0) && typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent(TAVERN_CARDS_CHANGED_EVENT));
      } catch {}
    }

    setLiveProgress('');
    const latestAfterPull = loadTavernNasSyncState();
    const restoredSameVersion = (k: string) => restoredKeys.has(k) && applyVersions.get(k) === (keyMutationVersions.get(k) || 0);
    const cleanedPendingDeletes = mode === 'overwrite'
      ? latestAfterPull.pendingDeletes.filter((k) => !restoredSameVersion(k)) : latestAfterPull.pendingDeletes;
    const cleanedPendingKeys = mode === 'overwrite'
      ? latestAfterPull.pendingKeys.filter((k) => !restoredSameVersion(k))
      : latestAfterPull.pendingKeys;
    saveTavernNasSyncState({
      lastSyncAt: Date.now(),
      lastStatus: result.failed === 0 ? 'ok' : 'error',
      lastError: result.errors[0] || '',
      itemHashes: nextHashes,
      itemMessageCounts: nextMessageCounts,
      pendingKeys: cleanedPendingKeys,
      pendingDeletes: cleanedPendingDeletes,
      remoteItemCount: entries.length,
      targetFingerprint,
    });
    return result;
  } catch (error) {
    setLiveProgress('');
    const msg = error instanceof Error ? error.message : '拉取恢复失败';
    saveTavernNasSyncState({ lastStatus: 'error', lastError: msg });
    return { ...result, ok: false, failed: result.failed + 1, errors: [...result.errors, msg] };
  }
  })();

  activePullPromise = task;
  try {
    return await task;
  } finally {
    if (activePullPromise === task) {
      activePullPromise = null;
      activePullMode = null;
    }
  }
};

// ---------------- 实时防抖同步调度器 ----------------

let realtimeStarted = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

export const queueTavernSyncMutation = (detail: Pick<TavernSyncMutationDetail, 'kind' | 'id' | 'action'>) => {
  const config = loadTavernNasSyncConfig();
  if (!config.enabled || !isKindEnabled(config.scope, detail.kind)) return;

  const key = makeSyncItemKey(detail.kind, detail.id);
  if (!parseSyncItemKey(key)) return;

  const state = loadTavernNasSyncState();
  const pendingKeys = new Set(state.pendingKeys);
  const pendingDeletes = new Set(state.pendingDeletes);

  if (detail.action === 'delete') {
    if (!config.allowRemoteDelete || detail.kind === 'session' || detail.kind === 'archive') {
      // 清空聊天记录或关闭远端删除时，绝不将删除指令入队，完整保留 NAS 备份
      return;
    }
    pendingKeys.delete(key);
    pendingDeletes.add(key);
    keyMutationVersions.set(key, (keyMutationVersions.get(key) || 0) + 1);
  } else {
    pendingDeletes.delete(key);
    pendingKeys.add(key);
    keyMutationVersions.set(key, (keyMutationVersions.get(key) || 0) + 1);
  }

  saveTavernNasSyncState({
    pendingKeys: [...pendingKeys],
    pendingDeletes: [...pendingDeletes],
  });

  if (!config.realtimeAutoSync) return;
  scheduleDebouncedSync(config.debounceMs);
};

const scheduleDebouncedSync = (delayMs: number) => {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    const config = loadTavernNasSyncConfig();
    if (!config.enabled || !config.realtimeAutoSync) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    void pushTavernDataToNas({ fullScan: false });
  }, delayMs);
};

export const startTavernRealtimeSync = (): (() => void) => {
  if (realtimeStarted || typeof window === 'undefined') return () => {};
  realtimeStarted = true;

  const onMutation = (event: Event) => {
    const detail = (event as CustomEvent<TavernSyncMutationDetail>).detail;
    if (!detail?.kind || !detail?.id) return;
    queueTavernSyncMutation(detail);
  };
  const onWorldbooksChanged = () => {
    if (isSuppressingSyncEcho()) return;
    queueTavernSyncMutation({ kind: 'worldbooks', id: 'all', action: 'upsert' });
  };
  const onJailbreakChanged = () => {
    if (isSuppressingSyncEcho()) return;
    queueTavernSyncMutation({ kind: 'presets', id: 'all', action: 'upsert' });
  };
  const onOnline = () => {
    const config = loadTavernNasSyncConfig();
    const state = loadTavernNasSyncState();
    if (config.enabled && config.realtimeAutoSync && (state.pendingKeys.length > 0 || state.pendingDeletes.length > 0)) {
      scheduleDebouncedSync(1200);
    }
  };

  window.addEventListener(TAVERN_SYNC_MUTATION_EVENT, onMutation);
  window.addEventListener(TAVERN_WORLDBOOKS_CHANGED_EVENT, onWorldbooksChanged);
  window.addEventListener(TAVERN_JAILBREAK_EVENT, onJailbreakChanged);
  window.addEventListener('online', onOnline);

  return () => {
    realtimeStarted = false;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    window.removeEventListener(TAVERN_SYNC_MUTATION_EVENT, onMutation);
    window.removeEventListener(TAVERN_WORLDBOOKS_CHANGED_EVENT, onWorldbooksChanged);
    window.removeEventListener(TAVERN_JAILBREAK_EVENT, onJailbreakChanged);
    window.removeEventListener('online', onOnline);
  };
};
