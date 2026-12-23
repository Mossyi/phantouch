// Wave 65 (Split 20.5): Lazy Chat Modals Host extracted from TavernChatTab.tsx (~1,900 lines of on-demand modals)
import type { ChatMsg } from './TavernChatTab';
import React, { lazy, Suspense } from 'react';
import { CANONICAL_TAVERN_EMOTION_MAP } from '../../core/tavern/tavernEmotions';
import { LLMClient } from '../../core/ai/llmClient';
import { TAVERN_AUTHOR_NOTE_MAX_LENGTH } from '../../core/tavern/tavernAuthorNote';
import { TAVERN_DEBUG_PROMPT_MAX_LENGTH, analyzeTavernTokenBreakdown, getItemizedPromptSnapshot } from '../../core/tavern/tavernPromptDebug';
import { TavernHardwareDiagPortal } from './TavernQuickReplyBar';
import { activateTavernSwipe, pruneUnpinnedSwipes } from '../../core/tavern/tavernSwipeGallery';
import { adoptUnplacedSummary, archiveBranchSnapshot, forkBranchSession, loadBranchLibraryAsync, projectBranchMemory, replaceActiveBranchMemory, setActiveSessionVariables, startFreshBranchSession } from '../../core/tavern/tavernBranchMemory';
import { appendObjectiveChainSteps, buildObjectiveBreakdownPrompt, parseObjectiveBreakdownResult, saveTavernObjectives } from '../../core/tavern/tavernObjectives';
import { applyChapterCollapseToMessages, buildChapterCollapsePrompt, computeChatPerformanceTelemetry, computeTavernChatStats, formatPerformanceTelemetrySummary } from '../../core/tavern/tavernChatBackups';
import { applyConnectionProfileToConfig, loadTavernConnectionProfiles } from '../../core/tavern/tavernConnectionProfiles';
import { buildTavernCommandPaletteActions, computeTavernGalleryDeletionPlan } from './tavernChatCommandCatalog';
import { buildTavernPlayerPromptContext, getPersonaBoundWorldbookIds, resolveTavernPlayerPromptInjections, setChatLockedPersonaId } from '../../core/tavern/tavernPlayerPresets';
import { buildTavernVariablesContext } from '../../core/tavern/tavernVariables';
import { buildTrackerUpdatePrompt, parseTrackerUpdateJson, saveTavernSceneTracker } from '../../core/tavern/tavernSceneTracker';
import { buildWorldbookRecommendPrompt, clearSingleWorldbookTimedEffect, commitRecommendedWorldbookEntries, loadTavernWorldbooks, loadTavernWorldbooksReadonly, parseWorldbookRecommendedEntries, resetWorldbookTimingState, saveTavernWorldbooks } from '../../core/tavern/tavernWorldbooks';
import { flushTavernPromptInjections, getTavernPromptInjections, setTavernPromptInjection } from '../../core/tavern/tavernSlashRuntimeLite';
import { immersiveBodyText, immersiveHistoryText } from '../../core/tavern/immersiveEnvelope';
import { loadChatWorldbookIds, normalizeAvatar, normalizeSceneWallpaper, saveChatWorldbookIds, tavernMessagesFitStorage } from '../../core/tavern/tavernData';
import { loadTavernBackgrounds, saveTavernBackgrounds, setAutoBackgroundSwitchEnabled } from '../../core/tavern/tavernBackgrounds';
import { loadTavernJailbreakConfig, resolveActiveTavernJailbreakPreset, saveTavernJailbreakConfig } from '../../core/tavern/tavernJailbreak';
import { reorderGroupParticipants, saveTavernGroupChatSettings } from '../../core/tavern/tavernGroupChat';
import { resolveCardEffectiveModelConfig } from '../../core/tavern/tavernCardOverrides';
import { resolveTavernUserMessageEdit } from '../../core/tavern/tavernMessageEditHistory';
import { sanitizeTavernVisibleContent, stripThinkingArtifacts } from '../../core/tavern/tavernTextSanitizer';
import { saveCardThemeOverride } from '../../core/tavern/tavernCardThemes';
import { saveTavernNotepad } from '../../core/tavern/tavernNotepad';
import { saveTavernPersonaOverlay } from '../../core/tavern/tavernPersonaOverlay';
import { unwrapTavernOocMessage } from '../../core/tavern/tavernInputFormat';
import { useAppStore } from '../../store/useAppStore';

const TavernCaptionRefineModal = React.lazy(() =>
  import('./TavernCaptionRefineModal').then((m) => ({ default: m.TavernCaptionRefineModal })),
);
const TavernModelArenaModal = lazy(() =>
  import('./TavernModelArenaModal').then((m) => ({ default: m.TavernModelArenaModal })),
);
const TavernChatTransferModal = lazy(() =>
  import('./TavernChatAuxModals').then((m) => ({ default: m.TavernChatTransferModal })),
);
const TavernV3AssetsModal = lazy(() =>
  import('./TavernV3AssetsModal').then((m) => ({ default: m.TavernV3AssetsModal })),
);
const TavernAuthorNoteModal = lazy(() =>
  import('./TavernAuthorNoteModal').then((m) => ({ default: m.TavernAuthorNoteModal })),
);
const TavernMemoryModal = lazy(() =>
  import('./TavernMemoryModal').then((m) => ({ default: m.TavernMemoryModal })),
);
const TavernGroupChatModal = lazy(() =>
  import('./TavernGroupChatModal').then((m) => ({ default: m.TavernGroupChatModal })),
);
const StExtensionRuntimeHost = lazy(() =>
  import('./StExtensionRuntimeHost').then((m) => ({ default: m.StExtensionRuntimeHost })),
);
const TavernVnStage = lazy(() => import('./TavernVnStage').then((m) => ({ default: m.TavernVnStage })));
const TavernBranchTreeModal = lazy(() => import('./TavernBranchTreeModal').then((m) => ({ default: m.TavernBranchTreeModal })));
const TavernVariablesModal = lazy(() => import('./TavernVariablesModal').then((m) => ({ default: m.TavernVariablesModal })));
const TavernPromptInspectorModal = lazy(() => import('./TavernPromptInspectorModal').then((m) => ({ default: m.TavernPromptInspectorModal })));
const TavernDataMaidModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernDataMaidModal })));
const TavernGalleryModal = lazy(() => import('./TavernVisualToolsModals').then((m) => ({ default: m.TavernGalleryModal })));
const TavernHardwareDiagCard = lazy(() => import('./TavernHardwareDiagCard').then((m) => ({ default: m.TavernHardwareDiagCard })));
const TavernMacroBrowserModal = lazy(() => import('./TavernReferenceModals').then((m) => ({ default: m.TavernMacroBrowserModal })));
const TavernRecentChatsModal = lazy(() => import('./TavernReferenceModals').then((m) => ({ default: m.TavernRecentChatsModal })));
const TavernSlashCommandBrowserModal = lazy(() => import('./TavernReferenceModals').then((m) => ({ default: m.TavernSlashCommandBrowserModal })));
const TavernCreatorNotesModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernCreatorNotesModal })));
const TavernGroupStrategyModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernGroupStrategyModal })));
const TavernGuidedRegenModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernGuidedRegenModal })));
const TavernInjectionsModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernInjectionsModal })));
const TavernInsertMessageModal = lazy(() => import('./TavernChatToolsModals').then((m) => ({ default: m.TavernInsertMessageModal })));
const TavernLogprobsModal = lazy(() => import('./TavernChatToolsModals').then((m) => ({ default: m.TavernLogprobsModal })));
const TavernNotepadModal = lazy(() => import('./TavernChatToolsModals').then((m) => ({ default: m.TavernNotepadModal })));
const TavernStatsAndBackupModal = lazy(() => import('./TavernChatToolsModals').then((m) => ({ default: m.TavernStatsAndBackupModal })));
const TavernSwipeGalleryModal = lazy(() => import('./TavernSwipeGalleryModal'));
const TavernBatchFloorBar = lazy(() => import('./TavernBatchFloorBar'));
const TavernTokenCounterModal = lazy(() => import('./TavernReferenceModals').then((m) => ({ default: m.TavernTokenCounterModal })));
const TavernCardThemeModal = lazy(() => import('./TavernVisualToolsModals').then((m) => ({ default: m.TavernCardThemeModal })));
const TavernImagineModal = lazy(() => import('./TavernVisualToolsModals').then((m) => ({ default: m.TavernImagineModal })));
const TavernWallpaperModal = lazy(() => import('./TavernVisualToolsModals').then((m) => ({ default: m.TavernWallpaperModal })));
const TavernObjectivesModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernObjectivesModal })));
const TavernMemoryBookModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernMemoryBookModal })));
const TavernQuickSamplerDrawer = lazy(() => import('./TavernChatToolsModals').then((m) => ({ default: m.TavernQuickSamplerDrawer })));
const TavernGlobalSearchModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernGlobalSearchModal })));
const TavernSceneTrackerModal = lazy(() => import('./TavernChatToolsModals').then((m) => ({ default: m.TavernSceneTrackerModal })));
const TavernTimelineModal = lazy(() => import('./TavernChatToolsModals').then((m) => ({ default: m.TavernTimelineModal })));
const TavernWorldbookRecommenderModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernWorldbookRecommenderModal })));
const TavernQuickPersonaModal = lazy(() => import('./TavernChatAuxModals').then((m) => ({ default: m.TavernQuickPersonaModal })));
const TavernSlopInspectorModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernSlopInspectorModal })));
const TavernRewriteMessageModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernRewriteMessageModal })));
const TavernNovelReaderModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernNovelReaderModal })));
const TavernChapterCollapseModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernChapterCollapseModal })));
const TavernCharacterBioModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernCharacterBioModal })));
const TavernDiceTrayModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernDiceTrayModal })));
const TavernQuoteCardModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernQuoteCardModal })));
const TavernCharacterStatsModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernCharacterStatsModal })));
const TavernGroupRelationsModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernGroupRelationsModal })));
const TavernPhraseSnippetsModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernPhraseSnippetsModal })));
const TavernCommandPaletteModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernCommandPaletteModal })));
const TavernStoryChoicesModal = lazy(() => import('./TavernStoryToolsModals').then((m) => ({ default: m.TavernStoryChoicesModal })));
const TavernSwipeCompareModal = lazy(() => import('./TavernChatAnalysisModals').then((m) => ({ default: m.TavernSwipeCompareModal })));
const TavernWritingAnalyticsModal = lazy(() => import('./TavernChatAnalysisModals').then((m) => ({ default: m.TavernWritingAnalyticsModal })));
const TavernWorkshopModalGroup = lazy(() => import('./TavernWorkshopModalGroup').then((m) => ({ default: m.TavernWorkshopModalGroup })));
const TavernEditMessageModal = lazy(() => import('./TavernChatInlineModals').then((m) => ({ default: m.TavernEditMessageModal })));
const TavernAssemblyDebugModal = lazy(() => import('./TavernChatInlineModals').then((m) => ({ default: m.TavernAssemblyDebugModal })));
const TavernHotkeyHelpModal = lazy(() => import('./TavernChatInlineModals').then((m) => ({ default: m.TavernHotkeyHelpModal })));
const TavernArchivesModal = lazy(() => import('./TavernChatArchiveModals').then((m) => ({ default: m.TavernArchivesModal })));
const TavernCardExtractionModal = lazy(() => import('./TavernChatArchiveModals').then((m) => ({ default: m.TavernCardExtractionModal })));
const TavernFlashImageModal = lazy(() => import('./TavernChatArchiveModals').then((m) => ({ default: m.TavernFlashImageModal })));
const TavernImagePreviewModal = lazy(() => import('./TavernChatArchiveModals').then((m) => ({ default: m.TavernImagePreviewModal })));
const TavernSlashDialogModal = lazy(() => import('./TavernChatArchiveModals').then((m) => ({ default: m.TavernSlashDialogModal })));
const TavernAssistantContextMenu = lazy(() => import('./TavernChatActionMenus').then((m) => ({ default: m.TavernAssistantContextMenu })));
const TavernJailbreakModal = lazy(() => import('./TavernJailbreakEditor').then((m) => ({ default: m.TavernJailbreakModal })));

