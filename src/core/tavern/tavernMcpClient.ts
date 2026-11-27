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

const transientMcpAuth = new Map<string, string>();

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
  const inputSchema = raw.inputSchema && typeof raw.inputSchema === 'object' && !Array.isArray(raw.inputSchema)
    ? raw.inputSchema as Record<string, unknown>
    : { type: 'object', properties: {} };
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
  const rawAuth = !originChanged && typeof raw.authHeader === 'string' ? raw.authHeader.trim().slice(0, 400) : '';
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
        const memAuth = transientMcpAuth.get(norm.id);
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

  const toPersist = normalized.map((s) => {
    if (s.authHeader) transientMcpAuth.set(s.id, s.authHeader);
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

const mcpJsonRpcRequest = async (
  server: Pick<TavernMcpServerConfig, 'url' | 'authHeader'>,
  method: string,
  params: Record<string, unknown>,
  signal?: AbortSignal,
  timeoutMs = 12_000,
): Promise<any> => {
  const safeUrl = parseCustomModelApiBaseUrl(server.url);
  if (!safeUrl) throw new Error('MCP Server 地址无效');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onOuterAbort = () => controller.abort();
  signal?.addEventListener('abort', onOuterAbort, { once: true });

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (server.authHeader?.trim()) {
      headers.Authorization = server.authHeader.trim().includes(' ')
        ? server.authHeader.trim()
        : `Bearer ${server.authHeader.trim()}`;
    }
    const resp = await fetch(safeUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `ycy_${Date.now().toString(36)}`,
        method,
        params,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`MCP HTTP ${resp.status}`);
    }
    const text = (await resp.text()).slice(0, 512_000);
    // 兼容标准 JSON-RPC 与 Streamable HTTP SSE (`data: {...}`)
    let payload: any = null;
    if (text.trim().startsWith('{')) {
      payload = JSON.parse(text);
    } else {
      const dataLines = text
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .filter((l) => l && l !== '[DONE]');
      for (let i = dataLines.length - 1; i >= 0; i -= 1) {
        try {
          payload = JSON.parse(dataLines[i]);
          break;
        } catch {}
      }
    }
    if (!payload || typeof payload !== 'object') throw new Error('MCP 返回内容不是有效 JSON-RPC');
    if (payload.error) {
      throw new Error(String(payload.error?.message || 'MCP 工具调用出错'));
    }
    return payload.result;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
  }
};

export const discoverTavernMcpTools = async (
  server: TavernMcpServerConfig,
  signal?: AbortSignal,
): Promise<TavernMcpToolDef[]> => {
  const result = await mcpJsonRpcRequest(server, 'tools/list', {}, signal, 10_000);
  const rawTools = Array.isArray(result?.tools) ? result.tools : [];
  return rawTools
    .map(normalizeToolDef)
    .filter((t: TavernMcpToolDef | null): t is TavernMcpToolDef => Boolean(t))
    .slice(0, MAX_MCP_TOOLS_PER_SERVER);
};

export const makeMcpNamespacedToolName = (slug: string, toolName: string): string => (
  `mcp__${sanitizeSlug(slug, 'srv')}__${toolName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`
);

export const isTavernMcpToolName = (name: string): boolean => name.startsWith('mcp__');

export const buildTavernMcpOpenAiTools = (
  servers: readonly TavernMcpServerConfig[] = loadTavernMcpServers(),
): Array<Record<string, unknown>> => {
  if (isTavernExtensionSubsystemPaused('mcp')) return [];
  const out: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();
  for (const server of servers) {
    if (!server.enabled) continue;
    for (const tool of server.discoveredTools) {
      const namespaced = makeMcpNamespacedToolName(server.slug, tool.name);
      if (seen.has(namespaced)) continue;
      seen.add(namespaced);
      out.push({
        type: 'function',
        function: {
          name: namespaced,
          description: `[MCP:${server.name}] ${tool.description}`,
          parameters: tool.inputSchema || { type: 'object', properties: {} },
        },
      });
    }
  }
  return out;
};

export const callTavernMcpTool = async (
  namespacedName: string,
  args: Record<string, unknown>,
  servers: readonly TavernMcpServerConfig[] = loadTavernMcpServers(),
  signal?: AbortSignal,
): Promise<{ success: boolean; summary: string }> => {
  for (const server of servers) {
    if (!server.enabled) continue;
    for (const tool of server.discoveredTools) {
      if (makeMcpNamespacedToolName(server.slug, tool.name) !== namespacedName) continue;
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
