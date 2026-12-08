import type {LLMConfig} from '../../types';
import {readLargeTavernValueAsync,writeLargeTavernValueAsync} from '../tavern/tavernLargeStorage';
import {generateMatchReplyRich,makeMatchMessage,MAX_MATCH_USER_INPUT_LENGTH,type MatchMessage,type MatchGlobalSettings} from './matchRooms';
import type { MatchProfile } from './matchProfiles';

export const MATCH_GROUPS_KEY='ycy_match_groups_v1';
export const MAX_MATCH_GROUPS=8;
const MAX_GROUP_MESSAGES=120;
export interface MatchGroupMessage {id:string;role:'user'|'assistant';speakerId?:string;content:string;timestamp:number}
export interface MatchGroupRoom {id:string;name:string;scene:string;memberIds:[string,string];messages:MatchGroupMessage[];draft?:string}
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
 return {id:raw.id,name:text(raw.name,30)||'三人小群',scene:text(raw.scene,300),memberIds:[...ids],messages,...(typeof raw.draft==="string"&&raw.draft?{draft:raw.draft.slice(0,MAX_MATCH_USER_INPUT_LENGTH)}:{})};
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
 const chosen=group.memberIds.find(id=>id===first)??(last?(onlyOther?group.memberIds.find(id=>id!==last):last):undefined)??group.memberIds[0];
 return onlyOther?[chosen]:[chosen,...group.memberIds.filter(id=>id!==chosen)];
}
export async function generateMatchGroupLine(group:MatchGroupRoom,profile:MatchProfile,profiles:readonly MatchProfile[],config:LLMConfig,settings:MatchGlobalSettings,signal:AbortSignal,onStream?:(text:string)=>void) {
 const members=group.memberIds.map(id=>profiles.find(p=>p.id===id));
 if(!group.memberIds.includes(profile.id)||members.some(m=>!m))throw new Error('小群成员已不可用。');
 const names=new Map(profiles.map(p=>[p.id,p.name]));
 const messages:MatchMessage[]=group.messages.slice(-24).map(m=>({id:m.id,role:m.role==='assistant'&&m.speakerId===profile.id?'assistant':'user',
  content:m.role==='assistant'&&m.speakerId!==profile.id?'【另一位 AI '+(names.get(m.speakerId??'')??'队友')+'】'+m.content:m.content,timestamp:0}));
 const cue='【轮到 '+profile.name+'】只回你自己的一条群聊消息，用自己的口吻自然接话，不替任何人发言。';
 messages.push({...makeMatchMessage('user',cue),timestamp:0});
 const result=await generateMatchReplyRich(profile,{profileId:profile.id,pinned:false,messages,settings:{hardwareEnabled:false,customSceneNote:'三人小群「'+group.name+'」。成员：'+members.map(p=>p!.name).join('、')+'。'+group.scene}},config,signal,{
  globalSettings:settings,onStream,emergencyLocked:true,getEmergencyLocked:()=>true,
 });
 return {...makeMatchMessage('assistant',result.reply),speakerId:profile.id};
}


export const MATCH_GROUP_SCENES=[
 {name:'深夜大排档',scene:'三人在街边摊拼桌，菜刚上齐。',opening:'先说好，最后一串烤串归谁？'},
 {name:'雨夜密室',scene:'三人躲进老屋等雨停，想着打开一个机关盒。',opening:'桌上这个盒子，谁先看看？'},
 {name:'海边篝火',scene:'三人围着篝火坐在海边。',opening:'只许说一件没跟别人讲过的趣事。'},
 {name:'KTV 包厢',scene:'三人轮流点歌，还剩一支麦克风。',opening:'下一首我们合唱还是让一位独唱？'},
 {name:'宿舍卧谈会',scene:'成年室友围在客厅聊闲话。',opening:'猜猜谁最擅长听完一个秘密还装作没听过？'},
 {name:'咖啡馆偶遇',scene:'三人在咖啡馆遇到，外面刚下过雨。',opening:'这张靠窗的桌子还空着，坐这儿？'},
] as const;
function patchGroup(id:string,update:(group:MatchGroupRoom)=>MatchGroupRoom) {
 return updateGroups(all=>{
  const group=all.find(g=>g.id===id);if(!group)throw new Error('小群已不存在');
  const next=normalizeMatchGroup(update(group));
  if(!next)throw new Error('修改后的群聊数据无效');
  return [all.map(g=>g.id===id?next:g),next];
 });
}
export const saveMatchGroupDraft=(id:string,draft:string)=>patchGroup(id,g=>({...g,draft}));
export const clearMatchGroupMessages=(id:string)=>patchGroup(id,g=>({...g,messages:[]}));
export const deleteMatchGroupMessage=(id:string,messageId:string)=>patchGroup(id,g=>({...g,messages:g.messages.filter(m=>m.id!==messageId)}));
export const setMatchGroupScene=(id:string,scene:string,opening?:string)=>patchGroup(id,g=>({...g,scene,draft:opening===undefined?g.draft:g.draft?.trim()?g.draft+'\n'+opening:opening}));
export function replaceMatchGroupReply(id:string,expectedTail:string,targetId:string,replacement:MatchGroupMessage,signal?:AbortSignal){
 return patchGroup(id,g=>{
  const current=g.messages.find(m=>m.id===targetId);
  if(signal?.aborted||g.messages.at(-1)?.id!==expectedTail||!current||current.role!=='assistant'||replacement.speakerId!==current.speakerId)throw new Error('小群已变化，原回复未被替换。');
  return {...g,messages:g.messages.map(m=>m.id===targetId?{...m,content:replacement.content}:m)};
 });
}
const offlineSuggestions=['我想听听你们各自的看法。','要不我们换个轻松点的话题？','这件事你们两位会怎么选？'] as const;
export async function suggestMatchGroupReplies(g:MatchGroupRoom,profiles:readonly MatchProfile[],config:LLMConfig,signal:AbortSignal){
 const {requestMatchAuxiliary,matchCharacterBrief}=await import('./matchAuxiliary');
 const roster=profiles.filter(p=>g.memberIds.includes(p.id)).map(matchCharacterBrief);
 const result=await requestMatchAuxiliary(config,signal,'为用户拟 3 条适合当前三人群聊的口语接话建议，只返回 {"lines":["建议1","建议2","建议3"]}。不要补充真实时间。',{
   scene:g.scene,roster,dialogue:g.messages.slice(-14).map(m=>({speaker:m.role==='user'?'用户':roster.find(p=>p.id===m.speakerId)?.name??'AI',text:m.content.slice(0,280)}))
 }).catch(()=>null);
 if(signal.aborted)throw new Error('已取消小群建议');
 const ai=Array.isArray(result?.lines)?result.lines.filter((line):line is string=>typeof line==='string'&&!!line.trim()).map(line=>line.trim().slice(0,120)):[];
 return [...new Set([...ai,...offlineSuggestions])].slice(0,3);
}
