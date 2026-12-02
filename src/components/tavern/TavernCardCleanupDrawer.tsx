import React from 'react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import {
  setTavernTagFolderType,
  type TavernTagStyleMap,
} from '../../core/tavern/tavernTagManager';
import {
  findDuplicateCharacterCards,
  findOrphanTagFolders,
} from '../../core/tavern/tavernCardCleanup';

export interface TavernCardCleanupDrawerProps {
  cards: TavernCharacterCard[];
  tagStyles: TavernTagStyleMap;
  onTagStylesChange: (next: TavernTagStyleMap) => void;
  onDeleteDuplicateCard: (card: TavernCharacterCard) => void;
  onClose: () => void;
  onNotice: (text: string) => void;
}

export const TavernCardCleanupDrawer: React.FC<TavernCardCleanupDrawerProps> = ({
  cards,
  tagStyles,
  onTagStylesChange,
  onDeleteDuplicateCard,
  onClose,
  onNotice,
}) => {
  const folderTags = Object.entries(tagStyles)
    .filter(([, cfg]) => cfg?.folderType && cfg.folderType !== 'none')
    .map(([tag]) => tag);
  const orphanFolders = findOrphanTagFolders(cards, folderTags);
  const dupPairs = findDuplicateCharacterCards(cards);

  return (
    <div className="space-y-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3 text-[10px]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-black text-teal-900">🧹 角色库智能大扫除（孤立标签夹 &amp; 重复角色卡）</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-1.5 py-0.5 text-[9.5px] font-bold text-slate-500 hover:bg-white"
        >
          收起
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200/80 bg-white px-2.5 py-1.5">
        <span className="font-bold text-slate-700">
          {orphanFolders.length > 0
            ? `发现 ${orphanFolders.length} 个无角色卡引用的孤立标签文件夹：${orphanFolders.slice(0, 5).join('、')}`
            : '✅ 未检测到孤立标签文件夹'}
        </span>
        {orphanFolders.length > 0 && (
          <button
            type="button"
            onClick={() => {
              let nextStyles = tagStyles;
              for (const tag of orphanFolders) {
                nextStyles = setTavernTagFolderType(tag, 'none');
              }
              onTagStylesChange(nextStyles);
              onNotice(`🧹 已清理 ${orphanFolders.length} 个孤立标签文件夹`);
            }}
            className="shrink-0 rounded-lg bg-teal-600 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-teal-700"
          >
            一键清理 ({orphanFolders.length})
          </button>
        )}
      </div>
      <div className="space-y-1.5">
        <div className="text-[9.5px] font-black text-teal-800">
          重复 / 高相似角色卡检测（{dupPairs.length} 对）
        </div>
        {dupPairs.length === 0 ? (
          <div className="rounded-xl border border-teal-200/70 bg-white px-2.5 py-1.5 font-bold text-teal-700">
            ✅ 当前角色库没有同名、同开场白或高相似重复卡片。
          </div>
        ) : (
          <div className="max-h-40 space-y-1.5 overflow-y-auto">
            {dupPairs.map((pair) => {
              const reasonTxt = pair.reason === 'same_greeting' ? '同开场白' : pair.reason === 'same_name' ? '同名卡' : '描述高相似';
              const dupCard = cards.find((c) => c.id === pair.duplicateId);
              return (
                <div key={`${pair.primaryId}_${pair.duplicateId}`} className="flex items-center justify-between gap-2 rounded-xl border border-teal-200/80 bg-white px-2.5 py-1.5">
                  <div className="min-w-0">
                    <div className="truncate font-bold text-slate-800">保留「{pair.primaryName}」 / 疑似重复「{pair.duplicateName}」</div>
                    <div className="text-[8.5px] text-slate-500">{reasonTxt} · 相似度 {Math.round(pair.similarity * 100)}%</div>
                  </div>
                  {dupCard && (
                    <button
                      type="button"
                      onClick={() => onDeleteDuplicateCard(dupCard)}
                      className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[9px] font-black text-rose-600 hover:bg-rose-100"
                    >
                      删副本
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
