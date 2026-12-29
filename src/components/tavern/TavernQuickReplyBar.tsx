import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import {
  composeChainedQuickReplyMessage,
  resolveQuickReplyContextSubItems,
  type ResolvedTavernQuickReply,
  type TavernQuickReplySet,
} from '../../core/tavern/tavernQuickReplies';

interface TavernQuickReplyBarProps {
  activeQuickReplies: ResolvedTavernQuickReply[];
  allQuickReplySets: readonly TavernQuickReplySet[];
  openQrMenuId: string | null;
  setOpenQrMenuId: (id: string | null) => void;
  isLoading: boolean;
  onQuickReplyClick: (qr: ResolvedTavernQuickReply) => void;
}

const getQrButtonColorClass = (color?: ResolvedTavernQuickReply['color']): string => {
  switch (color) {
    case 'pink':
      return 'border-pink-200/90 bg-pink-50/85 text-pink-900 hover:bg-pink-100';
    case 'violet':
      return 'border-violet-200/90 bg-violet-50/85 text-violet-900 hover:bg-violet-100';
    case 'sky':
      return 'border-sky-200/90 bg-sky-50/85 text-sky-900 hover:bg-sky-100';
    case 'emerald':
      return 'border-emerald-200/90 bg-emerald-50/85 text-emerald-900 hover:bg-emerald-100';
    case 'rose':
      return 'border-rose-200/90 bg-rose-50/85 text-rose-900 hover:bg-rose-100';
    default:
      return 'border-amber-200/90 bg-amber-50/85 text-amber-900 hover:bg-amber-100';
  }
};

