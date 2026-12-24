import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Sparkles, X } from 'lucide-react';
import { useOverlayBack } from './useOverlayBack';

export interface TavernCaptionRefineModalProps {
  open: boolean;
  title: string;
  imageUrls: string[];
  initialCaptions: string[];
  onConfirm: (captions: string[]) => void;
  onCancel: () => void;
}

export const TavernCaptionRefineModal: React.FC<TavernCaptionRefineModalProps> = ({
  open,
  title,
  imageUrls,
  initialCaptions,
  onConfirm,
  onCancel,
}) => {
  const [drafts, setDrafts] = useState<string[]>(initialCaptions);

  useEffect(() => {
    if (open) setDrafts(initialCaptions.map((c) => c || ''));
  }, [open, initialCaptions]);

  useOverlayBack(onCancel, open);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[132] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div
        className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-[26px] border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50 to-indigo-50/70 px-4 py-3">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-800">
            <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭识图精修"
            className="rounded-full p-1 text-slate-500 hover:bg-white/80 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <p className="text-[10.5px] leading-relaxed text-slate-500">
            AI 已提取画面描述。你可以在此微调人物动作、场景细节或衣着文字，确认后将写入本条消息的识图记忆并同步给模型上下文。
          </p>
          {imageUrls.map((url, idx) => (
            <div key={idx} className="space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5">
              <div className="flex items-center gap-2.5">
                <img
                  src={url}
                  alt={`待精修图片 ${idx + 1}`}
                  className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[10.5px] font-black text-slate-700">图片 #{idx + 1} 识图描述</div>
                  <div className="text-[9.5px] text-slate-400">留空则跳过该图的文字描述</div>
                </div>
              </div>
              <textarea
                rows={3}
                value={drafts[idx] ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setDrafts((prev) => prev.map((item, i) => (i === idx ? val : item)));
                }}
                placeholder="输入或微调这张图片的画面描述…"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11.5px] leading-relaxed text-slate-800 outline-none focus:border-indigo-400"
              />
            </div>
          ))}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-100"
          >
            使用原结果 / 跳过
          </button>
          <button
            type="button"
            onClick={() => onConfirm(drafts.map((d) => d.trim()))}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-[11px] font-black text-white shadow-sm hover:bg-indigo-500"
          >
            <Check className="h-3.5 w-3.5" />
            确认写入记忆
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
