import React,{useMemo} from 'react';
import {formatMatchCallDuration,searchAllMatchRooms,summarizeMatchOverview,type MatchRooms} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {MatchAvatar} from './MatchAvatar';
import {highlightMatchSearch,timeLabel} from './MatchMessageMedia';

interface Props{rooms:MatchRooms;profiles:readonly MatchProfile[];query:string;showSearch:boolean;overview:boolean;onLocate(profile:MatchProfile,id:string):void}
export function MatchGlobalHistory({rooms,profiles,query,showSearch,overview,onLocate}:Props){
 const results=useMemo(()=>showSearch?searchAllMatchRooms(rooms,profiles,query):[],[rooms,profiles,query,showSearch]);
 const summary=useMemo(()=>overview?summarizeMatchOverview(rooms,profiles):undefined,[rooms,profiles,overview]);
 return <>
  {summary&&<dl className="match-overview-stats">
   <div><dt>已结识</dt><dd>{summary.friends} 位</dd></div>
   <div><dt>累计对话</dt><dd>{summary.messageCount} 句</dd></div>
   <div><dt>累计连麦</dt><dd>{formatMatchCallDuration(summary.callTotalSec)}</dd></div>
   <div><dt>最高好感</dt><dd>{summary.top?summary.top.name+' '+summary.top.affinity:'暂无'}</dd></div>
   <div><dt>兑现约定</dt><dd>{summary.fulfilled} 条</dd></div>
  </dl>}
  {showSearch&&<div className="match-global-history" aria-label="全部聊天搜索结果">
   {!query.trim()?<p>输入关键词，搜索本机保留的匹配消息。</p>:!results.length?<p>没有找到匹配的聊天消息。</p>:results.map(result=><button type="button" className="match-row" key={result.profileId+'/'+result.messageId} onClick={()=>onLocate(result.profile,result.messageId)}>
     <MatchAvatar profile={result.profile} size="sm"/>
     <span className="match-row-content"><strong>{result.displayName}{result.displayName!==result.profile.name&&<small> · {result.profile.name}</small>}</strong><span>{highlightMatchSearch(result.excerpt,query)}</span></span>
     <time>{timeLabel(result.timestamp)}</time>
   </button>)}
  </div>}
 </>;
}
