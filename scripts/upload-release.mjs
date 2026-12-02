#!/usr/bin/env node

/**
 * 幻触 (Phantouch) 发布物上传器
 *
 * 把所有对外发布的东西统一推到 Cloudflare R2：
 *
 *   app/version.json        ← APK 全量更新清单（客户端检查更新读取）
 *   app/Phantouch.apk       ← APK 安装包
 *   manifest.json           ← 热更新清单（Worker 读取）
 *   bundles/<zip>           ← 热更新完整包（差分失败兜底）
 *   files/<sha256>          ← 热更新差分文件（按内容哈希去重）
 *
 * 这样代码仓库可以保持私有，发布物依然能对外分发。
 *
 * 用法：
 *   node scripts/upload-release.mjs --bucket phantouch-update
 *   node scripts/upload-release.mjs --bucket phantouch-update --apk release/Phantouch.apk
 *   node scripts/upload-release.mjs --bucket phantouch-update --dry-run
 *
 * 需要 wrangler 已认证（CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID）。
 */

import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const parseArgs = (argv) => {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
};

const args = parseArgs(process.argv.slice(2));
const bucket = typeof args.bucket === 'string' ? args.bucket : 'phantouch-update';
const manifestPath = resolve(ROOT, typeof args.manifest === 'string' ? args.manifest : 'ota_manifest.json');
const versionPath = resolve(ROOT, typeof args.version === 'string' ? args.version : 'version.json');
const otaOnly = Boolean(args['ota-only']) || (!args.apk && !args['include-apk']);
const resolveApkPath = () => {
  if (otaOnly) return null;
  if (typeof args.apk === 'string') return resolve(ROOT, args.apk);
  const fallbacks = [
    resolve(ROOT, 'release/Phantouch.apk'),
    resolve(ROOT, 'android/app/build/outputs/apk/release/app-release.apk'),
    resolve(ROOT, 'android/app/build/outputs/apk/debug/app-debug.apk'),
  ];
  for (const f of fallbacks) {
    if (existsSync(f)) return f;
  }
  return null;
};
const apkPath = resolveApkPath();
const apkKey = typeof args['apk-key'] === 'string' ? args['apk-key'] : 'app/Phantouch.apk';
const distDir = resolve(ROOT, typeof args.path === 'string' ? args.path : 'dist');
const dryRun = Boolean(args['dry-run']);
const workerUrl = typeof args['worker-url'] === 'string' ? args['worker-url'].replace(/\/+$/, '') : 'https://phantouch-updates.mossyi.workers.dev';

const resolveWrangler = () => {
  const candidates = [
    resolve(ROOT, 'cloudflare/updater-worker/node_modules/wrangler/bin/wrangler.js'),
    resolve(ROOT, 'node_modules/wrangler/bin/wrangler.js'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
};

const wranglerEntry = resolveWrangler();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 上传单个对象。wrangler 的 r2 put 会间歇性报 "fetch failed"
 * （连接抖动 / 限流），这类错误是可重试的：否则一次抖动就会让整次发布
 * 停在半成品状态（清单已换、差分包没传完）。只对瞬时错误重试。
 */
const TRANSIENT_PATTERN = /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|socket hang up|network|401|Unauthorized|Authentication error|429|500|502|503|504/i;

/** 并发上传前先串行执行一次轻量 whoami，提前刷新 Wrangler OAuth 令牌，避免多路并发刷新触发 401 竞态。 */
const preflightWranglerAuth = async () => {
  if (dryRun || !wranglerEntry) return;
  try {
    await execFileAsync(process.execPath, [wranglerEntry, 'whoami'], { cwd: ROOT, maxBuffer: 4 * 1024 * 1024 });
  } catch {
    // 非致命，后续 put 仍会带重试执行
  }
};

/** 每个对象上传成功后的间隔，避免连续 PUT 触发 Cloudflare 侧瞬时拒绝。 */
const PUT_PACING_MS = 200;

const put = async (key, file) => {
  if (dryRun) {
    console.log(`  [dry-run] ${key}`);
    return;
  }
  if (!wranglerEntry) {
    throw new Error('未找到 wrangler，请先在 cloudflare/updater-worker 下执行 npm install');
  }
  const maxAttempts = 6;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await execFileAsync(
        process.execPath,
        [wranglerEntry, 'r2', 'object', 'put', `${bucket}/${key}`, '--file', file, '--remote'],
        { cwd: ROOT, maxBuffer: 32 * 1024 * 1024 },
      );
      // 轻微节流：连续快速 PUT 会触发 Cloudflare 侧的瞬时拒绝（表现为 fetch failed）。
      await sleep(PUT_PACING_MS);
      return;
    } catch (error) {
      const detail = `${error?.stderr || ''}${error?.stdout || ''}${error?.message || ''}`;
      const transient = TRANSIENT_PATTERN.test(detail);
      if (attempt >= maxAttempts || !transient) throw error;
      const backoffMs = 1500 * attempt;
      console.warn(`  ↻ ${key} 上传失败（第 ${attempt}/${maxAttempts} 次，疑似瞬时网络问题），${backoffMs}ms 后重试…`);
      await sleep(backoffMs);
    }
  }
};

