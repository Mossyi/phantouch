// Wave 64 (Split 4.4b): Reference, macro, slash browser & token counter modals extracted from TavernChatToolsModals.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calculator,
  Check,
  Clock,
  Copy,
  History,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { useOverlayBack } from './useOverlayBack';
import { TavernAvatar } from './TavernAvatar';
import {
  TAVERN_SLASH_COMMAND_CATALOG,
  type TavernSlashCommandCatalogItem,
} from '../../core/tavern/tavernSlashCatalog';
import {
  TAVERN_MACRO_CATALOG,
  TAVERN_MACRO_CATEGORY_LABELS,
  type TavernMacroCategory,
  previewTavernMacros,
  type TavernMacroContext,
} from '../../core/tavern/tavernMacros';
import {
  formatRelativeChatTime,
  type TavernRecentChatItem,
} from '../../core/tavern/tavernRecentChats';
import { estimateTavernTokens } from '../../core/tavern/tavernContext';
import { segmentTextForTokenPreview, TAVERN_TOKEN_SLICE_COLORS } from '../../core/tavern/tavernTokenSlices';
import type { TavernTokenBreakdownReport } from '../../core/tavern/tavernPromptDebug';

export interface TavernMacroBrowserModalProps {
  open: boolean;
  macroContext: TavernMacroContext;
  onInsertMacro: (snippet: string) => void;
  onCopyFeedback?: (msg: string) => void;
  onClose: () => void;
}

