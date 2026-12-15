import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { isNonComposingEnter } from '../../utils/ime';
import { BarChart3, Check, Clock, Copy, Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import type { TavernSwipeMeta } from '../../core/tavern/tavernTypes';
import { addWorldClockScheduledEvent, advanceWorldClock, computeWorldClockSnapshot, jumpWorldClockToNextMorning, type TavernWorldClockState, type WorldClockCalendarMode } from '../../core/tavern/tavernWorldClock';
import { compareTavernSwipes } from '../../core/tavern/tavernSwipeCompare';
import { buildDirectorCueFromOracleEntry, ORACLE_GENRE_OPTIONS, ORACLE_ODDS_OPTIONS, rollFateOracle, rollSparkTwist, VERDICT_LABELS, type OracleGenreKey, type OracleHistoryEntry, type OracleOddsLevel, type TavernPlotOracleState } from '../../core/tavern/tavernPlotOracle';
import { computeTavernWritingAnalytics, formatWritingAnalyticsMarkdown, type TavernAnalyticsMessageInput } from '../../core/tavern/tavernWritingAnalytics';
import { adjustInventoryCurrency, applyInventoryStarterKit, INVENTORY_CATEGORY_LABELS, INVENTORY_STARTER_KITS, toggleInventoryEquipped, upsertInventoryItem, type InventoryCategory, type TavernInventoryState } from '../../core/tavern/tavernInventory';
import { addClueBoardItem, CLUE_STATUS_META, updateClueStatus, type ClueStatus, type TavernClueBoardState } from '../../core/tavern/tavernClueBoard';
import { addCustomWordBan, auditTextAgainstWordBan, BUILT_IN_WORD_BAN_PACKS, collectActiveBannedPhrases, removeCustomWordBan, type TavernWordBanState } from '../../core/tavern/tavernWordBan';
import { NARRATIVE_LENGTH_OPTIONS, NARRATIVE_POV_OPTIONS, NARRATIVE_TONE_OPTIONS, type TavernNarrativeStyleState } from '../../core/tavern/tavernNarrativeStyle';
import { advanceToNextArcBeat, applyArcTemplate, BUILT_IN_ARC_TEMPLATES, type TavernArcBeatsState } from '../../core/tavern/tavernArcBeats';
import { addMapLocationNode, applyLocationMapPreset, BUILT_IN_LOCATION_MAPS, travelToLocationById, type TavernLocationMapState } from '../../core/tavern/tavernLocationMap';
import { seedWardrobeStarters, upsertOutfitPreset, WARDROBE_CONDITION_CHIPS, type TavernWardrobeState } from '../../core/tavern/tavernWardrobe';
import { applySpeechStyleStarter, SPEECH_STYLE_STARTERS, type TavernSpeechStyleState } from '../../core/tavern/tavernSpeechStyle';
import { adjustFactionReputation, applyFactionStarterPack, deriveFactionStandingTier, FACTION_STARTER_PACKS, type TavernFactionsState } from '../../core/tavern/tavernFactions';
import { addStatusEffectItem, BUILT_IN_STATUS_EFFECT_CHIPS, type StatusEffectCategory, type TavernStatusEffectsState } from '../../core/tavern/tavernStatusEffects';
import { deliverInWorldMessage, INWORLD_CHANNEL_META, toggleInWorldMessageRead, type InWorldMessageChannel, type TavernInWorldMessagesState } from '../../core/tavern/tavernInWorldMessages';
import { addOathEntry, OATH_KIND_META, OATH_STATUS_META, setOathStatus, type OathKind, type OathStatus, type TavernContractsLedgerState } from '../../core/tavern/tavernContractsLedger';
import { applyPsychArchetype, PSYCH_ARCHETYPE_STARTERS, type TavernPsychProfileState } from '../../core/tavern/tavernPsychProfile';
import { addStoryMilestone, type TavernMilestonesState } from '../../core/tavern/tavernMilestones';
import { OUTPUT_BLUEPRINT_PRESETS, type OutputBlueprintPresetId, type TavernOutputBlueprintState } from '../../core/tavern/tavernOutputBlueprint';

// ============================================================
// 34. ST World Clock & Narrative Calendar Modal (Wave 21)
// ============================================================

export interface TavernWorldClockModalProps {
  open: boolean;
  charName: string;
  state: TavernWorldClockState;
  onChange: (next: TavernWorldClockState) => void;
  onClose: () => void;
}

export const TavernWorldClockModal: React.FC<TavernWorldClockModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventHours, setNewEventHours] = useState('2');
  const [newEventNote, setNewEventNote] = useState('');

  if (!open) return null;
  const snap = computeWorldClockSnapshot(state);

  const handleAddEvent = () => {
    const title = newEventTitle.trim();
    const hrs = Number(newEventHours);
    if (!title || !Number.isFinite(hrs) || hrs <= 0) return;
    onChange(addWorldClockScheduledEvent({ ...state, enabled: true }, title, Math.round(hrs * 60), newEventNote));
    setNewEventTitle('');
    setNewEventNote('');
  };

  const content = (
    <div
      className="fixed inset-0 z-[101] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-sky-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-sky-100 bg-gradient-to-r from-sky-50 to-indigo-50 px-4 py-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <Clock className="h-4 w-4 text-sky-600" />
              <span>⏳ 世界时钟与日程倒计时 · {charName}</span>
            </h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">自动推导时段与到期事件，按 @D{state.injectDepth} 稳定注入时间轴</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-sky-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-sky-800">
              <input
                type="checkbox"
                checked={state.enabled}
                onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-sky-600"
              />
              启用注入
            </label>
            <button type="button" onClick={onClose} aria-label="关闭世界时钟" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50/90 to-indigo-50/60 p-3.5 text-center space-y-1.5">
            <div className="text-[10px] font-bold text-sky-700">{snap.dateLabel} · 第 {snap.dayNumber} 天</div>
            <div className="text-2xl font-black tracking-wider text-slate-900">
              {snap.timeLabel} <span className="ml-1 rounded-full bg-sky-600 px-2.5 py-0.5 align-middle text-[11px] font-black text-white">{snap.periodLabel}</span>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {[
                { label: '+15分', mins: 15 },
                { label: '+1小时', mins: 60 },
                { label: '+3小时', mins: 180 },
                { label: '-1小时', mins: -60 },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => onChange(advanceWorldClock({ ...state, enabled: true }, btn.mins))}
                  className="rounded-xl border border-sky-200 bg-white px-2.5 py-1 text-[10px] font-black text-sky-800 hover:bg-sky-100"
                >
                  {btn.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onChange(jumpWorldClockToNextMorning({ ...state, enabled: true }, 7))}
                className="rounded-xl bg-sky-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-sky-700"
              >
                🌅 次日清晨
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {([
              { key: 'gregorian', label: '📅 现代公历' },
              { key: 'fantasy', label: '✨ 奇幻纪元' },
              { key: 'day_counter', label: '🔢 天数计数' },
            ] as Array<{ key: WorldClockCalendarMode; label: string }>).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => onChange({ ...state, calendarMode: m.key })}
                className={`rounded-xl border px-2 py-1.5 text-[10px] font-black transition ${
                  state.calendarMode === m.key
                    ? 'border-sky-400 bg-sky-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-sky-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {state.calendarMode !== 'day_counter' && (
            <div className="grid grid-cols-4 gap-1.5 text-[10px]">
              {state.calendarMode === 'fantasy' && (
                <label className="space-y-0.5">
                  <span className="font-bold text-slate-500">纪元名</span>
                  <input
                    type="text"
                    value={state.eraName}
                    onChange={(e) => onChange({ ...state, eraName: e.target.value.slice(0, 16) })}
                    className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
                  />
                </label>
              )}
              <label className="space-y-0.5">
                <span className="font-bold text-slate-500">基准年</span>
                <input
                  type="number"
                  value={state.baseYear}
                  onChange={(e) => onChange({ ...state, baseYear: Number(e.target.value) || 2026 })}
                  className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="font-bold text-slate-500">基准月</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={state.baseMonth}
                  onChange={(e) => onChange({ ...state, baseMonth: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })}
                  className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="font-bold text-slate-500">基准日</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={state.baseDay}
                  onChange={(e) => onChange({ ...state, baseDay: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })}
                  className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-[10px]">
            <label className="space-y-0.5">
              <span className="font-bold text-slate-500">天气氛围</span>
              <input
                type="text"
                value={state.weather}
                onChange={(e) => onChange({ ...state, weather: e.target.value.slice(0, 24) })}
                placeholder="如：细雨微凉"
                className="w-full rounded-xl border border-slate-200 px-2 py-1 text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <label className="space-y-0.5">
              <span className="font-bold text-slate-500">季节</span>
              <input
                type="text"
                value={state.season}
                onChange={(e) => onChange({ ...state, season: e.target.value.slice(0, 12) })}
                placeholder="春/夏/秋/冬"
                className="w-full rounded-xl border border-slate-200 px-2 py-1 text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <label className="space-y-0.5">
              <span className="font-bold text-slate-500">每轮自动+分</span>
              <input
                type="number"
                min={0}
                max={240}
                value={state.autoTickMinutes}
                onChange={(e) => onChange({ ...state, autoTickMinutes: Math.max(0, Math.min(240, Number(e.target.value) || 0)) })}
                className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-black text-slate-800">⏰ 定时事件 / 剧情倒计时</span>
              <span className="text-[9px] font-bold text-slate-400">
                到期 {snap.dueEvents.length} · 待触发 {snap.upcomingEvents.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <input
                type="text"
                value={newEventTitle}
                onChange={(e) => setNewEventTitle(e.target.value.slice(0, 40))}
                placeholder="事件名（如：午夜舞会开始）"
                className="min-w-[140px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-sky-400"
              />
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={newEventHours}
                onChange={(e) => setNewEventHours(e.target.value)}
                className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold outline-none focus:border-sky-400"
                title="多少小时后触发"
              />
              <span className="self-center text-[9.5px] font-bold text-slate-500">小时后</span>
              <button
                type="button"
                onClick={handleAddEvent}
                className="rounded-xl bg-sky-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-sky-700"
              >
                + 添加
              </button>
            </div>
            <input
              type="text"
              value={newEventNote}
              onChange={(e) => setNewEventNote(e.target.value.slice(0, 80))}
              placeholder="可选触发后果备注（如：宾客齐聚大厅，神秘信使现身）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-sky-400"
            />

            {[...snap.dueEvents, ...snap.upcomingEvents].length === 0 ? (
              <p className="py-1 text-center text-[9.5px] text-slate-400">暂无倒计时事件，可添加重要约定或截止期限</p>
            ) : (
              <div className="space-y-1.5">
                {[...snap.dueEvents, ...snap.upcomingEvents].map((ev) => {
                  const isDue = ev.deltaMinutes <= 0;
                  return (
                    <div
                      key={ev.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[10px] ${
                        isDue ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-sky-100 bg-white text-slate-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black truncate">{ev.title}</span>
                          <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8.5px] font-black ${isDue ? 'bg-rose-600 text-white' : 'bg-sky-100 text-sky-700'}`}>
                            {ev.statusLabel}
                          </span>
                        </div>
                        {ev.note && <p className="truncate text-[9px] opacity-80">{ev.note}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => onChange({ ...state, events: state.events.filter((x) => x.id !== ev.id) })}
                        className="rounded-lg px-1.5 py-0.5 text-[9px] font-bold text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                        title="完成并移除该事件"
                      >
                        ✓ 完成
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 35. ST Swipe A/B Side-by-Side Comparator Modal (Wave 21)
// ============================================================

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
// 37. ST RP Writing Analytics & Session Wrapped Modal (Wave 21)
// ============================================================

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

// ============================================================
// 38. ST Structured Inventory & Currency Backpack Modal (Wave 22)
// ============================================================

export interface TavernInventoryModalProps {
  open: boolean;
  charName: string;
  state: TavernInventoryState;
  onChange: (next: TavernInventoryState) => void;
  onClose: () => void;
}

export const TavernInventoryModal: React.FC<TavernInventoryModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [category, setCategory] = useState<InventoryCategory>('equipment');
  const [desc, setDesc] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    if (!name.trim()) return;
    onChange(upsertInventoryItem(state, name, Math.max(1, Number(qty) || 1), category, desc, category === 'key_item' ? 'key' : 'common'));
    setName('');
    setQty('1');
    setDesc('');
  };

  const content = (
    <div className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🎒 随身行囊与装备管理 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D{state.injectDepth} 注入当前装备/关键道具/货币，防止 AI 遗忘或凭空变物</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-amber-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-amber-600" />
              启用注入
            </label>
            <button type="button" onClick={onClose} aria-label="关闭行囊" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-sm">💰</span>
                <input
                  type="text"
                  value={state.currencyName}
                  onChange={(e) => onChange({ ...state, currencyName: e.target.value.slice(0, 12) })}
                  className="w-16 rounded-lg border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-black text-amber-900 outline-none"
                />
                <span className="text-base font-black text-amber-900">{state.currencyAmount.toLocaleString()}</span>
              </div>
              <div className="flex items-center gap-1">
                {[-100, -10, +10, +100].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onChange(adjustInventoryCurrency(state, d))}
                    className={`rounded-lg px-2 py-0.5 text-[9.5px] font-black ${d > 0 ? 'bg-amber-600 text-white hover:bg-amber-700' : 'border border-amber-300 bg-white text-amber-800 hover:bg-amber-100'}`}
                  >
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {INVENTORY_STARTER_KITS.map((kit) => (
                <button
                  key={kit.id}
                  type="button"
                  onClick={() => onChange(applyInventoryStarterKit(state, kit.id))}
                  className="rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-[9px] font-bold text-amber-900 hover:bg-amber-100"
                >
                  套用 {kit.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 40))}
                onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }}
                placeholder="新增物品名（如：银质怀表 / 急救包）"
                className="min-w-[130px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-amber-400"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as InventoryCategory)}
                className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-700"
              >
                {(Object.keys(INVENTORY_CATEGORY_LABELS) as InventoryCategory[]).map((cat) => (
                  <option key={cat} value={cat}>{INVENTORY_CATEGORY_LABELS[cat]}</option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={999}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-14 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold outline-none"
              />
              <button type="button" onClick={handleAdd} className="rounded-xl bg-amber-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-amber-700">+ 收入</button>
            </div>
            <input
              type="text"
              value={desc}
              onChange={(e) => setDesc(e.target.value.slice(0, 80))}
              placeholder="可选效果/外观说明（如：仅剩 3 发子弹 / 刻有家族徽章）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-amber-400"
            />
          </div>

          <div className="space-y-1.5">
            {state.items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-amber-200 bg-amber-50/30 p-5 text-center text-[10px] text-slate-500">
                行囊空空如也，可点击上方快捷套装或手动收入物品
              </div>
            ) : (
              state.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[10px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-600">{INVENTORY_CATEGORY_LABELS[item.category]}</span>
                      <span className="font-black text-slate-800 truncate">{item.name}</span>
                      <span className="font-black text-amber-700">×{item.quantity}</span>
                      {item.equipped && <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[8px] font-black text-emerald-700">已装备</span>}
                    </div>
                    {item.description && <p className="mt-0.5 truncate text-[9px] text-slate-500">{item.description}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onChange(toggleInventoryEquipped(state, item.id))}
                      className={`rounded-lg border px-1.5 py-0.5 text-[9px] font-bold ${item.equipped ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                    >
                      {item.equipped ? '卸下' : '装备'}
                    </button>
                    <button type="button" onClick={() => onChange(upsertInventoryItem(state, item.name, -1))} className="rounded-lg border border-slate-200 px-1.5 py-0.5 font-black text-slate-600 hover:bg-rose-50 hover:text-rose-600">−</button>
                    <button type="button" onClick={() => onChange(upsertInventoryItem(state, item.name, 1))} className="rounded-lg border border-slate-200 px-1.5 py-0.5 font-black text-slate-600 hover:bg-emerald-50 hover:text-emerald-700">＋</button>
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
// 40. ST Dynamic Word-Ban & Cliché Guardrail Modal (Wave 22)
// ============================================================

export interface TavernWordBanModalProps {
  open: boolean;
  latestAssistantText: string;
  state: TavernWordBanState;
  onChange: (next: TavernWordBanState) => void;
  onClose: () => void;
}

export const TavernWordBanModal: React.FC<TavernWordBanModalProps> = ({
  open,
  latestAssistantText,
  state,
  onChange,
  onClose,
}) => {
  const [phrase, setPhrase] = useState('');
  const [hint, setHint] = useState('');

  if (!open) return null;

  const activeCount = collectActiveBannedPhrases(state).length;
  const latestHits = auditTextAgainstWordBan(latestAssistantText, state);

  const togglePack = (packId: string) => {
    const exists = state.enabledPackIds.includes(packId);
    const nextIds = exists ? state.enabledPackIds.filter((x) => x !== packId) : [...state.enabledPackIds, packId];
    onChange({ ...state, enabled: true, enabledPackIds: nextIds });
  };

  const handleAdd = () => {
    if (!phrase.trim()) return;
    onChange(addCustomWordBan(state, phrase, hint));
    setPhrase('');
    setHint('');
  };

  const content = (
    <div className="fixed inset-0 z-[107] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-red-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-red-100 bg-gradient-to-r from-red-50 to-orange-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🚫 全模型动态套话禁词护栏（{activeCount} 词生效）</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">无需 API logit_bias，Claude / Gemini / DeepSeek 通用 @D1 词法护栏</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-red-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-red-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-red-600" />
              启用护栏
            </label>
            <button type="button" onClick={onClose} aria-label="关闭禁词护栏" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          {latestAssistantText.trim() && (
            <div className={`rounded-2xl border p-2.5 text-[10px] ${latestHits.length > 0 ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
              {latestHits.length === 0 ? (
                <span className="font-black">✅ 最新一条 AI 回复 0 命中禁词表，文风干净！</span>
              ) : (
                <div className="space-y-1">
                  <div className="font-black">⚠️ 最新一条 AI 回复命中 {latestHits.length} 个禁词：</div>
                  <div className="flex flex-wrap gap-1">
                    {latestHits.map((h) => (
                      <span key={h.phrase} className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[9px] font-black">「{h.phrase}」×{h.count}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">📦 内置高频去油/防八股文禁词包</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {BUILT_IN_WORD_BAN_PACKS.map((pack) => {
                const active = state.enabledPackIds.includes(pack.id);
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => togglePack(pack.id)}
                    className={`rounded-2xl border p-2.5 text-left transition ${active ? 'border-red-400 bg-red-50/80 text-red-950' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-black">
                      <span>{pack.name}</span>
                      <span className={`rounded-full px-1.5 py-0.5 text-[8px] ${active ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-500'}`}>{active ? '已开' : '关闭'}</span>
                    </div>
                    <p className="mt-0.5 text-[9px] text-slate-500">{pack.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">✍️ 自定义禁词与替代建议</div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={phrase}
                onChange={(e) => setPhrase(e.target.value.slice(0, 40))}
                placeholder="要禁止的词/句式（如：微微一笑）"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-red-400"
              />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-red-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-red-700">+ 封禁</button>
            </div>
            <input
              type="text"
              value={hint}
              onChange={(e) => setHint(e.target.value.slice(0, 60))}
              onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }}
              placeholder="可选替代引导（如：改写具体眼神或嘴角抽动细节）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-red-400"
            />
            {state.customEntries.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {state.customEntries.map((entry) => (
                  <span key={entry.id} className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-[9.5px] font-bold text-red-900">
                    <span>禁「{entry.phrase}」{entry.replacementHint ? `→${entry.replacementHint}` : ''}</span>
                    <button type="button" onClick={() => onChange(removeCustomWordBan(state, entry.id))} className="text-red-400 hover:text-red-700">×</button>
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

// ============================================================
// 41. ST Narrator POV & Prose Style Lock Modal (Wave 22)
// ============================================================

export interface TavernNarrativeStyleModalProps {
  open: boolean;
  charName: string;
  state: TavernNarrativeStyleState;
  onChange: (next: TavernNarrativeStyleState) => void;
  onClose: () => void;
}

export const TavernNarrativeStyleModal: React.FC<TavernNarrativeStyleModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  const patch = (partial: Partial<TavernNarrativeStyleState>) => onChange({ ...state, enabled: true, ...partial });

  const content = (
    <div className="fixed inset-0 z-[108] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-indigo-100 bg-gradient-to-r from-indigo-50 to-sky-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🎭 叙事视角与文风锁定契约 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D1 稳定锚定人称视角、目标字数、对白密度与防越俎代庖</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-indigo-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-indigo-600" />
              启用锁定
            </label>
            <button type="button" onClick={onClose} aria-label="关闭文风锁定" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">👁️ 叙事视角 (POV)</div>
            <div className="flex flex-wrap gap-1.5">
              {NARRATIVE_POV_OPTIONS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => patch({ pov: p.key })}
                  className={`rounded-full border px-2.5 py-1 text-[9.5px] font-black transition ${state.pov === p.key ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">📏 目标回复篇幅</div>
            <div className="grid grid-cols-2 gap-1.5">
              {NARRATIVE_LENGTH_OPTIONS.map((l) => (
                <button
                  key={l.key}
                  type="button"
                  onClick={() => patch({ lengthMode: l.key })}
                  className={`rounded-xl border px-2.5 py-1.5 text-left text-[9.5px] font-black transition ${state.lengthMode === l.key ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">⚖️ 对白与描写比例</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { key: 'balanced', label: '均衡自然' },
                { key: 'dialogue_heavy', label: '重对白互动' },
                { key: 'descriptive_heavy', label: '重环境心理' },
              ] as const).map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => patch({ balanceMode: b.key })}
                  className={`rounded-xl border px-2 py-1.5 text-center text-[9.5px] font-black transition ${state.balanceMode === b.key ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">🖋️ 文风基调预设</div>
            <div className="flex flex-wrap gap-1.5">
              {NARRATIVE_TONE_OPTIONS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => patch({ tonePreset: t.key })}
                  className={`rounded-full border px-2.5 py-1 text-[9.5px] font-bold transition ${state.tonePreset === t.key ? 'border-sky-500 bg-sky-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-sky-50'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-[10px]">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="font-black text-slate-800">🛡️ 禁止替玩家发言/行动（Anti-Godmoding）</span>
              <input type="checkbox" checked={state.antiGodmoding} onChange={(e) => patch({ antiGodmoding: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span className="font-bold text-slate-700">「」强制口语对白使用中文直角引号</span>
              <input type="checkbox" checked={state.useCornerQuotes} onChange={(e) => patch({ useCornerQuotes: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span className="font-bold text-slate-700">📖 纯小说段落排版（禁星号 *动作* 与剧本冒号）</span>
              <input type="checkbox" checked={state.pureNovelProse} onChange={(e) => patch({ pureNovelProse: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
            </label>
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
// 43. ST World Map & Spatial Location Graph Modal (Wave 23)
// ============================================================

export interface TavernLocationMapModalProps {
  open: boolean;
  charName: string;
  state: TavernLocationMapState;
  onChange: (next: TavernLocationMapState) => void;
  onClose: () => void;
}

export const TavernLocationMapModal: React.FC<TavernLocationMapModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [locName, setLocName] = useState('');
  const [locRegion, setLocRegion] = useState('');
  const [locAtmos, setLocAtmos] = useState('');

  if (!open) return null;

  const cur = state.locations.find((l) => l.id === state.currentLocationId) || state.locations[0] || null;
  const adjacentIds = new Set(cur?.connectedIds || []);

  const handleAdd = () => {
    if (!locName.trim()) return;
    onChange(addMapLocationNode(state, locName, locRegion, locAtmos, true));
    setLocName('');
    setLocRegion('');
    setLocAtmos('');
  };

  const content = (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-cyan-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-cyan-100 bg-gradient-to-r from-cyan-50 to-sky-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🗺️ 空间地图与快速移动 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">维护当前场景、相邻出口与在场人物，按 @D{state.injectDepth} 注入防空间瞬移</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-cyan-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-cyan-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-cyan-600" />
              启用地图
            </label>
            <button type="button" onClick={onClose} aria-label="关闭空间地图" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {BUILT_IN_LOCATION_MAPS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange(applyLocationMapPreset(state, preset.id))}
                className="rounded-full border border-cyan-200 bg-cyan-50/70 px-2.5 py-1 text-[9.5px] font-black text-cyan-900 hover:bg-cyan-100"
              >
                载入 {preset.label}
              </button>
            ))}
          </div>

          {cur && (
            <div className="rounded-2xl border border-cyan-300 bg-gradient-to-br from-cyan-50 to-sky-50/70 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-cyan-950">📍 当前位置：{cur.name}{cur.region ? ` · ${cur.region}` : ''}</span>
                <span className="rounded-full bg-cyan-600 px-2 py-0.5 text-[8.5px] font-black text-white">到访 {cur.visitedCount} 次</span>
              </div>
              {cur.atmosphere && <p className="text-[9.5px] text-slate-700">{cur.atmosphere}</p>}
              {state.locations.some((l) => adjacentIds.has(l.id)) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[9px] font-black text-cyan-800">直达出口：</span>
                  {state.locations.filter((l) => adjacentIds.has(l.id)).map((adj) => (
                    <button
                      key={adj.id}
                      type="button"
                      onClick={() => onChange(travelToLocationById(state, adj.id).next)}
                      className="rounded-full bg-cyan-600 px-2.5 py-0.5 text-[9px] font-black text-white hover:bg-cyan-700"
                    >
                      🚶 前往 {adj.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            {state.locations.map((loc) => {
              const isHere = loc.id === cur?.id;
              return (
                <div key={loc.id} className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-[10px] ${isHere ? 'border-cyan-400 bg-cyan-50/60' : 'border-slate-200 bg-white'}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-slate-800">{loc.name}</span>
                      {loc.region && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] text-slate-500">{loc.region}</span>}
                      {adjacentIds.has(loc.id) && <span className="rounded-full bg-cyan-100 px-1.5 py-0.5 text-[8px] font-bold text-cyan-800">相邻</span>}
                    </div>
                    {loc.atmosphere && <p className="truncate text-[9px] text-slate-500">{loc.atmosphere}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!isHere && (
                      <button type="button" onClick={() => onChange(travelToLocationById(state, loc.id).next)} className="rounded-lg bg-cyan-600 px-2 py-0.5 text-[9px] font-black text-white hover:bg-cyan-700">
                        前往
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const nextLocs = state.locations.filter((x) => x.id !== loc.id).map((x) => ({ ...x, connectedIds: x.connectedIds.filter((cid) => cid !== loc.id) }));
                        onChange({ ...state, locations: nextLocs, currentLocationId: state.currentLocationId === loc.id ? (nextLocs[0]?.id || '') : state.currentLocationId });
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex gap-1.5">
              <input type="text" value={locName} onChange={(e) => setLocName(e.target.value.slice(0, 32))} placeholder="新增地点名（如：钟楼顶层）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-cyan-400" />
              <input type="text" value={locRegion} onChange={(e) => setLocRegion(e.target.value.slice(0, 24))} placeholder="所属区域" className="w-24 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] outline-none focus:border-cyan-400" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-cyan-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-cyan-700">+ 连通新增</button>
            </div>
            <input type="text" value={locAtmos} onChange={(e) => setLocAtmos(e.target.value.slice(0, 120))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }} placeholder="环境氛围描述（自动与当前位置建立双向通道）" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-cyan-400" />
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 44. ST Character Wardrobe & Outfit Switcher Modal (Wave 23)
// ============================================================

export interface TavernWardrobeModalProps {
  open: boolean;
  charName: string;
  state: TavernWardrobeState;
  onChange: (next: TavernWardrobeState) => void;
  onClose: () => void;
}

export const TavernWardrobeModal: React.FC<TavernWardrobeModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [top, setTop] = useState('');
  const [bottom, setBottom] = useState('');
  const [outerwear, setOuterwear] = useState('');
  const [accessories, setAccessories] = useState('');

  if (!open) return null;

  const handleSave = () => {
    if (!name.trim()) return;
    onChange(upsertOutfitPreset(state, { name, top, bottom, outerwear, accessories }));
    setName('');
    setTop('');
    setBottom('');
    setOuterwear('');
    setAccessories('');
  };

  const content = (
    <div className="fixed inset-0 z-[111] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50 to-rose-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">👗 结构化穿搭衣橱与状态 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D{state.injectDepth} 注入当前穿搭细节与实时状态，长对话不穿帮</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-pink-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-pink-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-pink-600" />
              启用衣橱
            </label>
            <button type="button" onClick={onClose} aria-label="关闭衣橱" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-black text-slate-700">
              <span>✨ 实时衣着状态</span>
              {state.outfits.length === 0 && (
                <button type="button" onClick={() => onChange(seedWardrobeStarters(state))} className="rounded-full bg-pink-600 px-2.5 py-0.5 text-[9px] font-black text-white hover:bg-pink-700">
                  一键载入 4 套预设穿搭
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {WARDROBE_CONDITION_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => onChange({ ...state, enabled: true, condition: chip })}
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-bold transition ${state.condition === chip ? 'border-pink-500 bg-pink-600 text-white' : 'border-pink-200 bg-white text-pink-900 hover:bg-pink-50'}`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            {state.outfits.map((o) => {
              const active = o.id === state.activeOutfitId;
              return (
                <div
                  key={o.id}
                  onClick={() => onChange({ ...state, enabled: true, activeOutfitId: o.id })}
                  className={`cursor-pointer rounded-2xl border p-2.5 transition ${active ? 'border-pink-400 bg-pink-50/80 shadow-xs' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-800">
                      <span>{o.name}</span>
                      {active && <span className="rounded-full bg-pink-600 px-1.5 py-0.5 text-[8px] text-white">穿着中</span>}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = state.outfits.filter((x) => x.id !== o.id);
                        onChange({ ...state, outfits: next, activeOutfitId: state.activeOutfitId === o.id ? (next[0]?.id || '') : state.activeOutfitId });
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 text-[9.5px] text-slate-600">
                    {[o.top, o.bottom, o.outerwear, o.footwear, o.accessories, o.hairAndMakeup].filter(Boolean).join(' · ')}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">+ 新增自定义套装</div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <input type="text" value={name} onChange={(e) => setName(e.target.value.slice(0, 28))} placeholder="套装名（如：学院制服）" className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-pink-400" />
              <input type="text" value={top} onChange={(e) => setTop(e.target.value.slice(0, 60))} placeholder="上装（如：白衬衫与领结）" className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-pink-400" />
              <input type="text" value={bottom} onChange={(e) => setBottom(e.target.value.slice(0, 60))} placeholder="下装（如：格纹百褶裙）" className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-pink-400" />
              <input type="text" value={outerwear} onChange={(e) => setOuterwear(e.target.value.slice(0, 60))} placeholder="外套（可选）" className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-pink-400" />
            </div>
            <div className="flex gap-1.5">
              <input type="text" value={accessories} onChange={(e) => setAccessories(e.target.value.slice(0, 60))} placeholder="配饰/发型妆容（可选）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-pink-400" />
              <button type="button" onClick={handleSave} className="shrink-0 rounded-xl bg-pink-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-pink-700">保存并换上</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 45. ST Character Speech Fingerprint Modal (Wave 23)
// ============================================================

export interface TavernSpeechStyleModalProps {
  open: boolean;
  charName: string;
  state: TavernSpeechStyleState;
  onChange: (next: TavernSpeechStyleState) => void;
  onClose: () => void;
}

export const TavernSpeechStyleModal: React.FC<TavernSpeechStyleModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [newCatch, setNewCatch] = useState('');

  if (!open) return null;

  const patch = (partial: Partial<TavernSpeechStyleState>) => onChange({ ...state, enabled: true, ...partial });

  const handleAddCatch = () => {
    const clean = newCatch.trim().slice(0, 32);
    if (!clean) return;
    patch({ catchphrases: [...state.catchphrases, clean].slice(0, 12) });
    setNewCatch('');
  };

  const content = (
    <div className="fixed inset-0 z-[112] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-violet-100 bg-gradient-to-r from-violet-50 to-purple-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🗣️ 角色语言指纹与口癖锁 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D1 锚定自称、称呼、句式与口癖，杜绝长对话滑向通用 AI 礼貌腔</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-violet-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-violet-600" />
              启用锚定
            </label>
            <button type="button" onClick={onClose} aria-label="关闭语言指纹" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {SPEECH_STYLE_STARTERS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChange(applySpeechStyleStarter(state, s.id))}
                className="rounded-full border border-violet-200 bg-violet-50/70 px-2.5 py-1 text-[9.5px] font-black text-violet-900 hover:bg-violet-100"
              >
                套用 {s.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <label className="space-y-0.5">
              <span className="font-bold text-slate-600">角色自称</span>
              <input type="text" value={state.selfPronoun} onChange={(e) => patch({ selfPronoun: e.target.value.slice(0, 24) })} placeholder="如：本小姐 / 在下 / 咱" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
            <label className="space-y-0.5">
              <span className="font-bold text-slate-600">称呼玩家</span>
              <input type="text" value={state.addressUserAs} onChange={(e) => patch({ addressUserAs: e.target.value.slice(0, 24) })} placeholder="如：前辈 / 阁下 / 笨蛋" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
          </div>

          <div className="space-y-2 text-[10px]">
            <label className="block space-y-0.5">
              <span className="font-bold text-slate-600">句式节奏与表达习惯</span>
              <input type="text" value={state.sentenceCadence} onChange={(e) => patch({ sentenceCadence: e.target.value.slice(0, 80) })} placeholder="如：短促冷淡、多反问、善留白停顿" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
            <label className="block space-y-0.5">
              <span className="font-bold text-slate-600">语气与方言特色</span>
              <input type="text" value={state.dialectOrTone} onChange={(e) => patch({ dialectOrTone: e.target.value.slice(0, 80) })} placeholder="如：语带微刺却藏不住关切 / 带些京味或关西腔" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
            <label className="block space-y-0.5">
              <span className="font-bold text-slate-600">语气禁区（绝对不说的话）</span>
              <input type="text" value={state.speechTaboos} onChange={(e) => patch({ speechTaboos: e.target.value.slice(0, 100) })} placeholder="如：绝不肉麻撒娇、绝不出现现代网络梗" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">💬 标志性口癖列表</div>
            <div className="flex gap-1.5">
              <input type="text" value={newCatch} onChange={(e) => setNewCatch(e.target.value.slice(0, 32))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAddCatch(); }} placeholder="新增口癖（如：真是拿你没办法）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-violet-400" />
              <button type="button" onClick={handleAddCatch} className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-violet-700">+ 添加</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {state.catchphrases.map((c, idx) => (
                <span key={`${c}_${idx}`} className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-0.5 text-[9.5px] font-bold text-violet-900">
                  <span>「{c}」</span>
                  <button type="button" onClick={() => patch({ catchphrases: state.catchphrases.filter((_, i) => i !== idx) })} className="text-violet-400 hover:text-rose-600">×</button>
                </span>
              ))}
            </div>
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
// 47. ST Timed Status Effects / Buffs & Conditions Modal (Wave 23)
// ============================================================

export interface TavernStatusEffectsModalProps {
  open: boolean;
  charName: string;
  state: TavernStatusEffectsState;
  onChange: (next: TavernStatusEffectsState) => void;
  onClose: () => void;
}

export const TavernStatusEffectsModal: React.FC<TavernStatusEffectsModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [turns, setTurns] = useState('4');
  const [target, setTarget] = useState<'char' | 'user' | 'both'>('char');
  const [category, setCategory] = useState<StatusEffectCategory>('physical');

  if (!open) return null;

  const handleAdd = () => {
    if (!name.trim()) return;
    const tNum = turns.trim() === '' ? null : Math.max(1, Number(turns) || 4);
    onChange(addStatusEffectItem(state, { name, target, category, effectNote: note, remainingTurns: tNum }));
    setName('');
    setNote('');
  };

  const content = (
    <div className="fixed inset-0 z-[114] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-fuchsia-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-fuchsia-100 bg-gradient-to-r from-fuchsia-50 to-pink-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">⚡ 限时状态 Buff / Debuff 与回合倒计时 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">每次发送消息自动扣减 1 回合直至自然消退，按 @D{state.injectDepth} 注入</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-fuchsia-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-fuchsia-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-fuchsia-600" />
              启用状态
            </label>
            <button type="button" onClick={onClose} aria-label="关闭状态栏" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">✨ 一键施加高频 RP 状态芯片</div>
            <div className="flex flex-wrap gap-1">
              {BUILT_IN_STATUS_EFFECT_CHIPS.map((chip) => (
                <button
                  key={chip.name}
                  type="button"
                  onClick={() => onChange(addStatusEffectItem(state, chip))}
                  className="rounded-full border border-fuchsia-200 bg-fuchsia-50/70 px-2.5 py-0.5 text-[9px] font-bold text-fuchsia-900 hover:bg-fuchsia-100"
                >
                  {chip.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">🔥 当前生效中状态（{state.effects.length}）</div>
            {state.effects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-fuchsia-200 bg-fuchsia-50/20 p-4 text-center text-[10px] text-slate-500">
                当前无生效临时状态，点击上方芯片或自定义添加
              </div>
            ) : (
              state.effects.map((eff) => (
                <div key={eff.id} className="flex items-center justify-between gap-2 rounded-2xl border border-fuchsia-200/80 bg-white px-3 py-2 text-[10px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-slate-800">{eff.name}</span>
                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-600">
                        {eff.target === 'char' ? charName : eff.target === 'user' ? '玩家' : '双方'}
                      </span>
                      <span className="rounded-full bg-fuchsia-100 px-1.5 py-0.5 text-[8.5px] font-black text-fuchsia-800">
                        {eff.remainingTurns === null ? '持续' : `剩 ${eff.remainingTurns} 轮`}
                      </span>
                    </div>
                    {eff.effectNote && <p className="mt-0.5 truncate text-[9px] text-slate-500">{eff.effectNote}</p>}
                  </div>
                  <button type="button" onClick={() => onChange({ ...state, effects: state.effects.filter((x) => x.id !== eff.id) })} className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <input type="text" value={name} onChange={(e) => setName(e.target.value.slice(0, 28))} placeholder="自定义状态名（如：冻僵）" className="min-w-[120px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-fuchsia-400" />
              <select value={target} onChange={(e) => setTarget(e.target.value as 'char' | 'user' | 'both')} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-bold">
                <option value="char">角色</option>
                <option value="user">玩家</option>
                <option value="both">双方</option>
              </select>
              <select value={category} onChange={(e) => setCategory(e.target.value as StatusEffectCategory)} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-bold">
                <option value="physical">生理</option>
                <option value="mental">心理</option>
                <option value="special">特殊</option>
              </select>
              <input type="number" min={1} max={99} value={turns} onChange={(e) => setTurns(e.target.value)} placeholder="留空常驻" className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-bold outline-none" title="持续回合数（留空=常驻）" />
            </div>
            <div className="flex gap-1.5">
              <input type="text" value={note} onChange={(e) => setNote(e.target.value.slice(0, 100))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }} placeholder="状态表现与剧情影响说明" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-fuchsia-400" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-fuchsia-600 px-3 py-1 text-[10px] font-black text-white hover:bg-fuchsia-700">+ 施加</button>
            </div>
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

// ============================================================
// 50. ST Character Psychological Profile Modal (Wave 24)
// ============================================================

export interface TavernPsychProfileModalProps {
  open: boolean;
  charName: string;
  state: TavernPsychProfileState;
  onChange: (next: TavernPsychProfileState) => void;
  onClose: () => void;
}

export const TavernPsychProfileModal: React.FC<TavernPsychProfileModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [newTrig, setNewTrig] = useState('');
  const [newSoft, setNewSoft] = useState('');

  if (!open) return null;

  const patch = (p: Partial<TavernPsychProfileState>) => onChange({ ...state, enabled: true, ...p });

  const content = (
    <div className="fixed inset-0 z-[117] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-rose-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-rose-100 bg-gradient-to-r from-rose-50 to-pink-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🧠 角色心理侧写、雷区与软肋 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D2 注入执念、恐惧、防御机制、情绪雷区与心软软肋</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-rose-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-rose-600" />
              启用侧写
            </label>
            <button type="button" onClick={onClose} aria-label="关闭心理侧写" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-[10px]" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {PSYCH_ARCHETYPE_STARTERS.map((a) => (
              <button key={a.id} type="button" onClick={() => onChange(applyPsychArchetype(state, a.id))} className="rounded-full border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[9.5px] font-black text-rose-900 hover:bg-rose-100">
                套用 {a.label}
              </button>
            ))}
          </div>

          <label className="block space-y-0.5">
            <span className="font-bold text-slate-600">🔥 内心核心执念/渴望</span>
            <input type="text" value={state.coreDesire} onChange={(e) => patch({ coreDesire: e.target.value.slice(0, 120) })} className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-rose-400" />
          </label>
          <label className="block space-y-0.5">
            <span className="font-bold text-slate-600">🌑 最深层恐惧/忌讳</span>
            <input type="text" value={state.coreFear} onChange={(e) => patch({ coreFear: e.target.value.slice(0, 120) })} className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-rose-400" />
          </label>
          <label className="block space-y-0.5">
            <span className="font-bold text-slate-600">🛡️ 心理防御机制</span>
            <input type="text" value={state.defenseMechanism} onChange={(e) => patch({ defenseMechanism: e.target.value.slice(0, 140) })} className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-rose-400" />
          </label>

          <div className="rounded-2xl border border-rose-200/70 bg-rose-50/30 p-3 space-y-1.5">
            <div className="font-black text-rose-900">⚡ 情绪雷区（踩中即戒备/动怒）</div>
            <div className="flex gap-1.5">
              <input type="text" value={newTrig} onChange={(e) => setNewTrig(e.target.value.slice(0, 40))} onKeyDown={(e) => { if (isNonComposingEnter(e) && newTrig.trim()) { patch({ emotionalTriggers: [...state.emotionalTriggers, newTrig.trim()] }); setNewTrig(''); } }} placeholder="输入情绪雷区…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
              <button type="button" onClick={() => { if (newTrig.trim()) { patch({ emotionalTriggers: [...state.emotionalTriggers, newTrig.trim()] }); setNewTrig(''); } }} className="rounded-xl bg-rose-600 px-2.5 py-1 font-black text-white">+</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {state.emotionalTriggers.map((t, i) => (
                <span key={`${t}_${i}`} className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-2 py-0.5 font-bold text-rose-800">
                  {t}
                  <button type="button" onClick={() => patch({ emotionalTriggers: state.emotionalTriggers.filter((_, idx) => idx !== i) })}>×</button>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/30 p-3 space-y-1.5">
            <div className="font-black text-emerald-900">🌸 隐秘软肋（触及即心软动摇）</div>
            <div className="flex gap-1.5">
              <input type="text" value={newSoft} onChange={(e) => setNewSoft(e.target.value.slice(0, 40))} onKeyDown={(e) => { if (isNonComposingEnter(e) && newSoft.trim()) { patch({ softSpots: [...state.softSpots, newSoft.trim()] }); setNewSoft(''); } }} placeholder="输入软肋/心软点…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
              <button type="button" onClick={() => { if (newSoft.trim()) { patch({ softSpots: [...state.softSpots, newSoft.trim()] }); setNewSoft(''); } }} className="rounded-xl bg-emerald-600 px-2.5 py-1 font-black text-white">+</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {state.softSpots.map((s, i) => (
                <span key={`${s}_${i}`} className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2 py-0.5 font-bold text-emerald-800">
                  {s}
                  <button type="button" onClick={() => patch({ softSpots: state.softSpots.filter((_, idx) => idx !== i) })}>×</button>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 51. ST Story Milestones Polaroid Album Modal (Wave 24)
// ============================================================

export interface TavernMilestonesModalProps {
  open: boolean;
  charName: string;
  latestFloorNumber: number;
  latestExcerpt: string;
  state: TavernMilestonesState;
  onChange: (next: TavernMilestonesState) => void;
  onJumpToFloor?: (floorOneBased: number) => void;
  onClose: () => void;
}

export const TavernMilestonesModal: React.FC<TavernMilestonesModalProps> = ({
  open,
  charName,
  latestFloorNumber,
  latestExcerpt,
  state,
  onChange,
  onJumpToFloor,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [quote, setQuote] = useState('');

  if (!open) return null;

  const handleCapture = () => {
    if (!title.trim()) return;
    onChange(addStoryMilestone(state, title, summary || latestExcerpt, {
      quoteExcerpt: quote || undefined,
      floorRef: latestFloorNumber > 0 ? latestFloorNumber : undefined,
    }));
    setTitle('');
    setSummary('');
    setQuote('');
  };

  const content = (
    <div className="fixed inset-0 z-[118] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">📸 核心共同记忆与名场面纪念册 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D{state.injectDepth} 注入永不遗忘的转折瞬间，百楼后依旧念念不忘</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-amber-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-amber-600" />
              启用铭记
            </label>
            <button type="button" onClick={onClose} aria-label="关闭纪念册" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3 space-y-1.5 text-[10px]">
            <div className="flex gap-1.5">
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 40))} placeholder="名场面标题（如：雨夜钟楼共披风衣）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-amber-400" />
              <button type="button" onClick={handleCapture} className="shrink-0 rounded-xl bg-amber-600 px-3 py-1.5 font-black text-white hover:bg-amber-700">📸 定格 #{latestFloorNumber || 1}</button>
            </div>
            <input type="text" value={summary} onChange={(e) => setSummary(e.target.value.slice(0, 200))} placeholder="事件经过简述（留空自动摘录当前最新楼层）" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
            <input type="text" value={quote} onChange={(e) => setQuote(e.target.value.slice(0, 120))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleCapture(); }} placeholder="可选铭记台词金句" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
          </div>

          <div className="space-y-2">
            {state.milestones.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-amber-200 bg-amber-50/20 p-5 text-center text-[10px] text-slate-500">
                还没有定格记忆瞬间，输入标题即可把当前高光楼层永久铭刻
              </div>
            ) : (
              state.milestones.map((ms) => (
                <div key={ms.id} className="rounded-2xl border border-amber-200/70 bg-white p-3 space-y-1 shadow-xs text-[10px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-amber-950">📸 {ms.title}{ms.floorRef ? ` · #${ms.floorRef}楼` : ''}</span>
                    <div className="flex items-center gap-1">
                      {ms.floorRef && onJumpToFloor && (
                        <button type="button" onClick={() => { onJumpToFloor(ms.floorRef!); onClose(); }} className="rounded-lg bg-amber-100 px-2 py-0.5 text-[8.5px] font-black text-amber-800 hover:bg-amber-200">跳转</button>
                      )}
                      <button type="button" onClick={() => onChange({ ...state, milestones: state.milestones.filter((x) => x.id !== ms.id) })} className="rounded-lg p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  <p className="leading-relaxed text-slate-700">{ms.summary}</p>
                  {ms.quoteExcerpt && <p className="italic text-amber-800">「{ms.quoteExcerpt}」</p>}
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
// 52. ST Response Structure Blueprint Modal (Wave 24)
// ============================================================

export interface TavernOutputBlueprintModalProps {
  open: boolean;
  state: TavernOutputBlueprintState;
  onChange: (next: TavernOutputBlueprintState) => void;
  onClose: () => void;
}

export const TavernOutputBlueprintModal: React.FC<TavernOutputBlueprintModalProps> = ({
  open,
  state,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  const selectPreset = (presetId: OutputBlueprintPresetId) => {
    onChange({ ...state, enabled: presetId !== 'none', presetId });
  };

  const content = (
    <div className="fixed inset-0 z-[119] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-slate-50 to-indigo-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🎛️ 每轮回复结构蓝图（Output Blueprint）</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">一键切换纯小说正文、正文+隐藏心声、电影分镜体、悬念钩子或私密手记</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭结构蓝图" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5" data-allow-scroll="true">
          <button
            type="button"
            onClick={() => selectPreset('none')}
            className={`w-full rounded-2xl border p-2.5 text-left transition ${!state.enabled || state.presetId === 'none' ? 'border-slate-500 bg-slate-100 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            <div className="text-[10.5px] font-black">⬜ 不施加额外结构蓝图（默认自由发挥）</div>
          </button>

          {OUTPUT_BLUEPRINT_PRESETS.map((p) => {
            const active = state.enabled && state.presetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPreset(p.id)}
                className={`w-full rounded-2xl border p-3 text-left transition ${active ? 'border-indigo-500 bg-indigo-50/80 text-indigo-950 shadow-xs' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50/30'}`}
              >
                <div className="flex items-center justify-between text-[10.5px] font-black">
                  <span>{p.label}</span>
                  {active && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[8px] text-white">生效中</span>}
                </div>
                <p className="mt-0.5 text-[9.5px] text-slate-500">{p.description}</p>
              </button>
            );
          })}

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-800">✍️ 自定义结构蓝图规则</span>
              <button
                type="button"
                onClick={() => selectPreset('custom')}
                className={`rounded-full px-2.5 py-0.5 text-[9px] font-black ${state.enabled && state.presetId === 'custom' ? 'bg-indigo-600 text-white' : 'border border-indigo-200 bg-white text-indigo-700'}`}
              >
                使用自定义
              </button>
            </div>
            <textarea
              rows={3}
              value={state.customInstruction}
              onChange={(e) => onChange({ ...state, enabled: true, presetId: 'custom', customInstruction: e.target.value.slice(0, 400) })}
              placeholder="例如：正文结尾附一行【环境声景：...】与一行【角色此刻真实心跳：...】"
              className="w-full rounded-xl border border-slate-200 bg-white p-2 text-[10px] outline-none focus:border-indigo-400"
            />
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

