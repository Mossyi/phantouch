import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { createSseParser } from '../ai/sseParser';
import { parseCustomModelApiBaseUrl } from '../apiBaseUrl';
import { isTavernExtensionSubsystemPaused } from './tavernExtensionMaster';

export const TAVERN_MCP_SERVERS_KEY = 'ycy_tavern_mcp_servers_v1';
export const MAX_TAVERN_MCP_SERVERS = 8;
export const MAX_MCP_TOOLS_PER_SERVER = 20;

export interface TavernMcpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface TavernMcpServerConfig {
  id: string;
  name: string;
  slug: string;
  url: string;
  enabled: boolean;
  /** 可选 Authorization Header 值（如 `Bearer xxx`），默认不落盘除非 rememberAuth=true */
  authHeader?: string;
  rememberAuth?: boolean;
  discoveredTools: TavernMcpToolDef[];
  lastSyncedAt?: number;
}

const transientMcpAuth = new Map<string, { auth: string; origin: string }>();

const sanitizeSlug = (raw: string, fallback: string): string => {
  const s = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return s || fallback;
};

const getOrigin = (url: string): string => {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
};

const normalizeToolDef = (value: unknown): TavernMcpToolDef | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const name = typeof raw.name === 'string' && /^[a-zA-Z0-9_.-]{1,64}$/.test(raw.name.trim())
    ? raw.name.trim()
    : '';
  if (!name) return null;
  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, 400) : `Remote MCP tool ${name}`;
  const rawSchema = raw.inputSchema && typeof raw.inputSchema === 'object' && !Array.isArray(raw.inputSchema)
    ? raw.inputSchema as Record<string, unknown>
    : null;
  const inputSchema: Record<string, unknown> = rawSchema && typeof rawSchema.type === 'string' && rawSchema.type.trim()
    ? (rawSchema.type === 'object' && (!rawSchema.properties || typeof rawSchema.properties !== 'object')
        ? { ...rawSchema, properties: {} }
        : rawSchema)
    : { type: 'object', properties: {}, ...(rawSchema || {}) };
  return { name, description, inputSchema };
};

export const normalizeTavernMcpServer = (
  value: unknown,
  index = 0,
  prevServer?: TavernMcpServerConfig,
): TavernMcpServerConfig | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const safeUrl = parseCustomModelApiBaseUrl(raw.url);
  if (!safeUrl) return null;
  const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(raw.id.trim())
    ? raw.id.trim()
    : `mcp_${Date.now().toString(36)}_${index}`;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 50) : `MCP 服务 ${index + 1}`;
  const slug = sanitizeSlug(typeof raw.slug === 'string' && raw.slug.trim() ? raw.slug : name, `srv_${index + 1}`);
  const originChanged = Boolean(prevServer && getOrigin(prevServer.url) !== getOrigin(safeUrl));
  const rememberAuth = !originChanged && raw.rememberAuth === true;
  const rawAuth = !originChanged && typeof raw.authHeader === 'string'
    ? raw.authHeader.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 400)
    : '';
  const discoveredTools = Array.isArray(raw.discoveredTools)
    ? raw.discoveredTools.map(normalizeToolDef).filter((t): t is TavernMcpToolDef => Boolean(t)).slice(0, MAX_MCP_TOOLS_PER_SERVER)
    : [];
  const lastSyncedAt = Number.isFinite(Number(raw.lastSyncedAt)) && Number(raw.lastSyncedAt) > 0
    ? Math.round(Number(raw.lastSyncedAt))
    : undefined;
  return {
    id,
    name,
    slug,
    url: safeUrl,
    enabled: raw.enabled !== false,
    ...(rawAuth ? { authHeader: rawAuth } : {}),
    rememberAuth,
    discoveredTools,
    ...(lastSyncedAt ? { lastSyncedAt } : {}),
  };
};

