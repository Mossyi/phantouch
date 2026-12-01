import { useCallback, useState } from 'react';
import {
  applyMemoryBookProposalsToWorldbooks,
  buildMemoryBookExtractionPrompt,
  findCardMemoryBook,
  parseMemoryBookProposals,
  type MemoryBookProposal,
} from '../../../core/tavern/tavernMemoryBooks';
import type { TavernCharacterCard } from '../../../core/tavern/tavernTypes';

export interface UseTavernMemoryBooksParams {
  activeCard: TavernCharacterCard;
  getMessages: () => ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>;
  getUserName: () => string;
  runTextModel: (systemPrompt: string, userPrompt: string, signal: AbortSignal, purpose: string) => Promise<string>;
  onNotice: (msg: string) => void;
}

export const useTavernMemoryBooks = ({
  activeCard,
  getMessages,
  getUserName,
  runTextModel,
  onNotice,
}: UseTavernMemoryBooksParams) => {
  const [showMemoryBookModal, setShowMemoryBookModal] = useState(false);
  const [memoryBookLoading, setMemoryBookLoading] = useState(false);
  const [memoryBookError, setMemoryBookError] = useState<string | null>(null);
  const [memoryBookProposals, setMemoryBookProposals] = useState<MemoryBookProposal[]>([]);

  const existingMemoryBook = findCardMemoryBook(activeCard.id);
  const existingEntryCount = existingMemoryBook?.entries.length ?? 0;

  const generateMemoryBookProposals = useCallback(async () => {
    if (memoryBookLoading) return;
    setMemoryBookLoading(true);
    setMemoryBookError(null);
    const controller = new AbortController();
    try {
      const book = findCardMemoryBook(activeCard.id);
      const { systemPrompt, userPrompt } = buildMemoryBookExtractionPrompt(
        activeCard,
        getMessages(),
        book?.entries || [],
        { userName: getUserName(), maxProposals: 4 },
      );
      const raw = await runTextModel(systemPrompt, userPrompt, controller.signal, 'memory_summary');
      const parsed = parseMemoryBookProposals(raw, book?.entries || []);
      if (parsed.length === 0) {
        setMemoryBookError('近期剧情中暂未提炼出需要长期收录的新设定，或模型返回格式不完整。');
      } else {
        setMemoryBookProposals(parsed);
      }
    } catch (err) {
      setMemoryBookError(err instanceof Error ? err.message : 'AI 记忆书提炼失败');
    } finally {
      setMemoryBookLoading(false);
    }
  }, [activeCard, getMessages, getUserName, memoryBookLoading, runTextModel]);

  const applyMemoryBookProposals = useCallback((selected: MemoryBookProposal[]) => {
    const res = applyMemoryBookProposalsToWorldbooks(activeCard, selected);
    if (!res.saved) {
      setMemoryBookError(res.error || '记忆书未能落盘，已保留待应用条目');
      return;
    }
    setShowMemoryBookModal(false);
    setMemoryBookProposals([]);
    onNotice(`📚 已写入「${res.bookName}」：新增 ${res.addedCount} 条，更新 ${res.updatedCount} 条`);
  }, [activeCard, onNotice]);

  return {
    showMemoryBookModal,
    setShowMemoryBookModal,
    memoryBookLoading,
    memoryBookError,
    memoryBookProposals,
    existingEntryCount,
    generateMemoryBookProposals,
    applyMemoryBookProposals,
  };
};
