import {readLargeTavernValueAsync,writeLargeTavernValueAsync} from '../tavern/tavernLargeStorage';
import {claimMatchQuestReward,getMatchQuestDay,normalizeMatchDailyQuests,recordMatchQuestProgress,resolveMatchQuestDay,type MatchDailyQuestsState,type MatchQuestEvent,type MatchQuestId} from './matchQuestState';
import type {MatchRoom} from './matchRooms';
export * from './matchQuestState';
export const MATCH_DAILY_QUESTS_KEY='ycy_match_daily_quests_v1',MATCH_DAILY_QUESTS_EVENT='match:daily-quests';
let tail:Promise<unknown>=Promise.resolve();
function serialized<T>(task:()=>Promise<T>){
 const job=tail.then(async()=>typeof navigator!=='undefined'&&navigator.locks?await navigator.locks.request(MATCH_DAILY_QUESTS_KEY,task):await task());
 tail=job.catch(()=>undefined);return job;
}
export function parseMatchDailyQuests(raw:string|null,day=getMatchQuestDay()){
 let data:unknown;try{data=raw?JSON.parse(raw):undefined;}catch{}
 return resolveMatchQuestDay(normalizeMatchDailyQuests(data),day);
}
const read=async(day=getMatchQuestDay())=>parseMatchDailyQuests(await readLargeTavernValueAsync(MATCH_DAILY_QUESTS_KEY),day);
async function write(state:MatchDailyQuestsState){
 if(!(await writeLargeTavernValueAsync(MATCH_DAILY_QUESTS_KEY,JSON.stringify(state))).persisted)throw new Error('每日清单未能保存，请稍后重试。');
 if(typeof window!=='undefined')window.dispatchEvent(new Event(MATCH_DAILY_QUESTS_EVENT));
 return state;
}
export function loadMatchDailyQuests(){return serialized(()=>read());}
export function setMatchQuestsCollapsed(collapsed:boolean){return serialized(async()=>write({...await read(),collapsed}));}
export function recordMatchQuestEvent(event:MatchQuestEvent,day=getMatchQuestDay()){
 return serialized(async()=>{const state=await read(day),next=recordMatchQuestProgress(state,event,day);return next===state?state:write(next);});
}
export function redeemMatchDailyQuest(id:MatchQuestId,target:string,getRoom:()=>MatchRoom|undefined,persistRoom:(old:MatchRoom,next:MatchRoom)=>Promise<void>){
 const day=getMatchQuestDay();
 return serialized(async()=>{
  let state=await read(day);
  let live=getRoom();if(!live)throw new Error('请选择已结识的房间。');
  claimMatchQuestReward(state,id,target,live,day); // validate eligibility before reserving anything
  if(!state.pending[id])state=await write({...state,pending:{...state.pending,[id]:target}});
  live=getRoom();if(!live)throw new Error('房间已变化。原预留目标未更改。');
  const next=claimMatchQuestReward(state,id,target,live,day);
  if(next.room!==live)await persistRoom(live,next.room);
  // If this final write fails, retry is restricted to the reserved room and the room receipt prevents a second reward.
  return write(next.state);
 });
}
