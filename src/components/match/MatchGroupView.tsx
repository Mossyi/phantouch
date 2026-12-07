import React,{useEffect,useRef,useState} from 'react';
import type { LLMConfig } from '../../types';
import type { MatchProfile } from '../../core/match/matchProfiles';
import type { MatchGlobalSettings } from '../../core/match/matchRooms';
import {appendMatchGroupMessage,createMatchGroup,deleteMatchGroup,editMatchGroup,generateMatchGroupLine,loadMatchGroups,orderMatchGroupMembers,type MatchGroupRoom} from '../../core/match/matchGroupRooms';
import {MatchModal} from './MatchModal';
import {MatchAvatar} from './MatchAvatar';

export function MatchGroupView({profiles,candidateIds,settings,config,onClose}:{
  profiles:readonly MatchProfile[];candidateIds:ReadonlySet<string>; settings:MatchGlobalSettings;config:LLMConfig;onClose():void;
}){
 const [groups,setGroups]=useState<MatchGroupRoom[]>([]);
 const [ready,setReady]=useState(false);
 const [current,setCurrent]=useState<string|null>(null);
 const [chosen,setChosen]=useState<string[]>([]);
 const [name,setName]=useState('');
 const [scene,setScene]=useState('');
 const [editing,setEditing]=useState(false);
 const [draft,setDraft]=useState('');
 const [first,setFirst]=useState<string>();
 const [busy,setBusy]=useState(false);
 const [note,setNote]=useState('');
 const lock=useRef<AbortController|null>(null),alive=useRef(false),end=useRef<HTMLDivElement>(null);
 const byId=new Map(profiles.map(p=>[p.id,p]));
 const room=groups.find(g=>g.id===current);
 const gone=room?.memberIds.some(id=>!byId.has(id));
 useEffect(()=>{alive.current=true;void loadMatchGroups().then(value=>{if(alive.current){setGroups(value);setReady(true);}}).catch(()=>{if(alive.current)setNote('小群读取失败。');});return()=>{alive.current=false;lock.current?.abort();};},[]);
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[room?.messages.length]);
 function setRoom(next:MatchGroupRoom){if(alive.current)setGroups(old=>old.map(g=>g.id===next.id?next:g));}
 async function work(task:(signal:AbortSignal)=>Promise<void>){
  if(lock.current||!ready)return;
  const ctrl=new AbortController();lock.current=ctrl;setBusy(true);setNote('');
  try{await task(ctrl.signal);}catch(e){if(!ctrl.signal.aborted&&alive.current)setNote(e instanceof Error?e.message:'小群操作失败');}
  finally{if(lock.current===ctrl){lock.current=null;if(alive.current)setBusy(false);}}
 }
 function pick(id:string){setChosen(old=>old.includes(id)?old.filter(v=>v!==id):old.length<2?[...old,id]:old);}
 function closeRoom(){lock.current?.abort();setCurrent(null);setFirst(undefined);setDraft('');setEditing(false);setNote('');}
 function clearForm(){setName('');setScene('');setChosen([]);setEditing(false);}
 function send(other=false){
   if(!room||gone||(!other&&!draft.trim()))return;
   const body=draft.trim();
   void work(async signal=>{
     let live=room;
     if(!other){
       const id=globalThis.crypto?.randomUUID?.()??('line_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,9));
       live=await appendMatchGroupMessage(room.id,{id,role:'user',content:body,timestamp:Date.now()},room.messages.at(-1)?.id,signal);
       if(signal.aborted)return;
       setRoom(live);setDraft(v=>v.trim()===body?'':v);setFirst(undefined);
     }
     for(const id of orderMatchGroupMembers(live,other?undefined:first,other)){
       const profile=byId.get(id);if(!profile||signal.aborted)return;
       const line=await generateMatchGroupLine(live,profile,profiles,config,settings,signal);
       if(signal.aborted)return;
       live=await appendMatchGroupMessage(room.id,line,live.messages.at(-1)?.id,signal);
       if(signal.aborted)return;
       setRoom(live);
     }
   });
 }
 return <MatchModal theme={settings.theme} label="三人小群" className="match-library" onClose={onClose}><div className="match-round2-panel match-group-panel" data-allow-scroll="true">
  <header className="match-library-head"><h2>{room?.name??'3 人小群'}</h2><div className="match-discovery-actions">{room&&<button type="button" onClick={closeRoom}>返回列表</button>}<button type="button" onClick={onClose}>关闭</button></div></header>
  {note&&<p role="status">{note}</p>}
  {room?<>
    <p>{room.scene||'轻松聊聊'}{gone?' · 有成员已删除，群聊仅供查看。':' · 仅文本，不控制硬件'}</p>
    <div className="match-discovery-actions"><button type="button" disabled={busy} onClick={()=>{setEditing(!editing);setName(room.name);setScene(room.scene);}}>群设置</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm('删除这个小群与群记录？'))void work(async()=>{await deleteMatchGroup(room.id);setGroups(old=>old.filter(g=>g.id!==room.id));closeRoom();});}}>删除小群</button></div>
    {editing&&<form onSubmit={e=>{e.preventDefault();void work(async()=>{const next=await editMatchGroup(room.id,name,scene);setRoom(next);clearForm();});}}><label className="match-field">群名称<input value={name} onChange={e=>setName(e.target.value)} maxLength={30}/></label><label className="match-field">场景<textarea value={scene} onChange={e=>setScene(e.target.value)} maxLength={300}/></label><button type="submit" disabled={busy} className="match-btn-ghost">保存群设置</button></form>}
    <div className="match-group-log" role="log" aria-live="polite">{room.messages.map(m=><article key={m.id}><strong>{m.role==='user'?'你':byId.get(m.speakerId??'')?.name??'已移除角色'}</strong><p>{m.content}</p></article>)}<div ref={end}/></div>
    {busy&&<p role="status">AI 正在接话… <button type="button" onClick={()=>lock.current?.abort()}>停止</button></p>}
    <form onSubmit={e=>{e.preventDefault();send();}}><label className="match-field">群消息<textarea value={draft} maxLength={2000} onChange={e=>setDraft(e.target.value)}/></label>
      <div className="match-discovery-actions">{room.memberIds.map(id=><button type="button" key={id} disabled={busy||gone} aria-pressed={first===id} onClick={()=>setFirst(first===id?undefined:id)}>＠{byId.get(id)?.name??'已移除'}</button>)}
      <button type="submit" disabled={busy||gone||!draft.trim()}>发送</button><button type="button" disabled={busy||gone||!room.messages.length} onClick={()=>send(true)}>让另一位插嘴</button></div>
    </form>
  </>:<>
    <p>在两位 AI 之间聊聊 · {groups.length}/8</p>
    <div className="match-discovery-actions">{groups.map(g=><button key={g.id} type="button" disabled={busy} onClick={()=>{setCurrent(g.id);clearForm();}}>{g.name}</button>)}</div>
    <form onSubmit={e=>{e.preventDefault();void work(async()=>{const next=await createMatchGroup(chosen,name,scene);setGroups(old=>[next,...old]);setCurrent(next.id);clearForm();});}}>
      <label className="match-field">群名称<input value={name} onChange={e=>setName(e.target.value)} maxLength={30} placeholder="三人小群"/></label>
      <label className="match-field">场景备注<textarea value={scene} onChange={e=>setScene(e.target.value)} maxLength={300}/></label>
      <div className="match-group-picker">{profiles.filter(p=>candidateIds.has(p.id)).map(p=><button key={p.id} type="button" className="match-btn-ghost" disabled={busy||(!chosen.includes(p.id)&&chosen.length===2)} aria-pressed={chosen.includes(p.id)} onClick={()=>pick(p.id)}><MatchAvatar profile={p} size="sm"/>{p.name}</button>)}</div>
      {!candidateIds.size&&<p>先匹配或收藏两位角色。</p>}
      <button className="match-primary" type="submit" disabled={!ready||busy||chosen.length!==2||groups.length>=8}>创建小群</button>
    </form>
  </>}
 </div></MatchModal>;
}
