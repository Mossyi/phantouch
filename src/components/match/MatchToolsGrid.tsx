import React,{useEffect,type RefObject} from 'react';
import {Camera,Focus,History,ImagePlus,Images,Lightbulb,MessageSquarePlus,Mic,Phone,SlidersHorizontal,Sparkles,Volume2,Wand2} from 'lucide-react';
export interface MatchToolsGridProps {
  onUpload: () => void;
  onGenerate: () => void;
  onSelfie: () => void;
  onSuggest: () => void;
  onStarters: () => void;
  onCall: (direction:"outgoing"|"incoming")=>void;
  onContinue: () => void;
  onHistory: () => void;
  onGallery: () => void;
  onGift:()=>void;
  onVoiceReply:()=>void;
  onSettings: () => void;
  uploadDisabled: boolean;
  generateDisabled: boolean;
  continueDisabled: boolean;

  onQueue:()=>void;
  onClean:()=>void;
}
export function MatchToolsGrid({onUpload,onGenerate,onSelfie,onSuggest,onStarters,onCall,onContinue,onHistory,onGallery,onGift,onVoiceReply,onSettings,onQueue,onClean,uploadDisabled,generateDisabled,continueDisabled,anchor,layerRef,onClose}:MatchToolsGridProps&{anchor:HTMLFormElement|null;layerRef:RefObject<HTMLDivElement>;onClose():void}){
  useEffect(() => {
    const panel = layerRef.current;
    if (!panel) return;
    const position = () => {
      const top = anchor?.getBoundingClientRect().top;
      if (top !== undefined) panel.style.setProperty('--match-tools-bottom', `${Math.max(12, window.innerHeight - top + 8)}px`);
    };
    position();
    window.addEventListener('resize', position);
    window.visualViewport?.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('resize', position);
    };
  }, [anchor]);

  const choose = (action: () => void) => {
    onClose();
    action();
  };


 return <>
<section className="match-tools-group"><h3>互动与媒体</h3><div className="match-tools-grid"><button type="button" data-tool="upload" disabled={uploadDisabled} onClick={() => choose(onUpload)}>
            <ImagePlus size={22} aria-hidden="true" /><span>上传图片</span>
          </button>
<button type="button" data-tool="generate" disabled={generateDisabled} onClick={() => choose(onGenerate)}>
            <Wand2 size={22} aria-hidden="true" /><span>生成图片</span>
          </button>
<button type="button" data-tool="selfie" disabled={generateDisabled} onClick={() => choose(onSelfie)}>
            <Camera size={22} aria-hidden="true" /><span>让TA发图</span>
          </button>
<button type="button" data-tool="suggest" disabled={uploadDisabled} onClick={() => choose(onSuggest)}>
            <Lightbulb size={22} aria-hidden="true" /><span>帮我想想</span>
          </button>
<button type="button" data-tool="gift" disabled={generateDisabled} onClick={()=>choose(onGift)}>🎁 <span>送份心意</span></button></div></section>
<section className="match-tools-group"><h3>玩法与声音</h3><div className="match-tools-grid"><button type="button" data-tool="starters" onClick={() => choose(onStarters)}>
            <Sparkles size={22} aria-hidden="true" /><span>情景玩法</span>
          </button>
<button type="button" data-tool="continue" disabled={continueDisabled} onClick={() => choose(onContinue)}>
            <MessageSquarePlus size={22} aria-hidden="true" /><span>催TA续说</span>
          </button>
<button type="button" data-tool="call" disabled={generateDisabled} onClick={()=>choose(()=>onCall("outgoing"))}><Phone size={22}/><span>语音连麦</span></button>
<button type="button" data-tool="incoming" disabled={generateDisabled} onClick={()=>choose(()=>onCall("incoming"))}><Phone size={22}/><span>让 TA 打给我</span></button>
<button type="button" data-tool="voice-reply" disabled={generateDisabled} onClick={()=>choose(onVoiceReply)}><Mic size={21}/><span>让 TA 发语音</span></button>
<button type="button" data-tool="queue" disabled={generateDisabled} onClick={()=>choose(onQueue)}><Volume2 size={22}/><span>连播后续回复</span></button></div></section>
<section className="match-tools-group"><h3>记录与视图</h3><div className="match-tools-grid"><button type="button" data-tool="history" onClick={() => choose(onHistory)}>
            <History size={22} aria-hidden="true" /><span>聊天记录</span>
          </button>
<button type="button" data-tool="gallery" onClick={() => choose(onGallery)}>
            <Images size={22} aria-hidden="true" /><span>聊天相册</span>
          </button>
<button type="button" data-tool="settings" onClick={() => choose(onSettings)}>
            <SlidersHorizontal size={22} aria-hidden="true" /><span>角色设定</span>
          </button>
<button type="button" data-tool="clean" onClick={()=>choose(onClean)}><Focus size={22}/><span>沉浸纯净模式</span></button></div></section>
 </>;
}
