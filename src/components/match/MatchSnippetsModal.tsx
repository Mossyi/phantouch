import React,{useEffect,useRef,useState} from 'react';
import {DEFAULT_MATCH_SNIPPETS,loadMatchTemplates,updateMatchTemplates,type MatchSnippet} from '../../core/match/matchTemplates';
import {MatchModal} from './MatchModal';
export function MatchSnippetsModal({theme,onClose,onPick}:{theme:'light'|'dark';onClose():void;onPick(text:string):void}){
 const [rows,setRows]=useState<MatchSnippet[]>([]),[text,setText]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const lock=useRef(false);
 useEffect(()=>{let alive=true;void loadMatchTemplates().then(data=>{if(alive)setRows(data.snippets)},()=>{if(alive)setNotice('无法读取自定义短语。')});return()=>{alive=false};},[]);
 const run=async(fn:()=>ReturnType<typeof updateMatchTemplates>)=>{
  if(lock.current)return;lock.current=true;setBusy(true);setNotice('');
  try{setRows((await fn()).snippets);}
  catch(e){setNotice(e instanceof Error?e.message:'无法写入短语。');}
  finally{lock.current=false;setBusy(false);}
 };
 return <MatchModal label="快捷短语" theme={theme} className="match-library" onClose={onClose}><div className="match-round2-panel" data-allow-scroll="true">
 <header className="match-library-head"><h2>⚡ 快捷短语</h2><button type="button" onClick={onClose}>关闭</button></header>
 <div className="match-discovery-actions">{DEFAULT_MATCH_SNIPPETS.map(s=><button type="button" key={s} onClick={()=>onPick(s)}>{s}</button>)}</div>
 <h3>自定义 {rows.length} / 15</h3>
 {rows.map(s=><div className="match-template-row" key={s.id}><button type="button" onClick={()=>onPick(s.text)}>{s.text}</button><button type="button" aria-label={'删除 '+s.text} disabled={busy} onClick={()=>void run(()=>updateMatchTemplates({kind:'removeSnippet',id:s.id}))}>删除</button></div>)}
 <label className="match-field">新增短语<input maxLength={120} value={text} onChange={e=>setText(e.target.value)}/></label>
 <button type="button" className="match-btn-ghost" disabled={!text.trim()||busy} onClick={()=>void run(async()=>{const data=await updateMatchTemplates({kind:'snippet',value:{text}});setText('');return data;})}>添加</button>
 {notice&&<p role="status">{notice}</p>}</div></MatchModal>;
}
