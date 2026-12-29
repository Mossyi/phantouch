import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronRight, Copy, Eye, Search, X } from 'lucide-react';
import { estimateTavernTokenCount } from '../../core/tavern/tavernMemory';
import { expandTavernMacros, type TavernMacroContext } from '../../core/tavern/tavernMacros';
import { loadGlobalTavernVariables } from '../../core/tavern/tavernVariables';
import type { MacroDiagnosticReport } from '../../core/tavern/tavernMacroDiagnostics';
import type { TavernCacheAuditReport } from '../../core/tavern/tavernCacheAudit';
import type { TavernWorldbookTimedEffectStatus } from '../../core/tavern/tavernWorldbooks';

import type { TavernMessageUsage } from '../../core/tavern/tavernTypes';

export interface TavernPromptInspectorSnapshot {
  sentAt: number;
  provider: string;
  protocol: string;
  model: string;
  presetName: string;
  postProcessing: string;
  prefill: string;
  stopStrings: string[];
  systemPrompt: string;
  messages: Array<{ role: string; content: string; cacheControl?: boolean }>;
  /** 响应完成后回填的 API 真实计费 Token、缓存命中与生成速度 */
  actualUsage?: TavernMessageUsage;
}

export interface TavernDryRunSegment {
  label: string;
  tokens: number;
  colorClass: string;
}

export interface TavernDryRunReport {
  contextWindowTokens: number;
  totalEstimatedTokens: number;
  segments: TavernDryRunSegment[];
  hitWorldbooks: string[];
  hitWorldbookDetails?: Array<{ name: string; tokens: number }>;
  droppedWorldbooks: Array<{ name: string; reason: string }>;
  generatedAt: number;
}

export interface TavernPromptDiffSummary {
  addedSystemLines: string[];
  removedSystemLines: string[];
  prevTokens: number;
  currTokens: number;
  tokenDelta: number;
  prevMessageCount: number;
  currMessageCount: number;
  messageDelta: number;
}

/**
 * Wave 46: 计算上一轮与本轮实发 Prompt 的增量差异（高亮新激活的世界书、变量或记忆变动）。
 */
export const computePromptSnapshotDiff = (
  prev: TavernPromptInspectorSnapshot | null | undefined,
  curr: TavernPromptInspectorSnapshot | null | undefined,
): TavernPromptDiffSummary | null => {
  if (!prev || !curr) return null;
  const splitLines = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const prevSysLines = splitLines(prev.systemPrompt);
  const currSysLines = splitLines(curr.systemPrompt);
  const prevSet = new Set(prevSysLines);
  const currSet = new Set(currSysLines);
  const addedSystemLines = currSysLines.filter((l) => !prevSet.has(l)).slice(0, 60);
  const removedSystemLines = prevSysLines.filter((l) => !currSet.has(l)).slice(0, 60);
  const countSnapTokens = (snap: TavernPromptInspectorSnapshot) => (
    (snap.systemPrompt ? estimateTavernTokenCount(snap.systemPrompt) : 0)
    + snap.messages.reduce((sum, m) => sum + estimateTavernTokenCount(m.content), 0)
  );
  const prevTokens = countSnapTokens(prev);
  const currTokens = countSnapTokens(curr);
  return {
    addedSystemLines,
    removedSystemLines,
    prevTokens,
    currTokens,
    tokenDelta: currTokens - prevTokens,
    prevMessageCount: prev.messages.length,
    currMessageCount: curr.messages.length,
    messageDelta: curr.messages.length - prev.messages.length,
  };
};

export interface TavernPromptInspectorModalProps {
  open: boolean;
  snapshot: TavernPromptInspectorSnapshot | null;
  /** Wave 46: 上一轮实发 Prompt 快照，用于跨轮增量 Diff 对比 */
  previousSnapshot?: TavernPromptInspectorSnapshot | null;
  dryRunReport?: TavernDryRunReport | null;
  macroContext?: TavernMacroContext;
  onRefreshDryRun?: () => void;
  /** 可选一键隐藏已总结旧楼层省流回调 */
  onHideSummarizedFloors?: () => void;
  summarizedHideableCount?: number;
  /** Wave 39: 全域宏 & Prompt 语法体检报告 */
  macroDiagnostics?: MacroDiagnosticReport | null;
  /** Wave 41: Prompt Cache 缓存杀手体检报告 */
  cacheAudit?: TavernCacheAuditReport | null;
  /** Wave 39: 世界书运行时粘性/冷却/延迟状态列表 */
  wiTimedEffects?: TavernWorldbookTimedEffectStatus[];
  onClearWiTimedEffect?: (bookId: string, entryId: string) => void;
  onResetAllWiTimedEffects?: () => void;
  initialView?: 'wire' | 'dryrun' | 'diff' | 'macros' | 'diag' | 'wi_timed' | 'cache';
  onClose: () => void;
}

