import React from 'react';
import type {MatchGlobalSettings as Settings} from '../../core/match/matchRooms';
import {MATCH_HISTORY_LIMITS} from '../../core/match/matchRooms';
import type {TavernConnectionProfile} from '../../core/tavern/tavernConnectionProfiles';
import {TAVERN_REPLY_LENGTH_META} from '../../core/tavern/tavernReplyLength';
import {MatchModal} from './MatchModal';
export function MatchGlobalSettings({settings,profiles,onSave,onClose}:{settings:Settings;profiles:readonly TavernConnectionProfile[];onSave(value:Partial<Settings>):void;onClose():void}){
 const [values,setValues]=React.useState(settings);
 const update=(value:Partial<Settings>)=>setValues(prev=>({...prev,...value}));
 return <MatchModal theme={values.theme} label="全局匹配设置" className="match-library" onClose={onClose}><form className="match-round2-panel" data-allow-scroll="true" onSubmit={e=>{e.preventDefault();onSave(values);onClose();}}>
 <header className="match-library-head"><h2>全局匹配设置</h2><button type="button" onClick={onClose}>关闭</button></header>
 <label className="match-field">模型通道<select value={values.connectionProfileId} onChange={e=>update({connectionProfileId:e.target.value})}><option value="">系统默认</option><option value="tavern">酒馆当前模型</option>{values.connectionProfileId&&values.connectionProfileId!=='tavern'&&!profiles.some(p=>p.id===values.connectionProfileId)&&<option value={values.connectionProfileId}>原方案已失效</option>}{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label className="match-field">全局破甲策略<select value={values.jailbreakMode} onChange={e=>update({jailbreakMode:e.target.value==='on'?'on':e.target.value==='off'?'off':'sync'})}><option value="sync">跟随酒馆预设</option><option value="on">开启</option><option value="off">关闭</option></select></label>
 <label className="match-field">希望怎么称呼你<input value={values.userCallName} maxLength={40} onChange={e=>update({userCallName:e.target.value})}/></label>
 <label className="match-field">自我介绍<textarea value={values.userProfile} maxLength={600} onChange={e=>update({userProfile:e.target.value})}/></label>
 {([['useTavernPersona','同步酒馆 Persona'],['splitMultiBubbles','多气泡拆分'],['autoPlayVoice','自动朗读']] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={Boolean(values[key])} onChange={e=>update({[key]:e.target.checked})}/> {label}</label>)}
 <label className="match-field">字号<select value={values.fontSize} onChange={e=>update({fontSize:e.target.value==='small'?'small':e.target.value==='large'?'large':'normal'})}><option value="small">小</option><option value="normal">标准</option><option value="large">大</option></select></label>
 <label className="match-field">回复篇幅<select value={values.replyLength??'off'} onChange={e=>update({replyLength:Object.values(TAVERN_REPLY_LENGTH_META).find(m=>m.id===e.target.value)?.id})}>{Object.values(TAVERN_REPLY_LENGTH_META).map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
 <label className="match-field">历史上下文<select value={values.historyMessages} onChange={e=>update({historyMessages:MATCH_HISTORY_LIMITS.find(n=>n===Number(e.target.value))??24})}>{MATCH_HISTORY_LIMITS.map(n=><option key={n}>{n}</option>)}</select></label>
 <label className="match-field">主题<select value={values.theme} onChange={e=>update({theme:e.target.value==='dark'?'dark':'light'})}><option value="light">日间</option><option value="dark">护眼夜间</option></select></label>
 <button className="match-primary" type="submit">保存设置</button>
 </form></MatchModal>;
}
