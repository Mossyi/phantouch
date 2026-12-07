import React,{useRef,useState} from 'react';
import {getMatchDateScript,MATCH_DATE_SCRIPTS,type MatchDateAction,type MatchDateState} from '../../core/match/matchDates';
export type MatchDateOptions={send:boolean;ambient:boolean};
export function MatchDatePanel({state,onDate}:{state?:MatchDateState;onDate(action:MatchDateAction,options:MatchDateOptions):Promise<void>}){
 const [sound,setSound]=useState(false),[send,setSend]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const lock=useRef(false),script=getMatchDateScript(state?.scriptId);
 const apply=async(action:MatchDateAction)=>{
  if(lock.current)return;lock.current=true;setBusy(true);setNotice('');
  try{await onDate(action,{send,ambient:sound});}
  catch(e){setNotice(e instanceof Error?e.message:'未能保存约会进度。');}
  finally{lock.current=false;setBusy(false);}
 };
 return <section className="match-round2-feature"><h3>互动约会剧本</h3>
 <label><input type="checkbox" checked={sound} onChange={e=>setSound(e.target.checked)}/> 随剧本播放氛围音</label>
 <label><input type="checkbox" checked={send} onChange={e=>setSend(e.target.checked)}/> 将选择发送到对话</label>
 {state&&script?<article><strong>{script.title} · 第 {state.act} / 3 幕</strong><p>{script.acts[state.act-1].scene}</p>
 <div className="match-discovery-actions">{script.acts[state.act-1].choices.map(c=><button type="button" disabled={busy} key={c.id} onClick={()=>void apply({kind:'choose',id:c.id,expected:state})}>{c.text}</button>)}
 <button type="button" disabled={busy} onClick={()=>void apply({kind:'cancel'})}>取消本次约会</button></div></article>
 :<div className="match-discovery-actions">{MATCH_DATE_SCRIPTS.map(s=><button type="button" disabled={busy} key={s.id} onClick={()=>void apply({kind:'start',scriptId:s.id})}>{s.title}</button>)}</div>}
 {notice&&<p role="status">{notice}</p>}</section>;
}
