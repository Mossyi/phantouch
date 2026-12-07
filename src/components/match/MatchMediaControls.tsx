import React from 'react';
import {Loader2,X} from 'lucide-react';
export function MatchMediaControls({name,showGenerator,mediaWork,imagePrompt,blocked,attached,onPrompt,onGenerate,onCancel,onClose,onPreview,onRemove}:{
 name:string;showGenerator:boolean;mediaWork?:'preparing'|'generating'|'selfie';imagePrompt:string;blocked:boolean;attached?:string;
 onPrompt(text:string):void;onGenerate():void;onCancel():void;onClose():void;onPreview(data:string):void;onRemove():void;
}){
 return <>
          {(showGenerator || mediaWork === 'generating') && (
            <section className="match-image-generator" aria-label="生成图片">
              <label>
                想生成什么画面？
                <textarea
                  rows={2}
                  maxLength={600}
                  value={imagePrompt}
                  disabled={mediaWork === 'generating'}
                  placeholder="例如：雨夜便利店的窗边，一杯热咖啡"
                  onChange={e=>onPrompt(e.target.value)}
                />
              </label>
              <p>沿用已配置的生图通道。只发送这里的描述，不发送聊天或附件。</p>
              <div>
                {mediaWork === 'generating' ? (
                  <button type="button" onClick={onCancel}>取消生成</button>
                ) : (
                  <>
                    <button type="button" onClick={onClose}>收起</button>
                    <button
                      type="button"
                      disabled={!imagePrompt.trim() || blocked || Boolean(mediaWork)}
                      onClick={onGenerate}
                    >
                      生成并加入聊天
                    </button>
                  </>
                )}
              </div>
            </section>
          )}

          {(mediaWork === 'preparing' || mediaWork === 'selfie') && (
            <div className="match-media-progress" role="status">
              <Loader2 size={14} className="animate-spin" />
              <span>{mediaWork === 'selfie' ? `${name} 正在准备照片…` : '正在准备图片…'}</span>
              <button type="button" onClick={onCancel}>取消</button>
            </div>
          )}

          {attached && (
            <div className="match-attachment-draft">
              <button type="button" aria-label="预览待发送图片" onClick={()=>onPreview(attached)}>
                <img src={attached} alt="待发送图片" />
              </button>
              <span>待发送图片 · 发送后由聊天模型处理</span>
              <button
                type="button"
                aria-label="移除待发送图片"
                disabled={blocked}
                onClick={onRemove}
              >
                <X size={17} />
              </button>
            </div>
          )}

</>;
}
