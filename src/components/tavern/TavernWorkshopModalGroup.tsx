import React, { Suspense, lazy } from 'react';
import type {
  TavernWorldClockState,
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
} from '../../core/tavern/tavernWorkshopRuntime';

// Wave 65 (Split 20.2): 3 thematic lazy modal chunks (World / Plot / Style)
const TavernWorldClockModal = lazy(() => import('./TavernWorkshopWorldModals').then((m) => ({ default: m.TavernWorldClockModal })));
const TavernInventoryModal = lazy(() => import('./TavernWorkshopWorldModals').then((m) => ({ default: m.TavernInventoryModal })));
const TavernLocationMapModal = lazy(() => import('./TavernWorkshopWorldModals').then((m) => ({ default: m.TavernLocationMapModal })));
const TavernWardrobeModal = lazy(() => import('./TavernWorkshopWorldModals').then((m) => ({ default: m.TavernWardrobeModal })));
const TavernStatusEffectsModal = lazy(() => import('./TavernWorkshopWorldModals').then((m) => ({ default: m.TavernStatusEffectsModal })));

const TavernPlotOracleModal = lazy(() => import('./TavernWorkshopPlotModals').then((m) => ({ default: m.TavernPlotOracleModal })));
const TavernClueBoardModal = lazy(() => import('./TavernWorkshopPlotModals').then((m) => ({ default: m.TavernClueBoardModal })));
const TavernArcBeatsModal = lazy(() => import('./TavernWorkshopPlotModals').then((m) => ({ default: m.TavernArcBeatsModal })));
const TavernFactionsModal = lazy(() => import('./TavernWorkshopPlotModals').then((m) => ({ default: m.TavernFactionsModal })));
const TavernInWorldMessagesModal = lazy(() => import('./TavernWorkshopPlotModals').then((m) => ({ default: m.TavernInWorldMessagesModal })));
const TavernContractsLedgerModal = lazy(() => import('./TavernWorkshopPlotModals').then((m) => ({ default: m.TavernContractsLedgerModal })));

const TavernWordBanModal = lazy(() => import('./TavernWorkshopStyleModals').then((m) => ({ default: m.TavernWordBanModal })));
const TavernNarrativeStyleModal = lazy(() => import('./TavernWorkshopStyleModals').then((m) => ({ default: m.TavernNarrativeStyleModal })));
const TavernSpeechStyleModal = lazy(() => import('./TavernWorkshopStyleModals').then((m) => ({ default: m.TavernSpeechStyleModal })));
const TavernPsychProfileModal = lazy(() => import('./TavernWorkshopStyleModals').then((m) => ({ default: m.TavernPsychProfileModal })));
const TavernMilestonesModal = lazy(() => import('./TavernWorkshopStyleModals').then((m) => ({ default: m.TavernMilestonesModal })));
const TavernOutputBlueprintModal = lazy(() => import('./TavernWorkshopStyleModals').then((m) => ({ default: m.TavernOutputBlueprintModal })));

type WorkshopRuntimeMod = typeof import('../../core/tavern/tavernWorkshopRuntime');

