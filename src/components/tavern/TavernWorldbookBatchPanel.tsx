// Wave 68: Lazy extracted sub-view from TavernWorldbookManager.tsx
import React from 'react';
import type { TavernWorldbookPosition } from '../../core/tavern/tavernWorldbooks';
import { applyWorldbookBatchPropertyPatch, batchTransferWorldbookEntriesAcrossBooks, exportFilteredWorldbookSubset } from '../../core/tavern/tavernWorldbooks';
import { exportTextFileWithResult } from '../../core/ui/exportFile';

export interface TavernWorldbookBatchPanelProps {
  activeKey: 'conflicts' | 'batch';
  ctx: Record<string, any>;
}

export const TavernWorldbookBatchPanel: React.FC<TavernWorldbookBatchPanelProps> = ({ activeKey, ctx }) => {
  const {
    batchPropCooldown,
    batchPropDelay,
    batchPropDepth,
    batchPropPosition,
    batchPropProb,
    batchPropSticky,
    books,
    commit,
    filteredSelectedEntries,
    selectBookSafely,
    selected,
    selectedEntryIds,
    setBatchPropCooldown,
    setBatchPropDelay,
    setBatchPropDepth,
    setBatchPropPosition,
    setBatchPropProb,
    setBatchPropSticky,
    setEntryQuery,
    setNotice,
    setSelectedEntryIds,
    updateSelected,
    wbConflicts,
  } = ctx;
  if (activeKey === 'conflicts') {
return (
              <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-amber-200/80 bg-white p-2">
                {wbConflicts.length === 0 ? (
                  <p className="text-center text-[9.5px] font-bold text-emerald-600">✓ 已启用世界书中未发现重复关键词或重名冲突</p>
                ) : (
                  wbConflicts.map((c: any, idx: any) => (
                    <div key={`${c.kind}_${c.token}_${idx}`} className="rounded-lg border border-amber-100 bg-amber-50/50 px-2 py-1.5 text-[9px]">
                      <div className="font-bold text-amber-900">
                        {c.kind === 'duplicate_keyword' ? '关键词重叠' : '条目重名'}：「{c.token}」（{c.locations.length} 处）
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.locations.map((loc: any) => (
                          <button
                            key={`${loc.bookId}_${loc.entryId}`}
                            type="button"
                            onClick={() => selectBookSafely(loc.bookId, () => setEntryQuery(loc.entryName))}
                            className="rounded border border-amber-200 bg-white px-1.5 py-0.5 text-[8.5px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            {loc.bookName} / {loc.entryName}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
    );
  }
  if (activeKey === 'batch') {
                  const targetIds = selectedEntryIds.size > 0
                    ? selectedEntryIds
                    : new Set(filteredSelectedEntries.map((e: any) => e.id));
                  return (
                    <div data-wi-batch-props="true" className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[10px] font-black text-sky-900">
                          ⚙️ 多选批量属性修改（目标：{selectedEntryIds.size > 0 ? `已勾选 ${selectedEntryIds.size} 条` : `当前筛选全部 ${filteredSelectedEntries.length} 条`}）
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedEntryIds(new Set(filteredSelectedEntries.map((e: any) => e.id)))}
                            className="rounded border border-sky-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-sky-700 hover:bg-sky-50"
                          >
                            全选当前
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedEntryIds((prev: any) => new Set(filteredSelectedEntries.filter((e: any) => !prev.has(e.id)).map((e: any) => e.id)))}
                            className="rounded border border-sky-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-600 hover:bg-slate-50"
                          >
                            反选
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedEntryIds(new Set())}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-500 hover:bg-slate-50"
                          >
                            清空勾选
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        <label className="text-[9px] font-bold text-slate-600">
                          插入位置
                          <select
                            value={batchPropPosition}
                            onChange={(e) => setBatchPropPosition(e.target.value as '' | TavernWorldbookPosition)}
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                          >
                            <option value="">（不修改）</option>
                            <option value="before_char">角色卡前 (Before Char)</option>
                            <option value="after_char">角色卡后 (After Char)</option>
                            <option value="before_an">作者注释前 (Before AN)</option>
                            <option value="after_an">作者注释后 (After AN)</option>
                            <option value="before_em">对话范例前 (Before EM)</option>
                            <option value="after_em">对话范例后 (After EM)</option>
                            <option value="in_chat">聊天深度注入 (@D)</option>
                            <option value="outlet">宏插槽输出 (Outlet)</option>
                          </select>
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          @D 深度（留空不改）
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={batchPropDepth}
                            onChange={(e) => setBatchPropDepth(e.target.value)}
                            placeholder="例如 4"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          触发概率 %（留空不改）
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={batchPropProb}
                            onChange={(e) => setBatchPropProb(e.target.value)}
                            placeholder="0..100"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          黏性 Sticky（0清除）
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={batchPropSticky}
                            onChange={(e) => setBatchPropSticky(e.target.value)}
                            placeholder="留空不改"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          冷却 Cooldown（0清除）
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={batchPropCooldown}
                            onChange={(e) => setBatchPropCooldown(e.target.value)}
                            placeholder="留空不改"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          延迟 Delay（0清除）
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={batchPropDelay}
                            onChange={(e) => setBatchPropDelay(e.target.value)}
                            placeholder="留空不改"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="wb-batch-enable-btn"
                            disabled={targetIds.size === 0}
                            onClick={() => {
                              const nextEntries = selected.entries.map((e: any) => (targetIds.has(e.id) ? { ...e, enabled: true } : e));
                              updateSelected({ entries: nextEntries }, `✅ 已批量启用 ${targetIds.size} 条词条`);
                            }}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[9.5px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                          >
                            ✓ 批量启用 ({targetIds.size})
                          </button>
                          <button
                            type="button"
                            data-testid="wb-batch-disable-btn"
                            disabled={targetIds.size === 0}
                            onClick={() => {
                              const nextEntries = selected.entries.map((e: any) => (targetIds.has(e.id) ? { ...e, enabled: false } : e));
                              updateSelected({ entries: nextEntries }, `⏸️ 已批量停用 ${targetIds.size} 条词条`);
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[9.5px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                          >
                            ⏸ 批量停用 ({targetIds.size})
                          </button>
                          <button
                            type="button"
                            data-testid="wb-batch-delete-btn"
                            disabled={targetIds.size === 0}
                            onClick={() => {
                              if (!window.confirm(`确定批量删除选中的 ${targetIds.size} 条词条吗？此操作无法撤销。`)) return;
                              const nextEntries = selected.entries.filter((e: any) => !targetIds.has(e.id));
                              if (updateSelected({ entries: nextEntries }, `🗑️ 已批量删除 ${targetIds.size} 条词条`)) {
                                setSelectedEntryIds(new Set());
                              }
                            }}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[9.5px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-40"
                          >
                            🗑️ 批量删除 ({targetIds.size})
                          </button>
                          <button
                            type="button"
                            disabled={targetIds.size === 0}
                            onClick={() => {
                              const count = targetIds.size;
                              const json = exportFilteredWorldbookSubset(selected, Array.from(targetIds));
                              const fileName = `${selected.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 32)}_selected_${count}.json`;
                              void exportTextFileWithResult(fileName, json, { dialogTitle: '导出选中世界书子集' })
                                .then((res) => { if (res !== 'cancelled') setNotice(`已导出 ${count} 条选中词条为独立世界书 JSON`); })
                                .catch(() => setNotice('导出选中子集失败'));
                            }}
                            className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[9.5px] font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-40"
                          >
                            📦 导出选中子集 JSON ({targetIds.size})
                          </button>
                          {books.length >= 2 && targetIds.size > 0 && (
                            <select
                              aria-label="批量跨书复制或迁移选中词条"
                              defaultValue=""
                              onChange={(e) => {
                                const val = e.target.value;
                                e.target.value = '';
                                if (!val || !selected) return;
                                const [mode, targetBookId] = val.split('::') as ['copy' | 'move', string];
                                const res = batchTransferWorldbookEntriesAcrossBooks(
                                  books,
                                  selected.id,
                                  Array.from(targetIds),
                                  targetBookId,
                                  mode,
                                );
                                if (res.transferredCount === 0) {
                                  setNotice(res.reason || '批量跨书迁移失败');
                                  return;
                                }
                                commit(
                                  res.books,
                                  `已批量${mode === 'move' ? '迁移' : '复制'} ${res.transferredCount} 条词条至「${res.targetBookName}」`,
                                );
                                setSelectedEntryIds(new Set());
                              }}
                              className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px] font-bold text-indigo-700 outline-none"
                            >
                              <option value="">↗ 批量跨书 ({targetIds.size})…</option>
                              {books.filter((b: any) => b.id !== selected.id).map((b: any) => (
                                <React.Fragment key={b.id}>
                                  <option value={`copy::${b.id}`}>批量复制到 {b.name}</option>
                                  <option value={`move::${b.id}`}>批量迁移到 {b.name}</option>
                                </React.Fragment>
                              ))}
                            </select>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={targetIds.size === 0}
                          onClick={() => {
                            const patch = {
                              ...(batchPropPosition ? { position: batchPropPosition } : {}),
                              ...(batchPropDepth.trim() !== '' ? { depth: Number(batchPropDepth) } : {}),
                              ...(batchPropProb.trim() !== '' ? { probability: Number(batchPropProb) } : {}),
                              ...(batchPropSticky.trim() !== '' ? { sticky: Number(batchPropSticky) } : {}),
                              ...(batchPropCooldown.trim() !== '' ? { cooldown: Number(batchPropCooldown) } : {}),
                              ...(batchPropDelay.trim() !== '' ? { delay: Number(batchPropDelay) } : {}),
                            };
                            const res = applyWorldbookBatchPropertyPatch(selected.entries, targetIds, patch);
                            if (res.updatedCount === 0) {
                              setNotice('请至少填写一项要批量修改的属性');
                              return;
                            }
                            updateSelected({ entries: res.entries }, `⚙️ 已批量更新 ${res.updatedCount} 条词条属性`);
                          }}
                          className="rounded-lg bg-sky-600 px-3 py-1 text-[9.5px] font-black text-white shadow-xs hover:bg-sky-700 disabled:opacity-40"
                        >
                          应用属性到 {targetIds.size} 条
                        </button>
                      </div>
                    </div>
                  );
  }
  return null;
};
