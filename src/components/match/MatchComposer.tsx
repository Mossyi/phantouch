import React,{lazy,Suspense,useRef,useState} from 'react';
const MatchSnippetsModal=lazy(()=>import('./MatchSnippetsModal').then(m=>({default:m.MatchSnippetsModal})));
import {Grid2X2,Loader2,Mic,MicOff,Send} from 'lucide-react';
import {MATCH_IMAGE_ACCEPT,MAX_MATCH_USER_INPUT_LENGTH} from '../../core/match/matchRooms';

interface Props {
 formRef:React.Ref<HTMLFormElement>;textareaRef:React.RefObject<HTMLTextAreaElement>;draft:string;attached:boolean;busy:boolean;
 roomId:string;clean?:boolean;theme:'light'|'dark';directorOpen:boolean;director:string;onDirectorOpen():void;onDirector(text:string):void;
 listening:boolean;processing:boolean;basketOpen:boolean;onSend():void;onVoice():void;onDraft(text:string):void;onSave():void;onImage(file:File):void;onBasket():void;
}
export function MatchComposer({formRef,textareaRef,draft,attached,busy,listening,processing,basketOpen,onSend,onVoice,onDraft,onSave,onImage,onBasket,roomId,clean,theme,directorOpen,director,onDirectorOpen,onDirector}:Props){
 const [snippetsRoom,setSnippetsRoom]=useState<string|null>(null),selection=useRef<[number,number]>([0,0]);
 const insert=async(text:string)=>{
   const target=textareaRef.current,from=selection.current;setSnippetsRoom(null);
   const {insertMatchSnippet}=await import('../../core/match/matchTemplates');
   if(!target||textareaRef.current!==target||!target.isConnected)return;
   const next=insertMatchSnippet(target.value,text,from[0],from[1],MAX_MATCH_USER_INPUT_LENGTH);
   onDraft(next.draft);
   requestAnimationFrame(()=>{if(!target.isConnected||textareaRef.current!==target)return;target.focus({preventScroll:true});target.setSelectionRange(next.cursor,next.cursor);});
 };
 const sendable=Boolean(draft.trim()||attached)&&!busy;
 return <>{!clean&&<div className="match-director">
 <div className="match-composer-quick"><button type="button" className="match-btn-ghost" aria-expanded={directorOpen} onClick={onDirectorOpen}>🎭 导演提示{director?' · 已设置':''}</button>
 <button type="button" className="match-btn-ghost" aria-haspopup="dialog" onClick={()=>{const el=textareaRef.current;selection.current=[el?.selectionStart??draft.length,el?.selectionEnd??draft.length];setSnippetsRoom(roomId);}}>⚡ 短语</button></div>
 {directorOpen&&<><div className="match-discovery-actions">{['温柔一点','更主动撩','换个话题','微信短句','细腻描写'].map(label=><button type="button" key={label} onClick={()=>onDirector(label)}>{label}</button>)}<button type="button" onClick={()=>onDirector('')}>清空</button></div>
 <label className="match-field">下一轮语气或节奏（不会写进聊天）<input value={director} maxLength={160} placeholder="这轮回得更温柔一点" onChange={e=>onDirector(e.target.value)}/></label></>}
 {snippetsRoom===roomId&&<Suspense fallback={null}><MatchSnippetsModal theme={theme} onClose={()=>setSnippetsRoom(null)} onPick={text=>void insert(text)}/></Suspense>}</div>}
 <form ref={formRef} className="match-composer-row" onSubmit={e=>{e.preventDefault();if(sendable)onSend();}}>
  <button type="button" className={'match-icon match-voice-btn'+(listening?' is-recording':'')} aria-label={listening?'结束语音输入':'语音输入'} disabled={busy||processing} onClick={onVoice}>{processing?<Loader2 size={17} className="animate-spin"/>:listening?<MicOff size={18}/>:<Mic size={18}/>}</button>
  <textarea ref={textareaRef} rows={1} aria-label="消息" autoComplete="off" maxLength={MAX_MATCH_USER_INPUT_LENGTH} placeholder={listening?'正在听你说话… 再点麦克风结束':'说点什么…'} value={draft} onChange={e=>onDraft(e.target.value)} onBlur={onSave}
    onPaste={e=>{const file=Array.from(e.clipboardData.items).find(i=>i.kind==='file'&&MATCH_IMAGE_ACCEPT.split(',').includes(i.type))?.getAsFile();if(!file||busy)return;e.preventDefault();onImage(file);}}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&!window.matchMedia?.('(pointer: coarse)').matches){e.preventDefault();if(sendable)onSend();}}}/>
  <button type="button" className="match-icon match-tools-trigger" aria-label="聊天工具收纳篮" aria-haspopup="dialog" aria-controls={basketOpen?'match-tools-basket':undefined} aria-expanded={basketOpen} onClick={onBasket}><Grid2X2 size={19} aria-hidden="true"/></button>
  <button type="submit" className="match-send" aria-label="发送消息" disabled={!sendable}><Send size={17}/></button>
 </form></>;
}
