// Wave 63 (Batch 5 slimming): Dynamic slash command executor extracted from TavernChatTab.tsx
import {
  CANONICAL_TAVERN_EMOTION_MAP,
  deduceTavernEmotion,
  parseLlmEmotionLabel,
} from '../../core/tavern/tavernEmotions';
import {
  SCENE_SOUNDS,
  resolveSceneSoundByName,
} from '../../core/tavern/sceneAudio';
import {
  TAVERN_REPLY_LENGTH_META,
} from '../../core/tavern/tavernReplyLength';
import type React from 'react';
import type {
  TavernCharacterCard,
} from '../../core/tavern/tavernTypes';
import type {
  TavernChatArchive,
  TavernStore,
} from '../../core/tavern/tavernData';
import type { TavernSceneBackground } from '../../core/tavern/tavernBackgrounds';
import type {
  TavernHardwareOrigin,
} from '../../core/tavern/tavernHardwareDispatch';
import {
  type TavernImagineMode,
  composeImaginePrompt,
  parseImagineSlashArg,
  resolveActiveTavernImageStyle,
} from '../../core/tavern/tavernImageModes';
import type {
  TavernRewriteStyle,
} from '../../core/tavern/tavernWorkshopRuntime';
import type {
  TavernSlashScriptHost,
  TavernSlashScriptResult,
} from '../../core/tavern/tavernSlashCommands';
import type { ChatMsg } from './TavernChatTab';
import {
  type TavernVariableMap,
  mergeTavernVariables,
  normalizeTavernVariables,
} from '../../core/tavern/tavernVariables';
import {
  activeBranchSession,
  archiveBranchSnapshot,
} from '../../core/tavern/tavernBranchMemory';
import {
  appendQuickWorldbookEntry,
  findWorldbookEntryByQuery,
  findWorldbookEntryForDeletion,
  getWorldbookTimedEffectTurns,
  loadTavernWorldbooks,
  saveTavernWorldbooks,
  setWorldbookTimedEffectTurns,
  updateWorldbookEntryContent,
} from '../../core/tavern/tavernWorldbooks';
import {
  applyStRegexScripts,
  applyTavernRegexPresetByQuery,
  isCardScopedRegexMuted,
  loadGlobalStRegexScripts,
  loadTavernRegexPresets,
  saveGlobalStRegexScripts,
} from '../../core/tavern/tavernRegexScripts';
import {
  buildAutoChatTitlePrompt,
  computeChatPerformanceTelemetry,
  extractFloorRangeMessages,
  formatPerformanceTelemetrySummary,
  parseAutoChatTitleReply,
} from '../../core/tavern/tavernChatBackups';
import {
  buildChapterToc,
  loadChatChapterMarks,
} from '../../core/tavern/tavernChapters';
import {
  buildTavernTranslationPrompt,
  cleanTranslatedOutput,
  loadTavernTranslationConfig,
} from '../../core/tavern/tavernTranslator';
import {
  buildTrackerUpdatePrompt,
  parseTrackerUpdateJson,
  saveTavernSceneTracker,
} from '../../core/tavern/tavernSceneTracker';
import {
  clearOneShotGuidedPrompt,
  setOneShotGuidedPrompt,
} from '../../core/tavern/tavernGuidedGen';
import {
  createQuickReplyProgrammatically,
  findQuickReplyByTarget,
  loadTavernQuickReplySets,
  saveTavernQuickReplySets,
  toggleChatScopedQuickReplySet,
} from '../../core/tavern/tavernQuickReplies';
import {
  estimateTavernTokenCount,
  getLatestTavernContinuableAssistant,
  isTavernModelHistoryMessage,
  resolveCardGenerationConfig,
} from '../../core/tavern/tavernMemory';
import {
  getChatLockedPersonaId,
  setChatLockedPersonaId,
} from '../../core/tavern/tavernPlayerPresets';
import {
  immersiveBodyText,
  immersiveHistoryText,
} from '../../core/tavern/immersiveEnvelope';
import {
  loadTavernBackgrounds,
} from '../../core/tavern/tavernBackgrounds';
import {
  loadTavernConnectionProfiles,
} from '../../core/tavern/tavernConnectionProfiles';
import {
  loadTavernJailbreakConfig,
  resolveActiveTavernJailbreakPreset,
  saveTavernJailbreakConfig,
} from '../../core/tavern/tavernJailbreak';
import {
  normalizeTavernAuthorNote,
} from '../../core/tavern/tavernAuthorNote';
import {
  pickRandomBackgroundInFolder,
} from '../../core/tavern/tavernWallpaperFilters';
import {
  loadChatExampleOverride,
  loadChatFieldOverrides,
  loadChatSystemPromptOverride,
  resolveCardEffectiveModelConfig,
  saveChatExampleOverride,
  saveChatFieldOverride,
  saveChatSystemPromptOverride,
} from '../../core/tavern/tavernCardOverrides';
import {
  saveTavernGroupChatSettings,
} from '../../core/tavern/tavernGroupChat';
import {
  saveTavernNotepad,
} from '../../core/tavern/tavernNotepad';
import {
  saveTavernPersonaOverlay,
} from '../../core/tavern/tavernPersonaOverlay';
import {
  setCardActiveCostume,
} from '../../core/tavern/tavernCostumes';
import {
  stripThinkingArtifacts,
} from '../../core/tavern/tavernTextSanitizer';
import {
  useAppStore,
} from '../../store/useAppStore';

export interface TavernSlashExecutorContext extends Record<string, any> {
  store: TavernStore;
  activeCard: TavernCharacterCard;
  availableCards: TavernCharacterCard[];
  groupParticipants: TavernCharacterCard[];
  messagesRef: React.MutableRefObject<ChatMsg[]>;
  archives: TavernChatArchive[];
  sceneBackgrounds: TavernSceneBackground[];
  mutedGroupIds: string[];
  lastTriggeredWorldbookEntries: Array<{ bookName: string; entryName: string; constant?: boolean; preview: string }>;
  setMessages: React.Dispatch<React.SetStateAction<ChatMsg[]>>;
  setGenerationConfigVersion: React.Dispatch<React.SetStateAction<number>>;
  setExternalConfigVersion: React.Dispatch<React.SetStateAction<number>>;
  setPersonaSwitcherVersion: React.Dispatch<React.SetStateAction<number>>;
  setWiTimedVersion: React.Dispatch<React.SetStateAction<number>>;
  setWiHudExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  executeTavernSlashScript: (rawScript: string, host: TavernSlashScriptHost) => Promise<TavernSlashScriptResult>;
}

