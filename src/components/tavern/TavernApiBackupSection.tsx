import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Database, RefreshCw } from 'lucide-react';
import { getTavernStorageStats, type TavernStorageStats } from '../../core/tavern/tavernChatRepository';
import { hydrateLargeTavernStorage } from '../../core/tavern/tavernLargeStorage';

const DataManagementPanel = lazy(() =>
  import('../DataManagementPanel').then((m) => ({ default: m.DataManagementPanel })),
);

/**
 * Wave 72: 本地数据备份与 IndexedDB 存储容量面板独立按需分包。
 * 仅当用户切换到「备份迁移」页签时加载，减轻 TavernApiTab 主包体积。
 */
export const TavernApiBackupSection: React.FC = () => {
  const [storageStats, setStorageStats] = useState<TavernStorageStats | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);

  const refreshStorageStats = async () => {
    setStorageLoading(true);
    try {
      await hydrateLargeTavernStorage();
      const stats = await getTavernStorageStats();
      setStorageStats(stats);
    } finally {
      setStorageLoading(false);
    }
  };

  useEffect(() => {
    void refreshStorageStats();
  }, []);

  return (
    <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-pink-50 border border-pink-200 text-pink-600 shadow-sm">
          <Database className="h-5 w-5" />
        </div>
        <div>
          <h4 className="text-sm font-black text-slate-800">本地数据备份与迁移</h4>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
            管理酒馆本地角色卡、对话记录、世界书与配置，支持全量 JSON 导出与跨设备迁移码。
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h5 className="text-xs font-black text-emerald-900">🛡️ IndexedDB 大容量防爆仓存储引擎</h5>
            <p className="mt-0.5 text-[10px] text-slate-600">
              角色卡、长聊天历史、多分支树、世界书与 ST 插件均已由 IndexedDB 承接，突破浏览器 5MB 限制。
            </p>
          </div>
          <button
            type="button"
            disabled={storageLoading}
            onClick={() => void refreshStorageStats()}
            className="flex shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${storageLoading ? 'animate-spin' : ''}`} />
            刷新容量
          </button>
        </div>
        {storageStats && (
          <div className="grid grid-cols-2 gap-2 text-[10.5px]">
            <div className="rounded-xl border border-emerald-100 bg-white/90 px-2.5 py-2">
              <div className="text-[9.5px] font-bold text-slate-400">IndexedDB 仓库占用</div>
              <div className="mt-0.5 font-mono text-xs font-black text-emerald-700">
                {(storageStats.indexedDbBytes / (1024 * 1024)).toFixed(2)} MB
              </div>
              <div className="mt-0.5 text-[9px] text-slate-500">
                {storageStats.sessionCount} 会话 · {storageStats.archiveCount} 存档 · {storageStats.branchCount} 分支 · {storageStats.blobCount} 大资产包
              </div>
            </div>
            <div className="rounded-xl border border-pink-100 bg-white/90 px-2.5 py-2">
              <div className="text-[9.5px] font-bold text-slate-400">localStorage 轻量缓存</div>
              <div className="mt-0.5 font-mono text-xs font-black text-slate-700">
                {(storageStats.localStorageBytes / (1024 * 1024)).toFixed(2)} MB / ~5.00 MB
              </div>
              <div className="mt-0.5 text-[9px] text-slate-500">
                共 {storageStats.localStorageKeys} 个配置键（超限自动卸载至 IndexedDB）
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-pink-100 bg-pink-50/30 p-2 text-slate-800">
        <Suspense fallback={<div className="p-4 text-center text-xs text-slate-400">正在加载本地备份管理面板…</div>}>
          <DataManagementPanel compact />
        </Suspense>
      </div>
    </section>
  );
};
