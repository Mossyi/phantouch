import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Clock, MessageSquare, Sparkles, Trophy, X } from 'lucide-react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import {
  computeTavernLifetimeStats,
  type TavernLifetimeStatMessage,
} from '../../core/tavern/tavernLifetimeStats';

export interface TavernLifetimeStatsModalProps {
  open: boolean;
  cards: readonly TavernCharacterCard[];
  getMessagesForCard: (cardId: string) => readonly TavernLifetimeStatMessage[];
  onSelectCard?: (cardId: string) => void;
  onClose: () => void;
}

const formatDurationLabel = (ms: number): string => {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
};

const formatDateShort = (ts: number | null): string => {
  if (!ts) return '尚未开聊';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const TavernLifetimeStatsModal: React.FC<TavernLifetimeStatsModalProps> = ({
  open,
  cards,
  getMessagesForCard,
  onSelectCard,
  onClose,
}) => {
  const stats = useMemo(
    () => (open ? computeTavernLifetimeStats(cards, getMessagesForCard) : null),
    [open, cards, getMessagesForCard],
  );

  if (!open || !stats) return null;

  const totalChars = stats.totalUserChars + stats.totalAiChars;
  const totalMsgs = stats.totalUserMessages + stats.totalAiMessages;

  const content = (
    <div
      className="fixed inset-0 z-[104] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="全酒馆生涯统计总览"
        data-lifetime-stats-modal="true"
        className="flex max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50 via-violet-50 to-sky-50 px-4 py-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <BarChart3 className="h-4 w-4 text-pink-600" />
              <span>全酒馆生涯统计总览（User Lifetime Stats）</span>
            </h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">
              初次互动：{formatDateShort(stats.firstInteractionAt)}
              {stats.activeDaysSpan > 0 ? ` · 跨越 ${stats.activeDaysSpan} 天` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭生涯统计"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-2xl border border-pink-100 bg-pink-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">已互动角色</div>
              <div className="mt-0.5 font-mono text-base font-black text-pink-700">
                {stats.chattedCards}
                <span className="text-[10px] font-normal text-slate-400">/{stats.totalCards}</span>
              </div>
            </div>
            <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">累计消息</div>
              <div className="mt-0.5 font-mono text-base font-black text-violet-700">{totalMsgs}</div>
            </div>
            <div className="rounded-2xl border border-sky-100 bg-sky-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">累计总字数</div>
              <div className="mt-0.5 font-mono text-base font-black text-sky-700">
                {totalChars >= 10000 ? `${(totalChars / 10000).toFixed(1)}万` : totalChars}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">重摇 Swipe</div>
              <div className="mt-0.5 font-mono text-base font-black text-amber-700">{stats.totalSwipes}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/75 px-3 py-2 text-[10px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3 w-3 text-pink-500" />
              玩家 {stats.totalUserMessages} 条 ({stats.totalUserChars} 字) · AI {stats.totalAiMessages} 条 ({stats.totalAiChars} 字)
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-indigo-700">
              <Clock className="h-3 w-3" />
              思考耗时 {formatDurationLabel(stats.totalThinkingMs)}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-700">
              <Trophy className="h-3.5 w-3.5 text-amber-500" />
              <span>最常互动角色 Top 5</span>
            </div>
            {stats.topCharacters.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-[11px] text-slate-400">
                还没有聊天记录，点开任意角色开始第一段故事吧。
              </p>
            ) : (
              <div className="space-y-1.5">
                {stats.topCharacters.map((item, idx) => (
                  <button
                    key={item.cardId}
                    type="button"
                    onClick={() => {
                      onSelectCard?.(item.cardId);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-2.5 rounded-2xl border border-pink-100/80 bg-white px-3 py-2 text-left transition hover:border-pink-300 hover:bg-pink-50/40"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
                        idx === 0
                          ? 'bg-amber-100 text-amber-800'
                          : idx === 1
                            ? 'bg-slate-200 text-slate-700'
                            : idx === 2
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-slate-100 text-slate-500'
                      }`}>
                        {idx + 1}
                      </span>
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-pink-100 bg-pink-50 text-base">
                        {/^(?:https:|data:image\/)/i.test(item.avatar)
                          ? <img src={item.avatar} alt={item.name} className="h-full w-full object-cover" />
                          : item.avatar}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-black text-slate-800">{item.name}</div>
                        <div className="text-[9.5px] text-slate-500">
                          {item.totalMessages} 楼 · {item.totalChars >= 10000 ? `${(item.totalChars / 10000).toFixed(1)}万字` : `${item.totalChars}字`}
                          {item.swipes > 0 ? ` · ${item.swipes} Swipe` : ''}
                        </div>
                      </div>
                    </div>
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-pink-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
