import { useCallback, useMemo, useState } from 'react';
import {
  exportTavernChatAsNovel,
  type NovelExportMessage,
} from '../../../core/tavern/tavernNovelExport';
import type { TavernCharacterCard } from '../../../core/tavern/tavernTypes';

export const useTavernBatchSelection = () => {
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);

  const bulkSelectedIdSet = useMemo(() => new Set(bulkSelectedIds), [bulkSelectedIds]);

  const toggleBulkSelect = useCallback((msgId: string) => {
    setBulkSelectedIds((prev) => (
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]
    ));
  }, []);

  const exitBulkSelect = useCallback(() => {
    setBulkSelectMode(false);
    setBulkSelectedIds([]);
  }, []);

  const toggleAllBulkSelect = useCallback((messages: readonly { id: string }[]) => {
    setBulkSelectedIds((prev) => (
      prev.length === messages.length ? [] : messages.map((m) => m.id)
    ));
  }, []);

  /** 选中当前已选第一条与最后一条之间的全部楼层（适合手机端无 Shift 键区间多选） */
  const selectContiguousSpan = useCallback((messages: readonly { id: string }[]): number => {
    if (bulkSelectedIds.length < 2) return 0;
    const selectedSet = new Set(bulkSelectedIds);
    let minIdx = -1;
    let maxIdx = -1;
    for (let i = 0; i < messages.length; i += 1) {
      if (selectedSet.has(messages[i].id)) {
        if (minIdx === -1) minIdx = i;
        maxIdx = i;
      }
    }
    if (minIdx === -1 || maxIdx <= minIdx) return 0;
    const spanIds = messages.slice(minIdx, maxIdx + 1).map((m) => m.id);
    setBulkSelectedIds(spanIds);
    return spanIds.length;
  }, [bulkSelectedIds]);

  const buildCleanNovelExport = useCallback((
    card: Pick<TavernCharacterCard, 'id' | 'name' | 'scenario'>,
    messages: readonly NovelExportMessage[],
    format: 'txt' | 'md',
    options?: {
      userName?: string;
      includeTimestamps?: boolean;
      includeHidden?: boolean;
      useSelectedOnly?: boolean;
      resolveSpeakerName?: (speakerCardId?: string) => string;
    },
  ) => {
    const selectedMessageIds = options?.useSelectedOnly && bulkSelectedIds.length > 0
      ? new Set(bulkSelectedIds)
      : undefined;
    return exportTavernChatAsNovel(card, messages, {
      format,
      userName: options?.userName,
      includeTimestamps: options?.includeTimestamps,
      includeHidden: options?.includeHidden,
      selectedMessageIds,
      resolveSpeakerName: options?.resolveSpeakerName,
    });
  }, [bulkSelectedIds]);

  return {
    bulkSelectMode,
    setBulkSelectMode,
    bulkSelectedIds,
    setBulkSelectedIds,
    bulkSelectedIdSet,
    toggleBulkSelect,
    exitBulkSelect,
    toggleAllBulkSelect,
    selectContiguousSpan,
    buildCleanNovelExport,
  };
};
