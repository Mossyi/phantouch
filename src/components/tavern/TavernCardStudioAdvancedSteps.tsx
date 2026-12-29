// Wave 67: Lazy extracted sub-view from TavernCardStudioModal.tsx
import React from 'react';
import { CANONICAL_TAVERN_EMOTIONS, removeCardCustomExpressionSprite } from '../../core/tavern/tavernEmotions';
import { DelimitedListInput } from './DelimitedListInput';
import { Image as ImageIcon, Plus, Sparkles, Trash2, Upload, Volume2 } from 'lucide-react';
import { deleteCardCostume, getCardCostumeState, importSpritePackFromZip, setCardActiveCostume, upsertCardCostume } from '../../core/tavern/tavernCostumes';
import { getMissingExpressionEmotions } from '../../core/tavern/tavernExpressionPackGen';
import { loadTavernJailbreakConfig } from '../../core/tavern/tavernJailbreak';
import { loadTavernConnectionProfiles } from '../../core/tavern/tavernConnectionProfiles';
import { getTavernCardOverride, saveTavernCardOverride, type TavernCardOverride } from '../../core/tavern/tavernCardOverrides';
import { resolveTavernVoiceConfig } from '../../core/tavern/tavernVoice';

export interface TavernCardStudioAdvancedStepsProps {
  activeKey: 'lorebook' | 'voice' | 'regex' | 'visuals';
  ctx: Record<string, any>;
}