export const loadTavernMcpServers = (): TavernMcpServerConfig[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(TAVERN_MCP_SERVERS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .slice(0, MAX_TAVERN_MCP_SERVERS)
      .map((item, idx) => {
        const norm = normalizeTavernMcpServer(item, idx);
        if (!norm) return null;
        const memEntry = transientMcpAuth.get(norm.id);
        const memAuth = memEntry && memEntry.origin === getOrigin(norm.url) ? memEntry.auth : '';
        return memAuth && !norm.authHeader ? { ...norm, authHeader: memAuth } : norm;
      })
      .filter((s): s is TavernMcpServerConfig => Boolean(s));
  } catch {
    return [];
  }
};

export const saveTavernMcpServers = (servers: readonly TavernMcpServerConfig[]): TavernMcpServerConfig[] => {
  const prevById = new Map(loadTavernMcpServers().map((s) => [s.id, s]));
  const normalized = servers
    .slice(0, MAX_TAVERN_MCP_SERVERS)
    .map((s, idx) => normalizeTavernMcpServer(s, idx, prevById.get(s.id)))
    .filter((s): s is TavernMcpServerConfig => Boolean(s));

  const activeIds = new Set(normalized.map((s) => s.id));
  for (const id of [...transientMcpAuth.keys()]) {
    if (!activeIds.has(id)) transientMcpAuth.delete(id);
  }
  // Wave 66: 清理已删除或 URL/鉴权变更服务器的 MCP 会话缓存，避免复用陈旧会话
  const changedOrRemovedIds = new Set<string>();
  for (const [prevId, prevSrv] of prevById.entries()) {
    const nextSrv = normalized.find((s) => s.id === prevId);
    if (!nextSrv || nextSrv.url !== prevSrv.url || (nextSrv.authHeader || '') !== (prevSrv.authHeader || '')) {
      changedOrRemovedIds.add(prevId);
    }
  }
  if (changedOrRemovedIds.size > 0) {
    for (const cacheKey of [...mcpSessionCache.keys()]) {
      const prefixId = cacheKey.split('::')[0];
      if (changedOrRemovedIds.has(prefixId)) mcpSessionCache.delete(cacheKey);
    }
  }
  const toPersist = normalized.map((s) => {
    if (s.authHeader) transientMcpAuth.set(s.id, { auth: s.authHeader, origin: getOrigin(s.url) });
    else transientMcpAuth.delete(s.id);
    return {
      ...s,
      authHeader: s.rememberAuth ? (s.authHeader || '') : '',
    };
  });
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_MCP_SERVERS_KEY, JSON.stringify(toPersist));
    } catch {}
  }
  return normalized;
};

type McpRpcReply = { result?: unknown; error?: { code: number; message: string } };

const matchMcpReply = (raw: unknown, id: string): McpRpcReply | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.jsonrpc !== '2.0' || value.id !== id) return null;
  const hasResult = Object.prototype.hasOwnProperty.call(value, 'result');
  const hasError = Object.prototype.hasOwnProperty.call(value, 'error');
  if (hasResult === hasError) throw new Error('MCP 返回了无效的结果结构');
  if (hasError) {
    const e = value.error as McpRpcReply['error'];
    if (!e || !Number.isInteger(e.code) || typeof e.message !== 'string') throw new Error('MCP 返回了无效的错误结构');
    return { error: e };
  }
  return { result: value.result };
};

const readMcpReply = async (response: Response, id: string): Promise<McpRpcReply> => {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('MCP 返回空响应');
  const maxBytes = 512_000;
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = '';
  let reply: McpRpcReply | null = null;
  const isSse = /text\/event-stream/i.test(response.headers.get('content-type') || '');
  const parser = createSseParser((event) => {
    if (reply) return;
    let data: unknown;
    try { data = JSON.parse(event); } catch { return; }
    reply = matchMcpReply(data, id);
  }, maxBytes);
  try {
    while (!reply) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) throw new Error('MCP 响应超过大小限制');
        const chunk = decoder.decode(value, { stream: true });
        if (isSse) parser.push(chunk);
        else text += chunk;
      }
    }
    if (isSse) {
      const tail = decoder.decode();
      if (tail) parser.push(tail);
      parser.flush();
    } else {
      let parsed: unknown;
      try { parsed = JSON.parse(text + decoder.decode()); } catch { throw new Error('MCP 返回内容不是有效 JSON-RPC'); }
      reply = matchMcpReply(parsed, id);
    }
    if (!reply) throw new Error('MCP 未返回当前请求的有效响应');
    return reply;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
};