export const runTavernSlashExecutor = async (
  ctx: TavernSlashExecutorContext,
  candidateSlashText: string,
  clearInput: boolean,
  origin: TavernHardwareOrigin = 'manual',
): Promise<string | undefined> => {
  const {
    activeArchiveId,
    activeCard,
    activeCardIdRef,
    appendSafeSceneReplies,
    appendScopedSlashNote,
    applyChatConnectionProfile,
    arcBeatsState,
    archives,
    authorNoteState,
    availableCards,
    branchLibraryRef,
    captureHardwareScope,
    captureHistoryWrite,
    characterStatsState,
    chatVariables,
    clueBoardState,
    contextCutoffInfo,
    continueAssistantMessage,
    contractsLedgerState,
    copyMessage,
    createEmptyDirectorStageCue,
    createMessageId,
    deleteAssistantCandidate,
    directorStageCueRef,
    effectiveSceneWallpaper,
    effectiveSceneWallpaperBlur,
    effectiveSceneWallpaperFit,
    effectiveSceneWallpaperOverlay,
    executeTavernSlashScript: _rawExecuteTavernSlashScript,
    factionsState,
    forkBranchFromMessage,
    generateSafeSceneReply,
    getGuidedSessionKey,
    groupChatSettings,
    groupParticipants,
    groupReplyStrategy,
    handleCutFromIndex,
    handleDeleteRecentMessages,
    handleEditMessageThinking,
    handleRunImagine,
    handleSend,
    handleSlashDataBankOp,
    handleSpeak,
    impersonatePlayerReply,
    inWorldMessagesState,
    input,
    inventoryState,
    isGroupScene,
    isLoading,
    isLoadingRef,
    isSlashNoteScopeCurrent,
    jailbreakModelId,
    lastTriggeredWorldbookEntries,
    loadTavernWorkshopRuntimeMod,
    locateMessage,
    locationMapState,
    lockedPersonaId,
    memoryState,
    mergeArchiveIntoCurrent,
    messagesRef,
    milestonesState,
    mutedGroupIds,
    narrativeStyleState,
    noteMemorySourcesChanged,
    notepadState,
    onSelectCard,
    openSlashButtonsDialog,
    openSlashInputDialog,
    persistChapterMark,
    persistGroupOptions,
    persistMemory,
    personaOverlayState,
    plotOracleState,
    reasoningCollapsedRef,
    recordAutoBackupBeforeMutation,
    refreshArchives,
    regenerateAssistantMessage,
    requestControllerRef,
    resolveSpeakerModelConfig,
    restoreArchive,
    runMemorySummary,
    runMessageRewriteAsSwipe,
    runTavernHardwareSlashCommand,
    runTavernTextModel,
    runUpgradePlayerDraft,
    saveMessageCheckpoint,
    saveScopedArchiveTitle,
    sceneAudio,
    sceneBackgrounds,
    sceneTrackerState,
    selectAssistantCandidate,
    setActiveArchiveId,
    setArcBeatsState,
    setArenaSeedPrompt,
    setAuthorNoteDraft,
    setAuthorNoteState,
    setCardWallpaperOverride,
    setCharacterStatsState,
    setChatSysPromptDraft,
    setChatSysPromptMode,
    setChatSysPromptOverrideState,
    setClueBoardState,
    setContractsLedgerState,
    setDirectorStageCue,
    setExternalConfigVersion,
    setFactionsState,
    setGenerationConfigVersion,
    setGroupChatSettings,
    setGuidedPromptState,
    setInWorldMessagesState,
    setInput,
    setInventoryState,
    setIsLoading,
    setJailbreakConfig,
    setLocationMapState,
    setLockedPersonaId,
    setMessages,
    setMilestonesState,
    setNarrativeStyleState,
    setNotepadState,
    setPersonaOverlayState,
    setPersonaSwitcherVersion,
    setPlotOracleState,
    setQuoteCardTarget,
    setSceneTrackerState,
    setShowArcBeatsModal,
    setShowArchives,
    setShowChapterCollapseModal,
    setShowChapterTocBar,
    setShowCharacterBioModal,
    setShowCharacterStatsModal,
    setShowChatTransferModal,
    setShowClueBoardModal,
    setShowCommandPalette,
    setShowContractsLedgerModal,
    setShowDiceTrayModal,
    setShowDirectiveBar,
    setShowFactionsModal,
    setShowGalleryModal,
    setShowGroupModal,
    setShowGroupRelationsModal,
    setShowHotkeyHelpModal,
    setShowInWorldMessagesModal,
    setShowInventoryModal,
    setShowLocationMapModal,
    setShowMilestonesModal,
    setShowModelArenaModal,
    setShowNarrativeStyleModal,
    setShowNovelReaderModal,
    setShowOutputBlueprintModal,
    setShowPhraseSnippetsModal,
    setShowPlotOracleModal,
    setShowPsychProfileModal,
    setShowQuickPersonaModal,
    setShowSlopInspectorModal,
    setShowSpeechStyleModal,
    setShowStatusEffectsModal,
    setShowStoryChoicesModal,
    setShowTimelineModal,
    setShowTrackerModal,
    setShowWardrobeModal,
    setShowWordBanModal,
    setShowWorldClockModal,
    setShowWorldbookRecommender,
    setShowWritingAnalyticsModal,
    setStatusEffectsState,
    setSwipeCompareMessageId,
    setSyncingTracker,
    setWardrobeState,
    setWiHudExpanded,
    setWiTimedVersion,
    setWordBanState,
    setWorldClockState,
    showFeatureNotice,
    slashScriptDepthRef,
    startNewConversation,
    statusEffectsState,
    store,
    switchAssistantCandidate,
    toggleScopedContextPin,
    trackAuxController,
    triggerGroupMemberSpeak,
    updateChatVariables,
    updateGroupParticipants,
    updateScopedPrivateNote,
    wallpaperFilters,
    wardrobeState,
    wordBanState,
    worldClockState,
  } = ctx;
  const executeTavernSlashScript: (
    rawScript: string,
    host: TavernSlashScriptHost,
  ) => Promise<TavernSlashScriptResult> = _rawExecuteTavernSlashScript;
      if (isLoadingRef.current || requestControllerRef.current) return '请等待当前回复完成';
      if (slashScriptDepthRef.current >= 2) return '已有命令正在执行';
      slashScriptDepthRef.current += 1;
      let liveInputDraft = clearInput ? '' : input;
      if (clearInput) setInput('');
      const hardwareScope = captureHardwareScope(origin);
      const slashOwnerBranchId = branchLibraryRef.current?.activeSessionId || 'main';
      const slashActiveSess = branchLibraryRef.current ? activeBranchSession(branchLibraryRef.current) : null;
      let liveVars: TavernVariableMap = slashActiveSess?.variables ? normalizeTavernVariables(slashActiveSess.variables) : { ...chatVariables };
      let liveNotepad = notepadState;
      let liveAuthorNote = authorNoteState;
      try {
      const { buildTavernWorkshopSlashHost } = await import('./tavernWorkshopSlashHost');
      const workshopSlashHost = buildTavernWorkshopSlashHost({
        cardId: activeCard.id,
        charDisplayName: activeCard.nickname || activeCard.name,
        loadWorkshopRuntime: loadTavernWorkshopRuntimeMod,
        getMessages: () => messagesRef.current,
        getDirectorStageCue: () => directorStageCueRef.current,
        setDirectorStageCue: (nextCue) => {
          directorStageCueRef.current = nextCue;
          setDirectorStageCue(nextCue);
        },
        createEmptyDirectorStageCue,
        initialStates: {
          worldClock: worldClockState,
          plotOracle: plotOracleState,
          inventory: inventoryState,
          clueBoard: clueBoardState,
          wordBan: wordBanState,
          narrativeStyle: narrativeStyleState,
          arcBeats: arcBeatsState,
          locationMap: locationMapState,
          wardrobe: wardrobeState,
          factions: factionsState,
          statusEffects: statusEffectsState,
          inWorldMessages: inWorldMessagesState,
          contractsLedger: contractsLedgerState,
          milestones: milestonesState,
        },
        setters: {
          setWorldClockState,
          setPlotOracleState,
          setInventoryState,
          setClueBoardState,
          setWordBanState,
          setNarrativeStyleState,
          setArcBeatsState,
          setLocationMapState,
          setWardrobeState,
          setFactionsState,
          setStatusEffectsState,
          setInWorldMessagesState,
          setContractsLedgerState,
          setMilestonesState,
          setShowWorldClockModal,
          setShowDirectiveBar,
          setShowPlotOracleModal,
          setShowWritingAnalyticsModal,
          setShowInventoryModal,
          setShowClueBoardModal,
          setShowWordBanModal,
          setShowNarrativeStyleModal,
          setShowArcBeatsModal,
          setShowLocationMapModal,
          setShowWardrobeModal,
          setShowSpeechStyleModal,
          setShowFactionsModal,
          setShowStatusEffectsModal,
          setShowInWorldMessagesModal,
          setShowContractsLedgerModal,
          setShowPsychProfileModal,
          setShowMilestonesModal,
          setShowOutputBlueprintModal,
        },
      });
      const result = await executeTavernSlashScript(candidateSlashText, {
        ...workshopSlashHost,
        dataBankCardId: activeCard.id,
        sessionKey: `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`,
        charName: activeCard.nickname || activeCard.name,
        userName: store.getTavernModelConfig().userName || '旅人',
        allowDeviceTime: store.getGenerationConfig().allowAiReadDeviceTime === true,
        cutFromIndex: handleCutFromIndex,
        deleteRecent: handleDeleteRecentMessages,
        getVariables: () => liveVars,
        updateVariables: (patch) => {
          liveVars = mergeTavernVariables(liveVars, patch);
          updateChatVariables(patch);
        },
        flushVariables: () => {
          liveVars = {};
          updateChatVariables({}, true);
        },
        notice: (msg) => showFeatureNotice(msg),
        executeHardwareCommand: (tool, args) => runTavernHardwareSlashCommand(tool, args, hardwareScope),
        dataBankOp: typeof handleSlashDataBankOp === 'function' ? handleSlashDataBankOp : undefined,
        imagineScene: async (rawArg) => {
          const parsed = typeof parseImagineSlashArg === 'function'
            ? parseImagineSlashArg(rawArg)
            : { mode: 'last' as TavernImagineMode, freeSubject: rawArg };
          const style = typeof resolveActiveTavernImageStyle === 'function'
            ? resolveActiveTavernImageStyle()
            : null;
          const lastAi = [...messagesRef.current].reverse().find((m) => m.role === 'assistant');
          const composed = typeof composeImaginePrompt === 'function'
            ? composeImaginePrompt({
                mode: parsed.mode,
                cardId: activeCard.id,
                charName: activeCard.nickname || activeCard.name,
                charDescription: activeCard.description,
                scenario: activeCard.scenario,
                lastMessage: lastAi ? immersiveBodyText(lastAi.content) : activeCard.firstMessage,
                userPersona: store.getPlayerProfile().identity,
                freeSubject: parsed.freeSubject,
                stylePreset: style,
              })
            : { prompt: parsed.freeSubject || activeCard.name, negativePrompt: '' };
          await handleRunImagine({
            mode: parsed.mode,
            prompt: composed.prompt,
            negativePrompt: composed.negativePrompt,
            styleName: style?.name || '默认画风',
            setAsWallpaper: parsed.mode === 'background',
          });
          return '已触发多模式伴聊画图';
        },
        setInput: (text) => {
          liveInputDraft = text;
          setInput(text);
        },
        speakText: (text) => handleSpeak(text, activeCard.id),
        popup: (text) => showFeatureNotice(text),
        getBias: () => store.getGenerationConfig().userPromptBias || '',
        setBias: (bias) => {
          const cur = store.getGenerationConfig();
          store.saveGenerationConfig({ ...cur, userPromptBias: bias || undefined });
          setGenerationConfigVersion((v) => v + 1);
        },
        toggleCustomCss: (mode) => {
          const cur = store.getGenerationConfig();
          const currentEnabled = cur.enableCustomCss !== false;
          const nextEnabled = mode === 'on' ? true : mode === 'off' ? false : !currentEnabled;
          store.saveGenerationConfig({ ...cur, enableCustomCss: nextEnabled ? undefined : false });
          setGenerationConfigVersion((v) => v + 1);
          return nextEnabled ? 'on' : 'off';
        },
        getNotepad: () => liveNotepad.content,
        setNotepad: (content) => {
          const saved = saveTavernNotepad(activeCard.id, { ...liveNotepad, content, updatedAt: Date.now() });
          liveNotepad = saved;
          setNotepadState(saved);
        },
        getAuthorNote: () => liveAuthorNote.note,
        setAuthorNote: (noteText) => {
          const nextAn = { ...liveAuthorNote, enabled: Boolean(noteText.trim()), note: noteText };
          const savedAn = store.saveAuthorNote(activeCard.id, nextAn);
          if (savedAn) {
            liveAuthorNote = savedAn;
            setAuthorNoteState(savedAn);
            setAuthorNoteDraft(savedAn);
          }
        },
        createBranch: async (title) => {
          const anchor = messagesRef.current[messagesRef.current.length - 1];
          if (anchor) await forkBranchFromMessage(anchor, title);
        },
        getCharacterField: (field) => {
          if (field === 'name') return activeCard.nickname || activeCard.name || '';
          if (field === 'description') return activeCard.description || '';
          if (field === 'personality') return activeCard.personality || '';
          if (field === 'scenario') return activeCard.scenario || '';
          if (field === 'first_mes' || field === 'firstmessage') return activeCard.firstMessage || '';
          if (field === 'notes' || field === 'creator_notes') return activeCard.creatorNotes || '';
          if (field === 'system' || field === 'systemprompt') return activeCard.systemPromptAddon || '';
          if (field === 'version') return activeCard.characterVersion || '';
          if (field === 'tags') return (activeCard.tags || []).join(', ') || activeCard.tag || '';
          return '';
        },
        setCharacterField: async (field, value) => {
          const patch: Partial<TavernCharacterCard> = {};
          if (field === 'notes' || field === 'creator_notes') patch.creatorNotes = value.slice(0, 8_000);
          else if (field === 'scenario') patch.scenario = value.slice(0, 12_000);
          else if (field === 'personality') patch.personality = value.slice(0, 12_000);
          else if (field === 'description') patch.description = value.slice(0, 16_000);
          else if (field === 'system' || field === 'systemprompt') patch.systemPromptAddon = value.slice(0, 8_000);
          else return false;
          const { recordCardRevision } = await import('../../core/tavern/tavernCardRevisions');
          recordCardRevision(activeCard, `/char-set ${field}`);
          return await store.patchCardInPlaceAsync(activeCard.id, patch);
        },
        listCheckpoints: () => {
          const lib = branchLibraryRef.current;
          const sessions = lib?.sessions || [];
          const branchLines = sessions.map((s: any) => `${s.sessionId === lib?.activeSessionId ? '★ ' : ''}分支 ${s.sessionId}`);
          const archLines = archives.slice(0, 10).map((a) => `${a.kind === 'checkpoint' ? '🚩 ' : ''}存档「${a.title}」(${a.messages.length}楼)`);
          const combined = [...branchLines, ...archLines];
          return combined.length > 0 ? combined.join('\n') : '当前仅有主线分支';
        },
        jumpCheckpoint: async (query) => {
          const checkpoints = archives.filter((a) => a.kind === 'checkpoint');
          const pool = checkpoints.length > 0 ? checkpoints : archives;
          if (pool.length === 0) return null;
          const idxNum = Number(query);
          let matched: TavernChatArchive | undefined;
          if (Number.isInteger(idxNum) && idxNum >= 1 && idxNum <= pool.length) {
            matched = pool[idxNum - 1];
          } else {
            const q = query.toLowerCase();
            matched = pool.find((a) => a.title.toLowerCase().includes(q));
          }
          if (!matched) return null;
          const ok = await restoreArchive(matched);
          return ok ? matched.title : null;
        },
        setGuidedPrompt: (text, mode = 'send') => {
          const k = getGuidedSessionKey();
          if (!text.trim()) {
            clearOneShotGuidedPrompt(k);
            setGuidedPromptState(null);
            return;
          }
          const saved = setOneShotGuidedPrompt(k, { text, mode });
          setGuidedPromptState(saved);
        },
        getLastReasoning: () => {
          const lastAi = [...messagesRef.current].reverse().find((m) => m.role === 'assistant');
          return lastAi?.thinking || '';
        },
        setLastReasoning: async (text) => {
          const lastAi = [...messagesRef.current].reverse().find((m) => m.role === 'assistant');
          return lastAi ? handleEditMessageThinking(lastAi.id, text) : false;
        },
        switchBackgroundFolder: (folder) => {
          if ((store.getCards().find((card) => card.id === activeCard.id) ?? activeCard).sceneWallpaperLocked) return null;
          const picked = pickRandomBackgroundInFolder(folder, sceneBackgrounds, wallpaperFilters.bgFolders, effectiveSceneWallpaper);
          if (!picked) return null;
          const nextOverlay = typeof picked.overlay === 'number' ? Math.min(0.85, Math.max(0.2, picked.overlay / 100)) : effectiveSceneWallpaperOverlay;
          setCardWallpaperOverride({
            wallpaper: picked.imageUrl,
            overlay: nextOverlay,
            fit: picked.fit || effectiveSceneWallpaperFit,
            blur: typeof picked.blur === 'number' ? picked.blur : effectiveSceneWallpaperBlur,
          });
          return picked.name;
        },
        setChatSystemPromptOverride: (text, mode = 'append') => {
          const sessId = branchLibraryRef.current?.activeSessionId || 'main';
          const saved = saveChatSystemPromptOverride(activeCard.id, sessId, text ? { text, mode } : null);
          setChatSysPromptOverrideState(saved);
          setChatSysPromptDraft(saved?.text || '');
          setChatSysPromptMode(saved?.mode || 'append');
          return saved
            ? `已设置本会话系统提示词覆盖（${saved.mode === 'replace' ? '完整覆写' : '追加模式'}，${saved.text.length} 字）`
            : '已清除本会话独立系统提示词覆盖';
        },
        getChatSystemPromptOverrideText: () => {
          const sessId = branchLibraryRef.current?.activeSessionId || 'main';
          return loadChatSystemPromptOverride(activeCard.id, sessId)?.text || '';
        },
        getChatExampleOverrideText: () => {
          const sessId = branchLibraryRef.current?.activeSessionId || 'main';
          return loadChatExampleOverride(activeCard.id, sessId)?.text || '';
        },
        manageChatFieldOverride: (field, action, value) => {
          const sessId = branchLibraryRef.current?.activeSessionId || 'main';
          if (action === 'get') {
            return loadChatFieldOverrides(activeCard.id, sessId)?.[field] || '';
          }
          if (action === 'clear') {
            saveChatFieldOverride(activeCard.id, sessId, field, null);
            return '';
          }
          const saved = saveChatFieldOverride(activeCard.id, sessId, field, value || '');
          const label = field === 'personality' ? '性格覆写' : field === 'scenario' ? '场景覆写' : '旁白显示名';
          return saved?.[field] ? `已更新本会话${label}（${saved[field]!.length} 字）` : `已清除本会话${label}`;
        },
        switchCharacterDescriptionVariant: async (query) => {
          const [{ findDescriptionVariantByQuery, buildCardPatchFromDescriptionVariant }, { recordCardRevision }] = await Promise.all([
            import('../../core/tavern/tavernAlternateDescriptions'),
            import('../../core/tavern/tavernCardRevisions'),
          ]);
          const matched = findDescriptionVariantByQuery(activeCard.id, query);
          if (!matched) return null;
          recordCardRevision(activeCard, `/desc-switch ${matched.name}`);
          const ok = await store.patchCardInPlaceAsync(activeCard.id, buildCardPatchFromDescriptionVariant(matched));
          return ok ? matched.name : null;
        },
        switchSceneBgm: async (query) => {
          const resolved = resolveSceneSoundByName(query);
          if (!resolved) return null;
          if (resolved === 'off') {
            sceneAudio.stop();
            return '🔇 已关闭场景氛围音景';
          }
          await sceneAudio.switchSound(resolved);
          return `🎵 已切换场景氛围音景：${SCENE_SOUNDS[resolved]}`;
        },
        openModelArena: (seed) => {
          setArenaSeedPrompt(seed || liveInputDraft.trim());
          setShowModelArenaModal(true);
        },
        openChatTransfer: () => {
          setShowChatTransferModal(true);
        },
        triggerSummarize: async () => {
          await runMemorySummary(messagesRef.current, memoryState);
        },
        switchPreset: (query) => {
          const curJb = loadTavernJailbreakConfig();
          if (!query) {
            const activeP = resolveActiveTavernJailbreakPreset(curJb, jailbreakModelId).preset;
            return activeP ? `当前预设：${activeP.name}（${curJb.enabled ? '已启用' : '已关闭'}）` : '当前未启用任何破甲预设';
          }
          if (/^(?:off|none|关闭)$/i.test(query)) {
            const savedJb = saveTavernJailbreakConfig({ ...curJb, enabled: false });
            setJailbreakConfig(savedJb);
            return '已关闭破甲/编排预设';
          }
          const lowerQ = query.toLowerCase();
          const matched = curJb.presets.find((p) => p.name.toLowerCase().includes(lowerQ) || p.id.toLowerCase() === lowerQ);
          if (!matched) return `未找到包含「${query}」的预设（共 ${curJb.presets.length} 套）`;
          const savedJb = saveTavernJailbreakConfig({ ...curJb, enabled: true, activePresetId: matched.id });
          setJailbreakConfig(savedJb);
          return `已切换并启用预设：${matched.name}`;
        },
        updateGenerationParam: (param, value) => {
          const cur = store.getGenerationConfig();
          if (value === undefined) {
            return `当前 ${param} = ${cur[param]}`;
          }
          const saved = store.saveGenerationConfig({ ...cur, presetId: 'custom', [param]: value });
          setGenerationConfigVersion((v) => v + 1);
          return saved ? `已更新 ${param} = ${saved[param]}` : `更新 ${param} 失败`;
        },
        managePersonaOp: (op) => {
          const profile = store.getPlayerProfile();
          const personaSessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
          if (op.action === 'create') {
            const name = (op.name || '').trim();
            if (!name) return '请指定要创建的人设名称';
            const desc = (op.description || '').trim();
            const created = store.upsertPlayerPreset({
              name,
              description: desc || name,
              prompt: desc || name,
              enabled: true,
            });
            if (!created) return '创建人设失败（可能已达数量上限）';
            setPersonaSwitcherVersion((v) => v + 1);
            return `🎭 已创建并启用玩家人设「${created.name}」`;
          }
          if (op.action === 'update') {
            const q = (op.name || '').trim().toLowerCase();
            const target = (q
              ? profile.presets.find((p) => p.name.toLowerCase() === q || p.name.toLowerCase().includes(q))
              : null)
              || (lockedPersonaId ? profile.presets.find((p) => p.id === lockedPersonaId) : null)
              || profile.presets.find((p) => p.enabled);
            if (!target) return q ? `未找到名为「${op.name}」的玩家人设` : '当前没有已启用或可更新的玩家人设';
            const desc = (op.description || '').trim();
            const updated = store.upsertPlayerPreset({
              ...target,
              ...(desc ? { description: desc, prompt: desc } : {}),
            });
            if (!updated) return '更新玩家人设失败';
            setPersonaSwitcherVersion((v) => v + 1);
            return `✏️ 已更新玩家人设「${updated.name}」`;
          }
          if (op.action === 'delete') {
            const q = (op.name || '').trim().toLowerCase();
            const target = q
              ? profile.presets.find((p) => p.name.toLowerCase() === q || p.name.toLowerCase().includes(q))
              : null;
            if (!target) return `未找到可删除的玩家人设「${op.name || ''}」`;
            const ok = store.deletePlayerPreset(target.id);
            if (!ok) return '删除玩家人设失败';
            if (lockedPersonaId === target.id) {
              setChatLockedPersonaId(personaSessKey, null);
              setLockedPersonaId(null);
            }
            setPersonaSwitcherVersion((v) => v + 1);
            return `🗑️ 已删除玩家人设「${target.name}」`;
          }
          // action === 'lock'
          const curLocked = getChatLockedPersonaId(personaSessKey);
          const wantLock = op.lockMode === 'on' ? true : op.lockMode === 'off' ? false : !curLocked;
          if (!wantLock) {
            setChatLockedPersonaId(personaSessKey, null);
            setLockedPersonaId(null);
            setPersonaSwitcherVersion((v) => v + 1);
            return '🔓 已解除当前会话的人设锁定';
          }
          const activePreset = (curLocked ? profile.presets.find((p) => p.id === curLocked) : null)
            || profile.presets.find((p) => p.enabled)
            || profile.presets[0];
          if (!activePreset) return '当前人设库为空，请先用 /persona-create 创建人设';
          setChatLockedPersonaId(personaSessKey, activePreset.id);
          setLockedPersonaId(activePreset.id);
          setPersonaSwitcherVersion((v) => v + 1);
          return `🔒 已将当前会话锁定为人设「${activePreset.name}」`;
        },
        setReplyLengthTarget: (target) => {
          const cur = store.getGenerationConfig();
          if (!target) {
            const currentKey = cur.replyLengthTarget || 'off';
            const meta = TAVERN_REPLY_LENGTH_META[currentKey];
            return `📏 当前篇幅目标：${meta.label}（${meta.hint}）`;
          }
          store.saveGenerationConfig({
            ...cur,
            replyLengthTarget: target === 'off' ? undefined : target,
          });
          setGenerationConfigVersion((v) => v + 1);
          const meta = TAVERN_REPLY_LENGTH_META[target];
          return `📏 已切换回复篇幅目标：${meta.label}（${meta.hint}，@D1 软引导）`;
        },
        setChatExampleOverride: (mode, text) => {
          const sessId = branchLibraryRef.current?.activeSessionId || 'main';
          if (mode === 'clear') {
            saveChatExampleOverride(activeCard.id, sessId, null);
            return '🧹 已清除本会话专属示例对话覆写（恢复继承角色卡原示例）';
          }
          const saved = saveChatExampleOverride(activeCard.id, sessId, { mode, text });
          if (!saved) return '已恢复继承角色卡默认示例对话';
          const modeLabel = mode === 'disable' ? '临时禁用示例' : mode === 'replace' ? '完整替换' : '追加示例';
          return `📝 已设置本会话示例对话覆写（${modeLabel}${saved.text ? ` · ${saved.text.length} 字` : ''}）`;
        },
        manageQuickReplyOp: (op) => {
          const sets = loadTavernQuickReplySets();
          const setFilter = op.setName?.trim().toLowerCase();
          if (op.action === 'list') {
            const matchedSets = setFilter
              ? sets.filter((s) => s.name.toLowerCase().includes(setFilter))
              : sets;
            const labels = matchedSets.flatMap((s) => s.items.map((e) => `${s.name}.${e.label}`));
            return labels.length > 0 ? labels.join(', ') : '当前没有匹配的快捷回复按钮';
          }
          if (op.action === 'update') {
            const targetLabel = (op.label || '').trim().toLowerCase();
            let updatedName = '';
            const nextSets = sets.map((s) => {
              if (setFilter && !s.name.toLowerCase().includes(setFilter)) return s;
              const nextItems = s.items.map((e) => {
                if (!updatedName && e.label.trim().toLowerCase() === targetLabel) {
                  updatedName = e.label;
                  return { ...e, message: op.message || e.message };
                }
                return e;
              });
              return { ...s, items: nextItems };
            });
            if (!updatedName) return `未找到名为「${op.label || ''}」的快捷回复按钮`;
            saveTavernQuickReplySets(nextSets);
            setExternalConfigVersion((v) => v + 1);
            return `✏️ 已更新快捷回复「${updatedName}」`;
          }
          // delete
          const delLabel = (op.label || '').trim().toLowerCase();
          let removedName = '';
          const nextSets = sets.map((s) => {
            if (setFilter && !s.name.toLowerCase().includes(setFilter)) return s;
            const filtered = s.items.filter((e) => {
              if (!removedName && e.label.trim().toLowerCase() === delLabel) {
                removedName = e.label;
                return false;
              }
              return true;
            });
            return { ...s, items: filtered };
          });
          if (!removedName) return `未找到可删除的快捷回复「${op.label || ''}」`;
          saveTavernQuickReplySets(nextSets);
          setExternalConfigVersion((v) => v + 1);
          return `🗑️ 已删除快捷回复「${removedName}」`;
        },
        manageGroupMemberOp: async ({ action, memberQuery }) => {
          const q = memberQuery.trim().toLowerCase();
          const matched = groupParticipants.find((c) =>
            c.name.toLowerCase() === q
            || (c.nickname || '').toLowerCase() === q
            || c.name.toLowerCase().includes(q)
            || (c.nickname || '').toLowerCase().includes(q),
          );
          if (!matched) return `当前群聊中未找到成员「${memberQuery}」`;
          if (action === 'disable') {
            if (mutedGroupIds.includes(matched.id)) return `成员「${matched.name}」已处于静音状态`;
            persistGroupOptions(groupReplyStrategy, [...mutedGroupIds, matched.id]);
            return `🔇 已静音群成员「${matched.name}」`;
          }
          if (action === 'enable') {
            if (!mutedGroupIds.includes(matched.id)) return `成员「${matched.name}」当前未静音`;
            persistGroupOptions(groupReplyStrategy, mutedGroupIds.filter((id) => id !== matched.id));
            return `🔊 已解除群成员「${matched.name}」静音`;
          }
          // trigger
          if (origin === 'sandbox' || origin === 'preview' || origin === 'auto_script') {
            return `已跳过脚本态触发成员「${matched.name}」`;
          }
          await appendSafeSceneReplies(messagesRef.current, [matched]);
          return `🎭 已点名群成员「${matched.name}」发言`;
        },
        setAuthorNotePlacement: ({ depth, position, frequency, role }) => {
          const nextAn = {
            ...liveAuthorNote,
            ...(typeof depth === 'number' ? { insertionDepth: Math.max(0, Math.min(20, Math.round(depth))) } : {}),
            ...(position ? { position } : {}),
            ...(typeof frequency === 'number' ? { frequency: Math.max(1, Math.min(20, Math.round(frequency))) } : {}),
            ...(role ? { role } : {}),
          };
          const savedAn = store.saveAuthorNote(activeCard.id, nextAn);
          if (savedAn) {
            liveAuthorNote = savedAn;
            setAuthorNoteState(savedAn);
            setAuthorNoteDraft(savedAn);
            return `📝 已更新作者注释注入设置（位置：${savedAn.position || 'in_chat'} · @D${savedAn.insertionDepth} · 频率每 ${savedAn.frequency} 轮 · 角色 ${savedAn.role || 'system'}）`;
          }
          return '更新作者注释位置失败';
        },
        manageChatNameOp: async ({ action, title }) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色或分支已切换，未操作存档';
          const curArch = activeArchiveId ? archives.find((archive) => archive.id === activeArchiveId) : undefined;
          if (action === 'get') return curArch?.title || (activeCard.nickname || activeCard.name) + ' · 主线对话';
          const cleanTitle = (title || '').trim().slice(0, 80);
          if (!cleanTitle) return '请提供有效的新标题';
          const owner = captureHistoryWrite();
          if (!owner) return '请等当前对话操作完成后再保存标题';
          return saveScopedArchiveTitle(owner, slashOwnerBranchId, activeArchiveId, cleanTitle, 'save');
        },
        runNamedRegex: (scriptName, inputText) => {
          const targetLower = scriptName.trim().toLowerCase();
          const activePreset = resolveActiveTavernJailbreakPreset(loadTavernJailbreakConfig(), jailbreakModelId).preset;
          const scopedMuted = isCardScopedRegexMuted(activeCard.id);
          const allScripts = [
            ...loadGlobalStRegexScripts(),
            ...(scopedMuted ? [] : (activeCard.regexScripts || [])),
            ...(activePreset?.regexScripts || []),
          ];
          const matched = allScripts.find((s) => !s.disabled && s.scriptName.trim().toLowerCase() === targetLower)
            || allScripts.find((s) => !s.disabled && s.scriptName.trim().toLowerCase().includes(targetLower));
          if (!matched) return inputText;
          return applyStRegexScripts(inputText, [matched], {
            placement: 'slash_command',
            mode: 'all',
            macroContext: { char: activeCard.nickname || activeCard.name, originalChar: activeCard.name, user: store.getTavernModelConfig().userName || '旅人', allowDeviceTime: store.getGenerationConfig().allowAiReadDeviceTime === true },
          });
        },
        switchRegexPreset: (query) => {
          if (!query) {
            const list = loadTavernRegexPresets();
            return list.length > 0
              ? `已保存正则方案（${list.length}）：${list.map((p) => p.name).join('、')}`
              : '暂无已保存的命名正则方案（可在「扩展→ST 正则」创建）';
          }
          const applied = applyTavernRegexPresetByQuery(query);
          if (!applied) return `未找到名为「${query}」的正则方案`;
          setExternalConfigVersion((v) => v + 1);
          return `🧩 已切换正则方案「${applied.presetName}」（已启用 ${applied.enabledCount} 条脚本）`;
        },
        toggleQuickReplySet: (setName, enabled) => {
          const q = setName.trim().toLowerCase();
          const sets = loadTavernQuickReplySets();
          let matchedName = '';
          const nextSets = sets.map((s) => {
            if (!matchedName && (s.name.trim().toLowerCase() === q || s.name.trim().toLowerCase().includes(q))) {
              matchedName = s.name;
              return { ...s, enabled };
            }
            return s;
          });
          if (!matchedName) return `未找到名为「${setName}」的快捷回复集合`;
          saveTavernQuickReplySets(nextSets);
          setExternalConfigVersion((v) => v + 1);
          return `${enabled ? '✅ 已启用' : '⏸️ 已停用'}快捷回复集合「${matchedName}」`;
        },
        toggleChatQuickReplySet: (setName, enabled) => {
          const sessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
          const res = toggleChatScopedQuickReplySet(loadTavernQuickReplySets(), setName, sessKey, enabled);
          if (!res.matchedName) return `未找到名为「${setName}」的快捷回复集合`;
          saveTavernQuickReplySets(res.sets);
          setExternalConfigVersion((v) => v + 1);
          return `${enabled ? '🔗 已将快捷回复集「' : '🔓 已解绑本分支快捷回复集「'}${res.matchedName}」${enabled ? '绑定到当前分支' : ''}`;
        },
        startNewChat: async () => {
          const opened = await startNewConversation();
          return opened ? '🆕 已开启新对话' : '未开启新对话：已取消或保存未完成';
        },
        applySlashCommandRegex: (text) => {
          const activePreset = resolveActiveTavernJailbreakPreset(loadTavernJailbreakConfig(), jailbreakModelId).preset;
          const scopedMuted = isCardScopedRegexMuted(activeCard.id);
          const allScripts = [
            ...loadGlobalStRegexScripts(),
            ...(scopedMuted ? [] : (activeCard.regexScripts || [])),
            ...(activePreset?.regexScripts || []),
          ];
          return applyStRegexScripts(text, allScripts, {
            placement: 'slash_command',
            mode: 'prompt',
            macroContext: { char: activeCard.nickname || activeCard.name, originalChar: activeCard.name, user: store.getTavernModelConfig().userName || '旅人', allowDeviceTime: store.getGenerationConfig().allowAiReadDeviceTime === true },
          });
        },
        sendMessage: async (text) => {
          if (origin === 'sandbox' || origin === 'preview' || origin === 'auto_script') return;
          await handleSend(text, false, origin);
        },
        insertSystemNote: async (text) => {
          const error = await appendScopedSlashNote(slashOwnerBranchId, 'narration', text);
          if (!error) showFeatureNotice('已插入旁白注记');
          return error;
        },
        impersonate: async (guidance) => {
          await impersonatePlayerReply(guidance);
        },
        continueLast: async () => {
          const lastAi = getLatestTavernContinuableAssistant(messagesRef.current);
          if (lastAi) await continueAssistantMessage(lastAi);
          else showFeatureNotice('当前回合没有可续写的角色正文，可编辑最近一条消息后重发');
        },
        setHideRecent: (count, hideFlag) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return;
          const current = messagesRef.current;
          const targetStart = Math.max(0, current.length - count);
          const next = current.map((m, idx) => (idx >= targetStart ? { ...m, hiddenFromAi: hideFlag || undefined } : m));
          messagesRef.current = next;
          setMessages(next);
          void store.saveSessionAsync(activeCard.id, next);
          noteMemorySourcesChanged(next);
          showFeatureNotice(hideFlag ? `已对 AI 隐藏最近 ${count} 条消息` : `已恢复最近 ${count} 条消息对 AI 可见`);
        },
        setHideRange: (startIndex, endIndex, hideFlag) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return;
          const current = messagesRef.current;
          const low = Math.max(0, Math.min(startIndex, endIndex));
          const high = Math.min(current.length - 1, Math.max(startIndex, endIndex));
          if (high < low || current.length === 0) {
            showFeatureNotice('指定楼层范围超出当前对话长度');
            return;
          }
          const affected = high - low + 1;
          const next = current.map((m, idx) => (idx >= low && idx <= high ? { ...m, hiddenFromAi: hideFlag || undefined } : m));
          messagesRef.current = next;
          setMessages(next);
          void store.saveSessionAsync(activeCard.id, next);
          noteMemorySourcesChanged(next);
          showFeatureNotice(
            hideFlag
              ? `已隐藏第 #${low}–#${high} 楼（共 ${affected} 条）`
              : `已取消隐藏第 #${low}–#${high} 楼（共 ${affected} 条）`,
          );
        },
        generateQuiet: async (prompt, opts) => {
          const genController = new AbortController();
          const untrackGen = typeof trackAuxController === 'function' ? trackAuxController(genController) : () => {};
          try {
            const isRaw = opts?.raw === true;
            const defaultSystem = isRaw
              ? '请直接输出请求的正文结果，不要寒暄与解释。'
              : [
                  `你正在配合角色「${activeCard.nickname || activeCard.name}」的剧本脚本执行内联静默生成，请结合当前角色设定与近期对话直接输出请求的正文结果，不要寒暄与解释。`,
                  activeCard.description ? `【角色设定】\n${activeCard.description.slice(0, 1200)}` : '',
                  activeCard.scenario ? `【当前场景】\n${activeCard.scenario.slice(0, 800)}` : '',
                ].filter(Boolean).join('\n\n');
            const recentHistory = isRaw
              ? undefined
              : messagesRef.current
                  .filter((m) => isTavernModelHistoryMessage(m) && !m.hiddenFromAi && (m.role === 'user' || m.role === 'assistant'))
                  .slice(-12)
                  .map((m) => ({
                    role: m.role as 'user' | 'assistant',
                    content: m.role === 'assistant' ? immersiveHistoryText(m.content) : m.content,
                  }));
            const out = await runTavernTextModel(
              opts?.system?.trim() || defaultSystem,
              prompt,
              genController.signal,
              isRaw ? 'stscript_genraw' : 'stscript_gen',
              {
                ...(opts?.prefill ? { prefill: opts.prefill } : {}),
                ...(opts?.stop?.length ? { stop: opts.stop } : {}),
                ...(opts?.length ? { maxTokens: opts.length } : {}),
                ...(recentHistory && recentHistory.length > 0 ? { historyMessages: recentHistory } : {}),
              },
            );
            return stripThinkingArtifacts(out, false).trim();
          } catch (err) {
            if (!genController.signal.aborted) {
              showFeatureNotice(err instanceof Error ? `静默生成失败：${err.message}` : '静默生成失败');
            }
            return '';
          } finally {
            untrackGen();
          }
        },
        countChatTokens: () => {
          const activeTexts = messagesRef.current
            .filter((m) => !m.hiddenFromAi && m.content)
            .map((m) => immersiveHistoryText(m.content));
          return activeTexts.reduce((sum, text) => sum + estimateTavernTokenCount(text), 0);
        },
        copyToClipboard: async (text) => {
          const fallbackLast = [...messagesRef.current].reverse().find((m) => m.role === 'assistant')?.content || '';
          const payload = text || immersiveBodyText(fallbackLast);
          if (!payload) {
            showFeatureNotice('没有可复制的文本内容');
            return;
          }
          await copyMessage(payload);
        },
        swipeLastMessage: (target) => {
          const lastAi = [...messagesRef.current].reverse().find((m) => m.role === 'assistant');
          if (!lastAi || !lastAi.candidateReplies || lastAi.candidateReplies.length < 2) {
            return '最后一条 AI 回复没有多个候选可切换';
          }
          if (target === 'left') {
            switchAssistantCandidate(lastAi.id, -1);
            return '已切换到上一条候选回复';
          }
          if (target === 'right') {
            switchAssistantCandidate(lastAi.id, 1);
            return '已切换到下一条候选回复';
          }
          const idx = Math.max(0, Math.min(lastAi.candidateReplies.length - 1, target - 1));
          selectAssistantCandidate(lastAi.id, idx);
          return `已切换到候选 #${idx + 1}/${lastAi.candidateReplies.length}`;
        },
        getSwipesList: () => {
          const lastAi = [...messagesRef.current].reverse().find((m) => m.role === 'assistant');
          if (!lastAi) return [];
          return lastAi.candidateReplies && lastAi.candidateReplies.length > 0
            ? [...lastAi.candidateReplies]
            : [lastAi.content];
        },
        renameActiveBranch: (title) => {
          const cleanTitle = title.trim().slice(0, 80);
          if (!cleanTitle) return '';
          if (activeArchiveId) {
            void store.renameChatArchiveAsync(activeCard.id, activeArchiveId, cleanTitle).then(() => refreshArchives());
          } else {
            void store.saveChatArchiveAsync(activeCard.id, messagesRef.current, 'branch', cleanTitle, {
              branchMemory: branchLibraryRef.current ? archiveBranchSnapshot(branchLibraryRef.current, messagesRef.current) : undefined,
            }).then((saved) => {
              if (saved) {
                setActiveArchiveId(saved.id);
                void refreshArchives();
              }
            });
          }
          return cleanTitle;
        },
        setMessageRole: (rawIdx, role) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色或分支已切换，操作已取消';
          const current = messagesRef.current;
          if (current.length === 0) return '当前对话为空';
          const resolved = rawIdx < 0 ? current.length + rawIdx : rawIdx;
          if (resolved < 0 || resolved >= current.length) return `楼层 #${rawIdx} 超出范围（共 ${current.length} 条）`;
          const next = current.map((m, idx) => (idx === resolved ? { ...m, role } : m));
          messagesRef.current = next;
          setMessages(next);
          void store.saveSessionAsync(activeCard.id, next);
          noteMemorySourcesChanged(next);
          return `已将第 #${resolved} 楼角色修改为 ${role}`;
        },
        setMessageName: (rawIdx, name) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色或分支已切换，操作已取消';
          const current = messagesRef.current;
          if (current.length === 0) return '当前对话为空';
          const resolved = rawIdx < 0 ? current.length + rawIdx : rawIdx;
          if (resolved < 0 || resolved >= current.length) return `楼层 #${rawIdx} 超出范围（共 ${current.length} 条）`;
          const cleanName = name.trim().slice(0, 60);
          const matchedCard = availableCards.find((c) => c.name === cleanName || c.nickname === cleanName);
          const next = current.map((m, idx) => (idx === resolved
            ? {
                ...m,
                speakerName: cleanName,
                ...(matchedCard ? { speakerCardId: matchedCard.id } : {}),
              }
            : m));
          messagesRef.current = next;
          setMessages(next);
          void store.saveSessionAsync(activeCard.id, next);
          return `已将第 #${resolved} 楼发言人改名为「${cleanName}」`;
        },
        addSwipeToLast: (text) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色或分支已切换，操作已取消';
          const current = messagesRef.current;
          let targetIdx = -1;
          for (let i = current.length - 1; i >= 0; i -= 1) {
            if (current[i].role === 'assistant') { targetIdx = i; break; }
          }
          if (targetIdx < 0) return '当前没有可追加候选的 AI 回复';
          const target = current[targetIdx];
          const existing = Array.isArray(target.candidateReplies) && target.candidateReplies.length > 0
            ? [...target.candidateReplies]
            : [target.content];
          const prevActiveIdx = Number.isInteger(target.activeCandidateIndex)
            ? Math.max(0, Math.min(existing.length - 1, target.activeCandidateIndex!))
            : Math.max(0, existing.indexOf(target.content));
          const nextReplies = [...existing, text].slice(0, 12);
          const nextIdx = nextReplies.length - 1;
          const nextSwipeInfo = Array.from({ length: nextReplies.length }, (_, i) => {
            if (i === prevActiveIdx) {
              return {
                ...target.swipeInfo?.[i],
                thinking: target.thinking,
                thinkingDurationMs: target.thinkingDurationMs,
                anthropicThinkingBlocks: target.anthropicThinkingBlocks,
                reasoningDetails: target.reasoningDetails,
                usage: target.usage,
                emotion: target.emotion,
                images: target.images,
                speakerCardId: target.speakerCardId,
                timestamp: target.swipeInfo?.[i]?.timestamp ?? target.timestamp,
              };
            }
            if (i === nextIdx && nextIdx >= existing.length) {
              return { timestamp: Date.now(), speakerCardId: target.speakerCardId };
            }
            return target.swipeInfo?.[i];
          });
          const next = current.map((m, i) => (i === targetIdx
            ? {
                ...m,
                content: text,
                candidateReplies: nextReplies,
                activeCandidateIndex: nextIdx,
                swipeInfo: nextSwipeInfo,
                thinking: undefined,
                thinkingDurationMs: undefined,
                anthropicThinkingBlocks: undefined,
                reasoningDetails: undefined,
                usage: undefined,
                translatedContent: undefined,
                translatedThinking: undefined,
                citations: undefined,
                logprobs: undefined,
                images: undefined,
              }
            : m));
          messagesRef.current = next;
          setMessages(next);
          void store.saveSessionAsync(activeCard.id, next);
          return `已为最后一条 AI 回复追加候选 #${nextIdx + 1}/${nextReplies.length}`;
        },
        triggerGroupMember: async (target) => {
          if (!isGroupScene) return '当前为单人对谈，需开启群聊后才可使用 /trigger 指定成员';
          const trimmed = target.trim();
          const num = Number(trimmed);
          const member = (Number.isInteger(num) && num >= 1 && num <= groupParticipants.length)
            ? groupParticipants[num - 1]
            : groupParticipants.find((c) => c.name.toLowerCase() === trimmed.toLowerCase() || c.nickname?.toLowerCase() === trimmed.toLowerCase())
              || groupParticipants.find((c) => c.name.toLowerCase().includes(trimmed.toLowerCase()));
          if (!member) return `群聊中未找到成员「${trimmed}」`;
          await triggerGroupMemberSpeak(member);
          return `已触发群成员「${member.name}」接话`;
        },
        getMessageContent: (rawIdx) => {
          const current = messagesRef.current;
          if (current.length === 0) return '';
          const resolved = rawIdx < 0 ? current.length + rawIdx : rawIdx;
          if (resolved < 0 || resolved >= current.length) return '';
          return current[resolved].content || '';
        },
        getMessagesRange: ({ range, names = true, role, hidden }) => {
          const current = messagesRef.current;
          if (current.length === 0) return '';
          let start = 0;
          let end = current.length - 1;
          if (range && range.trim()) {
            const cleaned = range.trim();
            const rangeMatch = cleaned.match(/^(-?\d+)\s*-\s*(-?\d+)$/);
            if (rangeMatch) {
              const rawS = Number(rangeMatch[1]);
              const rawE = Number(rangeMatch[2]);
              start = rawS < 0 ? current.length + rawS : rawS;
              end = rawE < 0 ? current.length + rawE : rawE;
            } else if (/^-?\d+$/.test(cleaned)) {
              const single = Number(cleaned);
              start = single < 0 ? current.length + single : single;
              end = start;
            }
          }
          start = Math.max(0, Math.min(current.length - 1, start));
          end = Math.max(0, Math.min(current.length - 1, end));
          if (start > end) return '';
          const lines: string[] = [];
          for (let i = start; i <= end; i += 1) {
            const msg = current[i];
            if (!msg) continue;
            if (role && msg.role !== role) continue;
            if (hidden === true && !msg.hiddenFromAi) continue;
            if (hidden === false && msg.hiddenFromAi) continue;
            const body = immersiveHistoryText(msg.content || '').trim();
            if (!body) continue;
            if (names) {
              const speaker = msg.role === 'user'
                ? (store.getTavernModelConfig().userName || '你')
                : msg.role === 'system'
                  ? (msg.speakerName || loadChatFieldOverrides(activeCard.id, branchLibraryRef.current?.activeSessionId || 'main')?.sysName || 'System')
                  : (msg.speakerName || activeCard.nickname || activeCard.name);
              lines.push(`${speaker}: ${body}`);
            } else {
              lines.push(body);
            }
          }
          return lines.join('\n\n');
        },
        editMessageContent: (rawIdx, nextContent) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色或分支已切换，操作已取消';
          const current = messagesRef.current;
          if (current.length === 0) return '当前对话为空';
          const resolved = rawIdx < 0 ? current.length + rawIdx : rawIdx;
          if (resolved < 0 || resolved >= current.length) return `楼层 #${rawIdx} 超出范围`;
          const next = current.map((m, idx) => {
            if (idx !== resolved) return m;
            if (Array.isArray(m.candidateReplies) && m.candidateReplies.length > 0) {
              const activeIdx = typeof m.activeCandidateIndex === 'number' && m.activeCandidateIndex >= 0 && m.activeCandidateIndex < m.candidateReplies.length
                ? m.activeCandidateIndex
                : Math.max(0, m.candidateReplies.indexOf(m.content));
              const nextCandidates = [...m.candidateReplies];
              nextCandidates[activeIdx] = nextContent;
              return { ...m, content: nextContent, candidateReplies: nextCandidates };
            }
            return { ...m, content: nextContent };
          });
          messagesRef.current = next;
          setMessages(next);
          void store.saveSessionAsync(activeCard.id, next);
          noteMemorySourcesChanged(next);
          return `已修改第 #${resolved} 楼正文`;
        },
        editMessageReasoning: async (rawIdx, nextThinking) => {
          const current = messagesRef.current;
          if (current.length === 0) return '当前对话为空';
          const resolved = rawIdx < 0 ? current.length + rawIdx : rawIdx;
          if (resolved < 0 || resolved >= current.length) return `楼层 #${rawIdx} 超出范围`;
          const target = current[resolved];
          if (!target) return `未找到楼层 #${rawIdx}`;
          if (!await handleEditMessageThinking(target.id, nextThinking)) return '思维链未修改：保存失败或目标不是 AI 回复';
          return nextThinking.trim()
            ? `已更新第 #${resolved} 楼思维链（${nextThinking.trim().length} 字）`
            : `已清空第 #${resolved} 楼思维链`;
        },
        setGroupScenarioOverride: (scenarioText) => {
          const clean = scenarioText.trim();
          if (!clean) {
            return groupChatSettings.groupScenario
              ? `当前群聊公共场景${groupChatSettings.scenarioOverride ? '（覆写模式）' : ''}：${groupChatSettings.groupScenario}`
              : '当前未设置群聊公共场景（用法：/group-scenario <场景> 或 /group-scenario clear）';
          }
          if (clean.toLowerCase() === 'clear') {
            const saved = saveTavernGroupChatSettings(activeCard.id, {
              ...groupChatSettings,
              groupScenario: undefined,
              scenarioOverride: undefined,
            });
            setGroupChatSettings(saved);
            return '已清空群聊公共场景与覆写';
          }
          const saved = saveTavernGroupChatSettings(activeCard.id, {
            ...groupChatSettings,
            groupScenario: clean.slice(0, 2_000),
            scenarioOverride: true,
          });
          setGroupChatSettings(saved);
          return `已启用群聊全局场景覆写（${clean.length} 字）`;
        },
        listPresets: (format) => {
          const cfg = loadTavernJailbreakConfig();
          const names = cfg.presets.map((p) => p.name);
          if (format === 'json') return JSON.stringify(names);
          return names.length > 0 ? `破甲方案 (${names.length})：${names.join('、')}` : '暂无破甲方案';
        },
        listWorldbooks: (format) => {
          const books = loadTavernWorldbooks();
          if (format === 'json') return JSON.stringify(books.map((b) => ({ id: b.id, name: b.name, enabled: b.enabled, entries: b.entries.length })));
          return books.length > 0
            ? `世界书 (${books.length})：${books.map((b) => `${b.enabled ? '✓' : '○'}${b.name}(${b.entries.length})`).join('、')}`
            : '暂无世界书';
        },
        listConnectionProfiles: (format) => {
          const profiles = loadTavernConnectionProfiles();
          const names = profiles.map((p) => p.name);
          if (format === 'json') return JSON.stringify(names);
          return names.length > 0 ? `连接方案 (${names.length})：${names.join('、')}` : '暂无自定义连接方案';
        },
        openHotkeysModal: () => {
          setShowHotkeyHelpModal(true);
        },
        setCostume: (costumeName) => {
          const res = setCardActiveCostume(activeCard.id, costumeName);
          setGenerationConfigVersion((v) => v + 1);
          return res.message;
        },
        setExpression: (emotionRaw) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色或分支已切换，操作已取消';
          const parsed = parseLlmEmotionLabel(emotionRaw);
          if (!parsed) return `未识别情绪「${emotionRaw}」（可用：neutral/smile/blush/aroused/angry/sad/shocked/smug）`;
          const current = messagesRef.current;
          let targetIdx = -1;
          for (let i = current.length - 1; i >= 0; i -= 1) {
            if (current[i].role === 'assistant') { targetIdx = i; break; }
          }
          if (targetIdx >= 0) {
            const next = current.map((m, idx) => (idx === targetIdx ? { ...m, emotion: parsed } : m));
            messagesRef.current = next;
            setMessages(next);
            void store.saveSessionAsync(activeCard.id, next);
          }
          return `已切换角色立绘表情为 ${CANONICAL_TAVERN_EMOTION_MAP[parsed]?.label || parsed}`;
        },
        openCharacterGallery: () => {
          setShowGalleryModal(true);
          return `已打开「${activeCard.name}」的相册画廊`;
        },
        manageRegexState: (scriptName, action) => {
          const scripts = loadGlobalStRegexScripts();
          if (scripts.length === 0) return '尚未配置任何全局正则脚本';
          const q = scriptName.trim().toLowerCase();
          if (!q) {
            return scripts.map((s) => `${s.disabled ? '○' : '●'} ${s.scriptName}`).join(' · ');
          }
          const idx = scripts.findIndex((s) => s.scriptName.toLowerCase() === q)
            >= 0
            ? scripts.findIndex((s) => s.scriptName.toLowerCase() === q)
            : scripts.findIndex((s) => s.scriptName.toLowerCase().includes(q));
          if (idx < 0) return `未找到匹配「${scriptName}」的全局正则脚本`;
          const target = scripts[idx];
          if (!action) {
            return `正则「${target.scriptName}」当前状态：${target.disabled ? '已关闭' : '已启用'}`;
          }
          const nextDisabled = action === 'on' ? false : action === 'off' ? true : !target.disabled;
          const updated = scripts.map((s, i) => (i === idx ? { ...s, disabled: nextDisabled } : s));
          saveGlobalStRegexScripts(updated);
          setExternalConfigVersion((v) => v + 1);
          return `已${nextDisabled ? '关闭' : '启用'}全局正则脚本「${target.scriptName}」`;
        },
        setExpressionFallback: (emotionRaw) => {
          const clean = emotionRaw.trim();
          const gen = store.getGenerationConfig();
          if (!clean) {
            const cur = gen.fallbackEmotion || 'neutral';
            return `当前默认回退立绘表情：${CANONICAL_TAVERN_EMOTION_MAP[cur]?.label || cur} (${cur})`;
          }
          const parsed = parseLlmEmotionLabel(clean);
          if (!parsed) return `未识别情绪「${emotionRaw}」（可用：neutral/smile/blush/aroused/angry/sad/shocked/smug）`;
          store.saveGenerationConfig({ ...gen, fallbackEmotion: parsed });
          setGenerationConfigVersion((v) => v + 1);
          return `已将全局默认回退立绘表情设为 ${CANONICAL_TAVERN_EMOTION_MAP[parsed]?.label || parsed}`;
        },
        resolveQuickReplyScript: (target) => {
          const hit = findQuickReplyByTarget(loadTavernQuickReplySets(), target, activeCard.id);
          return hit ? hit.item.message : null;
        },
        createQuickReply: ({ setName, label, message }) => {
          const res = createQuickReplyProgrammatically(loadTavernQuickReplySets(), {
            setName,
            label,
            message,
            cardId: activeCard.id,
          });
          saveTavernQuickReplySets(res.sets);
          setExternalConfigVersion((v) => v + 1);
          return res.updated
            ? `已更新快捷回复「${res.setName} · ${label}」`
            : `已在「${res.setName}」创建快捷回复「${label}」`;
        },
        queryWorldbookEntry: (query, bookName) => {
          const hit = findWorldbookEntryByQuery(loadTavernWorldbooks(), query, { cardId: activeCard.id, bookName });
          if (!hit) return { found: false, content: '' };
          return {
            found: true,
            bookName: hit.book.name,
            entryName: hit.entry.name || hit.entry.keywords[0] || hit.entry.id,
            content: hit.entry.content,
            enabled: hit.entry.enabled,
          };
        },
        listWorldbookEntries: (bookName, format) => {
          const books = loadTavernWorldbooks();
          const target = bookName
            ? books.find((b) => b.name.toLowerCase().includes(bookName.toLowerCase()))
            : (books.find((b) => b.id === activeCard.linkedWorldbookId) || books.find((b) => b.enabled) || books[0]);
          if (!target) return bookName ? `未找到匹配「${bookName}」的世界书` : '当前暂无可用世界书';
          if (format === 'json') {
            return JSON.stringify(target.entries.map((e) => ({
              id: e.id,
              name: e.name || e.keywords[0] || '',
              enabled: e.enabled,
              constant: e.constant,
              order: e.order ?? e.priority ?? 100,
              keywords: e.keywords,
            })));
          }
          if (target.entries.length === 0) return `世界书《${target.name}》暂无词条`;
          return `《${target.name}》(${target.entries.length}条)：${target.entries.slice(0, 25).map((e) => `${e.enabled ? (e.constant ? '🔵' : '🟢') : '⚪'}${e.name || e.keywords[0] || e.id}`).join('、')}${target.entries.length > 25 ? '…' : ''}`;
        },
        mutateWorldbookEntry: ({ query, bookName, content, enabled, constant, vectorized, keywords, order }) => {
          const books = loadTavernWorldbooks();
          const hit = findWorldbookEntryByQuery(books, query, { cardId: activeCard.id, bookName });
          if (!hit) return `未在世界书中找到「${query}」`;
          let updated = updateWorldbookEntryContent(books, hit.book.id, hit.entry.id, { content, enabled });
          if (constant !== undefined || vectorized !== undefined || keywords !== undefined || order !== undefined) {
            updated = updated.map((b) => (
              b.id !== hit.book.id
                ? b
                : {
                    ...b,
                    updatedAt: Date.now(),
                    entries: b.entries.map((e) => (
                      e.id !== hit.entry.id
                        ? e
                        : {
                            ...e,
                            ...(constant !== undefined ? { constant } : {}),
                            ...(vectorized !== undefined ? { vectorized } : {}),
                            ...(keywords !== undefined ? { keywords } : {}),
                            ...(order !== undefined ? { order, priority: order } : {}),
                          }
                    )),
                  }
            ));
          }
          saveTavernWorldbooks(updated);
          return `已更新世界书「${hit.book.name}」条目「${hit.entry.name || query}」`;
        },
        setAllReasoningCollapsed: (collapsed) => {
          reasoningCollapsedRef.current = collapsed;
          window.dispatchEvent(new CustomEvent('ycy:tavern-reasoning-fold', { detail: { open: !collapsed } }));
          return collapsed ? '🧠 已一键折叠当前对话全部 AI 思维链块' : '🧠 已一键展开当前对话全部 AI 思维链块';
        },
        toggleReasoningDisplay: () => {
          const nextCollapsed = !reasoningCollapsedRef.current;
          reasoningCollapsedRef.current = nextCollapsed;
          window.dispatchEvent(new CustomEvent('ycy:tavern-reasoning-fold', { detail: { open: !nextCollapsed } }));
          return nextCollapsed ? '🧠 已折叠当前对话全部 AI 思维链块' : '🧠 已展开当前对话全部 AI 思维链块';
        },
        getCurrentApiSource: () => {
          const cur = resolveCardEffectiveModelConfig(activeCard, store.getTavernModelConfig()).config;
          if (cur.provider === 'system') return 'system';
          if (cur.provider === 'dzmm') return 'dzmm';
          return cur.protocol || 'openai';
        },
        queryOrSetModel: (nextModel) => {
          const cur = store.getTavernModelConfig();
          const trimmed = (nextModel || '').trim();
          if (!trimmed) {
            return cur.provider === 'system' ? (useAppStore.getState().llmConfig.model || '') : (cur.model || '');
          }
          if (cur.provider === 'system') {
            useAppStore.getState().setLlmConfig({ model: trimmed });
          } else {
            store.setTavernModelConfig({ ...cur, model: trimmed });
          }
          setGenerationConfigVersion((v) => v + 1);
          return trimmed;
        },
        setHideAllMessages: (hide) => {
          if (!isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色或分支已切换，操作已取消';
          const cur = messagesRef.current;
          if (cur.length === 0) return '当前对话暂无消息';
          const next = cur.map((m) => ({ ...m, hiddenFromAi: hide ? true : undefined }));
          messagesRef.current = next;
          setMessages(next);
          void store.saveSessionAsync(activeCard.id, next);
          noteMemorySourcesChanged(next);
          return hide ? `👁️ 已隐藏全部 ${next.length} 条消息（不计入上下文）` : `👁️ 已恢复全部 ${next.length} 条消息参与上下文`;
        },
        createWorldbookEntry: ({ bookName, name, keywords, content }) => {
          const res = appendQuickWorldbookEntry(loadTavernWorldbooks(), {
            bookName,
            cardId: activeCard.id,
            name,
            keywords,
            content,
          });
          saveTavernWorldbooks(res.books);
          return `已向世界书「${res.bookName}」写入新词条「${res.entry.name}」`;
        },
        deleteWorldbookEntry: (query, bookName) => {
          if (activeCardIdRef.current !== activeCard.id || (branchLibraryRef.current?.activeSessionId || 'main') !== slashOwnerBranchId) {
            return '角色或会话已切换，未删除世界书词条';
          }
          const books = loadTavernWorldbooks();
          const hit = findWorldbookEntryForDeletion(books, query, { cardId: activeCard.id, bookName });
          if (!hit) return '未找到唯一的可删除词条，请指定准确的词条 ID 或完整标题';
          const updated = books.map((b) => (
            b.id !== hit.book.id
              ? b
              : { ...b, updatedAt: Date.now(), entries: b.entries.filter((e) => e.id !== hit.entry.id) }
          ));
          if (!saveTavernWorldbooks(updated)) return '无法保存世界书，未删除词条';
          return `已从世界书「${hit.book.name}」删除词条「${hit.entry.name || query}」`;
        },
        listPersonas: (format) => {
          const profile = store.getPlayerProfile();
          const presets = profile.presets || [];
          if (format === 'json') {
            return JSON.stringify(presets.map((p) => ({ id: p.id, name: p.name, active: Boolean(p.enabled) })));
          }
          return presets.length > 0
            ? `玩家人设 (${presets.length})：${presets.map((p) => `${p.enabled ? '★' : '○'}${p.name}`).join('、')}`
            : '暂无命名玩家人设';
        },
        findCharacters: (query, format) => {
          const all = store.getCards();
          const q = query.trim().toLowerCase();
          const matched = q
            ? all.filter((c) => (
                c.name.toLowerCase().includes(q)
                || (c.nickname || '').toLowerCase().includes(q)
                || (c.tag || '').toLowerCase().includes(q)
                || (c.tags || []).some((t) => t.toLowerCase().includes(q))
              ))
            : all;
          if (format === 'json') {
            return JSON.stringify(matched.map((c) => ({ id: c.id, name: c.name, nickname: c.nickname, tags: c.tags || [] })));
          }
          return matched.length > 0
            ? `命中角色 (${matched.length})：${matched.slice(0, 20).map((c) => c.nickname ? `${c.name}(${c.nickname})` : c.name).join('、')}${matched.length > 20 ? '…' : ''}`
            : `未找到匹配「${query}」的角色卡`;
        },
        listBackgrounds: (format) => {
          const items = loadTavernBackgrounds();
          const folders = wallpaperFilters.bgFolders || {};
          if (format === 'json') {
            return JSON.stringify(items.map((w) => ({ id: w.id, name: w.name, folder: folders[w.id] || '', keywords: w.keywords })));
          }
          return items.length > 0
            ? `场景壁纸 (${items.length})：${items.slice(0, 20).map((w) => `${w.name}${folders[w.id] ? `[${folders[w.id]}]` : ''}`).join('、')}`
            : '壁纸库暂无场景壁纸';
        },
        setBackgroundLock: async (locked) => {
          const saved = await store.patchCardInPlaceAsync(activeCard.id, (cur) => ({
            ...cur,
            sceneWallpaperLocked: locked || undefined,
          }));
          if (!saved) return '背景锁定状态未能保存';
          return locked ? `🔒 已锁定「${activeCard.name}」的当前聊天背景图` : `🔓 已解除「${activeCard.name}」的背景图锁定`;
        },
        getCharacterInfo: (field) => {
          switch (field) {
            case 'name': return activeCard.nickname || activeCard.name;
            case 'description': return activeCard.description || '';
            case 'personality': return activeCard.personality || '';
            case 'scenario': return activeCard.scenario || '';
            case 'first_mes':
            case 'firstmessage': return activeCard.firstMessage || '';
            default: return `${activeCard.name}：${(activeCard.description || '').slice(0, 140)}`;
          }
        },
        listExpressions: ({ filter, format }) => {
          const all = activeCard.expressions
            ? Object.entries(activeCard.expressions).filter(([, val]) => Boolean(val)).map(([k]) => k)
            : [];
          const q = (filter || '').trim().toLowerCase();
          const matched = q ? all.filter((e) => e.toLowerCase().includes(q)) : all;
          if (format === 'json') return JSON.stringify(matched);
          if (format === 'csv') return matched.join(',');
          return matched.length > 0 ? matched.join('、') : '';
        },
        getContextCutoffSummary: () => {
          const info = contextCutoffInfo;
          if (info.droppedCount === 0) {
            return `当前全部 ${info.includedCount} 条可见消息均在上下文窗口内（历史约 ${info.historyTokens.toLocaleString()} / ${info.historyBudgetTokens.toLocaleString()} tok）`;
          }
          const idx = info.firstIncludedMessageId
            ? messagesRef.current.findIndex((m) => m.id === info.firstIncludedMessageId)
            : -1;
          const floorText = idx >= 0 ? `#${idx + 1} 楼` : '未知楼层';
          return `✂️ 上下文截断红线位于 ${floorText}：前 ${info.droppedCount} 条已超出窗口（不发给 AI），后 ${info.includedCount} 条在窗口内（~${info.historyTokens.toLocaleString()} / ${info.historyBudgetTokens.toLocaleString()} tok）`;
        },
        openWorldbookRecommender: () => {
          setShowWorldbookRecommender(true);
          return `已打开「${activeCard.name}」AI 世界书词条提炼器`;
        },
        managePersonaOverlay: (text) => {
          if (!text) {
            setShowQuickPersonaModal(true);
            return personaOverlayState.enabled && personaOverlayState.note
              ? `当前临时人设补丁：${personaOverlayState.note.slice(0, 120)}`
              : '已打开快捷人设与临时身份补丁面板';
          }
          if (text.toLowerCase() === 'clear' || text === '清空') {
            const cleared = saveTavernPersonaOverlay(activeCard.id, { enabled: false, tempAlias: '', note: '' });
            setPersonaOverlayState(cleared);
            return '已清空当前角色的临时人设补丁';
          }
          const updated = saveTavernPersonaOverlay(activeCard.id, { enabled: true, note: text });
          setPersonaOverlayState(updated);
          return `已启用临时场景人设补丁：${updated.note.slice(0, 80)}`;
        },
        annotateMessage: async (index, note) => {
          const scopeCurrent = () => isSlashNoteScopeCurrent(slashOwnerBranchId);
          if (!scopeCurrent()) return { error: '角色或分支已切换，未修改批注' };
          const owner = captureHistoryWrite();
          if (!owner) return { error: '请等当前对话操作完成后再修改批注' };
          const cur = owner.history;
          const resolvedIdx = index < 0 ? cur.length + index : index;
          const target = cur[resolvedIdx];
          if (!target) return { error: '楼层索引 ' + index + ' 超出范围' };
          const clearNote = note.toLowerCase() === 'clear' || note === '清空';
          const error = await updateScopedPrivateNote(owner, target.id, clearNote ? '' : note, scopeCurrent);
          if (error) return { error };
          return (clearNote ? '已清空 #' : '已保存 #') + (resolvedIdx + 1) + ' 楼的私人批注';
        },
        autoGenerateBranchTitle: async () => {
          const owner = captureHistoryWrite();
          if (!owner || !isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色、分支或对话已变化，未生成标题';
          const ctrl = new AbortController();
          const untrack = trackAuxController(ctrl);
          try {
            const prompt = buildAutoChatTitlePrompt(owner.history, activeCard.nickname || activeCard.name);
            const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'summary');
            if (ctrl.signal.aborted || !owner.stillCurrent() || !isSlashNoteScopeCurrent(slashOwnerBranchId)) return '角色、分支或对话已变化，未保存标题';
            const title = parseAutoChatTitleReply(raw);
            if (!title) return 'AI 未返回有效的章节标题';
            return await saveScopedArchiveTitle(owner, slashOwnerBranchId, activeArchiveId, title, 'branch');
          } catch (err) {
            return ctrl.signal.aborted ? '已取消拟定标题' : err instanceof Error ? '拟定标题失败：' + err.message : '拟定标题失败';
          } finally {
            untrack();
          }
        },
        openSlopInspector: () => {
          setShowSlopInspectorModal(true);
          return `已打开「${activeCard.name}」AI 防套话与复读体检雷达`;
        },
        polishLastMessage: async (spec) => {
          const lastAi = [...messagesRef.current].reverse().find((m) => m.role === 'assistant');
          if (!lastAi) return '当前没有可润色的 AI 回复';
          const normalized = (spec || 'polish').trim().toLowerCase();
          const style: TavernRewriteStyle = normalized === 'expand' || normalized === 'tighten' || normalized === 'vivid' || normalized === 'polish'
            ? normalized
            : 'custom';
          const customInstruction = style === 'custom' ? spec : undefined;
          const ok = await runMessageRewriteAsSwipe(lastAi, style, customInstruction);
          return ok ? '🪄 已生成润色新候选 (Swipe)，可随时左右切换对比原版' : '润色改写失败，请稍后重试';
        },
        upgradeDraftInput: async (draftText) => {
          const upgraded = await runUpgradePlayerDraft(draftText);
          return upgraded || '';
        },
        openNovelReader: () => {
          setShowNovelReaderModal(true);
          return `已进入「${activeCard.name}」纯享小说阅读器模式`;
        },
        listActiveWorldbookTriggers: () => {
          if (lastTriggeredWorldbookEntries.length === 0) {
            return '最近一轮暂未触发任何世界书词条';
          }
          setWiHudExpanded(true);
          return `📖 最近一轮命中 ${lastTriggeredWorldbookEntries.length} 条世界书：${lastTriggeredWorldbookEntries.map((e) => e.entryName).join('、')}`;
        },
        openChapterCollapse: () => {
          setShowChapterCollapseModal(true);
          return '已打开分段剧情章回折叠面板（ST Qvink）';
        },
        markChapter: (title) => {
          const sessId = slashOwnerBranchId;
          if (activeCardIdRef.current !== activeCard.id || (branchLibraryRef.current?.activeSessionId || 'main') !== sessId) {
            return '角色或分支已切换，未修改章节';
          }
          if (!title) {
            setShowChapterTocBar(true);
            const toc = buildChapterToc(messagesRef.current, loadChatChapterMarks(activeCard.id, sessId));
            return toc.length > 0
              ? `📖 当前共 ${toc.length} 个剧情章节：${toc.map((c) => `#${c.floorNumber} ${c.title}`).join(' / ')}`
              : '📖 已打开剧情章节目录（当前尚未标记章节，可用 /chapter 标题 打章）';
          }
          const latest = messagesRef.current[messagesRef.current.length - 1];
          if (!latest) return '当前没有消息可标记章节';
          const result = persistChapterMark(sessId, latest.id, title);
          if (!result.ok) return result.error;
          return '📖 已在第 #' + messagesRef.current.length + ' 楼标记章节「' + (result.mark?.title || '') + '」';
        },
        manageAuthorNoteInterval: (interval) => {
          if (interval === undefined) {
            return `当前作者注释注入频率：每 ${authorNoteState.frequency} 轮注入一次（深度 @D${authorNoteState.insertionDepth}）`;
          }
          const next = normalizeTavernAuthorNote({ ...authorNoteState, frequency: interval, updatedAt: Date.now() });
          setAuthorNoteState(next);
          setAuthorNoteDraft(next);
          store.saveAuthorNote(activeCard.id, next);
          return `📝 已将作者注释注入频率设为：每 ${next.frequency} 轮注入一次`;
        },
        getWorldbookTimedEffect: (entryQuery, effect) => {
          const turnCount = messagesRef.current.filter((m) => m.role === 'user').length;
          const wiSessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
          const res = getWorldbookTimedEffectTurns(wiSessKey, entryQuery, effect, turnCount, messagesRef.current.length, loadTavernWorldbooks());
          if (!res.found) return `未找到匹配「${entryQuery}」的世界书词条`;
          return `${res.entryName} [${effect}] 剩余 ${res.remainingTurns} ${effect === 'delay' ? '楼' : '轮'}`;
        },
        setWorldbookTimedEffect: (entryQuery, effect, turns) => {
          const turnCount = messagesRef.current.filter((m) => m.role === 'user').length;
          const wiSessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
          const res = setWorldbookTimedEffectTurns(wiSessKey, entryQuery, effect, turns, turnCount, loadTavernWorldbooks());
          if (!res.ok) return `未找到匹配「${entryQuery}」的世界书词条`;
          setWiTimedVersion((v) => v + 1);
          return res.remainingTurns > 0
            ? `⏳ 已将「${res.entryName}」的 ${effect} 设为剩余 ${res.remainingTurns} 轮`
            : `✅ 已清零「${res.entryName}」的 ${effect} 状态`;
        },
        openCharacterBio: () => {
          setShowCharacterBioModal(true);
          return `已打开「${activeCard.name}」角色设定速查卡`;
        },
        mergeArchiveByName: (query) => {
          if (!query) {
            setShowArchives(true);
            return '已打开剧情档案库，点击任意存档旁的「🔗」即可拼接合并到当前对话';
          }
          const q = query.trim().toLowerCase();
          const target = archives.find((a) => a.title.toLowerCase().includes(q));
          if (!target) return `未在档案库中找到匹配「${query}」的存档`;
          mergeArchiveIntoCurrent(target);
          return `🔗 已将存档「${target.title}」拼接合并到当前对话`;
        },
        openDiceTray: () => {
          setShowDiceTrayModal(true);
          return '已打开可视化 D&D 多面骰盘（ST Extension-Dice）';
        },
        openQuoteCard: (floor) => {
          const list = messagesRef.current;
          const targetIdx = typeof floor === 'number' && floor >= 1 && floor <= list.length
            ? floor - 1
            : list.map((m) => m.role).lastIndexOf('assistant');
          const msg = targetIdx >= 0 ? list[targetIdx] : list[list.length - 1];
          if (!msg) return '当前没有可生成海报的消息';
          setQuoteCardTarget({ quote: msg.content, floor: targetIdx + 1 });
          return `🖼️ 已为 #${targetIdx + 1} 楼打开台词金句海报生成器`;
        },
        saveMessageAsLore: (index, entryName) => {
          const list = messagesRef.current;
          if (list.length === 0) return '当前没有可沉淀的消息';
          const resolvedIdx = index < 0 ? list.length + index : index;
          if (resolvedIdx < 0 || resolvedIdx >= list.length) return `楼层索引 ${index} 超出范围`;
          const body = immersiveBodyText(list[resolvedIdx].content).trim();
          if (!body) return '目标楼层正文为空';
          const res = appendQuickWorldbookEntry(loadTavernWorldbooks(), {
            cardId: activeCard.id,
            name: entryName,
            keywords: [entryName],
            content: body.slice(0, 1500),
          });
          saveTavernWorldbooks(res.books);
          return `📌 已将 #${resolvedIdx + 1} 楼沉淀为世界书「${res.bookName}」词条「${res.entry.name}」`;
        },
        manageCharacterStats: async (spec) => {
          if (!spec) {
            setShowCharacterStatsModal(true);
            return `已打开「${activeCard.name}」关系与 RPG 数值面板`;
          }
          const ws = await loadTavernWorkshopRuntimeMod();
          const curStats = characterStatsState ?? ws.loadTavernCharacterStats(activeCard.id);
          if (spec.toLowerCase() === 'auto') {
            if (curStats.stats.length === 0) {
              setShowCharacterStatsModal(true);
              return '请先在数值面板中套用模板或添加属性';
            }
            const ctrl = new AbortController();
            const untrackStats = typeof trackAuxController === 'function' ? trackAuxController(ctrl) : () => {};
            try {
              const prompt = ws.buildCharacterStatsUpdatePrompt(
                curStats,
                messagesRef.current.slice(-6),
                activeCard.nickname || activeCard.name,
                store.getTavernModelConfig().userName || '旅人',
              );
              const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'objective_eval');
              if (ctrl.signal.aborted || activeCardIdRef.current !== activeCard.id || !isSlashNoteScopeCurrent(slashOwnerBranchId)) {
                return '角色或分支已切换，数值结算已取消';
              }
              const latestStats = ws.loadTavernCharacterStats(activeCard.id);
              const applied = ws.parseAndApplyCharacterStatsDeltaJson(raw, latestStats);
              if (applied.changes.length === 0) return '近期对话暂无明显属性数值变动';
              const saved = ws.saveTavernCharacterStats(activeCard.id, applied.state);
              setCharacterStatsState(saved);
              return `📊 剧情数值结算：${applied.changes.join('；')}`;
            } finally {
              untrackStats();
            }
          }
          const deltaMatch = spec.match(/^([+-]?\d+)\s+(.+)$/);
          if (deltaMatch) {
            const delta = Number(deltaMatch[1]);
            const name = deltaMatch[2].trim();
            const res = ws.adjustCharacterStatValue(curStats, name, delta, '斜杠指令调整');
            if (!res.changed) return res.summary || `未找到属性「${name}」`;
            const saved = ws.saveTavernCharacterStats(activeCard.id, res.state);
            setCharacterStatsState(saved);
            return `📊 ${res.summary}`;
          }
          setShowCharacterStatsModal(true);
          return '用法：/stats（打开面板）、/stats auto（AI结算）或 /stats +5 信任度';
        },
        getPerformanceTelemetry: () => {
          const report = computeChatPerformanceTelemetry(messagesRef.current);
          return formatPerformanceTelemetrySummary(report);
        },
        extractBranchRange: async (startFloor, endFloor, title) => {
          const res = extractFloorRangeMessages(messagesRef.current, startFloor, endFloor);
          if (res.messages.length === 0) return '指定楼层区间内没有可抽离的消息';
          const branchTitle = title || `抽离支线 #${res.startFloor}–#${res.endFloor}`;
          const saved = await store.saveChatArchiveAsync(activeCard.id, res.messages, 'branch', branchTitle);
          if (!saved) return '抽离保存失败：档案库可能已满';
          await refreshArchives();
          return `✂️ 已将 #${res.startFloor}–#${res.endFloor} 共 ${res.messages.length} 条消息抽离另存为独立支线「${branchTitle}」`;
        },
        getChatCostEstimate: async () => {
          const ws = await loadTavernWorkshopRuntimeMod();
          return ws.formatChatCostSummary(ws.estimateChatApiCost(messagesRef.current));
        },
        openGroupRelations: () => {
          setShowGroupRelationsModal(true);
          return `已打开「${activeCard.name}」人物关系网约束面板`;
        },
        applyPhraseSnippet: async (query) => {
          if (!query) {
            setShowPhraseSnippetsModal(true);
            return '已打开高频 RP 动作与短语收藏夹';
          }
          const ws = await loadTavernWorkshopRuntimeMod();
          const matched = ws.findPhraseSnippetByQuery(query);
          if (!matched) return `未找到匹配「${query}」的常用短语`;
          const nextDraft = liveInputDraft.trim() ? `${liveInputDraft.trimEnd()}\n${matched.text}` : matched.text;
          liveInputDraft = nextDraft;
          setInput(nextDraft);
          return `✍️ 已将短语「${matched.label}」追加到输入框`;
        },
        openCommandPalette: () => {
          setShowCommandPalette(true);
          return '已打开全局快捷工具与指令速搜面板（Ctrl+K）';
        },
        toggleMessageContextPin: async (index) => {
          const scopeCurrent = () => isSlashNoteScopeCurrent(slashOwnerBranchId);
          if (!scopeCurrent()) return { error: '角色或分支已切换，未修改钉选' };
          const owner = captureHistoryWrite();
          if (!owner) return { error: '请等当前对话操作完成后再修改钉选' };
          const resolvedIdx = index < 0 ? owner.history.length + index : index;
          const target = owner.history[resolvedIdx];
          if (!target) return { error: '楼层索引 ' + index + ' 超出范围' };
          const result = await toggleScopedContextPin(owner, target, scopeCurrent);
          if (result.error) return { error: result.error };
          return (result.pinned ? '已优先钉选 #' : '已取消钉选 #') + (resolvedIdx + 1) + ' 楼';
        },
        extractNpcToCard: async (npcName) => {
          const ctrl = new AbortController();
          const untrack = typeof trackAuxController === 'function' ? trackAuxController(ctrl) : () => {};
          try {
            const { buildNpcCardExtractionPrompt, parseNpcCardExtractionReply } = await import('../../core/tavern/tavernCardWriter');
            const prompt = buildNpcCardExtractionPrompt(
              messagesRef.current,
              npcName,
              activeCard.nickname || activeCard.name,
              store.getTavernModelConfig().userName || '旅人',
            );
            const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'summary');
            const newCard = parseNpcCardExtractionReply(raw, npcName);
            if (!newCard) return `未能从近期剧情中提炼出「${npcName}」的有效角色卡`;
            const ok = await store.addCardAsync(newCard);
            return ok ? `🎭 已从剧情将 NPC「${newCard.name}」转化为独立角色卡并加入角色库！` : '保存新 NPC 角色卡失败，存储空间可能不足';
          } catch (err) {
            return err instanceof Error ? `NPC 提炼失败：${err.message}` : 'NPC 提炼失败';
          } finally {
            untrack();
          }
        },
        openStoryChoices: () => {
          setShowStoryChoicesModal(true);
          return '已打开互动剧情分支选项生成器（ST Story Choices）';
        },
        openSwipeComparator: (index) => {
          const list = messagesRef.current;
          if (list.length === 0) return '当前对话为空';
          let target: ChatMsg | undefined;
          if (index < 0) {
            for (let i = list.length - 1; i >= 0; i -= 1) {
              if ((list[i].candidateReplies?.length || 0) >= 2) {
                target = list[i];
                break;
              }
            }
          } else {
            const idx = Math.max(0, Math.min(list.length - 1, index));
            target = list[idx];
          }
          if (!target || (target.candidateReplies?.length || 0) < 2) {
            return '未找到包含 2 个及以上候选回复 (Swipes) 的楼层，请先对某楼重生成候选';
          }
          setSwipeCompareMessageId(target.id);
          return `⚖️ 已打开候选回复 A/B 差异对比（共 ${target.candidateReplies!.length} 个版本）`;
        },
        translateText: async (text) => {
          const ctrl = new AbortController();
          const untrack = typeof trackAuxController === 'function' ? trackAuxController(ctrl) : () => {};
          try {
            const trCfg = loadTavernTranslationConfig();
            const targetLang = trCfg.translateOutputTo !== 'off' ? trCfg.translateOutputTo : 'zh-CN';
            const { systemPrompt: trSys, userPrompt: trUser } = buildTavernTranslationPrompt(text, targetLang);
            const raw = await runTavernTextModel(trSys, trUser, ctrl.signal, 'translate_slash');
            return cleanTranslatedOutput(stripThinkingArtifacts(raw, false)) || text;
          } catch {
            return text;
          } finally {
            untrack();
          }
        },
        switchConnectionProfile: (query) => {
          const q = query.trim().toLowerCase();
          if (q === '__none__' || q === 'none' || q === '<none>') {
            const cur = store.getTavernModelConfig();
            store.setTavernModelConfig({ ...cur, activeProfileId: undefined });
            setGenerationConfigVersion((v) => v + 1);
            return '已取消当前激活的 API 连接方案（保留现有连接参数）';
          }
          const profiles = loadTavernConnectionProfiles();
          if (profiles.length === 0) return '尚未保存任何 API 连接方案（请先在设置→模型通道保存方案）';
          if (!q) {
            const curId = store.getTavernModelConfig().activeProfileId;
            return `可用连接方案：${profiles.map((p) => `${p.id === curId ? '★' : ''}${p.name}`).join('、')}`;
          }
          const matched = profiles.find((p) => p.name.toLowerCase() === q)
            || profiles.find((p) => p.name.toLowerCase().includes(q) || p.model.toLowerCase().includes(q));
          if (!matched) return `未找到匹配「${query}」的连接方案`;
          try {
            const { effectiveModel, linkedPreset } = applyChatConnectionProfile(matched);
            return linkedPreset
              ? `已切换连接方案「${matched.name}」并联动预设「${linkedPreset}」`
              : `已切换连接方案「${matched.name}」（${effectiveModel}）`;
          } catch (e) {
            return e instanceof Error ? `切换方案失败：${e.message}` : '切换方案失败';
          }
        },
        configureCardContext: (spec) => {
          const clean = spec.trim().toLowerCase();
          if (!clean) {
            const eff = resolveCardGenerationConfig(store.getGenerationConfig(), memoryState);
            const scope = memoryState.contextWindowTokens !== undefined || memoryState.historyMessages !== undefined ? '本角色专属' : '跟随全局';
            return `当前「${activeCard.name}」上下文：${Math.round(eff.contextWindowTokens / 1024)}K Tokens / ${eff.historyMessages} 条历史（${scope}）`;
          }
          if (clean === 'reset' || clean === 'global' || clean === '默认' || clean === '全局') {
            persistMemory({ ...memoryState, contextWindowTokens: undefined, historyMessages: undefined });
            const g = store.getGenerationConfig();
            return `已恢复「${activeCard.name}」跟随全局上下文（${Math.round(g.contextWindowTokens / 1024)}K / ${g.historyMessages} 条）`;
          }
          const presetMap: Record<string, { tokens: number; messages: number; label: string }> = {
            '32k': { tokens: 32768, messages: 200, label: '32K' },
            '64k': { tokens: 65536, messages: 300, label: '64K' },
            '128k': { tokens: 131072, messages: 400, label: '128K' },
            '256k': { tokens: 262144, messages: 600, label: '256K' },
            '512k': { tokens: 524288, messages: 800, label: '512K' },
            '1m': { tokens: 1048576, messages: 1200, label: '1M' },
          };
          const preset = presetMap[clean];
          if (preset) {
            persistMemory({ ...memoryState, contextWindowTokens: preset.tokens, historyMessages: preset.messages });
            return `「${activeCard.name}」专属上下文已设为 ${preset.label} Tokens（${preset.messages} 条历史）`;
          }
          const numMatch = clean.match(/^(\d+)(k)?$/);
          if (numMatch) {
            const rawNum = Number(numMatch[1]);
            const tokens = numMatch[2] ? rawNum * 1024 : (rawNum <= 1024 ? rawNum * 1024 : rawNum);
            const clamped = Math.min(1_048_576, Math.max(4_096, Math.round(tokens)));
            persistMemory({ ...memoryState, contextWindowTokens: clamped });
            return `「${activeCard.name}」专属上下文已设为 ${Math.round(clamped / 1024)}K Tokens`;
          }
          return '用法：/context [32k|64k|128k|256k|512k|1m|reset]';
        },
        switchPersona: (query) => {
          const profile = store.getPlayerProfile();
          const personaSessKey = `${activeCard.id}_${branchLibraryRef.current?.activeSessionId || 'main'}`;
          const q = query.trim().toLowerCase();
          if (!q) {
            const lockedId = getChatLockedPersonaId(personaSessKey);
            const lockedName = lockedId ? profile.presets.find((p) => p.id === lockedId)?.name : '';
            if (profile.presets.length === 0) return '尚未创建玩家人设预设（可在人设页新建或由角色卡转换）';
            return `${lockedName ? `当前锁定：${lockedName} · ` : ''}可用人设：${profile.presets.map((p) => p.name).join('、')}`;
          }
          if (q === 'unlock' || q === 'none' || q === '解锁' || q === '取消') {
            setChatLockedPersonaId(personaSessKey, null);
            setLockedPersonaId(null);
            return '已取消当前对话的人设锁定（恢复跟随全局/角色绑定人设）';
          }
          const matched = profile.presets.find((p) => p.name.toLowerCase() === q)
            || profile.presets.find((p) => p.name.toLowerCase().includes(q));
          if (!matched) return `未找到匹配「${query}」的玩家人设`;
          setChatLockedPersonaId(personaSessKey, matched.id);
          setLockedPersonaId(matched.id);
          return `已将当前对话玩家人设锁定为「${matched.name}」`;
        },
        toggleWorldbook: (query) => {
          const books = loadTavernWorldbooks();
          if (books.length === 0) return '尚未导入任何共享世界书';
          const q = query.trim().toLowerCase();
          if (!q) {
            return `共享世界书：${books.map((b) => `${b.enabled ? '🟢' : '⚪'}${b.name}`).join('、')}`;
          }
          const target = books.find((b) => b.name.toLowerCase() === q)
            || books.find((b) => b.name.toLowerCase().includes(q));
          if (!target) return `未找到匹配「${query}」的共享世界书`;
          const nextEnabled = !target.enabled;
          const updated = books.map((b) => (b.id === target.id ? { ...b, enabled: nextEnabled, updatedAt: Date.now() } : b));
          saveTavernWorldbooks(updated);
          return `世界书「${target.name}」已${nextEnabled ? '启用' : '停用'}`;
        },
        convertToGroup: (query) => {
          const others = availableCards.filter((c) => c.id !== activeCard.id);
          if (others.length === 0) return '角色库里没有其他角色可拉入群聊';
          const tokens = query.split(/[,，、\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
          if (tokens.length === 0) {
            setShowGroupModal(true);
            return '已打开多人剧场面板，勾选同伴即可无损升级当前单聊为群聊';
          }
          const picked: TavernCharacterCard[] = [];
          for (const tok of tokens) {
            const found = others.find((c) => !picked.some((p) => p.id === c.id) && (c.name.toLowerCase().includes(tok) || (c.nickname || '').toLowerCase().includes(tok)));
            if (found && picked.length < 3) picked.push(found);
          }
          if (picked.length === 0) return `未在角色库找到匹配「${query}」的角色`;
          updateGroupParticipants([activeCard.id, ...picked.map((p) => p.id)]);
          return `已将当前单聊无损升级为多人剧场（成员：${activeCard.name}、${picked.map((p) => p.name).join('、')}）`;
        },
        askGuestCharacter: async (targetName, prompt) => {
          const q = targetName.trim().toLowerCase();
          const guest = availableCards.find((c) => c.name.toLowerCase() === q || (c.nickname || '').toLowerCase() === q)
            || availableCards.find((c) => c.name.toLowerCase().includes(q) || (c.nickname || '').toLowerCase().includes(q));
          if (!guest) return `未在角色库找到名为「${targetName}」的角色`;
          if (isLoading || isLoadingRef.current || requestControllerRef.current) return '当前正在生成回复，请稍候再试';
          const requestCardId = activeCard.id;
          const requestSessionId = branchLibraryRef.current?.activeSessionId;
          const controller = new AbortController();
          requestControllerRef.current = controller;
          isLoadingRef.current = true;
          setIsLoading(true);
          try {
            showFeatureNotice(`正在召唤「${guest.name}」临时客串发言…`);
            let meta: { thinking?: string; usage?: ChatMsg['usage']; inlineImages?: string[] } = {};
            const reply = (await generateSafeSceneReply(
              guest,
              messagesRef.current,
              [...new Set([activeCard, guest])],
              controller.signal,
              null,
              prompt ? `【客串指令】请以 ${guest.name} 的身份临时出场回应：${prompt}` : `【客串指令】请以 ${guest.name} 的身份临时出场接话一轮。`,
              {
                modelConfigOverride: resolveSpeakerModelConfig(guest.id),
                onMeta: (m: any) => { meta = m; },
              },
            )).trim();
            if (
              controller.signal.aborted
              || requestControllerRef.current !== controller
              || activeCardIdRef.current !== requestCardId
              || branchLibraryRef.current?.activeSessionId !== requestSessionId
              || !reply
            ) return '客串角色未返回内容';
            const guestEmotion = deduceTavernEmotion({
              text: reply,
              hasActivePulse: false,
              fallbackEmotion: store.getGenerationConfig().fallbackEmotion,
              cardId: guest.id,
            });
            const finalGuestReply = guestEmotion.source === 'tag' && guestEmotion.cleanedReply
              ? guestEmotion.cleanedReply
              : reply;
            const guestMsg: ChatMsg = {
              id: createMessageId(),
              role: 'assistant',
              content: finalGuestReply,
              speakerCardId: guest.id,
              timestamp: Date.now(),
              emotion: guestEmotion.emotion,
              ...(meta.thinking ? { thinking: meta.thinking } : {}),
              ...(meta.usage ? { usage: meta.usage } : {}),
              ...(meta.inlineImages && meta.inlineImages.length > 0 ? { images: meta.inlineImages } : {}),
            };
            const next = [...messagesRef.current, guestMsg];
            messagesRef.current = next;
            setMessages(next);
            void store.saveSessionAsync(requestCardId, next);
            return `「${guest.name}」已完成客串发言`;
          } catch (e) {
            return e instanceof Error ? `客串发言失败：${e.message}` : '客串发言失败';
          } finally {
            if (requestControllerRef.current === controller) {
              requestControllerRef.current = null;
              isLoadingRef.current = false;
              setIsLoading(false);
            }
          }
        },
        sendAsCharacter: (speakerName, text) => {
          const q = speakerName.trim().toLowerCase();
          const matchedCard = availableCards.find((c) => c.name.toLowerCase() === q || (c.nickname || '').toLowerCase() === q)
            || availableCards.find((c) => c.name.toLowerCase().includes(q) || (c.nickname || '').toLowerCase().includes(q));
          const isNarrator = !matchedCard && /^(?:system|narrator|旁白|系统)$/i.test(speakerName.trim());
          const body = matchedCard || isNarrator ? text : `【${speakerName.trim()}】\n${text}`;
          const inserted: ChatMsg = {
            id: createMessageId(),
            role: isNarrator ? 'system' : 'assistant',
            content: body,
            ...(matchedCard ? { speakerCardId: matchedCard.id } : {}),
            timestamp: Date.now(),
          };
          const next = [...messagesRef.current, inserted];
          messagesRef.current = next;
          setMessages(next);
          void store.saveSessionAsync(activeCard.id, next);
          return `已以「${matchedCard ? matchedCard.name : speakerName.trim()}」身份插入消息`;
        },
        insertComment: (text) => appendScopedSlashNote(slashOwnerBranchId, 'private', text),
        switchToCharacter: (query) => {
          const q = query.trim().toLowerCase();
          if (!q) return `可切换角色：${availableCards.slice(0, 10).map((c) => c.name).join('、')}`;
          const target = availableCards.find((c) => c.name.toLowerCase() === q || (c.nickname || '').toLowerCase() === q)
            || availableCards.find((c) => c.name.toLowerCase().includes(q) || (c.nickname || '').toLowerCase().includes(q));
          if (!target) return `未在角色库找到匹配「${query}」的角色`;
          if (target.id === activeCard.id) return `当前已经在「${target.name}」的对话中`;
          if (onSelectCard) {
            onSelectCard(target);
            return `已切换到角色「${target.name}」`;
          }
          store.setActiveCard(target.id);
          return `已切换活动角色为「${target.name}」`;
        },
        regenerateLast: async () => {
          const lastAi = [...messagesRef.current].reverse().find((m) => m.role === 'assistant');
          if (!lastAi) {
            showFeatureNotice('当前没有可重生成的 AI 回复');
            return;
          }
          await regenerateAssistantMessage(lastAi);
        },
        setChatDisplayMode: (mode) => {
          const saved = store.saveGenerationConfig({ ...store.getGenerationConfig(), chatDisplayMode: mode });
          if (saved) setGenerationConfigVersion((v) => v + 1);
          return mode === 'document'
            ? '已切换为小说文档阅读排版 (/flat)'
            : mode === 'single'
              ? '已切换为纯享单页小说聚焦排版 (/single)'
              : '已切换为气泡对话排版 (/bubble)';
        },
        openTimeline: () => {
          setShowTimelineModal(true);
          return `已打开「${activeCard.name}」剧情时间轴（共 ${messagesRef.current.length} 层楼）`;
        },
        manageSceneTracker: async (rawArg) => {
          if (rawArg.toLowerCase() === 'auto') {
            const targetCardId = activeCard.id;
            setSyncingTracker(true);
            const ctrl = new AbortController();
            const releaseCtrl = trackAuxController(ctrl);
            try {
              const prompt = buildTrackerUpdatePrompt(
                sceneTrackerState,
                messagesRef.current.slice(-6),
                activeCard.nickname || activeCard.name,
                store.getTavernModelConfig().userName || '旅人',
              );
              const raw = await runTavernTextModel(prompt.systemPrompt, prompt.userPrompt, ctrl.signal, 'objective_eval');
              if (ctrl.signal.aborted || activeCardIdRef.current !== targetCardId) {
                return '场景状态同步已取消（角色已切换）';
              }
              const parsed = parseTrackerUpdateJson(raw, sceneTrackerState);
              if (!parsed) return 'AI 未返回有效状态 JSON，请稍后重试';
              const saved = saveTavernSceneTracker(targetCardId, parsed);
              setSceneTrackerState(saved);
              return `✨ 已自动同步场景状态（${[saved.time, saved.location, saved.mood].filter(Boolean).join(' · ') || '已更新'}）`;
            } finally {
              releaseCtrl();
              setSyncingTracker(false);
            }
          }
          setShowTrackerModal(true);
          return `已打开「${activeCard.name}」场景状态追踪面板`;
        },
        deleteMessagesByName: async (targetName) => {
          const q = targetName.trim().toLowerCase();
          const curUser = (store.getTavernModelConfig().userName || '旅人').trim().toLowerCase();
          const isUserTarget = q === 'user' || q === '玩家' || q === '我' || q === curUser;
          const matchedCardIds = new Set(
            availableCards
              .filter((c) => c.name.toLowerCase() === q || (c.nickname || '').toLowerCase() === q || c.name.toLowerCase().includes(q))
              .map((c) => c.id),
          );
          const before = messagesRef.current;
          const remaining = before.filter((m) => {
            if (isUserTarget) return m.role !== 'user';
            if (m.role !== 'assistant') return true;
            const sid = m.speakerCardId || activeCard.id;
            return !matchedCardIds.has(sid);
          });
          const removedCount = before.length - remaining.length;
          if (removedCount === 0) return `未找到属于「${targetName}」的消息`;
          const safeNext = remaining.length > 0 ? remaining : before.slice(0, 1);
          const actualRemoved = before.length - safeNext.length;
          if (actualRemoved === 0) return `仅剩首条消息，已保留以免清空对话`;
          if (!await recordAutoBackupBeforeMutation(`/delname ${targetName} 前自动备份`, before)) return '无法保存恢复快照，未删除消息';
          messagesRef.current = safeNext;
          setMessages(safeNext);
          void store.saveSessionAsync(activeCard.id, safeNext);
          noteMemorySourcesChanged(safeNext);
          return `已删除属于「${targetName}」的 ${actualRemoved} 条消息（已自动备份）`;
        },
        deleteCurrentSwipe: async () => {
          const lastAi = [...messagesRef.current].reverse().find((m) => m.role === 'assistant');
          if (!lastAi || !lastAi.candidateReplies || lastAi.candidateReplies.length < 2) {
            return '最后一条 AI 回复只有 1 个候选，无法继续删除';
          }
          return await deleteAssistantCandidate(lastAi.id) ? '已删除当前展示的候选回复' : '候选未删除：保存失败或对话已变化';
        },
        createCheckpoint: async (title) => {
          const history = messagesRef.current;
          const anchor = history.at(-1);
          if (!anchor) return '当前没有可保存的消息';
          const label = title || '检查点 · ' + history.length + '楼';
          const archive = await saveMessageCheckpoint(anchor, label);
          return archive ? '已保存检查点「' + archive.title + '」' : '检查点未保存：存储不足或对话已变化';
        },
        backToMainChat: async () => {
          const curArch = activeArchiveId ? archives.find((a) => a.id === activeArchiveId) : undefined;
          const parent = curArch?.parentArchiveId ? archives.find((a) => a.id === curArch.parentArchiveId) : undefined;
          if (!parent) return '当前已在主线或未找到父级主线存档';
          const ok = await restoreArchive(parent);
          return ok ? `已返回主线存档「${parent.title}」` : '已取消返回主线存档';
        },
        setCardBackground: (urlOrClear) => {
          if (store.getCards().find((card) => card.id === activeCard.id)?.sceneWallpaperLocked) {
            return '🔒 当前角色背景已锁定（请先输入 /bg-unlock 解锁后再切换）';
          }
          const v = urlOrClear.trim();
          if (!v || v.toLowerCase() === 'clear' || v.toLowerCase() === 'off' || v === '清除') {
            setCardWallpaperOverride({ wallpaper: undefined, overlay: effectiveSceneWallpaperOverlay });
            void store.patchCardInPlaceAsync(activeCard.id, (card) => ({ ...card, sceneWallpaper: undefined }));
            return '已清除当前角色的专属背景图';
          }
          if (!/^(?:https?:\/\/|data:image\/)/i.test(v)) {
            return '用法：/bg <https://图片链接> 或 /bg clear';
          }
          setCardWallpaperOverride({ wallpaper: v, overlay: effectiveSceneWallpaperOverlay });
          void store.patchCardInPlaceAsync(activeCard.id, (card) => ({ ...card, sceneWallpaper: v }));
          return '已锁定当前角色的专属聊天背景图';
        },
        jumpToFloor: (rawTarget) => {
          const list = messagesRef.current;
          if (list.length === 0) return '当前对话为空';
          const q = rawTarget.trim().toLowerCase();
          let targetIdx = -1;
          if (q === 'top' || q === 'first' || q === '顶部' || q === '开头') {
            targetIdx = 0;
          } else if (q === 'bottom' || q === 'last' || q === '底部' || q === '末尾') {
            targetIdx = list.length - 1;
          } else {
            const num = Number(q.replace(/^#/, ''));
            if (Number.isInteger(num) && num >= 1 && num <= list.length) {
              targetIdx = num - 1;
            } else if (Number.isInteger(num) && num < 0) {
              targetIdx = Math.max(0, Math.min(list.length - 1, list.length + num));
            }
          }
          if (targetIdx < 0 || !list[targetIdx]) {
            return `楼层号超出范围（当前共 ${list.length} 楼，请输入 1..${list.length} / top / bottom）`;
          }
          locateMessage(list[targetIdx].id);
          return `已跳转到第 #${targetIdx + 1} 楼`;
        },
        promptButtons: openSlashButtonsDialog,
        promptInput: openSlashInputDialog,
        getActivePresetName: () => {
          const cfg = loadTavernJailbreakConfig();
          return resolveActiveTavernJailbreakPreset(cfg).preset?.name || cfg.presets.find((p) => p.id === cfg.activePresetId)?.name || '';
        },
        getWorldbookState: (query) => {
          const q = query.trim().toLowerCase();
          if (!q) return null;
          const books = loadTavernWorldbooks();
          const hit = books.find((b) => b.name.toLowerCase() === q) || books.find((b) => b.name.toLowerCase().includes(q));
          return hit ? hit.enabled : null;
        },
        getChatMessageCount: () => messagesRef.current.filter((m) => !m.hiddenFromAi).length,
      });
      return !result.handled ? '无法解析斜杠命令' : result.abortedReason;
      } catch (error) {
        return error instanceof Error ? error.message : '执行斜杠命令失败';
      } finally {
        slashScriptDepthRef.current = Math.max(0, slashScriptDepthRef.current - 1);
      }
};
