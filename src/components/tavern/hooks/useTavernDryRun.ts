import { useCallback, useState } from 'react';
import { TavernCardParser } from '../../../core/tavern/tavernCardParser';
import { estimateTavernTokenCount, buildTavernMemoryContext, type TavernMemoryState } from '../../../core/tavern/tavernMemory';
import { loadTavernWorldbooks } from '../../../core/tavern/tavernWorldbooks';
import { loadTavernJailbreakConfig, estimateTavernJailbreakReserveTokens } from '../../../core/tavern/tavernJailbreak';
import { buildTavernObjectivesDepthEntry, type TavernObjectivesState } from '../../../core/tavern/tavernObjectives';
import type { TavernCharacterCard } from '../../../core/tavern/tavernTypes';
import type { TavernGenerationConfig } from '../../../core/tavern/tavernGeneration';
import type { TavernDryRunReport } from '../TavernPromptInspectorModal';

export interface RunTavernDryRunParams {
  activeCard: TavernCharacterCard;
  messages: ReadonlyArray<{ role: 'user' | 'assistant' | 'system'; content: string; hiddenFromAi?: boolean }>;
  draftInput: string;
  userName: string;
  memoryState: TavernMemoryState;
  objectivesState: TavernObjectivesState;
  generationConfig: TavernGenerationConfig;
  activeModelId: string;
  chatBoundWorldbookIds?: string[];
  personaBoundWorldbookIds?: string[];
}

export const computeTavernDryRunReport = (params: RunTavernDryRunParams): TavernDryRunReport => {
  const visible = params.messages.filter((m) => !m.hiddenFromAi);
  const scanMessages = params.draftInput.trim()
    ? [...visible, { role: 'user' as const, content: params.draftInput.trim() }]
    : visible;

  const macroCtx = {
    char: params.activeCard.nickname || params.activeCard.name,
    user: params.userName || '旅人',
  };
  const cardText = [
    params.activeCard.description,
    params.activeCard.personality,
    params.activeCard.scenario,
    params.activeCard.systemPromptAddon,
    params.activeCard.postHistoryInstructions,
  ].filter(Boolean).join('\n');
  const cardTokens = estimateTavernTokenCount(cardText);

  const sharedBooks = loadTavernWorldbooks();
  const wbResult = TavernCardParser.resolveCombinedWorldbookInjection(
    params.activeCard,
    sharedBooks,
    scanMessages,
    macroCtx,
    {
      commitTimingState: false,
      chatBoundWorldbookIds: params.chatBoundWorldbookIds,
      personaBoundWorldbookIds: params.personaBoundWorldbookIds,
      contextWindowTokens: params.generationConfig.contextWindowTokens,
      globalTokenCap: params.generationConfig.worldbookGlobalTokenCap,
    },
  );
  const wbCombinedText = [
    wbResult.beforeCharContext,
    wbResult.afterCharContext,
    wbResult.beforeAnContext,
    wbResult.afterAnContext,
    wbResult.beforeEmContext,
    wbResult.afterEmContext,
    ...wbResult.depthEntries.map((d) => d.content),
  ].filter(Boolean).join('\n');
  const worldbookTokens = estimateTavernTokenCount(wbCombinedText);

  const memoryText = buildTavernMemoryContext(params.memoryState, params.draftInput);
  const memoryTokens = estimateTavernTokenCount(memoryText);

  const objectivesEntry = buildTavernObjectivesDepthEntry(params.objectivesState);
  const objectivesTokens = objectivesEntry ? estimateTavernTokenCount(objectivesEntry.content) : 0;

  const jbTokens = estimateTavernJailbreakReserveTokens(loadTavernJailbreakConfig(), params.activeModelId);
  const historySlice = scanMessages.slice(-(params.generationConfig.historyMessages || 30));
  const historyTokens = historySlice.reduce((sum, m) => sum + estimateTavernTokenCount(m.content), 0);

  const segments = [
    { label: '角色卡设定', tokens: cardTokens, colorClass: 'bg-pink-500' },
    { label: '破甲 / 编排预设', tokens: jbTokens, colorClass: 'bg-violet-500' },
    { label: '命中世界书', tokens: worldbookTokens, colorClass: 'bg-emerald-500' },
    { label: '长期记忆', tokens: memoryTokens, colorClass: 'bg-amber-500' },
    { label: '剧情目标', tokens: objectivesTokens, colorClass: 'bg-teal-500' },
    { label: `对话历史 (${historySlice.length} 条)`, tokens: historyTokens, colorClass: 'bg-sky-500' },
  ];
  const totalEstimatedTokens = segments.reduce((sum, s) => sum + s.tokens, 0);

  return {
    contextWindowTokens: params.generationConfig.contextWindowTokens || 32_768,
    totalEstimatedTokens,
    segments,
    hitWorldbooks: wbResult.matches.map((m) => `${m.bookName} · ${m.entry.name || m.entry.keywords[0] || '常驻'}`),
    droppedWorldbooks: wbResult.droppedMatches.map((d) => ({
      name: `${d.bookName} · ${d.entryName}`,
      reason: d.reason,
    })),
    generatedAt: Date.now(),
  };
};

export const useTavernDryRun = () => {
  const [dryRunReport, setDryRunReport] = useState<TavernDryRunReport | null>(null);

  const refreshDryRun = useCallback((params: RunTavernDryRunParams) => {
    setDryRunReport(computeTavernDryRunReport(params));
  }, []);

  return {
    dryRunReport,
    refreshDryRun,
  };
};