export interface TavernWorkshopModalGroupProps {
  cardId: string;
  charName: string;
  messages: ReadonlyArray<{ id: string; role: string; content: string; timestamp?: number }>;
  workshopRuntime: WorkshopRuntimeMod;
  openFlags: {
    worldClock: boolean;
    plotOracle: boolean;
    inventory: boolean;
    clueBoard: boolean;
    wordBan: boolean;
    narrativeStyle: boolean;
    arcBeats: boolean;
    locationMap: boolean;
    wardrobe: boolean;
    speechStyle: boolean;
    factions: boolean;
    statusEffects: boolean;
    inWorldMessages: boolean;
    contractsLedger: boolean;
    psychProfile: boolean;
    milestones: boolean;
    outputBlueprint: boolean;
  };
  states: {
    worldClock: TavernWorldClockState | null;
    plotOracle: TavernPlotOracleState | null;
    inventory: TavernInventoryState | null;
    clueBoard: TavernClueBoardState | null;
    wordBan: TavernWordBanState | null;
    narrativeStyle: TavernNarrativeStyleState | null;
    arcBeats: TavernArcBeatsState | null;
    locationMap: TavernLocationMapState | null;
    wardrobe: TavernWardrobeState | null;
    speechStyle: TavernSpeechStyleState | null;
    factions: TavernFactionsState | null;
    statusEffects: TavernStatusEffectsState | null;
    inWorldMessages: TavernInWorldMessagesState | null;
    contractsLedger: TavernContractsLedgerState | null;
    psychProfile: TavernPsychProfileState | null;
    milestones: TavernMilestonesState | null;
    outputBlueprint: TavernOutputBlueprintState | null;
  };
  onUpdate: {
    worldClock: (next: TavernWorldClockState) => void;
    plotOracle: (next: TavernPlotOracleState) => void;
    inventory: (next: TavernInventoryState) => void;
    clueBoard: (next: TavernClueBoardState) => void;
    wordBan: (next: TavernWordBanState) => void;
    narrativeStyle: (next: TavernNarrativeStyleState) => void;
    arcBeats: (next: TavernArcBeatsState) => void;
    locationMap: (next: TavernLocationMapState) => void;
    wardrobe: (next: TavernWardrobeState) => void;
    speechStyle: (next: TavernSpeechStyleState) => void;
    factions: (next: TavernFactionsState) => void;
    statusEffects: (next: TavernStatusEffectsState) => void;
    inWorldMessages: (next: TavernInWorldMessagesState) => void;
    contractsLedger: (next: TavernContractsLedgerState) => void;
    psychProfile: (next: TavernPsychProfileState) => void;
    milestones: (next: TavernMilestonesState) => void;
    outputBlueprint: (next: TavernOutputBlueprintState) => void;
  };
  onClose: {
    worldClock: () => void;
    plotOracle: () => void;
    inventory: () => void;
    clueBoard: () => void;
    wordBan: () => void;
    narrativeStyle: () => void;
    arcBeats: () => void;
    locationMap: () => void;
    wardrobe: () => void;
    speechStyle: () => void;
    factions: () => void;
    statusEffects: () => void;
    inWorldMessages: () => void;
    contractsLedger: () => void;
    psychProfile: () => void;
    milestones: () => void;
    outputBlueprint: () => void;
  };
  onApplyDirectorCue: (cueText: string) => void;
  onJumpToFloor: (floorOneBased: number) => void;
}

