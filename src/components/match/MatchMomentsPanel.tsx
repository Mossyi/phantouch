import {signalMatchQuest} from '../../core/match/matchQuestEvents';
import React,{useEffect,useRef,useState} from 'react';
import type {LLMConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {applyUserMomentReactions,createUserMatchMoment,filterMatchMoments,generateUserMomentReactions,MATCH_MOMENT_MOODS,replyToUserMoment,type MatchMomentFilter,deleteMatchMoment,formatMatchMomentDate,pickMatchMomentRoster,commentMatchMoment,generateMatchMomentComment,generateMatchMoments,loadMatchMoments,toggleMatchMomentLike,updateMatchMoments,type MatchMoment} from '../../core/match/matchMoments';
import {MatchAvatar} from './MatchAvatar';
import {MatchModal} from './MatchModal';
export function MatchMomentsPanel({profiles,theme,config,onClose,onChat,onAffinity}:{
  profiles:readonly MatchProfile[];theme:'dark'|'light';config:LLMConfig;onClose():void;onChat(profile:MatchProfile,note:string):void;onAffinity(id:string):void;
}) {
  const [rows,setRows]=useState<MatchMoment[]>([]);
  const [filter,setFilter]=useState<MatchMomentFilter>('all');
  const [publishOpen,setPublishOpen]=useState(false),[post,setPost]=useState(''),[mood,setMood]=useState('日常'),[mentions,setMentions]=useState<string[]>([]);
  const [visitorReply,setVisitorReply]=useState<{momentId:string;authorId:string;text:string}|null>(null);
  const [ready,setReady]=useState(false);
  const [notice,setNotice]=useState('');
  const [action,setAction]=useState<"refresh"|"comment"|"update"|"publish"|null>(null);
  const busy=action!==null;
  const [comment,setComment]=useState<{id:string;text:string}|null>(null);
  const task=useRef<AbortController|null>(null);
  const alive=useRef(false);
  const byId=new Map(profiles.map(p=>[p.id,p]));
  useEffect(()=>{alive.current=true;void loadMatchMoments().then(r=>{if(alive.current){setRows(r);setReady(true);}}).catch(()=>{if(alive.current)setNotice('动态读取失败。');});return()=>{alive.current=false;task.current?.abort();};},[]);
  async function run(fn:(signal:AbortSignal)=>Promise<void>,kind:"refresh"|"comment"|"update"|"publish"="update"){
    if(task.current||!ready)return;
    const control=new AbortController();task.current=control;setAction(kind);setNotice('');
    try{await fn(control.signal);}catch{if(alive.current&&!control.signal.aborted)setNotice('操作失败，已保留原来的动态。');}
    finally{if(task.current===control){task.current=null;if(alive.current)setAction(null);}}
  }
  const shown=filterMatchMoments(rows,filter).filter(r=>r.author==='user'||byId.has(r.profileId));
  const publish=async(signal:AbortSignal)=>{
    if(signal.aborted)return;
    const row=createUserMatchMoment(post,mood,mentions.filter(id=>byId.has(id)));
    const next=await updateMatchMoments(old=>signal.aborted?old:[row,...old]);
    if(!next.some(m=>m.id===row.id))return;
    signalMatchQuest('moment');
    if(alive.current){setRows(next);setPost('');setMentions([]);setFilter('all');setNotice('动态已发布。');}
    if(signal.aborted)return;
    const reactions=await generateUserMomentReactions(row,profiles,config,signal);
    if(!signal.aborted&&reactions.length){
      const updated=await applyUserMomentReactions(row.id,reactions,signal);
      if(alive.current&&!signal.aborted){setRows(updated);setNotice('动态已发布，角色已来串门。');}
    }
  };
  return <MatchModal label="心动动态" theme={theme} className="match-library" onClose={onClose}><div className="match-round2-panel" data-allow-scroll="true">
    <header className="match-library-head"><h2>心动动态</h2><button type="button" onClick={onClose}>关闭</button></header>
    <div className="match-discovery-actions"><button type="button" disabled={!ready||busy||!profiles.length} onClick={()=>void run(async signal=>{
      const load=pickMatchMomentRoster(profiles,rows);
      const fresh=await generateMatchMoments(load,config,signal);
      if(!signal.aborted){const next=await updateMatchMoments(old=>[...fresh,...old]);if(alive.current)setRows(next);}
    },'refresh')}>{action==='refresh'?'正在刷动态…':'刷新动态'}</button></div>
    <details className="match-moment-compose" open={publishOpen} onToggle={e=>setPublishOpen(e.currentTarget.open)}>
      <summary>✍️ 发一条动态</summary>
      <form onSubmit={e=>{e.preventDefault();void run(publish,'publish');}}>
        <label className="match-field">动态正文（{Array.from(post).length}/240）<textarea value={post} onChange={e=>setPost(Array.from(e.target.value).slice(0,240).join(''))} disabled={busy} rows={3}/></label>
        <label className="match-field">心情<select value={mood} onChange={e=>setMood(e.target.value)} disabled={busy}>{MATCH_MOMENT_MOODS.map(m=><option key={m}>{m}</option>)}</select></label>
        {!!profiles.length&&<label className="match-field">@ 提醒来看（最多 2 位）
          <select value="" disabled={busy||mentions.length>=2} onChange={e=>{const id=e.target.value;if(byId.has(id))setMentions(old=>old.includes(id)?old:[...old,id].slice(0,2));}}>
            <option value="">选择角色</option>{profiles.filter(p=>!mentions.includes(p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>}
        <div className="match-discovery-actions">{mentions.map(id=><button key={id} type="button" disabled={busy} onClick={()=>setMentions(old=>old.filter(x=>x!==id))}>@{byId.get(id)?.name} ×</button>)}
          <button type="submit" className="match-btn-primary" disabled={!ready||busy||!post.trim()}>{action==='publish'?'发布 / 等待角色来访…':'发布动态'}</button>
          {action==='publish'&&<button type="button" onClick={()=>{task.current?.abort();setNotice('已停止后续操作；已保存的动态会保留。');}}>停止等待</button>}
        </div>
      </form>
    </details>
    <nav className="match-discovery-actions" aria-label="动态筛选">
      {([['all','全部'],['mine','我发的'],['liked','已点赞']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}
      <label>按角色 <select value={typeof filter==='object'?filter.profileId:''} onChange={e=>setFilter(e.target.value?{profileId:e.target.value}:'all')}>
        <option value="">不限</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
    </nav>
    {notice && <p role="status">{notice}</p>}
    {!shown.length&&<p>{filter==='all'?'还没有动态，可以先发一条。':'没有符合筛选的动态。'}</p>}
    {shown.map(m=>{
      if(m.author==='user'){
        const liked=(m.likedByIds??[]).map(id=>byId.get(id)).filter((p):p is MatchProfile=>!!p);
        return <article key={m.id} className="match-round2-feature match-moment">
          <div className="match-moment-author"><strong>你</strong><small>{m.mood} · {formatMatchMomentDate(m.at)}</small></div>
          <p>{m.text}</p>
          {!!liked.length&&<p>❤️ {liked.slice(0,2).map(p=>p.name).join('、')}{liked.length>2?' 等':''} {liked.length} 人赞了</p>}
          {m.comments.map(entry=>{
            const author=byId.get(entry.authorId??'');if(!author)return null;
            const editing=visitorReply?.momentId===m.id&&visitorReply.authorId===author.id;
            return <div key={author.id} className="match-moment-comment">
              <button type="button" className="match-member-chip" disabled={busy} onClick={()=>onChat(author,'你在我的动态「'+m.text+'」下面留言了：'+entry.text)}><MatchAvatar profile={author} size="sm"/>{author.name}</button>
              <p>{entry.text}</p>{entry.userReply&&<p>你：{entry.userReply}</p>}
              <button type="button" disabled={busy} onClick={()=>setVisitorReply(editing?null:{momentId:m.id,authorId:author.id,text:entry.userReply??''})}>{editing?'取消':entry.userReply?'修改回复':'回一句'}</button>
              {editing&&visitorReply&&<form onSubmit={e=>{e.preventDefault();const value=visitorReply.text.trim();if(!value)return;void run(async()=>{
                const next=await replyToUserMoment(m.id,author.id,value);if(alive.current){setRows(next);setVisitorReply(null);}
              },'comment');}}>
                <label className="match-field">你的回复<input maxLength={160} value={visitorReply.text} onChange={e=>setVisitorReply({...visitorReply,text:e.target.value})}/></label>
                <button type="submit" disabled={busy||!visitorReply.text.trim()}>保存回复</button>
              </form>}
            </div>;
          })}
          <button type="button" disabled={busy} onClick={()=>{if(window.confirm('删除这条动态？'))void run(async()=>{const next=await deleteMatchMoment(m.id);if(alive.current)setRows(next);});}}>删除动态</button>
        </article>;
      }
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
