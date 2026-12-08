import {useCallback,useRef,type RefObject,type Dispatch,type SetStateAction} from 'react';
import type {LLMConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {loadTavernConnectionProfiles} from '../../core/tavern/tavernConnectionProfiles';
import {applyMatchMemorySummary,describeMatchError,generateMatchReplySuggestions,matchSummaryDueAt,matchTextCount,summarizeMatchRoomMemory,type MatchGlobalSettings,type MatchRoom,type MatchRooms} from '../../core/match/matchRooms';

type RoomAidsSetup={
 roomsRef:{current:MatchRooms};roomResetEpoch:{current:Record<string,number>};activeIdRef:RefObject<string|null>;
 summaryControllers:{current:Map<string,AbortController>};suggestAbortRef:{current:AbortController|null};mounted:RefObject<boolean>;
 llmConfig:LLMConfig;globalSettingsRef:{current:MatchGlobalSettings};connectionProfiles:ReturnType<typeof loadTavernConnectionProfiles>;
 summarizingRooms:Readonly<Record<string,boolean>>;setSummarizingRooms:Dispatch<SetStateAction<Record<string,boolean>>>;
 setSuggestionsByRoom:Dispatch<SetStateAction<Partial<Record<string,string[]>>>>;
 setShowStarters(open:boolean):void;setGeneratorId(id:string|null):void;setSuggestLoadingRoom(id:string|null):void;
 commitRooms(next:MatchRooms):Promise<boolean>;showToast(text:string):void;
};
export function useMatchAssistantAids({roomsRef,roomResetEpoch,activeIdRef,summaryControllers,suggestAbortRef,mounted,llmConfig,globalSettingsRef,connectionProfiles,summarizingRooms,setSummarizingRooms,setSuggestionsByRoom,setShowStarters,setGeneratorId,setSuggestLoadingRoom,commitRooms,showToast}:RoomAidsSetup){
  const manualSummaryRef = useRef(new Set<string>());
  const maybeAutoSummarizeMemory = useCallback((profile: MatchProfile, room: MatchRoom) => {
    const textCount = matchTextCount(room);
    if (textCount < matchSummaryDueAt(room) || summaryControllers.current.has(profile.id) || manualSummaryRef.current.has(profile.id)) return;
    const controller = new AbortController();
    summaryControllers.current.set(profile.id, controller);
    const epoch = roomResetEpoch.current[profile.id] || 0;
    const finish = (facts: readonly string[] | null) => {
      if (!mounted.current || controller.signal.aborted || (roomResetEpoch.current[profile.id] || 0) !== epoch) return;
      const live = roomsRef.current[profile.id];
      if (!live) return;
      const outcome = applyMatchMemorySummary(live, facts === null ? matchTextCount(live) : textCount, facts);
      commitRooms({ ...roomsRef.current, [profile.id]: outcome.room });
      if (outcome.added && activeIdRef.current === profile.id) showToast('已自动记住 ' + outcome.added + ' 条新信息');
    };
    void summarizeMatchRoomMemory(profile, room, llmConfig, controller.signal, {
      globalSettings: globalSettingsRef.current,
      connectionProfiles,
    }).then(finish, () => finish(null)).finally(() => {
      if (summaryControllers.current.get(profile.id) === controller) summaryControllers.current.delete(profile.id);
    });
  }, [commitRooms, connectionProfiles, llmConfig, showToast]);

  const handleRequestSuggestions = async (profile: MatchProfile) => {
    const id = profile.id;
    const liveRoom = roomsRef.current[id];
    if (!liveRoom) return;
    const epoch = roomResetEpoch.current[id] || 0;
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    setShowStarters(false);
    setGeneratorId(null);
    setSuggestLoadingRoom(id);
    try {
      const items = await generateMatchReplySuggestions(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        connectionProfiles,
      });
      if (!mounted.current || controller.signal.aborted || !roomsRef.current[id] || (roomResetEpoch.current[id] || 0) !== epoch) return;
      setSuggestionsByRoom(prev => ({ ...prev, [id]: items }));
    } catch {
      if (!controller.signal.aborted && mounted.current && activeIdRef.current === id) showToast('暂时没能生成建议，请稍后再试。');
    } finally {
      if (mounted.current && suggestAbortRef.current === controller) {
        suggestAbortRef.current = null;
        setSuggestLoadingRoom(null);
      }
    }
  };

  const handleManualSummarizeMemory = async (profile: MatchProfile) => {
    const id = profile.id;
    const liveRoom = roomsRef.current[id];
    if (!liveRoom || manualSummaryRef.current.has(id) || summarizingRooms[id]) return;
    manualSummaryRef.current.add(id);
    setSummarizingRooms(prev => ({ ...prev, [id]: true }));
    summaryControllers.current.get(id)?.abort();
    const controller = new AbortController();
    summaryControllers.current.set(id, controller);
    const epoch = roomResetEpoch.current[id] || 0;
    try {
      const facts = await summarizeMatchRoomMemory(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        connectionProfiles,
      });
      if (!mounted.current || controller.signal.aborted || (roomResetEpoch.current[id] || 0) !== epoch) return;
      const live = roomsRef.current[id];
      if (!live) return;
      const outcome = applyMatchMemorySummary(live, matchTextCount(liveRoom), facts);
      commitRooms({ ...roomsRef.current, [id]: outcome.room });
      if (activeIdRef.current === id) showToast(outcome.added > 0 ? '已提炼 ' + outcome.added + ' 条新记忆。' : '没有可新增的记忆。');
    } catch (error) {
      if (mounted.current && !controller.signal.aborted && activeIdRef.current === id) showToast(describeMatchError(error));
    } finally {
      manualSummaryRef.current.delete(id);
      if (summaryControllers.current.get(id) === controller) {
        summaryControllers.current.delete(id);
      }
      if (mounted.current) setSummarizingRooms(prev => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  return {maybeAutoSummarizeMemory,handleManualSummarizeMemory,handleRequestSuggestions};
}
