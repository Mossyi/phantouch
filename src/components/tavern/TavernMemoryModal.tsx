import React, { useEffect, useMemo, useRef } from 'react';
import { Braces, Brain, RotateCcw, Save, Sparkles, Square, Trash2, X } from 'lucide-react';
import { useOverlayBack } from './useOverlayBack';
import {
  createEpisodicChunk,
  rollbackTavernMemorySummary,
  TAVERN_MEMORY_PINNED_MAX_LENGTH,
  TAVERN_MEMORY_SUMMARY_MAX_LENGTH,
  TAVERN_MEMORY_SUMMARY_PRESETS,
  type SummarizedHidePlan,
  type TavernMemoryState,
} from '../../core/tavern/tavernMemory';
import { recallTavernHistory } from '../../core/tavern/tavernBranchMemory';
import type { TavernGenerationConfig } from '../../core/tavern/tavernGeneration';
import { TAVERN_MEMORY_SUMMARY_STYLES } from '../../core/tavern/tavernMemorySummaryStyles';

export interface TavernMemoryModalProps {
  open: boolean;
  onClose: () => void;
  activeCardName: string;
  messages: ReadonlyArray<Parameters<typeof recallTavernHistory>[0][number] & { hiddenFromAi?: boolean }>;
  chatVariablesCount: number;
  onOpenVariables: () => void;
  memoryDraft: TavernMemoryState;
  setMemoryDraft: React.Dispatch<React.SetStateAction<TavernMemoryState>>;
  persistMemory: (next: TavernMemoryState) => TavernMemoryState | null;
  generationConfig: TavernGenerationConfig;
  globalGenerationConfig: TavernGenerationConfig;
  contextEstimateStats: {
    includedMessages: number;
    droppedMessages: number;
    estimatedInputTokens: number;
    promptTokens: number;
    historyTokens: number;
  };
  memorySummaryLoading: boolean;
  onAbortSummary: () => void;
  onRunMemorySummary: (saved: TavernMemoryState) => void;
  memorySummaryError: string | null;
  setMemorySummaryError: (err: string | null) => void;
  summarizedHidePlan: SummarizedHidePlan;
  hiddenFloorCount: number;
  onHideSummarizedFloors: () => void;
  onRestoreHiddenFloors: () => void;
  onAdoptUnplacedSummary: () => void;
  onNotice: (message: string) => void;
}

