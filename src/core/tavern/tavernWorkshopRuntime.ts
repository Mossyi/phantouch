import type { TavernDepthInjectedMessage } from './tavernJailbreak';
import {
  buildDraftUpgradePrompt,
  buildMessageRewritePrompt,
  type TavernRewriteStyle,
} from './tavernSlopInspector';
import {
  TAVERN_CHARACTER_STATS_STORAGE_KEY,
  adjustCharacterStatValue,
  buildCharacterStatsDepthEntry,
  buildCharacterStatsUpdatePrompt,
  loadTavernCharacterStats,
  parseAndApplyCharacterStatsDeltaJson,
  saveTavernCharacterStats,
  type TavernCharacterStatsState,
} from './tavernCharacterStats';
import {
  estimateChatApiCost,
  formatChatCostSummary,
} from './tavernCostEstimator';
import {
  TAVERN_GROUP_RELATIONS_STORAGE_KEY,
  buildGroupRelationsDepthEntry,
  loadTavernGroupRelations,
  saveTavernGroupRelations,
  type TavernGroupRelationsState,
} from './tavernGroupRelations';
import { findPhraseSnippetByQuery } from './tavernPhraseSnippets';
import {
  buildStoryChoicesPrompt,
  parseStoryChoicesJson,
  type TavernStoryChoice,
} from './tavernStoryChoices';
import {
  TAVERN_WORLD_CLOCK_STORAGE_KEY,
  advanceWorldClock,
  applyWorldClockCommandArg,
  buildWorldClockPromptBlock,
  computeWorldClockSnapshot,
  loadTavernWorldClock,
  saveTavernWorldClock,
  type TavernWorldClockState,
} from './tavernWorldClock';
import {
  BUILT_IN_DIRECTOR_STAGE_PRESETS,
  buildDirectorStagePromptBlock,
  createEmptyDirectorStageCue,
  parseDirectorStageCommand,
  type DirectorStageCueState,
} from './tavernDirectorStage';
import {
  TAVERN_PLOT_ORACLE_STORAGE_KEY,
  loadTavernPlotOracle,
  rollFateOracle,
  rollSparkTwist,
  saveTavernPlotOracle,
  type TavernPlotOracleState,
} from './tavernPlotOracle';
import {
  TAVERN_INVENTORY_STORAGE_KEY,
  applyInventoryCommandArg,
  buildInventoryPromptBlock,
  loadTavernInventory,
  saveTavernInventory,
  type TavernInventoryState,
} from './tavernInventory';
import {
  TAVERN_CLUE_BOARD_STORAGE_KEY,
  addClueBoardItem,
  buildClueBoardPromptBlock,
  loadTavernClueBoard,
  saveTavernClueBoard,
  type TavernClueBoardState,
} from './tavernClueBoard';
import {
  TAVERN_WORD_BAN_STORAGE_KEY,
  addCustomWordBan,
  buildWordBanPromptBlock,
  loadTavernWordBan,
  removeCustomWordBan,
  saveTavernWordBan,
  type TavernWordBanState,
} from './tavernWordBan';
import {
  TAVERN_NARRATIVE_STYLE_STORAGE_KEY,
  applyPovCommandArg,
  buildNarrativeStylePromptBlock,
  loadTavernNarrativeStyle,
  saveTavernNarrativeStyle,
  type TavernNarrativeStyleState,
} from './tavernNarrativeStyle';
import {
  TAVERN_ARC_BEATS_STORAGE_KEY,
  advanceToNextArcBeat,
  buildArcBeatsPromptBlock,
  loadTavernArcBeats,
  saveTavernArcBeats,
  type TavernArcBeatsState,
} from './tavernArcBeats';
import {
  TAVERN_LOCATION_MAP_STORAGE_KEY,
  buildLocationMapPromptBlock,
  loadTavernLocationMap,
  saveTavernLocationMap,
  travelToLocationByQuery,
  type TavernLocationMapState,
} from './tavernLocationMap';
import {
  TAVERN_WARDROBE_STORAGE_KEY,
  applyOutfitCommandArg,
  buildWardrobePromptBlock,
  loadTavernWardrobe,
  saveTavernWardrobe,
  type TavernWardrobeState,
} from './tavernWardrobe';
import {
  TAVERN_SPEECH_STYLE_STORAGE_KEY,
  buildSpeechStylePromptBlock,
  loadTavernSpeechStyle,
  saveTavernSpeechStyle,
  type TavernSpeechStyleState,
} from './tavernSpeechStyle';
import {
  TAVERN_FACTIONS_STORAGE_KEY,
  adjustFactionReputation,
  buildFactionsPromptBlock,
  loadTavernFactions,
  saveTavernFactions,
  type TavernFactionsState,
} from './tavernFactions';
import {
  TAVERN_STATUS_EFFECTS_STORAGE_KEY,
  addStatusEffectItem,
  buildStatusEffectsPromptBlock,
  loadTavernStatusEffects,
  saveTavernStatusEffects,
  tickStatusEffectsTurn,
  type TavernStatusEffectsState,
} from './tavernStatusEffects';
import {
  TAVERN_INWORLD_MSGS_STORAGE_KEY,
  buildInWorldMessagesPromptBlock,
  deliverInWorldMessage,
  loadTavernInWorldMessages,
  parseQuickSmsCommand,
  saveTavernInWorldMessages,
  type TavernInWorldMessagesState,
} from './tavernInWorldMessages';
import {
  TAVERN_CONTRACTS_LEDGER_STORAGE_KEY,
  addOathEntry,
  buildContractsLedgerPromptBlock,
  loadTavernContractsLedger,
  saveTavernContractsLedger,
  type TavernContractsLedgerState,
} from './tavernContractsLedger';
import {
  TAVERN_PSYCH_PROFILE_STORAGE_KEY,
  buildPsychProfilePromptBlock,
  loadTavernPsychProfile,
  saveTavernPsychProfile,
  type TavernPsychProfileState,
} from './tavernPsychProfile';
import {
  TAVERN_MILESTONES_STORAGE_KEY,
  addStoryMilestone,
  buildMilestonesPromptBlock,
  loadTavernMilestones,
  saveTavernMilestones,
  type TavernMilestonesState,
} from './tavernMilestones';
import {
  TAVERN_OUTPUT_BLUEPRINT_STORAGE_KEY,
  buildOutputBlueprintPromptBlock,
  loadTavernOutputBlueprint,
  saveTavernOutputBlueprint,
  type TavernOutputBlueprintState,
} from './tavernOutputBlueprint';

