// Wave 64 (Split 4.5): Lazy Worldbook Wiki Scraper, Dedupe, Health Audit, Relation Graph, Reindex, Simulator & Bulk Replace panels
import React, { useMemo } from 'react';
import { FlaskConical, X } from 'lucide-react';
import {
  TAVERN_WIKI_SITE_PRESETS,
  type TavernWikiSitePresetId,
} from '../../core/tavern/tavernWikiScraper';
import {
  analyzeWorldbookRelationGraph,
  applyWorldbookDisplayOrderToEntries,
  applyWorldbookEntryOrderReindex,
  auditWorldbookHealth,
  collectWorldbookRenameImpact,
  simulateTavernWorldbooks,
  type TavernWorldbook,
  type TavernWorldbookEntry,
} from '../../core/tavern/tavernWorldbooks';
import {
  applyWorldbookBulkReplace,
  previewWorldbookBulkReplace,
} from '../../core/tavern/tavernWorldbookBulkReplace';
import {
  findWorldbookDuplicatePairs,
  mergeWorldbookDuplicatePairs,
  type WorldbookDuplicatePair,
} from '../../core/tavern/tavernWorldbookDedupe';
import { TavernStore } from '../../core/tavern/tavernData';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import { loadTavernJailbreakConfig } from '../../core/tavern/tavernJailbreak';

export interface TavernWorldbookWikiPanelProps {
  wikiPresetId: TavernWikiSitePresetId;
  setWikiPresetId: React.Dispatch<React.SetStateAction<TavernWikiSitePresetId>>;
  wikiCustomEndpoint: string;
  setWikiCustomEndpoint: React.Dispatch<React.SetStateAction<string>>;
  wikiTitlesInput: string;
  setWikiTitlesInput: React.Dispatch<React.SetStateAction<string>>;
  wikiFetching: boolean;
  setShowWikiScraper: React.Dispatch<React.SetStateAction<boolean>>;
  handleWikiBatchImport: (target: 'worldbook' | 'databank') => Promise<void>;
}

