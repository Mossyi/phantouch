import React,{useState} from 'react';
import {Play,Square} from 'lucide-react';
import {estimateMatchVoiceSeconds} from '../../core/match/matchSocial';
export function MatchVoiceBubble({text,playing,onPlay,disabled,immersive=false}:{immersive?:boolean;text:string;playing:boolean;onPlay():void;disabled:boolean}){
 const [expanded,setExpanded]=useState(false);
 return <div className="match-voice-bubble">
   <button type="button" className="match-voice-wave" data-playing={playing} onClick={onPlay} disabled={disabled&&!playing} aria-label={playing?'停止播放语音':'播放语音'}>
    {playing?<Square size={14}/>:<Play size={14}/>}<span aria-hidden="true">{Array.from({length:17},(_,i)=><i key={i} style={{'--bar-height':(5+(i*13%17))+'px','--bar-delay':i*35+'ms'} as React.CSSProperties}/>)}</span><small>约 {estimateMatchVoiceSeconds(text)}″</small>
   </button>
   <button type="button" className="match-btn-ghost" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'收起文字':'转文字'}</button>
   {expanded&&<p>{immersive?text.split(/(（[^（）\n]+）|\*[^*\n]+\*)/g).map((part,i)=>i%2?<em className="match-narrative-action" key={i}>{part}</em>:part):text}</p>}
 </div>;
}
