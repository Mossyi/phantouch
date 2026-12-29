import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Archive,
  Bookmark,
  Brain,
  Copy,
  Eye,
  EyeOff,
  GitBranch,
  Megaphone,
  MessageSquarePlus,
  MonitorPlay,
  Pencil,
  Phone,
  PhoneIncoming,
  Play,
  RefreshCw,
  Scissors,
  Sparkles,
  StickyNote,
  Trash2,
  Users,
} from 'lucide-react';
import { loadTavernConnectionProfiles, type TavernConnectionProfile } from '../../core/tavern/tavernConnectionProfiles';
import { isSentenceTruncated } from '../../core/tavern/tavernTextSanitizer';
import type { ChatMsg } from './TavernChatTab';

export interface TavernHeaderMoreMenuItemsProps {
  hasMemoryContext: boolean;
  waifuMode: boolean;
  hasGuidedPrompt: boolean;
  inputHistoryCount: number;
  hasChatSysPromptOverride: boolean;
  chatOverrideCount?: number;
  showQrBar: boolean;
  chapterCount: number;
  summarizedHideableCount: number;
  estimatedSavedTokens: number;
  v3AssetCount: number;
  isGroupScene: boolean;
  hasScheduledCall: boolean;
  hasCreatorNotes: boolean;
  activeProfileId?: string;
  onOpenArchives: () => void;
  onOpenMemory: () => void;
  onOpenVnStage: () => void;
  onToggleWaifuMode: () => void;
  onToggleGuidedBar: () => void;
  onToggleInputHistory: () => void;
  onToggleChatSysPromptBar: () => void;
  onTogglePersonaSwitcher: () => void;
  onOpenModelArena: () => void;
  onOpenChatTransfer: () => void;
  onToggleQrBar: () => void;
  onToggleChapterToc: () => void;
  onHideSummarizedFloors: () => void;
  onOpenV3Assets: () => void;
  onOpenGroupModal: () => void;
  onToggleCallMenu: () => void;
  onOpenCreatorNotes: () => void;
  onSelectProfile: (prof: TavernConnectionProfile) => void;
}

