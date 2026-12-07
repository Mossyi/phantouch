import React,{useEffect,useRef,useState} from 'react';
import {formatMatchCallDuration,matchKnownLocalDays,getMatchInteractionStats,MATCH_AMBIENT_SOUNDS,MATCH_BUBBLE_THEMES,MATCH_MILESTONE_NAMES,type MatchRoom,type MatchRoomSettings,type MatchGlobalSettings} from '../../core/match/matchRooms';
import {TAVERN_REPLY_LENGTH_META} from '../../core/tavern/tavernReplyLength';
import {MATCH_ROOM_TAGS,normalizeMatchRoomTag} from "../../core/match/matchSocial";
import type {MatchProfile} from "../../core/match/matchProfiles";
import {MatchBranchesPanel,type MatchBranchAction} from './MatchBranchesPanel';

const labels={rain:'细雨',sea:'海浪',cafe:'咖啡馆',fireplace:'壁炉',night_forest:'夏夜虫鸣',heartbeat:'心跳'} as const;
export interface MatchAmbientControls {playing:boolean;error:string;play(sound?:MatchRoomSettings['ambientSound'],gain?:number):Promise<void>;stop():void;setVolume(value:number):void}
export function MatchRoomExtras({profile,room,globalSettings,update,updateGlobal,ambient,onBranch,branchBusy}:{
  profile:MatchProfile;room:MatchRoom;globalSettings:MatchGlobalSettings;update(patch:Partial<MatchRoomSettings>):void;updateGlobal(patch:Partial<MatchGlobalSettings>):void;
  ambient:MatchAmbientControls;onBranch(action:MatchBranchAction):Promise<void>;branchBusy:boolean;
}) {
  const [bondBusy,setBondBusy]=useState(false),[bondNotice,setBondNotice]=useState("");
  const [volume,setVolume]=useState(room.settings?.ambientVolume??.25);
  const timer=useRef<number|undefined>(undefined),pending=useRef<number|undefined>(undefined);
  const flush=()=>{window.clearTimeout(timer.current);const value=pending.current;pending.current=undefined;if(value!==undefined)update({ambientVolume:value});};
  useEffect(()=>{setVolume(room.settings?.ambientVolume??.25);return flush;},[room.profileId]);
  const stats=getMatchInteractionStats(room);
  const sound=room.settings?.ambientSound;
  return <>
    <section className="match-round2-feature"><h3>房间氛围</h3>
      <label className="match-field">专属备注名<input defaultValue={room.settings?.remarkName??""} maxLength={20} onBlur={e=>update({remarkName:e.target.value})} placeholder={profile.name}/></label>
      <label className="match-field">房间标签<select value={room.settings?.tag??""} onChange={e=>update({tag:normalizeMatchRoomTag(e.target.value)})}><option value="">不设标签</option>{Object.entries(MATCH_ROOM_TAGS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label className="match-field">氛围白噪音<select value={sound??''} onChange={e=>{
        const choice=MATCH_AMBIENT_SOUNDS.find(item=>item===e.target.value);update({ambientSound:choice});if(choice)void ambient.play(choice);else ambient.stop();
      }}><option value="">关闭</option>{MATCH_AMBIENT_SOUNDS.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>
      {sound&&<button type="button" className="match-btn-ghost" onClick={()=>ambient.playing?ambient.stop():void ambient.play()}>{ambient.playing?'暂停氛围音':'播放氛围音'}</button>}
      <label className="match-field">氛围音量 {Math.round(volume*100)}%<input type="range" min={0} max={1} step={.01} value={volume} onChange={e=>{const value=e.target.valueAsNumber;setVolume(value);ambient.setVolume(value);pending.current=value;window.clearTimeout(timer.current);timer.current=window.setTimeout(flush,200);}} onPointerUp={flush} onBlur={flush}/></label>
      {ambient.error&&<p role="status">{ambient.error}</p>}
      <label className="match-field">气泡配色<select value={room.settings?.bubbleTheme??'default'} onChange={e=>{const theme=MATCH_BUBBLE_THEMES.find(t=>t===e.target.value);if(theme)update({bubbleTheme:theme});}}>{MATCH_BUBBLE_THEMES.map((key,i)=><option key={key} value={key}>{['默认','玫瑰','午夜','焦糖','薄雾'][i]}</option>)}</select></label>
      <label className="match-field">本房间回复篇幅<select value={room.settings?.replyLength??'inherit'} onChange={e=>{const mode=Object.values(TAVERN_REPLY_LENGTH_META).find(m=>m.id===e.target.value);update({replyLength:mode?.id});}}><option value="inherit">跟随全局</option>{Object.values(TAVERN_REPLY_LENGTH_META).map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
      <label className="match-field">全局默认篇幅<select value={globalSettings.replyLength??'off'} onChange={e=>{const mode=Object.values(TAVERN_REPLY_LENGTH_META).find(m=>m.id===e.target.value);if(mode)updateGlobal({replyLength:mode.id});}}>{Object.values(TAVERN_REPLY_LENGTH_META).map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
    </section>
    <section className="match-milestones"><h3>互动档案 · 本设备保留的对话</h3><p>相识第 {matchKnownLocalDays(room.milestones?.find(m=>m.kind==="first")?.at??room.messages[0]?.timestamp)} 天</p><p>消息 {stats.messages} 条 · 你 {stats.userChars} 字 / TA {stats.aiChars} 字</p><p>连麦 {stats.callCount} 次 · 累计 {formatMatchCallDuration(stats.callTotalSec)}{stats.favoriteReaction ? ' · 常用回应 '+stats.favoriteReaction : ''}</p>
      <button type="button" className="match-btn-ghost" disabled={bondBusy} onClick={async()=>{setBondBusy(true);setBondNotice("");try{const {exportMatchBondCard}=await import("./matchExports");await exportMatchBondCard(profile,room,globalSettings.userCallName);setBondNotice("羁绊纪念卡已生成。");}catch{setBondNotice("生成纪念卡失败。");}finally{setBondBusy(false);}}}>生成羁绊纪念卡 PNG</button>{bondNotice&&<p role="status">{bondNotice}</p>}
      {!!room.milestones?.length&&<ol>{room.milestones.map(m=><li key={m.kind}>{MATCH_MILESTONE_NAMES[m.kind]} <time>{new Date(m.at).toLocaleDateString('zh-CN')}</time></li>)}</ol>}
    </section>
    <MatchBranchesPanel profileId={room.profileId} busy={branchBusy} onAction={onBranch}/>
  </>;
}
