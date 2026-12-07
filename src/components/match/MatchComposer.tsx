import React from 'react';
import {Grid2X2,Loader2,Mic,MicOff,Send} from 'lucide-react';
import {MATCH_IMAGE_ACCEPT,MAX_MATCH_USER_INPUT_LENGTH} from '../../core/match/matchRooms';

interface Props {
 formRef:React.Ref<HTMLFormElement>;textareaRef:React.Ref<HTMLTextAreaElement>;draft:string;attached:boolean;busy:boolean;
 listening:boolean;processing:boolean;basketOpen:boolean;onSend():void;onVoice():void;onDraft(text:string):void;onSave():void;onImage(file:File):void;onBasket():void;
}
export function MatchComposer({formRef,textareaRef,draft,attached,busy,listening,processing,basketOpen,onSend,onVoice,onDraft,onSave,onImage,onBasket}:Props){
 const sendable=Boolean(draft.trim()||attached)&&!busy;
 return <form ref={formRef} className="match-composer-row" onSubmit={e=>{e.preventDefault();if(sendable)onSend();}}>
  <button type="button" className={'match-icon match-voice-btn'+(listening?' is-recording':'')} aria-label={listening?'结束语音输入':'语音输入'} disabled={busy||processing} onClick={onVoice}>{processing?<Loader2 size={17} className="animate-spin"/>:listening?<MicOff size={18}/>:<Mic size={18}/>}</button>
  <textarea ref={textareaRef} rows={1} aria-label="消息" autoComplete="off" maxLength={MAX_MATCH_USER_INPUT_LENGTH} placeholder={listening?'正在听你说话… 再点麦克风结束':'说点什么…'} value={draft} onChange={e=>onDraft(e.target.value)} onBlur={onSave}
    onPaste={e=>{const file=Array.from(e.clipboardData.items).find(i=>i.kind==='file'&&MATCH_IMAGE_ACCEPT.split(',').includes(i.type))?.getAsFile();if(!file||busy)return;e.preventDefault();onImage(file);}}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&!window.matchMedia?.('(pointer: coarse)').matches){e.preventDefault();if(sendable)onSend();}}}/>
  <button type="button" className="match-icon match-tools-trigger" aria-label="聊天工具收纳篮" aria-haspopup="dialog" aria-controls={basketOpen?'match-tools-basket':undefined} aria-expanded={basketOpen} onClick={onBasket}><Grid2X2 size={19} aria-hidden="true"/></button>
  <button type="submit" className="match-send" aria-label="发送消息" disabled={!sendable}><Send size={17}/></button>
 </form>;
}
