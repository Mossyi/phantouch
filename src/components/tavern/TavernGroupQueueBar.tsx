import React from 'react';
import { ArrowUpToLine, Play, RotateCcw, SkipForward } from 'lucide-react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';

export interface GroupQueuePreviewItem {
  card: TavernCharacterCard;
  slotIndex: number;
  isPinned: boolean;
  isSkipped: boolean;
}

/**
 * ST 1.19 `show_group_chat_queue` 发言队列纯计算函数：
 * 结合当前群聊成员、静音列表、手动插队优先顺序（pinnedOrderIds）、临时跳过集合（skippedIds）
 * 与上一位发言人，推算出下一轮的确定性发言预览队列。
 */
export const computeGroupSpeakerQueuePreview = (params: {
  participants: readonly TavernCharacterCard[];
  mutedIds: readonly string[];
  pinnedOrderIds: readonly string[];
  skippedIds: readonly string[];
  lastSpeakerCardId?: string;
}): GroupQueuePreviewItem[] => {
  const mutedSet = new Set(params.mutedIds);
  const skippedSet = new Set(params.skippedIds);
  const active = params.participants.filter((c) => !mutedSet.has(c.id));
  if (active.length === 0) return [];

  const byId = new Map(active.map((c) => [c.id, c]));
  const ordered: TavernCharacterCard[] = [];
  const used = new Set<string>();

  // 1. 先放手动插队/指定顺序的成员
  for (const id of params.pinnedOrderIds) {
    const card = byId.get(id);
    if (card && !used.has(card.id)) {
      ordered.push(card);
      used.add(card.id);
    }
  }

  // 2. 其余按上一位发言人之后的轮转顺序排入
  const remaining = active.filter((c) => !used.has(c.id));
  if (remaining.length > 1 && params.lastSpeakerCardId) {
    const lastIdx = remaining.findIndex((c) => c.id === params.lastSpeakerCardId);
    if (lastIdx >= 0) {
      const rotated = [...remaining.slice(lastIdx + 1), ...remaining.slice(0, lastIdx + 1)];
      ordered.push(...rotated);
    } else {
      ordered.push(...remaining);
    }
  } else {
    ordered.push(...remaining);
  }

  const pinnedSet = new Set(params.pinnedOrderIds);
  let nextSlot = 1;
  return ordered.map((card) => {
    const isSkipped = skippedSet.has(card.id);
    const slotIndex = isSkipped ? 0 : nextSlot++;
    return {
      card,
      slotIndex,
      isPinned: pinnedSet.has(card.id),
      isSkipped,
    };
  });
};

export interface TavernGroupQueueBarProps {
  participants: readonly TavernCharacterCard[];
  mutedIds: readonly string[];
  pinnedOrderIds: readonly string[];
  skippedIds: readonly string[];
  lastSpeakerCardId?: string;
  isLoading: boolean;
  onJumpToFront: (cardId: string) => void;
  onToggleSkip: (cardId: string) => void;
  onSpeakNow: (card: TavernCharacterCard) => void;
  onResetQueue: () => void;
}

export const TavernGroupQueueBar: React.FC<TavernGroupQueueBarProps> = ({
  participants,
  mutedIds,
  pinnedOrderIds,
  skippedIds,
  lastSpeakerCardId,
  isLoading,
  onJumpToFront,
  onToggleSkip,
  onSpeakNow,
  onResetQueue,
}) => {
  const queue = computeGroupSpeakerQueuePreview({
    participants,
    mutedIds,
    pinnedOrderIds,
    skippedIds,
    lastSpeakerCardId,
  });

  if (queue.length === 0) return null;
  const hasCustomOrder = pinnedOrderIds.length > 0 || skippedIds.length > 0;

  return (
    <div
      data-group-speaker-queue="true"
      className="flex items-center gap-1.5 overflow-x-auto px-1 pt-0.5 scrollbar-none"
    >
      <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[9px] font-black text-indigo-700 border border-indigo-200/80">
        队列
      </span>
      {queue.map((item) => {
        const displayName = item.card.nickname || item.card.name;
        return (
          <div
            key={item.card.id}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] transition ${
              item.isSkipped
                ? 'border-slate-200 bg-slate-100/80 text-slate-400 line-through'
                : item.slotIndex === 1
                  ? 'border-indigo-300 bg-indigo-50/90 text-indigo-900 shadow-2xs'
                  : 'border-slate-200 bg-white/90 text-slate-700'
            }`}
          >
            <span
              className={`inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 font-mono text-[8.5px] font-black ${
                item.isSkipped
                  ? 'bg-slate-200 text-slate-500'
                  : item.slotIndex === 1
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              {item.isSkipped ? '跳' : item.slotIndex}
            </span>
            <span className="max-w-[68px] truncate font-bold">{displayName}</span>
            {!item.isSkipped && item.slotIndex > 1 && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => onJumpToFront(item.card.id)}
                title={`让 ${displayName} 插队到下一位发言`}
                aria-label={`让 ${displayName} 插队`}
                className="rounded-full p-0.5 text-indigo-600 hover:bg-indigo-100 disabled:opacity-40"
              >
                <ArrowUpToLine className="h-2.5 w-2.5" />
              </button>
            )}
            <button
              type="button"
              disabled={isLoading}
              onClick={() => onToggleSkip(item.card.id)}
              title={item.isSkipped ? `恢复 ${displayName} 本轮发言` : `临时跳过 ${displayName} 本轮`}
              aria-label={item.isSkipped ? `恢复 ${displayName}` : `跳过 ${displayName}`}
              className={`rounded-full p-0.5 transition disabled:opacity-40 ${
                item.isSkipped ? 'text-emerald-600 hover:bg-emerald-50' : 'text-slate-400 hover:bg-slate-100 hover:text-amber-600'
              }`}
            >
              <SkipForward className="h-2.5 w-2.5" />
            </button>
            {!item.isSkipped && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => onSpeakNow(item.card)}
                title={`立即让 ${displayName} 发言`}
                aria-label={`立即让 ${displayName} 发言`}
                className="rounded-full p-0.5 text-pink-600 hover:bg-pink-50 disabled:opacity-40"
              >
                <Play className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
        );
      })}
      {hasCustomOrder && (
        <button
          type="button"
          onClick={onResetQueue}
          title="恢复默认发言顺序"
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[9px] font-bold text-slate-500 hover:bg-slate-50"
        >
          <RotateCcw className="h-2.5 w-2.5" />
          重置
        </button>
      )}
    </div>
  );
};
