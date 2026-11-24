import CryptoJS from 'crypto-js';

/**
 * 役次元 NAS / 自建服务器端到端加密协议（YCY-E2EE-V1）
 *
 * 设计目标：
 * 1. 即使在纯 HTTP 局域网/公网链路上传输，或 NAS 硬盘被直接读取，所有角色卡、聊天记录与世界书全程保持密文；
 * 2. Encrypt-then-MAC（AES-256-CBC + HMAC-SHA256）：先校验 MAC 再解密，杜绝填充预言攻击与静默篡改；
 * 3. 单主口令经 PBKDF2-HMAC-SHA256（100,000 次迭代）派生根密钥，再做域隔离派生：
 *    - authKey：仅用于 HTTP 请求防重放 HMAC 签名（口令永不落网）
 *    - vaultKey：按 vaultId 隔离，再与每次随机生成的 128-bit blobSalt 派生独立 encKey / macKey
 * 4. 优先使用原生 WebCrypto 加速 PBKDF2（Android Capacitor 为 https://localhost 可直接走原生硬件加速），
 *    纯 HTTP 网页环境自动回退到 crypto-js，确保全平台字节级一致。
 */

export const YCY_SYNC_PROTOCOL_VERSION = 1 as const;
export const YCY_SYNC_ALGORITHM = 'YCY-E2EE-V1' as const;
export const YCY_SYNC_PBKDF2_ITERATIONS = 100_000;
export const YCY_SYNC_MASTER_SALT = 'ycy-sync-v1-master';

export interface YcyEncryptedEnvelope {
  v: 1;
  alg: 'YCY-E2EE-V1';
  vault: string;
  salt: string;
  iv: string;
  ct: string;
  mac: string;
}

export interface YcySignedRequestHeaders {
  'X-YCY-Sync-Version': string;
  'X-YCY-Vault': string;
  'X-YCY-Timestamp': string;
  'X-YCY-Nonce': string;
  'X-YCY-Body-Sha256': string;
  'X-YCY-Signature': string;
}

const rootKeyCache = new Map<string, string>();
const MAX_ROOT_KEY_CACHE_ENTRIES = 8;

const bytesToHex = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
};

export const randomHex = (byteLength: number): string => {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(byteLength);
    globalThis.crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }
  return CryptoJS.lib.WordArray.random(byteLength).toString(CryptoJS.enc.Hex);
};

export const timingSafeEqualHex = (a: string, b: string): boolean => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
};

export const normalizeSyncVaultId = (value: unknown): string => {
  if (typeof value !== 'string') return 'default';
  const cleaned = value.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return cleaned || 'default';
};

export const sha256Hex = (input: string): string => {
  return CryptoJS.SHA256(CryptoJS.enc.Utf8.parse(input)).toString(CryptoJS.enc.Hex);
};

const hmacSha256WordArray = (keyHex: string, message: string): CryptoJS.lib.WordArray => {
  return CryptoJS.HmacSHA256(
    CryptoJS.enc.Utf8.parse(message),
    CryptoJS.enc.Hex.parse(keyHex),
  );
};

const hmacSha256Hex = (keyHex: string, message: string): string => {
  return hmacSha256WordArray(keyHex, message).toString(CryptoJS.enc.Hex);
};

const rememberRootKey = (passphrase: string, keyHex: string) => {
  if (rootKeyCache.size >= MAX_ROOT_KEY_CACHE_ENTRIES) {
    const firstKey = rootKeyCache.keys().next().value;
    if (firstKey !== undefined) rootKeyCache.delete(firstKey);
  }
  rootKeyCache.set(passphrase, keyHex);
};

export const clearSyncKeyCache = () => {
  rootKeyCache.clear();
};

/**
 * 派生 256-bit 根密钥（优先 WebCrypto，不可用时自动回退 crypto-js）。
 */
