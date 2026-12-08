import React from 'react';
import type {MatchQuizMeta} from '../../core/match/matchQuizData';

export function MatchQuizCard({quiz}:{quiz:MatchQuizMeta}){
 return <article className="match-quiz-card">
  <header><strong>🧪 {quiz.themeTitle}</strong><span className="match-quiz-score">{quiz.score}%</span></header>
  <p>{quiz.matchedCount} / {quiz.total} 题同频 · {quiz.verdict}</p>
  <details><summary>查看 5 题对比</summary><ol>{quiz.pairs.map(p=><li key={p.question}>
    <strong>{p.question}</strong><span data-same={p.same}>{p.same?'同频':'反差'}</span>
    <small>你：{p.userChoice} · TA：{p.aiChoice}</small>
  </li>)}</ol></details>
 </article>;
}
