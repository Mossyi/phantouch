import React from 'react';
import { createPortal } from 'react-dom';
import { Check, Code, Copy, Download, Pencil, RefreshCw, RotateCcw, Sparkles, Square, X } from 'lucide-react';
import type { TavernDiagnosticReport } from '../../core/tavern/tavernDiagnostics';
import { TAVERN_HOTKEY_BINDINGS, TAVERN_MARKDOWN_HOTKEY_BINDINGS } from '../../core/tavern/tavernHotkeys';
import { toggleMarkdownSelection } from '../../core/tavern/tavernGeneration';
import { estimateTavernTokenCount } from '../../core/tavern/tavernMemory';
import { isNonComposingEnter } from '../../utils/ime';

export interface TavernEditMessageModalProps {
  open: boolean;
  isAssistant: boolean;
  retryLatest?: boolean;
  pending?: boolean;
  saveError?: string;
  content: string;
  editUndoCount: number;
  onChangeContent: (next: string) => void;
  onUndoEdit: () => void;
  onCommit: () => void;
  onClose: () => void;
}

export const TavernEditMessageModal: React.FC<TavernEditMessageModalProps> = ({
  open,
  isAssistant,
  retryLatest = false,
  pending = false,
  saveError,
  content,
  editUndoCount,
  onChangeContent,
  onUndoEdit,
  onCommit,
  onClose,
}) => {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const [copyNotice, setCopyNotice] = React.useState('');
  if (!open || typeof document === 'undefined') return null;
  const copyEdit = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopyNotice('已复制修改文字');
    } catch {
      textareaRef.current?.focus();
      textareaRef.current?.select();
      setCopyNotice('已选中修改文字，可手动复制');
    }
  };
  return createPortal(
    <div
      onClick={pending ? undefined : onClose}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm pointer-events-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-allow-scroll="true"
        className="max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-pink-200/90 bg-white p-5 shadow-2xl backdrop-blur-xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
            <Pencil className="h-4 w-4 text-pink-500" />
            {isAssistant ? '编辑 AI 回复' : retryLatest ? '编辑并重发' : '编辑消息并重写后续'}
          </h3>
          {editUndoCount > 0 && (
            <button
              type="button"
              onClick={onUndoEdit}
              disabled={pending}
              className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100"
              title="撤销上次保存的修改，回退上一版文案"
            >
              ↩️ 撤销编辑 ({editUndoCount})
            </button>
          )}
        </div>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
          {isAssistant
            ? '保存后仅更新当前 AI 文本并保留为回复候选（自动记录近 5 版编辑历史可撤销）；不会执行任何硬件动作。'
            : retryLatest
              ? '在当前分支重发，不占用普通存档。如有已收到的回复，会先自动备份。'
              : '重写前会保存原对话。编辑最后一轮时，普通存档不可用可改存「误删恢复」后在原分支重发。不会重放历史硬件动作。'}
        </p>
        <textarea
          ref={textareaRef}
          readOnly={pending}
          value={content}
          onChange={(event) => { setCopyNotice(''); onChangeContent(event.target.value); }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if ((event.ctrlKey || event.metaKey) && isNonComposingEnter(event) && !pending && content.trim()) {
              event.preventDefault();
              onCommit();
              return;
            }
            if (!pending && (event.ctrlKey || event.metaKey) && !event.altKey) {
              let mdMarker = '';
              if (event.shiftKey && event.code === 'Backquote') mdMarker = '~~';
              else if (!event.shiftKey && event.code === 'KeyB') mdMarker = '**';
              else if (!event.shiftKey && event.code === 'KeyI') mdMarker = '*';
              else if (!event.shiftKey && event.code === 'KeyU') mdMarker = '__';
              else if (!event.shiftKey && event.code === 'KeyK') mdMarker = '`';
              if (mdMarker) {
                event.preventDefault();
                event.stopPropagation();
                const el = event.currentTarget;
                const res = toggleMarkdownSelection(
                  content,
                  el.selectionStart ?? content.length,
                  el.selectionEnd ?? content.length,
                  mdMarker,
                );
                setCopyNotice('');
                onChangeContent(res.value);
                window.requestAnimationFrame(() => {
                  el.focus();
                  el.setSelectionRange(res.selectionStart, res.selectionEnd);
                });
              }
            }
          }}
          rows={5}
          data-allow-scroll="true"
          className="mt-3 max-h-[40vh] w-full resize-none overflow-y-auto rounded-2xl border border-pink-100 bg-slate-50/60 p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
        />
        <div className="mt-1 flex items-center justify-between text-[9.5px] font-mono text-slate-400">
          <span>{content.length} 字 · ~{estimateTavernTokenCount(content)} tok</span>
          <span>Ctrl+B/I 格式 · Ctrl+Enter 快速保存</span>
        </div>
        {saveError && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <p role="alert">{saveError}</p>
            <button type="button" onClick={() => void copyEdit()} disabled={pending || !content.trim()}
              className="mt-2 inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-bold disabled:opacity-40">
              <Copy className="h-3.5 w-3.5" />复制修改
            </button>
            {copyNotice && <p role="status" className="mt-1">{copyNotice}</p>}
          </div>
        )}
        <div className="mt-3 flex gap-2">
          <button
            onClick={onClose}
            disabled={pending}
            className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition active:scale-95"
          >
            取消
          </button>
          <button
            onClick={onCommit}
            disabled={pending || !content.trim()}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 py-2.5 text-xs font-black text-white shadow-sm shadow-pink-500/20 disabled:opacity-40 transition active:scale-95"
          >
            <Check className="h-4 w-4" />
            {pending ? '保存中…' : isAssistant ? '保存回复' : retryLatest ? '保存并重发' : '保存并重写'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export interface TavernAssemblyDebugModalProps {
  open: boolean;
  debugPanel: 'prompt' | 'diagnostics';
  onChangeDebugPanel: (panel: 'prompt' | 'diagnostics') => void;
  sceneLabel: string;
  maxPromptLength: number;
  debugPromptDraft: string;
  onChangePromptDraft: (val: string) => void;
  hasDebugPromptOverride: boolean;
  debugPromptCopied: boolean;
  onRebuildPrompt: () => void;
  onCopyPrompt: () => void;
  debugTestLoading: boolean;
  debugTestInput: string;
  onChangeTestInput: (val: string) => void;
  debugTestError: string;
  debugTestResult: string;
  onStopTest: () => void;
  onRunTest: () => void;
  debugDiagnostics: TavernDiagnosticReport | null;
  debugDiagnosticsCopied: boolean;
  onRefreshDiagnostics: () => void;
  onCopyDiagnostics: () => void;
  onExportDiagnostics: () => void;
  onApplyPromptOverride: () => void;
  onClose: () => void;
}

export const TavernAssemblyDebugModal: React.FC<TavernAssemblyDebugModalProps> = ({
  open,
  debugPanel,
  onChangeDebugPanel,
  sceneLabel,
  maxPromptLength,
  debugPromptDraft,
  onChangePromptDraft,
  hasDebugPromptOverride,
  debugPromptCopied,
  onRebuildPrompt,
  onCopyPrompt,
  debugTestLoading,
  debugTestInput,
  onChangeTestInput,
  debugTestError,
  debugTestResult,
  onStopTest,
  onRunTest,
  debugDiagnostics,
  debugDiagnosticsCopied,
  onRefreshDiagnostics,
  onCopyDiagnostics,
  onExportDiagnostics,
  onApplyPromptOverride,
  onClose,
}) => {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200/90 bg-white/[0.98] backdrop-blur-xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-pink-100 px-4 py-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
              <Code className="h-4 w-4 text-pink-500" />
              <span>Prompt Assembly 调试工作台</span>
            </h3>
            <p className="mt-1 text-[9px] text-slate-500">编辑、试跑并检查真实发给模型的角色指令，不污染当前聊天记录。</p>
          </div>
          <button onClick={onClose} aria-label="关闭 Prompt 调试器" className="rounded-lg border border-pink-100 bg-white p-1.5 text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <div className="grid grid-cols-2 rounded-xl border border-pink-100 bg-pink-50/50 p-1 shadow-xs">
            <button type="button" onClick={() => onChangeDebugPanel('prompt')} aria-pressed={debugPanel === 'prompt'} className={`rounded-lg py-2 text-[9px] font-black transition ${debugPanel === 'prompt' ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}>Prompt 编辑</button>
            <button type="button" onClick={() => { onChangeDebugPanel('diagnostics'); onRefreshDiagnostics(); }} aria-pressed={debugPanel === 'diagnostics'} className={`rounded-lg py-2 text-[9px] font-black transition ${debugPanel === 'diagnostics' ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}>上下文诊断</button>
          </div>
          {debugPanel === 'prompt' ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5 text-[9px]">
                <span className="rounded-full border border-pink-200 bg-pink-50 px-2 py-1 font-bold text-pink-700">{sceneLabel}</span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-slate-600">{debugPromptDraft.length.toLocaleString()} / {maxPromptLength.toLocaleString()} 字符</span>
                {hasDebugPromptOverride && <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-1 font-bold text-amber-700">下一条已装载临时 Prompt</span>}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="tavern-debug-system-prompt" className="text-[10px] font-black text-slate-800">可编辑 System Prompt</label>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={onRebuildPrompt} className="flex items-center gap-1 rounded-lg border border-pink-100 bg-white px-2 py-1.5 text-[9px] font-bold text-slate-600 hover:text-pink-600 hover:bg-pink-50 transition"><RotateCcw className="h-3 w-3" />重新组装</button>
                    <button type="button" onClick={onCopyPrompt} disabled={!debugPromptDraft.trim()} className="flex items-center gap-1 rounded-lg border border-pink-100 bg-white px-2 py-1.5 text-[9px] font-bold text-slate-600 hover:text-pink-600 hover:bg-pink-50 disabled:opacity-40 transition"><Copy className="h-3 w-3" />{debugPromptCopied ? '已复制' : '复制'}</button>
                  </div>
                </div>
                <textarea
                  id="tavern-debug-system-prompt"
                  aria-label="可编辑 System Prompt"
                  value={debugPromptDraft}
                  onChange={(event) => onChangePromptDraft(event.target.value.slice(0, maxPromptLength))}
                  rows={12}
                  spellCheck={false}
                  className="w-full resize-y rounded-2xl border border-pink-100 bg-slate-50/60 p-3 font-mono text-[10px] leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
              </div>

              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3 text-[9px] leading-relaxed text-amber-800">
                <span className="font-black">固定安全边界：</span>临时 Prompt 不会获得新的硬件权限，也不能覆盖急停、强度上限、动作审核和用户授权。
              </div>

              <div className="rounded-2xl border border-pink-100 bg-white/90 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div><h4 className="text-[10px] font-black text-slate-800">纯文本试跑</h4><p className="mt-0.5 text-[8px] text-slate-500">调用当前酒馆模型，但不写入对话、不播放 TTS、不触发硬件。</p></div>
                  {debugTestLoading ? (
                    <button type="button" onClick={onStopTest} className="flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[9px] font-bold text-rose-700"><Square className="h-3 w-3 fill-current" />停止</button>
                  ) : (
                    <button type="button" onClick={onRunTest} disabled={!debugPromptDraft.trim() || !debugTestInput.trim()} className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-2 text-[9px] font-black text-white shadow-sm shadow-pink-500/20 disabled:opacity-40 active:scale-95"><Sparkles className="h-3 w-3" />开始试跑</button>
                  )}
                </div>
                <textarea
                  aria-label="调试测试消息"
                  value={debugTestInput}
                  onChange={(event) => onChangeTestInput(event.target.value.slice(0, 5000))}
                  rows={3}
                  placeholder="输入一条用于测试角色反应的消息"
                  className="mt-2 w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-[10px] leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                {debugTestError && <div role="alert" className="mt-2 rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 text-[9px] leading-relaxed text-rose-700">{debugTestError}</div>}
                {debugTestResult && <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50/80 p-2.5"><span className="block text-[8px] font-black text-emerald-800">模型试跑结果</span><p className="mt-1 whitespace-pre-wrap text-[10px] leading-relaxed text-slate-800">{debugTestResult}</p></div>}
              </div>
            </>
          ) : debugDiagnostics ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h4 className="text-xs font-black text-slate-800">当前上下文快照</h4><p className="mt-0.5 text-[8px] text-slate-400">{new Date(debugDiagnostics.generatedAt).toLocaleString()}</p></div>
                <div className="flex gap-1.5"><button type="button" onClick={onRefreshDiagnostics} className="flex items-center gap-1 rounded-lg border border-pink-100 bg-white px-2 py-1.5 text-[9px] font-bold text-slate-600 hover:text-pink-600"><RefreshCw className="h-3 w-3" />刷新</button><button type="button" onClick={onCopyDiagnostics} className="flex items-center gap-1 rounded-lg border border-pink-100 bg-white px-2 py-1.5 text-[9px] font-bold text-slate-600 hover:text-pink-600"><Copy className="h-3 w-3" />{debugDiagnosticsCopied ? '已复制' : '复制'}</button><button type="button" onClick={onExportDiagnostics} className="flex items-center gap-1 rounded-lg border border-pink-100 bg-white px-2 py-1.5 text-[9px] font-bold text-slate-600 hover:text-pink-600"><Download className="h-3 w-3" />导出</button></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-2.5"><span className="block text-[8px] text-sky-700">估算输入</span><strong className="font-mono text-sm text-sky-900">{debugDiagnostics.totals.estimatedInputTokens.toLocaleString()}</strong><span className="ml-1 text-[8px] text-slate-400">tokens</span></div>
                <div className="rounded-xl border border-purple-200 bg-purple-50/80 p-2.5"><span className="block text-[8px] text-purple-700">最大输出</span><strong className="font-mono text-sm text-purple-900">{debugDiagnostics.totals.requestedOutputTokens.toLocaleString()}</strong><span className="ml-1 text-[8px] text-slate-400">tokens</span></div>
                <div className="rounded-xl border border-pink-100 bg-white p-2.5"><span className="block text-[8px] text-slate-400">历史窗口</span><strong className="text-xs text-slate-800">{debugDiagnostics.history.includedMessages}/{debugDiagnostics.history.totalMessages} 条</strong><span className="ml-1 text-[8px] text-slate-400">省略 {debugDiagnostics.history.droppedMessages}</span></div>
                <div className="rounded-xl border border-pink-100 bg-white p-2.5"><span className="block text-[8px] text-slate-400">模型通道</span><strong className={`text-xs ${debugDiagnostics.model.configured ? 'text-emerald-700' : 'text-amber-700'}`}>{debugDiagnostics.model.provider} · {debugDiagnostics.model.configured ? '已配置' : '待配置'}</strong></div>
              </div>
              <section className="rounded-2xl border border-pink-100 bg-white p-3"><div className="flex items-center justify-between"><h4 className="text-[10px] font-black text-slate-800">Prompt 片段占用</h4><span className="text-[8px] text-slate-400">共 {debugDiagnostics.prompt.estimatedTokens.toLocaleString()} tokens</span></div><div className="mt-2 space-y-2">{debugDiagnostics.prompt.sections.map((section, index) => { const maximum = Math.max(1, ...debugDiagnostics.prompt.sections.map((item) => item.characters)); return <div key={`${section.name}_${index}`}><div className="flex justify-between gap-2 text-[8px]"><span className="truncate text-slate-600">{section.name}</span><span className="shrink-0 font-mono text-slate-400">{section.estimatedTokens} t</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-pink-500 to-rose-500" style={{ width: `${Math.max(3, section.characters / maximum * 100)}%` }} /></div></div>; })}</div></section>
              <section className="rounded-2xl border border-pink-100 bg-white p-3"><h4 className="text-[10px] font-black text-slate-800">功能状态</h4><div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-[8px]"><span className="text-slate-500">长期记忆 <strong className="float-right text-slate-800">{debugDiagnostics.features.memoryCharacters + debugDiagnostics.features.pinnedMemoryCharacters} 字</strong></span><span className="text-slate-500">作者注释 <strong className="float-right text-slate-800">{debugDiagnostics.features.authorNoteEnabled ? '启用' : '关闭'}</strong></span><span className="text-slate-500">玩家预设 <strong className="float-right text-slate-800">{debugDiagnostics.features.activePlayerPresets} 条</strong></span><span className="text-slate-500">世界书 <strong className="float-right text-slate-800">{debugDiagnostics.features.enabledWorldbooks} 本</strong></span><span className="col-span-2 text-slate-500">文本规则 <strong className="float-right text-slate-800">发送 {debugDiagnostics.features.enabledTextRules.user_prompt} · 回复 {debugDiagnostics.features.enabledTextRules.assistant_output} · TTS {debugDiagnostics.features.enabledTextRules.tts}</strong></span></div>{debugDiagnostics.features.matchedWorldbookEntries.length > 0 && <div className="mt-2 border-t border-pink-100 pt-2"><span className="text-[8px] font-bold text-amber-700">本轮世界书命中</span><div className="mt-1 flex flex-wrap gap-1">{debugDiagnostics.features.matchedWorldbookEntries.map((entry) => <span key={entry} className="rounded bg-amber-50 px-1.5 py-0.5 text-[8px] text-amber-800">{entry}</span>)}</div></div>}</section>
              <section className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3"><h4 className="text-[10px] font-black text-amber-800">诊断提示</h4><div className="mt-1.5 space-y-1">{debugDiagnostics.warnings.map((warning) => <p key={warning} className="text-[8.5px] leading-relaxed text-amber-900">• {warning}</p>)}</div></section>
              <p className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[8px] leading-relaxed text-emerald-800">{debugDiagnostics.privacy}</p>
            </>
          ) : null}
        </div>

        {debugPanel === 'prompt' ? (
          <div className="grid grid-cols-2 gap-2 border-t border-pink-100 p-3">
            <button onClick={onClose} className="rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition active:scale-95">取消</button>
            <button onClick={onApplyPromptOverride} disabled={!debugPromptDraft.trim()} className="rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 py-2.5 text-xs font-black text-white shadow-sm shadow-pink-500/20 disabled:opacity-40 transition active:scale-95">应用到下一条</button>
          </div>
        ) : (
          <div className="border-t border-pink-100 p-3">
            <button onClick={onClose} className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition active:scale-95">关闭诊断</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export interface TavernHotkeyHelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const TavernHotkeyHelpModal: React.FC<TavernHotkeyHelpModalProps> = ({ open, onClose }) => {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[98] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-pink-200 bg-white p-4 shadow-2xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-black text-slate-800">⌨️ 酒馆键盘快捷键速查表</h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭快捷键速查表"
            className="rounded-xl border border-pink-100 bg-pink-50/60 p-1.5 text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-1.5 max-h-[65vh] overflow-y-auto pr-1">
          <div className="text-[9.5px] font-black uppercase tracking-wide text-pink-600">对话与生成控制</div>
          {TAVERN_HOTKEY_BINDINGS.map((b) => (
            <div key={b.action} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="text-[10.5px] font-black text-slate-800">{b.label}</div>
                <div className="text-[9px] text-slate-500">{b.description}</div>
              </div>
              <kbd className="shrink-0 rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[9.5px] font-black text-pink-700 shadow-xs">
                {b.keys}
              </kbd>
            </div>
          ))}
          <div className="pt-2 text-[9.5px] font-black uppercase tracking-wide text-indigo-600">输入框 Markdown 快捷排版</div>
          {TAVERN_MARKDOWN_HOTKEY_BINDINGS.map((b) => (
            <div key={b.keys} className="flex items-center justify-between gap-2 rounded-xl border border-indigo-100/70 bg-indigo-50/40 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="text-[10.5px] font-black text-slate-800">{b.label}</div>
                <div className="text-[9px] text-slate-500">{b.description}</div>
              </div>
              <kbd className="shrink-0 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 font-mono text-[9.5px] font-black text-indigo-700 shadow-xs">
                {b.keys}
              </kbd>
            </div>
          ))}
          <p className="pt-1 text-[9px] text-slate-400">
            提示：在聊天框输入 <code className="rounded bg-slate-100 px-1 font-mono text-slate-600">/hotkeys</code> 或在非输入状态按 <kbd className="rounded border border-slate-200 bg-white px-1 font-mono text-slate-600">?</kbd> 均可随时唤出本速查表。
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
};
