import type {MatchProfile} from './matchProfiles';
import type {LLMConfig} from '../../types';
import {readLargeTavernValueAsync,writeLargeTavernValueAsync} from '../tavern/tavernLargeStorage';

export const MATCH_MOMENTS_KEY='ycy_match_moments_v1';
export const MAX_MATCH_MOMENTS=40;
export interface MatchMomentComment {text:string; reply?:string}
export interface MatchMoment {id:string; profileId:string; text:string; mood:string; at:number; liked:boolean; comments:MatchMomentComment[]}
const text=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):'';
const idOk=(id:unknown)=>typeof id==='string'&&/^[a-z0-9_-]{1,80}$/i.test(id);
export function normalizeMatchMoments(value:unknown):MatchMoment[] {
  if(!Array.isArray(value))return [];
  const seen=new Set<string>();
  return value.flatMap((m):MatchMoment[]=>{
    if(!m||!idOk(m.id)||!idOk(m.profileId)||seen.has(m.id)||!text(m.text,240))return [];
    seen.add(m.id);
    return [{id:m.id,profileId:m.profileId,text:text(m.text,240),mood:text(m.mood,20)||'随手记',liked:m.liked===true,
      at:Number.isFinite(m.at)&&m.at>=0&&m.at<=8.64e15?m.at:0,
      comments:(Array.isArray(m.comments)?m.comments:[]).flatMap((c:MatchMomentComment)=>c&&text(c.text,160)?[{text:text(c.text,160),reply:text(c.reply,160)||undefined}]:[]).slice(-12)}];
  }).slice(0,MAX_MATCH_MOMENTS);
}
let writes:Promise<unknown>=Promise.resolve();
async function readMoments(){return normalizeMatchMoments(JSON.parse(await readLargeTavernValueAsync(MATCH_MOMENTS_KEY)??'[]'));}
export async function loadMatchMoments(){await writes;return readMoments();}
export function updateMatchMoments(change:(prev:MatchMoment[])=>MatchMoment[]){
  const op=writes.then(async()=>{
    const next=normalizeMatchMoments(change(await readMoments()));
    if(!(await writeLargeTavernValueAsync(MATCH_MOMENTS_KEY,JSON.stringify(next))).persisted)throw new Error('动态未能保存');
    return next;
  });
  writes=op.catch(()=>undefined);
  return op;
}
export function toggleMatchMomentLike(id:string){return updateMatchMoments(rows=>rows.map(m=>m.id===id?{...m,liked:!m.liked}:m));}
export function commentMatchMoment(id:string,textValue:string,reply?:string){
  return updateMatchMoments(rows=>{
    if(!rows.some(m=>m.id===id)||!text(textValue,160))throw new Error('动态已不存在或评论为空');
    return rows.map(m=>m.id===id?{...m,comments:[...m.comments,{text:text(textValue,160),reply:text(reply,160)||undefined}]}:m);
  });
}
export function removeMatchMomentsForProfile(id:string){return updateMatchMoments(rows=>rows.filter(m=>m.profileId!==id));}
export function offlineMatchMoment(profile:MatchProfile) {
  const variants=['给自己留了一点发呆的空闲。你无聊的时候会做什么？','忽然想找一首能单曲循环的歌，想听听你的推荐。','想起一句有趣的话，留给碰巧看到这条的人。'];
  const seed=[...profile.id].reduce((a,c)=>a+c.charCodeAt(0),0);
  const scene=profile.scene.replace(/\d{1,2}:\d{2}|\d{4}[年/-]\d{1,2}(?:[月/-]\d{1,2}日?)?/g,'').trim();
  return {text:(scene?'「'+scene+'」 '+variants[seed%variants.length]:variants[seed%variants.length]).slice(0,240),mood:profile.style};
}
export async function generateMatchMoments(profiles:readonly MatchProfile[],config:LLMConfig,signal:AbortSignal,at=Date.now()) {
  const chosen=profiles.slice(0,3);
  const {requestMatchAuxiliary,matchCharacterBrief}=await import('./matchAuxiliary');
  const result=await requestMatchAuxiliary(config,signal,'按各成年虚构角色的人设各写一条简短生活动态。使用相对或虚构情境，不猜测用户的实际时间。返回 {"posts":[{"id":"角色 id","text":"正文","mood":"氛围"}]}。',chosen.map(matchCharacterBrief));
  const posts=Array.isArray(result?.posts)?result.posts:[];
  return normalizeMatchMoments(chosen.map((profile,i)=>{
    const found=posts.find(item=>item&&item.id===profile.id&&text(item.text,240));
    const fallback=offlineMatchMoment(profile);
    return {...(found?{text:text(found.text,240),mood:text(found.mood,20)||fallback.mood}:fallback),profileId:profile.id,
      id:globalThis.crypto?.randomUUID?.()??('moment_'+at.toString(36)+'_'+i+'_'+Math.random().toString(36).slice(2,8)),at,liked:false,comments:[]};
  }));
}
export async function generateMatchMomentComment(profile:MatchProfile,moment:MatchMoment,comment:string,config:LLMConfig,signal:AbortSignal){
  const {requestMatchAuxiliary,matchCharacterBrief}=await import('./matchAuxiliary');
  const result=await requestMatchAuxiliary(config,signal,'用角色口吻自然回一条简短评论，返回 {"reply":"一句话"}。不猜测对方的实际时间。',{profile:matchCharacterBrief(profile),post:moment.text,comment:text(comment,160)});
  return {online:result!==null,reply:text(result?.reply,160)||profile.sampleReplies[0].slice(0,160)};
}


export function pickMatchMomentRoster(profiles:readonly MatchProfile[],rows:readonly MatchMoment[],limit=3,random=Math.random) {
  const latest=new Map<string,number>();
  for(const m of rows)if(m.at>0)latest.set(m.profileId,Math.max(latest.get(m.profileId)??0,m.at));
  return [...new Map(profiles.map(p=>[p.id,p])).values()].map(p=>({p,at:latest.get(p.id)??0,tie:random()}))
    .sort((a,b)=>a.at-b.at||a.tie-b.tie).slice(0,Math.min(3,Math.max(0,limit))).map(item=>item.p);
}
export const deleteMatchMoment=(id:string)=>updateMatchMoments(rows=>rows.filter(m=>m.id!==id));
export const formatMatchMomentDate=(at:number)=>at>0?new Date(at).toLocaleDateString('zh-CN'):'刚刚';
