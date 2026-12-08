import {getMatchQuestDay,type MatchQuestEvent} from './matchQuestState';
export function signalMatchQuest(event:MatchQuestEvent){
 const day=getMatchQuestDay();
 void import('./matchDailyQuests').then(m=>m.recordMatchQuestEvent(event,day)).catch(()=>undefined);
}
