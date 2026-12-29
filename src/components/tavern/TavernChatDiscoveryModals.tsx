// Wave 74: Objectives, MemoryBook, GlobalSearch, WorldbookRecommender, QuickPersona & ChatTransfer modals extracted from TavernChatAuxModals.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isNonComposingEnter } from '../../utils/ime';
import { useOverlayBack } from './useOverlayBack';
import { DelimitedListInput } from './DelimitedListInput';
import {
  Brain,
  Check,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type {
  TavernCharacterCard,
  TavernPlayerPreset,
} from '../../core/tavern/tavernTypes';
import {
  buildTransferredChatPayload,
  type TavernChatTransferInputMessage,
} from '../../core/tavern/tavernChatTransfer';
import type { TavernStoredMessage } from '../../core/tavern/tavernData';
import type { TavernVariableMap } from '../../core/tavern/tavernVariables';
import {
  addTavernObjective,
  MAX_TAVERN_OBJECTIVES,
  type TavernObjectiveStatus,
  type TavernObjectivesState,
} from '../../core/tavern/tavernObjectives';
import type {
  TavernWorldbook,
  WorldbookRecommendedEntry,
} from '../../core/tavern/tavernWorldbooks';
import {
  BUILT_IN_PERSONA_OVERLAY_CHIPS,
  MAX_PERSONA_OVERLAY_LENGTH,
  type TavernPersonaOverlayState,
} from '../../core/tavern/tavernPersonaOverlay';
import {
  MEMORY_BOOK_CATEGORY_LABELS,
  type MemoryBookProposal,
} from '../../core/tavern/tavernMemoryBooks';
import {
  searchAcrossAllTavernChats,
  type TavernGlobalChatHit,
} from '../../core/tavern/tavernGlobalSearch';
import { estimateTavernTokenCount } from '../../core/tavern/tavernMemory';
import { TavernMacroAutocompletePopover } from './TavernMacroAutocomplete';

export interface TavernObjectivesModalProps {
  open: boolean;
  charName: string;
  state: TavernObjectivesState;
  onChange: (next: TavernObjectivesState) => void;
  /** ST `extensions/objective`: 可选 AI 自动拆解总目标为阶段任务链回调 */
  onAutoBreakdownGoal?: (bigGoal: string) => Promise<number>;
  onClose: () => void;
}

export const TavernObjectivesModal: React.FC<TavernObjectivesModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onAutoBreakdownGoal,
  onClose,
}) => {
  const [titleInput, setTitleInput] = useState('');
  const [detailInput, setDetailInput] = useState('');
  const [bigGoalInput, setBigGoalInput] = useState('');
  const [breakingDown, setBreakingDown] = useState(false);
  const [breakdownHint, setBreakdownHint] = useState('');

  if (!open) return null;

  const activeCount = state.items.filter((i) => i.status === 'active').length;
  const completedCount = state.items.filter((i) => i.status === 'completed').length;

  const handleAdd = () => {
    const clean = titleInput.trim();
    if (!clean) return;
    onChange(addTavernObjective(state, clean, detailInput.trim() || undefined));
    setTitleInput('');
    setDetailInput('');
  };

  const cycleStatus = (id: string, target?: TavernObjectiveStatus) => {
    onChange({
      ...state,
      items: state.items.map((item) => {
        if (item.id !== id) return item;
        const nextStatus: TavernObjectiveStatus = target
          || (item.status === 'active' ? 'completed' : item.status === 'completed' ? 'failed' : 'active');
        return {
          ...item,
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? Date.now() : undefined,
        };
      }),
    });
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-emerald-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/75 px-4 py-3">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-emerald-600" />
            <div>
              <div className="text-xs font-black text-slate-800">剧情目标追踪器 · {charName}</div>
              <div className="text-[9.5px] text-slate-500">
                进行中 {activeCount} · 已完成 {completedCount} · 自动注入 @D{state.injectDepth} 防止跑偏
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭剧情目标" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          {onAutoBreakdownGoal && (
            <div className="rounded-2xl border border-violet-200 bg-violet-50/60 p-2.5 space-y-1.5">
              <div className="text-[10px] font-black text-violet-900">✨ AI 自动拆解阶段任务树（ST Objective）</div>
              <div className="flex gap-1.5">
                <input
                  value={bigGoalInput}
                  onChange={(e) => setBigGoalInput(e.target.value)}
                  maxLength={200}
                  placeholder="输入大目标（如：帮她解开古堡失踪案的真相）…"
                  className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none focus:border-violet-400"
                />
                <button
                  type="button"
                  disabled={breakingDown || !bigGoalInput.trim()}
                  onClick={async () => {
                    const goal = bigGoalInput.trim();
                    if (!goal || breakingDown) return;
                    setBreakingDown(true);
                    setBreakdownHint('');
                    try {
                      const added = await onAutoBreakdownGoal(goal);
                      if (added > 0) {
                        setBigGoalInput('');
                        setBreakdownHint(`✅ 已自动拆解并追加 ${added} 步阶段任务`);
                      } else {
                        setBreakdownHint('未解析出有效阶段任务，请换个描述重试');
                      }
                    } catch (err) {
                      setBreakdownHint(err instanceof Error ? err.message : 'AI 拆解失败');
                    } finally {
                      setBreakingDown(false);
                    }
                  }}
                  className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-violet-700 disabled:opacity-45"
                >
                  {breakingDown ? '拆解中…' : 'AI 拆解'}
                </button>
              </div>
              {breakdownHint && <p className="text-[9.5px] font-bold text-violet-700">{breakdownHint}</p>}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-2.5 text-[10px]">
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <input
                type="checkbox"
                checked={state.enabled}
                onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
                className="accent-emerald-600"
              />
              注入上下文
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <input
                type="checkbox"
                checked={state.autoCheck}
                onChange={(e) => onChange({ ...state, autoCheck: e.target.checked })}
                className="accent-emerald-600"
              />
              每轮自动检测达成
            </label>
            <label className="ml-auto inline-flex items-center gap-1 font-bold text-slate-600">
              <span>深度 @D</span>
              <select
                value={state.injectDepth}
                onChange={(e) => onChange({ ...state, injectDepth: Number(e.target.value) })}
                className="rounded-lg border border-emerald-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-emerald-700"
              >
                {[0, 1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              onKeyDown={(e) => {
                if (isNonComposingEnter(e) && !e.shiftKey) {
                  e.preventDefault();
                  handleAdd();
                }
              }}
              placeholder="新增阶段目标（如：套出管家隐瞒的地下室钥匙去向）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 outline-none focus:border-emerald-400"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={detailInput}
                onChange={(e) => setDetailInput(e.target.value)}
                placeholder="可选：达成判定条件或补充提示"
                className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[10px] text-slate-600 outline-none focus:border-emerald-400"
              />
              <button
                type="button"
                disabled={!titleInput.trim() || state.items.length >= MAX_TAVERN_OBJECTIVES}
                onClick={handleAdd}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[10.5px] font-black text-white hover:bg-emerald-700 disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                添加目标
              </button>
            </div>
          </div>

          {state.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-[11px] text-slate-400">
              还没有设定剧情目标。添加后 AI 会持续围绕目标推进剧情，并在目标达成时自动打勾提醒。
            </div>
          ) : (
            <div className="space-y-2">
              {state.items.map((item) => {
                const badgeClass = item.status === 'completed'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700'
                  : item.status === 'failed'
                    ? 'border-rose-200 bg-rose-50/70 text-rose-700'
                    : 'border-amber-200 bg-amber-50/50 text-amber-800';
                const statusLabel = item.status === 'completed' ? '已达成' : item.status === 'failed' ? '已失败' : '进行中';
                return (
                  <div key={item.id} className={`rounded-2xl border p-2.5 transition ${badgeClass}`}>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => cycleStatus(item.id)}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                        title="点击切换状态（进行中 → 已达成 → 已失败）"
                      >
                        <span className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-black ${
                          item.status === 'completed'
                            ? 'border-emerald-500 bg-emerald-500 text-white'
                            : item.status === 'failed'
                              ? 'border-rose-400 bg-rose-400 text-white'
                              : 'border-amber-400 bg-white text-amber-600'
                        }`}>
                          {item.status === 'completed' ? '✓' : item.status === 'failed' ? '×' : '•'}
                        </span>
                        <div className="min-w-0">
                          <div className={`text-[11px] font-bold ${item.status === 'completed' ? 'line-through opacity-80' : ''}`}>
                            {item.title}
                          </div>
                          {item.detail && <div className="mt-0.5 text-[9.5px] opacity-80">{item.detail}</div>}
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-black">{statusLabel}</span>
                        <button
                          type="button"
                          onClick={() => onChange({ ...state, items: state.items.filter((x) => x.id !== item.id) })}
                          aria-label={`删除目标 ${item.title}`}
                          className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {completedCount > 0 && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => onChange({ ...state, items: state.items.filter((i) => i.status !== 'completed') })}
                className="text-[10px] font-bold text-slate-500 hover:text-rose-600"
              >
                清除已完成目标
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 15. AI 自动记忆书 & 世界书智能建条（Memory Books / WI Recommender）
// ============================================================

export interface TavernMemoryBookModalProps {
  open: boolean;
  charName: string;
  existingEntryCount: number;
  loading: boolean;
  error?: string | null;
  proposals: MemoryBookProposal[];
  onGenerate: () => void;
  onApply: (selected: MemoryBookProposal[]) => void;
  onClose: () => void;
}

export const TavernMemoryBookModal: React.FC<TavernMemoryBookModalProps> = ({
  open,
  charName,
  existingEntryCount,
  loading,
  error,
  proposals,
  onGenerate,
  onApply,
  onClose,
}) => {
  const [drafts, setDrafts] = useState<MemoryBookProposal[]>(proposals);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    setDrafts(proposals);
    setSelectedIds(proposals.map((p) => p.id));
  }, [proposals]);

  if (!open) return null;

  const selectedSet = new Set(selectedIds);
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const updateDraft = (id: string, patch: Partial<MemoryBookProposal>) => {
    setDrafts((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/75 px-4 py-3">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-violet-600" />
            <div>
              <div className="text-xs font-black text-slate-800">AI 自动记忆书 · {charName}</div>
              <div className="text-[9.5px] text-slate-500">
                自动将近期剧情沉淀为可按关键词动态唤起的世界书词条（已有 {existingEntryCount} 条）
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭 AI 记忆书" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-violet-100 bg-violet-50/50 p-3">
            <p className="text-[10px] leading-relaxed text-slate-600">
              优先调用「辅助轻量模型」扫描最近剧情，提炼新登场人物、约定、地点、道具与关系转折。确认后再写入角色专属记忆书。
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={onGenerate}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-3 py-2 text-[10.5px] font-black text-white shadow-xs hover:bg-violet-700 disabled:opacity-50"
            >
              <Sparkles className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? '提炼中…' : 'AI 提炼词条'}
            </button>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-[10.5px] font-bold text-rose-700">
              {error}
            </div>
          )}

          {drafts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-violet-200 py-8 text-center text-[11px] text-slate-400">
              {loading ? '正在分析近期剧情并抽取关键设定…' : '点击上方「AI 提炼词条」从当前剧情中自动建议记忆书词条。'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {drafts.map((item) => {
                const checked = selectedSet.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3 space-y-2 transition ${
                      checked ? 'border-violet-300 bg-violet-50/40' : 'border-slate-200 bg-white opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(item.id)}
                          className="accent-violet-600"
                        />
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black ${
                          item.action === 'update' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {item.action === 'update' ? '更新旧条' : '新增词条'}
                        </span>
                        <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[9px] font-bold text-violet-700">
                          {MEMORY_BOOK_CATEGORY_LABELS[item.category]}
                        </span>
                      </label>
                      {item.reason && (
                        <span className="truncate text-[9px] text-slate-400 max-w-[160px]" title={item.reason}>
                          {item.reason}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => updateDraft(item.id, { name: e.target.value })}
                      placeholder="词条标题"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 outline-none focus:border-violet-400"
                    />
                    <DelimitedListInput
                      values={item.keywords}
                      splitRegex={/[,，、;；]+/}
                      onChangeValues={(keywords) => updateDraft(item.id, { keywords })}
                      placeholder="触发关键词（逗号分隔）"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-mono text-slate-600 outline-none focus:border-violet-400"
                    />
                    <textarea
                      rows={3}
                      value={item.content}
                      onChange={(e) => updateDraft(item.id, { content: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10.5px] leading-relaxed text-slate-700 outline-none focus:border-violet-400"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-violet-100 bg-slate-50/70 px-4 py-3">
          <span className="text-[10px] font-bold text-slate-500">
            已勾选 {selectedIds.length} / {drafts.length} 条
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
              取消
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || loading}
              onClick={() => onApply(drafts.filter((d) => selectedSet.has(d.id)))}
              className="rounded-xl bg-violet-600 px-4 py-1.5 text-[11px] font-black text-white shadow-sm hover:bg-violet-700 disabled:opacity-45"
            >
              写入角色记忆书
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


export interface TavernGlobalSearchModalProps {
  open: boolean;
  onSelectHit: (hit: TavernGlobalChatHit) => void;
  onClose: () => void;
}

export const TavernGlobalSearchModal: React.FC<TavernGlobalSearchModalProps> = ({
  open,
  onSelectHit,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [includeArchives, setIncludeArchives] = useState(true);
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<TavernGlobalChatHit[]>([]);
  const [searched, setSearched] = useState(false);

  const runSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]);
      setSearched(false);
      return;
    }
    setLoading(true);
    try {
      const res = await searchAcrossAllTavernChats(trimmed, { includeArchives, maxHits: 80 });
      setHits(res);
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/75 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🔍 跨角色全局对话搜索</div>
            <div className="text-[9.5px] text-slate-500">
              跨全部角色卡的当前对话与历史存档，支持空格分隔多关键词 AND 精确检索
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭跨角色搜索"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-100 p-3 space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (isNonComposingEnter(e)) {
                  e.preventDefault();
                  void runSearch();
                }
              }}
              placeholder="输入关键词（空格分隔可同时匹配多个词，如：契约 咖啡馆）"
              className="flex-1 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400"
            />
            <button
              type="button"
              disabled={loading || !query.trim()}
              onClick={() => { void runSearch(); }}
              className="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white shadow-xs hover:bg-indigo-700 disabled:opacity-45"
            >
              {loading ? '检索中…' : '搜索'}
            </button>
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeArchives}
                onChange={(e) => setIncludeArchives(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>同时扫描所有历史存档与剧情分支</span>
            </label>
            {searched && (
              <span className="font-bold text-indigo-600">命中 {hits.length} 条记录</span>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2" data-allow-scroll="true">
          {!searched ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-[11px] text-slate-400">
              输入台词片段、道具名或关键剧情，一键定位是哪张角色卡的哪一层对话。
            </div>
          ) : hits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-[11px] text-slate-400">
              未在任何角色对话或存档中找到同时包含「{query.trim()}」的内容。
            </div>
          ) : (
            hits.map((hit) => (
              <button
                key={`${hit.cardId}-${hit.source}-${hit.archiveId || 'cur'}-${hit.messageId}-${hit.floorIndex}`}
                type="button"
                onClick={() => onSelectHit(hit)}
                className="w-full rounded-2xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40 active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate text-[11px] font-black text-slate-800">{hit.cardName}</span>
                    <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8.5px] font-black ${
                      hit.source === 'current'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {hit.source === 'current' ? '当前线' : `存档·${hit.archiveTitle || '分支'}`}
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-mono font-bold text-slate-500">
                      #{hit.floorIndex} · {hit.role === 'user' ? '玩家' : '角色'}
                    </span>
                  </div>
                  {hit.timestamp > 0 && (
                    <span className="shrink-0 text-[9px] font-mono text-slate-400">
                      {new Date(hit.timestamp).toLocaleDateString('zh-CN')}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[10.5px] leading-relaxed text-slate-600 line-clamp-2">
                  {hit.snippet}
                </p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


export interface TavernWorldbookRecommenderModalProps {
  open: boolean;
  charName: string;
  books: TavernWorldbook[];
  recommendations: WorldbookRecommendedEntry[];
  loading: boolean;
  onGenerate: () => void | Promise<void>;
  onCommit: (targetBookId: string | null, selected: WorldbookRecommendedEntry[]) => void;
  onClose: () => void;
}

export const TavernWorldbookRecommenderModal: React.FC<TavernWorldbookRecommenderModalProps> = ({
  open,
  charName,
  books,
  recommendations,
  loading,
  onGenerate,
  onCommit,
  onClose,
}) => {
  const [targetBookId, setTargetBookId] = useState<string>(books[0]?.id || '__new__');
  const [selectedSet, setSelectedSet] = useState<Set<number>>(new Set());

  // Wave 54: 拆分 effect — 仅在新打开/新提炼时重置勾选，切换目标书或选择「＋新建专属设定集」不再弹回也不清空用户勾选
  useEffect(() => {
    if (open) {
      setSelectedSet(new Set(recommendations.map((_, i) => i)));
    }
  }, [open, recommendations]);

  useEffect(() => {
    if (open && targetBookId !== '__new__' && books.length > 0 && !books.some((b) => b.id === targetBookId)) {
      setTargetBookId(books[0].id);
    }
  }, [open, books, targetBookId]);

  if (!open) return null;

  const toggleIdx = (idx: number) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const chosen = recommendations.filter((_, i) => selectedSet.has(i));

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">📖 AI 提炼世界书词条（ST WorldInfo Recommender）</div>
            <div className="text-[9.5px] text-slate-500">
              从与 {charName} 的近期剧情中自动抽取新人物、地点、道具与约定，勾选后一键写入世界书
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭世界书提炼器" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-[10px]">
          <label className="flex items-center gap-1.5 font-bold text-slate-600">
            <span>写入目标：</span>
            <select
              value={targetBookId}
              onChange={(e) => setTargetBookId(e.target.value)}
              className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-800"
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>{b.name}（{b.entries.length}条）</option>
              ))}
              <option value="__new__">＋ 新建专属设定集（{charName} · 剧情沉淀）</option>
            </select>
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={() => { void onGenerate(); }}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            {loading ? '提炼中…' : recommendations.length > 0 ? '重新提炼' : '✨ 从近期剧情提炼'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5" data-allow-scroll="true">
          {recommendations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/30 p-6 text-center text-[10.5px] text-slate-500">
              点击右上角「✨ 从近期剧情提炼」，AI 将自动归纳近期新出现的设定词条并生成触发关键词。
            </div>
          ) : (
            recommendations.map((rec, idx) => {
              const checked = selectedSet.has(idx);
              return (
                <label
                  key={`${rec.name}_${idx}`}
                  className={`block cursor-pointer rounded-2xl border p-3 transition ${
                    checked ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-white opacity-60'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleIdx(idx)}
                      className="mt-0.5 accent-indigo-600"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-black text-slate-800">{rec.name}</span>
                        {rec.keywords.map((kw) => (
                          <span key={kw} className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-700">
                            {kw}
                          </span>
                        ))}
                      </div>
                      <p className="text-[10px] leading-relaxed text-slate-600">{rec.content}</p>
                    </div>
                  </div>
                </label>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <span className="text-[10px] font-bold text-slate-500">已勾选 {chosen.length} / {recommendations.length} 条</span>
          <button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => onCommit(targetBookId === '__new__' ? null : targetBookId, chosen)}
            className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm disabled:opacity-40"
          >
            一键写入世界书 ({chosen.length})
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 21. ST `QuickPersona` + `Persona Management Extended` 快捷切人设 & 临时身份补丁
// ============================================================

export interface TavernQuickPersonaModalProps {
  open: boolean;
  charName: string;
  presets: TavernPlayerPreset[];
  boundPresetId?: string;
  overlay: TavernPersonaOverlayState;
  onSelectBoundPreset: (presetId: string | undefined) => void;
  onChangeOverlay: (next: TavernPersonaOverlayState) => void;
  onClose: () => void;
}

export const TavernQuickPersonaModal: React.FC<TavernQuickPersonaModalProps> = ({
  open,
  charName,
  presets,
  boundPresetId,
  overlay,
  onSelectBoundPreset,
  onChangeOverlay,
  onClose,
}) => {
  const [draft, setDraft] = useState<TavernPersonaOverlayState>(overlay);
  const [searchQuery, setSearchQuery] = useState('');
  const [noteCursor, setNoteCursor] = useState(0);
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(overlay);
      setSearchQuery('');
    }
  }, [open, overlay]);

  if (!open) return null;

  const commitOverlay = (next: TavernPersonaOverlayState) => {
    setDraft(next);
    onChangeOverlay(next);
  };
  const normalizedQ = searchQuery.trim().toLowerCase();
  const filteredPresets = normalizedQ
    ? presets.filter((p) => (
        p.name.toLowerCase().includes(normalizedQ)
        || p.description.toLowerCase().includes(normalizedQ)
        || p.prompt.toLowerCase().includes(normalizedQ)
      ))
    : presets;
  const overlayTokens = estimateTavernTokenCount(draft.note || '');

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🎭 快捷切换人设 & 临时场景身份补丁</div>
            <div className="text-[9.5px] text-slate-500">
              对话内无缝切换绑定人设，或为「{charName}」叠加不污染主档的临时伪装/状态设定
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭快捷人设面板" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4" data-allow-scroll="true">
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-black text-slate-700">1. 对话专属人设锁定（ST QuickPersona）</span>
              {boundPresetId && (
                <button
                  type="button"
                  onClick={() => onSelectBoundPreset(undefined)}
                  className="text-[9.5px] font-bold text-pink-600 hover:underline"
                >
                  恢复跟随全局人设
                </button>
              )}
            </div>
            {presets.length > 3 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`筛选人设（共 ${presets.length} 套）…`}
                  aria-label="筛选人设"
                  className="w-full rounded-xl border border-pink-100 bg-pink-50/35 py-1.5 pl-8 pr-3 text-[11px] text-slate-700 outline-none placeholder:text-slate-400 focus:border-pink-400"
                />
              </div>
            )}
            {presets.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-3 text-[10px] text-slate-500">
                暂无保存的玩家人设，可在「角色/人设」页创建多套人设后回来一键切换。
              </p>
            ) : filteredPresets.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-3 text-[10px] text-slate-500">
                没有匹配「{searchQuery.trim()}」的人设。
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {filteredPresets.map((preset) => {
                  const active = boundPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectBoundPreset(active ? undefined : preset.id)}
                      className={`rounded-2xl border p-2.5 text-left transition ${
                        active
                          ? 'border-pink-400 bg-pink-50/80 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-pink-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[10.5px] font-black text-slate-800">{preset.name}</span>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[8px] font-bold text-slate-500">
                            ~{estimateTavernTokenCount(preset.prompt)} tok
                          </span>
                          <span className={`rounded px-1.5 py-0.5 text-[8.5px] font-black ${active ? 'bg-pink-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                            {active ? '已锁定' : '切换'}
                          </span>
                        </div>
                      </div>
                      {(preset.description || preset.prompt) && (
                        <p className="mt-1 line-clamp-2 text-[9px] text-slate-500">{preset.description || preset.prompt}</p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-black text-amber-900">2. 临时场景身份补丁（Persona Extended · ~{overlayTokens} tok）</span>
              <label className="inline-flex items-center gap-1.5 text-[10px] font-black text-amber-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => commitOverlay({ ...draft, enabled: e.target.checked })}
                  className="accent-amber-600"
                />
                <span>本剧情生效</span>
              </label>
            </div>
            <input
              type="text"
              value={draft.tempAlias || ''}
              maxLength={40}
              onChange={(e) => commitOverlay({ ...draft, tempAlias: e.target.value, enabled: true })}
              placeholder="临时化名/称呼（可选，留空沿用原人设名）"
              className="w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-amber-400"
            />
            <textarea
              ref={noteTextareaRef}
              rows={3}
              value={draft.note}
              maxLength={MAX_PERSONA_OVERLAY_LENGTH}
              onChange={(e) => {
                commitOverlay({ ...draft, note: e.target.value, enabled: Boolean(e.target.value.trim() || draft.tempAlias?.trim()) });
                setNoteCursor(e.target.selectionStart ?? e.target.value.length);
              }}
              onClick={(e) => setNoteCursor(e.currentTarget.selectionStart ?? draft.note.length)}
              onKeyUp={(e) => setNoteCursor(e.currentTarget.selectionStart ?? draft.note.length)}
              placeholder="例如：本幕中你伪装成夜间药剂师潜入钟楼，左手缠着绷带……（不修改主档人设，支持输入 {{ 宏补全）"
              className="w-full resize-y rounded-xl border border-amber-200 bg-white p-2.5 text-[11px] leading-relaxed text-slate-800 outline-none focus:border-amber-400"
            />
            <TavernMacroAutocompletePopover
              value={draft.note}
              cursorPos={noteCursor}
              onSelect={(nextText, nextCursor) => {
                const clipped = nextText.slice(0, MAX_PERSONA_OVERLAY_LENGTH);
                commitOverlay({ ...draft, note: clipped, enabled: Boolean(clipped.trim() || draft.tempAlias?.trim()) });
                setNoteCursor(nextCursor);
                requestAnimationFrame(() => {
                  noteTextareaRef.current?.focus();
                  noteTextareaRef.current?.setSelectionRange(nextCursor, nextCursor);
                });
              }}
            />
            <div className="flex flex-wrap gap-1.5">
              {BUILT_IN_PERSONA_OVERLAY_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    const merged = [draft.note.trim(), chip.text].filter(Boolean).join('\n').slice(0, MAX_PERSONA_OVERLAY_LENGTH);
                    commitOverlay({ ...draft, note: merged, enabled: true });
                  }}
                  className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-[9px] font-bold text-amber-800 hover:bg-amber-100"
                >
                  + {chip.label}
                </button>
              ))}
              {(draft.note || draft.tempAlias) && (
                <button
                  type="button"
                  onClick={() => commitOverlay({ enabled: false, tempAlias: '', note: '' })}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
                >
                  清空补丁
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

export interface TavernChatTransferModalProps {
  open: boolean;
  onClose: () => void;
  sourceCard: TavernCharacterCard;
  allCards: TavernCharacterCard[];
  messages: TavernChatTransferInputMessage[];
  memorySummary?: string;
  variables?: TavernVariableMap;
  onConfirmTransfer: (payload: {
    targetCard: TavernCharacterCard;
    messages: TavernStoredMessage[];
    memorySummary?: string;
    variables?: TavernVariableMap;
    rewrittenMessages: number;
  }) => Promise<string | null>;
}

export const TavernChatTransferModal: React.FC<TavernChatTransferModalProps> = ({
  open,
  onClose,
  sourceCard,
  allCards,
  messages,
  memorySummary,
  variables,
  onConfirmTransfer,
}) => {
  const targetOptions = useMemo(
    () => allCards.filter((c) => c.id !== sourceCard.id),
    [allCards, sourceCard.id],
  );
  const [targetCardId, setTargetCardId] = useState<string>(() => targetOptions[0]?.id || '');
  const [startFloor, setStartFloor] = useState(1);
  const [endFloor, setEndFloor] = useState(Math.max(1, messages.length));
  const [rewriteCharName, setRewriteCharName] = useState(true);
  const [preserveMemory, setPreserveMemory] = useState(true);
  const [preserveVariables, setPreserveVariables] = useState(true);
  const [busy, setBusy] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const busyRef = React.useRef(false);
  const targetCard = targetOptions.find((c) => c.id === targetCardId) || null;
  const firstTargetId = targetOptions[0]?.id || '';
  const targetExists = Boolean(targetCard);
  const closeTransfer = () => { if (!busyRef.current) onClose(); };
  useOverlayBack(closeTransfer, open);

  // Parent rerenders create a fresh card array. Only adjust a vanished target, not the floor selection.
  useEffect(() => {
    if (open && !targetExists) setTargetCardId(firstTargetId);
  }, [open, targetExists, firstTargetId]);

  if (!open) return null;

  const preview = targetCard
    ? buildTransferredChatPayload({
        sourceCard,
        targetCard,
        messages,
        memorySummary,
        variables,
        options: { startFloor, endFloor, rewriteCharName, preserveMemory, preserveVariables },
      })
    : null;

  const content = (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
      onClick={closeTransfer}
    >
      <div
        className="flex max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50 via-white to-indigo-50 px-4 py-3">
          <div>
            <h4 className="text-xs font-black text-slate-800">🔁 跨角色无损转档 / 换人续演（Chat Transfer）</h4>
            <p className="text-[9.5px] text-slate-500">将当前剧情复制到另一张角色卡（原角色对话保持不动）</p>
          </div>
          <button type="button" onClick={closeTransfer} aria-label="关闭跨角色转档" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {transferError && <p role="alert" className="rounded-xl bg-red-50 p-2 text-red-800">{transferError}</p>}
          {targetOptions.length === 0 ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
              当前角色库只有 1 张角色卡，请先导入或创建另一张角色卡后再使用跨角色转档。
            </p>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">目标接收角色卡</span>
                <select
                  value={targetCardId}
                  onChange={(e) => setTargetCardId(e.target.value)}
                  className="w-full rounded-xl border border-pink-200 bg-white px-2.5 py-2 text-xs text-slate-800"
                >
                  {targetOptions.map((c) => (
                    <option key={c.id} value={c.id}>{c.nickname || c.name}（{c.tag || '角色'}）</option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600">起始楼层 (1..{Math.max(1, messages.length)})</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, messages.length)}
                    value={startFloor}
                    onChange={(e) => {
                      const nextStart = Math.max(1, Math.min(messages.length, Number(e.target.value) || 1));
                      setStartFloor(nextStart);
                      setEndFloor((prev) => Math.max(prev, nextStart));
                    }}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600">结束楼层</span>
                  <input
                    type="number"
                    min={startFloor}
                    max={Math.max(1, messages.length)}
                    value={endFloor}
                    onChange={(e) => setEndFloor(Math.max(startFloor, Math.min(messages.length, Number(e.target.value) || messages.length)))}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-[11px]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={rewriteCharName} onChange={(e) => setRewriteCharName(e.target.checked)} className="rounded accent-pink-500" />
                  <span>自动把正文中的「{sourceCard.nickname || sourceCard.name}」改写为「{targetCard?.nickname || targetCard?.name}」</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={preserveMemory} onChange={(e) => setPreserveMemory(e.target.checked)} className="rounded accent-pink-500" />
                  <span>连带迁移长期记忆摘要</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={preserveVariables} onChange={(e) => setPreserveVariables(e.target.checked)} className="rounded accent-pink-500" />
                  <span>连带迁移会话变量</span>
                </label>
              </div>

              {preview && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-[10.5px] text-indigo-800">
                  预计转档 <strong>{preview.stats.messageCount}</strong> 楼（约 {preview.stats.totalChars} 字），
                  自动改写角色名 <strong>{preview.stats.rewrittenMessages}</strong> 条；转入目标角色的新分支，原有对话完整保存为存档。
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-pink-100 bg-slate-50/70 px-4 py-2.5">
          <button type="button" onClick={closeTransfer} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
            取消
          </button>
          <button
            type="button"
            disabled={busy || !targetCard || !preview || preview.messages.length === 0}
            onClick={async () => {
              if (!targetCard || !preview?.messages.length || busyRef.current) return;
              busyRef.current = true;
              setBusy(true);
              setTransferError(null);
              try {
                const error = await onConfirmTransfer({
                  targetCard,
                  messages: preview.messages,
                  memorySummary: preview.memorySummary,
                  variables: preview.variables,
                  rewrittenMessages: preview.stats.rewrittenMessages,
                });
                if (error) setTransferError(error);
                else onClose();
              } catch {
                setTransferError('转档失败，请稍后重试');
              } finally {
                busyRef.current = false;
                setBusy(false);
              }
            }}
            className="rounded-xl bg-gradient-to-r from-pink-500 to-indigo-600 px-3.5 py-1.5 text-[11px] font-black text-white shadow-sm disabled:opacity-45"
          >
            {busy ? '正在转档…' : '确认无损转档'}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