export const TavernChatModalsHost: React.FC<{ ctx: Record<string, any> }> = ({ ctx }) => {
  const {
    LazyOverlayBoundary,
    activeArchiveId,
    activeCard,
    activeCardIdRef,
    activeEmotion,
    aiImageGeneratingId,
    applyDebugPromptToNextMessage,
    applyMemoryBookProposals,
    arcBeatsState,
    archiveById,
    archiveImportInputRef,
    archiveRenameDraft,
    archiveRenamingId,
    archiveSearch,
    archives,
    arenaSeedPrompt,
    assistantMessageMenu,
    authorNoteDraft,
    authorNoteState,
    authorNoteTemplatesVersion,
    autoBackups,
    autoBackupsLoadState,
    autoBgSwitch,
    availableCards,
    bookmarks,
    branchCommitBusyRef,
    branchLibraryRef,
    buildDebugPromptPreview,
    buildRichMacroContext,
    bulkSelectMode,
    bulkSelectedIds,
    captionRefineModal,
    captureHistoryWrite,
    cardExtractionPrompt,
    cardHasInitVar,
    cardProfileBindings,
    cardSourceMessageIds,
    cardThemeOverride,
    chapterCollapseControllerRef,
    chapterMarks,
    characterStatsState,
    chatVariables,
    chatWorldbookVersion,
    closeAuthorNoteWithGuard,
    closeChapterCollapseModal,
    closeEditingMessageWithGuard,
    closeJailbreakModal,
    closeSlashDialog,
    clueBoardState,
    collapsingChapter,
    commitActiveConversation,
    commitLibrary,
    compressImageForSession,
    contextEstimateStats,
    continueAssistantMessage,
    continuingMessageId,
    contractsLedgerState,
    copyDebugDiagnostics,
    copyDebugPrompt,
    createCardFromConversation,
    createMessageId,
    debugDiagnostics,
    debugDiagnosticsCopied,
    debugPanel,
    debugPromptCopied,
    debugPromptDraft,
    debugPromptOverride,
    debugTestControllerRef,
    debugTestError,
    debugTestInput,
    debugTestLoading,
    debugTestResult,
    deleteArchive,
    deleteAssistantCandidate,
    deleteMessage,
    downloadSceneCard,
    dryRunReport,
    duplicateArchive,
    editingMessage,
    effectiveChatPreset,
    effectiveSceneWallpaperBlur,
    effectiveSceneWallpaperFit,
    effectiveSceneWallpaperOverlay,
    executeSlashInput,
    exitBulkSelect,
    exportChatLibrary,
    exportCleanNovel,
    exportCurrentAsJsonl,
    exportDebugDiagnostics,
    exportTavernChatAsHtml,
    factionsState,
    filteredArchives,
    flashCountdown,
    forkBranchFromMessage,
    galleryMediaItems,
    generateMemoryBookProposals,
    generationConfig,
    getCardSourceMessages,
    getMessageSpeaker,
    globalGenerationConfig,
    globalStats,
    globalStatsFailed,
    groupChatSettings,
    groupParticipantIds,
    groupParticipants,
    groupRelationsState,
    groupReplyStrategy,
    guidedRegenTarget,
    handleBatchFork,
    handleBulkCopySelected,
    handleBulkDeleteSelected,
    handleBulkHideSelected,
    handleDeleteAutoBackup,
    handleGroupSend,
    handleHideSummarizedFloors,
    handleRerollFromLogprobPrefix,
    handleResetInitVars,
    handleRestoreAutoBackup,
    handleRestoreHiddenFloors,
    handleRunImagine,
    handleSandboxTriggerSlash,
    handleSend,
    handleSpeak,
    handleTavernTextExport,
    handleUndoMessageEdit,
    hiddenFloorCount,
    inWorldMessagesState,
    input,
    insertMessageAtAnchor,
    insertMsgTarget,
    inspectedPromptSnapshot,
    inventoryState,
    isGroupScene,
    isLoading,
    isLoadingRef,
    isTtsSpeaking,
    jailbreakConfig,
    jailbreakModelId,
    lastSentPromptSnapshot,
    llmConfig,
    loadTavernWorkshopRuntimeMod,
    loadingStoryChoices,
    locateMessage,
    locationMapState,
    lockedPersonaId,
    logprobsModalMessageId,
    logprobsModalTokens,
    memoryBookEntryCount,
    memoryBookError,
    memoryBookLoading,
    memoryBookProposals,
    memoryDraft,
    memoryEpochRef,
    memoryState,
    memorySummaryControllerRef,
    memorySummaryError,
    memorySummaryLoading,
    mergeArchiveIntoCurrent,
    messageEditBusy,
    messageEditFailure,
    messages,
    messagesRef,
    milestonesState,
    mutedGroupIds,
    narrativeStyleState,
    nextAuthorNoteWillInject,
    normalizedArchiveSearch,
    notepadState,
    objectivesState,
    onSelectCard,
    openAuthorNoteManager,
    openMemoryManager,
    outputBlueprintState,
    performance,
    persistGroupOptions,
    persistMemory,
    personaOverlayState,
    plotOracleState,
    prevSentPromptSnapshot,
    previewModalImage,
    promptInspectorDiagnostics,
    promptInspectorInitialView,
    psychProfileState,
    quoteCardTarget,
    recentChatsList,
    recordAutoBackupBeforeMutation,
    refreshArchives,
    refreshDebugDiagnostics,
    refreshDryRun,
    refreshRecentChatsList,
    regenerateAssistantMessage,
    regeneratingMessageId,
    renameArchive,
    requestControllerRef,
    restoreArchive,
    rewriteTargetMessage,
    rewritingMessage,
    runMemorySummary,
    runMessageRewriteAsSwipe,
    runPromptDebugTest,
    runTavernTextModel,
    sandboxBranchId,
    sandboxSessionKey,
    saveArchive,
    saveAuthorNote,
    saveMessageCheckpoint,
    sceneBackgrounds,
    sceneTrackerState,
    selectAssistantCandidate,
    selectContiguousSpan,
    setArcBeatsState,
    setArchiveRenameDraft,
    setArchiveRenamingId,
    setArchiveSearch,
    setAssistantMessageMenu,
    setAuthorNoteDraft,
    setAuthorNoteState,
    setAuthorNoteTemplatesVersion,
    setAutoBgSwitch,
    setCaptionRefineModal,
    setCardExtractionPrompt,
    setCardThemeOverride,
    setCardWallpaperOverride,
    setCharacterStatsState,
    setChatWorldbookVersion,
    setClueBoardState,
    setCollapsingChapter,
    setContractsLedgerState,
    setDebugPanel,
    setDebugPromptDraft,
    setDebugTestError,
    setDebugTestInput,
    setDebugTestResult,
    setDirectorStageCue,
    setEditingMessage,
    setFactionsState,
    setGenerationConfigVersion,
    setGroupChatSettings,
    setGroupParticipantIds,
    setGroupRelationsState,
    setGuidedRegenTarget,
    setInWorldMessagesState,
    setInjectionsVersion,
    setInput,
    setInsertMsgTarget,
    setInspectedPromptSnapshot,
    setInventoryState,
    setJailbreakConfig,
    setLoadingStoryChoices,
    setLocationMapState,
    setLockedPersonaId,
    setLogprobsModalMessageId,
    setLogprobsModalTokens,
    setMemoryDraft,
    setMemorySummaryError,
    setMessageEditFailure,
    setMessages,
    setMilestonesState,
    setNarrativeStyleState,
    setNotepadState,
    setObjectivesState,
    setOutputBlueprintState,
    setPendingAutoSwipe,
    setPersonaOverlayState,
    setPlotOracleState,
    setPreviewModalImage,
    setPromptInspectorInitialView,
    setPsychProfileState,
    setQuoteCardTarget,
    setRewriteTargetMessage,
    setSceneBackgrounds,
    setSceneTrackerState,
    setShowArcBeatsModal,
    setShowArchives,
    setShowAssemblyModal,
    setShowBranchTree,
    setShowCardExtractionModal,
    setShowCardThemeModal,
    setShowChapterCollapseModal,
    setShowCharacterBioModal,
    setShowCharacterStatsModal,
    setShowChatTransferModal,
    setShowClueBoardModal,
    setShowCommandPalette,
    setShowContractsLedgerModal,
    setShowCreatorNotesModal,
    setShowDataMaid,
    setShowDiceTrayModal,
    setShowDirectiveBar,
    setShowFactionsModal,
    setShowGalleryModal,
    setShowGlobalSearchModal,
    setShowGroupModal,
    setShowGroupRelationsModal,
    setShowGroupStrategyModal,
    setShowHardwareDiagModal,
    setShowHotkeyHelpModal,
    setShowImagineModal,
    setShowInWorldMessagesModal,
    setShowInjectionsModal,
    setShowInventoryModal,
    setShowLocationMapModal,
    setShowMacroBrowserModal,
    setShowMemoryBookModal,
    setShowMemoryModal,
    setShowMilestonesModal,
    setShowModelArenaModal,
    setShowNarrativeStyleModal,
    setShowNotepadModal,
    setShowNovelReaderModal,
    setShowObjectivesModal,
    setShowOutputBlueprintModal,
    setShowPhraseSnippetsModal,
    setShowPlotOracleModal,
    setShowPromptInspector,
    setShowPsychProfileModal,
    setShowQuickPersonaModal,
    setShowQuickSampler,
    setShowRecentChatsModal,
    setShowSlashBrowserModal,
    setShowSlopInspectorModal,
    setShowSpeechStyleModal,
    setShowStatusEffectsModal,
    setShowStoryChoicesModal,
    setShowTimelineModal,
    setShowTokenCounter,
    setShowTrackerModal,
    setShowV3AssetsModal,
    setShowVariablesModal,
    setShowVnStage,
    setShowWallpaperModal,
    setShowWardrobeModal,
    setShowWordBanModal,
    setShowWorldClockModal,
    setShowWorldbookRecommender,
    setShowWritingAnalyticsModal,
    setSlashDialog,
    setSpeechStyleState,
    setStatsBackupModal,
    setStatusEffectsState,
    setStoryChoices,
    setSwipeCompareMessageId,
    setSwipeGridMessageId,
    setSyncingCharacterStats,
    setSyncingTracker,
    setViewingFlashImage,
    setWardrobeState,
    setWiRecommendLoading,
    setWiRecommendations,
    setWiTimedVersion,
    setWordBanState,
    setWorldClockState,
    showArcBeatsModal,
    showArchives,
    showAssemblyModal,
    showAuthorNoteModal,
    showBranchTree,
    showCardExtractionModal,
    showCardThemeModal,
    showChapterCollapseModal,
    showCharacterBioModal,
    showCharacterStatsModal,
    showChatTransferModal,
    showClueBoardModal,
    showCommandPalette,
    showContractsLedgerModal,
    showCreatorNotesModal,
    showDataMaid,
    showDiceTrayModal,
    showFactionsModal,
    showFeatureNotice,
    showGalleryModal,
    showGlobalSearchModal,
    showGroupModal,
    showGroupRelationsModal,
    showGroupStrategyModal,
    showHardwareDiagModal,
    showHotkeyHelpModal,
    showImagineModal,
    showInWorldMessagesModal,
    showInjectionsModal,
    showInventoryModal,
    showJailbreakModal,
    showLocationMapModal,
    showMacroBrowserModal,
    showMemoryBookModal,
    showMemoryModal,
    showMilestonesModal,
    showModelArenaModal,
    showNarrativeStyleModal,
    showNotepadModal,
    showNovelReaderModal,
    showObjectivesModal,
    showOutputBlueprintModal,
    showPhraseSnippetsModal,
    showPlotOracleModal,
    showPromptInspector,
    showPsychProfileModal,
    showQuickPersonaModal,
    showQuickSampler,
    showRecentChatsModal,
    showSlashBrowserModal,
    showSlopInspectorModal,
    showSpeechStyleModal,
    showStatusEffectsModal,
    showStoryChoicesModal,
    showTimelineModal,
    showTokenCounter,
    showTrackerModal,
    showV3AssetsModal,
    showVariablesModal,
    showVnStage,
    showVnStageRef,
    showWallpaperModal,
    showWardrobeModal,
    showWordBanModal,
    showWorldClockModal,
    showWorldbookRecommender,
    showWritingAnalyticsModal,
    slashDialog,
    speechStyleState,
    statsBackupModal,
    statusEffectsState,
    stopTtsPlayback,
    store,
    storyChoices,
    streamingMeta,
    submitMessageEdit,
    summarizedHidePlan,
    swipeCompareMessageId,
    swipeGridMessageId,
    switchAssistantCandidate,
    syncingCharacterStats,
    syncingTracker,
    tavernFullscreen,
    toggleAllBulkSelect,
    toggleArchivePin,
    toggleBookmark,
    toggleCardSourceMessage,
    toggleHideMessageFromAi,
    togglePinAssistantCandidate,
    togglePinnedTavernChatCard,
    trackAuxController,
    truncateFromMessage,
    updateArchiveTags,
    updateChatVariables,
    updateGroupParticipants,
    validateTavernSlashBrowserScript,
    viewingFlashImage,
    visibleSceneWallpaper,
    vnStreamingReply,
    wardrobeState,
    wiRecommendLoading,
    wiRecommendations,
    wordBanState,
    workshopRuntime,
    worldClockState,
  } = ctx;
  return (
    <>
      {/* 闪照限时查看弹窗 */}
      {viewingFlashImage && (
        <LazyOverlayBoundary>
          <TavernFlashImageModal
            viewingFlashImage={viewingFlashImage}
            flashCountdown={flashCountdown}
            onClose={() => setViewingFlashImage(null)}
            onDownload={(url) => void downloadSceneCard(url)}
          />
        </LazyOverlayBoundary>
      )}

      {showArchives && (
        <LazyOverlayBoundary>
          <TavernArchivesModal
            open={true}
            archives={archives}
            filteredArchives={filteredArchives}
            archiveById={archiveById}
            activeArchiveId={activeArchiveId}
            archiveSearch={archiveSearch}
            normalizedArchiveSearch={normalizedArchiveSearch}
            archiveRenamingId={archiveRenamingId}
            archiveRenameDraft={archiveRenameDraft}
            onChangeSearch={setArchiveSearch}
            onTriggerImport={() => archiveImportInputRef.current?.click()}
            onSaveCurrent={() => saveArchive('save')}
            onExportLibrary={() => void exportChatLibrary(archives, true)}
            onExportJsonl={() => void exportCurrentAsJsonl(messages)}
            onExportHtml={async () => {
              const title = (activeArchiveId ? archives.find((a: any) => a.id === activeArchiveId)?.title : '')
                || `${activeCard.nickname || activeCard.name} 的故事`;
              const html = await exportTavernChatAsHtml({
                title,
                charName: activeCard.nickname || activeCard.name,
                userName: store.getTavernModelConfig().userName || '旅人',
                messages: messages.map((m: any) => ({
                  id: m.id,
                  role: m.role,
                  content: m.role === 'assistant' ? immersiveBodyText(m.content) : m.content,
                  speakerName: m.speakerName,
                  thinking: m.thinking,
                  timestamp: m.timestamp,
                })),
                chapters: Object.fromEntries(chapterMarks.map((c: any) => [c.messageId, c.title])),
              });
              const safeName = title.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 32) || 'tavern-story';
              return handleTavernTextExport(safeName + '.html', html, '导出离线 HTML 电子书', safeName + '.html');
            }}
            onOpenBranchTree={() => setShowBranchTree(true)}
            onStartRename={(archive) => { setArchiveRenamingId(archive.id); setArchiveRenameDraft(archive.title); }}
            onChangeRenameDraft={setArchiveRenameDraft}
            onCommitRename={renameArchive}
            onCancelRename={() => { setArchiveRenamingId(null); setArchiveRenameDraft(''); }}
            onTogglePin={(archive) => void toggleArchivePin(archive)}
            onUpdateTags={(archive, nextTags) => void updateArchiveTags(archive, nextTags)}
            onDuplicate={(archive) => void duplicateArchive(archive)}
            onDelete={deleteArchive}
            onRestore={restoreArchive}
            onMerge={mergeArchiveIntoCurrent}
            onExportSingle={(archive) => void exportChatLibrary([archive], false)}
            onClose={() => setShowArchives(false)}
          />
        </LazyOverlayBoundary>
      )}

      <React.Suspense fallback={null}>
        <StExtensionRuntimeHost
          cardId={activeCard.id}
          sessionKey={sandboxSessionKey}
          isSessionCurrent={() => activeCardIdRef.current === activeCard.id && (branchLibraryRef.current?.activeSessionId || 'main') === sandboxBranchId}
          charName={activeCard.name}
          userName={store.getTavernModelConfig().userName || '旅人'}
          messages={messages}
          variables={chatVariables}
          isGenerating={isLoading || Boolean(regeneratingMessageId) || Boolean(continuingMessageId)}
          onUpdateVariables={updateChatVariables}
          onTriggerSlash={handleSandboxTriggerSlash}
          onNotice={showFeatureNotice}
        />
      </React.Suspense>

      {showBranchTree && (
        <LazyOverlayBoundary>
          <TavernBranchTreeModal
            open={showBranchTree}
            archives={archives}
            activeArchiveId={activeArchiveId}
            onRestore={restoreArchive}
            onClose={() => setShowBranchTree(false)}
          />
        </LazyOverlayBoundary>
      )}

      {showJailbreakModal && (
        <LazyOverlayBoundary>
          <TavernJailbreakModal
            open={showJailbreakModal}
            currentModelId={jailbreakModelId}
            onClose={closeJailbreakModal}
            onSaved={setJailbreakConfig}
            onSamplersSynced={() => setGenerationConfigVersion((v: any) => v + 1)}
          />
        </LazyOverlayBoundary>
      )}
      {showVariablesModal && (
        <LazyOverlayBoundary>
          <TavernVariablesModal
            open={showVariablesModal}
            variables={chatVariables}
            hasInitVar={cardHasInitVar}
            emotionLabel={CANONICAL_TAVERN_EMOTION_MAP[activeEmotion as keyof typeof CANONICAL_TAVERN_EMOTION_MAP]?.label}
            activeObjectives={objectivesState.items.filter((i: any) => i.status === 'active')}
            onResetInitVars={handleResetInitVars}
            onUpdate={updateChatVariables}
            onClose={() => setShowVariablesModal(false)}
          />
        </LazyOverlayBoundary>
      )}

      {showPromptInspector && (
        <LazyOverlayBoundary>
          <TavernPromptInspectorModal
            open={showPromptInspector}
            snapshot={inspectedPromptSnapshot || lastSentPromptSnapshot}
            previousSnapshot={inspectedPromptSnapshot ? null : prevSentPromptSnapshot}
            dryRunReport={dryRunReport}
            macroContext={{
              char: activeCard.nickname || activeCard.name,
              user: store.getTavernModelConfig().userName || '旅人',
              variables: chatVariables,
              model: store.getTavernModelConfig().model,
              lastMessage: messages.length > 0 ? immersiveBodyText(messages[messages.length - 1].content) : '',
            }}
            onRefreshDryRun={() => {
              const liveModelCfg = store.getTavernModelConfig();
              const drySessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
              const dryTags = [...(activeCard.tags || []), ...(activeCard.tag || '').split('/').map((t: any) => t.trim())].filter(Boolean);
              const dryProfile = store.getPlayerProfile();
              const dryPersonaInj = resolveTavernPlayerPromptInjections(dryProfile, activeCard.id, drySessKey, dryTags);
              const dryPersonaWbIds = getPersonaBoundWorldbookIds(dryProfile, activeCard.id, drySessKey, dryTags);
              refreshDryRun({
                activeCard,
                messages,
                draftInput: input,
                userName: liveModelCfg.userName || '旅人',
                memoryState,
                objectivesState,
                generationConfig,
                activeModelId: liveModelCfg.provider === 'system' ? llmConfig.model : liveModelCfg.model,
                chatBoundWorldbookIds: loadChatWorldbookIds(activeCard.id),
                personaBoundWorldbookIds: dryPersonaWbIds,
                personaName: dryPersonaInj.activePresets[0]?.name || liveModelCfg.userName || '旅人',
                personaId: dryPersonaInj.activePresets[0]?.id,
                personaNames: dryPersonaInj.activePresets.map((p) => p.name).filter(Boolean),
                personaText: [dryPersonaInj.inPromptContext, dryPersonaInj.beforeAnContext, dryPersonaInj.afterAnContext, ...(dryPersonaInj.depthEntries || []).map((d) => d.content)].filter(Boolean).join('\n'),
                authorNoteText: authorNoteState.enabled ? authorNoteState.note : '',
                variablesText: buildTavernVariablesContext(chatVariables),
                notepadText: notepadState.content || '',
              });
            }}
            summarizedHideableCount={summarizedHidePlan.eligibleIds.length}
            onHideSummarizedFloors={() => { void handleHideSummarizedFloors(); }}
            initialView={promptInspectorInitialView}
            macroDiagnostics={promptInspectorDiagnostics?.macroDiagnostics}
            cacheAudit={promptInspectorDiagnostics?.cacheAudit}
            wiTimedEffects={promptInspectorDiagnostics?.wiTimedEffects}
            onClearWiTimedEffect={(bookId, entryId) => {
              const wiSessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
              if (clearSingleWorldbookTimedEffect(wiSessKey, bookId, entryId)) {
                setWiTimedVersion((v: any) => v + 1);
                showFeatureNotice('✅ 已提前解除该世界书词条的粘性/冷却状态');
              }
            }}
            onResetAllWiTimedEffects={() => {
              const wiSessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
              resetWorldbookTimingState(wiSessKey);
              setWiTimedVersion((v: any) => v + 1);
              showFeatureNotice('🧹 已重置当前分支全部世界书时序状态');
            }}
            onClose={() => { setShowPromptInspector(false); setInspectedPromptSnapshot(null); setPromptInspectorInitialView(undefined); }}
          />
        </LazyOverlayBoundary>
      )}

      {showAuthorNoteModal && (
        <React.Suspense fallback={null}>
          <TavernAuthorNoteModal
            open={showAuthorNoteModal}
            onClose={closeAuthorNoteWithGuard}
            authorNoteDraft={authorNoteDraft}
            setAuthorNoteDraft={setAuthorNoteDraft}
            nextAuthorNoteWillInject={nextAuthorNoteWillInject}
            authorNoteTemplatesVersion={authorNoteTemplatesVersion}
            setAuthorNoteTemplatesVersion={setAuthorNoteTemplatesVersion}
            onSave={saveAuthorNote}
            onNotice={showFeatureNotice}
          />
        </React.Suspense>
      )}

      {showMemoryModal && (
        <React.Suspense fallback={null}>
          <TavernMemoryModal
            open={showMemoryModal}
            onClose={() => setShowMemoryModal(false)}
            activeCardName={activeCard.name}
            messages={messages}
            chatVariablesCount={Object.keys(chatVariables).length}
            onOpenVariables={() => setShowVariablesModal(true)}
            memoryDraft={memoryDraft}
            setMemoryDraft={setMemoryDraft}
            persistMemory={persistMemory}
            generationConfig={generationConfig}
            globalGenerationConfig={globalGenerationConfig}
            contextEstimateStats={contextEstimateStats}
            memorySummaryLoading={memorySummaryLoading}
            onAbortSummary={() => memorySummaryControllerRef.current?.abort()}
            onRunMemorySummary={(saved) => { void runMemorySummary(messages, saved); }}
            memorySummaryError={memorySummaryError}
            setMemorySummaryError={(err) => setMemorySummaryError(err || '')}
            summarizedHidePlan={summarizedHidePlan}
            hiddenFloorCount={hiddenFloorCount}
            onHideSummarizedFloors={() => { void handleHideSummarizedFloors(); }}
            onRestoreHiddenFloors={() => { void handleRestoreHiddenFloors(); }}
            onAdoptUnplacedSummary={() => {
              if (branchLibraryRef.current) commitLibrary(adoptUnplacedSummary(branchLibraryRef.current));
            }}
            onNotice={showFeatureNotice}
          />
        </React.Suspense>
      )}

      {showGroupModal && (
        <React.Suspense fallback={null}>
          <TavernGroupChatModal
            open={showGroupModal}
            onClose={() => setShowGroupModal(false)}
            activeCard={activeCard}
            availableCards={availableCards}
            groupParticipants={groupParticipants}
            groupParticipantIds={groupParticipantIds}
            mutedGroupIds={mutedGroupIds}
            groupReplyStrategy={groupReplyStrategy}
            cardProfileBindings={cardProfileBindings}
            groupChatSettings={groupChatSettings}
            setGroupChatSettings={setGroupChatSettings}
            updateGroupParticipants={updateGroupParticipants}
            persistGroupOptions={persistGroupOptions}
            onNotice={showFeatureNotice}
          />
        </React.Suspense>
      )}

      {showCardExtractionModal && (
        <LazyOverlayBoundary>
          <TavernCardExtractionModal
            open={true}
            sourceItems={getCardSourceMessages().map((message: any) => ({
              id: message.id,
              role: message.role,
              speakerLabel: message.role === 'user' ? '你' : (getMessageSpeaker(message).name || activeCard.name),
              content: message.content,
            }))}
            selectedIds={cardSourceMessageIds}
            extractionPrompt={cardExtractionPrompt}
            onToggleId={toggleCardSourceMessage}
            onChangePrompt={setCardExtractionPrompt}
            onConfirm={createCardFromConversation}
            onClose={() => setShowCardExtractionModal(false)}
          />
        </LazyOverlayBoundary>
      )}

      {assistantMessageMenu && (
        <LazyOverlayBoundary>
          {(() => {
            const snap = assistantMessageMenu.message.role === 'assistant'
              ? getItemizedPromptSnapshot(activeCard.id, assistantMessageMenu.message.id)
              : null;
            return (
              <TavernAssistantContextMenu
                menu={assistantMessageMenu}
                isBookmarked={bookmarks.some((b: any) => b.id === assistantMessageMenu.message.id)}
                isBusy={Boolean(continuingMessageId) || Boolean(regeneratingMessageId) || isLoading}
                isRegeneratingTarget={regeneratingMessageId === assistantMessageMenu.message.id}
                itemizedSnapshot={snap ? { persisted: snap.persisted } : null}
                onClose={() => setAssistantMessageMenu(null)}
                onEdit={(msg) => setEditingMessage({
                  id: msg.id,
                  content: msg.role === 'user' ? unwrapTavernOocMessage(msg.content, msg.isOOC) : immersiveBodyText(msg.content),
                })}
                onCopyMessage={(msg) => {
                  const textToCopy = msg.role === 'user'
                    ? unwrapTavernOocMessage(msg.content, msg.isOOC)
                    : immersiveBodyText(msg.content);
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(textToCopy)
                      .then(() => showFeatureNotice('已复制消息全文'))
                      .catch(() => showFeatureNotice('复制失败，请手动选中复制'));
                  } else {
                    showFeatureNotice('当前环境不支持自动剪贴板复制');
                  }
                }}
                onToggleBookmark={toggleBookmark}
                onContinue={(msg) => void continueAssistantMessage(msg)}
                onRegenerate={(msg) => void regenerateAssistantMessage(msg)}
                onGuidedRegen={setGuidedRegenTarget}
                onSaveCheckpoint={saveMessageCheckpoint}
                onForkBranch={(msg) => void forkBranchFromMessage(msg)}
                onInspectSnapshot={() => {
                  if (!snap) return;
                  setInspectedPromptSnapshot({
                    sentAt: snap.sentAt,
                    provider: snap.provider,
                    protocol: snap.protocol || snap.provider,
                    model: snap.model,
                    presetName: snap.jailbreakPresetName || '',
                    postProcessing: 'none',
                    prefill: snap.assistantPrefill || '',
                    stopStrings: [],
                    systemPrompt: snap.systemPrompt,
                    messages: snap.messages,
                    actualUsage: snap.actualUsage,
                  });
                  setShowPromptInspector(true);
                }}
                onInspectLogprobs={(msg) => {
                  setLogprobsModalTokens(msg.logprobs || null);
                  setLogprobsModalMessageId(msg.id);
                }}
                onToggleHide={toggleHideMessageFromAi}
                onInsertMessage={(id, position) => setInsertMsgTarget({ messageId: id, position })}
                onDelete={deleteMessage}
                onTruncate={truncateFromMessage}
              />
            );
          })()}
        </LazyOverlayBoundary>
      )}

      {editingMessage && (
        <LazyOverlayBoundary>
          {(() => {
            const targetEditIndex = messages.findIndex((message: any) => message.id === editingMessage.id);
            const targetEditMsg = messages[targetEditIndex];
            const retryLatest = targetEditMsg?.role === 'user' && resolveTavernUserMessageEdit(messages, targetEditIndex) !== 'rewrite';
            return (
              <TavernEditMessageModal
                open={true}
                isAssistant={targetEditMsg?.role === 'assistant'}
                retryLatest={retryLatest}
                pending={messageEditBusy}
                saveError={messageEditFailure}
                content={editingMessage.content}
                editUndoCount={targetEditMsg?.editHistory?.length ?? 0}
                onChangeContent={(next) => { setMessageEditFailure(''); setEditingMessage({ ...editingMessage, content: next }); }}
                onUndoEdit={() => handleUndoMessageEdit(editingMessage.id)}
                onCommit={() => void submitMessageEdit()}
                onClose={closeEditingMessageWithGuard}
              />
            );
          })()}
        </LazyOverlayBoundary>
      )}

      {/* Prompt Assembly 调试工作台 */}
      {/* 全屏大图预览弹窗 */}
      {previewModalImage && (
        <LazyOverlayBoundary>
          <TavernImagePreviewModal imageUrl={previewModalImage} onClose={() => setPreviewModalImage(null)} />
        </LazyOverlayBoundary>
      )}

      {showAssemblyModal && (
        <LazyOverlayBoundary>
          <TavernAssemblyDebugModal
            open={true}
            debugPanel={debugPanel}
            onChangeDebugPanel={setDebugPanel}
            sceneLabel={isGroupScene ? `${groupParticipants.length} 人群聊` : activeCard.name}
            maxPromptLength={TAVERN_DEBUG_PROMPT_MAX_LENGTH}
            debugPromptDraft={debugPromptDraft}
            onChangePromptDraft={setDebugPromptDraft}
            hasDebugPromptOverride={Boolean(debugPromptOverride)}
            debugPromptCopied={debugPromptCopied}
            onRebuildPrompt={() => { setDebugPromptDraft(buildDebugPromptPreview()); setDebugTestResult(''); setDebugTestError(''); }}
            onCopyPrompt={() => void copyDebugPrompt()}
            debugTestLoading={debugTestLoading}
            debugTestInput={debugTestInput}
            onChangeTestInput={setDebugTestInput}
            debugTestError={debugTestError}
            debugTestResult={debugTestResult}
            onStopTest={() => debugTestControllerRef.current?.abort()}
            onRunTest={() => void runPromptDebugTest()}
            debugDiagnostics={debugDiagnostics}
            debugDiagnosticsCopied={debugDiagnosticsCopied}
            onRefreshDiagnostics={refreshDebugDiagnostics}
            onCopyDiagnostics={() => void copyDebugDiagnostics()}
            onExportDiagnostics={() => void exportDebugDiagnostics()}
            onApplyPromptOverride={applyDebugPromptToNextMessage}
            onClose={() => setShowAssemblyModal(false)}
          />
        </LazyOverlayBoundary>
      )}

      {bulkSelectMode && (
        <div className={`fixed left-1/2 z-[80] w-[94%] max-w-lg -translate-x-1/2 ${tavernFullscreen ? 'bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))]' : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))]'}`}>
          <LazyOverlayBoundary>
            <TavernBatchFloorBar
              selectedCount={bulkSelectedIds.length}
              totalCount={messages.length}
              onExpandRange={() => {
                const count = selectContiguousSpan(messages);
                if (count > 0) showFeatureNotice(`已连选区间内共 ${count} 层楼`);
              }}
              onSelectAll={() => toggleAllBulkSelect(messages)}
              onClearSelection={() => toggleAllBulkSelect(messages)}
              onBatchHide={() => handleBulkHideSelected(true)}
              onBatchUnhide={() => handleBulkHideSelected(false)}
              onBatchCopy={() => void handleBulkCopySelected()}
              onBatchExport={(fmt) => void exportCleanNovel(fmt, true)}
              onBatchBranch={() => void handleBatchFork()}
              onBatchDelete={handleBulkDeleteSelected}
              onExit={exitBulkSelect}
            />
          </LazyOverlayBoundary>
        </div>
      )}

      <LazyOverlayBoundary>
      {(() => {
        const swipeTargetIdx = swipeGridMessageId ? messages.findIndex((m: any) => m.id === swipeGridMessageId) : -1;
        const swipeTarget = swipeTargetIdx >= 0 ? messages[swipeTargetIdx] : null;
        if (!swipeTarget || !swipeTarget.candidateReplies || swipeTarget.candidateReplies.length < 2) return null;
        return (
          <TavernSwipeGalleryModal
            open={true}
            message={swipeTarget}
            floorNumber={swipeTargetIdx + 1}
            charName={swipeTarget.speakerName || activeCard.nickname || activeCard.name}
            onClose={() => setSwipeGridMessageId(null)}
            onSelectSwipe={(msgId, idx) => selectAssistantCandidate(msgId, idx)}
            onBranchFromSwipe={(msgId, idx) => {
              void (async () => {
                const owner = captureHistoryWrite();
                if (!owner) return;
                const curList = owner.history;
                const msgPos = curList.findIndex((message: any) => message.id === msgId);
                if (msgPos < 0) return;
                const targetMsg = curList[msgPos];
                if (typeof targetMsg.candidateReplies?.[idx] !== 'string') return;
                const branchedMsgs = [...curList.slice(0, msgPos), activateTavernSwipe(targetMsg, idx)];
                const title = '分支 · #' + (msgPos + 1) + ' 候选 #' + (idx + 1);
                const library = forkBranchSession(owner.library, branchedMsgs);
                const saved = await store.saveChatArchiveAsync(activeCard.id, branchedMsgs, 'branch', title, {
                  parentArchiveId: activeArchiveId || undefined,
                  sourceMessageId: msgId,
                  branchMemory: archiveBranchSnapshot(library, branchedMsgs),
                }, { preserveExisting: true, preserveFullMessages: true });
                if (!owner.stillCurrent()) return;
                if (!saved) { showFeatureNotice('候选支线未能完整保存，当前对话未改动'); return; }
                void refreshArchives();
                showFeatureNotice('🌿 已保存候选支线「' + title + '」（可在档案库切换）');
              })();
            }}
            onTogglePinSwipe={(msgId, idx) => togglePinAssistantCandidate(msgId, idx)}
            onDeleteSwipe={(msgId, idx) => { void deleteAssistantCandidate(msgId, idx, true); }}
            onPruneUnpinned={(msgId) => {
              void (async () => {
                const history = messagesRef.current;
                const cardId = activeCard.id;
                const library = branchLibraryRef.current;
                const epoch = memoryEpochRef.current;
                if (!library || requestControllerRef.current || isLoadingRef.current || branchCommitBusyRef.current) return;
                const stillCurrent = () => activeCardIdRef.current === cardId && branchLibraryRef.current === library
                  && messagesRef.current === history && memoryEpochRef.current === epoch && !requestControllerRef.current && !isLoadingRef.current;
                const res = pruneUnpinnedSwipes(history, msgId);
                if (res.removedCount === 0) {
                  showFeatureNotice('没有可清理的未置顶候选');
                  return;
                }
                const backedUp = await recordAutoBackupBeforeMutation('清理未置顶候选前备份', history);
                if (!stillCurrent()) return;
                if (!backedUp) { showFeatureNotice('防误删快照未能保存，未清理候选'); return; }
                if (!await commitActiveConversation(library, res.nextMessages, stillCurrent)) {
                  showFeatureNotice('清理未能保存，候选保持不变');
                  return;
                }
                if (res.keptCount < 2) setSwipeGridMessageId(null);
                showFeatureNotice(`已清理 ${res.removedCount} 条未置顶候选，保留 ${res.keptCount} 条`);
              })();
            }}
            onCompareSwipes={(msgId) => setSwipeCompareMessageId(msgId)}
          />
        );
      })()}

      {statsBackupModal.open && (
        <TavernStatsAndBackupModal
          open={true}
          initialTab={statsBackupModal.tab}
          onClose={() => setStatsBackupModal((prev: any) => ({ ...prev, open: false }))}
          stats={computeTavernChatStats(messages, isGroupScene ? groupParticipants : [activeCard], store.getTavernModelConfig().userName || '旅人')}
          globalStats={globalStats}
          globalStatsFailed={globalStatsFailed}
          backups={autoBackups}
          backupsLoadState={autoBackupsLoadState}
          activeSessionId={branchLibraryRef.current?.activeSessionId}
          onRestoreBackup={handleRestoreAutoBackup}
          onDeleteBackup={handleDeleteAutoBackup}
        />
      )}

      {showGroupStrategyModal && (
        <TavernGroupStrategyModal
          open={true}
          onClose={() => setShowGroupStrategyModal(false)}
          participants={groupParticipants}
          settings={groupChatSettings}
          onChange={(next) => {
            const saved = saveTavernGroupChatSettings(activeCard.id, next);
            setGroupChatSettings(saved);
          }}
          onReorderParticipant={(cardId, direction) => {
            const nextIds = reorderGroupParticipants(groupParticipantIds, cardId, direction);
            setGroupParticipantIds(nextIds);
            store.saveGroupScene(activeCard.id, nextIds);
          }}
        />
      )}

      {showCreatorNotesModal && (
        <TavernCreatorNotesModal
          open={true}
          cardName={activeCard.nickname || activeCard.name}
          creator={activeCard.creator}
          version={activeCard.characterVersion}
          notes={activeCard.creatorNotes || ''}
          onClose={() => setShowCreatorNotesModal(false)}
        />
      )}

      {showTokenCounter && (
        <TavernTokenCounterModal
          open={true}
          cardName={activeCard.nickname || activeCard.name}
          sampleText={[...messages].reverse().find((m) => m.role === 'assistant')?.content || activeCard.description || ''}
          report={analyzeTavernTokenBreakdown({
            card: activeCard,
            playerPrompt: buildTavernPlayerPromptContext(store.getPlayerProfile(), activeCard.id),
            memoryText: [memoryState.pinnedMemory, memoryState.summary].filter(Boolean).join('\n'),
            authorNoteText: authorNoteState.enabled ? authorNoteState.note : '',
            worldbookText: (activeCard.worldBookEntries || []).filter((e: any) => e.enabled && e.constant).map((e: any) => e.content).join('\n'),
            jailbreakText: resolveActiveTavernJailbreakPreset(effectiveChatPreset, jailbreakModelId).preset?.entries.filter((e) => e.enabled).map((e) => e.content).join('\n') || '',
            historyMessages: messages,
            contextWindowTokens: generationConfig.contextWindowTokens,
          })}
          onClose={() => setShowTokenCounter(false)}
        />
      )}

      {showCardThemeModal && (
        <TavernCardThemeModal
          open={true}
          cardName={activeCard.nickname || activeCard.name}
          value={cardThemeOverride}
          onSave={(next) => {
            const saved = saveCardThemeOverride(activeCard.id, next);
            setCardThemeOverride(saved);
            showFeatureNotice(saved ? `🎨 已保存「${activeCard.nickname || activeCard.name}」专属皮肤` : '已恢复全局默认聊天皮肤');
          }}
          onClose={() => setShowCardThemeModal(false)}
        />
      )}

      {showImagineModal && (
        <TavernImagineModal
          open={true}
          cardId={activeCard.id}
          charName={activeCard.nickname || activeCard.name}
          charDescription={activeCard.description}
          scenario={activeCard.scenario}
          lastMessage={(() => {
            const lastAi = [...messages].reverse().find((m) => m.role === 'assistant');
            return lastAi ? immersiveBodyText(lastAi.content) : activeCard.firstMessage;
          })()}
          userPersona={store.getPlayerProfile().identity}
          generating={Boolean(aiImageGeneratingId)}
          onGenerate={handleRunImagine}
          onClose={() => setShowImagineModal(false)}
        />
      )}

      {showDataMaid && (
        <TavernDataMaidModal
          open={true}
          validCardIds={store.getCompleteCardIds()}
          getValidCardIds={() => store.getCompleteCardIds()}
          onClose={() => setShowDataMaid(false)}
          onCleaned={(removed, freed) => {
            showFeatureNotice(`已清理 ${removed} 项冗余数据，释放 ${(freed / 1024).toFixed(1)} KB`);
          }}
        />
      )}

      {logprobsModalTokens && logprobsModalTokens.length > 0 && (
        <TavernLogprobsModal
          open={true}
          logprobs={logprobsModalTokens}
          onRerollFromToken={logprobsModalMessageId ? (prefix) => void handleRerollFromLogprobPrefix(logprobsModalMessageId, prefix) : undefined}
          onClose={() => {
            setLogprobsModalTokens(null);
            setLogprobsModalMessageId(null);
          }}
        />
      )}

      {showGalleryModal && (
        <TavernGalleryModal
          open={true}
          cardName={activeCard.nickname || activeCard.name}
          items={galleryMediaItems}
          onClose={() => setShowGalleryModal(false)}
          onPreview={(url) => { setShowGalleryModal(false); setPreviewModalImage(url); }}
          onDownload={(url) => void downloadSceneCard(url)}
          onSetWallpaper={async (url) => {
            try {
              const wallpaper = normalizeSceneWallpaper(await compressImageForSession(url, 580_000));
              if (!wallpaper || !await store.patchCardInPlaceAsync(activeCard.id, { sceneWallpaper: wallpaper })) {
                throw new Error('图片无法保存为壁纸');
              }
              if (store.getActiveCard().id === activeCard.id) {
                setCardWallpaperOverride({ wallpaper, overlay: effectiveSceneWallpaperOverlay });
                showFeatureNotice('🖼️ 已设为当前角色场景壁纸');
              }
            } catch {
              showFeatureNotice('图片无法保存为壁纸');
            }
          }}
          onSetAvatar={async (url) => {
            try {
              const avatar = normalizeAvatar(await compressImageForSession(url, 280_000));
              if (avatar === '🎴' || !await store.patchCardInPlaceAsync(activeCard.id, { avatar })) {
                throw new Error('图片无法保存为头像');
              }
              showFeatureNotice('👤 已设为当前角色新头像');
            } catch {
              showFeatureNotice('图片无法保存为头像');
            }
          }}
          onDeleteItems={(ids) => {
            const plan = computeTavernGalleryDeletionPlan(ids, galleryMediaItems, messagesRef.current, activeCard.galleryImages);
            if (plan.nextMessages) {
              messagesRef.current = plan.nextMessages;
              setMessages(plan.nextMessages);
              void store.saveSessionAsync(activeCard.id, plan.nextMessages);
            }
            if (plan.nextGalleryImages) {
              void store.patchCardInPlaceAsync(activeCard.id, { galleryImages: plan.nextGalleryImages });
            }
            if (plan.removedCount > 0 && plan.skippedReadonly > 0) {
              showFeatureNotice(`已清理 ${plan.removedCount} 张画廊图片（跳过 ${plan.skippedReadonly} 张卡内立绘/素材）`);
            } else if (plan.removedCount > 0) {
              showFeatureNotice(`已从画廊删除 ${plan.removedCount} 张图片`);
            } else if (plan.skippedReadonly > 0) {
              showFeatureNotice('角色卡内置立绘/V3 素材请在角色卡编辑器内管理');
            }
          }}
        />
      )}

      {showHardwareDiagModal && (
        <TavernHardwareDiagPortal
          onClose={() => setShowHardwareDiagModal(false)}
          panelClassName="max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl border border-pink-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3"
        >
          <Suspense fallback={<div className="py-6 text-center text-xs text-slate-400">加载联调面板中…</div>}>
            <TavernHardwareDiagCard onStatusFeedback={showFeatureNotice} />
          </Suspense>
        </TavernHardwareDiagPortal>
      )}

      {showHotkeyHelpModal && (
        <LazyOverlayBoundary>
          <TavernHotkeyHelpModal open={true} onClose={() => setShowHotkeyHelpModal(false)} />
        </LazyOverlayBoundary>
      )}

      {showNotepadModal && (
        <TavernNotepadModal
          open={true}
          cardName={activeCard.nickname || activeCard.name}
          value={notepadState}
          onClose={() => setShowNotepadModal(false)}
          onSave={(next) => {
            const saved = saveTavernNotepad(activeCard.id, next);
            setNotepadState(saved);
            showFeatureNotice(saved.content.trim()
              ? (saved.injectToPrompt ? `剧情便签已保存（将在 @D${saved.depth} 注入上下文）` : '剧情便签已保存')
              : '剧情便签已清空');
          }}
        />
      )}

      {insertMsgTarget && (
        <TavernInsertMessageModal
          open={true}
          position={insertMsgTarget.position}
          anchorFloor={Math.max(1, messages.findIndex((m: any) => m.id === insertMsgTarget.messageId) + 1)}
          charName={activeCard.nickname || activeCard.name}
          userName={store.getTavernModelConfig().userName || '旅人'}
          onClose={() => setInsertMsgTarget(null)}
          onConfirm={(payload) => insertMessageAtAnchor(insertMsgTarget.messageId, insertMsgTarget.position, payload)}
        />
      )}

      {guidedRegenTarget && (
        <TavernGuidedRegenModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          onClose={() => setGuidedRegenTarget(null)}
          onConfirm={(guidance) => {
            void regenerateAssistantMessage(guidedRegenTarget, guidance);
          }}
        />
      )}

      {showWallpaperModal && (
        <TavernWallpaperModal
          open={true}
          cardId={activeCard.id}
          charName={activeCard.nickname || activeCard.name}
          wallpaper={visibleSceneWallpaper}
          overlay={effectiveSceneWallpaperOverlay}
          fit={effectiveSceneWallpaperFit}
          blur={effectiveSceneWallpaperBlur}
          sceneBackgrounds={sceneBackgrounds}
          autoBgSwitch={autoBgSwitch}
          onUpdateSceneBackgrounds={(nextItems) => {
            saveTavernBackgrounds(nextItems);
            setSceneBackgrounds(loadTavernBackgrounds());
            showFeatureNotice('动态场景背景库已更新');
          }}
          onToggleAutoBgSwitch={(enabled) => {
            setAutoBackgroundSwitchEnabled(enabled);
            setAutoBgSwitch(enabled);
            showFeatureNotice(enabled ? '已开启剧情场景自动切图' : '已关闭剧情场景自动切图');
          }}
          onApplyThemePalette={(palette) => {
            const nextGen = {
              ...store.getGenerationConfig(),
              dialogueColor: palette.dialogueColor,
              italicsColor: palette.italicsColor,
            };
            store.saveGenerationConfig(nextGen);
            setGenerationConfigVersion((v: any) => v + 1);
            showFeatureNotice(`🎨 已按壁纸 Oklch 适配配色（台词 ${palette.dialogueColor} / 旁白 ${palette.italicsColor}）`);
          }}
          onClose={() => setShowWallpaperModal(false)}
          onSave={async (nextWallpaper, nextOverlay, nextFit, nextBlur) => {
            const resolvedFit = nextFit === 'contain' ? 'contain' : 'cover';
            const resolvedBlur = typeof nextBlur === 'number' && Number.isFinite(nextBlur) ? Math.max(0, Math.min(16, Math.round(nextBlur))) : effectiveSceneWallpaperBlur;
            const wallpaper = normalizeSceneWallpaper(nextWallpaper);
            if ((nextWallpaper && !wallpaper) || !await store.patchCardInPlaceAsync(activeCard.id, {
              sceneWallpaper: wallpaper,
              sceneWallpaperOverlay: nextOverlay,
              sceneWallpaperFit: resolvedFit,
              sceneWallpaperBlur: resolvedBlur,
            })) {
              showFeatureNotice('场景壁纸保存失败');
              return false;
            }
            if (store.getActiveCard().id !== activeCard.id) return false;
            setCardWallpaperOverride({ wallpaper, overlay: nextOverlay, fit: resolvedFit, blur: resolvedBlur });
            showFeatureNotice(nextWallpaper ? '场景壁纸与适配参数已应用' : '已恢复默认聊天背景');
            return true;
          }}
        />
      )}

      {showMacroBrowserModal && (
        <TavernMacroBrowserModal
          open={true}
          macroContext={buildRichMacroContext(messages, store.getTavernModelConfig().userName || '旅人', chatVariables)}
          onInsertMacro={(snippet) => {
            setInput(input ? `${input}${snippet}` : snippet);
            showFeatureNotice(`🧩 已插入宏 ${snippet}`);
          }}
          onCopyFeedback={(msg) => showFeatureNotice(msg)}
          onClose={() => setShowMacroBrowserModal(false)}
        />
      )}

      {showSlashBrowserModal && (
        <TavernSlashCommandBrowserModal
          open={true}
          onInsertCommand={(cmdText) => {
            setInput(cmdText);
            showFeatureNotice(`⌨️ 已填入命令 ${cmdText}`);
          }}
          onRunCommand={async (cmdText) => {
            const error = await validateTavernSlashBrowserScript(cmdText);
            return error ?? await executeSlashInput(cmdText, false, 'preview');
          }}
          onClose={() => setShowSlashBrowserModal(false)}
        />
      )}

      {showRecentChatsModal && (
        <TavernRecentChatsModal
          open={true}
          activeCardId={activeCard.id}
          items={recentChatsList}
          onSelectCard={(cardId) => {
            const target = store.getCards().find((c: any) => c.id === cardId);
            if (target && onSelectCard) {
              onSelectCard(target);
              showFeatureNotice(`已切换至「${target.nickname || target.name}」续聊`);
            }
          }}
          onTogglePin={(cardId) => {
            const knownCards = store.getCards();
            if (!knownCards.some((card: any) => card.id === cardId)) {
              showFeatureNotice('该角色已不存在');
              void refreshRecentChatsList();
              return;
            }
            const applyPin = (toggleFn: typeof import('../../core/tavern/tavernRecentChats').togglePinnedTavernChatCard) => {
              const res = toggleFn(cardId, store.hasHydratedCards() ? knownCards.map((card: any) => card.id) : undefined);
              void refreshRecentChatsList(res.pinnedIds);
              showFeatureNotice(res.error || (res.pinned ? '📌 已置顶该会话' : '已取消置顶'));
            };
            if (typeof togglePinnedTavernChatCard === 'function') {
              applyPin(togglePinnedTavernChatCard);
            } else {
              void import('../../core/tavern/tavernRecentChats')
                .then(({ togglePinnedTavernChatCard: lazyToggle }) => applyPin(lazyToggle))
                .catch(() => {});
            }
          }}
          onClose={() => setShowRecentChatsModal(false)}
        />
      )}

      {showObjectivesModal && (
        <TavernObjectivesModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          state={objectivesState}
          onChange={(next) => {
            const saved = saveTavernObjectives(activeCard.id, next);
            setObjectivesState(saved);
          }}
          onAutoBreakdownGoal={async (bigGoal) => {
            const { systemPrompt, userPrompt } = buildObjectiveBreakdownPrompt(
              bigGoal,
              activeCard.nickname || activeCard.name,
              activeCard.scenario || activeCard.description,
            );
            const controller = new AbortController();
            const raw = await runTavernTextModel(systemPrompt, userPrompt, controller.signal, 'objective_eval');
            const steps = parseObjectiveBreakdownResult(raw);
            if (steps.length === 0) return 0;
            const next = appendObjectiveChainSteps(objectivesState, steps);
            const saved = saveTavernObjectives(activeCard.id, next);
            setObjectivesState(saved);
            showFeatureNotice(`AI 已将总目标拆解为 ${steps.length} 个阶段子目标`);
            return steps.length;
          }}
          onClose={() => setShowObjectivesModal(false)}
        />
      )}

      {showGlobalSearchModal && (
        <TavernGlobalSearchModal
          open={true}
          onSelectHit={(hit) => {
            setShowGlobalSearchModal(false);
            if (hit.cardId !== activeCard.id) {
              const targetCard = availableCards.find((c: any) => c.id === hit.cardId);
              if (targetCard) {
                if (onSelectCard) onSelectCard(targetCard);
                else store.setActiveCard(targetCard.id);
                showFeatureNotice(`已切换至「${hit.cardName}」· 命中楼层 #${hit.floorIndex}${hit.source === 'archive' ? `（存档：${hit.archiveTitle || '分支'}）` : ''}`);
              }
              return;
            }
            if (hit.source === 'archive' && hit.archiveId) {
              const arch = archives.find((a: any) => a.id === hit.archiveId);
              if (arch) {
                void restoreArchive(arch).then((ok: any) => { if (ok) window.setTimeout(() => locateMessage(hit.messageId), 150); });
                return;
              }
            }
            locateMessage(hit.messageId);
          }}
          onClose={() => setShowGlobalSearchModal(false)}
        />
      )}

      {showTrackerModal && (
        <TavernSceneTrackerModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          state={sceneTrackerState}
          syncing={syncingTracker}
          onChange={(next) => {
            const saved = saveTavernSceneTracker(activeCard.id, next);
            setSceneTrackerState(saved);
          }}
          onAiSync={async () => {
            if (syncingTracker) return;
            setSyncingTracker(true);
            try {
              const prompt = buildTrackerUpdatePrompt(
                sceneTrackerState,
                messagesRef.current.slice(-6),
                activeCard.nickname || activeCard.name,
                store.getTavernModelConfig().userName || '旅人',
              );
              const ctrl = new AbortController();
              const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'objective_eval');
              const parsed = parseTrackerUpdateJson(raw, sceneTrackerState);
              if (!parsed) {
                showFeatureNotice('AI 未返回有效状态 JSON，请稍后重试');
                return;
              }
              const saved = saveTavernSceneTracker(activeCard.id, parsed);
              setSceneTrackerState(saved);
              showFeatureNotice('✨ 已从近期对话自动同步场景状态追踪');
            } catch (err) {
              showFeatureNotice(err instanceof Error ? `自动同步失败：${err.message}` : '自动同步失败');
            } finally {
              setSyncingTracker(false);
            }
          }}
          onClose={() => setShowTrackerModal(false)}
        />
      )}

      {showTimelineModal && (
        <TavernTimelineModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          messages={messages}
          bookmarkedIds={new Set(bookmarks.map((b: any) => b.id))}
          onLocate={locateMessage}
          onClose={() => setShowTimelineModal(false)}
        />
      )}

      {showWorldbookRecommender && (
        <TavernWorldbookRecommenderModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          books={loadTavernWorldbooks()}
          recommendations={wiRecommendations}
          loading={wiRecommendLoading}
          onGenerate={async () => {
            setWiRecommendLoading(true);
            try {
              const allBooks = loadTavernWorldbooks();
              const existingNames = allBooks.flatMap((b) => b.entries.map((e) => e.name));
              const prompt = buildWorldbookRecommendPrompt(
                messagesRef.current,
                activeCard.nickname || activeCard.name,
                store.getTavernModelConfig().userName || '旅人',
                existingNames,
              );
              const ctrl = new AbortController();
              const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'summary');
              const parsed = parseWorldbookRecommendedEntries(raw);
              setWiRecommendations(parsed);
              if (parsed.length === 0) showFeatureNotice('近期剧情中未提炼出新的可沉淀世界书词条');
            } catch (err) {
              showFeatureNotice(err instanceof Error ? `提炼失败：${err.message}` : '提炼失败');
            } finally {
              setWiRecommendLoading(false);
            }
          }}
          onCommit={(targetBookId, selectedEntries) => {
            const res = commitRecommendedWorldbookEntries(
              loadTavernWorldbooks(),
              targetBookId,
              selectedEntries,
              `${activeCard.nickname || activeCard.name} · 剧情沉淀`,
              activeCard.id,
            );
            if (res.addedCount > 0) {
              saveTavernWorldbooks(res.books);
              showFeatureNotice(`✨ 已向世界书「${res.bookName}」写入 ${res.addedCount} 条新词条`);
              setShowWorldbookRecommender(false);
            } else {
              showFeatureNotice('所选词条均已存在或未写入新内容');
            }
          }}
          onClose={() => setShowWorldbookRecommender(false)}
        />
      )}

      {showQuickPersonaModal && (
        <TavernQuickPersonaModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          presets={store.getPlayerProfile().presets}
          boundPresetId={lockedPersonaId || undefined}
          overlay={personaOverlayState}
          onSelectBoundPreset={(presetId) => {
            const personaSessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
            setChatLockedPersonaId(personaSessKey, presetId || null);
            setLockedPersonaId(presetId || null);
            const matched = presetId ? store.getPlayerProfile().presets.find((p: any) => p.id === presetId) : null;
            showFeatureNotice(matched ? `已锁定当前对话人设：「${matched.name}」` : '已恢复跟随全局/角色绑定人设');
          }}
          onChangeOverlay={(next) => {
            const saved = saveTavernPersonaOverlay(activeCard.id, next);
            setPersonaOverlayState(saved);
          }}
          onClose={() => setShowQuickPersonaModal(false)}
        />
      )}

      {showSlopInspectorModal && (
        <TavernSlopInspectorModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          messages={messages}
          onApplyAntiSlopToAuthorNote={(ruleText) => {
            const currentAn = store.getAuthorNote(activeCard.id);
            const merged = currentAn.note.includes(ruleText)
              ? currentAn.note
              : [currentAn.note.trim(), ruleText].filter(Boolean).join('\n').slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH);
            const saved = store.saveAuthorNote(activeCard.id, { ...currentAn, enabled: true, note: merged });
            if (saved) {
              setAuthorNoteState(saved);
              setAuthorNoteDraft(saved);
              showFeatureNotice('🛡️ 已将防套话/防复读负向规则写入作者注释');
            }
          }}
          onClose={() => setShowSlopInspectorModal(false)}
        />
      )}

      {rewriteTargetMessage && (
        <TavernRewriteMessageModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          originalContent={rewriteTargetMessage.content}
          loading={rewritingMessage}
          onRunRewrite={async (style, customInstruction) => {
            const ok = await runMessageRewriteAsSwipe(rewriteTargetMessage, style, customInstruction);
            if (ok) {
              setRewriteTargetMessage(null);
              showFeatureNotice('🪄 已生成润色新候选 (Swipe)，可随时左右切换对比原版');
            }
          }}
          onClose={() => setRewriteTargetMessage(null)}
        />
      )}

      {showNovelReaderModal && (
        <TavernNovelReaderModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          userName={store.getTavernModelConfig().userName || '旅人'}
          messages={messages}
          resolveSpeakerName={(m) => (
            m.role === 'user'
              ? (store.getTavernModelConfig().userName || '旅人')
              : (getMessageSpeaker(m as ChatMsg).nickname || getMessageSpeaker(m as ChatMsg).name)
          )}
          onExportStory={(format) => {
            void import('../../core/tavern/tavernJsonl').then(async ({ exportTavernChatAsStory }) => {
              const text = exportTavernChatAsStory(
                activeCard,
                store.getTavernModelConfig().userName || '旅人',
                messages.map((m: any) => ({ ...m, timestamp: m.timestamp ?? Date.now() })),
                format,
              );
              const ext = format === 'html' ? 'html' : (format === 'txt' ? 'txt' : 'md');
              const fileName = `${(activeCard.nickname || activeCard.name).replace(/[\\/:*?"<>|\s]+/g, '_')}_novel.${ext}`;
              await handleTavernTextExport(fileName, text, `导出电子书 (.${ext})`, `电子书文件 (.${ext})`);
            });
          }}
          onClose={() => setShowNovelReaderModal(false)}
        />
      )}

      {showChapterCollapseModal && (
        <TavernChapterCollapseModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          totalMessages={messages.length}
          loading={collapsingChapter}
          onRunCollapse={async (startFloor, endFloor, hideOriginals) => {
            if (chapterCollapseControllerRef.current) return;
            const owner = captureHistoryWrite();
            if (!owner || store.getActiveCard().id !== activeCard.id) {
              showFeatureNotice('请等当前对话操作完成后再压缩章回');
              return;
            }
            if (!Number.isSafeInteger(startFloor) || !Number.isSafeInteger(endFloor)
              || startFloor < 1 || endFloor < startFloor || endFloor > owner.history.length) {
              showFeatureNotice('无效的楼层范围，未折叠章回');
              return;
            }
            const prompt = buildChapterCollapsePrompt(
              owner.history, startFloor, endFloor,
              activeCard.nickname || activeCard.name, store.getTavernModelConfig().userName || '旅人',
            );
            if (!prompt.sourceCount) {
              showFeatureNotice('选定区间没有可发送的正文，未调用模型');
              return;
            }
            const ctrl = new AbortController();
            chapterCollapseControllerRef.current = ctrl;
            setCollapsingChapter(true);
            const untrack = trackAuxController(ctrl);
            const canNotify = () => !ctrl.signal.aborted && chapterCollapseControllerRef.current === ctrl
              && store.getActiveCard().id === activeCard.id;
            const stillCurrent = () => canNotify() && owner.stillCurrent();
            const reportChanged = () => { if (canNotify()) showFeatureNotice('对话已变化，未折叠章回'); };
            try {
              const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'summary');
              if (!stillCurrent()) { reportChanged(); return; }
              const summaryText = sanitizeTavernVisibleContent(stripThinkingArtifacts(raw, false)).trim();
              if (!summaryText) {
                showFeatureNotice('AI 未返回有效章回摘要，请稍后重试');
                return;
              }
              const collapsed = applyChapterCollapseToMessages(owner.history, startFloor, endFloor, summaryText, hideOriginals);
              if (!tavernMessagesFitStorage(collapsed.messages)) {
                showFeatureNotice('章回摘要无法完整保存，原对话未改动');
                return;
              }
              const backup = await recordAutoBackupBeforeMutation('章回折叠 #' + startFloor + '-#' + endFloor + ' 前备份', owner.history);
              if (!stillCurrent()) { reportChanged(); return; }
              if (!backup) { showFeatureNotice('无法保存恢复快照，未折叠章回'); return; }
              if (!await commitActiveConversation(owner.library, collapsed.messages, stillCurrent)) {
                if (canNotify()) showFeatureNotice('章回保存失败，未替换原对话');
                return;
              }
              if (!canNotify()) return;
              setShowChapterCollapseModal(false);
              showFeatureNotice('📦 已生成 #' + startFloor + '–#' + endFloor + ' 章回摘要'
                + (collapsed.hiddenCount > 0 ? '并隐藏 ' + collapsed.hiddenCount + ' 条原文' : ''));
            } catch (err) {
              if (canNotify()) showFeatureNotice(err instanceof Error ? '章回折叠失败：' + err.message : '章回折叠失败');
            } finally {
              untrack();
              if (chapterCollapseControllerRef.current === ctrl) {
                chapterCollapseControllerRef.current = null;
                setCollapsingChapter(false);
              }
            }
          }}
          onClose={closeChapterCollapseModal}
        />
      )}

      {showCharacterBioModal && (
        <TavernCharacterBioModal
          open={true}
          card={activeCard}
          onClose={() => setShowCharacterBioModal(false)}
        />
      )}

      {showDiceTrayModal && (
        <TavernDiceTrayModal
          open={true}
          onSendRollToChat={(formattedText, asSystemNote) => {
            if (asSystemNote) {
              const noteMsg: ChatMsg = {
                id: `dice_sys_${Date.now().toString(36)}`,
                role: 'system',
                content: formattedText,
                timestamp: Date.now(),
              };
              const next = [...messagesRef.current, noteMsg];
              messagesRef.current = next;
              setMessages(next);
              void store.saveSessionAsync(activeCard.id, next);
              showFeatureNotice('🎲 骰子检定已记入剧情旁白');
            } else {
              void handleSend(formattedText);
            }
          }}
          onClose={() => setShowDiceTrayModal(false)}
        />
      )}

      {quoteCardTarget && (
        <TavernQuoteCardModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          initialQuote={quoteCardTarget.quote}
          floor={quoteCardTarget.floor}
          onClose={() => setQuoteCardTarget(null)}
        />
      )}

      {showCharacterStatsModal && characterStatsState && workshopRuntime && (
        <TavernCharacterStatsModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          state={characterStatsState}
          syncing={syncingCharacterStats}
          onChange={(next) => {
            const saved = workshopRuntime.saveTavernCharacterStats(activeCard.id, next);
            setCharacterStatsState(saved);
          }}
          onAiSync={async () => {
            setSyncingCharacterStats(true);
            try {
              const prompt = workshopRuntime.buildCharacterStatsUpdatePrompt(
                characterStatsState,
                messagesRef.current.slice(-6),
                activeCard.nickname || activeCard.name,
                store.getTavernModelConfig().userName || '旅人',
              );
              const ctrl = new AbortController();
              const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'objective_eval');
              const applied = workshopRuntime.parseAndApplyCharacterStatsDeltaJson(raw, characterStatsState);
              if (applied.changes.length === 0) {
                showFeatureNotice('近期剧情未触发属性变动');
                return;
              }
              const saved = workshopRuntime.saveTavernCharacterStats(activeCard.id, applied.state);
              setCharacterStatsState(saved);
              showFeatureNotice(`📊 数值结算：${applied.changes.join('；')}`);
            } catch (err) {
              showFeatureNotice(err instanceof Error ? `数值结算失败：${err.message}` : '数值结算失败');
            } finally {
              setSyncingCharacterStats(false);
            }
          }}
          onClose={() => setShowCharacterStatsModal(false)}
        />
      )}

      {showGroupRelationsModal && groupRelationsState && workshopRuntime && (
        <TavernGroupRelationsModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          suggestedNames={[
            activeCard.nickname || activeCard.name,
            store.getTavernModelConfig().userName || '旅人',
          ]}
          state={groupRelationsState}
          onChange={(next) => {
            const saved = workshopRuntime.saveTavernGroupRelations(activeCard.id, next);
            setGroupRelationsState(saved);
          }}
          onClose={() => setShowGroupRelationsModal(false)}
        />
      )}

      {showPhraseSnippetsModal && (
        <TavernPhraseSnippetsModal
          open={true}
          onInsertSnippet={(snippetText) => {
            setInput(input.trim() ? `${input.trimEnd()}\n${snippetText}` : snippetText);
            showFeatureNotice('✍️ 已将短语追加到输入框');
          }}
          onClose={() => setShowPhraseSnippetsModal(false)}
        />
      )}

      {showStoryChoicesModal && (
        <TavernStoryChoicesModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          choices={storyChoices}
          loading={loadingStoryChoices}
          onGenerate={async () => {
            setLoadingStoryChoices(true);
            try {
              const ws = await loadTavernWorkshopRuntimeMod();
              const prompt = ws.buildStoryChoicesPrompt(
                messagesRef.current,
                activeCard.nickname || activeCard.name,
                store.getTavernModelConfig().userName || '旅人',
              );
              const ctrl = new AbortController();
              const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'reply_suggestions');
              const parsed = ws.parseStoryChoicesJson(raw);
              setStoryChoices(parsed);
              if (parsed.length === 0) showFeatureNotice('AI 未返回有效分支选项，请重试');
            } catch (err) {
              showFeatureNotice(err instanceof Error ? `生成分支失败：${err.message}` : '生成分支失败');
            } finally {
              setLoadingStoryChoices(false);
            }
          }}
          onPickChoice={(text, sendNow) => {
            if (sendNow) void handleSend(text);
            else setInput(text);
          }}
          onClose={() => setShowStoryChoicesModal(false)}
        />
      )}

      {(() => {
        const cmpIdx = swipeCompareMessageId ? messages.findIndex((m: any) => m.id === swipeCompareMessageId) : -1;
        const cmpMsg = cmpIdx >= 0 ? messages[cmpIdx] : null;
        if (!cmpMsg || !cmpMsg.candidateReplies || cmpMsg.candidateReplies.length < 2) return null;
        return (
          <TavernSwipeCompareModal
            open={true}
            floorNumber={cmpIdx + 1}
            candidates={cmpMsg.candidateReplies}
            activeIndex={cmpMsg.activeCandidateIndex ?? Math.max(0, cmpMsg.candidateReplies.indexOf(cmpMsg.content || ''))}
            swipeInfo={cmpMsg.swipeInfo}
            onAdoptIndex={(idx) => selectAssistantCandidate(cmpMsg.id, idx)}
            onClose={() => setSwipeCompareMessageId(null)}
          />
        );
      })()}

      {showWritingAnalyticsModal && (
        <TavernWritingAnalyticsModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          messages={messages}
          onJumpToFloor={(floorOneBased) => {
            const target = messages[floorOneBased - 1];
            if (target) locateMessage(target.id);
          }}
          onCopyReport={(md) => {
            void navigator.clipboard?.writeText(md);
            showFeatureNotice('📋 已复制 Markdown 创作统计复盘到剪贴板');
          }}
          onClose={() => setShowWritingAnalyticsModal(false)}
        />
      )}

      {workshopRuntime && (
        showWorldClockModal || showPlotOracleModal || showInventoryModal || showClueBoardModal
        || showWordBanModal || showNarrativeStyleModal || showArcBeatsModal || showLocationMapModal
        || showWardrobeModal || showSpeechStyleModal || showFactionsModal || showStatusEffectsModal
        || showInWorldMessagesModal || showContractsLedgerModal || showPsychProfileModal
        || showMilestonesModal || showOutputBlueprintModal
      ) && (
        <TavernWorkshopModalGroup
          cardId={activeCard.id}
          charName={activeCard.nickname || activeCard.name}
          messages={messages}
          workshopRuntime={workshopRuntime}
          openFlags={{
            worldClock: showWorldClockModal,
            plotOracle: showPlotOracleModal,
            inventory: showInventoryModal,
            clueBoard: showClueBoardModal,
            wordBan: showWordBanModal,
            narrativeStyle: showNarrativeStyleModal,
            arcBeats: showArcBeatsModal,
            locationMap: showLocationMapModal,
            wardrobe: showWardrobeModal,
            speechStyle: showSpeechStyleModal,
            factions: showFactionsModal,
            statusEffects: showStatusEffectsModal,
            inWorldMessages: showInWorldMessagesModal,
            contractsLedger: showContractsLedgerModal,
            psychProfile: showPsychProfileModal,
            milestones: showMilestonesModal,
            outputBlueprint: showOutputBlueprintModal,
          }}
          states={{
            worldClock: worldClockState,
            plotOracle: plotOracleState,
            inventory: inventoryState,
            clueBoard: clueBoardState,
            wordBan: wordBanState,
            narrativeStyle: narrativeStyleState,
            arcBeats: arcBeatsState,
            locationMap: locationMapState,
            wardrobe: wardrobeState,
            speechStyle: speechStyleState,
            factions: factionsState,
            statusEffects: statusEffectsState,
            inWorldMessages: inWorldMessagesState,
            contractsLedger: contractsLedgerState,
            psychProfile: psychProfileState,
            milestones: milestonesState,
            outputBlueprint: outputBlueprintState,
          }}
          onUpdate={{
            worldClock: setWorldClockState,
            plotOracle: setPlotOracleState,
            inventory: setInventoryState,
            clueBoard: setClueBoardState,
            wordBan: setWordBanState,
            narrativeStyle: setNarrativeStyleState,
            arcBeats: setArcBeatsState,
            locationMap: setLocationMapState,
            wardrobe: setWardrobeState,
            speechStyle: setSpeechStyleState,
            factions: setFactionsState,
            statusEffects: setStatusEffectsState,
            inWorldMessages: setInWorldMessagesState,
            contractsLedger: setContractsLedgerState,
            psychProfile: setPsychProfileState,
            milestones: setMilestonesState,
            outputBlueprint: setOutputBlueprintState,
          }}
          onClose={{
            worldClock: () => setShowWorldClockModal(false),
            plotOracle: () => setShowPlotOracleModal(false),
            inventory: () => setShowInventoryModal(false),
            clueBoard: () => setShowClueBoardModal(false),
            wordBan: () => setShowWordBanModal(false),
            narrativeStyle: () => setShowNarrativeStyleModal(false),
            arcBeats: () => setShowArcBeatsModal(false),
            locationMap: () => setShowLocationMapModal(false),
            wardrobe: () => setShowWardrobeModal(false),
            speechStyle: () => setShowSpeechStyleModal(false),
            factions: () => setShowFactionsModal(false),
            statusEffects: () => setShowStatusEffectsModal(false),
            inWorldMessages: () => setShowInWorldMessagesModal(false),
            contractsLedger: () => setShowContractsLedgerModal(false),
            psychProfile: () => setShowPsychProfileModal(false),
            milestones: () => setShowMilestonesModal(false),
            outputBlueprint: () => setShowOutputBlueprintModal(false),
          }}
          onApplyDirectorCue={(cueText) => {
            setDirectorStageCue({ instruction: cueText, sticky: false });
            showFeatureNotice('🎬 已将神谕结果装载为下一轮导演舞台指令');
          }}
          onJumpToFloor={(floorOneBased) => {
            const target = messages[floorOneBased - 1];
            if (target) locateMessage(target.id);
          }}
        />
      )}

      {showCommandPalette && (
        <TavernCommandPaletteModal
          open={true}
          actions={buildTavernCommandPaletteActions({
            openStoryChoices: () => setShowStoryChoicesModal(true),
            openWorldClock: () => setShowWorldClockModal(true),
            openPlotOracle: () => setShowPlotOracleModal(true),
            openDirectiveBar: () => setShowDirectiveBar(true),
            openWritingAnalytics: () => setShowWritingAnalyticsModal(true),
            openInventory: () => setShowInventoryModal(true),
            openClueBoard: () => setShowClueBoardModal(true),
            openWordBan: () => setShowWordBanModal(true),
            openNarrativeStyle: () => setShowNarrativeStyleModal(true),
            openArcBeats: () => setShowArcBeatsModal(true),
            openLocationMap: () => setShowLocationMapModal(true),
            openWardrobe: () => setShowWardrobeModal(true),
            openSpeechStyle: () => setShowSpeechStyleModal(true),
            openFactions: () => setShowFactionsModal(true),
            openStatusEffects: () => setShowStatusEffectsModal(true),
            openInWorldMessages: () => setShowInWorldMessagesModal(true),
            openContractsLedger: () => setShowContractsLedgerModal(true),
            openPsychProfile: () => setShowPsychProfileModal(true),
            openMilestones: () => setShowMilestonesModal(true),
            openOutputBlueprint: () => setShowOutputBlueprintModal(true),
            openSwipeCompare: () => {
              const target = [...messages].reverse().find((m) => (m.candidateReplies?.length || 0) >= 2);
              if (target) setSwipeCompareMessageId(target.id);
              else showFeatureNotice('当前尚无包含 2 个及以上候选回复的楼层');
            },
            openTracker: () => setShowTrackerModal(true),
            openCharacterStats: () => setShowCharacterStatsModal(true),
            openGroupRelations: () => setShowGroupRelationsModal(true),
            openTimeline: () => setShowTimelineModal(true),
            openNovelReader: () => setShowNovelReaderModal(true),
            openDiceTray: () => setShowDiceTrayModal(true),
            openSlopInspector: () => setShowSlopInspectorModal(true),
            openWorldbookRecommender: () => setShowWorldbookRecommender(true),
            openQuickPersona: () => setShowQuickPersonaModal(true),
            openChapterCollapse: () => setShowChapterCollapseModal(true),
            openCharacterBio: () => setShowCharacterBioModal(true),
            openPhraseSnippets: () => setShowPhraseSnippetsModal(true),
            openQuoteCard: () => {
              const lastIdx = messages.map((m: any) => m.role).lastIndexOf('assistant');
              const target = lastIdx >= 0 ? messages[lastIdx] : messages[messages.length - 1];
              if (target) setQuoteCardTarget({ quote: target.content, floor: (lastIdx >= 0 ? lastIdx : messages.length - 1) + 1 });
            },
            showChatCost: () => { void loadTavernWorkshopRuntimeMod().then((ws: any) => showFeatureNotice(ws.formatChatCostSummary(ws.estimateChatApiCost(messagesRef.current)))); },
            showPerfTelemetry: () => showFeatureNotice(formatPerformanceTelemetrySummary(computeChatPerformanceTelemetry(messagesRef.current))),
            openAuthorNote: () => openAuthorNoteManager(),
            openMemory: () => openMemoryManager(),
            openBranchTree: () => setShowBranchTree(true),
            openPromptInspector: () => setShowPromptInspector(true),
            openGlobalSearch: () => setShowGlobalSearchModal(true),
            cmd_hotkeys: () => setShowHotkeyHelpModal(true),
          }, [
            {
              id: 'cmd_device_time',
              title: generationConfig.allowAiReadDeviceTime === true ? '🕒 关闭 AI 读取手机时间（当前：已允许）' : '🕒 开启 AI 读取手机时间（当前：已屏蔽）',
              subtitle: '控制是否向 AI 注入手机本地时间及展开 {{time}}/{{date}}/{{weekday}}/{{idle_duration}} 宏',
              keywords: 'time clock 手机时间 真实时间 时钟 隐私 开关',
              run: () => {
                const cur = store.getGenerationConfig();
                const nextEnabled = cur.allowAiReadDeviceTime !== true;
                store.saveGenerationConfig({ ...cur, allowAiReadDeviceTime: nextEnabled ? true : undefined });
                setGenerationConfigVersion((v: any) => v + 1);
                showFeatureNotice(nextEnabled ? '🕒 已开启：AI 现在可以读取手机本地时间与时间宏' : '🔒 已关闭：AI 将无法读取手机真实时间与时间宏');
              },
            },
            {
              id: 'cmd_lock_card_env',
              title: (activeCard.preferredProfileId || activeCard.preferredPresetId) ? '🔓 解除本角色专属通道/预设绑定' : '🔒 将当前通道与破甲预设绑定到此角色',
              subtitle: 'ST CharacterLocks：切入此角色时自动恢复绑定的 API 方案与破甲预设',
              keywords: 'lock character profile preset 角色 绑定 连接方案 破甲 预设',
              run: () => {
                const hasLock = Boolean(activeCard.preferredProfileId || activeCard.preferredPresetId);
                if (hasLock) {
                  void store.patchCardInPlaceAsync(activeCard.id, (cur: any) => ({
                    ...cur,
                    preferredProfileId: undefined,
                    preferredPresetId: undefined,
                  })).then((saved: any) => {
                    if (!saved) { showFeatureNotice('角色专属绑定未能解除'); return; }
                    showFeatureNotice(`🔓 已解除「${activeCard.name}」的专属通道与预设绑定`);
                  });
                } else {
                  const curProfileId = store.getTavernModelConfig().activeProfileId;
                  const curPresetId = jailbreakConfig.enabled ? jailbreakConfig.activePresetId : undefined;
                  if (!curProfileId && !curPresetId) {
                    showFeatureNotice('当前未激活命名连接方案或破甲预设，无法绑定');
                    return;
                  }
                  void store.patchCardInPlaceAsync(activeCard.id, (cur: any) => ({
                    ...cur,
                    preferredProfileId: curProfileId || undefined,
                    preferredPresetId: curPresetId || undefined,
                  })).then((saved: any) => {
                    if (!saved) { showFeatureNotice('角色专属绑定未能保存'); return; }
                    showFeatureNotice(`🔒 已将当前通道/预设绑定到「${activeCard.name}」，下次切入自动恢复`);
                  });
                }
              },
            },
          ])}
          onClose={() => setShowCommandPalette(false)}
        />
      )}

      {showMemoryBookModal && (
        <TavernMemoryBookModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          existingEntryCount={memoryBookEntryCount}
          loading={memoryBookLoading}
          error={memoryBookError}
          proposals={memoryBookProposals}
          onGenerate={() => void generateMemoryBookProposals()}
          onApply={applyMemoryBookProposals}
          onClose={() => setShowMemoryBookModal(false)}
        />
      )}

      {showQuickSampler && (
        <TavernQuickSamplerDrawer
          open={true}
          generationConfig={store.getGenerationConfig()}
          jailbreakConfig={jailbreakConfig}
          worldbooks={(void chatWorldbookVersion, loadTavernWorldbooksReadonly().map((wb) => ({
            id: wb.id,
            name: wb.name,
            enabled: wb.enabled,
            entryCount: wb.entries.length,
          })))}
          chatBoundWorldbookIds={(void chatWorldbookVersion, loadChatWorldbookIds(activeCard.id))}
          onChangeChatWorldbooks={(ids) => {
            saveChatWorldbookIds(activeCard.id, ids);
            setChatWorldbookVersion((v: any) => v + 1);
            showFeatureNotice(ids.length > 0 ? `📚 已绑定 ${ids.length} 本会话专属世界书` : '已清空本会话独立世界书绑定');
          }}
          onSaveGeneration={(next) => {
            store.saveGenerationConfig(next);
            setGenerationConfigVersion((v: any) => v + 1);
          }}
          onSelectJailbreakPreset={(presetId) => {
            const current = loadTavernJailbreakConfig();
            const updated = presetId
              ? { ...current, enabled: true, activePresetId: presetId }
              : { ...current, enabled: false };
            saveTavernJailbreakConfig(updated);
            setJailbreakConfig(updated);
            showFeatureNotice(presetId ? '已切换当前破甲预设' : '已关闭破甲编排');
          }}
          onClose={() => setShowQuickSampler(false)}
        />
      )}

      {showInjectionsModal && (
        <TavernInjectionsModal
          open={true}
          charName={activeCard.nickname || activeCard.name}
          injections={getTavernPromptInjections(`${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`)}
          onClose={() => setShowInjectionsModal(false)}
          onAdd={(entry) => {
            const sessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
            setTavernPromptInjection(sessKey, entry);
            setInjectionsVersion((v: any) => v + 1);
            showFeatureNotice(`已添加临时提示词注入「${entry.id}」`);
          }}
          onDelete={(id) => {
            const sessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
            flushTavernPromptInjections(sessKey, id);
            setInjectionsVersion((v: any) => v + 1);
            showFeatureNotice(`已移除注入规则「${id}」`);
          }}
          onClearAll={() => {
            if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('确定清空本会话全部临时提示词注入 (/inject) 吗？')) {
              return;
            }
            const sessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
            const count = flushTavernPromptInjections(sessKey);
            setInjectionsVersion((v: any) => v + 1);
            showFeatureNotice(`已清空全部 ${count} 条临时注入`);
          }}
        />
      )}
      </LazyOverlayBoundary>

      {showVnStage && (
        <LazyOverlayBoundary>
          <TavernVnStage
            open={showVnStage}
            onClose={() => { showVnStageRef.current = false; setShowVnStage(false); }}
            activeCard={activeCard}
            participants={isGroupScene ? groupParticipants : [activeCard]}
            mutedIds={mutedGroupIds}
            initialHideMutedSprites={groupChatSettings.hideMutedSprites === true}
            onToggleHideMutedSprites={(next) => {
              const saved = saveTavernGroupChatSettings(activeCard.id, {
                ...groupChatSettings,
                hideMutedSprites: next,
              });
              setGroupChatSettings(saved);
            }}
            messages={messages}
            streamingReply={showVnStage ? vnStreamingReply : ''}
            streamingSpeaker={streamingMeta?.speaker}
            isLoading={isLoading}
            userName={store.getTavernModelConfig().userName || '旅人'}
            onSend={(text) => void (isGroupScene ? handleGroupSend(text, false) : handleSend(text, false))}
            onAbort={() => {
              setPendingAutoSwipe(null);
              requestControllerRef.current?.abort();
            }}
            onRegenerate={() => {
              const latestAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
              if (latestAssistant) void regenerateAssistantMessage(latestAssistant);
            }}
            onSwitchCandidate={(dir) => {
              const latestAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
              if (latestAssistant) switchAssistantCandidate(latestAssistant.id, dir);
            }}
            activeCandidateInfo={(() => {
              const latestAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
              if (!latestAssistant?.candidateReplies || latestAssistant.candidateReplies.length <= 1) return null;
              return {
                index: latestAssistant.activeCandidateIndex ?? 0,
                total: latestAssistant.candidateReplies.length,
              };
            })()}
            onSpeak={(text, speakerCardId) => handleSpeak(text, speakerCardId)}
            isTtsSpeaking={isTtsSpeaking}
            onStopTts={stopTtsPlayback}
            spriteScale={generationConfig.vnSpriteScale ?? 100}
            spriteOpacity={generationConfig.vnSpriteOpacity ?? 100}
            onChangeSpriteStyle={(patch) => {
              const latest = store.getGenerationConfig();
              store.saveGenerationConfig({ ...latest, ...patch });
              setGenerationConfigVersion((v: any) => v + 1);
            }}
          />
        </LazyOverlayBoundary>
      )}

      {slashDialog && (
        <LazyOverlayBoundary>
          <TavernSlashDialogModal
            dialog={slashDialog}
            onChangeInput={(val) => setSlashDialog((prev: any) => (prev && prev.kind === 'input' ? { ...prev, value: val } : prev))}
            onResolve={closeSlashDialog}
          />
        </LazyOverlayBoundary>
      )}
      {captionRefineModal && (
        <React.Suspense fallback={null}>
          <TavernCaptionRefineModal
            open={true}
            title={captionRefineModal.title}
            imageUrls={captionRefineModal.imageUrls}
            initialCaptions={captionRefineModal.initialCaptions}
            onConfirm={(captions) => {
              const resolver = captionRefineModal.resolve;
              setCaptionRefineModal(null);
              resolver(captions);
            }}
            onCancel={() => {
              const resolver = captionRefineModal.resolve;
              setCaptionRefineModal(null);
              resolver(null);
            }}
          />
        </React.Suspense>
      )}
      {showModelArenaModal && (
        <React.Suspense fallback={null}>
          <TavernModelArenaModal
            open={showModelArenaModal}
            onClose={() => setShowModelArenaModal(false)}
            currentModelLabel={store.getTavernModelConfig().model || useAppStore.getState().llmConfig.model || '当前模型'}
            profiles={loadTavernConnectionProfiles()}
            initialPrompt={arenaSeedPrompt}
            captureBattleGuard={() => {
              const owner = captureHistoryWrite();
              return owner ? () => owner.stillCurrent() && store.getActiveCard().id === activeCard.id : null;
            }}
            onRunModel={async (profileId, testPrompt, signal) => {
              const started = performance.now();
              const globalCfg = store.getTavernModelConfig();
              const sysCfg = { ...useAppStore.getState().llmConfig };
              const profiles = loadTavernConnectionProfiles();
              const matchedProfile = profileId === '__current__' ? null : profiles.find((p) => p.id === profileId) || null;
              if (profileId !== '__current__' && !matchedProfile) throw new Error('该连接方案已删除，请重新选择');
              const chanCfg = matchedProfile
                ? applyConnectionProfileToConfig(matchedProfile)
                : resolveCardEffectiveModelConfig(activeCard, globalCfg).config;
              const isCustom = chanCfg.provider === 'custom';
              if (chanCfg.provider === 'dzmm') throw new Error('模型擂台暂不支持 DZMM 角色通道，请选择其他连接方案');
              const modelName = isCustom ? chanCfg.model : sysCfg.model;
              const modelLabel = matchedProfile ? `${matchedProfile.name} (${modelName})` : modelName;
              const recentHistory = messagesRef.current
                .filter((m: any) => !m.hiddenFromAi)
                .slice(-24)
                .map((m: any) => ({
                  id: m.id,
                  role: m.role,
                  content: immersiveHistoryText(m.content),
                  timestamp: m.timestamp,
                }));
              recentHistory.push({ id: `arena_u_${Date.now()}`, role: 'user', content: testPrompt, timestamp: Date.now() });
              const baseSys = [
                `你是「${activeCard.nickname || activeCard.name}」。`,
                activeCard.description ? `【角色设定】\n${activeCard.description}` : '',
                activeCard.personality ? `【性格特征】\n${activeCard.personality}` : '',
                activeCard.scenario ? `【当前场景】\n${activeCard.scenario}` : '',
                activeCard.systemPromptAddon || '',
              ].filter(Boolean).join('\n\n');
              const client = new LLMClient({
                ...sysCfg,
                apiKey: isCustom ? chanCfg.apiKey : sysCfg.apiKey,
                baseUrl: isCustom ? chanCfg.baseUrl : sysCfg.baseUrl,
                model: isCustom ? chanCfg.model : sysCfg.model,
                temperature: generationConfig.temperature,
                selectedPersonaId: 'custom',
              }, {
                hardwareToolsEnabled: false,
                generation: {
                  topP: generationConfig.topP,
                  maxTokens: generationConfig.maxTokens,
                  historyMessages: recentHistory.length,
                  ...(isCustom ? { protocol: chanCfg.protocol } : {}),
                },
              });
              const res = await client.sendMessage(recentHistory as any, [], baseSys, signal);
              return {
                content: sanitizeTavernVisibleContent(res.reply || '', false),
                thinking: res.thinking,
                modelLabel,
                latencyMs: Math.max(1, Math.round(performance.now() - started)),
              };
            }}
            onAdoptResult={async ({ userPrompt, winner, runnerUp, keepBothAsSwipes, isCurrent }) => {
              const owner = captureHistoryWrite();
              const stillCurrent = () => Boolean(owner?.stillCurrent()) && isCurrent() && store.getActiveCard().id === activeCard.id;
              if (!owner || !stillCurrent()) return '对话已变化，未采纳，请重新开始擂台';
              if (!userPrompt.trim() || winner.error || !winner.content.trim()) return '擂台输入或回复为空，未采纳';
              if (keepBothAsSwipes && (!runnerUp || runnerUp.error || !runnerUp.content.trim() || winner.content.trim() === runnerUp.content.trim())) {
                return '没有两条不同的有效回复，可单独采纳其中一条';
              }
              const now = Date.now();
              const userMsg: ChatMsg = {
                id: createMessageId('arena_user'),
                role: 'user',
                content: userPrompt,
                timestamp: now,
              };
              const toSwipeInfo = (output: typeof winner) => ({
                thinking: output.thinking,
                model: output.modelLabel,
                usage: { model: output.modelLabel, latencyMs: output.latencyMs },
                timestamp: now + 1,
              });
              const other = keepBothAsSwipes ? runnerUp : undefined;
              const aiMsg: ChatMsg = {
                id: createMessageId('arena_ai'),
                role: 'assistant',
                content: winner.content,
                timestamp: now + 1,
                ...(other ? {
                  candidateReplies: [winner.content, other.content],
                  activeCandidateIndex: 0,
                  swipeInfo: [toSwipeInfo(winner), toSwipeInfo(other)],
                } : {}),
                thinking: winner.thinking,
                usage: toSwipeInfo(winner).usage,
              };
              const nextMsgs = [...owner.history, userMsg, aiMsg];
              if (!tavernMessagesFitStorage(nextMsgs)) return '采纳结果超过存储上限或无法完整保存，原对话未改动';
              if (!await commitActiveConversation(owner.library, nextMsgs, stillCurrent)) {
                return '采纳结果未能保存，原对话未提交修改';
              }
              showFeatureNotice(other ? '已采纳双模型回复并保留为两条 Swipe' : '已采纳「' + winner.modelLabel + '」的回复');
              return null;
            }}
          />
        </React.Suspense>
      )}
      {showChatTransferModal && (
        <React.Suspense fallback={null}>
          <TavernChatTransferModal
            open={showChatTransferModal}
            onClose={() => setShowChatTransferModal(false)}
            sourceCard={activeCard}
            allCards={store.getCards()}
            messages={messages}
            memorySummary={memoryState.summaryValid !== false ? memoryState.summary : undefined}
            variables={chatVariables}
            onConfirmTransfer={async ({ targetCard, messages: transferredMsgs, memorySummary, variables, rewrittenMessages }) => {
              const source = captureHistoryWrite();
              if (!source || source.history !== messages) return '源对话已变化，请重新打开转档';
              const targetId = targetCard.id;
              const targetExists = () => store.getCards().some((card: any) => card.id === targetId);
              const stillCurrent = () => source.stillCurrent() && store.getActiveCard().id === activeCard.id && targetExists();
              if (targetId === activeCard.id || !stillCurrent()) return '源角色或目标角色已变化，未转档';
              if (!transferredMsgs.length || !tavernMessagesFitStorage(transferredMsgs)) {
                return '转档内容无法完整保存（可能超限或改名后候选重复），未修改目标对话';
              }
              if (store.hasPendingSessionWrite(targetId)) return '目标对话正在保存，请稍后重试';
              const existingTargetMsgs = (await store.getSessionAsync(targetId)) || [];
              const snapshot = JSON.stringify(existingTargetMsgs);
              const targetLibrary = await loadBranchLibraryAsync(targetId, store.getMemory(targetId), existingTargetMsgs);
              if (!stillCurrent()) return '源角色或目标角色已变化，未转档';
              let nextLibrary = startFreshBranchSession(targetLibrary);
              if (nextLibrary.sessions.length <= targetLibrary.sessions.length) {
                return '目标角色分支数已满，未修改原有分支';
              }
              if (existingTargetMsgs.length) {
                const backup = await store.saveChatArchiveAsync(
                  targetId,
                  existingTargetMsgs,
                  'auto',
                  '跨角色转档前自动备份 · ' + existingTargetMsgs.length + '楼',
                  { branchMemory: archiveBranchSnapshot(targetLibrary, existingTargetMsgs) },
                  { preserveExisting: true, preserveFullMessages: true },
                );
                if (!backup) return '目标对话备份未能完整保存，未修改目标对话';
              }
              if (memorySummary?.trim()) {
                nextLibrary = replaceActiveBranchMemory(nextLibrary, {
                  ...projectBranchMemory(nextLibrary), summary: memorySummary, summaryValid: true,
                });
              }
              if (variables) nextLibrary = setActiveSessionVariables(nextLibrary, variables);
              const latest = (await store.getSessionAsync(targetId)) || [];
              if (!stillCurrent() || store.hasPendingSessionWrite(targetId) || JSON.stringify(latest) !== snapshot) {
                return '转档期间会话发生变化，未覆盖目标对话';
              }
              const saved = await store.commitConversationSnapshot(targetId, transferredMsgs, nextLibrary, stillCurrent);
              if (!saved) return '转档保存失败，未替换目标对话';
              showFeatureNotice('🔁 已转档 ' + transferredMsgs.length + ' 楼至「' + (targetCard.nickname || targetCard.name) + '」的新分支（改写角色名 ' + rewrittenMessages + ' 条）');
              return null;
            }}
          />
        </React.Suspense>
      )}
      {showV3AssetsModal && activeCard.v3Assets && (
        <React.Suspense fallback={null}>
          <TavernV3AssetsModal
            open={showV3AssetsModal}
            onClose={() => setShowV3AssetsModal(false)}
            cardName={activeCard.nickname || activeCard.name}
            v3Assets={activeCard.v3Assets}
            onSetWallpaper={async (url, assetName) => {
              if (await store.patchCardInPlaceAsync(activeCard.id, { sceneWallpaper: url })) {
                showFeatureNotice(`🖼️ 已将 V3 资产「${assetName}」设为当前角色场景壁纸`);
              }
            }}
            onSetAvatar={async (url, assetName) => {
              if (await store.patchCardInPlaceAsync(activeCard.id, { avatar: url })) {
                showFeatureNotice(`👤 已将 V3 资产「${assetName}」设为当前角色头像`);
              }
            }}
            onBindEmotion={async (emotion, url, assetName) => {
              const nextExpr = { ...(activeCard.expressions || {}), [emotion]: url };
              if (await store.patchCardInPlaceAsync(activeCard.id, { expressions: nextExpr })) {
                showFeatureNotice(`✨ 已将 V3 资产「${assetName}」绑定到 [${emotion}] 表情槽`);
              }
            }}
          />
        </React.Suspense>
      )}
    </>
  );
};
