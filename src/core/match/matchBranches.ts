import type {MatchProfile} from './matchProfiles';
import {readLargeTavernValueAsync,writeLargeTavernValueAsync} from '../tavern/tavernLargeStorage';
import {loadMatchRooms,loadMatchCustomProfiles,parseMatchRooms,type MatchRoom} from './matchRooms';

export const MATCH_BRANCH_KEY='ycy_match_branches_v1';
export const MAX_MATCH_BRANCHES=5;
export interface MatchBranch {id:string;title:string;at:number;room:MatchRoom}
type Branches=Record<string,MatchBranch[]>;
interface BranchJournal {profileId:string;targetId:string;previous:MatchBranch}
const JOURNAL="$switch";
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9_-]{1,80}$/i.test(v)&&!Object.prototype.hasOwnProperty.call(Object.prototype,v);
const branchTitle=(title:string)=>title.trim().slice(0,40)||'另一个可能';
function snapshot(room:MatchRoom):MatchRoom {
  // Only timeline data belongs to the snapshot; the current room's consent/settings never roll back.
  return {profileId:room.profileId,messages:room.messages,hasStarted:room.hasStarted,pinned:false,memories:room.memories,milestones:room.milestones,affinity:room.affinity,
    textMessageCount:room.textMessageCount,lastSummarizedCount:room.lastSummarizedCount,summarizeRetryAt:room.summarizeRetryAt,callCount:room.callCount,callTotalSec:room.callTotalSec,
    promises:room.promises,secrets:room.secrets,activeDate:room.activeDate,dateRecap:room.dateRecap,recap:room.recap};
}
function tidy(value:unknown,customProfiles:readonly MatchProfile[]):Branches {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('分支存档格式异常');
  const all:Branches=Object.create(null);
  for(const [id,branches] of Object.entries(value)){
    if(!idOk(id)||!Array.isArray(branches))continue;
    const seen=new Set<string>();
    all[id]=branches.slice(0,MAX_MATCH_BRANCHES+1).flatMap(b=>{
      if(!b||!idOk(b.id)||typeof b.title!=='string'||seen.has(b.id))return [];
      const room=parseMatchRooms(JSON.stringify({[id]:b.room}),customProfiles)[id];
      if(!room)return [];
      seen.add(b.id);
      return [{id:b.id,title:branchTitle(b.title),at:Number.isFinite(b.at)&&b.at>=0&&b.at<=8.64e15?b.at:0,room:snapshot(room)}];
    });
  }
  return all;
}
let writes:Promise<unknown>=Promise.resolve();
async function read(){
  const raw=JSON.parse(await readLargeTavernValueAsync(MATCH_BRANCH_KEY)??'{}');
  const customProfiles=await loadMatchCustomProfiles().catch(()=>[]);
  const all=tidy(raw,customProfiles);
  const pending=raw[JOURNAL] as BranchJournal|undefined;
  if(!pending)return all;
  const {profileId,targetId}=pending;
  if(idOk(profileId)){
    const old=all[profileId]??[];
    const target=idOk(targetId)?old.find(item=>item.id===targetId):undefined;
    const previous=tidy({[profileId]:[pending.previous]},customProfiles)[profileId]?.[0];
    if(previous){
      const live=(await loadMatchRooms())[profileId];
      const startsWith=(a:MatchRoom|undefined,b:MatchRoom)=>!!a&&a.messages.length>=b.messages.length&&b.messages.every((m,i)=>m.id===a.messages[i]?.id&&m.content===a.messages[i]?.content);
      const same=(a:MatchRoom|undefined,b:MatchRoom)=>a?.messages.length===b.messages.length&&startsWith(a,b);
      const switched=target&&(same(live,target.room)||(!same(live,previous.room)&&startsWith(live,target.room)));
      // If the live room was deleted, keep the checkpoint only until the normal room cleanup collects its image IDs.
      // On ambiguous recovery, keep both branches (one temporary overflow slot) instead of blocking the shared library.
      if(switched||!same(live,previous.room))all[profileId]=[previous,...old.filter(b=>b.id!==previous.id&&(!switched||b.id!==targetId))];
    }
  }
  await persist(all);
  return all;
}
async function persist(all:Branches,pending?:BranchJournal){
  if(!(await writeLargeTavernValueAsync(MATCH_BRANCH_KEY,JSON.stringify(pending?{...all,[JOURNAL]:pending}:all))).persisted)throw new Error('分支保存失败，保留当前对话。');
}
function queued<T>(fn:()=>Promise<T>){const job=writes.then(fn);writes=job.catch(()=>undefined);return job;}
export function loadMatchBranches(profileId:string){return queued(async()=>(await read())[profileId]??[]);}
const branch=(room:MatchRoom,title:string,at:number):MatchBranch=>({id:globalThis.crypto?.randomUUID?.()??('branch_'+at.toString(36)+'_'+Math.random().toString(36).slice(2,9)),title:branchTitle(title),at,room:snapshot(room)});
export function addMatchBranch(room:MatchRoom,title:string,at=Date.now()){
  return queued(async()=>{
    if(!idOk(room.profileId)||!room.messages.length)throw new Error('没有可保存的消息');
    const all=await read(),old=all[room.profileId]??[];
    if(old.length>=MAX_MATCH_BRANCHES)throw new Error('此房间已有 5 个分支，请先删除一个。');
    const item=branch(room,title,at);all[room.profileId]=[item,...old];await persist(all);return item;
  });
}
export function renameMatchBranch(profileId:string,branchId:string,title:string){
  return queued(async()=>{const all=await read(),old=all[profileId]??[];
    if(!old.some(b=>b.id===branchId))throw new Error('分支已不存在');
    all[profileId]=old.map(b=>b.id===branchId?{...b,title:branchTitle(title)}:b);await persist(all);});
}
export function deleteMatchBranches(profileId:string,branchId?:string){
  return queued(async()=>{const all=await read(),old=all[profileId]??[];
    const deleted=branchId?old.filter(b=>b.id===branchId):old;
    if(!deleted.length)return [];
    if(branchId)all[profileId]=old.filter(b=>b.id!==branchId);else delete all[profileId];
    await persist(all);
    return [...new Set(deleted.flatMap(b=>b.room.messages.filter(m=>m.imageKind).map(m=>m.id)))];
  });
}
/** Writes the old main as an extra checkpoint before changing the live room. */
export function switchMatchBranch(room:MatchRoom,branchId:string,commit:(next:MatchRoom)=>Promise<boolean>,alive:()=>boolean=()=>true,at=Date.now()){
  return queued(async()=>{
    const all=await read(),old=all[room.profileId]??[],target=old.find(b=>b.id===branchId);
    if(!target||!alive())throw new Error('分支或会话已变化。');
    if(old.length>MAX_MATCH_BRANCHES)throw new Error('此房间有恢复分支，请备份并移除多余分支后再切换。');
    const previous=branch(room,'切换前主线',at);
    await persist(all,{profileId:room.profileId,targetId:target.id,previous});
    if(!alive()){await persist(all);throw new Error('会话已变化，未切换。');}
    const timeline=target.room;
    const next:MatchRoom={...room,...timeline,settings:room.settings,pinned:room.pinned,draft:room.draft,unread:room.unread};
    if(!await commit(next)) {
      // Keep the durable journal when the live write failed; the next read checks both versions.
      throw new Error('未能切换，原主线与目标快照均已保留。');
    }
    all[room.profileId]=[previous,...old.filter(b=>b.id!==target.id)];
    try{await persist(all);}catch{ return {room:next,keptTarget:true}; }
    return {room:next,keptTarget:false};
  });
}
export async function unreferencedMatchBranchImages(profileId:string, ids:readonly string[]){
  if(!ids.length)return [];
  const branches=await loadMatchBranches(profileId);
  const retained=new Set(branches.flatMap(b=>b.room.messages.filter(m=>m.imageKind).map(m=>m.id)));
  return ids.filter(id=>!retained.has(id));
}