export {
  buildDraftUpgradePrompt,
  buildMessageRewritePrompt,
  adjustCharacterStatValue,
  buildCharacterStatsDepthEntry,
  buildCharacterStatsUpdatePrompt,
  loadTavernCharacterStats,
  parseAndApplyCharacterStatsDeltaJson,
  saveTavernCharacterStats,
  estimateChatApiCost,
  formatChatCostSummary,
  buildGroupRelationsDepthEntry,
  loadTavernGroupRelations,
  saveTavernGroupRelations,
  findPhraseSnippetByQuery,
  buildStoryChoicesPrompt,
  parseStoryChoicesJson,
  advanceWorldClock,
  applyWorldClockCommandArg,
  buildWorldClockPromptBlock,
  computeWorldClockSnapshot,
  loadTavernWorldClock,
  saveTavernWorldClock,
  BUILT_IN_DIRECTOR_STAGE_PRESETS,
  buildDirectorStagePromptBlock,
  createEmptyDirectorStageCue,
  parseDirectorStageCommand,
  loadTavernPlotOracle,
  rollFateOracle,
  rollSparkTwist,
  saveTavernPlotOracle,
  applyInventoryCommandArg,
  buildInventoryPromptBlock,
  loadTavernInventory,
  saveTavernInventory,
  addClueBoardItem,
  buildClueBoardPromptBlock,
  loadTavernClueBoard,
  saveTavernClueBoard,
  addCustomWordBan,
  buildWordBanPromptBlock,
  loadTavernWordBan,
  removeCustomWordBan,
  saveTavernWordBan,
  applyPovCommandArg,
  buildNarrativeStylePromptBlock,
  loadTavernNarrativeStyle,
  saveTavernNarrativeStyle,
  advanceToNextArcBeat,
  buildArcBeatsPromptBlock,
  loadTavernArcBeats,
  saveTavernArcBeats,
  buildLocationMapPromptBlock,
  loadTavernLocationMap,
  saveTavernLocationMap,
  travelToLocationByQuery,
  applyOutfitCommandArg,
  buildWardrobePromptBlock,
  loadTavernWardrobe,
  saveTavernWardrobe,
  buildSpeechStylePromptBlock,
  loadTavernSpeechStyle,
  saveTavernSpeechStyle,
  adjustFactionReputation,
  buildFactionsPromptBlock,
  loadTavernFactions,
  saveTavernFactions,
  addStatusEffectItem,
  buildStatusEffectsPromptBlock,
  loadTavernStatusEffects,
  saveTavernStatusEffects,
  tickStatusEffectsTurn,
  buildInWorldMessagesPromptBlock,
  deliverInWorldMessage,
  loadTavernInWorldMessages,
  parseQuickSmsCommand,
  saveTavernInWorldMessages,
  addOathEntry,
  buildContractsLedgerPromptBlock,
  loadTavernContractsLedger,
  saveTavernContractsLedger,
  buildPsychProfilePromptBlock,
  loadTavernPsychProfile,
  saveTavernPsychProfile,
  addStoryMilestone,
  buildMilestonesPromptBlock,
  loadTavernMilestones,
  saveTavernMilestones,
  buildOutputBlueprintPromptBlock,
  loadTavernOutputBlueprint,
  saveTavernOutputBlueprint,
};

