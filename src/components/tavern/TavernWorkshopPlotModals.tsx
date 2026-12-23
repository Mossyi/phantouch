// Wave 65 (Split 20.2b): PlotOracle/ClueBoard/ArcBeats/Factions/InWorldMessages/ContractsLedger modals extracted from TavernWorkshopModals.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { isNonComposingEnter } from '../../utils/ime';
import { BarChart3, Check, Clock, Copy, Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { buildDirectorCueFromOracleEntry, ORACLE_GENRE_OPTIONS, ORACLE_ODDS_OPTIONS, rollFateOracle, rollSparkTwist, VERDICT_LABELS, type OracleGenreKey, type OracleHistoryEntry, type OracleOddsLevel, type TavernPlotOracleState } from '../../core/tavern/tavernPlotOracle';
import { addClueBoardItem, CLUE_STATUS_META, updateClueStatus, type ClueStatus, type TavernClueBoardState } from '../../core/tavern/tavernClueBoard';
import { advanceToNextArcBeat, applyArcTemplate, BUILT_IN_ARC_TEMPLATES, type TavernArcBeatsState } from '../../core/tavern/tavernArcBeats';
import { adjustFactionReputation, applyFactionStarterPack, deriveFactionStandingTier, FACTION_STARTER_PACKS, type TavernFactionsState } from '../../core/tavern/tavernFactions';
import { deliverInWorldMessage, INWORLD_CHANNEL_META, toggleInWorldMessageRead, type InWorldMessageChannel, type TavernInWorldMessagesState } from '../../core/tavern/tavernInWorldMessages';
import { addOathEntry, OATH_KIND_META, OATH_STATUS_META, setOathStatus, type OathKind, type OathStatus, type TavernContractsLedgerState } from '../../core/tavern/tavernContractsLedger';


// ============================================================
// 35. ST Swipe A/B Side-by-Side Comparator Modal (Wave 21)
// ============================================================

// ============================================================
// 36. ST Mythic GME Fate Oracle & Plot Twist Deck Modal (Wave 21)
// ============================================================

export interface TavernPlotOracleModalProps {
  open: boolean;
  state: TavernPlotOracleState;
  onChange: (next: TavernPlotOracleState) => void;
  onApplyDirectorCue: (cueText: string) => void;
  onClose: () => void;
}

export const TavernPlotOracleModal: React.FC<TavernPlotOracleModalProps> = ({
  open,
  state,
  onChange,
  onApplyDirectorCue,
  onClose,
}) => {
  const [question, setQuestion] = useState('');
  const [odds, setOdds] = useState<OracleOddsLevel>('fifty_fifty');

  if (!open) return null;

  const handleAskFate = () => {
    const entry = rollFateOracle(question || '事情会朝着预想方向发展吗？', odds, state.chaosFactor, state.genre);
    onChange({ ...state, history: [entry, ...state.history].slice(0, 40) });
    setQuestion('');
  };

  const handleRollSpark = (genre: OracleGenreKey) => {
    const entry = rollSparkTwist(genre, state.chaosFactor);
    onChange({ ...state, genre, history: [entry, ...state.history].slice(0, 40) });
  };

  const content = (
    <div
      className="fixed inset-0 z-[103] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-purple-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-purple-100 bg-gradient-to-r from-purple-50 to-fuchsia-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🔮 Mythic 命运神谕与反转灵感卡组</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">零 Token 跑团神谕：是非判定、对子突发事件与 4 题材灵感火花</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭命运神谕" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-purple-200/80 bg-purple-50/50 p-3 space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-black text-purple-900">🌀 混乱度 Chaos Factor：{state.chaosFactor} / 9</span>
              <span className="text-[9px] text-purple-700">越高越易「是」且更易触发突发反转</span>
            </div>
            <input
              type="range"
              min={1}
              max={9}
              value={state.chaosFactor}
              onChange={(e) => onChange({ ...state, chaosFactor: Number(e.target.value) || 5 })}
              className="w-full accent-purple-600"
            />
            <div className="flex flex-wrap gap-1">
              {ORACLE_ODDS_OPTIONS.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setOdds(o.key)}
                  className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                    odds === o.key ? 'bg-purple-600 text-white' : 'border border-purple-200 bg-white text-purple-800 hover:bg-purple-100'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 pt-0.5">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value.slice(0, 80))}
                onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAskFate(); }}
                placeholder="输入是非问句（如：门外的人是敌是友？/ 她发现了破绽吗？）"
                className="min-w-0 flex-1 rounded-xl border border-purple-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-purple-400"
              />
              <button
                type="button"
                onClick={handleAskFate}
                className="shrink-0 rounded-xl bg-purple-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-purple-700"
              >
                🔮 占卜
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">🎴 一键抽取「动作 × 主题」剧情反转火花</div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {ORACLE_GENRE_OPTIONS.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => handleRollSpark(g.key)}
                  className={`rounded-xl border px-2 py-1.5 text-[10px] font-black transition ${
                    state.genre === g.key
                      ? 'border-fuchsia-400 bg-fuchsia-50 text-fuchsia-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-purple-50'
                  }`}
                >
                  {g.emoji} {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-700">📜 神谕记录（{state.history.length}）</span>
              {state.history.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...state, history: [] })}
                  className="text-[9px] font-bold text-slate-400 hover:text-rose-600"
                >
                  清空记录
                </button>
              )}
            </div>
            {state.history.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-purple-200 bg-purple-50/30 p-5 text-center text-[10px] text-slate-500">
                提问或点击上方题材抽取火花，结果可一键写入下一轮导演指令！
              </div>
            ) : (
              state.history.map((item: OracleHistoryEntry) => (
                <div key={item.id} className="rounded-2xl border border-slate-200/90 bg-white p-2.5 space-y-1.5 shadow-xs">
                  <div className="text-[10.5px] font-bold leading-relaxed text-slate-800">{item.summary}</div>
                  {item.verdict && (
                    <div className="text-[9px] font-bold text-purple-700">
                      裁定：{VERDICT_LABELS[item.verdict]}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyDirectorCue(buildDirectorCueFromOracleEntry(item));
                        onClose();
                      }}
                      className="rounded-xl bg-amber-500 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-amber-600"
                    >
                      🎬 注入下一轮导演指令
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 39. ST Mystery Clue Board & Epistemic Ledger Modal (Wave 22)
// ============================================================

export interface TavernClueBoardModalProps {
  open: boolean;
  charName: string;
  currentFloorCount: number;
  state: TavernClueBoardState;
  onChange: (next: TavernClueBoardState) => void;
  onClose: () => void;
}

export const TavernClueBoardModal: React.FC<TavernClueBoardModalProps> = ({
  open,
  charName,
  currentFloorCount,
  state,
  onChange,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [status, setStatus] = useState<ClueStatus>('secret_hidden_from_char');
  const [entityTag, setEntityTag] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    if (!title.trim()) return;
    onChange(addClueBoardItem(state, title, detail, status, entityTag, currentFloorCount > 0 ? currentFloorCount : undefined));
    setTitle('');
    setDetail('');
    setEntityTag('');
  };

  const content = (
    <div className="fixed inset-0 z-[106] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-rose-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-rose-100 bg-gradient-to-r from-rose-50 to-amber-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🕵️ 伏笔线索与信息差防读心白板 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">明确区分「待回收伏笔」与「{charName}尚不知情秘密」，防止 AI 全知穿帮</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-rose-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-rose-600" />
              启用约束
            </label>
            <button type="button" onClick={onClose} aria-label="关闭线索白板" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {(['secret_hidden_from_char', 'unresolved', 'resolved'] as ClueStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatus(st)}
                  className={`rounded-full border px-2.5 py-0.5 text-[9.5px] font-black transition ${
                    status === st ? 'border-rose-500 bg-rose-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-rose-50'
                  }`}
                >
                  {CLUE_STATUS_META[st].emoji} {CLUE_STATUS_META[st].label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, 60))}
                placeholder="线索/秘密标题（如：玩家的卧底身份 / 失踪怀表藏在书柜夹层）"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-rose-400"
              />
              <input
                type="text"
                value={entityTag}
                onChange={(e) => setEntityTag(e.target.value.slice(0, 20))}
                placeholder="关联人物"
                className="w-24 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] outline-none focus:border-rose-400"
              />
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={detail}
                onChange={(e) => setDetail(e.target.value.slice(0, 200))}
                onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }}
                placeholder="补充细节或回收条件（如：除非角色亲眼看到暗号，否则绝不可提前怀疑）"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[9.5px] outline-none focus:border-rose-400"
              />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-rose-700">+ 钉上白板</button>
            </div>
          </div>

          <div className="space-y-2">
            {state.clues.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-rose-200 bg-rose-50/20 p-5 text-center text-[10px] text-slate-500">
                还没有记录线索或秘密——添加「角色未知密情」可强力阻止 AI 读心！
              </div>
            ) : (
              state.clues.map((c) => {
                const meta = CLUE_STATUS_META[c.status];
                return (
                  <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-full border px-2 py-0.5 text-[8.5px] font-black ${meta.badgeClass}`}>{meta.emoji} {meta.label}</span>
                          <span className="text-[10.5px] font-black text-slate-800">{c.title}</span>
                          {c.entityTag && <span className="text-[9px] font-bold text-indigo-600">@{c.entityTag}</span>}
                          {c.floorRef && <span className="text-[9px] text-slate-400">#{c.floorRef}楼</span>}
                        </div>
                        {c.detail && <p className="mt-1 text-[9.5px] leading-relaxed text-slate-600">{c.detail}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => onChange({ ...state, clues: state.clues.filter((x) => x.id !== c.id) })}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="删除线索"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(['secret_hidden_from_char', 'unresolved', 'resolved'] as ClueStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onChange(updateClueStatus(state, c.id, st))}
                          className={`rounded-lg px-2 py-0.5 text-[8.5px] font-bold ${c.status === st ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                        >
                          设为{CLUE_STATUS_META[st].label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 42. ST Scene Pacing & Story Arc Beat Sheet Modal (Wave 22)
// ============================================================

export interface TavernArcBeatsModalProps {
  open: boolean;
  charName: string;
  state: TavernArcBeatsState;
  onChange: (next: TavernArcBeatsState) => void;
  onClose: () => void;
}

export const TavernArcBeatsModal: React.FC<TavernArcBeatsModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newGuidance, setNewGuidance] = useState('');

  if (!open) return null;

  const handleAddBeat = () => {
    if (!newTitle.trim()) return;
    onChange({
      ...state,
      enabled: true,
      beats: [
        ...state.beats,
        { id: `beat_${Date.now()}`, title: newTitle.trim().slice(0, 30), guidance: newGuidance.trim().slice(0, 140) || '推进本节拍核心冲突与情绪转折。', completed: false },
      ],
    });
    setNewTitle('');
    setNewGuidance('');
  };

  const content = (
    <div className="fixed inset-0 z-[109] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-emerald-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-emerald-100 bg-gradient-to-r from-emerald-50 to-teal-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🎬 章节剧情节拍表导演（Arc Beat Sheet）· {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">仅按 @D{state.injectDepth} 注入当前激活节拍，精准控场防 AI 跳步直奔结局</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-emerald-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-emerald-600" />
              启用导演
            </label>
            <button type="button" onClick={onClose} aria-label="关闭节拍表" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {BUILT_IN_ARC_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onChange(applyArcTemplate(state, tpl.id))}
                className="rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[9.5px] font-black text-emerald-900 hover:bg-emerald-100"
              >
                载入 {tpl.label}
              </button>
            ))}
          </div>

          {state.beats.length > 0 && (
            <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[10px]">
              <span className="font-black text-emerald-900">
                当前激活：第 {Math.min(state.currentBeatIndex + 1, state.beats.length)} / {state.beats.length} 节拍 ·【{state.beats[Math.min(state.currentBeatIndex, state.beats.length - 1)]?.title}】
              </span>
              <button
                type="button"
                onClick={() => onChange(advanceToNextArcBeat(state))}
                className="rounded-xl bg-emerald-600 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-emerald-700"
              >
                推进下一节拍 →
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            {state.beats.map((beat, idx) => {
              const isCurrent = idx === state.currentBeatIndex;
              return (
                <div
                  key={beat.id}
                  onClick={() => onChange({ ...state, currentBeatIndex: idx })}
                  className={`cursor-pointer rounded-2xl border p-2.5 transition ${
                    isCurrent
                      ? 'border-emerald-400 bg-emerald-50/80 shadow-xs'
                      : beat.completed
                        ? 'border-slate-200 bg-slate-50/80 opacity-75'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-800">
                      <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] ${isCurrent ? 'bg-emerald-600 text-white' : beat.completed ? 'bg-slate-400 text-white' : 'bg-slate-200 text-slate-700'}`}>
                        {beat.completed ? '✓' : idx + 1}
                      </span>
                      <span>{beat.title}</span>
                      {isCurrent && <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[8px] text-white">进行中</span>}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const nextBeats = state.beats.filter((b) => b.id !== beat.id);
                        const nextIndex = idx < state.currentBeatIndex
                          ? Math.max(0, state.currentBeatIndex - 1)
                          : Math.min(state.currentBeatIndex, Math.max(0, nextBeats.length - 1));
                        onChange({ ...state, beats: nextBeats, currentBeatIndex: nextIndex });
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 text-[9.5px] leading-relaxed text-slate-600">{beat.guidance}</p>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value.slice(0, 30))}
                placeholder="自定义追加节拍标题（如：雨夜摊牌）"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-emerald-400"
              />
              <button type="button" onClick={handleAddBeat} className="shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-emerald-700">+ 追加</button>
            </div>
            <input
              type="text"
              value={newGuidance}
              onChange={(e) => setNewGuidance(e.target.value.slice(0, 140))}
              onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAddBeat(); }}
              placeholder="本节拍导演重点描述（告诉 AI 这一阶段应着重展开什么）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-emerald-400"
            />
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 46. ST Faction Reputation & World Tension Modal (Wave 23)
// ============================================================

export interface TavernFactionsModalProps {
  open: boolean;
  state: TavernFactionsState;
  onChange: (next: TavernFactionsState) => void;
  onClose: () => void;
}

export const TavernFactionsModal: React.FC<TavernFactionsModalProps> = ({
  open,
  state,
  onChange,
  onClose,
}) => {
  const [facName, setFacName] = useState('');
  const [facNote, setFacNote] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    if (!facName.trim()) return;
    onChange({
      ...state,
      enabled: true,
      factions: [...state.factions, { id: `fac_${Date.now()}`, name: facName.trim().slice(0, 28), reputation: 0, stanceNote: facNote.trim().slice(0, 80) || undefined }],
    });
    setFacName('');
    setFacNote('');
  };

  const content = (
    <div className="fixed inset-0 z-[113] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-amber-100 bg-gradient-to-r from-amber-50 to-yellow-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🏛️ 世界势力声望与全局紧张度</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">管理阵营声望（-100~+100）与局势警戒度，按 @D{state.injectDepth} 注入世界格局</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-amber-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-amber-600" />
              启用注入
            </label>
            <button type="button" onClick={onClose} aria-label="关闭势力声望" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {FACTION_STARTER_PACKS.map((p) => (
              <button key={p.id} type="button" onClick={() => onChange(applyFactionStarterPack(state, p.id))} className="rounded-full border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-[9.5px] font-black text-amber-900 hover:bg-amber-100">
                载入 {p.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-black text-amber-950">
              <span>🔥 {state.tensionLabel || '局势紧张度'}</span>
              <span>{state.worldTension} / 100</span>
            </div>
            <input type="range" min={0} max={100} value={state.worldTension} onChange={(e) => onChange({ ...state, enabled: true, worldTension: Number(e.target.value) || 0 })} className="w-full accent-amber-600" />
          </div>

          <div className="space-y-2">
            {state.factions.map((fac) => {
              const tier = deriveFactionStandingTier(fac.reputation);
              return (
                <div key={fac.id} className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5 text-[10px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-slate-800">{fac.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[8.5px] font-black ${tier.colorClass}`}>{tier.label} ({fac.reputation > 0 ? `+${fac.reputation}` : fac.reputation})</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => onChange(adjustFactionReputation(state, fac.id, -10).next)} className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-[9px] font-black text-rose-600 hover:bg-rose-50">-10</button>
                      <button type="button" onClick={() => onChange(adjustFactionReputation(state, fac.id, 10).next)} className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-[9px] font-black text-emerald-700 hover:bg-emerald-50">+10</button>
                      <button type="button" onClick={() => onChange({ ...state, factions: state.factions.filter((x) => x.id !== fac.id) })} className="rounded-lg p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  {fac.stanceNote && <p className="text-[9px] text-slate-500">{fac.stanceNote}</p>}
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex gap-1.5">
              <input type="text" value={facName} onChange={(e) => setFacName(e.target.value.slice(0, 28))} placeholder="新增势力/组织名" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-amber-400" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-amber-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-amber-700">+ 添加</button>
            </div>
            <input type="text" value={facNote} onChange={(e) => setFacNote(e.target.value.slice(0, 80))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }} placeholder="势力立场/特征说明（可选）" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-amber-400" />
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 48. ST In-Universe Phone / Letters Inbox Modal (Wave 24)
// ============================================================

export interface TavernInWorldMessagesModalProps {
  open: boolean;
  charName: string;
  state: TavernInWorldMessagesState;
  onChange: (next: TavernInWorldMessagesState) => void;
  onClose: () => void;
}

export const TavernInWorldMessagesModal: React.FC<TavernInWorldMessagesModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [sender, setSender] = useState('');
  const [channel, setChannel] = useState<InWorldMessageChannel>('sms');
  const [body, setBody] = useState('');

  if (!open) return null;

  const handleDeliver = () => {
    if (!body.trim()) return;
    onChange(deliverInWorldMessage(state, sender || charName, body, channel));
    setSender('');
    setBody('');
  };

  const content = (
    <div className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-blue-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-blue-100 bg-gradient-to-r from-blue-50 to-sky-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">📡 世界内通讯收件箱（短信 / 密信 / 快讯）</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">投递外部来讯并按 @D{state.injectDepth} 注入剧情，触发角色即时反应</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-blue-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-blue-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-blue-600" />
              启用联动
            </label>
            <button type="button" onClick={onClose} aria-label="关闭收件箱" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3 space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(INWORLD_CHANNEL_META) as InWorldMessageChannel[]).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`rounded-full border px-2.5 py-0.5 text-[9px] font-black transition ${channel === ch ? 'border-blue-500 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-blue-50'}`}
                >
                  {INWORLD_CHANNEL_META[ch].emoji} {INWORLD_CHANNEL_META[ch].label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 text-[10px]">
              <input type="text" value={sender} onChange={(e) => setSender(e.target.value.slice(0, 28))} placeholder={`发件人（默认 ${charName} 或神秘人）`} className="w-40 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-blue-400" />
              <input type="text" value={body} onChange={(e) => setBody(e.target.value.slice(0, 300))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleDeliver(); }} placeholder="输入短信/密信/新闻快讯内容…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-blue-400" />
              <button type="button" onClick={handleDeliver} className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 font-black text-white hover:bg-blue-700">投递</button>
            </div>
          </div>

          <div className="space-y-2">
            {state.messages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/20 p-5 text-center text-[10px] text-slate-500">
                暂无世界内来讯，投递一条匿名短信或突发快讯打破剧情平静吧
              </div>
            ) : (
              state.messages.map((m) => {
                const ch = INWORLD_CHANNEL_META[m.channel] || INWORLD_CHANNEL_META.sms;
                return (
                  <div key={m.id} className={`rounded-2xl border p-2.5 text-[10px] ${m.unread ? 'border-blue-300 bg-blue-50/60' : 'border-slate-200 bg-white opacity-80'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-black text-slate-800">
                        <span>{ch.emoji} {m.sender}</span>
                        {m.unread && <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[8px] text-white">未读</span>}
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => onChange(toggleInWorldMessageRead(state, m.id))} className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[8.5px] font-bold text-slate-600 hover:bg-slate-50">
                          {m.unread ? '标为已读' : '标为未读'}
                        </button>
                        <button type="button" onClick={() => onChange({ ...state, messages: state.messages.filter((x) => x.id !== m.id) })} className="rounded-lg p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-700">{m.body}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 49. ST Oaths, Promises & Deals Ledger Modal (Wave 24)
// ============================================================

export interface TavernContractsLedgerModalProps {
  open: boolean;
  charName: string;
  state: TavernContractsLedgerState;
  onChange: (next: TavernContractsLedgerState) => void;
  onClose: () => void;
}

export const TavernContractsLedgerModal: React.FC<TavernContractsLedgerModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [kind, setKind] = useState<OathKind>('promise');
  const [parties, setParties] = useState(`${charName} × 玩家`);
  const [terms, setTerms] = useState('');
  const [penalty, setPenalty] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    if (!terms.trim()) return;
    onChange(addOathEntry(state, terms, parties, kind, penalty));
    setTerms('');
    setPenalty('');
  };

  const content = (
    <div className="fixed inset-0 z-[116] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-indigo-100 bg-gradient-to-r from-indigo-50 to-purple-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🤝 契约与誓约账本（Oaths & Promises）</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D{state.injectDepth} 注入生效约定与违约余波，跨百轮绝不失信健忘</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-indigo-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-indigo-600" />
              启用约束
            </label>
            <button type="button" onClick={onClose} aria-label="关闭誓约账本" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(OATH_KIND_META) as OathKind[]).map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} className={`rounded-full border px-2.5 py-0.5 text-[9px] font-black ${kind === k ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>
                  {OATH_KIND_META[k].emoji} {OATH_KIND_META[k].label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 text-[10px]">
              <input type="text" value={parties} onChange={(e) => setParties(e.target.value.slice(0, 40))} placeholder="缔约双方" className="w-32 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none" />
              <input type="text" value={terms} onChange={(e) => setTerms(e.target.value.slice(0, 180))} placeholder="约定/交易核心条款…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-indigo-400" />
            </div>
            <div className="flex gap-1.5 text-[10px]">
              <input type="text" value={penalty} onChange={(e) => setPenalty(e.target.value.slice(0, 100))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }} placeholder="可选违约后果/代价（如：彻底决裂 / 丧失信任）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1 font-black text-white hover:bg-indigo-700">+ 立誓</button>
            </div>
          </div>

          <div className="space-y-2">
            {state.oaths.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/20 p-5 text-center text-[10px] text-slate-500">
                暂无记录的誓约或交易条款
              </div>
            ) : (
              state.oaths.map((o) => {
                const kMeta = OATH_KIND_META[o.kind] || OATH_KIND_META.promise;
                const sMeta = OATH_STATUS_META[o.status];
                return (
                  <div key={o.id} className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5 text-[10px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-full px-2 py-0.5 text-[8.5px] font-black ${sMeta.badgeClass}`}>{sMeta.label}</span>
                          <span className="font-black text-slate-800">{kMeta.emoji} {o.parties}</span>
                        </div>
                        <p className="mt-1 font-bold text-slate-700">{o.terms}</p>
                        {o.penalty && <p className="text-[9px] text-rose-600">违约代价：{o.penalty}</p>}
                      </div>
                      <button type="button" onClick={() => onChange({ ...state, oaths: state.oaths.filter((x) => x.id !== o.id) })} className="rounded-lg p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                    <div className="flex gap-1">
                      {(['active', 'fulfilled', 'broken'] as OathStatus[]).map((st) => (
                        <button key={st} type="button" onClick={() => onChange(setOathStatus(state, o.id, st))} className={`rounded-lg px-2 py-0.5 text-[8.5px] font-bold ${o.status === st ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                          {OATH_STATUS_META[st].label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
