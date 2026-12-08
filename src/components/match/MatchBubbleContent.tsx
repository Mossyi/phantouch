import {canBookmarkMatchMessage} from '../../core/match/matchBookmarks';
import {MatchBookmarkEditor} from './MatchBookmarkEditor';
import {canTranslateMatchMessage} from '../../core/match/matchPresentation';
import {MATCH_GIFTS,MATCH_FATE_NAMES} from '../../core/match/matchSocial';
import {canMatchInnerThought} from '../../core/match/matchRooms';
import {formatMatchCallDuration} from '../../core/match/matchRooms';
import {MATCH_REACTIONS,type MatchReaction} from '../../core/match/matchRooms';
import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Image as ImageIcon,
  Pencil,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  MAX_MATCH_USER_INPUT_LENGTH,
  parseMatchMessageSegments,
  type MatchMessage,
} from '../../core/match/matchRooms';

const formatToolCallPill = (toolName: string, args: Record<string, unknown>): string => {
  switch (toolName) {
    case 'set_ems_strength': {
      const ch = typeof args.channel === 'string' ? args.channel.toUpperCase() : '';
      const a = args.channel_a ?? args.strengthA;
      const b = args.channel_b ?? args.strengthB;
      const s = args.strength;
      const sec = args.duration_sec ?? args.duration;
      const parts = [
        ch && s !== undefined ? `${ch}:${s}` : '',
        !ch && a !== undefined ? `A:${a}` : '',
        !ch && b !== undefined ? `B:${b}` : '',
        !ch && a === undefined && b === undefined && s !== undefined ? `${s}` : '',
      ].filter(Boolean).join(' ');
      return `电击 ${parts || '触发'}${sec ? ` (${sec}s)` : ''}`;
    }
    case 'send_ems_wave':
      return `波形 ${String(args.wave_name || args.wave || '')}${args.duration_sec ? ` (${args.duration_sec}s)` : ''}`;
    case 'set_toy_motor': {
      const motors = [
        args.motor_a !== undefined ? `A:${args.motor_a}` : '',
        args.motor_b !== undefined ? `B:${args.motor_b}` : '',
        args.motor_c !== undefined ? `C:${args.motor_c}` : '',
      ].filter(Boolean).join(' ');
      const legacy = `${args.motor ?? args.channel ?? ''} ${args.intensity ?? args.speed ?? ''}`.trim();
      return `马达 ${motors || legacy || '调速'}`.trim();
    }
    case 'play_toy_pattern':
    case 'toy_pattern':
      return `律动 ${String(args.pattern || args.pattern_name || '模式')}${args.duration_sec ? ` (${args.duration_sec}s)` : ''}`;
    case 'toy_turbo':
      return `暴走 Turbo${args.duration_sec ? ` (${args.duration_sec}s)` : ''}`;
    case 'toy_edge':
      return `边缘控射${args.duration_sec ? ` (${args.duration_sec}s)` : ''}`;
    case 'control_enema':
      return `灌肠 ${String(args.action || '执行')}`;
    case 'enema_fill':
      return `灌肠注水${args.duration_sec ? ` (${args.duration_sec}s)` : ''}`;
    case 'enema_drain':
      return `灌肠排水${args.duration_sec ? ` (${args.duration_sec}s)` : ''}`;
    case 'enema_pattern':
      return `灌肠律动 ${String(args.pattern || '')}`.trim();
    case 'emergency_stop':
      return '急停';
    default:
      return toolName;
  }
};

export interface MatchBubbleContentProps {
  message: MatchMessage;
  isLatest: boolean;
  isLatestAssistant: boolean;
  isLatestUser: boolean;
  selected: boolean;
  busy: boolean;
  speakingThis: boolean;
  onToggleSelect: () => void;
  onSpeak: () => void;
  onThought:()=>void;
  thinking:boolean;
  translating:boolean;
  onTranslate():void;
  onBookmark(label:string):void;
  onRegenerate: () => void;
  onSwipe: (delta: number) => void;
  onEditSave: (nextContent: string, resendAfter?: boolean) => void;
  onCopy: () => void;
  onRewind: () => void;
  onFork: () => void;
  onDelete: () => void;
  onGenerateFromAttachment: (description: string) => void;
  onQuote: () => void;
  onRemember: () => void;
  onPromise:()=>void;
  onStar:()=>void; onPoster:()=>void; onReact:(reaction:MatchReaction)=>void;
  immersiveActions: boolean;
  renderStoredImage?: React.ReactNode;
}

