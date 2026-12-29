// Wave 65 (Split 20.4): Lazy Worldbook Entry Editor drawer extracted from TavernWorldbookManager.tsx
import React from 'react';
import { DelimitedListInput } from './DelimitedListInput';
import { Save, X } from 'lucide-react';
import { TavernMacroAutocompletePopover } from './TavernMacroAutocomplete';
import { estimateTavernTokenCount } from '../../core/tavern/tavernMemory';
import { TavernWorldbookPosition, TavernWorldbookRole, TavernWorldbookSelectiveLogic } from '../../core/tavern/tavernWorldbooks';

export const TavernWorldbookEntryEditor: React.FC<Record<string, any>> = ({
  closeEntryDraftSafely,
  entryContentRef,
  entryDraft,
  entryEditorRef,
  entryMacroCursor,
  entryMacroForceOpen,
  isEntryDraftDirty,
  saveEntry,
  selected,
  setEntryDraft,
  setEntryMacroCursor,
  setEntryMacroForceOpen,
}) => (
              <div ref={entryEditorRef} className="scroll-mt-3 space-y-2.5 rounded-2xl border-2 border-pink-200 bg-white/[0.98] p-4 shadow-xl backdrop-blur-xl">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <h5 className="text-[11px] font-black text-slate-800">编辑剧情条目</h5>
                    {isEntryDraftDirty() && (
                      <span data-testid="wb-entry-dirty-badge" className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[8.5px] font-black text-amber-800">
                        未保存
                      </span>
                    )}
                  </div>
                  <button type="button" onClick={() => closeEntryDraftSafely()} aria-label="关闭条目编辑" className="text-slate-400 hover:text-slate-600">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  value={entryDraft.name}
                  onChange={(event) => setEntryDraft({ ...entryDraft, name: event.target.value })}
                  placeholder="条目名称（可选）"
                  maxLength={100}
                  className="w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                <input
                  value={entryDraft.keywordText}
                  onChange={(event) => setEntryDraft({ ...entryDraft, keywordText: event.target.value })}
                  placeholder="主关键词，逗号分隔"
                  className="w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                <input
                  value={entryDraft.secondaryText}
                  onChange={(event) => setEntryDraft({ ...entryDraft, secondaryText: event.target.value })}
                  placeholder="次关键词（可选，需再命中其中一个）"
                  className="w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                <textarea
                  ref={entryContentRef}
                  value={entryDraft.content}
                  onChange={(event) => {
                    setEntryMacroCursor(event.target.selectionStart ?? event.target.value.length);
                    setEntryMacroForceOpen(false);
                    setEntryDraft({ ...entryDraft, content: event.target.value });
                  }}
                  onKeyUp={(e) => setEntryMacroCursor(e.currentTarget.selectionStart ?? 0)}
                  onClick={(e) => setEntryMacroCursor(e.currentTarget.selectionStart ?? 0)}
                  onKeyDown={(e) => {
                    if (e.ctrlKey && e.code === 'Space') {
                      e.preventDefault();
                      setEntryMacroCursor(e.currentTarget.selectionStart ?? entryDraft.content.length);
                      setEntryMacroForceOpen(true);
                    } else if (e.key === 'Escape' && entryMacroForceOpen) {
                      setEntryMacroForceOpen(false);
                    }
                  }}
                  rows={6}
                  maxLength={12000}
                  placeholder="命中后注入给 AI 的背景、人物关系或世界规则（输入 {{ 或 Ctrl+Space 联想宏）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/50 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                <div data-wb-editor-tokens="true" className="flex items-center justify-between px-1 font-mono text-[9px] text-slate-400">
                  <span>{(entryDraft.content || '').length} / 12000 字</span>
                  <span>约 ~{estimateTavernTokenCount(entryDraft.content || '')} tokens</span>
                </div>
                <TavernMacroAutocompletePopover
                  value={entryDraft.content}
                  cursorPos={entryMacroCursor}
                  forceOpen={entryMacroForceOpen}
                  outletNames={selected?.entries.filter((e: any) => e.position === 'outlet' && e.outletName).map((e: any) => e.outletName as string) || []}
                  onDismiss={() => setEntryMacroForceOpen(false)}
                  onSelect={(nextText, nextCursor) => {
                    const clipped = nextText.slice(0, 12000);
                    setEntryDraft({ ...entryDraft, content: clipped });
                    setEntryMacroForceOpen(false);
                    setEntryMacroCursor(Math.min(nextCursor, clipped.length));
                    window.requestAnimationFrame(() => {
                      entryContentRef.current?.focus();
                      entryContentRef.current?.setSelectionRange(nextCursor, nextCursor);
                    });
                  }}
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[9px] font-bold text-slate-500">
                    注入位置
                    <select
                      value={entryDraft.position || 'after_char'}
                      onChange={(event) => setEntryDraft({ ...entryDraft, position: event.target.value as TavernWorldbookPosition })}
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-[10.5px] text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    >
                      <option value="before_char">角色卡前 (Before Char)</option>
                      <option value="after_char">角色卡后 (After Char · 默认)</option>
                      <option value="before_an">作者注释前 (Before AN)</option>
                      <option value="after_an">作者注释后 (After AN)</option>
                      <option value="before_em">对话范例前 (Before EM)</option>
                      <option value="after_em">对话范例后 (After EM)</option>
                      <option value="in_chat">聊天深度注入 (@D)</option>
                      <option value="outlet">宏插槽输出 (Outlet)</option>
                    </select>
                  </label>
                  <label className="text-[9px] font-bold text-slate-500">
                    次关键词逻辑
                    <select
                      value={entryDraft.selectiveLogic || 'and_any'}
                      onChange={(event) => setEntryDraft({ ...entryDraft, selectiveLogic: event.target.value as TavernWorldbookSelectiveLogic })}
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-[10.5px] text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    >
                      <option value="and_any">包含任一 (AND ANY)</option>
                      <option value="and_all">包含全部 (AND ALL)</option>
                      <option value="not_any">排除任一 (NOT ANY)</option>
                      <option value="not_all">排除全部 (NOT ALL)</option>
                    </select>
                  </label>
                </div>
                {entryDraft.position === 'outlet' && (
                  <label className="block text-[9px] font-bold text-slate-500">
                    Outlet 插槽名（在预设/卡片中通过 {'{{outlet::名称}}'} 引用）
                    <input
                      type="text"
                      maxLength={80}
                      value={entryDraft.outletName || ''}
                      onChange={(event) => setEntryDraft({ ...entryDraft, outletName: event.target.value })}
                      placeholder="例如：StatusRules 或 WorldLore"
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    />
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[9px] font-bold text-slate-500">
                    互斥分组 (Inclusion Group，可选)
                    <input
                      type="text"
                      maxLength={120}
                      value={entryDraft.group || ''}
                      onChange={(event) => setEntryDraft({ ...entryDraft, group: event.target.value })}
                      placeholder="同组每轮仅触发 1 条，如 weather"
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-[10.5px] text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    />
                  </label>
                  <div className="flex flex-col justify-end gap-1 pb-1 text-[9px] font-bold text-slate-500">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.ignoreBudget)} onChange={(event) => setEntryDraft({ ...entryDraft, ignoreBudget: event.target.checked })} className="accent-emerald-500 rounded" />
                      忽略单书预算 (Ignore Budget)
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.groupOverride)} onChange={(event) => setEntryDraft({ ...entryDraft, groupOverride: event.target.checked })} className="accent-violet-500 rounded" />
                      同组优先覆盖 (Group Override)
                    </label>
                  </div>
                </div>
                {entryDraft.position === 'in_chat' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[9px] font-bold text-slate-500">
                      深度 @D (0=最新)
                      <input
                        type="number"
                        min="0"
                        max="20"
                        value={entryDraft.depth ?? 0}
                        onChange={(event) => setEntryDraft({ ...entryDraft, depth: Number(event.target.value) })}
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-xs text-slate-800 outline-none"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-slate-500">
                      注入角色
                      <select
                        value={entryDraft.role || 'system'}
                        onChange={(event) => setEntryDraft({ ...entryDraft, role: event.target.value as TavernWorldbookRole })}
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-[10.5px] text-slate-800 outline-none"
                      >
                        <option value="system">System</option>
                        <option value="user">User</option>
                        <option value="assistant">Assistant</option>
                      </select>
                    </label>
                  </div>
                )}
                <div className="grid grid-cols-4 gap-1.5">
                  <label className="text-[8.5px] font-bold text-slate-500">
                    <span className="flex items-center justify-between gap-1">
                      <span>概率 %</span>
                      <input
                        type="checkbox"
                        title="启用概率触发（取消勾选则临时跳过概率但保留原百分比）"
                        checked={entryDraft.useProbability !== false}
                        onChange={(event) => setEntryDraft({ ...entryDraft, useProbability: event.target.checked })}
                        className="accent-pink-500 rounded"
                      />
                    </span>
                    <input type="number" min="0" max="100" value={entryDraft.probability ?? 100} onChange={(event) => setEntryDraft({ ...entryDraft, probability: Number(event.target.value) })} className={`mt-0.5 w-full rounded-lg border border-pink-100 bg-slate-50/50 p-1.5 text-[10px] text-slate-800 ${entryDraft.useProbability === false ? 'opacity-50' : ''}`} />
                  </label>
                  <label className="text-[8.5px] font-bold text-slate-500">
                    粘性(轮)
                    <input type="number" min="0" max="50" value={entryDraft.sticky ?? 0} onChange={(event) => setEntryDraft({ ...entryDraft, sticky: Number(event.target.value) })} className="mt-0.5 w-full rounded-lg border border-pink-100 bg-slate-50/50 p-1.5 text-[10px] text-slate-800" />
                  </label>
                  <label className="text-[8.5px] font-bold text-slate-500">
                    冷却(轮)
                    <input type="number" min="0" max="50" value={entryDraft.cooldown ?? 0} onChange={(event) => setEntryDraft({ ...entryDraft, cooldown: Number(event.target.value) })} className="mt-0.5 w-full rounded-lg border border-pink-100 bg-slate-50/50 p-1.5 text-[10px] text-slate-800" />
                  </label>
                  <label className="text-[8.5px] font-bold text-slate-500">
                    延迟(条)
                    <input type="number" min="0" max="200" value={entryDraft.delay ?? 0} onChange={(event) => setEntryDraft({ ...entryDraft, delay: Number(event.target.value) })} className="mt-0.5 w-full rounded-lg border border-pink-100 bg-slate-50/50 p-1.5 text-[10px] text-slate-800" />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="block text-[9px] font-bold text-slate-500">
                      优先级 (priority)
                      <input
                        type="number"
                        min="0"
                        max="9999"
                        value={entryDraft.priority}
                        onChange={(event) => setEntryDraft({ ...entryDraft, priority: Number(event.target.value) })}
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                      />
                    </label>
                    <label className="block text-[9px] font-bold text-slate-500">
                      注入顺序 (ST order，可选)
                      <input
                        type="number"
                        min="0"
                        max="99999"
                        value={entryDraft.order ?? ''}
                        placeholder={String(entryDraft.priority ?? 100)}
                        onChange={(event) => setEntryDraft({ ...entryDraft, order: event.target.value === '' ? undefined : Number(event.target.value) })}
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                      />
                    </label>
                  </div>
                  <div className="space-y-1.5 pt-1 text-[9px] font-bold text-slate-500">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={entryDraft.enabled} onChange={(event) => setEntryDraft({ ...entryDraft, enabled: event.target.checked })} className="accent-pink-500 rounded" />
                      启用条目
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.constant)} onChange={(event) => setEntryDraft({ ...entryDraft, constant: event.target.checked })} className="accent-sky-500 rounded" />
                      常驻蓝灯（无需关键词）
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.vectorized)} onChange={(event) => setEntryDraft({ ...entryDraft, vectorized: event.target.checked })} className="accent-violet-500 rounded" />
                      向量语义激活（无需字面词）
                    </label>
                    <label className="flex items-center justify-between gap-1.5">
                      <span>区分大小写</span>
                      <select
                        aria-label="区分大小写（三态）"
                        value={entryDraft.caseSensitive === null || entryDraft.caseSensitive === undefined ? 'global' : entryDraft.caseSensitive ? 'true' : 'false'}
                        onChange={(event) => {
                          const v = event.target.value;
                          setEntryDraft({ ...entryDraft, caseSensitive: v === 'global' ? null : v === 'true' });
                        }}
                        className="rounded-md border border-pink-100 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-slate-700"
                      >
                        <option value="global">跟随全局</option>
                        <option value="true">强制区分</option>
                        <option value="false">强制不区分</option>
                      </select>
                    </label>
                    <label className="flex items-center justify-between gap-1.5">
                      <span>整词匹配</span>
                      <select
                        aria-label="整词匹配（三态）"
                        value={entryDraft.matchWholeWords === null || entryDraft.matchWholeWords === undefined ? 'global' : entryDraft.matchWholeWords ? 'true' : 'false'}
                        onChange={(event) => {
                          const v = event.target.value;
                          setEntryDraft({ ...entryDraft, matchWholeWords: v === 'global' ? null : v === 'true' });
                        }}
                        className="rounded-md border border-pink-100 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-slate-700"
                      >
                        <option value="global">跟随全局</option>
                        <option value="true">强制开启</option>
                        <option value="false">强制关闭</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.useRegex)} onChange={(event) => setEntryDraft({ ...entryDraft, useRegex: event.target.checked })} className="accent-pink-500 rounded" />
                      正则关键词
                    </label>
                  </div>
                </div>
                <details className="rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-2.5">
                  <summary className="cursor-pointer select-none text-[10px] font-bold text-indigo-800">
                    ⚙️ ST 1.19 高阶触发、递归、分组权重、角色过滤与扩展扫描源
                  </summary>
                  <div className="mt-2.5 space-y-2.5 text-[9.5px] text-slate-700">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <label className="block font-bold text-slate-600">
                        分组权重 (Group Weight)
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          value={entryDraft.groupWeight ?? 100}
                          onChange={(e) => setEntryDraft({ ...entryDraft, groupWeight: Number(e.target.value) || 100 })}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                        />
                      </label>
                      <label className="block font-bold text-slate-600">
                        单条扫描深度 (Scan Depth)
                        <input
                          type="number"
                          min="0"
                          max="40"
                          placeholder="0=跟随全局"
                          value={entryDraft.scanDepth ?? 0}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setEntryDraft({ ...entryDraft, scanDepth: v > 0 ? Math.min(40, Math.round(v)) : undefined });
                          }}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                        />
                      </label>
                      <label className="block font-bold text-slate-600">
                        延迟到递归层级 (0=不限)
                        <input
                          type="number"
                          min="0"
                          max="10"
                          value={entryDraft.delayUntilRecursion === true ? 1 : typeof entryDraft.delayUntilRecursion === 'number' ? entryDraft.delayUntilRecursion : 0}
                          onChange={(e) => {
                            const v = Math.max(0, Math.min(10, Math.round(Number(e.target.value) || 0)));
                            setEntryDraft({ ...entryDraft, delayUntilRecursion: v > 0 ? v : undefined });
                          }}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-semibold text-slate-600">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(entryDraft.excludeRecursion)}
                          onChange={(e) => setEntryDraft({ ...entryDraft, excludeRecursion: e.target.checked })}
                          className="accent-indigo-600 rounded"
                        />
                        排除递归触发 (Exclude Recursion)
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(entryDraft.preventRecursion)}
                          onChange={(e) => setEntryDraft({ ...entryDraft, preventRecursion: e.target.checked })}
                          className="accent-indigo-600 rounded"
                        />
                        阻止向后级联 (Prevent Recursion)
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <span>组评分竞争 (Group Scoring)</span>
                        <select
                          value={entryDraft.useGroupScoring === true ? 'true' : entryDraft.useGroupScoring === false ? 'false' : 'global'}
                          onChange={(e) => {
                            const v = e.target.value;
                            setEntryDraft({
                              ...entryDraft,
                              useGroupScoring: v === 'true' ? true : v === 'false' ? false : undefined,
                            });
                          }}
                          className="rounded-md border border-indigo-200 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700"
                        >
                          <option value="global">跟随全局设置</option>
                          <option value="true">强制开启</option>
                          <option value="false">强制关闭</option>
                        </select>
                      </label>
                    </div>
                    <label className="block font-bold text-slate-600">
                      自动化触发 ID（Automation ID · 命中时自动执行同名 Quick Reply）
                      <input
                        type="text"
                        maxLength={120}
                        value={entryDraft.automationId || ''}
                        onChange={(e) => setEntryDraft({ ...entryDraft, automationId: e.target.value })}
                        placeholder="留空不触发；填写后与 QR 的 automationId 精确联动"
                        className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px]"
                      />
                    </label>
                    <div>
                      <div className="mb-1 font-bold text-slate-600">仅在指定生成场景触发（全不选 = 全部场景生效）</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(['normal', 'continue', 'regenerate', 'swipe', 'impersonate', 'quiet'] as const).map((trig) => {
                          const active = (entryDraft.triggers || []).includes(trig);
                          return (
                            <button
                              key={trig}
                              type="button"
                              onClick={() => {
                                const cur = new Set(entryDraft.triggers || []);
                                if (cur.has(trig)) cur.delete(trig);
                                else cur.add(trig);
                                setEntryDraft({ ...entryDraft, triggers: cur.size > 0 ? [...cur] : undefined });
                              }}
                              className={`rounded-md px-2 py-0.5 text-[9px] font-bold transition ${
                                active ? 'bg-indigo-600 text-white' : 'border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50'
                              }`}
                            >
                              {trig}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div data-wb-ccv3-decorators="true">
                      <div className="mb-1 font-bold text-slate-600">CCv3 快捷装饰器 (Decorators)</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(['@@activate', '@@dont_activate', '@@is_greeting 0', '@@keep_activate_after_match'] as const).map((deco) => {
                          const list: string[] = Array.isArray(entryDraft.decorators) ? entryDraft.decorators : [];
                          const active = list.includes(deco);
                          return (
                            <button
                              key={deco}
                              type="button"
                              onClick={() => {
                                const next = active ? list.filter((d) => d !== deco) : [...list, deco];
                                setEntryDraft({ ...entryDraft, decorators: next.length > 0 ? next : undefined });
                              }}
                              className={`rounded-md px-2 py-0.5 font-mono text-[9px] font-bold transition ${
                                active ? 'bg-fuchsia-600 text-white' : 'border border-fuchsia-200 bg-white text-fuchsia-700 hover:bg-fuchsia-50'
                              }`}
                            >
                              {deco}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="rounded-lg border border-indigo-100 bg-white/80 p-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-600">角色过滤 (ST 1.20 三态 Character Filter)</span>
                        <label className="flex items-center gap-1 text-[9px] font-semibold text-rose-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(entryDraft.characterFilter?.isExclude)}
                            onChange={(e) => {
                              const prev = entryDraft.characterFilter || {};
                              const next = { ...prev, isExclude: e.target.checked || undefined };
                              const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length) && !(next.requiredNames?.length) && !(next.requiredTags?.length) && !(next.excludedNames?.length) && !(next.excludedTags?.length);
                              setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                            }}
                            className="accent-rose-500 rounded"
                          />
                          反选排除模式 (Exclude)
                        </label>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <DelimitedListInput
                          values={entryDraft.characterFilter?.names}
                          splitRegex={/[,，]/}
                          onChangeValues={(names) => {
                            const prev = entryDraft.characterFilter || {};
                            const next = { ...prev, names: names.length > 0 ? names : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length) && !(next.requiredNames?.length) && !(next.requiredTags?.length) && !(next.excludedNames?.length) && !(next.excludedTags?.length);
                            setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                          }}
                          placeholder="任一角色名 one_of（逗号分隔，如：莲, Ren）"
                          className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                        <DelimitedListInput
                          values={entryDraft.characterFilter?.tags}
                          splitRegex={/[,，]/}
                          onChangeValues={(tags) => {
                            const prev = entryDraft.characterFilter || {};
                            const next = { ...prev, tags: tags.length > 0 ? tags : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length) && !(next.requiredNames?.length) && !(next.requiredTags?.length) && !(next.excludedNames?.length) && !(next.excludedTags?.length);
                            setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                          }}
                          placeholder="任一角色标签 one_of（逗号分隔，如：幻想, RPG）"
                          className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                        <DelimitedListInput
                          values={entryDraft.characterFilter?.requiredTags}
                          splitRegex={/[,，]/}
                          onChangeValues={(requiredTags) => {
                            const prev = entryDraft.characterFilter || {};
                            const next = { ...prev, requiredTags: requiredTags.length > 0 ? requiredTags : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length) && !(next.requiredNames?.length) && !(next.requiredTags?.length) && !(next.excludedNames?.length) && !(next.excludedTags?.length);
                            setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                          }}
                          placeholder="必含标签 required（AND，全部满足才触发）"
                          className="w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                        <DelimitedListInput
                          values={entryDraft.characterFilter?.requiredNames}
                          splitRegex={/[,，]/}
                          onChangeValues={(requiredNames) => {
                            const prev = entryDraft.characterFilter || {};
                            const next = { ...prev, requiredNames: requiredNames.length > 0 ? requiredNames : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length) && !(next.requiredNames?.length) && !(next.requiredTags?.length) && !(next.excludedNames?.length) && !(next.excludedTags?.length);
                            setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                          }}
                          placeholder="必含角色名 required（AND，逗号分隔）"
                          className="w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                        <DelimitedListInput
                          values={entryDraft.characterFilter?.excludedNames}
                          splitRegex={/[,，]/}
                          onChangeValues={(excludedNames) => {
                            const prev = entryDraft.characterFilter || {};
                            const next = { ...prev, excludedNames: excludedNames.length > 0 ? excludedNames : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length) && !(next.requiredNames?.length) && !(next.requiredTags?.length) && !(next.excludedNames?.length) && !(next.excludedTags?.length);
                            setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                          }}
                          placeholder="排除角色名 excluded（NOT，命中即跳过）"
                          className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                        <DelimitedListInput
                          values={entryDraft.characterFilter?.excludedTags}
                          splitRegex={/[,，]/}
                          onChangeValues={(excludedTags) => {
                            const prev = entryDraft.characterFilter || {};
                            const next = { ...prev, excludedTags: excludedTags.length > 0 ? excludedTags : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length) && !(next.requiredNames?.length) && !(next.requiredTags?.length) && !(next.excludedNames?.length) && !(next.excludedTags?.length);
                            setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                          }}
                          placeholder="排除角色标签 excludedTags（NOT，命中即跳过）"
                          className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                      </div>
                    </div>
                    <div className="rounded-lg border border-violet-100 bg-white/80 p-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-600">玩家人设过滤 (ST 1.20 三态 Persona Filter)</span>
                        <label className="flex items-center gap-1 text-[9px] font-semibold text-rose-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(entryDraft.personaFilter?.isExclude)}
                            onChange={(e) => {
                              const prev = entryDraft.personaFilter || {};
                              const next = { ...prev, isExclude: e.target.checked || undefined };
                              const empty = !next.isExclude && !(next.names?.length) && !(next.requiredNames?.length) && !(next.excludedNames?.length);
                              setEntryDraft({ ...entryDraft, personaFilter: empty ? undefined : next });
                            }}
                            className="accent-rose-500 rounded"
                          />
                          反选排除
                        </label>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                        <DelimitedListInput
                          values={entryDraft.personaFilter?.names}
                          splitRegex={/[,，]/}
                          onChangeValues={(names) => {
                            const prev = entryDraft.personaFilter || {};
                            const next = { ...prev, names: names.length > 0 ? names : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.requiredNames?.length) && !(next.excludedNames?.length);
                            setEntryDraft({ ...entryDraft, personaFilter: empty ? undefined : next });
                          }}
                          placeholder="限定玩家人设 one_of（逗号分隔）"
                          className="w-full rounded-lg border border-violet-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                        <DelimitedListInput
                          values={entryDraft.personaFilter?.requiredNames}
                          splitRegex={/[,，]/}
                          onChangeValues={(requiredNames) => {
                            const prev = entryDraft.personaFilter || {};
                            const next = { ...prev, requiredNames: requiredNames.length > 0 ? requiredNames : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.requiredNames?.length) && !(next.excludedNames?.length);
                            setEntryDraft({ ...entryDraft, personaFilter: empty ? undefined : next });
                          }}
                          placeholder="必含玩家人设 required（AND）"
                          className="w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                        <DelimitedListInput
                          values={entryDraft.personaFilter?.excludedNames}
                          splitRegex={/[,，]/}
                          onChangeValues={(excludedNames) => {
                            const prev = entryDraft.personaFilter || {};
                            const next = { ...prev, excludedNames: excludedNames.length > 0 ? excludedNames : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.requiredNames?.length) && !(next.excludedNames?.length);
                            setEntryDraft({ ...entryDraft, personaFilter: empty ? undefined : next });
                          }}
                          placeholder="排除玩家人设 excluded（NOT）"
                          className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 font-bold text-slate-600">扩展扫描源（除聊天历史外额外扫描的字段）</div>
                      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 text-[9px] font-semibold text-slate-600">
                        {([
                          ['matchPersonaDescription', '玩家人设简介'],
                          ['matchCharacterDescription', '角色设定描述'],
                          ['matchCharacterPersonality', '角色性格概要'],
                          ['matchCharacterDepthPrompt', '角色内置深度提示'],
                          ['matchScenario', '当前场景设定'],
                          ['matchCreatorNotes', '创作者备注'],
                        ] as const).map(([field, label]) => (
                          <label key={field} className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(entryDraft[field])}
                              onChange={(e) => setEntryDraft({ ...entryDraft, [field]: e.target.checked })}
                              className="accent-indigo-600 rounded"
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                </details>
                <button
                  type="button"
                  onClick={saveEntry}
                  className="flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 py-2.5 text-[10px] font-black text-white shadow-sm shadow-pink-500/20 active:scale-98"
                >
                  <Save className="h-3.5 w-3.5" />保存条目
                </button>
              </div>
);
