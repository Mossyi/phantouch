import type {MatchProfile} from './matchProfiles';
import type {MatchRoom} from './matchRooms';

export function normalizeMatchAltOpeners(input:unknown,main:string):string[]{
 if(!Array.isArray(input))return [];
 const key=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 const used=new Set([key(main)]),out:string[]=[];
 for(const raw of input){
  if(typeof raw!=='string')continue;
  const line=Array.from(raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g,' ').trim()).slice(0,300).join('').trim();
  const norm=key(line);if(!norm||used.has(norm))continue;
  used.add(norm);out.push(line);if(out.length>=4)break;
 }
 return out;
}
export function matchOpeningOptions(room:MatchRoom,profile:MatchProfile):string[]{
 const first=room.messages[0];
 if(!profile.isCustom||room.hasStarted||room.messages.length!==1||!first||first.role!=='assistant'
   ||first.imageKind||first.callMeta||first.gift||first.fateMeta||first.toolCalls?.length||first.swipes?.length)return [];
 const options=[profile.opener,...normalizeMatchAltOpeners(profile.altOpeners,profile.opener)];
 return options.length>1&&options.includes(first.content)?options:[];
}
export function cycleMatchRoomOpener(room:MatchRoom,profile:MatchProfile,delta:number):MatchRoom{
 const options=matchOpeningOptions(room,profile);if(!options.length||!Number.isInteger(delta))return room;
 const first=room.messages[0],index=options.indexOf(first.content);
 const content=options[((index+delta)%options.length+options.length)%options.length];
 return content===first.content?room:{...room,messages:[{...first,content,innerThought:undefined,translation:undefined}]};
}
