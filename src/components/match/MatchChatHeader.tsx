import {getMatchDateScript,type MatchDateState} from '../../core/match/matchDates';
import React,{lazy,Suspense,useMemo,useState} from 'react';
import {getMatchQuickChapters} from '../../core/match/matchNavigation';
import type {MatchMessage} from '../../core/match/matchRooms';
import {ArrowLeft,Heart,Phone,ShieldOff,SlidersHorizontal,Zap} from 'lucide-react';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {MATCH_MOODS,normalizeMatchMood,type MatchMood} from '../../core/match/matchSocial';
import {getMatchAffinityStage} from '../../core/match/matchRooms';
import {MatchAvatar} from './MatchAvatar';
const MatchQuickChapters=lazy(()=>import('./MatchQuickChapters').then(m=>({default:m.MatchQuickChapters})));
export function MatchChatHeader({profile,remarkName,mood,moodOverride,onMood,affinity,hardware,jb,favorite,favoritesReady,callDisabled,onBack,onDetails,onPreset,onFavorite,onCall,cleanView,onCleanExit,queuePlaying,queueIndex,queueTotal,onSpeechPrev,onSpeechNext,onSpeechStop,activeDate,onDateResume,chapterMessages,onChapter}:{
 profile:MatchProfile;remarkName?:string;mood:MatchMood;moodOverride?:MatchMood;onMood(value:MatchMood|undefined):void;affinity?:number;hardware:boolean;jb:{enabled:boolean;presetName?:string};favorite:boolean;favoritesReady:boolean;callDisabled:boolean;
 cleanView:boolean;onCleanExit():void;queuePlaying:boolean;queueIndex:number;queueTotal:number;onSpeechPrev():void;activeDate?:MatchDateState;onDateResume():void;onSpeechNext():void;onSpeechStop():void;
 chapterMessages:readonly MatchMessage[];onChapter(id:string):void;
 onBack():void;onDetails():void;onPreset():void;onFavorite():void;onCall():void;
}){
 const [chaptersOpen,setChaptersOpen]=useState(false);
 const chapters=useMemo(()=>getMatchQuickChapters(chapterMessages),[chapterMessages]);
 const chaptersVisible=chaptersOpen&&!cleanView;
 const script=getMatchDateScript(activeDate?.scriptId);
 return <>{cleanView&&<div className="match-clean-bar"><button type="button" className="match-btn-ghost" onClick={onBack}>← 返回</button><button type="button" className="match-btn-ghost" onClick={onCleanExit}>退出纯净模式</button></div>}
        {queuePlaying&&<div className="match-speech-bar" role="region" aria-label="正在连播">正在连播 {queueIndex} / {queueTotal} <button type="button" disabled={queueIndex<=1} onClick={onSpeechPrev}>上一条</button><button type="button" disabled={queueIndex>=queueTotal} onClick={onSpeechNext}>下一条</button><button type="button" onClick={onSpeechStop}>停止</button></div>}{!cleanView&&<header className="match-chat-head">
  <button type="button" className="match-icon" aria-label="返回匹配" onClick={onBack}><ArrowLeft size={21}/></button>
  <button type="button" className="match-chat-identity-btn" aria-label={'查看 '+profile.name+' 资料与设定'} onClick={onDetails}>
    <MatchAvatar profile={profile}/><div className="match-chat-identity"><strong>{remarkName||profile.name}<span>AI</span>{profile.presentation&&<span>{profile.presentation}</span>}{hardware&&<span className="match-badge-hw"><Zap size={9}/>联动</span>}</strong>
    <small>{remarkName?profile.name+" · ":""}{profile.scene}</small><span className="match-affinity-chip">{getMatchAffinityStage(affinity).label}</span></div>
  </button>
  <select className="match-mood-pill" aria-label="聊天情绪，选择或重置" value={moodOverride??""} onChange={e=>onMood(normalizeMatchMood(e.target.value))}><option value="">{MATCH_MOODS[mood]} {mood}</option>{Object.entries(MATCH_MOODS).map(([label,emoji])=><option key={label} value={label}>{emoji} {label}</option>)}</select>
  <button type="button" className={'match-icon match-jb-btn'+(jb.enabled?' is-active':'')} aria-label={jb.enabled?'破甲已生效：'+jb.presetName:'破甲预设设置'} onClick={onPreset}><ShieldOff size={17}/></button>
  <button type="button" className="match-icon" aria-label="收藏角色" aria-pressed={favorite} disabled={!favoritesReady} onClick={onFavorite}><Heart size={17} fill={favorite?'currentColor':'none'}/></button>
  <button type="button" className="match-icon" aria-label="角色档案与聊天设定" onClick={onDetails}><SlidersHorizontal size={17}/></button>
  <button type="button" className="match-icon" aria-label="语音连麦" disabled={callDisabled} onClick={onCall}><Phone size={17}/></button>
 </header>}{!cleanView&&chapters.length>0&&<section className="match-quick-chapters"><button type="button" className="match-btn-ghost" aria-expanded={chaptersVisible} onClick={()=>setChaptersOpen(v=>!v)}>📑 章节 ({chapters.length}) ▾</button>{chaptersVisible&&<Suspense fallback={null}><MatchQuickChapters chapters={chapters} onLocate={id=>{onChapter(id);setChaptersOpen(false);}}/></Suspense>}</section>}{!cleanView&&script&&activeDate&&<div className="match-date-progress" role="region" aria-label="约会进度"><span>💕 约会进行中 · {script.title}（第 {activeDate.act}/3 幕）</span><button type="button" onClick={onDateResume}>继续推进</button></div>}</>;
}