const MAX_MCP_RESPONSE_BYTES = 512_000;
const MCP_NATIVE_TIMEOUT_MS = 20_000;
const MCP_PROTOCOL_VERSION = '2025-03-26';
const MCP_SESSION_TTL_MS = 10 * 60 * 1000;
const MAX_MCP_LIST_PAGES = 5;

const hashMcpAuthFingerprint = (authHeader?: string): string => {
  const s = String(authHeader || '').trim();
  if (!s) return 'anon';
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
};

interface CachedMcpSession {
  url: string;
  sessionId?: string;
  initializedAt: number;
}

const mcpSessionCache = new Map<string, CachedMcpSession>();

export const clearTavernMcpSessionCache = (serverKey?: string): void => {
  if (!serverKey) {
    mcpSessionCache.clear();
    return;
  }
  mcpSessionCache.delete(serverKey);
};

const getMcpSessionCacheKey = (server: Pick<TavernMcpServerConfig, 'url' | 'authHeader'> & { id?: string }): string =>
  `${server.id || ''}::${server.url}::${hashMcpAuthFingerprint(server.authHeader)}`;

const extractHeaderCaseInsensitive = (
  headers: Headers | Record<string, string> | undefined,
  name: string,
): string | undefined => {
  if (!headers) return undefined;
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name) || undefined;
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers as Record<string, string>)) {
    if (k.toLowerCase() === lower && typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
};

const mcpSingleJsonRpcCall = async (
  safeUrl: string,
  headers: Record<string, string>,
  bodyObj: Record<string, unknown>,
  reqId: string | null,
  signal: AbortSignal,
): Promise<{ status: number; sessionId?: string; payload?: McpRpcReply; ok: boolean }> => {
  let resp: Response | null = null;
  try {
    resp = await fetch(safeUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyObj),
      signal,
    });
  } catch (fetchErr) {
    if (signal.aborted) throw fetchErr;
    const isNative = typeof Capacitor !== 'undefined' && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform();
    if (!isNative || typeof CapacitorHttp === 'undefined') throw fetchErr;
    const nativeResp = await CapacitorHttp.post({
      url: safeUrl,
      headers,
      data: bodyObj,
      responseType: 'text',
      connectTimeout: MCP_NATIVE_TIMEOUT_MS,
      readTimeout: MCP_NATIVE_TIMEOUT_MS,
    });
    if (signal.aborted) throw new DOMException('已取消 MCP 请求', 'AbortError');
    const status = Number(nativeResp?.status || 0);
    const sessionId = extractHeaderCaseInsensitive(nativeResp?.headers as Record<string, string> | undefined, 'mcp-session-id');
    if (status < 200 || status >= 300) {
      return { status, sessionId, ok: false };
    }
    if (reqId === null) {
      return { status, sessionId, ok: true };
    }
    const rawData = nativeResp?.data;
    const rawByteSize = typeof rawData === 'string'
      ? new TextEncoder().encode(rawData).byteLength
      : (rawData !== undefined ? new TextEncoder().encode(JSON.stringify(rawData)).byteLength : 0);
    if (rawByteSize > MAX_MCP_RESPONSE_BYTES) {
      throw new Error('MCP 响应超过大小限制');
    }
    let parsed: unknown = rawData;
    if (typeof rawData === 'string') {
      const trimmed = rawData.trim();
      if (trimmed.startsWith('data:') || trimmed.includes('\ndata:')) {
        let matched: McpRpcReply | null = null;
        const parser = createSseParser((eventData) => {
          if (matched) return;
          const raw = eventData.trim();
          if (!raw || raw === '[DONE]') return;
          try { matched = matchMcpReply(JSON.parse(raw), reqId); } catch {}
        }, MAX_MCP_RESPONSE_BYTES);
        parser.push(rawData);
        parser.flush();
        if (!matched) throw new Error('MCP 未返回当前请求的有效响应');
        return { status, sessionId, payload: matched, ok: true };
      }
      try { parsed = JSON.parse(trimmed); } catch { throw new Error('MCP 返回内容不是有效 JSON-RPC'); }
    }
    const matched = matchMcpReply(parsed, reqId);
    if (!matched) throw new Error('MCP 未返回当前请求的有效响应');
    return { status, sessionId, payload: matched, ok: true };
  }

  // Wave 66: readMcpReply 放在 fetch fallback catch 外，响应解析/超限报错绝不重放有副作用的 tools/call
  const sessionId = extractHeaderCaseInsensitive(resp.headers, 'mcp-session-id');
  if (!resp.ok) {
    return { status: resp.status, sessionId, ok: false };
  }
  if (reqId === null) {
    return { status: resp.status, sessionId, ok: true };
  }
  const payload = await readMcpReply(resp, reqId);
  return { status: resp.status, sessionId, payload, ok: true };
};

