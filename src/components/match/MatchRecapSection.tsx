import React,{useEffect,useRef,useState} from 'react';
import type {MatchRoom} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchRecap} from '../../core/match/matchRecapModel';
import type {LLMConfig} from '../../types';

export function MatchRecapSection({profile,room,config,onRecap}:{profile:MatchProfile;room:MatchRoom;config:LLMConfig;onRecap(recap:MatchRecap,original:MatchRoom,signal:AbortSignal):Promise<void>}){
 const controller=useRef<AbortController|null>(null),[busy,setBusy]=useState(false),[printing,setPrinting]=useState(false),[notice,setNotice]=useState(''),[open,setOpen]=useState(false);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const generate=async()=>{
  if(controller.current)return;
  const c=new AbortController();controller.current=c;setBusy(true);setNotice('');
  try{
   const {generateMatchRecap}=await import('../../core/match/matchRecap');
   const recap=await generateMatchRecap(profile,room,config,c.signal);
   if(c.signal.aborted)return;
   await onRecap(recap,room,c.signal);
   if(!c.signal.aborted)setOpen(true);
  }catch(e){if(!c.signal.aborted)setNotice(e instanceof Error?e.message:'暂时无法生成关系小传。');}
  finally{if(controller.current===c){controller.current=null;if(!c.signal.aborted)setBusy(false);}}
 };
 const poster=async()=>{
   if(!room.recap||printing)return;
   setPrinting(true);setNotice('');
   try{const {exportMatchRecapPoster}=await import('./matchExports');await exportMatchRecapPoster(profile,room);}
   catch(e){setNotice(e instanceof Error?e.message:'海报无法导出。');}
   finally{setPrinting(false);}
 };
 return <section className="match-round2-feature"><h3>关系演进回顾</h3>
  <button type="button" className="match-btn-ghost" disabled={busy} onClick={()=>void generate()}>{busy?'正在整理回顾…':'📖 生成关系回顾'}</button>
  {room.recap&&<><button type="button" className="match-btn-ghost" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'收起小传':'展开小传'}</button>
   {open&&<article className="match-recap"><strong>{room.recap.title}</strong><p>{room.recap.summary}</p></article>}
   <button type="button" className="match-btn-ghost" disabled={printing} onClick={()=>void poster()}>{printing?'正在绘制…':'导出关系回顾海报 PNG'}</button></>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
