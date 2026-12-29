import { useCallback, useState } from 'react';
import { resolveCombinedWorldbookInjection } from '../../../core/tavern/tavernCardPrompt';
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
  /** Wave 60: 补齐 Dry-Run 中的玩家人设、作者注释、知识库、变量、便签、场景追踪与 personaFilter 匹配数据 */
  personaName?: string;
  personaId?: string;
  personaNames?: string[];
  personaText?: string;
  authorNoteText?: string;
  dataBankText?: string;
  variablesText?: string;
  notepadText?: string;
  sceneTrackerText?: string;
}

export const computeTavernDryRunReport = (params: RunTavernDryRunParams): TavernDryRunReport => {
  const visible = params.messages.filter((m) => !m.hiddenFromAi);
  const scanMessages = params.draftInput.trim()
    ? [...visible, { role: 'user' as const, content: params.draftInput.trim() }]
    : visible;

  const macroCtx = {
    char: params.activeCard.nickname || params.activeCard.name,
    originalChar: params.activeCard.name,
    user: params.userName || '旅人',
    persona: params.personaText || '',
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
  const wbResult = resolveCombinedWorldbookInjection(
    params.activeCard,
    sharedBooks,
    scanMessages,
    macroCtx,
    {
      commitTimingState: false,
      chatBoundWorldbookIds: params.chatBoundWorldbookIds,
      personaBoundWorldbookIds: params.personaBoundWorldbookIds,
      contextWindowTokens: params.generationConfig.contextWindowTokens,
      contextPercent: params.generationConfig.worldbookContextPercent,
      globalTokenCap: params.generationConfig.worldbookGlobalTokenCap,
      minActivations: params.generationConfig.worldbookMinActivations,
      minActivationsDepthMax: params.generationConfig.worldbookMinActivationsDepthMax,
      insertionStrategy: params.generationConfig.worldbookInsertionStrategy,
      maxRecursionSteps: params.generationConfig.worldbookMaxRecursionSteps,
      defaultCaseSensitive: params.generationConfig.worldbookDefaultCaseSensitive,
      defaultMatchWholeWords: params.generationConfig.worldbookDefaultMatchWholeWords,
      defaultRecursiveScan: params.generationConfig.worldbookDefaultRecursiveScan === true,
      defaultUseGroupScoring: params.generationConfig.worldbookDefaultUseGroupScoring === true,
      prioritizeInclusion: params.generationConfig.worldbookPrioritizeInclusion === true,
      wiFormatWrapAll: params.generationConfig.worldbookWiFormatWrapAll === true,
      scanData: {
        personaName: params.personaName || params.userName,
        ...(params.personaId ? { personaId: params.personaId } : {}),
        ...(params.personaNames?.length ? { personaNames: params.personaNames } : {}),
        personaDescription: params.personaText,
      },
    },
  );
  const outletCombinedText = Object.values(wbResult.outletEntries || {}).filter(Boolean).join('\n');
  const wbCombinedText = [
    wbResult.beforeCharContext,
    wbResult.afterCharContext,
    wbResult.beforeAnContext,
    wbResult.afterAnContext,
    wbResult.beforeEmContext,
    wbResult.afterEmContext,
    outletCombinedText,
    ...wbResult.depthEntries.map((d) => d.content),
  ].filter(Boolean).join('\n');
  const worldbookTokens = estimateTavernTokenCount(wbCombinedText);

  const memoryText = buildTavernMemoryContext(params.memoryState, params.draftInput);
  const memoryTokens = estimateTavernTokenCount(memoryText);

  const objectivesEntry = buildTavernObjectivesDepthEntry(params.objectivesState);
  const objectivesTokens = objectivesEntry ? estimateTavernTokenCount(objectivesEntry.content) : 0;

  const personaTokens = params.personaText ? estimateTavernTokenCount(params.personaText) : 0;
  const authorNoteTokens = params.authorNoteText ? estimateTavernTokenCount(params.authorNoteText) : 0;
  const dataBankTokens = params.dataBankText ? estimateTavernTokenCount(params.dataBankText) : 0;
  const extrasTokens = estimateTavernTokenCount(
    [params.variablesText, params.notepadText, params.sceneTrackerText].filter(Boolean).join('\n'),
  );

  const jbTokens = estimateTavernJailbreakReserveTokens(loadTavernJailbreakConfig(), params.activeModelId);
  const historySlice = scanMessages.slice(-(params.generationConfig.historyMessages || 30));
  const historyTokens = historySlice.reduce((sum, m) => sum + estimateTavernTokenCount(m.content), 0);

  const segments = [
    { label: '角色卡设定', tokens: cardTokens, colorClass: 'bg-pink-500' },
    { label: '破甲 / 编排预设', tokens: jbTokens, colorClass: 'bg-violet-500' },
    { label: '命中世界书', tokens: worldbookTokens, colorClass: 'bg-emerald-500' },
    ...(personaTokens > 0 ? [{ label: '玩家人设', tokens: personaTokens, colorClass: 'bg-fuchsia-500' }] : []),
    ...(authorNoteTokens > 0 ? [{ label: '作者注释', tokens: authorNoteTokens, colorClass: 'bg-orange-500' }] : []),
    ...(dataBankTokens > 0 ? [{ label: '知识库 RAG', tokens: dataBankTokens, colorClass: 'bg-cyan-500' }] : []),
    { label: '长期记忆', tokens: memoryTokens, colorClass: 'bg-amber-500' },
    { label: '剧情目标', tokens: objectivesTokens, colorClass: 'bg-teal-500' },
    ...(extrasTokens > 0 ? [{ label: '变量 / 便签 / 状态', tokens: extrasTokens, colorClass: 'bg-indigo-500' }] : []),
    { label: `对话历史 (${historySlice.length} 条)`, tokens: historyTokens, colorClass: 'bg-sky-500' },
  ];
  const totalEstimatedTokens = segments.reduce((sum, s) => sum + s.tokens, 0);
  const hitWorldbookDetails = wbResult.matches.map((m) => ({
    name: `${m.bookName} · ${m.entry.name || m.entry.keywords[0] || '常驻'}`,
    tokens: estimateTavernTokenCount(m.entry.content || ''),
  }));

  return {
    contextWindowTokens: params.generationConfig.contextWindowTokens || 32_768,
    totalEstimatedTokens,
    segments,
    hitWorldbooks: hitWorldbookDetails.map((d) => d.name),
    hitWorldbookDetails,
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
