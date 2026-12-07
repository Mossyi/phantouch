import React,{useState} from 'react';
import {MATCH_GIFTS,type MatchGiftId,type MatchGift} from '../../core/match/matchSocial';
import {MatchModal} from './MatchModal';
export function MatchGiftDrawer({theme,busy,onClose,onSend}:{theme:'dark'|'light';busy:boolean;onClose():void;onSend(gift:MatchGift):void}){
 const [selected,setSelected]=useState<MatchGiftId>('latte'),[note,setNote]=useState('');
 return <MatchModal theme={theme} label="送份心意" className="match-library" onClose={onClose}><div className="match-round2-panel" data-allow-scroll="true">
   <header className="match-library-head"><h2>送份心意</h2><button type="button" onClick={onClose}>关闭</button></header>
   <p>虚拟礼物，免费，不涉及付款或真实寄送。</p>
   <div className="match-gifts">{MATCH_GIFTS.map(g=><button key={g.id} type="button" className="match-btn-ghost" aria-pressed={selected===g.id} onClick={()=>setSelected(g.id)}><span>{g.emoji}</span>{g.name}</button>)}</div>
   <label className="match-field">赠言（可不填）<input value={note} maxLength={120} onChange={e=>setNote(e.target.value)}/></label>
   <button type="button" className="match-primary" disabled={busy} onClick={()=>onSend({id:selected,note})}>确认送出</button>
 </div></MatchModal>;
}