export type {
  TavernRewriteStyle,
  TavernCharacterStatsState,
  TavernGroupRelationsState,
  TavernStoryChoice,
  TavernWorldClockState,
  DirectorStageCueState,
  TavernPlotOracleState,
  TavernInventoryState,
  TavernClueBoardState,
  TavernWordBanState,
  TavernNarrativeStyleState,
  TavernArcBeatsState,
  TavernLocationMapState,
  TavernWardrobeState,
  TavernSpeechStyleState,
  TavernFactionsState,
  TavernStatusEffectsState,
  TavernInWorldMessagesState,
  TavernContractsLedgerState,
  TavernPsychProfileState,
  TavernMilestonesState,
  TavernOutputBlueprintState,
};

export interface TavernWorkshopHydratedStates {
  characterStats: TavernCharacterStatsState;
  groupRelations: TavernGroupRelationsState;
  worldClock: TavernWorldClockState;
  plotOracle: TavernPlotOracleState;
  inventory: TavernInventoryState;
  clueBoard: TavernClueBoardState;
  wordBan: TavernWordBanState;
  narrativeStyle: TavernNarrativeStyleState;
  arcBeats: TavernArcBeatsState;
  locationMap: TavernLocationMapState;
  wardrobe: TavernWardrobeState;
  speechStyle: TavernSpeechStyleState;
  factions: TavernFactionsState;
  statusEffects: TavernStatusEffectsState;
  inWorldMessages: TavernInWorldMessagesState;
  contractsLedger: TavernContractsLedgerState;
  psychProfile: TavernPsychProfileState;
  milestones: TavernMilestonesState;
  outputBlueprint: TavernOutputBlueprintState;
}

export const loadAllWorkshopStatesForCard = (cardId: string): TavernWorkshopHydratedStates => ({
  characterStats: loadTavernCharacterStats(cardId),
  groupRelations: loadTavernGroupRelations(cardId),
  worldClock: loadTavernWorldClock(cardId),
  plotOracle: loadTavernPlotOracle(cardId),
  inventory: loadTavernInventory(cardId),
  clueBoard: loadTavernClueBoard(cardId),
  wordBan: loadTavernWordBan(),
  narrativeStyle: loadTavernNarrativeStyle(cardId),
  arcBeats: loadTavernArcBeats(cardId),
  locationMap: loadTavernLocationMap(cardId),
  wardrobe: loadTavernWardrobe(cardId),
  speechStyle: loadTavernSpeechStyle(cardId),
  factions: loadTavernFactions(cardId),
  statusEffects: loadTavernStatusEffects(cardId),
  inWorldMessages: loadTavernInWorldMessages(cardId),
  contractsLedger: loadTavernContractsLedger(cardId),
  psychProfile: loadTavernPsychProfile(cardId),
  milestones: loadTavernMilestones(cardId),
  outputBlueprint: loadTavernOutputBlueprint(cardId),
});

const hasStorageKey = (key: string): boolean => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
};

