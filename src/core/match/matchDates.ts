import type {MatchAmbientSound} from './matchRooms';
export interface MatchDateState{scriptId:string;act:1|2|3;choices:string[]}
export type MatchDateAction={kind:'start';scriptId:string}|{kind:'choose';id:string;expected:MatchDateState}|{kind:'cancel'};
interface Choice{id:string;text:string}
interface Act{scene:string;choices:readonly Choice[]}
interface Script{id:string;title:string;ambient:MatchAmbientSound;acts:readonly [Act,Act,Act]}
const act=(scene:string,...text:string[]):Act=>({scene,choices:text.map((item,i)=>({id:String(i+1),text:item}))});
export const MATCH_DATE_SCRIPTS:readonly Script[]=[
 {id:'rain-shop',title:'雨夜便利店避雨',ambient:'rain',acts:[
  act('雨声敲着便利店窗，两人刚把湿伞收好。','请 TA 挑一杯热饮','找个靠窗的座位'),
  act('窗外倒影渐暗，老板把收音机的声音调轻。','分享一件不怕说傻的事','一起给雨声配一首歌'),
  act('雨小了，门口只剩一把伞。','共撑一把伞走一段','约好再来喝同一杯热饮')]},
 {id:'wheel',title:'午夜摩天轮',ambient:'night_forest',acts:[
  act('游乐园灯光映在缓缓升高的座舱里。','靠窗看城市灯光','请 TA 指一处最想去的地方'),
  act('座舱来到最高处，城市像铺开的一张地图。','交换一个小愿望','选一束灯光编个故事'),
  act('座舱下降，灯光在玻璃上慢慢退远。','给这一圈取个名字','把没说完的话留到下次')]},
 {id:'shore',title:'海边露营篝火',ambient:'sea',acts:[
  act('海风带着盐味，篝火刚点起来。','烤一块棉花糖','一起听一轮浪声'),
  act('火光明灭，沙滩上只剩脚印和潮水。','讲一件舍不得忘的事','把想说的话写在沙上'),
  act('篝火归于暖红，远处有微弱的光。','并肩散步后再回营地','交换一个下次露营的计划')]},
 {id:'cinema',title:'私人影院包场',ambient:'heartbeat',acts:[
  act('空荡的影院只亮着进场灯，两人可以任选座位。','挑一部从没看过的片','让 TA 选最喜欢的座位'),
  act('幕间灯亮了，影片还差最后一段。','猜一猜结局','聊聊最喜欢的一幕'),
  act('片尾字幕升起，门外仍然安静。','给这部片打一个只有两人懂的分','一起选下一部片的题材')]},
 {id:'bookshop',title:'旧书店奇遇',ambient:'cafe',acts:[
  act('旧书店深处有一张空桌，书架间透进暖光。','各找一本想推荐给对方的书','看看那本夹着书签的旧书'),
  act('两本书翻到同一处折角，里面写着一句话。','念一段给 TA 听','一起猜书签是谁留下的'),
  act('店主把灯换成暖色，桌上还有空白纸签。','写一句留言夹进书里','交换借读并约好归还')]},
];
export const getMatchDateScript=(id:unknown)=>MATCH_DATE_SCRIPTS.find(item=>item.id===id);
export function normalizeMatchDate(value:unknown):MatchDateState|undefined{
 if(!value||typeof value!=='object')return;
 const {scriptId,act,choices}=value as Partial<MatchDateState>,script=getMatchDateScript(scriptId);
 if(!script||(act!==1&&act!==2&&act!==3)||!Array.isArray(choices)||choices.length!==act-1||
  !choices.every((id,i)=>script.acts[i]?.choices.some(choice=>choice.id===id)))return;
 return {scriptId:script.id,act,choices:[...choices]};
}
export function stepMatchDate(current:MatchDateState|undefined,action:MatchDateAction){
 if(action.kind==='cancel')return {state:undefined,complete:false};
 if(action.kind==='start'){
   if(current)throw new Error('已有约会正在进行，请先结束。');
   const script=getMatchDateScript(action.scriptId);
   if(!script)throw new Error('未找到这个约会剧本。');
   return {state:{scriptId:script.id,act:1 as const,choices:[]},scene:script.acts[0].scene,complete:false,script};
 }
 const normalized=normalizeMatchDate(current);
 if(!normalized||normalized.scriptId!==action.expected.scriptId||normalized.act!==action.expected.act||normalized.choices.join('/')!==action.expected.choices.join('/'))throw new Error('约会进度已变化，请重新选择。');
 const script=getMatchDateScript(normalized.scriptId)!;
 const choice=script.acts[normalized.act-1].choices.find(c=>c.id===action.id);
 if(!choice)throw new Error('请选择本幕提供的行动。');
 const choices=[...normalized.choices,choice.id],complete=normalized.act===3;
 return {
   state:complete?undefined:{scriptId:script.id,act:(normalized.act+1) as 2|3,choices},complete,script,choice:choice.text,
   scene:normalized.act===3?undefined:script.acts[normalized.act].scene,
   memory:complete?'曾一起完成「'+script.title+'」：'+choices.map((id,i)=>script.acts[i].choices.find(c=>c.id===id)!.text).join('、')+'。':undefined,
 };
}
