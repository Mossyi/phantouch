import React, { useMemo } from 'react';
import {
  applyMacroAutocompleteInsertion,
  detectMacroAutocompleteTrigger,
  queryMacroAutocompleteSuggestions,
  type MacroAutocompleteTrigger,
  type TavernMacroSuggestion,
} from '../../core/tavern/tavernMacroAutocomplete';

export interface TavernMacroAutocompletePopoverProps {
  value: string;
  cursorPos: number;
  forceOpen?: boolean;
  activeIndex?: number;
  chatVariableNames?: readonly string[];
  globalVariableNames?: readonly string[];
  outletNames?: readonly string[];
  onSelect: (nextText: string, nextCursor: number) => void;
  onDismiss?: () => void;
}

const CATEGORY_BADGE: Record<TavernMacroSuggestion['category'], { label: string; cls: string }> = {
  role: { label: '角色', cls: 'bg-pink-100 text-pink-700' },
  var: { label: '变量', cls: 'bg-violet-100 text-violet-700' },
  logic: { label: '逻辑', cls: 'bg-amber-100 text-amber-800' },
  time: { label: '时间', cls: 'bg-sky-100 text-sky-700' },
  outlet: { label: '世界书', cls: 'bg-emerald-100 text-emerald-700' },
  util: { label: '工具', cls: 'bg-slate-100 text-slate-600' },
};

export const useMacroAutocomplete = (
  value: string,
  cursorPos: number,
  forceOpen: boolean,
  opts?: {
    chatVariableNames?: readonly string[];
    globalVariableNames?: readonly string[];
    outletNames?: readonly string[];
  },
): { trigger: MacroAutocompleteTrigger | null; suggestions: TavernMacroSuggestion[] } => {
  return useMemo(() => {
    const trigger = detectMacroAutocompleteTrigger(value, cursorPos, forceOpen);
    if (!trigger) return { trigger: null, suggestions: [] };
    const suggestions = queryMacroAutocompleteSuggestions(trigger.query, {
      chatVariableNames: opts?.chatVariableNames,
      globalVariableNames: opts?.globalVariableNames,
      outletNames: opts?.outletNames,
      limit: 10,
    });
    return { trigger, suggestions };
  }, [value, cursorPos, forceOpen, opts?.chatVariableNames, opts?.globalVariableNames, opts?.outletNames]);
};

export const TavernMacroAutocompletePopover: React.FC<TavernMacroAutocompletePopoverProps> = ({
  value,
  cursorPos,
  forceOpen = false,
  activeIndex = 0,
  chatVariableNames,
  globalVariableNames,
  outletNames,
  onSelect,
  onDismiss,
}) => {
  const { trigger, suggestions } = useMacroAutocomplete(value, cursorPos, forceOpen, {
    chatVariableNames,
    globalVariableNames,
    outletNames,
  });

  if (!trigger || suggestions.length === 0) return null;

  const safeIdx = Math.max(0, Math.min(suggestions.length - 1, activeIndex));

  return (
    <div
      role="listbox"
      aria-label="宏自动补全候选"
      className="mt-1 max-h-48 overflow-y-auto rounded-2xl border border-violet-200 bg-white/[0.98] p-1.5 shadow-xl backdrop-blur-md"
    >
      <div className="mb-1 flex items-center justify-between px-2 py-0.5 text-[9px] font-bold text-violet-700">
        <span>✨ 宏补全（输入 &#123;&#123; 触发 · Tab/点击插入）</span>
        {onDismiss && (
          <button
            type="button"
            onMouseDown={(e) => { e.preventDefault(); onDismiss(); }}
            className="rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            关闭
          </button>
        )}
      </div>
      <div className="space-y-0.5">
        {suggestions.map((item, idx) => {
          const badge = CATEGORY_BADGE[item.category];
          const isSelected = idx === safeIdx;
          return (
            <button
              key={`${item.token}_${idx}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseDown={(e) => {
                e.preventDefault();
                const applied = applyMacroAutocompleteInsertion(value, trigger, item);
                onSelect(applied.nextText, applied.nextCursor);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition ${
                isSelected ? 'bg-violet-50 ring-1 ring-violet-300' : 'hover:bg-slate-50'
              }`}
            >
              <div className="min-w-0 flex items-center gap-1.5">
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[8.5px] font-black ${badge.cls}`}>
                  {badge.label}
                </span>
                <code className="truncate font-mono text-[10px] font-bold text-slate-800">{item.token}</code>
              </div>
              <span className="shrink-0 text-[9px] text-slate-500">{item.description}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
