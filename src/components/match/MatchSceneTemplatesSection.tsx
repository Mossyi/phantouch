import React,{useEffect,useRef,useState} from 'react';
import {loadMatchTemplates,updateMatchTemplates,type MatchSceneTemplate} from '../../core/match/matchTemplates';
export function MatchSceneTemplatesSection({scene,opening,onApply}:{scene:string;opening:string;onApply(template:MatchSceneTemplate):void}){
 const [rows,setRows]=useState<MatchSceneTemplate[]>([]),[name,setName]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const lock=useRef(false);
 useEffect(()=>{let current=true;void loadMatchTemplates().then(data=>{if(current)setRows(data.scenes)},()=>{if(current)setNotice('无法读取我的模板。')});return()=>{current=false};},[]);
 const run=async(fn:()=>ReturnType<typeof updateMatchTemplates>)=>{
  if(lock.current)return;lock.current=true;setBusy(true);setNotice('');
  try{const data=await fn();setRows(data.scenes);}
  catch(e){setNotice(e instanceof Error?e.message:'无法写入模板库。');}
  finally{lock.current=false;setBusy(false);}
 };
 return <section className="match-round2-feature"><h3>我的情景模板 · {rows.length}/20</h3>
 <p>在下方填写自定义情景，再保存为自己的模板。</p>
 <div className="match-discovery-actions">{rows.map(row=><div className="match-template-row" key={row.id}><button type="button" title={row.scene} onClick={()=>{onApply(row);setNotice('已套用模板：'+row.name);}}>{row.name}<small>{Array.from(row.scene).slice(0,28).join('')}{Array.from(row.scene).length>28?'…':''}</small></button><button type="button" disabled={busy} aria-label={'删除 '+row.name} onClick={()=>void run(()=>updateMatchTemplates({kind:'removeScene',id:row.id}))}>删除</button></div>)}</div>
 <label className="match-field">模板名称<input value={name} maxLength={40} onChange={e=>setName(e.target.value)}/></label>
 <button type="button" className="match-btn-ghost" disabled={busy||!scene.trim()||!name.trim()} onClick={()=>void run(async()=>{const data=await updateMatchTemplates({kind:'scene',value:{name,scene,opening}});setName('');return data;})}>收藏为我的模板</button>
 {notice&&<p role="status">{notice}</p>}</section>;
}