export const deriveSyncRootKeyHex = async (passphrase: string): Promise<string> => {
  const secret = typeof passphrase === 'string' ? passphrase : '';
  if (secret.length < 8) {
    throw new Error('同步加密口令长度至少需要 8 位字符');
  }
  const cached = rootKeyCache.get(secret);
  if (cached) return cached;

  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof TextEncoder !== 'undefined') {
    try {
      const encoder = new TextEncoder();
      const baseKey = await subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'PBKDF2' },
        false,
        ['deriveBits'],
      );
      const bits = await subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: encoder.encode(YCY_SYNC_MASTER_SALT),
          iterations: YCY_SYNC_PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        baseKey,
        256,
      );
      const hex = bytesToHex(new Uint8Array(bits));
      rememberRootKey(secret, hex);
      return hex;
    } catch {
      // Fall through to crypto-js when WebCrypto is unavailable or restricted.
    }
  }

  const derived = CryptoJS.PBKDF2(secret, YCY_SYNC_MASTER_SALT, {
    keySize: 256 / 32,
    iterations: YCY_SYNC_PBKDF2_ITERATIONS,
    hasher: CryptoJS.algo.SHA256,
  }).toString(CryptoJS.enc.Hex);
  rememberRootKey(secret, derived);
  return derived;
};

export const deriveSyncAuthKeyHex = async (passphrase: string): Promise<string> => {
  const rootKeyHex = await deriveSyncRootKeyHex(passphrase);
  return hmacSha256Hex(rootKeyHex, 'auth');
};

const deriveVaultKeyHex = async (passphrase: string, vaultId: string): Promise<string> => {
  const rootKeyHex = await deriveSyncRootKeyHex(passphrase);
  return hmacSha256Hex(rootKeyHex, `vault|${normalizeSyncVaultId(vaultId)}`);
};

const buildEnvelopeMacInput = (
  vault: string,
  salt: string,
  iv: string,
  ct: string,
): string => `${YCY_SYNC_ALGORITHM}|${vault}|${salt}|${iv}|${ct}`;

export const isValidEncryptedEnvelope = (value: unknown): value is YcyEncryptedEnvelope => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const raw = value as Record<string, unknown>;
  return raw.v === YCY_SYNC_PROTOCOL_VERSION
    && raw.alg === YCY_SYNC_ALGORITHM
    && typeof raw.vault === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(raw.vault)
    && typeof raw.salt === 'string' && /^[0-9a-f]{32}$/i.test(raw.salt)
    && typeof raw.iv === 'string' && /^[0-9a-f]{32}$/i.test(raw.iv)
    && typeof raw.ct === 'string' && raw.ct.length > 0
    && typeof raw.mac === 'string' && /^[0-9a-f]{64}$/i.test(raw.mac);
};

/**
 * 使用 YCY-E2EE-V1 加密任意 JSON 数据，返回可安全通过 HTTP 传输并在 NAS 落盘的密文信封。
 */
