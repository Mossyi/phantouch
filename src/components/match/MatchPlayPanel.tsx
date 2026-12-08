import type {MatchQuizMeta} from '../../core/match/matchQuizData';
import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import type {LLMConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchAmbientSound,MatchRoom} from '../../core/match/matchRooms';
import type {MatchFate} from '../../core/match/matchSocial';
import type {MatchDateAction} from '../../core/match/matchDates';
import type {MatchDateOptions} from './MatchDatePanel';
import {MatchModal} from './MatchModal';

const MatchSceneTemplatesSection=lazy(()=>import('./MatchSceneTemplatesSection').then(m=>({default:m.MatchSceneTemplatesSection})));
const MatchQuizPanel=lazy(()=>import('./MatchQuizPanel').then(m=>({default:m.MatchQuizPanel})));
const MatchFatePanel=lazy(()=>import('./MatchFatePanel').then(m=>({default:m.MatchFatePanel})));
const MatchDatePanel=lazy(()=>import('./MatchDatePanel').then(m=>({default:m.MatchDatePanel})));
const scenes:readonly [string,string,string,MatchAmbientSound?][]=[
 ['雨夜共伞','雨夜在街角共撑一把伞。','伞往你那边挪一点，别淋着。','rain'],
 ['深夜连麦','两人睡不着，隔着电话聊天。','还醒着吗？想听听你的声音。','night_forest'],
 ['海边散步','两人在海边沿着潮声散步。','你听，浪又来了。','sea'],
 ['电梯停电','电梯短暂停电，两人在等照明恢复。','我先开手电，你还好吗？','heartbeat'],
 ['咖啡馆躲雨','两人在咖啡馆临窗躲雨。','那张靠窗的桌子空了。','cafe'],
 ['私人书房','两人在书房一起读难懂的书。','这段我没看明白，你怎么看？','rain'],
 ['雪夜木屋','两人在壁炉边烤手，窗外飘雪。','要喝杯热可可吗？','fireplace'],
 ['海边长椅','两人在空荡的海边长椅看浪。','我带了两杯热茶。','sea'],
 ['空中花园','两人在天台花园交换小秘密。','在这里能听见好多虫鸣。','night_forest'],
 ['电影散场','两人走出影院，还没想好往哪去。','最后那一幕，你怎么想？','cafe'],
];
const truth=['说件你一直想尝试的事。','最近哪一刻让你觉得特别开心？','说一个别人容易误解你的地方。','哪句夸奖让你记了很久？','哪件小事会让你立刻开心？','最想重新体验哪次旅行？','如果不用考虑失败，你想做什么？','哪件旧东西你舍不得扔？','你最怀念哪种味道？','什么事能让你瞬间安静下来？','你希望别人怎样记住你？'];
const dare=['用三个词描述我。','编一句适合我们的电影台词。','选首歌，让我猜它代表什么。','用四个字形容我们的聊天。','给我取个随口的绰号。','只用三个表情讲一个故事。','用一句话推荐一部电影但不能说片名。','给想象中的咖啡馆起个名字。','出一道只有你知道答案的谜语。','用一句反话夸我。','给下次聊天留个悬念。'];
const quick=['最想去哪里散心？','最喜欢哪种天气？','如果只能留一本书，会留什么？','猫还是狗？','清晨的海还是夜里的山？','最常循环的歌是什么？','想学哪样乐器？','走路还是骑车？','最常点的甜点？','最喜欢哪种颜色？','你更愿意收到哪种礼物？','最想重看哪部电影？'];
type Game='truth'|'dare'|'quick'|'mood';
function takeQuick(){const i=Math.floor(Math.random()*quick.length);return [...quick.slice(i),...quick.slice(0,i)].slice(0,3);}
export function MatchPlayPanel({theme,profile,room,config,onClose,onPlay,onFate,onDate,onQuiz,initialTab}:{
 initialTab?:'scene'|'date';theme:'light'|'dark';profile:MatchProfile;room:MatchRoom;config:LLMConfig;onClose():void;
 onQuiz(result:MatchQuizMeta):boolean;
 onFate(value:MatchFate):void;onDate(action:MatchDateAction,options:MatchDateOptions):Promise<void>;
 onPlay(text:string,send:boolean,note?:string,bonus?:boolean,ambient?:MatchAmbientSound,keepOpen?:boolean):void;
}) {
 const [tab,setTab]=useState<'scene'|'games'|'fate'|'date'|'quiz'>(initialTab??'scene');
 const [game,setGame]=useState<Game>('truth');
 const [step,setStep]=useState(0);
 const [choices,setChoices]=useState<string[]>([]);
 const [questions,setQuestions]=useState<string[]>([truth[Math.floor(Math.random()*truth.length)]]);
 const [answer,setAnswer]=useState('');
 const [ambient,setAmbient]=useState(false);
 const [custom,setCustom]=useState('');
 const [opening,setOpening]=useState('');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const generated=useRef<string[]>([]);
 const task=useRef<AbortController|null>(null);
 useEffect(()=>()=>task.current?.abort(),[]);
 const clear=()=>{setStep(0);setAnswer('');setChoices([]);};
 const select=(g:Game)=>{setGame(g);clear();const pool=g==='dare'?dare:truth;setQuestions(g==='quick'?takeQuick():[pool[Math.floor(Math.random()*pool.length)]]);};
 async function newQuestions(){
  if(task.current)return;
  const c=new AbortController();task.current=c;setBusy(true);setNotice('');
  try{
    const {generateMatchGameQuestions}=await import('../../core/match/matchAuxiliary');
    const result=await generateMatchGameQuestions(config,c.signal,profile,room,{truth:'真心话',dare:'大冒险',quick:'快问快答',mood:'心情'}[game],[...(game==='dare'?dare:game==='quick'?quick:truth),...generated.current]);
    if(c.signal.aborted)return;
    if(result.length<(game==='quick'?3:1)){setNotice('模型未返回足够的新题，可继续使用本地题库。');return;}
    generated.current=[...generated.current,...result].slice(-16);clear();setQuestions(result);
  }catch{if(!c.signal.aborted)setNotice('暂时无法生成题目，可继续使用本地题库。');}
  finally{if(task.current===c){task.current=null;if(!c.signal.aborted)setBusy(false);}}
 }
 return <MatchModal theme={theme} label="情景与玩法" className="match-library" onClose={onClose}><div className="match-round2-panel" data-allow-scroll="true">
  <header className="match-library-head"><h2>情景 &amp; 玩法</h2><button type="button" onClick={onClose}>关闭</button></header>
  <div className="match-discovery-actions"><button type="button" aria-pressed={tab==='scene'} onClick={()=>setTab('scene')}>情景切场</button><button type="button" aria-pressed={tab==='games'} onClick={()=>setTab('games')} >破冰小游戏</button><button type="button" aria-pressed={tab==='fate'} onClick={()=>setTab('fate')}>命运道具</button><button type="button" aria-pressed={tab==='date'} onClick={()=>setTab('date')}>互动约会</button><button type="button" aria-pressed={tab==='quiz'} onClick={()=>setTab('quiz')}>🧪 默契测试</button></div>
  {tab==='quiz'?<Suspense fallback={null}><MatchQuizPanel profile={profile} room={room} config={config} onSend={onQuiz}/></Suspense>:tab==='date'?<Suspense fallback={null}><MatchDatePanel state={room.activeDate} onDate={onDate}/></Suspense>:tab==='fate'?<Suspense fallback={null}><MatchFatePanel onSend={onFate}/></Suspense>:tab==='scene'?<>
    <Suspense fallback={null}><MatchSceneTemplatesSection scene={custom} opening={opening} onApply={item=>{setCustom(item.scene);setOpening(item.opening);onPlay(item.opening,false,item.scene,false,undefined,true);}}/></Suspense>
    <label><input type="checkbox" checked={ambient} onChange={e=>setAmbient(e.target.checked)}/> 同步开启场景氛围音</label>
    {scenes.map(([name,note,line,sound])=><article className="match-round2-feature" key={name}><div><strong>{name}</strong><small>{note}</small></div><div className="match-discovery-actions"><button type="button" onClick={()=>onPlay(line,false,note,false,ambient?sound:undefined)}>用情景并填草稿</button><button type="button" onClick={()=>onPlay(line,true,note,false,ambient?sound:undefined)}>切场并发送</button></div></article>)}
    <label className="match-field">自定义情景<textarea value={custom} maxLength={300} onChange={e=>setCustom(e.target.value)}/></label>
    <label className="match-field">自定义开场（可选）<input value={opening} maxLength={160} onChange={e=>setOpening(e.target.value)}/></label>
    <button type="button" className="match-btn-ghost" disabled={!custom.trim()} onClick={()=>onPlay(opening,false,custom)}>应用自定义情景</button>
  </>:<>
    <div className="match-discovery-actions">{([['truth','真心话'],['dare','大冒险'],['quick','快问快答 3 题'],['mood','心情签到']] as const).map(([key,label])=><button type="button" disabled={busy} key={key} aria-pressed={game===key} onClick={()=>select(key)}>{label}</button>)}</div>
    {game!=='mood'&&<button type="button" className="match-btn-ghost" disabled={busy} onClick={()=>void newQuestions()}>{busy?'正在出题…':'✨ AI 现出新题'}</button>}
    {notice&&<p role="status">{notice}</p>}
    <label className="match-field">{game==='quick'?(step+1)+'/3 · '+questions[step]:game==='mood'?'描述一下你现在的心情':questions[0]}<textarea value={answer} maxLength={180} onChange={e=>setAnswer(e.target.value)}/></label>
    <button type="button" className="match-primary" disabled={!answer.trim()||busy} onClick={()=>{
      if(game==='quick'&&step<2){setChoices([...choices,answer.trim()]);setStep(step+1);setAnswer('');return;}
      const text=game==='quick'?'（快问快答：'+[...choices,answer.trim()].map((item,i)=>questions[i]+' '+item).join('；')+'。也可以反问我。）':'（'+(game==='mood'?'心情签到':game==='truth'?'真心话：'+questions[0]:'大冒险：'+questions[0])+'）'+answer.trim()+'（轮到你了。）';
      onPlay(text,true,undefined,true);
    }}>{game==='quick'&&step<2?'下一题':'完成并发送'}</button>
  </>}</div></MatchModal>;
}