export const TavernWorldbookWikiPanel: React.FC<TavernWorldbookWikiPanelProps> = ({
  wikiPresetId,
  setWikiPresetId,
  wikiCustomEndpoint,
  setWikiCustomEndpoint,
  wikiTitlesInput,
  setWikiTitlesInput,
  wikiFetching,
  setShowWikiScraper,
  handleWikiBatchImport,
}) => (
          <div className="mt-3 space-y-2 rounded-2xl border border-sky-200 bg-sky-50/65 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-sky-900">📚 Wiki / 百科词条批量抓取（MediaWiki API · 单次最多 10 词条）</span>
              <button
                type="button"
                onClick={() => setShowWikiScraper(false)}
                aria-label="收起百科抓取"
                className="rounded-lg p-1 text-sky-600 hover:bg-sky-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={wikiPresetId}
                onChange={(e) => setWikiPresetId(e.target.value as TavernWikiSitePresetId)}
                className="rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 outline-none focus:border-sky-400"
              >
                {TAVERN_WIKI_SITE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
              {wikiPresetId === 'custom' ? (
                <input
                  type="url"
                  value={wikiCustomEndpoint}
                  onChange={(e) => setWikiCustomEndpoint(e.target.value)}
                  placeholder="https://xxx.fandom.com/api.php"
                  className="rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-slate-700 outline-none focus:border-sky-400"
                />
              ) : (
                <p className="self-center text-[9.5px] text-sky-700">
                  {TAVERN_WIKI_SITE_PRESETS.find((p) => p.id === wikiPresetId)?.hint}
                </p>
              )}
            </div>
            <textarea
              rows={2}
              value={wikiTitlesInput}
              onChange={(e) => setWikiTitlesInput(e.target.value)}
              placeholder="输入词条名称，多个词条用换行或逗号分隔（例如：亚瑟王, 圣杯, 圆桌骑士）"
              className="w-full rounded-xl border border-sky-200 bg-white p-2 text-[11px] text-slate-800 outline-none focus:border-sky-400"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={wikiFetching || !wikiTitlesInput.trim()}
                onClick={() => void handleWikiBatchImport('worldbook')}
                className="flex-1 rounded-xl bg-sky-600 px-3 py-1.5 text-[10.5px] font-black text-white shadow-xs hover:bg-sky-700 disabled:opacity-40 active:scale-95"
              >
                {wikiFetching ? '批量抓取中…' : '📖 批量导入当前世界书'}
              </button>
              <button
                type="button"
                disabled={wikiFetching || !wikiTitlesInput.trim()}
                onClick={() => void handleWikiBatchImport('databank')}
                className="flex-1 rounded-xl border border-violet-300 bg-violet-50 px-3 py-1.5 text-[10.5px] font-black text-violet-700 hover:bg-violet-100 disabled:opacity-40 active:scale-95"
              >
                {wikiFetching ? '批量抓取中…' : '🗄️ 合并导入 Data Bank'}
              </button>
            </div>
          </div>
);

export interface TavernWorldbookDiagPanelsProps {
  books: TavernWorldbook[];
  selected: TavernWorldbook;
  availableCards: TavernCharacterCard[];
  filteredSelectedEntries: TavernWorldbookEntry[];
  showDedupePanel: boolean;
  setShowDedupePanel: React.Dispatch<React.SetStateAction<boolean>>;
  dedupeUndoBook: TavernWorldbook | null;
  setDedupeUndoBook: React.Dispatch<React.SetStateAction<TavernWorldbook | null>>;
  showHealthAudit: boolean;
  showRelationGraph: boolean;
  showOrderReindex: boolean;
  setShowOrderReindex: React.Dispatch<React.SetStateAction<boolean>>;
  reindexSortBy: 'current' | 'view' | 'name' | 'priority' | 'order';
  setReindexSortBy: React.Dispatch<React.SetStateAction<'current' | 'view' | 'name' | 'priority' | 'order'>>;
  reindexDirection: 'asc' | 'desc';
  setReindexDirection: React.Dispatch<React.SetStateAction<'asc' | 'desc'>>;
  reindexStart: number;
  setReindexStart: React.Dispatch<React.SetStateAction<number>>;
  reindexStep: number;
  setReindexStep: React.Dispatch<React.SetStateAction<number>>;
  showSimulator: boolean;
  previewScope: 'current' | 'all';
  setPreviewScope: React.Dispatch<React.SetStateAction<'current' | 'all'>>;
  previewText: string;
  setPreviewText: React.Dispatch<React.SetStateAction<string>>;
  simSampleText: string;
  setSimSampleText: React.Dispatch<React.SetStateAction<string>>;
  activePersonaScanData: { personaName: string; personaId: string; personaNames: string[] };
  wbGenFlags: { defaultUseGroupScoring: boolean; prioritizeInclusion: boolean; wiFormatWrapAll: boolean };
  dryRunResult: { automationIds: string[] } | null;
  previewContext: string;
  matches: unknown[];
  showBatchReplace: boolean;
  setShowBatchReplace: React.Dispatch<React.SetStateAction<boolean>>;
  batchFindText: string;
  setBatchFindText: React.Dispatch<React.SetStateAction<string>>;
  batchReplaceText: string;
  setBatchReplaceText: React.Dispatch<React.SetStateAction<string>>;
  batchReplaceCase: boolean;
  setBatchReplaceCase: React.Dispatch<React.SetStateAction<boolean>>;
  batchReplaceRegex: boolean;
  setBatchReplaceRegex: React.Dispatch<React.SetStateAction<boolean>>;
  batchReplaceScope: 'all' | 'content' | 'keywords' | 'name';
  setBatchReplaceScope: React.Dispatch<React.SetStateAction<'all' | 'content' | 'keywords' | 'name'>>;
  batchReplaceBookScope: 'current' | 'enabled' | 'all_books';
  setBatchReplaceBookScope: React.Dispatch<React.SetStateAction<'current' | 'enabled' | 'all_books'>>;
  batchReplaceUndoBooks: TavernWorldbook[] | null;
  setBatchReplaceUndoBooks: React.Dispatch<React.SetStateAction<TavernWorldbook[] | null>>;
  updateSelected: (patch: Partial<TavernWorldbook>, noticeText?: string) => void;
  commit: (nextBooks: TavernWorldbook[], noticeText?: string) => void;
}

export const TavernWorldbookDiagPanels: React.FC<TavernWorldbookDiagPanelsProps> = ({
  books,
  selected,
  availableCards,
  filteredSelectedEntries,
  showDedupePanel,
  setShowDedupePanel,
  dedupeUndoBook,
  setDedupeUndoBook,
  showHealthAudit,
  showRelationGraph,
  showOrderReindex,
  setShowOrderReindex,
  reindexSortBy,
  setReindexSortBy,
  reindexDirection,
  setReindexDirection,
  reindexStart,
  setReindexStart,
  reindexStep,
  setReindexStep,
  showSimulator,
  previewScope,
  setPreviewScope,
  previewText,
  setPreviewText,
  simSampleText,
  setSimSampleText,
  activePersonaScanData,
  wbGenFlags,
  dryRunResult,
  previewContext,
  matches,
  showBatchReplace,
  setShowBatchReplace,
  batchFindText,
  setBatchFindText,
  batchReplaceText,
  setBatchReplaceText,
  batchReplaceCase,
  setBatchReplaceCase,
  batchReplaceRegex,
  setBatchReplaceRegex,
  batchReplaceScope,
  setBatchReplaceScope,
  batchReplaceBookScope,
  setBatchReplaceBookScope,
  batchReplaceUndoBooks,
  setBatchReplaceUndoBooks,
  updateSelected,
  commit,
}) => {

  const memoDedupePairs: WorldbookDuplicatePair[] = useMemo(
    () => (showDedupePanel && selected ? findWorldbookDuplicatePairs(selected) : []),
    [showDedupePanel, selected],
  );
  const memoHealthAudit = useMemo(
    () => (showHealthAudit && selected ? auditWorldbookHealth(selected) : null),
    [showHealthAudit, selected],
  );
  const memoRelationGraph = useMemo(
    () => (showRelationGraph && selected ? analyzeWorldbookRelationGraph(selected) : null),
    [showRelationGraph, selected],
  );

  return (
    <>
                {showDedupePanel && (() => {
                  const pairs: WorldbookDuplicatePair[] = memoDedupePairs;
                  const reasonLabel = (r: WorldbookDuplicatePair['reason']) =>
                    r === 'same_content' ? '正文重复' : r === 'same_name' ? '同名条目' : '关键词高重叠';
                  const applyMerge = (targetPairs: readonly WorldbookDuplicatePair[]) => {
                    const { nextBook, mergedCount, undoBook } = mergeWorldbookDuplicatePairs(selected, targetPairs);
                    if (mergedCount <= 0) return;
                    setDedupeUndoBook(undoBook);
                    commit(
                      books.map((b) => (b.id === selected.id ? nextBook : b)),
                      `🧹 已无损合并 ${mergedCount} 对重复词条（已保留并集关键词与非重复正文，支持撤销）`,
                    );
                  };
                  return (
                    <div className="space-y-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3 text-[10px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-black text-teal-900">🧹 重复/相似词条自动合并器</div>
                          <div className="text-[9px] text-teal-700/80">检测同名、同正文或关键词重叠度 ≥ 70% 的词条，合并时取触发词并集并保留不重复设定。</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {dedupeUndoBook && dedupeUndoBook.id === selected.id && (
                            <button
                              type="button"
                              onClick={() => {
                                commit(
                                  books.map((b) => (b.id === dedupeUndoBook.id ? dedupeUndoBook : b)),
                                  '↩️ 已撤销上次世界书重复词条合并',
                                );
                                setDedupeUndoBook(null);
                              }}
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[9.5px] font-bold text-amber-800 hover:bg-amber-100"
                            >
                              ↩️ 撤销上次合并
                            </button>
                          )}
                          {pairs.length > 0 && (
                            <button
                              type="button"
                              onClick={() => applyMerge(pairs)}
                              className="rounded-lg bg-teal-600 px-2.5 py-1 text-[9.5px] font-black text-white shadow-xs hover:bg-teal-700 active:scale-95"
                            >
                              一键合并全部 ({pairs.length} 对)
                            </button>
                          )}
                        </div>
                      </div>
                      {pairs.length === 0 ? (
                        <div className="rounded-xl border border-teal-200/70 bg-white/90 px-3 py-2 text-[9.5px] font-bold text-teal-700">
                          ✅ 当前世界书未检测到同名、同正文或高重叠重复词条！
                        </div>
                      ) : (
                        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                          {pairs.map((p) => (
                            <div
                              key={`${p.primaryId}_${p.duplicateId}`}
                              className="flex items-center justify-between gap-2 rounded-xl border border-teal-200/80 bg-white px-2.5 py-1.5"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-bold text-slate-800">
                                  保留「{p.primaryLabel}」 ← 合并「{p.duplicateLabel}」
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[8.5px] text-slate-500">
                                  <span className="rounded bg-teal-100 px-1.5 py-0.5 font-bold text-teal-800">{reasonLabel(p.reason)}</span>
                                  <span>相似度 {Math.round(p.similarity * 100)}%</span>
                                  <span>合并后触发词 {p.mergedKeywordCount} 个</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => applyMerge([p])}
                                className="shrink-0 rounded-lg border border-teal-300 bg-teal-50 px-2 py-1 text-[9px] font-black text-teal-800 hover:bg-teal-100"
                              >
                                合并
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {showHealthAudit && memoHealthAudit && (() => {
                  const health = memoHealthAudit;
                  return (
                    <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/50 p-2.5 text-[9.5px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-black text-amber-900">🩺 世界书健康体检 · {health.score} / 100 分</span>
                        <span className="font-mono text-[9px] font-bold text-amber-700">
                          蓝灯常驻 ~{health.constantTokens}t · 绿灯触发 ~{health.keywordTokens}t
                        </span>
                      </div>
                      {health.issues.length === 0 ? (
                        <p className="font-bold text-emerald-700">✓ 所有启用词条结构健康，无缺词、空正文或常驻过重问题。</p>
                      ) : (
                        <ul className="space-y-1">
                          {health.issues.map((issue, i) => (
                            <li
                              key={i}
                              className={`rounded-lg px-2 py-1 ${
                                issue.level === 'error'
                                  ? 'bg-rose-50 text-rose-700 font-bold'
                                  : issue.level === 'warn'
                                    ? 'bg-white text-amber-800'
                                    : 'bg-white text-slate-600'
                              }`}
                            >
                              {issue.level === 'error' ? '❌ ' : issue.level === 'warn' ? '⚠️ ' : '💡 '}
                              {issue.message}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}
                {showRelationGraph && memoRelationGraph && (() => {
                  const graph = memoRelationGraph;
                  return (
                    <div className="space-y-2 rounded-xl border border-pink-200 bg-pink-50/45 p-2.5 text-[9.5px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-black text-pink-900">🕸️ 递归触发关联图谱（ST Lorebook Studio）</span>
                        <span className="font-mono text-[9px] font-bold text-pink-700">
                          引用链 {graph.edges.length} 条 · 循环 {graph.cycles.length} 组 · 孤立 {graph.orphanNames.length} 条
                        </span>
                      </div>
                      {graph.cycles.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800">
                          ⚠️ 检测到双向循环引用：{graph.cycles.map((c) => `${c.aName} ⇄ ${c.bName}`).join('、')}
                        </div>
                      )}
                      {graph.hubEntries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-bold text-slate-600">核心枢纽词条：</span>
                          {graph.hubEntries.slice(0, 5).map((h) => (
                            <span key={h.entryId} className="rounded-md bg-white px-1.5 py-0.5 font-bold text-pink-700 border border-pink-200">
                              {h.name} (触发 {h.outDegree})
                            </span>
                          ))}
                        </div>
                      )}
                      {graph.edges.length === 0 ? (
                        <p className="text-slate-500">当前启用词条之间暂无关键词递归引用关系。</p>
                      ) : (
                        <div className="max-h-32 space-y-1 overflow-y-auto">
                          {graph.edges.slice(0, 16).map((edge, i) => (
                            <div key={`${edge.fromEntryId}_${edge.toEntryId}_${i}`} className="flex items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-[9px]">
                              <span className="font-bold text-slate-800">{edge.fromName}</span>
                              <span className="rounded bg-pink-100 px-1 text-[8px] font-mono text-pink-700">──[{edge.matchedKeyword}]──▶</span>
                              <span className="font-bold text-indigo-700">{edge.toName}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {showOrderReindex && (
                  <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black text-indigo-900">📐 批量重排 Order（ST 1.19 Apply Current Sorting）</span>
                      <span className="text-[9px] font-bold text-indigo-600">
                        共 {selected.entries.length} 条
                        {(() => {
                          const impact = collectWorldbookRenameImpact(selected, availableCards);
                          return impact.boundCardNames.length > 0
                            ? ` · 绑定 ${impact.boundCardNames.length} 张卡`
                            : '';
                        })()}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      <label className="text-[9px] font-bold text-slate-600">
                        排序基准
                        <select
                          value={reindexSortBy}
                          onChange={(e) => setReindexSortBy(e.target.value as 'current' | 'view' | 'name' | 'priority' | 'order')}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                        >
                          <option value="view">按当前 6 维视图排序 (ST 1.19)</option>
                          <option value="current">保持原始存储顺序</option>
                          <option value="name">按词条名</option>
                          <option value="priority">按优先级</option>
                          <option value="order">按旧 Order</option>
                        </select>
                      </label>
                      <label className="text-[9px] font-bold text-slate-600">
                        方向
                        <select
                          value={reindexDirection}
                          onChange={(e) => setReindexDirection(e.target.value as 'asc' | 'desc')}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                        >
                          <option value="asc">递增 (Asc)</option>
                          <option value="desc">递减 (Desc)</option>
                        </select>
                      </label>
                      <label className="text-[9px] font-bold text-slate-600">
                        起始值 (Start)
                        <input
                          type="number"
                          min={0}
                          max={99999}
                          value={reindexStart}
                          onChange={(e) => setReindexStart(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                        />
                      </label>
                      <label className="text-[9px] font-bold text-slate-600">
                        步长 (Step)
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={reindexStep}
                          onChange={(e) => setReindexStep(Math.max(1, Number(e.target.value) || 1))}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                        />
                      </label>
                    </div>
                    {(() => {
                      const previewRes = reindexSortBy === 'view'
                        ? applyWorldbookDisplayOrderToEntries(
                            selected.entries,
                            filteredSelectedEntries.map((e) => e.id),
                            { start: reindexStart, step: reindexStep, direction: reindexDirection },
                          )
                        : null;
                      return (
                        <>
                          {previewRes && previewRes.preview.length > 0 && (
                            <div className="rounded-lg border border-indigo-100 bg-white/80 px-2 py-1 text-[8.5px] font-mono text-slate-600 space-y-0.5">
                              {previewRes.preview.slice(0, 3).map((p) => (
                                <div key={p.id} className="flex items-center justify-between gap-2 truncate">
                                  <span className="truncate">{p.name}</span>
                                  <span className="shrink-0 text-indigo-700">{p.oldOrder} → {p.newOrder}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[9px] text-slate-500">
                              预览范围：{reindexStart} → {reindexStart + Math.max(0, selected.entries.length - 1) * reindexStep}（{reindexDirection === 'asc' ? '升序' : '降序'}）
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (reindexSortBy === 'view') {
                                  const res = applyWorldbookDisplayOrderToEntries(
                                    selected.entries,
                                    filteredSelectedEntries.map((e) => e.id),
                                    { start: reindexStart, step: reindexStep, direction: reindexDirection },
                                  );
                                  updateSelected(
                                    { entries: res.entries },
                                    `已按当前视图排序（${res.start} 起步 / 步长 ${res.step} / ${res.direction === 'asc' ? '递增' : '递减'}）持久化写入 ${res.entries.length} 条 Order`,
                                  );
                                } else {
                                  const res = applyWorldbookEntryOrderReindex(selected.entries, {
                                    start: reindexStart,
                                    step: reindexStep,
                                    direction: reindexDirection,
                                    sortBy: reindexSortBy,
                                  });
                                  updateSelected(
                                    { entries: res.entries },
                                    `已按 ${res.start} 起步、步长 ${res.step}（${res.direction === 'asc' ? '递增' : '递减'}）重排 ${res.entries.length} 条 Order`,
                                  );
                                }
                                setShowOrderReindex(false);
                              }}
                              className="rounded-lg bg-indigo-600 px-3 py-1 text-[10px] font-black text-white hover:bg-indigo-700"
                            >
                              立即重排应用
                            </button>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
                {showSimulator && (() => {
                  const targetBooks = previewScope === 'all' ? books : [selected];
                  const simGen = TavernStore.getInstance().getGenerationConfig();
                  const simJb = loadTavernJailbreakConfig();
                  const simPreset = simJb.presets.find((p) => p.id === simJb.activePresetId) || simJb.presets[0];
                  const report = simulateTavernWorldbooks(targetBooks, previewText || simSampleText, {
                    personaName: activePersonaScanData.personaName,
                    personaId: activePersonaScanData.personaId,
                    personaNames: activePersonaScanData.personaNames,
                    includeNames: simGen.worldbookIncludeNames !== false,
                    defaultCaseSensitive: simGen.worldbookDefaultCaseSensitive,
                    defaultMatchWholeWords: simGen.worldbookDefaultMatchWholeWords,
                    defaultRecursiveScan: simGen.worldbookDefaultRecursiveScan === true,
                    defaultUseGroupScoring: wbGenFlags.defaultUseGroupScoring,
                    prioritizeInclusion: wbGenFlags.prioritizeInclusion,
                    wiFormat: simPreset?.wiFormat,
                    wiFormatWrapAll: wbGenFlags.wiFormatWrapAll,
                  });
                  return (
                    <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5" data-testid="wb-unified-dryrun-drawer">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1 text-[10px] font-black text-emerald-900">
                          <FlaskConical className="h-3.5 w-3.5 text-emerald-600" />
                          命中试运行 / 触发模拟器（Dry-Run · 不污染冷却）
                        </span>
                        <div className="flex items-center gap-1.5">
                          <div className="flex shrink-0 items-center justify-end gap-1 border-t border-pink-50 pt-2 sm:border-t-0 sm:pt-0">
                            {(['current', 'all'] as const).map((sc) => (
                              <button
                                key={sc}
                                type="button"
                                onClick={() => setPreviewScope(sc)}
                                className={`rounded-lg px-2 py-0.5 text-[8.5px] font-bold transition ${
                                  previewScope === sc ? 'bg-emerald-600 text-white' : 'bg-white text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {sc === 'current' ? '仅当前书' : '全部启用书'}
                              </button>
                            ))}
                          </div>
                          <span className="font-mono text-[9px] font-bold text-emerald-700">
                            命中 {report.injected.length} 条 · ~{report.totalEstimatedTokens} tok
                          </span>
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={previewText}
                        onChange={(e) => {
                          setPreviewText(e.target.value);
                          setSimSampleText(e.target.value);
                        }}
                        placeholder="输入一段模拟对话（例如：我们来到王都的北门……），实时演练蓝灯/绿灯/递归/预算裁切与自动化触发…"
                        className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-emerald-400"
                      />
                      {dryRunResult && dryRunResult.automationIds.length > 0 && (
                        <div className="rounded-lg bg-violet-50 px-2 py-1 text-[9px] font-bold text-violet-700">
                          ⚡ 触发自动化脚本：{dryRunResult.automationIds.join(', ')}
                        </div>
                      )}
                      {report.injected.length === 0 ? (
                        <p className="text-[9.5px] text-slate-500">当前文本未命中任何词条（扫描了 {report.totalEnabledEntries} 条已启用词条）。</p>
                      ) : (
                        <div className="max-h-44 space-y-1 overflow-y-auto">
                          {report.injected.map((hit) => (
                            <div key={`${hit.bookId}_${hit.entryId}`} className="rounded-lg border border-emerald-200/80 bg-white px-2 py-1.5 text-[9.5px]">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="font-black text-slate-800">{hit.entryName}</span>
                                <span className="flex items-center gap-1 font-mono text-[8.5px] text-emerald-700">
                                  <span className="rounded bg-emerald-100 px-1 py-0.5">{hit.constant ? '🔵 蓝灯常驻' : `🟢 词:${hit.matchedKeyword}`}</span>
                                  <span className="rounded bg-slate-100 px-1 py-0.5 text-slate-600">{hit.position}{hit.position === 'in_chat' ? `@D${hit.depth ?? 4}` : ''}</span>
                                  <span>~{hit.estimatedTokens}t</span>
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[9px] text-slate-500">{hit.preview}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      {report.dropped.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[9px] text-amber-800">
                          ⚠️ {report.dropped.length} 条因预算上限未注入：{report.dropped.map((d) => `${d.entryName}(${d.reason})`).join('、')}
                        </div>
                      )}
                      {previewContext && (
                        <details className="rounded-lg border border-sky-100 bg-white/90 px-2 py-1">
                          <summary className="cursor-pointer text-[9px] font-bold text-sky-700">
                            查看完整组装上下文（{matches.length} 条 · ≈ {Math.ceil(previewContext.length / 2.2)} tok）
                          </summary>
                          <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap border-t border-sky-100 pt-1.5 font-sans text-[9px] text-slate-600">{previewContext}</pre>
                        </details>
                      )}
                    </div>
                  );
                })()}
                {showBatchReplace && (() => {
                  const replaceFields = {
                    name: batchReplaceScope === 'all' || batchReplaceScope === 'name',
                    keywords: batchReplaceScope === 'all' || batchReplaceScope === 'keywords',
                    content: batchReplaceScope === 'all' || batchReplaceScope === 'content',
                  };
                  const replaceOpts = {
                    find: batchFindText,
                    replace: batchReplaceText,
                    useRegex: batchReplaceRegex,
                    caseSensitive: batchReplaceCase,
                    fields: replaceFields,
                    ...(batchReplaceBookScope === 'current' ? { bookIds: [selected.id] } : {}),
                    ...(batchReplaceBookScope === 'enabled' ? { enabledBooksOnly: true } : {}),
                  };
                  const preview = batchFindText ? previewWorldbookBulkReplace(books, replaceOpts) : null;
                  return (
                    <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/50 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-black text-violet-900">
                          🔍 跨书批量查找替换（{batchReplaceBookScope === 'current' ? `当前书 ${selected.entries.length} 条` : batchReplaceBookScope === 'enabled' ? '全部已启用世界书' : `全部 ${books.length} 本世界书`}）
                        </span>
                        <div className="flex items-center gap-1.5">
                          {batchReplaceUndoBooks && (
                            <button
                              type="button"
                              onClick={() => {
                                commit(batchReplaceUndoBooks, '↩️ 已撤销上次世界书批量替换');
                                setBatchReplaceUndoBooks(null);
                              }}
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold text-amber-800 hover:bg-amber-100"
                            >
                              ↩️ 撤销上次替换
                            </button>
                          )}
                          <button type="button" onClick={() => setShowBatchReplace(false)} className="text-slate-400 hover:text-slate-600" aria-label="关闭批量替换"><X className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <input
                          value={batchFindText}
                          onChange={(e) => setBatchFindText(e.target.value)}
                          placeholder="查找文本或正则…"
                          className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-violet-400"
                        />
                        <input
                          value={batchReplaceText}
                          onChange={(e) => setBatchReplaceText(e.target.value)}
                          placeholder="替换为（支持正则 $1，留空即删除）…"
                          className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-violet-400"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[9.5px] font-bold text-slate-600">
                          <select
                            aria-label="作用书目范围"
                            value={batchReplaceBookScope}
                            onChange={(e) => setBatchReplaceBookScope(e.target.value as 'current' | 'enabled' | 'all_books')}
                            className="rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-[9.5px] text-slate-700 outline-none"
                          >
                            <option value="current">仅当前世界书</option>
                            <option value="enabled">全部已启用世界书</option>
                            <option value="all_books">全部世界书</option>
                          </select>
                          <select
                            aria-label="替换范围"
                            value={batchReplaceScope}
                            onChange={(e) => setBatchReplaceScope(e.target.value as 'all' | 'content' | 'keywords' | 'name')}
                            className="rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-[9.5px] text-slate-700 outline-none"
                          >
                            <option value="all">全部字段</option>
                            <option value="content">仅正文</option>
                            <option value="keywords">仅关键词</option>
                            <option value="name">仅名称</option>
                          </select>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input type="checkbox" checked={batchReplaceCase} onChange={(e) => setBatchReplaceCase(e.target.checked)} className="accent-violet-500" />
                            区分大小写
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input type="checkbox" checked={batchReplaceRegex} onChange={(e) => setBatchReplaceRegex(e.target.checked)} className="accent-violet-500" />
                            正则
                          </label>
                        </div>
                        <button
                          type="button"
                          disabled={!preview || !preview.ok || preview.totalHits === 0}
                          onClick={() => {
                            const applied = applyWorldbookBulkReplace(books, replaceOpts);
                            if (!applied.ok || applied.totalReplacements === 0) return;
                            setBatchReplaceUndoBooks(applied.undoSnapshot);
                            commit(applied.nextBooks, `已批量替换 ${applied.changedEntries} 条设定中的 ${applied.totalReplacements} 处匹配（可点撤销还原）`);
                            setBatchFindText('');
                            setBatchReplaceText('');
                          }}
                          className="rounded-lg bg-violet-600 px-3 py-1 text-[9.5px] font-black text-white shadow-xs hover:bg-violet-700 disabled:opacity-40"
                        >
                          执行替换{preview && preview.ok && preview.totalHits > 0 ? ` (${preview.totalHits} 处)` : ''}
                        </button>
                      </div>
                      {preview && !preview.ok && preview.error && (
                        <div className="text-[9.5px] font-bold text-rose-600">{preview.error}</div>
                      )}
                      {preview && preview.ok && batchFindText && (
                        <div className="space-y-1.5">
                          <div className="text-[9px] font-bold text-violet-700">
                            {preview.totalHits > 0
                              ? `预览：将影响 ${preview.matchedEntries} 条设定，共替换 ${preview.totalHits} 处。`
                              : '未在目标范围中找到匹配项。'}
                          </div>
                          {preview.previews.length > 0 && (
                            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-violet-100 bg-white/90 p-1.5">
                              {preview.previews.slice(0, 12).map((p) => (
                                <div key={`${p.bookId}_${p.entryId}`} className="rounded border border-slate-100 bg-slate-50/70 px-2 py-1 text-[9px]">
                                  <div className="flex items-center justify-between gap-2 font-bold text-slate-700">
                                    <span className="truncate">{batchReplaceBookScope !== 'current' ? `[${p.bookName}] ` : ''}{p.entryLabel}</span>
                                    <span className="shrink-0 text-violet-600">{p.hits} 处</span>
                                  </div>
                                  <div className="mt-0.5 truncate text-rose-600/80 line-through">{p.beforeSnippet}</div>
                                  <div className="truncate text-emerald-700">{p.afterSnippet}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
    </>
  );
};
