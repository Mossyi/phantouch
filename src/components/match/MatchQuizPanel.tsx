import React,{useLayoutEffect,useRef,useState} from 'react';
import {evaluateMatchQuiz,findMatchQuizTheme,MATCH_QUIZ_THEMES,type MatchQuizMeta,type MatchQuizThemeId} from '../../core/match/matchQuiz';
import type {LLMConfig} from '../../types';
import type {MatchRoom} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {MatchQuizCard} from './MatchQuizCard';

export function MatchQuizPanel({profile,room,config,onSend}:{profile:MatchProfile;room:MatchRoom;config:LLMConfig;onSend(quiz:MatchQuizMeta):boolean}){
 const [id,setId]=useState<MatchQuizThemeId>(),[step,setStep]=useState(0),[answers,setAnswers]=useState<string[]>([]),[result,setResult]=useState<MatchQuizMeta>();
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const task=useRef<AbortController|null>(null),sent=useRef(false),theme=findMatchQuizTheme(id);
 const reset=()=>{task.current?.abort();task.current=null;sent.current=false;setBusy(false);setId(undefined);setResult(undefined);setStep(0);setAnswers([]);setNotice('');};
 useLayoutEffect(()=>{reset();return()=>{task.current?.abort();task.current=null;};},[profile.id]);
 async function evaluate(){
  if(task.current||!theme)return;
  const controller=new AbortController();task.current=controller;setBusy(true);setNotice('');
  try{const quiz=await evaluateMatchQuiz(theme.id,answers,profile,room,config,controller.signal);if(task.current===controller)setResult(quiz);}
  catch(e){if(!controller.signal.aborted)setNotice(e instanceof Error?e.message:'暂时无法计算默契结果。');}
  finally{if(task.current===controller){task.current=null;setBusy(false);}}
 }
 if(!theme)return <section className="match-round2-feature"><h3>和 {profile.name} 做一次快测</h3><div className="match-discovery-actions">
  {MATCH_QUIZ_THEMES.map(t=><button key={t.id} type="button" onClick={()=>setId(t.id)}>{t.title}</button>)}
 </div></section>;
 const q=theme.questions[step];
 return <section className="match-round2-feature">
  <h3>{theme.title}</h3>
  {result?<><MatchQuizCard quiz={result}/><button className="match-btn-primary" type="button" onClick={()=>{if(!sent.current){sent.current=true;if(!onSend(result))sent.current=false;}}}>发到聊天里继续聊</button>
    <button type="button" onClick={()=>setResult(undefined)}>返回修改</button></>:<>
  <p>第 {step+1} / {theme.questions.length} 题 · {q.question}</p>
  <div className="match-discovery-actions">{q.options.map(option=><button type="button" key={option} disabled={busy} aria-pressed={answers[step]===option} onClick={()=>setAnswers(old=>{const next=[...old];next[step]=option;return next;})}>{option}</button>)}</div>
  <div className="match-discovery-actions"><button type="button" disabled={!step||busy} onClick={()=>setStep(n=>n-1)}>上一题</button>
  <button type="button" disabled={!answers[step]||busy} onClick={()=>step+1===theme.questions.length?void evaluate():setStep(n=>n+1)}>{busy?'正在计算…':step+1===theme.questions.length?'查看结果':'下一题'}</button></div></>}
  <button type="button" onClick={reset}>{busy?'停止并返回主题':'换个主题'}</button>{notice&&<p role="status">{notice}</p>}
 </section>;
}