const MatchQuizCard=React.lazy(()=>import('./MatchQuizCard').then(m=>({default:m.MatchQuizCard})));
const MatchVoiceBubble=React.lazy(()=>import("./MatchVoiceBubble").then(m=>({default:m.MatchVoiceBubble})));

export const MatchBubbleContent = React.memo(function MatchBubbleContent({
  message,
  isLatest,
  isLatestAssistant,
  isLatestUser,
  selected,
  busy,
  speakingThis,
  onToggleSelect,
  onSpeak,onThought,thinking,onTranslate,translating,onBookmark,
  onRegenerate,
  onSwipe,
  onEditSave,
  onCopy,
  onRewind,
  onDelete,
  onGenerateFromAttachment,
  renderStoredImage,
  onFork, onQuote, onRemember,onPromise, onStar, onPoster, onReact, immersiveActions,
}: MatchBubbleContentProps) {
  const [thoughtOpen,setThoughtOpen]=React.useState(false),[translationOpen,setTranslationOpen]=React.useState(false);
  React.useEffect(()=>{setThoughtOpen(false);setTranslationOpen(false);},[message.content]);
  const detailsRef=React.useRef<HTMLDetailsElement>(null);
  const [bookmarkEditor,setBookmarkEditor]=React.useState(false);
  React.useEffect(()=>{if(detailsRef.current)detailsRef.current.open=false;},[selected,message.id]);
  React.useEffect(()=>{setBookmarkEditor(false);},[message.id]);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(message.content);
  const [expandedAttach, setExpandedAttach] = useState<Record<number, boolean>>({});

  const segments = useMemo(() => parseMatchMessageSegments(message.content), [message.content]);
  const swipeCount = message.swipes?.length ?? 0;
  const swipeIndex = swipeCount > 0 ? Math.min(swipeCount - 1, Math.max(0, message.swipeIndex ?? swipeCount - 1)) : 0;

  const startEdit = () => {
    setEditText(message.content);
    setEditing(true);
  };

  const commitEdit = (resendAfter = false) => {
    const trimmed = editText.trim();
    if (!trimmed && !message.imageKind) return;
    setEditing(false);
    onEditSave(trimmed, resendAfter);
  };

  const handleBubbleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, textarea, input, a, summary, .match-quiz-card details, .match-inner-thought, .match-translation, .match-bookmark-editor')) return;
    const selection = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
    if (selection && selection.trim().length > 0) return;
    onToggleSelect();
  };

  const gift=message.gift&&MATCH_GIFTS.find(g=>g.id===message.gift?.id);
  const call=message.callMeta;
  return (
    <div className={`match-bubble${selected ? ' match-bubble-selected' : ''}`} onClick={handleBubbleClick}>
      {renderStoredImage}
      {message.bookmarkOnly&&<p className="match-media-label">原图片未包含在存档中</p>}
      {message.quotedText && <blockquote className="match-message-quote">{message.quotedText}</blockquote>}

      {editing ? (
        <div className="match-inline-editor">
          <textarea
            rows={Math.min(6, Math.max(2, editText.split('\n').length + 1))}
            maxLength={message.role === 'assistant' ? 6000 : MAX_MATCH_USER_INPUT_LENGTH}
            value={editText}
            onChange={(event) => setEditText(event.target.value)}
            aria-label="编辑消息内容"
          />
          <div className="match-inline-editor-actions">
            <button type="button" onClick={() => setEditing(false)}>
              <X size={13} /> 取消
            </button>
            {isLatestUser && !busy && (
              <button type="button" className="match-btn-accent" onClick={() => commitEdit(true)}>
                <RefreshCw size={13} /> 保存并重发
              </button>
            )}
            <button type="button" className="match-btn-primary" onClick={() => commitEdit(false)}>
              <Check size={13} /> 保存
            </button>
          </div>
        </div>
      ) : message.quizMeta ? <React.Suspense fallback={<p>{message.content}</p>}><MatchQuizCard quiz={message.quizMeta}/></React.Suspense> : gift ? <article className="match-gift-card"><span aria-hidden="true">{gift.emoji}</span><div><small>送份心意</small><strong>{gift.name}</strong>{message.gift?.note&&<p>{message.gift.note}</p>}</div></article>
        : call ? <article className="match-call-card"><span aria-hidden="true">☎</span><div><strong>{call.direction==="incoming"?"来电":"去电"} · {call.status==="connected"?"已接通":call.status==="missed"?"未接":"已拒接"}</strong>{call.status==="connected"&&<small>{formatMatchCallDuration(call.durationSec)}</small>}</div></article>
        : message.fateMeta ? <article className="match-fate-result"><small>{MATCH_FATE_NAMES[message.fateMeta.kind]}</small><strong>{message.fateMeta.result}</strong>{message.fateMeta.prompt&&<p>{message.fateMeta.prompt}</p>}</article>
        : message.voiceMode&&message.content ? <React.Suspense fallback={<p>{message.content}</p>}><MatchVoiceBubble immersive={immersiveActions} text={message.content} playing={speakingThis} onPlay={onSpeak} disabled={busy}/></React.Suspense>
      : (
        message.content && (
          <div className="match-bubble-body">
            {segments.map((seg, idx) =>
              seg.type === 'attachment' ? (
                <div className="match-text-attachment" key={idx}>
                  <div className="match-text-attachment-head">
                    <span><ImageIcon size={13} aria-hidden="true" /> 文字影像附件</span>
                    <button
                      type="button"
                      onClick={() => setExpandedAttach(prev => ({ ...prev, [idx]: !prev[idx] }))}
                    >
                      {expandedAttach[idx] ? '收起描述' : '查看画面描述'}
                    </button>
                  </div>
                  {expandedAttach[idx] && <p className="match-text-attachment-desc">{seg.content}</p>}
                  <button
                    type="button"
                    className="match-text-attachment-gen"
                    disabled={busy}
                    onClick={() => onGenerateFromAttachment(seg.content)}
                  >
                    <Wand2 size={13} aria-hidden="true" /> AI 画出这张图
                  </button>
                </div>
              ) : (
                <p key={idx}>{immersiveActions && message.role === 'assistant'
                  ? seg.content.split(/(（[^（）\n]+）|\*[^*\n]+\*)/g).map((part, i) => i % 2 ? <em className="match-narrative-action" key={i}>{part}</em> : part)
                  : seg.content}</p>
              ),
            )}
          </div>
        )
      )}

      {message.toolCalls && message.toolCalls.length > 0 && (
        <div className="match-tool-pills" aria-label="已触发的硬件动作">
          {message.toolCalls.map((call, idx) => (
            <span className="match-tool-pill" key={call.id || `${call.timestamp}-${idx}`}>
              <Zap size={11} aria-hidden="true" />
              {call.summary || formatToolCallPill(call.toolName, call.args)}
            </span>
          ))}
        </div>
      )}

      {!editing && swipeCount > 1 && message.role === 'assistant' && (
        <div className="match-swipe-bar" aria-label="切换重生成版本">
          <button type="button" aria-label="上一条候选" disabled={busy} onClick={() => onSwipe(-1)}>
            <ChevronLeft size={14} />
          </button>
          <span>{swipeIndex + 1} / {swipeCount}</span>
          <button type="button" aria-label="下一条候选" disabled={busy} onClick={() => onSwipe(1)}>
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {!editing&&thoughtOpen&&message.innerThought&&canMatchInnerThought(message)&&<p className="match-inner-thought">💭 {message.innerThought}</p>}
      {!editing&&translationOpen&&message.translation&&<p className="match-translation">🌐 {message.translation}</p>}
      {!editing&&(message.starred||message.reaction||(message.innerThought&&canMatchInnerThought(message))||message.translation||message.bookmark)&&<div className="match-bubble-badges">
        {message.starred&&<span aria-label="已收藏金句">★</span>}
        {message.reaction&&<button type="button" aria-label={"取消回应 "+message.reaction} onClick={()=>message.reaction&&onReact(message.reaction)}>{message.reaction}</button>}
        {message.innerThought&&canMatchInnerThought(message)&&<button type="button" aria-label="显示或收起心声" aria-expanded={thoughtOpen} onClick={()=>setThoughtOpen(x=>!x)}>💭</button>}
        {message.bookmark&&<button type="button" disabled={busy} className="match-bookmark-badge" onClick={()=>setBookmarkEditor(x=>!x)}>📑 {message.bookmark}</button>}
        {message.translation&&<button type="button" aria-label="显示或收起译文" aria-expanded={translationOpen} onClick={()=>setTranslationOpen(x=>!x)}>🌐</button>}
      </div>}
      {!editing&&bookmarkEditor&&<MatchBookmarkEditor message={message} onSave={onBookmark} onClose={()=>setBookmarkEditor(false)}/>}
      {!editing && (selected || isLatestAssistant) && (
        <div className={`match-msg-actions${selected ? ' match-msg-actions-full' : ''}`}>
          {message.role === 'assistant' && message.content && !message.callMeta && (
            <button
              type="button"
              className={speakingThis ? 'match-msg-action-active' : undefined}
              onClick={onSpeak}
              aria-label={speakingThis ? '停止朗读' : '朗读这条消息'}
            >
              {speakingThis ? <Square size={12} /> : <Volume2 size={12} />}
              <span>{speakingThis ? '停止' : '朗读'}</span>
            </button>
          )}


          {isLatestAssistant && message.imageKind !== 'generated' && !message.callMeta && (
            <button type="button" disabled={busy} onClick={onRegenerate} aria-label="换一条回复">
              <RefreshCw size={12} />
              <span>换一条</span>
            </button>
          )}
          {selected && (
            <>
              {canMatchInnerThought(message)&&<button type="button" disabled={thinking||(!message.innerThought&&busy)} aria-expanded={thoughtOpen&&!!message.innerThought} onClick={()=>{if(message.innerThought){setThoughtOpen(x=>!x);return;}setThoughtOpen(true);onThought();}}>{thinking?'正在读取心声…':message.innerThought&&thoughtOpen?'收起心声':'💭 偷看心声'}</button>}
              <div className="match-reactions" aria-label="快捷回应">{MATCH_REACTIONS.map(reaction=><button type="button" key={reaction} aria-pressed={message.reaction===reaction} onClick={()=>onReact(reaction)}>{reaction}</button>)}</div>
              {message.content && <><button type="button" aria-pressed={!!message.starred} onClick={onStar}>{message.starred?'取消金句':'⭐ 收藏金句'}</button></>}

              {message.content && (
                <button type="button" onClick={onCopy} aria-label="复制文字">
                  <Copy size={12} />
                  <span>复制</span>
                </button>
              )}
              {message.content && <button type="button" onClick={onQuote}>引用回复</button>}
              <details className="match-message-more" ref={detailsRef} onClick={e=>{
                if(e.target instanceof Element&&e.target.closest('button')&&detailsRef.current)detailsRef.current.open=false;
              }}><summary>更多 ▾</summary><div className="match-msg-actions match-msg-actions-secondary">
              {canBookmarkMatchMessage(message)&&<button type="button" disabled={busy} onClick={()=>setBookmarkEditor(true)}>{message.bookmark?"✏️ 修改书签":"📑 设为章节书签"}</button>}
              {canTranslateMatchMessage(message)&&<button type="button" disabled={translating||(!message.translation&&busy)} aria-expanded={translationOpen&&!!message.translation} onClick={()=>{if(message.translation){setTranslationOpen(x=>!x);return;}setTranslationOpen(true);onTranslate();}}>{translating?'翻译中…':message.translation?(translationOpen?'收起译文':'展开译文'):'🌐 翻译此条'}</button>}
              {message.content.trim()&&<button type="button" onClick={onPoster}>🖼️ 生成海报</button>}
              {message.content && <button type="button" onClick={onRemember}>记入记忆</button>}
              {!!message.content.trim()&&!message.imageKind&&!message.callMeta&&!message.fateMeta&&!message.quizMeta&&!message.gift&&<button type="button" disabled={busy} onClick={onPromise}>📌 设为约定</button>}
              {!message.bookmarkOnly&&!message.quizMeta&&!message.gift&&!message.fateMeta&&!message.callMeta&&<button type="button" disabled={busy} onClick={startEdit} aria-label="编辑消息">
                <Pencil size={12} />
                <span>编辑</span>
              </button>}
              {!isLatest && <button type="button" disabled={busy} onClick={onFork}>从此分叉</button>}
              {!isLatest && (
                <button type="button" disabled={busy} onClick={onRewind} aria-label="回溯到此条">
                  <RotateCcw size={12} />
                  <span>回溯</span>
                </button>
              )}
              <button type="button" className="match-msg-action-danger" disabled={busy} onClick={onDelete} aria-label="删除此条">
                <Trash2 size={12} />
                <span>删除</span>
              </button>
              </div></details>
            </>
          )}
        </div>
      )}
    </div>
  );
});