const fetchLiveR2Hashes = async () => {
  if (dryRun || !wranglerEntry) return null;
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [wranglerEntry, 'r2', 'object', 'get', `${bucket}/manifest.json`, '--pipe', '--remote'],
      { maxBuffer: 20_000_000 },
    );
    const live = JSON.parse(stdout);
    const set = new Set();
    for (const p of Object.keys(live || {})) {
      for (const f of live[p]?.files || []) {
        if (f?.file_hash) set.add(f.file_hash);
      }
    }
    return set;
  } catch {
    return null;
  }
};

const objectExists = async (hash) => {
  if (!workerUrl) return false;
  try {
    const response = await fetch(`${workerUrl}/files/${hash}`, {
      method: 'HEAD',
      signal: AbortSignal.timeout(4000),
    });
    return response.ok;
  } catch {
    return false;
  }
};

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

console.log(`📤 上传目标：R2 存储桶 "${bucket}"${dryRun ? '（dry-run）' : ''}`);
await preflightWranglerAuth();

// ── 1. APK 全量更新：仅在显式传 --apk 或 --include-apk 时发布，纯热更新绝不覆盖远端 APK / app/version.json ──
if (otaOnly) {
  console.log('\n[APK 全量更新] 已跳过（纯 Web 热更新模式，避免误推旧 APK 触发降级安装错误）');
} else {
  console.log('\n[APK 全量更新]');
  if (apkPath) {
    if (existsSync(apkPath)) {
      const info = await stat(apkPath);
      console.log(`  ↳ 优先上传安装包：${apkKey} (${mb(info.size)})`);
      await put(apkKey, apkPath);
    } else {
      console.warn(`  ⚠️  找不到 APK：${apkPath}，跳过`);
    }
  } else {
    console.log('  ↳ 未提供 --apk，跳过安装包上传');
  }

  if (existsSync(versionPath)) {
    const info = await stat(versionPath);
    console.log(`  ↳ 发布版本清单：app/version.json (${mb(info.size)})`);
    await put('app/version.json', versionPath);
  } else {
    console.warn(`  ⚠️  找不到 ${versionPath}，跳过更新清单`);
  }
}

// ── 2. 热更新：清单 + 完整包 + 差分文件 ────────────────────────
if (!existsSync(manifestPath)) {
  console.warn(`\n⚠️  找不到 ${manifestPath}，跳过热更新上传（可先运行 node scripts/build-ota-bundle.mjs）`);
  console.log('\n================================================================');
  console.log('✅ 上传完成（仅 APK 部分）');
  console.log('================================================================\n');
  process.exit(0);
}

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const platforms = Object.keys(manifest);
let uploadedFiles = 0;
let skippedFiles = 0;

for (const platform of platforms) {
  const entry = manifest[platform];
  console.log(`\n[热更新 · ${platform}] ${entry.version}`);

  const zipFile = resolve(ROOT, entry.key.replace(/^bundles\//, ''));
  if (existsSync(zipFile)) {
    const info = await stat(zipFile);
    console.log(`  ↳ 完整包 ${entry.key} (${mb(info.size)})`);
    await put(entry.key, zipFile);
  } else {
    console.warn(`  ⚠️  找不到完整包：${zipFile}，跳过`);
  }

  const files = entry.files || [];
  const uniqueHashes = new Map();
  for (const file of files) {
    if (!uniqueHashes.has(file.file_hash)) uniqueHashes.set(file.file_hash, file.file_name);
  }
  const liveHashes = await fetchLiveR2Hashes();
  const toUpload = [];
  for (const [hash, fileName] of uniqueHashes) {
    if (liveHashes ? liveHashes.has(hash) : await objectExists(hash)) {
      skippedFiles += 1;
      continue;
    }
    const filePath = join(distDir, ...fileName.split('/'));
    if (!existsSync(filePath)) {
      console.warn(`  ⚠️  找不到文件：${fileName}`);
      continue;
    }
    toUpload.push([hash, filePath]);
  }
  console.log(`  ↳ 差分文件 ${uniqueHashes.size} 个（已命中 R2 缓存跳过 ${skippedFiles} 个，待上传 ${toUpload.length} 个，4 路并发）`);

  let cursor = 0;
  const concurrency = Math.min(4, Math.max(1, toUpload.length));
  const worker = async () => {
    while (cursor < toUpload.length) {
      const [hash, filePath] = toUpload[cursor++];
      await put(`files/${hash}`, filePath);
      uploadedFiles += 1;
      if (uploadedFiles % 15 === 0 || uploadedFiles === toUpload.length) {
        console.log(`  ↳ 差分上传进度：${uploadedFiles}/${toUpload.length}`);
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
}

console.log('\n[热更新清单]');
await put('manifest.json', manifestPath);

console.log('\n================================================================');
console.log(`✅ 上传完成：新增 ${uploadedFiles} 个差分文件，跳过 ${skippedFiles} 个已存在文件`);
console.log('================================================================\n');
