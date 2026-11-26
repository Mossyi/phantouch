import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Braces, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import type { TavernVariableMap } from '../../core/tavern/tavernVariables';

export interface TavernVariablesModalProps {
  open: boolean;
  variables: TavernVariableMap;
  hasInitVar?: boolean;
  onResetInitVars?: () => void;
  onUpdate: (patch: Record<string, unknown>, replace?: boolean) => void;
  onClose: () => void;
}

const formatDisplayVariableValue = (val: string): string => {
  const trimmed = val.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return val;
    }
  }
  return val;
};

export const TavernVariablesModal: React.FC<TavernVariablesModalProps> = ({
  open,
  variables,
  hasInitVar = false,
  onResetInitVars,
  onUpdate,
  onClose,
}) => {
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingVal, setEditingVal] = useState('');

  if (!open) return null;

  const entries = Object.entries(variables);

  const handleAdd = () => {
    const k = newKey.trim();
    if (!k) return;
    onUpdate({ [k]: newValue }, false);
    setNewKey('');
    setNewValue('');
  };

  const handleSaveEdit = (key: string) => {
    onUpdate({ [key]: editingVal }, false);
    setEditingKey(null);
    setEditingVal('');
  };

  const handleDelete = (key: string) => {
    onUpdate({ [key]: null }, false);
    if (editingKey === key) setEditingKey(null);
  };

  const handleClearAll = () => {
    if (entries.length === 0) return;
    if (!window.confirm('确定清空当前分支的全部聊天变量吗？')) return;
    onUpdate({}, true);
  };

  const modalContent = (
    <div className="fixed inset-0 z-[10030] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="当前分支变量面板"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
      >
        <header className="flex items-start justify-between gap-2 border-b border-violet-100 bg-gradient-to-r from-violet-50/70 via-white to-pink-50/50 px-4 py-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
              <Braces className="h-4 w-4 text-violet-600" />
              当前分支变量 ({entries.length})
            </h3>
            <p className="mt-0.5 text-[10px] text-slate-500">
              自动同步 MVU <code>&lt;UpdateVariable&gt;</code>、<code>{'{{setvar}}'}</code> 与 <code>TavernHelper</code>，随分支存档独立保存。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭变量面板"
            className="rounded-xl border border-violet-100 bg-white p-1.5 text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="border-b border-violet-100/80 bg-violet-50/30 p-3 space-y-2">
          <div className="grid grid-cols-[120px_1fr] gap-2">
            <input
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              maxLength={80}
              placeholder="变量名 (如 好感)"
              className="rounded-xl border border-violet-200/80 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-violet-400"
            />
            <input
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              maxLength={2000}
              placeholder="变量值 (如 65 或 书店二楼)"
              onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }}
              className="rounded-xl border border-violet-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-violet-400"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={handleClearAll}
                className="flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-rose-600 disabled:opacity-40"
              >
                <RotateCcw className="h-3 w-3" />清空全部
              </button>
              {hasInitVar && onResetInitVars && (
                <button
                  type="button"
                  onClick={() => {
                    if (!window.confirm('确定根据角色卡世界书中的 [InitVar] 重新初始化变量吗？')) return;
                    onResetInitVars();
                  }}
                  className="flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  <RotateCcw className="h-3 w-3" />重置 [InitVar]
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={!newKey.trim()}
              onClick={handleAdd}
              className="flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-[10.5px] font-black text-white shadow-xs disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />新增 / 覆盖变量
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5">
          {entries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-violet-200 p-7 text-center text-[11px] text-slate-500">
              当前分支还没有变量。可在上方手动添加，或由支持 MVU / <code>{'{{setvar}}'}</code> 的角色卡和插件自动写入。
            </div>
          ) : (
            entries.map(([key, val]) => {
              const isEditing = editingKey === key;
              return (
                <div key={key} className="rounded-2xl border border-violet-100 bg-white p-2.5 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-md bg-violet-50 px-2 py-0.5 font-mono text-[10.5px] font-black text-violet-800 break-all">
                      {key}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {isEditing ? (
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(key)}
                          className="flex items-center gap-0.5 rounded-lg bg-emerald-600 px-2 py-1 text-[9.5px] font-black text-white"
                        >
                          <Save className="h-3 w-3" />保存
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setEditingKey(key); setEditingVal(val); }}
                          className="rounded-lg border border-violet-100 bg-violet-50/70 px-2 py-1 text-[9.5px] font-bold text-violet-700"
                        >
                          编辑
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(key)}
                        aria-label={`删除变量 ${key}`}
                        className="rounded-lg border border-rose-100 bg-white p-1 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  {isEditing ? (
                    <textarea
                      rows={val.length > 120 ? 6 : 2}
                      value={editingVal}
                      onChange={(e) => setEditingVal(e.target.value)}
                      className="mt-2 w-full resize-y rounded-xl border border-violet-200 bg-slate-50/70 p-2 font-mono text-xs text-slate-800 outline-none focus:border-violet-400 focus:bg-white"
                    />
                  ) : (
                    <p className="mt-1.5 max-h-48 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-700">
                      {formatDisplayVariableValue(val)}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
