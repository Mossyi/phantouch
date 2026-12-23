import React, { Suspense, lazy, useState } from 'react';
import { Check, ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { DelimitedListInput, DelimitedListTextarea } from './DelimitedListInput';
import type { TavernStore } from '../../core/tavern/tavernData';
import type { TavernModelConfig } from '../../core/tavern/tavernTypes';
import {
  DEFAULT_AUTO_SWIPE_BLACKLIST,
  TAVERN_GENERATION_PRESETS,
  TAVERN_PROMPT_SECTION_IDS,
  TAVERN_PROMPT_SECTION_LABELS,
  type TavernExampleDialogueMode,
  type TavernGenerationConfig,
  type TavernGenerationPresetId,
  type TavernPromptSectionId,
  type TavernSendOnEnterMode,
} from '../../core/tavern/tavernGeneration';
import {
  DEFAULT_TAVERN_QUALITY_GUARD,
  normalizeTavernQualityGuard,
} from '../../core/tavern/tavernQualityGuard';
import {
  TAVERN_REPLY_LENGTH_META,
  type TavernReplyLengthTarget,
} from '../../core/tavern/tavernReplyLength';
import {
  loadTavernReasoningTemplateConfig,
  saveTavernReasoningTemplateConfig,
  type TavernReasoningPresetId,
  type TavernReasoningTemplateConfig,
} from '../../core/tavern/tavernReasoningTemplates';
import { TAVERN_STORY_STRING_PRESETS, type TavernStoryStringTemplateId } from '../../core/tavern/tavernStoryString';
import { ST_OFFICIAL_SAMPLER_PRESETS, ST_OFFICIAL_SYSPROMPT_PRESETS } from '../../core/tavern/tavernOfficialPresets';
import { isTavernHapticsEnabled, setTavernHapticsEnabled, HapticEngine } from '../../core/platform/hapticEngine';
import { exportTextFile } from '../../core/ui/exportFile';
import {
  loadTavernJailbreakConfig,
  saveTavernJailbreakConfig,
  trySaveTavernJailbreakConfig,
} from '../../core/tavern/tavernJailbreak';
import {
  loadGlobalStRegexScripts,
  saveGlobalStRegexScripts,
} from '../../core/tavern/tavernRegexScripts';
import {
  loadTavernQuickReplySets,
  saveTavernQuickReplySets,
} from '../../core/tavern/tavernQuickReplies';
import {
  loadTavernTranslationConfig,
  tryReplaceTavernTranslationConfig,
} from '../../core/tavern/tavernTranslator';
import {
  buildTavernMasterBundle,
  mergeMasterBundleQuickReplySets,
  mergeMasterBundleRegexScripts,
  parseTavernMasterBundle,
  serializeTavernMasterBundle,
  type MasterBundleSectionKey,
  type ParsedMasterBundlePreview,
} from '../../core/tavern/tavernMasterBundle';
import {
  exportWorkspaceSnapshotsJson,
  importWorkspaceSnapshotsJson,
  loadTavernWorkspaceSnapshots,
  tryDeleteTavernWorkspaceSnapshot,
  tryUpsertTavernWorkspaceSnapshot,
  type TavernWorkspaceSnapshot,
} from '../../core/tavern/tavernWorkspaceSnapshots';

const TavernJailbreakEditor = lazy(() =>
  import('./TavernJailbreakEditor').then((m) => ({ default: m.TavernJailbreakEditor })),
);
const TavernHardwareDiagCard = lazy(() =>
  import('./TavernHardwareDiagCard').then((m) => ({ default: m.TavernHardwareDiagCard })),
);

export interface TavernApiGenerationSectionProps {
  store: TavernStore;
  setActiveSection: React.Dispatch<React.SetStateAction<any>>;
  config: TavernModelConfig;
  setConfig: React.Dispatch<React.SetStateAction<TavernModelConfig>>;
  systemModelId: string;
  generationConfig: TavernGenerationConfig;
  setGenerationConfig: React.Dispatch<React.SetStateAction<TavernGenerationConfig>>;
  setPersistedModelSnapshot: React.Dispatch<React.SetStateAction<string>>;
  setPersistedGenSnapshot: React.Dispatch<React.SetStateAction<string>>;
  autoSwipeBlacklistText: string;
  setAutoSwipeBlacklistText: React.Dispatch<React.SetStateAction<string>>;
  customStoppingStringsText: string;
  setCustomStoppingStringsText: React.Dispatch<React.SetStateAction<string>>;
  setCustomHeadersText: React.Dispatch<React.SetStateAction<string>>;
  setCustomBodyText: React.Dispatch<React.SetStateAction<string>>;
  setLogitBiasText: React.Dispatch<React.SetStateAction<string>>;
  setOpenRouterProvidersText: React.Dispatch<React.SetStateAction<string>>;
  setOpenRouterQuantizationsText: React.Dispatch<React.SetStateAction<string>>;
  setExcludeBodyParamsText: React.Dispatch<React.SetStateAction<string>>;
  reasoningTemplate: TavernReasoningTemplateConfig;
  setReasoningTemplate: React.Dispatch<React.SetStateAction<TavernReasoningTemplateConfig>>;
  generationSavedToast: boolean;
  selectGenerationPreset: (presetId: TavernGenerationPresetId) => void;
  updateGenerationValue: (
    field: 'temperature' | 'topP' | 'maxTokens' | 'historyMessages' | 'contextWindowTokens' | 'frequencyPenalty' | 'presencePenalty',
    value: number,
  ) => void;
  togglePromptSection: (section: TavernPromptSectionId) => void;
  movePromptSection: (section: TavernPromptSectionId, direction: -1 | 1) => void;
  handleGenerationConfigSave: () => void;
}

export const TavernApiGenerationSection: React.FC<TavernApiGenerationSectionProps> = ({
  store,
  setActiveSection,
  config,
  setConfig,
  systemModelId,
  generationConfig,
  setGenerationConfig,
  setPersistedModelSnapshot,
  setPersistedGenSnapshot,
  autoSwipeBlacklistText,
  setAutoSwipeBlacklistText,
  customStoppingStringsText,
  setCustomStoppingStringsText,
  setCustomHeadersText,
  setCustomBodyText,
  setLogitBiasText,
  setOpenRouterProvidersText,
  setOpenRouterQuantizationsText,
  setExcludeBodyParamsText,
  reasoningTemplate,
  setReasoningTemplate,
  generationSavedToast,
  selectGenerationPreset,
  updateGenerationValue,
  togglePromptSection,
  movePromptSection,
  handleGenerationConfigSave,
}) => {
  const [masterBundlePreview, setMasterBundlePreview] = useState<ParsedMasterBundlePreview | null>(null);
  const [masterBundleSelection, setMasterBundleSelection] = useState<Record<MasterBundleSectionKey, boolean>>({
    generation: true,
    jailbreak: true,
    reasoning: true,
    regex: true,
    quickReplies: true,
  });
  const [masterBundleNotice, setMasterBundleNotice] = useState<string | null>(null);
  const [masterBundlePaste, setMasterBundlePaste] = useState('');
  const [workspaceSnapshots, setWorkspaceSnapshots] = useState<TavernWorkspaceSnapshot[]>(() => loadTavernWorkspaceSnapshots());
  const [wsNameDraft, setWsNameDraft] = useState('');
  const [wsNoteDraft, setWsNoteDraft] = useState('');
  const [wsNotice, setWsNotice] = useState<string | null>(null);
  const [showWsImport, setShowWsImport] = useState(false);
  const [wsImportDraft, setWsImportDraft] = useState('');

  return (
        <div className="space-y-4">
        <Suspense fallback={<div className="rounded-3xl border border-pink-100 bg-white/80 p-5 text-center text-xs text-slate-400">正在加载预设与破限词编辑器…</div>}>
        <TavernJailbreakEditor
          currentModelId={config.provider === 'system' ? systemModelId : config.model}
          onSamplersSynced={() => {
            const nextGen = store.getGenerationConfig();
            setGenerationConfig(nextGen);
            setPersistedGenSnapshot(JSON.stringify(nextGen));
            setAutoSwipeBlacklistText((nextGen.autoSwipeBlacklist || []).join('\n'));
            setCustomStoppingStringsText((nextGen.customStoppingStrings || []).join('\n'));
            const nextCfg = store.getTavernModelConfig();
            setConfig(nextCfg);
            setPersistedModelSnapshot(JSON.stringify(nextCfg));
            setCustomHeadersText(nextCfg.customHeaders ? JSON.stringify(nextCfg.customHeaders, null, 2) : '');
            setCustomBodyText(nextCfg.customBody ? JSON.stringify(nextCfg.customBody, null, 2) : '');
            setLogitBiasText(nextCfg.logitBias ? JSON.stringify(nextCfg.logitBias, null, 2) : '');
            setOpenRouterProvidersText((nextCfg.openRouterProviders || []).join(', '));
            setOpenRouterQuantizationsText((nextCfg.openRouterQuantizations || []).join(', '));
            setExcludeBodyParamsText((nextCfg.excludeBodyParams || []).join(', '));
          }}
        />
        </Suspense>
        <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 shadow-sm">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-800">生成预设与 Prompt 管理</h4>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                统一控制所有酒馆对话通道。角色卡主体与 App 安全边界始终保持最高优先级。
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {([
              ['creative', '创意', '更自由、更有变化'],
              ['balanced', '均衡', '推荐的日常设置'],
              ['precise', '精准', '稳定遵循设定'],
              ['longform', '长篇', '更长回复与历史'],
            ] as const).map(([presetId, label, hint]) => {
              const preset = TAVERN_GENERATION_PRESETS[presetId];
              const isSelected = generationConfig.presetId === presetId;
              return (
                <button
                  key={presetId}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => selectGenerationPreset(presetId)}
                  className={`rounded-2xl border p-3 text-left transition-all duration-200 ${
                    isSelected
                      ? 'border-pink-300 bg-gradient-to-br from-pink-50/90 to-rose-50/60 text-pink-950 shadow-sm'
                      : 'border-pink-100/80 bg-pink-50/20 text-slate-600 hover:border-pink-200 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-pink-700">{label}</span>
                    {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-pink-500 shadow-xs" />}
                  </div>
                  <span className="mt-1 block text-[10px] text-slate-500 leading-snug">{hint}</span>
                  <span className="mt-2 block font-mono text-[9px] text-pink-600/80 font-bold">
                    T {preset.temperature} · P {preset.topP} · {preset.maxTokens} tok
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-4 rounded-2xl border border-pink-100 bg-pink-50/30 p-3.5">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">温度 Temperature</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {generationConfig.temperature.toFixed(2)}
                </span>
              </div>
              <input
                aria-label="酒馆生成温度"
                type="range"
                min="0"
                max="2"
                step="0.05"
                value={generationConfig.temperature}
                onChange={(event) => updateGenerationValue('temperature', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <p className="mt-1 text-[10px] text-slate-500">越低越稳定，越高越有变化；模型自身限制仍会自动生效。</p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">采样范围 Top P</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {generationConfig.topP.toFixed(2)}
                </span>
              </div>
              <input
                aria-label="酒馆 Top P"
                type="range"
                min="0.05"
                max="1"
                step="0.05"
                value={generationConfig.topP}
                onChange={(event) => updateGenerationValue('topP', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">频率惩罚 Frequency Penalty</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {(generationConfig.frequencyPenalty ?? 0.35).toFixed(2)}
                </span>
              </div>
              <input
                aria-label="酒馆频率惩罚"
                type="range"
                min="-2"
                max="2"
                step="0.05"
                value={generationConfig.frequencyPenalty ?? 0.35}
                onChange={(event) => updateGenerationValue('frequencyPenalty', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <p className="mt-1 text-[10px] text-slate-500">支持完整 `-2.0 ~ +2.0` 范围：正值抑制高频复读，负值鼓励复用特定术语/口癖。</p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">存在感惩罚 Presence Penalty</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {(generationConfig.presencePenalty ?? 0.25).toFixed(2)}
                </span>
              </div>
              <input
                aria-label="酒馆存在感惩罚"
                type="range"
                min="-2"
                max="2"
                step="0.05"
                value={generationConfig.presencePenalty ?? 0.25}
                onChange={(event) => updateGenerationValue('presencePenalty', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <p className="mt-1 text-[10px] text-slate-500">支持完整 `-2.0 ~ +2.0` 范围：正值促使模型引入新话题与细节，负值保持聚焦当前主题。</p>
            </div>

            <details className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-2.5">
              <summary className="cursor-pointer select-none text-xs font-bold text-rose-700">
                🧪 高级采样器与路由（DRY / XTC / Adaptive-P / OpenRouter / 工具上限）
              </summary>
              <div className="mt-2.5 space-y-2.5 text-[11px]">
                <p className="text-[10px] leading-relaxed text-slate-500">
                  对齐 SillyTavern 1.16–1.18 现代采样器；设为 0 或留空则不下发（遇不支持扩展参数的接口会自动降级剔除）。
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="font-semibold text-slate-700">Top-K (0=关)</span>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      step={1}
                      value={generationConfig.topK ?? 0}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', topK: v >= 1 ? Math.min(500, Math.round(v)) : undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Min-P (0–1)</span>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.01}
                      value={generationConfig.minP ?? 0}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', minP: v > 0 ? Math.min(1, v) : undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Rep Penalty</span>
                    <input
                      type="number"
                      min={0.5}
                      max={2}
                      step={0.02}
                      value={generationConfig.repetitionPenalty ?? 1}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', repetitionPenalty: v >= 0.5 && v !== 1 ? Math.min(2, v) : undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                    />
                  </label>
                </div>

                <div className="rounded-lg border border-rose-100 bg-white/80 p-2">
                  <div className="font-semibold text-slate-700">DRY 防复读惩罚（Don't Repeat Yourself）</div>
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">倍率 (0=关)</span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step={0.05}
                        value={generationConfig.dryMultiplier ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', dryMultiplier: v > 0 ? Math.min(5, v) : undefined }));
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">底数 Base</span>
                      <input
                        type="number"
                        min={1}
                        max={4}
                        step={0.05}
                        value={generationConfig.dryBase ?? 1.75}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', dryBase: v >= 1 ? Math.min(4, v) : undefined }));
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">起罚长度</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        step={1}
                        value={generationConfig.dryAllowedLength ?? 2}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', dryAllowedLength: v >= 1 ? Math.min(20, Math.round(v)) : undefined }));
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">回看窗口</span>
                      <input
                        type="number"
                        min={0}
                        max={8192}
                        step={64}
                        value={generationConfig.dryPenaltyLastN ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', dryPenaltyLastN: v > 0 ? Math.min(8192, Math.round(v)) : undefined }));
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-rose-100 bg-white/80 p-2">
                    <div className="font-semibold text-slate-700">XTC 去套话采样</div>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">概率 (0=关)</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={generationConfig.xtcProbability ?? 0}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', xtcProbability: v > 0 ? Math.min(1, v) : undefined }));
                          }}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">阈值</span>
                        <input
                          type="number"
                          min={0}
                          max={0.5}
                          step={0.02}
                          value={generationConfig.xtcThreshold ?? 0.1}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', xtcThreshold: Number.isFinite(v) ? Math.min(0.5, Math.max(0, v)) : undefined }));
                          }}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="rounded-lg border border-rose-100 bg-white/80 p-2">
                    <div className="font-semibold text-slate-700">Adaptive-P（ST 1.16）</div>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">Target (0=关)</span>
                        <input
                          type="number"
                          min={0}
                          max={0.99}
                          step={0.05}
                          value={generationConfig.adaptiveTarget ?? 0}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', adaptiveTarget: v > 0 && v < 1 ? v : undefined }));
                          }}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">Decay</span>
                        <input
                          type="number"
                          min={0}
                          max={0.99}
                          step={0.05}
                          value={generationConfig.adaptiveDecay ?? 0.9}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', adaptiveDecay: Number.isFinite(v) ? Math.min(0.99, Math.max(0, v)) : undefined }));
                          }}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-rose-100 bg-white/80 p-2 space-y-1.5">
                  <div className="font-semibold text-slate-700">OpenRouter 供应商过滤（ST 1.17，逗号分隔）</div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">优先供应商白名单（order）</span>
                      <DelimitedListInput
                        values={generationConfig.openRouterProviders}
                        splitRegex={/[,，]+/}
                        maxItems={16}
                        maxItemLength={48}
                        onChangeValues={(list) => setGenerationConfig((prev) => ({ ...prev, openRouterProviders: list.length ? list : undefined }))}
                        placeholder="如 Anthropic, DeepInfra, Fireworks"
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">屏蔽供应商黑名单（ignore）</span>
                      <DelimitedListInput
                        values={generationConfig.openRouterIgnoreProviders}
                        splitRegex={/[,，]+/}
                        maxItems={16}
                        maxItemLength={48}
                        onChangeValues={(list) => setGenerationConfig((prev) => ({ ...prev, openRouterIgnoreProviders: list.length ? list : undefined }))}
                        placeholder="如 Azure, Novita"
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-[10px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.openRouterAllowFallbacks !== false}
                      onChange={(e) => setGenerationConfig((prev) => ({ ...prev, openRouterAllowFallbacks: e.target.checked ? undefined : false }))}
                      className="rounded accent-rose-500"
                    />
                    允许指定节点不可用时自动回退其他节点（allow_fallbacks）
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-100 bg-white/80 p-2">
                  <div>
                    <div className="font-semibold text-slate-700">工具调用最大递归轮次（ST 1.18）</div>
                    <div className="text-[10px] text-slate-500">限制单回合 MCP / 硬件工具连续调用上限，防止死循环。</div>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={generationConfig.toolCallingMaxRounds ?? 5}
                    onChange={(e) => {
                      const v = Math.min(10, Math.max(1, Math.round(Number(e.target.value) || 5)));
                      setGenerationConfig((prev) => ({ ...prev, toolCallingMaxRounds: v }));
                    }}
                    className="w-16 rounded-lg border border-rose-200 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-rose-600"
                  />
                </div>
              </div>
            </details>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">最大输出 Tokens</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {generationConfig.maxTokens} tokens
                </span>
              </div>
              <input
                aria-label="酒馆最大输出 Tokens"
                type="range"
                min="128"
                max="65536"
                step="64"
                value={generationConfig.maxTokens}
                onChange={(event) => updateGenerationValue('maxTokens', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {[2048, 4096, 8192, 16384, 32768, 65536].map((presetTok) => (
                  <button
                    key={presetTok}
                    type="button"
                    onClick={() => updateGenerationValue('maxTokens', presetTok)}
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-bold transition ${
                      generationConfig.maxTokens === presetTok
                        ? 'bg-pink-500 text-white'
                        : 'border border-pink-200 bg-white text-pink-700 hover:bg-pink-50'
                    }`}
                  >
                    {presetTok >= 1024 ? `${Math.round(presetTok / 1024)}K` : presetTok}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="tavern-context-window" className="block text-xs font-semibold text-slate-700">模型上下文上限</label>
              <select
                id="tavern-context-window"
                aria-label="酒馆模型上下文上限"
                value={generationConfig.contextWindowTokens}
                onChange={(event) => updateGenerationValue('contextWindowTokens', Number(event.target.value))}
                className="mt-1.5 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
              >
                {[8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576].map((tokens) => (
                  <option key={tokens} value={tokens}>
                    {tokens >= 1048576 ? '1,048,576 tokens (1M 上下文)' : `${tokens.toLocaleString()} tokens (${(tokens / 1024).toFixed(0)}K)`}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-500">选择当前模型支持的上下文长度（如 DeepSeek/Claude/Qwen 支持 64K~128K+），系统会自动预留输出空间并按需容纳更多历史消息与世界书。</p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">历史消息安全扫描上限</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {generationConfig.historyMessages} 条
                </span>
              </div>
              <input
                aria-label="酒馆历史消息安全上限"
                type="range"
                min="20"
                max="2000"
                step="20"
                value={generationConfig.historyMessages}
                onChange={(event) => updateGenerationValue('historyMessages', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <p className="mt-1 text-[10px] text-slate-500">结合 128K~1M 长上下文模型（如火山豆包 1M、Kimi 1M），可安全容纳上千条历史对话，让长剧本超强连贯不失忆。</p>
            </div>
            <div className="space-y-2 rounded-xl border border-pink-100/80 bg-pink-50/30 p-3">
              <div className="text-[11px] font-bold text-slate-700">SillyTavern 1.19 输出与思维链控制</div>
              <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.trimIncompleteSentences === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    trimIncompleteSentences: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-pink-500"
                />
                自动修剪截断半句（trim_sentences：输出撞到 maxTokens 时回退到上一个完整句号）
              </label>
              <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.reasoningAddToPrompts === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    reasoningAddToPrompts: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-purple-500"
                />
                思维链回传 Prompt（将最近 N 轮助手 &lt;think&gt; 带回上下文，增强推理连贯性）
              </label>
              {generationConfig.reasoningAddToPrompts && (
                <div className="flex flex-wrap items-center gap-2 pl-5 text-[10px] text-slate-600">
                  <span>回传最近轮数：</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={generationConfig.reasoningMaxAdditions ?? 1}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      reasoningMaxAdditions: Math.min(10, Math.max(1, Math.round(Number(event.target.value) || 1))),
                    }))}
                    className="w-16 rounded-lg border border-purple-200 bg-white px-2 py-0.5 text-center font-mono text-xs text-slate-800"
                  />
                  <span className="text-slate-400">轮（1-10）</span>
                  <label className="inline-flex items-center gap-1 ml-1">
                    <span>分隔符 (separator)：</span>
                    <input
                      type="text"
                      maxLength={32}
                      value={generationConfig.reasoningSeparator ?? ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        reasoningSeparator: event.target.value || undefined,
                      }))}
                      placeholder="默认换行"
                      className="w-24 rounded-lg border border-purple-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-800"
                    />
                  </label>
                </div>
              )}
              <div className="space-y-1.5 rounded-xl border border-purple-100 bg-purple-50/35 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[10px] font-bold text-purple-900">🧠 思考起手预填（reasoning.prefill）</span>
                  <div className="flex items-center gap-1">
                    {([
                      ['<think>\n', '<think>'],
                      ['<thinking>\n', '<thinking>'],
                      ['', '清空'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setGenerationConfig((prev) => ({
                          ...prev,
                          reasoningPrefill: val || undefined,
                        }))}
                        className="rounded-md border border-purple-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-purple-700 hover:bg-purple-100"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  value={generationConfig.reasoningPrefill || ''}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    reasoningPrefill: event.target.value ? event.target.value.slice(0, 500) : undefined,
                  }))}
                  placeholder="留空关闭；如 <think>（破甲预设无显式预填时作为推理起手引导）"
                  className="w-full rounded-lg border border-purple-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-800 outline-none focus:border-purple-400"
                />
              </div>
              <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.autoContinueEnabled === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    autoContinueEnabled: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-rose-500"
                />
                长文自动续写（auto_continue：输出截断或低于目标字数时自动无缝续写）
              </label>
              {generationConfig.autoContinueEnabled && (
                <div className="flex flex-wrap items-center gap-3 pl-5 text-[10px] text-slate-600">
                  <label className="flex items-center gap-1">
                    <span>目标字数：</span>
                    <input
                      type="number"
                      min={0}
                      max={4000}
                      step={100}
                      value={generationConfig.autoContinueTargetChars ?? 0}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        autoContinueTargetChars: Math.min(4000, Math.max(0, Math.round(Number(event.target.value) || 0))),
                      }))}
                      className="w-20 rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-center font-mono text-xs text-slate-800"
                    />
                    <span className="text-slate-400">（0=仅截断时）</span>
                  </label>
                  <label className="flex items-center gap-1">
                    <span>最多续写：</span>
                    <input
                      type="number"
                      min={1}
                      max={3}
                      value={generationConfig.autoContinueMaxSteps ?? 2}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        autoContinueMaxSteps: Math.min(3, Math.max(1, Math.round(Number(event.target.value) || 2))),
                      }))}
                      className="w-14 rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-center font-mono text-xs text-slate-800"
                    />
                    <span className="text-slate-400">轮</span>
                  </label>
                </div>
              )}

              <div className="mt-2 space-y-2 border-t border-rose-200/70 pt-2">
                <span className="block text-[10px] font-black text-rose-800">续写、空发送与阅读体验（ST 1.19）</span>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.continuePrefill === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      continuePrefill: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  续写使用末尾预填（continue_prefill：直接将未完成回复作为 assistant 预填，不额外追加催促消息）
                </label>
                <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-600">
                  <label className="flex items-center gap-1.5">
                    <span>续写拼接分隔符：</span>
                    <select
                      value={generationConfig.continuePostfix || 'none'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        continuePostfix: event.target.value as TavernGenerationConfig['continuePostfix'],
                      }))}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-800"
                    >
                      <option value="none">紧接无缝拼接</option>
                      <option value="space">空格</option>
                      <option value="newline">单换行 (\n)</option>
                      <option value="double_newline">分段双换行 (\n\n)</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600">
                  <label className="flex items-center gap-1.5">
                    <span>空输入框点击发送：</span>
                    <select
                      value={generationConfig.sendIfEmptyMode || 'off'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        sendIfEmptyMode: event.target.value as TavernGenerationConfig['sendIfEmptyMode'],
                      }))}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-800"
                    >
                      <option value="off">关闭（默认）</option>
                      <option value="nudge">发送自定义推进语</option>
                      <option value="silent">静默推进剧情（不插用户气泡）</option>
                      <option value="continue">续写最后一条 AI 回复（continue_on_send）</option>
                    </select>
                  </label>
                  {generationConfig.sendIfEmptyMode === 'nudge' && (
                    <input
                      type="text"
                      value={generationConfig.sendIfEmptyText ?? '[Continue]'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        sendIfEmptyText: event.target.value,
                      }))}
                      placeholder="[Continue]"
                      className="w-36 rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[10px] text-slate-800"
                    />
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2">
                  <label className="block text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">全局默认续写指令（预设未配时兜底）</span>
                    <input
                      type="text"
                      maxLength={1500}
                      value={generationConfig.customContinuePrompt ?? ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        customContinuePrompt: event.target.value || undefined,
                      }))}
                      placeholder="留空用内置默认；支持 {{char}} / {{user}}"
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[10px] text-slate-800 placeholder-slate-400"
                    />
                  </label>
                  <label className="block text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">全局默认「代我回复」指令（Impersonate 兜底）</span>
                    <input
                      type="text"
                      maxLength={1500}
                      value={generationConfig.customImpersonationPrompt ?? ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        customImpersonationPrompt: event.target.value || undefined,
                      }))}
                      placeholder="留空用内置默认；支持 {{char}} / {{user}}"
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[10px] text-slate-800 placeholder-slate-400"
                    />
                  </label>
                  <label className="block text-[10px] text-slate-600 sm:col-span-2">
                    <span className="font-semibold text-slate-700">「代我回复」开头预填（ST 1.19 assistant_impersonation）</span>
                    <input
                      type="text"
                      maxLength={1000}
                      value={generationConfig.assistantImpersonationPrefill ?? ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        assistantImpersonationPrefill: event.target.value || undefined,
                      }))}
                      placeholder="例如：*我微微一笑，看着{{char}}说：“  （留空则自由发挥）"
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[10px] text-slate-800 placeholder-slate-400"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[10px] text-slate-600 sm:col-span-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.impersonateLastUserPrefix === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        impersonateLastUserPrefix: event.target.checked ? true : undefined,
                      }))}
                      className="rounded accent-rose-500"
                    />
                    <span className="font-semibold text-slate-700">代写保留草稿前缀（ST 1.18 Last User Message Prefix）</span>
                    <span className="text-slate-400">输入框已有半句时，代写自动接着往下续写</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-2 rounded-xl border border-rose-100/80 bg-white/80 p-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                      <span>单次并行生成候选数（ST n）</span>
                      <span className="font-mono text-rose-600">{generationConfig.candidateCount ?? 1} 条</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((count) => {
                        const active = (generationConfig.candidateCount ?? 1) === count;
                        return (
                          <button
                            key={count}
                            type="button"
                            onClick={() => setGenerationConfig((prev) => ({
                              ...prev,
                              candidateCount: count > 1 ? count : undefined,
                            }))}
                            className={`rounded-lg border py-1 text-[10px] font-black transition ${
                              active
                                ? 'border-rose-400 bg-rose-500 text-white'
                                : 'border-rose-100 bg-white text-slate-600 hover:border-rose-300'
                            }`}
                          >
                            {count === 1 ? '1 (默认)' : `${count} 条`}
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-[8.5px] text-slate-400">设为 2~4 时每次发送自动并行生成多条 Swipe 候选取用（附魔硬件卡除外）</div>
                  </div>
                  <label className="block space-y-1 text-[10px] text-slate-600">
                    <div className="flex items-center justify-between font-semibold text-slate-700">
                      <span>首屏默认渲染楼层（chat_truncation）</span>
                      <span className="font-mono text-rose-600">{generationConfig.chatDisplayTruncation ?? 50} 层</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={500}
                      step={10}
                      value={generationConfig.chatDisplayTruncation ?? 50}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        chatDisplayTruncation: Number(event.target.value),
                      }))}
                      className="w-full accent-rose-500"
                    />
                    <div className="text-[8.5px] text-slate-400">数值越小长对话越省内存流畅，更早消息可点顶部按钮随时展开</div>
                  </label>
                  <label className="block space-y-1 text-[10px] text-slate-600 sm:col-span-2">
                    <div className="flex items-center justify-between font-semibold text-slate-700">
                      <span>多世界书全局总预算封顶（ST world_info_budget_cap）</span>
                      <span className="font-mono text-rose-600">
                        {generationConfig.worldbookGlobalTokenCap ? `${generationConfig.worldbookGlobalTokenCap} Tokens` : '不限（按各书独立预算）'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={16384}
                      step={512}
                      value={generationConfig.worldbookGlobalTokenCap ?? 0}
                      onChange={(event) => {
                        const v = Number(event.target.value);
                        setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookGlobalTokenCap: v > 0 ? v : undefined,
                        }));
                      }}
                      className="w-full accent-rose-500"
                    />
                    <div className="text-[8.5px] text-slate-400">同时启用多本共享世界书时防止设定挤爆对话历史（标有「免预算」的核心条目仍受保护）</div>
                  </label>
                  <label className="block space-y-1 text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">立绘情绪识别引擎（ST expressions）</span>
                    <select
                      value={generationConfig.emotionClassifierMode || 'local'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        emotionClassifierMode: event.target.value === 'llm' ? 'llm' : undefined,
                      }))}
                      className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700"
                    >
                      <option value="local">本地关键词/标签极速识别（默认，零额外消耗）</option>
                      <option value="llm">AI 语义单字精准分类（适合文言/含蓄描写）</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">默认兜底表情（fallback_expression）</span>
                    <select
                      value={generationConfig.fallbackEmotion || 'neutral'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        fallbackEmotion: event.target.value === 'neutral' ? undefined : event.target.value as TavernGenerationConfig['fallbackEmotion'],
                      }))}
                      className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700"
                    >
                      <option value="neutral">😐 平静 / 默认</option>
                      <option value="smile">😊 微笑 / 愉悦</option>
                      <option value="blush">😳 害羞 / 脸红</option>
                      <option value="smug">😏 戏谑 / 坏笑</option>
                      <option value="sad">🥺 委屈 / 泪光</option>
                      <option value="angry">😠 薄怒 / 严厉</option>
                      <option value="shocked">😲 震惊 / 错愕</option>
                      <option value="aroused">🥵 动情 / 沉沦</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-1.5 pt-0.5 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.quickContinue === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        quickContinue: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    输入栏常驻一键「续写」按钮（quick_continue）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.quickImpersonate === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        quickImpersonate: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    输入栏常驻一键「代写」按钮（quick_impersonate）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.continueOnSend === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        continueOnSend: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    空输入框发送/回车自动触发「继续续写」（ST continue_on_send，单手追更）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.enableMdHotkeys !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        enableMdHotkeys: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    输入框 Markdown 快捷键（Ctrl+B/I/U/K/Shift+~）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.reasoningAutoExpand === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        reasoningAutoExpand: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    思维链思考块默认展开（reasoning.auto_expand）
                  </label>
                  <div className="sm:col-span-2 rounded-2xl border border-indigo-100 bg-indigo-50/45 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] font-black text-indigo-800">🧠 思考链自定义模板与上下文回灌（ST staging）</span>
                      <label className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600">
                        <span>回灌轮数</span>
                        <select
                          value={reasoningTemplate.includeInContextDepth}
                          onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ includeInContextDepth: Number(e.target.value) }))}
                          className="rounded-lg border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-indigo-700"
                        >
                          <option value={0}>不回灌</option>
                          <option value={1}>最近 1 轮</option>
                          <option value={2}>最近 2 轮</option>
                          <option value={3}>最近 3 轮</option>
                          <option value={5}>最近 5 轮</option>
                          <option value={10}>最近 10 轮</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-slate-700">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={reasoningTemplate.autoParse !== false}
                          onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ autoParse: e.target.checked }))}
                          className="h-3.5 w-3.5 rounded accent-indigo-600"
                        />
                        自动解析思考标签（auto_parse）
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={reasoningTemplate.showHidden === true}
                          onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ showHidden: e.target.checked }))}
                          className="h-3.5 w-3.5 rounded accent-indigo-600"
                        />
                        保留空思考块占位（show_hidden）
                      </label>
                      <label className="inline-flex items-center gap-1 text-[9.5px] font-bold text-slate-600">
                        <span>分隔符</span>
                        <select
                          aria-label="思考块与正文分隔符"
                          value={reasoningTemplate.separator ?? '\n'}
                          onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ separator: e.target.value }))}
                          className="rounded-lg border border-indigo-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] text-indigo-700"
                        >
                          <option value={'\n'}>单换行 (\n · 默认)</option>
                          <option value={'\n\n'}>双换行 (\n\n)</option>
                          <option value={' '}>空格</option>
                          <option value={''}>紧密无间隔</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={reasoningTemplate.presetId}
                        onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ presetId: e.target.value as TavernReasoningPresetId }))}
                        className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-700 outline-none"
                      >
                        <option value="auto">自动按模型匹配（DeepSeek/Qwen/Gemini/Claude/Gemma 4/Harmony）</option>
                        <option value="think_xml">XML &lt;think&gt;...&lt;/think&gt;</option>
                        <option value="thought_xml">XML &lt;thought&gt;...&lt;/thought&gt;</option>
                        <option value="gemma4">Gemma 4 (&lt;|channel&gt;thought...&lt;channel|&gt;)</option>
                        <option value="openai_harmony">OpenAI Harmony (&lt;|channel|&gt;analysis → final)</option>
                        <option value="zh_bracket">中文方括号 [思考]...[/思考]</option>
                        <option value="custom">自定义起止标签</option>
                      </select>
                      {reasoningTemplate.presetId === 'custom' && (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={reasoningTemplate.prefix}
                            onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ prefix: e.target.value }))}
                            placeholder="起始标签"
                            className="w-24 rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                          />
                          <span className="text-[10px] text-slate-400">~</span>
                          <input
                            type="text"
                            value={reasoningTemplate.suffix}
                            onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ suffix: e.target.value }))}
                            placeholder="结束标签"
                            className="w-24 rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.showMessageTokenCount !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        showMessageTokenCount: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    消息底部显示估算 Token 数与生成耗时（message_token_count_enabled）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.touchSwipeGestures !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        touchSwipeGestures: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    最后一条 AI 气泡左右滑动切换候选回复 / 左滑触发重生成（Touch Swipe Gestures）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.doubleTapEditMessage !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        doubleTapEditMessage: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    双击消息气泡正文直接进入编辑模式（Double-Tap Quick Edit）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.collapseLongOldMessages !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        collapseLongOldMessages: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    自动折叠历史超长楼层（&gt;1200 字的普通／沉浸正文可一键展开；HTML 沙盒卡除外）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.collapseCodeBlocks === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        collapseCodeBlocks: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    长代码块默认折叠（ST collapse_code_blocks：超过 6 行的代码/JSON 块自带展开与复制栏）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.expandMessageActions === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        expandMessageActions: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    常驻展开气泡扩展操作栏（ST expand_message_actions：免点 ⋯ 直达编辑/收藏/分支等）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.streamFadeIn === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        streamFadeIn: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    流式回复柔和淡入动效（stream_fade_in，自动尊重系统减弱动画偏好）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      defaultChecked={isTavernHapticsEnabled()}
                      onChange={(event) => {
                        setTavernHapticsEnabled(event.target.checked);
                        if (event.target.checked) HapticEngine.light();
                      }}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    手机机身触觉震动反馈（滑动切 Swipe、急停重击、微脉冲同步震动）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.worldInfoOverflowAlert !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        worldInfoOverflowAlert: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    世界书预算溢出告警条（条目超出 Token 预算被裁切时弹出提醒，ST world_info_overflow_alert）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.multiBubbleImMode === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        multiBubbleImMode: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    💬 即时聊天连发多气泡展示（按空行将 AI 普通多段回复拆为连续短气泡，不改动历史）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.autoGenerateInlineSceneImages === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        autoGenerateInlineSceneImages: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    🎨 检测到 AI 正文内嵌 [IMG: ...] / &lt;scene_img&gt; 标签时自动调用生图（关闭时仍可手点卡片生图）
                  </label>

                  <div className="sm:col-span-2 grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-2xl border border-pink-100 bg-pink-50/35 p-2.5">
                    <label className="text-[10px] font-bold text-slate-700">
                      玩家发言宏展开（ST replace_macro_in_input）
                      <select
                        value={generationConfig.expandUserInputMacros || 'off'}
                        onChange={(e) => {
                          const v = e.target.value as 'off' | 'prompt_only' | 'display_and_prompt';
                          setGenerationConfig((prev) => ({ ...prev, expandUserInputMacros: v === 'off' ? undefined : v }));
                        }}
                        className="mt-1 w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                      >
                        <option value="off">关闭（玩家消息保持原文）</option>
                        <option value="prompt_only">仅发送给模型时展开（界面保留原宏）</option>
                        <option value="display_and_prompt">展示与发送同步展开（如 {'{{roll::1d20}}'}）</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-bold text-slate-700">
                      🚩 定时无感检查点间隔（Auto-Checkpoint）
                      <select
                        value={generationConfig.autoCheckpointInterval ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, autoCheckpointInterval: v >= 5 ? v : undefined }));
                        }}
                        className="mt-1 w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                      >
                        <option value={0}>关闭（仅手动打存档点）</option>
                        <option value={10}>每 10 轮自动保存检查点</option>
                        <option value={15}>每 15 轮自动保存检查点</option>
                        <option value={20}>每 20 轮自动保存检查点</option>
                        <option value={30}>每 30 轮自动保存检查点</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-bold text-slate-700 sm:col-span-2">
                      📜 Story String / Context Template 角色设定拼装模板
                      <select
                        value={generationConfig.storyStringTemplateId || 'default'}
                        onChange={(e) => {
                          const v = e.target.value as TavernStoryStringTemplateId;
                          setGenerationConfig((prev) => ({ ...prev, storyStringTemplateId: v === 'default' ? undefined : v }));
                        }}
                        className="mt-1 w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                      >
                        {TAVERN_STORY_STRING_PRESETS.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>{tpl.name} — {tpl.description}</option>
                        ))}
                        <option value="custom">自定义 Story String 模板…</option>
                      </select>
                    </label>
                    {generationConfig.storyStringTemplateId === 'custom' && (
                      <textarea
                        rows={4}
                        value={generationConfig.customStoryStringTemplate || TAVERN_STORY_STRING_PRESETS[0].template}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          customStoryStringTemplate: e.target.value.slice(0, 3000),
                        }))}
                        placeholder="支持 {{#if description}}...{{/if}}、{{char}}、{{user}}、{{personality}}、{{scenario}}、{{persona}}、{{mesExamples}}"
                        className="sm:col-span-2 w-full rounded-xl border border-pink-200 bg-white p-2 font-mono text-[10px] text-slate-800 outline-none focus:border-pink-400"
                      />
                    )}
                  </div>
                  {/* Wave 33: ST 1.19 官方系统提示词 & 采样器一键预设库 */}
                  <div className="sm:col-span-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2" data-st-official-presets-panel="true">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-black text-indigo-900">📚 ST 1.19 官方采样器 &amp; 系统提示词一键模板库</span>
                      <span className="text-[9px] font-bold text-indigo-500">一键应用</span>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9.5px] font-bold text-slate-500">采样器预设（textgen 官方）</div>
                      <div className="flex flex-wrap gap-1.5">
                        {ST_OFFICIAL_SAMPLER_PRESETS.map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            title={sp.description}
                            onClick={() => {
                              setGenerationConfig((prev) => ({
                                ...prev,
                                presetId: 'custom',
                                temperature: sp.temperature,
                                topP: sp.topP,
                                frequencyPenalty: sp.frequencyPenalty,
                                presencePenalty: sp.presencePenalty,
                              }));
                              HapticEngine.light();
                            }}
                            className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-indigo-800 hover:bg-indigo-100 active:scale-95 transition"
                          >
                            {sp.name} ({sp.temperature})
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9.5px] font-bold text-slate-500">系统提示词预设（sysprompt 官方，一键写入并启用破甲预设库）</div>
                      <div className="flex flex-wrap gap-1.5">
                        {ST_OFFICIAL_SYSPROMPT_PRESETS.map((sys) => (
                          <button
                            key={sys.id}
                            type="button"
                            title={sys.description}
                            onClick={() => {
                              const jb = loadTavernJailbreakConfig();
                              const presetId = `st_official_${sys.id}`;
                              const nextPreset = {
                                id: presetId,
                                name: `ST 官方 · ${sys.name}`,
                                description: sys.description,
                                enabled: true,
                                postProcessing: 'semi_strict' as const,
                                entries: [{
                                  id: `${presetId}_main`,
                                  name: sys.name,
                                  enabled: true,
                                  role: 'system' as const,
                                  position: 'before_system' as const,
                                  depth: 0,
                                  order: 1,
                                  content: sys.content,
                                }],
                              };
                              const exists = jb.presets.some((p) => p.id === presetId);
                              const nextPresets = exists
                                ? jb.presets.map((p) => (p.id === presetId ? nextPreset : p))
                                : [nextPreset, ...jb.presets];
                              saveTavernJailbreakConfig({
                                ...jb,
                                enabled: true,
                                activePresetId: presetId,
                                presets: nextPresets,
                              });
                              HapticEngine.successTada();
                              alert(`已启用 ST 官方系统提示词模板「${sys.name}」（可在「预设」页进一步微调）`);
                            }}
                            className="rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-pink-700 hover:bg-pink-50 active:scale-95 transition"
                          >
                            {sys.badge} · {sys.name.split(' (')[0]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {/* Wave 38: ST Master Import / Export 调教组合包 */}
                  <details className="sm:col-span-2 rounded-2xl border border-violet-200/80 bg-violet-50/40 px-3 py-2.5">
                    <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-[11px] font-black text-violet-900">
                      <span>📦 ST Master 调教组合包（一键打包导出 / 勾选合并导入）</span>
                      <span className="text-[9.5px] font-semibold text-violet-500">采样 + 破甲 + 思维链 + 全局正则 + QR</span>
                    </summary>
                    <div className="mt-2.5 space-y-2.5">
                      <p className="text-[10px] text-slate-600">
                        将当前酒馆全部核心调教配置打包为单份 <code>.json</code>，支持分享或跨设备迁移；导入前可逐项预览并只勾选需要合并的模块，未勾选项完全保留原状。
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const bundle = buildTavernMasterBundle({
                                generation: generationConfig,
                                jailbreak: loadTavernJailbreakConfig(),
                                reasoning: loadTavernReasoningTemplateConfig(),
                                regex: loadGlobalStRegexScripts(),
                                quickReplies: loadTavernQuickReplySets(),
                              });
                              const json = serializeTavernMasterBundle(bundle);
                              await exportTextFile(`phantouch-master-bundle-${new Date().toISOString().slice(0, 10)}.json`, json, {
                                dialogTitle: '导出 ST Master 调教组合包',
                              });
                              setMasterBundleNotice('🎉 已导出 ST Master 调教组合包（含采样、破甲、思维链、全局正则与 Quick Replies）');
                              HapticEngine.successTada();
                            } catch (err) {
                              setMasterBundleNotice(err instanceof Error ? err.message : '组合包导出失败');
                            }
                          }}
                          className="rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-violet-700 active:scale-95 transition"
                        >
                          ⬇️ 一键导出 Master 组合包 (.json)
                        </button>
                        <label className="cursor-pointer rounded-xl border border-violet-200 bg-white px-3 py-1.5 text-[10px] font-black text-violet-700 hover:bg-violet-50 transition">
                          ⬆️ 选择组合包文件预览导入
                          <input
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const text = await file.text();
                                const parsed = parseTavernMasterBundle(text);
                                if (!parsed.ok) {
                                  setMasterBundlePreview(null);
                                  setMasterBundleNotice(`❌ ${parsed.error}`);
                                  return;
                                }
                                setMasterBundlePreview(parsed);
                                setMasterBundleSelection({
                                  generation: parsed.availableSections.includes('generation'),
                                  jailbreak: parsed.availableSections.includes('jailbreak'),
                                  reasoning: parsed.availableSections.includes('reasoning'),
                                  regex: parsed.availableSections.includes('regex'),
                                  quickReplies: parsed.availableSections.includes('quickReplies'),
                                });
                                setMasterBundleNotice(`已解析组合包「${parsed.bundle.name}」，请勾选要合并的模块后点击确认`);
                              } catch (err) {
                                setMasterBundleNotice(err instanceof Error ? err.message : '读取组合包文件失败');
                              } finally {
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={masterBundlePaste}
                          onChange={(e) => setMasterBundlePaste(e.target.value)}
                          placeholder="或直接粘贴 Master 组合包 JSON 文本后点击解析…"
                          className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-700 outline-none focus:border-violet-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = parseTavernMasterBundle(masterBundlePaste);
                            if (!parsed.ok) {
                              setMasterBundlePreview(null);
                              setMasterBundleNotice(`❌ ${parsed.error}`);
                              return;
                            }
                            setMasterBundlePreview(parsed);
                            setMasterBundleSelection({
                              generation: parsed.availableSections.includes('generation'),
                              jailbreak: parsed.availableSections.includes('jailbreak'),
                              reasoning: parsed.availableSections.includes('reasoning'),
                              regex: parsed.availableSections.includes('regex'),
                              quickReplies: parsed.availableSections.includes('quickReplies'),
                            });
                            setMasterBundleNotice(`已解析组合包「${parsed.bundle.name}」，请勾选要合并的模块后点击确认`);
                          }}
                          disabled={!masterBundlePaste.trim()}
                          className="shrink-0 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-violet-700 hover:bg-violet-50 disabled:opacity-40"
                        >
                          解析粘贴
                        </button>
                      </div>
                      {masterBundlePreview && (
                        <div className="rounded-xl border border-violet-200 bg-white p-2.5 space-y-2">
                          <div className="text-[10.5px] font-black text-slate-800">
                            待导入组合包：{masterBundlePreview.bundle.name}
                          </div>
                          <div className="flex flex-wrap gap-2 text-[10px]">
                            {([
                              ['generation', '🎛️ 采样与生成参数', masterBundlePreview.summary.hasGeneration],
                              ['jailbreak', `🛡️ 破甲预设 (${masterBundlePreview.summary.jailbreakPresetCount})`, masterBundlePreview.availableSections.includes('jailbreak')],
                              ['reasoning', '🧠 思维链模板', masterBundlePreview.summary.hasReasoning],
                              ['regex', `🧩 全局正则 (${masterBundlePreview.summary.regexCount} 条)`, masterBundlePreview.availableSections.includes('regex')],
                              ['quickReplies', `⚡ Quick Replies (${masterBundlePreview.summary.quickReplySetCount} 组)`, masterBundlePreview.availableSections.includes('quickReplies')],
                            ] as const).map(([key, label, available]) => (
                              <label
                                key={key}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
                                  available
                                    ? 'cursor-pointer border-violet-200 bg-violet-50/50 text-slate-800'
                                    : 'opacity-40 border-slate-200 bg-slate-50 text-slate-400'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!available}
                                  checked={available && masterBundleSelection[key]}
                                  onChange={(e) => setMasterBundleSelection((prev) => ({ ...prev, [key]: e.target.checked }))}
                                  className="h-3 w-3 accent-violet-600"
                                />
                                <span className="font-bold">{label}</span>
                              </label>
                            ))}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const b = masterBundlePreview.bundle;
                                const applied: string[] = [];
                                if (masterBundleSelection.generation && b.generation) {
                                  const nextGen = { ...generationConfig, ...b.generation };
                                  const savedGen = store.saveGenerationConfig(nextGen) || nextGen;
                                  setGenerationConfig(savedGen);
                                  setPersistedGenSnapshot(JSON.stringify(savedGen));
                                  setAutoSwipeBlacklistText((savedGen.autoSwipeBlacklist || []).join('\n'));
                                  setCustomStoppingStringsText((savedGen.customStoppingStrings || []).join('\n'));
                                  applied.push('采样参数');
                                }
                                if (masterBundleSelection.jailbreak && b.jailbreak) {
                                  const curJb = loadTavernJailbreakConfig();
                                  const incomingIds = new Set((b.jailbreak.presets || []).map((p) => p.id));
                                  const mergedPresets = [
                                    ...(b.jailbreak.presets || []),
                                    ...curJb.presets.filter((p) => !incomingIds.has(p.id)),
                                  ];
                                  saveTavernJailbreakConfig({
                                    ...curJb,
                                    ...b.jailbreak,
                                    presets: mergedPresets,
                                  });
                                  applied.push(`破甲预设 ${b.jailbreak.presets?.length || 0} 套`);
                                }
                                if (masterBundleSelection.reasoning && b.reasoning) {
                                  setReasoningTemplate(saveTavernReasoningTemplateConfig(b.reasoning));
                                  applied.push('思维链模板');
                                }
                                if (masterBundleSelection.regex && Array.isArray(b.regex)) {
                                  const merged = mergeMasterBundleRegexScripts(loadGlobalStRegexScripts(), b.regex);
                                  saveGlobalStRegexScripts(merged);
                                  applied.push(`全局正则 ${b.regex.length} 条`);
                                }
                                if (masterBundleSelection.quickReplies && Array.isArray(b.quickReplies)) {
                                  const merged = mergeMasterBundleQuickReplySets(loadTavernQuickReplySets(), b.quickReplies);
                                  saveTavernQuickReplySets(merged);
                                  applied.push(`Quick Replies ${b.quickReplies.length} 组`);
                                }
                                setMasterBundlePreview(null);
                                setMasterBundlePaste('');
                                setMasterBundleNotice(applied.length > 0
                                  ? `✅ 已按勾选合并导入：${applied.join('、')}`
                                  : '未勾选任何模块，未做修改');
                                HapticEngine.successTada();
                              }}
                              className="rounded-xl bg-emerald-600 px-3 py-1 text-[10px] font-black text-white hover:bg-emerald-700"
                            >
                              确认按勾选合并
                            </button>
                            <button
                              type="button"
                              onClick={() => setMasterBundlePreview(null)}
                              className="rounded-xl border border-slate-200 px-2.5 py-1 text-[10px] font-bold text-slate-500 hover:bg-slate-50"
                            >
                              取消
                            </button>
                          </div>
                        </div>
                      )}
                      {masterBundleNotice && (
                        <div className="rounded-xl border border-violet-200 bg-white/90 px-2.5 py-1.5 text-[10px] font-bold text-violet-800">
                          {masterBundleNotice}
                        </div>
                      )}
                    </div>
                  </details>
                  {/* Wave 42: ST User Settings Snapshots 全栈工作区快照 */}
                  <details className="sm:col-span-2 rounded-2xl border border-teal-200/80 bg-teal-50/40 px-3 py-2.5">
                    <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-[11px] font-black text-teal-900">
                      <span>🎛️ 全栈工作区快照（ST Settings Snapshots · {workspaceSnapshots.length} 套）</span>
                      <span className="text-[9.5px] font-semibold text-teal-600">破甲 + 采样 + 叙事格式 + 翻译 一键切换</span>
                    </summary>
                    <div className="mt-2.5 space-y-2.5 text-[10px]">
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_1fr_auto]">
                        <input
                          type="text"
                          value={wsNameDraft}
                          onChange={(e) => setWsNameDraft(e.target.value)}
                          placeholder="快照名（如 日系Gal / 暗黑长篇 / 英语润色）"
                          className="rounded-xl border border-teal-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-teal-400"
                        />
                        <input
                          type="text"
                          value={wsNoteDraft}
                          onChange={(e) => setWsNoteDraft(e.target.value)}
                          placeholder="备注（可选）"
                          className="rounded-xl border border-teal-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-teal-400"
                        />
                        <button
                          type="button"
                          disabled={!wsNameDraft.trim()}
                          onClick={() => {
                            const jb = loadTavernJailbreakConfig();
                            const tr = loadTavernTranslationConfig();
                            const result = tryUpsertTavernWorkspaceSnapshot(workspaceSnapshots, {
                              name: wsNameDraft.trim(),
                              note: wsNoteDraft.trim() || undefined,
                              jailbreakEnabled: jb.enabled,
                              jailbreakActivePresetId: jb.activePresetId,
                              generationConfig: { ...generationConfig },
                              translationConfig: tr,
                            });
                            if (!result.ok) { setWsNotice('快照未能落盘，已保留名称和备注，请重试'); return; }
                            setWorkspaceSnapshots(result.snapshots);
                            setWsNotice(`✅ 已保存工作区快照「${wsNameDraft.trim()}」（含当前破甲、采样、Story String 与翻译配置）`);
                            setWsNameDraft('');
                            setWsNoteDraft('');
                            HapticEngine.successTada();
                          }}
                          className="rounded-xl bg-teal-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-teal-700 disabled:opacity-40 active:scale-95"
                        >
                          保存当前状态
                        </button>
                      </div>
                      {workspaceSnapshots.length > 0 && (
                        <div className="space-y-1.5">
                          {workspaceSnapshots.map((snap) => (
                            <div
                              key={snap.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200/80 bg-white px-2.5 py-1.5"
                            >
                              <div className="min-w-0">
                                <div className="font-black text-slate-800">{snap.name}</div>
                                <div className="text-[9px] text-slate-500">
                                  {snap.note ? `${snap.note} · ` : ''}
                                  破甲:{snap.jailbreakEnabled ? '开' : '关'} · 翻译:{snap.translationConfig.enabled ? '开' : '关'} · {new Date(snap.savedAt).toLocaleDateString()}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const curJb = loadTavernJailbreakConfig();
                                    const presetId = snap.jailbreakActivePresetId;
                                    if (snap.jailbreakEnabled && presetId && !curJb.presets.some((p) => p.id === presetId)) {
                                      setWsNotice('快照引用的预设已不存在，未切换');
                                      return;
                                    }
                                    // The snapshot owns these generation fields. Omitted optional values must be cleared.
                                    const nextGen = store.saveGenerationConfig(snap.generationConfig);
                                    if (!nextGen) { setWsNotice('生成设置未能落盘，未切换快照'); return; }
                                    setGenerationConfig(nextGen);
                                    setPersistedGenSnapshot(JSON.stringify(nextGen));
                                    setAutoSwipeBlacklistText((nextGen.autoSwipeBlacklist || []).join('\n'));
                                    setCustomStoppingStringsText((nextGen.customStoppingStrings || []).join('\n'));
                                    const presetSaved = trySaveTavernJailbreakConfig({
                                      ...curJb, enabled: snap.jailbreakEnabled, activePresetId: presetId,
                                    }).persisted;
                                    const translationSaved = tryReplaceTavernTranslationConfig(snap.translationConfig);
                                    if (!presetSaved || !translationSaved) {
                                      setWsNotice('只恢复了部分设置：' + [!presetSaved ? '预设' : '', !translationSaved ? '翻译' : ''].filter(Boolean).join('、') + '未能落盘');
                                      return;
                                    }
                                    setWsNotice('🎛️ 已切换至工作区快照「' + snap.name + '」');
                                    HapticEngine.successTada();
                                  }}
                                  className="rounded-lg bg-teal-600 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-teal-700"
                                >
                                  一键切换
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确定删除工作区快照「${snap.name}」吗？`)) return;
                                    const result = tryDeleteTavernWorkspaceSnapshot(workspaceSnapshots, snap.id);
                                    if (!result.ok) { setWsNotice('删除未能落盘，已保留快照'); return; }
                                    setWorkspaceSnapshots(result.snapshots);
                                    setWsNotice(`已删除快照「${snap.name}」`);
                                  }}
                                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[9.5px] font-bold text-rose-600 hover:bg-rose-100"
                                >
                                  删除
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={workspaceSnapshots.length === 0}
                          onClick={async () => {
                            try {
                              await navigator.clipboard?.writeText(exportWorkspaceSnapshotsJson(workspaceSnapshots));
                              setWsNotice(`📋 已复制全部 ${workspaceSnapshots.length} 套工作区快照 JSON`);
                            } catch {
                              setWsNotice('复制失败，请检查剪贴板权限');
                            }
                          }}
                          className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-teal-700 hover:bg-teal-50 disabled:opacity-40"
                        >
                          📋 复制快照备份 JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowWsImport((v) => !v)}
                          className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-teal-700 hover:bg-teal-50"
                        >
                          📥 粘贴导入 JSON
                        </button>
                      </div>
                      {showWsImport && (
                        <div className="space-y-1.5">
                          <textarea
                            rows={3}
                            value={wsImportDraft}
                            onChange={(e) => setWsImportDraft(e.target.value)}
                            placeholder="粘贴工作区快照 JSON..."
                            className="w-full rounded-xl border border-teal-200 bg-white p-2 font-mono text-[9.5px] text-slate-700 outline-none focus:border-teal-400"
                          />
                          <button
                            type="button"
                            disabled={!wsImportDraft.trim()}
                            onClick={() => {
                              const res = importWorkspaceSnapshotsJson(workspaceSnapshots, wsImportDraft);
                              if (!res.ok) {
                                setWsNotice(`❌ ${res.error}`);
                                return;
                              }
                              setWorkspaceSnapshots(res.snapshots);
                              setWsImportDraft('');
                              setShowWsImport(false);
                              setWsNotice(`✅ 已导入 ${res.importedCount} 套工作区快照`);
                            }}
                            className="rounded-lg bg-teal-600 px-3 py-1 text-[9.5px] font-black text-white disabled:opacity-40"
                          >
                            确认导入
                          </button>
                        </div>
                      )}
                      {wsNotice && (
                        <div className="rounded-xl border border-teal-200 bg-white/90 px-2.5 py-1.5 text-[10px] font-bold text-teal-800">
                          {wsNotice}
                        </div>
                      )}
                    </div>
                  </details>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.requestInlineImages === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        requestInlineImages: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    允许支持原生出图的模型返回内联插图（Gemini / OpenAI Image Modalities）
                  </label>
                  {/* Wave 42: 动态回复篇幅与节奏目标 */}
                  <div className="sm:col-span-2 space-y-1.5 rounded-2xl border border-sky-200/80 bg-sky-50/40 px-3 py-2.5 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-sky-900">📏 动态回复篇幅与节奏目标（/length · @D1 软引导）</span>
                      <span className="text-[9px] text-sky-600">不破坏 Prefix 缓存</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['off', 'short', 'medium', 'long'] as TavernReplyLengthTarget[]).map((target) => {
                        const meta = TAVERN_REPLY_LENGTH_META[target];
                        const active = (generationConfig.replyLengthTarget || 'off') === target;
                        return (
                          <button
                            key={target}
                            type="button"
                            onClick={() => setGenerationConfig((prev) => ({
                              ...prev,
                              replyLengthTarget: target === 'off' ? undefined : target,
                            }))}
                            className={`rounded-xl border px-2 py-1.5 text-center transition ${
                              active
                                ? 'border-sky-500 bg-sky-600 font-black text-white shadow-xs'
                                : 'border-sky-200 bg-white font-bold text-slate-700 hover:bg-sky-50'
                            }`}
                          >
                            <div className="text-[10px]">{meta.label}</div>
                            <div className={`text-[8.5px] ${active ? 'text-sky-100' : 'text-slate-400'}`}>{meta.hint}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {/* Wave 42: 回复质检与拒答自动重摇护栏 */}
                  {(() => {
                    const qg = normalizeTavernQualityGuard(generationConfig.qualityGuard);
                    const updateQg = (patch: Partial<typeof DEFAULT_TAVERN_QUALITY_GUARD>) => {
                      setGenerationConfig((prev) => ({
                        ...prev,
                        qualityGuard: normalizeTavernQualityGuard({ ...qg, ...patch }),
                      }));
                    };
                    return (
                      <div className="sm:col-span-2 space-y-2 rounded-2xl border border-amber-200/80 bg-amber-50/40 px-3 py-2.5 text-[10px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] font-black text-amber-900 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={qg.enabled}
                              onChange={(e) => updateQg({ enabled: e.target.checked })}
                              className="h-3.5 w-3.5 rounded accent-amber-600"
                            />
                            🛡️ 回复质检与拒答自动重摇护栏（Quality Guard）
                          </label>
                          <span className="text-[9px] text-amber-700">命中空回复/过短/拒答自动重摇并留档 Swipe</span>
                        </div>
                        {qg.enabled && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                              <label className="block text-[9.5px] font-bold text-slate-600">
                                最短正文字符数
                                <input
                                  type="number"
                                  min={0}
                                  max={400}
                                  value={qg.minReplyChars}
                                  onChange={(e) => updateQg({ minReplyChars: Math.max(0, Math.min(400, Number(e.target.value) || 0)) })}
                                  className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                                />
                              </label>
                              <label className="block text-[9.5px] font-bold text-slate-600">
                                最多自动重摇次数
                                <input
                                  type="number"
                                  min={1}
                                  max={3}
                                  value={qg.maxAutoRerolls}
                                  onChange={(e) => updateQg({ maxAutoRerolls: Math.max(1, Math.min(3, Number(e.target.value) || 1)) })}
                                  className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                                />
                              </label>
                              <label className="flex items-center gap-1.5 self-end pb-1 text-[9.5px] font-bold text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={qg.detectRefusals}
                                  onChange={(e) => updateQg({ detectRefusals: e.target.checked })}
                                  className="h-3.5 w-3.5 rounded accent-amber-600"
                                />
                                识别常见中英拒答模板
                              </label>
                            </div>
                            <label className="block text-[9.5px] font-bold text-slate-600">
                              自定义拦截短语（每行一个，命中即触发重摇）
                              <DelimitedListTextarea
                                rows={2}
                                values={qg.customBlockPhrases}
                                maxItems={24}
                                onChangeValues={(customBlockPhrases) => updateQg({ customBlockPhrases })}
                                placeholder="例如：作为一个人工智能&#10;无法满足该请求"
                                className="mt-1 w-full rounded-xl border border-amber-200 bg-white p-2 text-[10px] text-slate-700 outline-none focus:border-amber-400"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.showHotswapBar === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        showHotswapBar: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    聊天顶部显示星标角色快切栏（ST Hotswap）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.dataBankVectorRag === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        dataBankVectorRag: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    知识库 Data Bank 启用混合语义向量检索
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.swipeRightToGenerate !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        swipeRightToGenerate: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    在最新 AI 回复末尾右切候选时自动生成新候选（ST Swipe-to-Generate）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.shockTagFallbackEnabled !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        shockTagFallbackEnabled: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    无 Function Calling 模型启用 {'<shock>JSON</shock>'} 标签硬件联动兜底（兼容 Anthropic / Gemini / DeepSeek R1 / DZMM，安全限幅自动停机）
                  </label>
                  {generationConfig.shockTagFallbackEnabled !== false && (
                    <div className="sm:col-span-2 rounded-xl border border-pink-200/80 bg-pink-50/55 p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                        <label className="flex items-center gap-1.5 font-bold text-pink-900">
                          <span>⚡ {'<shock>'} 协议注入深度：</span>
                          <select
                            value={generationConfig.shockTagPromptDepth ?? 1}
                            onChange={(e) => setGenerationConfig((prev) => ({
                              ...prev,
                              shockTagPromptDepth: Number(e.target.value),
                            }))}
                            className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700"
                          >
                            <option value={1}>@D1 贴近最新回复（推荐 · 防长对话遗忘）</option>
                            <option value={0}>@D0 系统提示词顶部</option>
                            <option value={2}>@D2 倒数第 2 轮</option>
                            <option value={3}>@D3 倒数第 3 轮</option>
                            <option value={4}>@D4 倒数第 4 轮</option>
                          </select>
                        </label>
                      </div>
                      <Suspense fallback={null}>
                        <TavernHardwareDiagCard compact />
                      </Suspense>
                    </div>
                  )}
                </div>
                <div className="mt-2 rounded-xl border border-amber-200/70 bg-amber-50/45 p-2.5 space-y-2">
                  <div className="text-[10px] font-black text-amber-900">📚 ST 1.19 世界书全局扫描策略（world-info.js）</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">最少激活条数 (min_activations)</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={generationConfig.worldbookMinActivations ?? 0}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookMinActivations: Number(e.target.value) > 0 ? Number(e.target.value) : undefined,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">兜底最大深度 (depth_max)</span>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={generationConfig.worldbookMinActivationsDepthMax ?? 0}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookMinActivationsDepthMax: Number(e.target.value) > 0 ? Number(e.target.value) : undefined,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">上下文占比预算 (budget %)</span>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        step={5}
                        value={generationConfig.worldbookContextPercent ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({
                            ...prev,
                            worldbookContextPercent: v >= 5 ? Math.min(80, Math.round(v)) : undefined,
                          }));
                        }}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">最大递归层数 (1..5)</span>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={generationConfig.worldbookMaxRecursionSteps ?? 3}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookMaxRecursionSteps: Number(e.target.value) || 3,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">多书插入优先级</span>
                      <select
                        value={generationConfig.worldbookInsertionStrategy || 'even'}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookInsertionStrategy: e.target.value === 'even' ? undefined : e.target.value as TavernGenerationConfig['worldbookInsertionStrategy'],
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700"
                      >
                        <option value="even">均衡按权重 (even)</option>
                        <option value="character_first">角色书优先 (character_first)</option>
                        <option value="global_first">全局书优先 (global_first)</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-0.5 text-[10px] font-semibold text-slate-700">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultCaseSensitive === true}
                        onChange={(e) => setGenerationConfig((prev) => ({ ...prev, worldbookDefaultCaseSensitive: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认区分大小写
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultMatchWholeWords === true}
                        onChange={(e) => setGenerationConfig((prev) => ({ ...prev, worldbookDefaultMatchWholeWords: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认整词匹配
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultRecursiveScan === true}
                        onChange={(e) => setGenerationConfig((prev) => ({ ...prev, worldbookDefaultRecursiveScan: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认递归扫描
                    </label>
                    <label
                      className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer"
                      title="ST world_info_include_names：关闭后世界书关键词扫描仅看正文内容，避免角色名意外误触条目"
                    >
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookIncludeNames !== false}
                        onChange={(e) => setGenerationConfig((prev) => ({ ...prev, worldbookIncludeNames: e.target.checked ? undefined : false }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      扫描包含角色姓名 (include_names)
                    </label>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.smoothStreaming === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      smoothStreaming: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  平滑打字机流式渲染（smooth_streaming：缓冲 SSE 块抖动，按帧平滑吐字）
                </label>
                {generationConfig.smoothStreaming && (
                  <div className="space-y-1.5 pl-5">
                    <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600">
                      <span>吐字速度 ({generationConfig.smoothStreamingSpeed ?? 4}/10)</span>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        step={1}
                        value={generationConfig.smoothStreamingSpeed ?? 4}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          smoothStreamingSpeed: Number(event.target.value),
                        }))}
                        className="w-32 accent-rose-500"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.smoothStreamingNoThink === true}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          smoothStreamingNoThink: event.target.checked || undefined,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-rose-500"
                      />
                      思考过程零延迟直出，仅对正文启用平滑缓吐（smooth_streaming_no_think）
                    </label>
                  </div>
                )}
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.autoScrollToBottom !== false}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      autoScrollToBottom: event.target.checked ? undefined : false,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  流式输出时自动滚动到底部（auto_scroll_chat_to_bottom：关闭后手动翻阅不抢屏）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.quoteHighlight === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      quoteHighlight: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  对话引文高亮排版（“台词”提亮着色，*旁白/动作*柔化斜体区分）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.autoCaptionEnabled === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      autoCaptionEnabled: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  上传图片自动 AI 识图描述（Auto-Caption：让纯文本模型与长历史持久记住图片内容）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.wrapInQuotes === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      wrapInQuotes: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  玩家纯台词自动加引号（wrap_in_quotes：自动包裹中文双引号“...”，含动作星号/斜杠命令时智能跳过）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.collapseNewlines === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      collapseNewlines: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  折叠多余空行（collapse_newlines：将连续 3 个以上换行压成标准分段空行）
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/55 px-2.5 py-2">
                  <label className="flex items-start gap-2 text-[10.5px] font-bold text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.allowAiReadDeviceTime === true}
                      onChange={(event) => {
                        const nextVal = event.target.checked || undefined;
                        setGenerationConfig((prev) => {
                          const updated = { ...prev, allowAiReadDeviceTime: nextVal };
                          store.saveGenerationConfig(updated);
                          return updated;
                        });
                      }}
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-amber-600"
                    />
                    <span>
                      🕒 允许 AI 读取手机真实时间（默认关闭）
                      <span className="mt-0.5 block text-[9px] font-normal text-amber-900/80">
                        关闭时 AI 完全读不到手机当前时间/日期/星期/空闲间隔（同步屏蔽 &#123;&#123;time&#125;&#125;/&#123;&#123;date&#125;&#125;/&#123;&#123;weekday&#125;&#125;/&#123;&#123;time_UTC&#125;&#125;/&#123;&#123;idle_duration&#125;&#125; 等时间宏）；仅开启后才向 AI 注入当前手机本地时间。
                      </span>
                    </span>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-2">
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.pasteLongTextAsFile === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        pasteLongTextAsFile: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    长粘贴自动转 .txt 附件（ST paste_long_text_as_file：防移动端输入框卡顿）
                  </label>
                  {generationConfig.pasteLongTextAsFile === true && (
                    <label className="flex items-center gap-1 text-[9.5px] font-bold text-slate-600">
                      <span>阈值</span>
                      <input
                        type="number"
                        min={1000}
                        max={20000}
                        step={500}
                        value={generationConfig.pasteLongTextThreshold ?? 3000}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          pasteLongTextThreshold: Math.max(1000, Math.min(20000, Math.round(Number(e.target.value) || 3000))),
                        }))}
                        className="w-16 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 outline-none"
                      />
                      <span>字</span>
                    </label>
                  )}
                </div>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.restoreUserInput === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      restoreUserInput: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  生成中断或报错时自动把本轮输入还原回输入框（ST restore_user_input）
                </label>
                <div className="rounded-xl border border-rose-100/80 bg-rose-50/30 p-2 space-y-2">
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.autoSwipeEnabled === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        autoSwipeEnabled: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    拒答 / 过短自动重摇（auto_swipe：命中拒答词或低于最短字数时自动重新生成，最多 2 次）
                  </label>
                  {generationConfig.autoSwipeEnabled && (
                    <div className="space-y-1.5 pl-5">
                      <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600">
                        <span>最低有效字数阈值（0 = 不限制）</span>
                        <input
                          type="number"
                          min={0}
                          max={2000}
                          value={generationConfig.autoSwipeMinChars ?? 0}
                          onChange={(event) => setGenerationConfig((prev) => ({
                            ...prev,
                            autoSwipeMinChars: Math.max(0, Math.min(2000, Math.round(Number(event.target.value) || 0))),
                          }))}
                          className="w-20 rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[10px] font-mono text-slate-800 outline-none focus:border-pink-400"
                        />
                      </label>
                      <label className="block text-[10px] font-semibold text-slate-600">
                        <span>自定义拒答黑名单（每行或逗号分隔，留空使用内置中英拒答词库）</span>
                        <textarea
                          rows={2}
                          value={autoSwipeBlacklistText}
                          onChange={(event) => {
                            const raw = event.target.value;
                            setAutoSwipeBlacklistText(raw);
                            const list = raw
                              .split(/[\n,，]+/)
                              .map((item) => item.trim())
                              .filter(Boolean)
                              .slice(0, 40);
                            setGenerationConfig((prev) => ({
                              ...prev,
                              autoSwipeBlacklist: list.length > 0 ? list : undefined,
                            }));
                          }}
                          onBlur={() => setAutoSwipeBlacklistText((generationConfig.autoSwipeBlacklist || []).join('\n'))}
                          placeholder={DEFAULT_AUTO_SWIPE_BLACKLIST.slice(0, 4).join(' / ')}
                          className="mt-1 w-full rounded-lg border border-pink-200 bg-white p-1.5 text-[10px] text-slate-700 outline-none focus:border-pink-400"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* ST 1.19：对话范例策略、Markdown 修复、新对话随机开场白、开头引导 Bias、全局停止词 */}
                <div className="rounded-xl border border-indigo-100/90 bg-indigo-50/30 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10.5px] font-black text-indigo-800">对话策略与 Markdown 自动修复</div>
                    <button
                      type="button"
                      onClick={() => setActiveSection('appearance')}
                      className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[9px] font-bold text-indigo-600 hover:bg-indigo-50"
                    >
                      排版 / 语音 / CSS 已迁至「外观语音」↗
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] font-semibold text-slate-600">
                      对话范例策略 (mes_example)
                      <select
                        value={generationConfig.exampleDialogueMode || 'normal'}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          exampleDialogueMode: event.target.value as TavernExampleDialogueMode,
                        }))}
                        className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
                      >
                        <option value="normal">标准预算裁剪（默认）</option>
                        <option value="pin">置顶完整保留 (pin_examples)</option>
                        <option value="strip">长对话自动剔除省 Token (strip)</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-semibold text-slate-600">
                      思维链解析模板（ST reasoning.js）
                      <select
                        value={generationConfig.reasoningTemplateId || 'auto'}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          reasoningTemplateId: event.target.value === 'auto' ? undefined : event.target.value as TavernGenerationConfig['reasoningTemplateId'],
                        }))}
                        className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
                      >
                        <option value="auto">自动识别全部常见标签（推荐）</option>
                        <option value="think_xml">DeepSeek / Qwen (&lt;think&gt;...&lt;/think&gt;)</option>
                        <option value="thinking_xml">Claude (&lt;thinking&gt;...&lt;/thinking&gt;)</option>
                        <option value="thought_xml">Gemini (&lt;thought&gt;...&lt;/thought&gt;)</option>
                        <option value="bracket_thought">方括号 ([Thought]...[/Thought])</option>
                        <option value="thinking_process">纯文本段落 (Thinking Process: ...)</option>
                        <option value="custom">自定义起止分隔符</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.autoFixMarkdown !== false}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          autoFixMarkdown: event.target.checked ? undefined : false,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-indigo-500"
                      />
                      自动修复 Markdown 错位与未闭合符号
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.preferCharacterPrompt !== false}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          preferCharacterPrompt: event.target.checked ? undefined : false,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-indigo-500"
                      />
                      优先保留角色卡内置指令
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.randomGreeting === true}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          randomGreeting: event.target.checked || undefined,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-indigo-500"
                      />
                      🎲 新对话随机开场白 (random_greeting)
                    </label>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-100/90 bg-amber-50/30 p-2.5 space-y-2">
                  <div className="text-[10.5px] font-black text-amber-800">回复开头引导 (Bias) & 全局停止词</div>
                  <label className="block text-[10px] font-semibold text-slate-600">
                    <span>全局回复开头引导（user_prompt_bias，支持 {'{{char}}'} / {'{{user}}'} 宏）</span>
                    <input
                      type="text"
                      maxLength={300}
                      value={generationConfig.userPromptBias || ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        userPromptBias: event.target.value || undefined,
                      }))}
                      placeholder="例如：*{{char}}轻声叹了口气，*"
                      className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-amber-400"
                    />
                  </label>
                  {Boolean(generationConfig.userPromptBias?.trim()) && (
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.showUserPromptBias !== false}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          showUserPromptBias: event.target.checked ? undefined : false,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-amber-500"
                      />
                      在最终回复中显示引导开头（show_user_prompt_bias）
                    </label>
                  )}
                  <label className="block text-[10px] font-semibold text-slate-600">
                    <span>全局自定义停止词（custom_stopping_strings，每行一条，支持 \n 与宏，最多 4 条生效）</span>
                    <textarea
                      rows={2}
                      value={customStoppingStringsText}
                      onChange={(event) => {
                        const raw = event.target.value;
                        setCustomStoppingStringsText(raw);
                        const list = raw
                          .split('\n')
                          .map((s) => s.trimEnd())
                          .filter((s) => s.length > 0)
                          .slice(0, 8);
                        setGenerationConfig((prev) => ({
                          ...prev,
                          customStoppingStrings: list.length > 0 ? list : undefined,
                        }));
                      }}
                      onBlur={() => setCustomStoppingStringsText((generationConfig.customStoppingStrings || []).join('\n'))}
                      placeholder={'\\n{{user}}:\n</reply>'}
                      className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-amber-400"
                    />
                  </label>
                </div>

                {/* Prompt 压缩、发言人前缀、交互习惯与 Markdown 转义 */}
                <div className="rounded-xl border border-emerald-100/90 bg-emerald-50/30 p-2.5 space-y-2">
                  <div className="text-[10.5px] font-black text-emerald-800">Prompt 压缩、发言人前缀与输入习惯</div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] font-semibold text-slate-600">
                      角色名前缀模式 (names_behavior)
                      <select
                        value={generationConfig.namesBehaviorOverride === undefined ? '' : String(generationConfig.namesBehaviorOverride)}
                        onChange={(event) => {
                          const v = event.target.value;
                          setGenerationConfig((prev) => ({
                            ...prev,
                            namesBehaviorOverride: v === '' ? undefined : (Number(v) as -1 | 0 | 1 | 2),
                          }));
                        }}
                        className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-emerald-400"
                      >
                        <option value="">跟随当前预设（默认）</option>
                        <option value="-1">不附加名称 (-1 None)</option>
                        <option value="0">默认 (0 Default)</option>
                        <option value="1">API name 字段 (1 Completion)</option>
                        <option value="2">正文前缀“角色名: ” (2 Content)</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-semibold text-slate-600">
                      回车发送策略 (send_on_enter)
                      <select
                        value={generationConfig.sendOnEnter || 'auto'}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          sendOnEnter: event.target.value as TavernSendOnEnterMode,
                        }))}
                        className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-emerald-400"
                      >
                        <option value="auto">智能默认（桌面回车发送，Shift+Enter 换行）</option>
                        <option value="enabled">总是回车发送</option>
                        <option value="disabled">回车仅换行（防长文误发送）</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.squashSystemMessages === true}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          squashSystemMessages: event.target.checked || undefined,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-emerald-600"
                      />
                      连续 System 提示词压扁合并 (squash_system_messages)
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.confirmMessageDelete !== false}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          confirmMessageDelete: event.target.checked ? undefined : false,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-emerald-600"
                      />
                      删除单条消息前二次确认
                    </label>
                  </div>
                  <label className="block text-[10px] font-semibold text-slate-600">
                    <span>Markdown 转义保护符号（markdown_escape_strings，逗号分隔，如 ~, _，防误触发删除线/斜体）</span>
                    <input
                      type="text"
                      maxLength={200}
                      value={generationConfig.markdownEscapeStrings || ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        markdownEscapeStrings: event.target.value || undefined,
                      }))}
                      placeholder="例如：~, _"
                      className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 outline-none focus:border-emerald-400"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold text-slate-800">Prompt 片段装配顺序</h5>
              <span className="text-[10px] text-slate-500">勾选启用 · 顺序自上而下注入</span>
            </div>
            <div className="space-y-1.5">
              {generationConfig.promptOrder.map((section, index) => {
                const enabled = generationConfig.enabledPromptSections.includes(section);
                return (
                  <div
                    key={section}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                      enabled
                        ? 'border-pink-200 bg-white text-slate-800 shadow-xs'
                        : 'border-pink-100/60 bg-pink-50/20 text-slate-400 opacity-60'
                    }`}
                  >
                    <input
                      aria-label={`启用 ${TAVERN_PROMPT_SECTION_LABELS[section]}`}
                      type="checkbox"
                      checked={enabled}
                      onChange={() => togglePromptSection(section)}
                      className="h-4 w-4 rounded accent-pink-500"
                    />
                    <span className="min-w-0 flex-1 text-xs font-semibold">
                      <span className="text-pink-500 font-mono mr-1.5">{index + 1}.</span>
                      {TAVERN_PROMPT_SECTION_LABELS[section]}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => movePromptSection(section, -1)}
                        aria-label={`上移 ${TAVERN_PROMPT_SECTION_LABELS[section]}`}
                        className="rounded-lg border border-pink-200 bg-pink-50/60 p-1 text-slate-600 hover:text-pink-600 hover:bg-white disabled:opacity-30 transition"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === TAVERN_PROMPT_SECTION_IDS.length - 1}
                        onClick={() => movePromptSection(section, 1)}
                        aria-label={`下移 ${TAVERN_PROMPT_SECTION_LABELS[section]}`}
                        className="rounded-lg border border-pink-200 bg-pink-50/60 p-1 text-slate-600 hover:text-pink-600 hover:bg-white disabled:opacity-30 transition"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerationConfigSave}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 via-rose-500 to-pink-600 py-3 text-xs font-bold text-white shadow-md shadow-pink-500/25 transition active:scale-[0.98] hover:brightness-105"
          >
            {generationSavedToast ? <Check className="h-4 w-4" /> : <SlidersHorizontal className="h-4 w-4" />}
            {generationSavedToast ? '生成设置已保存' : '保存生成与 Prompt 设置'}
          </button>
        </section>
        </div>
  );
};
