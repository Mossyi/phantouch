import React,{useEffect,useMemo,useState} from 'react';
import {buildMatchBondWall,MATCH_BOND_STAGES} from '../../core/match/matchBondWall';
import {loadMatchLetters,type MatchLetter} from '../../core/match/matchLetters';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchRooms} from '../../core/match/matchRooms';
import {MatchAvatar} from './MatchAvatar';
import {MatchModal} from './MatchModal';
export function MatchBondWallModal({profiles,rooms,favorites,theme,onOpen,onClose}:{profiles:readonly MatchProfile[];rooms:MatchRooms;favorites:ReadonlySet<string>;theme:'light'|'dark';onOpen(p:MatchProfile):void;onClose():void}){
 const [letters,setLetters]=useState<MatchLetter[]|null>(null),[failed,setFailed]=useState(false),[stage,setStage]=useState<number|null>(null);
 useEffect(()=>{let alive=true;void loadMatchLetters().then(data=>{if(alive)setLetters(data)},()=>{if(alive)setFailed(true)});return()=>{alive=false};},[]);
 const groups=useMemo(()=>buildMatchBondWall(profiles,rooms,favorites,letters??[]),[profiles,rooms,favorites,letters]);
 const shown=groups.filter(g=>(stage===null||stage===g.min)&&g.rows.length);
 return <MatchModal className="match-library" label="缘分墙" theme={theme} onClose={onClose}>
  <div className="match-round2-panel" data-allow-scroll="true"><header className="match-library-head"><h2>✨ 缘分墙</h2><button type="button" onClick={onClose}>关闭</button></header>
  <div className="match-discovery-actions"><button type="button" aria-pressed={stage===null} onClick={()=>setStage(null)}>全部</button>{MATCH_BOND_STAGES.map(g=><button type="button" key={g.min} aria-pressed={stage===g.min} onClick={()=>setStage(g.min)}>{g.title}</button>)}</div>
  {failed&&<p role="status">来信统计暂不可用。</p>}
  {!shown.length&&<p>这个阶段还没有角色。</p>}
  {shown.map(g=><section className="match-bond-group" key={g.min}><h3>{g.title} · {g.rows.length} 人</h3>{g.rows.map(row=><button type="button" className="match-bond-entry" key={row.profile.id} onClick={()=>onOpen(row.profile)}>
   <MatchAvatar profile={row.profile}/><div><strong>{row.name}{row.name!==row.profile.name&&<small> · {row.profile.name}</small>}</strong>
    <progress value={row.affinity} max={100} aria-label={row.name+' 好感度'}/><small>好感 {row.affinity} · 🔓 {row.secrets}/4 · 已兑现 {row.promises} · 来信 {letters?row.letters:'—'} · {row.mood}</small></div>
  </button>)}</section>)}</div>
 </MatchModal>;
}
