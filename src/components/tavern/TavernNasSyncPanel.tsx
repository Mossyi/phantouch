import React, { useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudUpload,
  CloudDownload,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Eye,
  EyeOff,
  KeyRound,
  Copy,
  ShieldCheck,
  Server,
} from 'lucide-react';
import {
  getTavernNasSyncProgress,
  loadTavernNasSyncConfig,
  loadTavernNasSyncState,
  pullTavernDataFromNas,
  pushTavernDataToNas,
  saveTavernNasSyncConfig,
  subscribeTavernNasSyncStatus,
  testNasSyncConnection,
  type TavernNasSyncConfig,
  type TavernNasSyncState,
} from '../../core/tavern/tavernRemoteSync';
import { generateStrongSyncPassphrase } from '../../core/tavern/tavernSyncCrypto';

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

const formatSyncTime = (ts: number) => {
  if (!ts) return '尚未同步';
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return '刚刚';
  }
};

export function TavernNasSyncPanel() {
  const [config, setConfig] = useState<TavernNasSyncConfig>(() => loadTavernNasSyncConfig());
  const [syncState, setSyncState] = useState<TavernNasSyncState>(() => loadTavernNasSyncState());
  const [progressText, setProgressText] = useState<string>(() => getTavernNasSyncProgress());
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [busyAction, setBusyAction] = useState<'test' | 'push' | 'pull_merge' | 'pull_overwrite' | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [notice, setNotice] = useState('');
  const [copiedCompose, setCopiedCompose] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeTavernNasSyncStatus(() => {
      setSyncState(loadTavernNasSyncState());
      setProgressText(getTavernNasSyncProgress());
    });
    return unsubscribe;
  }, []);

  const pendingCount = syncState.pendingKeys.length + syncState.pendingDeletes.length;

  const updateConfig = (patch: Partial<TavernNasSyncConfig>) => {
    setConfig((prev) => {
      const next: TavernNasSyncConfig = {
        ...prev,
        ...patch,
        scope: {
          ...prev.scope,
          ...(patch.scope || {}),
        },
      };
      return next;
    });
  };

  const persistCurrentConfig = (override?: Partial<TavernNasSyncConfig>): TavernNasSyncConfig => {
    const mergedRaw = {
      ...config,
      ...(override || {}),
      scope: {
        ...config.scope,
        ...(override?.scope || {}),
      },
    };
    const next = saveTavernNasSyncConfig(mergedRaw);
    // 若用户刚填到一半的地址还不合法，保留输入框里的草稿，不要失焦瞬间清空
    setConfig(
      mergedRaw.endpointUrl.trim() && !next.endpointUrl
        ? { ...next, endpointUrl: mergedRaw.endpointUrl }
        : next,
    );
    return next;
  };

  const handleSaveAndTest = async () => {
    const saved = persistCurrentConfig();
    setBusyAction('test');
    setNotice('正在验证连接与 HMAC-SHA256 端到端口令…');
    try {
      const res = await testNasSyncConnection(saved);
      setNotice(res.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePushNow = async () => {
    const saved = persistCurrentConfig();
    setBusyAction('push');
    setNotice('正在加密并增量推送到 NAS…');
    try {
      const res = await pushTavernDataToNas({ fullScan: true, configOverride: saved });
      if (res.ok) {
        const protectHint = res.protectedCount > 0
          ? `，已自动保护 ${res.protectedCount} 项 NAS 聊天/存档备份不被空记录覆盖`
          : '';
        setNotice(`推送完成：新上传 ${res.uploaded} 项，删除 ${res.deleted} 项，未变更跳过 ${res.skipped} 项${protectHint}（全程 AES-256 + HMAC 密文）。`);
      } else {
        setNotice(`部分推送失败（成功 ${res.uploaded}，失败 ${res.failed}）：${res.errors[0] || '请检查网络与口令'}`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handlePull = async (mode: 'merge' | 'overwrite') => {
    const saved = persistCurrentConfig();
    setConfirmOverwrite(false);
    setBusyAction(mode === 'merge' ? 'pull_merge' : 'pull_overwrite');
    setNotice(mode === 'merge' ? '正在从 NAS 拉取密文并校验合并恢复…' : '正在从 NAS 拉取密文并覆盖恢复…');
    try {
      const res = await pullTavernDataFromNas(mode, saved);
      if (res.ok) {
        setNotice(
          `恢复完成：角色卡 ${res.cardsRestored}、聊天会话 ${res.sessionsRestored}、历史存档 ${res.archivesRestored}、世界书 ${res.worldbooksRestored}、预设 ${res.presetsRestored}（跳过 ${res.skipped} 项，因满额跳过 ${res.archivesSkippedFull} 份存档）。`,
        );
      } else {
        setNotice(`恢复出现错误（失败 ${res.failed} 项）：${res.errors[0] || '请检查加密口令是否一致'}`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const composeSnippet = useMemo(() => {
    const safePass = (config.passphrase || '请替换为你自己的16位以上强口令').replace(/"/g, '\\"');
    return [
      'services:',
      '  ycy-nas-sync:',
      '    image: node:20-alpine',
      '    container_name: ycy-nas-sync',
      '    restart: unless-stopped',
      '    working_dir: /app',
      '    command: ["node", "/app/server.mjs"]',
      '    ports:',
      '      - "8788:8788"',
      '    environment:',
      `      YCY_SYNC_PASSPHRASE: "${safePass}"`,
      '      PORT: "8788"',
      '      CONFIG_DIR: "/config"',
      '      STORAGE_ROOTS_DIR: "/storage"',
      '      DATA_DIR: "/storage/盘1-主存储"',
      '      MAX_HISTORY_VERSIONS: "10"',
      '    volumes:',
      '      - ./server.mjs:/app/server.mjs:ro',
      '      - ./config:/config',
      '      - ./data:/storage/盘1-主存储',
      '      # 可继续挂载其他飞牛硬盘到 /storage/盘名称，在网页控制台一键切换：',
      '      # - /vol2/1000/ycy-sync:/storage/盘2-机械备份盘',
    ].join('\n');
  }, [config.passphrase]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`已复制${label}`);
      if (label.includes('Compose')) {
        setCopiedCompose(true);
        setTimeout(() => setCopiedCompose(false), 1800);
      }
    } catch {
      setNotice('当前环境不支持自动剪贴板，请手动全选复制。');
    }
  };

  const statusBadge = () => {
    if (!config.enabled) {
      return <span className="text-[11px] px-2 py-0.5 rounded-full border border-[var(--line)] ui-muted">未开启</span>;
    }
    if (syncState.lastStatus === 'syncing' || busyAction) {
      return (
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-500 inline-flex items-center gap-1">
          <RefreshCw className="w-3 h-3 animate-spin" /> 同步中
        </span>
      );
    }
    if (syncState.lastStatus === 'error') {
      return (
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 inline-flex items-center gap-1">
          <AlertCircle className="w-3 h-3" /> 同步异常
        </span>
      );
    }
    if (pendingCount > 0) {
      return (
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 inline-flex items-center gap-1">
          <Cloud className="w-3 h-3" /> 待推送 {pendingCount} 项
        </span>
      );
    }
    return (
      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 inline-flex items-center gap-1">
        <CheckCircle2 className="w-3 h-3" /> 实时保护中
      </span>
    );
  };

  return (
    <div className="rounded-2xl border border-[var(--line)] p-3 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-[var(--accent)]" />
          <h4 className="font-bold text-sm">飞牛 NAS 端到端实时加密同步</h4>
        </div>
        {statusBadge()}
      </div>

      <p className="ui-muted text-xs leading-relaxed">
        采用专属 <code className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10">YCY-E2EE-V1</code> 端到端加密（PBKDF2 10万次 + AES-256-CBC + HMAC-SHA256 防篡改与防重放）。即使走 HTTP 局域网传输，NAS 硬盘与链路全程均为密文，API Key 绝不上传。
      </p>

      <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer">
        <span>启用 NAS 实时加密同步</span>
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => {
            const enabled = e.target.checked;
            persistCurrentConfig({ enabled });
            setNotice(enabled ? '已开启 NAS 同步，请先点「测试连接」确认口令与地址。' : '已暂停 NAS 自动同步。');
          }}
        />
      </label>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <button
          type="button"
          className={config.mode === 'nas_server' ? 'ui-button py-1.5 text-xs' : 'ui-button-secondary py-1.5 text-xs'}
          onClick={() => persistCurrentConfig({ mode: 'nas_server' })}
        >
          飞牛 NAS Docker（推荐）
        </button>
        <button
          type="button"
          className={config.mode === 'webdav' ? 'ui-button py-1.5 text-xs' : 'ui-button-secondary py-1.5 text-xs'}
          onClick={() => persistCurrentConfig({ mode: 'webdav' })}
        >
          NAS WebDAV（密文）
        </button>
      </div>

      <div className="space-y-2 text-xs">
        <label className="block space-y-1">
          <span className="ui-muted">
            {config.mode === 'nas_server'
              ? '飞牛 Docker 服务地址（支持 http:// 内网 / Tailscale IP）'
              : 'NAS WebDAV 目录地址（如 http://192.168.1.50:5005/ycy-sync）'}
          </span>
          <input
            type="url"
            className="w-full rounded-xl border border-[var(--line)] bg-transparent px-3 py-2 text-xs"
            placeholder={config.mode === 'nas_server' ? 'http://192.168.1.50:8788' : 'http://192.168.1.50:5005/ycy-sync'}
            value={config.endpointUrl}
            onChange={(e) => updateConfig({ endpointUrl: e.target.value })}
            onBlur={() => persistCurrentConfig()}
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="ui-muted">同步库名称（Vault ID）</span>
            <input
              type="text"
              className="w-full rounded-xl border border-[var(--line)] bg-transparent px-3 py-2 text-xs"
              placeholder="default"
              value={config.vaultId}
              onChange={(e) => updateConfig({ vaultId: e.target.value })}
              onBlur={() => persistCurrentConfig()}
            />
          </label>

          <label className="block space-y-1">
            <span className="ui-muted flex items-center justify-between">
              <span>端到端加密主口令（≥8 位）</span>
              <button
                type="button"
                className="text-[11px] text-[var(--accent)] inline-flex items-center gap-0.5"
                onClick={() => {
                  const generated = generateStrongSyncPassphrase();
                  persistCurrentConfig({ passphrase: generated });
                  setShowPassphrase(true);
                  setNotice('已生成高熵强口令，请复制到飞牛 Docker 的 YCY_SYNC_PASSPHRASE 中。');
                }}
              >
                <KeyRound className="w-3 h-3" /> 生成强口令
              </button>
            </span>
            <div className="flex items-center gap-1">
              <input
                type={showPassphrase ? 'text' : 'password'}
                className="flex-1 min-w-0 rounded-xl border border-[var(--line)] bg-transparent px-3 py-2 text-xs"
                placeholder="与飞牛 Docker 环境变量一致"
                value={config.passphrase}
                onChange={(e) => updateConfig({ passphrase: e.target.value })}
                onBlur={() => persistCurrentConfig()}
              />
              <button
                type="button"
                aria-label={showPassphrase ? '隐藏口令' : '显示口令'}
                className="ui-button-secondary px-2 py-2"
                onClick={() => setShowPassphrase((v) => !v)}
              >
                {showPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              {config.passphrase && (
                <button
                  type="button"
                  aria-label="复制口令"
                  className="ui-button-secondary px-2 py-2"
                  onClick={() => void copyText(config.passphrase, '加密口令')}
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </label>
        </div>

        {config.mode === 'webdav' && (
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="ui-muted">WebDAV 用户名</span>
              <input
                type="text"
                className="w-full rounded-xl border border-[var(--line)] bg-transparent px-3 py-2 text-xs"
                placeholder="建议仅限备份目录的子账号"
                value={config.webdavUsername}
                onChange={(e) => updateConfig({ webdavUsername: e.target.value })}
                onBlur={() => persistCurrentConfig()}
              />
            </label>
            <label className="block space-y-1">
              <span className="ui-muted">WebDAV 密码</span>
              <input
                type="password"
                className="w-full rounded-xl border border-[var(--line)] bg-transparent px-3 py-2 text-xs"
                placeholder="WebDAV 密码"
                value={config.webdavPassword}
                onChange={(e) => updateConfig({ webdavPassword: e.target.value })}
                onBlur={() => persistCurrentConfig()}
              />
            </label>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-2.5 py-2 text-[11px] leading-relaxed text-emerald-700 dark:text-emerald-300">
        🛡️ <strong>防误清保护已生效</strong>：手机端不小心清空聊天、重置回开场白或重装空记录时，客户端与 NAS 服务端双重拦截，<strong>绝不覆盖或删除 NAS 上已有的聊天记录和历史存档</strong>，随时可点「从 NAS 合并恢复」找回。
      </div>

      <div className="rounded-xl border border-[var(--line)] p-2.5 space-y-2 text-xs">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span>数据变更后自动实时增量推送（3 秒防抖）</span>
          <input
            type="checkbox"
            checked={config.realtimeAutoSync}
            onChange={(e) => persistCurrentConfig({ realtimeAutoSync: e.target.checked })}
          />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="ui-muted">删除本机角色卡时同步删除远端（默认关闭，推荐保持关闭）</span>
          <input
            type="checkbox"
            checked={config.allowRemoteDelete}
            onChange={(e) => persistCurrentConfig({ allowRemoteDelete: e.target.checked })}
          />
        </label>
        <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-1 border-t border-[var(--line)]">
          {(
            [
              ['syncCards', '角色卡'],
              ['syncSessions', '实时聊天记录'],
              ['syncArchives', '历史存档'],
              ['syncWorldbooks', '世界书'],
              ['syncPresets', '预设/正则/快捷回复'],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={config.scope[field]}
                onChange={(e) => persistCurrentConfig({ scope: { ...config.scope, [field]: e.target.checked } })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] ui-muted">
        <span>最近同步：{formatSyncTime(syncState.lastSyncAt)}</span>
        <span>
          远端密文：{syncState.remoteItemCount} 项（{formatBytes(syncState.remoteTotalBytes)}）
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="ui-button-secondary inline-flex items-center justify-center gap-1.5 text-xs"
          disabled={Boolean(busyAction)}
          onClick={() => void handleSaveAndTest()}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          {busyAction === 'test' ? '测试中…' : '保存并测试连接'}
        </button>
        <button
          type="button"
          className="ui-button inline-flex items-center justify-center gap-1.5 text-xs"
          disabled={Boolean(busyAction)}
          onClick={() => void handlePushNow()}
        >
          <CloudUpload className="w-3.5 h-3.5" />
          {busyAction === 'push' ? '加密推送中…' : '立即同步到 NAS'}
        </button>
        <button
          type="button"
          className="ui-button-secondary inline-flex items-center justify-center gap-1.5 text-xs"
          disabled={Boolean(busyAction)}
          onClick={() => void handlePull('merge')}
        >
          <CloudDownload className="w-3.5 h-3.5" />
          {busyAction === 'pull_merge' ? '拉取合并中…' : '从 NAS 合并恢复'}
        </button>
        <button
          type="button"
          className="ui-button-secondary inline-flex items-center justify-center gap-1.5 text-xs text-rose-500"
          disabled={Boolean(busyAction)}
          onClick={() => setConfirmOverwrite((v) => !v)}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {busyAction === 'pull_overwrite' ? '覆盖恢复中…' : '从 NAS 覆盖恢复'}
        </button>
      </div>

      {confirmOverwrite && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/5 p-2.5 space-y-2 text-xs">
          <p>覆盖恢复会用 NAS 中的解密版本替换本机同名角色卡、聊天记录和存档，确认继续吗？</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="ui-button text-xs"
              disabled={Boolean(busyAction)}
              onClick={() => void handlePull('overwrite')}
            >
              确认覆盖恢复
            </button>
            <button
              type="button"
              className="ui-button-secondary text-xs"
              onClick={() => setConfirmOverwrite(false)}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {(progressText || notice || syncState.lastError) && (
        <p className="ui-muted text-xs break-words" role="status">
          {progressText || notice || `最近异常：${syncState.lastError}`}
        </p>
      )}

      {config.mode === 'nas_server' && (
        <details className="text-xs">
          <summary className="cursor-pointer font-medium">飞牛 NAS Docker 部署与网页选盘控制台</summary>
          <div className="mt-2 space-y-2">
            <p className="ui-muted leading-relaxed">
              将仓库中 <code className="px-1 rounded bg-black/5 dark:bg-white/10">deploy/fnos-nas-sync/server.mjs</code> 上传到飞牛目录后，在 Docker → Compose 新建项目并粘贴下方配置启动。启动后在浏览器打开{' '}
              {/^https?:\/\//i.test(config.endpointUrl.trim()) ? (
                <a
                  href={config.endpointUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-[var(--accent)]"
                >
                  {config.endpointUrl.trim()}
                </a>
              ) : (
                <code className="px-1 rounded bg-black/5 dark:bg-white/10">http://飞牛IP:8788</code>
              )}{' '}
              即可进入网页控制台自由选择保存磁盘、迁移密文和回滚历史版本：
            </p>
            <pre className="rounded-xl border border-[var(--line)] p-2.5 text-[11px] overflow-x-auto leading-relaxed">
              {composeSnippet}
            </pre>
            <button
              type="button"
              className="ui-button-secondary inline-flex items-center gap-1.5 text-xs"
              onClick={() => void copyText(composeSnippet, 'Docker Compose 配置')}
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedCompose ? '已复制 Compose' : '复制 docker-compose.yml'}
            </button>
          </div>
        </details>
      )}
    </div>
  );
}
