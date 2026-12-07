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


export function matchSwipeShortcut(key:string):'skip'|'chat'|'favorite'|'undo'|null {
  switch(key.toLowerCase()){case 'arrowleft':return 'skip';case 'arrowright':return 'chat';case 'arrowup':return 'favorite';case 'backspace':case 'z':return 'undo';default:return null;}
}


export interface MatchPromise {id:string;title:string;done:boolean;createdAt:number;doneAt?:number}
export const MAX_MATCH_PROMISES=20;
const socialClean=(value:unknown,max:number)=>typeof value==='string'?Array.from(value.trim()).slice(0,max).join(''):'';
const localStamp=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=8.64e15?value:undefined;
export function normalizeMatchPromises(value:unknown):MatchPromise[] {
 if(!Array.isArray(value))return [];
 const seen=new Set<string>(),titles=new Set<string>(),result:MatchPromise[]=[];
 for(const entry of value){
   if(!entry||typeof entry.id!=='string'||!/^[a-z0-9_-]{1,80}$/i.test(entry.id)||seen.has(entry.id))continue;
   const title=socialClean(entry.title,120),key=title.normalize('NFKC').toLowerCase();
   if(!title||titles.has(key))continue;
   seen.add(entry.id);titles.add(key);
   const createdAt=localStamp(entry.createdAt)??0,doneAt=localStamp(entry.doneAt)??(entry.done===true?createdAt:undefined);
   result.push({id:entry.id,title,done:entry.done===true,createdAt,...(doneAt!==undefined?{doneAt}:{})});
   if(result.length===MAX_MATCH_PROMISES)break;
 }
 return result;
}
export type MatchPromiseAction={kind:'add';titles:readonly string[]}|{kind:'toggle';id:string}|{kind:'remove';id:string}|{kind:'edit';id:string;title:string};
export interface MatchFate {kind:'coin'|'dice'|'draw';result:string;prompt?:string}
export const MATCH_FATE_NAMES={coin:'抛硬币',dice:'命运骰子',draw:'心动抽签'} as const;
export const MATCH_DRAW_PRESETS=[
 {name:'破冰互动',options:['交换一句夸奖','分享一首歌','讲件好笑的事']},
 {name:'心动话题',options:['说说理想约会','给对方起个绰号','用三个词形容现在']},
 {name:'约会去哪',options:['海边散步','深夜咖啡馆','一起看场电影']},
] as const;
export function normalizeMatchFate(value:unknown):MatchFate|undefined {
 if(!value||typeof value!=='object')return;
 const raw=value as Partial<MatchFate>;
 if(raw.kind!=='coin'&&raw.kind!=='dice'&&raw.kind!=='draw')return;
 const result=socialClean(raw.result,80),prompt=socialClean(raw.prompt,160);
 if(!result||raw.kind==='coin'&&!['正面','反面'].includes(result)||raw.kind==='dice'&&!/^[1-6]$/.test(result))return;
 return {kind:raw.kind,result,...(prompt?{prompt}:{})};
}
export function rollMatchFate(kind:MatchFate['kind'],prompt='',options:readonly string[]=[],random=Math.random):MatchFate {
 const choices=kind==='coin'?['正面','反面']:kind==='dice'?['1','2','3','4','5','6']:[...new Set(options.map(v=>socialClean(v,80)).filter(Boolean))];
 if(choices.length<2||choices.length>6)throw new Error('请输入 2–6 个不同选项。');
 const r=random();
 const index=Number.isFinite(r)?Math.max(0,Math.min(choices.length-1,Math.floor(r*choices.length))):0;
 const result=normalizeMatchFate({kind,result:choices[index],prompt});
 if(!result)throw new Error('道具结果不合法。');
 return result;
}