export const encryptSyncPayload = async (
  payload: unknown,
  passphrase: string,
  vaultId = 'default',
): Promise<YcyEncryptedEnvelope> => {
  const safeVault = normalizeSyncVaultId(vaultId);
  const vaultKeyHex = await deriveVaultKeyHex(passphrase, safeVault);
  const salt = randomHex(16);
  const iv = randomHex(16);
  const encKey = hmacSha256WordArray(vaultKeyHex, `enc|${salt}`);
  const macKeyHex = hmacSha256Hex(vaultKeyHex, `mac|${salt}`);

  const plaintext = JSON.stringify(payload);
  const encrypted = CryptoJS.AES.encrypt(CryptoJS.enc.Utf8.parse(plaintext), encKey, {
    iv: CryptoJS.enc.Hex.parse(iv),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  const ct = encrypted.ciphertext.toString(CryptoJS.enc.Base64);
  const mac = hmacSha256Hex(macKeyHex, buildEnvelopeMacInput(safeVault, salt, iv, ct));

  return {
    v: YCY_SYNC_PROTOCOL_VERSION,
    alg: YCY_SYNC_ALGORITHM,
    vault: safeVault,
    salt,
    iv,
    ct,
    mac,
  };
};

/**
 * 验证 MAC 并解密 YCY-E2EE-V1 信封。任何口令错误或 1 bit 篡改都会在解密前立刻拒绝。
 */
export const decryptSyncPayload = async <T = unknown>(
  envelopeInput: unknown,
  passphrase: string,
  expectedVaultId?: string,
): Promise<T> => {
  const envelope = typeof envelopeInput === 'string'
    ? JSON.parse(envelopeInput)
    : envelopeInput;
  if (!isValidEncryptedEnvelope(envelope)) {
    throw new Error('密文信封格式无效或已损坏');
  }
  if (expectedVaultId !== undefined && normalizeSyncVaultId(expectedVaultId) !== envelope.vault) {
    throw new Error('密文信封所属同步库（Vault）不匹配');
  }

  const vaultKeyHex = await deriveVaultKeyHex(passphrase, envelope.vault);
  const salt = envelope.salt.toLowerCase();
  const iv = envelope.iv.toLowerCase();
  const macKeyHex = hmacSha256Hex(vaultKeyHex, `mac|${salt}`);
  const expectedMac = hmacSha256Hex(macKeyHex, buildEnvelopeMacInput(envelope.vault, salt, iv, envelope.ct));

  if (!timingSafeEqualHex(expectedMac, envelope.mac.toLowerCase())) {
    throw new Error('端到端解密校验失败：口令错误或数据已被篡改');
  }

  const encKey = hmacSha256WordArray(vaultKeyHex, `enc|${salt}`);
  const cipherParams = CryptoJS.lib.CipherParams.create({
    ciphertext: CryptoJS.enc.Base64.parse(envelope.ct),
  });
  const decrypted = CryptoJS.AES.decrypt(cipherParams, encKey, {
    iv: CryptoJS.enc.Hex.parse(iv),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  const plaintext = decrypted.toString(CryptoJS.enc.Utf8);
  if (!plaintext) {
    throw new Error('密文解密后内容为空');
  }
  return JSON.parse(plaintext) as T;
};

export const buildSyncSignatureMessage = (params: {
  method: string;
  path: string;
  vaultId: string;
  timestamp: string;
  nonce: string;
  bodySha256: string;
}): string => [
  params.method.toUpperCase(),
  params.path,
  normalizeSyncVaultId(params.vaultId),
  params.timestamp,
  params.nonce,
  params.bodySha256.toLowerCase(),
].join('\n');

/**
 * 为 HTTP 请求生成防重放 HMAC-SHA256 鉴权头，口令本体不进入任何请求头或 URL。
 */
export const signSyncRequest = async (params: {
  method: string;
  path: string;
  body?: string;
  passphrase: string;
  vaultId?: string;
  timestamp?: number;
  nonce?: string;
}): Promise<YcySignedRequestHeaders> => {
  const vaultId = normalizeSyncVaultId(params.vaultId);
  const timestamp = String(params.timestamp ?? Date.now());
  const nonce = (params.nonce || randomHex(16)).toLowerCase();
  const bodySha256 = sha256Hex(params.body || '');
  const authKeyHex = await deriveSyncAuthKeyHex(params.passphrase);
  const signature = hmacSha256Hex(
    authKeyHex,
    buildSyncSignatureMessage({
      method: params.method,
      path: params.path,
      vaultId,
      timestamp,
      nonce,
      bodySha256,
    }),
  );

  return {
    'X-YCY-Sync-Version': String(YCY_SYNC_PROTOCOL_VERSION),
    'X-YCY-Vault': vaultId,
    'X-YCY-Timestamp': timestamp,
    'X-YCY-Nonce': nonce,
    'X-YCY-Body-Sha256': bodySha256,
    'X-YCY-Signature': signature,
  };
};

/**
 * 生成 24 位高熵人类易读口令（避开 0/O/1/l/I 混淆字符）。
 */
export const generateStrongSyncPassphrase = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const hex = randomHex(24);
  const chars: string[] = [];
  for (let i = 0; i < 20; i += 1) {
    const byte = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    chars.push(alphabet[byte % alphabet.length]);
  }
  return `${chars.slice(0, 5).join('')}-${chars.slice(5, 10).join('')}-${chars.slice(10, 15).join('')}-${chars.slice(15, 20).join('')}`;
};
