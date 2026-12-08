import type {LLMConfig} from '../../types';
import type { MatchProfile } from './matchProfiles';
import {buildMatchAuxiliaryContext,getMatchAffinityStage,type MatchRoom} from './matchRooms';
import {readLargeTavernValueAsync,writeLargeTavernValueAsync} from '../tavern/tavernLargeStorage';

export const MATCH_LETTERS_KEY='ycy_match_letters_v1';
export const MATCH_LETTERS_PER_ROOM=12,MAX_MATCH_LETTERS=120;
export interface MatchLetter {
 id:string;profileId:string;title:string;body:string;sign:string;createdAt:number;favorite:boolean;
}
const plain=(value:unknown,size:number)=>typeof value==='string'?Array.from(value.trim()).slice(0,size).join(''):'';
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[a-z0-9_-]{1,80}$/i.test(value);
export function normalizeMatchLetters(value:unknown):MatchLetter[]{
 if(!Array.isArray(value))return [];
 const counts=new Map<string,number>(),seen=new Set<string>(),out:MatchLetter[]=[];
 const sorted=value.filter(item=>item&&typeof item==='object').sort((a,b)=>Number(b.favorite===true)-Number(a.favorite===true)||(Number.isFinite(b.createdAt)?b.createdAt:0)-(Number.isFinite(a.createdAt)?a.createdAt:0));
 for(const item of sorted){
   if(!validId(item.id)||!validId(item.profileId)||seen.has(item.id)||item.favorite!==true&&((counts.get(item.profileId)??0)>=MATCH_LETTERS_PER_ROOM||out.length>=MAX_MATCH_LETTERS))continue;
   const title=plain(item.title,48),body=plain(item.body,1100),sign=plain(item.sign,32);
   if(!body)continue;
   seen.add(item.id);counts.set(item.profileId,(counts.get(item.profileId)??0)+1);
   out.push({id:item.id,profileId:item.profileId,title:title||'写给你的一封信',body,sign:sign||'TA',createdAt:Number.isFinite(item.createdAt)&&item.createdAt>=0&&item.createdAt<=8.64e15?item.createdAt:0,favorite:item.favorite===true});
   // Legacy over-cap favorites remain recoverable; no fresh write can displace them.
 }
 return out.sort((a,b)=>b.createdAt-a.createdAt);
}
let writes:Promise<unknown>=Promise.resolve();
async function readLetters(){const raw:unknown=JSON.parse(await readLargeTavernValueAsync(MATCH_LETTERS_KEY)??'[]');if(!Array.isArray(raw))throw new Error('信件存档格式异常');return normalizeMatchLetters(raw);}
function updateLetters(edit:(old:MatchLetter[])=>MatchLetter[]){
 const job=writes.then(async()=>{
   const next=normalizeMatchLetters(edit(await readLetters()));
   if(!(await writeLargeTavernValueAsync(MATCH_LETTERS_KEY,JSON.stringify(next))).persisted)throw new Error('信件未能保存，原记录已保留。');
   return next;
 });
 writes=job.catch(()=>undefined);
 return job;
}
export async function loadMatchLetters(profileId?:string){await writes;const all=await readLetters();return profileId?all.filter(item=>item.profileId===profileId):all;}
export function saveMatchLetter(letter:MatchLetter,signal?:AbortSignal){
 return updateLetters(all=>{
  if(signal?.aborted)throw new Error('已取消写信');
  if(!normalizeMatchLetters([letter]).length)throw new Error('信件内容无效');
  const existing=all.find(item=>item.id===letter.id);
  if(existing&&existing.profileId!==letter.profileId)throw new Error('信件标识冲突，未覆盖原信。');
  const remaining=all.filter(item=>item.id!==letter.id),saved={...letter,favorite:letter.favorite||existing?.favorite===true};
  if(remaining.filter(item=>item.profileId===letter.profileId&&item.favorite).length>=MATCH_LETTERS_PER_ROOM)
    throw new Error('本房 12 封来信均已收藏，请先取消收藏或删除一封。');
  if(remaining.filter(item=>item.favorite).length>=MAX_MATCH_LETTERS)
    throw new Error('全站 120 封来信均已收藏，请先取消收藏或删除一封。');
  return [saved,...remaining];
 });
}
export const toggleMatchLetterFavorite=(profileId:string,id:string)=>updateLetters(all=>all.map(item=>item.profileId===profileId&&item.id===id?{...item,favorite:!item.favorite}:item));
export const deleteMatchLetter=(profileId:string,id:string)=>updateLetters(all=>all.filter(item=>item.profileId!==profileId||item.id!==id));
export const deleteMatchLettersForProfile=(profileId:string)=>updateLetters(all=>all.filter(item=>item.profileId!==profileId));

const offlineOpeners:Record<MatchProfile['style'],string>={
 '慢热':'有些话当面总说得慢，就先写在纸上吧。','直球':'我想写给你，不想再绕弯子。','试探':'如果你读到了这里，至少说明你愿意听我说完。',
 '强势':'在这张纸上，我不想替你回答，只想说清楚我自己的心意。','有点坏':'本来只打算留一句。写着写着，又忍不住多写了几行。','想被调教':'你愿意认真听我说话的时候，我就敢多说一点。'
};
export async function generateMatchLetter(profile:MatchProfile,room:MatchRoom,config:LLMConfig,signal:AbortSignal,at=Date.now()){
 const stage=getMatchAffinityStage(room.affinity).label;
 const {requestMatchAuxiliary,matchCharacterBrief}=await import('./matchAuxiliary');
 const payload={profile:matchCharacterBrief(profile),stage,context:buildMatchAuxiliaryContext(profile,room,10)};
 const generated=await requestMatchAuxiliary(config,signal,'以该成年虚构角色的自然口吻给对方写封信，结合两人的关系、记忆和近期交流，不编造真实日期、钟点、星期或时间间隔。正文最多 450 个汉字。返回 {"title":"标题","body":"正文","sign":"落款"}。',payload,room.settings?.connectionProfileId).catch(()=>null);
 if(signal.aborted)throw new Error('已取消写信');
 const body=plain(generated?.body,1100)||offlineOpeners[profile.style]+'\n\n谢谢你愿意和我聊天。不用急着回信，等你想说的时候，我会认真听。';
 const id=globalThis.crypto?.randomUUID?.()??('letter_'+at.toString(36)+'_'+Math.random().toString(36).slice(2,10));
 return {id,profileId:profile.id,title:plain(generated?.title,48)||'写给你的一封信',body,sign:plain(generated?.sign,32)||profile.name,createdAt:at,favorite:false} satisfies MatchLetter;
}
