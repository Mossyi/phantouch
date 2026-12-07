import React,{useState} from 'react';
import {MATCH_DRAW_PRESETS,MATCH_FATE_NAMES,rollMatchFate,type MatchFate} from '../../core/match/matchSocial';
export function MatchFatePanel({onSend}:{onSend(value:MatchFate):void}){
 const [kind,setKind]=useState<MatchFate['kind']>('coin'),[prompt,setPrompt]=useState(''),[options,setOptions]=useState(''),[result,setResult]=useState<MatchFate>(),[notice,setNotice]=useState('');
 return <section className="match-fate-panel">
  <div className="match-discovery-actions">{Object.entries(MATCH_FATE_NAMES).map(([id,label])=><button key={id} type="button" aria-pressed={kind===id} onClick={()=>{setKind(id as MatchFate['kind']);if(id==='draw'&&!options.trim())setOptions(MATCH_DRAW_PRESETS[0].options.join('\n'));setResult(undefined);setPrompt('');setNotice('');}}>{label}</button>)}</div>
  {kind==='draw'&&<><div className="match-discovery-actions">{MATCH_DRAW_PRESETS.map(set=><button type="button" key={set.name} onClick={()=>{setOptions(set.options.join('\n'));setResult(undefined);}}>{set.name}</button>)}</div><label className="match-field">每行一个选项（2–6 个）<textarea maxLength={490} value={options} onChange={e=>{setOptions(e.target.value);setResult(undefined);}}/></label></>}
  <label className="match-field">{kind==='coin'?'赌注（可选）':'规则（可选）'}<input maxLength={160} value={prompt} onChange={e=>{setPrompt(e.target.value);setResult(undefined);}}/></label>
  <button type="button" className="match-btn-ghost" onClick={()=>{try{setResult(rollMatchFate(kind,prompt,options.split('\n')));setNotice('');}catch(e){setNotice(e instanceof Error?e.message:'无法抽取结果。');}}}>{kind==='coin'?'抛一次':kind==='dice'?'掷一次':'抽一签'}</button>
  {notice&&<p role="status">{notice}</p>}
  {result&&<div className="match-fate-result" role="status"><small>{MATCH_FATE_NAMES[result.kind]}</small><strong>{result.result}</strong>{result.prompt&&<p>{result.prompt}</p>}</div>}
  <button type="button" className="match-primary" disabled={!result} onClick={()=>result&&onSend(result)}>把结果发进聊天</button>
 </section>;
}
