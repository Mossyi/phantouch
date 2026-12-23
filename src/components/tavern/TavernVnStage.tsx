import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  History,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { TavernCharacterCard, TavernEmotionKey } from '../../core/tavern/tavernTypes';
import { CANONICAL_TAVERN_EMOTION_MAP } from '../../core/tavern/tavernEmotions';
import { immersiveStreamingText } from '../../core/tavern/immersiveStory';
import { stripThinkingArtifacts } from '../../core/tavern/tavernTextSanitizer';
import { useOverlayBack } from './useOverlayBack';

export interface VnStageMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  speakerCardId?: string;
  emotion?: TavernEmotionKey;
  timestamp?: number;
  activeCandidateIndex?: number;
}

export interface TavernVnStageProps {
  open: boolean;
  onClose: () => void;
  activeCard: TavernCharacterCard;
  participants: TavernCharacterCard[];
  mutedIds?: string[];
  initialHideMutedSprites?: boolean;
  onToggleHideMutedSprites?: (next: boolean) => void;
  messages: VnStageMessage[];
  streamingReply: string;
  streamingSpeaker?: TavernCharacterCard;
  isLoading: boolean;
  userName: string;
  onSend: (text: string) => void;
  onAbort?: () => void;
  onRegenerate?: () => void;
  onSwitchCandidate?: (direction: -1 | 1) => void;
  activeCandidateInfo?: { index: number; total: number } | null;
  onSpeak?: (text: string, speakerCardId?: string) => void;
  isTtsSpeaking?: boolean;
  onStopTts?: () => void;
  /** Wave 48 (ST `extensions/expressions`): 立绘缩放（75..135%）与不透明度（55..100%） */
  spriteScale?: number;
  spriteOpacity?: number;
  onChangeSpriteStyle?: (patch: { vnSpriteScale?: number; vnSpriteOpacity?: number }) => void;
}

const EMOTION_ASSET_SYNONYMS: Record<string, string[]> = {
  neutral: ['neutral', 'default', 'normal', 'idle', 'calm', '默认', '平静'],
  smile: ['smile', 'happy', 'joy', 'laugh', 'glad', 'cheerful', '开心', '微笑', '喜'],
  blush: ['blush', 'shy', 'embarrass', 'fluster', 'bashful', '害羞', '脸红'],
  aroused: ['aroused', 'arouse', 'horny', 'love', 'flirt', 'seduc', 'lust', '动情', '魅', '爱'],
  angry: ['angry', 'mad', 'furious', 'annoy', 'rage', 'pout', '生气', '愤怒'],
  sad: ['sad', 'cry', 'tear', 'sorrow', 'depress', 'grief', '难过', '哭', '伤心'],
  shocked: ['shocked', 'shock', 'surprise', 'surprised', 'amaze', 'gasp', '惊讶', '震惊', '错愕'],
  smug: ['smug', 'wink', 'tease', 'grin', 'smirk', 'playful', '戏谑', '坏笑', '调侃'],
};

import { resolveCardActiveExpressions } from '../../core/tavern/tavernCostumes';

export const resolveCardPortrait = (card: TavernCharacterCard, emotion?: TavernEmotionKey): string | null => {
  const exp = resolveCardActiveExpressions(card);
  if (exp) {
    if (emotion && exp[emotion]) return exp[emotion] || null;
    if (exp.neutral) return exp.neutral || null;
    const firstValid = Object.values(exp).find((v) => typeof v === 'string' && v.length > 0);
    if (firstValid) return firstValid;
  }
  // 自动匹配 .charx V3 内嵌表情立绘资产（card.v3Assets）
  if (card.v3Assets && typeof card.v3Assets === 'object') {
    const entries = Object.entries(card.v3Assets).filter(
      ([, uri]) => typeof uri === 'string' && /^(?:data:image\/|https:\/\/)/i.test(uri),
    );
    if (entries.length > 0) {
      const targetKey = (emotion || 'neutral').toLowerCase();
      const aliases = EMOTION_ASSET_SYNONYMS[targetKey] || [targetKey];
      const exact = entries.find(([name]) => {
        const lower = name.toLowerCase().replace(/\.[a-z0-9]+$/i, '');
        return lower === targetKey || aliases.some((a) => lower === a || lower.endsWith(`_${a}`) || lower.includes(a));
      });
      if (exact) return exact[1];
      const neutralFallback = entries.find(([name]) => {
        const lower = name.toLowerCase();
        return EMOTION_ASSET_SYNONYMS.neutral.some((a) => lower.includes(a));
      });
      if (neutralFallback) return neutralFallback[1];
    }
  }
  if (card.avatar && /^(?:data:image\/|https:\/\/)/i.test(card.avatar)) {
    return card.avatar;
  }
  return null;
};

