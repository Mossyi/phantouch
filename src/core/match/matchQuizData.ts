export const MATCH_QUIZ_THEMES=[
 {id:'love',title:'恋爱默契',questions:[
  {question:'怎样度过理想的约会？',options:['散步聊天','一起探店','待在家做饭']},
  {question:'想念对方时会怎么做？',options:['直接说想你','分享一件小事','发个表情试探']},
  {question:'有小分歧时更喜欢？',options:['马上说开','冷静后再聊']},
  {question:'什么最让你心动？',options:['被认真记住','突然收到惊喜','并肩做件小事']},
  {question:'下一次见面最想？',options:['重温旧地方','一起探索新地方']},
 ]},
 {id:'night',title:'深夜偏好',questions:[
  {question:'夜里放松最喜欢？',options:['听歌','散步','读点东西']},
  {question:'想找人说话时会？',options:['发语音','打几行字','发张有趣的图']},
  {question:'夜宵会怎么选？',options:['热汤面','甜点','不吃，喝点水']},
  {question:'理想的夜间背景声？',options:['雨声','电台','安静']},
  {question:'聊天快结束时会？',options:['直接道晚安','留个话题下次说']},
 ]},
 {id:'spark',title:'暧昧试探',questions:[
  {question:'收到一句大胆夸奖会？',options:['直球回敬','笑着打趣','先观察一下']},
  {question:'你最容易记住对方的？',options:['一句话','一个小动作','一个小习惯']},
  {question:'两人之间有点紧张时会？',options:['开个玩笑','坦白说紧张','慢慢聊别的']},
  {question:'更喜欢哪种邀约？',options:['直说想见面','先分享一个有趣地点']},
  {question:'最舒服的相处节奏？',options:['慢慢熟起来','合拍就主动一点']},
 ]},
] as const;

export type MatchQuizThemeId=(typeof MATCH_QUIZ_THEMES)[number]['id'];
export type MatchQuizMeta={themeId:MatchQuizThemeId;themeTitle:string;score:number;matchedCount:number;total:number;verdict:string;pairs:{question:string;userChoice:string;aiChoice:string;same:boolean}[]};
export const findMatchQuizTheme=(id:unknown)=>MATCH_QUIZ_THEMES.find(t=>t.id===id);
export const normalizeMatchCompletedQuizzes=(value:unknown):MatchQuizThemeId[]=>Array.isArray(value)?MATCH_QUIZ_THEMES.filter(t=>value.includes(t.id)).map(t=>t.id):[];
const clean=(value:unknown,max:number)=>typeof value==='string'?Array.from(value.trim().replace(/[\u0000-\u001f\u007f]/g,' ')).slice(0,max).join('').trim():'';
export function scoreMatchQuiz(themeId:unknown,userAnswers:readonly unknown[],aiAnswers:readonly unknown[],verdict:unknown):MatchQuizMeta{
 const theme=findMatchQuizTheme(themeId);
 if(!theme||userAnswers.length!==theme.questions.length||aiAnswers.length!==theme.questions.length)throw new Error('请先完成全部 5 道题。');
 const pairs=theme.questions.map(({question,options},i)=>{
  const choices:readonly string[]=options,u=userAnswers[i],p=aiAnswers[i];
  if(typeof u!=='string'||typeof p!=='string'||!choices.includes(u)||!choices.includes(p))throw new Error('答题选项不在题库内。');
  return {question,userChoice:u,aiChoice:p,same:u===p};
 });
 const matchedCount=pairs.filter(p=>p.same).length;
 return {themeId:theme.id,themeTitle:theme.title,total:pairs.length,matchedCount,score:Math.round(matchedCount*100/pairs.length),pairs,
  verdict:clean(verdict,120)||'相同的选择值得会心一笑，不同的也正好拿来聊聊。'};
}
export function normalizeMatchQuizMeta(value:unknown):MatchQuizMeta|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return;
 const m=value as Partial<MatchQuizMeta>,theme=findMatchQuizTheme(m.themeId);
 if(!theme||!Array.isArray(m.pairs)||m.pairs.length!==theme.questions.length||m.pairs.some((p,i)=>!p||p.question!==theme.questions[i].question))return;
 try{return scoreMatchQuiz(m.themeId,m.pairs.map(p=>p.userChoice),m.pairs.map(p=>p.aiChoice),m.verdict);}catch{return;}
}
export function matchQuizSummary(quiz:MatchQuizMeta){
 return '刚完成《'+quiz.themeTitle+'》测试，默契度 '+quiz.score+'%。'
  + quiz.pairs.map(p=>p.same?p.question+' 一致：'+p.userChoice:p.question+' 我选「'+p.userChoice+'」，你选「'+p.aiChoice+'」').join('；');
}
