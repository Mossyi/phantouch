import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Maximize2, X } from 'lucide-react';
import type { TavernCharacterCard, TavernEmotionKey } from '../../core/tavern/tavernTypes';
import { CANONICAL_TAVERN_EMOTION_MAP } from '../../core/tavern/tavernEmotions';
import { resolveCardActiveExpressions } from '../../core/tavern/tavernCostumes';

const WAIFU_EMOTION_SYNONYMS: Record<string, string[]> = {
  neutral: ['neutral', 'default', 'normal', 'idle', 'calm', '默认', '平静'],
  smile: ['smile', 'happy', 'joy', 'laugh', 'glad', '开心', '微笑'],
  blush: ['blush', 'shy', 'embarrass', 'fluster', '害羞', '脸红'],
  aroused: ['aroused', 'love', 'flirt', 'seduc', 'lust', '动情', '魅'],
  angry: ['angry', 'mad', 'furious', 'rage', 'pout', '生气', '愤怒'],
  sad: ['sad', 'cry', 'tear', 'sorrow', '难过', '伤心'],
  shocked: ['shocked', 'surprise', 'surprised', 'gasp', '惊讶', '震惊'],
  smug: ['smug', 'wink', 'tease', 'smirk', 'playful', '戏谑', '坏笑'],
};

export const resolveWaifuPortraitUrl = (card: TavernCharacterCard, emotion?: TavernEmotionKey): string | null => {
  const exp = resolveCardActiveExpressions(card);
  if (exp) {
    if (emotion && exp[emotion]) return exp[emotion] || null;
    if (exp.neutral) return exp.neutral || null;
    const first = Object.values(exp).find((v) => typeof v === 'string' && v.length > 0);
    if (first) return first;
  }
  if (card.v3Assets && typeof card.v3Assets === 'object') {
    const entries = Object.entries(card.v3Assets).filter(
      ([, uri]) => typeof uri === 'string' && /^(?:data:image\/|https:\/\/)/i.test(uri),
    );
    if (entries.length > 0) {
      const target = (emotion || 'neutral').toLowerCase();
      const aliases = WAIFU_EMOTION_SYNONYMS[target] || [target];
      const exact = entries.find(([name]) => {
        const lower = name.toLowerCase().replace(/\.[a-z0-9]+$/i, '');
        return lower === target || aliases.some((a) => lower === a || lower.endsWith(`_${a}`) || lower.includes(a));
      });
      if (exact) return exact[1];
      const fallback = entries.find(([name]) => WAIFU_EMOTION_SYNONYMS.neutral.some((a) => name.toLowerCase().includes(a)));
      if (fallback) return fallback[1];
    }
  }
  if (card.avatar && /^(?:data:image\/|https:\/\/)/i.test(card.avatar)) return card.avatar;
  return null;
};

export interface TavernWaifuPortraitBarProps {
  speaker: TavernCharacterCard;
  emotion?: TavernEmotionKey;
  onPreviewImage: (url: string) => void;
  onClose: () => void;
}

/**
 * ST 1.19 `power-user.js: waifuMode` 伴聊悬浮表情立绘条：
 * 位于酒馆聊天内容区上方，随最新 AI 回复的情绪与当前换装平滑切换高清立绘，
 * 支持紧凑/大画幅一键切换、点击看全图与一键关闭，绝不遮挡顶栏与全局急停按钮。
 */
export const TavernWaifuPortraitBar: React.FC<TavernWaifuPortraitBarProps> = ({
  speaker,
  emotion = 'neutral',
  onPreviewImage,
  onClose,
}) => {
  const [expanded, setExpanded] = useState(false);
  const portraitUrl = useMemo(() => resolveWaifuPortraitUrl(speaker, emotion), [speaker, emotion]);
  const emotionMeta = CANONICAL_TAVERN_EMOTION_MAP[emotion] || CANONICAL_TAVERN_EMOTION_MAP.neutral;
  const displayName = speaker.nickname || speaker.name;

  if (!portraitUrl) return null;

  return (
    <div
      data-waifu-portrait-bar="true"
      className="relative z-[8] mx-2 mt-1.5 shrink-0 overflow-hidden rounded-2xl border border-pink-200/80 bg-gradient-to-b from-slate-900/75 via-slate-900/55 to-slate-950/75 shadow-md backdrop-blur-md transition-all"
    >
      <div className={`relative flex items-end justify-center overflow-hidden transition-all duration-300 ${expanded ? 'h-56' : 'h-32'}`}>
        <img
          src={portraitUrl}
          alt={`${displayName} 表情立绘`}
          onClick={() => onPreviewImage(portraitUrl)}
          className="h-full max-w-full cursor-pointer object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition-transform duration-300 hover:scale-[1.02]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-slate-950/85 to-transparent" />
        <div className="absolute bottom-1.5 left-2.5 flex items-center gap-1.5">
          <span className="max-w-[140px] truncate text-[11px] font-black text-white drop-shadow-xs">
            {displayName}
          </span>
          <span className="rounded-full border border-white/20 bg-white/15 px-1.5 py-0.5 text-[9px] font-bold text-pink-100 backdrop-blur-xs">
            {emotionMeta?.icon || '✨'} {emotionMeta?.label || emotion}
          </span>
        </div>
        <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPreviewImage(portraitUrl)}
            title="查看大图"
            aria-label="查看立绘大图"
            className="rounded-full bg-black/45 p-1 text-white/85 backdrop-blur-xs hover:bg-black/70 hover:text-white"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? '收起为紧凑画幅' : '展开半身大画幅'}
            aria-label={expanded ? '收起立绘' : '展开立绘'}
            className="rounded-full bg-black/45 p-1 text-white/85 backdrop-blur-xs hover:bg-black/70 hover:text-white"
          >
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="关闭伴聊立绘模式"
            aria-label="关闭伴聊立绘"
            className="rounded-full bg-black/45 p-1 text-white/85 backdrop-blur-xs hover:bg-rose-600 hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
