// Wave 68: Lazy extracted sub-view from TavernJailbreakEditor.tsx
import React from 'react';
import type { SillyTavernRegexScript } from '../../core/tavern/tavernRegexScripts';
import { DelimitedListInput } from './DelimitedListInput';
import { X } from 'lucide-react';

export interface TavernJailbreakAdvancedPanelsProps {
  activeKey: 'paste' | 'pm_advanced' | 'preview';
  ctx: Record<string, any>;
}

export const TavernJailbreakAdvancedPanels: React.FC<TavernJailbreakAdvancedPanelsProps> = ({ activeKey, ctx }) => {
  const {
    ROLE_STYLES,
    activePreset,
    handlePasteImportSubmit,
    pasteJsonDraft,
    pasteNameDraft,
    previewItems,
    setPasteJsonDraft,
    setPasteNameDraft,
    setShowPasteImport,
    updateActivePreset,
  } = ctx;
  if (activeKey === 'paste') {
return (
          <div className="space-y-1.5 rounded-xl border border-rose-200 bg-white p-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold text-rose-700">直接粘贴 SillyTavern / RisuAI / 幻触 JSON</span>
              <button type="button" onClick={() => setShowPasteImport(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={pasteNameDraft}
              onChange={(e) => setPasteNameDraft(e.target.value)}
              placeholder="方案名称（可选，如 Claude 3.7 预设）"
              className="w-full rounded-lg border border-pink-200 bg-pink-50/20 px-2.5 py-1 text-[11px] text-slate-800 outline-none focus:border-rose-400"
            />
            <textarea
              rows={4}
              value={pasteJsonDraft}
              onChange={(e) => setPasteJsonDraft(e.target.value)}
              placeholder='粘贴完整 JSON，例如 { "prompts": [...], "prompt_order": [...] }'
              className="w-full resize-y rounded-lg border border-pink-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-rose-400"
            />
            <button
              type="button"
              onClick={handlePasteImportSubmit}
              className="w-full rounded-xl bg-rose-500 py-1.5 text-[11px] font-bold text-white hover:bg-rose-600 transition"
            >
              解析并导入方案
            </button>
          </div>
    );
  }
  if (activeKey === 'pm_advanced') {
return (
          <div className="mt-2.5 space-y-2.5 text-[10px] text-slate-700">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block space-y-0.5">
                <span className="font-bold text-slate-600">角色名行为 (names_behavior)</span>
                <select
                  value={activePreset.namesBehavior ?? 0}
                  onChange={(e) => {
                    const v = Number(e.target.value) as -1 | 0 | 1 | 2;
                    updateActivePreset((p: any) => ({ ...p, namesBehavior: v === 0 ? undefined : v }));
                  }}
                  className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px]"
                >
                  <option value={0}>0 · 默认（跟随全局）</option>
                  <option value={-1}>-1 · 不附加角色名</option>
                  <option value={1}>1 · 使用 API name 字段</option>
                  <option value={2}>2 · 正文添加 "Name: " 前缀</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 pt-4 font-bold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activePreset.squashSystemMessages === true}
                  onChange={(e) => updateActivePreset((p: any) => ({ ...p, squashSystemMessages: e.target.checked || undefined }))}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                压扁合并连续 System 消息 (squash_system_messages)
              </label>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {([
                ['wiFormat', '世界书包装模板 (wi_format)', '如 [Details: {0}]'],
                ['scenarioFormat', '场景包装模板 (scenario_format)', '如 [Scenario: {{scenario}}]'],
                ['personalityFormat', '性格包装模板 (personality_format)', '如 [Personality: {{personality}}]'],
              ] as const).map(([field, label, placeholder]) => (
                <label key={field} className="block space-y-0.5">
                  <span className="font-bold text-slate-600">{label}</span>
                  <input
                    type="text"
                    value={activePreset[field] || ''}
                    onChange={(e) => updateActivePreset((p: any) => ({ ...p, [field]: e.target.value.trim() ? e.target.value : undefined }))}
                    placeholder={placeholder}
                    className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[9.5px]"
                  />
                </label>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {([
                ['continueNudgePrompt', '续写引导词 (continue_nudge_prompt)'],
                ['impersonationPrompt', '代我回复引导词 (impersonation_prompt)'],
                ['newChatPrompt', '新对话开篇提示 (new_chat_prompt)'],
                ['newGroupChatPrompt', '新群聊开篇提示 (new_group_chat_prompt)'],
                ['newExampleChatPrompt', '示例对话分隔提示 (new_example_chat_prompt)'],
                ['groupNudgePrompt', '群聊催发言提示 (group_nudge_prompt)'],
              ] as const).map(([field, label]) => (
                <label key={field} className="block space-y-0.5">
                  <span className="font-bold text-slate-600">{label}</span>
                  <textarea
                    rows={2}
                    value={activePreset[field] || ''}
                    onChange={(e) => updateActivePreset((p: any) => ({ ...p, [field]: e.target.value.trim() ? e.target.value : undefined }))}
                    placeholder="留空则使用全局默认"
                    className="w-full resize-y rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[9.5px]"
                  />
                </label>
              ))}
            </div>
            <div className="rounded-lg border border-indigo-200/80 bg-white/85 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-indigo-900">预设内置正则脚本 (Preset Regex Scripts · {activePreset.regexScripts?.length || 0})</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextScript: SillyTavernRegexScript = {
                      id: `prx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                      scriptName: `预设正则 ${(activePreset.regexScripts?.length || 0) + 1}`,
                      findRegex: '',
                      replaceString: '',
                      trimStrings: [],
                      placement: [2],
                      disabled: false,
                      markdownOnly: false,
                      promptOnly: false,
                      runOnEdit: false,
                      substituteRegex: 0,
                      minDepth: null,
                      maxDepth: null,
                    };
                    updateActivePreset((p: any) => ({
                      ...p,
                      regexScripts: [...(p.regexScripts || []), nextScript],
                    }));
                  }}
                  className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  + 新增预设正则
                </button>
              </div>
              {(!activePreset.regexScripts || activePreset.regexScripts.length === 0) ? (
                <div className="text-[9px] text-slate-400">当前预设暂无内置正则；从 ST 预设导入或点击右上角新增后将随本预设自动生效与导出。</div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {activePreset.regexScripts.map((script: any) => (
                    <div key={script.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-1.5 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={!script.disabled}
                          onChange={(e) => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, disabled: !e.target.checked } : s),
                          }))}
                          className="h-3.5 w-3.5 rounded accent-indigo-600"
                        />
                        <input
                          type="text"
                          value={script.scriptName}
                          onChange={(e) => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, scriptName: e.target.value } : s),
                          }))}
                          className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9.5px] font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).filter((s: any) => s.id !== script.id),
                          }))}
                          className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
                        >
                          删除
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        <input
                          type="text"
                          value={script.findRegex}
                          onChange={(e) => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, findRegex: e.target.value } : s),
                          }))}
                          placeholder="查找正则（如 /<cot>[\s\S]*?<\/cot>/g）"
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9px]"
                        />
                        <input
                          type="text"
                          value={script.replaceString}
                          onChange={(e) => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, replaceString: e.target.value } : s),
                          }))}
                          placeholder="替换为（支持 $1 / {{match}}）"
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9px]"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[8.5px] font-bold text-slate-600">
                        {([
                          [1, '输入'],
                          [2, 'AI'],
                          [3, '命令'],
                          [5, '世界书'],
                          [6, '思维链'],
                        ] as const).map(([code, label]) => (
                          <label key={code} className="flex items-center gap-0.5">
                            <input
                              type="checkbox"
                              checked={(script.placement || [2]).includes(code)}
                              onChange={(e) => updateActivePreset((p: any) => ({
                                ...p,
                                regexScripts: (p.regexScripts || []).map((s: any) => {
                                  if (s.id !== script.id) return s;
                                  const cur = s.placement || [2];
                                  return { ...s, placement: e.target.checked ? [...new Set([...cur, code])] : cur.filter((x: any) => x !== code) };
                                }),
                              }))}
                              className="h-3 w-3 accent-indigo-600"
                            />
                            {label}
                          </label>
                        ))}
                        <label className="flex items-center gap-0.5">
                          <input
                            type="checkbox"
                            checked={script.markdownOnly}
                            onChange={(e) => updateActivePreset((p: any) => ({
                              ...p,
                              regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, markdownOnly: e.target.checked } : s),
                            }))}
                            className="h-3 w-3 accent-indigo-600"
                          />
                          仅显示
                        </label>
                        <label className="flex items-center gap-0.5">
                          <input
                            type="checkbox"
                            checked={script.promptOnly}
                            onChange={(e) => updateActivePreset((p: any) => ({
                              ...p,
                              regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, promptOnly: e.target.checked } : s),
                            }))}
                            className="h-3 w-3 accent-indigo-600"
                          />
                          仅Prompt
                        </label>
                        <label className="flex items-center gap-0.5">
                          <input
                            type="checkbox"
                            checked={script.runOnEdit === true}
                            onChange={(e) => updateActivePreset((p: any) => ({
                              ...p,
                              regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, runOnEdit: e.target.checked } : s),
                            }))}
                            className="h-3 w-3 accent-indigo-600"
                          />
                          改楼
                        </label>
                      </div>
                      <div className="grid grid-cols-4 gap-1 text-[8.5px]">
                        <select
                          value={script.substituteRegex ?? 0}
                          onChange={(e) => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, substituteRegex: Number(e.target.value) as 0 | 1 | 2 } : s),
                          }))}
                          className="rounded border border-slate-200 bg-white px-1 py-0.5"
                          title="substituteRegex 正则宏展开"
                        >
                          <option value={0}>宏:关</option>
                          <option value={1}>宏:Raw</option>
                          <option value={2}>宏:Esc</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={script.minDepth ?? ''}
                          onChange={(e) => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, minDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) } : s),
                          }))}
                          placeholder="minD"
                          className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono"
                        />
                        <input
                          type="number"
                          min={0}
                          value={script.maxDepth ?? ''}
                          onChange={(e) => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, maxDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) } : s),
                          }))}
                          placeholder="maxD"
                          className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono"
                        />
                        <DelimitedListInput
                          values={script.trimStrings}
                          joinSeparator="|"
                          splitRegex={/\|/}
                          trimItems={false}
                          onChangeValues={(trimStrings) => updateActivePreset((p: any) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s: any) => s.id === script.id ? { ...s, trimStrings } : s),
                          }))}
                          placeholder="trim|..."
                          className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
    );
  }
  if (activeKey === 'preview') {
return (
          <div className="space-y-1.5 border-t border-pink-100 p-2.5">
            {previewItems.map((item: any, index: any) => (
              <div key={`${item.role}-${index}`} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2 text-[10px]">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-slate-400">#{index + 1}</span>
                    <span className={`rounded border px-1.5 py-0.2 font-mono text-[9px] font-bold ${ROLE_STYLES[item.role]}`}>
                      {item.role}
                    </span>
                    <span className="font-semibold text-slate-600">{item.source}</span>
                  </div>
                  <span className="font-mono text-slate-400">{item.chars} 字</span>
                </div>
                <p className="line-clamp-3 whitespace-pre-wrap break-words leading-relaxed text-slate-700">
                  {item.content}
                </p>
              </div>
            ))}
          </div>
    );
  }
  return null;
};
