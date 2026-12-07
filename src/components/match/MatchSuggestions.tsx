import React from 'react';
import {Lightbulb,RefreshCw,Send,X} from 'lucide-react';
export function MatchSuggestions({loading,suggestions,blocked,onRefresh,onClose,onInsert,onSend}:{loading:boolean;suggestions?:readonly string[];blocked:boolean;onRefresh():void;onClose():void;onInsert(text:string):void;onSend(text:string):void}){
 return (
            <div className="match-suggestions" aria-label="AI 回复建议">
              <div className="match-suggestions-head">
                <span><Lightbulb size={13} aria-hidden="true" /> 帮我想想</span>
                <div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onRefresh}
                  >
                    <RefreshCw size={12} className={loading ? 'animate-spin' : undefined} /> 换一批
                  </button>
                  <button
                    type="button"
                    aria-label="关闭回复建议"
                    onClick={onClose}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
              {loading ? (
                <p className="match-suggestions-loading">正在结合对话构思下一句…</p>
              ) : (
                <div className="match-suggestions-list">
                  {suggestions?.map((line, i) => (
                    <div className="match-suggestion-item" key={i}>
                      <button type="button" onClick={()=>onInsert(line)}>
                        <small>{['直球', '暧昧', '调侃'][i]}</small> {line}
                      </button>
                      <button type="button" aria-label="直接发送此条建议" disabled={blocked} onClick={()=>onSend(line)}><Send size={14} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
 );
}
