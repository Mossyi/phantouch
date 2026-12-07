import type {MatchMessage,MatchRooms} from './matchRooms';
export const MATCH_GIFTS=[
 {id:'latte',emoji:'☕',name:'热拿铁'},{id:'flowers',emoji:'💐',name:'深夜花束'},
 {id:'vinyl',emoji:'💿',name:'黑胶唱片'},{id:'card',emoji:'✉️',name:'手写明信片'},
 {id:'plush',emoji:'🧸',name:'毛绒玩偶'},{id:'candle',emoji:'🕯️',name:'香薰蜡烛'},
 {id:'stars',emoji:'🌌',name:'星空灯'},{id:'box',emoji:'🎁',name:'神秘盲盒'},
] as const;
export type MatchGiftId=typeof MATCH_GIFTS[number]['id'];
export interface MatchGift {id:MatchGiftId;note?:string}
export function normalizeMatchGift(value:unknown):MatchGift|undefined {
 if(!value||typeof value!=='object')return;
 const raw=value as Partial<MatchGift>;
 const gift=MATCH_GIFTS.find(item=>item.id===raw.id);
 if(!gift)return;
 const note=typeof raw.note==='string'?Array.from(raw.note.trim()).slice(0,120).join(''):'';
 return {id:gift.id,...(note?{note}:{})};
}
export const MATCH_ROOM_TAGS={crush:'心动',night:'夜聊',story:'故事',custom:'自定义'} as const;
export type MatchRoomTag=keyof typeof MATCH_ROOM_TAGS;
export function normalizeMatchRoomTag(value:unknown):MatchRoomTag|undefined {
 return typeof value==='string'&&Object.prototype.hasOwnProperty.call(MATCH_ROOM_TAGS,value)?value as MatchRoomTag:undefined;
}
export function normalizeMatchRemark(value:unknown) {
 return typeof value==='string'?Array.from(value.replace(/[\r\n\t]+/g,' ').trim()).slice(0,20).join(''): '';
}
export interface MatchCallMeta {direction:'outgoing'|'incoming';durationSec:number;status:'connected'|'missed'|'declined'}
export function normalizeMatchCallMeta(value:unknown):MatchCallMeta|undefined {
 if(!value||typeof value!=='object')return;
 const {direction,status,durationSec}=value as Partial<MatchCallMeta>;
 if((direction!=='outgoing'&&direction!=='incoming')||(status!=='connected'&&status!=='missed'&&status!=='declined'))return;
 return {direction,status,durationSec:status==='connected'&&typeof durationSec==='number'&&Number.isFinite(durationSec)?Math.min(86400,Math.max(0,Math.floor(durationSec))):0};
}
export function estimateMatchVoiceSeconds(text:string) {
 return Math.max(2,Math.min(60,Math.round(Array.from(text.trim()).length/4.5)));
}
export const MATCH_MOODS={开心:'😊',害羞:'😳',心动:'💗',调皮:'😜',委屈:'🥺',温柔:'🌷',平静:'🍃'} as const;
export type MatchMood=keyof typeof MATCH_MOODS;
export function normalizeMatchMood(value:unknown):MatchMood|undefined {
 return typeof value==='string'&&Object.prototype.hasOwnProperty.call(MATCH_MOODS,value)?value as MatchMood:undefined;
}
const rules:readonly [MatchMood,RegExp][]=[
 ['委屈',/委屈|难过|想哭|失落|🥺|😢/],['害羞',/害羞|脸红|不好意思|😳/],
 ['心动',/心动|想你|喜欢你|心跳|❤️|💗/],['调皮',/逗你|坏笑|哼哼|😜|😉/],
 ['开心',/开心|太好了|哈哈|高兴|😂|😊/],['温柔',/慢慢来|抱抱|别着急|我陪你|🌷/],
];
export function inferMatchMood(messages:readonly MatchMessage[]) {
 for(let i=messages.length-1,n=0;i>=0&&n<4;i--){
  const m=messages[i];if(m.role!=='assistant'||m.imageKind||m.callMeta)continue;n++;
  const found=rules.find(([,pattern])=>pattern.test(m.content.slice(0,600)));
  if(found)return {label:found[0],emoji:MATCH_MOODS[found[0]]};
 }
 return {label:'平静' as const,emoji:MATCH_MOODS.平静};
}
export function markMatchRoomsRead(rooms:MatchRooms):MatchRooms {
 return Object.fromEntries(Object.entries(rooms).map(([id,room])=>[id,room.unread?{...room,unread:false}:room]));
}
export const matchSwipeDirection=(dx:number,dy:number):'skip'|'chat'|null=>Math.abs(dx)>=72&&Math.abs(dx)>Math.abs(dy)*1.35?(dx>0?'chat':'skip'):null;
export const shouldMatchQuoteSwipe=(dx:number,dy:number)=>dx>56&&dx>Math.abs(dy)*1.6;
