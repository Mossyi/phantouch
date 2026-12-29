import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  BarChart3,
  Brain,
  Check,
  Clock,
  Copy,
  History,
  LayoutGrid,
  MessageSquarePlus,
  RotateCcw,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useOverlayBack } from './useOverlayBack';
import type {
  TavernMessageTokenLogprob,
  TavernSwipeMeta,
} from '../../core/tavern/tavernTypes';
import type { TavernGenerationConfig } from '../../core/tavern/tavernGeneration';
import { ST_OFFICIAL_SAMPLER_PRESETS } from '../../core/tavern/tavernOfficialPresets';
import type { TavernJailbreakConfig } from '../../core/tavern/tavernJailbreak';
import type { TavernNotepadState } from '../../core/tavern/tavernNotepad';
import type {
  TavernAutoBackupSnapshot,
  TavernChatStatsSummary,
  TavernGlobalStatsSummary,
} from '../../core/tavern/tavernChatBackups';
import { immersiveBodyText } from '../../core/tavern/immersiveEnvelope';
import type { TavernSceneTrackerState } from '../../core/tavern/tavernSceneTracker';
export type { TavernGalleryMediaItem } from './TavernVisualToolsModals';

export interface TavernSwipePickerModalProps {
  open: boolean;
  onClose: () => void;
  candidates: string[];
  activeIndex: number;
  swipeInfo?: Array<TavernSwipeMeta | undefined>;
  onSelect: (index: number) => void;
  onBranchFromSwipe?: (index: number) => void;
  onDelete?: (index: number) => void;
  onTogglePin?: (index: number) => void;
  onCopyCandidate?: (text: string) => void;
  onPruneUnpinned?: () => void;
}

