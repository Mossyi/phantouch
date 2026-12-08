import {applyMatchVoiceTuning} from '../../core/match/matchPresentation';
import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import type { LLMConfig, SafetyConfig } from '../../types';
import { STTManager,buildSttOptions } from '../../core/voice/sttManager';
import { TTSManager } from '../../core/voice/ttsManager';
import { prepareTavernSpeechText,resolveTavernVoiceConfig } from '../../core/tavern/tavernVoice';
import type {PhoneCallDirection,PhoneCallSummary} from '../tavern/PhoneCallOverlay';
import {appendMatchMessage,generateMatchReplyRich,makeMatchMessage,type MatchRoom} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {extractMatchAvatarDataUrl} from './MatchAvatar';

const PhoneCallOverlay=lazy(()=>import('../tavern/PhoneCallOverlay').then(m=>({default:m.PhoneCallOverlay})));
export const MATCH_CALL_OPENING='（语音已接通，用一句口语打招呼。）';
export function MatchCall({profile,direction,llm,safety,getRoom,onEnd,onMessage,onStop}: {
  profile:MatchProfile;direction:PhoneCallDirection;llm:LLMConfig;safety:SafetyConfig;
  getRoom():MatchRoom|undefined;onEnd(summary:PhoneCallSummary):void;onMessage(room:MatchRoom):void;onStop():void;
}) {
  const [avatar,setAvatar]=useState('');
  const turn=useRef<AbortController|null>(null);
  const live=useRef({getRoom,onMessage});live.current={getRoom,onMessage};
  useEffect(()=>{let valid=true;void extractMatchAvatarDataUrl(profile).then(data=>{if(valid&&data)setAvatar(data);}).catch(()=>{});return()=>{valid=false;turn.current?.abort();};},[profile]);
  return <Suspense fallback={<div className="match-call-loading" role="status">正在打开语音连麦… <button type="button" onClick={()=>onEnd({direction,connected:false,durationSec:0,missed:false,declined:false})}>取消</button></div>}>
    <PhoneCallOverlay name={getRoom()?.settings?.remarkName || profile.name} avatar={avatar} direction={direction} openingLine={MATCH_CALL_OPENING} onEnd={onEnd} onEmergencyStop={()=>{turn.current?.abort();onStop();}}
      createDeps={()=>({
        sendTurn: async (text,hooks)=>{
          turn.current?.abort();
          const room=live.current.getRoom();
          if(!room)return null;
          const controller=new AbortController();turn.current=controller;
          const message=makeMatchMessage('user',text);
          const next=appendMatchMessage(room,message);
          try {
            const result=await generateMatchReplyRich(profile,{...next,settings:{...next.settings,hardwareEnabled:false,jailbreakMode:'off',narrativeStyle:'chat'}},llm,controller.signal,{
              requireConfiguredModel:true,emergencyLocked:true,getEmergencyLocked:()=>true,onStream:hooks.onVisibleText,
            });
            const current=live.current.getRoom();
            if(!current||controller.signal.aborted||turn.current!==controller)return null;
            const inChat=text===MATCH_CALL_OPENING?current:appendMatchMessage(current,message);
            live.current.onMessage(appendMatchMessage(inChat,makeMatchMessage('assistant',result.reply)));
            return result.reply;
          } catch {return null;} finally {if(turn.current===controller)turn.current=null;}
        },
        interruptTurn:()=>turn.current?.abort(),
        prepareSpeech:text=>{
          const settings=live.current.getRoom()?.settings;
          const voice=settings?.voiceId;
          const preset=resolveTavernVoiceConfig(voice?{enabled:true,voiceId:voice}:undefined,safety.ttsEngine)??{gender:profile.gender==='男'?'male':'female',rate:1,pitch:1};
          return TTSManager.getInstance().prepare(prepareTavernSpeechText(text),applyMatchVoiceTuning(preset,settings));
        },
        stopSpeech:()=>TTSManager.getInstance().stop(),
        sttOptions:buildSttOptions(safety,[llm]),
        transcribe:(wav,opts,signal)=>STTManager.getInstance().transcribeAudio(wav,opts,signal),
        turnTiming:safety.voiceCallTurnTiming,
      })}/>
  </Suspense>;
}