const ROLE_BADGE: Record<string, string> = {
  system: 'bg-amber-100 text-amber-800 border-amber-200',
  user: 'bg-sky-100 text-sky-800 border-sky-200',
  assistant: 'bg-pink-100 text-pink-800 border-pink-200',
};

export const TavernPromptInspectorModal: React.FC<TavernPromptInspectorModalProps> = ({
  open,
  snapshot,
  previousSnapshot,
  dryRunReport,
  macroContext,
  onRefreshDryRun,
  onHideSummarizedFloors,
  summarizedHideableCount = 0,
  macroDiagnostics,
  cacheAudit,
  wiTimedEffects = [],
  onClearWiTimedEffect,
  onResetAllWiTimedEffects,
  initialView,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'system' | 'user' | 'assistant'>('all');
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [copiedDryRun, setCopiedDryRun] = useState(false);
  const [activeView, setActiveView] = useState<'wire' | 'dryrun' | 'diff' | 'macros' | 'diag' | 'wi_timed' | 'cache'>(
    initialView || (snapshot ? 'wire' : 'dryrun'),
  );
  useEffect(() => {
    if (open && initialView) {
      setActiveView(initialView);
    }
  }, [open, initialView]);
  const promptDiff = useMemo(() => computePromptSnapshotDiff(previousSnapshot, snapshot), [previousSnapshot, snapshot]);
  const [macroDraft, setMacroDraft] = useState('你好 {{user}}，我是 {{char}}。现在是 {{date}} {{time}}（{{weekday}}），掷骰结果：{{roll::1d20}}。');

  const wireMessages = useMemo(() => {
    if (!snapshot) return [];
    const list: Array<{ index: number; role: string; content: string; chars: number; tokens: number; cacheControl?: boolean }> = [];
    if (snapshot.systemPrompt.trim()) {
      list.push({
        index: 0,
        role: 'system',
        content: snapshot.systemPrompt,
        chars: snapshot.systemPrompt.length,
        tokens: estimateTavernTokenCount(snapshot.systemPrompt),
      });
    }
    snapshot.messages.forEach((m) => {
      list.push({
        index: list.length,
        role: m.role,
        content: m.content,
        chars: m.content.length,
        tokens: estimateTavernTokenCount(m.content),
        ...(m.cacheControl === true ? { cacheControl: true } : {}),
      });
    });
    return list;
  }, [snapshot]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return wireMessages.filter((item) => {
      if (roleFilter !== 'all' && item.role !== roleFilter) return false;
      if (!q) return true;
      return item.content.toLowerCase().includes(q) || item.role.toLowerCase().includes(q);
    });
  }, [wireMessages, query, roleFilter]);

  const allFilteredCollapsed = useMemo(
    () => filtered.length > 0 && filtered.every((item) => collapsed[item.index] === true),
    [filtered, collapsed],
  );

  const handleToggleCollapseAll = () => {
    const nextState = !allFilteredCollapsed;
    setCollapsed((prev) => {
      const next = { ...prev };
      for (const item of filtered) {
        next[item.index] = nextState;
      }
      return next;
    });
  };

  const handleCopyDryRunJson = async () => {
    if (!dryRunReport) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(dryRunReport, null, 2));
      setCopiedDryRun(true);
      window.setTimeout(() => setCopiedDryRun(false), 1800);
    } catch {}
  };

  const totalTokens = useMemo(
    () => wireMessages.reduce((sum, item) => sum + item.tokens, 0),
    [wireMessages],
  );

  const wireRoleBreakdown = useMemo(() => {
    let systemTokens = 0;
    let userTokens = 0;
    let assistantTokens = 0;
    for (const item of wireMessages) {
      if (item.role === 'system') systemTokens += item.tokens;
      else if (item.role === 'user') userTokens += item.tokens;
      else assistantTokens += item.tokens;
    }
    const denom = Math.max(1, totalTokens);
    const contextCap = dryRunReport?.contextWindowTokens || 32_768;
    const usagePct = Math.min(100, Math.round((totalTokens / Math.max(1, contextCap)) * 100));
    return {
      segments: [
        { label: '系统/设定/世界书', tokens: systemTokens, pct: Math.round((systemTokens / denom) * 100), color: 'bg-amber-400' },
        { label: '玩家历史', tokens: userTokens, pct: Math.round((userTokens / denom) * 100), color: 'bg-sky-400' },
        { label: 'AI 历史', tokens: assistantTokens, pct: Math.round((assistantTokens / denom) * 100), color: 'bg-pink-400' },
      ],
      contextCap,
      usagePct,
      highPressure: usagePct >= 85,
    };
  }, [wireMessages, totalTokens, dryRunReport?.contextWindowTokens]);

  if (!open) return null;

  const handleCopyJson = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify({
        provider: snapshot.provider,
        protocol: snapshot.protocol,
        model: snapshot.model,
        presetName: snapshot.presetName,
        postProcessing: snapshot.postProcessing,
        prefill: snapshot.prefill,
        stopStrings: snapshot.stopStrings,
        wireMessages: wireMessages.map(({ role, content, chars, tokens }) => ({ role, chars, tokens, content })),
      }, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const modalContent = (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="实发 Prompt 透视镜"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-cyan-200 bg-white shadow-2xl"
      >
        <header className="border-b border-cyan-100 bg-gradient-to-r from-cyan-50/80 via-white to-indigo-50/60 px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
                <Eye className="h-4 w-4 text-cyan-600" />
                实发 Prompt 透视镜
              </h3>
              <p className="mt-0.5 text-[10px] text-slate-500">
                展示最近一轮真实发给模型的最终消息序列（含破甲、世界书 @D、ST 插件注入与后处理合并结果）。
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭 Prompt 透视镜"
              className="rounded-xl border border-cyan-100 bg-white p-1.5 text-slate-500 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div
            data-testid="prompt-inspector-tabs"
            className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
          >
            <button
              type="button"
              onClick={() => setActiveView('wire')}
              className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                activeView === 'wire' ? 'bg-cyan-600 text-white' : 'border border-cyan-200 bg-white text-slate-600 hover:bg-cyan-50'
              }`}
            >
              实发消息序列
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView('dryrun');
                onRefreshDryRun?.();
              }}
              className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                activeView === 'dryrun' ? 'bg-indigo-600 text-white' : 'border border-indigo-200 bg-white text-slate-600 hover:bg-indigo-50'
              }`}
            >
              Dry-Run 预演
            </button>
            <button
              type="button"
              onClick={() => setActiveView('diff')}
              className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                activeView === 'diff' ? 'bg-teal-600 text-white' : 'border border-teal-200 bg-white text-slate-600 hover:bg-teal-50'
              }`}
            >
              🔀 上下轮 Diff{promptDiff ? ` (${promptDiff.tokenDelta >= 0 ? '+' : ''}${promptDiff.tokenDelta}t)` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('macros')}
              className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                activeView === 'macros' ? 'bg-violet-600 text-white' : 'border border-violet-200 bg-white text-slate-600 hover:bg-violet-50'
              }`}
            >
              🧪 宏实验室
            </button>
            {macroDiagnostics && (
              <button
                type="button"
                onClick={() => setActiveView('diag')}
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                  activeView === 'diag' ? 'bg-rose-600 text-white' : 'border border-rose-200 bg-white text-slate-600 hover:bg-rose-50'
                }`}
              >
                🩺 宏体检{macroDiagnostics.errorCount + macroDiagnostics.warningCount > 0
                  ? ` (${macroDiagnostics.errorCount + macroDiagnostics.warningCount})`
                  : ' ✓'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveView('wi_timed')}
              className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                activeView === 'wi_timed' ? 'bg-amber-600 text-white' : 'border border-amber-200 bg-white text-slate-600 hover:bg-amber-50'
              }`}
            >
              ⏳ 时序态{wiTimedEffects.length > 0 ? ` (${wiTimedEffects.length})` : ''}
            </button>
            {cacheAudit && (
              <button
                type="button"
                onClick={() => setActiveView('cache')}
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                  activeView === 'cache' ? 'bg-emerald-600 text-white' : 'border border-emerald-200 bg-white text-slate-600 hover:bg-emerald-50'
                }`}
              >
                🛡️ 缓存体检 {cacheAudit.grade}({cacheAudit.score})
              </button>
            )}
          </div>

          {activeView === 'wire' && snapshot && (
            <div className="mt-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] font-bold">
                <span className="rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-cyan-800">
                  {snapshot.protocol.toUpperCase()} · {snapshot.model}
                </span>
                <span className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
                  {wireMessages.length} 段 · 预估 ~{totalTokens} tokens
                </span>
                {snapshot.actualUsage?.promptTokens !== undefined && (
                  <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">
                    API 实耗输入 {snapshot.actualUsage.promptTokens}
                    {snapshot.actualUsage.completionTokens !== undefined ? ` / 输出 ${snapshot.actualUsage.completionTokens}` : ''}
                    {snapshot.actualUsage.reasoningTokens ? ` · 🧠推理 ${snapshot.actualUsage.reasoningTokens}` : ''}
                    {snapshot.actualUsage.cachedTokens ? ` · ⚡缓存命中 ${snapshot.actualUsage.cachedTokens}` : ''}
                    {snapshot.actualUsage.cacheCreationTokens ? ` · 📝写缓存 ${snapshot.actualUsage.cacheCreationTokens}` : ''}
                    {snapshot.actualUsage.tokensPerSec ? ` · ${snapshot.actualUsage.tokensPerSec} tok/s` : ''}
                  </span>
                )}
                {snapshot.presetName && (
                  <span className="rounded-lg border border-pink-200 bg-pink-50 px-2 py-0.5 text-pink-700">
                    破甲：{snapshot.presetName} ({snapshot.postProcessing})
                  </span>
                )}
                {snapshot.prefill && (
                  <span className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800">
                    含 Prefill
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索实发内容关键词..."
                    className="w-full rounded-xl border border-cyan-100 bg-white py-1.5 pl-8 pr-2.5 text-[11px] outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="button"
                  data-wire-toggle-all="true"
                  onClick={handleToggleCollapseAll}
                  className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                >
                  {allFilteredCollapsed ? '展开全部' : '折叠全部'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyJson()}
                  className="flex shrink-0 items-center gap-1 rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 text-[10px] font-black text-cyan-700 hover:bg-cyan-50"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? '已复制' : '复制 JSON'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1" data-wire-role-filter="true">
                {(['all', 'system', 'user', 'assistant'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`rounded-lg border px-2 py-0.5 text-[9.5px] font-bold transition ${
                      roleFilter === r
                        ? 'border-cyan-400 bg-cyan-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {r === 'all' ? `全部 (${wireMessages.length})` : r}
                  </button>
                ))}
              </div>
              {wireMessages.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-cyan-100 bg-white/90 p-2">
                  <div className="flex items-center justify-between gap-2 text-[9.5px]">
                    <span className="font-bold text-slate-700">
                      📊 实发 Token 构成 · ~{totalTokens.toLocaleString()} / {wireRoleBreakdown.contextCap.toLocaleString()} ({wireRoleBreakdown.usagePct}%)
                    </span>
                    {wireRoleBreakdown.highPressure && (
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 font-black text-rose-700">⚠️ 高压预警</span>
                    )}
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    {wireRoleBreakdown.segments.map((seg) => seg.tokens > 0 ? (
                      <div
                        key={seg.label}
                        className={`${seg.color} h-full transition-all`}
                        style={{ width: `${Math.max(2, seg.pct)}%` }}
                        title={`${seg.label}: ~${seg.tokens} tokens (${seg.pct}%)`}
                      />
                    ) : null)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[9px] text-slate-500">
                    <div className="flex flex-wrap items-center gap-2">
                      {wireRoleBreakdown.segments.map((seg) => (
                        <span key={seg.label} className="inline-flex items-center gap-1">
                          <span className={`h-2 w-2 rounded-full ${seg.color}`} />
                          {seg.label} {seg.pct}% ({seg.tokens})
                        </span>
                      ))}
                    </div>
                    {onHideSummarizedFloors && summarizedHideableCount > 0 && (
                      <button
                        type="button"
                        onClick={onHideSummarizedFloors}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700 hover:bg-emerald-100"
                      >
                        🧹 隐藏 {summarizedHideableCount} 条已总结旧楼省流
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </header>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5" data-allow-scroll="true">
          {activeView === 'diag' && macroDiagnostics ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50/50 px-3 py-2 text-[10px]">
                <span className="font-black text-rose-900">
                  🩺 ST MacroDiagnostics 全域体检（已扫 {macroDiagnostics.scannedSources} 处模板）
                </span>
                <span className="font-mono font-bold text-slate-600">
                  错误 {macroDiagnostics.errorCount} · 警告 {macroDiagnostics.warningCount} · 建议 {macroDiagnostics.infoCount}
                </span>
              </div>
              {macroDiagnostics.items.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 text-center text-xs font-bold text-emerald-700">
                  ✅ 全部角色卡、破甲预设、世界书与正则脚本均未发现宏语法错误或悬空槽位！
                </div>
              ) : (
                <div className="space-y-2">
                  {macroDiagnostics.items.map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-2.5 space-y-1 text-[10px] ${
                        item.severity === 'error'
                          ? 'border-rose-200 bg-rose-50/70'
                          : item.severity === 'warning'
                            ? 'border-amber-200 bg-amber-50/60'
                            : 'border-sky-200 bg-sky-50/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-black text-slate-800">
                          {item.severity === 'error' ? '❌' : item.severity === 'warning' ? '⚠️' : '💡'} {item.source}
                        </span>
                        <code className="rounded bg-white/90 px-1.5 py-0.5 font-mono text-[9.5px] text-rose-700">{item.token}</code>
                      </div>
                      <p className="text-slate-700">{item.message}</p>
                      <p className="text-[9.5px] text-slate-500">建议：{item.suggestion}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeView === 'wi_timed' ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/55 px-3 py-2 text-[10px]">
                <span className="font-black text-amber-900">
                  ⏳ 世界书运行时时序状态（ST WorldInfoTimedEffects）
                </span>
                {wiTimedEffects.length > 0 && onResetAllWiTimedEffects && (
                  <button
                    type="button"
                    onClick={onResetAllWiTimedEffects}
                    className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[9.5px] font-bold text-amber-800 hover:bg-amber-100"
                  >
                    全部重置
                  </button>
                )}
              </div>
              {wiTimedEffects.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-amber-200 p-6 text-center text-xs text-slate-500">
                  当前会话暂无处于「粘性 Sticky / 冷却 Cooldown / 延迟 Delay」状态的世界书词条。
                  <div className="mt-1 text-[10px] text-slate-400">
                    也可用 <code>/wi-get-timed-effect</code> 与 <code>/wi-set-timed-effect</code> 脚本读写。
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {wiTimedEffects.map((item) => (
                    <div key={`${item.key}_${item.effect}`} className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-white px-3 py-2 text-[10px]">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-black text-slate-800">
                          <span className={`rounded px-1.5 py-0.5 text-[9px] ${
                            item.effect === 'sticky'
                              ? 'bg-emerald-100 text-emerald-700'
                              : item.effect === 'cooldown'
                                ? 'bg-sky-100 text-sky-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}>
                            {item.effect === 'sticky' ? '📌 粘性中' : item.effect === 'cooldown' ? '❄️ 冷却中' : '⏳ 未解锁'}
                          </span>
                          <span className="truncate">{item.entryName}</span>
                        </div>
                        <div className="mt-0.5 text-[9px] text-slate-500">
                          所属：{item.bookName} · 剩余 <strong className="font-mono text-amber-700">{item.remainingTurns}</strong> {item.effect === 'delay' ? '楼' : '轮'}
                        </div>
                      </div>
                      {item.effect !== 'delay' && onClearWiTimedEffect && (
                        <button
                          type="button"
                          onClick={() => onClearWiTimedEffect(item.bookId, item.entryId)}
                          className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-2 py-1 text-[9.5px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          提前解除
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeView === 'cache' && cacheAudit ? (
            <div className="space-y-3">
              <div className={`rounded-2xl border p-3.5 ${
                cacheAudit.grade === 'A'
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : cacheAudit.grade === 'B'
                    ? 'border-sky-200 bg-sky-50/70'
                    : 'border-rose-200 bg-rose-50/70'
              }`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-black text-slate-900">
                    🛡️ Prompt Cache 缓存健康评级：{cacheAudit.grade} 级（{cacheAudit.score} / 100）
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold">
                    {cacheAudit.highCount > 0 && <span className="rounded-lg bg-rose-600 px-1.5 py-0.5 text-white">高危 {cacheAudit.highCount}</span>}
                    {cacheAudit.mediumCount > 0 && <span className="rounded-lg bg-amber-500 px-1.5 py-0.5 text-white">注意 {cacheAudit.mediumCount}</span>}
                    {cacheAudit.highCount === 0 && cacheAudit.mediumCount === 0 && <span className="rounded-lg bg-emerald-600 px-1.5 py-0.5 text-white">稳如磐石</span>}
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{cacheAudit.estimatedWasteHint}</p>
              </div>
              {cacheAudit.findings.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-emerald-200 bg-white p-6 text-center text-xs text-emerald-700">
                  未在静态前缀区发现时间/随机/末条消息等缓存杀手，Claude / Gemini / DeepSeek 缓存前缀非常稳定！
                </div>
              ) : (
                <div className="space-y-2">
                  {cacheAudit.findings.map((f) => (
                    <div key={f.id} className="rounded-2xl border border-slate-200 bg-white p-3 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black text-slate-800">
                        <span className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-black text-white ${
                          f.severity === 'high' ? 'bg-rose-600' : f.severity === 'medium' ? 'bg-amber-500' : 'bg-sky-600'
                        }`}>
                          {f.severity === 'high' ? '高危杀手' : f.severity === 'medium' ? '中度抖动' : '优化建议'}
                        </span>
                        <span>{f.title}</span>
                      </div>
                      <p className="text-[10.5px] leading-relaxed text-slate-600">💡 {f.suggestion}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeView === 'macros' ? (() => {
            const sandboxMacroContext: TavernMacroContext = {
              ...(macroContext || { char: '角色', user: '旅人' }),
              variables: { ...(macroContext?.variables || {}) },
              globalVariables: { ...(macroContext?.globalVariables || loadGlobalTavernVariables()) },
            };
            const expanded = expandTavernMacros(macroDraft, sandboxMacroContext);
            const quickSamples = [
              '{{char}}',
              '{{user}}',
              '{{date}} {{time}}',
              '{{weekday}}',
              '{{roll::1d20}}',
              '{{pick::晴天,雨夜,雾晨}}',
              '{{lastMessage}}',
              '{{idle_duration}}',
              '{{if 1}}条件为真{{else}}条件为假{{/if}}',
            ];
            return (
              <div className="space-y-3">
                <div className="rounded-2xl border border-violet-200 bg-violet-50/45 p-3 space-y-2">
                  <div className="text-[11px] font-black text-violet-900">🧪 ST 宏表达式实时试跑沙盒（只读，不修改会话变量）</div>
                  <div className="flex flex-wrap gap-1">
                    {quickSamples.map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => setMacroDraft((prev) => `${prev}${prev ? ' ' : ''}${token}`)}
                        className="rounded-lg border border-violet-200 bg-white px-2 py-0.5 font-mono text-[9.5px] font-bold text-violet-700 hover:bg-violet-100"
                      >
                        + {token}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    value={macroDraft}
                    onChange={(e) => setMacroDraft(e.target.value)}
                    placeholder="输入任意包含 {{char}}、{{getvar::...}}、{{if ...}} 的文本实时查看展开结果…"
                    className="w-full rounded-xl border border-violet-200 bg-white p-2.5 font-mono text-[11px] text-slate-800 outline-none focus:border-violet-400"
                  />
                </div>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-black text-emerald-800">
                    <span>实时展开结果</span>
                    <span className="font-mono text-[9px] text-emerald-700">~{estimateTavernTokenCount(expanded)} tokens · {expanded.length} 字</span>
                  </div>
                  <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-emerald-100 bg-white p-2.5 text-[11px] leading-relaxed text-slate-700">
                    {expanded || '（空结果）'}
                  </pre>
                </div>
              </div>
            );
          })() : activeView === 'dryrun' ? (
            dryRunReport ? (() => {
              const ratioPct = Math.min(100, Math.round((dryRunReport.totalEstimatedTokens / Math.max(1, dryRunReport.contextWindowTokens)) * 100));
              const isNearLimit = ratioPct >= 85;
              const segTotal = Math.max(1, dryRunReport.segments.reduce((s, item) => s + item.tokens, 0));
              return (
                <div className="space-y-3">
                  <div className={`rounded-2xl border p-3 space-y-2 ${isNearLimit ? 'border-rose-200 bg-rose-50/50' : 'border-indigo-100 bg-indigo-50/40'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-black text-slate-800">
                          预估总输入：~{dryRunReport.totalEstimatedTokens.toLocaleString()} / {dryRunReport.contextWindowTokens.toLocaleString()} tokens ({ratioPct}%)
                        </div>
                        <div className="text-[9.5px] text-slate-500">
                          {isNearLimit ? '⚠️ 已逼近上下文窗口上限，建议开启记忆摘要或裁剪历史轮数。' : '当前上下文窗口余量充足，不会触发强裁。'}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          data-copy-dryrun-json="true"
                          onClick={() => void handleCopyDryRunJson()}
                          className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"
                        >
                          {copiedDryRun ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                          {copiedDryRun ? '已复制' : '复制 JSON'}
                        </button>
                        {onRefreshDryRun && (
                          <button
                            type="button"
                            onClick={onRefreshDryRun}
                            className="shrink-0 rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"
                          >
                            重新预演
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-white border border-slate-200">
                      {dryRunReport.segments.filter((s) => s.tokens > 0).map((seg) => (
                        <div
                          key={seg.label}
                          title={`${seg.label}: ~${seg.tokens} tokens`}
                          className={seg.colorClass}
                          style={{ width: `${Math.max(2, (seg.tokens / segTotal) * 100)}%` }}
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {dryRunReport.segments.map((seg) => (
                        <div key={seg.label} className="flex items-center justify-between rounded-xl bg-white/85 px-2.5 py-1 text-[10px]">
                          <span className="flex items-center gap-1.5 font-bold text-slate-700">
                            <span className={`h-2.5 w-2.5 rounded-full ${seg.colorClass}`} />
                            {seg.label}
                          </span>
                          <span className="font-mono text-slate-500">~{seg.tokens}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-3 space-y-1.5">
                    <div className="text-[10.5px] font-black text-emerald-800">
                      本轮将命中的世界书条目（{dryRunReport.hitWorldbooks.length}）
                    </div>
                    {dryRunReport.hitWorldbooks.length === 0 ? (
                      <div className="text-[10px] text-slate-500">当前输入与近期历史暂未命中任何世界书条目。</div>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {(dryRunReport.hitWorldbookDetails || dryRunReport.hitWorldbooks.map((name) => ({ name, tokens: 0 }))).map((item, idx) => (
                          <span key={`${item.name}_${idx}`} className="rounded-lg border border-emerald-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-emerald-700">
                            ✓ {item.name}{item.tokens > 0 ? <span className="ml-1 font-mono text-[8.5px] text-emerald-500">~{item.tokens} tok</span> : null}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {dryRunReport.droppedWorldbooks.length > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 space-y-1.5">
                      <div className="text-[10.5px] font-black text-amber-800">
                        因预算上限被挤掉的世界书（{dryRunReport.droppedWorldbooks.length}）
                      </div>
                      <div className="space-y-1">
                        {dryRunReport.droppedWorldbooks.map((d, idx) => (
                          <div key={`${d.name}_${idx}`} className="flex items-center justify-between rounded-lg bg-white/85 px-2 py-1 text-[9.5px]">
                            <span className="font-bold text-amber-900">{d.name}</span>
                            <span className="font-mono text-amber-600">{d.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })() : (
              <div className="rounded-2xl border border-dashed border-indigo-200 p-8 text-center text-xs text-slate-500 space-y-2">
                <div>点击下方按钮立即对当前输入框与上下文做一次零消耗 Dry-Run 预演。</div>
                {onRefreshDryRun && (
                  <button
                    type="button"
                    onClick={onRefreshDryRun}
                    className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-[11px] font-black text-white shadow-xs hover:bg-indigo-700"
                  >
                    立即开始 Dry-Run 预演
                  </button>
                )}
              </div>
            )
          ) : activeView === 'diff' ? (
            promptDiff ? (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3 text-center">
                  <div>
                    <div className="text-[9.5px] font-bold text-slate-500">Token 变动</div>
                    <div className={`font-mono text-sm font-black ${promptDiff.tokenDelta > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {promptDiff.tokenDelta >= 0 ? `+${promptDiff.tokenDelta}` : promptDiff.tokenDelta} tok
                    </div>
                    <div className="text-[9px] text-slate-400">{promptDiff.prevTokens} → {promptDiff.currTokens}</div>
                  </div>
                  <div>
                    <div className="text-[9.5px] font-bold text-slate-500">消息条数</div>
                    <div className="font-mono text-sm font-black text-teal-800">
                      {promptDiff.messageDelta >= 0 ? `+${promptDiff.messageDelta}` : promptDiff.messageDelta} 条
                    </div>
                    <div className="text-[9px] text-slate-400">{promptDiff.prevMessageCount} → {promptDiff.currMessageCount}</div>
                  </div>
                  <div>
                    <div className="text-[9.5px] font-bold text-slate-500">系统设定变动行</div>
                    <div className="font-mono text-sm font-black text-indigo-800">
                      +{promptDiff.addedSystemLines.length} / -{promptDiff.removedSystemLines.length}
                    </div>
                    <div className="text-[9px] text-slate-400">世界书 / 变量 / 记忆</div>
                  </div>
                </div>
                {promptDiff.addedSystemLines.length === 0 && promptDiff.removedSystemLines.length === 0 ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-center text-[11px] font-bold text-emerald-700">
                    ✓ 系统提示词区域与上一轮完全一致（极佳：100% 利于 Prompt Cache 前缀命中！）
                  </div>
                ) : (
                  <div className="space-y-2">
                    {promptDiff.addedSystemLines.length > 0 && (
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-1">
                        <div className="text-[10px] font-black text-emerald-800">+ 本轮新增系统设定行 ({promptDiff.addedSystemLines.length})</div>
                        <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[10px] text-emerald-900">
                          {promptDiff.addedSystemLines.map((line, i) => (
                            <div key={i} className="rounded bg-white/80 px-2 py-0.5 break-words">+ {line}</div>
                          ))}
                        </div>
                      </div>
                    )}
                    {promptDiff.removedSystemLines.length > 0 && (
                      <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3 space-y-1">
                        <div className="text-[10px] font-black text-rose-800">- 较上一轮移除的系统设定行 ({promptDiff.removedSystemLines.length})</div>
                        <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[10px] text-rose-900">
                          {promptDiff.removedSystemLines.map((line, i) => (
                            <div key={i} className="rounded bg-white/80 px-2 py-0.5 break-words">- {line}</div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-teal-200 p-8 text-center text-xs text-slate-500">
                连续发送至少 2 轮对话后，这里会自动对比本轮与上一轮的实发 Prompt 增量变动（世界书触发、记忆变化、Token 增减一目了然）。
              </div>
            )
          ) : !snapshot ? (
            <div className="rounded-2xl border border-dashed border-cyan-200 p-8 text-center text-xs text-slate-500">
              当前会话还没有发过消息。发送一轮对话后，这里将完整记录实际送达模型的最终 Prompt 结构。
            </div>
          ) : (
            filtered.map((item) => {
              const isCollapsed = collapsed[item.index] === true;
              const badgeCls = ROLE_BADGE[item.role] || 'bg-slate-100 text-slate-700 border-slate-200';
              return (
                <article key={item.index} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <button
                    type="button"
                    onClick={() => setCollapsed((prev) => ({ ...prev, [item.index]: !prev[item.index] }))}
                    className="flex w-full items-center justify-between gap-2 bg-slate-50/80 px-3 py-2 text-left hover:bg-slate-100/70"
                  >
                    <div className="flex items-center gap-1.5">
                      {isCollapsed ? <ChevronRight className="h-3.5 w-3.5 text-slate-400" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-400" />}
                      <span className="font-mono text-[9.5px] font-bold text-slate-400">#{item.index + 1}</span>
                      <span className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-black uppercase ${badgeCls}`}>
                        {item.role}
                      </span>
                      {item.cacheControl === true && (
                        <span className="rounded border border-cyan-300 bg-cyan-50 px-1.5 py-0.5 font-mono text-[8.5px] font-black text-cyan-700">
                          📌 Cache Breakpoint
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[9.5px] text-slate-500">
                      {item.chars} 字 · ~{item.tokens} tok
                    </span>
                  </button>
                  {!isCollapsed && (
                    <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-slate-100 bg-white p-3 font-mono text-[10.5px] leading-relaxed text-slate-700">
                      {item.content}
                    </pre>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
