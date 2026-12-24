// Wave 67: Lazy extracted sub-view from TavernJailbreakEditor.tsx
import React from 'react';
import { Loader2, Play, Square } from 'lucide-react';
import { TAVERN_JAILBREAK_TRIGGER_LABELS, computeJailbreakPresetDiff } from '../../core/tavern/tavernJailbreak';
import { diffJailbreakPresets, loadPresetSnapshots } from '../../core/tavern/tavernPresetDiff';

export interface TavernJailbreakAuxPanelsProps {
  activeKey: 'diff' | 'sandbox';
  ctx: Record<string, any>;
}

export const TavernJailbreakAuxPanels: React.FC<TavernJailbreakAuxPanelsProps> = ({ activeKey, ctx }) => {
  const {
    ALL_TRIGGERS,
    activePreset,
    config,
    diagnoseSandboxError,
    diffBaseKey,
    handleRunSandboxTest,
    sandboxControllerRef,
    sandboxError,
    sandboxInput,
    sandboxLoading,
    sandboxResult,
    sandboxShowRaw,
    sandboxTrigger,
    setDiffBaseKey,
    setSandboxInput,
    setSandboxLoading,
    setSandboxShowRaw,
    setSandboxTrigger,
    setShowDiffPanel,
    setStopStringsDraft,
    setStripTagDraft,
    snapshotTick,
    updateActivePreset,
  } = ctx;
  if (activeKey === 'diff') {
        void snapshotTick;
        const snapshots = loadPresetSnapshots(activePreset.id);
        const otherPresets = config.presets.filter((p: any) => p.id !== activePreset.id);
        const resolvedBase = (() => {
          if (diffBaseKey.startsWith('snap:')) {
            return snapshots.find((s) => `snap:${s.snapshotId}` === diffBaseKey)?.preset || snapshots[0]?.preset || otherPresets[0] || null;
          }
          if (diffBaseKey.startsWith('preset:')) {
            return otherPresets.find((p: any) => `preset:${p.id}` === diffBaseKey) || snapshots[0]?.preset || otherPresets[0] || null;
          }
          return snapshots[0]?.preset || otherPresets[0] || null;
        })();
        const activeSnap = diffBaseKey.startsWith('snap:')
          ? (snapshots.find((s) => `snap:${s.snapshotId}` === diffBaseKey) || snapshots[0])
          : (!diffBaseKey ? snapshots[0] : undefined);
        const report = resolvedBase ? diffJailbreakPresets(resolvedBase, activePreset) : null;
        const samplerDiff = resolvedBase ? computeJailbreakPresetDiff(resolvedBase, activePreset) : null;
        const totalDiffCount = (report?.totalChanges || 0) + (samplerDiff?.samplerDiffs.length || 0);
        return (
          <div data-jb-preset-diff="true" className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3 text-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-black text-indigo-900">🔍 预设逐项 Diff 对比 &amp; 快照回滚</span>
              <select
                value={diffBaseKey || (snapshots[0] ? `snap:${snapshots[0].snapshotId}` : (otherPresets[0] ? `preset:${otherPresets[0].id}` : ''))}
                onChange={(e) => setDiffBaseKey(e.target.value)}
                className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px] font-bold text-slate-700"
              >
                {snapshots.map((s) => (
                  <option key={s.snapshotId} value={`snap:${s.snapshotId}`}>
                    📸 快照 · {new Date(s.savedAt).toLocaleTimeString('zh-CN')} ({s.reason})
                  </option>
                ))}
                {otherPresets.map((p: any) => (
                  <option key={p.id} value={`preset:${p.id}`}>
                    📋 对比预设：{p.name}
                  </option>
                ))}
              </select>
            </div>
            {!report ? (
              <p className="text-[9.5px] text-slate-500">暂无可对比的历史快照或其他预设，可先点上方「📸 存快照」再修改对比。</p>
            ) : (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-indigo-800">
                    共检测到 <strong>{totalDiffCount}</strong> 处差异（基准：{report.baseName} → 当前：{report.targetName}）
                  </span>
                  {activeSnap && (
                    <button
                      type="button"
                      onClick={() => {
                        updateActivePreset(() => ({ ...activeSnap.preset, id: activePreset.id, updatedAt: Date.now() }));
                        setStripTagDraft(activeSnap.preset.stripTags.join(', '));
                        setStopStringsDraft(activeSnap.preset.stopStrings.join('\n'));
                        setShowDiffPanel(false);
                      }}
                      className="rounded-lg bg-amber-500 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-amber-600"
                    >
                      ⏪ 回滚到此快照
                    </button>
                  )}
                </div>
                {samplerDiff && samplerDiff.samplerDiffs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {samplerDiff.samplerDiffs.map((s) => (
                      <span key={s.field} className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[9px] font-bold text-sky-800">
                        {s.field}: {s.baseVal} → {s.targetVal}
                      </span>
                    ))}
                  </div>
                )}
                {totalDiffCount === 0 ? (
                  <div className="rounded-lg bg-white px-2.5 py-1.5 text-emerald-700 font-bold">✅ 与基准完全一致，无差异。</div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1 rounded-xl border border-indigo-100 bg-white p-2">
                    {report.fieldDiffs.map((f) => (
                      <div key={f.field} className="rounded bg-amber-50/70 px-2 py-1 text-[9.5px]">
                        <span className="font-black text-amber-900">{f.label}：</span>
                        <span className="line-through text-rose-600">{f.before}</span>
                        <span className="mx-1 text-slate-400">→</span>
                        <span className="font-bold text-emerald-700">{f.after}</span>
                      </div>
                    ))}
                    {report.promptDiffs.map((d) => (
                      <div
                        key={`${d.status}_${d.id}`}
                        className={`rounded px-2 py-1 text-[9.5px] ${
                          d.status === 'added'
                            ? 'bg-emerald-50 text-emerald-800'
                            : d.status === 'removed'
                              ? 'bg-rose-50 text-rose-800'
                              : d.status === 'reordered'
                                ? 'bg-sky-50 text-sky-800'
                                : 'bg-amber-50 text-amber-900'
                        }`}
                      >
                        <span className="font-black">
                          {d.status === 'added' ? '+ 新增' : d.status === 'removed' ? '− 移除' : d.status === 'reordered' ? '⇅ 重排' : '✎ 修改'}「{d.name}」：
                        </span>
                        <span>{d.details.join('；')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
  }
  if (activeKey === 'sandbox') {
    return (
      <div className="space-y-2 border-t border-rose-200/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-600">
              <span>模拟触发场景：</span>
              <div className="flex flex-wrap gap-1">
                {ALL_TRIGGERS.map((trig: any) => (
                  <button
                    key={trig}
                    type="button"
                    onClick={() => setSandboxTrigger(trig)}
                    className={`rounded-md border px-2 py-0.5 text-[9.5px] font-bold transition ${
                      sandboxTrigger === trig
                        ? 'border-rose-400 bg-rose-500 text-white'
                        : 'border-pink-200 bg-white text-slate-600'
                    }`}
                  >
                    {(TAVERN_JAILBREAK_TRIGGER_LABELS as Record<string, string>)[trig]}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              value={sandboxInput}
              onChange={(e) => setSandboxInput(e.target.value)}
              placeholder="输入一句测试发言，点击下方按钮立即用当前编辑中的破甲方案向当前接口发一次真实请求……"
              className="w-full resize-y rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-rose-400"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sandboxLoading || !sandboxInput.trim()}
                onClick={() => void handleRunSandboxTest()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-rose-600 disabled:opacity-45 transition"
              >
                {sandboxLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>正在向模型发送沙盒请求…</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>用当前方案试跑一次</span>
                  </>
                )}
              </button>
              {sandboxLoading && (
                <button
                  type="button"
                  onClick={() => {
                    sandboxControllerRef.current?.abort();
                    setSandboxLoading(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                >
                  <Square className="h-3 w-3 fill-current" />
                  停止
                </button>
              )}
            </div>

            {sandboxError && (
              <div className="space-y-1 rounded-xl border border-rose-300 bg-rose-50 p-2 text-[10.5px] text-rose-800">
                <p className="font-bold">⚠️ 接口返回错误：{sandboxError}</p>
                {diagnoseSandboxError(sandboxError) && (
                  <p className="text-[10px] text-rose-700">{diagnoseSandboxError(sandboxError)}</p>
                )}
              </div>
            )}

            {sandboxResult && (
              <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-white p-2.5 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] text-slate-500">
                  <span className="font-semibold text-emerald-700">
                    ✓ {sandboxResult.channelLabel} · 方案「{sandboxResult.presetName}」({sandboxResult.appliedCount} 条生效)
                  </span>
                  <span className="font-mono">{sandboxResult.latencyMs} ms</span>
                </div>

                {sandboxResult.cleaned ? (
                  <div className="rounded-lg bg-emerald-50/40 p-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
                    {sandboxResult.cleaned}
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[10.5px] text-amber-900">
                    清洗后可见正文为空（可能全部输出都被隐藏标签或思考预填剥离了，请查看下方原始输出排查）。
                  </div>
                )}

                {sandboxResult.raw && sandboxResult.raw !== sandboxResult.cleaned && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => setSandboxShowRaw((v: any) => !v)}
                      className="text-[10px] font-bold text-rose-600 hover:underline"
                    >
                      {sandboxShowRaw ? '收起未过滤原始输出' : '查看未过滤原始输出（含 <thinking> / 自定义隐藏标签）'}
                    </button>
                    {sandboxShowRaw && (
                      <pre className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-slate-900 p-2 font-mono text-[10px] whitespace-pre-wrap break-words text-slate-100">
                        {sandboxResult.raw}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
    );
  }
  return null;
};
