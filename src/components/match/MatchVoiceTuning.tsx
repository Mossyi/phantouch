import React,{useEffect,useRef,useState} from 'react';
import type {MatchRoomSettings} from '../../core/match/matchRooms';
type Controls=Pick<MatchRoomSettings,'voiceRate'|'voicePitch'>;
export function MatchVoiceTuning({settings,update,onPreview,previewPlaying,onStop,notice}:{settings?:Controls;update(next:Controls):void;onPreview?:(rate:number,pitch:number)=>void;previewPlaying?:boolean;onStop?():void;notice?:string}){
 const [values,setValues]=useState({voiceRate:settings?.voiceRate??1,voicePitch:settings?.voicePitch??1});
 const next=useRef<Controls|null>(null),timer=useRef<number|undefined>(undefined),onUpdate=useRef(update);
 onUpdate.current=update;
 const flush=()=>{window.clearTimeout(timer.current);if(next.current){const patch=next.current;next.current=null;onUpdate.current(patch);}};
 useEffect(()=>flush,[]);
 useEffect(()=>{if(!next.current)setValues({voiceRate:settings?.voiceRate??1,voicePitch:settings?.voicePitch??1});},[settings?.voiceRate,settings?.voicePitch]);
 return <section className="match-round2-feature"><h3>本房间语音</h3>
  {([['voiceRate','语速',.8,1.3],['voicePitch','音调',.85,1.15]] as const).map(([key,label,min,max])=><label className="match-field" key={key}>{label} {values[key].toFixed(2)}
  <input type="range" min={min} max={max} step={.01} value={values[key]} onBlur={flush} onPointerUp={flush} onChange={e=>{
   const value=e.currentTarget.valueAsNumber;setValues(v=>({...v,[key]:value}));next.current={...next.current,[key]:value};
   window.clearTimeout(timer.current);timer.current=window.setTimeout(flush,200);
  }}/></label>)}
  <button type="button" className="match-btn-ghost" onClick={()=>{setValues({voiceRate:1,voicePitch:1});next.current={voiceRate:undefined,voicePitch:undefined};flush();}}>恢复默认</button>
  {onPreview&&<button type="button" className="match-btn-ghost" onClick={()=>{
   const rate=next.current?.voiceRate??values.voiceRate,pitch=next.current?.voicePitch??values.voicePitch;
   flush();if(previewPlaying)onStop?.();else onPreview(rate,pitch);
  }}>{previewPlaying?'停止试听':'🔊 试听一句'}</button>}
  {notice&&<p role="status">{notice}</p>}
  <small>语速和音调用于支持对应调节的语音引擎。自定义 TTS 播放仅调节语速。</small>
 </section>;
}