export const TavernQuickReplyBar: React.FC<TavernQuickReplyBarProps> = ({
  activeQuickReplies,
  allQuickReplySets,
  openQrMenuId,
  setOpenQrMenuId,
  isLoading,
  onQuickReplyClick,
}) => {
  const openParent = openQrMenuId
    ? activeQuickReplies.find((q) => q.id === openQrMenuId)
    : null;
  const openSubItems = openParent
    ? resolveQuickReplyContextSubItems(openParent, allQuickReplySets)
    : [];

  return (
    <div className="space-y-1">
      {openParent && openSubItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50/95 px-2.5 py-2 shadow-sm">
          <span className="text-[9px] font-black text-amber-800">{openParent.label} ▸</span>
          {openParent.message.trim() && (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setOpenQrMenuId(null);
                onQuickReplyClick(openParent);
              }}
              title={`直接执行父按钮：${openParent.message}`}
              className="rounded-full border border-amber-400 bg-amber-100/90 px-2.5 py-0.5 text-[9.5px] font-black text-amber-950 hover:bg-amber-200 active:scale-95 disabled:opacity-40"
            >
              ▶ 执行主项
            </button>
          )}
          {openSubItems.map((sub) => (
            <button
              key={sub.id}
              type="button"
              disabled={isLoading}
              onClick={() => {
                setOpenQrMenuId(null);
                const mergedMessage = composeChainedQuickReplyMessage(openParent.message, sub.message, sub.isChained);
                onQuickReplyClick({
                  ...openParent,
                  id: sub.id,
                  label: sub.label,
                  message: mergedMessage,
                  title: sub.title,
                  preventAutoExecute: sub.preventAutoExecute ?? openParent.preventAutoExecute,
                  children: undefined,
                  contextSets: undefined,
                });
              }}
              title={
                sub.fromContextSet
                  ? `[${sub.fromContextSet}${sub.isChained ? ' · 链式' : ''}] ${sub.title || sub.message}`
                  : (sub.title || sub.message)
              }
              className={`rounded-full border px-2.5 py-0.5 text-[9.5px] font-bold active:scale-95 disabled:opacity-40 ${
                sub.fromContextSet
                  ? 'border-violet-300 bg-white text-violet-900 hover:bg-violet-50'
                  : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
              }`}
            >
              {sub.isChained ? '⛓ ' : ''}{sub.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOpenQrMenuId(null)}
            aria-label="收起快捷子菜单"
            className="ml-auto rounded-lg p-0.5 text-amber-700 hover:bg-amber-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
      <div className="flex items-center gap-1.5 overflow-x-auto px-1 scrollbar-none">
        {activeQuickReplies.map((qr, qrIdx) => {
          const resolvedSubs = resolveQuickReplyContextSubItems(qr, allQuickReplySets);
          const hasSubMenu = resolvedSubs.length > 0;
          const isMenuOpen = openQrMenuId === qr.id;
          const qrColorCls = getQrButtonColorClass(qr.color);
          const hotkeyNum = qrIdx < 9 ? qrIdx + 1 : null;
          const baseTitle = qr.title || qr.message || `${qr.label}（${resolvedSubs.length} 项子菜单）`;
          return (
            <button
              key={qr.id}
              type="button"
              disabled={isLoading}
              onClick={() => {
                if (hasSubMenu) {
                  setOpenQrMenuId(isMenuOpen ? null : qr.id);
                } else {
                  setOpenQrMenuId(null);
                  onQuickReplyClick(qr);
                }
              }}
              title={hotkeyNum ? `${baseTitle}（快捷键 Alt+${hotkeyNum}）` : baseTitle}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[9.5px] font-bold shadow-xs transition active:scale-95 disabled:opacity-40 ${
                isMenuOpen
                  ? 'border-amber-400 bg-amber-500 text-white'
                  : qrColorCls
              }`}
            >
              {hotkeyNum && (
                <span
                  data-qr-hotkey-hint={hotkeyNum}
                  className="mr-1 hidden rounded bg-black/10 px-1 font-mono text-[8px] font-black opacity-75 sm:inline"
                >
                  {hotkeyNum}
                </span>
              )}
              {qr.label}{hasSubMenu ? ' ▾' : ''}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface TavernSlashAutocompleteItem {
  token: string;
  description: string;
  kind: 'macro' | 'command' | string;
}

export interface TavernSlashAutocompletePopoverProps {
  items: readonly TavernSlashAutocompleteItem[];
  selectedIndex: number;
  onSelect: (item: TavernSlashAutocompleteItem) => void;
  onHoverIndex: (index: number) => void;
  onDismiss: () => void;
}

export const TavernSlashAutocompletePopover: React.FC<TavernSlashAutocompletePopoverProps> = ({
  items,
  selectedIndex,
  onSelect,
  onHoverIndex,
  onDismiss,
}) => {
  if (items.length === 0) return null;
  const safeIdx = Math.min(selectedIndex, items.length - 1);
  return (
    <div className="mb-1.5 max-h-48 overflow-y-auto rounded-2xl border border-pink-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur-md">
      <div className="flex items-center justify-between px-2 pb-1 text-[9px] font-bold text-slate-400">
        <span>
          {items[0].kind === 'mention'
            ? '群聊 @ 点名成员补全（↑↓选择 · Tab/点击插入 · Esc关闭）'
            : items[0].kind === 'macro'
              ? 'ST 宏 / 实时变量补全（↑↓选择 · Tab/点击填入 · Esc关闭）'
              : '斜杠命令 / 管道实时补全（↑↓选择 · Tab/点击填入 · Esc关闭）'}
        </span>
        <button
          type="button"
          onMouseDown={(ev) => { ev.preventDefault(); onDismiss(); }}
          className="rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          aria-label="关闭补全"
        >
          Esc
        </button>
      </div>
      <div className="space-y-0.5">
        {items.map((item, idx) => {
          const isSelected = idx === safeIdx;
          return (
            <button
              key={item.token}
              type="button"
              onMouseDown={(ev) => {
                ev.preventDefault();
                onSelect(item);
              }}
              onMouseEnter={() => onHoverIndex(idx)}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition ${
                isSelected ? 'bg-pink-50 ring-1 ring-pink-200' : 'hover:bg-pink-50/70'
              }`}
            >
              <span className={`font-mono text-[10.5px] font-black ${item.kind === 'mention' ? 'text-sky-600' : 'text-pink-600'}`}>{item.token}</span>
              <span className="truncate text-[9.5px] text-slate-500">{item.description}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface TavernTtsProgressBarProps {
  current: number;
  total: number;
  label?: string;
  skipLabel?: string;
  onSkip: () => void;
  onStop: () => void;
}

export const TavernTtsProgressBar: React.FC<TavernTtsProgressBarProps> = ({
  current,
  total,
  label,
  skipLabel = '⏭️ 下段',
  onSkip,
  onStop,
}) => (
  <div className="mb-1.5 flex items-center justify-between gap-2 rounded-2xl border border-indigo-200/90 bg-indigo-50/90 px-3 py-1.5 text-[10px] shadow-xs backdrop-blur-md">
    <div className="flex min-w-0 items-center gap-1.5 font-bold text-indigo-900">
      <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-500" />
      <span className="truncate">
        🎙️ 朗读 {current}/{total}
        {label ? ` · ${label}` : ''}
      </span>
    </div>
    <div className="flex shrink-0 items-center gap-1">
      {current < total && (
        <button
          type="button"
          onClick={onSkip}
          className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[9.5px] font-black text-indigo-700 hover:bg-indigo-100 active:scale-95"
        >
          {skipLabel}
        </button>
      )}
      <button
        type="button"
        onClick={onStop}
        className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[9.5px] font-black text-rose-600 hover:bg-rose-50 active:scale-95"
      >
        ⏹️ 停止
      </button>
    </div>
  </div>
);

export interface TavernWorldbookHitsDropdownProps {
  entries: ReadonlyArray<{ bookName: string; entryName: string; preview?: string; constant?: boolean }>;
}

export const TavernWorldbookHitsDropdown: React.FC<TavernWorldbookHitsDropdownProps> = ({ entries }) => (
  <div className="mt-1 max-h-28 space-y-1 overflow-y-auto rounded-2xl border border-emerald-200/80 bg-white/95 p-2 text-[9.5px] shadow-xs">
    {entries.map((hit, idx) => (
      <div key={`${hit.bookName}_${hit.entryName}_${idx}`} className="flex items-start justify-between gap-2 border-b border-emerald-50 pb-1 last:border-b-0 last:pb-0">
        <div className="min-w-0 flex-1">
          <span className="font-black text-slate-800">{hit.entryName}</span>
          <span className="ml-1.5 text-[8.5px] text-slate-400">({hit.bookName})</span>
          {hit.preview && <p className="truncate text-[9px] text-slate-500">{hit.preview}</p>}
        </div>
        <span className={`shrink-0 rounded px-1 py-0.5 text-[8px] font-bold ${hit.constant ? 'bg-sky-100 text-sky-700' : 'bg-emerald-100 text-emerald-700'}`}>
          {hit.constant ? '🔵常驻' : '🟢触发'}
        </span>
      </div>
    ))}
  </div>
);

export interface TavernFloorJumpPopoverProps {
  totalMessages: number;
  bookmarkCount: number;
  floorJumpInput: string;
  onChangeFloorJumpInput: (val: string) => void;
  onJumpToFloor: (oneBasedFloor: number) => void;
  onJumpTop: () => void;
  onJumpBottom: () => void;
  onJumpLatestBookmark: () => void;
  onClose: () => void;
}

export const TavernFloorJumpPopover: React.FC<TavernFloorJumpPopoverProps> = ({
  totalMessages,
  bookmarkCount,
  floorJumpInput,
  onChangeFloorJumpInput,
  onJumpToFloor,
  onJumpTop,
  onJumpBottom,
  onJumpLatestBookmark,
  onClose,
}) => (
  <div className="w-52 rounded-2xl border border-pink-200/90 bg-white/95 p-2.5 shadow-xl backdrop-blur-md space-y-2 text-[10px]">
    <div className="flex items-center justify-between">
      <span className="font-black text-slate-800">🧭 快速楼层跳转（共 {totalMessages} 楼）</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="关闭跳楼面板"
        className="rounded-md p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = Math.round(Number(floorJumpInput));
        if (!Number.isFinite(parsed) || parsed < 1) return;
        onJumpToFloor(parsed);
      }}
      className="flex items-center gap-1"
    >
      <input
        type="number"
        min={1}
        max={totalMessages}
        value={floorJumpInput}
        onChange={(e) => onChangeFloorJumpInput(e.target.value)}
        placeholder={`1 ~ ${totalMessages}`}
        className="min-w-0 flex-1 rounded-lg border border-pink-200 px-2 py-1 font-mono text-[10.5px] outline-none focus:border-pink-400"
      />
      <button
        type="submit"
        className="shrink-0 rounded-lg bg-pink-500 px-2.5 py-1 font-black text-white hover:bg-pink-600"
      >
        跳至
      </button>
    </form>
    <div className="grid grid-cols-2 gap-1">
      <button
        type="button"
        onClick={onJumpTop}
        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-700"
      >
        ⬆ 顶部 (#1)
      </button>
      <button
        type="button"
        onClick={onJumpBottom}
        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-700"
      >
        ⬇ 最新 (#{totalMessages})
      </button>
      {bookmarkCount > 0 && (
        <button
          type="button"
          onClick={onJumpLatestBookmark}
          className="col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 font-bold text-amber-800 hover:bg-amber-100"
        >
          ⭐ 跳至最近收藏 ({bookmarkCount})
        </button>
      )}
    </div>
  </div>
);

export const TavernTextAttachmentChips: React.FC<{
  files: ReadonlyArray<{ id: string; name: string; content: string; estimatedTokens: number }>;
  onRemove: (id: string) => void;
}> = ({ files, onRemove }) => (
  <div className="flex flex-wrap items-center gap-1.5 px-1 py-1">
    {files.map((att) => (
      <span
        key={att.id}
        title={`预览前 160 字：\n${att.content.slice(0, 160)}`}
        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/90 px-2.5 py-1 text-[9.5px] font-bold text-indigo-800 shadow-xs"
      >
        <span className="max-w-[140px] truncate">📄 {att.name}</span>
        <span className="font-mono text-[8.5px] text-indigo-500">~{att.estimatedTokens} tok</span>
        <button
          type="button"
          onClick={() => onRemove(att.id)}
          aria-label={`移除附件 ${att.name}`}
          className="rounded-full p-0.5 text-indigo-400 hover:bg-rose-100 hover:text-rose-600"
        >
          <X className="h-3 w-3" />
        </button>
      </span>
    ))}
  </div>
);

export const TavernHardwareDiagPortal: React.FC<{
  onClose: () => void;
  panelClassName?: string;
  children: React.ReactNode;
}> = ({
  onClose,
  panelClassName = 'max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl border border-pink-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3',
  children,
}) => {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[98] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        data-allow-scroll="true"
        className={panelClassName}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-slate-800">🧪 酒馆硬件联动联调卡</h4>
            <p className="text-[10px] text-slate-500">无需离开酒馆即可核验设备灯号、测试 2 秒安全微脉冲或执行软急停</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭硬件联调卡"
            className="rounded-xl border border-pink-100 bg-pink-50/60 p-1.5 text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
};
