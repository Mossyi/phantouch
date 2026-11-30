import type { HardwareStopResult } from '../hardwareStopState';
import { fetchTextWithTimeout } from '../httpClient';

/**
 * 役次元官方腾讯云 IM 协议桥接客户端
 * 支持通过连接码（如 '31132 TonEyPK...'）请求官方接口获取登录签名
 * 并与本地/局域网部署的 API-Bridge 或 WebSocket 服务通信
 */

const isPrivateBridgeHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase();
  return host === 'localhost'
    || host === '127.0.0.1'
    || host === '[::1]'
    || host === '::1'
    || /^10\./.test(host)
    || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    || /^169\.254\./.test(host)
    || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)
    || host.endsWith('.local')
    || host.endsWith('.lan');
};

const UNSAFE_BRIDGE_URL_CHARS = /[\u0000-\u001f\u007f\\?#]/;

export const parseBridgeBaseUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const raw = value.trim().replace(/\/+$/, '');
  if (!raw || raw.length > 2048 || UNSAFE_BRIDGE_URL_CHARS.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    const privateHost = isPrivateBridgeHost(parsed.hostname);
    if (
      (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && privateHost))
      || parsed.username
      || parsed.password
      || parsed.search
      || parsed.hash
    ) {
      return null;
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
};

export const parseBridgeWsUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const raw = value.trim().replace(/\/+$/, '');
  if (!raw || raw.length > 2048 || UNSAFE_BRIDGE_URL_CHARS.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    const privateHost = isPrivateBridgeHost(parsed.hostname);
    if (
      (parsed.protocol !== 'wss:' && !(parsed.protocol === 'ws:' && privateHost))
      || parsed.username
      || parsed.password
      || parsed.search
      || parsed.hash
    ) {
      return null;
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
};

export class YCYIMBridgeClient {
  private bridgeUrl: string;
  private ws: WebSocket | null = null;
  private isConnected: boolean = false;
  private onMessageCallback: ((data: any) => void) | null = null;
  private activeConnectCleanup: (() => void) | null = null;

  constructor(bridgeUrl: string = 'http://localhost:3001') {
    this.bridgeUrl = this.validateBridgeUrl(bridgeUrl);
  }

  setBridgeUrl(url: string) {
    this.bridgeUrl = this.validateBridgeUrl(url);
  }

  getBridgeUrl(): string {
    return this.bridgeUrl;
  }

  private validateBridgeUrl(value: string): string {
    const parsed = parseBridgeBaseUrl(value);
    if (!parsed) throw new Error('Bridge 地址必须使用 HTTPS，或使用不含凭据/查询串的本机、局域网 HTTP 地址');
    return parsed;
  }

  private async fetchJsonWithTimeout(
    url: string,
    init?: RequestInit,
    timeoutMs: number = 30_000,
  ): Promise<{ response: Response; data: any }> {
    const { response, text } = await fetchTextWithTimeout(
      url,
      init,
      { timeoutMs, maxBytes: 1_000_000, timeoutMessage: 'Bridge 请求超时' },
    );
    let data: any = null;
    try { data = JSON.parse(text); } catch {}
    return { response, data };
  }

  /**
   * 解析官方连接码
   */
  static parseConnectCode(code: string): { uid: string; rawUserId: string; token: string } | null {
    const parts = code.trim().split(/\s+/);
    if (parts.length !== 2) return null;

    const suppliedId = parts[0];
    const rawUserId = suppliedId.startsWith('game_') ? suppliedId.slice(5) : suppliedId;
    const token = parts[1];
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(rawUserId) || token.length < 1 || token.length > 4096) return null;
    const uid = `game_${rawUserId}`;

    return { uid, rawUserId, token };
  }

  /**
   * 通过官方接口获取腾讯云 IM 签名
   */
  async fetchOfficialSign(uid: string, token: string): Promise<any> {
    const apiUrl = 'https://suo.jiushu1234.com/api.php/user/game_sign';
    try {
      const { response, data } = await this.fetchJsonWithTimeout(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, token }),
      });
      if (response.ok && data?.code === 1 && data.data) {
        return data.data;
      }
      throw new Error(typeof data?.msg === 'string' ? data.msg.slice(0, 500) : '获取役次元签名失败');
    } catch (e: any) {
      throw new Error(`请求签名异常: ${e.message}`);
    }
  }

  /**
   * 向 API-Bridge 发送登录凭证
   */
  async loginBridge(uid: string, token: string): Promise<boolean> {
    try {
      const { response, data } = await this.fetchJsonWithTimeout(`${this.bridgeUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, token }),
      });
      return response.ok && data?.success === true;
    } catch {
      return false;
    }
  }

  async getStatus(): Promise<{ isReady: boolean; config?: Record<string, any> }> {
    const { response, data } = await this.fetchJsonWithTimeout(`${this.bridgeUrl}/api/status`, undefined, 5000);
    if (!response.ok) throw new Error(`Bridge 状态检查失败 (${response.status})`);
    if (!data || typeof data !== 'object') throw new Error('Bridge 状态响应格式无效');
    return { isReady: data?.isReady === true, config: data?.config };
  }

  /**
   * 向 API-Bridge 发送控制指令
   */
  async sendEmergencyStop(opEpoch: number): Promise<HardwareStopResult> {
    try {
      const { response, data } = await this.fetchJsonWithTimeout(`${this.bridgeUrl}/api/send-command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commandId: '_stop_all', opEpoch }),
      }, 2500);
      if (!response.ok || data?.success !== true) return { status: 'failed', detail: 'Bridge 未接受停止请求' };
      return data.stopConfirmed === true && data.opEpoch === opEpoch
        ? { status: 'confirmed' } : { status: 'sent_unconfirmed', detail: '远端未确认此代次已停止' };
    } catch (error) {
      return { status: 'failed', detail: error instanceof Error ? error.message : 'Bridge 停止请求失败' };
    }
  }

  async sendCommand(commandId: string, opEpoch?: number): Promise<boolean> {
    try {
      const { response, data } = await this.fetchJsonWithTimeout(`${this.bridgeUrl}/api/send-command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commandId, opEpoch }),
      });
      return response.ok && data?.success === true;
    } catch {
      return false;
    }
  }

  /**
   * 连接 WebSocket 服务（局域网或桥接）
   */
  connectWebSocket(wsUrl: string, onMessage?: (data: any) => void): Promise<void> {
    const parsedWsUrl = parseBridgeWsUrl(wsUrl);
    if (!parsedWsUrl) {
      return Promise.reject(new Error('Bridge WebSocket 地址必须使用 WSS，或使用不含凭据/查询串的本机、局域网 WS 地址'));
    }
    return new Promise((resolve, reject) => {
      try {
        this.activeConnectCleanup?.();
        this.activeConnectCleanup = null;
        if (this.ws) {
          const prev = this.ws;
          this.ws = null;
          this.isConnected = false;
          try { prev.close(); } catch {}
        } else {
          this.isConnected = false;
        }

        this.onMessageCallback = onMessage || null;
        const socket = new WebSocket(parsedWsUrl);
        this.ws = socket;
        let settled = false;
        let timeout: ReturnType<typeof setTimeout> | null = null;
        const clearConnectTimeout = () => {
          if (timeout !== null) {
            clearTimeout(timeout);
            timeout = null;
          }
        };
        const cleanup = () => {
          clearConnectTimeout();
          if (this.activeConnectCleanup === cleanup) {
            this.activeConnectCleanup = null;
          }
          if (!settled) {
            settled = true;
            reject(new Error('Bridge WebSocket 连接已取消'));
          }
        };
        this.activeConnectCleanup = cleanup;
        timeout = setTimeout(() => {
          clearConnectTimeout();
          if (this.activeConnectCleanup === cleanup) this.activeConnectCleanup = null;
          if (this.ws === socket) {
            try { socket.close(); } catch {}
          }
          if (!settled) {
            settled = true;
            reject(new Error('Bridge WebSocket 连接超时'));
          }
        }, 8000);

        socket.onopen = () => {
          clearConnectTimeout();
          if (this.activeConnectCleanup === cleanup) this.activeConnectCleanup = null;
          if (this.ws === socket) this.isConnected = true;
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        socket.onmessage = (event) => {
          if (this.ws !== socket) return;
          try {
            const data = JSON.parse(event.data);
            if (this.onMessageCallback) {
              this.onMessageCallback(data);
            }
          } catch {}
        };

        socket.onerror = () => {
          clearConnectTimeout();
          if (this.activeConnectCleanup === cleanup) this.activeConnectCleanup = null;
          if (!settled) {
            settled = true;
            reject(new Error('Bridge WebSocket 连接失败'));
          }
        };

        socket.onclose = () => {
          clearConnectTimeout();
          if (this.activeConnectCleanup === cleanup) this.activeConnectCleanup = null;
          if (this.ws === socket) {
            this.isConnected = false;
            this.ws = null;
          }
          if (!settled) {
            settled = true;
            reject(new Error('Bridge WebSocket 在连接完成前关闭'));
          }
        };
      } catch (e) {
        reject(e);
      }
    });
  }

  sendWsMessage(message: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(typeof message === 'string' ? message : JSON.stringify(message));
    }
  }

  isReady(): boolean {
    return this.isConnected;
  }

  disconnect() {
    this.activeConnectCleanup?.();
    this.activeConnectCleanup = null;
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    this.isConnected = false;
    this.onMessageCallback = null;
  }
}