export const TavernSwipePickerModal: React.FC<TavernSwipePickerModalProps> = ({
  open,
  onClose,
  candidates,
  activeIndex,
  swipeInfo,
  onSelect,
  onBranchFromSwipe,
  onDelete,
  onTogglePin,
  onCopyCandidate,
  onPruneUnpinned,
}) => {
  const [diffMode, setDiffMode] = useState(false);
  if (!open || candidates.length < 2) return null;
  const activeLines = new Set(
    immersiveBodyText(candidates[activeIndex] || '')
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const prunableCount = candidates.reduce((count, _text, idx) => (
    idx !== activeIndex && !swipeInfo?.[idx]?.pinned ? count + 1 : count
  ), 0);
  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-pink-100 bg-pink-50/50 px-4 py-3">
          <div className="flex items-center gap-2">
            <LayoutGrid className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">候选回复网格对比（共 {candidates.length} 条）</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDiffMode((v) => !v)}
              title="高亮标出每条候选与当前选中候选的差异段落"
              className={`rounded-xl border px-2.5 py-1 text-[10px] font-black transition ${
                diffMode
                  ? 'border-indigo-400 bg-indigo-600 text-white'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              ⚖️ {diffMode ? '关闭差异高亮' : '差异对比'}
            </button>
            {onPruneUnpinned && prunableCount > 0 && (
              <button
                type="button"
                onClick={onPruneUnpinned}
                title="仅保留当前使用中及已标星的候选，一键清理其余草稿"
                className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-black text-amber-700 hover:bg-amber-100"
              >
                <Trash2 className="h-3 w-3" />
                清理未标星 ({prunableCount})
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 overflow-y-auto p-3 sm:grid-cols-2">
          {candidates.map((text, idx) => {
            const isActive = idx === activeIndex;
            const meta = swipeInfo?.[idx];
            const cleanBody = immersiveBodyText(text).trim();
            const paragraphs = cleanBody ? cleanBody.split(/\n+/).map((p) => p.trim()).filter(Boolean) : [];
            const uniqueParaCount = !isActive
              ? paragraphs.filter((p) => !activeLines.has(p)).length
              : 0;
            return (
              <div
                key={`swipe_grid_${idx}`}
                className={`flex flex-col justify-between rounded-2xl border p-3 transition ${
                  isActive
                    ? 'border-pink-400 bg-pink-50/50 ring-2 ring-pink-200/70'
                    : 'border-slate-200 bg-white hover:border-pink-200'
                }`}
              >
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-black ${isActive ? 'bg-pink-500 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      {isActive && <Check className="h-2.5 w-2.5" />}
                      候选 #{idx + 1}
                      {diffMode && !isActive && (
                        <span className="ml-0.5 rounded bg-indigo-100 px-1 text-[8px] text-indigo-700">
                          {uniqueParaCount > 0 ? `+${uniqueParaCount}异段` : '同内容'}
                        </span>
                      )}
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 font-mono text-[8.5px] text-slate-400">
                      <span>{cleanBody.length} 字</span>
                      {meta?.thinking && (
                        <span className="inline-flex items-center gap-0.5 text-purple-500">
                          <Brain className="h-2.5 w-2.5" />{meta.thinking.length}
                        </span>
                      )}
                      {meta?.usage?.completionTokens ? <span>↓{meta.usage.completionTokens}</span> : null}
                      {meta?.usage?.model ? (
                        <span
                          title={`生成模型：${meta.usage.model}`}
                          className="max-w-[90px] truncate rounded bg-slate-100 px-1 text-[8px] font-semibold text-slate-500"
                        >
                          {meta.usage.model.split('/').pop()}
                        </span>
                      ) : null}
                      {meta?.timestamp ? (
                        <span>
                          {new Date(meta.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {diffMode && !isActive && paragraphs.length > 0 ? (
                    <div className="max-h-36 space-y-1 overflow-y-auto text-[10.5px] leading-relaxed">
                      {paragraphs.slice(0, 6).map((para, pIdx) => {
                        const isDiff = !activeLines.has(para);
                        return (
                          <p
                            key={pIdx}
                            className={`rounded px-1.5 py-0.5 ${
                              isDiff
                                ? 'bg-indigo-50 text-indigo-900 border-l-2 border-indigo-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {para}
                          </p>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="line-clamp-6 whitespace-pre-wrap text-[11px] leading-relaxed text-slate-700">
                      {cleanBody || '（空内容）'}
                    </p>
                  )}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(idx);
                      onClose();
                    }}
                    className={`flex-1 rounded-xl py-1.5 text-[10px] font-black transition ${
                      isActive
                        ? 'bg-pink-100 text-pink-700'
                        : 'bg-gradient-to-r from-pink-500 to-rose-500 text-white hover:opacity-95'
                    }`}
                  >
                    {isActive ? '当前使用中' : '切换到此候选'}
                  </button>
                  {onBranchFromSwipe && (
                    <button
                      type="button"
                      onClick={() => {
                        onBranchFromSwipe(idx);
                        onClose();
                      }}
                      title="以此候选作为起点创建一个独立平行剧情分支"
                      className="rounded-xl border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-[9.5px] font-black text-indigo-700 hover:bg-indigo-100"
                    >
                      🌿 分叉
                    </button>
                  )}
                  {onTogglePin && (
                    <button
                      type="button"
                      onClick={() => onTogglePin(idx)}
                      title={meta?.pinned ? '取消收藏标星' : '标星收藏此候选'}
                      className={`rounded-xl border p-1.5 transition ${
                        meta?.pinned
                          ? 'border-amber-300 bg-amber-50 text-amber-500'
                          : 'border-slate-100 text-slate-400 hover:bg-amber-50 hover:text-amber-500'
                      }`}
                    >
                      <Star className={`h-3.5 w-3.5 ${meta?.pinned ? 'fill-amber-400' : ''}`} />
                    </button>
                  )}
                  {onCopyCandidate && (
                    <button
                      type="button"
                      onClick={() => onCopyCandidate(cleanBody)}
                      title="复制此候选正文"
                      className="rounded-xl border border-slate-100 p-1.5 text-slate-400 hover:bg-slate-50 hover:text-slate-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {onDelete && candidates.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDelete(idx)}
                      title="删除此候选"
                      className="rounded-xl border border-rose-100 p-1.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


export interface TavernStatsAndBackupModalProps {
  open: boolean;
  initialTab?: 'stats' | 'global' | 'backups';
  onClose: () => void;
  stats: TavernChatStatsSummary;
  globalStats?: TavernGlobalStatsSummary;
  globalStatsFailed?: boolean;
  backups: TavernAutoBackupSnapshot[];
  backupsLoadState?: 'loading' | 'ready' | 'failed';
  activeSessionId?: string;
  onRestoreBackup: (backup: TavernAutoBackupSnapshot) => Promise<boolean>;
  onDeleteBackup: (backupId: string) => void;
}

export const TavernStatsAndBackupModal: React.FC<TavernStatsAndBackupModalProps> = ({
  open,
  initialTab = 'stats',
  onClose,
  stats,
  globalStats,
  globalStatsFailed,
  backups,
  backupsLoadState = 'ready',
  activeSessionId,
  onRestoreBackup,
  onDeleteBackup,
}) => {
  const [tab, setTab] = useState<'stats' | 'global' | 'backups'>(initialTab);
  const restoreBusyRef = React.useRef(false);
  const [backupRestoring, setBackupRestoring] = useState(false);
  useEffect(() => { if (open) setTab(initialTab); }, [open, initialTab]);
  if (!open) return null;

  const formatNum = (n: number) => (n >= 10_000 ? `${(n / 10_000).toFixed(2)}万` : n.toLocaleString());
  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-pink-100 bg-pink-50/50 px-3 py-3">
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setTab('stats')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11px] font-black transition ${tab === 'stats' ? 'bg-pink-500 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}`}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" />本场统计
            </button>
            <button
              type="button"
              onClick={() => setTab('global')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11px] font-black transition ${tab === 'global' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />全局酒馆
            </button>
            <button
              type="button"
              onClick={() => setTab('backups')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11px] font-black transition ${tab === 'backups' ? 'bg-pink-500 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}`}
            >
              <History className="h-3.5 w-3.5 shrink-0" />误删恢复
              {backups.length > 0 && (
                <span className={`rounded-full px-1.5 py-0.2 text-[9px] ${tab === 'backups' ? 'bg-white/25 text-white' : 'bg-pink-100 text-pink-600'}`}>
                  {backups.length}
                </span>
              )}
            </button>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="shrink-0 rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3" data-allow-scroll="true">
          {tab === 'global' ? (globalStats ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">角色卡 / 已互动</div>
                  <div className="mt-0.5 text-lg font-black text-indigo-800">{globalStats.activeChattedCards} / {globalStats.totalCards}</div>
                  <div className="text-[9px] text-slate-400">全酒馆活跃角色</div>
                </div>
                <div className="rounded-2xl border border-pink-100 bg-pink-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">累计消息总量</div>
                  <div className="mt-0.5 text-lg font-black text-slate-800">{formatNum(globalStats.totalMessages)}</div>
                  <div className="text-[9px] text-slate-400">玩家 {formatNum(globalStats.userMessages)} · AI {formatNum(globalStats.assistantMessages)}</div>
                </div>
                <div className="rounded-2xl border border-sky-100 bg-sky-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">全库总字数</div>
                  <div className="mt-0.5 text-lg font-black text-slate-800">{formatNum(globalStats.totalChars)}</div>
                  <div className="text-[9px] text-slate-400">约 {formatNum(globalStats.estimatedTotalTokens)} tok</div>
                </div>
              </div>
              {globalStats.topCharacters.length > 0 && (
                <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3 space-y-2">
                  <div className="text-[10.5px] font-black text-slate-700">最常互动角色排行（Top {globalStats.topCharacters.length}）</div>
                  {globalStats.topCharacters.map((item, idx) => {
                    const topMax = globalStats.topCharacters[0]?.messageCount || 1;
                    const pct = Math.max(6, Math.round((item.messageCount / topMax) * 100));
                    return (
                      <div key={item.id} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                          <span className="truncate">{idx + 1}. {item.name}</span>
                          <span className="shrink-0 font-mono text-slate-500">{item.messageCount} 条 · {formatNum(item.totalChars)} 字</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-pink-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : <div role="status" className="p-3 text-sm text-slate-500">{globalStatsFailed ? '全局统计读取失败，请关闭后重试' : '正在读取全局会话记录…'}</div>) : tab === 'stats' ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-pink-100 bg-pink-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">总消息数</div>
                  <div className="mt-0.5 text-lg font-black text-slate-800">{stats.totalMessages}</div>
                  <div className="text-[9px] text-slate-400">玩家 {stats.userMessages} · AI {stats.assistantMessages}</div>
                </div>
                <div className="rounded-2xl border border-sky-100 bg-sky-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">总字数 / 估算 Token</div>
                  <div className="mt-0.5 text-lg font-black text-slate-800">{formatNum(stats.totalChars)}</div>
                  <div className="text-[9px] text-slate-400">约 {formatNum(stats.estimatedTotalTokens)} tok</div>
                </div>
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">累计缓存命中</div>
                  <div className="mt-0.5 text-lg font-black text-emerald-700">{formatNum(stats.totalCachedTokens)}</div>
                  <div className="text-[9px] text-emerald-600/80">
                    {stats.avgLatencyMs > 0 ? `均耗时 ${(stats.avgLatencyMs / 1000).toFixed(1)}s` : '暂未计入耗时'}
                    {stats.avgTokensPerSec > 0 ? ` · ${stats.avgTokensPerSec} t/s` : ''}
                  </div>
                </div>
              </div>
              {stats.speakerBreakdown.length > 0 && (
                <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3 space-y-2">
                  <div className="text-[10.5px] font-black text-slate-700">角色发言分布</div>
                  {stats.speakerBreakdown.map((sp) => {
                    const pct = stats.totalMessages > 0 ? Math.round((sp.count / stats.totalMessages) * 100) : 0;
                    return (
                      <div key={sp.id} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                          <span>{sp.name}</span>
                          <span className="font-mono text-slate-500">{sp.count} 条 ({pct}%) · {formatNum(sp.chars)} 字</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div className="h-full rounded-full bg-gradient-to-r from-pink-400 to-rose-500" style={{ width: `${Math.max(4, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {stats.topKeywords && stats.topKeywords.length > 0 && (
                <div className="rounded-2xl border border-pink-100 bg-pink-50/40 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[10.5px] font-black text-pink-800">
                    <span>🔥 剧情高频热词（Top {stats.topKeywords.length}）</span>
                    <span className="text-[9px] font-normal text-slate-400">自动过滤虚词</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {stats.topKeywords.map((kw, idx) => (
                      <span
                        key={kw.word}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                          idx < 3
                            ? 'border-pink-300 bg-pink-100/80 text-[10.5px] text-pink-800'
                            : 'border-slate-200 bg-white text-[9.5px] text-slate-600'
                        }`}
                      >
                        <span>{kw.word}</span>
                        <span className="font-mono text-[8.5px] opacity-70">×{kw.count}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {stats.hiddenMessages > 0 && (
                <div className="rounded-xl bg-amber-50 px-3 py-2 text-[10px] font-bold text-amber-700">
                  当前共有 {stats.hiddenMessages} 条消息处于「对 AI 隐藏」状态（不计入上下文预算）。
                </div>
              )}
            </>
          ) : backups.length === 0 && backupsLoadState !== 'ready' ? (
            <div role="status" className="p-6 text-center text-xs text-slate-500">
              {backupsLoadState === 'loading' ? '正在读取本机备份…' : '无法读取本机备份，请关闭后重试。'}
            </div>
          ) : backups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-pink-200 p-6 text-center text-xs text-slate-400">
              暂无自动防误删快照。在执行清空对话、裁剪楼层、批量删除或覆盖导入前，系统会自动保留最近 5 份快照。
            </div>
          ) : (
            <div className="space-y-2">
              {backups.map((bak) => (
                <div key={bak.id} className="rounded-2xl border border-pink-100 bg-pink-50/30 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-800">{bak.reason}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[9px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      {new Date(bak.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">
                    {bak.sessionId ? (bak.sessionId === activeSessionId ? '当前分支' : '其他分支') : '旧快照 · 来源分支未知'}
                    {' · '}共 {bak.messageCount} 条消息 · 末尾预览：{bak.preview || '（空）'}
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      disabled={backupRestoring}
                      onClick={() => onDeleteBackup(bak.id)}
                      className="rounded-xl border border-rose-100 px-2.5 py-1 text-[10px] font-bold text-rose-500 hover:bg-rose-50"
                    >
                      删除
                    </button>
                    <button
                      type="button"
                      disabled={backupRestoring}
                      onClick={async () => {
                        if (restoreBusyRef.current) return;
                        restoreBusyRef.current = true;
                        setBackupRestoring(true);
                        try { if (await onRestoreBackup(bak)) onClose(); }
                        finally { restoreBusyRef.current = false; setBackupRestoring(false); }
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-1 text-[10px] font-black text-white shadow-xs"
                    >
                      <RotateCcw className="h-3 w-3" />{bak.sessionId && bak.sessionId === activeSessionId ? '恢复本分支' : '另存为恢复档案'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 6. ST 1.19 Logprobs 逐词采样概率查看器
// ============================================================

export interface TavernLogprobsModalProps {
  open: boolean;
  logprobs: TavernMessageTokenLogprob[];
  onRerollFromToken?: (prefixText: string, chosenToken: string) => void;
  onClose: () => void;
}

export const TavernLogprobsModal: React.FC<TavernLogprobsModalProps> = ({
  open,
  logprobs,
  onRerollFromToken,
  onClose,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);

  useEffect(() => {
    if (open) setSelectedIndex(0);
  }, [open, logprobs]);

  if (!open) return null;

  const probOf = (lp: number) => Math.max(0, Math.min(100, Math.exp(lp) * 100));
  const selected = logprobs[selectedIndex] || logprobs[0];
  const prefixBeforeSelected = logprobs.slice(0, selectedIndex).map((item) => item.token).join('');

  const badgeColor = (pct: number) => {
    if (pct >= 80) return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    if (pct >= 45) return 'bg-amber-100 text-amber-900 border-amber-200';
    return 'bg-rose-100 text-rose-900 border-rose-200';
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-indigo-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-indigo-600" />
            <span className="text-xs font-black text-slate-800">逐词概率分布（Logprobs · 共 {logprobs.length} tokens）</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3">
          <div className="text-[10px] text-slate-500">
            点击任意词元查看模型当时考虑的 Top 候选词与概率（绿≥80% · 黄≥45% · 红&lt;45%）{onRerollFromToken ? '，点击候选词「从此词重续」可沿新分歧生成新 Swipe 候选。' : '。'}
          </div>
          <div className="flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed">
            {logprobs.map((item, idx) => {
              const pct = probOf(item.logprob);
              const active = idx === selectedIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`rounded border px-1 py-0.5 transition ${badgeColor(pct)} ${active ? 'ring-2 ring-indigo-500 font-black' : ''}`}
                >
                  {item.token.replace(/\n/g, '↵')}
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2" data-logprobs-reroll-panel="true">
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-black text-indigo-900">
                <span>选中词元：<code className="rounded bg-white px-1.5 py-0.5">{JSON.stringify(selected.token)}</code></span>
                <div className="flex items-center gap-2">
                  <span>{probOf(selected.logprob).toFixed(1)}% ({selected.logprob.toFixed(3)})</span>
                  {onRerollFromToken && prefixBeforeSelected.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onRerollFromToken(prefixBeforeSelected, '');
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-0.5 text-[9.5px] font-black text-white hover:bg-indigo-700 active:scale-95"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      从此位置重摇
                    </button>
                  )}
                </div>
              </div>
              {selected.topLogprobs && selected.topLogprobs.length > 0 && (
                <div className="space-y-1">
                  {selected.topLogprobs.map((alt, i) => {
                    const p = probOf(alt.logprob);
                    return (
                      <div key={i} className="flex items-center gap-2 text-[10.5px]">
                        <code className="w-24 truncate rounded bg-white px-1.5 py-0.5 text-slate-700">{JSON.stringify(alt.token)}</code>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white">
                          <div className="h-full bg-indigo-500" style={{ width: `${Math.max(1, p)}%` }} />
                        </div>
                        <span className="w-11 text-right font-mono text-slate-600">{p.toFixed(1)}%</span>
                        {onRerollFromToken && (
                          <button
                            type="button"
                            onClick={() => {
                              onRerollFromToken(`${prefixBeforeSelected}${alt.token}`, alt.token);
                              onClose();
                            }}
                            className="shrink-0 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[9px] font-black text-indigo-700 hover:bg-indigo-600 hover:text-white active:scale-95"
                          >
                            从此词重续 ↻
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 7. ST 1.19 角色专属媒体画廊（extensions/gallery）
// ============================================================

export interface TavernNotepadModalProps {
  open: boolean;
  cardName: string;
  value: TavernNotepadState;
  onClose: () => void;
  onSave: (next: TavernNotepadState) => void;
}

export const TavernNotepadModal: React.FC<TavernNotepadModalProps> = ({
  open,
  cardName,
  value,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<TavernNotepadState>(value);

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  const handleCloseWithGuard = () => {
    const isDirty = draft.content !== value.content
      || draft.injectToPrompt !== value.injectToPrompt
      || draft.depth !== value.depth
      || draft.role !== value.role;
    if (isDirty && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('剧情便签本有未保存的修改，确定放弃并关闭吗？')) {
      return;
    }
    onClose();
  };
  useOverlayBack(handleCloseWithGuard, open);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={handleCloseWithGuard}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <StickyNote className="h-4 w-4 text-amber-600" />
            <span className="text-xs font-black text-slate-800">{cardName} · 剧情便签本 (Notepad)</span>
          </div>
          <button type="button" onClick={handleCloseWithGuard} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3" data-allow-scroll="true">
          <p className="text-[10.5px] leading-relaxed text-slate-500">
            按角色独立保存剧情备忘、线索、道具或 NPC 清单；支持 <code className="rounded bg-amber-50 px-1 text-amber-800">{'{{char}}'}</code> / <code className="rounded bg-amber-50 px-1 text-amber-800">{'{{user}}'}</code> 宏变量。勾选注入后会在指定 <code className="rounded bg-amber-50 px-1 text-amber-800">@D</code> 深度带入对话上下文。
          </p>
          <textarea
            rows={8}
            value={draft.content}
            onChange={(e) => setDraft((prev) => ({ ...prev, content: e.target.value }))}
            placeholder="例如：当前地点：雨夜车站；关键线索：红色怀表；临时约定：明早 7 点在站台汇合..."
            className="w-full resize-y rounded-2xl border border-amber-200/80 bg-amber-50/20 p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-amber-400 focus:bg-white"
          />

          <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-3 space-y-2">
            <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.injectToPrompt}
                onChange={(e) => setDraft((prev) => ({ ...prev, injectToPrompt: e.target.checked }))}
                className="h-3.5 w-3.5 rounded accent-amber-500"
              />
              将便签内容自动注入 AI 提示词（聊天内 @D 深度）
            </label>
            {draft.injectToPrompt && (
              <div className="grid grid-cols-2 gap-2 pl-5">
                <label className="text-[10px] font-bold text-slate-600">
                  注入深度 (@D，0=最末)
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={draft.depth}
                    onChange={(e) => setDraft((prev) => ({ ...prev, depth: Math.max(0, Math.min(20, Math.round(Number(e.target.value) || 0))) }))}
                    className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-800 outline-none focus:border-amber-400"
                  />
                </label>
                <label className="text-[10px] font-bold text-slate-600">
                  注入角色 (Role)
                  <select
                    value={draft.role}
                    onChange={(e) => setDraft((prev) => ({ ...prev, role: e.target.value as TavernNotepadState['role'] }))}
                    className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-amber-400"
                  >
                    <option value="system">System（系统）</option>
                    <option value="user">User（用户）</option>
                    <option value="assistant">Assistant（角色）</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDraft((prev) => ({ ...prev, content: '' }))}
              className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-600 hover:bg-rose-100 transition"
            >
              清空内容
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCloseWithGuard}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 transition"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onSave({ ...draft, updatedAt: Date.now() });
                  onClose();
                }}
                className="rounded-xl bg-amber-500 px-4 py-2 text-[11px] font-black text-white shadow-sm hover:bg-amber-600 transition"
              >
                保存便签
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 9. ST 1.19 在任意楼层前/后插入消息（chats.js）
// ============================================================

export interface TavernInsertMessageModalProps {
  open: boolean;
  position: 'before' | 'after';
  anchorFloor: number;
  charName: string;
  userName: string;
  onClose: () => void;
  onConfirm: (payload: { role: 'user' | 'assistant' | 'system'; content: string }) => Promise<boolean>;
}

export const TavernInsertMessageModal: React.FC<TavernInsertMessageModalProps> = ({
  open,
  position,
  anchorFloor,
  charName,
  userName,
  onClose,
  onConfirm,
}) => {
  const [role, setRole] = useState<'user' | 'assistant' | 'system'>('assistant');
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setRole('assistant');
      setText('');
    }
  }, [open, position, anchorFloor]);

  const handleCloseWithGuard = () => {
    if (submitting) return;
    if (text.trim() && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('待插入的消息正文尚未提交，确定放弃并关闭吗？')) {
      return;
    }
    onClose();
  };
  useOverlayBack(handleCloseWithGuard, open);

  if (!open) return null;

  const posLabel = position === 'before' ? `第 ${anchorFloor} 楼之前` : `第 ${anchorFloor} 楼之后`;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={submitting ? undefined : handleCloseWithGuard}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">在{posLabel}插入消息</span>
          </div>
          <button type="button" onClick={handleCloseWithGuard} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3" data-allow-scroll="true">
          <div className="grid grid-cols-3 gap-1.5">
            {([
              ['user', `用户 (${userName || '你'})`],
              ['assistant', `角色 (${charName})`],
              ['system', '旁白 / 系统'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRole(id)}
                className={`rounded-xl border px-2.5 py-2 text-[10.5px] font-bold transition ${
                  role === id
                    ? 'border-pink-400 bg-pink-500 text-white shadow-xs'
                    : 'border-pink-100 bg-pink-50/40 text-slate-700 hover:bg-pink-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              role === 'system'
                ? '例如：【旁白】窗外忽然下起了大雨，走廊的灯闪了两下熄灭了。'
                : '输入要插入的剧情台词或动作描写...'
            }
            className="w-full resize-y rounded-2xl border border-pink-100 bg-slate-50/60 p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCloseWithGuard}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 transition"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!text.trim() || submitting}
              onClick={async () => {
                if (!text.trim() || submitting) return;
                setSubmitting(true);
                try {
                  if (await onConfirm({ role, content: text.trim() })) onClose();
                } finally {
                  setSubmitting(false);
                }
              }}
              className="rounded-xl bg-pink-500 px-4 py-2 text-[11px] font-black text-white shadow-sm hover:bg-pink-600 disabled:opacity-40 transition"
            >
              确认插入
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 10. ST 1.19 定向引导重生成（Regenerate With Guidance）
// ============================================================

export interface TavernQuickSamplerDrawerProps {
  open: boolean;
  generationConfig: TavernGenerationConfig;
  jailbreakConfig: TavernJailbreakConfig;
  onSaveGeneration: (next: TavernGenerationConfig) => void;
  onSelectJailbreakPreset: (presetId: string) => void;
  /** Wave 51: 会话级独立绑定世界书列表与回调（直连 saveChatWorldbookIds） */
  worldbooks?: Array<{ id: string; name: string; enabled: boolean; entryCount: number }>;
  chatBoundWorldbookIds?: string[];
  onChangeChatWorldbooks?: (ids: string[]) => void;
  onClose: () => void;
}

export const TavernQuickSamplerDrawer: React.FC<TavernQuickSamplerDrawerProps> = ({
  open,
  generationConfig,
  jailbreakConfig,
  onSaveGeneration,
  onSelectJailbreakPreset,
  worldbooks,
  chatBoundWorldbookIds = [],
  onChangeChatWorldbooks,
  onClose,
}) => {
  const [draft, setDraft] = useState<TavernGenerationConfig>(generationConfig);
  const wasOpenRef = useRef(false);

  // Wave 58: 仅在抽屉由关转开时同步初始草稿，避免父组件重渲染冲掉用户正在输入的数值
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(generationConfig);
    }
    wasOpenRef.current = open;
  }, [open, generationConfig]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/45 p-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-pink-500" />
            <div>
              <div className="text-xs font-black text-slate-800">快速采样与预设微调</div>
              <div className="text-[9.5px] text-slate-500">无需退出对话，实时调节随机度、回复长度与破甲预设</div>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭快速采样抽屉" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 max-h-[75vh] overflow-y-auto" data-allow-scroll="true">
          <div className="grid grid-cols-2 gap-1.5" data-st-sampler-presets="true">
            {ST_OFFICIAL_SAMPLER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                onClick={() => {
                  const next: TavernGenerationConfig = {
                    ...draft,
                    presetId: 'custom',
                    temperature: preset.temperature,
                    topP: preset.topP,
                    frequencyPenalty: preset.frequencyPenalty,
                    presencePenalty: preset.presencePenalty,
                  };
                  setDraft(next);
                  onSaveGeneration(next);
                }}
                className="rounded-xl border border-pink-200/80 bg-pink-50/55 px-2.5 py-1.5 text-left transition hover:border-pink-400 hover:bg-pink-100/70"
              >
                <div className="flex items-center justify-between gap-1 text-[10px] font-black text-slate-800">
                  <span className="truncate">{preset.name}</span>
                  <span className="shrink-0 font-mono text-[9px] text-pink-600">{preset.temperature.toFixed(2)}</span>
                </div>
                <div className="truncate text-[8.5px] text-slate-500">{preset.badge} · {preset.description}</div>
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
              <span>Temperature（随机创造力）</span>
              <span className="font-mono text-pink-600">{draft.temperature.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={draft.temperature}
              onChange={(e) => {
                const next: TavernGenerationConfig = { ...draft, presetId: 'custom', temperature: Number(e.target.value) };
                setDraft(next);
                onSaveGeneration(next);
              }}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
              <span>Top-P（核采样范围）</span>
              <span className="font-mono text-pink-600">{draft.topP.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.02}
              value={draft.topP}
              onChange={(e) => {
                const next: TavernGenerationConfig = { ...draft, presetId: 'custom', topP: Number(e.target.value) };
                setDraft(next);
                onSaveGeneration(next);
              }}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                <span>频率惩罚</span>
                <span className="font-mono text-pink-600">{(draft.frequencyPenalty ?? 0).toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-2}
                max={2}
                step={0.05}
                value={draft.frequencyPenalty ?? 0}
                onChange={(e) => {
                  const next: TavernGenerationConfig = { ...draft, presetId: 'custom', frequencyPenalty: Number(e.target.value) };
                  setDraft(next);
                  onSaveGeneration(next);
                }}
                className="w-full"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                <span>存在惩罚</span>
                <span className="font-mono text-pink-600">{(draft.presencePenalty ?? 0).toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-2}
                max={2}
                step={0.05}
                value={draft.presencePenalty ?? 0}
                onChange={(e) => {
                  const next: TavernGenerationConfig = { ...draft, presetId: 'custom', presencePenalty: Number(e.target.value) };
                  setDraft(next);
                  onSaveGeneration(next);
                }}
                className="w-full"
              />
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-[10.5px] font-bold text-slate-700">篇幅目标（回复节奏）</span>
            <div className="grid grid-cols-4 gap-1.5">
              {([
                { id: 'off', label: '默认' },
                { id: 'short', label: '短句' },
                { id: 'medium', label: '中篇' },
                { id: 'long', label: '长文' },
              ] as const).map((opt) => {
                const active = (draft.replyLengthTarget || 'off') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const next: TavernGenerationConfig = { ...draft, presetId: 'custom', replyLengthTarget: opt.id };
                      setDraft(next);
                      onSaveGeneration(next);
                    }}
                    className={`rounded-xl border px-2 py-1 text-[10px] font-bold transition ${
                      active
                        ? 'border-pink-400 bg-pink-500 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-pink-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-[10.5px] font-bold text-slate-700">
              <span>最大输出 Token</span>
              <input
                type="number"
                min={128}
                max={65536}
                step={128}
                value={draft.maxTokens || ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = Number(raw);
                  setDraft((prev) => ({ ...prev, presetId: 'custom', maxTokens: raw === '' ? 0 : (Number.isFinite(parsed) ? parsed : prev.maxTokens) }));
                  if (Number.isFinite(parsed) && parsed >= 128 && parsed <= 65536) {
                    onSaveGeneration({ ...draft, presetId: 'custom', maxTokens: Math.round(parsed) });
                  }
                }}
                onBlur={() => {
                  const val = Math.min(65536, Math.max(128, Math.round(Number(draft.maxTokens) || generationConfig.maxTokens || 2048)));
                  const next: TavernGenerationConfig = { ...draft, presetId: 'custom', maxTokens: val };
                  setDraft(next);
                  if (val !== generationConfig.maxTokens || generationConfig.presetId !== 'custom') {
                    onSaveGeneration(next);
                  }
                }}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
            <label className="space-y-1 text-[10.5px] font-bold text-slate-700">
              <span>携带历史条数</span>
              <input
                type="number"
                min={20}
                max={2000}
                step={10}
                value={draft.historyMessages || ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = Number(raw);
                  setDraft((prev) => ({ ...prev, presetId: 'custom', historyMessages: raw === '' ? 0 : (Number.isFinite(parsed) ? parsed : prev.historyMessages) }));
                  if (Number.isFinite(parsed) && parsed >= 20 && parsed <= 2000) {
                    onSaveGeneration({ ...draft, presetId: 'custom', historyMessages: Math.round(parsed) });
                  }
                }}
                onBlur={() => {
                  const val = Math.min(2000, Math.max(20, Math.round(Number(draft.historyMessages) || generationConfig.historyMessages || 300)));
                  const next: TavernGenerationConfig = { ...draft, presetId: 'custom', historyMessages: val };
                  setDraft(next);
                  if (val !== generationConfig.historyMessages || generationConfig.presetId !== 'custom') {
                    onSaveGeneration(next);
                  }
                }}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
          </div>

          {jailbreakConfig.presets.length > 0 && (
            <div className="space-y-1">
              <span className="block text-[10.5px] font-bold text-slate-700">当前破甲 / 编排预设</span>
              <select
                value={jailbreakConfig.enabled ? jailbreakConfig.activePresetId : ''}
                onChange={(e) => onSelectJailbreakPreset(e.target.value)}
                className="w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none"
              >
                <option value="">（关闭破甲编排）</option>
                {jailbreakConfig.presets.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Wave 51: 对话内实时阅读排版微调器 */}
          <div className="space-y-2 rounded-2xl border border-pink-100 bg-pink-50/40 p-3" data-testid="tavern-live-reading-tuner">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-black text-slate-800">📖 实时阅读排版</span>
              <span className="text-[9px] text-slate-500">改动即时生效 · 全模式同步</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                  <span>字号</span>
                  <span className="font-mono text-pink-600">{Math.round(draft.chatFontSize ?? 14)}px</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const nextSize = Math.max(12, Math.round((draft.chatFontSize ?? 14) - 1));
                      const next = { ...draft, chatFontSize: nextSize };
                      setDraft(next);
                      onSaveGeneration(next);
                    }}
                    className="flex-1 rounded-lg border border-pink-200 bg-white py-1 text-[10.5px] font-black text-slate-700 hover:bg-pink-50"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSize = Math.min(20, Math.round((draft.chatFontSize ?? 14) + 1));
                      const next = { ...draft, chatFontSize: nextSize };
                      setDraft(next);
                      onSaveGeneration(next);
                    }}
                    className="flex-1 rounded-lg border border-pink-200 bg-white py-1 text-[10.5px] font-black text-slate-700 hover:bg-pink-50"
                  >
                    A+
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                  <span>行距</span>
                  <span className="font-mono text-pink-600">{(draft.chatLineHeight ?? 1.65).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1.4}
                  max={2.2}
                  step={0.05}
                  value={draft.chatLineHeight ?? 1.65}
                  onChange={(e) => {
                    const next = { ...draft, chatLineHeight: Number(e.target.value) };
                    setDraft(next);
                    onSaveGeneration(next);
                  }}
                  className="w-full"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <span className="text-[9.5px] font-bold text-slate-500">字体</span>
                {([
                  { id: 'system', label: '无衬线' },
                  { id: 'serif', label: '衬线' },
                  { id: 'mono', label: '等宽' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const next = { ...draft, chatFontFamily: opt.id };
                      setDraft(next);
                      onSaveGeneration(next);
                    }}
                    className={`rounded-lg px-2 py-0.5 text-[9.5px] font-bold transition ${
                      (draft.chatFontFamily || 'system') === opt.id
                        ? 'bg-pink-500 text-white shadow-2xs'
                        : 'border border-pink-200 bg-white text-slate-600 hover:bg-pink-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[9.5px] font-bold text-slate-500">布局</span>
                {([
                  { id: 'bubbles', label: '气泡' },
                  { id: 'document', label: '文档' },
                  { id: 'single', label: '单楼' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const next = { ...draft, chatDisplayMode: opt.id };
                      setDraft(next);
                      onSaveGeneration(next);
                    }}
                    className={`rounded-lg px-2 py-0.5 text-[9.5px] font-bold transition ${
                      (draft.chatDisplayMode || 'bubbles') === opt.id
                        ? 'bg-violet-500 text-white shadow-2xs'
                        : 'border border-violet-200 bg-white text-slate-600 hover:bg-violet-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Wave 51: 会话级世界书快速勾选（直连 saveChatWorldbookIds） */}
          {worldbooks && onChangeChatWorldbooks && (
            <div className="space-y-1.5 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3" data-testid="tavern-chat-worldbook-switcher">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-black text-slate-800">📚 本会话独立绑定世界书</span>
                <span className="text-[9px] font-mono text-indigo-600">
                  已选 {chatBoundWorldbookIds.length} / {worldbooks.length}
                </span>
              </div>
              {worldbooks.length === 0 ? (
                <div className="text-[9.5px] text-slate-500">暂未创建世界书，可在「世界书」标签页新建或导入</div>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-0.5">
                  {worldbooks.map((wb) => {
                    const checked = chatBoundWorldbookIds.includes(wb.id);
                    return (
                      <button
                        key={wb.id}
                        type="button"
                        onClick={() => {
                          const nextIds = checked
                            ? chatBoundWorldbookIds.filter((id) => id !== wb.id)
                            : [...chatBoundWorldbookIds, wb.id];
                          onChangeChatWorldbooks(nextIds);
                        }}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                          checked
                            ? 'border-indigo-400 bg-indigo-500 text-white shadow-2xs'
                            : 'border-indigo-200 bg-white text-slate-700 hover:bg-indigo-50'
                        }`}
                        title={`${wb.name}（${wb.entryCount} 条目${wb.enabled ? ' · 全局已启' : ' · 仅会话绑定生效'}）`}
                      >
                        <span>{checked ? '✓' : '+'}</span>
                        <span className="max-w-[140px] truncate">{wb.name}</span>
                        <span className={`text-[8.5px] ${checked ? 'text-indigo-100' : 'text-slate-400'}`}>({wb.entryCount})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 17. 全局跨角色对话全文搜索引擎（Global Cross-Character Chat Search）
// ============================================================

// ============================================================
// 18. ST `SillyTavern-Tracker` 剧情场景状态追踪面板
// ============================================================

export interface TavernSceneTrackerModalProps {
  open: boolean;
  charName: string;
  state: TavernSceneTrackerState;
  syncing?: boolean;
  onChange: (next: TavernSceneTrackerState) => void;
  onAiSync?: () => Promise<void> | void;
  onClose: () => void;
}

export const TavernSceneTrackerModal: React.FC<TavernSceneTrackerModalProps> = ({
  open,
  charName,
  state,
  syncing = false,
  onChange,
  onAiSync,
  onClose,
}) => {
  const [draft, setDraft] = useState<TavernSceneTrackerState>(state);
  useEffect(() => {
    if (open) setDraft(state);
  }, [open, state]);

  if (!open) return null;

  const updateField = <K extends keyof TavernSceneTrackerState>(key: K, val: TavernSceneTrackerState[K]) => {
    const next = { ...draft, [key]: val };
    setDraft(next);
    onChange(next);
  };

  const fields: Array<{ key: keyof TavernSceneTrackerState; label: string; placeholder: string }> = [
    { key: 'time', label: '🕒 当前时间', placeholder: '例如：深夜 23:40 / 秋日黄昏' },
    { key: 'location', label: '📍 所在地点', placeholder: '例如：旧图书馆二层靠窗角落' },
    { key: 'weather', label: '🌦️ 天气 / 氛围', placeholder: '例如：细雨绵绵，暖黄台灯微光' },
    { key: 'outfit', label: '👗 角色衣着外观', placeholder: `例如：${charName}穿着米色长风衣、微湿黑发` },
    { key: 'mood', label: '💭 当前情绪心境', placeholder: '例如：表面冷静克制，内心略有动摇' },
    { key: 'relationship', label: '💞 双方关系状态', placeholder: '例如：彼此试探中的秘密盟友' },
    { key: 'inventory', label: '🎒 关键道具 / 随身物', placeholder: '例如：银色钟楼钥匙、未拆封信件' },
    { key: 'notes', label: '📝 补充状态备忘', placeholder: '任何不希望 AI 遗忘或穿帮的细节…' },
  ];

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">📍 场景状态追踪（ST Tracker）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">
              自动将时间、地点、衣着、心情与道具注入上下文 @D{draft.injectDepth}，彻底防止长对话穿帮
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭场景状态追踪" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-2.5 text-[10px]">
            <label className="inline-flex items-center gap-1.5 font-black text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => updateField('enabled', e.target.checked)}
                className="accent-emerald-600"
              />
              <span>启用状态注入</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600">
              <span>注入深度 @D</span>
              <input
                type="number"
                min={0}
                max={8}
                value={draft.injectDepth}
                onChange={(e) => updateField('injectDepth', Math.min(8, Math.max(0, Number(e.target.value) || 0)))}
                className="w-12 rounded-lg border border-emerald-200 bg-white px-1.5 py-0.5 text-center font-mono text-[10px]"
              />
            </label>
            {onAiSync && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => { void onAiSync(); }}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1 text-[10px] font-black text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                <Sparkles className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? '提取中…' : '✨ AI 从剧情自动同步'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {fields.map((f) => (
              <label key={f.key} className={`block text-[10px] font-bold text-slate-600 ${f.key === 'notes' || f.key === 'outfit' ? 'sm:col-span-2' : ''}`}>
                <span>{f.label}</span>
                <input
                  type="text"
                  value={String(draft[f.key] || '')}
                  onChange={(e) => updateField(f.key, e.target.value as never)}
                  placeholder={f.placeholder}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-[11px] font-normal text-slate-800 outline-none focus:border-emerald-400 focus:bg-white"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 19. ST `Timelines` 长对话楼层时间轴快速导航抽屉
// ============================================================

export interface TavernTimelineModalProps {
  open: boolean;
  charName: string;
  messages: ReadonlyArray<{ id: string; role: string; content: string; timestamp?: number; emotion?: string; hiddenFromAi?: boolean }>;
  bookmarkedIds: ReadonlySet<string>;
  onLocate: (messageId: string) => void;
  onClose: () => void;
}

export const TavernTimelineModal: React.FC<TavernTimelineModalProps> = ({
  open,
  charName,
  messages,
  bookmarkedIds,
  onLocate,
  onClose,
}) => {
  const [filter, setFilter] = useState<'milestones' | 'all' | 'bookmarks'>('milestones');
  if (!open) return null;

  const items = messages
    .map((m, index) => ({
      ...m,
      floor: index,
      isBookmarked: bookmarkedIds.has(m.id),
      preview: immersiveBodyText(m.content || '').replace(/\s+/g, ' ').trim().slice(0, 96),
    }))
    .filter((item) => {
      if (filter === 'bookmarks') return item.isBookmarked;
      if (filter === 'milestones') {
        return item.floor === 0
          || item.floor === messages.length - 1
          || item.isBookmarked
          || item.floor % 5 === 0;
      }
      return true;
    });

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">⏳ 剧情时间轴导航（ST Timelines）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">
              当前共 {messages.length} 层楼 · 点击任意节点瞬间跳转到对应剧情位置
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭剧情时间轴" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 border-b border-slate-100 px-4 py-2 text-[10px]">
          {([
            ['milestones', '关键节点 (每5楼+收藏)'],
            ['all', `全部楼层 (${messages.length})`],
            ['bookmarks', `仅收藏 (${bookmarkedIds.size})`],
          ] as const).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilter(mode)}
              className={`rounded-full px-2.5 py-1 font-bold transition ${
                filter === mode
                  ? 'bg-pink-500 text-white'
                  : 'border border-pink-100 bg-white text-slate-600 hover:bg-pink-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2" data-allow-scroll="true">
          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-[11px] text-slate-400">
              当前筛选下没有可显示的楼层节点。
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onLocate(item.id);
                  onClose();
                }}
                className="flex w-full items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-pink-300 hover:bg-pink-50/40"
              >
                <div className="flex shrink-0 flex-col items-center">
                  <span className={`rounded-lg px-1.5 py-0.5 font-mono text-[9.5px] font-black ${
                    item.isBookmarked
                      ? 'bg-amber-100 text-amber-800'
                      : item.role === 'user'
                        ? 'bg-sky-100 text-sky-700'
                        : 'bg-pink-100 text-pink-700'
                  }`}>
                    #{item.floor}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-[9.5px]">
                    <span className="font-black text-slate-700">
                      {item.role === 'user' ? '玩家' : charName}
                      {item.isBookmarked ? ' ⭐' : ''}
                      {item.hiddenFromAi ? ' · 已对AI隐藏' : ''}
                    </span>
                    {item.timestamp ? (
                      <span className="font-mono text-slate-400">
                        {new Date(item.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-slate-600">
                    {item.preview || '（空白消息）'}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 20. ST `WorldInfo Recommender` (bmen25124): AI 从剧情提炼世界书词条
// ============================================================

// ============================================================
// 25. 角色级独立主题配色 / 气泡样式覆盖弹窗
// ============================================================