const ensureMcpSessionInitialized = async (
  server: Pick<TavernMcpServerConfig, 'url' | 'authHeader'> & { id?: string },
  safeUrl: string,
  baseHeaders: Record<string, string>,
  signal: AbortSignal,
  forceReinit = false,
): Promise<string | undefined> => {
  const cacheKey = getMcpSessionCacheKey(server);
  const existing = mcpSessionCache.get(cacheKey);
  if (!forceReinit && existing && existing.url === safeUrl && Date.now() - existing.initializedAt < MCP_SESSION_TTL_MS) {
    return existing.sessionId;
  }

  const initReqId = `ycy_init_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  let sessionId: string | undefined;
  try {
    const initResp = await mcpSingleJsonRpcCall(
      safeUrl,
      baseHeaders,
      {
        jsonrpc: '2.0',
        id: initReqId,
        method: 'initialize',
        params: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: 'Phantouch-Tavern', version: '1.1.335' },
        },
      },
      initReqId,
      signal,
    );
    if (initResp.sessionId) sessionId = initResp.sessionId;
    if (initResp.ok && !initResp.payload?.error) {
      const notifyHeaders = sessionId ? { ...baseHeaders, 'Mcp-Session-Id': sessionId } : baseHeaders;
      try {
        await mcpSingleJsonRpcCall(
          safeUrl,
          notifyHeaders,
          { jsonrpc: '2.0', method: 'notifications/initialized', params: {} },
          null,
          signal,
        );
      } catch {
        // notifications/initialized is best-effort for stateless servers
      }
    }
  } catch {
    // Fallback gracefully for legacy stateless JSON-RPC servers that don't implement `initialize`
  }

  mcpSessionCache.set(cacheKey, {
    url: safeUrl,
    sessionId,
    initializedAt: Date.now(),
  });
  return sessionId;
};

const mcpJsonRpcRequest = async (
  server: Pick<TavernMcpServerConfig, 'url' | 'authHeader'> & { id?: string },
  method: string,
  params: Record<string, unknown>,
  signal?: AbortSignal,
  timeoutMs = 12_000,
  options?: { eagerInitialize?: boolean },
): Promise<any> => {
  const safeUrl = parseCustomModelApiBaseUrl(server.url);
  if (!safeUrl) throw new Error('MCP Server 地址无效');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onOuterAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', onOuterAbort, { once: true });

  const makeReqId = () => `ycy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    const baseHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    const cleanAuth = typeof server.authHeader === 'string'
      ? server.authHeader.replace(/[\u0000-\u001f\u007f]/g, '').trim()
      : '';
    if (cleanAuth) {
      baseHeaders.Authorization = cleanAuth.includes(' ')
        ? cleanAuth
        : `Bearer ${cleanAuth}`;
    }

    const cacheKey = getMcpSessionCacheKey(server);
    const cached = mcpSessionCache.get(cacheKey);
    const hasFreshSession = Boolean(cached && cached.url === safeUrl && Date.now() - cached.initializedAt < MCP_SESSION_TTL_MS);
    let sessionId = options?.eagerInitialize
      ? await ensureMcpSessionInitialized(server, safeUrl, baseHeaders, controller.signal, false)
      : (hasFreshSession ? cached?.sessionId : undefined);
    const sendOnce = async (sid?: string) => {
      const reqId = makeReqId();
      const headers = sid ? { ...baseHeaders, 'Mcp-Session-Id': sid } : baseHeaders;
      return mcpSingleJsonRpcCall(
        safeUrl,
        headers,
        { jsonrpc: '2.0', id: reqId, method, params },
        reqId,
        controller.signal,
      );
    };

    let res = await sendOnce(sessionId);
    if (!res.ok && (res.status === 400 || res.status === 404)) {
      sessionId = await ensureMcpSessionInitialized(server, safeUrl, baseHeaders, controller.signal, true);
      res = await sendOnce(sessionId);
    }
    if (!res.ok) {
      throw new Error(`MCP HTTP ${res.status}`);
    }
    if (res.sessionId && res.sessionId !== sessionId) {
      mcpSessionCache.set(cacheKey, {
        url: safeUrl,
        sessionId: res.sessionId,
        initializedAt: Date.now(),
      });
    }
    if (!res.payload) throw new Error('MCP 未返回当前请求的有效响应');
    if (res.payload.error) throw new Error(res.payload.error.message);
    return res.payload.result;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
  }
};

