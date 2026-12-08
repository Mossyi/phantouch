import {applyMatchVoiceTuning} from '../../core/match/matchPresentation';
import {useCallback,useRef,useState,type RefObject} from 'react';
import {loadTavernCustomTtsConfig,speakWithCustomTts,stopCustomTtsPlayback,unlockCustomTtsAudio} from '../../core/tavern/tavernCustomTts';
import {prepareTavernSpeechText,resolveTavernVoiceConfig} from '../../core/tavern/tavernVoice';
import {TTSManager} from '../../core/voice/ttsManager';
import type {SafetyConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchRoom,MatchMessage} from '../../core/match/matchRooms';

import {selectMatchSpeechQueue} from '../../core/match/matchSpeechQueue';

export function useMatchSpeech(safetyConfig:Pick<SafetyConfig,'ttsEngine'>,mounted:RefObject<boolean>,showToast:(text:string)=>void) {
 const [speakingMessageId,setSpeakingMessageId]=useState<string|null>(null),[queuePlaying,setQueuePlaying]=useState(false);
 const [queueIndex,setQueueIndex]=useState(0),[queueTotal,setQueueTotal]=useState(0);
 const seq=useRef(0),speaking=useRef<string|null>(null),prepared=useRef<{cancel():void}|null>(null);
 const queue=useRef<{profile:MatchProfile;room:MatchRoom;messages:MatchMessage[];index:number}|null>(null);
 const setSpeaking=(id:string|null)=>{speaking.current=id;if(mounted.current)setSpeakingMessageId(id);};
 const cancelCurrent=useCallback(()=>{
   seq.current++;prepared.current?.cancel();prepared.current=null;
   stopCustomTtsPlayback();TTSManager.getInstance().stop();
 },[]);
 const stopSpeech=useCallback(()=>{
   queue.current=null;cancelCurrent();speaking.current=null;
   if(mounted.current){setSpeakingMessageId(null);setQueuePlaying(false);setQueueIndex(0);setQueueTotal(0);}
 },[cancelCurrent]);
 const playOne=async(profile:MatchProfile,room:MatchRoom,message:MatchMessage,token:number)=>{
   const text=prepareTavernSpeechText(message.content.replace(/\[附件[：:][^\]]*\]/g,''));
   if(!text||token!==seq.current)return;
   setSpeaking(message.id);
   let job:ReturnType<TTSManager['prepare']>|undefined;
   try{
     const custom=loadTavernCustomTtsConfig();
     if(custom.provider!=='off'){
       const played=await speakWithCustomTts(text,custom,undefined,room.settings?.voiceRate);
       if(played||token!==seq.current)return;
     }
     const voice=resolveTavernVoiceConfig(room.settings?.voiceId?{enabled:true,voiceId:room.settings.voiceId}:undefined,safetyConfig.ttsEngine)
       || {gender:profile.gender==='男'?'male' as const:'female' as const,rate:1,pitch:1};
     job=TTSManager.getInstance().prepare(text,applyMatchVoiceTuning(voice,room.settings));
     prepared.current=job;
     await job.play();
   }catch{
     if(token===seq.current&&mounted.current)showToast('语音朗读失败，请检查语音设置。');
   }finally{
     if(job&&prepared.current===job)prepared.current=null;
     if(token===seq.current)setSpeaking(null);
   }
 };
 const unlock=()=>{TTSManager.getInstance().unlockAudioContext();unlockCustomTtsAudio();};
 const speakMessage=(p:MatchProfile,r:MatchRoom,m:MatchMessage)=>{
   const same=speaking.current===m.id;stopSpeech();
   if(!same){unlock();return playOne(p,r,m,seq.current);}
 };
 const drain=async(q:NonNullable<typeof queue.current>,token:number)=>{
   while(queue.current===q&&seq.current===token&&q.index<q.messages.length){
     if(mounted.current)setQueueIndex(q.index+1);
     await playOne(q.profile,q.room,q.messages[q.index],token);
     if(seq.current===token)q.index++;
   }
   if(queue.current===q&&seq.current===token){queue.current=null;if(mounted.current){setQueuePlaying(false);setQueueIndex(0);setQueueTotal(0);}}
 };
 const startQueue=(profile:MatchProfile,room:MatchRoom,from?:string)=>{
   const messages=selectMatchSpeechQueue(room.messages,from??speaking.current??undefined);
   if(!messages.length){showToast('后面没有可朗读的 AI 回复。');return;}
   stopSpeech();unlock();
   const q={profile,room,messages,index:0};queue.current=q;setQueuePlaying(true);setQueueIndex(1);setQueueTotal(messages.length);
   void drain(q,seq.current);
 };
 const move=(delta:number)=>{
   const q=queue.current;if(!q||q.index+delta<0||q.index+delta>=q.messages.length)return;
   cancelCurrent();q.index+=delta;setSpeaking(null);void drain(q,seq.current);
 };
 const nextSpeech=()=>move(1);
 const prevSpeech=()=>move(-1);
 return {speakingMessageId,stopSpeech,speakMessage,queuePlaying,startQueue,nextSpeech,prevSpeech,queueIndex,queueTotal};
}
