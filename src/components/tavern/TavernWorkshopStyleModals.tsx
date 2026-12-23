// Wave 65 (Split 20.2c): WordBan/NarrativeStyle/SpeechStyle/PsychProfile/Milestones/OutputBlueprint modals extracted from TavernWorkshopModals.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { isNonComposingEnter } from '../../utils/ime';
import { BarChart3, Check, Clock, Copy, Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { addCustomWordBan, auditTextAgainstWordBan, BUILT_IN_WORD_BAN_PACKS, collectActiveBannedPhrases, removeCustomWordBan, type TavernWordBanState } from '../../core/tavern/tavernWordBan';
import { NARRATIVE_LENGTH_OPTIONS, NARRATIVE_POV_OPTIONS, NARRATIVE_TONE_OPTIONS, type TavernNarrativeStyleState } from '../../core/tavern/tavernNarrativeStyle';
import { applySpeechStyleStarter, SPEECH_STYLE_STARTERS, type TavernSpeechStyleState } from '../../core/tavern/tavernSpeechStyle';
import { applyPsychArchetype, PSYCH_ARCHETYPE_STARTERS, type TavernPsychProfileState } from '../../core/tavern/tavernPsychProfile';
import { addStoryMilestone, type TavernMilestonesState } from '../../core/tavern/tavernMilestones';
import { OUTPUT_BLUEPRINT_PRESETS, type OutputBlueprintPresetId, type TavernOutputBlueprintState } from '../../core/tavern/tavernOutputBlueprint';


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


