import {useEffect,useRef,useState} from 'react';
import type {TTSEngineType} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchRoomSettings} from '../../core/match/matchRooms';
import {resolveMatchSpeechVoice} from '../../core/match/matchSpeechVoice';
import {prepareTavernSpeechText} from '../../core/tavern/tavernVoice';
import {loadTavernCustomTtsConfig,speakWithCustomTts,unlockCustomTtsAudio} from '../../core/tavern/tavernCustomTts';
import {TTSManager} from '../../core/voice/ttsManager';

export function useMatchScopedSpeech(scope:string,engine:TTSEngineType,onError:(text:string)=>void){
 const task=useRef<{id:string;controller:AbortController;cancel?:()=>void}|null>(null);
 const [playing,setPlaying]=useState<string|null>(null);
 const cancel=()=>{const old=task.current;task.current=null;old?.controller.abort();old?.cancel?.();};
 const stop=()=>{cancel();setPlaying(null);};
 useEffect(()=>{setPlaying(null);return cancel;},[scope,engine]);
 const speak=async(id:string,text:string,profile:MatchProfile,settings?:MatchRoomSettings)=>{
  const same=task.current?.id===id;
  cancel();if(same){setPlaying(null);return;}
  const clean=prepareTavernSpeechText(text);
  if(!clean){setPlaying(null);return;}
  const controller=new AbortController(),job:{id:string;controller:AbortController;cancel?:()=>void}={id,controller};
  task.current=job;setPlaying(id);
  try{
   TTSManager.getInstance().unlockAudioContext();unlockCustomTtsAudio();
   const config=loadTavernCustomTtsConfig();
   if(config.provider!=='off'&&await speakWithCustomTts(clean,config,controller.signal,settings?.voiceRate))return;
   if(task.current!==job||controller.signal.aborted)return;
   const prepared=TTSManager.getInstance().prepare(clean,resolveMatchSpeechVoice(profile,settings,engine));
   job.cancel=prepared.cancel;await prepared.play();
  }catch{if(task.current===job)onError('语音播放失败，请检查语音通道。');}
  finally{if(task.current===job){task.current=null;setPlaying(null);}}
 };
 return {playing,speak,stop};
}
