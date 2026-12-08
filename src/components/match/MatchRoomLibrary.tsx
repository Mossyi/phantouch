import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchRoom} from '../../core/match/matchRooms';
import {MAX_MATCH_STRIP_MESSAGES,selectMatchStripMessages} from '../../core/match/matchStrip';
import {listMatchBookmarks} from '../../core/match/matchBookmarks';
import {MatchBookmarkEditor} from './MatchBookmarkEditor';
import React, { useMemo, useRef, useState } from 'react';
import { Copy, Search, X } from 'lucide-react';
import { MatchStoredImage, highlightMatchSearch, matchMessageSummary, timeLabel } from './MatchMessageMedia';
import { findMatchHistory, listMatchGallery, type MatchMessage } from '../../core/match/matchRooms';

type MatchLibraryTab = 'history' | 'gallery' | 'quotes' | 'bookmarks';

export const MatchRoomLibrary: React.FC<{
  initialTab: MatchLibraryTab;
  profile:MatchProfile;
  room:MatchRoom;
  globalUserName:string;
  onClose: () => void;
  onLocate: (id: string) => void;
  onBookmark: (id:string,label:string)=>Promise<void>;
  onPreview: (image: string) => void;
  onBatch:(kind:"copy"|"star"|"delete",ids:readonly string[])=>Promise<void>;
}> = ({ initialTab, profile, room, globalUserName, onClose, onLocate, onPreview,onBatch,onBookmark }) => {
  const {messages}=room,profileName=profile.name;
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(12);
  const [copyNotice, setCopyNotice] = useState('');
  const [editBookmark,setEditBookmark]=useState<string|null>(null);
  const [multi,setMulti]=useState(false);
  const [picked,setPicked]=useState<Set<string>>(new Set());
  const [waiting,setWaiting]=useState(false);
  const working=useRef(false);
  const toggle=(id:string)=>setPicked(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next;});
  async function batch(kind:"copy"|"star"|"delete"){
    if(working.current||!picked.size)return;
    if(kind==="delete"&&!window.confirm("删除 "+picked.size+" 条消息？"))return;
    working.current=true;setWaiting(true);setCopyNotice("");
    try{await onBatch(kind,[...picked]);setCopyNotice(kind==="copy"?"已复制所选消息。":kind==="star"?"已收藏所选金句。":"已删除所选消息。");setPicked(new Set());}
    catch(error){setCopyNotice(error instanceof Error?error.message:"批量操作失败。");}
    finally{working.current=false;setWaiting(false);}
  }
  async function strip(){
    if(working.current||!picked.size)return;
    if(picked.size>MAX_MATCH_STRIP_MESSAGES){setCopyNotice('一次最多选 8 条生成长图。');return;}
    const selected=selectMatchStripMessages(messages,[...picked]);
    if(!selected.length){setCopyNotice('选中的消息没有可导出的内容。');return;}
    working.current=true;setWaiting(true);setCopyNotice('');
    try{
      const {exportMatchConversationStrip}=await import('./matchStripExport');
      const result=await exportMatchConversationStrip(profile,room,selected,globalUserName);
      if(result!=='cancelled')setCopyNotice('对话长图已生成。');
    }catch(e){setCopyNotice(e instanceof Error?e.message:'未能生成对话长图。');}
    finally{working.current=false;setWaiting(false);}
  }
  const list = useRef<HTMLDivElement>(null);
  const matches = useMemo(
    () => (tab==='bookmarks'?listMatchBookmarks(messages,query):tab === 'gallery' ? listMatchGallery(messages) : findMatchHistory(tab==='quotes'?messages.filter(message=>message.starred):messages, query)),
    [messages, query, tab],
  );
  const resetList = () => { setPicked(new Set()); setLimit(12); list.current?.scrollTo({ top: 0 }); };
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyNotice('消息已复制。');
    } catch {
      setCopyNotice('没能复制，可定位到原消息后长按文字。');
    }
  };
  return (
    <>
      <header className="match-library-head">
        <div><h2 id="match-library-title">{tab === 'history' ? '聊天记录' : tab==='bookmarks'?'章节书签':tab==='quotes' ? '心动金句' : '聊天相册'}</h2><span>与 {profileName} 的会话</span></div>
        <button type="button" className="match-icon" aria-label="关闭聊天记录与相册" onClick={onClose}><X size={21} /></button>
      </header>
      <nav className="match-library-tabs" aria-label="查找类型">
        <button type="button" aria-pressed={tab === 'history'} onClick={() => { setTab('history'); setCopyNotice(''); resetList(); }}>聊天记录</button>
        <button type="button" aria-pressed={tab === 'gallery'} onClick={() => { setTab('gallery'); setCopyNotice(''); resetList(); }}>聊天相册</button>
        <button type="button" aria-pressed={tab==='quotes'} onClick={()=>{setTab('quotes');setCopyNotice('');resetList();}}>心动金句</button>
        <button type="button" aria-pressed={tab==='bookmarks'} onClick={()=>{setTab('bookmarks');setMulti(false);setCopyNotice('');resetList();}}>章节书签</button>
      </nav>
      {tab !== 'gallery' && (
        <label className="match-library-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="搜索当前会话"
            value={query}
            placeholder="搜关键词，多个词用空格隔开"
            onChange={event => { setQuery(event.target.value); setCopyNotice(''); resetList(); }}
          />
        </label>
      )}
      {tab!=='bookmarks'&&<div className="match-discovery-actions match-library-batch"><button type="button" aria-pressed={multi} onClick={()=>{setMulti(v=>!v);setPicked(new Set());}}>{multi?"取消多选":"多选整理"}</button>{multi&&<><span>已选 {picked.size}</span>{([["copy","复制"],["star","收藏"],["delete","删除"]] as const).map(([k,label])=><button key={k} type="button" disabled={!picked.size||waiting} onClick={()=>void batch(k)}>{label}</button>)}
      <button type="button" disabled={!picked.size||picked.size>MAX_MATCH_STRIP_MESSAGES||waiting} onClick={()=>void strip()}>🖼️ 生成长图</button>
      {picked.size>MAX_MATCH_STRIP_MESSAGES&&<small role="status">一次最多选 8 条生成长图。</small>}
      </>}</div>}
      <p className="match-library-status" role="status">
        {copyNotice || (tab === 'gallery'
          ? `${matches.length} 张图片`
          : `找到 ${matches.length} 条 · 仅搜索当前设备保留的记录`)}
      </p>
      <div className="match-library-list" data-allow-scroll="true" ref={list}>
        {matches.length === 0 ? (
          <p className="match-library-empty">{tab === 'gallery' ? '这段聊天还没有图片' : tab==='quotes' ? '没有符合条件的收藏金句' : tab==='bookmarks'?'没有符合条件的章节书签':'没有找到匹配的消息'}</p>
        ) : tab === 'gallery' ? (
          <div className="match-library-gallery">
            {matches.slice(0, limit).map(message => (
              <article key={message.id}>
                {multi&&<label><input type="checkbox" checked={picked.has(message.id)} onChange={()=>toggle(message.id)}/> 选中图片</label>}
                <MatchStoredImage message={message} onOpen={onPreview} />
                <button type="button" className="match-library-locate" onClick={() => onLocate(message.id)}>定位到原消息</button>
              </article>
            ))}
          </div>
        ) : (
          <div className="match-library-records">
            {matches.slice(0, limit).map(message => (
              <article className="match-library-record" key={message.id}>
                <div className="match-library-meta">
                  {multi&&<label><input type="checkbox" aria-label="选中消息" checked={picked.has(message.id)} onChange={()=>toggle(message.id)}/> 选中</label>}
                  <span>{message.role === 'user' ? '你' : profileName}</span>
                  <time dateTime={new Date(message.timestamp).toISOString()}>{timeLabel(message.timestamp)}</time>
                </div>
                {tab==='bookmarks'&&<strong>📑 {highlightMatchSearch(message.bookmark??'',query)}</strong>}
                <p>{highlightMatchSearch(message.content || matchMessageSummary(message), query)}</p>
                <div className="match-library-actions">
                  {tab==='bookmarks'&&<button type="button" onClick={()=>setEditBookmark(message.id)}>修改 / 移除</button>}
                  {tab==='quotes' && <button disabled={!message.content.trim()} type="button" onClick={()=>void import('./matchExports').then(m=>m.exportMatchPoster(message.role==='user'?(room.settings?.userCallName||globalUserName||'你'):profileName,message.content)).then(()=>setCopyNotice('已生成海报。')).catch(()=>setCopyNotice('生成海报失败。'))}>生成海报</button>}
                  {message.content && <button type="button" onClick={() => void copy(message.content)}><Copy size={13} aria-hidden="true" />复制文字</button>}
                  <button type="button" className="match-library-locate" onClick={() => onLocate(message.id)}>定位到原消息</button>
                </div>
                {tab==='bookmarks'&&editBookmark===message.id&&<MatchBookmarkEditor message={message} onSave={label=>onBookmark(message.id,label)} onClose={()=>setEditBookmark(null)}/>}
              </article>
            ))}
          </div>
        )}
        {matches.length > limit && (
          <button type="button" className="match-library-more" onClick={() => setLimit(value => value + 12)}>查看更多</button>
        )}
      </div>
    </>
  );
};

