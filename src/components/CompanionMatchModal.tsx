import React, { useEffect, useState } from 'react';
import { useOverlayBack } from './tavern/useOverlayBack';
import { ChevronLeft, RefreshCw, ShieldOff, Sliders, Sparkles, X } from 'lucide-react';
import { CompanionGender, CompanionMatchCandidate, createCompanionCandidates } from '../core/ai/companionMatcher';
import {
  TAVERN_JAILBREAK_EVENT,
  TavernJailbreakConfig,
  countActivePresetEntries,
  getActiveTavernJailbreakPreset,
  loadTavernJailbreakConfig,
  saveTavernJailbreakConfig,
} from '../core/tavern/tavernJailbreak';
import { TavernJailbreakModal } from './tavern/TavernJailbreakEditor';
import { useAppStore } from '../store/useAppStore';

const genderOptions: Array<{ id: CompanionGender; label: string; icon: string }> = [
  { id: 'male', label: '男生', icon: '♂' },
  { id: 'female', label: '女生', icon: '♀' },
  { id: 'femboy', label: '伪娘', icon: '⚧' },
];

interface Props { onClose: () => void; onStart: (candidate: CompanionMatchCandidate) => void; }

export const CompanionMatchModal: React.FC<Props> = ({ onClose, onStart }) => {
  const currentModelId = useAppStore((state) => state.llmConfig.model);
  const [showJailbreakModal, setShowJailbreakModal] = useState(false);
  useOverlayBack(onClose, !showJailbreakModal);
  const [selfGender, setSelfGender] = useState<CompanionGender>('male');
  const [aiGender, setAiGender] = useState<CompanionGender>('female');
  const [candidates, setCandidates] = useState<CompanionMatchCandidate[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [jailbreakConfig, setJailbreakConfig] = useState<TavernJailbreakConfig>(() => loadTavernJailbreakConfig());

  useEffect(() => {
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<TavernJailbreakConfig>).detail;
      setJailbreakConfig(detail || loadTavernJailbreakConfig());
    };
    window.addEventListener(TAVERN_JAILBREAK_EVENT, sync);
    return () => window.removeEventListener(TAVERN_JAILBREAK_EVENT, sync);
  }, []);

  const jailbreakActiveForMatch = jailbreakConfig.enabled && jailbreakConfig.applyToCompanion;
  const activePreset = getActiveTavernJailbreakPreset(jailbreakConfig);
  const activeEntryCount = activePreset ? countActivePresetEntries(activePreset) : 0;

  const toggleMatchJailbreak = () => {
    const nextEnabled = !jailbreakActiveForMatch;
    const next = saveTavernJailbreakConfig({
      ...jailbreakConfig,
      enabled: nextEnabled ? true : jailbreakConfig.enabled,
      applyToCompanion: nextEnabled,
    });
    setJailbreakConfig(next);
  };

  const handleSelectPreset = (presetId: string) => {
    const next = saveTavernJailbreakConfig({
      ...jailbreakConfig,
      enabled: true,
      applyToCompanion: true,
      activePresetId: presetId,
    });
    setJailbreakConfig(next);
  };

  const loadCandidates = () => {
    const nextRound = round + 1;
    setRound(nextRound);
    setCandidates(createCompanionCandidates(selfGender, aiGender, Date.now() + nextRound * 997));
    setSelectedId(null);
  };
  const selected = candidates.find((candidate) => candidate.id === selectedId);
  // A full matching run contains four batches of five candidates.
  const remaining = Math.max(0, 20 - round * 5);

  return (
    <>
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0f172a]/55 p-3 backdrop-blur-sm">
        <section className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-[28px] border border-[#dfe3e8] bg-[#fcfcfd] shadow-2xl">
          <header className="flex shrink-0 items-center justify-between border-b border-[#e9edf2] px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (candidates.length) {
                    setCandidates([]);
                    setSelectedId(null);
                    setRound(0);
                  } else {
                    onClose();
                  }
                }}
                className="rounded-lg p-1 text-[#475569] hover:bg-[#f1f4f6]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2 className="flex items-center gap-1.5 text-sm font-black text-[#1f2937]">
                <Sparkles className="h-4 w-4 text-pink-500" />
                {candidates.length ? '选择 AI 助手' : '选择匹配偏好'}
              </h2>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-semibold text-[#5f6b78]">
              {candidates.length > 0 && (
                <>
                  <span>剩余: {remaining}/20</span>
                  <button
                    type="button"
                    onClick={loadCandidates}
                    disabled={remaining === 0}
                    className="ml-1 rounded-lg p-1 text-[#475569] hover:bg-pink-50 hover:text-pink-600 disabled:opacity-30"
                    title="换一批"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button type="button" onClick={onClose} className="ml-1 rounded-lg p-1 text-[#475569] hover:bg-[#f1f4f6]">
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {!candidates.length ? (
            <div className="space-y-4 overflow-y-auto p-4">
              <GenderPicker title="我想以什么身份匹配" value={selfGender} onChange={setSelfGender} />
              <GenderPicker title="想匹配哪类 AI" value={aiGender} onChange={setAiGender} />

              {/* 破甲 / 预设编排联动卡片 */}
              <div className="rounded-2xl border border-rose-200/80 bg-rose-50/60 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-black text-rose-900">
                    <ShieldOff className="h-3.5 w-3.5 text-rose-500" />
                    <span>破甲 / 预设编排</span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                      jailbreakActiveForMatch ? 'bg-rose-500 text-white' : 'bg-slate-200 text-slate-600'
                    }`}>
                      {jailbreakActiveForMatch ? '生效中' : '未启用'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleMatchJailbreak}
                    className={`rounded-xl px-2.5 py-1 text-[10px] font-bold transition ${
                      jailbreakActiveForMatch
                        ? 'bg-rose-500 text-white shadow-sm'
                        : 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-100'
                    }`}
                  >
                    {jailbreakActiveForMatch ? '已开启' : '一键开启'}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    value={activePreset?.id || ''}
                    onChange={(e) => handleSelectPreset(e.target.value)}
                    aria-label="选择匹配使用的破甲预设"
                    className="min-w-0 flex-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-slate-700 outline-none focus:border-rose-400"
                  >
                    {jailbreakConfig.presets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowJailbreakModal(true)}
                    className="flex shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <Sliders className="h-3 w-3" />
                    <span>编排 / 导入</span>
                  </button>
                </div>
                <p className="text-[9.5px] leading-relaxed text-rose-800/80">
                  {jailbreakActiveForMatch
                    ? activeEntryCount > 0
                      ? `匹配开始对话后将自动应用「${activePreset?.name || '默认破甲预设'}」（${activeEntryCount} 条有效提示词 + 预填与后处理）。`
                      : `已开启破甲，但「${activePreset?.name || '当前方案'}」目前暂无有效条目，请点上方「编排 / 导入」粘贴或导入 ST 预设 JSON。`
                    : '开启后，匹配到的 AI 伴侣将同步使用你导入或编排的酒馆破甲预设。'}
                </p>
              </div>

              <div className="rounded-2xl border border-pink-100 bg-pink-50 p-3 text-[10px] font-medium leading-relaxed text-[#475569]">
                将为你随机挑选 20 位类人 AI 候选。创建后是本地纯文字伴侣，硬件联动保持关闭。
              </div>
              <button
                type="button"
                onClick={loadCandidates}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f58dac] py-3 text-xs font-black text-white shadow-lg shadow-pink-200 active:scale-[0.98]"
              >
                <Sparkles className="h-4 w-4" />
                开始匹配
              </button>
            </div>
          ) : (
            <>
              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
                {/* 候选列表顶部破甲状态条 */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200/70 bg-rose-50/50 px-3 py-1.5 text-[10px]">
                  <span className="flex items-center gap-1 font-bold text-rose-900 truncate">
                    <ShieldOff className="h-3 w-3 shrink-0 text-rose-500" />
                    {jailbreakActiveForMatch ? `破甲生效：${activePreset?.name || '默认预设'}` : '破甲未开启（普通对话）'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleMatchJailbreak}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 font-bold text-rose-700 hover:bg-rose-100"
                    >
                      {jailbreakActiveForMatch ? '关闭' : '开启'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowJailbreakModal(true)}
                      className="rounded-lg bg-rose-500 px-2 py-0.5 font-bold text-white hover:bg-rose-600"
                    >
                      预设
                    </button>
                  </div>
                </div>

                {candidates.map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => setSelectedId(candidate.id)}
                    className={`w-full rounded-2xl border px-3 py-3 text-left transition-all ${
                      selectedId === candidate.id
                        ? 'border-pink-500 bg-pink-50/60 shadow-[0_5px_14px_rgba(236,72,153,0.1)]'
                        : 'border-[#d5dae1] bg-white hover:border-pink-300'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-100 via-violet-100 to-cyan-100 text-2xl shadow-sm">
                        {candidate.avatar}
                      </span>
                      <span className="min-w-0">
                        <b className="block text-[13px] font-extrabold text-[#263247]">{candidate.name}</b>
                        <span className="mt-1 block truncate text-[11px] font-medium leading-5 text-[#536273]">
                          {candidate.greeting}
                        </span>
                      </span>
                    </span>
                  </button>
                ))}
              </div>

              <footer className="flex shrink-0 gap-3 border-t border-[#e9edf2] bg-white p-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-2xl border border-[#cbd2da] py-2.5 text-xs font-extrabold text-[#344054] hover:bg-[#f7f8fa]"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={!selected}
                  onClick={() => selected && onStart(selected)}
                  className={`flex-1 rounded-2xl py-2.5 text-xs font-black ${
                    selected ? 'bg-[#f58dac] text-white' : 'cursor-not-allowed bg-[#f8d9e3] text-[#8d294d]'
                  }`}
                >
                  开始对话
                </button>
              </footer>
            </>
          )}
        </section>
      </div>

      <TavernJailbreakModal
        open={showJailbreakModal}
        scope="companion"
        currentModelId={currentModelId}
        onClose={() => setShowJailbreakModal(false)}
        onSaved={(next) => setJailbreakConfig(next)}
      />
    </>
  );
};

const GenderPicker: React.FC<{ title: string; value: CompanionGender; onChange: (value: CompanionGender) => void }> = ({ title, value, onChange }) => (
  <div>
    <p className="mb-2 text-[11px] font-black text-[#344054]">{title}</p>
    <div className="grid grid-cols-3 gap-2">
      {genderOptions.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChange(option.id)}
          className={`rounded-2xl border p-3 text-center ${
            value === option.id ? 'border-pink-500 bg-pink-50 text-pink-700' : 'border-[#d5dae1] bg-white text-[#475569]'
          }`}
        >
          <span className="block text-xl">{option.icon}</span>
          <span className="mt-1 block text-[10px] font-bold">{option.label}</span>
        </button>
      ))}
    </div>
  </div>
);
