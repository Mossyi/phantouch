import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * 役次元 · 飞牛 NAS / Docker 端到端加密实时同步接收端 + 网页管理控制台（零依赖单文件）
 *
 * 核心能力：
 * 1. 零知识端到端加密存储（YCY-E2EE-V1）：服务端仅校验并保存 .ycyenc 密文，不解密、不存明文；
 * 2. 零明文鉴权：App 同步与网页控制台登录均采用 PBKDF2-HMAC-SHA256 + HMAC-SHA256 挑战签名，HTTP 链路绝不传明文口令；
 * 3. 可视化多盘切换：打开 http://飞牛IP:8788 即可查看已挂载的各个硬盘剩余容量、切换保存磁盘并一键迁移已有密文数据；
 * 4. 自动历史版本与一键回滚：更新/删除前自动归档旧版本，网页端可随时一键回滚；
 * 5. 原子落盘 + 单库写锁：并发实时同步不丢索引、不写坏文件。
 */

const PROTOCOL_VERSION = 1;
const ALGORITHM = 'YCY-E2EE-V1';
const PBKDF2_ITERATIONS = 100_000;
const MASTER_SALT = 'ycy-sync-v1-master';
const ALLOWED_KINDS = new Set(['card', 'session', 'archive', 'worldbooks', 'presets']);
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const NONCE_TTL_MS = 10 * 60 * 1000;
const MAX_NONCE_CACHE = 4096;
const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const ADMIN_COOKIE_NAME = 'ycy_admin_session';

const isSafeVaultId = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(value);
const isSafeItemId = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value);
const isSafeKind = (value) => typeof value === 'string' && ALLOWED_KINDS.has(value);
const isSha256Hex = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);
const isSafeHistoryFilename = (value) => typeof value === 'string' && /^[0-9]{10,16}-[0-9a-f]{6,16}\.ycyenc$/i.test(value);

export const deriveServerAuthKeyHex = (passphrase) => {
  if (typeof passphrase !== 'string' || passphrase.length < 8) {
    throw new Error('YCY_SYNC_PASSPHRASE 长度至少需要 8 位字符');
  }
  const rootKey = crypto.pbkdf2Sync(
    Buffer.from(passphrase, 'utf8'),
    Buffer.from(MASTER_SALT, 'utf8'),
    PBKDF2_ITERATIONS,
    32,
    'sha256',
  );
  return crypto.createHmac('sha256', rootKey).update('auth', 'utf8').digest('hex');
};

const timingSafeEqualHex = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) {
    return false;
  }
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const isValidEnvelope = (value, expectedVaultId) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return value.v === PROTOCOL_VERSION
    && value.alg === ALGORITHM
    && (value.enc === undefined || value.enc === 'gzip')
    && value.vault === expectedVaultId
    && typeof value.salt === 'string' && /^[0-9a-f]{32}$/i.test(value.salt)
    && typeof value.iv === 'string' && /^[0-9a-f]{32}$/i.test(value.iv)
    && typeof value.ct === 'string' && value.ct.length > 0
    && typeof value.mac === 'string' && /^[0-9a-f]{64}$/i.test(value.mac);
};

const readBodyBuffer = (req, maxBytes) => new Promise((resolve, reject) => {
  const chunks = [];
  let total = 0;
  let tooLarge = false;

  req.on('data', (chunk) => {
    total += chunk.length;
    if (total > maxBytes) {
      if (!tooLarge) {
        tooLarge = true;
        chunks.length = 0;
      }
      return;
    }
    if (!tooLarge) chunks.push(chunk);
  });
  req.on('end', () => {
    if (tooLarge) {
      const error = new Error('Payload too large');
      error.statusCode = 413;
      reject(error);
      return;
    }
    resolve(Buffer.concat(chunks));
  });
  req.on('error', (error) => {
    reject(error);
  });
});

const writeFileAtomic = async (targetPath, content) => {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, content, 'utf8');
  await fs.rename(tmpPath, targetPath);
};

