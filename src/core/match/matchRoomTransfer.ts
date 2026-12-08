import {normalizeMatchCompletedQuizzes} from './matchQuizData';
import {normalizeMatchBookmark} from './matchBookmarks';
export {matchRoomExportFileName} from './matchPresentation';
import type {MatchProfile} from './matchProfiles';
import {parseMatchRooms,type MatchRoom} from './matchRooms';

export const MAX_MATCH_ROOM_FILE_BYTES=2*1024*1024;
const FORMAT='ycy-match-room';
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const assertSize=(s:string)=>{if(s.length>MAX_MATCH_ROOM_FILE_BYTES||new TextEncoder().encode(s).byteLength>MAX_MATCH_ROOM_FILE_BYTES)throw new Error('房间 JSON 不能超过 2 MB。');};
const localKeys=new Set(['innerThought','translation','dailyQuestRewards','wallpaperImageId','imageKind','aiImageContext','toolCalls','swipeToolCalls','connectionProfileId','voiceId']);
const scrub=(value:unknown,depth=0):unknown=>depth>12?undefined:typeof value==='string'?value.replace(/\bdata:[^;\s,]{1,128};base64,[\w+/=%-]*/gi,'[附件未包含在备份中]'):Array.isArray(value)?value.map(v=>scrub(v,depth+1)):plain(value)?Object.fromEntries(Object.entries(value).filter(([k])=>!localKeys.has(k)).map(([k,v])=>[k,scrub(v,depth+1)])):value;

function project(room:MatchRoom,importing=false){
 const groupKeys=new Map<string,string>();
 const projected={
  ...room,profileId:room.profileId,settings:{...room.settings,hardwareEnabled:false},
  messages:room.messages.filter(m=>m.bookmarkOnly?!!normalizeMatchBookmark(m.bookmark):m.imageKind!=='generated'||!!m.aiImageContext||!!normalizeMatchBookmark(m.bookmark)).map((m,i)=>{
   const id=importing?(globalThis.crypto?.randomUUID?.()??'import_'+i+'_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,12)):'backup_'+i;
   const bookmark=normalizeMatchBookmark(m.bookmark);
   if(m.bookmarkOnly||(m.imageKind==='generated'&&!m.aiImageContext)){
    return {id,role:'assistant' as const,content:'',timestamp:m.timestamp,bookmark,bookmarkOnly:true};
   }
   if(m.replyGroupId&&!groupKeys.has(m.replyGroupId))groupKeys.set(m.replyGroupId,id);
   return {...m,id,bookmark,replyGroupId:m.replyGroupId?groupKeys.get(m.replyGroupId):undefined,content:m.content|| (m.imageKind?'[图片未包含在备份中]':'')};
  }),
 };
 return scrub(projected);
}
export function serializeMatchRoom(profile:MatchProfile,room:MatchRoom){
 if(room.profileId!==profile.id)throw new Error('房间与角色不匹配。');
 const raw=JSON.stringify({format:FORMAT,version:1,profileId:profile.id,profileName:profile.name,exportedRoom:project(room)});
 assertSize(raw);
 return raw;
}
export function parseMatchRoomTransfer(raw:string,profile:MatchProfile):MatchRoom{
 assertSize(raw);
 let payload:unknown;
 try{payload=JSON.parse(raw);}catch{throw new Error('不是有效的房间 JSON。');}
 if(!plain(payload)||payload.format!==FORMAT||payload.version!==1||typeof payload.profileName!=='string'||!plain(payload.exportedRoom)||
  !Array.isArray(payload.exportedRoom.messages)||!payload.exportedRoom.messages.every(m=>plain(m)&&typeof m.id==='string'&&typeof m.content==='string'&&typeof m.timestamp==='number'&&Number.isFinite(m.timestamp)&&Math.abs(m.timestamp)<=8.64e15&&(m.role==='user'||m.role==='assistant')))
  throw new Error('不支持这个单房存档格式。');
 if(payload.profileId!==profile.id||payload.exportedRoom.profileId!==profile.id)throw new Error('此存档不属于当前角色。');
 const normalized=parseMatchRooms(JSON.stringify({[profile.id]:project(payload.exportedRoom as unknown as MatchRoom,true)}),[profile])[profile.id];
 if(!normalized||(!normalized.messages.length&&payload.exportedRoom.messages.length))throw new Error('没有可恢复的文本消息。');
 return normalized;
}


/** Protect the current timeline before permitting a destructive room replacement. */
export async function prepareMatchRoomImport(original:MatchRoom,incoming:MatchRoom,alive:()=>boolean,confirmFull:()=>boolean,onCheckpoint?:(id:string)=>void):Promise<MatchRoom>{
 if(original.profileId!==incoming.profileId)throw new Error('存档不属于当前角色。');
 if(original.messages.length){
  const branches=await import('./matchBranches'),existing=await branches.loadMatchBranches(original.profileId);
  if(!alive())throw new Error('当前会话已变化，未导入。');
  if(existing.length>=branches.MAX_MATCH_BRANCHES){
   if(!confirmFull())throw new Error('已取消导入。');
  }else{
   const checkpoint=await branches.addMatchBranch(original,'导入前主线');
   onCheckpoint?.(checkpoint.id);
  }
 }
 if(!alive())throw new Error('当前会话已变化，未导入。');
 return {...incoming,completedQuizIds:normalizeMatchCompletedQuizzes([...(original.completedQuizIds??[]),...(incoming.completedQuizIds??[])]),dailyQuestRewards:original.dailyQuestRewards,pinned:original.pinned,draft:original.draft,unread:false,settings:{...incoming.settings,hardwareEnabled:false}};
}
