import React from 'react';
export function MatchQuickChapters({chapters,onLocate}:{chapters:readonly {id:string;label:string}[];onLocate(id:string):void}){
 return chapters.length?<ol className="match-quick-chapters-list">{chapters.map(({id,label})=><li key={id}><button type="button" onClick={()=>onLocate(id)}>{label}</button></li>)}</ol>:<p>还没有章节标记。</p>;
}
