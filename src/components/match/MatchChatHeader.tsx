import React from 'react';
import {ArrowLeft,Heart,Phone,ShieldOff,SlidersHorizontal,Zap} from 'lucide-react';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {MATCH_MOODS,normalizeMatchMood,type MatchMood} from '../../core/match/matchSocial';
import {getMatchAffinityStage} from '../../core/match/matchRooms';
import {MatchAvatar} from './MatchAvatar';
export function MatchChatHeader({profile,remarkName,mood,moodOverride,onMood,affinity,hardware,jb,favorite,favoritesReady,callDisabled,onBack,onDetails,onPreset,onFavorite,onCall}:{
 profile:MatchProfile;remarkName?:string;mood:MatchMood;moodOverride?:MatchMood;onMood(value:MatchMood|undefined):void;affinity?:number;hardware:boolean;jb:{enabled:boolean;presetName?:string};favorite:boolean;favoritesReady:boolean;callDisabled:boolean;
 onBack():void;onDetails():void;onPreset():void;onFavorite():void;onCall():void;
}){
 return <header className="match-chat-head">
  <button type="button" className="match-icon" aria-label="返回匹配" onClick={onBack}><ArrowLeft size={21}/></button>
  <button type="button" className="match-chat-identity-btn" aria-label={'查看 '+profile.name+' 资料与设定'} onClick={onDetails}>
    <MatchAvatar profile={profile}/><div className="match-chat-identity"><strong>{remarkName||profile.name}<span>AI</span>{profile.presentation&&<span>{profile.presentation}</span>}{hardware&&<span className="match-badge-hw"><Zap size={9}/>联动</span>}</strong>
    <small>{remarkName?profile.name+" · ":""}{profile.scene}</small><span className="match-affinity-chip">{getMatchAffinityStage(affinity).label}</span></div>
  </button>
  <select className="match-mood-pill" aria-label="聊天情绪，选择或重置" value={moodOverride??""} onChange={e=>onMood(normalizeMatchMood(e.target.value))}><option value="" label={"自动 · "+mood}>{MATCH_MOODS[mood]} {mood}</option>{Object.entries(MATCH_MOODS).map(([label,emoji])=><option key={label} value={label}>{emoji} {label}</option>)}</select>
  <button type="button" className={'match-icon match-jb-btn'+(jb.enabled?' is-active':'')} aria-label={jb.enabled?'破甲已生效：'+jb.presetName:'破甲预设设置'} onClick={onPreset}><ShieldOff size={17}/></button>
  <button type="button" className="match-icon" aria-label="收藏角色" aria-pressed={favorite} disabled={!favoritesReady} onClick={onFavorite}><Heart size={17} fill={favorite?'currentColor':'none'}/></button>
  <button type="button" className="match-icon" aria-label="角色档案与聊天设定" onClick={onDetails}><SlidersHorizontal size={17}/></button>
  <button type="button" className="match-icon" aria-label="语音连麦" disabled={callDisabled} onClick={onCall}><Phone size={17}/></button>
 </header>;
}