export const TavernMemoryModal: React.FC<TavernMemoryModalProps> = ({
  open,
  onClose,
  activeCardName,
  messages,
  chatVariablesCount,
  onOpenVariables,
  memoryDraft,
  setMemoryDraft,
  persistMemory,
  generationConfig,
  globalGenerationConfig,
  contextEstimateStats,
  memorySummaryLoading,
  onAbortSummary,
  onRunMemorySummary,
  memorySummaryError,
  setMemorySummaryError,
  summarizedHidePlan,
  hiddenFloorCount,
  onHideSummarizedFloors,
  onRestoreHiddenFloors,
  onAdoptUnplacedSummary,
  onNotice,
}) => {
  const initialDraftSnapshotRef = useRef<string>('');
  const wasOpenRef = useRef(false);
  const prevSummaryLoadingRef = useRef(memorySummaryLoading);
  const pendingAdoptRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      initialDraftSnapshotRef.current = JSON.stringify(memoryDraft);
      pendingAdoptRef.current = false;
    }
    wasOpenRef.current = open;
  }, [open, memoryDraft]);

  // Wave 58: AI 摘要完成落盘或未归属旧摘要接入当前分支后，同步刷新脏检查基准快照，避免关闭时误报未保存
  useEffect(() => {
    if (open && prevSummaryLoadingRef.current && !memorySummaryLoading && !memorySummaryError) {
      initialDraftSnapshotRef.current = JSON.stringify(memoryDraft);
    }
    prevSummaryLoadingRef.current = memorySummaryLoading;
  }, [open, memorySummaryLoading, memorySummaryError, memoryDraft]);

  useEffect(() => {
    if (open && pendingAdoptRef.current && !memoryDraft.unplacedSummary) {
      pendingAdoptRef.current = false;
      initialDraftSnapshotRef.current = JSON.stringify(memoryDraft);
    }
  }, [open, memoryDraft]);

  const persistAndSyncBaseline = (next: TavernMemoryState): TavernMemoryState | null => {
    const saved = persistMemory(next);
    if (saved) {
      initialDraftSnapshotRef.current = JSON.stringify(saved);
    }
    return saved;
  };

  const recallPreview = useMemo(() => {
    if (!open) return { hits: [] as ReturnType<typeof recallTavernHistory>['hits'] };
    const visibleMessages = messages.filter((message) => !message.hiddenFromAi);
    const latestUser = [...visibleMessages].reverse().find((message) => message.role === 'user')?.content || '';
    return recallTavernHistory(visibleMessages, latestUser, {
      enabled: memoryDraft.recallEnabled !== false,
      blockedMessageIds: memoryDraft.blockedMessageIds,
      excludeMessageIds: visibleMessages.slice(-8).map((message) => message.id),
    });
  }, [open, messages, memoryDraft.recallEnabled, memoryDraft.blockedMessageIds]);

  const isMemoryDirty = open && initialDraftSnapshotRef.current !== '' && JSON.stringify(memoryDraft) !== initialDraftSnapshotRef.current;

  const handleCloseWithGuard = () => {
    if (isMemoryDirty && typeof window !== 'undefined' && !window.confirm('长期记忆有未保存的编辑内容，确定放弃并关闭吗？')) {
      return;
    }
    onClose();
  };

  useOverlayBack(handleCloseWithGuard, open);

  if (!open) return null;

  const hasCardContextOverride = memoryDraft.contextWindowTokens !== undefined || memoryDraft.historyMessages !== undefined;
  const globalTokensLabel = globalGenerationConfig.contextWindowTokens >= 1048576
    ? `${(globalGenerationConfig.contextWindowTokens / 1048576).toFixed(0)}M`
    : `${(globalGenerationConfig.contextWindowTokens / 1024).toFixed(0)}K`;
  const effectiveTokensLabel = generationConfig.contextWindowTokens >= 1048576
    ? `${(generationConfig.contextWindowTokens / 1048576).toFixed(0)}M`
    : `${(generationConfig.contextWindowTokens / 1024).toFixed(0)}K`;
  const commitCardContext = (
    patch: Pick<TavernMemoryState, 'contextWindowTokens' | 'historyMessages'>,
    notice?: string,
  ) => {
    const nextDraft: TavernMemoryState = {
      ...memoryDraft,
      contextWindowTokens: patch.contextWindowTokens,
      historyMessages: patch.historyMessages,
    };
    const saved = persistMemory(nextDraft);
    if (saved) {
      initialDraftSnapshotRef.current = JSON.stringify(saved);
    } else {
      setMemoryDraft(nextDraft);
    }
    if (notice) onNotice(notice);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
      onClick={handleCloseWithGuard}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] supports-[height:100dvh]:max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-pink-200/90 bg-white/[0.98] backdrop-blur-xl shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-pink-100 px-4 py-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
              <Brain className="h-4 w-4 text-pink-500" />
              长期记忆与上下文
              {isMemoryDirty && (
                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[8.5px] font-black text-amber-800">
                  未保存
                </span>
              )}
            </h3>
            <p className="mt-1 text-[9px] text-slate-500">固定事实跨分支保留。剧情摘要和原文召回只属于当前这条对话。</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenVariables}
              className="flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1.5 text-[10px] font-black text-violet-700 hover:bg-violet-100"
            >
              <Braces className="h-3 w-3 shrink-0" />
              变量 ({chatVariablesCount})
            </button>
            <button onClick={handleCloseWithGuard} aria-label="关闭长期记忆" className="shrink-0 rounded-lg border border-pink-100 bg-white p-1.5 text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" data-allow-scroll="true">
          <div className="rounded-2xl border border-pink-100 bg-white/90 p-3 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black text-slate-800 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-pink-500" />
                实时上下文容量（按角色独立）
              </span>
              <div className="flex items-center gap-1.5">
                <span className={`font-mono text-[9px] font-bold px-2 py-0.5 rounded-md border ${hasCardContextOverride ? 'text-pink-600 bg-pink-50 border-pink-200' : 'text-slate-600 bg-slate-50 border-slate-200'}`}>
                  {hasCardContextOverride ? '本角色专属' : '跟随全局'} · {effectiveTokensLabel}
                </span>
                {hasCardContextOverride && (
                  <button
                    type="button"
                    onClick={() => commitCardContext(
                      { contextWindowTokens: undefined, historyMessages: undefined },
                      `已恢复「${activeCardName}」跟随全局上下文（${globalTokensLabel} / ${globalGenerationConfig.historyMessages} 条）`,
                    )}
                    className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-slate-600 hover:border-pink-200 hover:text-pink-600 active:scale-95"
                  >
                    恢复跟随全局
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-pink-100 bg-pink-50/40 p-2 text-center">
                <span className="block text-sm font-black text-pink-600">{contextEstimateStats.includedMessages}</span>
                <span className="mt-0.5 block text-[8px] text-slate-500">纳入上下文</span>
              </div>
              <div className="rounded-xl border border-pink-100 bg-pink-50/40 p-2 text-center">
                <span className="block text-sm font-black text-amber-600">{contextEstimateStats.droppedMessages}</span>
                <span className="mt-0.5 block text-[8px] text-slate-500">超出窗口</span>
              </div>
              <div className="rounded-xl border border-pink-100 bg-pink-50/40 p-2 text-center">
                <span className="block text-sm font-black text-emerald-600">~{contextEstimateStats.estimatedInputTokens.toLocaleString()}</span>
                <span className="mt-0.5 block text-[8px] text-slate-500">预估已用 Token</span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[8px] text-slate-400">
                <span>已用 {((contextEstimateStats.estimatedInputTokens / Math.max(1, generationConfig.contextWindowTokens)) * 100).toFixed(1)}%</span>
                <span>设定/世界书: {contextEstimateStats.promptTokens} · 历史对话: {contextEstimateStats.historyTokens}</span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-pink-400 to-rose-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(2, (contextEstimateStats.estimatedInputTokens / Math.max(1, generationConfig.contextWindowTokens)) * 100))}%` }}
                />
              </div>
            </div>

            <div className="pt-1 border-t border-pink-50 space-y-2">
              <div className="text-[9px] font-bold text-slate-700 flex items-center justify-between gap-2">
                <span>仅对「{activeCardName}」生效的上下文上限</span>
                <span className="text-[8px] text-slate-400 shrink-0">全局默认 {globalTokensLabel}</span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {[
                  { label: '32K', value: 32768, messages: 200 },
                  { label: '64K', value: 65536, messages: 300 },
                  { label: '128K', value: 131072, messages: 400 },
                  { label: '256K', value: 262144, messages: 600 },
                  { label: '512K', value: 524288, messages: 800 },
                  { label: '1M', value: 1048576, messages: 1200 },
                ].map((preset) => {
                  const isCurrent = generationConfig.contextWindowTokens === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => commitCardContext(
                        { contextWindowTokens: preset.value, historyMessages: preset.messages },
                        `「${activeCardName}」上下文已单独设为 ${preset.label} Tokens（${preset.messages} 条历史），不影响其他角色`,
                      )}
                      className={`py-1.5 text-[9px] font-black rounded-xl border transition active:scale-95 ${isCurrent ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white border-pink-500 shadow-xs' : 'bg-white text-slate-600 border-pink-100 hover:border-pink-300 hover:bg-pink-50/30'}`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <label className="block text-[9px] text-slate-600 pt-0.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">本角色最大携带历史条数</span>
                  <span className="font-mono text-[9px] font-bold text-pink-600">
                    {generationConfig.historyMessages} 条{memoryDraft.historyMessages === undefined ? `（全局默认）` : '（本角色专属）'}
                  </span>
                </div>
                <input
                  aria-label="本角色最大携带历史消息条数"
                  type="range"
                  min={20}
                  max={2000}
                  step={20}
                  value={generationConfig.historyMessages}
                  onChange={(event) => setMemoryDraft({
                    ...memoryDraft,
                    historyMessages: Number(event.target.value),
                  })}
                  onPointerUp={(event) => commitCardContext({
                    contextWindowTokens: memoryDraft.contextWindowTokens,
                    historyMessages: Number((event.currentTarget as HTMLInputElement).value),
                  })}
                  onKeyUp={(event) => commitCardContext({
                    contextWindowTokens: memoryDraft.contextWindowTokens,
                    historyMessages: Number((event.currentTarget as HTMLInputElement).value),
                  })}
                  className="mt-1 w-full accent-pink-500"
                />
              </label>
              <p className="text-[8px] text-slate-400 leading-relaxed">当前上下文已容纳最近 {contextEstimateStats.includedMessages} 条消息。此处修改仅作用于当前角色，其他角色仍各自独立或跟随全局默认；超出窗口的更早剧情由下方长期记忆与剧情摘要自动承接。</p>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-2xl border border-pink-100 bg-white/90 p-3 text-[10px] font-bold text-slate-800">
            向角色 Prompt 注入长期记忆
            <input type="checkbox" checked={memoryDraft.enabled} onChange={(event) => setMemoryDraft({ ...memoryDraft, enabled: event.target.checked })} className="h-4 w-4 accent-pink-500" />
          </label>

          <div>
            <div className="mb-1 flex items-center justify-between"><label htmlFor="tavern-pinned-memory" className="text-[10px] font-black text-slate-800">固定事实</label><span className="text-[8px] text-slate-400">{memoryDraft.pinnedMemory.length}/{TAVERN_MEMORY_PINNED_MAX_LENGTH}</span></div>
            <textarea id="tavern-pinned-memory" aria-label="长期记忆固定事实" value={memoryDraft.pinnedMemory} onChange={(event) => setMemoryDraft({ ...memoryDraft, pinnedMemory: event.target.value.slice(0, TAVERN_MEMORY_PINNED_MAX_LENGTH) })} rows={4} placeholder="例如：玩家希望被怎样称呼、稳定关系、长期约定、不可遗忘的偏好……" className="w-full resize-y rounded-2xl border border-pink-100 bg-slate-50/60 p-3 text-[10px] leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white" />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between"><label htmlFor="tavern-memory-summary" className="text-[10px] font-black text-slate-800">剧情摘要</label><span className="text-[8px] text-slate-400">{memoryDraft.summary.length}/{TAVERN_MEMORY_SUMMARY_MAX_LENGTH}</span></div>
            <textarea id="tavern-memory-summary" aria-label="长期记忆剧情摘要" value={memoryDraft.summary} onChange={(event) => setMemoryDraft({ ...memoryDraft, summary: event.target.value.slice(0, TAVERN_MEMORY_SUMMARY_MAX_LENGTH), summaryValid: undefined, summaryFingerprint: undefined, summarizedThroughMessageId: undefined })} rows={7} placeholder="可手动填写，或使用下方当前模型总结新增剧情。只描述当前分支。" className="w-full resize-y rounded-2xl border border-pink-100 bg-slate-50/60 p-3 text-[10px] leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white" />
            {memoryDraft.summaryValid === false && <p className="mt-1 text-[9px] leading-relaxed text-amber-700">这条摘要对应的原文已经改过或被回档拿掉，所以不会再注入。改完保存后，会当成你手写的当前分支摘要。</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {memorySummaryLoading ? <button type="button" onClick={onAbortSummary} className="flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[9px] font-bold text-rose-700"><Square className="h-3 w-3 fill-current" />停止总结</button> : <button type="button" onClick={() => { const saved = persistAndSyncBaseline(memoryDraft); if (saved) onRunMemorySummary(saved); }} className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-2 text-[9px] font-black text-white shadow-sm active:scale-95"><Sparkles className="h-3 w-3" />AI 更新摘要</button>}
              <button type="button" onClick={() => { const next = rollbackTavernMemorySummary(memoryDraft); if (next.summary === memoryDraft.summary) setMemorySummaryError('没有可回滚的上一版摘要。'); else persistAndSyncBaseline(next); }} className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[9px] font-bold text-slate-600 hover:bg-slate-50"><RotateCcw className="h-3 w-3" />回滚上一版</button>
              <button
                type="button"
                onClick={() => {
                  if (memoryDraft.summary.trim() && typeof window !== 'undefined' && !window.confirm('确定清空当前分支剧情摘要吗？清空后仍可通过「回滚上一版」恢复。')) {
                    return;
                  }
                  setMemoryDraft({
                    ...memoryDraft,
                    previousSummary: memoryDraft.summary.trim() ? memoryDraft.summary : memoryDraft.previousSummary,
                    summary: '',
                    summarizedThroughMessageId: undefined,
                    updatedAt: undefined,
                  });
                }}
                className="flex items-center gap-1 rounded-xl border border-rose-100 bg-rose-50/80 px-3 py-2 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
              >
                <Trash2 className="h-3 w-3" />清空摘要
              </button>
              <button
                type="button"
                disabled={!memoryDraft.summary.trim()}
                onClick={() => {
                  const chunks = memoryDraft.episodicChunks || [];
                  const chunk = createEpisodicChunk(memoryDraft.summary, `第 ${chunks.length + 1} 卷`, `${messages.length} 条记录`);
                  if (!chunk) return;
                  const next = { ...memoryDraft, episodicChunks: [...chunks, chunk] };
                  if (persistAndSyncBaseline(next)) {
                    onNotice(`已将当前摘要封存为「${chunk.chapterTitle}」`);
                  }
                }}
                className="flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-[9px] font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-40"
              >
                封存为章节分卷
              </button>
              {summarizedHidePlan.eligibleIds.length > 0 && (
                <button
                  type="button"
                  onClick={onHideSummarizedFloors}
                  className="flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[9px] font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  🧹 隐藏已总结旧楼（{summarizedHidePlan.eligibleIds.length} 楼 · 省~{summarizedHidePlan.estimatedSavedTokens} tok）
                </button>
              )}
              {hiddenFloorCount > 0 && (
                <button
                  type="button"
                  onClick={onRestoreHiddenFloors}
                  className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[9px] font-bold text-slate-600 hover:bg-slate-50"
                >
                  👁️ 恢复隐藏楼层 ({hiddenFloorCount})
                </button>
              )}
            </div>
            {memoryDraft.updatedAt && <p className="mt-1.5 text-[8px] text-slate-400">最近更新：{new Date(memoryDraft.updatedAt).toLocaleString('zh-CN')}</p>}
            <div className="mt-3 rounded-2xl border border-pink-100 bg-pink-50/30 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9.5px] font-black text-slate-700">自定义总结指令（ST 1.19 extensions/memory）</span>
                {memoryDraft.customSummaryPrompt && (
                  <button
                    type="button"
                    onClick={() => setMemoryDraft({ ...memoryDraft, customSummaryPrompt: undefined })}
                    className="text-[8.5px] font-bold text-rose-500 hover:underline"
                  >
                    恢复默认
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {TAVERN_MEMORY_SUMMARY_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    title={st.hint}
                    onClick={() => setMemoryDraft({ ...memoryDraft, customSummaryPrompt: st.instruction })}
                    className="rounded-full border border-violet-200 bg-violet-50/80 px-2 py-0.5 text-[8.5px] font-bold text-violet-800 hover:bg-violet-100"
                  >
                    {st.badge} {st.label}
                  </button>
                ))}
                {TAVERN_MEMORY_SUMMARY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setMemoryDraft({ ...memoryDraft, customSummaryPrompt: preset.prompt })}
                    className="rounded-full border border-pink-200 bg-white px-2 py-0.5 text-[8.5px] font-bold text-pink-700 hover:bg-pink-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={memoryDraft.customSummaryPrompt || ''}
                onChange={(event) => setMemoryDraft({ ...memoryDraft, customSummaryPrompt: event.target.value.slice(0, 1_500) || undefined })}
                placeholder="留空则使用内置 5 维度剧情总结模板；也可点击上方预设或手写总结偏好..."
                className="w-full resize-y rounded-xl border border-pink-100 bg-white p-2 text-[9.5px] leading-relaxed text-slate-700 outline-none focus:border-pink-300"
              />
            </div>
          </div>

          {(memoryDraft.episodicChunks?.length || 0) > 0 && (
            <div className="rounded-2xl border border-violet-100 bg-violet-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black text-violet-900">章节分卷记忆（HypaMemory · {memoryDraft.episodicChunks!.length} 卷）</span>
                <span className="text-[8px] text-violet-600">按话题动态召回，钉选卷常驻</span>
              </div>
              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {memoryDraft.episodicChunks!.map((ep) => (
                  <div key={ep.id} className="rounded-xl border border-violet-100 bg-white p-2 text-[9px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-violet-800">{ep.chapterTitle}{ep.rangeLabel ? ` · ${ep.rangeLabel}` : ''}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = {
                              ...memoryDraft,
                              episodicChunks: (memoryDraft.episodicChunks || []).map((c) => (c.id === ep.id ? { ...c, pinned: !c.pinned } : c)),
                            };
                            persistAndSyncBaseline(next);
                          }}
                          className={`rounded px-1.5 py-0.5 font-bold ${ep.pinned ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'}`}
                        >
                          {ep.pinned ? '已钉选' : '钉选'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof window !== 'undefined' && !window.confirm(`确定删除章节分卷「${ep.chapterTitle}」吗？此操作无法撤销。`)) {
                              return;
                            }
                            const next = {
                              ...memoryDraft,
                              episodicChunks: (memoryDraft.episodicChunks || []).filter((c) => c.id !== ep.id),
                            };
                            persistAndSyncBaseline(next);
                          }}
                          className="text-rose-500 hover:underline"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 text-slate-600 line-clamp-2">{ep.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-pink-100 bg-white/90 p-3 space-y-2">
            <label className="flex items-center justify-between text-[10px] font-bold text-slate-800">自动更新摘要<input type="checkbox" checked={memoryDraft.autoSummarize} onChange={(event) => setMemoryDraft({ ...memoryDraft, autoSummarize: event.target.checked })} className="h-4 w-4 accent-pink-500" /></label>
            <p className="text-[8px] leading-relaxed text-slate-500">开启后会产生额外模型请求；不会播放 TTS，也不会触发硬件。</p>
            <label className="block text-[9px] text-slate-600">每 {memoryDraft.autoEveryMessages} 条新角色回复更新<input aria-label="自动总结消息间隔" type="range" min="6" max="40" step="2" value={memoryDraft.autoEveryMessages} onChange={(event) => setMemoryDraft({ ...memoryDraft, autoEveryMessages: Number(event.target.value) })} className="mt-1 w-full accent-pink-500" /></label>
            <label className="block text-[9px] text-slate-600">
              按字数阈值强制总结（ST promptForceWords：{memoryDraft.promptForceWords ? `${memoryDraft.promptForceWords} 字` : '关闭'}）
              <input aria-label="按字数阈值自动总结" type="range" min="0" max="12000" step="500" value={memoryDraft.promptForceWords || 0} onChange={(event) => setMemoryDraft({ ...memoryDraft, promptForceWords: Number(event.target.value) || undefined })} className="mt-1 w-full accent-pink-500" />
            </label>
            <div className="grid grid-cols-1 gap-1.5 border-t border-pink-100/80 pt-2">
              <label className="flex items-center justify-between text-[9.5px] font-bold text-slate-700">
                <span>🔒 锁定摘要（防自动总结覆盖手写笔记）</span>
                <input type="checkbox" checked={memoryDraft.memoryFrozen === true} onChange={(event) => setMemoryDraft({ ...memoryDraft, memoryFrozen: event.target.checked })} className="h-3.5 w-3.5 accent-pink-500" />
              </label>
              <label className="flex items-center justify-between text-[9.5px] font-bold text-slate-700">
                <span>📚 允许摘要触发世界书关键词（ST scan）</span>
                <input type="checkbox" checked={memoryDraft.scanSummaryForWorldInfo === true} onChange={(event) => setMemoryDraft({ ...memoryDraft, scanSummaryForWorldInfo: event.target.checked })} className="h-3.5 w-3.5 accent-pink-500" />
              </label>
              <label className="flex items-center justify-between text-[9.5px] font-bold text-slate-700">
                <span>🧹 总结时跳过世界书/作者注释（ST SkipWIAN）</span>
                <input type="checkbox" checked={memoryDraft.skipWorldInfoAndNoteInSummary !== false} onChange={(event) => setMemoryDraft({ ...memoryDraft, skipWorldInfoAndNoteInSummary: event.target.checked })} className="h-3.5 w-3.5 accent-pink-500" />
              </label>
              <label className="block space-y-1 text-[9.5px] font-bold text-slate-700 pt-1">
                <span>🏷️ 摘要包装模板（ST template，支持 {'{{summary}}'}）</span>
                <input
                  type="text"
                  maxLength={300}
                  value={memoryDraft.summaryTemplate || ''}
                  onChange={(event) => setMemoryDraft({ ...memoryDraft, summaryTemplate: event.target.value })}
                  placeholder="留空用默认；如 [Summary: {{summary}}] 或 <story_memory>{{summary}}</story_memory>"
                  className="w-full rounded-lg border border-pink-200 bg-white px-2 py-1 font-mono text-[9.5px] font-normal text-slate-700 outline-none focus:border-pink-400"
                />
                <div className="flex flex-wrap gap-1">
                  {(['[Summary: {{summary}}]', '<story_memory>\n{{summary}}\n</story_memory>'] as const).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setMemoryDraft({ ...memoryDraft, summaryTemplate: tpl })}
                      className="rounded-md border border-pink-200 bg-pink-50/70 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-pink-700 hover:bg-pink-100"
                    >
                      {tpl.replace(/\n/g, ' ')}
                    </button>
                  ))}
                </div>
              </label>
              <label className="block text-[9.5px] font-bold text-slate-700">
                📏 摘要独立输出上限（ST overrideResponseLength：{memoryDraft.overrideResponseLength ? `${memoryDraft.overrideResponseLength} tok` : '跟随全局'}）
                <input
                  aria-label="摘要独立输出 Token 上限"
                  type="range"
                  min={0}
                  max={4096}
                  step={128}
                  value={memoryDraft.overrideResponseLength || 0}
                  onChange={(event) => {
                    const v = Number(event.target.value);
                    setMemoryDraft({ ...memoryDraft, overrideResponseLength: v >= 128 ? v : undefined });
                  }}
                  className="mt-1 w-full accent-pink-500"
                />
              </label>
            </div>
          </div>

          {memoryDraft.unplacedSummary && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3">
              <p className="text-[10px] font-black text-amber-900">未归属旧摘要</p>
              <p className="mt-1 text-[9px] leading-relaxed text-amber-800">这是升级前按角色保存的剧情摘要，来源对不上当前分支，所以不会自动混进来。</p>
              <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap text-[9px] text-slate-700" data-allow-scroll="true">{memoryDraft.unplacedSummary}</p>
              <button type="button" onClick={() => { pendingAdoptRef.current = true; onAdoptUnplacedSummary(); }} className="mt-2 rounded-xl bg-amber-500 px-3 py-1.5 text-[9px] font-black text-white">接到当前分支</button>
            </div>
          )}

          <div className="rounded-2xl border border-pink-100 bg-white/90 p-3">
            <label className="flex items-center justify-between text-[10px] font-bold text-slate-800">召回更早的原文<input type="checkbox" checked={memoryDraft.recallEnabled !== false} onChange={(event) => setMemoryDraft({ ...memoryDraft, recallEnabled: event.target.checked })} className="h-4 w-4 accent-pink-500" /></label>
            <p className="mt-1 text-[8px] leading-relaxed text-slate-500">按字词和中文连续片段找当前分支里更早的原话，不是语义理解。没有重叠就不引用，也不会编造出处。最近几条已经在上下文里的消息不会重复引用。</p>
            {recallPreview.hits.length === 0 ? (
              <p className="mt-2 text-[9px] text-slate-400">按当前最后一句，没有可引用的更早原文。</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {recallPreview.hits.map((hit) => (
                  <div key={hit.messageId} className="rounded-xl border border-pink-100 bg-pink-50/40 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[8px] font-bold text-slate-500">{hit.role === 'user' ? '玩家' : '角色'} · {hit.messageId}</span>
                      <button type="button" onClick={() => setMemoryDraft({ ...memoryDraft, blockedMessageIds: [...new Set([...(memoryDraft.blockedMessageIds || []), hit.messageId])] })} className="text-[8px] font-bold text-rose-600">屏蔽</button>
                    </div>
                    <p className="mt-1 text-[9px] leading-relaxed text-slate-700">{hit.excerpt}</p>
                  </div>
                ))}
              </div>
            )}
            {(memoryDraft.blockedMessageIds?.length || 0) > 0 && (
              <div
                data-testid="memory-blocked-recall-list"
                className="mt-2.5 space-y-1.5 rounded-xl border border-amber-200/80 bg-amber-50/55 p-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9px] font-black text-amber-900">
                    已屏蔽原文（{memoryDraft.blockedMessageIds!.length} 条）
                  </span>
                  <button
                    type="button"
                    data-testid="memory-unblock-all-btn"
                    onClick={() => setMemoryDraft({ ...memoryDraft, blockedMessageIds: [] })}
                    className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[8.5px] font-bold text-amber-800 hover:bg-amber-100"
                  >
                    全部恢复
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {memoryDraft.blockedMessageIds!.map((blockedId) => {
                    const matchedMsg = messages.find((m) => m.id === blockedId);
                    const snippet = matchedMsg?.content
                      ? matchedMsg.content.replace(/\s+/g, ' ').trim().slice(0, 18)
                      : blockedId;
                    return (
                      <span
                        key={blockedId}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white px-2 py-0.5 text-[8.5px] font-semibold text-slate-700"
                        title={matchedMsg?.content?.slice(0, 120) || blockedId}
                      >
                        <span className="max-w-[110px] truncate">{snippet}</span>
                        <button
                          type="button"
                          onClick={() => setMemoryDraft({
                            ...memoryDraft,
                            blockedMessageIds: (memoryDraft.blockedMessageIds || []).filter((id) => id !== blockedId),
                          })}
                          className="font-black text-emerald-700 hover:text-emerald-900"
                          aria-label={`解除屏蔽 ${blockedId}`}
                        >
                          恢复
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-pink-100 bg-white/90 p-3 space-y-2">
            <label className="block text-[10px] font-bold text-slate-800">
              记忆注入位置（ST 1.19 extensions/memory）
              <select
                value={memoryDraft.injectionPosition || 'in_prompt'}
                onChange={(event) => setMemoryDraft({
                  ...memoryDraft,
                  injectionPosition: event.target.value as TavernMemoryState['injectionPosition'],
                })}
                className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/80 px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
              >
                <option value="in_prompt">默认系统提示词槽位（in_prompt）</option>
                <option value="before_prompt">角色设定最前方（before_prompt）</option>
                <option value="in_chat">聊天历史内 @D 深度（in_chat）</option>
              </select>
            </label>
            {memoryDraft.injectionPosition === 'in_chat' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[9.5px] font-bold text-slate-600">
                  注入深度 (@D，0=最末)
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={memoryDraft.injectionDepth ?? 2}
                    onChange={(event) => setMemoryDraft({
                      ...memoryDraft,
                      injectionDepth: Math.max(0, Math.min(20, Math.round(Number(event.target.value) || 0))),
                    })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/80 px-2 py-1 text-[10.5px] font-mono text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                  />
                </label>
                <label className="text-[9.5px] font-bold text-slate-600">
                  注入角色 (Role)
                  <select
                    value={memoryDraft.injectionRole || 'system'}
                    onChange={(event) => setMemoryDraft({
                      ...memoryDraft,
                      injectionRole: event.target.value as TavernMemoryState['injectionRole'],
                    })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/80 px-2 py-1 text-[10.5px] text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                  >
                    <option value="system">System</option>
                    <option value="user">User</option>
                    <option value="assistant">Assistant</option>
                  </select>
                </label>
              </div>
            )}
          </div>
          {memorySummaryError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 text-[9px] leading-relaxed text-rose-700">{memorySummaryError}</div>}
          <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[9px] leading-relaxed text-amber-800">摘要仅保存剧情事实。历史中的硬件描述不会被当作当前动作重放，急停与动作审核仍由 App 安全层决定。</p>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-pink-100 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          <button onClick={handleCloseWithGuard} className="rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition active:scale-95">取消</button>
          <button onClick={() => { const saved = persistMemory(memoryDraft); if (saved) { initialDraftSnapshotRef.current = JSON.stringify(saved); onClose(); onNotice('长期记忆设置已保存'); } }} className="flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 py-2.5 text-xs font-black text-white shadow-sm shadow-pink-500/20 active:scale-95"><Save className="h-4 w-4" />{isMemoryDirty ? '保存记忆 *' : '保存记忆'}</button>
        </div>
      </div>
    </div>
  );
};