export const TavernCardStudioAdvancedSteps: React.FC<TavernCardStudioAdvancedStepsProps> = ({ activeKey, ctx }) => {
  const {
    currentTtsLabel,
    currentTtsVoiceOptions,
    currentTtsVoiceProfiles,
    customExprFileInputRef,
    customExpressions,
    editingCard,
    expandedStudioWbIds,
    exprPackAbortRef,
    exprPackProgress,
    generatingFieldKey,
    handleBatchGenerateMissingExpressions,
    handleCustomExprFileUpload,
    handleGenerateSingleField,
    handleSpriteUpload,
    handleWallpaperUpload,
    negPromptDraft,
    newCustomExprTag,
    refAudioDraft,
    refPromptDraft,
    removeSprite,
    removeWallpaper,
    safetyConfig,
    setCustomExpressions,
    setEditingCard,
    setExpandedStudioWbIds,
    setNegPromptDraft,
    setNewCustomExprTag,
    setOverrideTick,
    setRefAudioDraft,
    setRefPromptDraft,
    setShowV3AssetsModal,
    setStudioKeywordDrafts,
    setStudioWbSearch,
    setTtsVoiceIdDraft,
    setVisualUploadError,
    showNotice,
    spriteFileInputRef,
    studioKeywordDrafts,
    studioWbSearch,
    triggerUploadCustomExpr,
    triggerUploadSprite,
    ttsVoiceIdDraft,
    updateEditingCard,
    visualUploadError,
    wallpaperFileInputRef,
  } = ctx;
  if (activeKey === 'lorebook') {
            const allEntries = editingCard.worldBookEntries || [];
            const query = studioWbSearch.trim().toLowerCase();
            const indexedEntries = allEntries
              .map((entry: any, index: any) => ({ entry, index }))
              .filter(({ entry }: any) => {
                if (!query) return true;
                return (
                  entry.keywords.some((k: any) => k.toLowerCase().includes(query))
                  || (entry.content || '').toLowerCase().includes(query)
                );
              });
            const autoExpandByDefault = allEntries.length <= 3;
            return (
              <div className="mt-4 space-y-3">
                <p className="rounded-xl border border-amber-200/80 bg-amber-50/80 p-2.5 text-[9px] leading-relaxed text-amber-800">
                  角色内置世界书只作为剧情上下文，保存时会自动同步到「世界书」独立管理（支持深度 @D / 优先级 / 正则 / 搜索）。导入或编辑不会自动开启硬件规则。
                </p>
                {editingCard.linkedWorldbookId && (
                  <p className="rounded-xl border border-sky-200/80 bg-sky-50/80 p-2.5 text-[9px] font-bold leading-relaxed text-sky-800">
                    📚 该角色已同步至顶部「世界书」页独立管理。如需微调 @D 深度注入、正则关键词或搜索大量条目，建议前往「世界书」页编辑。
                  </p>
                )}
                {allEntries.length > 0 && (
                  <div className="flex items-center gap-2">
                    <input
                      data-testid="studio-wb-search-input"
                      type="text"
                      value={studioWbSearch}
                      onChange={(event) => setStudioWbSearch(event.target.value)}
                      placeholder={`搜索卡内世界书关键词或正文（共 ${allEntries.length} 条）…`}
                      className="min-w-0 flex-1 rounded-xl border border-pink-200/80 bg-slate-50/60 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                    />
                    {query && (
                      <span className="shrink-0 text-[9.5px] font-bold text-slate-500">
                        {indexedEntries.length}/{allEntries.length}
                      </span>
                    )}
                  </div>
                )}
                {indexedEntries.length === 0 && allEntries.length > 0 && (
                  <p className="rounded-xl border border-dashed border-pink-200 p-4 text-center text-[10px] text-slate-500">
                    未找到匹配「{studioWbSearch}」的世界书条目。
                  </p>
                )}
                {indexedEntries.map(({ entry, index }: any) => {
                  const rowKey = entry.id || String(index);
                  const isExpanded = expandedStudioWbIds[rowKey] ?? autoExpandByDefault;
                  const isEnabled = entry.enabled !== false;
                  const kwSummary = entry.keywords.length > 0 ? entry.keywords.slice(0, 4).join(' / ') : (entry.constant ? '蓝灯常驻' : '未设关键词');
                  return (
                    <div key={rowKey} className={`rounded-2xl border p-3 shadow-xs transition ${isEnabled ? 'border-pink-100/90 bg-white/95' : 'border-slate-200/80 bg-slate-50/75 opacity-75'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedStudioWbIds((prev: any) => ({ ...prev, [rowKey]: !isExpanded }))}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <span className="shrink-0 text-[9px] text-slate-400">{isExpanded ? '▾' : '▸'}</span>
                          <span className="shrink-0 text-[10px] font-black text-pink-700">#{index + 1}</span>
                          <span className="min-w-0 truncate text-[10.5px] font-bold text-slate-700">{kwSummary}</span>
                        </button>
                        <div className="flex shrink-0 items-center gap-2">
                          <label className="flex cursor-pointer items-center gap-1 text-[9.5px] font-semibold text-emerald-700">
                            <input
                              type="checkbox"
                              checked={isEnabled}
                              onChange={(event) => updateEditingCard('worldBookEntries', allEntries.map((item: any, itemIndex: any) => itemIndex === index ? { ...item, enabled: event.target.checked } : item))}
                              className="h-3 w-3 accent-emerald-600"
                            />
                            启用
                          </label>
                          <label className="flex cursor-pointer items-center gap-1 text-[9.5px] font-semibold text-sky-700">
                            <input
                              type="checkbox"
                              checked={Boolean(entry.constant)}
                              onChange={(event) => updateEditingCard('worldBookEntries', allEntries.map((item: any, itemIndex: any) => itemIndex === index ? { ...item, constant: event.target.checked || undefined } : item))}
                              className="h-3 w-3 accent-sky-600"
                            />
                            蓝灯
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              if ((entry.content.trim() || entry.keywords.length > 0) && typeof window !== 'undefined' && !window.confirm(`确定删除卡内世界书条目 #${index + 1}（${kwSummary}）吗？`)) {
                                return;
                              }
                              updateEditingCard('worldBookEntries', allEntries.filter((_: any, itemIndex: any) => itemIndex !== index));
                            }}
                            className="text-[9px] font-bold text-rose-500 hover:text-rose-600"
                          >
                            删除
                          </button>
                        </div>
                      </div>
                      {!isExpanded && entry.content.trim() && (
                        <p className="mt-1 line-clamp-1 pl-4 text-[9.5px] text-slate-500">{entry.content}</p>
                      )}
                      {isExpanded && (
                        <div className="mt-2 space-y-2">
                          <input
                            value={studioKeywordDrafts[rowKey] ?? entry.keywords.join(', ')}
                            onChange={(event) => {
                              const rawInput = event.target.value;
                              setStudioKeywordDrafts((prev: any) => ({ ...prev, [rowKey]: rawInput }));
                              const nextKeywords = /^\s*\/[\s\S]+\/[gimsuydv]{0,8}\s*$/.test(rawInput)
                                ? [rawInput.trim()]
                                : rawInput.split(/[,，;；]+/).map((word) => word.trim()).filter(Boolean).slice(0, 40);
                              updateEditingCard('worldBookEntries', allEntries.map((item: any, itemIndex: any) => itemIndex === index ? { ...item, keywords: nextKeywords } : item));
                            }}
                            onBlur={() => {
                              setStudioKeywordDrafts((prev: any) => {
                                const next = { ...prev };
                                delete next[rowKey];
                                return next;
                              });
                            }}
                            placeholder={entry.constant ? '蓝灯常驻无需关键词（可留空）' : '关键词，支持中英文逗号分隔'}
                            className="w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                          />
                          <textarea
                            value={entry.content}
                            onChange={(event) => updateEditingCard('worldBookEntries', allEntries.map((item: any, itemIndex: any) => itemIndex === index ? { ...item, content: event.target.value } : item))}
                            rows={3}
                            placeholder="填写命中关键词后自动注入的剧情世界观设定"
                            className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                          />
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/80 px-2 py-1.5 text-[9.5px]">
                            <label className="flex cursor-pointer items-center gap-1 font-semibold text-slate-600">
                              <input
                                type="checkbox"
                                checked={entry.useProbability !== false}
                                onChange={(event) => updateEditingCard('worldBookEntries', allEntries.map((item: any, itemIndex: any) => itemIndex === index ? { ...item, useProbability: event.target.checked } : item))}
                                className="h-3 w-3 accent-indigo-500"
                              />
                              启用触发概率 ({entry.probability ?? 100}%)
                            </label>
                            <DelimitedListInput
                              values={entry.personaFilter?.names}
                              splitRegex={/[,，]/}
                              onChangeValues={(names) => {
                                updateEditingCard('worldBookEntries', allEntries.map((item: any, itemIndex: any) => {
                                  if (itemIndex !== index) return item;
                                  const prev = item.personaFilter || {};
                                  const next = { ...prev, names: names.length > 0 ? names : undefined };
                                  const empty = !next.isExclude && !(next.names?.length) && !(next.requiredNames?.length) && !(next.excludedNames?.length);
                                  return { ...item, personaFilter: empty ? undefined : next };
                                }));
                              }}
                              placeholder="限定玩家人设 personaFilter（逗号分隔，可选）"
                              className="min-w-[160px] flex-1 rounded-lg border border-violet-200 bg-white px-2 py-0.5 text-[9.5px] text-slate-700 outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleGenerateSingleField('lorebook')}
                    disabled={Boolean(generatingFieldKey)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-pink-200 bg-pink-50/80 py-2.5 text-[10px] font-bold text-pink-700 hover:bg-pink-100 transition active:scale-95 disabled:opacity-40 shadow-xs"
                  >
                    <Sparkles className={`h-3.5 w-3.5 text-pink-500 ${generatingFieldKey === 'lorebook' ? 'animate-spin' : ''}`} />
                    <span>{generatingFieldKey === 'lorebook' ? 'AI 正在构思设定...' : 'AI 构思世界书条目'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `studio_world_${Date.now()}`;
                      setExpandedStudioWbIds((prev: any) => ({ ...prev, [newId]: true }));
                      updateEditingCard('worldBookEntries', [...allEntries, { id: newId, keywords: ['新关键词'], content: '填写命中后注入的剧情设定。', enabled: true }]);
                    }}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-dashed border-pink-300 bg-white py-2.5 text-[10px] font-bold text-slate-600 hover:bg-pink-50 transition active:scale-95 shadow-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    手动添加空白条目
                  </button>
                </div>
              </div>
            );
  }
  if (activeKey === 'regex') {
    return (
      <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-violet-100 bg-violet-50/50 p-3">
                <div>
                  <p className="text-[10.5px] font-black text-violet-900">角色卡内置 ST 正则脚本 ({editingCard.regexScripts?.length || 0})</p>
                  <p className="text-[8.5px] text-violet-700/80">随本角色卡导入导出，仅在与本角色对话时生效（支持 markdownOnly / promptOnly）。</p>
                </div>
                <button
                  type="button"
                  onClick={() => updateEditingCard('regexScripts', [
                    ...(editingCard.regexScripts || []),
                    {
                      id: `card_rx_${Date.now().toString(36)}`,
                      scriptName: `角色正则 ${(editingCard.regexScripts?.length || 0) + 1}`,
                      findRegex: '',
                      replaceString: '',
                      trimStrings: [],
                      placement: [2],
                      disabled: false,
                      markdownOnly: true,
                      promptOnly: false,
                      cardId: editingCard.id,
                    },
                  ])}
                  className="flex shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-2.5 py-1.5 text-[9.5px] font-black text-white shadow-xs active:scale-95"
                >
                  <Plus className="h-3 w-3" />添加脚本
                </button>
              </div>
              {(editingCard.regexScripts || []).map((script: any, idx: any) => (
                <div key={script.id} className="space-y-2 rounded-2xl border border-violet-100 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={script.scriptName}
                      onChange={(e) => {
                        const next = [...(editingCard.regexScripts || [])];
                        next[idx] = { ...script, scriptName: e.target.value };
                        updateEditingCard('regexScripts', next);
                      }}
                      placeholder="脚本名称"
                      className="min-w-0 flex-1 rounded-lg border border-violet-100 bg-slate-50/70 px-2 py-1 text-[10.5px] font-bold"
                    />
                    <label className="flex items-center gap-1 text-[9px] font-bold text-slate-600">
                      <input
                        type="checkbox"
                        checked={!script.disabled}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, disabled: !e.target.checked };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="accent-violet-600"
                      />
                      启用
                    </label>
                    <button
                      type="button"
                      onClick={() => updateEditingCard('regexScripts', (editingCard.regexScripts || []).filter((_: any, i: any) => i !== idx))}
                      aria-label={`删除正则 ${script.scriptName}`}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    value={script.findRegex}
                    onChange={(e) => {
                      const next = [...(editingCard.regexScripts || [])];
                      next[idx] = { ...script, findRegex: e.target.value };
                      updateEditingCard('regexScripts', next);
                    }}
                    placeholder="查找正则（例如 /<status>[\s\S]*?<\/status>/gi）"
                    className="w-full rounded-lg border border-violet-100 bg-slate-50/70 px-2 py-1.5 font-mono text-[10px]"
                  />
                  <textarea
                    rows={2}
                    value={script.replaceString}
                    onChange={(e) => {
                      const next = [...(editingCard.regexScripts || [])];
                      next[idx] = { ...script, replaceString: e.target.value };
                      updateEditingCard('regexScripts', next);
                    }}
                    placeholder="替换为（留空删除，支持 $1、{{match}} 或 HTML 卡片）"
                    className="w-full resize-y rounded-lg border border-violet-100 bg-slate-50/70 px-2 py-1.5 font-mono text-[10px]"
                  />
                  <div className="flex flex-wrap gap-2 text-[9px] font-bold text-slate-600">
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
                          checked={(script.placement || [2]).includes(code)}
                          onChange={(e) => {
                            const next = [...(editingCard.regexScripts || [])];
                            const cur = script.placement || [2];
                            next[idx] = {
                              ...script,
                              placement: e.target.checked ? [...new Set([...cur, code])] : cur.filter((p: any) => p !== code),
                            };
                            updateEditingCard('regexScripts', next);
                          }}
                          className="accent-violet-600"
                        />
                        {label}
                      </label>
                    ))}
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={script.markdownOnly}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, markdownOnly: e.target.checked };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="accent-violet-600"
                      />
                      仅美化显示
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={script.promptOnly}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, promptOnly: e.target.checked };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="accent-violet-600"
                      />
                      仅发给 AI 时生效
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={script.runOnEdit === true}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, runOnEdit: e.target.checked };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="accent-violet-600"
                      />
                      改楼运行
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[8.5px] font-bold text-slate-600">
                    <label>
                      宏替换
                      <select
                        value={script.substituteRegex ?? 0}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, substituteRegex: Number(e.target.value) as 0 | 1 | 2 };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="mt-0.5 w-full rounded border border-violet-100 bg-slate-50/70 px-1.5 py-0.5 text-[9px]"
                      >
                        <option value={0}>0·不替换</option>
                        <option value={1}>1·Raw</option>
                        <option value={2}>2·Escaped</option>
                      </select>
                    </label>
                    <label>
                      minDepth
                      <input
                        type="number"
                        min={0}
                        value={script.minDepth ?? ''}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, minDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) };
                          updateEditingCard('regexScripts', next);
                        }}
                        placeholder="不限"
                        className="mt-0.5 w-full rounded border border-violet-100 bg-slate-50/70 px-1.5 py-0.5 font-mono text-[9px]"
                      />
                    </label>
                    <label>
                      maxDepth
                      <input
                        type="number"
                        min={0}
                        value={script.maxDepth ?? ''}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, maxDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) };
                          updateEditingCard('regexScripts', next);
                        }}
                        placeholder="不限"
                        className="mt-0.5 w-full rounded border border-violet-100 bg-slate-50/70 px-1.5 py-0.5 font-mono text-[9px]"
                      />
                    </label>
                  </div>
                  <DelimitedListInput
                    values={script.trimStrings}
                    joinSeparator=" | "
                    splitRegex={/\s*\|\s*/}
                    trimItems={false}
                    onChangeValues={(trimStrings) => {
                      const next = [...(editingCard.regexScripts || [])];
                      next[idx] = { ...script, trimStrings };
                      updateEditingCard('regexScripts', next);
                    }}
                    placeholder="trimStrings 修剪子串（可选，用 | 分隔多个）"
                    className="w-full rounded-lg border border-violet-100 bg-slate-50/70 px-2 py-1 font-mono text-[9px]"
                  />
                </div>
              ))}
              {(!editingCard.regexScripts || editingCard.regexScripts.length === 0) && (
                <div className="rounded-2xl border border-dashed border-violet-200 p-6 text-center text-[10px] text-slate-500">
                  该角色卡暂无内置正则脚本。点右上角可手动添加，或导入带 <code>regex_scripts</code> 的 PNG/JSON/.charx 卡自动带入。
                </div>
              )}
            </div>
    );
  }
  if (activeKey === 'visuals') {
    return (
      <div className="mt-4 space-y-4">
              <input
                ref={wallpaperFileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleWallpaperUpload(e)}
                className="hidden"
              />
              <input
                ref={spriteFileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleSpriteUpload(e)}
                className="hidden"
              />

              {visualUploadError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 text-[10px] text-rose-700">
                  {visualUploadError}
                </div>
              )}

              {/* 专属场景背景壁纸 */}
              <div className="rounded-2xl border border-pink-100 bg-white/90 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h5 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <ImageIcon className="h-3.5 w-3.5 text-pink-500" />
                      角色专属场景壁纸
                    </h5>
                    <p className="text-[9px] text-slate-500">
                      进入该角色聊天时自动呈现专属场景，带安全暗色遮罩保护文字可读性
                    </p>
                  </div>
                  {editingCard.sceneWallpaper && (
                    <button
                      type="button"
                      onClick={removeWallpaper}
                      className="text-[9px] font-bold text-rose-500 hover:text-rose-600"
                    >
                      移除壁纸
                    </button>
                  )}
                </div>

                {editingCard.sceneWallpaper ? (
                  <div className="relative h-36 w-full overflow-hidden rounded-xl border border-pink-100">
                    <img
                      src={editingCard.sceneWallpaper}
                      alt="场景壁纸预览"
                      className="h-full w-full object-cover"
                    />
                    <div
                      className="absolute inset-0 flex flex-col justify-end p-2.5 backdrop-blur-[1px]"
                      style={{
                        backgroundColor: `rgba(2, 6, 23, ${editingCard.sceneWallpaperOverlay ?? 0.65})`,
                      }}
                    >
                      <span className="text-[10px] font-bold text-white drop-shadow">
                        实机暗度预览 (遮罩 {Math.round((editingCard.sceneWallpaperOverlay ?? 0.65) * 100)}%)
                      </span>
                      <span className="text-[8.5px] text-slate-300 drop-shadow">
                        “角色台词与动作描述在此背景下保持清晰可读”
                      </span>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => wallpaperFileInputRef.current?.click()}
                    className="flex h-24 w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-pink-200 bg-pink-50/30 p-3 text-center transition-colors hover:border-pink-400 hover:bg-pink-50/60"
                  >
                    <Upload className="h-5 w-5 text-pink-500 mb-1" />
                    <span className="text-[10px] font-bold text-slate-700">点击上传专属场景壁纸</span>
                    <span className="text-[8.5px] text-slate-400">支持横图/竖图，自动优化压缩至 WebP</span>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => wallpaperFileInputRef.current?.click()}
                    className="flex-1 flex items-center justify-center gap-1 rounded-xl border border-pink-200 bg-pink-50/80 py-2 text-[10px] font-bold text-pink-700 hover:bg-pink-100 transition active:scale-95"
                  >
                    <Upload className="h-3 w-3" />
                    {editingCard.sceneWallpaper ? '替换壁纸图片' : '选择图片上传'}
                  </button>
                </div>

                {editingCard.sceneWallpaper && (
                  <div className="space-y-1.5 pt-1 border-t border-pink-100">
                    <div className="flex items-center justify-between text-[9px] font-bold text-slate-600">
                      <span>安全暗色遮罩</span>
                      <span className="font-mono text-pink-600">
                        {Math.round((editingCard.sceneWallpaperOverlay ?? 0.65) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={0.9}
                      step={0.05}
                      value={editingCard.sceneWallpaperOverlay ?? 0.65}
                      onChange={(e) => updateEditingCard('sceneWallpaperOverlay', Number(e.target.value))}
                      className="w-full accent-pink-500"
                    />
                    <p className="text-[8px] text-slate-400">
                      数值越高背景越暗，气泡和动作着色文字越突出。推荐 60% ~ 75%。
                    </p>
                  </div>
                )}
              </div>

              {/* Wave 38: `.charx` V3 内嵌资产库入口 */}
              {editingCard.v3Assets && Object.keys(editingCard.v3Assets).length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-black text-indigo-900">
                      📦 V3 内嵌资产库（{Object.keys(editingCard.v3Assets).length} 项）
                    </div>
                    <p className="text-[9px] text-indigo-700/80">
                      浏览 `.charx` 角色卡自带的隐藏 CG / 场景 / 表情，一键设为壁纸、头像或绑定表情槽。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowV3AssetsModal(true)}
                    className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-indigo-700 active:scale-95 transition"
                  >
                    打开资产库
                  </button>
                </div>
              )}

              {/* 角色专属表情差分立绘 */}
              <div className="rounded-2xl border border-pink-100 bg-white/90 p-3 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h5 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <span className="text-sm">🎭</span>
                      8 槽位表情差分立绘 & 多套换装 (Costumes)
                    </h5>
                    <p className="text-[9px] text-slate-500">
                      支持一键导入扁平/分目录 .zip 立绘包，或用生图通道批量补全缺失表情；聊天中可用 <code>/costume 服装名</code> 即时换装。
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {exprPackProgress?.running ? (
                      <button
                        type="button"
                        onClick={() => exprPackAbortRef.current?.abort()}
                        className="rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[9.5px] font-black text-rose-700 hover:bg-rose-100 transition"
                      >
                        ⏹ 停止 ({exprPackProgress.current}/{exprPackProgress.total} {exprPackProgress.label})
                      </button>
                    ) : (() => {
                      const missingCount = getMissingExpressionEmotions(editingCard).length;
                      return (
                        <button
                          type="button"
                          onClick={handleBatchGenerateMissingExpressions}
                          disabled={missingCount === 0}
                          className="rounded-xl border border-pink-200 bg-pink-50 px-2.5 py-1.5 text-[9.5px] font-black text-pink-700 hover:bg-pink-100 disabled:opacity-45 transition"
                          title="结合角色外貌锁与设定，串行补全全部空缺表情槽"
                        >
                          🎨 AI 补全缺失表情 ({missingCount})
                        </button>
                      );
                    })()}
                    <label className="cursor-pointer rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[9.5px] font-black text-violet-700 hover:bg-violet-100 transition">
                      📦 导入 .zip 立绘包
                      <input
                        type="file"
                        accept=".zip,application/zip"
                        className="hidden"
                        onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file || !editingCard) return;
                        if (file.size > 40_000_000) {
                          e.target.value = '';
                          setVisualUploadError('ZIP 立绘包超过 40 MB 上限，请分批导入或压缩图片后重试');
                          return;
                        }
                        const targetCardId = editingCard.id;
                        const hadDefaultExpressions = Object.keys(editingCard.expressions || {}).length > 0;
                        try {
                          const defaultName = file.name.replace(/\.zip$/i, '').trim().slice(0, 24) || '新换装';
                          const imported = await importSpritePackFromZip(await file.arrayBuffer(), defaultName);
                          if (imported.importedCount === 0) {
                            setVisualUploadError('压缩包内未识别到带情绪名（如 happy/blush/angry/neutral）的图片文件');
                            return;
                          }
                          setVisualUploadError('');
                          for (const [cName, sprites] of Object.entries(imported.costumes)) {
                            upsertCardCostume(targetCardId, cName, sprites, false);
                          }
                          // 如果扁平单包且当前角色尚未上传默认立绘，同时填充默认 expressions（仅在仍编辑同一张卡时写入）
                          const firstSprites = imported.costumes[imported.costumeNames[0]];
                          if (imported.costumeNames.length === 1 && firstSprites && !hadDefaultExpressions) {
                            setEditingCard((prev: any) => (prev && prev.id === targetCardId
                              ? { ...prev, expressions: { ...(prev.expressions || {}), ...firstSprites } }
                              : prev));
                          } else if (imported.costumeNames[0]) {
                            setCardActiveCostume(targetCardId, imported.costumeNames[0]);
                            setEditingCard((prev: any) => (prev && prev.id === targetCardId ? { ...prev } : prev));
                          }
                          showNotice(`已导入 ${imported.importedCount} 张差分立绘（${imported.costumeNames.length} 套换装：${imported.costumeNames.join('、')}）`);
                        } catch (err) {
                          setVisualUploadError(err instanceof Error ? err.message : 'ZIP 立绘包导入失败');
                        } finally {
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                  </div>
                </div>
                {(() => {
                  const costumeState = getCardCostumeState(editingCard.id);
                  const names = Object.keys(costumeState.costumes);
                  if (names.length === 0) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-violet-100 bg-violet-50/40 px-2.5 py-2 text-[9.5px]">
                      <span className="font-black text-violet-800">👗 当前换装:</span>
                      <button
                        type="button"
                        onClick={() => {
                          setCardActiveCostume(editingCard.id, 'default');
                          setEditingCard((prev: any) => (prev ? { ...prev } : prev));
                        }}
                        className={`rounded-full px-2 py-0.5 font-bold transition ${
                          !costumeState.activeCostume ? 'bg-violet-600 text-white' : 'border border-violet-200 bg-white text-slate-600 hover:bg-violet-100'
                        }`}
                      >
                        默认立绘
                      </button>
                      {names.map((cName) => {
                        const active = costumeState.activeCostume === cName;
                        const cnt = Object.keys(costumeState.costumes[cName]?.sprites || {}).length;
                        return (
                          <span key={cName} className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setCardActiveCostume(editingCard.id, cName);
                                setEditingCard((prev: any) => (prev ? { ...prev } : prev));
                              }}
                              className={`rounded-l-full px-2 py-0.5 font-bold transition ${
                                active ? 'bg-violet-600 text-white' : 'border border-violet-200 bg-white text-violet-800 hover:bg-violet-100'
                              }`}
                            >
                              {cName} ({cnt})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (typeof window !== 'undefined' && !window.confirm(`确定删除换装「${cName}」（共 ${cnt} 张立绘）吗？此操作无法撤销。`)) {
                                  return;
                                }
                                deleteCardCostume(editingCard.id, cName);
                                setEditingCard((prev: any) => (prev ? { ...prev } : prev));
                              }}
                              title={`删除换装「${cName}」`}
                              className="rounded-r-full border border-l-0 border-violet-200 bg-white px-1.5 py-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              ×
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CANONICAL_TAVERN_EMOTIONS.map((info) => {
                    const key = info.key;
                    const spriteUrl = editingCard.expressions?.[key];
                    return (
                      <div
                        key={key}
                        className={`flex flex-col items-center rounded-xl border p-2 text-center transition-all ${
                          spriteUrl
                            ? 'border-pink-200 bg-pink-50/40 shadow-xs'
                            : 'border-slate-100 bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-center gap-1 mb-1">
                          <span className="text-sm">{info.icon}</span>
                          <span className="text-[9.5px] font-black text-slate-700">{info.label}</span>
                        </div>
                        <span className="text-[8px] font-mono text-slate-400 mb-1.5">({key})</span>

                        <div className="relative h-24 w-full overflow-hidden rounded-lg bg-white border border-pink-100 flex items-center justify-center mb-1.5">
                          {spriteUrl ? (
                            <img
                              src={spriteUrl}
                              alt={info.label}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center p-1 text-slate-300">
                              <span className="text-2xl opacity-40">{info.icon}</span>
                              <span className="text-[7.5px] mt-0.5 text-slate-400">缺省回退</span>
                            </div>
                          )}
                        </div>

                        <div className="flex w-full gap-1">
                          <button
                            type="button"
                            onClick={() => triggerUploadSprite(key)}
                            className="flex-1 rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 py-1 text-[8.5px] font-bold text-white transition shadow-xs active:scale-95"
                          >
                            {spriteUrl ? '替换' : '上传'}
                          </button>
                          {spriteUrl && (
                            <button
                              type="button"
                              onClick={() => removeSprite(key)}
                              className="rounded-lg bg-slate-100 hover:bg-rose-50 px-1.5 py-1 text-[8.5px] text-slate-400 hover:text-rose-500 transition"
                              title="清除该差分"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Wave 27: 自定义表情差分标签 + 同表情多立绘随机轮换 */}
              <div className="rounded-3xl border border-violet-200/80 bg-violet-50/45 p-3.5 space-y-2.5">
                <input
                  ref={customExprFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleCustomExprFileUpload}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-[11px] font-black text-violet-900">✨ 自定义表情差分 &amp; 多图轮换</h4>
                    <p className="text-[9px] text-slate-500">
                      支持任意标签（如 <code className="font-mono">shy</code> / <code className="font-mono">crying</code> / <code className="font-mono">combat</code>），或填入已有情绪名（如 <code className="font-mono">happy</code>）为同一表情添加最多 8 张轮换差分。
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    value={newCustomExprTag}
                    onChange={(e) => setNewCustomExprTag(e.target.value.slice(0, 32))}
                    placeholder="标签名（如 shy / blush / happy）"
                    className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-violet-400"
                  />
                  <button
                    type="button"
                    onClick={() => triggerUploadCustomExpr(newCustomExprTag)}
                    className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-violet-700 active:scale-95"
                  >
                    + 上传多图差分
                  </button>
                </div>
                {Object.keys(customExpressions).length > 0 ? (
                  <div className="space-y-2">
                    {Object.entries(customExpressions as Record<string, string[]>).map(([tag, urls]) => (
                      <div key={tag} className="rounded-2xl border border-violet-100 bg-white p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10.5px] font-black text-violet-800">
                            [EMOTION:{tag}] <span className="text-[9px] font-bold text-slate-400">({urls.length}/8 张轮换)</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => triggerUploadCustomExpr(tag)}
                              className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-bold text-violet-700 hover:bg-violet-100"
                            >
                              + 追加变体
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!editingCard?.id) return;
                                setCustomExpressions(removeCardCustomExpressionSprite(editingCard.id, tag));
                              }}
                              className="rounded-lg border border-rose-100 bg-rose-50 px-2 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
                            >
                              清空
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {urls.map((url, idx) => (
                            <div key={`${tag}_${idx}`} className="relative h-14 w-12 overflow-hidden rounded-xl border border-violet-100 bg-slate-50">
                              <img src={url} alt={`${tag}-${idx + 1}`} className="h-full w-full object-contain" />
                              <button
                                type="button"
                                aria-label={`删除 ${tag} 第 ${idx + 1} 张`}
                                onClick={() => {
                                  if (!editingCard?.id) return;
                                  setCustomExpressions(removeCardCustomExpressionSprite(editingCard.id, tag, idx));
                                }}
                                className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900/70 text-[9px] text-white hover:bg-rose-600"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[9.5px] text-slate-400">尚未添加自定义表情或同表情多图变体。</p>
                )}
              </div>
            </div>
    );
  }
  if (activeKey === 'voice') {
    return (
      <div className="mt-4 space-y-3">
        <div className="rounded-2xl border border-pink-100 bg-pink-50/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <div><p className="text-[10px] font-black text-pink-800">当前全局引擎</p><p className="mt-0.5 text-xs font-black text-slate-800">{currentTtsLabel}</p></div>
            <span className="rounded-full bg-pink-100 px-2 py-1 text-[9px] font-bold text-pink-700">系统设置同步</span>
          </div>
          <p className="mt-2 text-[9px] leading-4 text-slate-500">角色音色只在保存时的 TTS 引擎中生效。切换到其他引擎或音色不可用时，会自动使用系统设置中的全局预设音色。</p>
        </div>
        <label className="flex items-center justify-between rounded-xl border border-pink-100 bg-white p-3 text-xs font-bold text-slate-800">启用角色专属 TTS 音色<input type="checkbox" checked={editingCard.voiceSettings?.enabled === true} onChange={(event) => updateEditingCard('voiceSettings', { ...(editingCard.voiceSettings || { enabled: false }), enabled: event.target.checked })} className="h-4 w-4 accent-pink-500" /></label>

        {editingCard.voiceSettings?.enabled === true && currentTtsVoiceOptions.length > 0 && <>
          {editingCard.voiceSettings.engine && editingCard.voiceSettings.engine !== safetyConfig.ttsEngine && <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[9px] font-bold leading-4 text-amber-800">该角色保存的是 {editingCard.voiceSettings.engine === 'siliconflow' ? '硅基流动' : '火山豆包'} 音色，与当前引擎不同；聊天中暂时使用全局预设。选择下方音色可改为当前引擎。</p>}
          <div className="grid grid-cols-2 gap-2">
            {currentTtsVoiceOptions.map((voice: any) => {
              const selected = editingCard.voiceSettings?.engine === safetyConfig.ttsEngine && editingCard.voiceSettings?.voiceId === voice.id;
              return <button key={voice.id} type="button" title={voice.id} onClick={() => updateEditingCard('voiceSettings', {
                ...(editingCard.voiceSettings || { enabled: true }),
                enabled: true,
                engine: safetyConfig.ttsEngine === 'siliconflow' ? 'siliconflow' : 'volcengine_tts',
                voiceId: voice.id,
                voiceName: voice.name,
                profileId: undefined,
              })} className={`rounded-xl border px-2.5 py-2.5 text-left transition-all ${selected ? 'border-pink-400 bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm' : 'border-pink-100 bg-white text-slate-700 hover:border-pink-200'}`}><span className="block truncate text-[10px] font-bold">{voice.name}</span><span className={`mt-0.5 block text-[8.5px] ${selected ? 'text-white/90' : 'text-slate-400'}`}>{voice.gender} · {voice.detail}</span></button>;
            })}
          </div>

          {currentTtsVoiceProfiles.length > 0 && <div className="space-y-2 rounded-2xl border border-pink-100 bg-pink-50/40 p-3">
            <div><p className="text-[10px] font-black text-pink-800">已保存的角色声线</p><p className="mt-0.5 text-[8.5px] text-slate-500">来自系统设置的声线工坊，选择后会连同调音参数一起应用。</p></div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {currentTtsVoiceProfiles.map((profile: any) => {
                const selected = editingCard.voiceSettings?.profileId === profile.id;
                return <button key={profile.id} type="button" onClick={() => updateEditingCard('voiceSettings', {
                  enabled: true,
                  engine: profile.engine,
                  voiceId: profile.baseVoiceId,
                  voiceName: profile.baseVoiceName,
                  profileId: profile.id,
                  speed: profile.rate,
                  pitch: profile.pitch,
                  gain: profile.gain,
                })} className={`rounded-xl border px-2.5 py-2 text-left transition ${selected ? 'border-pink-400 bg-pink-500 text-white' : 'border-pink-100 bg-white text-slate-700'}`}>
                  <span className="block truncate text-[10px] font-bold">{profile.name}</span>
                  <span className={`mt-0.5 block truncate text-[8.5px] ${selected ? 'text-white/90' : 'text-slate-400'}`}>{profile.baseVoiceName} · {profile.rate.toFixed(1)}x · {profile.gain > 0 ? '+' : ''}{profile.gain}dB</span>
                </button>;
              })}
            </div>
          </div>}

          {resolveTavernVoiceConfig(editingCard.voiceSettings, safetyConfig.ttsEngine) && <div className="space-y-2 rounded-2xl border border-pink-100 bg-white p-3">
            <div className="flex items-center justify-between text-[9px] font-bold text-slate-600"><span>角色语速</span><span className="font-mono text-pink-600">{(editingCard.voiceSettings?.speed ?? 1).toFixed(1)}x</span></div>
            <input type="range" min={0.7} max={1.4} step={0.1} value={editingCard.voiceSettings?.speed ?? 1} onChange={(event) => updateEditingCard('voiceSettings', { ...editingCard.voiceSettings!, profileId: undefined, speed: Number(event.target.value) })} className="w-full accent-pink-500" />
            {safetyConfig.ttsEngine === 'volcengine_tts' && <><div className="flex items-center justify-between text-[9px] font-bold text-slate-600"><span>角色音调</span><span className="font-mono text-cyan-600">{(editingCard.voiceSettings?.pitch ?? 1).toFixed(2)}x</span></div><input type="range" min={0.8} max={1.3} step={0.05} value={editingCard.voiceSettings?.pitch ?? 1} onChange={(event) => updateEditingCard('voiceSettings', { ...editingCard.voiceSettings!, profileId: undefined, pitch: Number(event.target.value) })} className="w-full accent-cyan-500" /></>}
            <div className="flex items-center justify-between text-[9px] font-bold text-slate-600"><span>角色音量增益</span><span className="font-mono text-amber-600">{(editingCard.voiceSettings?.gain ?? 0) > 0 ? '+' : ''}{editingCard.voiceSettings?.gain ?? 0} dB</span></div>
            <input type="range" min={-10} max={10} step={1} value={editingCard.voiceSettings?.gain ?? 0} onChange={(event) => updateEditingCard('voiceSettings', { ...editingCard.voiceSettings!, profileId: undefined, gain: Number(event.target.value) })} className="w-full accent-amber-500" />
          </div>}
          {!resolveTavernVoiceConfig(editingCard.voiceSettings, safetyConfig.ttsEngine) && <p className="rounded-xl bg-slate-50 px-3 py-2 text-[9px] font-bold text-slate-500">尚未选择当前引擎的角色音色，实际朗读将使用全局预设。</p>}
        </>}

        {editingCard.voiceSettings?.enabled === true && currentTtsVoiceOptions.length === 0 && <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-[9px] font-bold leading-4 text-slate-600">当前引擎没有可供角色单独选择的在线音色，角色会直接使用系统设置中的全局预设。</p>}
        <button type="button" onClick={() => void import('../../core/voice/ttsManager').then(({ TTSManager }) => TTSManager.getInstance().speak(`你好，我是${editingCard.name}，这是我的角色语音试听。`, resolveTavernVoiceConfig(editingCard.voiceSettings, safetyConfig.ttsEngine), undefined, undefined, undefined, undefined, { force: true })).catch((err) => console.warn('TTS preview error:', err))} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50/70 py-2.5 text-[10px] font-black text-pink-700 hover:bg-pink-100 transition active:scale-95"><Volume2 className="h-3.5 w-3.5" />试听当前实际音色</button>

        {(() => {
          const cardOverride: TavernCardOverride = getTavernCardOverride(editingCard.id) || {};
          const savedProfiles = loadTavernConnectionProfiles();
          const jbPresets = loadTavernJailbreakConfig().presets;
          const effectiveProfileId = editingCard.preferredProfileId || cardOverride.profileId || '';
          const effectivePresetId = editingCard.preferredPresetId || cardOverride.presetId || '';
          const patchOverride = (patch: Partial<TavernCardOverride>, silent = false) => {
            saveTavernCardOverride(editingCard.id, { ...cardOverride, ...patch });
            setOverrideTick((t: number) => t + 1);
            if (!silent) showNotice('角色专属模型/预设/音色覆盖已保存');
          };
          return (
            <div className="space-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3">
              <div>
                <p className="text-[10.5px] font-black text-indigo-900">⚡ 单聊专属联动覆盖（切卡自动生效，不改全局）</p>
                <p className="text-[8.5px] text-slate-500">可为本角色单独绑定模型连接方案、破甲预设及自定义 TTS 音色 ID（文本项失焦自动保存）。</p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[9.5px] font-bold text-slate-700">
                  专属模型连接方案
                  <select
                    value={effectiveProfileId}
                    onChange={(e) => {
                      const nextId = e.target.value || undefined;
                      updateEditingCard('preferredProfileId', nextId);
                      patchOverride({ profileId: nextId });
                    }}
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                  >
                    <option value="">跟随全局模型通道</option>
                    {savedProfiles.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.model})</option>
                    ))}
                  </select>
                </label>
                <label className="block text-[9.5px] font-bold text-slate-700">
                  专属破甲 / 编排预设
                  <select
                    value={effectivePresetId}
                    onChange={(e) => {
                      const nextId = e.target.value || undefined;
                      updateEditingCard('preferredPresetId', nextId);
                      patchOverride({ presetId: nextId });
                    }}
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                  >
                    <option value="">跟随全局破甲预设</option>
                    {jbPresets.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block text-[9.5px] font-bold text-slate-700">
                专属自定义 TTS 音色 ID（Fish Reference ID / ElevenLabs / OpenAI Voice）
                <input
                  value={ttsVoiceIdDraft}
                  onChange={(e) => setTtsVoiceIdDraft(e.target.value)}
                  onBlur={() => {
                    const nextVal = ttsVoiceIdDraft.trim() || undefined;
                    if (nextVal !== (cardOverride.customTtsVoiceId || undefined)) {
                      patchOverride({ customTtsVoiceId: nextVal });
                    }
                  }}
                  placeholder="留空则沿用全局自定义 TTS 音色"
                  className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                />
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="block text-[9.5px] font-bold text-slate-700">
                  角色专属温度 (0~2)
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={2}
                    value={cardOverride.temperature ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      patchOverride({ temperature: raw !== '' ? Number(raw) : undefined });
                    }}
                    placeholder="跟随全局"
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                  />
                </label>
                <label className="block text-[9.5px] font-bold text-slate-700">
                  角色最大输出 Token
                  <input
                    type="number"
                    step="128"
                    min={128}
                    max={65536}
                    value={cardOverride.maxTokens ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      patchOverride({ maxTokens: raw !== '' ? Number(raw) : undefined });
                    }}
                    placeholder="跟随全局"
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                  />
                </label>
                <label className="block text-[9.5px] font-bold text-slate-700">
                  角色思考强度覆写
                  <select
                    value={cardOverride.reasoningEffort ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      patchOverride({ reasoningEffort: (raw || undefined) as any });
                    }}
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-700"
                  >
                    <option value="">跟随全局通道</option>
                    <option value="none">none（关闭）</option>
                    <option value="minimal">minimal</option>
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                    <option value="xhigh">xhigh</option>
                    <option value="max">max</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[9.5px] font-bold text-slate-700">
                  角色专属 CFG 引导系数（ST cfg-scale，0.5~5.0）
                  <input
                    type="number"
                    step="0.1"
                    min={0.5}
                    max={5}
                    value={cardOverride.cfgScale ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      patchOverride({ cfgScale: raw ? Number(raw) : undefined });
                    }}
                    placeholder="留空则跟随全局通道"
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                  />
                </label>
                <label className="block text-[9.5px] font-bold text-slate-700">
                  角色专属负向提示词（Negative Prompt）
                  <input
                    value={negPromptDraft}
                    onChange={(e) => setNegPromptDraft(e.target.value)}
                    onBlur={() => {
                      const nextVal = negPromptDraft.trim() || undefined;
                      if (nextVal !== (cardOverride.negativePrompt || undefined)) {
                        patchOverride({ negativePrompt: nextVal });
                      }
                    }}
                    placeholder="如：不要跳出人设、不要使用现代网络梗"
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[9.5px] font-bold text-slate-700">
                  GPT-SoVITS 参考音频路径（可选）
                  <input
                    value={refAudioDraft}
                    onChange={(e) => setRefAudioDraft(e.target.value)}
                    onBlur={() => {
                      const nextVal = refAudioDraft.trim() || undefined;
                      if (nextVal !== (cardOverride.customTtsRefAudioPath || undefined)) {
                        patchOverride({ customTtsRefAudioPath: nextVal });
                      }
                    }}
                    placeholder="如 ref/char.wav"
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                  />
                </label>
                <label className="block text-[9.5px] font-bold text-slate-700">
                  GPT-SoVITS 参考台词（可选）
                  <input
                    value={refPromptDraft}
                    onChange={(e) => setRefPromptDraft(e.target.value)}
                    onBlur={() => {
                      const nextVal = refPromptDraft.trim() || undefined;
                      if (nextVal !== (cardOverride.customTtsPromptText || undefined)) {
                        patchOverride({ customTtsPromptText: nextVal });
                      }
                    }}
                    placeholder="参考音频对应的台词"
                    className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                  />
                </label>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }
  return null;
};
