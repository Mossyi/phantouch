import React,{useEffect,useRef,useState} from 'react';
import type {LLMConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {buildMatchAuxiliaryContext,type MatchRoom} from '../../core/match/matchRooms';
import {MAX_MATCH_PROMISES,normalizeMatchPromises,type MatchPromiseAction} from '../../core/match/matchSocial';
export function MatchPromisesSection({profile,room,config,onAction}:{profile:MatchProfile;room:MatchRoom;config:LLMConfig;onAction(action:MatchPromiseAction):Promise<void>}){
 const [title,setTitle]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [filter,setFilter]=useState<'all'|'open'|'done'>('all');
 const [editing,setEditing]=useState<{id:string;title:string}|null>(null);
 const current=normalizeMatchPromises(room.promises),task=useRef<AbortController|null>(null),alive=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;task.current?.abort();};},[]);
 async function work(fn:(signal:AbortSignal)=>Promise<void>){
  if(task.current)return;
  const c=new AbortController();task.current=c;setBusy(true);setNotice('');
  try{await fn(c.signal);}catch(e){if(!c.signal.aborted&&alive.current)setNotice(e instanceof Error?e.message:'未能保存约定。');}
  finally{if(task.current===c){task.current=null;if(alive.current)setBusy(false);}}
 }
 const max=current.length>=MAX_MATCH_PROMISES;
 return <section className="match-milestones match-promises" aria-label="我们的约定">
  <h3>我们的约定 · {current.length}/20</h3><p>已兑现 {current.filter(p=>p.done).length} / {current.length}</p>
  <div className="match-discovery-actions">{([["all","全部"],["open","待兑现"],["done","已兑现"]] as const).map(([key,label])=><button type="button" key={key} aria-pressed={filter===key} onClick={()=>{setFilter(key);setEditing(null);}}>{label}</button>)}</div>
  <form onSubmit={e=>{e.preventDefault();if(!title.trim())return;void work(async()=>{await onAction({kind:'add',titles:[title]});if(alive.current)setTitle('');});}}>
   <label className="match-field">写下一个约定<input maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="下次一起聊那本书"/></label>
   <div className="match-discovery-actions">
    <button type="submit" disabled={busy||max||!title.trim()}>添加约定</button>
    <button type="button" disabled={busy||max} onClick={()=>void work(async signal=>{
      const {requestMatchAuxiliary}=await import('../../core/match/matchAuxiliary');
      const result=await requestMatchAuxiliary(config,signal,'从近期对话提炼双方已经明确约好的、尚未完成的小约定。只返回 {"titles":["具体约定"]}，最多 3 条。不替双方编造承诺，不增加日期或时间。',{context:buildMatchAuxiliaryContext(profile,room,12),already:current.map(item=>item.title)},room.settings?.connectionProfileId);
      if(signal.aborted)return;
      const titles=Array.isArray(result?.titles)?result.titles.filter((v):v is string=>typeof v==='string'&&!!v.trim()).slice(0,3):[];
      if(!titles.length){setNotice(result?'没找到新的明确约定。':'未配置模型，可以手动添加。');return;}
      await onAction({kind:'add',titles});
    })}>{busy?'处理中…':'✨ AI 提取约定'}</button>
   </div>
  </form>
  {notice&&<p role="status">{notice}</p>}
  <ul>{current.filter(item=>filter==="all"||item.done===(filter==="done")).map(item=><li key={item.id}>
   {editing?.id===item.id?<form onSubmit={e=>{e.preventDefault();void work(async()=>{await onAction({kind:'edit',id:item.id,title:editing.title});if(alive.current)setEditing(null);});}}><input aria-label="编辑约定" value={editing.title} maxLength={120} onChange={e=>setEditing({...editing,title:e.target.value})}/><button type="submit" disabled={busy||!editing.title.trim()}>保存</button><button type="button" onClick={()=>setEditing(null)}>取消</button></form>:<><label><input type="checkbox" disabled={busy} checked={item.done} onChange={()=>void work(()=>onAction({kind:'toggle',id:item.id}))}/> {item.title}</label>
   <button type="button" disabled={busy} onClick={()=>setEditing({id:item.id,title:item.title})}>编辑</button><button type="button" disabled={busy} onClick={()=>void work(()=>onAction({kind:'remove',id:item.id}))}>删除</button></>}
  </li>)}</ul>
 </section>;
}
