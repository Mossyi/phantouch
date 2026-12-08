import type {MatchMessage,MatchRoom} from './matchRooms';
export function normalizeMatchBookmark(value:unknown):string|undefined{
 if(typeof value!=='string')return;
 return Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').trim().replace(/\s+/g,' ')).slice(0,24).join('').trim()||undefined;
}
export function canBookmarkMatchMessage(m:MatchMessage){
 return !!(m.content.trim()||m.bookmarkOnly||m.imageKind||m.callMeta||m.gift||m.fateMeta);
}
export function setMatchMessageBookmark(room:MatchRoom,messageId:string,label:unknown):MatchRoom{
 const bookmark=normalizeMatchBookmark(label),message=room.messages.find(m=>m.id===messageId);
 if(!message||(!canBookmarkMatchMessage(message)&&bookmark)||bookmark===message.bookmark)return room;
 if(message.bookmarkOnly&&!bookmark){
  const messages=room.messages.filter(m=>m!==message);
  return messages.length?{...room,messages}:room;
 }
 return {...room,messages:room.messages.map(m=>m===message?{...m,bookmark}:m)};
}
export function listMatchBookmarks(messages:readonly MatchMessage[],query=''){
 const fold=(s:string)=>s.normalize('NFKC').toLowerCase();
 const words=fold(query).trim().split(/\s+/).filter(Boolean);
 return messages.filter(m=>{const label=normalizeMatchBookmark(m.bookmark);return !!label&&words.every(word=>fold(label+' '+m.content).includes(word));});
}
export function matchBookmarkChapters(messages:readonly MatchMessage[]):Record<string,string>{
 return Object.fromEntries(listMatchBookmarks(messages).map(m=>[m.id,normalizeMatchBookmark(m.bookmark)!]));
}