export const TavernHeaderMoreMenuItems: React.FC<TavernHeaderMoreMenuItemsProps> = ({
  hasMemoryContext,
  waifuMode,
  hasGuidedPrompt,
  inputHistoryCount,
  hasChatSysPromptOverride,
  chatOverrideCount = 0,
  showQrBar,
  chapterCount,
  summarizedHideableCount,
  estimatedSavedTokens,
  v3AssetCount,
  isGroupScene,
  hasScheduledCall,
  hasCreatorNotes,
  activeProfileId,
  onOpenArchives,
  onOpenMemory,
  onOpenVnStage,
  onToggleWaifuMode,
  onToggleGuidedBar,
  onToggleInputHistory,
  onToggleChatSysPromptBar,
  onTogglePersonaSwitcher,
  onOpenModelArena,
  onOpenChatTransfer,
  onToggleQrBar,
  onToggleChapterToc,
  onHideSummarizedFloors,
  onOpenV3Assets,
  onOpenGroupModal,
  onToggleCallMenu,
  onOpenCreatorNotes,
  onSelectProfile,
}) => {
  const savedProfiles = useMemo(() => loadTavernConnectionProfiles(), [activeProfileId]);
  return (
    <>
      <div className="px-2 pb-0.5 pt-1 text-[8.5px] font-black uppercase tracking-wider text-slate-400">会话与剧情</div>
      <button type="button" onClick={onOpenArchives} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600">
        <Archive className="h-3.5 w-3.5 text-pink-500" />存档与分支
      </button>
      <button type="button" onClick={onOpenMemory} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700">
        <span className="flex items-center gap-2"><Brain className="h-3.5 w-3.5 text-emerald-500" />长期记忆</span>
        {hasMemoryContext && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
      </button>
      <button type="button" onClick={onToggleChapterToc} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700">
        <span className="flex items-center gap-2"><span className="text-xs">📖</span>剧情章节目录</span>
        {chapterCount > 0 && <span className="rounded bg-amber-100 px-1 text-[8.5px] font-black text-amber-700">{chapterCount}</span>}
      </button>
      {summarizedHideableCount > 0 && (
        <button type="button" onClick={onHideSummarizedFloors} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-emerald-700 hover:bg-emerald-50">
          <span className="flex items-center gap-2"><span className="text-xs">🧹</span>隐藏已总结旧楼</span>
          <span className="rounded bg-emerald-100 px-1 text-[8.5px] font-black text-emerald-700">省~{estimatedSavedTokens}</span>
        </button>
      )}
      <button type="button" onClick={onOpenGroupModal} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600">
        <span className="flex items-center gap-2"><Users className="h-3.5 w-3.5 text-pink-500" />多人酒馆群聊</span>
        {isGroupScene && <span className="rounded bg-pink-100 px-1 text-[8.5px] font-black text-pink-700">群像</span>}
      </button>
      <button type="button" onClick={onOpenChatTransfer} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700">
        <span className="flex items-center gap-2"><span className="text-xs">🔁</span>跨角色无损转档</span>
      </button>
      {hasCreatorNotes && (
        <button type="button" onClick={onOpenCreatorNotes} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-amber-800 hover:bg-amber-50">
          <StickyNote className="h-3.5 w-3.5 text-amber-500" />作者说明
        </button>
      )}

      <div className="my-1 border-t border-pink-100/80" />
      <div className="px-2 pb-0.5 pt-0.5 text-[8.5px] font-black uppercase tracking-wider text-slate-400">界面与视听</div>
      <button type="button" onClick={onOpenVnStage} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700">
        <MonitorPlay className="h-3.5 w-3.5 text-amber-500" />VN 视觉小说舞台
      </button>
      <button type="button" onClick={onToggleWaifuMode} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600">
        <span className="flex items-center gap-2"><Sparkles className="h-3.5 w-3.5 text-pink-500" />伴聊悬浮立绘</span>
        {waifuMode && <span className="rounded bg-pink-100 px-1 text-[8.5px] font-black text-pink-700">开启</span>}
      </button>
      <button type="button" onClick={onToggleCallMenu} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700">
        <span className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-emerald-600" />语音通话</span>
        {hasScheduledCall && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
      </button>
      <button type="button" onClick={onToggleQrBar} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-700">
        <span className="flex items-center gap-2"><span className="text-xs">⚡</span>Quick Reply 快捷条</span>
        {showQrBar && <span className="rounded bg-pink-100 px-1 text-[8.5px] font-black text-pink-700">开启</span>}
      </button>
      {v3AssetCount > 0 && (
        <button type="button" onClick={onOpenV3Assets} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700">
          <span className="flex items-center gap-2"><span className="text-xs">📦</span>V3 内嵌资产库</span>
          <span className="rounded bg-indigo-100 px-1 text-[8.5px] font-black text-indigo-700">{v3AssetCount}</span>
        </button>
      )}

      <div className="my-1 border-t border-pink-100/80" />
      <div className="px-2 pb-0.5 pt-0.5 text-[8.5px] font-black uppercase tracking-wider text-slate-400">导演与模型</div>
      <button type="button" onClick={onToggleGuidedBar} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-violet-50 hover:text-violet-700">
        <span className="flex items-center gap-2"><span className="text-xs">🎯</span>单轮导演引导</span>
        {hasGuidedPrompt && <span className="rounded bg-violet-100 px-1 text-[8.5px] font-black text-violet-700">待生效</span>}
      </button>
      <button type="button" onClick={onToggleChatSysPromptBar} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700">
        <span className="flex items-center gap-2"><span className="text-xs">📝</span>本会话角色覆写</span>
        {(chatOverrideCount > 0 || hasChatSysPromptOverride) && (
          <span className="rounded bg-emerald-100 px-1 text-[8.5px] font-black text-emerald-700">
            {chatOverrideCount > 0 ? `已覆写 ${chatOverrideCount} 项` : '已覆写'}
          </span>
        )}
      </button>
      <button type="button" onClick={onTogglePersonaSwitcher} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700">
        <span className="flex items-center gap-2"><span className="text-xs">🎭</span>1秒切玩家马甲</span>
      </button>
      <button type="button" onClick={onToggleInputHistory} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-sky-50 hover:text-sky-700">
        <span className="flex items-center gap-2"><span className="text-xs">🕘</span>输入历史回溯</span>
        {inputHistoryCount > 0 && <span className="text-[9px] font-mono text-slate-400">{inputHistoryCount}</span>}
      </button>
      <button type="button" onClick={onOpenModelArena} className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-700">
        <span className="flex items-center gap-2"><span className="text-xs">⚔️</span>双模型 A/B 擂台</span>
      </button>
      {savedProfiles.length > 0 && (
        <>
          <div className="my-1 border-t border-pink-100" />
          <div className="px-2 py-1" data-inchat-profile-switcher="true">
            <div className="mb-1 flex items-center justify-between text-[9px] font-black text-slate-400">
              <span>⚡ 1 秒热切模型方案</span>
              <span>{savedProfiles.length}</span>
            </div>
            <div className="max-h-32 space-y-0.5 overflow-y-auto">
              {savedProfiles.map((prof) => {
                const isCurrent = prof.id === activeProfileId;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => onSelectProfile(prof)}
                    className={`flex w-full items-center justify-between gap-1.5 rounded-lg px-2 py-1 text-left text-[10px] font-bold transition ${
                      isCurrent
                        ? 'bg-pink-50 text-pink-700 ring-1 ring-pink-200'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="truncate">{isCurrent ? '★ ' : ''}{prof.name}</span>
                    <span className="shrink-0 max-w-[68px] truncate font-mono text-[8.5px] text-slate-400">{prof.model}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </>
  );
};

export interface TavernCallMenuOverlayProps {
  open: boolean;
  cardName: string;
  hasScheduledCall: boolean;
  onClose: () => void;
  onStartCall: () => void;
  onCancelScheduledCall: () => void;
  onScheduleIncomingCall: (minutes: number) => void;
  onOpenObedienceDrill: () => void;
}

export const TavernCallMenuOverlay: React.FC<TavernCallMenuOverlayProps> = ({
  open,
  cardName,
  hasScheduledCall,
  onClose,
  onStartCall,
  onCancelScheduledCall,
  onScheduleIncomingCall,
  onOpenObedienceDrill,
}) => {
  if (!open) return null;
  return (
    <>
      <div className="absolute inset-0 z-40" onClick={onClose} aria-hidden="true" />
      <div className="tavern-floating-panel absolute right-3 top-14 z-50 w-60 rounded-2xl border p-1.5 text-left">
        <button type="button" onClick={onStartCall} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-pink-50">
          <Phone className="h-4 w-4 text-emerald-600" />
          <span className="min-w-0">
            <span className="block text-[13px] font-bold text-slate-800">给 {cardName} 打电话</span>
            <span className="block text-[11px] text-slate-500">实时语音对话，随时可以插话</span>
          </span>
        </button>
        {hasScheduledCall ? (
          <button type="button" onClick={onCancelScheduledCall} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-pink-50">
            <PhoneIncoming className="h-4 w-4 text-rose-500" />
            <span className="text-[13px] font-bold text-slate-800">取消预约来电</span>
          </button>
        ) : (
          [1, 5].map((minutes) => (
            <button key={minutes} type="button" onClick={() => onScheduleIncomingCall(minutes)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-pink-50">
              <PhoneIncoming className="h-4 w-4 text-pink-600" />
              <span className="text-[13px] font-bold text-slate-800">让 TA {minutes} 分钟后打给我</span>
            </button>
          ))
        )}
        <button type="button" onClick={onOpenObedienceDrill} className="flex w-full items-center gap-2.5 rounded-xl border-t border-pink-50 px-3 py-2.5 text-left hover:bg-pink-50">
          <Megaphone className="h-4 w-4 text-pink-600" />
          <span className="min-w-0">
            <span className="block text-[13px] font-bold text-slate-800">语音服从训练</span>
            <span className="block text-[11px] text-slate-500">TA 说口令，你原话复述并计分</span>
          </span>
        </button>
      </div>
    </>
  );
};

export interface TavernAssistantContextMenuProps {
  menu: { message: ChatMsg; x: number; y: number } | null;
  isBookmarked: boolean;
  isBusy: boolean;
  isRegeneratingTarget: boolean;
  itemizedSnapshot: { persisted?: boolean } | null;
  onClose: () => void;
  onEdit: (msg: ChatMsg) => void;
  onCopyMessage?: (msg: ChatMsg) => void;
  onToggleBookmark: (msg: ChatMsg) => void;
  onContinue: (msg: ChatMsg) => void;
  onRegenerate: (msg: ChatMsg) => void;
  onGuidedRegen: (msg: ChatMsg) => void;
  onSaveCheckpoint: (msg: ChatMsg) => void;
  onForkBranch: (msg: ChatMsg) => void;
  onInspectSnapshot: () => void;
  onInspectLogprobs: (msg: ChatMsg) => void;
  onToggleHide: (id: string) => void;
  onInsertMessage: (id: string, pos: 'before' | 'after') => void;
  onDelete: (id: string) => void;
  onTruncate: (id: string) => void;
}

export const TavernAssistantContextMenu: React.FC<TavernAssistantContextMenuProps> = ({
  menu,
  isBookmarked,
  isBusy,
  isRegeneratingTarget,
  itemizedSnapshot,
  onClose,
  onEdit,
  onCopyMessage,
  onToggleBookmark,
  onContinue,
  onRegenerate,
  onGuidedRegen,
  onSaveCheckpoint,
  onForkBranch,
  onInspectSnapshot,
  onInspectLogprobs,
  onToggleHide,
  onInsertMessage,
  onDelete,
  onTruncate,
}) => {
  if (!menu || typeof document === 'undefined') return null;
  const msg = menu.message;
  return createPortal(
    <>
      <button type="button" aria-label="关闭 AI 回复菜单" onClick={onClose} className="fixed inset-0 z-[105] cursor-default bg-black/10" />
      <div data-allow-scroll="true" className="fixed z-[110] max-h-[65vh] supports-[height:100dvh]:max-h-[65dvh] w-48 overflow-y-auto overscroll-contain rounded-2xl border border-pink-200 bg-white p-1.5 shadow-[0_16px_36px_rgba(15,23,42,0.18)]" style={{ left: menu.x, top: menu.y }}>
        <button type="button" onClick={() => { onEdit(msg); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600">
          <Pencil className="h-3.5 w-3.5 text-pink-500" />{msg.role === 'assistant' ? '编辑 AI 回复' : '编辑消息'}
        </button>
        {onCopyMessage && (
          <button
            type="button"
            data-testid="ctx-copy-message-btn"
            onClick={() => { onCopyMessage(msg); onClose(); }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-sky-50 hover:text-sky-700"
          >
            <Copy className="h-3.5 w-3.5 text-sky-500" />复制全文
          </button>
        )}
        <button type="button" onClick={() => { onToggleBookmark(msg); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600">
          <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'text-amber-500 fill-amber-500' : 'text-pink-500'}`} />
          {isBookmarked ? '取消收藏' : '收藏消息'}
        </button>
        {msg.role === 'assistant' && isSentenceTruncated(msg.content) && (
          <button type="button" onClick={() => { onContinue(msg); onClose(); }} disabled={isBusy} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-pink-600 hover:bg-pink-50 disabled:cursor-wait disabled:opacity-50">
            <Play className="h-3.5 w-3.5 text-pink-500 fill-pink-500" />继续续写此回复
          </button>
        )}
        {msg.role === 'assistant' && (
          <button type="button" onClick={() => { onRegenerate(msg); onClose(); }} disabled={isBusy} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600 disabled:cursor-wait disabled:opacity-50">
            <RefreshCw className={`h-3.5 w-3.5 ${isRegeneratingTarget ? 'animate-spin' : ''}`} />重新生成回复
          </button>
        )}
        {msg.role === 'assistant' && (
          <button type="button" onClick={() => { onGuidedRegen(msg); onClose(); }} disabled={isBusy} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-violet-700 hover:bg-violet-50 disabled:cursor-wait disabled:opacity-50">
            <Sparkles className="h-3.5 w-3.5 text-violet-500" />带方向重摇（导演指引）
          </button>
        )}
        {msg.role === 'assistant' && (
          <button type="button" onClick={() => { onSaveCheckpoint(msg); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-600">
            <GitBranch className="h-3.5 w-3.5 text-amber-500" />保存消息检查点
          </button>
        )}
        <button type="button" onClick={() => { onForkBranch(msg); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-indigo-700 hover:bg-indigo-50">
          <GitBranch className="h-3.5 w-3.5 text-indigo-500" />从此楼分叉新分支
        </button>
        {msg.role === 'assistant' && itemizedSnapshot && (
          <button type="button" onClick={() => { onInspectSnapshot(); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-cyan-700 hover:bg-cyan-50">
            <Eye className="h-3.5 w-3.5 text-cyan-500" />
            查看本条 Prompt 快照{itemizedSnapshot.persisted === false ? '（仅本次会话，未落盘）' : ''}
          </button>
        )}
        {msg.role === 'assistant' && msg.logprobs && msg.logprobs.length > 0 && (
          <button type="button" onClick={() => { onInspectLogprobs(msg); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-indigo-700 hover:bg-indigo-50">
            <Activity className="h-3.5 w-3.5 text-indigo-500" />
            查看逐词 Logprobs 概率 ({msg.logprobs.length})
          </button>
        )}
        <button type="button" onClick={() => { onToggleHide(msg.id); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-slate-100">
          {msg.hiddenFromAi ? <Eye className="h-3.5 w-3.5 text-emerald-500" /> : <EyeOff className="h-3.5 w-3.5 text-slate-500" />}
          {msg.hiddenFromAi ? '恢复对 AI 可见' : '对 AI 隐藏此楼层'}
        </button>
        <button type="button" onClick={() => { onInsertMessage(msg.id, 'before'); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600">
          <MessageSquarePlus className="h-3.5 w-3.5 text-pink-500" />在此楼前插入消息
        </button>
        <button type="button" onClick={() => { onInsertMessage(msg.id, 'after'); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600">
          <MessageSquarePlus className="h-3.5 w-3.5 text-sky-500" />在此楼后插入消息
        </button>
        <button type="button" onClick={() => { onDelete(msg.id); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-rose-600 hover:bg-rose-50">
          <Trash2 className="h-3.5 w-3.5 text-rose-500" />删除此消息
        </button>
        <button type="button" onClick={() => { onTruncate(msg.id); onClose(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-bold text-rose-700 hover:bg-rose-50">
          <Scissors className="h-3.5 w-3.5 text-rose-600" />删此楼及之后（回溯）
        </button>
      </div>
    </>,
    document.body,
  );
};
