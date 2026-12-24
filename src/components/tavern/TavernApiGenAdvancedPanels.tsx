// Wave 66 (Split 16.1): Lazy Master Bundle & Workspace Snapshots panels extracted from TavernApiGenerationSection.tsx
import React, { useState } from 'react';
import type { TavernStore } from '../../core/tavern/tavernData';
import type { TavernGenerationConfig } from '../../core/tavern/tavernGeneration';
import {
  loadTavernReasoningTemplateConfig,
  saveTavernReasoningTemplateConfig,
  type TavernReasoningTemplateConfig,
} from '../../core/tavern/tavernReasoningTemplates';
import { HapticEngine } from '../../core/platform/hapticEngine';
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

export interface TavernApiGenAdvancedPanelsProps {
  panel: 'master_bundle' | 'workspace_snapshots';
  store: TavernStore;
  generationConfig: TavernGenerationConfig;
  setGenerationConfig: React.Dispatch<React.SetStateAction<TavernGenerationConfig>>;
  setPersistedGenSnapshot: React.Dispatch<React.SetStateAction<string>>;
  setAutoSwipeBlacklistText: React.Dispatch<React.SetStateAction<string>>;
  setCustomStoppingStringsText: React.Dispatch<React.SetStateAction<string>>;
  setReasoningTemplate: React.Dispatch<React.SetStateAction<TavernReasoningTemplateConfig>>;
}

export const TavernApiGenAdvancedPanels: React.FC<TavernApiGenAdvancedPanelsProps> = ({
  panel,
  store,
  generationConfig,
  setGenerationConfig,
  setPersistedGenSnapshot,
  setAutoSwipeBlacklistText,
  setCustomStoppingStringsText,
  setReasoningTemplate,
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

  if (panel === 'master_bundle') {
    return (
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
                              if (file.size > 10_485_760) {
                                e.target.value = '';
                                setMasterBundleNotice('❌ 组合包文件超过 10 MB 上限，无法导入');
                                return;
                              }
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
    );
  }

  // Wave 42: ST User Settings Snapshots
  return (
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
  );
};