const readJsonSafe = async (filePath, fallback) => {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const parseCookies = (cookieHeader) => {
  const out = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
};

const isPathInside = (parentDir, candidatePath) => {
  const rel = path.relative(path.resolve(parentDir), path.resolve(candidatePath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

const sanitizeSubdir = (raw) => {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    return null;
  }
  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5.-]{1,64}$/.test(trimmed) || trimmed === '.' || trimmed === '..') {
    return null;
  }
  // 禁止将子目录命名为保留目录 vaults / items / history，防止同盘迁移递归套娃
  if (['vaults', 'items', 'history', '.ycy-sync-config'].includes(trimmed.toLowerCase())) {
    return null;
  }
  return trimmed;
};

const probeDirectoryStats = async (dirPath) => {
  let writable = false;
  let totalBytes = 0;
  let freeBytes = 0;
  let usedBytes = 0;

  try {
    await fs.mkdir(dirPath, { recursive: true });
    const probeFile = path.join(dirPath, `.ycy-write-probe-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
    await fs.writeFile(probeFile, 'ok', 'utf8');
    await fs.unlink(probeFile).catch(() => {});
    writable = true;
  } catch {
    writable = false;
  }

  try {
    if (typeof fs.statfs === 'function') {
      const st = await fs.statfs(dirPath);
      const blockSize = Number(st.bsize || 0);
      const total = Number(st.blocks || 0) * blockSize;
      const avail = Number(st.bavail ?? st.bfree ?? 0) * blockSize;
      if (Number.isFinite(total) && total > 0) {
        totalBytes = total;
        freeBytes = Math.max(0, Math.min(total, avail));
        usedBytes = Math.max(0, totalBytes - freeBytes);
      }
    }
  } catch {
    // statfs unavailable on some virtual filesystems
  }

  return { writable, totalBytes, freeBytes, usedBytes };
};

const copyDirectoryRecursive = async (srcDir, destDir) => {
  const resolvedSrc = path.resolve(srcDir);
  const resolvedDest = path.resolve(destDir);
  if (isPathInside(resolvedSrc, resolvedDest)) {
    throw new Error('目标目录不能位于源目录内部');
  }
  let copiedFiles = 0;
  let copiedBytes = 0;
  const entries = await fs.readdir(resolvedSrc, { withFileTypes: true }).catch(() => []);
  await fs.mkdir(resolvedDest, { recursive: true });

  for (const entry of entries) {
    const srcPath = path.join(resolvedSrc, entry.name);
    const destPath = path.join(resolvedDest, entry.name);
    if (entry.isDirectory()) {
      const sub = await copyDirectoryRecursive(srcPath, destPath);
      copiedFiles += sub.copiedFiles;
      copiedBytes += sub.copiedBytes;
    } else if (entry.isFile()) {
      const buf = await fs.readFile(srcPath);
      const tmpPath = `${destPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      await fs.writeFile(tmpPath, buf);
      await fs.rename(tmpPath, destPath);
      copiedFiles += 1;
      copiedBytes += buf.length;
    }
  }
  return { copiedFiles, copiedBytes };
};

const buildAdminHtml = () => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>役次元 · 飞牛 NAS 加密同步控制台</title>
<style>
  :root {
    --bg: #0b1020;
    --panel: rgba(18, 26, 48, 0.88);
    --line: rgba(148, 163, 184, 0.22);
    --text: #e2e8f0;
    --muted: #94a3b8;
    --accent: #6366f1;
    --accent-2: #22d3ee;
    --ok: #10b981;
    --warn: #f59e0b;
    --err: #f43f5e;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
    background: radial-gradient(circle at top right, #1d264f 0%, var(--bg) 55%);
    color: var(--text);
    min-height: 100vh;
    padding: 20px 14px 48px;
  }
  .wrap { max-width: 980px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
  .card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 18px;
    padding: 18px;
    backdrop-filter: blur(12px);
    box-shadow: 0 12px 32px rgba(0,0,0,.28);
  }
  h1, h2, h3 { margin: 0; font-weight: 700; }
  h1 { font-size: 20px; display: flex; align-items: center; gap: 10px; }
  h2 { font-size: 15px; margin-bottom: 10px; }
  .muted { color: var(--muted); font-size: 12px; line-height: 1.6; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; }
  .grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
  .stat { background: rgba(15,23,42,.55); border: 1px solid var(--line); border-radius: 14px; padding: 12px; }
  .stat-label { font-size: 11px; color: var(--muted); }
  .stat-val { font-size: 18px; font-weight: 700; margin-top: 4px; word-break: break-all; }
  .badge { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--line); }
  .badge.ok { background: rgba(16,185,129,.16); color: #34d399; border-color: rgba(16,185,129,.35); }
  .badge.warn { background: rgba(245,158,11,.16); color: #fbbf24; border-color: rgba(245,158,11,.35); }
  .badge.err { background: rgba(244,63,94,.16); color: #fb7185; border-color: rgba(244,63,94,.35); }
  input[type="text"], input[type="password"], input[type="number"] {
    width: 100%; background: rgba(15,23,42,.75); color: var(--text);
    border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; font-size: 13px;
  }
  button {
    border: 0; border-radius: 11px; padding: 9px 14px; font-size: 13px; font-weight: 600;
    cursor: pointer; color: #fff; background: linear-gradient(135deg, var(--accent), #4f46e5);
    transition: opacity .15s ease, transform .1s ease;
  }
  button:hover { opacity: .92; }
  button:active { transform: scale(.98); }
  button:disabled { opacity: .45; cursor: not-allowed; }
  button.sec { background: rgba(148,163,184,.16); color: var(--text); border: 1px solid var(--line); }
  button.sm { padding: 5px 10px; font-size: 12px; border-radius: 9px; }
  .disk-card {
    background: rgba(15,23,42,.62); border: 1.5px solid var(--line); border-radius: 14px;
    padding: 14px; cursor: pointer; transition: border-color .15s ease, background .15s ease;
  }
  .disk-card.selected { border-color: var(--accent-2); background: rgba(34,211,238,.08); }
  .disk-card.active { border-color: var(--ok); }
  .bar { height: 7px; border-radius: 999px; background: rgba(148,163,184,.2); overflow: hidden; margin: 8px 0 6px; }
  .bar > i { display: block; height: 100%; background: linear-gradient(90deg, var(--accent-2), var(--accent)); }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--line); }
  th { color: var(--muted); font-weight: 600; }
  code { background: rgba(148,163,184,.15); padding: 2px 6px; border-radius: 6px; font-size: 11px; }
  .hidden { display: none !important; }
  .toast { padding: 10px 12px; border-radius: 12px; font-size: 12px; border: 1px solid var(--line); background: rgba(15,23,42,.85); }
  .toast.ok { border-color: rgba(16,185,129,.45); color: #6ee7b7; }
  .toast.err { border-color: rgba(244,63,94,.45); color: #fda4af; }
  .hist-box { background: rgba(2,6,23,.55); border: 1px solid var(--line); border-radius: 12px; padding: 10px; margin-top: 8px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card row">
    <div>
      <h1>🔐 役次元 · 飞牛 NAS 加密同步控制台</h1>
      <div class="muted">YCY-E2EE-V1 零知识端到端加密 · 多磁盘可视化切换 · 历史密文版本回滚</div>
    </div>
    <div class="row" id="topActions">
      <span class="badge ok">● 在线运行</span>
      <button class="sec sm hidden" id="btnRefresh">刷新数据</button>
      <button class="sec sm hidden" id="btnLogout">退出登录</button>
    </div>
  </div>

  <div id="globalNotice" class="toast hidden"></div>

  <!-- 登录卡片 -->
  <div id="loginCard" class="card" style="max-width:460px;margin:24px auto;width:100%;">
    <h2>管理员验证</h2>
    <p class="muted" style="margin-bottom:14px;">
      请输入 Docker 环境变量 <code>YCY_SYNC_PASSPHRASE</code> 设置的端到端同步主口令。<br />
      验证过程在浏览器本地计算 <code>PBKDF2 + HMAC-SHA256</code> 挑战签名，HTTP 局域网传输也不会发送明文口令。
    </p>
    <form id="loginForm" style="display:flex;flex-direction:column;gap:10px;">
      <input id="passInput" type="password" placeholder="输入端到端同步主口令（≥8 位）" autocomplete="current-password" required />
      <button type="submit" id="btnLogin">签名登录控制台</button>
    </form>
  </div>

  <!-- 主控制台 -->
  <div id="dashboard" class="hidden" style="display:flex;flex-direction:column;gap:16px;">
    <div class="grid">
      <div class="stat">
        <div class="stat-label">当前保存目录（容器内）</div>
        <div class="stat-val" style="font-size:14px;" id="statActiveDir">-</div>
      </div>
      <div class="stat">
        <div class="stat-label">已保护密文条目</div>
        <div class="stat-val" id="statItemCount">0</div>
      </div>
      <div class="stat">
        <div class="stat-label">密文总占用空间</div>
        <div class="stat-val" id="statTotalBytes">0 KB</div>
      </div>
      <div class="stat">
        <div class="stat-label">App 填写地址</div>
        <div class="stat-val" style="font-size:13px;" id="statOrigin">-</div>
      </div>
    </div>

    <!-- 多磁盘选择与迁移 -->
    <div class="card">
      <div class="row" style="margin-bottom:10px;">
        <div>
          <h2>💾 选择保存磁盘 / 存储卷</h2>
          <div class="muted">点击下方任意已挂载的飞牛 NAS 硬盘或文件夹即可切换保存位置，无需重启 Docker 容器。</div>
        </div>
      </div>

      <div id="diskGrid" class="grid" style="margin-bottom:14px;"></div>

      <div class="row" style="align-items:flex-end;gap:12px;">
        <div style="flex:1;min-width:200px;">
          <div class="muted" style="margin-bottom:4px;">可选子目录名（留空则直接存到所选盘根目录）</div>
          <input id="subdirInput" type="text" placeholder="例如：ycy-tavern（仅限字母、数字、中文、横杠与下划线）" />
        </div>
        <label class="muted" style="display:flex;align-items:center;gap:6px;cursor:pointer;padding:10px 0;">
          <input id="migrateCheck" type="checkbox" checked />
          <span>切换时自动把现有密文迁移到新盘</span>
        </label>
        <button id="btnSwitchDisk">切换到所选磁盘</button>
      </div>

      <p class="muted" style="margin-top:12px;">
        💡 想要在这里看到多块飞牛硬盘（如 <code>/vol1</code>、<code>/vol2</code>、外接盘）？只需在飞牛 Docker Compose 的 <code>volumes</code> 下多挂载几行到 <code>/storage/盘名称</code>（例如 <code>- /vol2/1000/ycy-sync:/storage/盘2-机械备份盘</code>），重启一次容器即可自动识别容量并随时切换。
      </p>
    </div>

    <!-- 历史版本保留设置 -->
    <div class="card row">
      <div>
        <h2>🛡️ 历史防误删快照设置</h2>
        <div class="muted">角色卡或聊天记录每次更新/删除前，自动保留历史加密版本份数（0 = 关闭，推荐 10 份）。</div>
      </div>
      <div class="row">
        <input id="historyMaxInput" type="number" min="0" max="50" style="width:92px;" value="10" />
        <button class="sec" id="btnSaveSettings">保存设置</button>
      </div>
    </div>

    <!-- 同步库与密文列表 -->
    <div class="card">
      <div class="row" style="margin-bottom:10px;">
        <div>
          <h2>📦 加密同步库总览（零知识 · 仅元数据）</h2>
          <div class="muted">服务端不解密任何剧情或角色卡，仅展示密文元信息并支持历史版本一键回滚。</div>
        </div>
      </div>
      <div id="vaultList" style="display:flex;flex-direction:column;gap:14px;"></div>
    </div>
  </div>
</div>

<script>
(() => {
  // 纯 JS SHA-256 / HMAC-SHA256 / PBKDF2-HMAC-SHA256（确保纯 HTTP 局域网无 crypto.subtle 时也能零明文签名登录）
  const enc = new TextEncoder();
  const K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ]);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  function sha256Bytes(msg) {
    const l = msg.length, bitLen = l * 8;
    const total = ((l + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(msg);
    buf[l] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(total - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(total - 4, bitLen >>> 0, false);
    let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
    const w = new Uint32Array(64);
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(o + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15] >>> 3);
        const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2] >>> 10);
        w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
      }
      let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
        const ch = (e & f) ^ ((~e) & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
      }
      h0=(h0+a)>>>0; h1=(h1+b)>>>0; h2=(h2+c)>>>0; h3=(h3+d)>>>0;
      h4=(h4+e)>>>0; h5=(h5+f)>>>0; h6=(h6+g)>>>0; h7=(h7+h)>>>0;
    }
    const out = new Uint8Array(32);
    const ov = new DataView(out.buffer);
    [h0,h1,h2,h3,h4,h5,h6,h7].forEach((v, i) => ov.setUint32(i * 4, v, false));
    return out;
  }
  function hmacSha256Bytes(key, msg) {
    let k = key.length > 64 ? sha256Bytes(key) : key;
    const ipad = new Uint8Array(64 + msg.length);
    const opad = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) {
      const b = i < k.length ? k[i] : 0;
      ipad[i] = b ^ 0x36;
      opad[i] = b ^ 0x5c;
    }
    ipad.set(msg, 64);
    opad.set(sha256Bytes(ipad), 64);
    return sha256Bytes(opad);
  }
  const toHex = (u8) => Array.from(u8, b => b.toString(16).padStart(2, '0')).join('');
  async function deriveAuthKeyBytes(passphrase) {
    if (window.crypto && window.crypto.subtle) {
      try {
        const key = await crypto.subtle.importKey('raw', enc.encode(passphrase), { name: 'PBKDF2' }, false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode('${MASTER_SALT}'), iterations: ${PBKDF2_ITERATIONS}, hash: 'SHA-256' }, key, 256);
        return hmacSha256Bytes(new Uint8Array(bits), enc.encode('auth'));
      } catch {}
    }
    // 纯 JS PBKDF2-HMAC-SHA256 回退（32字节仅需 1 个 block）
    const p = enc.encode(passphrase);
    const s = enc.encode('${MASTER_SALT}');
    const sb = new Uint8Array(s.length + 4);
    sb.set(s); sb[s.length + 3] = 1;
    let u = hmacSha256Bytes(p, sb);
    const dk = new Uint8Array(u);
    for (let i = 1; i < ${PBKDF2_ITERATIONS}; i++) {
      u = hmacSha256Bytes(p, u);
      for (let j = 0; j < 32; j++) dk[j] ^= u[j];
    }
    return hmacSha256Bytes(dk, enc.encode('auth'));
  }

  const $ = (id) => document.getElementById(id);
  const KIND_LABELS = { card: '角色卡', session: '聊天记录', archive: '历史存档', worldbooks: '世界书', presets: '预设/正则' };
  let selectedDiskId = '';
  let currentOverview = null;
  let subdirInitialized = false;

  const fmtBytes = (b) => {
    if (!b || b <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0, v = b;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return v.toFixed(i >= 2 ? 2 : 1) + ' ' + units[i];
  };
  const fmtTime = (ts) => ts ? new Date(ts).toLocaleString() : '-';
  const showNotice = (msg, type = 'ok') => {
    const el = $('globalNotice');
    el.textContent = msg;
    el.className = 'toast ' + type;
  };
  const hideNotice = () => { $('globalNotice').className = 'toast hidden'; };

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }

  function setLoggedIn(yes) {
    $('loginCard').classList.toggle('hidden', yes);
    $('dashboard').classList.toggle('hidden', !yes);
    $('btnRefresh').classList.toggle('hidden', !yes);
    $('btnLogout').classList.toggle('hidden', !yes);
  }

  function renderOverview(data) {
    currentOverview = data;
    $('statActiveDir').textContent = data.activeDataDir || '-';
    $('statOrigin').textContent = window.location.origin;
    $('historyMaxInput').value = String(data.maxHistoryVersions ?? 10);
    if (!selectedDiskId) selectedDiskId = data.activeDiskId || (data.disks[0] && data.disks[0].id) || '';
    if (!subdirInitialized) {
      subdirInitialized = true;
      $('subdirInput').value = data.activeSubdir || '';
    }

    const totalItems = (data.vaults || []).reduce((s, v) => s + v.activeItemCount, 0);
    const totalBytes = (data.vaults || []).reduce((s, v) => s + v.totalBytes, 0);
    $('statItemCount').textContent = String(totalItems);
    $('statTotalBytes').textContent = fmtBytes(totalBytes);

    // 渲染磁盘卡片
    const grid = $('diskGrid');
    grid.innerHTML = '';
    for (const disk of (data.disks || [])) {
      const div = document.createElement('div');
      const pct = disk.totalBytes > 0 ? Math.min(100, Math.round((disk.usedBytes / disk.totalBytes) * 100)) : 0;
      div.className = 'disk-card' + (disk.active ? ' active' : '') + (disk.id === selectedDiskId ? ' selected' : '');
      div.innerHTML =
        '<div class="row">' +
          '<strong>' + escapeHtml(disk.label) + '</strong>' +
          (disk.active ? '<span class="badge ok">当前使用中</span>' : (disk.writable ? '<span class="badge">可写入</span>' : '<span class="badge err">不可写</span>')) +
        '</div>' +
        '<div class="muted" style="margin-top:4px;word-break:break-all;">' + escapeHtml(disk.path) + '</div>' +
        (disk.totalBytes > 0
          ? '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
            '<div class="row muted"><span>剩余 ' + fmtBytes(disk.freeBytes) + '</span><span>总计 ' + fmtBytes(disk.totalBytes) + '（已用 ' + pct + '%）</span></div>'
          : '<div class="muted" style="margin-top:8px;">容量信息不可读取（可正常读写）</div>');
      div.onclick = () => {
        selectedDiskId = disk.id;
        renderOverview(currentOverview);
      };
      grid.appendChild(div);
    }

    // 渲染同步库列表
    const vList = $('vaultList');
    vList.innerHTML = '';
    if (!data.vaults || data.vaults.length === 0) {
      vList.innerHTML = '<div class="muted">当前磁盘还没有同步数据。请在手机 App 中填写地址 <code>' + escapeHtml(window.location.origin) + '</code> 与主口令并点击「立即同步到 NAS」。</div>';
      return;
    }
    for (const v of data.vaults) {
      const box = document.createElement('div');
      box.style.cssText = 'border:1px solid var(--line);border-radius:14px;padding:12px;background:rgba(15,23,42,.45);';
      let rows = '';
      for (const it of v.items) {
        const keyAttr = encodeURIComponent(v.vaultId) + '|' + encodeURIComponent(it.kind) + '|' + encodeURIComponent(it.id);
        rows += '<tr>' +
          '<td><span class="badge">' + escapeHtml(KIND_LABELS[it.kind] || it.kind) + '</span></td>' +
          '<td><code>' + escapeHtml(it.id) + '</code>' + (it.deleted ? ' <span class="badge err">已删除</span>' : '') + '</td>' +
          '<td>' + fmtBytes(it.size) + '</td>' +
          '<td>' + fmtTime(it.updatedAt) + '</td>' +
          '<td>' + (it.historyCount > 0 ? '<button class="sec sm" data-hist="' + keyAttr + '">历史版本 (' + it.historyCount + ')</button>' : '<span class="muted">无历史</span>') + '</td>' +
        '</tr>';
      }
      box.innerHTML =
        '<div class="row" style="margin-bottom:8px;">' +
          '<strong>同步库：' + escapeHtml(v.vaultId) + '</strong>' +
          '<span class="muted">有效密文 ' + v.activeItemCount + ' 项 · ' + fmtBytes(v.totalBytes) + ' · 最近更新 ' + fmtTime(v.updatedAt) + '</span>' +
        '</div>' +
        '<div style="overflow-x:auto;"><table><thead><tr><th>类型</th><th>条目 ID</th><th>密文大小</th><th>更新时间</th><th>版本回滚</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<div class="hist-slot"></div>';
      box.querySelectorAll('[data-hist]').forEach((btn) => {
        btn.onclick = () => openHistory(btn.getAttribute('data-hist'), box.querySelector('.hist-slot'));
      });
      vList.appendChild(box);
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  async function openHistory(packed, slot) {
    const [vault, kind, id] = packed.split('|').map(decodeURIComponent);
    slot.innerHTML = '<div class="hist-box muted">正在加载历史版本…</div>';
    try {
      const data = await api('/admin/api/history?vault=' + encodeURIComponent(vault) + '&kind=' + encodeURIComponent(kind) + '&id=' + encodeURIComponent(id));
      if (!data.snapshots || data.snapshots.length === 0) {
        slot.innerHTML = '<div class="hist-box muted">暂无可回滚的历史密文快照。</div>';
        return;
      }
      const list = document.createElement('div');
      list.className = 'hist-box';
      list.innerHTML = '<div class="row" style="margin-bottom:6px;"><strong style="font-size:12px;">📜 ' + escapeHtml(KIND_LABELS[kind] || kind) + ' / ' + escapeHtml(id) + ' 历史快照</strong><button class="sec sm">关闭</button></div>';
      list.querySelector('button').onclick = () => { slot.innerHTML = ''; };
      for (const snap of data.snapshots) {
        const line = document.createElement('div');
        line.className = 'row';
        line.style.cssText = 'padding:6px 0;border-top:1px solid var(--line);font-size:12px;';
        line.innerHTML = '<span>' + fmtTime(snap.timestamp) + ' · <code>' + escapeHtml(snap.filename) + '</code> · ' + fmtBytes(snap.size) + '</span><button class="sm">回滚到此版本</button>';
        line.querySelector('button').onclick = async () => {
          if (!confirm('确认把 ' + id + ' 回滚到 ' + fmtTime(snap.timestamp) + ' 的历史密文？当前版本会自动保留到历史记录中。')) return;
          try {
            await api('/admin/api/history/restore', {
              method: 'POST',
              body: JSON.stringify({ vault, kind, id, filename: snap.filename }),
            });
            showNotice('回滚成功！若手机已清空请点「从 NAS 合并恢复」；若要覆盖手机端较新内容请点「从 NAS 覆盖恢复」。', 'ok');
            await loadOverview();
          } catch (err) {
            showNotice('回滚失败：' + err.message, 'err');
          }
        };
        list.appendChild(line);
      }
      slot.innerHTML = '';
      slot.appendChild(list);
    } catch (err) {
      slot.innerHTML = '<div class="hist-box muted">加载失败：' + escapeHtml(err.message) + '</div>';
    }
  }

  async function loadOverview() {
    const data = await api('/admin/api/overview');
    renderOverview(data);
  }

  $('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const pass = $('passInput').value;
    if (!pass || pass.length < 8) { showNotice('口令至少需要 8 位字符', 'err'); return; }
    $('btnLogin').disabled = true;
    $('btnLogin').textContent = '正在本地计算 PBKDF2 签名…';
    hideNotice();
    try {
      const ch = await api('/admin/api/challenge', { method: 'POST', body: '{}' });
      const authKeyBytes = await deriveAuthKeyBytes(pass);
      const proof = toHex(hmacSha256Bytes(authKeyBytes, enc.encode(ch.challenge)));
      await api('/admin/api/login', {
        method: 'POST',
        body: JSON.stringify({ challengeId: ch.challengeId, proof }),
      });
      $('passInput').value = '';
      setLoggedIn(true);
      await loadOverview();
      showNotice('已安全登录飞牛 NAS 加密同步控制台。', 'ok');
    } catch (err) {
      showNotice('登录失败：' + err.message, 'err');
    } finally {
      $('btnLogin').disabled = false;
      $('btnLogin').textContent = '签名登录控制台';
    }
  };

  $('btnRefresh').onclick = async () => {
    try { await loadOverview(); showNotice('已刷新磁盘容量与同步库状态。', 'ok'); }
    catch (err) { showNotice('刷新失败：' + err.message, 'err'); }
  };

  $('btnLogout').onclick = async () => {
    await api('/admin/api/logout', { method: 'POST', body: '{}' }).catch(() => {});
    setLoggedIn(false);
    showNotice('已退出登录。', 'ok');
  };

  $('btnSwitchDisk').onclick = async () => {
    if (!selectedDiskId) { showNotice('请先选择一块磁盘', 'err'); return; }
    const subdir = $('subdirInput').value.trim();
    const migrateData = $('migrateCheck').checked;
    $('btnSwitchDisk').disabled = true;
    $('btnSwitchDisk').textContent = migrateData ? '正在切换并迁移密文…' : '正在切换…';
    try {
      const res = await api('/admin/api/storage/select', {
        method: 'POST',
        body: JSON.stringify({ diskId: selectedDiskId, subdir, migrateData }),
      });
      showNotice('已切换到：' + res.activeDataDir + (res.migratedFiles > 0 ? '（已安全迁移 ' + res.migratedFiles + ' 个密文/索引文件）' : ''), 'ok');
      await loadOverview();
    } catch (err) {
      showNotice('切换磁盘失败：' + err.message, 'err');
    } finally {
      $('btnSwitchDisk').disabled = false;
      $('btnSwitchDisk').textContent = '切换到所选磁盘';
    }
  };

  $('btnSaveSettings').onclick = async () => {
    const val = Number($('historyMaxInput').value);
    try {
      await api('/admin/api/settings', {
        method: 'POST',
        body: JSON.stringify({ maxHistoryVersions: val }),
      });
      showNotice('历史版本保留设置已保存（重启 Docker 后依然生效）。', 'ok');
      await loadOverview();
    } catch (err) {
      showNotice('保存失败：' + err.message, 'err');
    }
  };

  // 初始化检查会话
  api('/admin/api/session').then(async (s) => {
    if (s.authenticated) {
      setLoggedIn(true);
      await loadOverview();
    } else {
      setLoggedIn(false);
    }
  }).catch(() => setLoggedIn(false));
})();
</script>
</body>
</html>`;

export function createNasSyncServer(options) {
  const passphrase = options?.passphrase ?? process.env.YCY_SYNC_PASSPHRASE ?? '';
  const initialDataDir = path.resolve(options?.dataDir ?? process.env.DATA_DIR ?? './data');
  const storageRootsDir = options?.storageRootsDir !== undefined
    ? (options.storageRootsDir ? path.resolve(options.storageRootsDir) : '')
    : (process.env.STORAGE_ROOTS_DIR ? path.resolve(process.env.STORAGE_ROOTS_DIR) : '');
  const configDir = path.resolve(options?.configDir ?? process.env.CONFIG_DIR ?? path.join(initialDataDir, '.ycy-sync-config'));
  const settingsFile = path.join(configDir, 'settings.json');
  const rawMaxHistory = options?.maxHistoryVersions ?? process.env.MAX_HISTORY_VERSIONS;
  const parsedMaxHistory = rawMaxHistory !== undefined && rawMaxHistory !== '' ? Number(rawMaxHistory) : 10;
  let maxHistoryVersions = Number.isFinite(parsedMaxHistory)
    ? Math.max(0, Math.min(50, Math.round(parsedMaxHistory)))
    : 10;
  const maxBodyBytes = Math.max(1024 * 1024, Number(options?.maxBodyBytes ?? process.env.MAX_BODY_BYTES ?? 64 * 1024 * 1024) || 64 * 1024 * 1024);
  const corsOrigin = String(options?.corsOrigin ?? process.env.CORS_ORIGIN ?? '*');

  const authKeyHex = deriveServerAuthKeyHex(passphrase);
  const authKeyBuf = Buffer.from(authKeyHex, 'hex');
  const usedNonces = new Map();
  const vaultQueues = new Map();
  const challenges = new Map();
  const adminSessions = new Map();
  const startedAt = Date.now();

  let activeDataDir = initialDataDir;
  let activeDiskId = 'default';
  let activeSubdir = '';
  let settingsLoadPromise = null;

  const discoverStorageDisks = async () => {
    const disks = [];
    const seenPaths = new Set();

    if (storageRootsDir) {
      const entries = await fs.readdir(storageRootsDir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const fullPath = path.resolve(storageRootsDir, entry.name);
        if (seenPaths.has(fullPath)) continue;
        seenPaths.add(fullPath);
        disks.push({
          id: `mount:${entry.name}`,
          label: entry.name,
          path: fullPath,
        });
      }
    }

    if (!seenPaths.has(initialDataDir)) {
      const alreadyCoveredByMount = disks.some((d) => isPathInside(d.path, initialDataDir));
      if (!alreadyCoveredByMount) {
        disks.unshift({
          id: 'default',
          label: '默认数据目录',
          path: initialDataDir,
        });
      }
    }

    const enriched = [];
    for (const disk of disks) {
      const stats = await probeDirectoryStats(disk.path);
      enriched.push({
        ...disk,
        ...stats,
        active: isPathInside(disk.path, activeDataDir),
      });
    }
    return enriched;
  };

  const loadSettingsOnce = async () => {
    const saved = await readJsonSafe(settingsFile, null);
    if (!saved || typeof saved !== 'object') {
      const disks = await discoverStorageDisks();
      const matched = disks.find((d) => isPathInside(d.path, activeDataDir)) || disks[0];
      if (matched) {
        activeDiskId = matched.id;
        if (storageRootsDir && !isPathInside(matched.path, activeDataDir)) {
          activeDataDir = matched.path;
        }
      }
      return;
    }

    if (Number.isFinite(Number(saved.maxHistoryVersions))) {
      maxHistoryVersions = Math.max(0, Math.min(50, Math.round(Number(saved.maxHistoryVersions))));
    }
    const disks = await discoverStorageDisks();
    if (typeof saved.activeDataDir === 'string') {
      const resolved = path.resolve(saved.activeDataDir);
      const matched = disks.find((d) => isPathInside(d.path, resolved));
      if (matched) {
        activeDataDir = resolved;
        activeDiskId = matched.id;
        activeSubdir = typeof saved.activeSubdir === 'string' ? saved.activeSubdir : '';
      }
    }
  };

  const ensureSettingsLoaded = async () => {
    if (!settingsLoadPromise) {
      settingsLoadPromise = loadSettingsOnce();
    }
    await settingsLoadPromise;
  };

  const persistSettings = async () => {
    await writeFileAtomic(settingsFile, JSON.stringify({
      version: 1,
      activeDataDir,
      activeDiskId,
      activeSubdir,
      maxHistoryVersions,
      updatedAt: Date.now(),
    }, null, 2));
  };

  const runInVaultLock = (vaultId, fn) => {
    const prev = vaultQueues.get(vaultId) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    vaultQueues.set(vaultId, next);
    next.finally(() => {
      if (vaultQueues.get(vaultId) === next) vaultQueues.delete(vaultId);
    });
    return next;
  };

  const cleanupNonces = (now) => {
    for (const [nonce, seenAt] of usedNonces.entries()) {
      if (now - seenAt > NONCE_TTL_MS) usedNonces.delete(nonce);
    }
    while (usedNonces.size > MAX_NONCE_CACHE) {
      const oldest = usedNonces.keys().next().value;
      if (oldest === undefined) break;
      usedNonces.delete(oldest);
    }
  };

  const cleanupAdminMaps = (now) => {
    for (const [id, item] of challenges.entries()) {
      if (now - item.createdAt > CHALLENGE_TTL_MS) challenges.delete(id);
    }
    for (const [token, item] of adminSessions.entries()) {
      if (now - item.createdAt > SESSION_TTL_MS) adminSessions.delete(token);
    }
  };

  const vaultRoot = (vaultId) => path.join(activeDataDir, 'vaults', vaultId);
  const indexPathFor = (vaultId) => path.join(vaultRoot(vaultId), 'index.json');
  const itemPathFor = (vaultId, kind, id) => path.join(vaultRoot(vaultId), 'items', kind, `${id}.ycyenc`);
  const historyDirFor = (vaultId, kind, id) => path.join(vaultRoot(vaultId), 'history', kind, id);

  const loadIndex = async (vaultId) => {
    const parsed = await readJsonSafe(indexPathFor(vaultId), null);
    if (parsed && typeof parsed === 'object' && parsed.items && typeof parsed.items === 'object') {
      return parsed;
    }
    return { version: 1, vault: vaultId, updatedAt: 0, items: {} };
  };

  const archiveExistingBlob = async (vaultId, kind, id) => {
    if (maxHistoryVersions <= 0) return;
    const currentFile = itemPathFor(vaultId, kind, id);
    let existingRaw = null;
    try {
      existingRaw = await fs.readFile(currentFile, 'utf8');
    } catch {
      return;
    }
    const histDir = historyDirFor(vaultId, kind, id);
    await fs.mkdir(histDir, { recursive: true });
    const shortHash = crypto.createHash('sha256').update(existingRaw, 'utf8').digest('hex').slice(0, 10);
    const snapshotName = `${Date.now()}-${shortHash}.ycyenc`;
    await writeFileAtomic(path.join(histDir, snapshotName), existingRaw);

    const files = (await fs.readdir(histDir))
      .filter((name) => name.endsWith('.ycyenc'))
      .sort();
    while (files.length > maxHistoryVersions) {
      const oldest = files.shift();
      if (oldest) {
        await fs.unlink(path.join(histDir, oldest)).catch(() => {});
      }
    }
  };

  const sendJson = (res, statusCode, payload, extraHeaders = {}) => {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': corsOrigin,
      'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-YCY-Sync-Version, X-YCY-Vault, X-YCY-Timestamp, X-YCY-Nonce, X-YCY-Body-Sha256, X-YCY-Signature',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    });
    res.end(body);
  };

  const verifyAuth = (req, pathname, bodyBuffer) => {
    const version = String(req.headers['x-ycy-sync-version'] || '');
    const vaultId = String(req.headers['x-ycy-vault'] || '');
    const timestampRaw = String(req.headers['x-ycy-timestamp'] || '');
    const nonce = String(req.headers['x-ycy-nonce'] || '').toLowerCase();
    const headerBodySha = String(req.headers['x-ycy-body-sha256'] || '').toLowerCase();
    const signature = String(req.headers['x-ycy-signature'] || '').toLowerCase();

    if (version !== String(PROTOCOL_VERSION)) {
      return { ok: false, status: 400, error: 'Unsupported sync protocol version' };
    }
    if (!isSafeVaultId(vaultId)) {
      return { ok: false, status: 400, error: 'Invalid vault id' };
    }
    const timestamp = Number(timestampRaw);
    const now = Date.now();
    if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > CLOCK_SKEW_MS) {
      return { ok: false, status: 401, error: 'Timestamp expired or clock skew exceeds 5 minutes' };
    }
    if (!/^[0-9a-f]{16,64}$/.test(nonce)) {
      return { ok: false, status: 401, error: 'Invalid nonce' };
    }
    cleanupNonces(now);
    if (usedNonces.has(nonce)) {
      return { ok: false, status: 401, error: 'Replay detected' };
    }

    const actualBodySha = crypto.createHash('sha256').update(bodyBuffer).digest('hex');
    if (!timingSafeEqualHex(headerBodySha, actualBodySha)) {
      return { ok: false, status: 401, error: 'Body integrity hash mismatch' };
    }

    const signingMessage = [
      String(req.method || 'GET').toUpperCase(),
      pathname,
      vaultId,
      timestampRaw,
      nonce,
      actualBodySha,
    ].join('\n');

    const expectedSig = crypto
      .createHmac('sha256', authKeyBuf)
      .update(signingMessage, 'utf8')
      .digest('hex');

    if (!timingSafeEqualHex(expectedSig, signature)) {
      return { ok: false, status: 401, error: 'Signature verification failed (passphrase mismatch)' };
    }

    usedNonces.set(nonce, now);
    return { ok: true, vaultId };
  };

  const hasValidAdminSession = (req) => {
    cleanupAdminMaps(Date.now());
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[ADMIN_COOKIE_NAME];
    if (!token) return false;
    return adminSessions.has(token);
  };

  const listVaultOverview = async () => {
    const vaultsBase = path.join(activeDataDir, 'vaults');
    const dirEntries = await fs.readdir(vaultsBase, { withFileTypes: true }).catch(() => []);
    const vaults = [];
    for (const entry of dirEntries) {
      if (!entry.isDirectory() || !isSafeVaultId(entry.name)) continue;
      const vaultId = entry.name;
      const index = await loadIndex(vaultId);
      const items = [];
      let activeItemCount = 0;
      let totalBytes = 0;
      for (const meta of Object.values(index.items || {})) {
        if (!meta || !isSafeKind(meta.kind) || !isSafeItemId(meta.id)) continue;
        const histFiles = (await fs.readdir(historyDirFor(vaultId, meta.kind, meta.id)).catch(() => []))
          .filter((name) => isSafeHistoryFilename(name));
        if (!meta.deleted) {
          activeItemCount += 1;
          totalBytes += Number(meta.size) || 0;
        }
        items.push({
          kind: meta.kind,
          id: meta.id,
          size: Number(meta.size) || 0,
          updatedAt: Number(meta.updatedAt) || 0,
          deleted: Boolean(meta.deleted),
          historyCount: histFiles.length,
        });
      }
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      vaults.push({
        vaultId,
        updatedAt: Number(index.updatedAt) || 0,
        activeItemCount,
        totalBytes,
        items,
      });
    }
    vaults.sort((a, b) => b.updatedAt - a.updatedAt);
    return vaults;
  };

  const adminHtml = buildAdminHtml();

  const server = http.createServer(async (req, res) => {
    try {
      await ensureSettingsLoaded();

      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': corsOrigin,
          'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, X-YCY-Sync-Version, X-YCY-Vault, X-YCY-Timestamp, X-YCY-Nonce, X-YCY-Body-Sha256, X-YCY-Signature',
          'Access-Control-Max-Age': '86400',
        });
        res.end();
        return;
      }

      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = url.pathname;

      // 网页管理控制台入口
      if (req.method === 'GET' && (pathname === '/' || pathname === '/admin' || pathname === '/admin/')) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(adminHtml);
        return;
      }

      if (req.method === 'GET' && pathname === '/health') {
        sendJson(res, 200, {
          ok: true,
          service: 'ycy-nas-sync',
          version: PROTOCOL_VERSION,
          algorithm: ALGORITHM,
          authRequired: true,
          webConsole: true,
          serverTime: Date.now(),
        });
        return;
      }

      // ---------------- 网页控制台 API ----------------
      if (pathname.startsWith('/admin/api/')) {
        if (req.method === 'GET' && pathname === '/admin/api/session') {
          sendJson(res, 200, { ok: true, authenticated: hasValidAdminSession(req) });
          return;
        }

        if (req.method === 'POST' && pathname === '/admin/api/challenge') {
          cleanupAdminMaps(Date.now());
          const challengeId = crypto.randomBytes(12).toString('hex');
          const challenge = crypto.randomBytes(32).toString('hex');
          challenges.set(challengeId, { challenge, createdAt: Date.now() });
          sendJson(res, 200, { ok: true, challengeId, challenge });
          return;
        }

        if (req.method === 'POST' && pathname === '/admin/api/login') {
          const bodyBuf = await readBodyBuffer(req, 64 * 1024);
          let parsed = {};
          try { parsed = JSON.parse(bodyBuf.toString('utf8') || '{}'); } catch {}
          const challengeId = String(parsed.challengeId || '');
          const proof = String(parsed.proof || '').toLowerCase();
          cleanupAdminMaps(Date.now());
          const entry = challenges.get(challengeId);
          challenges.delete(challengeId);
          if (!entry) {
            sendJson(res, 401, { ok: false, error: '登录挑战已过期，请重试' });
            return;
          }
          const expectedProof = crypto
            .createHmac('sha256', authKeyBuf)
            .update(entry.challenge, 'utf8')
            .digest('hex');
          if (!timingSafeEqualHex(expectedProof, proof)) {
            sendJson(res, 401, { ok: false, error: '主口令验证失败' });
            return;
          }
          const sessionToken = crypto.randomBytes(32).toString('hex');
          adminSessions.set(sessionToken, { createdAt: Date.now() });
          sendJson(
            res,
            200,
            { ok: true },
            { 'Set-Cookie': `${ADMIN_COOKIE_NAME}=${sessionToken}; HttpOnly; SameSite=Strict; Path=/admin/api; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}` },
          );
          return;
        }

        if (req.method === 'POST' && pathname === '/admin/api/logout') {
          const cookies = parseCookies(req.headers.cookie);
          if (cookies[ADMIN_COOKIE_NAME]) adminSessions.delete(cookies[ADMIN_COOKIE_NAME]);
          sendJson(
            res,
            200,
            { ok: true },
            { 'Set-Cookie': `${ADMIN_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/admin/api; Max-Age=0` },
          );
          return;
        }

        // 以下管理接口必须已通过 Cookie 登录或携带合法 HMAC 签名
        const bodyBuf = (req.method === 'POST' || req.method === 'PUT')
          ? await readBodyBuffer(req, 1024 * 1024)
          : Buffer.alloc(0);
        const authed = hasValidAdminSession(req) || verifyAuth(req, pathname, bodyBuf).ok;
        if (!authed) {
          sendJson(res, 401, { ok: false, error: '请先登录管理控制台' });
          return;
        }

        if (req.method === 'GET' && pathname === '/admin/api/overview') {
          const [disks, vaults] = await Promise.all([discoverStorageDisks(), listVaultOverview()]);
          sendJson(res, 200, {
            ok: true,
            activeDataDir,
            activeDiskId,
            activeSubdir,
            maxHistoryVersions,
            maxBodyBytes,
            uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
            serverTime: Date.now(),
            disks,
            vaults,
          });
          return;
        }

        if (req.method === 'POST' && pathname === '/admin/api/storage/select') {
          let parsed = {};
          try { parsed = JSON.parse(bodyBuf.toString('utf8') || '{}'); } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
            return;
          }
          const diskId = String(parsed.diskId || '');
          const subdir = sanitizeSubdir(parsed.subdir || '');
          if (subdir === null) {
            sendJson(res, 400, { ok: false, error: '子目录名称不合法（禁止包含斜杠或 ..）' });
            return;
          }
          const migrateData = parsed.migrateData !== false;
          const disks = await discoverStorageDisks();
          const chosen = disks.find((d) => d.id === diskId);
          if (!chosen) {
            sendJson(res, 404, { ok: false, error: '未找到所选磁盘挂载点' });
            return;
          }
          if (!chosen.writable) {
            sendJson(res, 400, { ok: false, error: '所选磁盘当前不可写入，请检查飞牛 NAS 目录权限' });
            return;
          }

          const targetDir = subdir ? path.resolve(chosen.path, subdir) : path.resolve(chosen.path);
          if (!isPathInside(chosen.path, targetDir)) {
            sendJson(res, 400, { ok: false, error: '目标目录超出所选磁盘范围' });
            return;
          }

          const targetStats = await probeDirectoryStats(targetDir);
          if (!targetStats.writable) {
            sendJson(res, 400, { ok: false, error: '无法写入目标子目录，请检查权限' });
            return;
          }

          // 等待所有正在落盘的同步队列完成，避免切盘迁移时读到半写状态
          await Promise.all([...vaultQueues.values()].map((p) => p.catch(() => {})));

          const previousDir = activeDataDir;
          let migratedFiles = 0;
          let migratedBytes = 0;
          if (migrateData && path.resolve(previousDir) !== path.resolve(targetDir)) {
            const srcVaults = path.join(previousDir, 'vaults');
            const destVaults = path.join(targetDir, 'vaults');
            const srcExists = await fs.stat(srcVaults).then((s) => s.isDirectory()).catch(() => false);
            if (srcExists) {
              const copied = await copyDirectoryRecursive(srcVaults, destVaults);
              migratedFiles = copied.copiedFiles;
              migratedBytes = copied.copiedBytes;
            }
          }

          activeDataDir = targetDir;
          activeDiskId = chosen.id;
          activeSubdir = subdir;
          await persistSettings();

          sendJson(res, 200, {
            ok: true,
            activeDataDir,
            activeDiskId,
            activeSubdir,
            migratedFiles,
            migratedBytes,
          });
          return;
        }

        if (req.method === 'POST' && pathname === '/admin/api/settings') {
          let parsed = {};
          try { parsed = JSON.parse(bodyBuf.toString('utf8') || '{}'); } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
            return;
          }
          const nextMax = Number(parsed.maxHistoryVersions);
          if (!Number.isFinite(nextMax) || nextMax < 0 || nextMax > 50) {
            sendJson(res, 400, { ok: false, error: '历史版本保留份数必须在 0 ~ 50 之间' });
            return;
          }
          maxHistoryVersions = Math.round(nextMax);
          await persistSettings();
          sendJson(res, 200, { ok: true, maxHistoryVersions });
          return;
        }

        if (req.method === 'GET' && pathname === '/admin/api/history') {
          const vault = url.searchParams.get('vault') || '';
          const kind = url.searchParams.get('kind') || '';
          const id = url.searchParams.get('id') || '';
          if (!isSafeVaultId(vault) || !isSafeKind(kind) || !isSafeItemId(id)) {
            sendJson(res, 400, { ok: false, error: 'Invalid query parameters' });
            return;
          }
          const histDir = historyDirFor(vault, kind, id);
          const names = (await fs.readdir(histDir).catch(() => []))
            .filter((name) => isSafeHistoryFilename(name))
            .sort()
            .reverse();
          const snapshots = [];
          for (const filename of names) {
            const st = await fs.stat(path.join(histDir, filename)).catch(() => null);
            const tsPart = Number(filename.split('-')[0]);
            snapshots.push({
              filename,
              timestamp: Number.isFinite(tsPart) ? tsPart : (st?.mtimeMs || 0),
              size: st?.size || 0,
            });
          }
          sendJson(res, 200, { ok: true, snapshots });
          return;
        }

        if (req.method === 'POST' && pathname === '/admin/api/history/restore') {
          let parsed = {};
          try { parsed = JSON.parse(bodyBuf.toString('utf8') || '{}'); } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
            return;
          }
          const vault = String(parsed.vault || '');
          const kind = String(parsed.kind || '');
          const id = String(parsed.id || '');
          const filename = String(parsed.filename || '');
          if (!isSafeVaultId(vault) || !isSafeKind(kind) || !isSafeItemId(id) || !isSafeHistoryFilename(filename)) {
            sendJson(res, 400, { ok: false, error: '参数无效' });
            return;
          }
          const snapPath = path.join(historyDirFor(vault, kind, id), filename);
          const rawSnap = await fs.readFile(snapPath, 'utf8').catch(() => null);
          if (!rawSnap) {
            sendJson(res, 404, { ok: false, error: '历史快照文件不存在' });
            return;
          }
          let envelope;
          try { envelope = JSON.parse(rawSnap); } catch {
            sendJson(res, 400, { ok: false, error: '历史快照已损坏' });
            return;
          }
          if (!isValidEnvelope(envelope, vault)) {
            sendJson(res, 400, { ok: false, error: '历史快照密文格式无效' });
            return;
          }
          const meta = await runInVaultLock(vault, async () => {
            await archiveExistingBlob(vault, kind, id);
            await writeFileAtomic(itemPathFor(vault, kind, id), rawSnap);
            const index = await loadIndex(vault);
            const now = Date.now();
            const nextMeta = {
              kind,
              id,
              contentHash: crypto.createHash('sha256').update(envelope.ct, 'utf8').digest('hex'),
              updatedAt: now,
              serverReceivedAt: now,
              size: Buffer.byteLength(rawSnap, 'utf8'),
              deleted: false,
            };
            index.items[`${kind}:${id}`] = nextMeta;
            index.updatedAt = now;
            await writeFileAtomic(indexPathFor(vault), JSON.stringify(index, null, 2));
            return nextMeta;
          });
          sendJson(res, 200, { ok: true, meta });
          return;
        }

        sendJson(res, 404, { ok: false, error: 'Admin endpoint not found' });
        return;
      }

      // ---------------- App 端到端同步 API (/api/v1/*) ----------------
      const bodyBuffer = (req.method === 'PUT' || req.method === 'POST')
        ? await readBodyBuffer(req, maxBodyBytes)
        : Buffer.alloc(0);

      const auth = verifyAuth(req, pathname, bodyBuffer);
      if (!auth.ok) {
        sendJson(res, auth.status, { ok: false, error: auth.error });
        return;
      }
      const { vaultId } = auth;

      if (req.method === 'GET' && pathname === '/api/v1/ping') {
        const index = await loadIndex(vaultId);
        const entries = Object.values(index.items || {});
        const activeItems = entries.filter((item) => !item.deleted);
        const totalBytes = activeItems.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
        sendJson(res, 200, {
          ok: true,
          service: 'ycy-nas-sync',
          version: PROTOCOL_VERSION,
          vault: vaultId,
          activeDataDir,
          itemCount: activeItems.length,
          totalBytes,
          maxHistoryVersions,
          serverTime: Date.now(),
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/v1/manifest') {
        const index = await loadIndex(vaultId);
        sendJson(res, 200, {
          ok: true,
          vault: vaultId,
          updatedAt: index.updatedAt || 0,
          items: index.items || {},
          serverTime: Date.now(),
        });
        return;
      }

      const itemMatch = pathname.match(/^\/api\/v1\/items\/([a-z_]+)\/([a-zA-Z0-9_-]{1,160})$/);
      if (itemMatch) {
        const [, kind, id] = itemMatch;
        if (!isSafeKind(kind) || !isSafeItemId(id)) {
          sendJson(res, 400, { ok: false, error: 'Invalid item kind or id' });
          return;
        }
        const key = `${kind}:${id}`;

        if (req.method === 'GET') {
          const index = await loadIndex(vaultId);
          const meta = index.items?.[key];
          if (!meta || meta.deleted) {
            sendJson(res, 404, { ok: false, error: 'Item not found' });
            return;
          }
          const raw = await fs.readFile(itemPathFor(vaultId, kind, id), 'utf8').catch(() => null);
          if (!raw) {
            sendJson(res, 404, { ok: false, error: 'Encrypted blob missing' });
            return;
          }
          sendJson(res, 200, {
            ok: true,
            meta,
            envelope: JSON.parse(raw),
          });
          return;
        }

        if (req.method === 'PUT') {
          let parsedBody;
          try {
            parsedBody = JSON.parse(bodyBuffer.toString('utf8'));
          } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
            return;
          }
          const envelope = parsedBody?.envelope;
          if (!isValidEnvelope(envelope, vaultId)) {
            sendJson(res, 400, { ok: false, error: 'Invalid YCY-E2EE-V1 envelope' });
            return;
          }
          const contentHash = isSha256Hex(parsedBody?.contentHash)
            ? parsedBody.contentHash.toLowerCase()
            : crypto.createHash('sha256').update(envelope.ct, 'utf8').digest('hex');
          const clientUpdatedAt = Number(parsedBody?.updatedAt);
          const updatedAt = Number.isFinite(clientUpdatedAt) && clientUpdatedAt > 0
            ? Math.min(clientUpdatedAt, Date.now() + CLOCK_SKEW_MS)
            : Date.now();
          const incomingMessageCount = Number.isFinite(Number(parsedBody?.messageCount))
            ? Math.max(0, Math.round(Number(parsedBody.messageCount)))
            : undefined;
          const incomingUserMessageCount = Number.isFinite(Number(parsedBody?.userMessageCount))
            ? Math.max(0, Math.round(Number(parsedBody.userMessageCount)))
            : undefined;
          const forceOverwrite = parsedBody?.forceOverwrite === true;

          const writeResult = await runInVaultLock(vaultId, async () => {
            const index = await loadIndex(vaultId);
            const serializedEnvelope = JSON.stringify(envelope);
            const existingMeta = index.items[key];

            // 服务端防误清兜底：若 NAS 上已有真实多轮聊天记录或历史存档，拒绝被空会话/仅开场白静默覆盖！
            if (!forceOverwrite && existingMeta && !existingMeta.deleted) {
              if (kind === 'session') {
                const existingHasRealChat = (Number(existingMeta.userMessageCount) || 0) >= 1
                  || (Number(existingMeta.messageCount) || 0) >= 2
                  || (existingMeta.messageCount === undefined && (Number(existingMeta.size) || 0) > 2048);
                const incomingLooksCleared = (incomingMessageCount !== undefined && incomingMessageCount <= 1 && (incomingUserMessageCount ?? 0) === 0)
                  || (incomingMessageCount !== undefined && Number(existingMeta.messageCount || 0) >= 4 && incomingMessageCount < Math.floor(Number(existingMeta.messageCount) * 0.5));
                if (existingHasRealChat && incomingLooksCleared) {
                  return { protected: true, reason: 'shrink_guard_preserved_session', meta: existingMeta };
                }
              }
              if (kind === 'archive') {
                const existingArchiveCount = Number(existingMeta.messageCount) || 0;
                if (existingArchiveCount > 0 && incomingMessageCount !== undefined && incomingMessageCount === 0) {
                  return { protected: true, reason: 'shrink_guard_preserved_archive', meta: existingMeta };
                }
              }
            }

            if (existingMeta && !existingMeta.deleted && existingMeta.contentHash !== contentHash) {
              await archiveExistingBlob(vaultId, kind, id);
            }
            await writeFileAtomic(itemPathFor(vaultId, kind, id), serializedEnvelope);
            const nextMeta = {
              kind,
              id,
              contentHash,
              updatedAt,
              serverReceivedAt: Date.now(),
              size: Buffer.byteLength(serializedEnvelope, 'utf8'),
              ...(incomingMessageCount !== undefined ? { messageCount: incomingMessageCount } : {}),
              ...(incomingUserMessageCount !== undefined ? { userMessageCount: incomingUserMessageCount } : {}),
              deleted: false,
            };
            index.items[key] = nextMeta;
            index.updatedAt = Date.now();
            await writeFileAtomic(indexPathFor(vaultId), JSON.stringify(index, null, 2));
            return { protected: false, meta: nextMeta };
          });

          sendJson(res, 200, {
            ok: true,
            protected: Boolean(writeResult.protected),
            ...(writeResult.reason ? { reason: writeResult.reason } : {}),
            meta: writeResult.meta,
          });
          return;
        }

        if (req.method === 'DELETE') {
          const resultMeta = await runInVaultLock(vaultId, async () => {
            const index = await loadIndex(vaultId);
            await archiveExistingBlob(vaultId, kind, id);
            await fs.unlink(itemPathFor(vaultId, kind, id)).catch(() => {});
            const now = Date.now();
            const tombstone = {
              kind,
              id,
              contentHash: '',
              updatedAt: now,
              serverReceivedAt: now,
              size: 0,
              deleted: true,
            };
            index.items[key] = tombstone;
            index.updatedAt = now;
            await writeFileAtomic(indexPathFor(vaultId), JSON.stringify(index, null, 2));
            return tombstone;
          });
          sendJson(res, 200, { ok: true, meta: resultMeta });
          return;
        }
      }

      sendJson(res, 404, { ok: false, error: 'Not found' });
    } catch (error) {
      const status = Number(error?.statusCode) || 500;
      sendJson(res, status, {
        ok: false,
        error: status === 413 ? 'Payload exceeds server limit' : (error instanceof Error ? error.message : 'Internal server error'),
      });
    }
  });

  // 防止移动网络/5G 或加密耗时稍长时 Node 默认 5 秒 keepAliveTimeout 提前断开导致 Android OkHttp 报 unexpected end of stream
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 70_000;
  server.requestTimeout = 180_000;

  return server;
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const port = Number(process.env.PORT || 8788);
  const host = String(process.env.BIND_HOST || '0.0.0.0');
  const dataDir = path.resolve(process.env.DATA_DIR || './data');
  const storageRootsDir = process.env.STORAGE_ROOTS_DIR ? path.resolve(process.env.STORAGE_ROOTS_DIR) : '';
  const configDir = process.env.CONFIG_DIR ? path.resolve(process.env.CONFIG_DIR) : path.join(dataDir, '.ycy-sync-config');
  const passphrase = process.env.YCY_SYNC_PASSPHRASE || '';

  if (passphrase.length < 8) {
    console.error('[ycy-nas-sync] 启动失败：请设置环境变量 YCY_SYNC_PASSPHRASE（至少 8 位字符）。');
    process.exit(1);
  }

  const server = createNasSyncServer({ passphrase, dataDir, storageRootsDir, configDir });
  const shutdown = () => {
    server.closeAllConnections?.();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  server.listen(port, host, () => {
    console.log(`[ycy-nas-sync] 已启动监听 http://${host}:${port}`);
    console.log(`[ycy-nas-sync] 网页管理控制台: http://你的飞牛IP:${port}/`);
    console.log(`[ycy-nas-sync] 默认存储目录: ${dataDir}${storageRootsDir ? ` | 多盘挂载根目录: ${storageRootsDir}` : ''}`);
    console.log('[ycy-nas-sync] 协议: YCY-E2EE-V1（端到端加密 + HMAC-SHA256 防重放鉴权）');
  });
}
