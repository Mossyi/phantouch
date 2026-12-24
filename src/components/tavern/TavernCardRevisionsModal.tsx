import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, RotateCcw, Trash2, X } from 'lucide-react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import {
  deleteCardRevision,
  diffCardRevisionFields,
  listCardRevisions,
  type TavernCardRevisionEntry,
} from '../../core/tavern/tavernCardRevisions';
import { useOverlayBack } from './useOverlayBack';

export interface TavernCardRevisionsModalProps {
  open: boolean;
  card: TavernCharacterCard | null;
  onRollback: (card: TavernCharacterCard, revision: TavernCardRevisionEntry) => void;
  onClose: () => void;
}

export const TavernCardRevisionsModal: React.FC<TavernCardRevisionsModalProps> = ({
  open,
  card,
  onRollback,
  onClose,
}) => {
  const [refreshTick, setRefreshTick] = useState(0);
  const [selectedId, setSelectedId] = useState<string>('');

  useOverlayBack(onClose, open);

  const revisions = useMemo(
    () => (open && card ? listCardRevisions(card.id) : []),
    [open, card, refreshTick],
  );

  const activeRev = useMemo(
    () => revisions.find((r) => r.id === selectedId) || revisions[0] || null,
    [revisions, selectedId],
  );

  const diffs = useMemo(
    () => (card && activeRev ? diffCardRevisionFields(card, activeRev.snapshot) : []),
    [card, activeRev],
  );

  if (!open || !card || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[132] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="角色卡修订时光机"
      onClick={onClose}
    >
      <div
        data-card-revisions-modal="true"
        className="flex max-h-[84dvh] w-full max-w-lg flex-col overflow-hidden rounded-[26px] border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50 to-amber-50/70 px-4 py-3">
          <div className="min-w-0">
            <h4 className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <History className="h-4 w-4 text-amber-600" />
              角色卡时光机 · {card.nickname || card.name}
            </h4>
            <p className="mt-0.5 text-[9.5px] text-slate-500">
              每次保存修改或覆盖导入前自动留存快照（共 {revisions.length} 个修订版，保留当前头像与聊天记录）
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭角色卡时光机"
            className="rounded-full p-1.5 text-slate-500 hover:bg-white/80 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
          {revisions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-[11px] text-slate-500">
              暂无历史修订快照。下次编辑保存或覆盖导入该角色卡时会自动生成一份快照。
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                {revisions.map((rev, idx) => {
                  const isActive = activeRev?.id === rev.id;
                  return (
                    <div
                      key={rev.id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 transition ${
                        isActive
                          ? 'border-amber-400 bg-amber-50/70 shadow-2xs'
                          : 'border-slate-200 bg-white hover:border-pink-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(rev.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[8.5px] font-black text-amber-800">
                            v-{idx + 1}
                          </span>
                          <span className="truncate text-[10.5px] font-black text-slate-800">{rev.reason}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[9px] text-slate-400">
                          {new Date(rev.createdAt).toLocaleString('zh-CN', { hour12: false })}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确定删除修订快照「${rev.reason}」吗？`)) return;
                          deleteCardRevision(card.id, rev.id);
                          setRefreshTick((n) => n + 1);
                        }}
                        title="删除此快照"
                        aria-label="删除快照"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {activeRev && (
                <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-black text-slate-800">
                      字段差异对比（共 {diffs.length} 处变化）
                    </span>
                    <button
                      type="button"
                      disabled={diffs.length === 0}
                      onClick={() => onRollback(card, activeRev)}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-amber-700 disabled:opacity-40"
                    >
                      <RotateCcw className="h-3 w-3" />
                      回滚到此快照
                    </button>
                  </div>
                  {diffs.length === 0 ? (
                    <p className="text-[10px] text-slate-500">当前角色卡文本设定与该快照完全一致。</p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                      {diffs.map((d) => (
                        <div key={d.field} className="rounded-xl border border-slate-200 bg-white p-2 text-[9.5px] space-y-1">
                          <div className="font-black text-slate-700">{d.label}</div>
                          <div className="rounded bg-rose-50/80 px-2 py-1 text-rose-800 line-clamp-2">
                            <span className="font-bold">当前：</span>{d.before || '（空）'}
                          </div>
                          <div className="rounded bg-emerald-50/80 px-2 py-1 text-emerald-800 line-clamp-2">
                            <span className="font-bold">快照：</span>{d.after || '（空）'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
