import React from 'react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import type { TavernStore } from '../../core/tavern/tavernData';
import type { TavernTrashedCardEntry } from '../../core/tavern/tavernCardTrash';
import {
  clearTavernCardTrash,
  removeCardFromTavernTrash,
  restoreCardFromTavernTrash,
} from '../../core/tavern/tavernCardTrash';
import {
  loadTavernWorldbooks,
  saveTavernWorldbooks,
  type TavernWorldbook,
} from '../../core/tavern/tavernWorldbooks';

export interface TavernCardTrashDrawerBarProps {
  store: TavernStore;
  trashedCards: TavernTrashedCardEntry[];
  setTrashedCards: React.Dispatch<React.SetStateAction<TavernTrashedCardEntry[]>>;
  setShowCardTrash: React.Dispatch<React.SetStateAction<boolean>>;
  setCards: React.Dispatch<React.SetStateAction<TavernCharacterCard[]>>;
  restoringTrashRef: React.MutableRefObject<boolean>;
  showNotice: (msg: string) => void;
}

export const TavernCardTrashDrawerBar: React.FC<TavernCardTrashDrawerBarProps> = ({
  store,
  trashedCards,
  setTrashedCards,
  setShowCardTrash,
  setCards,
  restoringTrashRef,
  showNotice,
}) => (
  <div data-card-trash-drawer="true" className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50/45 p-3">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[10px] font-black text-rose-900">🗑️ 角色卡回收站（近 {trashedCards.length} 张 · 只恢复卡片设定）</span>
      <button
        type="button"
        onClick={() => {
          if (!window.confirm('确定彻底清空角色卡回收站吗？清空后无法再恢复。')) return;
          const remaining = clearTavernCardTrash();
          setTrashedCards(remaining);
          if (remaining.length) { showNotice('回收站清空失败，已保留条目'); return; }
          setShowCardTrash(false);
          showNotice('已清空角色卡回收站');
        }}
        className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
      >
        清空回收站
      </button>
    </div>
    <div className="max-h-48 space-y-1.5 overflow-y-auto">
      {trashedCards.map((entry) => (
        <div key={entry.trashId} className="flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-white px-2.5 py-1.5 text-[10px]">
          <div className="min-w-0 flex-1">
            <div className="truncate font-black text-slate-800">{entry.card.name}</div>
            <div className="text-[8.5px] text-slate-400">
              删除于 {new Date(entry.deletedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={async () => {
                if (restoringTrashRef.current) return;
                if (store.getCards().some((card) => card.id === entry.card.id)) {
                  showNotice('已有相同 ID 的角色卡，未覆盖，也未移除回收站条目');
                  return;
                }
                restoringTrashRef.current = true;
                try {
                  const result = await restoreCardFromTavernTrash(entry.trashId, (card) => store.addCardAsync(card));
                  setTrashedCards(result.entries);
                  if (!result.ok) { showNotice('恢复未落盘，回收站条目已保留'); return; }
                  setCards(store.getCards());
                  if (!result.entries.length) setShowCardTrash(false);
                  showNotice(result.removed ? '已恢复角色卡设定' : '角色卡已恢复，但回收站条目未能清理');
                } finally { restoringTrashRef.current = false; }
              }}
              className="rounded-lg bg-emerald-600 px-2 py-0.5 text-[9px] font-black text-white hover:bg-emerald-700"
            >
              ♻️ 恢复
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确定彻底删除回收站中的角色卡「${entry.card.name}」吗？删除后将无法恢复。`)) return;
                const nextTrash = removeCardFromTavernTrash(entry.trashId);
                setTrashedCards(nextTrash);
                if (nextTrash.length === 0) setShowCardTrash(false);
              }}
              className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-500 hover:text-rose-600"
            >
              彻底删除
            </button>
          </div>
        </div>
      ))}
    </div>
  </div>
);

export interface TavernCardBulkToolbarProps {
  store: TavernStore;
  filteredCards: TavernCharacterCard[];
  bulkSelectedIds: Set<string>;
  setBulkSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  bulkWriting: boolean;
  bulkTagDraft: string;
  setBulkTagDraft: React.Dispatch<React.SetStateAction<string>>;
  bulkWorldbookId: string;
  setBulkWorldbookId: React.Dispatch<React.SetStateAction<string>>;
  worldbooks: TavernWorldbook[];
  setWorldbooks: React.Dispatch<React.SetStateAction<TavernWorldbook[]>>;
  runBulkCardPatch: (patch: Partial<TavernCharacterCard>, label: string) => Promise<void>;
  handleBulkExportCards: () => void;
  handleBulkExportZip: () => Promise<void>;
  handleBulkDeleteCards: () => void;
  handleBulkAddTag: () => void;
  handleBulkRemoveTag: () => void;
  showNotice: (msg: string) => void;
}

export const TavernCardBulkToolbar: React.FC<TavernCardBulkToolbarProps> = ({
  store,
  filteredCards,
  bulkSelectedIds,
  setBulkSelectedIds,
  bulkWriting,
  bulkTagDraft,
  setBulkTagDraft,
  bulkWorldbookId,
  setBulkWorldbookId,
  worldbooks,
  setWorldbooks,
  runBulkCardPatch,
  handleBulkExportCards,
  handleBulkExportZip,
  handleBulkDeleteCards,
  handleBulkAddTag,
  handleBulkRemoveTag,
  showNotice,
}) => (
  <div className="space-y-2 rounded-xl border border-pink-200 bg-pink-50/60 p-2.5">
    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
      <span className="font-black text-pink-800">已勾选 {bulkSelectedIds.size} / {filteredCards.length} 张角色卡</span>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setBulkSelectedIds(new Set(filteredCards.map((c) => c.id)))}
          className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-bold text-pink-700"
        >
          全选当前
        </button>
        <button
          type="button"
          onClick={() => setBulkSelectedIds((prev) => new Set(filteredCards.filter((c) => !prev.has(c.id)).map((c) => c.id)))}
          className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-bold text-slate-600"
        >
          反选
        </button>
        <button
          type="button"
          disabled={bulkWriting || bulkSelectedIds.size === 0}
          onClick={() => setBulkSelectedIds(new Set())}
          className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 font-bold text-slate-500 disabled:opacity-40"
        >
          清空
        </button>
        <button
          type="button"
          disabled={bulkWriting || bulkSelectedIds.size === 0}
          onClick={() => {
            const allPinned = store.getCards().filter((card) => bulkSelectedIds.has(card.id)).every((card) => card.pinned);
            void runBulkCardPatch({ pinned: !allPinned }, allPinned ? '批量取消星标' : '批量星标');
          }}
          className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 font-bold text-amber-800 disabled:opacity-40"
        >
          ⭐ 批量星标
        </button>
        <button
          type="button"
          disabled={bulkWriting || bulkSelectedIds.size === 0}
          onClick={() => void runBulkCardPatch({ linkedWorldbookId: undefined }, '批量解绑专属世界书')}
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 disabled:opacity-40"
          title="解除所选角色卡的专属世界书绑定（不会删除世界书）"
        >
          🧹 解绑世界书
        </button>
        <button
          type="button"
          disabled={bulkWriting || bulkSelectedIds.size === 0}
          onClick={() => void runBulkCardPatch({ hardwareEnchanted: true }, '批量开启硬件联动授权')}
          className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 font-bold text-amber-800 disabled:opacity-40"
        >
          ⚡ 批量开硬件
        </button>
        <button
          type="button"
          disabled={bulkWriting || bulkSelectedIds.size === 0}
          onClick={() => void runBulkCardPatch({ hardwareEnchanted: false }, '批量关闭硬件联动授权')}
          className="rounded-lg border border-slate-200 bg-slate-100 px-2 py-0.5 font-bold text-slate-700 disabled:opacity-40"
        >
          🔒 批量关硬件
        </button>
        <button
          type="button"
          disabled={bulkWriting || bulkSelectedIds.size === 0}
          onClick={handleBulkExportCards}
          className="rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-bold text-cyan-700 disabled:opacity-40"
        >
          导出 JSON
        </button>
        <button
          type="button"
          disabled={bulkWriting || bulkSelectedIds.size === 0}
          onClick={() => { void handleBulkExportZip(); }}
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 disabled:opacity-40"
        >
          📦 导出选中 ZIP ({bulkSelectedIds.size})
        </button>
        <button
          type="button"
          disabled={bulkWriting || bulkSelectedIds.size === 0}
          onClick={handleBulkDeleteCards}
          className="rounded-lg bg-rose-500 px-2 py-0.5 font-bold text-white disabled:opacity-40"
        >
          批量删除
        </button>
      </div>
    </div>
    <div className="flex items-center gap-1.5">
      <input
        value={bulkTagDraft}
        onChange={(e) => setBulkTagDraft(e.target.value)}
        placeholder="输入要批量追加的标签名…"
        className="flex-1 rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10px] outline-none"
      />
      <button
        type="button"
        disabled={bulkWriting || !bulkTagDraft.trim() || bulkSelectedIds.size === 0}
        onClick={handleBulkAddTag}
        className="rounded-lg bg-pink-500 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
      >
        批量打标签
      </button>
      <button
        type="button"
        disabled={bulkWriting || !bulkTagDraft.trim() || bulkSelectedIds.size === 0}
        onClick={handleBulkRemoveTag}
        className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-600 disabled:opacity-40"
      >
        批量删标签
      </button>
    </div>
    {worldbooks.length > 0 && (
      <div className="flex items-center gap-1.5">
        <select
          value={bulkWorldbookId}
          onChange={(e) => setBulkWorldbookId(e.target.value)}
          aria-label="选择要批量绑定的世界书"
          className="flex-1 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none"
        >
          <option value="">选择世界书进行批量绑定…</option>
          {worldbooks.map((wb) => (
            <option key={wb.id} value={wb.id}>
              📚 {wb.name} ({wb.entries.length}条)
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={bulkWriting || !bulkWorldbookId || bulkSelectedIds.size === 0}
          onClick={() => {
            const targetIds = [...bulkSelectedIds];
            const nextBooks = worldbooks.map((wb) => {
              if (wb.id !== bulkWorldbookId) return wb;
              const merged = [...new Set([...(wb.boundCardIds || []), ...targetIds])];
              return { ...wb, boundCardIds: merged, updatedAt: Date.now() };
            });
            saveTavernWorldbooks(nextBooks);
            setWorldbooks(loadTavernWorldbooks());
            const wbName = worldbooks.find((w) => w.id === bulkWorldbookId)?.name || '世界书';
            showNotice(`📚 已将「${wbName}」批量绑定到 ${targetIds.length} 张角色卡`);
          }}
          className="rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
        >
          批量绑世界书
        </button>
      </div>
    )}
  </div>
);
