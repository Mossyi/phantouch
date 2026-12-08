import React,{useEffect,useRef,useState} from 'react';
import type {MatchRooms} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {loadMatchDailyQuests,MATCH_DAILY_QUESTS_EVENT,MATCH_DAILY_QUESTS_KEY,matchDailyQuestSelection,setMatchQuestsCollapsed,sameMatchQuestState,type MatchDailyQuestsState,type MatchQuestId} from '../../core/match/matchDailyQuests';
export function MatchDailyQuestsBar({profiles,rooms,onClaim}:{profiles:readonly MatchProfile[];rooms:MatchRooms;onClaim(id:MatchQuestId,target:string):Promise<MatchDailyQuestsState>}){
 const [state,setState]=useState<MatchDailyQuestsState>(),[choice,setChoice]=useState<MatchQuestId|null>(null),[target,setTarget]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{
  let alive=true;
  const refresh=()=>{void loadMatchDailyQuests().then(data=>{if(alive)setState(old=>sameMatchQuestState(old,data)?old:data);},()=>{if(alive)setNotice('暂时无法读取本地清单。');});};
  const sync=(event:StorageEvent)=>{if(event.key===MATCH_DAILY_QUESTS_KEY)refresh();};
  refresh();window.addEventListener(MATCH_DAILY_QUESTS_EVENT,refresh);window.addEventListener('focus',refresh);window.addEventListener('storage',sync);
  const timer=window.setInterval(()=>{if(typeof document==='undefined'||document.visibilityState==='visible')refresh();},30000);
  return()=>{alive=false;window.clearInterval(timer);window.removeEventListener(MATCH_DAILY_QUESTS_EVENT,refresh);window.removeEventListener('focus',refresh);window.removeEventListener('storage',sync);};
 },[]);
 async function perform(fn:()=>Promise<MatchDailyQuestsState>,done?:()=>void){
  if(lock.current)return;lock.current=true;setBusy(true);setNotice('');
  try{setState(await fn());done?.();}
  catch(e){setNotice(e instanceof Error?e.message:'暂时无法完成。');}
  finally{lock.current=false;setBusy(false);}
 }
 if(!state)return notice?<p role="status">{notice}</p>:null;
 const tasks=matchDailyQuestSelection(state.day),complete=tasks.filter(q=>(state.progress[q.id]??0)>=q.goal).length;
 const friends=profiles.filter(p=>!!rooms[p.id]),active=choice?tasks.find(q=>q.id===choice):undefined;
 const reservation=active?state.pending[active.id]:undefined;
 const reserved=reservation&&rooms[reservation]?reservation:undefined;
 const selected=reserved||(rooms[target]?target:friends.length===1?friends[0].id:'');
 return <section className="match-daily-quests">
   <button type="button" className="match-daily-summary" aria-expanded={!state.collapsed} disabled={busy} onClick={()=>void perform(()=>setMatchQuestsCollapsed(!state.collapsed),()=>{setChoice(null);setTarget('');})}>🌱 今日心动小事 · {complete}/3 {state.streak>0&&<span>连续 {state.streak} 天</span>} <span aria-hidden="true">{state.collapsed?'▾':'▴'}</span></button>
   {!state.collapsed&&<div className="match-daily-tasks">{tasks.map(q=>{
    const progress=state.progress[q.id]??0,claimed=state.claimed[q.id];
    return <article key={q.id}><span>{q.label}</span><progress max={q.goal} value={progress} aria-label={q.label}/><small>{progress}/{q.goal}</small>
      {claimed?<small>已领取</small>:progress===q.goal&&<button type="button" className="match-btn-ghost" disabled={busy} onClick={()=>{setChoice(q.id);const id=state.pending[q.id];setTarget(id&&rooms[id]?id:friends.length===1?friends[0].id:'');}}>🎁 领 +2 好感</button>}</article>;
   })}
   {active&&!state.claimed[active.id]&&(!friends.length?<p role="status">请先去匹配一位，再领取奖励。</p>:<div className="match-daily-claim">
     <label className="match-field">奖励给<select value={selected} disabled={busy||!!reserved} onChange={e=>setTarget(e.target.value)}>
     <option value="">选择已结识的角色</option>{friends.map(p=><option key={p.id} value={p.id}>{rooms[p.id].settings?.remarkName||p.name}</option>)}</select></label>
     <button type="button" className="match-btn-ghost" disabled={busy||!selected||!rooms[selected]} onClick={()=>void perform(()=>onClaim(active.id,selected),()=>{setChoice(null);setTarget('');setNotice('奖励已入账。');})}>确认领取</button>
     <button type="button" className="match-btn-ghost" disabled={busy} onClick={()=>setChoice(null)}>取消</button>
   </div>)}
   </div>}
   {notice&&<p role="status">{notice}</p>}
 </section>;
}
