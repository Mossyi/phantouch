import React from 'react';
import {
  TAVERN_GUIDED_PRESETS,
  type TavernGuidedGenMode,
  type TavernGuidedGenPayload,
} from '../../core/tavern/tavernGuidedGen';
import type { TavernInputHistoryEntry } from '../../core/tavern/tavernInputDrafts';
import type { TavernPlayerPreset } from '../../core/tavern/tavernTypes';

export interface TavernComposerDrawerBarsProps {
  guidedPrompt: TavernGuidedGenPayload | null;
  showGuidedBar: boolean;
  guidedDraftText: string;
  guidedDraftMode: TavernGuidedGenMode;
  onChangeGuidedDraftText: (text: string) => void;
  onChangeGuidedDraftMode: (mode: TavernGuidedGenMode) => void;
  onOpenGuidedBar: () => void;
  onCloseGuidedBar: () => void;
  onClearGuidedPrompt: () => void;
  onMountGuidedPrompt: () => void;

  showInputHistoryBar: boolean;
  inputHistoryFilter: 'all' | 'commands' | 'messages';
  inputHistoryEntries: TavernInputHistoryEntry[];
  onChangeInputHistoryFilter: (filter: 'all' | 'commands' | 'messages') => void;
  onPickInputHistory: (text: string) => void;
  onDeleteInputHistoryItem: (text: string) => void;
  onClearCardInputHistory: () => void;
  onCloseInputHistoryBar: () => void;

  showChatSysPromptBar: boolean;
  chatSysPromptDraft: string;
  chatSysPromptMode: 'replace' | 'append';
  onChangeChatSysPromptDraft: (text: string) => void;
  onChangeChatSysPromptMode: (mode: 'replace' | 'append') => void;
  onClearChatSysPrompt: () => void;
  onSaveChatSysPrompt: () => void;
  onCloseChatSysPromptBar: () => void;

  showPersonaSwitcherBar: boolean;
  playerPresets: TavernPlayerPreset[];
  activeCardId: string;
  onActivatePersona: (preset: TavernPlayerPreset) => void;
  onClosePersonaSwitcherBar: () => void;
}

/**
 * 聊天输入区上方的按需懒加载浮层抽屉合集：
 * - 单轮临时导演引导（Guided Generations）
 * - 输入历史回溯（Input History）
 * - 本会话独立系统指令（Per-Chat System Prompt Override）
 * - 1 秒快速切换玩家马甲（Quick Persona Switcher）
 */
