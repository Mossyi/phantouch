import {useEffect,useLayoutEffect,useRef,useState,type Dispatch,type SetStateAction,type RefObject} from 'react';
import {isAtMatchLatest,type MatchRoom} from '../../core/match/matchRooms';
import {getMatchChapterOffset,scrollMatchTranscript} from '../../core/match/matchNavigation';
export function useMatchChatNavigation({activeRoom,activeId,replyPending,streamingReply,staged,transcript,transcriptBody,followsLatest,setAtLatest,setHasNewReply,setLocatedId,visibleMessageLimit,prependAnchor,locatedId,libraryTab,setVisibleMessageLimit,setLibraryTab}:{
 activeRoom?:MatchRoom|null;activeId:string|null;replyPending:boolean;streamingReply:unknown;staged:unknown;
 transcript:RefObject<HTMLDivElement|null>;transcriptBody:RefObject<HTMLDivElement|null>;
 followsLatest:{current:boolean};prependAnchor:{current:{id:string;top:number}|null};
 setAtLatest(v:boolean):void;setHasNewReply(v:boolean):void;setLocatedId(v:string|null):void;
 visibleMessageLimit:number;locatedId:string|null;libraryTab:string|null;
 setVisibleMessageLimit:Dispatch<SetStateAction<number>>;setLibraryTab(v:null):void;
}){
  const [locateVersion,bumpLocate]=useState(0);
  const jumpGuardUntil=useRef(0);
  const lastVisibleMessageId = activeRoom?.messages.at(-1)?.id;
  useLayoutEffect(() => {
    const log = transcript.current;
    if (log && followsLatest.current) log.scrollTop = log.scrollHeight;
  }, [activeId, lastVisibleMessageId, replyPending, streamingReply, staged]);

  useEffect(() => {
    const log = transcript.current;
    const body = transcriptBody.current;
    if (!log || !body || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (followsLatest.current) log.scrollTop = log.scrollHeight;
    });
    observer.observe(log);
    observer.observe(body);
    return () => observer.disconnect();
  }, [activeId]);

  const syncLatestPosition = (node: HTMLDivElement) => {
    const atEnd = isAtMatchLatest(node.scrollTop, node.clientHeight, node.scrollHeight);
    if (atEnd && Date.now() < jumpGuardUntil.current) return;
    if (!atEnd) jumpGuardUntil.current = 0;
    followsLatest.current = atEnd;
    setAtLatest(atEnd);
    if (atEnd) setHasNewReply(false);
  };

  const goToLatest = () => {
    const log = transcript.current;
    if (!log) return;
    jumpGuardUntil.current = 0;
    setLocatedId(null);
    setHasNewReply(false);
    followsLatest.current = true;
    setAtLatest(true);
    log.scrollTop = log.scrollHeight;
  };

  useLayoutEffect(() => {
    const anchor = prependAnchor.current;
    prependAnchor.current = null;
    if (!anchor) return;
    const log = transcript.current;
    const item = document.getElementById('match-message-' + anchor.id);
    if (log && item && log.contains(item)) log.scrollTop += item.getBoundingClientRect().top - anchor.top;
  }, [visibleMessageLimit]);

  useLayoutEffect(() => {
    if (!locatedId || libraryTab) return;
    const log=transcript.current;
    if(!log)return;
    const jump=()=>{
      const item=document.getElementById('match-message-'+locatedId);
      if(!item||!log.contains(item))return false;
      const bounds=item.getBoundingClientRect();
      const targetTop=getMatchChapterOffset(log.scrollTop,log.getBoundingClientRect().top,log.clientHeight,bounds.top,bounds.height);
      const targetAtEnd=isAtMatchLatest(targetTop,log.clientHeight,log.scrollHeight);
      followsLatest.current=targetAtEnd;
      setAtLatest(targetAtEnd);
      if(targetAtEnd){jumpGuardUntil.current=0;setHasNewReply(false);}
      else jumpGuardUntil.current=Date.now()+900;
      scrollMatchTranscript(log,targetTop);
      return true;
    };
    if(!jump()){
      const observer=new MutationObserver(()=>{if(jump())observer.disconnect();});
      observer.observe(log,{childList:true,subtree:true});
      return ()=>observer.disconnect();
    }
  }, [locatedId, visibleMessageLimit, activeId, libraryTab, locateVersion]);

  const locateMessage = (id: string, owner=activeRoom) => {
    const rows = owner?.messages ?? [];
    const index = rows.findIndex(m => m.id === id);
    if (index < 0) return;
    followsLatest.current = false;
    setAtLatest(false);
    jumpGuardUntil.current = Date.now() + 900;
    setVisibleMessageLimit(limit => Math.max(limit, rows.length - index));
    setLocatedId(id);
    bumpLocate(n=>n+1);
    setLibraryTab(null);
  };
 return {syncLatestPosition,goToLatest,locateMessage};
}
