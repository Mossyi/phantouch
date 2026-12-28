// Wave 69: Lazy extracted DRY/XTC/Adaptive-P/OpenRouter samplers panel from TavernApiGenerationSection.tsx
import React from 'react';
import { DelimitedListInput } from './DelimitedListInput';

export interface TavernApiGenSamplersPanelProps {
  ctx: Record<string, any>;
}

export const TavernApiGenSamplersPanel: React.FC<TavernApiGenSamplersPanelProps> = ({ ctx }) => {
  const {
    generationConfig,
    setGenerationConfig,
  } = ctx;
  return (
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
                        setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', topK: v >= 1 ? Math.min(500, Math.round(v)) : undefined }));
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
                        setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', minP: v > 0 ? Math.min(1, v) : undefined }));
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
                        setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', repetitionPenalty: v >= 0.5 && v !== 1 ? Math.min(2, v) : undefined }));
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
                          setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', dryMultiplier: v > 0 ? Math.min(5, v) : undefined }));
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
                          setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', dryBase: v >= 1 ? Math.min(4, v) : undefined }));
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
                          setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', dryAllowedLength: v >= 1 ? Math.min(20, Math.round(v)) : undefined }));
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
                          setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', dryPenaltyLastN: v > 0 ? Math.min(8192, Math.round(v)) : undefined }));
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
                            setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', xtcProbability: v > 0 ? Math.min(1, v) : undefined }));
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
                            setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', xtcThreshold: Number.isFinite(v) ? Math.min(0.5, Math.max(0, v)) : undefined }));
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
                            setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', adaptiveTarget: v > 0 && v < 1 ? v : undefined }));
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
                            setGenerationConfig((prev: any) => ({ ...prev, presetId: 'custom', adaptiveDecay: Number.isFinite(v) ? Math.min(0.99, Math.max(0, v)) : undefined }));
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
                        onChangeValues={(list) => setGenerationConfig((prev: any) => ({ ...prev, openRouterProviders: list.length ? list : undefined }))}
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
                        onChangeValues={(list) => setGenerationConfig((prev: any) => ({ ...prev, openRouterIgnoreProviders: list.length ? list : undefined }))}
                        placeholder="如 Azure, Novita"
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-[10px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.openRouterAllowFallbacks !== false}
                      onChange={(e) => setGenerationConfig((prev: any) => ({ ...prev, openRouterAllowFallbacks: e.target.checked ? undefined : false }))}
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
                      setGenerationConfig((prev: any) => ({ ...prev, toolCallingMaxRounds: v }));
                    }}
                    className="w-16 rounded-lg border border-rose-200 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-rose-600"
                  />
                </div>
              </div>
  );
};
