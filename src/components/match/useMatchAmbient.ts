import {useCallback,useEffect,useRef,useState} from 'react';
import type {SceneAudioPlayer} from '../../core/tavern/sceneAudio';
import type {MatchAmbientSound} from '../../core/match/matchRooms';

export function useMatchAmbient(profileId:string|null,sound:MatchAmbientSound|undefined,volume:number,speaking:boolean) {
  const player=useRef<SceneAudioPlayer|null>(null);
  const generation=useRef(0);
  const speakingRef=useRef(speaking);
  speakingRef.current=speaking;
  const [playing,setPlaying]=useState(false);
  const [error,setError]=useState('');
  const dispose=useCallback(()=>{generation.current++;player.current?.stop();player.current=null;},[]);
  const stop=useCallback(()=>{dispose();setPlaying(false);},[dispose]);
  async function play(choice=sound,gain=volume) {
    if(!profileId||!choice)return;
    const token=++generation.current;
    setError('');
    try{
      const {SceneAudioPlayer}=await import('../../core/tavern/sceneAudio');
      if(generation.current!==token)return;
      player.current?.stop();
      const next=new SceneAudioPlayer(value=>{if(generation.current===token)setPlaying(value);},message=>{if(generation.current===token)setError(message);});
      player.current=next;
      next.setSpeaking(speakingRef.current);
      await next.play({sound:choice,volume:gain});
    }catch(error){
      if(generation.current===token){
        stop();
        setError(error instanceof Error?error.message:'氛围音无法播放。');
      }
    }
  }
  useEffect(()=>{setPlaying(false);setError('');return dispose;},[profileId,dispose]);
  useEffect(()=>{if(!sound)stop();},[sound,stop]);
  useEffect(()=>{player.current?.setVolume(volume);},[volume]);
  useEffect(()=>{player.current?.setSpeaking(speaking);},[speaking]);
  return {playing,error,play,setVolume:(value:number)=>player.current?.setVolume(value),stop};
}
