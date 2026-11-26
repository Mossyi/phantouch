import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronRight, Copy, Eye, Search, X } from 'lucide-react';
import { estimateTavernTokenCount } from '../../core/tavern/tavernMemory';

import type { TavernMessageUsage } from '../../core/tavern/tavernTypes';

export interface TavernPromptInspectorSnapshot {
  sentAt: number;
  provider: string;
  protocol: string;
  model: string;
  presetName: string;
  postProcessing: string;
  prefill: string;
  stopStrings: string[];
  systemPrompt: string;
  messages: Array<{ role: string; content: string }>;
  /** 响应完成后回填的 API 真实计费 Token、缓存命中与生成速度 */
  actualUsage?: TavernMessageUsage;
}

export interface TavernPromptInspectorModalProps {
  open: boolean;
  snapshot: TavernPromptInspectorSnapshot | null;
  onClose: () => void;
}

const ROLE_BADGE: Record<string, string> = {
  system: 'bg-amber-100 text-amber-800 border-amber-200',
  user: 'bg-sky-100 text-sky-800 border-sky-200',
  assistant: 'bg-pink-100 text-pink-800 border-pink-200',
};

export const TavernPromptInspectorModal: React.FC<TavernPromptInspectorModalProps> = ({
  open,
  snapshot,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);

  const wireMessages = useMemo(() => {
    if (!snapshot) return [];
    const list: Array<{ index: number; role: string; content: string; chars: number; tokens: number }> = [];
    if (snapshot.systemPrompt.trim()) {
      list.push({
        index: 0,
        role: 'system',
        content: snapshot.systemPrompt,
        chars: snapshot.systemPrompt.length,
        tokens: estimateTavernTokenCount(snapshot.systemPrompt),
      });
    }
    snapshot.messages.forEach((m) => {
      list.push({
        index: list.length,
        role: m.role,
        content: m.content,
        chars: m.content.length,
        tokens: estimateTavernTokenCount(m.content),
      });
    });
    return list;
  }, [snapshot]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return wireMessages;
    return wireMessages.filter((item) => item.content.toLowerCase().includes(q) || item.role.toLowerCase().includes(q));
  }, [wireMessages, query]);

  const totalTokens = useMemo(
    () => wireMessages.reduce((sum, item) => sum + item.tokens, 0),
    [wireMessages],
  );

  if (!open) return null;

  const handleCopyJson = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify({
        provider: snapshot.provider,
        protocol: snapshot.protocol,
        model: snapshot.model,
        presetName: snapshot.presetName,
        postProcessing: snapshot.postProcessing,
        prefill: snapshot.prefill,
        stopStrings: snapshot.stopStrings,
        wireMessages: wireMessages.map(({ role, content, chars, tokens }) => ({ role, chars, tokens, content })),
      }, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const modalContent = (
    <div className="fixed inset-0 z-[10035] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="实发 Prompt 透视镜"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-cyan-200 bg-white shadow-2xl"
      >
        <header className="border-b border-cyan-100 bg-gradient-to-r from-cyan-50/80 via-white to-indigo-50/60 px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
                <Eye className="h-4 w-4 text-cyan-600" />
                实发 Prompt 透视镜
              </h3>
              <p className="mt-0.5 text-[10px] text-slate-500">
                展示最近一轮真实发给模型的最终消息序列（含破甲、世界书 @D、ST 插件注入与后处理合并结果）。
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭 Prompt 透视镜"
              className="rounded-xl border border-cyan-100 bg-white p-1.5 text-slate-500 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {snapshot && (
            <div className="mt-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] font-bold">
                <span className="rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-cyan-800">
                  {snapshot.protocol.toUpperCase()} · {snapshot.model}
                </span>
                <span className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
                  {wireMessages.length} 段 · 预估 ~{totalTokens} tokens
                </span>
                {snapshot.actualUsage?.promptTokens !== undefined && (
                  <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">
                    API 实耗输入 {snapshot.actualUsage.promptTokens}
                    {snapshot.actualUsage.completionTokens !== undefined ? ` / 输出 ${snapshot.actualUsage.completionTokens}` : ''}
                    {snapshot.actualUsage.cachedTokens ? ` (缓存命中 ${snapshot.actualUsage.cachedTokens})` : ''}
                    {snapshot.actualUsage.tokensPerSec ? ` · ${snapshot.actualUsage.tokensPerSec} tok/s` : ''}
                  </span>
                )}
                {snapshot.presetName && (
                  <span className="rounded-lg border border-pink-200 bg-pink-50 px-2 py-0.5 text-pink-700">
                    破甲：{snapshot.presetName} ({snapshot.postProcessing})
                  </span>
                )}
                {snapshot.prefill && (
                  <span className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800">
                    含 Prefill
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索实发内容关键词..."
                    className="w-full rounded-xl border border-cyan-100 bg-white py-1.5 pl-8 pr-2.5 text-[11px] outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyJson()}
                  className="flex shrink-0 items-center gap-1 rounded-xl border border-cyan-200 bg-white px-2.5 py-1.5 text-[10px] font-black text-cyan-700 hover:bg-cyan-50"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? '已复制' : '复制 JSON'}
                </button>
              </div>
            </div>
          )}
        </header>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5">
          {!snapshot ? (
            <div className="rounded-2xl border border-dashed border-cyan-200 p-8 text-center text-xs text-slate-500">
              当前会话还没有发过消息。发送一轮对话后，这里将完整记录实际送达模型的最终 Prompt 结构。
            </div>
          ) : (
            filtered.map((item) => {
              const isCollapsed = collapsed[item.index] === true;
              const badgeCls = ROLE_BADGE[item.role] || 'bg-slate-100 text-slate-700 border-slate-200';
              return (
                <article key={item.index} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <button
                    type="button"
                    onClick={() => setCollapsed((prev) => ({ ...prev, [item.index]: !prev[item.index] }))}
                    className="flex w-full items-center justify-between gap-2 bg-slate-50/80 px-3 py-2 text-left hover:bg-slate-100/70"
                  >
                    <div className="flex items-center gap-1.5">
                      {isCollapsed ? <ChevronRight className="h-3.5 w-3.5 text-slate-400" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-400" />}
                      <span className="font-mono text-[9.5px] font-bold text-slate-400">#{item.index + 1}</span>
                      <span className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-black uppercase ${badgeCls}`}>
                        {item.role}
                      </span>
                    </div>
                    <span className="font-mono text-[9.5px] text-slate-500">
                      {item.chars} 字 · ~{item.tokens} tok
                    </span>
                  </button>
                  {!isCollapsed && (
                    <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-slate-100 bg-white p-3 font-mono text-[10.5px] leading-relaxed text-slate-700">
                      {item.content}
                    </pre>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
