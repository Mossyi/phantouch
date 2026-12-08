import type {LLMConfig} from '../../types';
import type {MatchProfile} from './matchProfiles';
import {appendMatchMessage,makeMatchMessage,trackMatchMilestones,type MatchRoom} from './matchRooms';
import {findMatchQuizTheme,matchQuizSummary,normalizeMatchCompletedQuizzes,normalizeMatchQuizMeta,scoreMatchQuiz,type MatchQuizMeta} from './matchQuizData';
export * from './matchQuizData';

export function offlineMatchQuizAnswers(themeId:unknown,profile:Pick<MatchProfile,'id'|'style'>){
 const theme=findMatchQuizTheme(themeId);
 if(!theme)throw new Error('未知的默契测试主题。');
 let seed=2166136261;
 for(const ch of profile.id+'|'+profile.style+'|'+theme.id)seed=Math.imul(seed^ch.charCodeAt(0),16777619);
 return theme.questions.map(({options},i)=>options[((seed>>>((i*5)%30))+i)%options.length]);
}
export async function evaluateMatchQuiz(themeId:unknown,userAnswers:readonly string[],profile:MatchProfile,room:MatchRoom,config:LLMConfig,signal:AbortSignal){
 const theme=findMatchQuizTheme(themeId),fallback=offlineMatchQuizAnswers(themeId,profile);
 scoreMatchQuiz(themeId,userAnswers,fallback,''); // Validate all five choices before making a request.
 if(signal.aborted)throw new Error('默契测试已取消。');
 const fallbackVerdict:Record<MatchProfile['style'],string>={
  '强势':'相同的先记住，剩下那几题我想听听你怎么选的。','直球':'我就直说了，答案不一样的那几题反而让我想多聊两句。',
  '试探':'有几题像在互相猜心思，要不要挑一题告诉我理由？','有点坏':'别只盯着分数看，我更好奇你为什么没选我那一项。',
  '慢热':'有些选择比想象中接近，剩下的可以慢慢讲。','想被调教':'有几题让我更想听你说说自己的想法。'
 };
 const offline=()=>scoreMatchQuiz(themeId,userAnswers,fallback,fallbackVerdict[profile.style]);
 const {requestMatchAuxiliary,matchCharacterBrief}=await import('./matchAuxiliary');
 const reply=await requestMatchAuxiliary(config,signal,'按该成年虚构角色偏好独立回答五题，仅用给出的选项原文。不要猜测或引用用户的真实日期、星期和时刻。返回 {"answers":["选项1","选项2","选项3","选项4","选项5"],"verdict":"一句自然点评"}。',{
   character:matchCharacterBrief(profile),questions:theme!.questions
 },room.settings?.connectionProfileId).catch(()=>null);
 if(signal.aborted)throw new Error('默契测试已取消。');
 if(!Array.isArray(reply?.answers))return offline();
 try{return scoreMatchQuiz(themeId,userAnswers,reply.answers,reply.verdict);}catch{return offline();}
}
export function applyMatchQuizResult(room:MatchRoom,value:MatchQuizMeta,at=Date.now()){
 const quiz=normalizeMatchQuizMeta(value);
 if(!quiz)throw new Error('默契结果无效，请重新答题。');
 const done=normalizeMatchCompletedQuizzes(room.completedQuizIds),rewarded=!done.includes(quiz.themeId);
 const message={...makeMatchMessage('user',matchQuizSummary(quiz)),timestamp:at,quizMeta:quiz};
 const affinity=Math.max(0,Math.min(100,room.affinity??10));
 return {room:trackMatchMilestones(room,{...appendMatchMessage(room,message),
  affinity:rewarded?Math.min(100,affinity+3):room.affinity,completedQuizIds:rewarded?[...done,quiz.themeId]:done},at,'quiz'),rewarded};
}
