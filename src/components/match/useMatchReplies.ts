import type {MatchQuizMeta} from '../../core/match/matchQuizData';
import {signalMatchQuest} from '../../core/match/matchQuestEvents';
import type {RefObject,Dispatch,SetStateAction} from 'react';
import {STTManager} from '../../core/voice/sttManager';
import {unlockCustomTtsAudio} from '../../core/tavern/tavernCustomTts';
import {loadTavernJailbreakConfig} from '../../core/tavern/tavernJailbreak';
import type {loadTavernConnectionProfiles} from '../../core/tavern/tavernConnectionProfiles';
import {MAX_MATCH_USER_INPUT_LENGTH,normalizeMatchDirector,makeMatchFateMessage,makeMatchMessage,saveMatchImage,applyMatchGift,trackMatchMilestones,appendMatchMessage,bumpMatchAffinity,generateMatchReplyRich,splitMatchReplyBubbles,describeMatchError,removeMatchImage,recordMatchMessageSwipe,type MatchGlobalSettings,type MatchMessage,type MatchRoom,type MatchRooms} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchGift,MatchFate} from '../../core/match/matchSocial';
import {matchPreviewText} from './MatchMessageMedia';
import type {LLMConfig,SafetyConfig} from '../../types';

export type MatchFailure={kind:'send'|'continue'|'regenerate';targetId?:string;draft?:string;voice?:true;gift?:MatchGift;fate?:MatchFate;date?:true;quiz?:MatchQuizMeta};
export type ReplyState='pending'|'failed'|'stopped';
type RoomMap<T>=Partial<Record<string,T>>;
type Setter<T>=Dispatch<SetStateAction<T>>;
type Setup={
 call:{id:string}|null; branchLock:RefObject<string|null>;roomsRef:{current:MatchRooms};
 requests:{current:Map<string,AbortController>};mediaRequests:{current:Map<string,AbortController>};
 imageDrafts:RoomMap<string>;stopSpeech():void;setVoiceListening(value:boolean):void;setVoiceProcessing(value:boolean):void;
 setStaged:Setter<{id:string;hidden:string[];saved:boolean}|null>;
 directors:Record<string,string>;quoteByRoom:RoomMap<MatchMessage>;
 setReplyStates:Setter<RoomMap<ReplyState>>;setReplyErrors:Setter<RoomMap<string>>;setFailedActionByRoom:Setter<RoomMap<MatchFailure>>;
 setDismissedReplyByRoom:Setter<RoomMap<string>>;setStreamingReplies:Setter<RoomMap<string>>;setSuggestionsByRoom:Setter<RoomMap<string[]>>;
 setSelectedMessageId(value:string|null):void;showMediaNotice(id:string,msg?:string):void;
 commitRooms(next:MatchRooms,deferImageCleanup?:boolean):Promise<boolean>;draftsRef:{current:Record<string,string>};
 updateDraft(id:string,text:string):void;updateAttached(id:string,image?:string):void;setQuoteByRoom:Setter<RoomMap<MatchMessage>>;
 setShowStarters(value:boolean):void;llmConfig:LLMConfig;globalSettingsRef:{current:MatchGlobalSettings};
 readEmergencyLock():boolean;showToast(text:string):void;
 safetyConfig:Pick<SafetyConfig,'emergencyLock'>;connectionProfiles:ReturnType<typeof loadTavernConnectionProfiles>;
 mounted:RefObject<boolean>;setDirectors:Setter<Record<string,string>>;setDirectorOpen(value:boolean):void;
 activeIdRef:RefObject<string|null>;followsLatest:RefObject<boolean>;setHasNewReply(value:boolean):void;
 maybeAutoSummarizeMemory(profile:MatchProfile,room:MatchRoom):void;speakMessage(profile:MatchProfile,room:MatchRoom,message:MatchMessage):unknown;
};
const omitMatchRoom=<T,>(source:Record<string,T>,id:string)=>{const next={...source};delete next[id];return next;};
export function createMatchReplies({call,branchLock,roomsRef,requests,mediaRequests,imageDrafts,stopSpeech,setVoiceListening,setVoiceProcessing,setStaged,directors,quoteByRoom,setReplyStates,setReplyErrors,setFailedActionByRoom,setDismissedReplyByRoom,setStreamingReplies,setSuggestionsByRoom,setSelectedMessageId,showMediaNotice,commitRooms,draftsRef,updateDraft,updateAttached,setQuoteByRoom,setShowStarters,llmConfig,globalSettingsRef,safetyConfig,connectionProfiles,mounted,readEmergencyLock,showToast,setDirectors,setDirectorOpen,activeIdRef,followsLatest,setHasNewReply,maybeAutoSummarizeMemory,speakMessage}:Setup){
  const shouldSplitBubblesForRoom = (room: MatchRoom): boolean => {
    if (room.settings?.splitMultiBubbles === 'on') return true;
    if (room.settings?.splitMultiBubbles === 'off') return false;
    return globalSettingsRef.current.splitMultiBubbles;
  };

  const send = async (profile: MatchProfile, input?: string, modeTrigger: 'normal' | 'continue' = 'normal', gameBonus = false, special?:{voice?:true;gift?:MatchGift;fate?:MatchFate;date?:true;quiz?:MatchQuizMeta}) => {
    const id = profile.id;
    if (activeIdRef.current!==id || call?.id===id || branchLock.current===id || !roomsRef.current[id] || requests.current.has(id) || mediaRequests.current.has(id)) return;
    const expectedLastId = roomsRef.current[id].messages.at(-1)?.id;
    const text = input?.trim().slice(0, MAX_MATCH_USER_INPUT_LENGTH) ?? '';
    const image = !special?.gift&&!special?.fate&&!special?.quiz&&!special?.date&&input !== undefined ? imageDrafts[id] : undefined;
    if (modeTrigger === 'normal' && !special?.gift&&!special?.fate&&!special?.quiz) {
      if (input !== undefined && !text && !image) return;
      if (input === undefined && roomsRef.current[id].messages.at(-1)?.role !== 'user') return;
    }
    stopSpeech();
    STTManager.getInstance().stopListening();
    setVoiceListening(false);
    setVoiceProcessing(false);
    unlockCustomTtsAudio();
    const controller = new AbortController();
    setStaged(null);
    const directorNote=special?.quiz?undefined:normalizeMatchDirector(directors[id]);
    const selectedQuote = quoteByRoom[id];
    const quotedText = !special?.quiz && !special?.date && selectedQuote && (selectedQuote.imageKind !== 'generated' || selectedQuote.aiImageContext)
      && roomsRef.current[id].messages.some(m => m.id === selectedQuote.id)
      ? matchPreviewText(selectedQuote.content).slice(0, 200) : undefined;
    const message = special?.fate?makeMatchFateMessage(special.fate):input !== undefined && !special?.gift && !special?.quiz ? makeMatchMessage('user', text, image ? 'upload' : undefined, { quotedText }) : undefined;
    let committed = false;
    let stored = false;
    requests.current.set(id, controller);
    setReplyStates(states => ({ ...states, [id]: 'pending' }));
    setReplyErrors(errs => ({ ...errs, [id]: undefined }));
    setFailedActionByRoom(prev => ({ ...prev, [id]: undefined }));
    setDismissedReplyByRoom(prev => ({ ...prev, [id]: undefined }));
    setStreamingReplies(prev => ({ ...prev, [id]: undefined }));
    setSuggestionsByRoom(prev => ({ ...prev, [id]: undefined }));
    setSelectedMessageId(null);
    showMediaNotice(id);
    try {
      if (image && message) {
        stored = await saveMatchImage(message.id, image);
        if (controller.signal.aborted) return;
        if (!stored) {
          throw new Error('图片没存下来，草稿已保留。请释放本地空间后重试。');
          return;
        }
      }
      const liveRoom = roomsRef.current[id];
      if (!liveRoom || controller.signal.aborted) return;
      let quizRoom:MatchRoom|undefined;
      if(special?.quiz){
        const {applyMatchQuizResult}=await import('../../core/match/matchQuiz');
        if(!mounted.current||controller.signal.aborted||roomsRef.current[id]!==liveRoom||activeIdRef.current!==id)throw new Error('会话已切换或更新，请重新发送结果。');
        quizRoom=applyMatchQuizResult(liveRoom,special.quiz).room;
      }
      const nextRoom: MatchRoom = quizRoom ?? (special?.gift ? applyMatchGift(liveRoom,special.gift) : message
        ? trackMatchMilestones(liveRoom,{
            ...appendMatchMessage(liveRoom, message), draft:special?.date?liveRoom.draft:undefined,
            affinity:special?.date?liveRoom.affinity:Math.min(100,bumpMatchAffinity(liveRoom.affinity,text,profile.style)+(gameBonus?1:0)),
          },message.timestamp)
        : liveRoom);
      if(special?.gift||special?.fate||special?.date||special?.quiz){
        if(!await commitRooms({...roomsRef.current,[id]:nextRoom})){
          if(roomsRef.current[id]===nextRoom)await commitRooms({...roomsRef.current,[id]:liveRoom},true);
          throw new Error("互动消息未能保存，未发送。");
        }
        committed=true;
        if(special?.gift)signalMatchQuest('gift');
        if(special?.fate||special?.quiz)signalMatchQuest('play');
        if(controller.signal.aborted)return;
      }
      if (message&&!special?.fate&&!special?.date&&!special?.quiz) {
        commitRooms({ ...roomsRef.current, [id]: nextRoom });
        committed = true;
        if ((draftsRef.current[id] ?? '').trim() === text) updateDraft(id, '');
        updateAttached(id);
        setQuoteByRoom(prev => omitMatchRoom(prev, id));
        setShowStarters(false);
      }

      const result = await generateMatchReplyRich(profile, nextRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        trigger: modeTrigger,
        directorNote,
        jailbreakConfig: loadTavernJailbreakConfig(),
        emergencyLocked: !!special || !!nextRoom.messages.at(-1)?.gift || !!nextRoom.messages.at(-1)?.fateMeta || !!nextRoom.messages.at(-1)?.quizMeta || safetyConfig.emergencyLock,
        getEmergencyLocked: () => !!special || !!nextRoom.messages.at(-1)?.gift || !!nextRoom.messages.at(-1)?.fateMeta || !!nextRoom.messages.at(-1)?.quizMeta || !roomsRef.current[id]?.settings?.hardwareEnabled || readEmergencyLock(),
        connectionProfiles,
        onStream: (partial) => {
          if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
          if (!shouldSplitBubblesForRoom(liveRoom)) setStreamingReplies(prev => ({ ...prev, [id]: partial }));
        },
      });
      if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
      if(directorNote){setDirectors(prev=>prev[id]===directors[id]?omitMatchRoom(prev,id):prev);setDirectorOpen(false);}
      const live = roomsRef.current[id];
      if (!live) return;

      const voiceReply=special?.voice===true||(modeTrigger==="normal"&&nextRoom.settings?.defaultVoiceReply===true);
      const bubbleTexts = !voiceReply && shouldSplitBubblesForRoom(live)
        ? splitMatchReplyBubbles(result.reply)
        : [result.reply];
      const replyGroupId = bubbleTexts.length > 1 ? (globalThis.crypto?.randomUUID?.() || 'match_group_' + Date.now()) : undefined;
      let updatedRoom = live;
      let lastCreated: MatchMessage | null = null;
      bubbleTexts.forEach((chunk, idx) => {
        const isLastChunk = idx === bubbleTexts.length - 1;
        const msg = makeMatchMessage(
          'assistant',
          chunk,
          undefined,
          { replyGroupId, voiceMode:voiceReply?true:undefined, toolCalls: isLastChunk ? result.toolCalls : undefined },
        );
        lastCreated = msg;
        updatedRoom = appendMatchMessage(updatedRoom, msg);
      });
      if (activeIdRef.current !== id) updatedRoom = { ...updatedRoom, unread: true };
      else if (!followsLatest.current) setHasNewReply(true);
      updatedRoom=trackMatchMilestones(live,updatedRoom);
      const hidden=replyGroupId&&activeIdRef.current===id?updatedRoom.messages.filter(m=>m.replyGroupId===replyGroupId).slice(1).map(m=>m.id):[];
      const rhythm=hidden.length?{id,hidden,saved:false}:null;
      if(rhythm)setStaged(rhythm);
      const persisted=commitRooms({ ...roomsRef.current, [id]: updatedRoom });
      if(rhythm)void persisted.then(saved=>setStaged(current=>current===rhythm?(saved?{...current,saved:true}:null):current));
      if(modeTrigger==='normal'&&!special?.gift&&!special?.fate&&!special?.quiz&&!special?.date&&nextRoom.messages.at(-1)?.role==='user'&&!nextRoom.messages.at(-1)?.quizMeta&&!nextRoom.messages.at(-1)?.gift&&!nextRoom.messages.at(-1)?.fateMeta){
        void persisted.then(saved=>{if(saved){signalMatchQuest('chat');if(gameBonus)signalMatchQuest('play');}});
      }
      maybeAutoSummarizeMemory(profile, updatedRoom);

      if (globalSettingsRef.current.autoPlayVoice && lastCreated && activeIdRef.current === id) {
        void speakMessage(profile, updatedRoom, {
          ...(lastCreated as MatchMessage),
          content: result.reply,
        });
      }
    } catch (error) {
      if (mounted.current && !controller.signal.aborted && requests.current.get(id) === controller) {
        setReplyStates(states => ({ ...states, [id]: 'failed' }));
        setReplyErrors(errs => ({ ...errs, [id]: describeMatchError(error, [llmConfig.apiKey, ...connectionProfiles.map(cp => cp.apiKey)]) }));
        const failure: MatchFailure = modeTrigger === 'continue' ? { kind: 'continue', targetId: expectedLastId,voice:special?.voice }
          : { kind: 'send', targetId: committed ? roomsRef.current[id]?.messages.at(-1)?.id : input === undefined ? roomsRef.current[id]?.messages.at(-1)?.id : undefined, draft: committed ? undefined : input,gift:!committed?special?.gift:undefined,fate:!committed?special?.fate:undefined,date:special?.date,quiz:!committed?special?.quiz:undefined };
        setFailedActionByRoom(prev => ({ ...prev, [id]: failure }));
      }
    } finally {
      if (stored && !committed && message) void removeMatchImage(message.id).catch(() => undefined);
      if (requests.current.get(id) === controller) {
        requests.current.delete(id);
        if (mounted.current) {
          setStreamingReplies(prev => ({ ...prev, [id]: undefined }));
          setReplyStates(states => (states[id] === 'pending' ? { ...states, [id]: undefined } : states));
        }
      }
    }
  };

  const handleRegenerate = async (profile: MatchProfile, targetMessage: MatchMessage) => {
    const id = profile.id;
    const liveRoom = roomsRef.current[id];
    if (!liveRoom || requests.current.has(id) || mediaRequests.current.has(id)) return;
    const targetIdx = liveRoom.messages.findIndex(m => m.id === targetMessage.id);
    if (targetIdx < 0 || liveRoom.messages[targetIdx].callMeta) return;
    stopSpeech();

    let sliceEnd = targetIdx;
    while (
      sliceEnd > 1
      && Boolean(liveRoom.messages[targetIdx].replyGroupId)
      && liveRoom.messages[sliceEnd - 1]?.replyGroupId === liveRoom.messages[targetIdx].replyGroupId
    ) {
      sliceEnd -= 1;
    }
    const historyBefore = liveRoom.messages.slice(0, sliceEnd);
    const controller = new AbortController();
    requests.current.set(id, controller);
    setReplyStates(states => ({ ...states, [id]: 'pending' }));
    setReplyErrors(errs => ({ ...errs, [id]: undefined }));
    setFailedActionByRoom(prev => ({ ...prev, [id]: undefined }));
    setDismissedReplyByRoom(prev => ({ ...prev, [id]: undefined }));
    setStreamingReplies(prev => ({ ...prev, [id]: undefined }));

    try {
      const result = await generateMatchReplyRich(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        trigger: 'regenerate',
        jailbreakConfig: loadTavernJailbreakConfig(),
        emergencyLocked: safetyConfig.emergencyLock,
        getEmergencyLocked: () => !roomsRef.current[id]?.settings?.hardwareEnabled || readEmergencyLock(),
        connectionProfiles,
        overrideMessages: historyBefore.length > 0 ? historyBefore : liveRoom.messages.slice(0, 1),
        onStream: (partial) => {
          if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
          setStreamingReplies(prev => ({ ...prev, [id]: partial }));
        },
      });
      if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
      const live = roomsRef.current[id];
      if (!live) return;
      const currentIndex=live.messages.findIndex(m=>m.id===targetMessage.id&&m.content===targetMessage.content);
      const siblingMessages = liveRoom.messages.slice(sliceEnd, targetIdx);
      if(currentIndex<siblingMessages.length||siblingMessages.some((m,i)=>{
        const current=live.messages[currentIndex-siblingMessages.length+i];
        return current?.id!==m.id||current.content!==m.content;
      }))return;
      const orphanedSiblingIds = new Set(siblingMessages.map((m) => m.id));
      const combinedOriginal = siblingMessages.length > 0
        ? [...siblingMessages.map((m) => m.content), targetMessage.content].filter(Boolean).join('\n\n')
        : null;
      const cleanedLive = orphanedSiblingIds.size > 0
        ? {
            ...live,
            messages: live.messages
              .filter((m) => !orphanedSiblingIds.has(m.id))
              .map((m) => (
                m.id === targetMessage.id && combinedOriginal && (!m.swipes || m.swipes.length === 0)
                  ? { ...m, content: combinedOriginal, swipes: [combinedOriginal], swipeIndex: 0 }
                  : m
              )),
          }
        : live;
      const nextRoom = recordMatchMessageSwipe(cleanedLive, targetMessage.id, result.reply, result.toolCalls);
      commitRooms({ ...roomsRef.current, [id]: activeIdRef.current === id ? nextRoom : { ...nextRoom, unread: true } });
      if (activeIdRef.current === id) showToast('已换一条新回复，可用左右箭头对比版本。');
    } catch (error) {
      if (mounted.current && !controller.signal.aborted && requests.current.get(id) === controller) {
        setReplyStates(states => ({ ...states, [id]: 'failed' }));
        setReplyErrors(errs => ({ ...errs, [id]: describeMatchError(error, [llmConfig.apiKey, ...connectionProfiles.map(cp => cp.apiKey)]) }));
        setFailedActionByRoom(prev => ({ ...prev, [id]: { kind: 'regenerate', targetId: targetMessage.id } }));
      }
    } finally {
      if (requests.current.get(id) === controller) {
        requests.current.delete(id);
        if (mounted.current) {
          setStreamingReplies(prev => ({ ...prev, [id]: undefined }));
          setReplyStates(states => (states[id] === 'pending' ? { ...states, [id]: undefined } : states));
        }
      }
    }
  };

  return {send,handleRegenerate};
}