export const buildWorkshopDepthEntriesRuntime = (
  targetCardId: string,
  charLabel: string,
  userName: string,
  options?: {
    includeAutoTickPreview?: boolean;
    includeStageCue?: boolean;
    directorStageCue?: DirectorStageCueState | null;
    fallbackStates?: Partial<TavernWorkshopHydratedStates>;
  },
): {
  entries: TavernDepthInjectedMessage[];
  nextClockToCommit: TavernWorldClockState | null;
  nextStatusEffectsToCommit: TavernStatusEffectsState | null;
  shouldClearOneShotCue: boolean;
} => {
  const entries: TavernDepthInjectedMessage[] = [];
  let nextClockToCommit: TavernWorldClockState | null = null;
  let nextStatusEffectsToCommit: TavernStatusEffectsState | null = null;
  let shouldClearOneShotCue = false;
  const fb = options?.fallbackStates;

  if (hasStorageKey(TAVERN_CHARACTER_STATS_STORAGE_KEY) || fb?.characterStats?.enabled) {
    const liveCharStats = hasStorageKey(TAVERN_CHARACTER_STATS_STORAGE_KEY)
      ? loadTavernCharacterStats(targetCardId)
      : fb?.characterStats;
    if (liveCharStats) {
      const statEntry = buildCharacterStatsDepthEntry(liveCharStats, charLabel);
      if (statEntry) entries.push(statEntry);
    }
  }

  if (hasStorageKey(TAVERN_GROUP_RELATIONS_STORAGE_KEY) || fb?.groupRelations?.enabled) {
    const liveGroupRel = hasStorageKey(TAVERN_GROUP_RELATIONS_STORAGE_KEY)
      ? loadTavernGroupRelations(targetCardId)
      : fb?.groupRelations;
    if (liveGroupRel) {
      const relEntry = buildGroupRelationsDepthEntry(liveGroupRel);
      if (relEntry) entries.push(relEntry);
    }
  }

  if (hasStorageKey(TAVERN_WORLD_CLOCK_STORAGE_KEY) || fb?.worldClock?.enabled) {
    const liveClock = hasStorageKey(TAVERN_WORLD_CLOCK_STORAGE_KEY)
      ? loadTavernWorldClock(targetCardId)
      : fb?.worldClock;
    if (liveClock?.enabled) {
      const effectiveClock = options?.includeAutoTickPreview && liveClock.autoTickMinutes > 0
        ? advanceWorldClock(liveClock, liveClock.autoTickMinutes)
        : liveClock;
      if (effectiveClock !== liveClock) nextClockToCommit = effectiveClock;
      const clockBlock = buildWorldClockPromptBlock(effectiveClock);
      if (clockBlock) {
        entries.push({
          id: 'tavern_world_clock',
          depth: Math.max(0, Math.min(12, effectiveClock.injectDepth ?? 2)),
          role: 'system',
          order: 16,
          content: clockBlock,
        });
      }
    }
  }

  const liveCue = options?.directorStageCue;
  if (options?.includeStageCue && liveCue?.instruction.trim()) {
    const stageBlock = buildDirectorStagePromptBlock(liveCue);
    if (stageBlock) {
      entries.push({
        id: 'tavern_director_stage_cue',
        depth: 0,
        role: 'system',
        order: 98,
        content: stageBlock,
      });
    }
    if (!liveCue.sticky) shouldClearOneShotCue = true;
  }

  if (hasStorageKey(TAVERN_INVENTORY_STORAGE_KEY) || fb?.inventory?.enabled) {
    const liveInventory = hasStorageKey(TAVERN_INVENTORY_STORAGE_KEY)
      ? loadTavernInventory(targetCardId)
      : fb?.inventory;
    if (liveInventory?.enabled) {
      const invBlock = buildInventoryPromptBlock(liveInventory);
      if (invBlock) entries.push({ id: 'tavern_inventory', depth: Math.max(0, Math.min(12, liveInventory.injectDepth ?? 2)), role: 'system', order: 17, content: invBlock });
    }
  }

  if (hasStorageKey(TAVERN_CLUE_BOARD_STORAGE_KEY) || fb?.clueBoard?.enabled) {
    const liveClueBoard = hasStorageKey(TAVERN_CLUE_BOARD_STORAGE_KEY)
      ? loadTavernClueBoard(targetCardId)
      : fb?.clueBoard;
    if (liveClueBoard?.enabled) {
      const clueBlock = buildClueBoardPromptBlock(liveClueBoard, charLabel);
      if (clueBlock) entries.push({ id: 'tavern_clue_board', depth: Math.max(0, Math.min(12, liveClueBoard.injectDepth ?? 3)), role: 'system', order: 18, content: clueBlock });
    }
  }

  if (hasStorageKey(TAVERN_WORD_BAN_STORAGE_KEY) || fb?.wordBan?.enabled) {
    const liveWordBan = hasStorageKey(TAVERN_WORD_BAN_STORAGE_KEY)
      ? loadTavernWordBan()
      : fb?.wordBan;
    if (liveWordBan?.enabled) {
      const banBlock = buildWordBanPromptBlock(liveWordBan);
      if (banBlock) entries.push({ id: 'tavern_word_ban', depth: 1, role: 'system', order: 22, content: banBlock });
    }
  }

  if (hasStorageKey(TAVERN_NARRATIVE_STYLE_STORAGE_KEY) || fb?.narrativeStyle?.enabled) {
    const liveNarrativeStyle = hasStorageKey(TAVERN_NARRATIVE_STYLE_STORAGE_KEY)
      ? loadTavernNarrativeStyle(targetCardId)
      : fb?.narrativeStyle;
    if (liveNarrativeStyle?.enabled) {
      const styleBlock = buildNarrativeStylePromptBlock(liveNarrativeStyle);
      if (styleBlock) entries.push({ id: 'tavern_narrative_style', depth: 1, role: 'system', order: 23, content: styleBlock });
    }
  }

  if (hasStorageKey(TAVERN_ARC_BEATS_STORAGE_KEY) || fb?.arcBeats?.enabled) {
    const liveArcBeats = hasStorageKey(TAVERN_ARC_BEATS_STORAGE_KEY)
      ? loadTavernArcBeats(targetCardId)
      : fb?.arcBeats;
    if (liveArcBeats?.enabled) {
      const arcBlock = buildArcBeatsPromptBlock(liveArcBeats);
      if (arcBlock) entries.push({ id: 'tavern_arc_beats', depth: Math.max(0, Math.min(12, liveArcBeats.injectDepth ?? 2)), role: 'system', order: 19, content: arcBlock });
    }
  }

  if (hasStorageKey(TAVERN_LOCATION_MAP_STORAGE_KEY) || fb?.locationMap?.enabled) {
    const liveLocationMap = hasStorageKey(TAVERN_LOCATION_MAP_STORAGE_KEY)
      ? loadTavernLocationMap(targetCardId)
      : fb?.locationMap;
    if (liveLocationMap?.enabled) {
      const mapBlock = buildLocationMapPromptBlock(liveLocationMap);
      if (mapBlock) entries.push({ id: 'tavern_location_map', depth: Math.max(0, Math.min(12, liveLocationMap.injectDepth ?? 2)), role: 'system', order: 20, content: mapBlock });
    }
  }

  if (hasStorageKey(TAVERN_WARDROBE_STORAGE_KEY) || fb?.wardrobe?.enabled) {
    const liveWardrobe = hasStorageKey(TAVERN_WARDROBE_STORAGE_KEY)
      ? loadTavernWardrobe(targetCardId)
      : fb?.wardrobe;
    if (liveWardrobe?.enabled) {
      const wardBlock = buildWardrobePromptBlock(liveWardrobe, charLabel);
      if (wardBlock) entries.push({ id: 'tavern_wardrobe', depth: Math.max(0, Math.min(12, liveWardrobe.injectDepth ?? 2)), role: 'system', order: 21, content: wardBlock });
    }
  }

  if (hasStorageKey(TAVERN_SPEECH_STYLE_STORAGE_KEY) || fb?.speechStyle?.enabled) {
    const liveSpeechStyle = hasStorageKey(TAVERN_SPEECH_STYLE_STORAGE_KEY)
      ? loadTavernSpeechStyle(targetCardId)
      : fb?.speechStyle;
    if (liveSpeechStyle?.enabled) {
      const voiceBlock = buildSpeechStylePromptBlock(liveSpeechStyle, charLabel);
      if (voiceBlock) entries.push({ id: 'tavern_speech_style', depth: 1, role: 'system', order: 24, content: voiceBlock });
    }
  }

  if (hasStorageKey(TAVERN_FACTIONS_STORAGE_KEY) || fb?.factions?.enabled) {
    const liveFactions = hasStorageKey(TAVERN_FACTIONS_STORAGE_KEY)
      ? loadTavernFactions(targetCardId)
      : fb?.factions;
    if (liveFactions?.enabled) {
      const facBlock = buildFactionsPromptBlock(liveFactions);
      if (facBlock) entries.push({ id: 'tavern_factions', depth: Math.max(0, Math.min(12, liveFactions.injectDepth ?? 3)), role: 'system', order: 25, content: facBlock });
    }
  }

  if (hasStorageKey(TAVERN_STATUS_EFFECTS_STORAGE_KEY) || fb?.statusEffects?.enabled) {
    const liveStatusEffects = hasStorageKey(TAVERN_STATUS_EFFECTS_STORAGE_KEY)
      ? loadTavernStatusEffects(targetCardId)
      : fb?.statusEffects;
    if (liveStatusEffects?.enabled && liveStatusEffects.effects.length > 0) {
      const effBlock = buildStatusEffectsPromptBlock(liveStatusEffects, charLabel, userName);
      if (effBlock) entries.push({ id: 'tavern_status_effects', depth: Math.max(0, Math.min(12, liveStatusEffects.injectDepth ?? 2)), role: 'system', order: 26, content: effBlock });
      if (options?.includeAutoTickPreview) {
        const ticked = tickStatusEffectsTurn(liveStatusEffects);
        if (ticked.next !== liveStatusEffects) nextStatusEffectsToCommit = ticked.next;
      }
    }
  }

  if (hasStorageKey(TAVERN_INWORLD_MSGS_STORAGE_KEY) || fb?.inWorldMessages?.enabled) {
    const liveInWorld = hasStorageKey(TAVERN_INWORLD_MSGS_STORAGE_KEY)
      ? loadTavernInWorldMessages(targetCardId)
      : fb?.inWorldMessages;
    if (liveInWorld?.enabled) {
      const iwBlock = buildInWorldMessagesPromptBlock(liveInWorld);
      if (iwBlock) entries.push({ id: 'tavern_inworld_msgs', depth: Math.max(0, Math.min(12, liveInWorld.injectDepth ?? 2)), role: 'system', order: 27, content: iwBlock });
    }
  }

  if (hasStorageKey(TAVERN_CONTRACTS_LEDGER_STORAGE_KEY) || fb?.contractsLedger?.enabled) {
    const liveContracts = hasStorageKey(TAVERN_CONTRACTS_LEDGER_STORAGE_KEY)
      ? loadTavernContractsLedger(targetCardId)
      : fb?.contractsLedger;
    if (liveContracts?.enabled) {
      const oathBlock = buildContractsLedgerPromptBlock(liveContracts);
      if (oathBlock) entries.push({ id: 'tavern_contracts_ledger', depth: Math.max(0, Math.min(12, liveContracts.injectDepth ?? 3)), role: 'system', order: 28, content: oathBlock });
    }
  }

  if (hasStorageKey(TAVERN_PSYCH_PROFILE_STORAGE_KEY) || fb?.psychProfile?.enabled) {
    const livePsych = hasStorageKey(TAVERN_PSYCH_PROFILE_STORAGE_KEY)
      ? loadTavernPsychProfile(targetCardId)
      : fb?.psychProfile;
    if (livePsych?.enabled) {
      const psychBlock = buildPsychProfilePromptBlock(livePsych, charLabel);
      if (psychBlock) entries.push({ id: 'tavern_psych_profile', depth: 2, role: 'system', order: 29, content: psychBlock });
    }
  }

  if (hasStorageKey(TAVERN_MILESTONES_STORAGE_KEY) || fb?.milestones?.enabled) {
    const liveMilestones = hasStorageKey(TAVERN_MILESTONES_STORAGE_KEY)
      ? loadTavernMilestones(targetCardId)
      : fb?.milestones;
    if (liveMilestones?.enabled) {
      const msBlock = buildMilestonesPromptBlock(liveMilestones);
      if (msBlock) entries.push({ id: 'tavern_milestones', depth: Math.max(0, Math.min(12, liveMilestones.injectDepth ?? 3)), role: 'system', order: 30, content: msBlock });
    }
  }

  if (hasStorageKey(TAVERN_OUTPUT_BLUEPRINT_STORAGE_KEY) || fb?.outputBlueprint?.enabled) {
    const liveBlueprint = hasStorageKey(TAVERN_OUTPUT_BLUEPRINT_STORAGE_KEY)
      ? loadTavernOutputBlueprint(targetCardId)
      : fb?.outputBlueprint;
    if (liveBlueprint?.enabled) {
      const bpBlock = buildOutputBlueprintPromptBlock(liveBlueprint);
      if (bpBlock) entries.push({ id: 'tavern_output_blueprint', depth: 1, role: 'system', order: 31, content: bpBlock });
    }
  }

  return { entries, nextClockToCommit, nextStatusEffectsToCommit, shouldClearOneShotCue };
};