export const TavernMacroBrowserModal: React.FC<TavernMacroBrowserModalProps> = ({
  open,
  macroContext,
  onInsertMacro,
  onCopyFeedback,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | TavernMacroCategory>('all');
  const [sandboxExpr, setSandboxExpr] = useState('你好，{{user}}！现在是 {{date}} {{time}}，我是 {{char}}。骰子：{{roll::1d20}}');

  const filteredMacros = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TAVERN_MACRO_CATALOG.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (!q) return true;
      return m.syntax.toLowerCase().includes(q)
        || m.label.toLowerCase().includes(q)
        || m.description.toLowerCase().includes(q)
        || m.id.toLowerCase().includes(q);
    });
  }, [query, category]);

  const sandboxOutput = useMemo(() => {
    if (!open || !sandboxExpr.trim()) return '';
    try {
      return previewTavernMacros(sandboxExpr, macroContext);
    } catch (err) {
      return `⚠️ 展开异常：${err instanceof Error ? err.message : String(err)}`;
    }
  }, [open, sandboxExpr, macroContext]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-gradient-to-r from-violet-50 via-white to-pink-50 px-4 py-3">
          <div>
            <h4 className="text-xs font-black text-slate-800">🧩 宏指令浏览器 &amp; 实时沙盒预览</h4>
            <p className="text-[9.5px] text-slate-500">ST 1.19 MacroBrowser · 共 {TAVERN_MACRO_CATALOG.length} 条内置宏，在当前对话上下文中实时试算</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭宏浏览器" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-3">
          <div className="rounded-2xl border border-violet-200/80 bg-violet-50/45 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-black text-violet-900">
              <span>🧪 实时沙盒求值（不污染真实变量）</span>
              <button
                type="button"
                onClick={() => {
                  onInsertMacro(sandboxExpr);
                  onClose();
                }}
                className="rounded-lg bg-violet-600 px-2 py-0.5 text-[9px] font-bold text-white hover:bg-violet-700"
              >
                插入输入框
              </button>
            </div>
            <textarea
              rows={2}
              value={sandboxExpr}
              onChange={(e) => setSandboxExpr(e.target.value)}
              placeholder="输入任意 {{...}} 宏表达式实时试算…"
              className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-violet-400"
            />
            <div className="rounded-xl border border-violet-100 bg-white/95 px-2.5 py-1.5 text-[10.5px] text-slate-700 whitespace-pre-wrap break-words">
              <span className="mr-1.5 rounded bg-emerald-100 px-1 py-0.2 text-[8.5px] font-black text-emerald-700">输出</span>
              {sandboxOutput || '（空输出）'}
            </div>
          </div>

          <div className="space-y-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索宏名称、语法或用途（如 roll / var / char / if）…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700 outline-none focus:border-violet-400 focus:bg-white"
            />
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                  category === 'all' ? 'bg-violet-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                全部 ({TAVERN_MACRO_CATALOG.length})
              </button>
              {(Object.entries(TAVERN_MACRO_CATEGORY_LABELS) as Array<[TavernMacroCategory, string]>).map(([catKey, catLabel]) => (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setCategory(catKey)}
                  className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                    category === catKey ? 'bg-violet-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {catLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            {filteredMacros.map((item) => {
              let livePreview = '';
              try {
                livePreview = previewTavernMacros(item.sampleExpr, macroContext).replace(/\s+/g, ' ').trim().slice(0, 80);
              } catch {
                livePreview = '';
              }
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-100 bg-slate-50/70 px-3 py-2 space-y-1 hover:border-violet-200 hover:bg-violet-50/35 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <code className="truncate rounded-md bg-violet-100/80 px-1.5 py-0.5 font-mono text-[10px] font-black text-violet-900">
                        {item.syntax}
                      </code>
                      <span className="truncate text-[10.5px] font-bold text-slate-700">{item.label}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSandboxExpr(item.sampleExpr)}
                        className="rounded-lg border border-violet-200 bg-white px-2 py-0.5 text-[9px] font-bold text-violet-700 hover:bg-violet-50"
                      >
                        试算
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(item.insertText);
                          onCopyFeedback?.(`已复制宏 ${item.insertText}`);
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[9px] font-bold text-slate-600 hover:bg-slate-100"
                      >
                        复制
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onInsertMacro(item.insertText);
                          onClose();
                        }}
                        className="rounded-lg bg-pink-500 px-2 py-0.5 text-[9px] font-black text-white hover:bg-pink-600"
                      >
                        插入
                      </button>
                    </div>
                  </div>
                  <p className="text-[9.5px] text-slate-500">{item.description}</p>
                  {livePreview && (
                    <div className="truncate rounded-lg bg-white/90 px-2 py-0.5 font-mono text-[9px] text-emerald-700 border border-emerald-100">
                      当前值：{livePreview}
                    </div>
                  )}
                </div>
              );
            })}
            {filteredMacros.length === 0 && (
              <div className="py-8 text-center text-[11px] text-slate-400">未匹配到相关宏指令</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// ST 1.19「最近对话 & 置顶会话」快速续聊弹窗（酒馆对话页直达）
// ============================================================

export interface TavernRecentChatsModalProps {
  open: boolean;
  activeCardId: string;
  items: TavernRecentChatItem[];
  onSelectCard: (cardId: string) => void;
  onTogglePin: (cardId: string) => void;
  onClose: () => void;
}

export const TavernRecentChatsModal: React.FC<TavernRecentChatsModalProps> = ({
  open,
  activeCardId,
  items,
  onSelectCard,
  onTogglePin,
  onClose,
}) => {
  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] supports-[height:100dvh]:max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <h4 className="text-xs font-black text-slate-800">📌 最近对话 &amp; 置顶会话</h4>
            <p className="text-[9.5px] text-slate-500">跨角色卡快速切换续聊，常用剧情可置顶在最前</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭最近对话" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 space-y-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-[11px] text-slate-400">
              暂无跨角色历史会话。与不同角色聊过几轮后将自动汇总在这里。
            </div>
          ) : (
            items.map((item) => {
              const isCurrent = item.cardId === activeCardId;
              return (
                <div
                  key={item.cardId}
                  className={`flex items-center gap-2 rounded-2xl border px-3 py-2 transition ${
                    isCurrent
                      ? 'border-pink-400 bg-pink-50/70 shadow-2xs'
                      : item.pinned
                        ? 'border-amber-200 bg-amber-50/40'
                        : 'border-slate-100 bg-slate-50/60 hover:border-pink-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCard(item.cardId);
                      onClose();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white bg-white text-lg shadow-2xs">
                      <TavernAvatar avatar={item.avatar} name={item.cardName} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[11.5px] font-black text-slate-800">{item.cardName}</span>
                        {isCurrent && (
                          <span className="shrink-0 rounded bg-pink-500 px-1.5 py-0.2 text-[8px] font-black text-white">当前</span>
                        )}
                        {item.pinned && (
                          <span className="shrink-0 rounded bg-amber-100 px-1 py-0.2 text-[8px] font-black text-amber-800">置顶</span>
                        )}
                        <span className="shrink-0 font-mono text-[8.5px] text-slate-400">
                          {item.messageCount}条 · {formatRelativeChatTime(item.lastTimestamp)}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-slate-500">
                        {item.lastMessageRole === 'user' ? '我：' : ''}{item.lastMessagePreview}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePin(item.cardId)}
                    className={`shrink-0 rounded-xl border px-2 py-1 text-[9.5px] font-bold transition ${
                      item.pinned
                        ? 'border-amber-300 bg-amber-100 text-amber-800'
                        : 'border-slate-200 bg-white text-slate-500 hover:border-amber-300'
                    }`}
                  >
                    {item.pinned ? '已顶' : '置顶'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// ST 1.19 可视化「斜杠命令浏览器 & STscript 交互试跑器 (SlashCommandBrowser)」
// ============================================================

export interface TavernSlashCommandBrowserModalProps {
  open: boolean;
  onInsertCommand: (cmdText: string) => void;
  onRunCommand: (cmdText: string) => Promise<string | undefined>;
  onClose: () => void;
}

const SLASH_CATEGORY_LABELS: Record<TavernSlashCommandCatalogItem['category'], string> = {
  chat: '对话控制',
  prompt: '提示词与知识',
  vars: '变量状态',
  script: '脚本与硬件',
};

export const TavernSlashCommandBrowserModal: React.FC<TavernSlashCommandBrowserModalProps> = ({
  open,
  onInsertCommand,
  onRunCommand,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | TavernSlashCommandCatalogItem['category']>('all');
  const [scriptDraft, setScriptDraft] = useState('/roll 1d20+3');
  const [scriptError, setScriptError] = useState('');
  const [scriptRunning, setScriptRunning] = useState(false);

  const filteredCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TAVERN_SLASH_COMMAND_CATALOG.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q)
        || item.usage.toLowerCase().includes(q)
        || item.description.toLowerCase().includes(q);
    });
  }, [query, category]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-cyan-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-cyan-100 bg-gradient-to-r from-cyan-50 via-white to-pink-50 px-4 py-3">
          <div>
            <h4 className="text-xs font-black text-slate-800">⌨️ 斜杠命令浏览器 &amp; STscript 试跑器</h4>
            <p className="text-[9.5px] text-slate-500">ST 1.19 SlashCommandBrowser · 共 {TAVERN_SLASH_COMMAND_CATALOG.length} 条命令，支持 `|` 管道与 {'{{pipe}}'} 串联</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭命令浏览器" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-3">
          <div className="rounded-2xl border border-cyan-200/80 bg-cyan-50/45 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-black text-cyan-900">
              <span>⚡ STscript 管道试跑条</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!scriptDraft.trim()}
                  onClick={() => {
                    onInsertCommand(scriptDraft.trim());
                    onClose();
                  }}
                  className="rounded-lg border border-cyan-300 bg-white px-2 py-0.5 text-[9px] font-bold text-cyan-800 hover:bg-cyan-50 disabled:opacity-40"
                >
                  插入输入框
                </button>
                <button
                  type="button"
                  disabled={!scriptDraft.trim() || scriptRunning}
                  onClick={async () => {
                    setScriptRunning(true);
                    setScriptError('');
                    try {
                      const error = await onRunCommand(scriptDraft.trim());
                      if (error) setScriptError(error);
                      else onClose();
                    } catch {
                      setScriptError('执行斜杠命令失败');
                    } finally {
                      setScriptRunning(false);
                    }
                  }}
                  className="rounded-lg bg-cyan-600 px-2.5 py-0.5 text-[9px] font-black text-white hover:bg-cyan-700 disabled:opacity-40"
                >
                  ▶ 立即执行
                </button>
              </div>
            </div>
            <input
              type="text"
              value={scriptDraft}
              onChange={(e) => { setScriptDraft(e.target.value); setScriptError(''); }}
              placeholder="/roll 1d20 | /echo 点数：{{pipe}}"
              className="w-full rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-cyan-400"
            />
            {scriptError && <p role="alert" className="text-[10px] font-bold text-rose-700">{scriptError}</p>}
          </div>

          <div className="space-y-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索斜杠命令（如 ems / wave / db / inject / if / imagine / roll）…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700 outline-none focus:border-cyan-400 focus:bg-white"
            />
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                  category === 'all' ? 'bg-cyan-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                全部 ({TAVERN_SLASH_COMMAND_CATALOG.length})
              </button>
              {(Object.entries(SLASH_CATEGORY_LABELS) as Array<[TavernSlashCommandCatalogItem['category'], string]>).map(([catKey, catLabel]) => (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setCategory(catKey)}
                  className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                    category === catKey ? 'bg-cyan-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {catLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            {filteredCommands.map((item) => (
              <div
                key={item.name}
                className="rounded-2xl border border-slate-100 bg-slate-50/70 px-3 py-2 space-y-1 hover:border-cyan-200 hover:bg-cyan-50/35 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <code className="shrink-0 rounded-md bg-cyan-100/80 px-1.5 py-0.5 font-mono text-[10px] font-black text-cyan-900">
                      /{item.name}
                    </code>
                    <span className="truncate font-mono text-[9.5px] text-slate-500">{item.usage}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setScriptDraft(item.insertText.trim() || `/${item.name}`)}
                      className="rounded-lg border border-cyan-200 bg-white px-2 py-0.5 text-[9px] font-bold text-cyan-700 hover:bg-cyan-50"
                    >
                      填入试跑
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onInsertCommand(item.insertText);
                        onClose();
                      }}
                      className="rounded-lg bg-pink-500 px-2 py-0.5 text-[9px] font-black text-white hover:bg-pink-600"
                    >
                      插入
                    </button>
                  </div>
                </div>
                <p className="text-[9.5px] text-slate-600">{item.description}</p>
              </div>
            ))}
            {filteredCommands.length === 0 && (
              <div className="py-8 text-center text-[11px] text-slate-400">未匹配到相关斜杠命令</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 4. ST 1.19 Token 计数器与角色卡/上下文构成分析仪
// ============================================================

export interface TavernTokenCounterModalProps {
  open: boolean;
  cardName: string;
  report: TavernTokenBreakdownReport | null;
  sampleText?: string;
  onClose: () => void;
}

export const TavernTokenCounterModal: React.FC<TavernTokenCounterModalProps> = ({
  open,
  cardName,
  report,
  sampleText,
  onClose,
}) => {
  const [scratchText, setScratchText] = useState('');
  const [showColorSlices, setShowColorSlices] = useState(true);
  const scratchTokens = useMemo(() => estimateTavernTokens(scratchText), [scratchText]);
  const slicePreview = useMemo(
    () => (showColorSlices ? segmentTextForTokenPreview(scratchText, 400) : null),
    [scratchText, showColorSlices],
  );
  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">Token 计数器与上下文构成 · {cardName}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-4">
          {report && (
            <div className="space-y-3 rounded-2xl border border-pink-100 bg-pink-50/30 p-3">
              <div className="flex items-baseline justify-between">
                <div>
                  <div className="text-[10px] font-bold text-slate-500">当前会话估算总占用</div>
                  <div className="text-lg font-black text-slate-800">
                    {report.totalTokens.toLocaleString()} <span className="text-[11px] font-bold text-slate-500">/ {report.contextWindowTokens.toLocaleString()} tok</span>
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                  report.usageRatio >= 0.85 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                }`}>
                  占窗口 {Math.round(report.usageRatio * 100)}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 flex">
                {report.sections.filter((s) => s.tokens > 0).map((sec) => (
                  <div
                    key={sec.id}
                    style={{ width: `${Math.max(1.5, sec.percent)}%`, backgroundColor: sec.color }}
                    title={`${sec.label}: ${sec.tokens} tok (${sec.percent}%)`}
                  />
                ))}
              </div>
              <div className="space-y-1.5">
                {report.sections.map((sec) => (
                  <div key={sec.id} className="flex items-center justify-between text-[10.5px]">
                    <span className="flex items-center gap-1.5 font-bold text-slate-700">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: sec.color }} />
                      {sec.label}
                    </span>
                    <span className="font-mono text-slate-600">
                      {sec.tokens.toLocaleString()} tok · {sec.chars.toLocaleString()} 字 ({sec.percent}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="text-[11px] font-black text-slate-700">自由文本 Token 测算与彩色切片预览</label>
              <div className="flex items-center gap-1.5">
                {sampleText && sampleText.trim() && (
                  <button
                    type="button"
                    onClick={() => setScratchText(sampleText.slice(0, 6000))}
                    className="rounded-full border border-pink-200 bg-pink-50 px-2 py-0.5 text-[9.5px] font-bold text-pink-700 hover:bg-pink-100"
                  >
                    填入最新回复
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowColorSlices((v) => !v)}
                  className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold transition ${
                    showColorSlices
                      ? 'bg-violet-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {showColorSlices ? '🎨 彩色切片: 开' : '🎨 彩色切片: 关'}
                </button>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-black text-indigo-700">
                  {scratchTokens.toLocaleString()} tok · {scratchText.length.toLocaleString()} 字
                </span>
              </div>
            </div>
            <textarea
              rows={4}
              value={scratchText}
              onChange={(e) => setScratchText(e.target.value)}
              placeholder="在此粘贴角色设定、世界书条目或破甲提示词，实时查看中英校准 Token 估算与彩色切片…"
              className="w-full resize-y rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
            />
            {showColorSlices && slicePreview && slicePreview.slices.length > 0 && (
              <div className="space-y-1.5 rounded-2xl border border-violet-100 bg-violet-50/35 p-3">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-bold text-slate-600">
                  <span>
                    模拟子词切片：<strong className="text-violet-700">{slicePreview.totalSlices}</strong> 片
                    （中日韩 {slicePreview.cjkCount} 字 · 英文 {slicePreview.latinWordCount} 词）
                  </span>
                  {slicePreview.truncated && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] text-amber-800">
                      仅预览前 400 片
                    </span>
                  )}
                </div>
                <div className="max-h-44 overflow-y-auto rounded-xl border border-white/80 bg-white/95 p-2 font-mono text-[11px] leading-6">
                  {slicePreview.slices.map((slice) => (
                    <React.Fragment key={slice.index}>
                      <span
                        title={`Token #${slice.index + 1} (${slice.text.length} 字符)`}
                        className={`inline-block rounded border px-1 py-0 mr-0.5 mb-0.5 align-baseline whitespace-pre ${TAVERN_TOKEN_SLICE_COLORS[slice.colorIndex]}`}
                      >
                        {slice.displayText}
                      </span>
                      {slice.isNewline && <br />}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
