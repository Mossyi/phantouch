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
function removePendingForRoom(state:MatchDailyQuestsState,target:string){
 const pending={...state.pending};
 for(const key of Object.keys(pending) as MatchQuestId[])if(pending[key]===target)delete pending[key];
 return Object.keys(pending).length===Object.keys(state.pending).length?state:{...state,pending};
}
export function clearMatchQuestReservations(profileId:string){
 return serialized(async()=>{const state=await read(),next=removePendingForRoom(state,profileId);if(next!==state)await write(next);});
}
export function redeemMatchDailyQuest(id:MatchQuestId,target:string,getRoom:(profileId:string)=>MatchRoom|undefined,persistRoom:(old:MatchRoom,next:MatchRoom)=>Promise<void>){
 const day=getMatchQuestDay();
 return serialized(async()=>{
  let state=await read(day);
  const clearMissingTarget=async(roomId:string)=>{const next=removePendingForRoom(state,roomId);if(next!==state)state=await write(next);};
  const reserved=state.pending[id];
  if(reserved&&reserved!==target&&!getRoom(reserved))await clearMissingTarget(reserved);
  let live=getRoom(target);if(!live){await clearMissingTarget(target);throw new Error('请选择已结识的房间。');}
  claimMatchQuestReward(state,id,target,live,day); // validate eligibility before reserving anything
  if(!state.pending[id])state=await write({...state,pending:{...state.pending,[id]:target}});
  live=getRoom(target);if(!live){await clearMissingTarget(target);throw new Error('房间已删除，请重新选择。');}
  const next=claimMatchQuestReward(state,id,target,live,day);
  if(next.room!==live){
   try{await persistRoom(live,next.room);}catch(error){if(!getRoom(target))await clearMissingTarget(target);throw error;}
  }
  // If this final write fails, retry is restricted to the reserved room and the room receipt prevents a second reward.
  return write(next.state);
 });
}