export const TavernComposerDrawerBars: React.FC<TavernComposerDrawerBarsProps> = ({
  guidedPrompt,
  showGuidedBar,
  guidedDraftText,
  guidedDraftMode,
  onChangeGuidedDraftText,
  onChangeGuidedDraftMode,
  onOpenGuidedBar,
  onCloseGuidedBar,
  onClearGuidedPrompt,
  onMountGuidedPrompt,
  showInputHistoryBar,
  inputHistoryFilter,
  inputHistoryEntries,
  onChangeInputHistoryFilter,
  onPickInputHistory,
  onDeleteInputHistoryItem,
  onClearCardInputHistory,
  onCloseInputHistoryBar,
  showChatSysPromptBar,
  chatSysPromptDraft,
  chatSysPromptMode,
  onChangeChatSysPromptDraft,
  onChangeChatSysPromptMode,
  onClearChatSysPrompt,
  onSaveChatSysPrompt,
  onCloseChatSysPromptBar,
  showPersonaSwitcherBar,
  playerPresets,
  activeCardId,
  onActivatePersona,
  onClosePersonaSwitcherBar,
}) => (
  <>
    {guidedPrompt && !showGuidedBar && (
      <div className="mb-1.5 flex items-center justify-between gap-2 rounded-2xl border border-violet-200 bg-violet-50/90 px-2.5 py-1 text-[10.5px] text-violet-800">
        <button
          type="button"
          onClick={onOpenGuidedBar}
          className="min-w-0 flex-1 truncate text-left font-bold"
          title="点击编辑单轮导演引导"
        >
          🎯 单轮引导（{guidedPrompt.mode} · 仅下轮生效）：{guidedPrompt.text}
        </button>
        <button
          type="button"
          onClick={onClearGuidedPrompt}
          className="shrink-0 rounded-lg border border-violet-200 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-violet-600 hover:bg-violet-100"
        >
          清空
        </button>
      </div>
    )}

    {showGuidedBar && (
      <div className="mb-1.5 space-y-1.5 rounded-2xl border border-violet-200 bg-white/95 p-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-violet-700">🎯 单轮临时导演引导（消费一次后自动清除）</span>
          <button type="button" onClick={onCloseGuidedBar} className="text-[10px] font-bold text-slate-400 hover:text-slate-600">收起</button>
        </div>
        <div className="flex flex-wrap gap-1">
          {TAVERN_GUIDED_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                onChangeGuidedDraftText(preset.text);
                onChangeGuidedDraftMode(preset.mode);
              }}
              className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9.5px] font-bold text-violet-700 hover:bg-violet-100"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <textarea
          rows={2}
          maxLength={1500}
          value={guidedDraftText}
          onChange={(e) => onChangeGuidedDraftText(e.target.value)}
          placeholder="输入仅对下一次回复生效的临时导演指令（支持 {{char}} / {{user}}）…"
          className="w-full resize-none rounded-xl border border-violet-200 bg-violet-50/30 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-violet-400 focus:bg-white"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-[9.5px]">
            {(['send', 'swipe', 'continue', 'impersonate'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeGuidedDraftMode(m)}
                className={`rounded-lg px-2 py-0.5 font-bold ${
                  guidedDraftMode === m ? 'bg-violet-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                {m === 'send' ? '通用/发送' : m === 'swipe' ? '重摇' : m === 'continue' ? '续写' : '代写'}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClearGuidedPrompt}
              className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-500"
            >
              清除
            </button>
            <button
              type="button"
              onClick={onMountGuidedPrompt}
              className="rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-violet-700"
            >
              挂载本轮
            </button>
          </div>
        </div>
      </div>
    )}

    {showInputHistoryBar && (
      <div className="mb-1.5 space-y-1.5 rounded-2xl border border-sky-200 bg-white/95 p-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-sky-700">🕘 输入历史回溯（桌面亦可用 Alt+↑ / Alt+↓）</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClearCardInputHistory}
              className="text-[9.5px] font-bold text-rose-500 hover:text-rose-700"
            >
              清空本卡
            </button>
            <button type="button" onClick={onCloseInputHistoryBar} className="text-[10px] font-bold text-slate-400 hover:text-slate-600">收起</button>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {([
            { id: 'all' as const, label: '全部' },
            { id: 'commands' as const, label: '/斜杠命令' },
            { id: 'messages' as const, label: '剧情消息' },
          ]).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeInputHistoryFilter(tab.id)}
              className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                inputHistoryFilter === tab.id ? 'bg-sky-600 text-white' : 'border border-sky-100 bg-sky-50/60 text-sky-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {inputHistoryEntries.length === 0 ? (
          <p className="text-[10px] text-slate-400">暂无已发送历史记录。</p>
        ) : (
          <div data-allow-scroll="true" className="max-h-32 space-y-1 overflow-y-auto pr-0.5">
            {inputHistoryEntries.map((item) => (
              <div key={`${item.createdAt}_${item.text.slice(0, 20)}`} className="flex items-center gap-1.5 rounded-xl border border-slate-100 bg-slate-50/70 px-2 py-1">
                <button
                  type="button"
                  onClick={() => onPickInputHistory(item.text)}
                  className="min-w-0 flex-1 truncate text-left text-[10.5px] text-slate-700 hover:text-sky-700"
                >
                  {item.isCommand && <span className="mr-1 rounded bg-sky-100 px-1 font-mono text-[9px] font-bold text-sky-700">CMD</span>}
                  {item.text}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteInputHistoryItem(item.text)}
                  className="shrink-0 text-[9.5px] text-slate-400 hover:text-rose-500"
                  title="删除该条历史"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    )}

    {showChatSysPromptBar && (
      <div className="mb-1.5 space-y-1.5 rounded-2xl border border-emerald-200 bg-white/95 p-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-emerald-700">📝 本会话独立系统指令（ST 1.14 Per-Chat Override）</span>
          <button type="button" onClick={onCloseChatSysPromptBar} className="text-[10px] font-bold text-slate-400 hover:text-slate-600">收起</button>
        </div>
        <textarea
          rows={3}
          maxLength={8000}
          value={chatSysPromptDraft}
          onChange={(e) => onChangeChatSysPromptDraft(e.target.value)}
          placeholder="只对当前角色当前剧情分支生效，不影响全局预设或其他分支（支持 {{char}} / {{user}}）…"
          className="w-full resize-none rounded-xl border border-emerald-200 bg-emerald-50/20 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-emerald-400 focus:bg-white"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-[9.5px]">
            <button
              type="button"
              onClick={() => onChangeChatSysPromptMode('append')}
              className={`rounded-lg px-2 py-0.5 font-bold ${chatSysPromptMode === 'append' ? 'bg-emerald-600 text-white' : 'border border-slate-200 text-slate-600'}`}
            >
              追加到系统指令末尾
            </button>
            <button
              type="button"
              onClick={() => onChangeChatSysPromptMode('replace')}
              className={`rounded-lg px-2 py-0.5 font-bold ${chatSysPromptMode === 'replace' ? 'bg-emerald-600 text-white' : 'border border-slate-200 text-slate-600'}`}
            >
              完整覆写主系统指令
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClearChatSysPrompt}
              className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-500"
            >
              恢复默认
            </button>
            <button
              type="button"
              onClick={onSaveChatSysPrompt}
              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-emerald-700"
            >
              保存本会话
            </button>
          </div>
        </div>
      </div>
    )}

    {showPersonaSwitcherBar && (
      <div className="mb-1.5 space-y-1.5 rounded-2xl border border-amber-200 bg-white/95 p-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-amber-700">🎭 1 秒热切玩家马甲（Quick Persona Switcher）</span>
          <button type="button" onClick={onClosePersonaSwitcherBar} className="text-[10px] font-bold text-slate-400 hover:text-slate-600">收起</button>
        </div>
        {playerPresets.length === 0 ? (
          <p className="text-[10px] text-slate-400">尚未创建玩家人设，请先在「玩家设定」页新增 Persona。</p>
        ) : (
          <div data-allow-scroll="true" className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
            {playerPresets.map((preset) => {
              const isCardBound = Boolean(preset.boundCardIds?.includes(activeCardId));
              const wbCount = preset.boundWorldbookIds?.length || 0;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onActivatePersona(preset)}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-2 text-left transition ${
                    preset.enabled
                      ? 'border-amber-400 bg-amber-50/80 shadow-xs'
                      : 'border-slate-200 bg-slate-50/50 hover:border-amber-300 hover:bg-amber-50/40'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="truncate text-[11px] font-black text-slate-800">{preset.name || '未命名身份'}</span>
                      {preset.enabled && <span className="rounded bg-amber-500 px-1 text-[8.5px] font-black text-white">生效中</span>}
                      {isCardBound && <span className="rounded bg-pink-100 px-1 text-[8.5px] font-bold text-pink-700">本卡专属</span>}
                      {wbCount > 0 && <span className="rounded bg-indigo-100 px-1 text-[8.5px] font-bold text-indigo-700">📚 {wbCount}本世界书</span>}
                    </div>
                    {(preset.description || preset.prompt) && (
                      <p className="mt-0.5 line-clamp-1 text-[9.5px] text-slate-500">{preset.description || preset.prompt}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    )}
  </>
);
