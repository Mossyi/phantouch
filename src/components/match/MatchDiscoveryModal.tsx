import React, {useEffect, useRef, useState} from 'react';
import type { LLMConfig } from '../../types';
import { MATCH_STYLES, type MatchProfile } from '../../core/match/matchProfiles';
import { changeMatchCustomProfile,MATCH_CUSTOM_COLORS,newMatchCustomId, MATCH_IMAGE_ACCEPT, MAX_MATCH_CUSTOM_PROFILES, normalizeMatchCustomProfile, prepareMatchImage, removeMatchImage, saveMatchImage, type MatchGlobalSettings } from '../../core/match/matchRooms';
import { MatchAvatar } from './MatchAvatar';
import {exportTextFileWithResult} from '../../core/ui/exportFile';
import {mapTavernToMatch,parseMatchProfileFile,prepareMatchImportedAvatar,serializeMatchProfileFile,MATCH_PROFILE_FILE_LIMIT,matchProfileExportName} from '../../core/match/matchProfileTransfer';
import { MatchModal } from './MatchModal';

type Theme = MatchGlobalSettings['theme'];
export function MatchPreview({profile,theme,favorite,onFavorite,onOpen,onNext,onClose,onEdit,onClone}: {
  profile:MatchProfile; theme:Theme; favorite:boolean; onFavorite():void; onOpen():void; onNext():void; onClose():void; onEdit?():void; onClone?():void;
}) {
  return <MatchModal label="匹配资料预览" theme={theme} className="match-library" onClose={onClose}>
    <div className="match-round2-panel" data-allow-scroll="true">
      <MatchAvatar profile={profile} size="lg" /><h2>{profile.name} <small>AI · {profile.age} 岁 · {profile.presentation || profile.gender} · {profile.style}</small></h2>
      <p>{profile.scene}</p><p>{profile.voice}</p><blockquote>{profile.opener}</blockquote>
      <div className="match-discovery-actions">
        <button type="button" onClick={onFavorite} aria-pressed={favorite}>{favorite ? '取消收藏' : '收藏'}</button>
        {!profile.isCustom&&onClone&&<button type="button" onClick={onClone}>✨ 基于 TA 克隆微调</button>}
        {onEdit && <button type="button" onClick={onEdit}>编辑角色</button>}
        <button type="button" onClick={onNext}>换下一个</button>
        <button type="button" onClick={onClose}>关闭</button>
      </div>
      <button type="button" className="match-primary" onClick={onOpen}>开始聊天</button>
    </div>
  </MatchModal>;
}
export function MatchCustomEditor({profiles,initial,theme,config,onSaved,onDelete,onClose}: {
  profiles:readonly MatchProfile[]; initial:MatchProfile|null; theme:Theme; config:LLMConfig;
  onSaved(list:MatchProfile[]):void; onDelete(id:string):Promise<boolean>; onClose():void;
}) {
  const blank = (): MatchProfile => ({id:newMatchCustomId(),name:'',gender:'女',age:24,style:'慢热',color:'#8b5874',avatar:['illustrated',0],scene:'',voice:'',opener:'',sampleReplies:['','']});
  const [form,setForm] = useState(() => initial ?? blank());
  const [tavernCards,setTavernCards]=useState<Awaited<ReturnType<typeof import('../../core/tavern/tavernData')['TavernStore']['getInstance']>> extends never ? never[] : {id:string;name:string;avatar?:string;description?:string;firstMessage?:string;personality?:string;scenario?:string}[] | null>(null);
  const [importedAvatar,setImportedAvatar]=useState<string|undefined>();
  const [file,setFile] = useState<File|null>(null);
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const lock = useRef(false);
  const task = useRef<AbortController|null>(null);
  useEffect(() => () => task.current?.abort(), []);
  const stopDraft=()=>{if(!task.current)return;task.current.abort();task.current=null;lock.current=false;setBusy(false);};
  const close = () => { if (task.current) stopDraft(); if (!lock.current) onClose(); };
  const change = (patch:Partial<MatchProfile>) => setForm(p => ({...p,...patch}));
  async function submit() {
    if (lock.current) return;
    const normalized = normalizeMatchCustomProfile(form);
    if (!normalized) {setNotice('请填写昵称、开场白以及 18 岁以上的有效年龄。'); return;}
    lock.current=true; setBusy(true); setNotice('');
    let newlyStored: string|undefined;
    try {
      if (file || importedAvatar) {
        const image = file ? await prepareMatchImage(file) : await prepareMatchImportedAvatar(importedAvatar);
        if(!image)throw new Error("头像无法读取");
        const id = 'match_avatar_'+form.id+'_'+Date.now().toString(36);
        if (!(await saveMatchImage(id,image))) throw new Error('头像未能保存');
        newlyStored = id;
      }
      const list = await changeMatchCustomProfile(form.id,{...normalized,avatarImageId:newlyStored ?? normalized.avatarImageId});
      newlyStored = undefined;
      onSaved(list);
      onClose();
    } catch (error) {
      if (newlyStored) await removeMatchImage(newlyStored).catch(() => {});
      setNotice(error instanceof Error ? error.message : '保存失败');
    } finally {lock.current=false;setBusy(false);}
  }
  async function draft() {
    if (lock.current) return;
    const abort = new AbortController(); task.current=abort;
    lock.current=true; setBusy(true); setNotice('');
    try {
      const {draftMatchCustomProfile} = await import('../../core/match/matchGeneration');
      const result = await draftMatchCustomProfile(form,config,abort.signal);
      if (task.current===abort&&!abort.signal.aborted) change(result);
    } catch { if (!abort.signal.aborted) setNotice('生成失败，请检查当前模型配置后重试。'); }
    finally { if(task.current===abort){task.current=null;lock.current=false;setBusy(false);} }
  }
  return <MatchModal theme={theme} label="自定义匹配角色" className="match-library" onClose={close}>
    <div className="match-round2-panel" data-allow-scroll="true">
      <header className="match-library-head"><h2>捏一个匹配对象 · {profiles.length}/{MAX_MATCH_CUSTOM_PROFILES}</h2><button type="button" onClick={close} disabled={busy&&!task.current}>关闭</button></header>
      <div className="match-discovery-actions">
        <button type="button" disabled={busy} onClick={async()=>{try{const {TavernStore}=await import("../../core/tavern/tavernData");const store=TavernStore.getInstance();await store.hydrateLargeData();setTavernCards(store.getCards().map(c=>({...c,avatar:typeof c.avatar==="string"?c.avatar:undefined})));}catch{setNotice("酒馆角色库无法读取。");}}}>从酒馆角色库引入</button>
        <label className="match-file-button">导入角色 JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{const input=e.currentTarget;const f=input.files?.[0];input.value="";if(!f)return;try{if(f.size>MATCH_PROFILE_FILE_LIMIT)throw new Error("角色文件过大");if(profiles.length>=MAX_MATCH_CUSTOM_PROFILES)throw new Error("已达 30 张上限，请先删除一张");const mapped=parseMatchProfileFile(await f.text());setForm(mapped.profile);setFile(null);setConfirm(false);setImportedAvatar(mapped.avatar);setNotice("已加载角色文件，请确认后保存。");}catch(error){setNotice(error instanceof Error?error.message:"无法导入");}}}/></label>
        <button type="button" disabled={busy} onClick={async()=>{try{const raw=await serializeMatchProfileFile(form);const result=await exportTextFileWithResult(matchProfileExportName(form.name),raw);if(result!=="cancelled")setNotice(result==="shared"?"已分享角色 JSON。":"已开始下载角色 JSON。");}catch{setNotice("请先填写有效资料，再导出。");}}}>导出角色 JSON</button>
      </div>
      {tavernCards&&<label className="match-field">从酒馆选择成年 AI 角色<select disabled={busy} defaultValue="" onChange={e=>{const card=tavernCards.find(c=>c.id===e.target.value);if(!card)return;try{if(profiles.length>=MAX_MATCH_CUSTOM_PROFILES)throw new Error("已达 30 张上限，请先删除一张");const mapped=mapTavernToMatch(card);setForm(mapped.profile);setFile(null);setConfirm(false);setImportedAvatar(mapped.avatar);setTavernCards(null);setNotice("已加载酒馆角色，请核对年龄、性别与开场白后保存。");}catch(error){setNotice(error instanceof Error?error.message:"无法引入");}}}><option value="">选择一位角色</option>{tavernCards.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <label className="match-field">编辑已有角色<select disabled={busy} value={profiles.some(p=>p.id===form.id)?form.id:''} onChange={e=>{setForm(profiles.find(p=>p.id===e.target.value) ?? blank());setFile(null);setImportedAvatar(undefined);setConfirm(false);setNotice('');}}><option value="">创建新角色</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <fieldset disabled={busy}>
        <label className="match-field">昵称<input maxLength={24} value={form.name} onChange={e=>change({name:e.target.value})}/></label>
        <label className="match-field">性别 / 标签<select value={form.presentation??form.gender} onChange={e=>change(e.target.value==='伪娘'?{gender:'女',presentation:'伪娘'}:{gender:e.target.value==='男'?'男':'女',presentation:undefined})}><option>男</option><option>女</option><option>伪娘</option></select></label>
        <label className="match-field">年龄<input type="number" min={18} max={120} value={Number.isNaN(form.age)?'':form.age} onChange={e=>change({age:e.target.valueAsNumber})}/></label>
        <label className="match-field">风格<select value={form.style} onChange={e=>change({style:MATCH_STYLES.find(s=>s===e.target.value)??'慢热'})}>{MATCH_STYLES.map(s=><option key={s}>{s}</option>)}</select></label>
        {([['scene','场景',150],['voice','语气 / 人设',400],['opener','开场白',300]] as const).map(([key,label,max])=><label className="match-field" key={key}>{label}<textarea maxLength={max} value={form[key]} onChange={e=>change({[key]:e.target.value})}/></label>)}
        <details><summary>备选开场白（{form.altOpeners?.length ?? 0}/4）</summary>
          {(form.altOpeners??[]).map((line,i)=><label className="match-field" key={i}>备选 {i+1}<textarea maxLength={300} value={line}
          onChange={e=>change({altOpeners:(form.altOpeners??[]).map((item,j)=>j===i?e.target.value:item)})}/>
          <button type="button" onClick={()=>change({altOpeners:(form.altOpeners??[]).filter((_,j)=>j!==i)})}>移除备选 {i+1}</button></label>)}
          {(form.altOpeners?.length??0)<4&&<button type="button" onClick={()=>change({altOpeners:[...(form.altOpeners??[]),'']})}>添加备选开场</button>}
        </details>
        <div className="match-discovery-actions" aria-label="头像底色">{MATCH_CUSTOM_COLORS.map((color,i)=><button type="button" key={color} aria-label={"底色 "+(i+1)} aria-pressed={form.color===color} onClick={()=>change({color})}><span className="match-avatar-swatch" style={{backgroundColor:color}}/></button>)}</div>
        <label className="match-field">本地头像<input key={form.id} type="file" accept={MATCH_IMAGE_ACCEPT} onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
        <div className="match-discovery-actions"><button type="button" onClick={()=>void draft()}>✨ AI 帮写人设与开场白</button>
        <button type="button" onClick={()=>void submit()}>保存角色</button>
        {profiles.some(p=>p.id===form.id) && <button type="button" onClick={async()=>{if(!confirm){setConfirm(true);return;} if(lock.current)return; lock.current=true;setBusy(true);try{if(await onDelete(form.id))onClose();else setNotice('未能删除，保留原角色或会话。');} finally{lock.current=false;setBusy(false);}}}>{confirm?'确认删除角色和聊天':'删除角色'}</button>}</div>
      </fieldset>
      {busy&&task.current&&<button type="button" onClick={stopDraft}>停止生成</button>}
      {notice && <p role="status">{notice}</p>}
    </div>
  </MatchModal>;
}