export const discoverTavernMcpTools = async (
  server: TavernMcpServerConfig,
  signal?: AbortSignal,
): Promise<TavernMcpToolDef[]> => {
  const collected: TavernMcpToolDef[] = [];
  const seenNames = new Set<string>();
  let cursor: string | undefined;
  const seenCursors = new Set<string>();

  for (let page = 0; page < MAX_MCP_LIST_PAGES; page += 1) {
    const params = cursor ? { cursor } : {};
    const result = await mcpJsonRpcRequest(server, 'tools/list', params, signal, 10_000, { eagerInitialize: page === 0 });
    const rawTools = Array.isArray(result?.tools) ? result.tools : [];
    for (const raw of rawTools) {
      const normalized = normalizeToolDef(raw);
      if (!normalized || seenNames.has(normalized.name)) continue;
      seenNames.add(normalized.name);
      collected.push(normalized);
      if (collected.length >= MAX_MCP_TOOLS_PER_SERVER) return collected;
    }
    const nextCursor = typeof result?.nextCursor === 'string' && result.nextCursor.trim()
      ? result.nextCursor.trim()
      : '';
    if (!nextCursor || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }
  return collected;
};

export interface TavernMcpRoute {
  readonly serverId: string;
  readonly serverUrl: string;
  readonly toolName: string;
  readonly descriptor: string;
}

export const makeMcpNamespacedToolName = (serverId: string, toolName: string): string => {
  let hash = 0xcbf29ce484222325n;
  for (const char of JSON.stringify([serverId, toolName])) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0)!)) * 0x100000001b3n);
  }
  const label = toolName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  return 'mcp__' + label + '__' + hash.toString(16).padStart(16, '0');
};

