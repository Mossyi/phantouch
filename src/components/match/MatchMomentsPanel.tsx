import {signalMatchQuest} from '../../core/match/matchQuestEvents';
import React,{useEffect,useRef,useState} from 'react';
import type {LLMConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {deleteMatchMoment,formatMatchMomentDate,pickMatchMomentRoster,commentMatchMoment,generateMatchMomentComment,generateMatchMoments,loadMatchMoments,toggleMatchMomentLike,updateMatchMoments,type MatchMoment} from '../../core/match/matchMoments';
import {MatchAvatar} from './MatchAvatar';
import {MatchModal} from './MatchModal';
export function MatchMomentsPanel({profiles,theme,config,onClose,onChat,onAffinity}:{
  profiles:readonly MatchProfile[];theme:'dark'|'light';config:LLMConfig;onClose():void;onChat(profile:MatchProfile,note:string):void;onAffinity(id:string):void;
}) {
  const [rows,setRows]=useState<MatchMoment[]>([]);
  const [ready,setReady]=useState(false);
  const [notice,setNotice]=useState('');
  const [action,setAction]=useState<"refresh"|"comment"|"update"|null>(null);
  const busy=action!==null;
  const [comment,setComment]=useState<{id:string;text:string}|null>(null);
  const task=useRef<AbortController|null>(null);
  const alive=useRef(false);
  const byId=new Map(profiles.map(p=>[p.id,p]));
  useEffect(()=>{alive.current=true;void loadMatchMoments().then(r=>{if(alive.current){setRows(r);setReady(true);}}).catch(()=>{if(alive.current)setNotice('动态读取失败。');});return()=>{alive.current=false;task.current?.abort();};},[]);
  async function run(fn:(signal:AbortSignal)=>Promise<void>,kind:"refresh"|"comment"|"update"="update"){
    if(task.current||!ready)return;
    const control=new AbortController();task.current=control;setAction(kind);setNotice('');
    try{await fn(control.signal);}catch{if(alive.current&&!control.signal.aborted)setNotice('操作失败，已保留原来的动态。');}
    finally{if(task.current===control){task.current=null;if(alive.current)setAction(null);}}
  }
  return <MatchModal label="心动动态" theme={theme} className="match-library" onClose={onClose}><div className="match-round2-panel" data-allow-scroll="true">
    <header className="match-library-head"><h2>心动动态</h2><button type="button" onClick={onClose}>关闭</button></header>
    <div className="match-discovery-actions"><button type="button" disabled={!ready||busy||!profiles.length} onClick={()=>void run(async signal=>{
      const load=pickMatchMomentRoster(profiles,rows);
      const fresh=await generateMatchMoments(load,config,signal);
      if(!signal.aborted){const next=await updateMatchMoments(old=>[...fresh,...old]);if(alive.current)setRows(next);}
    },'refresh')}>{action==='refresh'?'正在刷动态…':'刷新动态'}</button></div>
    {notice && <p role="status">{notice}</p>}
    {(!profiles.length||!rows.some(r=>byId.has(r.profileId)))&&<p>{profiles.length?'还没有动态，点击刷新试试。':'先收藏或匹配一个角色，再来看动态。'}</p>}
    {rows.map(m=>{
      const profile=byId.get(m.profileId);if(!profile)return null;
      return <article className="match-round2-feature match-moment" key={m.id}>
        <div className="match-moment-author"><MatchAvatar profile={profile}/><div><strong>{profile.name}</strong><small>{m.mood} · {formatMatchMomentDate(m.at)}</small></div></div>
        <p>{m.text}</p>
        <div className="match-discovery-actions">
          <button type="button" aria-pressed={m.liked} disabled={busy} onClick={()=>void run(async()=>{const next=await toggleMatchMomentLike(m.id);if(next.some(row=>row.id===m.id&&row.liked))signalMatchQuest('moment');if(alive.current)setRows(next);})}>{m.liked?'❤️ 已点赞':'♡ 点赞'}</button>
          <button type="button" disabled={busy} aria-expanded={comment?.id===m.id} onClick={()=>setComment(old=>old?.id===m.id?null:{id:m.id,text:''})}>{comment?.id===m.id?'收起评论':'评论'}</button>
          <button type="button" disabled={busy} onClick={()=>{if(window.confirm("删除这条动态？"))void run(async()=>{const rows=await deleteMatchMoment(m.id);if(alive.current)setRows(rows);});}}>删除</button>
          <button type="button" disabled={busy} onClick={()=>onChat(profile,'看到你发的动态：「'+m.text+'」')}>带这条动态去私聊</button>
        </div>
        {m.comments.map((entry,i)=><div className="match-moment-comment" key={i}><p>你：{entry.text}</p>{entry.reply&&<p>{profile.name}：{entry.reply}</p>}</div>)}
        {comment?.id===m.id && <form onSubmit={e=>{e.preventDefault();const value=comment.text.trim();if(!value)return;void run(async signal=>{
          const reply=await generateMatchMomentComment(profile,m,value,config,signal);
          if(signal.aborted)return;
          const next=await commentMatchMoment(m.id,value,reply.reply);
          if(next.some(row=>row.id===m.id))signalMatchQuest('moment');
          if(alive.current){setRows(next);setComment(c=>c?.id===m.id&&c.text.trim()===value?null:c);if(reply.online)onAffinity(profile.id);}
        },'comment');}}><label className="match-field">你的评论<input value={comment.text} maxLength={160} onChange={e=>setComment({id:m.id,text:e.target.value})}/></label><button className="match-btn-ghost" type="submit" disabled={busy||!comment.text.trim()}>{action==="comment"?"回复中…":"发送评论"}</button></form>}
      </article>;
    })}
  </div></MatchModal>;
}
