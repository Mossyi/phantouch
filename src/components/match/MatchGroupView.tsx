import {searchMatchGroupMessages} from '../../core/match/matchGroupSearch';
import {highlightMatchSearch} from './MatchMessageMedia';
import {useMatchScopedSpeech} from './useMatchScopedSpeech';
import type {TTSEngineType} from '../../types';
import type {MatchRooms} from '../../core/match/matchRooms';
import React,{useEffect,useRef,useState} from 'react';
import type {LLMConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchGlobalSettings} from '../../core/match/matchRooms';
import {appendMatchGroupMessage,createMatchGroup,deleteMatchGroup,editMatchGroup,generateMatchGroupLine,loadMatchGroups,orderMatchGroupMembers,saveMatchGroupDraft,clearMatchGroupMessages,deleteMatchGroupMessage,setMatchGroupScene,replaceMatchGroupReply,suggestMatchGroupReplies,MATCH_GROUP_SCENES,type MatchGroupRoom,type MatchGroupMessage} from '../../core/match/matchGroupRooms';
import {MatchModal} from './MatchModal';
import {MatchAvatar} from './MatchAvatar';

export function MatchGroupView({profiles,candidateIds,settings,config,rooms,ttsEngine,onClose,onPrivateChat}:{
 profiles:readonly MatchProfile[];candidateIds:ReadonlySet<string>;settings:MatchGlobalSettings;config:LLMConfig;rooms:MatchRooms;ttsEngine:TTSEngineType;onClose():void;onPrivateChat(profile:MatchProfile):void;
}){
 const [groups,setGroups]=useState<MatchGroupRoom[]>([]),[ready,setReady]=useState(false),[current,setCurrent]=useState<string|null>(null);
 const [chosen,setChosen]=useState<string[]>([]),[name,setName]=useState(''),[scene,setScene]=useState(''),[editing,setEditing]=useState(false);
 const [draft,setDraft]=useState(''),[first,setFirst]=useState<string>(),[busy,setBusy]=useState(false),[note,setNote]=useState('');
 const [suggestions,setSuggestions]=useState<string[]>([]),[autoOpening,setAutoOpening]=useState(false);
 const [searchOpen,setSearchOpen]=useState(false),[search,setSearch]=useState(''),[hit,setHit]=useState(0),[poster,setPoster]=useState(false);
 const speech=useMatchScopedSpeech(current??'',ttsEngine,setNote);
 const [typing,setTyping]=useState<{speaker:string;text:string}|null>(null);
 const lock=useRef<AbortController|null>(null),alive=useRef(false),end=useRef<HTMLDivElement>(null);
 const draftTask=useRef<number|undefined>(undefined),pendingDraft=useRef<{id:string;text:string}|null>(null);
 const byId=new Map(profiles.map(p=>[p.id,p]));
 const candidates=profiles.filter(p=>candidateIds.has(p.id));
 const room=groups.find(g=>g.id===current),gone=room?.memberIds.some(id=>!byId.has(id));
 const found=searchOpen?searchMatchGroupMessages(room?.messages??[],search):[];
 const index=Math.min(hit,Math.max(0,found.length-1));
 const focused=found[index]?.id;
 const messageNodes=useRef(new Map<string,HTMLElement>());
 useEffect(()=>{if(focused)messageNodes.current.get(focused)?.scrollIntoView({block:'nearest'});},[focused]);
 const clearSearch=()=>{setSearchOpen(false);setSearch('');setHit(0);};
 const persistDraft=()=>{
   window.clearTimeout(draftTask.current);const job=pendingDraft.current;pendingDraft.current=null;
   if(!job)return Promise.resolve();
   return saveMatchGroupDraft(job.id,job.text).then(()=>{
    if(alive.current)setGroups(old=>old.map(g=>g.id===job.id?{...g,draft:job.text}:g));
   }).catch(()=>{if(alive.current)setNote('群草稿未能落盘。');});
 };
 const changeDraft=(id:string,value:string)=>{
   setDraft(value);pendingDraft.current={id,text:value};window.clearTimeout(draftTask.current);draftTask.current=window.setTimeout(()=>void persistDraft(),200);
 };
 useEffect(()=>{alive.current=true;void loadMatchGroups().then(value=>{if(alive.current){setGroups(value);setReady(true);}}).catch(()=>{if(alive.current)setNote('小群读取失败。');});return()=>{alive.current=false;lock.current?.abort();void persistDraft();};},[]);
 useEffect(()=>{if(!search.trim())end.current?.scrollIntoView({block:'nearest'});},[room?.messages.length,typing?.text]);
 function setRoom(next:MatchGroupRoom){if(alive.current)setGroups(old=>old.map(g=>g.id===next.id?next:g));}
 async function work(task:(signal:AbortSignal)=>Promise<void>){
  if(lock.current||!ready)return;
  const ctrl=new AbortController();lock.current=ctrl;setBusy(true);setNote('');
  try{await persistDraft();if(!ctrl.signal.aborted)await task(ctrl.signal);}catch(e){if(!ctrl.signal.aborted&&alive.current)setNote(e instanceof Error?e.message:'小群操作失败');}
  finally{if(lock.current===ctrl){lock.current=null;if(alive.current){setBusy(false);setTyping(null);}}}
 }
 const pick=(id:string)=>setChosen(old=>old.includes(id)?old.filter(v=>v!==id):old.length<2?[...old,id]:old);
 function clearForm(){setName('');setScene('');setChosen([]);setEditing(false);}
 function selectRoom(g:MatchGroupRoom){speech.stop();clearSearch();setCurrent(g.id);setDraft(g.draft??'');setSuggestions([]);setFirst(undefined);clearForm();}
 function closeRoom(){speech.stop();clearSearch();lock.current?.abort();void persistDraft();setCurrent(null);setFirst(undefined);setDraft('');setEditing(false);setNote('');setTyping(null);setSuggestions([]);}
 async function reply(live:MatchGroupRoom,profile:MatchProfile,signal:AbortSignal){
   setTyping({speaker:profile.name,text:''});
   return generateMatchGroupLine(live,profile,profiles,config,settings,signal,text=>{if(alive.current&&!signal.aborted)setTyping({speaker:profile.name,text});});
 }
 function send(other=false){
   if(!room||gone||(!other&&!draft.trim()))return;
   const body=draft.trim();
   void work(async signal=>{
     let live=room;
     if(!other){
       const id=globalThis.crypto?.randomUUID?.()??('line_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,9));
       live=await appendMatchGroupMessage(room.id,{id,role:'user',content:body,timestamp:Date.now()},room.messages.at(-1)?.id,signal);
       if(signal.aborted)return;
       setRoom(live);changeDraft(room.id,'');await persistDraft();setFirst(undefined);setSuggestions([]);
     }
     for(const id of orderMatchGroupMembers(live,other?undefined:first,other)){
       const profile=byId.get(id);if(!profile||signal.aborted)return;
       const line=await reply(live,profile,signal);
       if(signal.aborted)return;
       live=await appendMatchGroupMessage(room.id,line,live.messages.at(-1)?.id,signal);
       if(signal.aborted)return;
       setRoom(live);
     }
   });
 }
 const recentAssistant=room&&[...room.messages].reverse().find(m=>m.role==='assistant');
 function reroll(){
  if(!room||!recentAssistant||gone)return;
  const profile=byId.get(recentAssistant.speakerId??'');if(!profile)return;
  const index=room.messages.indexOf(recentAssistant);
  void work(async signal=>{
   const line=await reply({...room,messages:room.messages.slice(0,index)},profile,signal);
   if(!signal.aborted)setRoom(await replaceMatchGroupReply(room.id,room.messages.at(-1)!.id,recentAssistant.id,line,signal));
  });
 }
 async function exportLog(format:'txt'|'html'){
   if(!room)return;
   try{const {exportMatchGroupScript}=await import('./matchExports');const outcome=await exportMatchGroupScript(room,profiles,settings.userCallName,format);if(alive.current&&outcome!=='cancelled')setNote(outcome==='shared'?'已分享群聊剧本。':'已开始下载群聊剧本。');}
   catch{if(alive.current)setNote('群聊剧本导出失败。');}
 }
 const showMessage=(m:MatchGroupMessage)=>{
   const speaker=byId.get(m.speakerId??'');
   return <article key={m.id} ref={node=>{if(node)messageNodes.current.set(m.id,node);else messageNodes.current.delete(m.id);}} data-located={focused===m.id||undefined} className="match-group-message">{speaker&&<button type="button" aria-label={"私聊 "+speaker.name} onClick={()=>onPrivateChat(speaker)}><MatchAvatar profile={speaker} size="sm"/></button>}<div><strong>{m.role==='user'?'你':speaker?.name??'已移除角色'}</strong><p>{searchOpen?highlightMatchSearch(m.content,search):m.content}</p></div>
   {speaker&&m.role==='assistant'&&m.content.trim()&&<button type="button" className="match-btn-ghost" onClick={()=>void speech.speak(m.id,m.content,speaker,rooms[speaker.id]?.settings)}>{speech.playing===m.id?"⏹️ 停止":"🔊 朗读"}</button>}
   <button type="button" className="match-btn-ghost" disabled={busy} onClick={()=>{if(!room||!window.confirm('删除这条消息？'))return;if(speech.playing===m.id)speech.stop();void work(async()=>setRoom(await deleteMatchGroupMessage(room.id,m.id)));}}>删除</button></article>;
 };
 return <MatchModal theme={settings.theme} label="三人小群" className="match-library" onClose={onClose}><div className="match-round2-panel match-group-panel" data-allow-scroll="true">
  <header className="match-library-head"><h2>{room?.name??'3 人小群'}</h2><div className="match-discovery-actions">{room&&<button type="button" onClick={closeRoom}>返回列表</button>}<button type="button" onClick={onClose}>关闭</button></div></header>
  {note&&<p role="status">{note}</p>}
  {room?<>
    <div className="match-discovery-actions" aria-label="群成员">{room.memberIds.map(id=>{const profile=byId.get(id);return profile?<button key={id} type="button" className="match-member-chip" onClick={()=>onPrivateChat(profile)}><MatchAvatar profile={profile} size="sm"/>{profile.name}</button>:null;})}</div>
    <p>{room.scene||'轻松聊聊'}{gone?' · 有成员已删除，群聊仅供查看。':' · 仅文本，不控制硬件'}</p>
    <div className="match-discovery-actions"><button type="button" disabled={busy} onClick={()=>{setEditing(!editing);setName(room.name);setScene(room.scene);}}>群设置</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm('删除这个小群与群记录？'))void work(async()=>{await deleteMatchGroup(room.id);setGroups(old=>old.filter(g=>g.id!==room.id));closeRoom();});}}>删除小群</button></div>
    <div className="match-discovery-actions"><button type="button" aria-expanded={searchOpen} onClick={()=>searchOpen?clearSearch():setSearchOpen(true)}>🔍 搜群记录</button></div>
    {searchOpen&&<div className="match-group-search"><label className="match-field">群消息关键词<input type="search" maxLength={100} placeholder="多个词用空格分隔" value={search} onChange={e=>{setSearch(e.target.value);setHit(0);}}/></label>
      <div className="match-discovery-actions"><span role="status">{found.length ? (index+1)+' / '+found.length : '0 条命中'}</span>
      <button type="button" disabled={found.length<2} onClick={()=>setHit((index+found.length-1)%found.length)}>上一条</button>
      <button type="button" disabled={found.length<2} onClick={()=>setHit((index+1)%found.length)}>下一条</button></div></div>}
    {editing&&<section className="match-group-settings">
      <form onSubmit={e=>{e.preventDefault();void work(async()=>{setRoom(await editMatchGroup(room.id,name,scene));clearForm();});}}>
        <label className="match-field">群名称<input value={name} onChange={e=>setName(e.target.value)} maxLength={30}/></label><label className="match-field">场景<textarea value={scene} onChange={e=>setScene(e.target.value)} maxLength={300}/></label><button type="submit" disabled={busy} className="match-btn-ghost">保存群设置</button>
      </form>
      <label><input type="checkbox" checked={autoOpening} onChange={e=>setAutoOpening(e.target.checked)}/> 切场后把破冰句填入草稿</label>
      <div className="match-discovery-actions">{MATCH_GROUP_SCENES.map(s=><button key={s.name} type="button" disabled={busy||gone} onClick={()=>void work(async()=>{const next=await setMatchGroupScene(room.id,s.scene,autoOpening?s.opening:undefined);setRoom(next);setDraft(next.draft??'');setScene(next.scene);setSuggestions([]);})}>{s.name}</button>)}</div>
      <div className="match-discovery-actions"><button type="button" onClick={()=>void exportLog('txt')}>导出 TXT</button><button type="button" onClick={()=>void exportLog('html')}>导出离线 HTML</button><button type="button" disabled={poster} onClick={async()=>{
        setPoster(true);try{const {exportMatchGroupPoster}=await import('./matchExports');const result=await exportMatchGroupPoster(room,profiles,settings.userCallName);if(alive.current&&result!=='cancelled')setNote('三人纪念海报已生成。');}
        catch{if(alive.current)setNote('纪念海报导出失败。');}finally{if(alive.current)setPoster(false);}
      }}>{poster?'正在绘制…':'🖼️ 导出三人纪念海报 PNG'}</button><button type="button" disabled={busy||!room.messages.length} onClick={()=>{if(window.confirm('清空此群聊的消息？群聊与草稿仍会保留。')){speech.stop();void work(async()=>{setRoom(await clearMatchGroupMessages(room.id));setSuggestions([]);});}}}>清空群聊记录</button></div>
    </section>}
    <div className="match-group-log" role="log" aria-live="polite">{room.messages.map(showMessage)}{typing&&<article className="match-group-message"><div><strong>{typing.speaker} 正在输入…</strong>{typing.text&&<p>{typing.text}</p>}</div></article>}<div ref={end}/></div>
    {busy&&<button type="button" className="match-btn-ghost" onClick={()=>lock.current?.abort()}>停止当前操作</button>}
    {!!suggestions.length&&<div className="match-discovery-actions">{suggestions.map(line=><button type="button" key={line} disabled={busy} onClick={()=>changeDraft(room.id,draft.trim()?draft+'\n'+line:line)}>{line}</button>)}</div>}
    <form onSubmit={e=>{e.preventDefault();send();}}><label className="match-field">群消息<textarea value={draft} disabled={busy||gone} maxLength={2000} onChange={e=>changeDraft(room.id,e.target.value)} onBlur={()=>void persistDraft()} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229&&window.matchMedia?.("(hover:hover) and (pointer:fine)").matches){e.preventDefault();send();}}}/></label>
      <div className="match-discovery-actions">{room.memberIds.map(id=><button type="button" key={id} disabled={busy||gone} aria-pressed={first===id} onClick={()=>setFirst(first===id?undefined:id)}>＠{byId.get(id)?.name??'已移除'}</button>)}
      <button type="submit" disabled={busy||gone||!draft.trim()}>发送</button><button type="button" disabled={busy||gone||!room.messages.length} onClick={()=>send(true)}>让另一位插嘴</button>
      <button type="button" disabled={busy||gone||!recentAssistant} onClick={reroll}>重生成上一条</button>
      <button type="button" disabled={busy||gone} onClick={()=>void work(async signal=>{const lines=await suggestMatchGroupReplies(room,profiles,config,signal);if(!signal.aborted)setSuggestions(lines);})}>💡 帮我想想</button></div>
    </form>
  </>:<>
    <p>在两位 AI 之间聊聊 · {groups.length}/8</p>
    <div className="match-discovery-actions">{groups.map(g=><button key={g.id} type="button" disabled={busy} onClick={()=>selectRoom(g)}>{g.name}</button>)}</div>
    <form onSubmit={e=>{e.preventDefault();void work(async()=>{const next=await createMatchGroup(chosen,name,scene);setGroups(old=>[next,...old]);selectRoom(next);});}}>
      <label className="match-field">群名称<input value={name} onChange={e=>setName(e.target.value)} maxLength={30} placeholder="三人小群"/></label>
      <label className="match-field">场景备注<textarea value={scene} onChange={e=>setScene(e.target.value)} maxLength={300}/></label>
      <div className="match-group-picker">{candidates.map(p=><button key={p.id} type="button" className="match-btn-ghost" disabled={busy||(!chosen.includes(p.id)&&chosen.length===2)} aria-pressed={chosen.includes(p.id)} onClick={()=>pick(p.id)}><MatchAvatar profile={p} size="sm"/>{p.name}</button>)}</div>
      {candidates.length<2&&<p>先匹配或收藏两位角色。</p>}
      <button className="match-primary" type="submit" disabled={!ready||busy||chosen.length!==2||groups.length>=8}>创建小群</button>
    </form>
  </>}
 </div></MatchModal>;
}
