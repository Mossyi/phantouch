// Wave 67: Lazy extracted sub-view from TavernExtensionsPanel.tsx
import React from 'react';
import { BUILT_IN_ST_REGEX_PACKS, MAX_ST_REGEX_SCRIPTS, MAX_TAVERN_REGEX_PRESETS, applyTavernRegexPresetById, captureTavernRegexPreset, duplicateStRegexScript, exportSingleStRegexScriptJson, installBuiltInStRegexPack, loadTavernRegexPresets, moveStRegexScript, saveTavernRegexPresets, testStRegexScriptLive } from '../../core/tavern/tavernRegexScripts';
import { Check, Code2, Copy, Download, FileUp, FlaskConical, Pencil, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { DelimitedListTextarea } from './DelimitedListInput';
import { TavernStore } from '../../core/tavern/tavernData';
import { exportTextFile } from '../../core/ui/exportFile';

export interface TavernExtensionsRegexSectionProps {
  ctx: Record<string, any>;
}

export const TavernExtensionsRegexSection: React.FC<TavernExtensionsRegexSectionProps> = ({ ctx }) => {
  const {
    commitStRegex,
    draftTestInput,
    draftTestOpen,
    filteredStRegexScripts,
    flashNotice,
    handleBulkToggleFilteredRegex,
    handleExportAllStRegex,
    handleImportStRegex,
    handleSaveRegexDraft,
    openRegexDraftSafely,
    placementBadgeText,
    regexDebugDepth,
    regexDebugInput,
    regexDebugMode,
    regexDebugPlacement,
    regexDebugTrace,
    regexDraft,
    regexPresetNameInput,
    regexPresets,
    regexQuery,
    setDraftTestInput,
    setDraftTestOpen,
    setNotice,
    setRegexDebugDepth,
    setRegexDebugInput,
    setRegexDebugMode,
    setRegexDebugPlacement,
    setRegexDraft,
    setRegexPresetNameInput,
    setRegexPresets,
    setRegexQuery,
    setStRegexScripts,
    stRegexFileRef,
    stRegexScripts,
  } = ctx;
  return (
    <>
          <input ref={stRegexFileRef} type="file" accept=".json,application/json" onChange={handleImportStRegex} className="hidden" />
          <section className="rounded-[26px] border border-violet-200 bg-gradient-to-br from-[#f6f3ff] via-white to-[#fdf4ff] p-4 shadow-[0_12px_30px_rgba(91,33,182,0.08)]">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <h3 className="flex items-center gap-1.5 text-sm font-black text-[#4c2479]">
                  <Code2 className="h-4 w-4 shrink-0 text-violet-500" />
                  SillyTavern 正则脚本 (regex_scripts)
                </h3>
                <p className="mt-1 text-[10px] leading-relaxed text-[#6b5384]">
                  原生兼容 ST 导出的正则 JSON 与角色卡内置 <code>extensions.regex_scripts</code>。支持 <code>markdownOnly</code>（仅美化渲染，含 HTML 状态栏卡片沙盒）与 <code>promptOnly</code>（仅改写提示词）。
                </p>
              </div>
              <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openRegexDraftSafely({
                    id: `st_rx_${Date.now().toString(36)}`,
                    scriptName: '',
                    findRegex: '',
                    replaceString: '',
                    trimStrings: [],
                    placement: [2],
                    disabled: false,
                    markdownOnly: true,
                    promptOnly: false,
                  })}
                  className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[10px] font-black text-violet-700 shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建
                </button>
                <button
                  type="button"
                  onClick={() => stRegexFileRef.current?.click()}
                  className="flex items-center gap-1 whitespace-nowrap rounded-xl bg-violet-600 px-3 py-2 text-[10px] font-black text-white shadow-sm"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  导入 JSON
                </button>
                {stRegexScripts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleExportAllStRegex()}
                    className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[10px] font-black text-violet-700 shadow-xs hover:bg-violet-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    导出 JSON
                  </button>
                )}
              </div>
            </div>
          </section>

          {regexDraft && (
            <section className="space-y-2.5 rounded-2xl border-2 border-violet-300 bg-[#fbf8ff] p-3.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-[#4c2479]">
                  {stRegexScripts.some((s: any) => s.id === regexDraft.id) ? '编辑' : '新建'} ST 正则脚本
                </h4>
                <button type="button" onClick={() => openRegexDraftSafely(null)} aria-label="关闭正则编辑" className="text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                value={regexDraft.scriptName}
                onChange={(e) => setRegexDraft({ ...regexDraft, scriptName: e.target.value })}
                maxLength={100}
                placeholder="脚本名称（例如：剥离历史状态栏 / 美化状态卡片）"
                className="w-full rounded-xl border border-violet-100 bg-white px-2.5 py-2 text-xs font-bold"
              />
              <label className="block text-[9.5px] font-bold text-[#6b5384]">
                查找正则（支持 <code>/pattern/flags</code> 或裸正则）
                <input
                  value={regexDraft.findRegex}
                  onChange={(e) => setRegexDraft({ ...regexDraft, findRegex: e.target.value })}
                  maxLength={2000}
                  placeholder="/<status>[\s\S]*?<\/status>/gi"
                  className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2.5 py-2 font-mono text-xs"
                />
              </label>
              <label className="block text-[9.5px] font-bold text-[#6b5384]">
                替换为（支持 <code>$1</code>、<code>{'{{match}}'}</code> 或 HTML 卡片代码；留空表示删除）
                <textarea
                  value={regexDraft.replaceString}
                  onChange={(e) => setRegexDraft({ ...regexDraft, replaceString: e.target.value })}
                  rows={3}
                  className="mt-1 w-full resize-y rounded-xl border border-violet-100 bg-white px-2.5 py-2 font-mono text-xs"
                />
              </label>
              <div className="flex flex-wrap gap-2.5 text-[10px] font-bold text-[#5b3d7a]">
                {([
                  [1, '用户输入'],
                  [2, 'AI 回复'],
                  [3, '斜杠命令'],
                  [5, '世界书'],
                  [6, '思维链'],
                ] as const).map(([code, label]) => (
                  <label key={code} className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={regexDraft.placement.includes(code)}
                      onChange={(e) => setRegexDraft({
                        ...regexDraft,
                        placement: e.target.checked
                          ? [...new Set([...regexDraft.placement, code])]
                          : regexDraft.placement.filter((p: any) => p !== code),
                      })}
                      className="accent-violet-600"
                    />
                    {label}
                  </label>
                ))}
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={regexDraft.markdownOnly}
                    onChange={(e) => setRegexDraft({ ...regexDraft, markdownOnly: e.target.checked })}
                    className="accent-violet-600"
                  />
                  仅美化显示 (markdownOnly)
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={regexDraft.promptOnly}
                    onChange={(e) => setRegexDraft({ ...regexDraft, promptOnly: e.target.checked })}
                    className="accent-violet-600"
                  />
                  仅发给 AI 时生效 (promptOnly)
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={regexDraft.runOnEdit === true}
                    onChange={(e) => setRegexDraft({ ...regexDraft, runOnEdit: e.target.checked })}
                    className="accent-violet-600"
                  />
                  手动改楼时也运行 (runOnEdit)
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[9.5px] font-bold text-[#6b5384]">
                <label className="block">
                  正则内宏展开 (substituteRegex)
                  <select
                    value={regexDraft.substituteRegex ?? 0}
                    onChange={(e) => setRegexDraft({ ...regexDraft, substituteRegex: Number(e.target.value) as 0 | 1 | 2 })}
                    className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2 py-1.5 text-[10px]"
                  >
                    <option value={0}>0 · 不替换宏</option>
                    <option value={1}>1 · 原样替换 (Raw)</option>
                    <option value={2}>2 · 正则转义替换 (Escaped)</option>
                  </select>
                </label>
                <label className="block">
                  最小楼层深度 (minDepth)
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={regexDraft.minDepth ?? ''}
                    onChange={(e) => setRegexDraft({ ...regexDraft, minDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                    placeholder="留空=不限"
                    className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2 py-1.5 font-mono text-[10px]"
                  />
                </label>
                <label className="block">
                  最大楼层深度 (maxDepth)
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={regexDraft.maxDepth ?? ''}
                    onChange={(e) => setRegexDraft({ ...regexDraft, maxDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                    placeholder="留空=不限"
                    className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2 py-1.5 font-mono text-[10px]"
                  />
                </label>
              </div>
              <label className="block text-[9.5px] font-bold text-[#6b5384]">
                命中前修剪子串（trimStrings，每行一条，匹配结果将先移除这些子串）
                <DelimitedListTextarea
                  rows={2}
                  values={regexDraft.trimStrings || []}
                  trimItems={false}
                  onChangeValues={(trimStrings) => setRegexDraft({ ...regexDraft, trimStrings })}
                  placeholder="可选，每行一个需修剪的片段"
                  className="mt-1 w-full resize-y rounded-xl border border-violet-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                />
              </label>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraftTestOpen((v: any) => !v)}
                    className="flex items-center gap-1 text-[10px] font-black text-indigo-800"
                  >
                    <FlaskConical className="h-3.5 w-3.5 text-indigo-600" />
                    <span>实时测试沙盒（Test Mode）</span>
                    <span className="font-normal text-indigo-500">{draftTestOpen ? '▾' : '▸'}</span>
                  </button>
                  {draftTestOpen && (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setDraftTestInput('<status>好感: 65 | 心情: 开心</status>\n她微微抬眸看了你一眼。')}
                        className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-700 hover:bg-indigo-100"
                      >
                        状态栏样例
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftTestInput('<think>先观察对方的情绪变化</think>\n“你今天怎么来得这么早？”')}
                        className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-700 hover:bg-indigo-100"
                      >
                        思维链样例
                      </button>
                    </div>
                  )}
                </div>
                {draftTestOpen && (() => {
                  const live = testStRegexScriptLive(regexDraft, draftTestInput);
                  return (
                    <div className="space-y-1.5">
                      <textarea
                        rows={2}
                        value={draftTestInput}
                        onChange={(e) => setDraftTestInput(e.target.value)}
                        placeholder="输入测试文本，实时验证当前正则与 $1 捕获组…"
                        className="w-full resize-y rounded-lg border border-indigo-200 bg-white p-2 font-mono text-[10px] text-slate-800 outline-none focus:border-indigo-400"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[9px] font-bold">
                        {live.error ? (
                          <span className="text-rose-600">❌ {live.error}</span>
                        ) : (
                          <span className={live.matchCount > 0 ? 'text-emerald-700' : 'text-slate-500'}>
                            {live.matchCount > 0 ? `✅ 命中 ${live.matchCount} 次${live.changed ? '（已改写输出）' : '（内容未变化）'}` : '未命中当前测试文本'}
                          </span>
                        )}
                        {live.captures.length > 0 && live.captures[0].groups.length > 0 && (
                          <span className="font-mono text-indigo-700 truncate max-w-full">
                            捕获组: {live.captures[0].groups.map((g, i) => `$${i + 1}="${g}"`).join(' ')}
                          </span>
                        )}
                      </div>
                      <pre className="max-h-24 overflow-auto whitespace-pre-wrap rounded-lg border border-indigo-100 bg-white p-2 font-mono text-[10px] text-slate-800">
                        {live.output || '（替换结果为空）'}
                      </pre>
                    </div>
                  );
                })()}
              </div>
              <button
                type="button"
                onClick={handleSaveRegexDraft}
                className="flex w-full items-center justify-center gap-1 rounded-xl bg-violet-600 py-2 text-[10.5px] font-black text-white"
              >
                <Save className="h-3.5 w-3.5" />
                保存 ST 正则脚本
              </button>
            </section>
          )}

          {/* ST 1.19 正则实时调试台 (extensions/regex/debugger.html) */}
          <section className="rounded-2xl border border-indigo-200 bg-indigo-50/45 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-indigo-900">
                <FlaskConical className="h-4 w-4 text-indigo-600" />
                ST 正则实时调试台（Debugger）
              </div>
              <span className="text-[9.5px] font-bold text-indigo-600">
                {regexDraft ? '正在单独调试草稿脚本' : `按顺序调试全部 ${stRegexScripts.length} 条脚本`}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              <select
                value={regexDebugPlacement}
                onChange={(e) => setRegexDebugPlacement(e.target.value as 'ai_output' | 'user_input' | 'world_info' | 'reasoning')}
                className="rounded-xl border border-indigo-200 bg-white px-2 py-1 font-bold text-slate-700"
              >
                <option value="ai_output">AI 输出 (2)</option>
                <option value="user_input">用户输入 (1)</option>
                <option value="world_info">世界书 (5)</option>
                <option value="reasoning">思维链 (6)</option>
              </select>
              <select
                value={regexDebugMode}
                onChange={(e) => setRegexDebugMode(e.target.value as 'display' | 'prompt')}
                className="rounded-xl border border-indigo-200 bg-white px-2 py-1 font-bold text-slate-700"
              >
                <option value="display">界面展示 (display)</option>
                <option value="prompt">发给模型 (prompt)</option>
              </select>
              <label className="flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-white px-2 py-1 font-bold text-slate-700">
                <span>深度@D</span>
                <input
                  type="number"
                  min={-1}
                  max={50}
                  value={regexDebugDepth}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    setRegexDebugDepth(Number.isFinite(parsed) ? Math.max(-1, Math.min(50, Math.round(parsed))) : 0);
                  }}
                  className="w-10 text-center font-mono outline-none"
                />
              </label>
              <button
                type="button"
                onClick={async () => {
                  const store = TavernStore.getInstance();
                  const active = store.getActiveCard();
                  if (!active) return flashNotice('未找到当前角色卡');
                  const sess = (await store.getSessionAsync(active.id)) || [];
                  const latestAi = [...sess].reverse().find((m) => m.role === 'assistant' && m.content.trim());
                  if (!latestAi) return flashNotice('当前角色暂无可载入的 AI 回复样本');
                  setRegexDebugInput(latestAi.content.slice(0, 6_000));
                  flashNotice(`已载入「${active.nickname || active.name}」最新一条 AI 回复用于试跑`);
                }}
                className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-indigo-700 hover:bg-indigo-50"
              >
                📥 载入最新 AI 回复
              </button>
            </div>
            <textarea
              rows={3}
              value={regexDebugInput}
              onChange={(e) => setRegexDebugInput(e.target.value)}
              placeholder="粘贴一段 AI 输出或状态栏原文，实时查看每条 ST 正则的命中情况、捕获样例与最终替换结果…"
              className="w-full resize-y rounded-xl border border-indigo-200 bg-white p-2.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-indigo-400"
            />
            {regexDebugTrace && (
              <div data-regex-timing-bench="true" className="space-y-2 rounded-xl border border-indigo-100 bg-white p-2.5 text-[10px]">
                <div className="flex flex-wrap items-center justify-between gap-1 border-b border-indigo-50 pb-1.5 font-bold text-slate-700">
                  <span>
                    最终替换输出（命中 {regexDebugTrace.matchedScriptCount} 条 · 耗时 {regexDebugTrace.totalDurationMs.toFixed(2)}ms
                    {regexDebugTrace.slowScriptCount > 0 ? ` · ⚠️ ${regexDebugTrace.slowScriptCount} 条慢正则` : ''}）
                  </span>
                  <span className="font-mono text-[9.5px] text-slate-400">{regexDebugTrace.input.length} → {regexDebugTrace.output.length} 字</span>
                </div>
                <pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 font-mono text-[10px] text-slate-800">
                  {regexDebugTrace.output || '（替换结果为空）'}
                </pre>
                {regexDebugTrace.steps.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {regexDebugTrace.steps.map((step: any) => (
                      <div key={step.scriptId} className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-slate-100 px-2 py-1">
                        <span className="font-bold text-slate-700">{step.scriptName}</span>
                        <div className="flex items-center gap-1">
                          {step.status !== 'skipped' && (
                            <span className={`rounded px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${
                              step.isSlow ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'
                            }`}>
                              {step.isSlow ? `⚠️ ${step.durationMs.toFixed(2)}ms` : `${step.durationMs.toFixed(2)}ms`}
                              {step.charDelta !== 0 ? ` · ${step.charDelta > 0 ? '+' : ''}${step.charDelta}字` : ''}
                            </span>
                          )}
                          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            step.status === 'matched'
                              ? 'bg-emerald-100 text-emerald-700'
                              : step.status === 'invalid'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-slate-100 text-slate-500'
                          }`}>
                            {step.status === 'matched'
                              ? `命中 ${step.matchCount} 次`
                              : step.status === 'no_match'
                                ? '未命中'
                                : step.reason || '已跳过'}
                          </span>
                        </div>
                        {step.sampleMatches.length > 0 && (
                          <div className="w-full truncate font-mono text-[9px] text-indigo-600">
                            捕获样例：{step.sampleMatches.join(' | ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="mt-3 rounded-2xl border border-violet-100 bg-violet-50/45 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black text-[#4c2479]">🎁 官方正则开箱套装（零门槛一键安装）</span>
                <span className="text-[9px] text-[#6d4c93]">仅美化显示层，不破坏原始剧情</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {BUILT_IN_ST_REGEX_PACKS.map((pack) => {
                  const allInstalled = pack.scripts.every((s) => stRegexScripts.some((cur: any) => cur.scriptName.trim().toLowerCase() === s.scriptName.trim().toLowerCase()));
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={allInstalled}
                      onClick={() => {
                        const res = installBuiltInStRegexPack(stRegexScripts, pack.id);
                        if (res.addedCount === 0) {
                          flashNotice(`正则套装「${pack.name}」已安装`);
                          return;
                        }
                        commitStRegex(res.scripts, `已安装「${res.packName}」（新增 ${res.addedCount} 条正则）`);
                      }}
                      className={`rounded-xl border p-2 text-left transition ${
                        allInstalled
                          ? 'border-emerald-200 bg-emerald-50/70 opacity-75'
                          : 'border-violet-200 bg-white hover:border-violet-400 hover:bg-violet-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black text-slate-800">{pack.name}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[8px] font-black ${allInstalled ? 'bg-emerald-100 text-emerald-700' : 'bg-violet-100 text-violet-700'}`}>
                          {allInstalled ? '已安装' : `+${pack.scripts.length} 条`}
                        </span>
                      </div>
                      <p className="mt-1 text-[9px] leading-snug text-slate-500">{pack.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-violet-200/80 bg-violet-50/45 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-[11px] font-black text-[#4c2479]">📦 正则方案预设集（Regex Presets · {regexPresets.length}/{MAX_TAVERN_REGEX_PRESETS}）</h4>
                <p className="text-[9px] text-slate-500">保存当前所有正则脚本的开关组合，随时一键切回（支持被连接方案全栈快照联动）。</p>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  value={regexPresetNameInput}
                  onChange={(e) => setRegexPresetNameInput(e.target.value.slice(0, 40))}
                  placeholder="方案名（如：古风纯享）"
                  className="w-32 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-violet-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    const name = regexPresetNameInput.trim() || `正则方案 ${regexPresets.length + 1}`;
                    const existing = regexPresets.find((p: any) => p.name === name);
                    const preset = captureTavernRegexPreset(name, stRegexScripts, existing?.id);
                    const ok = saveTavernRegexPresets([preset, ...regexPresets.filter((p: any) => p.id !== preset.id)]);
                    if (!ok) {
                      flashNotice('保存正则方案失败，本地存储空间可能不足');
                      return;
                    }
                    setRegexPresets(loadTavernRegexPresets());
                    setRegexPresetNameInput('');
                    flashNotice(`已保存正则方案「${preset.name}」（启用 ${preset.enabledScriptIds.length} 条）`);
                  }}
                  className="rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-violet-700 active:scale-95"
                >
                  存为方案
                </button>
              </div>
            </div>
            {regexPresets.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {regexPresets.map((preset: any) => (
                  <div
                    key={preset.id}
                    className="inline-flex items-center rounded-xl border border-violet-200 bg-white text-[10px] font-bold text-slate-700 shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const res = applyTavernRegexPresetById(preset.id);
                        if (!res) return;
                        setStRegexScripts(res.scripts);
                        flashNotice(`已切换正则方案「${res.presetName}」（已启用 ${res.enabledCount} 条脚本）`);
                      }}
                      className="px-2.5 py-1 text-left hover:text-violet-700"
                      title={`点击一键启用此方案包含的 ${preset.enabledScriptIds.length} 条正则`}
                    >
                      <span>{preset.name}</span>
                      <span className="ml-1 text-[8.5px] text-violet-500">({preset.enabledScriptIds.length})</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`删除正则方案 ${preset.name}`}
                      onClick={() => {
                        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确定删除正则方案「${preset.name}」吗？`)) return;
                        saveTavernRegexPresets(regexPresets.filter((p: any) => p.id !== preset.id));
                        setRegexPresets(loadTavernRegexPresets());
                        flashNotice(`已删除正则方案「${preset.name}」`);
                      }}
                      className="border-l border-violet-100 px-1.5 py-1 text-slate-400 hover:text-rose-500"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[9.5px] text-slate-400">暂无已保存方案；调好下方脚本开关后点击「存为方案」即可沉淀模板。</p>
            )}
          </section>

          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h4 className="text-xs font-black text-[#4c2479]">
                全局 ST 正则脚本 ({filteredStRegexScripts.length}{regexQuery.trim() ? `/${stRegexScripts.length}` : `/${MAX_ST_REGEX_SCRIPTS}`})
              </h4>
              {stRegexScripts.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={filteredStRegexScripts.length === 0}
                    onClick={() => handleBulkToggleFilteredRegex(false)}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                  >
                    批量启用
                  </button>
                  <button
                    type="button"
                    disabled={filteredStRegexScripts.length === 0}
                    onClick={() => handleBulkToggleFilteredRegex(true)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[9px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    批量停用
                  </button>
                </div>
              )}
            </div>
            {stRegexScripts.length > 2 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={regexQuery}
                  onChange={(e) => setRegexQuery(e.target.value)}
                  placeholder="搜索正则脚本名称、匹配表达式或替换内容…"
                  className="w-full rounded-xl border border-violet-200 bg-white py-1.5 pl-8 pr-8 text-[10.5px] text-slate-700 outline-none focus:border-violet-400"
                />
                {regexQuery && (
                  <button
                    type="button"
                    onClick={() => setRegexQuery('')}
                    aria-label="清空正则搜索"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
            {filteredStRegexScripts.map((script: any) => (
              <article
                key={script.id}
                className={`rounded-2xl border p-3.5 ${!script.disabled ? 'border-violet-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-60'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <h5 className="text-[11px] font-black text-[#4c2479]">{script.scriptName}</h5>
                      {script.markdownOnly && (
                        <span className="rounded bg-fuchsia-50 px-1.5 py-0.5 text-[8px] font-bold text-fuchsia-700">仅美化渲染</span>
                      )}
                      {script.promptOnly && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[8px] font-bold text-amber-700">仅改写提示词</span>
                      )}
                      {script.placement.map((code: any) => (
                        <span key={code} className="rounded bg-violet-50 px-1.5 py-0.5 text-[8px] font-bold text-violet-700">
                          {placementBadgeText(code)}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1.5 truncate font-mono text-[9px] text-slate-500">{script.findRegex}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1">
                    {stRegexScripts.length > 1 && (() => {
                      const rawIdx = stRegexScripts.findIndex((item: any) => item.id === script.id);
                      return (
                        <>
                          <button
                            type="button"
                            disabled={rawIdx <= 0}
                            onClick={() => {
                              const res = moveStRegexScript(stRegexScripts, script.id, 'up');
                              if (res.moved) commitStRegex(res.scripts, `已上移「${script.scriptName}」执行顺位`);
                            }}
                            title="上移执行顺位（正则链自上而下依次执行）"
                            aria-label={`上移 ${script.scriptName}`}
                            className="rounded-lg border border-violet-100 bg-white px-1.5 py-1 text-[10px] font-black text-violet-600 hover:bg-violet-50 disabled:opacity-30"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={rawIdx < 0 || rawIdx >= stRegexScripts.length - 1}
                            onClick={() => {
                              const res = moveStRegexScript(stRegexScripts, script.id, 'down');
                              if (res.moved) commitStRegex(res.scripts, `已下移「${script.scriptName}」执行顺位`);
                            }}
                            title="下移执行顺位"
                            aria-label={`下移 ${script.scriptName}`}
                            className="rounded-lg border border-violet-100 bg-white px-1.5 py-1 text-[10px] font-black text-violet-600 hover:bg-violet-50 disabled:opacity-30"
                          >
                            ↓
                          </button>
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        const safeName = (script.scriptName || 'regex_script').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 36);
                        void exportTextFile(`${safeName}.json`, exportSingleStRegexScriptJson(script), { dialogTitle: '导出单条 ST 正则 JSON' });
                        setNotice(`已导出单条正则「${script.scriptName}」`);
                      }}
                      title="导出单条 SillyTavern 正则 JSON"
                      aria-label={`导出 ${script.scriptName}`}
                      className="rounded-lg border border-violet-100 bg-white p-1.5 text-sky-600 hover:bg-sky-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = duplicateStRegexScript(stRegexScripts, script.id);
                        if (!res.duplicated) {
                          setNotice(res.reason === 'limit' ? `最多保存 ${MAX_ST_REGEX_SCRIPTS} 条全局正则脚本` : '克隆失败');
                          return;
                        }
                        commitStRegex(res.scripts, `已克隆正则脚本「${res.duplicated.scriptName}」`);
                      }}
                      title="克隆此正则脚本副本"
                      aria-label={`复制 ${script.scriptName}`}
                      className="rounded-lg border border-violet-100 bg-white p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-600"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openRegexDraftSafely({ ...script, placement: [...script.placement], trimStrings: [...script.trimStrings] })}
                      aria-label={`编辑 ${script.scriptName}`}
                      className="rounded-lg border border-violet-100 bg-white p-1.5 text-violet-600"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitStRegex(
                          stRegexScripts.map((item: any) => (item.id === script.id ? { ...item, disabled: !item.disabled } : item)),
                          `${script.scriptName} 已${script.disabled ? '启用' : '停用'}`,
                        )
                      }
                      aria-label={`${script.disabled ? '启用' : '停用'} ${script.scriptName}`}
                      className={`rounded-lg border p-1.5 ${!script.disabled ? 'border-emerald-200 bg-emerald-50 text-emerald-600' : 'border-slate-200 bg-white text-slate-400'}`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`确定删除 ST 正则脚本「${script.scriptName}」吗？`)) return;
                        if (commitStRegex(stRegexScripts.filter((item: any) => item.id !== script.id), '脚本已删除')) {
                          setRegexDraft((prev: any) => (prev?.id === script.id ? null : prev));
                        }
                      }}
                      aria-label={`删除 ${script.scriptName}`}
                      className="rounded-lg border border-rose-100 bg-white p-1.5 text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {stRegexScripts.length === 0 && (
              <div className="rounded-2xl border border-dashed border-violet-200 bg-white p-7 text-center text-[10px] text-slate-500">
                还没有导入全局 ST 正则脚本。角色卡自带的 <code>regex_scripts</code> 会在导入角色卡时自动生效，无需重复导入。
              </div>
            )}
          </section>

          {(() => {
            const scopedCards = TavernStore.getInstance()
              .getCards()
              .filter((c) => Array.isArray(c.regexScripts) && c.regexScripts.length > 0);
            if (scopedCards.length === 0) return null;
            const totalScoped = scopedCards.reduce((sum, c) => sum + (c.regexScripts?.length || 0), 0);
            return (
              <section
                data-scoped-regex-overview="true"
                className="mt-3 rounded-[24px] border border-fuchsia-200/80 bg-white/95 p-3.5 shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-black text-fuchsia-900">🎭 角色卡内置正则总览（ST Scoped Regex · {totalScoped} 条）</h4>
                    <p className="text-[9.5px] text-slate-500">
                      以下脚本随角色卡自动生效，如需编辑请在「角色卡 → 编辑工坊 → 正则」中修改。
                    </p>
                  </div>
                  <span className="rounded-full bg-fuchsia-100 px-2 py-0.5 text-[9px] font-black text-fuchsia-700">
                    {scopedCards.length} 张卡
                  </span>
                </div>
                <div className="space-y-1.5">
                  {scopedCards.slice(0, 12).map((card) => (
                    <div key={card.id} className="rounded-xl border border-fuchsia-100 bg-fuchsia-50/35 px-2.5 py-2 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-black text-slate-800">
                        <span className="truncate">{card.name}</span>
                        <span className="shrink-0 font-mono text-[9px] text-fuchsia-700">{card.regexScripts!.length} 条</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {card.regexScripts!.slice(0, 6).map((sc: any, idx: number) => (
                          <span
                            key={sc.id || `${card.id}_${idx}`}
                            title={`${sc.findRegex || ''} → ${sc.replaceString || ''}`}
                            className={`rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold ${
                              sc.disabled
                                ? 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                                : 'border-fuchsia-200 bg-white text-fuchsia-800'
                            }`}
                          >
                            {sc.scriptName || `内置正则 #${idx + 1}`}
                          </span>
                        ))}
                        {card.regexScripts!.length > 6 && (
                          <span className="text-[8.5px] text-slate-400">+{card.regexScripts!.length - 6}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })()}
        </>
  );
};
