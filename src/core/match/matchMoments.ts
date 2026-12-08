import type {MatchProfile} from './matchProfiles';
import type {LLMConfig} from '../../types';
import {readLargeTavernValueAsync,writeLargeTavernValueAsync} from '../tavern/tavernLargeStorage';

export const MATCH_MOMENTS_KEY='ycy_match_moments_v1';
export const MAX_MATCH_MOMENTS=40;
export interface MatchMomentComment {text:string;reply?:string;authorId?:string;userReply?:string}
export interface MatchMoment {id:string; profileId:string; text:string; mood:string; at:number; liked:boolean;comments:MatchMomentComment[];author?:'ai'|'user';likedByIds?:readonly string[];mentionIds?:readonly string[]}
const text=(value:unknown,max:number)=>typeof value==='string'?Array.from(value.trim()).slice(0,max).join('').trim():'';
export const MATCH_MOMENT_MOODS=['开心','深夜','发呆','想你','吐槽','日常'] as const;
export type MatchMomentFilter='all'|'mine'|'liked'|{profileId:string};
export type MatchMomentReaction={profileId:string;text:string;liked:boolean};
const idOk=(id:unknown):id is string=>typeof id==='string'&&/^[a-z0-9_-]{1,80}$/i.test(id);
const ids=(value:unknown,max:number)=>Array.isArray(value)?[...new Set(value.filter(idOk))].slice(0,max):[];
const isMood=(s:unknown):s is typeof MATCH_MOMENT_MOODS[number]=>MATCH_MOMENT_MOODS.some(m=>m===s);
function userMomentComments(value:unknown):MatchMomentComment[]{
 if(!Array.isArray(value))return [];
 const seen=new Set<string>();
 return value.flatMap((c):MatchMomentComment[]=>{
  if(!c||!idOk(c.authorId)||seen.has(c.authorId)||!text(c.text,160))return [];
  seen.add(c.authorId);return [{authorId:c.authorId,text:text(c.text,160),userReply:text(c.userReply,160)||undefined}];
 }).slice(0,6);
}
export function normalizeMatchMoments(value:unknown):MatchMoment[] {
  if(!Array.isArray(value))return [];
  const seen=new Set<string>();
  return value.flatMap((m):MatchMoment[]=>{
    if(!m||!idOk(m.id)||!idOk(m.profileId)||seen.has(m.id)||!text(m.text,240))return [];
    seen.add(m.id);
    const user=m.author==='user';
    return [{id:m.id,profileId:user?'user':m.profileId,text:text(m.text,240),mood:user?(isMood(m.mood)?m.mood:'日常'):(text(m.mood,20)||'随手记'),liked:!user&&m.liked===true,
      ...(user?{author:'user' as const,likedByIds:ids(m.likedByIds,6),mentionIds:ids(m.mentionIds,2)}:m.author==='ai'?{author:'ai' as const}:{}),
      at:Number.isFinite(m.at)&&m.at>=0&&m.at<=8.64e15?m.at:0,
      comments:user?userMomentComments(m.comments):(Array.isArray(m.comments)?m.comments:[]).flatMap((c:MatchMomentComment)=>c&&text(c.text,160)?[{text:text(c.text,160),reply:text(c.reply,160)||undefined}]:[]).slice(-12)}];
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
export function toggleMatchMomentLike(id:string){return updateMatchMoments(rows=>rows.map(m=>m.id===id&&m.author!=='user'?{...m,liked:!m.liked}:m));}
export function commentMatchMoment(id:string,textValue:string,reply?:string){
  return updateMatchMoments(rows=>{
    if(!rows.some(m=>m.id===id&&m.author!=='user')||!text(textValue,160))throw new Error('动态已不存在或评论为空');
    return rows.map(m=>m.id===id?{...m,comments:[...m.comments,{text:text(textValue,160),reply:text(reply,160)||undefined}]}:m);
  });
}
export function removeMatchMomentsForProfile(id:string){return updateMatchMoments(rows=>rows.filter(m=>m.author==='user'||m.profileId!==id).map(m=>m.author!=='user'?m:{...m,mentionIds:m.mentionIds?.filter(v=>v!==id),likedByIds:m.likedByIds?.filter(v=>v!==id),comments:m.comments.filter(c=>c.authorId!==id)}));}
export function offlineMatchMoment(profile:MatchProfile) {
  const variants=['给自己留了一点发呆的空闲。你无聊的时候会做什么？','忽然想找一首能单曲循环的歌，想听听你的推荐。','想起一句有趣的话，留给碰巧看到这条的人。'];
  const seed=[...profile.id].reduce((a,c)=>a+c.charCodeAt(0),0);
  const scene=profile.scene.replace(/\d{1,2}:\d{2}|\d{4}[年/-]\d{1,2}(?:[月/-]\d{1,2}日?)?/g,'').trim();
  return {text:(scene?'「'+scene+'」 '+variants[seed%variants.length]:variants[seed%variants.length]).slice(0,240),mood:profile.style};
}
export async function generateMatchMoments(profiles:readonly MatchProfile[],config:LLMConfig,signal:AbortSignal,at=Date.now()) {
  const chosen=profiles.slice(0,3);
  const {requestMatchAuxiliary,matchCharacterBrief}=await import('./matchAuxiliary');
  const result=await requestMatchAuxiliary(config,signal,'按各成年虚构角色的人设各写一条简短生活动态。使用相对或虚构情境，不猜测用户的实际时间。返回 {"posts":[{"id":"角色 id","text":"正文","mood":"氛围"}]}。',chosen.map(matchCharacterBrief)).catch(()=>null);
  if(signal.aborted)throw new Error('已取消获取动态');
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
  const result=await requestMatchAuxiliary(config,signal,'用角色口吻自然回一条简短评论，返回 {"reply":"一句话"}。不猜测对方的实际时间。',{profile:matchCharacterBrief(profile),post:moment.text,comment:text(comment,160)}).catch(()=>null);
  if(signal.aborted)throw new Error('已取消回复评论');
  return {online:result!==null,reply:text(result?.reply,160)||profile.sampleReplies[0].slice(0,160)};
}


export function pickMatchMomentRoster(profiles:readonly MatchProfile[],rows:readonly MatchMoment[],limit=3,random=Math.random) {
  const latest=new Map<string,number>();
  for(const m of rows)if(m.author!=='user'&&m.at>0)latest.set(m.profileId,Math.max(latest.get(m.profileId)??0,m.at));
  return [...new Map(profiles.map(p=>[p.id,p])).values()].map(p=>({p,at:latest.get(p.id)??0,tie:random()}))
    .sort((a,b)=>a.at-b.at||a.tie-b.tie).slice(0,Math.min(3,Math.max(0,limit))).map(item=>item.p);
}
export const deleteMatchMoment=(id:string)=>updateMatchMoments(rows=>rows.filter(m=>m.id!==id));
export const formatMatchMomentDate=(at:number)=>at>0?new Date(at).toLocaleDateString('zh-CN'):'刚刚';


export function createUserMatchMoment(textValue:string,mood:string,mentionIds?:readonly string[],at=Date.now()):MatchMoment{
 const body=typeof textValue==='string'?textValue.trim():'';
 if(!body||Array.from(body).length>240)throw new Error('动态正文需为 1 到 240 字。');
 if(!isMood(mood))throw new Error('请选择有效的心情标签。');
 const id=globalThis.crypto?.randomUUID?.()??('moment_user_'+at.toString(36)+'_'+Math.random().toString(36).slice(2,11));
 return {id,author:'user',profileId:'user',text:body,mood,at,liked:false,mentionIds:ids(mentionIds,2),likedByIds:[],comments:[]};
}
export function filterMatchMoments(rows:readonly MatchMoment[],filter:MatchMomentFilter):MatchMoment[]{
 return rows.filter(m=>filter==='all'||(filter==='mine'&&m.author==='user')||(filter==='liked'&&m.author!=='user'&&m.liked)||
  (typeof filter==='object'&&(m.author!=='user'?m.profileId===filter.profileId:
   !!m.mentionIds?.includes(filter.profileId)||!!m.likedByIds?.includes(filter.profileId)||m.comments.some(c=>c.authorId===filter.profileId))));
}
const localComments:Record<MatchProfile['style'],string>={
 '强势':'这条我看见了。别急着划走，我想听你接着说。',
 '直球':'第一眼就想给你点赞。说真的，这条很有你的味道。',
 '试探':'我好像看懂了一半，剩下一半可以听你讲吗？',
 '有点坏':'本来打算路过，结果手比脑子快，先点赞了。',
 '慢热':'本来不知道该说什么，但想让你知道，我有认真看。',
 '想被调教':'看完有点想靠近。你愿意的话，我就在这儿听。'
};
export function pickUserMomentVisitors(moment:MatchMoment,candidates:readonly MatchProfile[]){
 const pool=[...new Map(candidates.filter(p=>idOk(p.id)).map(p=>[p.id,p])).values()];
 const byId=new Map(pool.map(p=>[p.id,p]));
 const mentioned=ids(moment.mentionIds,2).flatMap(id=>{const p=byId.get(id);return p?[p]:[];});
 const seed=Array.from(moment.text+moment.mood).reduce((n,ch)=>Math.imul(n^ch.codePointAt(0)!,16777619),2166136261)>>>0;
 const remaining=pool.filter(p=>!mentioned.some(m=>m.id===p.id)).sort((a,b)=>a.id.localeCompare(b.id));
 const start=remaining.length?seed%remaining.length:0;
 return [...mentioned,...remaining.slice(start),...remaining.slice(0,start)].slice(0,3);
}
export async function generateUserMomentReactions(moment:MatchMoment,candidates:readonly MatchProfile[],config:LLMConfig,signal:AbortSignal):Promise<MatchMomentReaction[]>{
 if(moment.author!=='user'||signal.aborted)return [];
 const roster=pickUserMomentVisitors(moment,candidates);if(!roster.length)return [];
 const {requestMatchAuxiliary,matchCharacterBrief}=await import('./matchAuxiliary');
 const data=await requestMatchAuxiliary(config,signal,'扮演列出的成年虚构角色；每人只写一句口语短评，不猜测设备日期、星期或时刻。返回 {"reactions":[{"profileId":"原ID","text":"短评","liked":true}]}。',{
  post:text(moment.text,240),mood:isMood(moment.mood)?moment.mood:'日常',characters:roster.map(matchCharacterBrief)
 }).catch(()=>null);
 if(signal.aborted)return [];
 const entries=Array.isArray(data?.reactions)?data.reactions:[];
 return roster.map(profile=>{
  const found=entries.find(row=>row?.profileId===profile.id&&text(row.text,100));
  return {profileId:profile.id,text:found?text(found.text,100):localComments[profile.style],liked:typeof found?.liked==='boolean'?found.liked:true};
 });
}
export function applyUserMomentReactions(momentId:string,reactions:readonly MatchMomentReaction[],signal?:AbortSignal){
 return updateMatchMoments(rows=>signal?.aborted?rows:rows.map(m=>{
  if(m.id!==momentId||m.author!=='user')return m;
  const seen=new Set(m.comments.map(c=>c.authorId)),comments=[...m.comments],likes=[...(m.likedByIds??[])];
  for(const r of reactions){
   if(!idOk(r.profileId)||!text(r.text,160))continue;
   if(r.liked)likes.push(r.profileId);
   if(!seen.has(r.profileId)){seen.add(r.profileId);comments.push({authorId:r.profileId,text:r.text});}
  }
  return {...m,likedByIds:ids(likes,6),comments:comments.slice(0,6)};
 }));
}
export function replyToUserMoment(momentId:string,authorId:string,reply:string){
 return updateMatchMoments(rows=>{
  if(!text(reply,160)||!rows.some(m=>m.id===momentId&&m.author==='user'&&m.comments.some(c=>c.authorId===authorId)))throw new Error('评论已不存在或回复为空。');
  return rows.map(m=>m.id!==momentId||m.author!=='user'?m:{...m,comments:m.comments.map(c=>c.authorId===authorId?{...c,userReply:text(reply,160)}:c)});
 });
}
