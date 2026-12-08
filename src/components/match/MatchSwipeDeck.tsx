import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Heart,RotateCcw,SkipForward,MessageCircle} from 'lucide-react';
import type { MatchProfile } from '../../core/match/matchProfiles';
import {matchSwipeDirection,matchSwipeShortcut} from '../../core/match/matchSocial';
import {MatchAvatar} from './MatchAvatar';
export function MatchSwipeDeck({profiles,favorites,onFavorite,onChat,onReset}:{profiles:readonly MatchProfile[];favorites:ReadonlySet<string>;onFavorite(id:string):void;onChat(profile:MatchProfile):void;onReset():void}){
 const [skipped,setSkipped]=useState<string[]>([]);
 const [expandedFor,setExpandedFor]=useState<string>();
 const [drag,setDrag]=useState({x:0,y:0});
 const gesture=useRef<{id:number;x:number;y:number;profile:string}|null>(null);
 const poolKey=profiles.map(p=>p.id).sort().join(",");
 useEffect(()=>{setSkipped([]);setDrag({x:0,y:0});gesture.current=null;},[poolKey]);
 const skipSet=new Set(skipped),profile=profiles.find(p=>!skipSet.has(p.id));
 useLayoutEffect(()=>{setDrag({x:0,y:0});gesture.current=null;},[profile?.id]);
 const skip=()=>{if(profile)setSkipped(old=>old.includes(profile.id)?old:[...old,profile.id]);};
 const undo=()=>{setSkipped(old=>old.slice(0,-1));};
 const favor=()=>{if(profile)onFavorite(profile.id);};
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.repeat||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('[role="dialog"][aria-modal="true"]')||e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable],button,a'))return;
   const action=matchSwipeShortcut(e.key);
   if(!action||action==='undo'&&!skipped.length||action!=='undo'&&!profile)return;
   e.preventDefault();
   if(action==='skip')skip();else if(action==='chat'&&profile)onChat(profile);else if(action==='favorite')favor();else if(action==='undo')undo();
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[profile,onChat,onFavorite,skipped.length]);
 const stamp=matchSwipeDirection(drag.x,drag.y);
 return <section className="match-swipe" aria-label="滑一滑">
  {profile?<article key={profile.id} className="match-swipe-card" style={{transform:'translateX('+drag.x+'px) rotate('+Math.max(-15,Math.min(15,drag.x/12))+'deg)'}}
   onPointerDown={e=>{if(e.button!==0||!e.isPrimary||e.target instanceof Element&&e.target.closest('button,a'))return;gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,profile:profile.id};e.currentTarget.setPointerCapture(e.pointerId);}}
   onPointerMove={e=>{const g=gesture.current;if(!g||g.id!==e.pointerId)return;const x=e.clientX-g.x,y=e.clientY-g.y;setDrag({x:Math.max(-220,Math.min(220,x)),y});}}
   onPointerCancel={()=>{gesture.current=null;setDrag({x:0,y:0});}}
   onPointerUp={e=>{const g=gesture.current;gesture.current=null;setDrag({x:0,y:0});if(!g||g.id!==e.pointerId||g.profile!==profile.id)return;const direction=matchSwipeDirection(e.clientX-g.x,e.clientY-g.y);if(direction==='chat')onChat(profile);if(direction==='skip')skip();}}>
    <div className="match-swipe-progress"><span>{Math.min(skipped.length+1,profiles.length)} / {profiles.length}</span><button type="button" aria-expanded={expandedFor===profile.id} onClick={()=>setExpandedFor(old=>old===profile.id?undefined:profile.id)}>{expandedFor===profile.id?"收起完整人设":"查看完整人设"}</button></div>
    <MatchAvatar profile={profile} size="lg"/><h2>{profile.name}</h2><p>{profile.age} 岁 · {profile.presentation??profile.gender} · {profile.style}</p><p>{profile.scene}</p><blockquote>{profile.opener}</blockquote>
    {expandedFor===profile.id&&<div className="match-swipe-bio"><p>场景：{profile.scene}</p><p>说话方式：{profile.voice}</p></div>}
    {stamp&&<strong className="match-swipe-stamp" data-kind={stamp}>{stamp==='chat'?'心动开聊 ❤️':'跳过 👋'}</strong>}
  </article>:<p role="status">{profiles.length?'这轮已经看完。':'没有符合条件的角色。'}</p>}
  <div className="match-swipe-buttons">
   <button type="button" className="match-btn-ghost" disabled={!skipped.length} onClick={undo}><RotateCcw size={16}/>撤销上一张</button>
   <button type="button" className="match-btn-ghost" disabled={!profile} onClick={skip}><SkipForward size={16}/>跳过</button>
   <button type="button" className="match-btn-ghost" disabled={!profile} aria-pressed={!!profile&&favorites.has(profile.id)} onClick={favor}><Heart size={16}/>{profile&&favorites.has(profile.id)?'已收藏':'收藏'}</button>
   <button type="button" className="match-btn-ghost" disabled={!profile} onClick={()=>profile&&onChat(profile)}><MessageCircle size={16}/>立刻开聊</button>
  </div>
  {!profile&&!!profiles.length&&<button className="match-primary" type="button" onClick={()=>{setSkipped([]);onReset();}}>重新洗牌</button>}
 </section>;
}
