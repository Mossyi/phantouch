// Wave 64 (Split 4.3): Chat analysis modals extracted from TavernWorkshopModals.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Check, Copy, X } from 'lucide-react';
import type { TavernSwipeMeta } from '../../core/tavern/tavernTypes';
import { compareTavernSwipes } from '../../core/tavern/tavernSwipeCompare';
import {
  computeTavernWritingAnalytics,
  formatWritingAnalyticsMarkdown,
  type TavernAnalyticsMessageInput,
} from '../../core/tavern/tavernWritingAnalytics';

export interface TavernSwipeCompareModalProps {
  open: boolean;
  floorNumber: number;
  candidates: string[];
  activeIndex: number;
  swipeInfo?: Array<TavernSwipeMeta | undefined>;
  onAdoptIndex: (index: number) => void;
  onClose: () => void;
}

export const TavernSwipeCompareModal: React.FC<TavernSwipeCompareModalProps> = ({
  open,
  floorNumber,
  candidates,
  activeIndex,
  swipeInfo,
  onAdoptIndex,
  onClose,
}) => {
  const safeCount = candidates.length;
  const [idxA, setIdxA] = useState(() => Math.max(0, Math.min(activeIndex, Math.max(0, safeCount - 1))));
  const [idxB, setIdxB] = useState(() => (activeIndex === 0 && safeCount > 1 ? 1 : 0));
  const [viewMode, setViewMode] = useState<'diff' | 'split'>('diff');

  useEffect(() => {
    if (!open) return;
    const a = Math.max(0, Math.min(activeIndex, Math.max(0, safeCount - 1)));
    const b = safeCount > 1 ? (a === 0 ? 1 : a - 1) : 0;
    setIdxA(a);
    setIdxB(b);
  }, [open, activeIndex, safeCount]);

  if (!open) return null;

  const textA = candidates[idxA] ?? '';
  const textB = candidates[idxB] ?? '';
  const result = compareTavernSwipes(textA, textB, idxA, idxB, swipeInfo?.[idxA], swipeInfo?.[idxB]);

  const content = (
    <div
      className="fixed inset-0 z-[102] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-indigo-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-gradient-to-r from-indigo-50 to-violet-50 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-xs font-black text-slate-800">⚖️ 候选回复 A/B 差异对比 · #{floorNumber} 楼</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">
              相似度 <span className="font-black text-indigo-700">{result.similarityPercent}%</span> ·
              字数差 <span className="font-black">{result.charDelta >= 0 ? `+${result.charDelta}` : result.charDelta}</span> ·
              对白句数差 <span className="font-black">{result.dialogueDelta >= 0 ? `+${result.dialogueDelta}` : result.dialogueDelta}</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'diff' ? 'split' : 'diff')}
              className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-indigo-700 hover:bg-indigo-50"
            >
              {viewMode === 'diff' ? '切换并排视图' : '切换逐句 Diff'}
            </button>
            <button type="button" onClick={onClose} aria-label="关闭候选对比" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[10px]">
          <div className="rounded-2xl border border-rose-200/80 bg-white p-2 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-black text-rose-700">版本 A</span>
              <select
                value={idxA}
                onChange={(e) => setIdxA(Number(e.target.value))}
                className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700"
              >
                {candidates.map((_, i) => (
                  <option key={i} value={i}>候选 #{i + 1}{i === activeIndex ? ' (当前)' : ''}</option>
                ))}
              </select>
            </div>
            <div className="text-[9px] text-slate-500">
              {result.metricsA.charCount} 字 · {result.metricsA.dialogueQuoteCount} 句对白 ({result.metricsA.dialogueRatio}%) · {result.metricsA.paragraphCount} 段
            </div>
            <button
              type="button"
              onClick={() => { onAdoptIndex(idxA); onClose(); }}
              className="w-full rounded-xl bg-rose-500 py-1 text-[9.5px] font-black text-white hover:bg-rose-600"
            >
              ✓ 采纳候选 #{idxA + 1}
            </button>
          </div>

          <div className="rounded-2xl border border-emerald-200/80 bg-white p-2 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-black text-emerald-700">版本 B</span>
              <select
                value={idxB}
                onChange={(e) => setIdxB(Number(e.target.value))}
                className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700"
              >
                {candidates.map((_, i) => (
                  <option key={i} value={i}>候选 #{i + 1}{i === activeIndex ? ' (当前)' : ''}</option>
                ))}
              </select>
            </div>
            <div className="text-[9px] text-slate-500">
              {result.metricsB.charCount} 字 · {result.metricsB.dialogueQuoteCount} 句对白 ({result.metricsB.dialogueRatio}%) · {result.metricsB.paragraphCount} 段
            </div>
            <button
              type="button"
              onClick={() => { onAdoptIndex(idxB); onClose(); }}
              className="w-full rounded-xl bg-emerald-600 py-1 text-[9.5px] font-black text-white hover:bg-emerald-700"
            >
              ✓ 采纳候选 #{idxB + 1}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4" data-allow-scroll="true">
          {viewMode === 'diff' ? (
            <div className="space-y-1.5 text-[10.5px] leading-relaxed">
              {result.hunks.map((h, i) => (
                <div
                  key={i}
                  className={`rounded-xl px-2.5 py-1.5 whitespace-pre-wrap break-words ${
                    h.type === 'added'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-950'
                      : h.type === 'removed'
                        ? 'border border-rose-200 bg-rose-50 text-rose-900 line-through decoration-rose-400/70'
                        : 'bg-slate-50/70 text-slate-700'
                  }`}
                >
                  <span className="mr-1.5 select-none font-black opacity-70">
                    {h.type === 'added' ? '+B' : h.type === 'removed' ? '-A' : '＝'}
                  </span>
                  {h.text}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-rose-200/70 bg-rose-50/25 p-3 text-[10.5px] leading-relaxed whitespace-pre-wrap text-slate-800">
                <div className="mb-1.5 text-[9.5px] font-black text-rose-700">版本 A · 候选 #{idxA + 1}</div>
                {textA}
              </div>
              <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/25 p-3 text-[10.5px] leading-relaxed whitespace-pre-wrap text-slate-800">
                <div className="mb-1.5 text-[9.5px] font-black text-emerald-700">版本 B · 候选 #{idxB + 1}</div>
                {textB}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

export interface TavernWritingAnalyticsModalProps {
  open: boolean;
  charName: string;
  messages: readonly TavernAnalyticsMessageInput[];
  onJumpToFloor?: (floorOneBased: number) => void;
  onCopyReport?: (markdown: string) => void;
  onClose: () => void;
}

export const TavernWritingAnalyticsModal: React.FC<TavernWritingAnalyticsModalProps> = ({
  open,
  charName,
  messages,
  onJumpToFloor,
  onCopyReport,
  onClose,
}) => {
  const report = useMemo(() => computeTavernWritingAnalytics(messages), [messages]);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = () => {
    const md = formatWritingAnalyticsMarkdown(report, charName);
    onCopyReport?.(md);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const content = (
    <div
      className="fixed inset-0 z-[104] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-teal-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-teal-100 bg-gradient-to-r from-teal-50 to-emerald-50 px-4 py-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <BarChart3 className="h-4 w-4 text-teal-600" />
              <span>📊 剧情创作统计复盘 · {charName}</span>
            </h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">对白率、玩家/AI 篇幅分布、高频剧情意象与阅读时长分析</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-teal-700"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? '已复制 MD' : '复制复盘'}
            </button>
            <button type="button" onClick={onClose} aria-label="关闭创作统计" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-2xl border border-teal-100 bg-teal-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">总楼层</div>
              <div className="text-base font-black text-teal-800">{report.totalFloors}</div>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">总字数</div>
              <div className="text-base font-black text-emerald-800">{report.totalChars.toLocaleString()}</div>
            </div>
            <div className="rounded-2xl border border-sky-100 bg-sky-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">预计阅读</div>
              <div className="text-base font-black text-sky-800">{report.estimatedReadMinutes} 分钟</div>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">对白句数</div>
              <div className="text-base font-black text-amber-800">{report.dialogueQuoteCount} 句</div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 space-y-2.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-bold">
                <span className="text-pink-700">玩家篇幅 {report.userCharPercent}%（均 {report.avgUserChars} 字）</span>
                <span className="text-indigo-700">AI 篇幅 {report.assistantCharPercent}%（均 {report.avgAssistantChars} 字）</span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="bg-pink-400 transition-all" style={{ width: `${report.userCharPercent}%` }} />
                <div className="bg-indigo-500 transition-all" style={{ width: `${report.assistantCharPercent}%` }} />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-bold">
                <span className="text-amber-700">对白描写 {report.dialoguePercent}%</span>
                <span className="text-teal-700">旁白/动作/心理 {100 - report.dialoguePercent}%</span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="bg-amber-400 transition-all" style={{ width: `${report.dialoguePercent}%` }} />
                <div className="bg-teal-500 transition-all" style={{ width: `${100 - report.dialoguePercent}%` }} />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-0.5 text-[9.5px] font-bold text-slate-600">
              <span>📌 钉选上下文 {report.pinnedCount} 楼</span>
              <span>🔀 多候选重绘 {report.multiSwipeFloors} 楼 ({report.totalSwipesGenerated} 版)</span>
              <span>📝 私人批注 {report.privateNotesCount} 条</span>
              <span>🗓️ 跨度 {report.spanDays} 天</span>
            </div>
          </div>

          {report.longestFloor && (
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black text-amber-900">🏆 最长高光楼层 · #{report.longestFloor.floor}（{report.longestFloor.chars} 字）</span>
                {onJumpToFloor && (
                  <button
                    type="button"
                    onClick={() => { onJumpToFloor(report.longestFloor!.floor); onClose(); }}
                    className="rounded-lg bg-amber-600 px-2 py-0.5 text-[9px] font-black text-white hover:bg-amber-700"
                  >
                    跳转定位
                  </button>
                )}
              </div>
              <p className="text-[10px] leading-relaxed text-slate-700">「{report.longestFloor.preview}…」</p>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 space-y-1.5">
            <div className="text-[10px] font-black text-slate-800">🔖 高频剧情意象词（Top {report.topMotifs.length}）</div>
            {report.topMotifs.length === 0 ? (
              <p className="text-[9.5px] text-slate-400">对话内容较少，继续互动后将自动归纳核心意象词</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {report.topMotifs.map((m) => (
                  <span
                    key={m.word}
                    className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[9.5px] font-black text-teal-800"
                  >
                    <span>{m.word}</span>
                    <span className="rounded-full bg-teal-600 px-1.5 text-[8px] text-white">×{m.count}</span>
                  </span>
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
