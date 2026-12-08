import React,{useLayoutEffect,useRef,useState} from 'react';
import {MATCH_SECRET_LEVELS,canUnlockMatchSecret,type MatchSecretEntry,type MatchSecretLevel} from '../../core/match/matchSecrets';
import type {MatchRoom} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {LLMConfig} from '../../types';

export function MatchSecretsSection({profile,room,config,onSecret}:{profile:MatchProfile;room:MatchRoom;config:LLMConfig;onSecret(entry:MatchSecretEntry,signal:AbortSignal,original:MatchRoom):Promise<void>}){
 const task=useRef<AbortController|null>(null),[busy,setBusy]=useState<MatchSecretLevel|null>(null),[notice,setNotice]=useState('');
 useLayoutEffect(()=>{setBusy(null);setNotice('');return()=>{task.current?.abort();task.current=null;};},[profile.id]);
 const unlock=async(level:MatchSecretLevel)=>{
  if(task.current||!canUnlockMatchSecret(room,level))return;
  const c=new AbortController();task.current=c;setBusy(level);setNotice('');
  try{const {generateMatchSecret}=await import("../../core/match/matchAuxiliary");const entry=await generateMatchSecret(profile,room,level,config,c.signal);if(!c.signal.aborted)await onSecret(entry,c.signal,room);}
  catch(e){if(!c.signal.aborted)setNotice(e instanceof Error?e.message:'未能解锁秘密。');}
  finally{if(task.current===c){task.current=null;if(!c.signal.aborted)setBusy(null);}}
 };
 return <section className="match-round2-feature"><h3>TA 的秘密档案</h3><p>当前好感 {room.affinity??10} · 达到门槛后可解锁</p>{MATCH_SECRET_LEVELS.map(({threshold,label})=>{
  const entry=room.secrets?.find(x=>x.threshold===threshold);
  return <article key={threshold}><strong>{entry?"🔓":"🔒"} {label} · {threshold}</strong>
  {entry?<p>{entry.text}</p>:<><progress aria-label={label} max={threshold} value={Math.min(threshold,room.affinity??10)}/><button type="button" className="match-btn-ghost" disabled={busy!==null||!canUnlockMatchSecret(room,threshold)} onClick={()=>void unlock(threshold)}>{busy===threshold?'解锁中…':canUnlockMatchSecret(room,threshold)?'解锁这条秘密':'尚未解锁'}</button></>}</article>;
 })}{notice&&<p role="status">{notice}</p>}</section>;
}
