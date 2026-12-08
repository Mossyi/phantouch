import {listMatchBookmarks,normalizeMatchBookmark} from './matchBookmarks';
import type {MatchMessage} from './matchRooms';
export function getMatchQuickChapters(messages:readonly MatchMessage[]){
 return listMatchBookmarks(messages).map(m=>({id:m.id,label:normalizeMatchBookmark(m.bookmark)!}));
}
export const matchReturnPillLabel=(hasNew:boolean)=>hasNew?'↓ 有新消息':'↓ 回到底部';
export const getMatchChapterOffset=(scrollTop:number,viewportTop:number,viewportHeight:number,rowTop:number,rowHeight:number)=>
 Math.max(0,scrollTop+rowTop-viewportTop-Math.max(0,(viewportHeight-rowHeight)/2));
export function scrollMatchTranscript(node:HTMLDivElement,top:number){
 if(typeof node.scrollTo==='function'&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)node.scrollTo({top,behavior:'smooth'});
 else node.scrollTop=top;
}
