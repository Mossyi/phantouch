import {matchOpeningOptions} from '../../core/match/matchOpeners';
import type {MatchRoom} from '../../core/match/matchRooms';
import React,{useRef} from 'react';
import {shouldMatchQuoteSwipe} from '../../core/match/matchSocial';
import type { MatchProfile } from '../../core/match/matchProfiles';
import type { MatchReaction, MatchMessage } from '../../core/match/matchRooms';
import { MatchAvatar } from './MatchAvatar';
import { MatchBubbleContent } from './MatchBubbleContent';
import { MatchStoredImage } from './MatchMessageMedia';

export type MatchMessageAction =
  | { kind: 'select' | 'speak' | 'regenerate' | 'copy' | 'rewind' | 'delete' | 'quote' | 'remember' | 'star' | 'poster' | 'fork' | 'promise' | 'thought' | 'translation' }
  | { kind: 'react'; reaction: MatchReaction }
  | { kind: 'swipe'; delta: number }
  | { kind: 'edit'; content: string; resend?: boolean }
  | { kind: 'image'; description: string }
  | { kind: 'bookmark'; label: string }
  | { kind: 'opener'; delta: number };

type RowProps = {
  message: MatchMessage; profile: MatchProfile; timeDivider: boolean; located: boolean;
  selected: boolean; latest: boolean; lastAssistant: boolean; lastUser: boolean;
  busy: boolean; speaking: boolean; immersive: boolean; thinking:boolean; translating:boolean;
  onAction: (message: MatchMessage, action: MatchMessageAction) => void;
  onPreview: (image: string) => void;
};
const MatchMessageRow = React.memo(function MatchMessageRow({
  message, profile, timeDivider, located, selected, latest, lastAssistant, lastUser, busy, speaking, immersive, thinking, translating, onAction, onPreview,
}: RowProps) {
  const touch=useRef<{x:number;y:number}|null>(null);
  const at = new Date(message.timestamp);
  const time = at.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const label = at.toDateString() === new Date().toDateString() ? time : (at.getMonth() + 1) + '月' + at.getDate() + '日 ' + time;
  return <>
    {timeDivider && <div className="match-time-divider"><time dateTime={at.toISOString()}>{label}</time></div>}
    <div id={'match-message-' + message.id} data-located={located ? 'true' : undefined} className={'match-message match-message-' + message.role}
      onTouchStart={e=>{
        const node=e.target,first=e.touches[0];
        touch.current=!busy&&!!message.content&&e.touches.length===1&&!(node instanceof Element&&node.closest('button,a,input,textarea,summary,.match-reactions,.match-chip-strip'))?{x:first.clientX,y:first.clientY}:null;
      }}
      onTouchCancel={()=>{touch.current=null;}}
      onTouchEnd={e=>{
        const start=touch.current;touch.current=null;const end=e.changedTouches[0];
        if(!start||!end||busy||e.touches.length||window.getSelection()?.toString().trim())return;
        const dx=start.x-end.clientX,dy=Math.abs(start.y-end.clientY);
        if(shouldMatchQuoteSwipe(dx,dy)){onAction(message,{kind:'quote'});if(!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)e.currentTarget.animate?.([{transform:"translateX(-12px)"},{transform:"translateX(0)"}],{duration:180});}
      }}>
      {message.role === 'assistant' && <MatchAvatar profile={profile} />}
      <MatchBubbleContent message={message} isLatest={latest} isLatestAssistant={lastAssistant} isLatestUser={lastUser}
        selected={selected} busy={busy} speakingThis={speaking} immersiveActions={immersive}
        onToggleSelect={() => onAction(message, {kind:'select'})}
        translating={translating} onTranslate={()=>onAction(message,{kind:'translation'})}
        thinking={thinking} onThought={()=>onAction(message,{kind:'thought'})}
        onSpeak={() => onAction(message, {kind:'speak'})}
        onRegenerate={() => onAction(message, {kind:'regenerate'})}
        onSwipe={delta => onAction(message, {kind:'swipe', delta})}
        onEditSave={(content, resend) => onAction(message, {kind:'edit', content, resend})}
        onCopy={() => onAction(message, {kind:'copy'})}
        onFork={()=>onAction(message,{kind:'fork'})}
        onRewind={() => onAction(message, {kind:'rewind'})}
        onDelete={() => onAction(message, {kind:'delete'})}
        onQuote={() => onAction(message, {kind:'quote'})}
        onStar={()=>onAction(message,{kind:'star'})} onPoster={()=>onAction(message,{kind:'poster'})}
        onReact={reaction=>onAction(message,{kind:'react',reaction})}
        onBookmark={label=>onAction(message,{kind:'bookmark',label})}
        onPromise={()=>onAction(message,{kind:'promise'})}
        onRemember={() => onAction(message, {kind:'remember'})}
        onGenerateFromAttachment={description => onAction(message, {kind:'image', description})}
        renderStoredImage={message.imageKind ? <MatchStoredImage message={message} onOpen={onPreview} /> : undefined} />
    </div>
  </>;
});

interface MatchChatViewProps {
  messages: readonly MatchMessage[]; start: number; profile: MatchProfile; openingRoom?:MatchRoom;
  located: string | null; selected: string | null; lastAssistant?: string; lastUser?: string;
  busy: boolean; speaking: string | null; immersive: boolean; thinking:string|null;
  onAction: RowProps['onAction']; onPreview: RowProps['onPreview'];
}

export const MatchChatView = React.memo(function MatchChatView({
  messages, start, profile, openingRoom, located, selected, lastAssistant, lastUser, busy, speaking, immersive, thinking, onAction, onPreview,
}: MatchChatViewProps) {
  const opening=openingRoom?matchOpeningOptions(openingRoom,profile):[];
  return <>{messages.slice(start).map((message, offset) => {
    const index = start + offset;
    const prev = messages[index - 1];
    return <MatchMessageRow key={message.id} message={message} profile={profile}
      timeDivider={!prev || offset === 0 || message.timestamp - prev.timestamp >= 300_000}
      located={located === message.id} selected={selected === message.id} busy={busy}
      latest={index === messages.length - 1} lastAssistant={lastAssistant === message.id} lastUser={lastUser === message.id}
      speaking={speaking === message.id} thinking={thinking===message.id} translating={thinking===message.id+'-translation'} immersive={immersive} onAction={onAction} onPreview={onPreview} />;
  })}{opening.length>1&&messages[0]&&<div className="match-opening-switch" aria-label="换条开场白">
    <button type="button" disabled={busy} aria-label="上一条开场白" onClick={()=>onAction(messages[0],{kind:'opener',delta:-1})}>‹</button>
    <span>换条开场白 · {opening.indexOf(messages[0].content)+1} / {opening.length}</span>
    <button type="button" disabled={busy} aria-label="下一条开场白" onClick={()=>onAction(messages[0],{kind:'opener',delta:1})}>›</button>
  </div>}</>;
});