export const TavernWorkshopModalGroup: React.FC<TavernWorkshopModalGroupProps> = ({
  cardId,
  charName,
  messages,
  workshopRuntime,
  openFlags,
  states,
  onUpdate,
  onClose,
  onApplyDirectorCue,
  onJumpToFloor,
}) => (
  <Suspense fallback={null}>
    {openFlags.worldClock && states.worldClock && (
      <TavernWorldClockModal
        open={true}
        charName={charName}
        state={states.worldClock}
        onChange={(next) => onUpdate.worldClock(workshopRuntime.saveTavernWorldClock(cardId, next))}
        onClose={onClose.worldClock}
      />
    )}

    {openFlags.plotOracle && states.plotOracle && (
      <TavernPlotOracleModal
        open={true}
        state={states.plotOracle}
        onChange={(next) => onUpdate.plotOracle(workshopRuntime.saveTavernPlotOracle(cardId, next))}
        onApplyDirectorCue={onApplyDirectorCue}
        onClose={onClose.plotOracle}
      />
    )}

    {openFlags.inventory && states.inventory && (
      <TavernInventoryModal
        open={true}
        charName={charName}
        state={states.inventory}
        onChange={(next) => onUpdate.inventory(workshopRuntime.saveTavernInventory(cardId, next))}
        onClose={onClose.inventory}
      />
    )}

    {openFlags.clueBoard && states.clueBoard && (
      <TavernClueBoardModal
        open={true}
        charName={charName}
        currentFloorCount={messages.length}
        state={states.clueBoard}
        onChange={(next) => onUpdate.clueBoard(workshopRuntime.saveTavernClueBoard(cardId, next))}
        onClose={onClose.clueBoard}
      />
    )}

    {openFlags.wordBan && states.wordBan && (
      <TavernWordBanModal
        open={true}
        latestAssistantText={[...messages].reverse().find((m) => m.role === 'assistant')?.content || ''}
        state={states.wordBan}
        onChange={(next) => onUpdate.wordBan(workshopRuntime.saveTavernWordBan(next))}
        onClose={onClose.wordBan}
      />
    )}

    {openFlags.narrativeStyle && states.narrativeStyle && (
      <TavernNarrativeStyleModal
        open={true}
        charName={charName}
        state={states.narrativeStyle}
        onChange={(next) => onUpdate.narrativeStyle(workshopRuntime.saveTavernNarrativeStyle(cardId, next))}
        onClose={onClose.narrativeStyle}
      />
    )}

    {openFlags.arcBeats && states.arcBeats && (
      <TavernArcBeatsModal
        open={true}
        charName={charName}
        state={states.arcBeats}
        onChange={(next) => onUpdate.arcBeats(workshopRuntime.saveTavernArcBeats(cardId, next))}
        onClose={onClose.arcBeats}
      />
    )}

    {openFlags.locationMap && states.locationMap && (
      <TavernLocationMapModal
        open={true}
        charName={charName}
        state={states.locationMap}
        onChange={(next) => onUpdate.locationMap(workshopRuntime.saveTavernLocationMap(cardId, next))}
        onClose={onClose.locationMap}
      />
    )}

    {openFlags.wardrobe && states.wardrobe && (
      <TavernWardrobeModal
        open={true}
        charName={charName}
        state={states.wardrobe}
        onChange={(next) => onUpdate.wardrobe(workshopRuntime.saveTavernWardrobe(cardId, next))}
        onClose={onClose.wardrobe}
      />
    )}

    {openFlags.speechStyle && states.speechStyle && (
      <TavernSpeechStyleModal
        open={true}
        charName={charName}
        state={states.speechStyle}
        onChange={(next) => onUpdate.speechStyle(workshopRuntime.saveTavernSpeechStyle(cardId, next))}
        onClose={onClose.speechStyle}
      />
    )}

    {openFlags.factions && states.factions && (
      <TavernFactionsModal
        open={true}
        state={states.factions}
        onChange={(next) => onUpdate.factions(workshopRuntime.saveTavernFactions(cardId, next))}
        onClose={onClose.factions}
      />
    )}

    {openFlags.statusEffects && states.statusEffects && (
      <TavernStatusEffectsModal
        open={true}
        charName={charName}
        state={states.statusEffects}
        onChange={(next) => onUpdate.statusEffects(workshopRuntime.saveTavernStatusEffects(cardId, next))}
        onClose={onClose.statusEffects}
      />
    )}

    {openFlags.inWorldMessages && states.inWorldMessages && (
      <TavernInWorldMessagesModal
        open={true}
        charName={charName}
        state={states.inWorldMessages}
        onChange={(next) => onUpdate.inWorldMessages(workshopRuntime.saveTavernInWorldMessages(cardId, next))}
        onClose={onClose.inWorldMessages}
      />
    )}

    {openFlags.contractsLedger && states.contractsLedger && (
      <TavernContractsLedgerModal
        open={true}
        charName={charName}
        state={states.contractsLedger}
        onChange={(next) => onUpdate.contractsLedger(workshopRuntime.saveTavernContractsLedger(cardId, next))}
        onClose={onClose.contractsLedger}
      />
    )}

    {openFlags.psychProfile && states.psychProfile && (
      <TavernPsychProfileModal
        open={true}
        charName={charName}
        state={states.psychProfile}
        onChange={(next) => onUpdate.psychProfile(workshopRuntime.saveTavernPsychProfile(cardId, next))}
        onClose={onClose.psychProfile}
      />
    )}

    {openFlags.milestones && states.milestones && (
      <TavernMilestonesModal
        open={true}
        charName={charName}
        latestFloorNumber={messages.length}
        latestExcerpt={messages[messages.length - 1]?.content?.replace(/\s+/g, ' ').slice(0, 120) || ''}
        state={states.milestones}
        onChange={(next) => onUpdate.milestones(workshopRuntime.saveTavernMilestones(cardId, next))}
        onJumpToFloor={onJumpToFloor}
        onClose={onClose.milestones}
      />
    )}

    {openFlags.outputBlueprint && states.outputBlueprint && (
      <TavernOutputBlueprintModal
        open={true}
        state={states.outputBlueprint}
        onChange={(next) => onUpdate.outputBlueprint(workshopRuntime.saveTavernOutputBlueprint(cardId, next))}
        onClose={onClose.outputBlueprint}
      />
    )}
  </Suspense>
);