export const captureTavernMcpRoutes = (
  servers: readonly TavernMcpServerConfig[] = loadTavernMcpServers(),
) => {
  const routes = new Map<string, TavernMcpRoute>();
  const definitions = new Map<string, Record<string, unknown>>();
  const duplicates = new Set<string>();
  if (!isTavernExtensionSubsystemPaused('mcp')) for (const server of servers) {
    if (!server.enabled) continue;
    for (const tool of server.discoveredTools) {
      const alias = makeMcpNamespacedToolName(server.id, tool.name);
      if (routes.has(alias)) {
        routes.delete(alias);
        definitions.delete(alias);
        duplicates.add(alias);
      }
      if (duplicates.has(alias)) continue;
      routes.set(alias, Object.freeze({
        serverId: server.id, serverUrl: server.url, toolName: tool.name, descriptor: JSON.stringify(tool),
      }));
      definitions.set(alias, { type: 'function', function: {
        name: alias, description: '[MCP:' + server.name + '] ' + tool.description,
        parameters: tool.inputSchema || { type: 'object', properties: {} },
      } });
    }
  }
  return { routes: routes as ReadonlyMap<string, TavernMcpRoute>, tools: [...definitions.values()] };
};

export const executeCapturedTavernMcpTool = async (
  name: string,
  args: Record<string, unknown>,
  routes: ReadonlyMap<string, TavernMcpRoute>,
  signal?: AbortSignal,
) => {
  const route = routes.get(name);
  const matching = route ? loadTavernMcpServers().filter((server) =>
    server.enabled && server.id === route.serverId && server.url === route.serverUrl
      && server.discoveredTools.some((tool) => tool.name === route.toolName && JSON.stringify(tool) === route.descriptor)
  ) : [];
  if (!route || matching.length !== 1 || signal?.aborted || isTavernExtensionSubsystemPaused('mcp')) {
    return { success: false, summary: '本回合的 MCP 工具已停用、变更或取消' };
  }
  return callTavernMcpTool(name, args, matching, signal, route);
};

export const isTavernMcpToolName = (name: string): boolean => name.startsWith('mcp__');

export const buildTavernMcpOpenAiTools = (
  servers: readonly TavernMcpServerConfig[] = loadTavernMcpServers(),
): Array<Record<string, unknown>> => captureTavernMcpRoutes(servers).tools;

export const callTavernMcpTool = async (
  namespacedName: string,
  args: Record<string, unknown>,
  servers: readonly TavernMcpServerConfig[] = loadTavernMcpServers(),
  signal?: AbortSignal,
  boundRoute?: TavernMcpRoute,
): Promise<{ success: boolean; summary: string }> => {
  if (isTavernExtensionSubsystemPaused('mcp')) {
    return { success: false, summary: 'MCP 外部工具子系统当前已在总控台中暂停' };
  }
  const route = boundRoute ?? captureTavernMcpRoutes(servers).routes.get(namespacedName);
  if (!route || signal?.aborted) return { success: false, summary: '未找到已启用且唯一的 MCP 工具' };
  for (const server of servers) {
    if (!server.enabled || server.id !== route.serverId || server.url !== route.serverUrl) continue;
    for (const tool of server.discoveredTools) {
      if (tool.name !== route.toolName || JSON.stringify(tool) !== route.descriptor) continue;
      try {
        const result = await mcpJsonRpcRequest(server, 'tools/call', {
          name: tool.name,
          arguments: args && typeof args === 'object' && !Array.isArray(args) ? args : {},
        }, signal, 12_000);
        const contentBlocks = Array.isArray(result?.content) ? result.content : [];
        const textParts = contentBlocks
          .map((block: any) => (typeof block?.text === 'string' ? block.text : (block ? JSON.stringify(block) : '')))
          .filter(Boolean);
        const summary = (textParts.join('\n') || (typeof result === 'string' ? result : JSON.stringify(result ?? {})))
          .trim()
          .slice(0, 4_000);
        return {
          success: result?.isError !== true,
          summary: summary || 'MCP 工具已执行（无返回文本）',
        };
      } catch (err) {
        return {
          success: false,
          summary: `MCP 工具「${tool.name}」执行失败：${err instanceof Error ? err.message : '网络或协议异常'}`,
        };
      }
    }
  }
  return { success: false, summary: `未找到已启用的 MCP 工具：${namespacedName}` };
};
