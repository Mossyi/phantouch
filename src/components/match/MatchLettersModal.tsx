import React,{useEffect,useRef,useState} from 'react';
import type {LLMConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchRoom,MatchGlobalSettings} from '../../core/match/matchRooms';
import {deleteMatchLetter,generateMatchLetter,loadMatchLetters,saveMatchLetter,toggleMatchLetterFavorite,type MatchLetter} from '../../core/match/matchLetters';
import {MatchModal} from './MatchModal';

export function MatchLettersModal({profile,room,config,theme,onClose}:{profile:MatchProfile;room:MatchRoom;config:LLMConfig;theme:MatchGlobalSettings['theme'];onClose():void}){
 const [letters,setLetters]=useState<MatchLetter[]>([]),[selected,setSelected]=useState<string>();
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[vertical,setVertical]=useState(false);
 const task=useRef<AbortController|null>(null),alive=useRef(false);
 const shown=letters.find(l=>l.id===selected)??letters[0];
 useEffect(()=>{
  alive.current=true;void loadMatchLetters(profile.id).then(rows=>{if(alive.current){setLetters(rows);setReady(true);}}).catch(()=>{if(alive.current)setNotice('信件读取失败。');});
  return()=>{alive.current=false;task.current?.abort();};
 },[profile.id]);
 async function work(fn:(signal:AbortSignal)=>Promise<void>){
  if(task.current||!ready)return;
  const c=new AbortController();task.current=c;setBusy(true);setNotice('');
  try{await fn(c.signal);}catch(e){if(alive.current&&!c.signal.aborted)setNotice(e instanceof Error?e.message:'信件操作失败。');}
  finally{if(task.current===c){task.current=null;if(alive.current)setBusy(false);}}
 }
 const setRoomLetters=(rows:MatchLetter[])=>{if(alive.current)setLetters(rows.filter(l=>l.profileId===profile.id));};
 return <MatchModal theme={theme} label="心动来信" className="match-library" onClose={onClose}><div className="match-round2-panel" data-allow-scroll="true">
  <header className="match-library-head"><h2>💌 心动来信</h2><button type="button" onClick={onClose}>关闭</button></header>
  <div className="match-discovery-actions"><button type="button" disabled={!ready||busy} onClick={()=>void work(async signal=>{
    const next=await generateMatchLetter(profile,room,config,signal);if(signal.aborted)return;
    const rows=await saveMatchLetter(next,signal);if(alive.current){setRoomLetters(rows);setSelected(next.id);}
  })}>{busy?'处理中…':'请 TA 写一封信'}</button><span>{letters.length}/12 封</span></div>
  {!!letters.length&&<nav className="match-discovery-actions" aria-label="信件列表">{letters.map(l=><button key={l.id} type="button" aria-pressed={shown?.id===l.id} onClick={()=>setSelected(l.id)}>{l.favorite?'★ ':''}{l.title}</button>)}</nav>}
  {notice&&<p role="status">{notice}</p>}
  {shown?<><article className="match-letter-paper"><h3>{shown.title}</h3><p>{shown.body}</p><footer>—— {shown.sign}{shown.createdAt>0&&<time>{new Date(shown.createdAt).toLocaleDateString('zh-CN')}</time>}</footer></article>
    <div className="match-discovery-actions">
      <button type="button" disabled={busy} aria-pressed={shown.favorite} onClick={()=>void work(async()=>setRoomLetters(await toggleMatchLetterFavorite(profile.id,shown.id)))}>{shown.favorite?'取消收藏':'收藏来信'}</button>
      <button type="button" disabled={busy} onClick={()=>{if(window.confirm('删除这封来信？'))void work(async()=>setRoomLetters(await deleteMatchLetter(profile.id,shown.id)));}}>删除</button>
      <label><input type="checkbox" checked={vertical} onChange={e=>setVertical(e.target.checked)}/> 海报竖排</label>
      <button type="button" disabled={busy} onClick={()=>void work(async()=>{const {exportMatchLetterPoster}=await import('./matchExports');await exportMatchLetterPoster(profile.name,shown,vertical);if(alive.current)setNotice('来信海报已生成。');})}>导出手写信海报 PNG</button>
    </div></>:ready&&<p>还没有来信。也可以请 TA 写一封。</p>}
 </div></MatchModal>;
}
