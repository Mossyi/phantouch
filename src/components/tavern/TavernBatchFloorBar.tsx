import React from 'react';
import { CheckSquare, Copy, Download, Eye, EyeOff, GitBranch, Trash2, X } from 'lucide-react';

interface Props {
  selectedCount: number;
  totalCount: number;
  onExpandRange: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onBatchHide: () => void;
  onBatchUnhide: () => void;
  onBatchCopy?: () => void;
  onBatchExport: (format: 'md' | 'txt') => void;
  onBatchBranch?: () => void;
  onBatchDelete: () => void;
  onExit: () => void;
}

export const TavernBatchFloorBar: React.FC<Props> = ({
  selectedCount,
  totalCount,
  onExpandRange,
  onSelectAll,
  onClearSelection,
  onBatchHide,
  onBatchUnhide,
  onBatchCopy,
  onBatchExport,
  onBatchBranch,
  onBatchDelete,
  onExit,
}) => (
  <div className="mb-1.5 space-y-1.5 rounded-2xl border border-indigo-200 bg-indigo-50/95 px-3 py-2 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
      <div className="flex items-center gap-1.5 font-black text-indigo-800">
        <CheckSquare className="h-3.5 w-3.5" />
        <span>批量楼层管理 · 已选 {selectedCount}/{totalCount} 楼</span>
      </div>
      <div className="flex items-center gap-1.5">
        {selectedCount >= 2 && (
          <button
            type="button"
            onClick={onExpandRange}
            className="rounded-lg border border-indigo-300 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
          >
            连选首尾区间
          </button>
        )}
        <button
          type="button"
          onClick={selectedCount === totalCount ? onClearSelection : onSelectAll}
          className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
        >
          {selectedCount === totalCount ? '清空勾选' : '全选'}
        </button>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
        >
          <X className="h-3 w-3" />
          完成
        </button>
      </div>
    </div>

    <div data-allow-scroll="true" className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
      <button
        type="button"
        disabled={selectedCount === 0}
        onClick={onBatchHide}
        className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
      >
        <EyeOff className="h-3 w-3" />
        对 AI 隐藏
      </button>
      <button
        type="button"
        disabled={selectedCount === 0}
        onClick={onBatchUnhide}
        className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10.5px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
      >
        <Eye className="h-3 w-3" />
        取消隐藏
      </button>
      {onBatchCopy && (
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={onBatchCopy}
          className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1 text-[10.5px] font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-40"
        >
          <Copy className="h-3 w-3" />
          复制
        </button>
      )}
      <button
        type="button"
        disabled={selectedCount === 0}
        onClick={() => onBatchExport('md')}
        className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1 text-[10.5px] font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-40"
      >
        <Download className="h-3 w-3" />
        导出 MD
      </button>
      <button
        type="button"
        disabled={selectedCount === 0}
        onClick={() => onBatchExport('txt')}
        className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-xl border border-sky-200 bg-white px-2.5 py-1 text-[10.5px] font-bold text-sky-700 hover:bg-sky-50 disabled:opacity-40"
      >
        <Download className="h-3 w-3" />
        导出 TXT
      </button>
      {onBatchBranch && (
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={onBatchBranch}
          className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1 text-[10.5px] font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-40"
        >
          <GitBranch className="h-3 w-3" />
          抽新分支
        </button>
      )}
      <button
        type="button"
        disabled={selectedCount === 0}
        onClick={onBatchDelete}
        className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-[10.5px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-40"
      >
        <Trash2 className="h-3 w-3" />
        删除所选
      </button>
    </div>
  </div>
);

export default TavernBatchFloorBar;
