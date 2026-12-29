import React from 'react';
import {
  TAVERN_GUIDED_PRESETS,
  type TavernGuidedGenMode,
  type TavernGuidedGenPayload,
} from '../../core/tavern/tavernGuidedGen';
import type { TavernInputHistoryEntry } from '../../core/tavern/tavernInputDrafts';
import type { TavernPlayerPreset } from '../../core/tavern/tavernTypes';
import {
  composeChainedQuickReplyMessage,
  resolveQuickReplyContextSubItems,
  type ResolvedTavernQuickReply,
  type TavernQuickReplySet,
} from '../../core/tavern/tavernQuickReplies';
import type { TavernChapterTocItem } from '../../core/tavern/tavernChapters';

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
  /** Wave 72: 本会话多字段角色覆写（性格 / 场景 / 对话范例 / 旁白名） */
  chatFieldOverrides?: { personality?: string; scenario?: string; sysName?: string } | null;
  chatExampleOverride?: { mode: 'replace' | 'append' | 'disable'; text?: string } | null;
  onSaveChatFieldOverride?: (field: 'personality' | 'scenario' | 'sysName', value: string | null) => void;
  onSaveChatExampleOverride?: (override: { mode: 'replace' | 'append' | 'disable'; text?: string } | null) => void;

  showPersonaSwitcherBar: boolean;
  playerPresets: TavernPlayerPreset[];
  activeCardId: string;
  onActivatePersona: (preset: TavernPlayerPreset) => void;
  onClosePersonaSwitcherBar: () => void;

  /** ST 原生输入框上方 Quick Reply 快捷按钮条 */
  showQrBar?: boolean;
  quickReplies?: ResolvedTavernQuickReply[];
  allQuickReplySets?: readonly TavernQuickReplySet[];
  isLoading?: boolean;
  onTriggerQuickReply?: (item: ResolvedTavernQuickReply) => void;
  onCloseQrBar?: () => void;

  /** 长篇剧情章节目录抽屉 */
  showChapterTocBar?: boolean;
  chapterToc?: TavernChapterTocItem[];
  onJumpToChapter?: (messageId: string) => void;
  onAddChapterAtLatest?: (title: string) => void;
  onRemoveChapter?: (messageId: string) => void;
  onCloseChapterTocBar?: () => void;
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
  chatFieldOverrides = null,
  chatExampleOverride = null,
  onSaveChatFieldOverride,
  onSaveChatExampleOverride,
  showPersonaSwitcherBar,
  playerPresets,
  activeCardId,
  onActivatePersona,
  onClosePersonaSwitcherBar,
  showQrBar = false,
  quickReplies = [],
  allQuickReplySets = [],
  isLoading = false,
  onTriggerQuickReply,
  onCloseQrBar,
  showChapterTocBar = false,
  chapterToc = [],
  onJumpToChapter,
  onAddChapterAtLatest,
  onRemoveChapter,
  onCloseChapterTocBar,
}) => {
  const [newChapterDraft, setNewChapterDraft] = React.useState('');
  const [openQrSubId, setOpenQrSubId] = React.useState<string | null>(null);
  const [overrideTab, setOverrideTab] = React.useState<'sysPrompt' | 'personality' | 'scenario' | 'example' | 'sysName'>('sysPrompt');
  const [personalityDraft, setPersonalityDraft] = React.useState(chatFieldOverrides?.personality || '');
  const [scenarioDraft, setScenarioDraft] = React.useState(chatFieldOverrides?.scenario || '');
  const [sysNameDraft, setSysNameDraft] = React.useState(chatFieldOverrides?.sysName || '');
  const [exampleModeDraft, setExampleModeDraft] = React.useState<'replace' | 'append' | 'disable'>(chatExampleOverride?.mode || 'append');
  const [exampleTextDraft, setExampleTextDraft] = React.useState(chatExampleOverride?.text || '');
  React.useEffect(() => {
    if (!showChatSysPromptBar) return;
    setPersonalityDraft(chatFieldOverrides?.personality || '');
    setScenarioDraft(chatFieldOverrides?.scenario || '');
    setSysNameDraft(chatFieldOverrides?.sysName || '');
    setExampleModeDraft(chatExampleOverride?.mode || 'append');
    setExampleTextDraft(chatExampleOverride?.text || '');
  }, [showChatSysPromptBar, chatFieldOverrides, chatExampleOverride]);
  const openQrParent = React.useMemo(
    () => (openQrSubId ? quickReplies.find((q) => q.id === openQrSubId) || null : null),
    [openQrSubId, quickReplies],
  );
  const openQrSubItems = React.useMemo(
    () => (openQrParent ? resolveQuickReplyContextSubItems(openQrParent, allQuickReplySets) : []),
    [openQrParent, allQuickReplySets],
  );
  return (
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
      <div
        data-chat-overrides-drawer="true"
        className="mb-1.5 space-y-1.5 rounded-2xl border border-emerald-200 bg-white/95 p-2.5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-emerald-700">📝 本会话角色覆写（ST Per-Chat Overrides）</span>
          <button type="button" onClick={onCloseChatSysPromptBar} className="text-[10px] font-bold text-slate-400 hover:text-slate-600">收起</button>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
          {([
            ['sysPrompt', '系统提示词', Boolean(chatSysPromptDraft.trim())],
            ['personality', '性格', Boolean(chatFieldOverrides?.personality)],
            ['scenario', '场景', Boolean(chatFieldOverrides?.scenario)],
            ['example', '对话范例', Boolean(chatExampleOverride)],
            ['sysName', '旁白名', Boolean(chatFieldOverrides?.sysName)],
          ] as const).map(([tabKey, tabLabel, isActiveOverride]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setOverrideTab(tabKey)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-bold transition ${
                overrideTab === tabKey
                  ? 'bg-emerald-600 text-white'
                  : 'border border-emerald-100 bg-emerald-50/50 text-slate-600 hover:bg-emerald-100/70'
              }`}
            >
              <span>{tabLabel}</span>
              {isActiveOverride && (
                <span className={`h-1.5 w-1.5 rounded-full ${overrideTab === tabKey ? 'bg-white' : 'bg-emerald-500'}`} />
              )}
            </button>
          ))}
        </div>

        {overrideTab === 'sysPrompt' && (
          <>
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
          </>
        )}

        {overrideTab === 'personality' && (
          <>
            <textarea
              rows={3}
              maxLength={4000}
              value={personalityDraft}
              onChange={(e) => setPersonalityDraft(e.target.value)}
              placeholder="覆写当前会话的角色性格描述（留空则使用角色卡默认性格，支持 /personality 命令同步）…"
              className="w-full resize-none rounded-xl border border-emerald-200 bg-emerald-50/20 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-emerald-400 focus:bg-white"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => { setPersonalityDraft(''); onSaveChatFieldOverride?.('personality', null); }}
                className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-500"
              >
                恢复默认
              </button>
              <button
                type="button"
                onClick={() => onSaveChatFieldOverride?.('personality', personalityDraft)}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-emerald-700"
              >
                保存性格覆写
              </button>
            </div>
          </>
        )}

        {overrideTab === 'scenario' && (
          <>
            <textarea
              rows={3}
              maxLength={4000}
              value={scenarioDraft}
              onChange={(e) => setScenarioDraft(e.target.value)}
              placeholder="覆写当前会话的剧情场景设定（仅影响本分支，适合换幕/转场，支持 /scenario 命令同步）…"
              className="w-full resize-none rounded-xl border border-emerald-200 bg-emerald-50/20 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-emerald-400 focus:bg-white"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => { setScenarioDraft(''); onSaveChatFieldOverride?.('scenario', null); }}
                className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-500"
              >
                恢复默认
              </button>
              <button
                type="button"
                onClick={() => onSaveChatFieldOverride?.('scenario', scenarioDraft)}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-emerald-700"
              >
                保存场景覆写
              </button>
            </div>
          </>
        )}

        {overrideTab === 'example' && (
          <>
            <div className="flex items-center gap-1 text-[9.5px]">
              {([
                ['append', '追加到原范例后'],
                ['replace', '完整替换对话范例'],
                ['disable', '禁用对话范例（省 Token）'],
              ] as const).map(([modeKey, modeLabel]) => (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() => setExampleModeDraft(modeKey)}
                  className={`rounded-lg px-2 py-0.5 font-bold ${exampleModeDraft === modeKey ? 'bg-emerald-600 text-white' : 'border border-slate-200 text-slate-600'}`}
                >
                  {modeLabel}
                </button>
              ))}
            </div>
            {exampleModeDraft !== 'disable' && (
              <textarea
                rows={3}
                maxLength={8000}
                value={exampleTextDraft}
                onChange={(e) => setExampleTextDraft(e.target.value)}
                placeholder="输入本会话专属的 <START> 对话范例（支持 {{char}} / {{user}}）…"
                className="w-full resize-none rounded-xl border border-emerald-200 bg-emerald-50/20 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-emerald-400 focus:bg-white"
              />
            )}
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => { setExampleTextDraft(''); setExampleModeDraft('append'); onSaveChatExampleOverride?.(null); }}
                className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-500"
              >
                恢复默认
              </button>
              <button
                type="button"
                onClick={() => onSaveChatExampleOverride?.({ mode: exampleModeDraft, text: exampleTextDraft })}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-emerald-700"
              >
                保存范例覆写
              </button>
            </div>
          </>
        )}

        {overrideTab === 'sysName' && (
          <>
            <input
              type="text"
              maxLength={60}
              value={sysNameDraft}
              onChange={(e) => setSysNameDraft(e.target.value)}
              placeholder="覆写本会话系统旁白署名（如「命运编织者」「旁白」，对应 /sysname）…"
              className="w-full rounded-xl border border-emerald-200 bg-emerald-50/20 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-emerald-400 focus:bg-white"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => { setSysNameDraft(''); onSaveChatFieldOverride?.('sysName', null); }}
                className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-500"
              >
                恢复默认
              </button>
              <button
                type="button"
                onClick={() => onSaveChatFieldOverride?.('sysName', sysNameDraft)}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-emerald-700"
              >
                保存旁白名
              </button>
            </div>
          </>
        )}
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

    {showQrBar && (
      <div className="mb-1.5 space-y-1 rounded-2xl border border-pink-200/90 bg-white/95 px-2.5 py-2 shadow-xs">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-black text-pink-700">⚡ Quick Reply 快捷条（{quickReplies.length}）</span>
          {onCloseQrBar && (
            <button type="button" onClick={onCloseQrBar} className="font-bold text-slate-400 hover:text-slate-600">收起</button>
          )}
        </div>
        {quickReplies.length === 0 ? (
          <p className="text-[10px] text-slate-400">当前暂无已启用的快捷回复按钮，可在「扩展工坊 → 快捷回复」添加常用动作或 STscript。</p>
        ) : (
          <div className="space-y-1.5">
            {openQrParent && openQrSubItems.length > 0 && (
              <div className="rounded-xl border border-violet-200 bg-violet-50/80 p-2">
                <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-black text-violet-800">📂 {openQrParent.label} · 子菜单（{openQrSubItems.length}）</span>
                  <button
                    type="button"
                    onClick={() => setOpenQrSubId(null)}
                    className="font-bold text-slate-400 hover:text-slate-600"
                  >
                    关闭
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {openQrParent.message.trim() && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => {
                        setOpenQrSubId(null);
                        onTriggerQuickReply?.(openQrParent);
                      }}
                      className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[10px] font-bold text-pink-700 hover:bg-pink-50 disabled:opacity-40"
                    >
                      ▶ 执行主项
                    </button>
                  )}
                  {openQrSubItems.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      disabled={isLoading}
                      title={
                        sub.fromContextSet
                          ? `[${sub.fromContextSet}${sub.isChained ? ' · 链式' : ''}] ${sub.title || sub.message}`
                          : (sub.title || sub.message)
                      }
                      onClick={() => {
                        setOpenQrSubId(null);
                        const mergedMessage = composeChainedQuickReplyMessage(openQrParent.message, sub.message, sub.isChained);
                        onTriggerQuickReply?.({
                          ...openQrParent,
                          id: sub.id,
                          label: sub.label,
                          message: mergedMessage,
                          title: sub.title,
                          preventAutoExecute: sub.preventAutoExecute ?? openQrParent.preventAutoExecute,
                          children: undefined,
                          contextSets: undefined,
                        });
                      }}
                      className="rounded-lg border border-violet-200 bg-white px-2 py-0.5 text-[10px] font-bold text-violet-800 hover:bg-violet-100 disabled:opacity-40"
                    >
                      {sub.isChained ? '⛓ ' : ''}{sub.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div data-allow-scroll="true" className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {quickReplies.map((qr, idx) => {
                const isHw = /\/(?:ems|wave|toy|enema|shock)/i.test(qr.message || '');
                const resolvedSubs = resolveQuickReplyContextSubItems(qr, allQuickReplySets);
                const hasChildren = resolvedSubs.length > 0;
                const isMenuOpen = hasChildren && openQrSubId === qr.id;
                return (
                  <button
                    key={`${qr.id}_${idx}`}
                    type="button"
                    disabled={isLoading}
                    title={qr.title || qr.message || `展开子菜单 (${resolvedSubs.length})`}
                    onClick={() => {
                      if (hasChildren) {
                        setOpenQrSubId((prev) => (prev === qr.id ? null : qr.id));
                      } else {
                        onTriggerQuickReply?.(qr);
                      }
                    }}
                    className={`min-h-[28px] shrink-0 touch-manipulation rounded-xl border px-2.5 py-1 text-[10.5px] font-bold transition active:scale-95 disabled:opacity-40 ${
                      isMenuOpen
                        ? 'border-violet-400 bg-violet-100 text-violet-900'
                        : isHw
                          ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border-pink-200 bg-pink-50/70 text-pink-700 hover:bg-pink-100'
                    }`}
                  >
                    {isHw ? '⚡ ' : ''}{qr.label}{hasChildren ? ` ▾${resolvedSubs.length}` : ''}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    )}

    {showChapterTocBar && (
      <div className="mb-1.5 space-y-1.5 rounded-2xl border border-indigo-200 bg-white/95 p-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-indigo-700">📖 剧情章节目录（{chapterToc.length} 章）</span>
          {onCloseChapterTocBar && (
            <button type="button" onClick={onCloseChapterTocBar} className="text-[10px] font-bold text-slate-400 hover:text-slate-600">收起</button>
          )}
        </div>
        {onAddChapterAtLatest && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={60}
              value={newChapterDraft}
              onChange={(e) => setNewChapterDraft(e.target.value)}
              placeholder="在当前最新楼层打上章节标记（如：雨夜摊牌）…"
              className="min-w-0 flex-1 rounded-xl border border-indigo-200 bg-indigo-50/30 px-2.5 py-1 text-[10.5px] text-slate-800 outline-none focus:border-indigo-400 focus:bg-white"
            />
            <button
              type="button"
              disabled={!newChapterDraft.trim()}
              onClick={() => {
                if (!newChapterDraft.trim()) return;
                onAddChapterAtLatest(newChapterDraft.trim());
                setNewChapterDraft('');
              }}
              className="shrink-0 rounded-xl bg-indigo-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              + 打章
            </button>
          </div>
        )}
        {chapterToc.length === 0 ? (
          <p className="text-[10px] text-slate-400">暂无章节标记。可在上方打章或聊天发送 <code className="rounded bg-slate-100 px-1 font-mono">/chapter 标题</code>。</p>
        ) : (
          <div data-allow-scroll="true" className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
            {chapterToc.map((ch) => (
              <div key={ch.messageId} className="flex items-center gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50/40 px-2 py-1">
                <button
                  type="button"
                  onClick={() => onJumpToChapter?.(ch.messageId)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5 text-[10.5px] font-black text-indigo-800">
                    <span className="shrink-0 rounded bg-indigo-600 px-1.5 py-0.2 text-[8.5px] text-white">第 {ch.chapterNumber} 章</span>
                    <span className="truncate">{ch.title}</span>
                    <span className="shrink-0 font-mono text-[8.5px] text-slate-400">#{ch.floorNumber}</span>
                  </div>
                  {ch.excerpt && <p className="truncate text-[9px] text-slate-500">{ch.excerpt}</p>}
                </button>
                {onRemoveChapter && (
                  <button
                    type="button"
                    onClick={() => onRemoveChapter(ch.messageId)}
                    className="shrink-0 text-[9.5px] text-slate-400 hover:text-rose-500"
                    title="移除章节标记"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    )}
  </>
  );
};
