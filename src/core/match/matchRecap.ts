import type {LLMConfig} from '../../types';
import type {MatchProfile} from './matchProfiles';
import {buildMatchAuxiliaryContext,getMatchAffinityStage,MATCH_MILESTONE_NAMES,type MatchRoom} from './matchRooms';
import {normalizeMatchRecap} from './matchRecapModel';

function recapFacts(room:MatchRoom) {
 return {stage:getMatchAffinityStage(room.affinity).label,
    milestones:(room.milestones??[]).map(m=>MATCH_MILESTONE_NAMES[m.kind]).filter(Boolean),
    promises:(room.promises??[]).filter(m=>m.done).slice(-3).map(m=>m.title),
    secrets:(room.secrets??[]).slice(-4).map(m=>m.text),date:room.dateRecap};
}
export function offlineMatchRecap(profile:MatchProfile,room:MatchRoom,updatedAt=Date.now()){
 const f=recapFacts(room),name=room.settings?.remarkName||profile.name;
 const clipped=(value:string,n:number)=>Array.from(value).slice(0,n).join('');
 const facts=[f.date?clipped(f.date,45):'',f.promises.length?'两人也兑现了「'+clipped(f.promises.at(-1)!,24)+'」，把随口一说变成真的约定。':'',
   f.secrets.length?'在愿意坦白的时候，也说出过一直藏在心里的那点小心事。':'',
   f.milestones.length>1?'相处中还有值得记住的小事：'+f.milestones.slice(-3).join('、')+'。':''].filter(Boolean);
 return normalizeMatchRecap({title:'与'+name+'的相处小记',updatedAt,summary:'从一声普通的招呼开始，你和'+name+'慢慢找到了相处的节奏。现在的关系是「'+f.stage+'」，不必急着替它下定义。'+facts.join('')+'有些话说得很短，有些话多想了一会儿才发出去。比起一句热闹的承诺，更难得的是愿意听完对方的话，记住那些看起来不重要的小事。偶尔停顿也不必立刻填满，已经说出口的就好好留着，还没讲完的，就等想聊的时候慢慢往下说。下一段不需要照着上一段重来，从彼此愿意继续听的那句话开始就好。'})!;
}
export async function generateMatchRecap(profile:MatchProfile,room:MatchRoom,config:LLMConfig,signal:AbortSignal,at=Date.now()){
 const {requestMatchAuxiliary,matchCharacterBrief}=await import('./matchAuxiliary');
 const data=await requestMatchAuxiliary(config,signal,'撰写成年虚构角色与用户的关系演进小传，只根据已有事实，不猜测设备时间、日历日期、星期或时长，不写附件数据。叙述 150–300 字，返回 {"title":"标题","summary":"小传"}。',{
    profile:matchCharacterBrief(profile),relationship:recapFacts(room),dialogue:buildMatchAuxiliaryContext(profile,room,12)
 },room.settings?.connectionProfileId).catch(()=>null);
 if(signal.aborted)throw new Error('已取消生成小传。');
 const normalized=normalizeMatchRecap({...data,updatedAt:at});
 return normalized&&Array.from(normalized.summary).length>=150?normalized:offlineMatchRecap(profile,room,at);
}
