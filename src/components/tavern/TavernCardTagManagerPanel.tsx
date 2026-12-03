import React from 'react';
import { X } from 'lucide-react';
import {
  saveTavernTagStyle,
  setTavernTagFolderType,
  TAVERN_TAG_COLOR_CLASSES,
  type TavernTagColorKey,
  type TavernTagFolderType,
  type TavernTagStyleMap,
} from '../../core/tavern/tavernTagManager';

export interface TavernCardTagManagerPanelProps {
  allCardTagEntries: Array<[string, number]>;
  tagStyles: TavernTagStyleMap;
  setTagStyles: (next: TavernTagStyleMap) => void;
  editingTagSource: string | null;
  setEditingTagSource: (val: string | null) => void;
  editingTagTarget: string;
  setEditingTagTarget: (val: string) => void;
  handleApplyGlobalTagChange: (fromTag: string, toTag: string) => Promise<void>;
  onClose: () => void;
  showNotice: (msg: string) => void;
}

export const TavernCardTagManagerPanel: React.FC<TavernCardTagManagerPanelProps> = ({
  allCardTagEntries,
  tagStyles,
  setTagStyles,
  editingTagSource,
  setEditingTagSource,
  editingTagTarget,
  setEditingTagTarget,
  handleApplyGlobalTagChange,
  onClose,
  showNotice,
}) => (
  <div className="space-y-1.5 rounded-xl border border-violet-200 bg-violet-50/50 p-2.5">
    <div className="flex items-center justify-between text-[10px] font-black text-violet-900">
      <span>全局标签管理（共 {allCardTagEntries.length} 个标签 · 可重命名/合并/删除）</span>
      <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="关闭标签管理"><X className="h-3.5 w-3.5" /></button>
    </div>
    <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
      {allCardTagEntries.map(([tag, count]) => (
        <div key={tag} className="flex items-center justify-between gap-2 rounded-lg border border-violet-100 bg-white px-2 py-1 text-[10px]">
          {editingTagSource === tag ? (
            <div className="flex flex-1 items-center gap-1.5">
              <input
                value={editingTagTarget}
                onChange={(e) => setEditingTagTarget(e.target.value.slice(0, 24))}
                placeholder="输入新标签名（同名即合并）…"
                className="min-w-0 flex-1 rounded border border-violet-300 px-2 py-0.5 text-[10px] text-slate-800 outline-none"
              />
              <button
                type="button"
                disabled={!editingTagTarget.trim() || editingTagTarget.trim() === tag}
                onClick={() => void handleApplyGlobalTagChange(tag, editingTagTarget.trim())}
                className="rounded bg-violet-600 px-2 py-0.5 text-[9px] font-black text-white disabled:opacity-40"
              >
                确定
              </button>
              <button
                type="button"
                onClick={() => { setEditingTagSource(null); setEditingTagTarget(''); }}
                className="rounded border border-slate-200 px-1.5 py-0.5 text-[9px] text-slate-500"
              >
                取消
              </button>
            </div>
          ) : (
            <>
              <span className="flex items-center gap-1.5 truncate font-bold text-slate-700">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${(TAVERN_TAG_COLOR_CLASSES[tagStyles[tag]?.color || 'pink'] || TAVERN_TAG_COLOR_CLASSES.pink).dot}`} />
                <span className="truncate">{tag}</span>
                <span className="font-mono text-[9px] text-slate-400">({count})</span>
              </span>
              <div className="flex shrink-0 items-center gap-1">
                {(['pink', 'violet', 'sky', 'emerald', 'amber'] as TavernTagColorKey[]).map((cKey) => (
                  <button
                    key={cKey}
                    type="button"
                    title={`设标签颜色：${TAVERN_TAG_COLOR_CLASSES[cKey].label}`}
                    onClick={() => setTagStyles(saveTavernTagStyle(tag, { color: cKey, folderType: tagStyles[tag]?.folderType }))}
                    className={`h-3 w-3 rounded-full ${TAVERN_TAG_COLOR_CLASSES[cKey].dot} ${(tagStyles[tag]?.color || 'pink') === cKey ? 'ring-2 ring-slate-700 ring-offset-1' : 'opacity-50 hover:opacity-100'}`}
                  />
                ))}
                {(() => {
                  const fType: TavernTagFolderType = tagStyles[tag]?.folderType || 'none';
                  const nextFType: TavernTagFolderType = fType === 'none' ? 'open' : (fType === 'open' ? 'closed' : 'none');
                  const fLabel = fType === 'open' ? '📂 展开夹' : (fType === 'closed' ? '📁 折叠夹' : '🏷️ 标签');
                  return (
                    <button
                      type="button"
                      title="ST 1.19 角色文件夹模式：普通标签 → 展开文件夹 → 折叠归档文件夹"
                      onClick={() => {
                        setTagStyles(setTavernTagFolderType(tag, nextFType));
                        showNotice(
                          nextFType === 'none'
                            ? `已将「${tag}」恢复为普通标签`
                            : `已将「${tag}」设为${nextFType === 'open' ? '默认展开' : '默认折叠归档'}角色文件夹`,
                        );
                      }}
                      className={`ml-0.5 rounded px-1.5 py-0.5 text-[9px] font-bold transition ${
                        fType === 'none'
                          ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          : fType === 'open'
                            ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                            : 'bg-indigo-100 text-indigo-800 hover:bg-indigo-200'
                      }`}
                    >
                      {fLabel}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => { setEditingTagSource(tag); setEditingTagTarget(tag); }}
                  className="ml-1 rounded bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold text-violet-700 hover:bg-violet-100"
                >
                  重命名/合并
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`确定从 ${count} 张角色卡中移除标签「${tag}」吗？`)) {
                      void handleApplyGlobalTagChange(tag, '');
                    }
                  }}
                  className="rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
                >
                  删除
                </button>
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  </div>
);
