import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { GitCompareArrows, Pin, Search, Sparkles, Trash2, X } from 'lucide-react';
import { buildSwipeGalleryItems, filterSwipeGalleryItems, type SwipeGalleryMessageLike } from '../../core/tavern/tavernSwipeGallery';
import { useOverlayBack } from './useOverlayBack';

interface Props {
  open: boolean;
  message: SwipeGalleryMessageLike | null;
  floorNumber?: number;
  charName: string;
  onClose: () => void;
  onSelectSwipe: (msgId: string, swipeIndex: number) => void;
  onTogglePinSwipe: (msgId: string, swipeIndex: number) => void;
  onDeleteSwipe: (msgId: string, swipeIndex: number) => void;
  onPruneUnpinned: (msgId: string) => void;
  onCompareSwipes?: (msgId: string) => void;
  /** Wave 46: ST `bookmarks.js: createBranch(mesId, { swipeId })` 从指定候选直接开启新支线 */
  onBranchFromSwipe?: (msgId: string, swipeIndex: number) => void;
}

export const TavernSwipeGalleryModal: React.FC<Props> = ({
  open,
  message,
  floorNumber,
  charName,
  onClose,
  onSelectSwipe,
  onTogglePinSwipe,
  onDeleteSwipe,
  onPruneUnpinned,
  onCompareSwipes,
  onBranchFromSwipe,
}) => {
  useOverlayBack(onClose, open);
  const [query, setQuery] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);

  const allItems = useMemo(() => buildSwipeGalleryItems(message), [message]);
  const filtered = useMemo(
    () => filterSwipeGalleryItems(allItems, query, pinnedOnly),
    [allItems, query, pinnedOnly],
  );
  const prunableCount = useMemo(
    () => allItems.filter((it) => !it.isActive && !it.isPinned).length,
    [allItems],
  );

  if (!open || !message) return null;

  const modalContent = (
    <div
      className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-slate-950/55 p-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-pink-200/80 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-pink-100 bg-gradient-to-r from-pink-50/90 via-white to-violet-50/80 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-black text-slate-900">
              🔀 全部候选回复总览（Swipe Gallery）
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {charName}{floorNumber ? ` · 第 #${floorNumber} 楼` : ''} · 共 {allItems.length} 条候选，点击任意条目直达切换
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
            aria-label="关闭候选总览"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5">
          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索候选正文、思维链、模型或 #序号…"
              className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-pink-400"
            />
          </div>
          <button
            type="button"
            onClick={() => setPinnedOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
              pinnedOnly
                ? 'border-amber-300 bg-amber-100 text-amber-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Pin className="h-3 w-3" />
            仅看置顶
          </button>
          {onCompareSwipes && allItems.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onCompareSwipes(message.id);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              A/B 差异对比
            </button>
          )}
          {prunableCount > 0 && (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && !window.confirm(`确定清理 ${prunableCount} 条未置顶的候选回复吗？（当前生效与已置顶条目将保留，并自动先留存备份）`)) {
                  return;
                }
                onPruneUnpinned(message.id);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
              title="仅保留当前激活与所有已置顶候选（操作前自动备份）"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清理未置顶 ({prunableCount})
            </button>
          )}
        </div>

        <div data-allow-scroll="true" className="flex-1 space-y-2 overflow-y-auto p-3.5">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-400">
              没有匹配的候选回复
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.index}
                className={`rounded-2xl border p-3 transition ${
                  item.isActive
                    ? 'border-pink-400 bg-pink-50/60 shadow-xs'
                    : 'border-slate-200/90 bg-white hover:border-pink-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-lg px-2 py-0.5 text-[10.5px] font-black ${
                      item.isActive ? 'bg-pink-500 text-white' : 'bg-slate-100 text-slate-700'
                    }`}>
                      #{item.index + 1}{item.isActive ? ' · 当前生效' : ''}
                    </span>
                    {item.isPinned && (
                      <span className="rounded-lg bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        ⭐ 已置顶
                      </span>
                    )}
                    {item.hasThinking && (
                      <span className="inline-flex items-center gap-0.5 rounded-lg bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700">
                        <Sparkles className="h-2.5 w-2.5" />
                        含思维链
                      </span>
                    )}
                    {item.emotion && (
                      <span className="rounded-lg bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                        {item.emotion}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400">
                      {item.charCount} 字 · ~{item.estTokens} tok{item.modelName ? ` · ${item.modelName}` : ''}{item.timestamp ? ` · ${new Date(item.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}` : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {!item.isActive && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSwipe(message.id, item.index);
                          onClose();
                        }}
                        className="rounded-lg bg-pink-500 px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-pink-600"
                      >
                        切到此条
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onTogglePinSwipe(message.id, item.index)}
                      className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold ${
                        item.isPinned
                          ? 'border-amber-300 bg-amber-50 text-amber-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {item.isPinned ? '取消置顶' : '置顶'}
                    </button>
                    {onBranchFromSwipe && (
                      <button
                        type="button"
                        onClick={() => {
                          onBranchFromSwipe(message.id, item.index);
                          onClose();
                        }}
                        className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2 py-1 text-[10.5px] font-bold text-emerald-700 hover:bg-emerald-100"
                        title="以此条候选作为分叉点另开一条独立支线，不破坏当前主线"
                      >
                        🌿 开分支
                      </button>
                    )}
                    {allItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window !== 'undefined' && !window.confirm(`确定删除第 #${item.index + 1} 条候选回复吗？`)) {
                            return;
                          }
                          onDeleteSwipe(message.id, item.index);
                        }}
                        className="rounded-lg border border-rose-200 bg-white px-2 py-1 text-[10.5px] font-bold text-rose-600 hover:bg-rose-50"
                        title="删除这一条候选"
                      >
                        删除
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                  {item.snippet}
                </p>
                {item.hasThinking && item.thinkingPreview && (
                  <p className="mt-1.5 rounded-xl bg-violet-50/70 px-2.5 py-1 text-[10.5px] text-violet-700/90">
                    💭 {item.thinkingPreview}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

export default TavernSwipeGalleryModal;