const cleanVnDialogueText = (raw: string): string => {
  let text = immersiveStreamingText(stripThinkingArtifacts(raw || '', false));
  // 剥离社区角色卡附带的 HTML 状态栏、样式、选项与变量标签（使用反向引用 \1 防止跨标签误吞，并过滤流式未闭合尾部）
  text = text
    .replace(/<(custom-style|style|script|UpdateVariable|variable_update|mvu_update|JSONPatch|status_block|StatusBlock|status_panel|char_status|status[1-9]|status|options|choices|details)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(?:custom-style|style|script|UpdateVariable|variable_update|mvu_update|JSONPatch|status_block|StatusBlock|status_panel|char_status|status[1-9]|options|choices|details)\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<\s*(?:StatusPlaceHolderImpl|Map)\b[^>]*\/?\s*>/gi, '')
    .replace(/<\s*\/?\s*content\b[^>]*>/gi, '')
    .replace(/```(?:html|xml|json)[\s\S]*?```/gi, '')
    .replace(/<\/?(?:div|span|section|table|tr|td|th|thead|tbody|p|br|hr|ul|ol|li|b|strong|i|em|h[1-6]|img|svg|path|button|a|blockquote|pre|code)[^>]*>/gi, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
};

const splitParagraphs = (raw: string): string[] => {
  const cleaned = cleanVnDialogueText(raw);
  if (!cleaned) return ['……'];
  const lines = cleaned
    .split(/\n{2,}|(?<=[。！？!?…”])\n+/)
    .map((line: string) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : [cleaned];
};

export const TavernVnStage: React.FC<TavernVnStageProps> = ({
  open,
  onClose,
  activeCard,
  participants,
  mutedIds = [],
  initialHideMutedSprites = false,
  onToggleHideMutedSprites,
  messages,
  streamingReply,
  streamingSpeaker,
  isLoading,
  userName,
  onSend,
  onAbort,
  onRegenerate,
  onSwitchCandidate,
  activeCandidateInfo,
  onSpeak,
  isTtsSpeaking = false,
  onStopTts,
  spriteScale = 100,
  spriteOpacity = 100,
  onChangeSpriteStyle,
}) => {
  const [hideHud, setHideHud] = useState(false);
  const [showSpriteControls, setShowSpriteControls] = useState(false);
  const [localSpriteScale, setLocalSpriteScale] = useState(() => Math.min(135, Math.max(75, Math.round(spriteScale || 100))));
  const [localSpriteOpacity, setLocalSpriteOpacity] = useState(() => Math.min(100, Math.max(55, Math.round(spriteOpacity || 100))));
  useEffect(() => {
    setLocalSpriteScale(Math.min(135, Math.max(75, Math.round(spriteScale || 100))));
  }, [spriteScale]);
  useEffect(() => {
    setLocalSpriteOpacity(Math.min(100, Math.max(55, Math.round(spriteOpacity || 100))));
  }, [spriteOpacity]);
  const [hideMutedSprites, setHideMutedSprites] = useState(initialHideMutedSprites);
  useEffect(() => {
    setHideMutedSprites(initialHideMutedSprites);
  }, [initialHideMutedSprites]);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [showBacklog, setShowBacklog] = useState(false);
  const [draft, setDraft] = useState('');
  const [paragraphIndex, setParagraphIndex] = useState(0);
  const lastAssistantIdRef = useRef<string>('');

  useOverlayBack(() => {
    if (showBacklog) setShowBacklog(false);
    else if (showSpriteControls) setShowSpriteControls(false);
    else if (hideHud) setHideHud(false);
    else onClose();
  }, open);

  const visibleMessages = useMemo(
    () => messages.filter((m) => m.role === 'user' || m.role === 'assistant'),
    [messages],
  );

  const latestAssistant = useMemo(
    () => [...visibleMessages].reverse().find((m) => m.role === 'assistant') || null,
    [visibleMessages],
  );

  const activeSpeaker = useMemo(() => {
    if (isLoading && streamingSpeaker) {
      return streamingSpeaker;
    }
    const id = latestAssistant?.speakerCardId;
    if (id) {
      const found = participants.find((c) => c.id === id);
      if (found) return found;
    }
    return activeCard;
  }, [isLoading, streamingSpeaker, latestAssistant?.speakerCardId, participants, activeCard]);

  const activeText = streamingReply.trim()
    ? streamingReply
    : (latestAssistant?.content || activeCard.firstMessage || '……');

  const paragraphs = useMemo(() => splitParagraphs(activeText), [activeText]);

  useEffect(() => {
    if (open) {
      setHideHud(false);
      setShowBacklog(false);
    }
  }, [open, activeCard.id]);

  useEffect(() => {
    const curKey = `${latestAssistant?.id || ''}::${latestAssistant?.activeCandidateIndex ?? 0}`;
    if (curKey !== lastAssistantIdRef.current) {
      lastAssistantIdRef.current = curKey;
      if (!streamingReply.trim()) {
        setParagraphIndex(0);
      }
    }
  }, [latestAssistant?.id, latestAssistant?.activeCandidateIndex, streamingReply]);

  useEffect(() => {
    if (streamingReply.trim()) {
      setParagraphIndex(Math.max(0, paragraphs.length - 1));
    }
  }, [streamingReply, paragraphs.length]);

  useEffect(() => {
    if (!open || !autoAdvance || isLoading || hideHud || showBacklog) return;
    if (paragraphIndex >= paragraphs.length - 1) return;
    const timer = window.setTimeout(() => {
      setParagraphIndex((prev) => Math.min(paragraphs.length - 1, prev + 1));
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [open, autoAdvance, isLoading, hideHud, showBacklog, paragraphIndex, paragraphs.length]);

  const emotionByCardId = useMemo(() => {
    const map = new Map<string, TavernEmotionKey>();
    for (const m of visibleMessages) {
      if (m.role !== 'assistant' || !m.emotion) continue;
      map.set(m.speakerCardId || activeCard.id, m.emotion);
    }
    return map;
  }, [visibleMessages, activeCard.id]);

  if (!open || typeof document === 'undefined') return null;

  const safeIdx = Math.min(paragraphIndex, Math.max(0, paragraphs.length - 1));
  const currentParagraph = paragraphs[safeIdx] || '……';
  const hasMoreParagraphs = safeIdx < paragraphs.length - 1;
  const currentEmotion = latestAssistant?.emotion || 'neutral';
  const mutedSet = new Set(mutedIds);
  const visibleCastPool = participants.length > 1
    ? participants.filter((c) => !hideMutedSprites || !mutedSet.has(c.id) || c.id === activeSpeaker.id)
    : [activeCard];
  const stageCast = (() => {
    if (visibleCastPool.length <= 4) return visibleCastPool.length > 0 ? visibleCastPool : [activeCard];
    const head = visibleCastPool.slice(0, 4);
    if (!head.some((c) => c.id === activeSpeaker.id)) {
      head[head.length - 1] = activeSpeaker;
    }
    return head;
  })();
  const wallpaper = activeCard.sceneWallpaper;
  const overlayOpacity = typeof activeCard.sceneWallpaperOverlay === 'number' ? activeCard.sceneWallpaperOverlay : 0.45;

  const handleAdvanceClick = () => {
    if (hideHud) {
      setHideHud(false);
      return;
    }
    if (hasMoreParagraphs) {
      setParagraphIndex((prev) => Math.min(paragraphs.length - 1, prev + 1));
    }
  };

  const handleSendSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || isLoading) return;
    setDraft('');
    onSend(text);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex flex-col justify-between overflow-hidden bg-neutral-950 text-white select-none"
      onClick={handleAdvanceClick}
    >
      {/* 1. 全屏背景层 */}
      {wallpaper ? (
        <img
          src={wallpaper}
          alt={activeCard.name}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-500"
        />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(128,28,58,0.45),rgba(12,7,14,0.96))]" />
      )}
      <div
        className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-300"
        style={{ opacity: wallpaper ? Math.min(0.82, Math.max(0.2, overlayOpacity)) : 0.35 }}
      />

      {/* 2. 顶部舞台控制栏（置于 flex-col 最顶部） */}
      {!hideHud && (
        <div
          className="relative z-30 flex shrink-0 items-center justify-between gap-1.5 px-2.5 pt-safe-header sm:gap-2 sm:px-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex min-w-0 max-w-[42%] sm:max-w-none items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10.5px] sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-[11px] font-bold backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="hidden shrink-0 sm:inline">VN 舞台</span>
            <span className="hidden text-white/50 sm:inline">·</span>
            <span className="truncate text-rose-200">{activeSpeaker.name}</span>
          </div>

          <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
            <div className="flex min-w-0 items-center gap-1 overflow-x-auto scrollbar-none sm:gap-1.5">
              {participants.length > 1 && mutedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !hideMutedSprites;
                    setHideMutedSprites(next);
                    onToggleHideMutedSprites?.(next);
                  }}
                  className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10.5px] sm:px-2.5 sm:py-1.5 sm:text-[11px] font-bold backdrop-blur-md transition ${
                    hideMutedSprites
                      ? 'border-rose-400/50 bg-rose-500/25 text-rose-100'
                      : 'border-white/15 bg-black/45 text-white/80 hover:bg-black/65'
                  }`}
                  title="隐藏或显示已静音群成员的立绘（ST hideMutedSprites）"
                >
                  <span>{hideMutedSprites ? '显静音' : '藏静音'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setAutoAdvance((v) => !v)}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10.5px] sm:px-2.5 sm:py-1.5 sm:text-[11px] font-bold backdrop-blur-md transition ${
                  autoAdvance
                    ? 'border-amber-400/50 bg-amber-500/25 text-amber-200'
                    : 'border-white/15 bg-black/45 text-white/80 hover:bg-black/65'
                }`}
                title="自动推进段落"
              >
                {autoAdvance ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                <span>Auto</span>
              </button>

              <button
                type="button"
                onClick={() => setShowBacklog(true)}
                className="flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2 py-1 text-[10.5px] sm:px-2.5 sm:py-1.5 sm:text-[11px] font-bold text-white/85 backdrop-blur-md hover:bg-black/65 transition"
                title="台词回看"
              >
                <History className="h-3 w-3" />
                <span>回看</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSpriteControls((v) => !v)}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10.5px] sm:px-2.5 sm:py-1.5 sm:text-[11px] font-bold backdrop-blur-md transition ${
                  showSpriteControls || localSpriteScale !== 100 || localSpriteOpacity !== 100
                    ? 'border-pink-400/50 bg-pink-500/25 text-pink-100'
                    : 'border-white/15 bg-black/45 text-white/85 hover:bg-black/65'
                }`}
                title="调节立绘缩放比例与不透明度（ST Expressions）"
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span className="hidden sm:inline">立绘</span>
              </button>

              <button
                type="button"
                onClick={() => setHideHud(true)}
                className="flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2 py-1 text-[10.5px] sm:px-2.5 sm:py-1.5 sm:text-[11px] font-bold text-white/85 backdrop-blur-md hover:bg-black/65 transition"
                title="隐藏 UI 欣赏立绘"
              >
                <EyeOff className="h-3 w-3" />
                <span className="hidden sm:inline">纯享</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex shrink-0 items-center gap-1 rounded-full border border-rose-400/35 bg-rose-950/70 px-2.5 py-1 text-[10.5px] sm:px-3 sm:py-1.5 sm:text-[11px] font-bold text-rose-100 backdrop-blur-md hover:bg-rose-900/80 transition"
            >
              <Minimize2 className="h-3 w-3" />
              <span>退出</span>
            </button>
          </div>
          {showSpriteControls && (
            <div className="absolute right-3 top-full z-40 mt-2 w-60 rounded-2xl border border-white/20 bg-neutral-950/90 p-3 text-[10px] text-white shadow-2xl backdrop-blur-xl sm:right-5">
              <div className="flex items-center justify-between">
                <span className="font-black text-pink-200">🎛️ 立绘缩放与透明度</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalSpriteScale(100);
                    setLocalSpriteOpacity(100);
                    onChangeSpriteStyle?.({ vnSpriteScale: 100, vnSpriteOpacity: 100 });
                  }}
                  className="rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-white/80 hover:bg-white/20"
                >
                  重置
                </button>
              </div>
              <label className="mt-2.5 block">
                <div className="flex items-center justify-between text-white/80">
                  <span>缩放比例</span>
                  <span className="font-mono font-bold text-pink-200">{localSpriteScale}%</span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={135}
                  step={5}
                  value={localSpriteScale}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setLocalSpriteScale(next);
                    onChangeSpriteStyle?.({ vnSpriteScale: next });
                  }}
                  className="mt-1 w-full accent-pink-400"
                />
              </label>
              <label className="mt-2 block">
                <div className="flex items-center justify-between text-white/80">
                  <span>立绘不透明度</span>
                  <span className="font-mono font-bold text-pink-200">{localSpriteOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={55}
                  max={100}
                  step={5}
                  value={localSpriteOpacity}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setLocalSpriteOpacity(next);
                    onChangeSpriteStyle?.({ vnSpriteOpacity: next });
                  }}
                  className="mt-1 w-full accent-pink-400"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* 3. 舞台立绘层（支持最多 4 位群聊角色同台并排 + 各自独立情绪 + 说话人高亮微动 + 静音压暗） */}
      <div className="pointer-events-none relative z-10 flex min-h-0 flex-1 items-end justify-center gap-2 sm:gap-4 px-3 pb-2">
        {stageCast.map((card) => {
          const isSpeaking = card.id === activeSpeaker.id;
          const isMuted = mutedSet.has(card.id);
          const memberEmotion = isSpeaking ? currentEmotion : (emotionByCardId.get(card.id) || 'neutral');
          const portrait = resolveCardPortrait(card, memberEmotion);
          return (
            <div
              key={card.id}
              className={`relative flex h-full flex-col items-center justify-end transition-all duration-500 ${
                isSpeaking
                  ? 'z-20 scale-105 opacity-100 translate-y-0 brightness-105'
                  : isMuted
                    ? 'z-0 scale-[0.85] opacity-35 translate-y-3 grayscale-[40%]'
                    : 'z-10 scale-[0.92] opacity-70 translate-y-2 brightness-75'
              }`}
            >
              {portrait ? (
                <img
                  src={portrait}
                  alt={card.name}
                  style={{
                    transform: localSpriteScale !== 100 ? `scale(${localSpriteScale / 100})` : undefined,
                    transformOrigin: 'bottom center',
                    opacity: localSpriteOpacity / 100,
                  }}
                  className={`max-h-full w-auto transition-transform duration-300 ${stageCast.length > 2 ? 'max-w-[30vw]' : stageCast.length === 2 ? 'max-w-[44vw]' : 'max-w-[78vw]'} rounded-2xl object-contain ${
                    isSpeaking
                      ? 'drop-shadow-[0_14px_38px_rgba(244,114,182,0.45)]'
                      : 'drop-shadow-[0_14px_35px_rgba(0,0,0,0.75)]'
                  }`}
                />
              ) : (
                <div className="mb-6 flex h-32 w-32 sm:h-40 sm:w-40 items-center justify-center rounded-full border border-white/15 bg-white/10 text-5xl sm:text-6xl shadow-2xl backdrop-blur-md">
                  {card.avatar || '🎭'}
                </div>
              )}
              {stageCast.length > 1 && (
                <span className={`mt-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold backdrop-blur-md ${
                  isSpeaking ? 'bg-pink-500/80 text-white shadow-sm' : 'bg-black/50 text-white/75'
                }`}>
                  {card.nickname || card.name}{isMuted ? ' · 静音' : ''}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* 纯享模式恢复提示 */}
      {hideHud && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setHideHud(false);
          }}
          className="fixed right-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] z-40 flex items-center gap-1 rounded-full border border-white/20 bg-black/45 px-3 py-1.5 text-[11px] font-bold text-white/85 backdrop-blur-md"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>显示对话栏</span>
        </button>
      )}

      {/* 4. 底部 ADV 半透明对话框与输入条 */}
      {!hideHud && (
        <div
          className="relative z-30 mx-auto w-full max-w-4xl px-3 pb-[calc(0.75rem+clamp(0px,env(safe-area-inset-bottom,0px),1.75rem))] sm:px-5 sm:pb-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            onClick={handleAdvanceClick}
            className="cursor-pointer rounded-2xl border border-amber-200/25 bg-neutral-950/85 p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)] backdrop-blur-md sm:p-4"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-gradient-to-r from-rose-600 to-amber-500 px-2.5 py-0.5 text-xs font-extrabold text-white shadow">
                  {activeSpeaker.name}
                </span>
                {CANONICAL_TAVERN_EMOTION_MAP[currentEmotion] && (
                  <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] text-amber-200">
                    {CANONICAL_TAVERN_EMOTION_MAP[currentEmotion].label}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-white/70">
                {!isLoading && activeCandidateInfo && activeCandidateInfo.total > 1 && onSwitchCandidate && (
                  <div className="inline-flex items-center gap-0.5 rounded-md border border-white/15 bg-white/10 px-1 py-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onSwitchCandidate(-1); }}
                      aria-label="上一候选"
                      className="rounded p-0.5 text-white/85 hover:bg-white/20"
                    >
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                    <span className="px-0.5 font-mono text-[9.5px] text-amber-200">
                      {activeCandidateInfo.index + 1}/{activeCandidateInfo.total}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onSwitchCandidate(1); }}
                      aria-label="下一候选"
                      className="rounded p-0.5 text-white/85 hover:bg-white/20"
                    >
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                )}
                {!isLoading && onRegenerate && latestAssistant && (
                  <button
                    type="button"
                    data-testid="vn-stage-regen-btn"
                    onClick={(e) => { e.stopPropagation(); onRegenerate(); }}
                    title="重新生成本段台词"
                    className="inline-flex items-center gap-0.5 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white/85 hover:bg-white/20"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    <span>重摇</span>
                  </button>
                )}
                {!isLoading && (onSpeak || onStopTts) && currentParagraph && (
                  <button
                    type="button"
                    data-testid="vn-stage-tts-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isTtsSpeaking) onStopTts?.();
                      else onSpeak?.(activeText, activeSpeaker.id);
                    }}
                    title={isTtsSpeaking ? '停止朗读' : '朗读当前台词'}
                    className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition ${
                      isTtsSpeaking
                        ? 'border-pink-400/60 bg-pink-500/30 text-pink-100'
                        : 'border-white/15 bg-white/10 text-white/85 hover:bg-white/20'
                    }`}
                  >
                    {isTtsSpeaking ? <VolumeX className="h-2.5 w-2.5" /> : <Volume2 className="h-2.5 w-2.5" />}
                    <span>{isTtsSpeaking ? '静音' : '朗读'}</span>
                  </button>
                )}
                {isLoading && !streamingReply.trim() ? (
                  <span className="font-bold text-amber-300 animate-pulse">生成中…</span>
                ) : (
                  <>
                    {safeIdx > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setParagraphIndex((prev) => Math.max(0, prev - 1));
                        }}
                        className="rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white/85 hover:bg-white/20"
                      >
                        上一段
                      </button>
                    )}
                    <span>{safeIdx + 1} / {paragraphs.length}</span>
                    {hasMoreParagraphs && (
                      <span className="flex items-center gap-0.5 font-bold text-amber-300 animate-pulse">
                        点击继续 <SkipForward className="h-3 w-3" />
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            <div data-allow-scroll="true" className="min-h-[4.25rem] max-h-36 overflow-y-auto text-[13.5px] leading-relaxed text-neutral-100 whitespace-pre-wrap select-text sm:text-[14.5px]">
              {isLoading && !streamingReply.trim() ? '正在构思下一段剧情……' : currentParagraph}
            </div>
          </div>

          {/* 快捷台词发送栏 */}
          <form onSubmit={handleSendSubmit} className="mt-2 flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`以「${userName}」的身份回应 ${activeSpeaker.name}…`}
              disabled={isLoading}
              className="vn-stage-dark-input flex-1 rounded-xl border border-white/20 bg-black/75 px-3.5 py-2 text-xs text-white placeholder:text-white/50 outline-none backdrop-blur-md focus:border-amber-400/60"
            />
            {isLoading && onAbort ? (
              <button
                type="button"
                data-testid="vn-stage-abort-btn"
                onClick={() => onAbort()}
                className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-rose-300/40 bg-rose-600/90 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-rose-500"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>停止</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={isLoading || !draft.trim()}
                className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                <span>发送</span>
              </button>
            )}
          </form>
        </div>
      )}

      {/* 5. 台词回看 Backlog 弹窗 */}
      {showBacklog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={(e) => {
            e.stopPropagation();
            setShowBacklog(false);
          }}
        >
          <div
            className="flex max-h-[80vh] supports-[height:100dvh]:max-h-[80dvh] w-full max-w-2xl flex-col rounded-2xl border border-white/15 bg-neutral-900 text-neutral-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
                <History className="h-4 w-4" />
                <span>剧情台词回看（Backlog）</span>
              </div>
              <button
                type="button"
                onClick={() => setShowBacklog(false)}
                className="rounded-lg p-1 text-white/75 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div data-allow-scroll="true" className="flex-1 space-y-2.5 overflow-y-auto p-4 text-xs">
              {visibleMessages.slice(-40).map((msg) => {
                const speakerName = msg.role === 'user'
                  ? userName
                  : (participants.find((p) => p.id === msg.speakerCardId)?.name || activeCard.name);
                return (
                  <div key={msg.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="mb-1 text-[11px] font-bold text-rose-300">{speakerName}</div>
                    <div className="leading-relaxed text-neutral-200 whitespace-pre-wrap">
                      {msg.role === 'assistant' ? cleanVnDialogueText(msg.content) || '……' : msg.content}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
};
