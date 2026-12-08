import React,{useState} from 'react';
import type {MatchMessage} from '../../core/match/matchRooms';
import {normalizeMatchBookmark} from '../../core/match/matchBookmarks';
export function MatchBookmarkEditor({message,onSave,onClose}:{message:MatchMessage;onSave(label:string):void|Promise<void>;onClose():void}){
 const [label,setLabel]=useState(()=>message.bookmark??Array.from(normalizeMatchBookmark(message.content)??(message.imageKind?'图片':'章节节点')).slice(0,14).join(''));
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function apply(text:string){
  if(busy)return;setBusy(true);setError('');
  try{await onSave(text);onClose();}
  catch(e){setError(e instanceof Error?e.message:'书签未能保存。');}
  finally{setBusy(false);}
 }
 return <div className="match-bookmark-editor" role="group" aria-label="编辑章节书签">
  <label className="match-field">章节名称<input value={label} maxLength={48} onChange={e=>setLabel(e.target.value)} placeholder="留空可移除"
    onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();void apply(label);}if(e.key==='Escape')onClose();}}/></label>
  <div className="match-discovery-actions"><button type="button" disabled={busy} onClick={()=>void apply(label)}>保存书签</button>
  {!!message.bookmark&&<button type="button" disabled={busy} onClick={()=>void apply('')}>移除书签</button>}
  <button type="button" disabled={busy} onClick={onClose}>取消</button></div>
  {error&&<p role="status">{error}</p>}
 </div>;
}
