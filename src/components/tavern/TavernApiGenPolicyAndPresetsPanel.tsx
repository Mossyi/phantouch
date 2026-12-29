import React from 'react';
import type {
  TavernExampleDialogueMode,
  TavernGenerationConfig,
  TavernSendOnEnterMode,
} from '../../core/tavern/tavernGeneration';
import { ST_OFFICIAL_SAMPLER_PRESETS, ST_OFFICIAL_SYSPROMPT_PRESETS } from '../../core/tavern/tavernOfficialPresets';
import { TAVERN_MEMORY_SUMMARY_STYLES, type TavernMemorySummaryStyleId } from '../../core/tavern/tavernMemorySummaryStyles';
import { HapticEngine } from '../../core/platform/hapticEngine';
import {
  loadTavernJailbreakConfig,
  saveTavernJailbreakConfig,
} from '../../core/tavern/tavernJailbreak';

export interface TavernApiGenPolicyAndPresetsPanelProps {
  panel: 'official_presets' | 'policy_and_bias';
  ctx: {
    generationConfig: TavernGenerationConfig;
    setGenerationConfig: React.Dispatch<React.SetStateAction<TavernGenerationConfig>>;
    setActiveSection?: React.Dispatch<React.SetStateAction<any>>;
    customStoppingStringsText?: string;
    setCustomStoppingStringsText?: React.Dispatch<React.SetStateAction<string>>;
    onNotice?: (message: string) => void;
  };
}

export const TavernApiGenPolicyAndPresetsPanel: React.FC<TavernApiGenPolicyAndPresetsPanelProps> = ({
  panel,
  ctx,
}) => {
  const {
    generationConfig,
    setGenerationConfig,
    setActiveSection,
    customStoppingStringsText = '',
    setCustomStoppingStringsText,
    onNotice,
  } = ctx;

  if (panel === 'official_presets') {
    return (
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
                  onNotice?.(`已启用 ST 官方系统提示词模板「${sys.name}」（可在「预设」页进一步微调）`);
                }}
                className="rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-pink-700 hover:bg-pink-50 active:scale-95 transition"
              >
                {sys.badge} · {sys.name.split(' (')[0]}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-xl border border-indigo-100/90 bg-indigo-50/30 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[10.5px] font-black text-indigo-800">对话策略与 Markdown 自动修复</div>
          {setActiveSection && (
            <button
              type="button"
              onClick={() => setActiveSection('appearance')}
              className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[9px] font-bold text-indigo-600 hover:bg-indigo-50"
            >
              排版 / 语音 / CSS 已迁至「外观语音」↗
            </button>
          )}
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
              <option value="think_xml_compact">ST 1.20 紧凑无换行 (&lt;think&gt;...&lt;/think&gt;)</option>
              <option value="thinking_xml">Claude (&lt;thinking&gt;...&lt;/thinking&gt;)</option>
              <option value="thought_xml">Gemini (&lt;thought&gt;...&lt;/thought&gt;)</option>
              <option value="gemma4">Gemma 4 (&lt;|channel&gt;thought...&lt;channel|&gt;)</option>
              <option value="openai_harmony">OpenAI Harmony (&lt;|channel|&gt;analysis → final)</option>
              <option value="bracket_thought">方括号 ([Thought]...[/Thought])</option>
              <option value="thinking_process">纯文本段落 (Thinking Process: ...)</option>
              <option value="custom">自定义起止分隔符</option>
            </select>
          </label>
        </div>
        {generationConfig.reasoningTemplateId === 'custom' && (
          <div data-testid="custom-reasoning-delimiters" className="grid grid-cols-1 gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-2 sm:grid-cols-2">
            <label className="text-[10px] font-semibold text-slate-600">
              自定义思考开始标签 (reasoningPrefix)
              <input
                type="text"
                value={generationConfig.reasoningPrefix || ''}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  reasoningPrefix: event.target.value.slice(0, 64) || undefined,
                }))}
                maxLength={64}
                placeholder="例如 <thought> 或 【思考】"
                className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 outline-none focus:border-indigo-400"
              />
            </label>
            <label className="text-[10px] font-semibold text-slate-600">
              自定义思考结束标签 (reasoningSuffix)
              <input
                type="text"
                value={generationConfig.reasoningSuffix || ''}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  reasoningSuffix: event.target.value.slice(0, 64) || undefined,
                }))}
                maxLength={64}
                placeholder="例如 </thought> 或 【/思考】"
                className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 outline-none focus:border-indigo-400"
              />
            </label>
          </div>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-[10px] font-semibold text-slate-600">
            全局长期记忆总结默认风格
            <select
              value={generationConfig.memorySummaryStyle || 'chronicle'}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                memorySummaryStyle: event.target.value as TavernMemorySummaryStyleId,
              }))}
              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
            >
              {TAVERN_MEMORY_SUMMARY_STYLES.map((style) => (
                <option key={style.id} value={style.id}>{style.badge} {style.label}</option>
              ))}
              <option value="custom">✏️ 自定义全局总结指令</option>
            </select>
          </label>
          {generationConfig.memorySummaryStyle === 'custom' && (
            <label className="text-[10px] font-semibold text-slate-600">
              自定义全局总结提示词
              <input
                type="text"
                value={generationConfig.customMemorySummaryPrompt || ''}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  customMemorySummaryPrompt: event.target.value.slice(0, 1200) || undefined,
                }))}
                maxLength={1200}
                placeholder="如：按时间、地点、好感变化和道具清单四段输出摘要"
                className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
              />
            </label>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-[10px] font-semibold text-slate-600">
            开场锚点提示词 (ST new_chat_prompt)
            <input
              type="text"
              value={generationConfig.newChatPrompt || ''}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                newChatPrompt: event.target.value || undefined,
              }))}
              maxLength={1000}
              placeholder="留空跟随破甲预设（如 [Start a new Chat]）"
              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
            />
          </label>
          <label className="text-[10px] font-semibold text-slate-600">
            群聊轮次催促模板 (ST group_nudge_prompt)
            <input
              type="text"
              value={generationConfig.groupNudgePrompt || ''}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                groupNudgePrompt: event.target.value || undefined,
              }))}
              maxLength={1000}
              placeholder="如 [Write the next reply only as {{char}}.]"
              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
            />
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
        <div className="text-[10.5px] font-black text-amber-800">回复开头引导 (Bias) &amp; 全局停止词</div>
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
              setCustomStoppingStringsText?.(raw);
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
            onBlur={() => setCustomStoppingStringsText?.((generationConfig.customStoppingStrings || []).join('\n'))}
            placeholder={'\\n{{user}}:\n</reply>'}
            className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-amber-400"
          />
        </label>
      </div>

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
    </>
  );
};
