import {useEffect,useRef,useState} from 'react';
import type {SceneAudioPlayer} from '../../core/tavern/sceneAudio';
import type {MatchAmbientSound} from '../../core/match/matchRooms';

export function useMatchAmbient(profileId:string|null,sound:MatchAmbientSound|undefined,volume:number,speaking:boolean) {
  const player=useRef<SceneAudioPlayer|null>(null);
  const generation=useRef(0);
  const [playing,setPlaying]=useState(false);
  const [error,setError]=useState('');
  const stop=()=>{generation.current++;player.current?.stop();player.current=null;};
  async function play(choice=sound,gain=volume) {
    if(!profileId||!choice)return;
    const token=++generation.current;
    setError('');
    const {SceneAudioPlayer}=await import('../../core/tavern/sceneAudio');
    if(generation.current!==token)return;
    player.current?.stop();
    const next=new SceneAudioPlayer(value=>{if(generation.current===token)setPlaying(value);},message=>{if(generation.current===token)setError(message);});
    player.current=next;
    next.setSpeaking(speaking);
    await next.play({sound:choice,volume:gain});
  }
  useEffect(()=>{setPlaying(false);setError('');return stop;},[profileId]);
  useEffect(()=>{if(!sound){stop();setPlaying(false);}},[sound]);
  useEffect(()=>{player.current?.setVolume(volume);},[volume]);
  useEffect(()=>{player.current?.setSpeaking(speaking);},[speaking]);
  return {playing,error,play,setVolume:(value:number)=>player.current?.setVolume(value),stop:()=>{stop();setPlaying(false);}};
}
