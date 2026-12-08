import React,{useEffect,useRef,useState} from 'react';
import {loadMatchBranches,type MatchBranch} from '../../core/match/matchBranches';

import type {MatchBranchAction} from '../../core/match/matchBranchActions';
export type {MatchBranchAction};
export function MatchBranchesPanel({profileId,busy,onAction}:{profileId:string;busy:boolean;onAction(action:MatchBranchAction):Promise<void>}){
  const [rows,setRows]=useState<MatchBranch[]>([]);
  const [draft,setDraft]=useState('');
  const [notice,setNotice]=useState('');
  const [ready,setReady]=useState(false);
  const [waiting,setWaiting]=useState(false);
  const [rename,setRename]=useState<string|null>(null);
  const [remove,setRemove]=useState<string|null>(null);
  const alive=useRef(false),lock=useRef(false),prevBusy=useRef(busy);
  useEffect(()=>{alive.current=true;void loadMatchBranches(profileId).then(r=>{if(alive.current){setRows(r);setReady(true);}}).catch(()=>{if(alive.current)setNotice('分支读取失败。');});return()=>{alive.current=false;};},[profileId]);
  useEffect(()=>{
    const wasBusy=prevBusy.current;prevBusy.current=busy;
    if(wasBusy&&!busy&&!lock.current){void loadMatchBranches(profileId).then(r=>{if(alive.current)setRows(r);}).catch(()=>{});}
  },[busy,profileId]);
  async function run(action:MatchBranchAction){
    if(!ready||lock.current||busy)return;
    lock.current=true;setWaiting(true);setNotice('');
    try{await onAction(action);const next=await loadMatchBranches(profileId);if(alive.current){setRows(next);setDraft('');setRename(null);setRemove(null);}}
    catch(e){if(alive.current)setNotice(e instanceof Error?e.message:'无法完成分支操作。');}
    finally{lock.current=false;if(alive.current)setWaiting(false);}
  }
  const disabled=busy||waiting||!ready;
  return <section className="match-milestones match-branches"><h3>如果当时… · 平行分支 {rows.length}/5</h3>
    <form className="match-discovery-actions" onSubmit={e=>{e.preventDefault();void run(rename?{kind:'rename',id:rename,title:draft}:{kind:'save',title:draft});}}>
      <label className="match-field">{rename?'新名称':'快照名称'}<input value={draft} maxLength={40} onChange={e=>setDraft(e.target.value)} placeholder="另一个可能"/></label>
      <button type="submit" disabled={disabled||(!rename&&rows.length>=5)}>{rename?'保存名称':'保存当前主线'}</button>{rename&&<button type="button" onClick={()=>{setRename(null);setDraft('');}}>取消</button>}
    </form>
    <ul>{rows.map(row=><li key={row.id}><strong>{row.title}</strong> · {row.room.messages.length} 条 <time>{new Date(row.at).toLocaleDateString('zh-CN')}</time>
      <div className="match-discovery-actions">
        <button type="button" disabled={disabled} onClick={()=>void run({kind:'switch',id:row.id})}>切换到此线</button>
        <button type="button" disabled={disabled} onClick={()=>{setRename(row.id);setDraft(row.title);}}>重命名</button>
        <button type="button" disabled={disabled} onClick={()=>remove===row.id?void run({kind:'delete',id:row.id}):setRemove(row.id)}>{remove===row.id?'确认删除':'删除'}</button>
      </div></li>)}</ul>
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
