import {newMatchCustomId,normalizeMatchCustomProfile,normalizeMatchImage,prepareMatchImage,loadMatchImage} from './matchRooms';
import type { MatchProfile } from './matchProfiles';

export const MATCH_PROFILE_FILE_LIMIT=4_300_000;
export function readMatchRawAvatar(value:unknown):string|undefined {
  if(typeof value!=='string'||value.length>4*1024*1024)return undefined;
    const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!m||m[2].length%4)return undefined;
  try{
    const header=atob(m[2].slice(0,16));
    const signature=m[1]==='png'?header.startsWith('\x89PNG\r\n\x1a\n'):m[1]==='jpeg'?header.startsWith('\xFF\xD8\xFF'):header.startsWith('RIFF')&&header.slice(8,12)==='WEBP';
    return signature?value:undefined;
  }catch{return undefined;}
}
export function matchProfileExportName(name:string) {
    const safe=Array.from(name.replace(/[\\\/:*?"<>|\u0000-\u001F\u007F]/g,'_').replace(/[\s.]+$/g,'').trim()).slice(0,40).join('');
  return '匹配角色_'+(safe||'未命名')+'.json';
}
interface SourceCard {name?:string;description?:string;firstMessage?:string;personality?:string;scenario?:string;avatar?:string}
const trim=(v:unknown,n:number)=>typeof v==='string'?v.trim().slice(0,n):'';
export function mapTavernToMatch(card:SourceCard,id = newMatchCustomId()) {
  const profile=normalizeMatchCustomProfile({
    id,name:trim(card.name,24),opener:trim(card.firstMessage,300)||'你好，很高兴认识你。',age:18,gender:'女',style:'慢热',
    scene:trim(card.scenario,150),voice:[trim(card.personality,240),trim(card.description,400)].filter(Boolean).join('；').slice(0,400),
  });
  if(!profile)throw new Error('酒馆卡没有有效角色名。');
  return {profile,avatar:readMatchRawAvatar(card.avatar)};
}
export function parseMatchProfileFile(raw:string,id=newMatchCustomId()) {
  if(new TextEncoder().encode(raw).byteLength>MATCH_PROFILE_FILE_LIMIT)throw new Error('角色文件过大');
  const value=JSON.parse(raw);
  if(!value||value.format!=='ycy-match-profile'||value.version!==1||!value.profile||Array.isArray(value.profile))throw new Error('不是受支持的匹配角色 JSON');
  const profile=normalizeMatchCustomProfile({...value.profile,id,avatarImageId:undefined,isCustom:true});
  if(!profile)throw new Error('角色资料不完整，或未满 18 岁');
  const avatar=readMatchRawAvatar(value.avatar);
  if(value.avatar&&!avatar)throw new Error('头像数据不是受支持的图片');
  return {profile,avatar};
}
export async function serializeMatchProfileFile(profile:MatchProfile) {
  const normalized=normalizeMatchCustomProfile(profile);
  if(!normalized)throw new Error('请先填写有效的角色资料');
  const avatar=normalized.avatarImageId?await loadMatchImage(normalized.avatarImageId):undefined;
  return JSON.stringify({format:'ycy-match-profile',version:1,profile:{...normalized,avatarImageId:undefined},avatar:avatar??undefined},null,2);
}
export async function prepareMatchImportedAvatar(data?:string) {
  if(!data)return undefined;
  const valid=readMatchRawAvatar(data);
  if(!valid)throw new Error('头像格式无效');
  const comma=valid.indexOf(',');
  const payload=atob(valid.slice(comma+1));
  const bytes=Uint8Array.from(payload,c=>c.charCodeAt(0));
  const compressed=await prepareMatchImage(new Blob([bytes],{type:valid.slice(5,valid.indexOf(';'))}));
  if(!normalizeMatchImage(compressed))throw new Error('头像压缩后仍不可保存');
  return compressed;
}


export function cloneMatchProfileAsCustom(source:MatchProfile):MatchProfile {
 const suffix='·自订';
 return {id:newMatchCustomId(),isCustom:true,name:Array.from(source.name.trim()).slice(0,24-suffix.length).join('')+suffix,
   gender:source.gender,presentation:source.presentation,age:source.age,style:source.style,color:source.color,
   avatar:[...source.avatar],avatarAtlas:source.isCustom?source.avatarAtlas:true,
   scene:source.scene,voice:source.voice,opener:source.opener,sampleReplies:[...source.sampleReplies]};
}
