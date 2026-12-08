import type {MatchMilestone,MatchRoom} from './matchRooms';

export const MATCH_QUESTS=[
 {id:'chat_3',event:'chat',goal:3,label:'完成 3 轮私聊'},
 {id:'react_1',event:'react',goal:1,label:'给一条回复点回应'},
 {id:'moment_interact',event:'moment',goal:1,label:'给一条动态点赞或评论'},
 {id:'play_1',event:'play',goal:1,label:'体验一次情景、命运或约会'},
 {id:'gift_or_promise',event:'gift',goal:1,label:'送份礼物或立一个约定'},
 {id:'bookmark_or_quote',event:'bookmark',goal:1,label:'收藏金句或标记章节'},
] as const;
export type MatchQuestId=typeof MATCH_QUESTS[number]['id'];
export type MatchQuestEvent=typeof MATCH_QUESTS[number]['event'];
type QuestCount=Partial<Record<MatchQuestId,number>>;
type QuestTargets=Partial<Record<MatchQuestId,string>>;
export interface MatchDailyQuestsState {
 version:1;day:string;progress:QuestCount;claimed:QuestTargets;pending:QuestTargets;
 lastCompletedDay?:string;streak:number;collapsed:boolean;
}
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const roomId=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9_-]{1,80}$/i.test(v)&&!Object.prototype.hasOwnProperty.call(Object.prototype,v);
function serialDay(s:unknown):number{
 if(typeof s!=='string'||!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(s))return NaN;
 const date=new Date(s+'T00:00:00.000Z'),ms=date.getTime();
 return Number.isFinite(ms)&&date.toISOString().slice(0,10)===s?ms/86_400_000:NaN;
}
export const getMatchQuestDay=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function matchDailyQuestSelection(day:string){
 if(!Number.isFinite(serialDay(day)))throw new Error('本地日期无效。');
 let seed=2166136261;
 for(const ch of day)seed=Math.imul(seed^ch.charCodeAt(0),16777619);
 const pool=[...MATCH_QUESTS];
 for(let i=pool.length-1;i>0;i--){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;const j=(seed>>>0)%(i+1);[pool[i],pool[j]]=[pool[j],pool[i]];}
 return pool.slice(0,3);
}
export function normalizeMatchDailyQuests(value:unknown):MatchDailyQuestsState|undefined{
 if(!plain(value)||value.version!==1||typeof value.day!=='string'||!Number.isFinite(serialDay(value.day))||
  !plain(value.progress)||!plain(value.claimed)||!plain(value.pending)||typeof value.collapsed!=='boolean'||
  typeof value.streak!=='number'||!Number.isSafeInteger(value.streak)||value.streak<0)return;
 const day=value.day,selected=matchDailyQuestSelection(day),byId=new Map<string,typeof MATCH_QUESTS[number]>(selected.map(q=>[q.id,q]));
 const {progress,claimed,pending}=value;
 for(const [id,count] of Object.entries(progress)){
  const quest=byId.get(id);if(!quest||typeof count!=='number'||!Number.isInteger(count)||count<0||count>quest.goal)return;
 }
 for(const record of [claimed,pending])for(const [id,target] of Object.entries(record)){
  const quest=byId.get(id);if(!quest||!roomId(target)||progress[id]!==quest.goal||(record===pending&&Object.prototype.hasOwnProperty.call(claimed,id)))return;
 }
 const last=value.lastCompletedDay,streak=value.streak;
 if(last!==undefined&&(typeof last!=='string'||!Number.isFinite(serialDay(last))||last>day))return;
 if((!!last)!==(streak>0))return;
 return {version:1,day,progress:{...progress},claimed:{...claimed},pending:{...pending},lastCompletedDay:last as string|undefined,streak,collapsed:value.collapsed};
}
export function resolveMatchQuestDay(state:MatchDailyQuestsState|undefined,day:string):MatchDailyQuestsState{
 if(!Number.isFinite(serialDay(day)))throw new Error('本地日期无效。');
 // Never rewind a durable day if the device clock moves backwards.
 if(state&&state.day>=day)return state;
 const adjacent=state?.lastCompletedDay&&serialDay(day)-serialDay(state.lastCompletedDay)===1;
 return {version:1,day,progress:{},claimed:{},pending:{},lastCompletedDay:adjacent?state.lastCompletedDay:undefined,streak:adjacent?state.streak:0,collapsed:state?.collapsed??true};
}
export function recordMatchQuestProgress(state:MatchDailyQuestsState|undefined,eventKind:MatchQuestEvent,day=getMatchQuestDay()){
 const next=resolveMatchQuestDay(state,day);
 if(next.day!==day)return next;
 const quest=matchDailyQuestSelection(day).find(q=>q.event===eventKind);
 const old=quest?next.progress[quest.id]??0:0;
 if(!quest||old>=quest.goal)return next;
 const reached=old+1===quest.goal;
 return {...next,progress:{...next.progress,[quest.id]:old+1},...(reached&&next.lastCompletedDay!==day?{lastCompletedDay:day,streak:next.streak+1}:{})};
}
export function matchQuestReceipt(day:string,id:MatchQuestId){return day+':'+id;}
export function normalizeMatchQuestReceipts(value:unknown):string[]{
 if(!Array.isArray(value))return [];
 return [...new Set(value.filter((item):item is string=>typeof item==='string'&&Number.isFinite(serialDay(item.split(':')[0]))&&MATCH_QUESTS.some(q=>item===matchQuestReceipt(item.split(':')[0],q.id))))].slice(-16);
}
export function claimMatchQuestReward(state:MatchDailyQuestsState,questId:MatchQuestId,targetProfileId:string,room:MatchRoom,day=getMatchQuestDay()){
 const quest=matchDailyQuestSelection(state.day).find(q=>q.id===questId);
 if(state.day!==day||!quest||state.progress[questId]!==quest.goal)throw new Error('该任务尚未完成或不属于当天。');
 if(!roomId(targetProfileId)||room.profileId!==targetProfileId)throw new Error('请选择已结识的房间。');
 if(state.claimed[questId])throw new Error('这项奖励已领取。');
 if(state.pending[questId]&&state.pending[questId]!==targetProfileId)throw new Error('这项奖励正在入账，请选择原来的房间重试。');
 const receipt=matchQuestReceipt(day,questId),seen=normalizeMatchQuestReceipts(room.dailyQuestRewards);
 const affinity=Math.max(0,Math.min(100,Number.isFinite(room.affinity)?room.affinity!:10));
 const nextAffinity=Math.min(100,affinity+2);
 const applyMilestones=(base:MatchRoom):MatchRoom=>{
  const at=Date.now();
  const items:MatchMilestone[]=Array.isArray(base.milestones)?[...base.milestones]:[];
  const add=(kind:MatchMilestone['kind'],date=at)=>{if(items.length<24&&!items.some(m=>m.kind===kind))items.push({kind,at:date});};
  add('first',base.messages[0]?.timestamp??at);
  for(const [n,kind] of [[18,'stage18'],[35,'stage35'],[60,'stage60'],[85,'stage85']] as const){
   if(affinity<n&&nextAffinity>=n)add(kind);
  }
  return {...base,milestones:items};
 };
 const next=seen.includes(receipt)?room:applyMilestones({...room,affinity:nextAffinity,dailyQuestRewards:[...seen,receipt].slice(-16)});
 const pending={...state.pending};delete pending[questId];
 return {room:next,state:{...state,pending,claimed:{...state.claimed,[questId]:targetProfileId}}};
}


export function sameMatchQuestState(a:MatchDailyQuestsState|undefined,b:MatchDailyQuestsState){
 return !!a&&a.day===b.day&&a.streak===b.streak&&a.collapsed===b.collapsed&&MATCH_QUESTS.every(({id})=>
  (a.progress[id]??0)===(b.progress[id]??0)&&a.claimed[id]===b.claimed[id]&&a.pending[id]===b.pending[id]);
}
