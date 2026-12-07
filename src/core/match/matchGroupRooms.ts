import type {LLMConfig} from '../../types';
import {readLargeTavernValueAsync,writeLargeTavernValueAsync} from '../tavern/tavernLargeStorage';
import {generateMatchReplyRich,makeMatchMessage,MAX_MATCH_USER_INPUT_LENGTH,type MatchMessage,type MatchGlobalSettings} from './matchRooms';
import type { MatchProfile } from './matchProfiles';

export const MATCH_GROUPS_KEY='ycy_match_groups_v1';
export const MAX_MATCH_GROUPS=8;
const MAX_GROUP_MESSAGES=120;
export interface MatchGroupMessage {id:string;role:'user'|'assistant';speakerId?:string;content:string;timestamp:number}
export interface MatchGroupRoom {id:string;name:string;scene:string;memberIds:[string,string];messages:MatchGroupMessage[]}
const safeId=(value:unknown):value is string=>typeof value==='string'&&/^[a-z0-9_-]{1,80}$/i.test(value);
const text=(value:unknown,n:number)=>typeof value==='string'?value.trim().slice(0,n):'';
export function normalizeMatchGroup(value:unknown):MatchGroupRoom|null {
 if(!value||typeof value!=='object')return null;
 const raw=value as Partial<MatchGroupRoom>,ids=raw.memberIds;
 if(!safeId(raw.id)||!Array.isArray(ids)||ids.length!==2||!ids.every(safeId)||ids[0]===ids[1])return null;
 const seen=new Set<string>();
 const messages=(Array.isArray(raw.messages)?raw.messages:[]).slice(-MAX_GROUP_MESSAGES).flatMap((m):MatchGroupMessage[]=>{
  if(!m||!safeId(m.id)||seen.has(m.id)||(m.role!=='user'&&m.role!=='assistant')||(m.role==='assistant'&&!ids.includes(m.speakerId??'')))return [];
  if('imageKind' in m||'aiImageContext' in m)return [];
  const content=text(m.content,m.role==='user'?MAX_MATCH_USER_INPUT_LENGTH:6000);
  if(!content)return [];
  seen.add(m.id);
  return [{id:m.id,role:m.role,...(m.role==='assistant'?{speakerId:m.speakerId}:{}),content,timestamp:Number.isFinite(m.timestamp)&&Math.abs(m.timestamp)<=8.64e15?m.timestamp:0}];
 });
 return {id:raw.id,name:text(raw.name,30)||'三人小群',scene:text(raw.scene,300),memberIds:[...ids],messages};
}
let writes:Promise<unknown>=Promise.resolve();
async function readGroups(){
 const raw:unknown=JSON.parse(await readLargeTavernValueAsync(MATCH_GROUPS_KEY)??'[]');
 if(!Array.isArray(raw))throw new Error('小群存档格式异常');
 const seen=new Set<string>();
 return raw.flatMap(item=>{const g=normalizeMatchGroup(item);if(!g||seen.has(g.id))return [];seen.add(g.id);return [g];}).slice(0,MAX_MATCH_GROUPS);
}
function updateGroups<T>(change:(all:MatchGroupRoom[])=>[MatchGroupRoom[],T]){
 const job=writes.then(async()=>{
   const [next,result]=change(await readGroups());
   if(!(await writeLargeTavernValueAsync(MATCH_GROUPS_KEY,JSON.stringify(next))).persisted)throw new Error('小群未能落盘，原记录已保留。');
   return result;
 });
 writes=job.catch(()=>undefined);
 return job;
}
export async function loadMatchGroups(){await writes;return readGroups();}
export function createMatchGroup(memberIds:readonly string[],name:string,scene:string) {
 return updateGroups(all=>{
  if(all.length>=MAX_MATCH_GROUPS)throw new Error('最多创建 8 个小群。');
  const id='group_'+(globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,10));
  const group=normalizeMatchGroup({id,name,scene,memberIds,messages:[]});
  if(!group)throw new Error('请选择两位不同的 AI 角色。');
  return [[group,...all],group];
 });
}
export function editMatchGroup(id:string,name:string,scene:string){
 return updateGroups(all=>{
  const prior=all.find(g=>g.id===id);if(!prior)throw new Error('小群已不存在');
  const next=normalizeMatchGroup({...prior,name,scene})!;
  return [all.map(g=>g.id===id?next:g),next];
 });
}
export const deleteMatchGroup=(id:string)=>updateGroups(all=>[all.filter(g=>g.id!==id),undefined]);
export const pruneMatchGroupsForProfile=(id:string)=>updateGroups(all=>[all.filter(g=>!g.memberIds.includes(id)),undefined]);
export function appendMatchGroupMessage(groupId:string, message:MatchGroupMessage, expectedLastId:string|undefined, signal?:AbortSignal){
 return updateGroups(all=>{
  const group=all.find(g=>g.id===groupId);
  if(signal?.aborted||!group||group.messages.at(-1)?.id!==expectedLastId)throw new Error('小群已变化，未写入消息。');
  const next=normalizeMatchGroup({...group,messages:[...group.messages,message]})!;
  if(!next.messages.some(m=>m.id===message.id))throw new Error('消息格式无效。');
  return [all.map(g=>g.id===groupId?next:g),next];
 });
}
export function orderMatchGroupMembers(group:MatchGroupRoom,first?:string,onlyOther=false) {
 const last=[...group.messages].reverse().find(m=>m.role==='assistant')?.speakerId;
 const chosen=group.memberIds.find(id=>id===first)??(onlyOther?group.memberIds.find(id=>id!==last):undefined)??group.memberIds[0];
 return onlyOther?[chosen]:[chosen,...group.memberIds.filter(id=>id!==chosen)];
}
export async function generateMatchGroupLine(group:MatchGroupRoom,profile:MatchProfile,profiles:readonly MatchProfile[],config:LLMConfig,settings:MatchGlobalSettings,signal:AbortSignal) {
 const members=group.memberIds.map(id=>profiles.find(p=>p.id===id));
 if(!group.memberIds.includes(profile.id)||members.some(m=>!m))throw new Error('小群成员已不可用。');
 const names=new Map(profiles.map(p=>[p.id,p.name]));
 const messages:MatchMessage[]=group.messages.slice(-24).map(m=>({id:m.id,role:m.role==='assistant'&&m.speakerId===profile.id?'assistant':'user',
  content:m.role==='assistant'&&m.speakerId!==profile.id?'【另一位 AI '+(names.get(m.speakerId??'')??'队友')+'】'+m.content:m.content,timestamp:0}));
 const cue='【轮到 '+profile.name+'】只回你自己的一条群聊消息，用自己的口吻自然接话，不替任何人发言。';
 messages.push({...makeMatchMessage('user',cue),timestamp:0});
 const result=await generateMatchReplyRich(profile,{profileId:profile.id,pinned:false,messages,settings:{hardwareEnabled:false,customSceneNote:'三人小群「'+group.name+'」。成员：'+members.map(p=>p!.name).join('、')+'。'+group.scene}},config,signal,{
  globalSettings:settings,emergencyLocked:true,getEmergencyLocked:()=>true,
 });
 return {...makeMatchMessage('assistant',result.reply),speakerId:profile.id};
}
