import React from 'react';
import {Square,X} from 'lucide-react';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {ReplyState} from './useMatchReplies';
import {MatchAvatar} from './MatchAvatar';
export function MatchReplyStatus({profile,replyPending,streamingReply,staging,needsReply,replyState,replyError,canRetry,onStop,onRetry,onPreset,onConnect,onClear}:{
 profile:MatchProfile;replyPending:boolean;streamingReply?:string;staging:boolean;needsReply:boolean;replyState?:ReplyState;replyError?:string;canRetry:boolean;
 onStop():void;onRetry():void;onPreset():void;onConnect():void;onClear():void;
}){
 return <>
            {replyPending && streamingReply && (
              <div className="match-message match-message-assistant match-message-streaming">
                <MatchAvatar profile={profile} />
                <div className="match-bubble">
                  <div className="match-bubble-body">
                    <p>{streamingReply}<span className="match-stream-caret" aria-hidden="true" /></p>
                  </div>
                </div>
              </div>
            )}

            {(replyPending || (staging)) && (
              <div className="match-retry">
                <span role="status">{profile.name} 正在输入…</span>
                {replyPending && <button type="button" onClick={onStop}><Square size={12} /> 停止回复</button>}
              </div>
            )}

            {(needsReply || replyState === 'failed') && !replyPending && (
              <div className="match-retry match-retry-error">
                <span role="status">
                  {replyState === 'failed'
                    ? (replyError || '这条回复没送达')
                    : replyState === 'stopped'
                      ? '已停止回复'
                      : '这条消息还没有回复'}
                </span>
                {canRetry && <button type="button" onClick={onRetry}>重试</button>}
                {replyError && /Prefill|后处理/.test(replyError) && <button type="button" onClick={onPreset}>预设设置</button>}
                {replyError && /Key|通道|额度|网络|模型/.test(replyError) && <button type="button" onClick={onConnect}>连接设置</button>}
                <button type="button" aria-label="关闭回复状态" onClick={onClear}><X size={14} /></button>
              </div>
            )}
</>;
}
